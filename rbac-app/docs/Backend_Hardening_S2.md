# Backend Hardening — Sprint 2 (branch `fix/backend-hardening-s2`)

Baseline: `c3fbda77c0e82cf1bef46b17f8105f06cfb47ecf`. Tài liệu này giải thích **invariant** và **lý do chọn giải pháp**
cho phần khóa super-admin (H-1/M-1) và đồng bộ xóa/gán Role (M-3).

## 1. Khóa super-admin (`utils/rbac.js`)

**Invariant cần giữ (BR-04):** luôn tồn tại ít nhất một user `active` mang role `super-admin`.

**Ràng buộc:** không dùng transaction (chưa xác minh được môi trường; MongoDB standalone không hỗ trợ). Khi đó không có thao tác
nguyên tử "kiểm tra nhiều document rồi sửa một document", nên không thể đạt loại trừ tuyệt đối với tiến trình bị treo.
Thiết kế gồm bốn lớp, mỗi lớp chỉ dựa trên thao tác nguyên tử trên **một** document `locks/super-admin-guard`:

| Lớp | Cơ chế | Xử lý |
|---|---|---|
| Lease theo giờ DB | `findOneAndUpdate` upsert + pipeline `$$NOW` (một thao tác nguyên tử, so `owner` trả về) | M-1 (lệch đồng hồ), stale lock được thu hồi ngay trong lúc lấy khóa, process chết |
| Heartbeat | gia hạn mỗi TTL/3 với điều kiện `owner` | critical section dài hơn TTL không bị mất khóa |
| Fencing bằng `owner` (UUID mỗi lần lấy khóa) | `assertHeld()` = gia hạn + kiểm tra nguyên tử ngay trước lệnh ghi | không ghi khi đã mất khóa; release chỉ xóa khóa của chính mình |
| Xác minh sau ghi + bù trừ | `isHeld()` sau khi ghi; nếu mất khóa thì đếm lại super-admin active, còn 0 thì hoàn tác và trả `409 LAST_SUPER_ADMIN` | treo > TTL ngay giữa `assertHeld` và ghi (không lớp nào ngăn được) |

Vì sao `owner` là fencing token đủ dùng: `owner` chỉ đổi khi bên khác lấy khóa và không bao giờ quay lại giá trị cũ, nên
"owner vẫn là tôi" nghĩa là không ai khác từng giữ khóa kể từ lúc tôi lấy. Không cần token đơn điệu vì ta so sánh bằng
với giá trị hiện tại trên cùng một document, không so sánh thứ tự giữa các document.

**Chứng minh bù trừ.** Hai thao tác chồng lấn A, B đều "ghi rồi đếm". Nếu kết quả cuối là 0 super-admin thì bên đếm sau cùng
thấy cả hai lệnh ghi. Mọi bên đã mất khóa đều đếm (bên không mất khóa không chồng lấn với ai), nên ít nhất một bên hoàn tác.

**Giới hạn còn lại (không loại bỏ được nếu thiếu transaction):**
- Giữa lệnh ghi của bên bị treo và lúc hoàn tác, số super-admin active có thể bằng 0 trong một khoảng ngắn.
- Nếu process chết đúng trong khoảng đó (cùng điều kiện treo > TTL) thì không có ai hoàn tác.
- Hướng dài hạn: chuyển sang transaction **sau khi** xác minh deployment là replica set (Atlas luôn là replica set).

**Yêu cầu:** MongoDB >= 4.2 (`$$NOW` trong update pipeline); đọc/ghi qua primary (không đặt `readPreference=secondary*`).
Khóa định dạng cũ (`{_id, owner, expiresAt}`) tương thích: khóa hết hạn được thu hồi bình thường.

Các mutation làm giảm số super-admin đều dùng `guardedSuperAdminMutation`: khóa user (PATCH `status=locked`),
xóa user (DELETE), gỡ role `super-admin` (DELETE `/users/:id/roles/:roleId`). Mọi truy vấn trong critical section có `maxTimeMS`.
Shutdown chờ (`drainLocks`) các critical section đang chạy thay vì bỏ lại lệnh ghi dở.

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
