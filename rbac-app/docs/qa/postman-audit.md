# Postman Collection Audit

## Phase 2 runtime re-audit — 2026-12-13

The Phase 1 static findings below describe the earlier collection snapshot. In Phase 2, the runtime T08 response was executed and confirmed as HTTP 400 with `error.code=VALIDATION_ERROR` and `error.details[].issue=WEAK_PASSWORD`. The T08 assertion in `docs/postman_collection.json` was corrected to match that runtime response. Newman 6.2.3 then executed all 43 collection requests against the final backend, but the run failed: the login test script raised `SyntaxError: Identifier 'data' has already been declared`, so token handoff did not occur and the protected requests returned 401. See [`phase2-postman-run.log`](phase2-postman-run.log) for runner evidence and [`sprint2-qa-report.md`](sprint2-qa-report.md) for the distinction between the T08 API smoke PASS and the failed collection run.

Audit tĩnh `docs/postman_collection.json`, đối chiếu routes trong `backend/server.js` và `backend/routes/{auth,users,roles,permissions}.js`. Không gửi request; endpoint/status ghi nhận từ source và định nghĩa collection, không phải kết quả runtime.

# 1. Collection Overview

- **Collection:** IT4409 — Fullstack RBAC — Sprint 1.
- **Collection version:** Postman Collection v2.1; schema `https://schema.getpostman.com/json/collection/v2.1.0/collection.json`.
- **Base URL:** collection variable `baseUrl`; giá trị cấu hình hiện có kết thúc bằng `/api/v1`. Request path dùng dạng `{{baseUrl}}/...`.
- **Folders:** Authentication, Users, User Roles, Roles, Role Permissions, Permissions, Negative tests.
- **Số request:** 43 request theo cây item trong collection.

# 2. Environment Variables

Đây là các biến được khai báo ở `collection.variable`; không phải file export của Postman Environment. Không in giá trị biến. `Used` nghĩa là được tham chiếu trong URL/body/auth hoặc test script.

### Used

`baseUrl`, `token`, `loginEmail`, `loginPassword`, `newUserEmail`, `newUserPassword`, `searchTerm`, `userId`, `targetUserId`, `currentUserId`, `currentRoleId`, `roleId`, `customRoleId`, `systemRoleId`, `superAdminRoleId`, `roleInUseId`, `lastSuperAdminUserId`, `newRoleCode`.

### Unused

Không có biến khai báo nào chưa được tham chiếu.

### Missing

Không có biến runtime nào được tham chiếu trong request nhưng thiếu khai báo collection-level. Giá trị thực tế của Postman Environment cục bộ không được kiểm tra.

# 3. Endpoint Coverage

Path dưới đây dùng prefix `/api/v1`, ngoại trừ `/health`. Source column được đối chiếu trực tiếp với route declarations; `Có trong Postman?` có nghĩa request tương ứng tồn tại, không xác nhận request đã chạy thành công.

| Method | Path | Present in Collection (Yes/No) | Present in Source (Yes/No) | Notes |
|---|---|---:|---:|---|
| GET | `/health` | No | Yes | Health check trong `server.js`; không thấy request trong collection |
| POST | `/api/v1/auth/tokens` | Yes | Yes | Login |
| GET | `/api/v1/me` | Yes | Yes | My Profile và negative cases |
| GET | `/api/v1/users` | Yes | Yes | List/search/status/role filter và invalid query |
| POST | `/api/v1/users` | Yes | Yes | Tạo mặc định/gán role và weak password |
| GET | `/api/v1/users/:userId` | Yes | Yes | Detail |
| PATCH | `/api/v1/users/:userId` | Yes | Yes | Profile, lock/unlock, invalid field, self-lock |
| DELETE | `/api/v1/users/:userId` | Yes | Yes | Soft delete và self-delete negative |
| GET | `/api/v1/users/:userId/roles` | Yes | Yes | List roles of user |
| PUT | `/api/v1/users/:userId/roles/:roleId` | Yes | Yes | Assign role và escalation negative |
| DELETE | `/api/v1/users/:userId/roles/:roleId` | Yes | Yes | Unassign và self/last-admin negative |
| GET | `/api/v1/roles` | Yes | Yes | List roles |
| POST | `/api/v1/roles` | Yes | Yes | Tạo custom role |
| GET | `/api/v1/roles/:roleId` | Yes | Yes | Role detail và not-found negative |
| PATCH | `/api/v1/roles/:roleId` | Yes | Yes | Update name/description |
| DELETE | `/api/v1/roles/:roleId` | Yes | Yes | Delete custom và system/in-use negative |
| GET | `/api/v1/roles/:roleId/permissions` | Yes | Yes | Get permissions of role |
| PUT | `/api/v1/roles/:roleId/permissions` | Yes | Yes | Replace permissions và escalation negative |
| GET | `/api/v1/permissions` | Yes | Yes | List, filter resource, sort code |

