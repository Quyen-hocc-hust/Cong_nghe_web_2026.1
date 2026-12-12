# QA Test Plan — RBAC App (Giai đoạn B)

## Current Review Status

Trạng thái dưới đây phản ánh CONTEXT UPDATE Sprint 2 mới nhất được cung cấp cho QA. Đây là trạng thái review, không phải kết quả chạy test hay nghiệm thu Sprint 2.

| Phạm vi | Reference status | SHA tham chiếu |
|---|---|---|
| Baseline (`main`) | Reference | `c3fbda77c0e82cf1bef46b17f8105f06cfb47ecf` |
| Backend (`fix/backend-hardening-s2`) | **Pre-final reference SHA; pending final validated commit (N1 patch)** | `9631939ce1a5776305357f22a5ebf6544d68b581` |
| Frontend (`fix/frontend-hardening-s2`) | **Pre-final reference SHA; pending final validated commit (F4 browser test)** | `aa78a92fc863f2d2774e839ba8a8306d547d6ed6` |
| QA branch (`test/docs/final-delivery-s2`) | Current documentation HEAD | `c5cbc4e5439d6c2b766844828dcfc015f883da63` |
| Integration | **BLOCKED** | Pair verification requires final AI-1/AI-2 SHAs |

*Pre-final reference SHAs — Subject to replacement when AI-1/AI-2 deliver final validated commits.*

Các hạng mục **F1, F4, F5, N1 và Integration** đều đang **PENDING** commit cuối hoặc thực thi thực tế. Các SHA pre-final chỉ để tham chiếu, không chứng minh test đã chạy. Không ghi nhận PASS cho Sprint 2 trước khi checkout đúng SHA cuối, chạy regression và xác minh cặp backend/frontend.

## Mục tiêu và phạm vi

Tài liệu này lập kế hoạch kiểm thử dựa trên `docs/qa/repository-reconnaissance.md`, source backend, `backend/test/api.test.js` và Postman collection. Đây là kế hoạch, không phải kết quả chạy. Không có test mới được tạo/chạy trong giai đoạn lập tài liệu.

**Trong phạm vi:** API v1 và health check; authentication/authorization; CRUD user/role; quyền; validation và error contract; các luồng RBAC và ngăn privilege escalation; regression frontend theo role; API regression; seed/startup/test environment ở mức cấu hình.

**Ngoài phạm vi hiện tại:** kiểm thử tải/benchmark, pentest chuyên sâu, accessibility audit đầy đủ, kiểm thử hạ tầng/cloud và kiểm thử giao diện trên nhiều trình duyệt/thiết bị. Có thể bổ sung khi có yêu cầu và môi trường.

**Quy ước:** Priority `P0` = chặn phát hành/an toàn dữ liệu; `P1` = luồng chính; `P2` = nhánh phụ/độ bền. Preconditions viết tắt: `DB` = MongoDB test riêng đã seed; `SA` = super-admin; `UM` = user-manager; `AU` = auditor; `MEM` = member; `IDs` = user/role IDs hợp lệ trên DB test. Không dùng database production cho case thay đổi hoặc xóa dữ liệu.

## Test cases

### Authentication

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| AUTH-01 | Login hợp lệ | DB; account active có password đúng | POST `/api/v1/auth/tokens` với `grantType=password`, email/password hợp lệ | 200; có `tokenType=Bearer`, `accessToken`, `expiresIn`; cập nhật `lastLoginAt` | P0 | Yes |
| AUTH-02 | Sai password/email không tồn tại | DB | Login với password sai, rồi email chưa tồn tại | Cả hai trả 401 `INVALID_CREDENTIALS`; không phát token | P0 | Yes |
| AUTH-03 | Input login thiếu/sai định dạng | DB | Gửi thiếu email/password, email sai định dạng, password quá dài | 400 `VALIDATION_ERROR`; `details` chỉ rõ field/issue | P1 | Yes |
| AUTH-04 | Phân biệt ba lỗi 401 | DB; token giả và JWT hết hạn có thể tạo | GET `/me` không Authorization, với token malformed/forged, rồi với JWT hợp lệ chữ ký nhưng hết hạn | 401 lần lượt `UNAUTHENTICATED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`; envelope hợp lệ; không trả dữ liệu user | P0 | Yes |
| AUTH-05 | User locked/deleted | DB; account phụ | Lock account rồi login và gọi API với token cũ; soft-delete account khác rồi gọi `/me` | Locked bị từ chối `ACCOUNT_LOCKED` (403); deleted bị từ chối (login 401 hoặc API 401) | P0 | Yes |
| AUTH-06 | `/me` profile an toàn | DB; token active | GET `/api/v1/me` | 200; roles/permissions đúng; không lộ `passwordHash`, `_id`, `__v`; permissions A-Z | P1 | Yes |
| AUTH-07 | Token TTL và claims | DB; TTL test ngắn | Login, decode token và kiểm tra claims; chờ hết hạn trong môi trường test nếu cần | HS256; payload chỉ gồm `sub`, `iat`, `exp`; TTL tương ứng cấu hình | P1 | Yes |
| AUTH-08 | `grantType` bắt buộc và đúng giá trị | DB; account active | Login thiếu `grantType`, gửi giá trị khác `password`, rồi gửi đúng `password` | Hai request sai bị từ chối 400 theo validation contract; chỉ `grantType=password` được cấp token 200 | P0 | Yes |

