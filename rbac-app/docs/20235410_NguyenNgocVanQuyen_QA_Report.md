# BÁO CÁO SPRINT 1 — FULLSTACK RBAC

**Học phần:** IT4409 — Fullstack RBAC  
**Sinh viên:** Nguyễn Ngọc Văn Quyến  
**MSSV:** 20235410  
**Email:** 20235410@sis.hust.edu.vn  
**Lớp:** [BỔ SUNG]  
**Giảng viên:** [BỔ SUNG]  
**Nhóm:** [BỔ SUNG]  
**Ngày nộp:** [BỔ SUNG]

> **Phạm vi bằng chứng:** Backend được tổng hợp từ log `node --test test/api.test.js`, thông tin triển khai do sinh viên cung cấp và ba file route `users.js`, `roles.js`, `permissions.js`. Chưa có ảnh frontend, Postman collection hoặc Git log trong phiên này. Vì vậy các mục đó được để placeholder/chưa xác minh, không tự đánh dấu PASS.

---

## 1. Thông tin dự án

| Nội dung | Thông tin |
|---|---|
| Tên dự án | Fullstack RBAC — Quản lý người dùng và phân quyền |
| Học phần | IT4409 |
| Sprint | Sprint 1 |
| GitHub repository | [GITHUB URL] |
| Frontend demo | [FRONTEND URL] |
| Backend API | [BACKEND URL] |
| Postman collection | `rbac-app/docs/postman_collection.json` |
| Thư mục ảnh | `rbac-app/docs/screenshots/` |
| Commit nghiệm thu | [COMMIT HASH] |

### Tài khoản kiểm thử

| Tài khoản | Role |
|---|---|
| Tài khoản quản trị | `super-admin` |
| Tài khoản quản lý | `user-manager` |
| Tài khoản kiểm toán | `auditor` |
| Tài khoản thành viên | `member` |

Không ghi mật khẩu thật hoặc JWT thật vào báo cáo, Postman collection hay GitHub.

---

## 2. Mục tiêu và phạm vi Sprint 1

### 2.1. Mục tiêu

Sprint 1 mở rộng nền tảng xác thực của Sprint 0, tập trung vào:

1. Hoàn thiện Users Management.
2. Hoàn thiện Roles Management.
3. Cung cấp API đọc Permissions.
4. Kiểm soát authorization bằng permission hiệu lực lấy từ DB.
5. Ngăn privilege escalation và self-action trái phép.
6. Bảo vệ system role và tài khoản super-admin active cuối cùng.
7. Bổ sung giao diện quản lý users/roles theo quyền.
8. Kiểm thử cả trường hợp thành công và trường hợp bị từ chối.

### 2.2. Trạng thái triển khai

| Hạng mục | Kết quả hiện có | Trạng thái |
|---|---|---|
| Users API | Danh sách, tạo, xem, cập nhật, xóa mềm, gán/gỡ role | Đã triển khai; có integration tests |
| Roles API | Danh sách, tạo, xem, cập nhật, xóa role, đọc/thay permissions | Đã triển khai; có integration tests |
| Permissions API | Liệt kê, lọc resource, sắp xếp | Đã triển khai; có integration tests |
| Authorization | `requirePermission(permissionCode)` kiểm tra `req.permissions` | Đã triển khai; có integration tests |
| Privilege escalation guard | Kiểm tra gán/gỡ role và thêm/bớt permission | Đã triển khai; có integration tests |
| Self-action protection | Chặn tự khóa, tự xóa, tự gỡ role | Đã triển khai; có integration tests |
| System role protection | Chặn sửa permissions/xóa system role | Đã triển khai; có integration tests |
| Last super-admin protection | Mutex lock và kiểm tra super-admin active cuối cùng | Đã triển khai; có integration tests tuần tự/đồng thời |
| Frontend Users/Roles | Sinh viên báo cáo đã thay placeholder bằng trang và modal nghiệp vụ | Cần ảnh/chạy nghiệm thu để xác minh độc lập |
| Postman collection | Đường dẫn dự kiến `rbac-app/docs/postman_collection.json` | Chưa có file để kiểm tra |
| Ảnh nghiệm thu | Có danh sách placeholder tại Mục 5 và Phụ lục | Chưa được cung cấp |

