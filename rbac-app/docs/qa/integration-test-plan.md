# Sprint 2 Integration Test Plan — Phase 2 Execution

## Executed component pair

| Component | Branch / reference | Executed SHA | Result |
|---|---|---|---|
| Baseline (`main`) | Reference | `c3fbda77c0e82cf1bef46b17f8105f06cfb47ecf` | Reference only |
| Backend (`fix/backend-hardening-s2`) | Final validated branch tip | `565ee02a44d166756685dce7a6841718ee7af11f` | Executed from isolated snapshot |
| Frontend (`fix/frontend-hardening-s2`) | Final validated branch tip | `41964b6e9e7b61ffbd9b01ada876f89c1459d997` | Executed from isolated snapshot |
| QA branch at start | `test/docs/final-delivery-s2` | `43203f136ad6226ec666dd90974a3f0e9937763e` | QA evidence only; no branch switch |

The backend and frontend snapshots were extracted to temporary directories and run as one local pair. The test database was isolated as `rbac_phase2_qa_20261213` on local MongoDB standalone. API base: `http://127.0.0.1:3001`; frontend: `http://localhost:5500`. Node.js `v22.21.0`; Chrome `159.0.8154.58`; timezone `Asia/Bangkok` (UTC+07). No production source was edited.

## Results

| Order | Case | Request / procedure | Observed response / result | Status | Evidence |
|---:|---|---|---|---|---|
| 1 | Startup and readiness | `GET /health` on the final backend snapshot | HTTP 200, `{ "status": "ok" }` | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), `startup-health` |
| 2 | Login contract | `POST /api/v1/auth/tokens` with `grantType` omitted, unsupported, and `password` | Missing: HTTP 400 `VALIDATION_ERROR`, `grantType/REQUIRED`; unsupported: HTTP 400 `VALIDATION_ERROR`, `grantType/INVALID_VALUE`; password grant: HTTP 200, `tokenType=Bearer`, token redacted | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), `grantType-*`, `login:password` |
| 3 | Authentication errors | `GET /api/v1/users` without token, malformed token, and signed expired token | HTTP 401 respectively `UNAUTHENTICATED`, `INVALID_TOKEN`, `TOKEN_EXPIRED` | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), `auth-*`; screenshot S2-02 |
| 4 | T08 weak password | `POST /api/v1/users` with a weak password; request fields redacted | HTTP 400, `error.code=VALIDATION_ERROR`; `error.details` contains `{field:"password", issue:"WEAK_PASSWORD"}` | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), `T08-weak-password`; screenshot S2-04 |
| 5 | Roles search and sort | `GET /api/v1/roles` default, `?sort=name`, `?q=user-man`, and invalid `?sort=isSystem` | Default and explicit name sort returned the same name-ordered list; search returned only `user-manager`; invalid sort returned HTTP 400 `INVALID_QUERY_PARAMETER`, `sort/INVALID_VALUE` | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), `roles-*`; screenshots S2-05/S2-06 |
| 6 | RBAC by role | `GET /api/v1/users` as admin, manager, auditor, member; auditor `POST /api/v1/users`; member browser login | Admin/manager/auditor reads HTTP 200; member read and auditor create HTTP 403 `FORBIDDEN`; member UI showed only “Hồ sơ của tôi” | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), `RBAC-*`; screenshot S2-12 and supplemental member view |
| 7 | T23 BR-04 last Super Admin | Regression cases exercise sequential/concurrent last-admin operations and lock guards | `LAST_SUPER_ADMIN` and non-transaction lock cases passed; test output records invariant checks | PASS, with transaction limitation below | [`phase2-backend-regression.log`](phase2-backend-regression.log), including `ok 21`, `ok 22`, `ok 23–27`, `ok 66–68`; screenshot S2-07 |
| 8 | T23 F1/F3 assignment/delete race | Regression cases race user creation/role assignment against role deletion | F1 lock cases and F3 delete-wins/create-wins cases passed; F3 returned/checked `ROLE_NOT_FOUND` or successful create with role retained; no dangling reference | PASS, with transaction limitation below | [`phase2-backend-regression.log`](phase2-backend-regression.log), `ok 23–27`, `ok 33–36`; screenshot S2-08 |
| 9 | T24 UI / F5 stale 401 guard | Load the real frontend with a stale token and trigger the protected request | Frontend returned to login and showed the expired-session toast; no repeated redirect was observed | PASS | Screenshot S2-09; related 401 contract in [`phase2-api-smoke.log`](phase2-api-smoke.log) |
| 10 | T24 UI / F4 modal focus | Open a role modal; use Shift+Tab and Tab at boundaries; press Escape | Focus wrapped within the modal; closing returned visible focus to the opener | PASS | Screenshot S2-10 |
| 11 | T24 UI / N1 `users:update` | Manager with `users:update` attempted PATCH on Super Admin N1; auditor without it attempted the same API action; GET target afterward | Manager: HTTP 403 `PRIVILEGE_ESCALATION`; auditor: HTTP 403 `FORBIDDEN`; final GET HTTP 200 showed the target still active and unchanged. UI showed denial toast | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), `N1-*`; screenshots S2-11 (toast and unchanged target) |
| 12 | T24 API / malformed JSON | `POST /api/v1/auth/tokens` with malformed JSON body `{ "email": ` | HTTP 400 `MALFORMED_JSON`; `error.details[0]` is `body/INVALID_JSON`. This API case is separate from T24 UI/F5/F4/N1 | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), `T24-API-malformed-json`; regression `ok 41`; screenshot S2-13 |
| 13 | Pair verification and rerun | Run the API smoke against the final local pair and verify browser integration | 26 API requests: 26 PASS, 0 FAIL; browser cases F5/F4/N1 and role-specific view checked on the same pair | PASS | [`phase2-api-smoke.log`](phase2-api-smoke.log), all screenshots S2-09–S2-12 |
| 14 | Transaction-only regression cases | Run the explicit backend regression files against standalone MongoDB | Five transaction-specific tests were skipped because standalone MongoDB does not support transactions | BLOCKED | [`phase2-backend-regression.log`](phase2-backend-regression.log), `# skipped 5` |

