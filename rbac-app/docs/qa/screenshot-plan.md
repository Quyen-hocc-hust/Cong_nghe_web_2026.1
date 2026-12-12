# Sprint 2 QA Screenshot Plan

## Evidence rule

This is a capture plan only. No Sprint 2 screenshots have been captured; every entry is `PENDING`. Capture each image directly from an execution on the final validated Sprint 2 backend/frontend SHAs, and record the actual SHA pair, environment, date/time, and related test ID. Do not create illustrative screenshots or reuse Sprint 1 screenshots as Sprint 2 evidence.

Files named `s1-*` or otherwise captured for Sprint 1 remain historical Sprint 1 material. They do not satisfy any item below.

## Planned captures

| ID | Planned file | Content to capture | Related case | Status |
|---|---|---|---|---|
| S2-01 | `../screenshots/s2-01-backend-regression.png` | Backend regression command/result with the final backend SHA visible; redact secrets and personal data. | Backend verification | PENDING |
| S2-02 | `../screenshots/s2-02-401-error-codes.png` | Evidence for the three distinct 401 outcomes and their response codes: `UNAUTHENTICATED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`. | AUTH-04 | PENDING |
| S2-03 | `../screenshots/s2-03-login-grant-type.png` | Login validation for missing/unsupported `grantType` and successful password grant, without exposing credentials or token. | AUTH-08 | PENDING |
| S2-04 | `../screenshots/s2-04-weak-password-contract.png` | Weak-password response showing HTTP 400, `VALIDATION_ERROR`, and `WEAK_PASSWORD` under `error.details[].issue`. | T08 | PENDING |
| S2-05 | `../screenshots/s2-05-roles-search-sort.png` | Roles search, explicit sorting and default `name` ordering on the final backend. | ROLE-01 | PENDING |
| S2-06 | `../screenshots/s2-06-roles-query-validation.png` | Invalid roles query response and validation detail. | ROLE-07 | PENDING |
| S2-07 | `../screenshots/s2-07-last-super-admin.png` | Real test result for the BR-04 last active Super Admin invariant, with test data redacted. | T23 | PENDING |
| S2-08 | `../screenshots/s2-08-role-assign-delete-race.png` | Concurrent role assignment/deletion result and verified post-run invariant. | T23 / F1 / F3 | PENDING |
| S2-09 | `../screenshots/s2-09-stale-401-session-guard.png` | Frontend response to a stale 401 and resulting session/navigation state. | T24 / F5 | PENDING |
| S2-10 | `../screenshots/s2-10-modal-focus-trap.png` | Keyboard focus contained in the modal and restored to its opener when closed. | T24 / F4 | PENDING |
| S2-11 | `../screenshots/s2-11-super-admin-n1-update-permission.png` | UI/API result when actors with and without `users:update` act on Super Admin N1, including invariant-safe final state. | T24 / N1 | PENDING |
| S2-12 | `../screenshots/s2-12-rbac-integration.png` | End-to-end role/permission behavior on the recorded final backend/frontend SHA pair. | Integration | PENDING |

## Capture record

For each completed capture, record:

- Final backend SHA and frontend SHA.
- Test ID, environment identifier, date/time and timezone.
- Related execution log or request/response record.
- Redaction confirmation; no password, bearer token, connection string, or secret may appear.

If a planned capture cannot be produced, change only that row to `BLOCKED` and document the reason. Do not replace it with an older screenshot.
