# Sprint 2 QA Screenshot Plan — Phase 2 Evidence

## Capture record

- Executed pair: backend `565ee02a44d166756685dce7a6841718ee7af11f`; frontend `41964b6e9e7b61ffbd9b01ada876f89c1459d997`.
- Date/time: 2026-12-13, 09:38–10:04 ICT (UTC+07; Asia/Bangkok). Individual capture times are available from the screenshot files' filesystem timestamps.
- Environment: local backend `http://127.0.0.1:3001`, frontend `http://localhost:5500`, isolated MongoDB database `rbac_phase2_qa_20261213`.
- Browser: Chrome `159.0.8154.58`.
- Redaction: request bodies, passwords, and bearer tokens are redacted in the API evidence. Screenshots show only seeded QA identities and role data; no credentials or tokens are visible.
- All files below are real browser captures from the current Phase 2 run. Supporting captures have separate filenames where one planned item spans multiple assertions. No earlier Sprint 1 screenshot was reused.

## Captures

| ID | Planned file(s) | Captured content / related execution evidence | Related case | Status |
|---|---|---|---|---|
| S2-01 | [`s2-01-backend-regression.png`](../screenshots/s2-01-backend-regression.png) | Executed command, backend SHA, 69 total / 64 pass / 0 fail / 5 skipped, and skip reason. Detailed TAP log: [`phase2-backend-regression.log`](phase2-backend-regression.log). | Backend verification | PASS |
| S2-02 | [`s2-02-401-error-codes.png`](../screenshots/s2-02-401-error-codes.png) | Three actual `GET /api/v1/users` responses: 401 `UNAUTHENTICATED`, `INVALID_TOKEN`, and `TOKEN_EXPIRED`. | AUTH-04 | PASS |
| S2-03 | [`s2-03-login-grant-type.png`](../screenshots/s2-03-login-grant-type.png), [`s2-03-password-grant-success.png`](../screenshots/s2-03-password-grant-success.png) | Missing and unsupported `grantType` return 400 validation errors; password grant returns 200 with bearer token redacted. | AUTH-08 | PASS |
| S2-04 | [`s2-04-weak-password-contract.png`](../screenshots/s2-04-weak-password-contract.png) | Actual HTTP 400 response with `VALIDATION_ERROR` and `details[].issue=WEAK_PASSWORD`. | T08 | PASS |
| S2-05 | [`s2-05-default-sort.png`](../screenshots/s2-05-default-sort.png), [`s2-05-roles-search-sort.png`](../screenshots/s2-05-roles-search-sort.png), [`s2-05-roles-search.png`](../screenshots/s2-05-roles-search.png) | Default name ordering, explicit `sort=name`, and `q=user-man` result. | ROLE-01 | PASS |
| S2-06 | [`s2-06-roles-query-validation.png`](../screenshots/s2-06-roles-query-validation.png) | Invalid `sort=isSystem` response: HTTP 400 `INVALID_QUERY_PARAMETER`. | ROLE-07 | PASS |
| S2-07 | [`s2-07-last-super-admin.png`](../screenshots/s2-07-last-super-admin.png) | Actual TAP test result for the last active Super Admin guard. | T23 / BR-04 | PASS |
| S2-08 | [`s2-08-role-assign-delete-race.png`](../screenshots/s2-08-role-assign-delete-race.png) | Actual TAP results for F3 delete-wins/create-wins cases and no dangling role reference. | T23 / F1 / F3 | PASS |
| S2-09 | [`s2-09-stale-401-session-guard.png`](../screenshots/s2-09-stale-401-session-guard.png) | Real frontend login screen after stale 401; expired-session toast is visible. | T24 UI / F5 | PASS |
| S2-10 | [`s2-10-modal-focus-trap.png`](../screenshots/s2-10-modal-focus-trap.png) | Keyboard focus returned to the modal opener after boundary Tab/Shift+Tab and Escape. | T24 UI / F4 | PASS |
| S2-11 | [`s2-11-n1-denied-toast.png`](../screenshots/s2-11-n1-denied-toast.png), [`s2-11-super-admin-n1-update-permission.png`](../screenshots/s2-11-super-admin-n1-update-permission.png) | Manager UI denial toast and unchanged active Super Admin N1 state. API log also shows manager `PRIVILEGE_ESCALATION`, auditor `FORBIDDEN`, and final unchanged GET. | T24 UI / N1 | PASS |
| S2-12 | [`s2-12-rbac-integration.png`](../screenshots/s2-12-rbac-integration.png), [`s2-12-member-limited-view.png`](../screenshots/s2-12-member-limited-view.png) | Admin role/permission matrix and member profile-only view with no management tabs. | RBAC integration | PASS |
| S2-13 | [`s2-13-t24-api-malformed-json.png`](../screenshots/s2-13-t24-api-malformed-json.png) | Actual malformed JSON API response: HTTP 400 `MALFORMED_JSON`, `body/INVALID_JSON`. Kept separate from T24 UI screenshots. | T24 API / malformed JSON | PASS |

## Evidence links and status rule

- API request/response evidence: [`phase2-api-smoke.log`](phase2-api-smoke.log), final result 26 PASS / 0 FAIL.
- Backend regression output: [`phase2-backend-regression.log`](phase2-backend-regression.log), 64 PASS / 0 FAIL / 5 SKIP.
- A screenshot status means the named screenshot was captured from this final SHA pair and visibly supports the described result. It does not change the status of the five transaction-only regression cases, which remain blocked as documented in the QA report.