### 2.3. Kết quả kiểm thử Backend

Lệnh chạy:

```powershell
node --test test/api.test.js
```

Môi trường theo thông tin sinh viên cung cấp: Node.js `v22.21.0`, kết nối MongoDB thật.

| Chỉ số | Kết quả |
|---|---:|
| Tổng số test | 22 |
| Passed | 22 |
| Failed | 0 |
| Cancelled | 0 |
| Skipped | 0 |
| Todo | 0 |
| Thời gian chạy | 5086.2996 ms |

**Kết luận:** 22/22 integration tests backend PASS trong lần chạy được cung cấp. Kết quả này không thay thế kiểm thử frontend bằng bốn tài khoản seed hoặc xác minh Postman collection.

---

## 3. Kiến trúc và cấu trúc triển khai thực tế

### 3.1. Kiến trúc

**Frontend**

- SPA một file tại `rbac-app/frontend/index.html`.
- React `18.3.1` CDN, Babel `7.26.4`, Axios `1.7.9`.
- JWT lưu trong `sessionStorage`, key `rbac_token`.
- Các trang được báo cáo đã bổ sung: `UsersPage`, `RolesPage`.
- Component dùng chung: `Modal`, `ConfirmDialog`, `Pager`, `TableState`, `useFetchList`.
- Modal nghiệp vụ: `UserModal`, `UserRolesModal`, `RoleModal`, `RoleDetailModal`, `PermissionChecklist`.

**Backend**

- Node.js, Express, MongoDB và Mongoose.
- Các router được mount dưới `/api/v1`.
- Authentication bằng JWT.
- Authorization bằng permission code hiệu lực.

**Luồng authorization**

1. Request đi qua middleware `authenticate`.
2. Backend xác thực JWT và xác định user.
3. Permission hiệu lực được nạp từ DB vào `req.permissions` theo mô tả triển khai.
4. `requirePermission(permissionCode)` kiểm tra quyền cần thiết.
5. Thiếu token trả `401`; đã xác thực nhưng thiếu quyền trả `403 FORBIDDEN`.
6. Các thao tác nhạy cảm tiếp tục qua kiểm tra privilege escalation và system guard.

JWT chỉ chứa claim `sub` theo kết quả test được cung cấp; quyền truy cập không dựa trên snapshot role/permission cũ trong JWT.

### 3.2. Cấu trúc thư mục liên quan

Đây là cấu trúc các thành phần được cung cấp, không phải bản kiểm kê toàn bộ repository.

```text
rbac-app/
├── backend/
│   ├── server.js
│   ├── middleware/
│   │   └── auth.js
│   ├── models/
│   │   ├── Permission.js
│   │   ├── Role.js
│   │   └── User.js
│   ├── routes/
│   │   ├── users.js
│   │   ├── roles.js
│   │   └── permissions.js
│   ├── utils/
│   │   ├── http.js
│   │   └── rbac.js
│   └── test/
│       └── api.test.js
├── frontend/
│   └── index.html
└── docs/
    ├── postman_collection.json
    └── screenshots/
```

### 3.3. API đã triển khai

Base path: `/api/v1`

#### Users API

| Method | Endpoint | Mục đích | Permission |
|---|---|---|---|
| GET | `/users` | Danh sách, pagination, search, filter, sort | `users:read` |
| POST | `/users` | Tạo user | `users:create` |
| GET | `/users/:userId` | Chi tiết user | `users:read` |
| PATCH | `/users/:userId` | Cập nhật hồ sơ/trạng thái | `users:update` |
| DELETE | `/users/:userId` | Xóa mềm user | `users:delete` |
| GET | `/users/:userId/roles` | Danh sách role của user | `users:read` |
| PUT | `/users/:userId/roles/:roleId` | Gán role | `roles:assign` |
| DELETE | `/users/:userId/roles/:roleId` | Gỡ role | `roles:assign` |

Các quy tắc thể hiện trong `users.js`:

