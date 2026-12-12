# Backend Hardening — Sprint 2 (branch `fix/backend-hardening-s2`)

Baseline: `c3fbda77c0e82cf1bef46b17f8105f06cfb47ecf`. Tài liệu này giải thích **invariant** và **lý do chọn giải pháp**
cho phần khóa super-admin (H-1/M-1) và đồng bộ xóa/gán Role (M-3).

## 1. Bảo vệ super-admin cuối cùng (`utils/rbac.js`)

**Invariant (BR-04):** luôn tồn tại ít nhất một user `active` mang role `super-admin`.
Áp dụng cho mọi mutation làm giảm số này: khóa user, xóa user, gỡ role `super-admin`.

> **Đính chính (F1).** Bản `7f9e8b3` dùng lease + owner + "xác minh sau ghi chỉ khi đã mất khóa" và được mô tả là có
> chứng minh đúng. Chứng minh đó **sai**: chỉ bên đã mất khóa mới đếm lại, nên interleaving
> *A(stale) kiểm tra+treo → B lấy khóa và kiểm tra → A ghi và đếm (thấy B còn active) → B (đang giữ khóa) ghi và không đếm*
> kết thúc với **0** super-admin (đã tái hiện bằng cả test cùng process lẫn hai process độc lập). Test cũ chỉ phủ trường hợp
> stale ghi cuối nên không phát hiện. Owner chỉ được kiểm tra ở `assertHeld`/release chứ không ở lệnh ghi vào `users`.

### Chế độ `transaction` (bắt buộc cho production; cần replica set/Atlas)

Một transaction (snapshot, majority) gồm: (a) `$inc` vào document guard **chung** `locks/super-admin-guard:txn`,
(b) kiểm tra còn super-admin khác active, (c) ghi thay đổi. Kiểm tra và ghi là một đơn vị nguyên tử.

- **Tại sao phải có bước (a):** snapshot isolation không chống được *write-skew*. A đọc thấy B active rồi khóa A; B đọc thấy A
  active rồi khóa B; hai tập ghi rời nhau nên cả hai commit và còn 0. Nếu mọi transaction đều ghi cùng một document guard thì
  hai transaction chồng lấn luôn xung đột ghi; DB hủy một bên (`TransientTransactionError`), bên đó chạy lại từ đầu, đọc lại
  trạng thái đã commit và bị từ chối bằng `409 LAST_SUPER_ADMIN`.
- **Không phụ thuộc** TTL, đồng hồ, heartbeat hay việc process bị treo/chết: lệnh ghi muộn của một transaction bị hủy/quá hạn bị DB
  từ chối. Callback chạy lâu chỉ làm các bên khác phải chờ (retry có backoff, tối đa 8s rồi `503 SERVICE_BUSY`).
- Retry dùng vòng lặp riêng (backoff + giới hạn thời gian), commit không rõ kết quả được commit lại (idempotent).

### Chế độ `lock` (chỉ dev/test trên standalone; production từ chối khởi động)

Không có transaction thì **không thể** ghi nguyên tử kèm kiểm tra nhiều document. Chế độ này dùng lease (giờ DB `$$NOW`,
heartbeat, owner) để giảm chồng lấn, và sau khi ghi **mọi** bên giảm super-admin đều đếm lại, còn 0 thì hoàn tác phần của mình.
Nếu hai thao tác cùng ghi xong mà còn 0, bên đếm sau cùng thấy cả hai lệnh ghi nên hoàn tác. **Giới hạn còn lại:** process chết
giữa lệnh ghi và bước hoàn tác để lại 0 super-admin; có khoảng ngắn số này tạm bằng 0. Vì vậy không dùng cho production.

### Chọn chế độ và kiểm tra deployment

- `SUPER_ADMIN_GUARD_MODE` = `auto` (mặc định, tự phát hiện `hello.setName`/mongos) | `transaction` | `lock`.
- `npm run check:db` in topology, phiên bản, và thử một transaction chỉ-đọc (không ghi dữ liệu, không in credential).
- Production + standalone: server không khởi động, trừ khi đặt `ALLOW_NON_TRANSACTIONAL_SUPER_ADMIN_GUARD=true`.
- **Chưa xác minh được** deployment thực tế có transaction hay không (chỉ suy ra từ việc `.env.example` cũ dùng URI `mongodb+srv`,
  tức Atlas, luôn là replica set). Chủ dự án chạy `npm run check:db` trên môi trường thật để xác nhận.

## 2. Đồng bộ xóa Role với gán Role (M-3)

Đồng bộ hóa đặt **ngay trên document Role** (không dùng bộ nhớ của process), nên đúng với nhiều process.

- **Xóa:** `MARK` (`deletingUntil`, `deletionId`, theo `$$NOW`) → `COUNT` user đang giữ role → `DELETE` có điều kiện
  `deletionId` khớp **và** mark còn hạn (fencing ngay trên document bị xóa) → dọn tham chiếu của user đã xóa mềm.
- **Gán** (`PUT /users/:id/roles/:roleId`, và `POST /users` kèm `roleIds`): kiểm tra role không bị mark → `$addToSet` →
  **xác minh** lại trạng thái role; nếu đã bị mark/xóa thì gỡ tham chiếu do chính lần ghi này thêm vào, chờ, thử lại
  (role mất hẳn → `404 ROLE_NOT_FOUND`; `POST /users` thì hủy user vừa tạo trong chính request đó).

**Tính đúng (kiểu Dekker):** Xóa ghi mark rồi đọc (đếm); Gán ghi rồi đọc (xác minh). Với đọc/ghi tuần tự hóa trên primary,
ít nhất một bên thấy bên kia: hoặc `COUNT` thấy tham chiếu (`409 ROLE_IN_USE`, role còn), hoặc xác minh thấy mark (gán lùi lại).
Mark có hạn (15s) nên process chết giữa chừng không làm role kẹt; lệnh xóa cuối cùng bị fencing bởi chính mark.
Trường `deletingUntil`/`deletionId` có `select: false` và bị loại khỏi JSON, không lộ ra API.

## 3. Thay đổi hành vi có thể nhìn thấy (đã được duyệt)

| Hạng mục | Trước | Sau |
|---|---|---|
| 401 | `UNAUTHORIZED` cho mọi trường hợp | `UNAUTHENTICATED` (thiếu/sai header), `INVALID_TOKEN`, `TOKEN_EXPIRED` |
| JSON sai cú pháp | `400 VALIDATION_ERROR` | `400 MALFORMED_JSON` |
| Route không tồn tại | `404 NOT_FOUND` | `404 ENDPOINT_NOT_FOUND` |
| `POST /auth/tokens` | không kiểm tra `grantType` | bắt buộc `grantType = "password"` (frontend & Postman đã gửi sẵn) |
| `GET /roles` | không có `q`/`sort`; thứ tự `isSystem desc, code` | `q` (name/code, >= 2 ký tự), `sort` = `name`\|`code`\|`createdAt` (mặc định `name`) |
| `.env.example` | credential/secret thật, tên biến seed sai | chỉ placeholder, tên biến khớp `seed.js` |
| Khởi động | chấp nhận `JWT_SECRET` bất kỳ >= 16 ký tự | từ chối giá trị còn dạng `<placeholder>` |

## 4. Chạy test

```
MONGODB_URI_TEST=mongodb://127.0.0.1:27017 npm test
```
`test/api.test.js` (Sprint 1, cập nhật theo mã lỗi/`grantType` mới) và `test/hardening.test.js` (Sprint 2). Test tạo và xóa database ngẫu nhiên.
