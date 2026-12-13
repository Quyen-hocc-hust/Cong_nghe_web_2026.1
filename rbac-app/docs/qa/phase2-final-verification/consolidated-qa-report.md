# Phase 2 final integration and verification report

Date: 2026-12-13  
Overall result: **BLOCKED - assignment compliance is incomplete and the pinned Newman run failed assertions.** The exact tested SHAs are recorded in [`sha-manifest.md`](sha-manifest.md); T01-T24 mapping is in [`assignment-traceability.md`](assignment-traceability.md).

The original assignment PDF remains authoritative: [`Ex3. Fullstack RBAC - 20261.pdf`](../../../../tailieu/Ex3.%20Fullstack%20RBAC%20-%2020261.pdf), test table on pages 41-42. The three exact approved SHAs were checked out in isolated clean clones and verified individually before execution. No moving branch tip was tested.

## 1. Exact tested versions

| Component | SHA | Worktree |
|---|---|---|
| Backend | `565ee02a44d166756685dce7a6841718ee7af11f` | `C:\Users\Admin\AppData\Local\Temp\asm8-rbac-phase2-final-20261213\backend` |
| Frontend | `41964b6e9e7b61ffbd9b01ada876f89c1459d997` | `C:\Users\Admin\AppData\Local\Temp\asm8-rbac-phase2-final-20261213\frontend` |
| QA | `da4a6e1ae66b0572072da19643fc274660a3395e` | `C:\Users\Admin\AppData\Local\Temp\asm8-rbac-phase2-final-20261213\qa` |

Each clone is detached at its requested SHA and clean. Exact paths and Git state are preserved in the manifest.

## 2. Test execution summary

| Category | Result | Execution and evidence |
|---|---|---|
| Backend | **PASS with 5 SKIP** | `npm test` at the exact Backend SHA: 69 tests, 64 pass, 0 fail, 5 skip, 0 cancelled. Log: [`backend-tests.log`](backend-tests.log). The five skips require MongoDB transactions; the available local MongoDB is standalone. |
| Concurrency | **PASS for executed non-transaction cases; 5 transaction variants SKIP** | Last active Super Admin locking, same-process and multi-process lock/race coverage, role assignment/removal versus role deletion, and related authorization races passed in the backend suite. Five F1 transaction-mode variants were skipped because standalone MongoDB does not support transactions. Details are in [`backend-tests.log`](backend-tests.log). No broader concurrency coverage is claimed. |
| Frontend regression | **BLOCKED / SKIP** | The pinned frontend tree contains the single `index.html` application and no package scripts or lint/type/unit/build configuration. Browser UI interaction and current screenshots were blocked because the computer-use browser host was unavailable; Node REPL had no Playwright module. No frontend build or UI flow is claimed as executed. See [`frontend-ui-blocked.log`](frontend-ui-blocked.log). |
| Integration API smoke | **PASS** | Exact backend SHA and isolated local test database: 26 cases, 26 passed, 0 failed, including T08 weak password, N1 privilege-escalation denial and unchanged target user state, and malformed JSON on `/auth/tokens`. Log: [`integration-api-smoke-final.log`](integration-api-smoke-final.log). The malformed-JSON smoke used a different endpoint from assignment T24. |
| Pinned Postman/Newman collection | **FAIL** | Newman 6.2.3 ran all 47 requests and 67 assertions; 7 assertions failed. All requests returned responses; 0 request errors. Log: [`newman-phase2-pinned-qa.log`](newman-phase2-pinned-qa.log). This is the exact QA SHA collection, not the newer 62-request collection described in earlier status material. |
| Screenshot capture | **BLOCKED** | Browser host returned `The browser access host is unavailable`. No new runtime screenshot is represented as captured. Existing screenshot evidence is referenced in section 6 and remains prior-run evidence only. |

## 3. Backend and concurrency results

The complete backend `npm test` suite passed all 64 executed tests. It covered authentication, authorization, user and role APIs, permission guards, role-permission privilege escalation, last active Super Admin protection, and role assignment/deletion races. Five transaction-only tests were skipped with the reason `MongoDB standalone does not support transactions`; no test failure was hidden or reclassified.

The concurrency cases that ran include same-process and multi-process last-admin locking and role assignment/deletion races. The suite also exercised concurrent authorization-sensitive user updates. The transaction-specific race variants remain unverified in this database mode. Backend startup also logged that its standalone-MongoDB lock fallback does not guarantee the invariant if a process dies mid-critical-section; replica-set transaction behavior and that crash scenario were not verified.

## 4. Frontend regression

The approved Frontend SHA has no `package.json`, test/lint/type/build scripts, or separate frontend source tree beyond `rbac-app/frontend/index.html`. Therefore no repository-defined lint, type, unit, or production-build command exists at this target. A static server was started for the pinned HTML, but a browser session could not be opened because the browser access host was unavailable. Authentication/token handling, protected routes, permission-dependent UI, and keyboard interaction were not independently re-exercised in this run.

The existing [stale-session screenshot](../../screenshots/s2-09-stale-401-session-guard.png) shows a prior frontend run. It was not captured in this run and is not evidence of current-session execution.

## 5. Integration and Newman findings

The 26-case API smoke passed, including a manager update attempt against the protected Super Admin target, a 403 `PRIVILEGE_ESCALATION` result, and a follow-up read showing the target user state unchanged. This is distinct from the collection's failed role-permission replacement request; the smoke does not establish unchanged role permissions for that failing request.