## Commands and run details

- Backend regression: `node --test test/api.test.js test/guard-f1-f3.test.js test/hardening.test.js test/privilege-hierarchy.test.js` from the isolated final backend snapshot. Result: 69 tests, 64 passed, 0 failed, 5 skipped; the five skips are transaction-only cases on standalone MongoDB.
- API integration runner: `node docs/qa/phase2-api-smoke.js` with test-only environment variables and isolated local database. Result: 26 requests, 26 passed, 0 failed. Request bodies, passwords, and bearer tokens are redacted in the log.
- A broad `node --test` discovery attempt also ran and is retained in [`phase2-backend-discovery-attempt.log`](phase2-backend-discovery-attempt.log). It incorrectly discovered `test/helpers/guard-worker.js` as a test and failed on that helper; the explicit test-file command above is the corrected regression run. This is a test-discovery issue, not a production finding.
- The first API smoke harness attempt expected a nested health response and exposed a QA-runner assertion mismatch; it is retained in [`phase2-api-smoke-initial-shape-check.log`](phase2-api-smoke-initial-shape-check.log). The runner was corrected to the actual `{status:"ok"}` contract, then the final 26-request run passed. The earlier 22-request run is retained in [`phase2-api-smoke-pre-n1.log`](phase2-api-smoke-pre-n1.log) and is superseded by the final run.
- Post-run cleanup completed: temporary local API/UI servers were stopped and the isolated `rbac_phase2_qa_20261213` database was dropped.
- No production bug was observed and no production source or API contract was changed. The standalone MongoDB transaction skips remain a Final Delivery blocker until those cases run against a transaction-capable test database.

## T24 identifier clarification

Historical Sprint 0/Postman material uses `T24` for API malformed JSON. The Phase 2 integration/test plan uses `T24` for frontend checks F5, F4, and N1. This execution records them separately as **T24 API / malformed JSON = PASS** and **T24 UI / F5, F4, N1 = PASS**, each with its own evidence. No single combined `T24 BLOCKED` result is used.

## Findings

- Production findings: none observed in the executed checks.
- Final Delivery blocker: five transaction-only backend regression tests remain unexecuted because this run used MongoDB standalone. Do not treat the backend regression suite as fully green until those tests run on a replica set or another transaction-capable test database.