Collection cover **18/19** endpoint paths trong source; endpoint chưa có là `GET /health`. Tất cả các request path còn lại khớp route có trong source. Không suy ra endpoint nào khác ngoài các khai báo trên.

# 4. Existing Assertions

Các assertion dưới đây được phân loại từ script của từng request, không thực thi script. `Response field` nêu field mà assertion đọc; `Business error` nêu mã được so sánh.

| Folder | Request | Loại assertion |
|---|---|---|
| Authentication | Login — password grant | Status code (200); Response field (`accessToken` là string không rỗng) |
| Authentication | My Profile — /me | Status code (200) |
| Users | List users | Status code (200) |
| Users | Search users | Status code (200) |
| Users | Filter users by status | Status code (200) |
| Users | Filter users by role | Status code (200) |
| Users | Get user detail | Status code (200) |
| Users | Create user — default member role | Status code (201) |
| Users | Create user — assign roles | Status code (201) |
| Users | Update user profile | Status code (200) |
| Users | Lock user | Status code (200) |
| Users | Unlock user | Status code (200) |
| Users | Soft delete user | Status code (204) |
| User Roles | List roles of user | Status code (200) |
| User Roles | Assign role to user | Status code (204) |
| User Roles | Unassign role from user | Status code (204) |
| Roles | List roles | Status code (200) |
| Roles | Create custom role | Status code (201) |
| Roles | Get role detail | Status code (200) |
| Roles | Update role name/description | Status code (200) |
| Roles | Delete custom role | Status code (204) |
| Role Permissions | Get permissions of role | Status code (200) |
| Role Permissions | Replace role permissions | Status code (200) |
| Permissions | List permissions | Status code (200) |
| Permissions | Filter permissions by resource | Status code (200) |
| Permissions | Sort permissions by code descending | Status code (200) |
| Negative tests | 400 — Invalid query (q has 1 character) | Status code (400); Response field (`json.error.code`); Business error (`INVALID_QUERY_PARAMETER`) |
| Negative tests | 400 — Weak password (T08) | Existing script checks status 400 and top-level `json.error.code = WEAK_PASSWORD`; this does not match the expected contract below. |
| Negative tests | 400 — Field not allowed on PATCH user | Status code (400); Response field (`json.error.code`); Business error (`FIELD_NOT_ALLOWED`) |
| Negative tests | 401 — /me without token | Status code (401) |
| Negative tests | 401 — Invalid token | Status code (401) |
| Negative tests | 403 — Missing permission | Status code (403); Response field (`json.error.code`); Business error (`FORBIDDEN`) |
| Negative tests | 403 — PE: assign super-admin role | Status code (403); Response field (`json.error.code`); Business error (`PRIVILEGE_ESCALATION`) |
| Negative tests | 403 — PE: replace role permissions with privilege not held | Status code (403); Response field (`json.error.code`); Business error (`PRIVILEGE_ESCALATION`) |
| Negative tests | 403 — Self lock | Status code (403); Response field (`json.error.code`); Business error (`SELF_ACTION_FORBIDDEN`) |
| Negative tests | 403 — Self delete | Status code (403); Response field (`json.error.code`); Business error (`SELF_ACTION_FORBIDDEN`) |
| Negative tests | 403 — Self unassign role | Status code (403); Response field (`json.error.code`); Business error (`SELF_ACTION_FORBIDDEN`) |
| Negative tests | 404 — User not found | Status code (404); Response field (`json.error.code`); Business error (`USER_NOT_FOUND`) |
| Negative tests | 404 — Role not found | Status code (404); Response field (`json.error.code`); Business error (`ROLE_NOT_FOUND`) |
| Negative tests | 409 — Last super-admin protection (lock) | Status code (409); Response field (`json.error.code`); Business error (`LAST_SUPER_ADMIN`) |
| Negative tests | 409 — Last super-admin protection (unassign super-admin) | Status code (409); Response field (`json.error.code`); Business error (`LAST_SUPER_ADMIN`) |
| Negative tests | 409 — System role delete protection | Status code (409); Response field (`json.error.code`); Business error (`SYSTEM_ROLE_PROTECTED`) |
| Negative tests | 409 — Role in use protection | Status code (409); Response field (`json.error.code`); Business error (`ROLE_IN_USE`) |