The API/Newman integration fixtures used a dedicated database name that was absent before the run. After shutting down the verification servers, the database was removed and a database-list check confirmed it was absent. The pre-existing local MongoDB service was left running.

The exact pinned collection is 47 requests (not the newer 62-request collection cited in prior status). Newman executed all 47 requests and 67 assertions. The seven assertion failures were:

1. `403 - PE: replace role permissions with privilege not held`: expected 403 `PRIVILEGE_ESCALATION`; observed HTTP 200. The configured actor/precondition allowed the mutation, so this request did not demonstrate rejection. The later cleanup deleted its temporary custom role.
2. `409 - Last super-admin protection (lock)`: expected 409 `LAST_SUPER_ADMIN`; observed 403 `SELF_ACTION_FORBIDDEN` because the configured target was the same Super Admin as the request actor.
3. `409 - Last super-admin protection (unassign super-admin)`: same actor/target self-action mismatch; expected 409, observed 403 `SELF_ACTION_FORBIDDEN`.
4. `409 - Role in use protection`: expected `ROLE_IN_USE`; observed `SYSTEM_ROLE_PROTECTED`. The configured `roleInUseId` referenced the system `member` role. HTTP 409 itself passed its status assertion; the error-code assertion failed.

The collection's separate assign-super-admin request did pass with 403 `PRIVILEGE_ESCALATION`. The backend concurrency suite passed last-Super-Admin checks, but that does not change the failed Newman assertions above. The `User cleanup` folder's four requests successfully deleted and verified removal of the run-created user and custom role. This pinned collection does not contain the six cleanup requests from the newer 62-request snapshot.

An initial API-smoke invocation used the wrong relative script path and executed zero cases; that harness error is preserved in [`integration-api-smoke.log`](integration-api-smoke.log). The corrected invocation is [`integration-api-smoke-final.log`](integration-api-smoke-final.log), 26/26 pass. This was not an application test failure.

## 6. T01-T24 assignment traceability

The full table and per-case evidence are in [`assignment-traceability.md`](assignment-traceability.md). Only **T08, T11, T12, and T14** map to exact Postman requests with passing assertions. **T21 fails** its required error-code assertion. The other **19 cases are NOT VERIFIED** against the pinned collection. Some have related backend-suite evidence, but those tests are not substituted for missing Postman requests or missing assertions. The collection does not label requests T01-T24.

The original PDF requires tests absent from the pinned collection (including duplicate-email, malformed JSON on `POST /users`, spoofed-header, and several exact query/state checks). The task's stop condition is reached. Do not claim complete assignment compliance.

## 7. Known limitations and unresolved issues

- T01-T24 traceability is incomplete; 19 cases are not verified and T21 fails in Newman.
- The newer successful 62-request Newman output cited in earlier status was not present as a repository artifact. It was not used because the immutable approved QA SHA contains a 47-request collection. A final run of the exact approved QA SHA was preserved and failed as detailed above.
- Full collection self-containment on a persistent database is not established.
- Existing collection flows may create records without matching cleanup. This run verified cleanup only for its created user and custom role.
- Five transaction-mode backend tests were skipped on standalone MongoDB.
- The backend's standalone-only lock fallback explicitly warns that a process crash mid-critical-section is not protected; transaction-backed deployment behavior remains unverified here.
- Frontend interactive regression and new screenshots are blocked by unavailable browser automation.
- `PRIVILEGE_ESCALATION` role-permission replacement did not return 403 in Newman; unchanged target role permissions were not demonstrated by that run. Backend tests did assert 403 for both adding and removing a permission the actor lacked, but did not reread the target immediately after each rejection. Do not claim the full state-invariance assertion without that evidence.
- Existing frontend screenshots are prior-run artifacts, not captures from this exact verification session.

## 8. Screenshot and evidence paths

- Backend suite: [`backend-tests.log`](backend-tests.log)
- Backend runtime startup and database-mode warning: [`backend-server.stderr.log`](backend-server.stderr.log)
- API smoke initial harness error (0 cases): [`integration-api-smoke.log`](integration-api-smoke.log)
- Corrected API smoke (26/26): [`integration-api-smoke-final.log`](integration-api-smoke-final.log)
- Newman 6.2.3 exact QA SHA run (47 requests, 7 failed assertions): [`newman-phase2-pinned-qa.log`](newman-phase2-pinned-qa.log)
- Browser capture limitation: [`frontend-ui-blocked.log`](frontend-ui-blocked.log)
- Prior-run UI screenshot: [s2-09-stale-401-session-guard.png](../../screenshots/s2-09-stale-401-session-guard.png)
- Exact SHA/worktree manifest: [`sha-manifest.md`](sha-manifest.md)

## 9. Git, scope, and final checklist

- [x] Backend, Frontend, and QA exact SHAs checked separately and tested only at detached immutable targets.
- [x] Backend/API/Newman logs preserved under this QA evidence directory.
- [x] No Backend, Frontend, API contract, database schema, or Postman collection changes made.
- [x] No tracked application source file changed.
- [x] Pre-existing untracked `cacfile_patch/` left untouched.
- [x] No commit or push performed.
- [ ] Assignment compliance complete - **not complete; T01-T24 coverage is incomplete and Newman failed assertions.**
- [ ] Frontend runtime screenshot captured during this run - **blocked by unavailable browser host.**
