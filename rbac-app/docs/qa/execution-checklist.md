# Sprint 2 QA Execution Checklist

> Checklist chuẩn bị cho AI-3 sử dụng sau khi AI-1 và AI-2 hoàn thành. Đây là kế hoạch thực thi, không phải kết quả kiểm thử. Mọi mục Sprint 2 đang `PENDING` / `NOT RUN`; chưa có test nào được chạy.

*Pre-final reference SHAs — Subject to replacement when AI-1/AI-2 deliver final validated commits.*

| Reference | Pre-final reference SHA | State |
|---|---|---|
| Baseline (`main`) | `c3fbda77c0e82cf1bef46b17f8105f06cfb47ecf` | Reference |
| Backend (`fix/backend-hardening-s2`) | `9631939ce1a5776305357f22a5ebf6544d68b581` | Pending final validated commit (N1 patch) |
| Frontend (`fix/frontend-hardening-s2`) | `aa78a92fc863f2d2774e839ba8a8306d547d6ed6` | Pending final validated commit (F4 browser test) |
| QA branch (`test/docs/final-delivery-s2`) | `c5cbc4e5439d6c2b766844828dcfc015f883da63` | Current HEAD at Phase 1 start |

Không dùng các pre-final SHA làm bằng chứng test. Ghi lại SHA cuối thực tế đã checkout trước khi execution.

## 1. Environment Verification

- [ ] Ghi branch hiện tại; xác nhận đúng branch QA được chỉ định.
- [ ] Ghi HEAD SHA trước khi chạy.
- [ ] Ghi `git status`; xác nhận working tree và không chạy trên thay đổi ngoài dự kiến.
- [ ] Ghi phiên bản Node.js.
- [ ] Ghi phiên bản npm.
- [ ] Xác nhận MongoDB test instance khả dụng và database được cô lập khỏi dữ liệu production.
- [ ] Xác nhận các environment variables cần thiết đã được cung cấp mà không ghi giá trị secret vào evidence.

## 2. Backend Verification

- [ ] Chạy backend regression tests theo command đã được xác nhận.
- [ ] Chạy concurrency tests, gồm stale holder concurrency.
- [ ] Kiểm tra Super Admin invariant: không thể làm mất super-admin active cuối cùng.
- [ ] Kiểm tra cạnh tranh POST User vs DELETE Role và xác nhận invariant dữ liệu.
- [ ] Chạy security regression đã thống nhất.
- [ ] Xác minh authentication: login, token, expired/invalid token và account state.
- [ ] Xác minh riêng ba mã lỗi 401: `UNAUTHENTICATED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`.
- [ ] Xác minh `grantType` bắt buộc và chỉ chấp nhận giá trị `password`.
- [ ] Xác minh authorization: quyền theo role và từ chối request thiếu quyền.
- [ ] Xác minh `GET /api/v1/roles` với `q`, `sort`, sort mặc định `name` và validation query.
- [ ] Xác minh validation: input hợp lệ/không hợp lệ và field allowlist.
- [ ] Xác minh error handling: status, error envelope, parser và lỗi không lộ thông tin nhạy cảm.
- [ ] T08: assert 400, `error.code === "VALIDATION_ERROR"`, `error.details[].issue === "WEAK_PASSWORD"`.
- [ ] T23: kiểm tra BR-04 khi có một/hai Super Admin và race assign/delete Role F1/F3.

## 3. Frontend Verification

- [ ] Xác minh login thành công và lỗi login hiển thị đúng.
- [ ] Xác minh logout xóa session và đưa UI về trạng thái đăng nhập.
- [ ] Xác minh session phục hồi sau reload và stale 401 xử lý đúng.
- [ ] Xác minh focus management, gồm focus restoration khi đóng modal.
- [ ] T24/F4: xác minh focus trap bằng Tab/Shift+Tab, đóng modal và focus trở về opener.
- [ ] T24/F5: xác minh stale 401 session guard và không có vòng lặp request/hiển thị thành công giả.
- [ ] T24/N1: kiểm tra quyền `users:update` khi thao tác trên tài khoản Super Admin N1 và giữ nguyên invariant BR-04.
- [ ] Thực hiện accessibility checks đã thống nhất, gồm keyboard navigation và trạng thái focus.
- [ ] Xác minh permission UI theo từng role; đối chiếu backend authorization.
- [ ] Xác minh error UI cho validation, 401/403, conflict, server/network errors.
- [ ] Chạy frontend regression trên build/commit đã ghi nhận.