- User mới mặc định nhận role `member` nếu không truyền `roleIds`.
- Nếu truyền `roleIds`, request cần `roles:assign` và phải qua kiểm tra privilege escalation.
- Chỉ cho cập nhật `fullName`, `phone`, `email`, `status`.
- Chặn tự khóa, tự xóa và tự gỡ role của chính mình.
- User `deleted` không được xem như user đang hoạt động.
- Mật khẩu được hash trước khi lưu; API không trả `passwordHash`.

#### Roles API

| Method | Endpoint | Mục đích | Permission |
|---|---|---|---|
| GET | `/roles` | Danh sách role và `userCount` | `roles:read` |
| POST | `/roles` | Tạo custom role | `roles:create` |
| GET | `/roles/:roleId` | Chi tiết role | `roles:read` |
| PATCH | `/roles/:roleId` | Cập nhật `name`, `description` | `roles:update` |
| DELETE | `/roles/:roleId` | Xóa custom role | `roles:delete` |
| GET | `/roles/:roleId/permissions` | Đọc permissions của role | `roles:read` |
| PUT | `/roles/:roleId/permissions` | Thay toàn bộ permissions | `roles:update` |

Các quy tắc thể hiện trong `roles.js`:

- `code` không nằm trong danh sách field được phép PATCH.
- Client không được tự thiết lập `isSystem` khi tạo role.
- Không cho sửa permissions hoặc xóa system role.
- Không cho xóa role đang được user `active` hoặc `locked` sử dụng.
- Khi thay permissions, kiểm tra cả permission được thêm và permission bị gỡ.
- Cập nhật permissions dùng optimistic concurrency; nếu dữ liệu đã thay đổi thì trả conflict.

#### Permissions API

| Method | Endpoint | Mục đích | Permission |
|---|---|---|---|
| GET | `/permissions` | Liệt kê permissions, lọc resource, sắp xếp | `permissions:read` |

Theo `permissions.js`:

- Lọc bằng query `resource`.
- Mặc định sắp xếp theo `resource`, sau đó `code`.
- `sort` chỉ nhận `resource` hoặc `code`; thêm `-` để sắp xếp giảm dần.
- Pagination mặc định `limit=100`.

### 3.4. Quy tắc dữ liệu

- Users và roles mặc định `limit=20`; permissions mặc định `limit=100`; giới hạn tối đa theo dữ liệu cung cấp là 100.
- Metadata danh sách chính: `{ page, limit, totalItems, totalPages }`.
- `/users/:userId/roles` và `/roles/:roleId/permissions` trả `{ totalItems }`.
- Trong user response, roles được rút gọn thành `{ id, code, name }`.
- `/users/:userId/roles` trả Role objects đầy đủ.
- `GET /roles` có `userCount`, chỉ đếm user `active` hoặc `locked`.

---

## 4. Kết quả kiểm thử Backend

### 4.1. Authentication và Authorization

| Test case | Kết quả |
|---|---|
| Seed idempotent: đúng 10 permissions/4 system roles, không tạo trùng | PASS |
| Login hợp lệ trả HTTP 200 | PASS |
| JWT chỉ chứa `sub` | PASS |
| `/me` trả permissions A-Z | PASS |
| Sai mật khẩu trả HTTP 401 | PASS |
| Không token trả HTTP 401 | PASS |
| Thiếu permission trả HTTP 403 `FORBIDDEN` | PASS |
| User bị khóa: login và token cũ bị từ chối | PASS |
| Mở khóa user và đăng nhập lại | PASS |

**Lưu ý kiểm thử quyền động:** Theo thiết kế được cung cấp, permission được lấy từ DB cho mỗi request. Log xác nhận token cũ của user bị khóa bị từ chối. Tuy nhiên, log không có test riêng mô tả trực tiếp việc thu hồi một permission cụ thể sau khi cấp JWT hoặc thay đổi permission của role khi user vẫn đăng nhập. Nên bổ sung test tường minh cho hai trường hợp này trước khi tuyên bố đã kiểm thử độc lập.

### 4.2. Users API