### Authorization

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| AUTHZ-01 | Thiếu token | DB | Gọi từng nhóm protected endpoints không token | 401 `UNAUTHENTICATED`; không có side effect | P0 | Yes |
| AUTHZ-02 | Thiếu permission | DB; token MEM | Gọi users/roles/permissions endpoints | 403 `FORBIDDEN`; không có side effect | P0 | Yes |
| AUTHZ-03 | Permission cần đủ tất cả | DB; actor có một trong nhiều permission được yêu cầu (nếu route nhiều code) | Gọi route yêu cầu nhiều code | 403 nếu thiếu bất kỳ permission nào | P1 | Yes |
| AUTHZ-04 | Trạng thái locked/deleted được đọc lại mỗi request | DB; token cấp trước khi thay trạng thái | Khóa/xóa account sau khi token đã phát; gọi endpoint protected | Request kế tiếp bị từ chối; không dựa vào claims cũ | P0 | Yes |
| AUTHZ-05 | API enforcement độc lập UI | DB; MEM/AU | Gửi request trực tiếp bằng HTTP đến endpoint mà UI ẩn | Backend trả 403; không thay đổi dữ liệu | P0 | Yes |

### User Management

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| USER-01 | List, pagination, search, filter, sort | DB; AU hoặc SA; users mẫu | GET `/users` với page/limit, q, status, roleId, sort; thử query sai | 200; đúng items/meta/sort/filter; invalid query 400 | P1 | Yes |
| USER-02 | Create user mặc định | DB; SA/UM; role `member` seeded | POST `/users` với profile/password hợp lệ không roleIds | 201 + Location; user được gán member; không lộ hash | P0 | Yes |
| USER-03 | Create user và assign role | DB; SA/UM; role phù hợp | POST `/users` có roleIds | 201; role đúng; actor cần roles:assign và không cấp quyền vượt actor | P0 | Yes |
| USER-04 | Get user và roles | DB; AU; ID tồn tại | GET `/users/:userId` và `/users/:userId/roles` | 200, schema đúng; role list sort theo code; deleted/unknown ID trả 404 | P1 | Yes |
| USER-05 | Patch profile/status | DB; SA/UM; target khác actor | PATCH email/fullName/phone; lock rồi unlock | 200; chỉ field được phép đổi; status active/locked được phản ánh | P1 | Yes |
| USER-06 | Self actions | DB; SA có `users:update/delete`, `roles:assign` | Tự lock, tự delete, tự unassign role | 403 `SELF_ACTION_FORBIDDEN`; record vẫn nguyên | P0 | Yes |
| USER-07 | Soft delete semantics | DB; SA; user phụ | DELETE user; thử đọc/login/list/create lại cùng email | 204; sau đó API user coi như không tồn tại; email vẫn bị unique/conflict | P1 | Yes |
| USER-08 | Assign/unassign idempotent | DB; UM và target/role | Gọi PUT cùng role lặp lại, DELETE lặp lại | 204 mọi lần; không sinh role trùng; lần gỡ không làm lỗi | P1 | Yes |
| USER-09 | Last active super-admin | DB; có 1 và 2 super-admin active | Thử lock/delete/unassign super-admin cuối; thử request đồng thời khi có hai admin | 409 `LAST_SUPER_ADMIN` khi làm mất admin cuối; tối đa một thao tác cạnh tranh làm giảm admin thành công | P0 | Yes |

