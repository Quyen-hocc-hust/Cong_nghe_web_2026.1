# Sprint 2 QA Report — Phase 2

**Execution date:** 2026-12-13 (Asia/Bangkok, UTC+07)  
**QA branch at run start:** `test/docs/final-delivery-s2` at `43203f136ad6226ec666dd90974a3f0e9937763e`  
**Backend SHA:** `565ee02a44d166756685dce7a6841718ee7af11f`  
**Frontend SHA:** `41964b6e9e7b61ffbd9b01ada876f89c1459d997`

## 1. Run information

- Backend and frontend were run from isolated snapshots of the two final branch tips; no branch switch or production source edit was made.
- API: `http://127.0.0.1:3001`; frontend: `http://localhost:5500`.
- Database: local MongoDB standalone at `127.0.0.1:27017`, isolated database `rbac_phase2_qa_20261213`.
- Runtime: Node.js `v22.21.0`; browser: Chrome `159.0.8154.58`.
- Cleanup: stopped the temporary local API/UI servers and dropped the isolated `rbac_phase2_qa_20261213` test database after evidence capture.
- Backend regression command: `node --test test/api.test.js test/guard-f1-f3.test.js test/hardening.test.js test/privilege-hierarchy.test.js` from the isolated final backend snapshot.
- QA API runner: `node docs/qa/phase2-api-smoke.js`, with test-only passwords/JWT secret supplied through environment variables. Request bodies, passwords, and bearer tokens are redacted in evidence.
- Full execution record: [`integration-test-plan.md`](integration-test-plan.md). Screenshot statuses and files: [`screenshot-plan.md`](screenshot-plan.md).

## 2. Integration results

| Test / area | Status | Request and observed response | Evidence |
|---|---|---|---|
| Startup/readiness | PASS | `GET /health` → HTTP 200 `{status:"ok"}` | [`phase2-api-smoke.log`](phase2-api-smoke.log), `startup-health` |
| Login / `grantType` | PASS | `POST /api/v1/auth/tokens`: missing grant type → 400 `VALIDATION_ERROR` / `REQUIRED`; unsupported → 400 `VALIDATION_ERROR` / `INVALID_VALUE`; password grant → 200 Bearer token response, token redacted | [`phase2-api-smoke.log`](phase2-api-smoke.log), `grantType-*`, `login:password`; screenshots S2-03 |
| AUTH-04 | PASS | `GET /api/v1/users` without token / with malformed token / with signed expired token → 401 `UNAUTHENTICATED` / `INVALID_TOKEN` / `TOKEN_EXPIRED` | [`phase2-api-smoke.log`](phase2-api-smoke.log), `auth-*`; screenshot S2-02 |
| T08 weak password API | PASS | `POST /api/v1/users` weak password → HTTP 400; `error.code=VALIDATION_ERROR`; `error.details[]` contains `field=password`, `issue=WEAK_PASSWORD` | [`phase2-api-smoke.log`](phase2-api-smoke.log), `T08-weak-password`; screenshot S2-04 |
| Roles search/sort | PASS | `GET /api/v1/roles`, `?sort=name`, `?q=user-man`: default/explicit name order matched and search returned only `user-manager`; `?sort=isSystem` → 400 `INVALID_QUERY_PARAMETER`, `sort/INVALID_VALUE` | [`phase2-api-smoke.log`](phase2-api-smoke.log), `roles-*`; screenshots S2-05/S2-06 |
| RBAC by role | PASS | Admin, manager, auditor user reads → 200; member user read and auditor create → 403 `FORBIDDEN`; member UI showed only profile tab | [`phase2-api-smoke.log`](phase2-api-smoke.log), `RBAC-*`; S2-12 captures |
| T23 BR-04 / last Super Admin | PASS for executed non-transaction cases | Regression cases for sequential/concurrent last-admin protection and lock behavior passed; see TAP `ok` results | [`phase2-backend-regression.log`](phase2-backend-regression.log), screenshot S2-07 |
| T23 F1/F3 role race | PASS for executed non-transaction cases | F1 lock cases and F3 delete-wins/create-wins cases passed; results include `ROLE_NOT_FOUND` where delete wins and successful create with role retained where create wins | [`phase2-backend-regression.log`](phase2-backend-regression.log), screenshot S2-08 |
| T24 API — malformed JSON | PASS | `POST /api/v1/auth/tokens` with malformed JSON → HTTP 400 `MALFORMED_JSON`, `details[0]={field:"body",issue:"INVALID_JSON"}` | [`phase2-api-smoke.log`](phase2-api-smoke.log), `T24-API-malformed-json`; regression `ok 41`; screenshot S2-13 |
| T24 UI — F5 stale 401 | PASS | Stale token triggered the real frontend guard; browser returned to login and showed expired-session toast | Screenshot S2-09 |
| T24 UI — F4 modal focus | PASS | Tab/Shift+Tab stayed within the modal; Escape closed it and restored focus to the opener | Screenshot S2-10 |
| T24 UI — N1 `users:update` | PASS | Manager PATCH against Super Admin N1 → 403 `PRIVILEGE_ESCALATION`; auditor without `users:update` → 403 `FORBIDDEN`; final GET → 200 and unchanged active target; manager UI showed denial toast | [`phase2-api-smoke.log`](phase2-api-smoke.log), `N1-*`; S2-11 captures |
| Final pair integration | PASS | The final frontend/backend pair completed the 26-request API smoke with 26 PASS, 0 FAIL; browser cases above ran against the same pair | [`phase2-api-smoke.log`](phase2-api-smoke.log); screenshots S2-09–S2-12 |