| Nhóm | Nội dung | Kết quả |
|---|---|---|
| GET users | Pagination, search, filter, sort, validate query | PASS |
| POST users | Tạo user, mặc định role `member`, HTTP 201 + `Location` | PASS |
| POST validation | `WEAK_PASSWORD`, `FIELD_NOT_ALLOWED`, email, phone, `roleIds` | PASS |
| POST role assignment | `roleIds` cần `roles:assign`; chống leo thang | PASS |
| GET user detail | 200/404 `USER_NOT_FOUND`; ID sai định dạng cũng 404 | PASS |
| PATCH user | Chỉ nhận `fullName`, `phone`, `email`, `status` | PASS |
| Self-lock | `SELF_ACTION_FORBIDDEN` | PASS |
| Lock user | Login và token cũ bị từ chối; mở khóa lại được | PASS |
| DELETE user | Xóa mềm; user deleted coi như không tồn tại; email vẫn unique | PASS |
| PUT/DELETE user roles | Idempotent, 204, kiểm tra 404 và permission | PASS |
| Privilege escalation | Chặn gán/gỡ role vượt quyền; không tự gỡ role | PASS |

### 4.3. Roles API

| Nhóm | Nội dung | Kết quả |
|---|---|---|
| GET roles | Pagination và `userCount` chỉ tính user chưa deleted | PASS |
| POST roles | 201 + `Location`, validation, duplicate code | PASS |
| Permission không tồn tại | Từ chối permission code không có trong DB | PASS |
| `isSystem` | Chặn client tự truyền `isSystem` | PASS |
| GET/PATCH role | Chỉ sửa `name`, `description`; 404 nếu không tồn tại | PASS |
| GET/PUT permissions | Trả Permission objects; thay toàn bộ mảng permissions | PASS |
| System role | Chặn sửa permissions system role | PASS |
| Privilege escalation | Kiểm tra cả permission thêm và permission bớt | PASS |
| DELETE role | System role/role đang dùng bị chặn; role rảnh xóa được | PASS |

### 4.4. Permissions API

| Nhóm | Nội dung | Kết quả |
|---|---|---|
| GET permissions | Trả `{ data, meta }` | PASS |
| Filter | Lọc theo `resource` | PASS |
| Sort | Sắp xếp `resource`, `code` | PASS |
| Query validation | Kiểm tra query không hợp lệ | PASS |

### 4.5. Privilege escalation và system guard

| Test ID | Tình huống | Kết quả mong đợi | Kết quả đã ghi nhận |
|---|---|---|---|
| PE-01 | User không đủ quyền thử gán role `super-admin` | 403 `PRIVILEGE_ESCALATION` | Có test privilege escalation khi gán role; cần xác nhận test đích danh `super-admin` |
| PE-02 | Gỡ role có quyền cao hơn quyền của người thực hiện | HTTP 403 | PASS — test privilege escalation khi gỡ role |
| PE-03A | Thêm permission mà người thực hiện không có | 403; dữ liệu không đổi | PASS — test quyền được thêm |
| PE-03B | Gỡ permission mà người thực hiện không có | 403; dữ liệu không đổi | PASS — test quyền bị gỡ |
| PE-04 | Tự khóa tài khoản | 403 `SELF_ACTION_FORBIDDEN` | PASS |
| PE-05 | Tự xóa tài khoản | 403 `SELF_ACTION_FORBIDDEN` | PASS |
| PE-06 | Tự gỡ role của mình | HTTP 403 | PASS |
| PE-07 | Sửa permissions/xóa system role | Không thay đổi dữ liệu | PASS — system role permissions/delete được test |
| PE-08 | Làm mất super-admin active cuối cùng | 409 `LAST_SUPER_ADMIN` | PASS — test tuần tự và đồng thời |

**Last Super Admin:** Dự án dùng collection `locks` và `withSuperAdminLock` để tạo mutex thông qua `_id` duy nhất, không phụ thuộc MongoDB transaction. Log xác nhận test tuần tự, test đồng thời và test mutex đều PASS.

### 4.6. Mã lỗi cho Negative Tests