### Role Management

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| ROLE-01 | List, tìm kiếm, sắp xếp roles và userCount | DB; AU/SA; roles có tên khác nhau | GET `/roles` mặc định, với `q`, và với `sort` tăng/giảm dần | 200; `q` lọc theo contract; mặc định sort `name`; sort được yêu cầu phản ánh đúng thứ tự; userCount đếm active/locked, không đếm deleted | P1 | Yes |
| ROLE-02 | Create custom role | DB; SA | POST role hợp lệ có/không permissions | 201 + Location; `isSystem=false`; permission trùng được loại; không cấp quyền vượt actor | P0 | Yes |
| ROLE-03 | Role code unique/format | DB; SA | Tạo role trùng code, code uppercase/ký tự lạ/quá ngắn hoặc dài | Conflict duplicate code; invalid format trả 400 | P1 | Yes |
| ROLE-04 | Get/Patch role | DB; SA/AU; custom role | GET detail; PATCH name/description; thử PATCH code/permissions/isSystem | GET/PATCH hợp lệ 200; field ngoài allowlist 400; unknown ID 404 | P1 | Yes |
| ROLE-05 | Delete role guards | DB; SA; system, in-use và unused custom role | DELETE system role, role gán active/locked user, role rảnh | System 409 `SYSTEM_ROLE_PROTECTED`; in-use 409 `ROLE_IN_USE`; role rảnh 204 và tham chiếu treo được dọn | P0 | Yes |
| ROLE-06 | Cạnh tranh delete và assignment | DB; SA; custom role | Đồng thời assign role vào user và delete role | Không để user tham chiếu role đã xóa/không nhất quán; xác định kết quả được hỗ trợ | P1 | Yes |
| ROLE-07 | Validation query roles | DB; AU | Gửi `q` rỗng/quá ngắn, `sort` không hỗ trợ hoặc sai định dạng, query lặp và pagination ngoài giới hạn | Query sai trả 400 `INVALID_QUERY_PARAMETER` với field detail; query hợp lệ được chấp nhận | P1 | Yes |

### Permission Management

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| PERM-01 | Permission catalog | DB; AU/SA | GET `/permissions` mặc định, resource filter, sort code/resource, pagination | 200; dữ liệu, sort/filter/meta chính xác | P1 | Yes |
| PERM-02 | Permission query validation | DB; AU | Gửi sort không hỗ trợ, resource rỗng, pagination sai/ngoài giới hạn, query lặp | 400 `INVALID_QUERY_PARAMETER`; lỗi có field detail | P1 | Yes |
| PERM-03 | Read role permissions | DB; AU; system/custom role | GET `/roles/:roleId/permissions` | 200 list Permission objects đã sort, meta totalItems đúng | P1 | Yes |
| PERM-04 | Replace custom-role permissions | DB; SA; custom role | PUT permissions; thử [] và code trùng | 200; toàn bộ danh sách được thay thế; codes chuẩn hóa/loại trùng | P0 | Yes |
| PERM-05 | Permission code missing/invalid | DB; SA | PUT/POST role với permission code không có, sai kiểu hoặc phần tử rỗng | 400 `PERMISSION_NOT_FOUND` hoặc `VALIDATION_ERROR`; state không đổi | P1 | Yes |
| PERM-06 | System role permission protection | DB; SA; seeded role | PUT permissions cho super-admin/member | 409 `SYSTEM_ROLE_PROTECTED`; state nguyên vẹn | P0 | Yes |

### RBAC

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| RBAC-01 | Seed permission matrix | DB seeded | Đăng nhập bốn role và so `/me.permissions` với matrix | Quyền khớp source seed, sort A-Z; member không có quyền quản trị | P0 | Yes |
| RBAC-02 | Quyền tổng hợp nhiều role | DB; user có hai role tùy chỉnh | Gọi `/me`, gọi endpoint chỉ được một role cấp | Permissions union, không trùng; authorization thành công đúng quyền | P1 | Yes |
| RBAC-03 | Ngăn escalation khi gán role | DB; actor thiếu permission của role đích | PUT user role hoặc create user roleIds với role mạnh hơn actor | 403 `PRIVILEGE_ESCALATION`; user roles không đổi | P0 | Yes |
| RBAC-04 | Ngăn escalation khi tạo/chỉnh role | DB; actor có roles:create/update nhưng thiếu code permission thử cấp | POST role; PUT permissions thêm và gỡ code actor không có | 403 `PRIVILEGE_ESCALATION`; role không đổi/không được tạo | P0 | Yes |
| RBAC-05 | Permission động sau thay role | DB; user đã có token | Thêm/gỡ role hoặc đổi permissions role; gọi API bằng token cũ | Quyền mới được đọc từ DB mỗi request và có hiệu lực ngay theo thiết kế | P0 | Yes |
| RBAC-06 | Optimistic concurrency permissions | DB; custom role; hai actor/request | Hai lần PUT đồng thời dựa cùng state cũ | Một cập nhật thành công; request xung đột trả 409 `CONFLICT`; không mất cập nhật âm thầm | P1 | Yes |

