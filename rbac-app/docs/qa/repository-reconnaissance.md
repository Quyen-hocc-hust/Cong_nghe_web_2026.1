# Repository Reconnaissance — QA Giai đoạn A

> Phạm vi: đọc source và tài liệu repository để lập bản đồ phục vụ QA. Không chạy test, không gọi API, không thay đổi backend/frontend. Nội dung dưới đây mô tả source đã đọc; những mục cần kiểm chứng runtime được ghi riêng ở phần 17.

## 1. Cấu trúc project

```text
rbac-app/
├── backend/
│   ├── middleware/auth.js
│   ├── models/{Permission,Role,User}.js
│   ├── routes/{auth,permissions,roles,users}.js
│   ├── test/api.test.js
│   ├── utils/{http,rbac}.js
│   ├── server.js
│   ├── seed.js
│   ├── package.json
│   ├── package.json.json       # duplicate manifest with differing versions
│   └── package-lock.json
├── docs/
│   ├── postman_collection.json
│   ├── screenshots/
│   ├── 20235410_NguyenNgocVanQuyen_QA_Report.md
│   └── 20235410_NguyenNgocVanQuyen_Sprint0.md
└── frontend/
    └── index.html
```

Không có README ở thư mục gốc. `backend/node_modules` hiện diện trong workspace nhưng không phải mã nguồn ứng dụng.

## 2. Cấu trúc Backend

- `server.js`: khởi tạo Express, CORS, JSON parser, health check, gắn router, kết nối MongoDB và mở cổng.
- `routes/`: endpoints xác thực, người dùng, vai trò và danh mục quyền.
- `middleware/auth.js`: xác thực Bearer JWT, nạp user/roles từ MongoDB, tính quyền hiệu lực và kiểm tra permission.
- `models/`: Mongoose schema cho User, Role, Permission.
- `utils/http.js`: response helpers, AppError, 404 và error handler.
- `utils/rbac.js`: validation/query helpers, privilege escalation và khóa bảo vệ super-admin cuối cùng.
- `seed.js`: upsert catalog quyền/system roles và tạo user seed nếu chưa tồn tại.
- `test/api.test.js`: integration suite dùng `node:test`, MongoDB riêng và HTTP server tạm.

## 3. Cấu trúc Frontend

`frontend/index.html` là ứng dụng React single-page trong một file, không có build pipeline/package manifest frontend. React 18, ReactDOM, Babel Standalone và Axios được nạp từ CDN; JSX được chuyển đổi trên trình duyệt.

Các khu vực/chức năng chính: login, hồ sơ cá nhân, danh sách/tạo/sửa/khóa/xóa mềm user, gán/gỡ role, danh sách/tạo/sửa/xóa role, xem/thay permissions, pagination, tìm kiếm/lọc, toast, modal, phục hồi session từ token. UI ẩn chức năng dựa trên `me.permissions`; API vẫn là lớp thực thi quyền thực tế. Frontend có API base URL trong source; cần xác minh giá trị hiện tại với môi trường chạy khi QA.

## 4. Danh sách toàn bộ API

`/health` nằm ngoài `/api/v1`. Các route dưới đây có prefix `/api/v1`; path có `:userId`, `:roleId` là tham số ObjectId.