| HTTP | Error code | Tình huống |
|---:|---|---|
| 400 | `INVALID_QUERY_PARAMETER` | Query sai, ví dụ `q` chỉ có 1 ký tự, status không hợp lệ, sort ngoài whitelist |
| 400 | `WEAK_PASSWORD` | Mật khẩu không đáp ứng chính sách |
| 400 | `FIELD_NOT_ALLOWED` | Gửi field không được phép |
| 400 | `PERMISSION_NOT_FOUND` | Permission code không tồn tại khi gán cho role |
| 403 | `FORBIDDEN` | Thiếu permission |
| 403 | `PRIVILEGE_ESCALATION` | Gán/gỡ role hoặc thêm/bớt permission vượt quyền |
| 403 | `SELF_ACTION_FORBIDDEN` | Tự khóa, tự xóa, tự gỡ role |
| 404 | `USER_NOT_FOUND` | User không tồn tại/đã deleted/ID không hợp lệ |
| 404 | `ROLE_NOT_FOUND` | Role không tồn tại/ID không hợp lệ |
| 409 | `LAST_SUPER_ADMIN` | Thao tác làm mất super-admin active cuối cùng |
| 409 | `ROLE_CODE_EXISTS` | Mã role đã tồn tại |
| 409 | `EMAIL_ALREADY_EXISTS` | Email đã tồn tại |
| 409 | `SYSTEM_ROLE_PROTECTED` | Thao tác bị cấm trên system role |
| 409 | `ROLE_IN_USE` | Xóa role đang được user active/locked sử dụng |
| 409 | `CONFLICT` | Permissions role vừa bị thay đổi đồng thời |
| 503 | `SERVICE_BUSY` | Mutex lock bận quá thời gian chờ |

Mã lỗi cụ thể cần đối chiếu với response thực tế khi hoàn thiện Postman. Trong `roles.js` được cung cấp, xóa system role dùng `SYSTEM_ROLE_PROTECTED`, xóa role đang được sử dụng dùng `ROLE_IN_USE`, cập nhật permissions bị xung đột đồng thời dùng `CONFLICT`.

### 4.7. Cảnh báo khi chạy test

Log xuất hiện cảnh báo Mongoose về option `new` của `findOneAndUpdate()` / `findOneAndReplace()` đã deprecated và khuyến nghị dùng `returnDocument: 'after'`.

Cảnh báo không làm test thất bại trong lần chạy được cung cấp. Nên rà soát và cập nhật option để tránh phụ thuộc API deprecated.

![Backend integration tests — 22/22 PASS](screenshots/s1-01-backend-integration-tests.png)

*Hình 4.1. Ảnh terminal chạy `node --test test/api.test.js`, thể hiện 22 tests, 22 pass, 0 fail. Sinh viên chèn ảnh chụp nguyên trạng tại `rbac-app/docs/screenshots/s1-01-backend-integration-tests.png`.*

---

## 5. Kiểm thử Frontend

> Chưa có ảnh chụp hoặc video frontend trong phiên này. Bảng dưới đây là checklist nghiệm thu, không phải kết quả PASS đã xác nhận.

### 5.1. Ma trận quyền dự kiến

Ma trận theo brief; cần đối chiếu với permissions thực tế của tài khoản seed và API response.

| Chức năng | Super-admin | User-manager | Auditor | Member |
|---|---:|---:|---:|---:|
| Xem users | Có | Có | Có | Không |
| Tạo users | Có | Có | Không | Không |
| Sửa users | Có | Có | Không | Không |
| Xóa users | Có | Không | Không | Không |
| Xem roles | Có | Có | Có | Không |
| Tạo roles | Có | Không | Không | Không |
| Sửa roles | Có | Không | Không | Không |
| Xóa roles | Có | Không | Không | Không |
| Gán roles | Có | Có | Không | Không |
| Xem permissions | Có | Có | Có | Không |

### 5.2. Checklist giao diện