### Validation

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| VAL-01 | User profile fields | DB; SA | Thử email sai, tên rỗng/quá dài, phone sai/null, body rỗng | 400 `VALIDATION_ERROR`; chi tiết field chính xác; không ghi dữ liệu | P1 | Yes |
| VAL-02 | Password policy | DB; SA | Create user password thiếu chữ hoa/số/ký tự đặc biệt, ngắn hoặc >128 | Weak/invalid trả 400; password hợp lệ được hash, không trả lại | P0 | Yes |
| VAL-03 | Unknown/disallowed fields | DB; SA | Thêm field tùy ý vào POST/PATCH user/role | 400 `FIELD_NOT_ALLOWED`/`VALIDATION_ERROR`; không mass assign field nhạy cảm | P0 | Yes |
| VAL-04 | IDs/body shape | DB; SA | Sai ObjectId, body array/string/null, roleIds sai cấu trúc | Status/code đúng theo contract (ID resource 404; body/query invalid 400) | P1 | Yes |
| VAL-05 | Pagination/sort boundaries | DB; AU | page 0/âm/không số/quá lớn; limit 0/101; sort lạ | 400 `INVALID_QUERY_PARAMETER`; giá trị biên hợp lệ được chấp nhận | P1 | Yes |
| VAL-06 | Search escaping | DB; AU; dữ liệu có ký tự regex | q dưới 2 ký tự; q chứa regex metacharacters | q ngắn bị từ chối; metacharacters được tìm literal, không mở rộng regex | P2 | Yes |

### Error Handling

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| ERR-01 | Common error envelope | DB | Gây lỗi AppError 400/401/403/404/409 | JSON `{error:{code,message,details}}`; HTTP status khớp; details là array | P0 | Yes |
| ERR-02 | Unknown route | App chạy | GET path không tồn tại | 404 `NOT_FOUND` theo envelope | P1 | Yes |
| ERR-03 | Malformed/oversized JSON | App chạy | Gửi JSON hỏng; body lớn hơn 100 KB | 400 `VALIDATION_ERROR`; issue `INVALID_JSON` hoặc `TOO_LARGE`; không crash | P1 | Yes |
| ERR-04 | Mongoose/cast/duplicate errors | DB | Gây validation model, cast và duplicate key qua API | 400/409 contract; không trả stack/DB detail | P1 | Yes |
| ERR-05 | Unexpected server error | Test harness có thể tạo lỗi không lường trước | Trigger lỗi nội bộ | 500 `INTERNAL_ERROR`; response không lộ stack/secret; server tiếp tục phục vụ request | P0 | Yes |
| ERR-06 | Health readiness | MongoDB connected/disconnected | GET `/health` trong hai trạng thái | 200 `{status:"ok"}` khi connected; 503 `SERVICE_UNAVAILABLE` khi chưa sẵn sàng | P1 | Yes |

### Security

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| SEC-01 | Password/token secrecy | DB; login/create user | Kiểm tra mọi response user/login, log lỗi test | Không lộ password, passwordHash, JWT secret hoặc stack trace | P0 | Yes |
| SEC-02 | JWT verification | DB; secret test | Gửi token sai chữ ký, sai algorithm, malformed, expired, sub không hợp lệ | Tất cả bị từ chối 401; không chấp nhận algorithm ngoài HS256 | P0 | Yes |
| SEC-03 | Brute force/rate limiting | App test | Thử nhiều login sai ở nhịp cao | Xác định có/không rate limiting; nếu yêu cầu bảo vệ, kết quả hiện tại là gap cần xử lý | P1 | No |
| SEC-04 | CORS allow/deny | App; origins đã cấu hình | Preflight/request từ origin allowed và origin lạ | Allowed origin nhận CORS headers; origin lạ không được cấp quyền CORS | P1 | Yes |
| SEC-05 | Mass assignment / privilege escalation | DB; actor không phải SA | Gửi `status`, `roles`, `passwordHash`, `isSystem` hoặc permissions trái phép qua field whitelist | Bị từ chối; không đổi trạng thái/role/hash/protected fields | P0 | Yes |
| SEC-06 | Secret hygiene | Read-only repo/config review | Kiểm tra `.env`, `.env.example`, Git-tracked files/history theo quy trình an toàn | Không có secret thật commit; nếu từng có thì rotate/revoke; không in secret vào artifact/log | P0 | No |
| SEC-07 | Content/query injection | DB | Search với regex metacharacters; gửi payload operator trong query/body | Không biến thành regex/operator ngoài ý muốn; response không có data ngoài filter | P1 | Yes |

