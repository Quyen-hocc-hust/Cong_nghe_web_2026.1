# Sprint 2 Integration Test Plan — Phase 2

## Readiness and SHA gate

This plan is prepared for Phase 2; no integration tests have run. Execution is `BLOCKED` until final validated commits from AI-1 and AI-2 are available and the intended backend/frontend pair is confirmed. Replace the pre-final references below with the exact final SHAs before testing.

*Pre-final reference SHAs — Subject to replacement when AI-1/AI-2 deliver final validated commits.*

| Component | Pre-final reference SHA | Final execution SHA | Status |
|---|---|---|---|
| Baseline (`main`) | `c3fbda77c0e82cf1bef46b17f8105f06cfb47ecf` | [record actual SHA] | Reference |
| Backend (`fix/backend-hardening-s2`) | `9631939ce1a5776305357f22a5ebf6544d68b581` | [record actual SHA] | Pending final validated commit (N1 patch) |
| Frontend (`fix/frontend-hardening-s2`) | `aa78a92fc863f2d2774e839ba8a8306d547d6ed6` | [record actual SHA] | Pending final validated commit (F4 browser test) |
| QA documentation branch | `c5cbc4e5439d6c2b766844828dcfc015f883da63` | [record if relevant] | Phase 1 HEAD |

## Entry checks

- Confirm final AI-1 and AI-2 commit SHAs and the intended compatible pair.
- Checkout the documented pair in the approved test worktree; record branch and clean/expected status.
- Use isolated seeded test data and non-production credentials; record only a non-sensitive environment identifier.
- Confirm backend and frontend use the same API base URL and API version.
- Record Node.js/npm versions, start commands, test commands, browser/version, and timezone.
- Ensure evidence storage is ready and secrets/tokens will be redacted.
- Keep Postman collection and test-script edits out of this documentation-only Phase 1; list required updates as TODOs for the authorized phase.

## Planned integration sequence

| Order | Scenario | Procedure and expected outcome | Status |
|---:|---|---|---|
| 1 | Startup and readiness | Start backend against isolated test DB, then frontend against that API; verify health/readiness and record exact SHAs. | NOT RUN |
| 2 | Login contract | Missing/unsupported `grantType` is rejected; `grantType=password` succeeds without exposing credentials/token in evidence. | NOT RUN |
| 3 | Authentication errors | Verify no token → 401 `UNAUTHENTICATED`; malformed/forged token → 401 `INVALID_TOKEN`; signed expired token → 401 `TOKEN_EXPIRED`. | NOT RUN |
| 4 | T08 weak password | POST weak password; verify HTTP 400, `error.code === "VALIDATION_ERROR"`, and `error.details[].issue === "WEAK_PASSWORD"`. | NOT RUN |
| 5 | Roles list contract | Verify `GET /api/v1/roles` search `q`, requested `sort`, default sort `name`, and invalid query validation. | NOT RUN |
| 6 | RBAC by role | Login as the seeded roles; compare visible actions with API authorization and permission matrix; confirm denied actions have no side effect. | NOT RUN |
| 7 | T23 BR-04 concurrency | Exercise one- and two-Super-Admin cases under concurrent lock/delete/unassign attempts; verify at least one active Super Admin remains and responses identify rejected mutations. | NOT RUN |
| 8 | T23 F1/F3 race | Concurrently assign a role and delete that same role; verify no dangling reference or inconsistent persisted state and record each response. | NOT RUN |
| 9 | T24 F5 stale 401 | Cause an expired/stale session response in the browser; verify the guard clears/ends the stale session consistently, routes the user appropriately, and does not loop or report success. | NOT RUN |
| 10 | T24 F4 modal focus | Open modal, cycle Tab/Shift+Tab, verify focus stays within modal, close it, and verify focus returns to the opener. | NOT RUN |
| 11 | T24 N1 `users:update` | Compare UI/API actions for actors with and without `users:update` against Super Admin N1; record response and final state, and verify BR-04 cannot be bypassed. | NOT RUN |
| 12 | Pair verification and rerun | Review backend/frontend compatibility, rerun any affected integration checks, and confirm state cleanup. | NOT RUN |

## Execution record template

| Field | Value |
|---|---|
| Date/time and timezone | [record] |
| Backend final SHA | [record] |
| Frontend final SHA | [record] |
| Baseline SHA | [record] |
| Environment/browser | [record] |
| Database identifier (non-sensitive) | [record] |
| Commands and working directories | [record] |
| Logs/evidence links | [record] |
| Cleanup result | [record] |

For each scenario, use only `PASS`, `FAIL`, `BLOCKED`, or `NOT RUN`; attach the observed result and evidence. An implemented test or a static source review is not an execution result. Capture screenshots only according to [`screenshot-plan.md`](screenshot-plan.md).

## TODO / Findings

- The checked-in Postman collection has a weak-password assertion that expects top-level `WEAK_PASSWORD`; its planned contract is T08 above. Collection/script changes remain pending for a later authorized phase.
- The source snapshot currently present on the QA branch does not yet show the requested `grantType` validation, distinct 401 codes, or roles `q`/`sort` behavior. Confirm each against the final AI-1 SHA before running this plan; do not treat these findings as results for the final backend.
- No Sprint 1 screenshot or test result is evidence for this Phase 2 run.