| ID | Nội dung | Trạng thái |
|---|---|---|
| FE-01 | Super-admin: kiểm tra đầy đủ thao tác theo quyền | [CHƯA XÁC NHẬN] |
| FE-02 | User-manager: xem/tạo/sửa users, gán roles; không thao tác vượt quyền | [CHƯA XÁC NHẬN] |
| FE-03 | Auditor: chỉ có chế độ xem | [CHƯA XÁC NHẬN] |
| FE-04 | Member: chỉ thấy Hồ sơ của tôi | [CHƯA XÁC NHẬN] |
| FE-05 | Modal tạo/sửa user và validation | [CHƯA XÁC NHẬN] |
| FE-06 | Khóa/mở khóa và Toast | [CHƯA XÁC NHẬN] |
| FE-07 | Modal gán/gỡ role | [CHƯA XÁC NHẬN] |
| FE-08 | Modal tạo role và checklist permissions | [CHƯA XÁC NHẬN] |
| FE-09 | System role ở trạng thái chỉ xem | [CHƯA XÁC NHẬN] |
| FE-10 | Loading, empty state, error state | [CHƯA XÁC NHẬN] |
| FE-11 | Pagination, search, filter | [CHƯA XÁC NHẬN] |
| FE-12 | Xử lý HTTP 401/403 | [CHƯA XÁC NHẬN] |
| FE-13 | Reload và khôi phục trạng thái đăng nhập | [CHƯA XÁC NHẬN] |
| FE-14 | Logout và xóa phiên | [CHƯA XÁC NHẬN] |
| FE-15 | Gọi lại `/api/v1/me` khi gặp 403 hoặc cập nhật role của chính mình | [CHƯA XÁC NHẬN] |

### 5.3. Ảnh minh chứng Frontend

![Users list](screenshots/s1-02-users-list.png)

*Hình 5.1. Users list: bảng 8 cột, tìm kiếm debounce, lọc trạng thái/vai trò và phân trang. File: `screenshots/s1-02-users-list.png`.*

![User create and edit](screenshots/s1-03-user-create-edit.png)

*Hình 5.2. Modal tạo/sửa user, validation theo trường và khóa/mở khóa tài khoản. File: `screenshots/s1-03-user-create-edit.png`.*

![User role assignment](screenshots/s1-04-user-roles-assign.png)

*Hình 5.3. `UserRolesModal`, danh sách role và nút gán/gỡ role. File: `screenshots/s1-04-user-roles-assign.png`.*

![Roles list](screenshots/s1-05-roles-list.png)

*Hình 5.4. Roles list, nhãn System/Custom, số lượng permissions và `userCount`. File: `screenshots/s1-05-roles-list.png`.*

![Role permissions editor](screenshots/s1-06-role-permissions-edit.png)

*Hình 5.5. Modal tạo role `tro-giang`/chỉnh sửa checklist 10 permissions theo resource; system role chỉ xem. File: `screenshots/s1-06-role-permissions-edit.png`.*

![RBAC UI by role](screenshots/s1-07-rbac-ui-by-role.png)

*Hình 5.6. Giao diện theo bốn role; auditor chỉ xem, member chỉ thấy tab Hồ sơ của tôi. File: `screenshots/s1-07-rbac-ui-by-role.png`.*

![Privilege escalation blocked](screenshots/s1-08-privilege-escalation-blocked.png)

*Hình 5.7. Minh chứng thao tác trái quyền/tự thao tác/xóa role được bảo vệ bị chặn và Toast/response thực tế. File: `screenshots/s1-08-privilege-escalation-blocked.png`.*

---

## 6. Postman và kiểm thử thủ công

### 6.1. Collection cần cập nhật

Đường dẫn:

```text
rbac-app/docs/postman_collection.json
```

Collection cần có các nhóm:

1. Authentication.
2. Users.
3. User Roles.
4. Roles.
5. Role Permissions.
6. Permissions.
7. Negative Tests.

### 6.2. Biến môi trường đề xuất

| Variable | Giá trị |
|---|---|
| `baseUrl` | `[BACKEND_URL]/api/v1` |
| `token` | `[SET LOCALLY — KHÔNG COMMIT TOKEN THẬT]` |
| `userId` | `[TEST USER ID]` |
| `roleId` | `[TEST ROLE ID]` |
| `permissionCode` | `[PERMISSION CODE]` |

Không lưu password thật, JWT thật, refresh token hoặc thông tin bí mật trong collection được commit. Dùng Postman environment cục bộ cho dữ liệu nhạy cảm.

### 6.3. Negative tests tối thiểu