### Frontend Regression

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| FE-01 | Login/logout/session restore | Frontend và API reachable; account test | Login; reload; logout; reload lại | Session khôi phục qua `/me`; logout xóa token và quay về login; lỗi token đưa user về trạng thái chưa đăng nhập | P0 | Yes |
| FE-02 | Role-based navigation | Bốn seeded account | Đăng nhập từng role và so tabs/nút với permission matrix | SA/UM/AU/MEM chỉ thấy chức năng tương ứng; member chỉ thấy hồ sơ | P0 | Yes |
| FE-03 | User list operations | SA/UM/AU | Search/filter/pagination; mở detail; tạo/sửa/khóa/xóa theo quyền | UI state đúng API; thao tác cấm không hiện hoặc có thông báo phù hợp; bảng reload đúng | P1 | Yes |
| FE-04 | User role assignment | UM/SA và target | Gán/gỡ role, lặp thao tác, thử escalation/self-unassign | Modal và toast phản ánh API; lỗi không làm UI giả báo thành công | P0 | Yes |
| FE-05 | Role and permission screens | SA; AU; custom/system roles | Tạo role, xem permission, chỉnh custom permissions, thử system role | Catalog render; system role read-only; custom role update/refetch quyền đúng | P1 | Yes |
| FE-06 | Validation and error UX | Frontend/API; form test | Submit invalid input; API trả 401/403/409/5xx/network error | Field errors/toast hiển thị; không mất form không cần thiết; 401 kết thúc session đúng | P1 | Yes |
| FE-07 | Modal/focus/keyboard regression | Browser automation | Mở/đóng modal, tab qua controls, xác nhận background bị inert và focus phục hồi | Modal dùng được bằng bàn phím; focus không lọt ra nền; focus trả về opener | P2 | Yes |
| FE-08 | CDN/network failure | Chặn CDN hoặc offline profile | Mở trang khi CDN unavailable; mất mạng khi API đang dùng | Ghi nhận thông báo/khả năng phục hồi; UI không treo không giải thích | P2 | Yes |

### API Regression

| Test ID | Feature | Preconditions | Test Steps | Expected Result | Priority | Automation Candidate |
|---|---|---|---|---|---|---|
| API-01 | Route contract smoke | DB; seeded accounts | Gọi toàn bộ routes với account có quyền | Method/path, status, body shape, Location/204 khớp contract | P0 | Yes |
| API-02 | Response schema regression | DB | Snapshot/validate schemas cho auth, user, role, permission, list, error | Field naming/envelopes ổn định; không rò `_id`, `__v`, passwordHash | P1 | Yes |
| API-03 | Postman collection parity | Postman env dùng DB test | Chạy request collection theo thứ tự phù hợp | Requests hoạt động với contract hiện tại; không dùng production credentials/data | P1 | Yes |
| API-04 | Seed repeatability | Disposable DB; đủ seed env | Chạy seed hai lần, so counts/role definitions/account state | Không tạo trùng; 10 permission/4 system role; không ghi đè password/status user tồn tại | P1 | Yes |
| API-05 | CORS, health, unknown endpoint | App; DB state điều khiển được | Smoke health, preflight, unknown path, DB disconnected | Status/envelope đúng; app không nhận request protected trước khi DB connect | P1 | Yes |
| API-06 | Concurrency and cleanup regression | DB isolated | Chạy đồng thời role permissions update, last-admin operations, role deletion/assignment | Không mất cập nhật/vi phạm invariant; cleanup test DB kể cả khi fail | P0 | Yes |

### Sprint 2 Planned Cases — PENDING / NOT RUN

Các case dưới đây là kế hoạch cho phiên bản Sprint 2 thực tế. Chưa có kết quả execution hoặc screenshot Sprint 2.