**Assertion types not present:** không thấy assertion `Header`, `Schema`, response envelope đầy đủ, `data/meta`, `Location`, hoặc nội dung body 204.

## T08 — Expected contract and collection finding

Expected assertion for weak password is HTTP `400`, `error.code === "VALIDATION_ERROR"`, and at least one `error.details[].issue === "WEAK_PASSWORD"`. In the source snapshot reviewed, a weak password is added as a validation detail and the validation helper supplies top-level `VALIDATION_ERROR`; this is a static source finding, not a runtime result.

At the time of the Phase 1 static audit, the collection script checked top-level `WEAK_PASSWORD`. That historical assertion was corrected in Phase 2; the updated runtime result and collection disposition are recorded at the top of this audit and in `sprint2-qa-report.md`.

# 5. Coverage Gaps

## Endpoint chưa có

- `GET /health` — chỉ endpoint source chưa được collection gọi.

## Negative case chưa có hoặc chưa thấy assertion

- Login: email/password thiếu hoặc sai format; account locked/deleted; password quá dài.
- Token: expired, sai chữ ký/algorithm, Bearer sai scheme và token malformed (collection có token invalid, nhưng chưa tách các dạng trên).
- User: duplicate email, invalid phone/name/status, body sai kiểu, ID sai format, roleId không tồn tại trong create, list query status/role/sort/page sai.
- Role: code/name boundary, duplicate role code, invalid type/body, permission code không tồn tại/sai kiểu, PATCH field allowlist và role ID sai format.
- Permission: resource rỗng, sort/page/limit invalid, unknown query, member thiếu quyền có một request nhưng không bao phủ các role/route khác.
- RBAC: thay quyền trên role theo hướng bỏ quyền actor không giữ (source test có, collection hiện chỉ ghi escalation khi thay permission); quyền union nhiều roles; permission cập nhật động với token cũ; gán role chứa permission actor không có trên mọi đường tạo user.
- System/concurrency: role delete racing role assignment; permission optimistic concurrency; stale mutex holder; đồng thời lock/delete/unassign hai last-admin. Collection có các case last-admin tuần tự nhưng không thấy assertion concurrency/stale holder.
- HTTP/parser: malformed JSON, body >100 KB, duplicate-key handler, Mongoose error mapping, unknown route, 500 redaction, 503 health/readiness.
- Security: CORS/preflight, response không rò passwordHash/secret, mass assignment ngoài các field đang thử, regex/query injection.

## Response chưa verify

- **Success envelope/schema:** assertion status không kiểm tra cấu trúc object, field bắt buộc, role/permission shape, pagination metadata hoặc không lộ `_id`/`__v`/`passwordHash`.
- **Error envelope:** các negative assertions đọc `error.code`, nhưng không thấy xác nhận `error.message` và `error.details` luôn có đúng kiểu/cấu trúc.
- **Location:** test title nói 201 khi create, nhưng không thấy assertion header `Location` trỏ tới resource mới.
- **204:** status được kiểm tra; không thấy assertion xác nhận response body rỗng.
- **Mutation result:** nhiều request chỉ assert status; không có assertion hậu kiểm rằng dữ liệu thực sự đổi/không đổi hoặc không có side effect khi lỗi.
- **Token:** có kiểm tra accessToken kiểu string; chưa thấy kiểm tra `tokenType`, `expiresIn`, claims, TTL hoặc secret leakage.