### T24 clarification

The historical Sprint 0/Postman summary calls malformed JSON **T24 API**. The Phase 2 test plan calls F5, F4, and N1 **T24 UI**. This report records **T24 API = PASS** and the separately evidenced **T24 UI checks = PASS**. These are distinct cases; neither is collapsed into a single `T24 BLOCKED` result.

## 3. Backend regression result

- Executed: 69 tests; 64 passed; 0 failed; 5 skipped.
- All five skips are transaction-only tests. The local MongoDB server was standalone and does not support transactions; TAP records the skip reason.
- The non-transaction last-admin and F1/F3 race cases in the selected suite passed.
- Detailed output: [`phase2-backend-regression.log`](phase2-backend-regression.log); regression screenshot: [`../screenshots/s2-01-backend-regression.png`](../screenshots/s2-01-backend-regression.png).

## 4. Postman collection

The T08 assertion in [`../postman_collection.json`](../postman_collection.json) was corrected after comparing it with the live runtime response. It now asserts HTTP 400, `error.code === "VALIDATION_ERROR"`, and a `details[]` entry with `field === "password"` and `issue === "WEAK_PASSWORD"`. The former assertion expected `error.code === "WEAK_PASSWORD"`, which disagreed with the executed API response. No backend or frontend contract was changed.

### Collection Runner execution

- Run time: 2026-12-13 10:55:54 +07:00 (Asia/Bangkok).
- Runner: Newman 6.2.3, the Postman Collection Runner CLI. Collection schema is v2.1.0; `info.version` is not declared in the collection.
- Target: final backend SHA `565ee02a44d166756685dce7a6841718ee7af11f`, `http://127.0.0.1:3001/api/v1`, with a seeded, isolated temporary QA database. The database and private environment file were removed after the run.
- Result: **FAIL**. Newman executed all 43 collection requests; no requests were reported as not run. The collection does not label its requests T01–T24, so Newman reports them by folder and request name. It recorded 57 assertions, 55 failed, and 2 passed; 43 test scripts ran and 1 failed. All HTTP requests completed, but only the login request returned HTTP 200; the other 42 returned HTTP 401 `UNAUTHENTICATED`.
- Collection cause: the login request returned HTTP 200, but its test script failed with `SyntaxError: Identifier 'data' has already been declared` at `const data = pm.response.json();`. Token handoff therefore did not occur, and subsequent protected requests received 401. This is a QA collection script failure; the runner output does not indicate a backend login failure.
- T08 in this runner returned 401 and its 400 validation assertions failed, so this run does not verify the T08 request against the runtime. The separate final API smoke evidence still records T08 = PASS with HTTP 400, `VALIDATION_ERROR`, and `details[].issue=WEAK_PASSWORD`.
- Full collection/runtime parity is **not verified**. The collection run log is [`phase2-postman-run.log`](phase2-postman-run.log). The T08 correction rationale remains as described above; no backend, frontend, or API contract change was made.

## 5. Findings and execution notes

- Production findings: none observed in the executed checks.
- An initial broad `node --test` discovery run treated `test/helpers/guard-worker.js` as a test and failed. The attempt is retained in [`phase2-backend-discovery-attempt.log`](phase2-backend-discovery-attempt.log); the explicit regression command above then passed its runnable tests.
- An initial QA smoke assertion expected a nested health response. The actual endpoint returned `{status:"ok"}`; the QA-only runner was corrected, and the final 26-request run passed. The first attempt and superseded 22-request run are retained in `phase2-api-smoke-initial-shape-check.log` and `phase2-api-smoke-pre-n1.log`.
- QA documentation sweep: the QA Markdown files were scanned for unfinished task markers and unfilled report forms. No active markers remain; the obsolete blank Sprint 2 report form was removed. The remaining unchecked execution-checklist rows are explicitly broader planned coverage.
- These early harness/discovery issues are not production findings. No production source, `frontend/index.html`, API contract, or database schema was changed.

## 6. Final decision

**Final Delivery status: BLOCKED.** Five transaction-only backend regression cases have not been exercised because this QA run used MongoDB standalone. The Postman collection runner also failed before token handoff because its login test script raised a syntax error; correct the QA script and rerun the collection to verify full runtime parity. The completed API smoke, non-transaction regression cases, T24 API/UI checks, and all planned screenshot captures are recorded above.