| Test ID | Planned case | Steps / expected assertion | Status |
|---|---|---|---|
| T08 | Weak password API contract | POST `/api/v1/users` với mật khẩu yếu; assert HTTP `400`, `error.code === "VALIDATION_ERROR"`, và có ít nhất một `error.details[].issue === "WEAK_PASSWORD"`. Collection hiện có assertion top-level cũ; ghi TODO cập nhật collection/script ở phase được phép, không sửa trong Phase 1. | PENDING |
| AUTH-04 | Ba loại lỗi xác thực 401 | So sánh no-token → `UNAUTHENTICATED`, malformed/forged token → `INVALID_TOKEN`, signed expired JWT → `TOKEN_EXPIRED`; kiểm tra đúng status/envelope và không lộ user data. | PENDING |
| AUTH-08 | `grantType` bắt buộc | Thiếu `grantType` và gửi giá trị khác `password` phải bị validation từ chối; chỉ `grantType=password` được cấp token. | PENDING |
| ROLE-01 / ROLE-07 | `GET /api/v1/roles` search, sort và validation | Thử `q`, `sort` hợp lệ, sort mặc định `name`, tham số sai/thiếu định dạng/lặp và pagination biên; query sai mong đợi 400 `INVALID_QUERY_PARAMETER`. **TODO / Finding:** source snapshot hiện có trên QA branch chỉ parse pagination và sort cố định theo `isSystem/code`; xác minh hỗ trợ `q`, sort theo `name` và error contract trên SHA backend cuối trước khi chạy. | PENDING |
| T23 | Concurrency — BR-04 Last Super Admin và race F1/F3 | Với 1 active Super Admin, thử các thao tác làm mất quyền cuối và xác nhận invariant được bảo vệ. Với 2 active Super Admin, chạy đồng thời các thao tác lock/delete/unassign; nhiều nhất một thao tác có thể làm giảm số admin và sau cùng vẫn còn ít nhất một active Super Admin. Chạy đồng thời assign role và delete cùng role; xác nhận kết quả được kiểm soát, không có user tham chiếu role đã xóa hoặc state mồ côi. Ghi status, error code, state trước/sau và cleanup. | PENDING |
| T24 | Frontend — F5 stale 401, F4 focus trap, N1 `users:update` | Phát sinh stale 401 trong session và xác nhận guard xử lý session/điều hướng nhất quán, không lặp request hoặc báo thành công giả. Mở modal, dùng Tab/Shift+Tab để xác nhận focus không thoát nền, đóng modal và xác nhận focus trở về opener. Dùng actor có/không có `users:update` với tài khoản Super Admin N1; đối chiếu action UI/API và state, đồng thời xác nhận thao tác không thể vi phạm BR-04. | PENDING |

### TODO / Findings giữ lại cho Phase 2

- API contract T08 đã xác định ở trên; Postman collection và test scripts không được sửa trong Phase 1. Cập nhật assertion rồi chạy lại chỉ ở phase được phép.
- Trên source snapshot QA hiện có, login chưa validate `grantType`; middleware trả `UNAUTHORIZED` cho các trường hợp thiếu/sai/hết hạn token; `GET /roles` chưa xử lý `q`/`sort`. Đây là finding tĩnh của snapshot, không phải kết luận về SHA cuối từ AI-1. Đối chiếu source/runtime khi nhận final SHA.
- T23/T24 và mọi hạng mục F1/F3/F4/F5/N1 chỉ chuyển khỏi `PENDING` khi chạy trên commit cuối có SHA ghi nhận và evidence thực tế.

## Test case hiện đã có trong `backend/test/api.test.js`

Danh sách dưới đây lấy theo tên/ý định các `test(...)` trong source. Đây là coverage được khai báo, không phải xác nhận đã chạy pass.

| # | Test hiện có | Nhóm chính |
|---:|---|---|
| 1 | `seed idempotent: chạy lại không tạo trùng, đúng 10 permissions / 4 system roles` | API Regression / Seed |
| 2 | `auth: login 200, JWT chỉ có sub, /me trả permissions A-Z, sai mật khẩu 401` | Authentication |
| 3 | `requirePermission: không token 401; thiếu quyền 403 FORBIDDEN` | Authorization |
| 4 | `GET /users: phân trang, tìm kiếm, lọc, sắp xếp, validate query` | User Management / Validation |
| 5 | `POST /users: tạo mặc định gán member, 201 + Location, không lộ passwordHash` | User Management |
| 6 | `POST /users: validation (WEAK_PASSWORD, FIELD_NOT_ALLOWED, email, phone, roleIds)` | Validation / User Management |
| 7 | `POST /users: roleIds cần roles:assign, chống leo thang` | RBAC / User Management |
| 8 | `GET /users/:id: 200 / 404 USER_NOT_FOUND (id sai định dạng cũng 404)` | User Management |
| 9 | `PATCH /users/:id: chỉ fullName/phone/email/status; kiểm tra lỗi` | User Management / Validation |
| 10 | `PATCH /users/:id: tự khóa bị cấm; khóa user -> login 403, token cũ 403; mở khóa lại` | Authentication / Authorization |
| 11 | `DELETE /users/:id: xóa mềm; tự xóa bị cấm; user deleted = không tồn tại, email vẫn unique` | User Management / Security |
| 12 | `PUT/DELETE /users/:id/roles/:roleId: idempotent, 204, 404, quyền` | User Management / RBAC |
| 13 | `Privilege escalation khi gán/gỡ role; không tự gỡ role của mình` | RBAC / Authorization |
| 14 | `GET /roles: phân trang + userCount (chỉ user chưa deleted)` | Role Management |
| 15 | `POST /roles: 201+Location, validation, trùng code, permission không tồn tại, isSystem bị chặn` | Role Management / Validation |
| 16 | `GET/PATCH /roles/:id: chỉ name & description; 404` | Role Management |
| 17 | `GET/PUT /roles/:id/permissions: trả Permission objects, thay toàn bộ, system role bị bảo vệ` | Permission Management |
| 18 | `Privilege escalation khi sửa permissions của role (cả quyền thêm lẫn bớt)` | RBAC |
| 19 | `DELETE /roles/:id: system role 409, role đang dùng 409, role rảnh 204` | Role Management |
| 20 | `GET /permissions: lọc resource, sắp xếp, meta, validate` | Permission Management |
| 21 | `LAST_SUPER_ADMIN: tuần tự và đồng thời (không dùng transaction)` | RBAC / Security |
| 22 | `withSuperAdminLock: loại trừ lẫn nhau (không có 2 vùng găng chạy cùng lúc, không mất cập nhật)` | RBAC / Concurrency |