# 6. Security Audit

Rà soát static collection, không in giá trị biến hay dữ liệu nhạy cảm.

| Kiểm tra | Kết quả |
|---|---|
| Authorization Bearer | Có; request dùng Bearer auth với biến `token` |
| JWT token literal | Không phát hiện |
| MongoDB URI | Không phát hiện |
| Password literal | Không phát hiện; request dùng biến password |
| Email literal | Credential detected |
| Secret literal | Không phát hiện |

Không in giá trị credential/email nào.

# 7. Contract Review

Đối chiếu định nghĩa source và assertions tĩnh; collection chưa được chạy. `NOT VERIFIED` nghĩa collection không có assertion hoặc cần xác nhận runtime, không suy diễn kết quả thực thi.

| Hạng mục | Đánh giá |
|---|---|
| Response envelope | Source định nghĩa success/error helpers; collection không kiểm tra envelope/schema đầy đủ. **NOT VERIFIED** |
| HTTP status | Collection có status assertion cho các request; source route khai báo success/error paths tương ứng. Runtime behavior **NOT VERIFIED** |
| 204 response body | Source `sendNoContent` gọi `res.status(204).end()`; collection chỉ assert status, không assert body rỗng. **NOT VERIFIED** |
| Location header | Source `sendCreated` đặt Location cho create user/role; collection không assert header. **NOT VERIFIED** |
| T08 weak password error contract | Phase 1 static finding: collection expected top-level `WEAK_PASSWORD`. Phase 2 runtime smoke: HTTP 400, `VALIDATION_ERROR`, and `details[].issue = WEAK_PASSWORD`; QA collection assertion updated and runtime smoke **PASS**. The collection runner reached T08 without a token and received 401, so its T08 contract assertions **FAIL** and do not verify the expected response. |

# 8. Recommendations

Đề xuất cho một thay đổi collection riêng trong tương lai; audit này không thực hiện các thay đổi đó:

- Thêm request `GET /health` để bao phủ endpoint source còn thiếu.
- Thêm negative request cho login validation (email/password thiếu/sai format), locked/deleted user, expired/forged JWT và Bearer sai scheme.
- Thêm negative request cho duplicate email, invalid user status/phone/body/IDs, role code/name boundary, role PATCH field không cho phép, permission code không tồn tại và query boundary của permissions.
- Bổ sung concurrency request/flow cho stale mutex holder, hai last-admin thao tác đồng thời, optimistic concurrency khi thay permission, và POST User cạnh tranh DELETE Role.
- Phase 2 disposition: corrected the T08 QA collection assertion to check HTTP 400, `VALIDATION_ERROR`, and a `details[]` entry with `issue=WEAK_PASSWORD`; verified that response with the final backend SHA through the API smoke. Newman 6.2.3 executed all 43 requests but failed at login test-script evaluation (`Identifier 'data' has already been declared`); token handoff did not occur and the collection did not establish full runtime parity. See [`phase2-postman-run.log`](phase2-postman-run.log).
- Thêm assertion cho `Location` trên create user/role, body rỗng trên 204, success list `data/meta`, error `message/details`, response field bắt buộc và không lộ `_id`/`__v`/`passwordHash`.
- Thêm hậu kiểm state DB/API cho mutation thành công và xác nhận không có side effect ở request bị từ chối.
- Giữ token/password/secret trong Postman Environment cục bộ; thay email literal bằng fixture test giả, không commit credential.
- Bổ sung mô tả thứ tự chạy và dependency IDs để người chạy biết phải tạo/lưu user/role trước các request phụ thuộc.

The T08 assertion update is the only collection change recorded for Phase 2. No collection edit was made during this runner verification.