- Không token, token sai/hết hạn: xác nhận 401.
- Thiếu permission: 403 `FORBIDDEN`.
- Query sai: 400 `INVALID_QUERY_PARAMETER`.
- Password yếu: 400 `WEAK_PASSWORD`.
- Field ngoài whitelist: 400 `FIELD_NOT_ALLOWED`.
- Gán/gỡ role hoặc permission vượt quyền: 403 `PRIVILEGE_ESCALATION`.
- Tự khóa/tự xóa/tự gỡ role: 403 `SELF_ACTION_FORBIDDEN`.
- User/role không tồn tại hoặc ID sai định dạng: 404 tương ứng.
- Mất super-admin active cuối cùng: 409 `LAST_SUPER_ADMIN`.
- Xóa system role/role đang được sử dụng: 409 với mã lỗi cụ thể.
- Mutex bận quá thời gian chờ: xác minh 503 `SERVICE_BUSY` nếu tái hiện được.

**Trạng thái collection:** [CHƯA CÓ FILE ĐỂ KIỂM TRA — BỔ SUNG LINK/ẢNH EXPORT SAU KHI CẬP NHẬT]

---

## 7. Phân công, công việc và Git evidence

### 7.1. Bảng phân công

| Công việc | Người/AI hỗ trợ | Phạm vi | Bằng chứng/trạng thái |
|---|---|---|---|
| Backend Users API | AI-1 hỗ trợ; sinh viên triển khai/xác minh | CRUD users, validation, user roles, self-action, privilege escalation | Có `users.js` và integration test; [COMMIT] |
| Backend Roles/Permissions API | AI-1 hỗ trợ; sinh viên triển khai/xác minh | CRUD roles, role permissions, permissions list, system guard | Có `roles.js`, `permissions.js` và integration test; [COMMIT] |
| Frontend | AI-2 hỗ trợ; sinh viên triển khai/nghiệm thu | UsersPage, RolesPage, modal, permission-based rendering | Cần ảnh và kết quả test thực tế |
| QA/Documentation | AI-3 hỗ trợ; sinh viên chạy test/đối chiếu | Test matrix, negative tests, báo cáo, ảnh | Backend 22/22 PASS theo log; frontend/Postman cần xác minh |

### 7.2. Nhật ký công việc

| Ngày/giờ | Công việc | Kết quả | Commit |
|---|---|---|---|
| [YYYY-MM-DD HH:mm] | [MÔ TẢ CÔNG VIỆC] | [KẾT QUẢ] | [COMMIT] |
| [YYYY-MM-DD HH:mm] | [MÔ TẢ CÔNG VIỆC] | [KẾT QUẢ] | [COMMIT] |
| [YYYY-MM-DD HH:mm] | [MÔ TẢ CÔNG VIỆC] | [KẾT QUẢ] | [COMMIT] |

### 7.3. Git và repository

- Repository: [GITHUB URL]
- Commit Users API: [COMMIT HASH]
- Commit Roles/Permissions API: [COMMIT HASH]
- Commit Frontend: [COMMIT HASH]
- Commit test/tài liệu: [COMMIT HASH]
- Commit nghiệm thu Sprint 1: [COMMIT HASH]
- Git log: [DÁN ẢNH HOẶC LINK]

---

## 8. Phân tích và đánh giá cá nhân của sinh viên




---

## 9. Hạn chế còn tồn tại và hướng cải thiện

1. **Mutex bảo vệ Last Super Admin:** Collection `locks` là cơ chế bổ sung ngoài Integration Contract gốc. Cơ chế dùng khóa `_id` duy nhất để bảo vệ thao tác nhạy cảm, không phụ thuộc MongoDB transaction, tương thích MongoDB standalone/Atlas theo thiết kế được cung cấp.
2. **Race condition khi xóa role đang dùng:** Kiểm tra user đang dùng role trước khi xóa vẫn có khe hở tranh chấp nếu request gán role diễn ra đồng thời. Backend đã bổ sung bước dọn tham chiếu role treo sau khi xóa; nên cân nhắc cơ chế đồng bộ chặt hơn nếu cần nhất quán tuyệt đối.
3. **Giới hạn dữ liệu Frontend:** Bộ lọc role và checklist permissions tải tối đa 100 bản ghi (`limit=100`). Nếu vượt quá 100 role/permission, cần pagination hoặc tìm kiếm trong modal.
4. **Xóa trắng mô tả role:** Frontend hiện gửi chuỗi rỗng `""` thay vì `null`; cần thống nhất quy ước UI/API.
5. **Mongoose deprecation warning:** Cần rà soát option `new` trong `findOneAndUpdate()` / `findOneAndReplace()` và cân nhắc `returnDocument: 'after'`.
6. **Bằng chứng Frontend:** Cần ảnh thật từ cả bốn tài khoản seed, nhất là các trường hợp nút bị ẩn hoặc thao tác bị từ chối.
7. **Kiểm thử quyền động:** Bổ sung test tường minh cho thu hồi permission hoặc thay đổi permission của role khi user vẫn sử dụng JWT đã cấp.
8. **PE-01:** Bổ sung test riêng tài khoản không đủ quyền thử gán đích danh role `super-admin`, lưu response 403 `PRIVILEGE_ESCALATION`.