## 4. Integration Verification

- [ ] Ghi Backend SHA thực tế được checkout.
- [ ] Ghi Frontend SHA thực tế được checkout.
- [ ] Xác minh API compatibility của đúng cặp backend/frontend.
- [ ] Xác minh RBAC end-to-end bằng các role đã chuẩn bị.
- [ ] Xác minh user/role CRUD flows được hỗ trợ.
- [ ] Đối chiếu permission matrix với API response và UI.
- [ ] Chạy integration rerun sau khi pair verification hoàn tất.

Chi tiết thứ tự chuẩn bị/thực thi: [`integration-test-plan.md`](integration-test-plan.md). Thực hiện ngay sau khi ghi nhận final validated SHA của AI-1 và AI-2.

## 5. Postman Verification

- [ ] Xác nhận đúng collection revision được dùng.
- [ ] Xác nhận variables đã được cấu hình; không ghi giá trị nhạy cảm vào logs/evidence.
- [ ] Xác minh authentication và token handoff giữa các request.
- [ ] Kiểm tra assertions: status, business error, response fields/schema, headers và 204 body.
- [ ] Đối chiếu endpoint/negative-case coverage với source và test plan.
- [ ] Chạy collection chỉ trên test environment được cô lập.

## 6. Documentation Verification

- [ ] Kiểm tra trạng thái và nội dung README; ghi `NOT DOCUMENTED` nếu README không có.
- [ ] Rà soát các QA documents và ghi rõ tài liệu kế hoạch, review status, historical evidence và kết quả chạy.
- [ ] Đối chiếu test plan với commits và execution thực tế.
- [ ] Đối chiếu Postman audit với collection được kiểm tra.
- [ ] Cập nhật findings theo evidence; không sửa production code trong QA.
- [ ] Kiểm tra evidence links, commit SHA và redaction trước khi lưu.

## 7. Evidence Collection

- [ ] Lưu test logs nguyên trạng; redact credential/token/PII trước khi chia sẻ.
- [ ] Chụp screenshots thật trong lần thực thi; không tạo hoặc chỉnh sửa ảnh để giả lập kết quả.
- [ ] Lưu console output liên quan, đã loại bỏ secret.
- [ ] Ghi commit SHA chính xác cho backend và frontend được kiểm tra.
- [ ] Ghi environment/runtime/database identifier không nhạy cảm.
- [ ] Ghi ngày và giờ thực thi cùng múi giờ.
- [ ] Liên kết từng evidence với checklist item tương ứng.

Danh sách ảnh cần chụp trên phiên bản Sprint 2 thực tế: [`screenshot-plan.md`](screenshot-plan.md). Tất cả ảnh đang `PENDING`; ảnh Sprint 1 không được dùng làm bằng chứng Sprint 2.

## 8. Screenshot Plan Status

- [ ] Chụp các ảnh Sprint 2 theo `screenshot-plan.md` sau khi checkout final SHA.
- [ ] Ghi SHA/environment/thời điểm vào từng evidence.
- [ ] Không tái sử dụng hoặc đổi nhãn ảnh Sprint 1 thành ảnh Sprint 2.
- [ ] Nếu không thể chụp một mục, ghi `BLOCKED` cùng lý do.

## 9. Final Decision

Chỉ cập nhật trạng thái sau khi thực thi và lưu evidence. Mặc định tất cả là `NOT RUN`.

| Item | Status | Notes |
|---|---|---|
| Environment Verification | NOT RUN | Chưa thực thi checklist. |
| Backend Verification | NOT RUN | Chưa chạy backend tests hoặc verification. |
| Frontend Verification | NOT RUN | Chưa chạy frontend regression. |
| Integration Verification | NOT RUN | Chưa xác minh backend/frontend pair. |
| Postman Verification | NOT RUN | Chưa chạy collection. |
| Documentation Verification | NOT RUN | Chưa thực hiện final review. |
| Evidence Collection | NOT RUN | Chưa thu thập evidence cho execution này. |
| Sprint 2 Final Decision | NOT RUN | Chưa có cơ sở kết luận nghiệm thu. |