| Method | Path | Mô tả / quyền cần có |
|---|---|---|
| GET | `/health` | Health check MongoDB, không cần token |
| POST | `/auth/tokens` | Đăng nhập, không cần token |
| GET | `/me` | Hồ sơ hiện tại, cần token hợp lệ |
| GET | `/users` | Danh sách/tìm/lọc users; `users:read` |
| POST | `/users` | Tạo user; `users:create`; gán role kèm theo còn cần `roles:assign` và quyền không vượt quyền actor |
| GET | `/users/:userId` | Chi tiết user; `users:read` |
| PATCH | `/users/:userId` | Cập nhật profile/status; `users:update` |
| DELETE | `/users/:userId` | Xóa mềm; `users:delete` |
| GET | `/users/:userId/roles` | Xem roles của user; `users:read` |
| PUT | `/users/:userId/roles/:roleId` | Gán role; `roles:assign` và actor phải có mọi permission của role đó |
| DELETE | `/users/:userId/roles/:roleId` | Gỡ role; `roles:assign`, chống tự gỡ và chống mất super-admin cuối |
| GET | `/roles` | Danh sách roles và userCount; `roles:read` |
| POST | `/roles` | Tạo custom role; `roles:create`, không thể cấp permission actor không có |
| GET | `/roles/:roleId` | Chi tiết role; `roles:read` |
| PATCH | `/roles/:roleId` | Chỉ cập nhật name/description; `roles:update` |
| DELETE | `/roles/:roleId` | Xóa role custom chưa được user active/locked sử dụng; `roles:delete` |
| GET | `/roles/:roleId/permissions` | Xem permission objects của role; `roles:read` |
| PUT | `/roles/:roleId/permissions` | Thay toàn bộ permission list của custom role; `roles:update`, kiểm tra escalation cả quyền thêm và gỡ |
| GET | `/permissions` | Danh mục permissions; `permissions:read` |

## 5. Middleware và chức năng

Express middleware toàn cục trong `createApp()`:

- **CORS (`cors`)**: chỉ khai báo origin trong `CORS_ORIGINS`; cho phép GET/POST/PUT/PATCH/DELETE/OPTIONS, headers Content-Type/Authorization, expose Location.
- **JSON parser (`express.json`)**: parse JSON, giới hạn body 100 KB.
- **Route authentication (`authenticate`)**: kiểm tra định dạng Bearer JWT và chữ ký HS256, kiểm tra `sub`, nạp User cùng roles mỗi request; từ chối user deleted (401) và locked (403).
- **Route authorization (`requirePermission`)**: kiểm tra mọi permission yêu cầu có trong `req.permissions`; thiếu trả 403.
- **`notFoundHandler`**: chuẩn hóa route không tồn tại thành 404 JSON.
- **`errorHandler`**: chuẩn hóa AppError, body JSON lỗi/quá lớn, Mongoose validation/cast, duplicate key và lỗi không lường trước thành response JSON; lỗi 500 được log phía server.

`/health` không đi qua auth. Router users/roles/permissions gọi `router.use(authenticate)` trước các route; auth router chỉ gắn authenticate cho `/me`.

## 6. Models và field chính

- **User** (`users`): `email` (unique, lowercase, trim), `fullName`, `phone` (nullable, định dạng E.164), `passwordHash` (select false), `status` (`active|locked|deleted`), `roles` (ObjectId ref Role), `lastLoginAt`, timestamps. API serialization bỏ passwordHash và internal `_id`/`__v`, trả `id`; roles được rút gọn khi populate.
- **Role** (`roles`): `code` (unique, immutable, regex chữ thường/số/gạch ngang), `name`, `description`, `isSystem` (immutable), `permissions` (mảng permission code), timestamps. JSON trả `id`, không trả `_id`/`__v`.
- **Permission** (`permissions`): `code` (unique), `resource`, `action`, `description`; JSON trả `id`, không trả `_id`/`__v`.

## 7. Authentication flow

1. Client gửi email/password tới `POST /api/v1/auth/tokens`.
2. Backend kiểm tra định dạng; tìm email đã chuẩn hóa, so bcrypt. Với email không tồn tại dùng dummy hash để giảm rò rỉ theo thời gian phản hồi.
3. User không hợp lệ/password sai trả `401 INVALID_CREDENTIALS`; account locked trả `403 ACCOUNT_LOCKED`.
4. Thành công ký JWT HS256 với payload `sub` là user id và `exp` theo `ACCESS_TOKEN_TTL`; cập nhật `lastLoginAt`. Response có `tokenType`, `accessToken`, `expiresIn`.
5. Client gửi `Authorization: Bearer <token>`. Mỗi request được verify JWT và đọc lại trạng thái/roles hiện thời từ DB, vì vậy thay đổi role có thể có hiệu lực với token đã cấp.
6. `GET /api/v1/me` trả hồ sơ cùng danh sách permissions hiệu lực. Frontend lưu token ở localStorage (theo source), gọi `/me` khi reload và xử lý 401 bằng xóa session/đưa về login.