---

## 10. Definition of Done — Sprint 1

| Tiêu chí | Bằng chứng hiện có | Trạng thái |
|---|---|---|
| Tất cả API Sprint 1 được kiểm thử | Backend integration tests 22/22 PASS | Đạt trong phạm vi test backend đã chạy |
| Test privilege escalation | Gán/gỡ role và thêm/bớt permission vượt quyền | Đạt theo log; cần test đích danh gán `super-admin` |
| Test system guard | System role protection; Last Super Admin tuần tự/đồng thời | Đạt theo log backend |
| Frontend kiểm tra bằng 4 tài khoản | Chưa có ảnh/log kiểm thử trong phiên này | Chưa xác minh |
| Postman collection cập nhật | Chưa có file collection để kiểm tra | Chưa xác minh |
| Báo cáo phản ánh đúng thực tế | Phân biệt backend đã test và frontend cần xác minh | Cần sinh viên rà soát |
| Không có test pass giả | PASS chỉ ghi theo log được cung cấp | Đạt theo dữ liệu hiện có |
| Không có credential bị commit | Chưa có repository/collection để rà soát | Chưa xác minh |

### Kết luận Sprint 1

Theo log được cung cấp, backend Sprint 1 vượt qua **22/22 integration tests**, bao phủ authentication, permission middleware, Users API, Roles API, Permissions API, privilege escalation, self-action protection, system role protection và Last Super Admin protection.

Các hạng mục cần hoàn tất trước khi chốt nghiệm thu toàn Sprint: kiểm thử giao diện bằng đủ bốn tài khoản, chèn ảnh minh chứng thật, cập nhật/kiểm tra Postman collection, rà soát credential trong Git và điền các thông tin commit/deployment còn trống.

---

## Phụ lục A. Danh sách ảnh trong `rbac-app/docs/screenshots/`

| Tên file | Nội dung |
|---|---|
| `s1-01-backend-integration-tests.png` | Terminal chạy test backend, 22/22 PASS |
| `s1-02-users-list.png` | Users list, 8 cột, search debounce, filter, pagination |
| `s1-03-user-create-edit.png` | Modal tạo/sửa user, validation, khóa/mở khóa |
| `s1-04-user-roles-assign.png` | UserRolesModal, gán/gỡ role |
| `s1-05-roles-list.png` | Roles list, System/Custom, permissions count, userCount |
| `s1-06-role-permissions-edit.png` | Tạo role `tro-giang`, checklist 10 permissions, system role chỉ xem |
| `s1-07-rbac-ui-by-role.png` | UI theo bốn role; auditor chỉ xem, member chỉ có MyProfile |
| `s1-08-privilege-escalation-blocked.png` | Thao tác vượt quyền bị chặn và Toast/response |

## Phụ lục B. Checklist sinh viên cần bổ sung

- [ ] Lớp, giảng viên, nhóm, ngày nộp.
- [ ] GitHub repository URL và commit hash.
- [ ] Frontend demo URL và Backend API URL.
- [ ] Ảnh thật cho các placeholder trong `screenshots/`.
- [ ] Kết quả kiểm thử Frontend bằng cả bốn tài khoản.
- [ ] Postman collection cập nhật và không chứa credential thật.
- [ ] Git log/commit evidence.
- [ ] Tự viết Mục 8 — Phân tích và đánh giá cá nhân.
- [ ] Xác minh Definition of Done trước khi nộp.