## Coverage Gaps — Test còn thiếu hoặc cần mở rộng

Các test trong bảng kế hoạch chưa được liệt kê trong suite trên, hoặc mới chỉ có coverage một phần:

- Authentication: email format/missing fields/password length; malformed scheme; forged/wrong algorithm/expired token; `/me` không lộ mọi internal fields; kiểm tra TTL và deleted account bằng token cũ.
- Authorization: ma trận đủ bốn seeded roles qua toàn bộ routes; kiểm tra no-side-effect sau 401/403; middleware yêu cầu nhiều permission cùng lúc nếu có route như vậy.
- User: duplicate email khi create/update, boundary phone/name, status giá trị lạ, cập nhật email normalization; lỗi DB race khi duplicate; khóa và login hiện có nhưng nên tách/bao phủ thêm mọi endpoint khi locked.
- Role: boundary code/name/description, patch rỗng/type invalid, unknown fields đầy đủ; count của locked/deleted; race role delete với role assignment; optimistic concurrency conflict hiện chưa có test route-level.
- Permission: resource rỗng, sort resource asc/desc, query lặp, boundary pagination, permission entry sai kiểu/rỗng, duplicate codes ở PUT và response schema đầy đủ.
- RBAC: quyền động sau chỉnh role/user role với cùng JWT; gán role có permission rỗng/đã gán; tạo custom role có permission actor không nắm; revoke permission khi là permission duy nhất cho phép thao tác cần thiết; matrix API/UI.
- Validation/error: malformed JSON, payload >100 KB, body không phải object ở mọi endpoint, Mongoose CastError/ValidationError, duplicate-key handler, unknown route, lỗi 500 không lộ thông tin.
- Security: CORS allow/deny/preflight; secret scanning/config hygiene; JWT algorithm/signature edge cases; mass assignment fields protected; abuse/rate limit cho login; kiểm tra regex/query injection.
- Operations: health khi MongoDB disconnect, startup fail-fast với env thiếu/sai, graceful shutdown, seed env mismatch, seed existing user behavior.
- Frontend: chưa có automated UI test trong repository; cần xác minh role-specific screens, session, errors, keyboard/focus, network/CDN failure. QA report ghi frontend chưa xác nhận.
- API Regression: không thấy test cho mọi route/response contract và Postman parity; suite hiện tập trung integration backend, không bao phủ cross-browser/CORS.

### Coverage gaps theo cập nhật Sprint 2

| Phạm vi | Coverage gap cần đóng sau commit mới |
|---|---|
| Backend | stale holder concurrency; BR-04 Last Super Admin; POST User vs DELETE Role F1/F3; login `grantType`; ba mã 401; roles `q`/`sort`/validation; rerun backend regression |
| Frontend | focus trap/restoration F4; stale 401 session guard F5; N1 với `users:update`; frontend regression |
| Integration | T08 error contract; backend/frontend pair verification theo final SHA; integration rerun |

Các gap trên vẫn **PENDING**; chưa được xác minh hoặc đánh dấu PASS.

## Chiến lược automation đề xuất