## 8. RBAC flow

Permission code được lưu trong Role. `authenticate` populate các role của user, gộp permission, loại trùng và sort A-Z thành `req.permissions`. `requirePermission(...codes)` yêu cầu actor có tất cả codes được truyền.

Các thay đổi có thể cấp quyền (gán role, tạo role với permissions, thay permission list) gọi `assertNoEscalation`: actor phải sở hữu mọi permission đang được thêm/cấp. Khi thay permission list, kiểm tra cả permission được thêm lẫn bị gỡ. Role system không cho sửa permissions/xóa. User tự khóa/xóa bị cấm theo endpoint; tự gỡ role bị cấm. Các thao tác có thể làm giảm số super-admin active chạy dưới MongoDB collection mutex và kiểm tra `LAST_SUPER_ADMIN`.

## 9. Permission matrix

Ma trận theo role seed trong `seed.js` (quyền của custom role phụ thuộc cấu hình):

| Permission | Super-admin | User-manager | Auditor | Member |
|---|:---:|:---:|:---:|:---:|
| `users:read` | ✓ | ✓ | ✓ | — |
| `users:create` | ✓ | ✓ | — | — |
| `users:update` | ✓ | ✓ | — | — |
| `users:delete` | ✓ | — | — | — |
| `roles:read` | ✓ | ✓ | ✓ | — |
| `roles:create` | ✓ | — | — | — |
| `roles:update` | ✓ | — | — | — |
| `roles:delete` | ✓ | — | — | — |
| `roles:assign` | ✓ | ✓ | — | — |
| `permissions:read` | ✓ | ✓ | ✓ | — |

## 10. Response envelope / API contract

- JSON response dùng `Content-Type` thông thường của Express.
- Thành công đơn: body trực tiếp là object (ví dụ `/me`, login, detail, cập nhật).
- Danh sách: `{ "data": [...], "meta": { "page", "limit", "totalItems", "totalPages" } }`; một số endpoint role listing trả thêm `userCount` trong từng item. Danh sách roles của user và permissions của role dùng meta `{ totalItems }`.
- Tạo mới: HTTP 201, body object và header `Location`.
- Xóa/gán/gỡ thành công: HTTP 204, body rỗng.
- Lỗi: `{ "error": { "code": "...", "message": "...", "details": [{ "field", "issue", "message" }] } }`. Các status thường gặp: 400 validation/query, 401 authentication, 403 authorization, 404 resource/path, 409 conflict, 500 internal error; health unavailable trả 503.
- Pagination mặc định 20, giới hạn 1–100; permissions mặc định 100. Các query sort/filters chỉ chấp nhận whitelist của từng route.

## 11. Environment variables

| Biến | Dùng cho | Ghi chú |
|---|---|---|
| `MONGODB_URI` | Backend và seed | Bắt buộc |
| `JWT_SECRET` | Ký/xác minh access token | Bắt buộc, tối thiểu 16 ký tự; code khuyến nghị >=32 ký tự ngẫu nhiên |
| `ACCESS_TOKEN_TTL` | Thời hạn token, giây | Bắt buộc, số nguyên dương |
| `PORT` | Cổng HTTP | Không bắt buộc; mặc định 3001 |
| `CORS_ORIGINS` | Danh sách origin phân tách bằng dấu phẩy | Không bắt buộc; thiếu thì danh sách origin rỗng |
| `SEED_SUPER_ADMIN_PASSWORD` | Mật khẩu user super-admin seed | Bắt buộc khi chạy seed |
| `SEED_USER_MANAGER_PASSWORD` | Mật khẩu user user-manager seed | Bắt buộc khi chạy seed |
| `SEED_AUDITOR_PASSWORD` | Mật khẩu user auditor seed | Bắt buộc khi chạy seed |
| `SEED_MEMBER_PASSWORD` | Mật khẩu user member seed | Bắt buộc khi chạy seed |
| `MONGODB_URI_TEST` | Base URI cho integration test | Tùy chọn; mặc định `mongodb://127.0.0.1:27017`; test nối thêm database ngẫu nhiên |

**Lưu ý cấu hình nhạy cảm:** file tên `.env.example` trong repository chứa giá trị trông như thông tin kết nối/secret và mật khẩu seed; đồng thời tên biến seed trong file đó không trùng tên mà `seed.js` yêu cầu (`SEED_ADMIN_PASSWORD`/`SEED_MANAGER_PASSWORD` so với `SEED_SUPER_ADMIN_PASSWORD`/`SEED_USER_MANAGER_PASSWORD`). Không sao chép giá trị đó vào báo cáo. Cần xác minh và xử lý an toàn trước khi chia sẻ/deploy; nếu các giá trị là thật, xem như đã lộ.

## 12. Startup commands

Từ `backend/`, sau khi cấu hình môi trường và MongoDB:

```bash
npm install
npm start
```

`npm start` chạy `node server.js`; server validate env, kết nối MongoDB trước rồi mới listen. Cổng mặc định 3001. Chế độ watch: `npm run dev`.

Frontend là file HTML độc lập; source không định nghĩa script build/dev. Cách phục vụ file và API base URL cần xác minh theo môi trường triển khai.

## 13. Seed commands

Từ `backend/`:

```bash
npm run seed
```

Seed cần `MONGODB_URI` và đủ bốn biến mật khẩu nêu ở phần 11; password phải tối thiểu 8 ký tự, có chữ hoa, số và ký tự đặc biệt. Seed upsert 10 permissions, đồng bộ bốn system roles, tạo user nếu chưa có; nếu user đã tồn tại thì không ghi đè password/status, chỉ đảm bảo có role tương ứng. Lệnh không tự xóa dữ liệu cũ.

## 14. Test commands

Từ `backend/`:

```bash
MONGODB_URI_TEST=mongodb://127.0.0.1:27017 node --test test/
```

Hoặc chỉ định URI test riêng. Test chạy seed bằng các password test, tạo DB có tên ngẫu nhiên, chạy app trên cổng ephemeral và drop database khi hoàn tất. Cần MongoDB có thể truy cập. `package.json` hiện không có script `test`, vì vậy `npm test` không được định nghĩa.

## 15. Postman overview

Collection `docs/postman_collection.json` là Postman Collection v2.1, đặt `baseUrl` gồm `/api/v1`, token lấy sau login và các ID/email/password qua Postman Environment. Các nhóm: Authentication, Users, User Roles, Roles, Role Permissions, Permissions, Negative tests. Có request cho CRUD chính, query, self-action, missing permission, privilege escalation, resource not found, last-super-admin, system role protection và role-in-use. Ghi chú trong collection yêu cầu chạy negative/destructive requests trên database test và không commit credential thật.

## 16. Existing test coverage

`backend/test/api.test.js` có 22 test case theo `node:test`, bao phủ:

- Seed idempotence, số permission/system role/user.
- Login, cấu trúc JWT, `/me`, sai password, auth thiếu/sai quyền.
- User list pagination/search/filter/sort; create validation/default member/role assignment; detail; patch/status; self-lock; soft-delete; role assignment/unassignment; privilege escalation.
- Role list/userCount; create/validation/duplicate; detail/patch; permission replacement, bảo vệ system role; escalation khi thêm/gỡ permission; delete role và role-in-use.
- Permission catalog filter/sort/pagination/authorization.
- Last-super-admin tuần tự/đồng thời và tính loại trừ của mutex.

Coverage đọc từ source không chứng minh test hiện đang pass; QA report có ghi nhận 22/22 ở một lần chạy trước đó. Chưa thấy test trực tiếp cho UI automation, CORS/health đầy đủ, nhiều nhánh parser/error handler hoặc mọi edge case của API.