1. **API integration (ưu tiên cao):** tiếp tục `node:test` hiện có; dùng MongoDB disposable riêng cho mỗi run, seed deterministic và đóng app/DB trong `finally`. Chia suite theo auth/users/roles/permissions/security để dễ tìm lỗi; mọi case mutation phải kiểm tra cả status/body lẫn state DB và không có side effect khi bị từ chối.
2. **Contract checks:** thêm bước kiểm tra schema/envelope/status/header cho mọi route; dùng fixtures role-based; chạy Postman collection trong environment test như smoke/parity, không để collection tự trỏ production.
3. **Security regression:** tự động hóa JWT negative cases, permission matrix, field allowlist, privilege escalation, response secret leakage, CORS và error redaction. Secret scanning cấu hình/Git history dùng quy trình read-only và không in credential ra log.
4. **Concurrency:** kiểm thử route-level cho last-super-admin, optimistic update permissions và role deletion/assignment; cần DB disposable, timeout đủ và assertion invariant cuối cùng thay vì chỉ status code.
5. **Frontend E2E:** khi có runner được thống nhất, dùng browser automation trên môi trường local/staging với bốn account seeded. Ưu tiên login/session, tabs theo permission, create/update/assign, forbidden/error toasts, modal keyboard/focus. Stub network cho error cases; chạy một smoke set không stub để kiểm tra integration.
6. **Test data isolation:** không dùng credentials/dataset production; biến môi trường CI riêng; database name có random suffix; teardown idempotent; cleanup khi setup/test falha; redact logs.
7. **Pipeline/gates:** chạy static/format checks nếu dự án chọn bổ sung, API suite trên mỗi change backend, frontend smoke trên change UI, security/contract suite trước release. Hiện `package.json` chưa khai báo `test` script nên cần thống nhất command CI rõ ràng trước khi cấu hình pipeline.
8. **Traceability:** giữ Test ID ổn định; map test hiện có sang case plan; ghi trạng thái `Not Run/Pass/Fail/Blocked`, build/commit, môi trường và evidence. Không suy diễn pass từ việc test có trong source.

## Execution Plan After New Commits

Chỉ thực hiện sau khi có commit mới từ AI-1/AI-2 cho các hạng mục đang pending. Giữ đúng thứ tự để evidence gắn với source được review:

1. **Checkout đúng SHA** cho backend và frontend theo cặp commit được chỉ định; không kiểm thử trên working tree không xác định.
2. **Ghi SHA** backend, frontend và baseline thực tế đã checkout vào execution record.
3. **Chạy backend tests** trên database test riêng.
4. **Chạy concurrency tests**, gồm stale holder concurrency và POST User vs DELETE Role.
5. **Chạy frontend regression**, gồm focus restoration và stale 401 logout.
6. **Chạy integration** trên cặp backend/frontend đã ghi SHA, rồi thực hiện backend/frontend pair verification và integration rerun theo yêu cầu.
7. **Ghi trạng thái từng hạng mục** bằng đúng một trong `PASS`, `FAIL`, `BLOCKED`, `NOT RUN`; ghi kèm lý do/evidence. Không chuyển hạng mục pending thành PASS nếu chưa chạy và chưa có evidence.

## Evidence Requirements

Mỗi lần thực thi cần lưu đủ các bằng chứng sau:

- **Commit SHA:** baseline, backend reviewed/được chạy, frontend reviewed/được chạy; ghi SHA thực tế đã checkout.
- **Environment:** OS/runtime, cấu hình test cần thiết, database/environment identifier không nhạy cảm và URL/base URL đã dùng. Không ghi connection string hoặc secret.
- **Commands:** lệnh chính xác đã chạy và working directory.
- **Logs:** output đầy đủ phù hợp để đối chiếu kết quả; redact credential/token/PII trước khi lưu/chia sẻ.
- **Screenshots thật:** ảnh trực tiếp từ lần chạy UI/regression, có ngữ cảnh đủ nhận diện luồng và không chỉnh sửa để giả lập kết quả.
- **Không chứa credential:** không lưu password, JWT, MongoDB URI, JWT secret, API key hoặc dữ liệu xác thực trong log, screenshot, Postman export hay tài liệu QA.

Nếu chưa có log/screenshot hoặc chưa chạy được một bước, ghi `NOT RUN` hoặc `BLOCKED` cùng lý do thay vì suy diễn kết quả.

## Entry/Exit criteria

**Entry:** test DB riêng và có thể reset; đúng env variables (đặc biệt seed passwords); backend/frontend trỏ cùng môi trường; seed data có bốn role; Postman/browser environment không chứa secret production.

**Exit đề xuất:** tất cả P0 pass; không còn lỗi P0/P1 chưa được chấp nhận; API contract và permission matrix được đối chiếu; frontend regression tối thiểu qua đủ bốn role; mọi fail/blocked có nguyên nhân và evidence; xác nhận dữ liệu test đã được dọn an toàn.