## 17. Những điểm cần xác minh thêm khi QA

1. Xác minh và chuẩn hóa tên biến seed giữa `.env.example` và `seed.js`; chạy seed chỉ trên DB được chỉ định.
2. Kiểm tra `.env.example`/Git history/remote để xác định credential-looking values có phải secret thật không; rotate/revoke nếu có nguy cơ lộ. Không ghi giá trị secret vào issue/log/báo cáo.
3. Xác minh URI API trong frontend, origin thực tế và `CORS_ORIGINS`; thiếu biến có thể làm browser không gửi được cross-origin request.
4. Chạy test trong DB cách ly, xác nhận test drop đúng DB và xử lý được khi test fail giữa chừng.
5. Thử các luồng UI bằng đủ bốn seeded roles; QA report hiện đánh dấu phần frontend chưa xác nhận.
6. Xác minh response/Location, pagination, status codes, validation details và quyền runtime so với Postman collection.
7. Kiểm tra thông tin package lock/manifest và cài đặt Node version hỗ trợ; `engines.node` trong manifest chính ghi `^>=18` có cú pháp range đáng ngờ.
8. Kiểm tra health behavior khi MongoDB disconnect và khi app vừa khởi động; kiểm tra shutdown khi còn request.
9. Kiểm tra race giữa gán role và xóa role, và hành vi mutex hết TTL hoặc giữ khóa quá thời gian.
10. Xác minh ảnh/screenshots và QA report có phản ánh phiên bản source hiện tại hay chỉ là bằng chứng lịch sử.

## 18. Rủi ro hoặc bug tiềm năng từ source review

Các mục dưới đây là rủi ro suy ra từ code, chưa tái hiện bằng runtime:

- **Credential/secret trong `.env.example`:** có giá trị kết nối MongoDB, JWT secret và password seed dạng rõ. Nếu còn hiệu lực hoặc đã commit/chia sẻ, có thể dẫn tới truy cập trái phép; cần xử lý như secret bị lộ cho tới khi xác minh.
- **Seed env mismatch:** `.env.example` dùng `SEED_ADMIN_PASSWORD`/`SEED_MANAGER_PASSWORD`, nhưng seed script đòi `SEED_SUPER_ADMIN_PASSWORD`/`SEED_USER_MANAGER_PASSWORD`; thao tác theo file ví dụ có thể fail-fast.
- **Package metadata không nhất quán:** hai manifest khác dependency versions; manifest chính ghi engine range `^>=18` đáng ngờ. Cài phụ thuộc hoặc hành vi runtime có thể khác giữa môi trường.
- **Frontend phụ thuộc CDN/Babel runtime:** nếu CDN không truy cập được, UI không khởi chạy; không thấy bundling/lockfile frontend.
- **Email đã soft-delete vẫn unique:** user deleted không giải phóng email và tạo lại cùng email trả conflict. Đây có thể là chủ đích, nhưng UX/chính sách cần xác nhận.
- **Role deletion có khe race:** code kiểm tra user count trước khi xóa rồi dọn tham chiếu sau; request gán role chạy đồng thời có thể tạo trạng thái cạnh tranh. QA report cũng nêu giới hạn này.
- **Mutex super-admin có TTL cố định:** lock hết hạn sau 10 giây, trong khi hàm thao tác không gia hạn; tác vụ DB kéo dài hơn TTL có thể cho phép một tiến trình khác lấy khóa. Cần kiểm tra trong môi trường phù hợp.
- **Không có test script trong package.json:** lệnh quen thuộc `npm test` sẽ không chạy suite; cần dùng `node --test` như tài liệu.
- **CORS origin rỗng nếu bỏ `CORS_ORIGINS`:** cần xác minh thư viện/triển khai và cấu hình; frontend ở origin khác có thể bị chặn.
- **Frontend ẩn quyền chỉ là UX:** endpoint bảo mật phụ thuộc middleware backend; kiểm thử phải xác nhận API từ chối caller thiếu quyền, không chỉ nhìn nút UI.

