# Phase 2 Remediation — Root Cause Analysis (updated after implementation)

Status: **UPDATED AFTER IMPLEMENTATION — for Manager review.** Sections 1–9 are the approved investigation text, kept unchanged for traceability. Section 10 onward records what was actually changed and verified. Only `rbac-app/docs/postman_collection.json` and QA documents changed; Backend, Frontend and API Contract are untouched. Nothing was committed, pushed or merged; delivery is the patch `phase2-remediation.patch`.
Intended repo path: `rbac-app/docs/qa/phase2-remediation/ROOT-CAUSE-ANALYSIS.md` (the task text says `docs/qa/...`; the repo keeps QA docs under `rbac-app/docs/qa/` — Manager to confirm). The file is delivered outside the repo and has not been added to the branch.

## 1. Baseline and SHAs

| Item | Value | How verified |
|---|---|---|
| Source SHA (task) | `5b519a8c3d8ff890b191793dc9c697af109a8ff7` | Exists in the cloned repo; detached checkout, `git rev-parse HEAD` matches |
| Working branch (task) | `test/docs/phase2-remediation-candidate` | Exists on `origin` (fetched); checked out in the analyst clone; `git branch --show-current` matches; HEAD = `5b519a8c3d8ff890b191793dc9c697af109a8ff7` (identical to source SHA, no extra commits) |
| Backend tested | `565ee02a44d166756685dce7a6841718ee7af11f` | `sha-manifest.md`; code read at this SHA |
| Frontend tested | `41964b6e9e7b61ffbd9b01ada876f89c1459d997` | `sha-manifest.md` |
| QA collection actually run by Newman | `da4a6e1ae66b0572072da19643fc274660a3395e` (47 requests) | `sha-manifest.md`, `consolidated-qa-report.md`, log request count |
| Collection at source SHA `5b519a8` | 62 requests (inherited from `84e207b`) | counted from JSON; **never executed**, no Newman log exists for it |

Working tree: the analyst clone of the candidate branch is clean (0 changed files). `cacfile_patch/` is not tracked in the branch (0 entries) and was not touched. The analyst cannot see the user's local workspace, so untracked local files there (including `cacfile_patch/`) are not verified.

Important distinction: the failing Newman log belongs to the 47-request collection at `da4a6e1`. The 62-request collection at `5b519a8` is a later, unexecuted snapshot. This report analyses both and labels each.

## 2. Summary of old QA result

Newman 6.2.3: 47 requests, 67 assertions, 7 failed, 0 request errors. Backend `npm test`: 69 tests, 64 pass, 5 skip (transaction tests, standalone MongoDB; **not counted as PASS**). API smoke: 26/26. Frontend regression: BLOCKED. T01-T24: 4 PASS, 1 FAIL (T21), 19 NOT VERIFIED.

Failed assertions map to issues: ISSUE-01 = 2, ISSUE-02 = 4, ISSUE-03 = 1.

## 3. Root cause analysis

### ISSUE-01 — role permission replacement returned 200

| Field | Result |
|---|---|
| Request | `Negative tests / 403 — PE: replace role permissions with privilege not held` (approved collection `da4a6e1`) |
| Expected | 403 `PRIVILEGE_ESCALATION` |
| Actual | 200, 552 B, no `error` object |
| Preconditions | `PUT /roles/{{customRoleId}}/permissions`, auth `{{token}}` (collection-level login of `loginEmail`), body `["users:read","users:delete"]`. The immediately preceding "Replace role permissions" set the same role (`…dccf92041544c2bfefb`) to `["users:read","roles:read"]` |
| Request effect | adds `users:delete`, removes `roles:read` (`routes/roles.js:199-203`) |
| Root cause (verified) | The request is sent with a token whose actor holds `users:delete` and `roles:read`. `assertNoEscalation` therefore correctly passes. The scenario never simulates an actor lacking a permission |
| Classification | **Test defect** (fixture/actor) |
| Evidence | `roles.js:188-213` (check order: `roles:update` → system role → body → escalation on changed set). Response grew 550 B → 552 B, equal to `roles:read`(10 chars) replaced by `users:delete`(12 chars), proving the mutation was applied. Backend test `api.test.js:365-377` asserts 403 for add and remove with a non-super-admin editor on the same endpoint (suite 64 pass) |
| Not verified | The actor's effective permissions were never logged (no `/me` for `token`). They are deduced from the 200 path, not observed. The Newman environment file is not in the repo, so `token`'s identity is inferred (same user id as the self-lock target, the seeded first user) |
| Proposed remediation | Dedicated low-privilege actor (role `roles:update` only) and a dedicated custom target role; payload adds `users:delete`; assert 403 then re-read target permissions unchanged; cleanup. Assertions unchanged |
| Regression tests | New PE request, state-unchanged read, backend test `api.test.js:365`, smoke N1 cases, T20/T22 neighbours |

Snapshot `5b519a8` already contains this fixture (actor `roles:update`, target `roles:update`, payload `["roles:update","users:delete"]`, `/me` verification, unchanged-state check, cleanup). By code reading it should return 403. **Unexecuted, so not PASS.**

### ISSUE-02 — last-super-admin lock/unassign returned 403 SELF_ACTION_FORBIDDEN

| Field | Result |
|---|---|
| Requests | `409 — Last super-admin protection (lock)` and `(unassign super-admin)` |
| Expected | 409 `LAST_SUPER_ADMIN` |
| Actual | 403 `SELF_ACTION_FORBIDDEN` (405 B and 400 B) |
| Preconditions (baseline) | auth `{{token}}`; target `{{lastSuperAdminUserId}}` |
| Root cause (verified from log) | Actor and target are the same user. Lock URL `/users/…b3bc` equals the "Self lock" and "Self delete" URLs; response sizes match the self-action responses byte for byte (405 B, 400 B). Backend checks self-action before the last-admin guard (`users.js:204`, `:280`) |
| Classification | **Test defect** (actor = target) |
| Business rule | BR-03 (self action) and BR-04 (last super-admin) are distinct. The test conflated them. Backend behaviour is correct per spec order |
| Evidence | Newman log failures 3-6; `users.js:202-209`, `:276-283`; guard in `rbac.js` `assertNotLastSuperAdmin`; backend test `api.test.js:426-453` already proves 409 with distinct actors holding a full-permission clone role |
| Extra constraint (verified in code) | Lock/delete additionally pass through N1 (`users.js:207-209`): actor must hold every permission of the target. Unassign passes BR-02 (`users.js:283`). A non-super-admin actor therefore needs all 10 permissions to reach the guard |
| Snapshot `5b519a8` | Unassign request uses a distinct QA actor with all 10 permissions (looks correct). **Lock request still uses `{{managerToken}}`**: user-manager lacks permissions held by super-admin, so by code order N1 returns 403 `PRIVILEGE_ESCALATION` before the guard. Predicted, not executed |
| Proposed remediation | Distinct actor with a custom role holding all 10 permissions (no `super-admin` role), precondition: exactly one active super-admin and it equals the target, run lock and unassign with that token, then verify the target stays active with the role. Skip both requests if the precondition fails (otherwise lock would really lock a super-admin) |
| Regression tests | Both requests, `api.test.js:426`, Self lock/delete/unassign, cleanup verification |

### ISSUE-03 — role-in-use delete returned SYSTEM_ROLE_PROTECTED

| Field | Result |
|---|---|
| Request | `409 — Role in use protection` |
| Expected / Actual | `ROLE_IN_USE` / `SYSTEM_ROLE_PROTECTED` (status 409 passed, code failed) |
| Preconditions | `DELETE /roles/{{roleInUseId}}`, auth `{{token}}` |
| Root cause (verified from log) | `roleInUseId` is the same id as `systemRoleId` (`…b3bb`, 382 B response identical to the system-role delete). It is a seeded system role (`member`, 4th of the seeded roles; ordering consistent with `seed.js`) |
| Classification | **Test defect** (wrong fixture). Not a contract mismatch |
| Contract | BR-05 and the assignment pseudocode check system role first, then `countUsers > 0`. Backend order matches (`roles.js:148` before `:159`). All four seeded roles have `isSystem: true` (`seed.js`), so `ROLE_IN_USE` is only reachable with a custom role |
| Evidence | Newman failure 7; `roles.js:146-178`; backend test `api.test.js:387-397` (custom role, active holder, then locked holder → `ROLE_IN_USE`) |
| Snapshot `5b519a8` | Request unchanged, no fixture: will fail the same way unless the environment is changed |
| Proposed remediation | Create a custom role, create an active user holding it, verify `isSystem=false` and `userCount=1`, run the existing DELETE unchanged with the new id, cleanup users then role |
| Regression tests | T21, T20 (system role), `api.test.js:387` |

## 4. Classification summary

| Issue | Classification | Backend defect? |
|---|---|---|
| ISSUE-01 | Test defect | Not indicated |
| ISSUE-02 | Test defect | Not indicated |
| ISSUE-03 | Test defect | Not indicated |

Separate observation (not a defect behind these failures): N1 adds 403 `PRIVILEGE_ESCALATION` to `PATCH`/`DELETE /users/:id`, which the written contract error tables (sections 3.6, 3.7) do not list. Classification: **possible Contract mismatch / documentation gap**, Manager to decide whether N1 is part of the approved contract.

## 5. Remediation proposal (not yet applied)

1. Work on `test/docs/phase2-remediation-candidate` only, after approval.
2. Change only `rbac-app/docs/postman_collection.json`: add setup/verify/cleanup requests; for the two last-admin requests change only the auth token variable and add a precondition guard. No URL, method, body, or assertion is removed or weakened.
3. Optional new `newman-environment.template.json` (no secrets), docs updates in `postman-audit.md` and `execution-checklist.md`, new evidence under `phase2-remediation/`.
4. Unique suffixes for every created role code and email (BR-01 keeps soft-deleted emails).
5. Cleanup order: soft-delete fixture users, then delete fixture roles, verify 404.

Acceptance criteria: each of the 7 assertions passes with the original expected values; target role permissions unchanged after the 403; the sole super-admin still `active` after both 409 cases; fixtures removed.

## 6. Regression test plan

Backend `npm test` (report PASS/FAIL/SKIP separately; 5 transaction tests remain SKIP on standalone MongoDB), API smoke 26 cases, full Newman twice on a fresh isolated database at Backend `565ee02`, assertion diff versus the approved collection (count and strings must not decrease), database check that no fixture records remain.

## 7. Open problems

- 19 of T01-T24 remain NOT VERIFIED; out of scope for this task.
- Existing collection creates records without cleanup and uses fixed `newRoleCode`/`newUserEmail`, so it is not re-runnable on a persistent database (noted, not expanded).
- Frontend regression BLOCKED (no browser automation); nothing claimed.

## 8. Not verifiable in this investigation

- The untracked/local state of the user's own workspace (only the remote branch was inspected).
- The Newman environment file (not versioned) and the actual permissions of `token`.
- Any behaviour of the 62-request collection (never run).
- Transaction-mode backend behaviour.
- No Newman, backend test, or smoke run was performed by this analysis: **verification status = NOT RUN**.

## 9. Decisions requested from Manager

1. Confirm the baseline: approved Newman target `da4a6e1` versus source `5b519a8` (the candidate branch HEAD).
2. Approve the remediation scope in section 5, including the optional environment template.
3. Decide whether N1 belongs to the approved API contract.
4. Accept soft-deleted fixture users accumulating in the test database.
5. Approve running destructive-capable requests only on a database confirmed to be a fresh test database.


---

# Update after implementation (2026-12-13)

## 10. What was actually changed

Target: `rbac-app/docs/postman_collection.json` at source SHA `5b519a8c3d8ff890b191793dc9c697af109a8ff7` (git blob `2a75f56c4239e7e1318564aff75182c671830b7b`) → remediated blob `5d9b9f844d783f582647f9bea9acfeae264b1d79` (see REMEDIATION-VERIFICATION.md §2 for the exact SHA table).

Counts (executed by Newman 6.2.3, not counted by hand):

| Collection | Requests | Assertions | Failed | Notes |
|---|---|---|---|---|
| `da4a6e1` (47 req), earlier Manager-reported run | 47 | 67 | 7 | Historical log, not re-run |
| `5b519a8` (62 req), executed now on a clean DB | 62 | 93 | 3 | First time this snapshot was executed |
| Remediated (74 req), run 1 clean DB | 74 | 113 | 0 | |
| Remediated (74 req), run 2 different clean DB | 74 | 113 | 0 | |

Assertion integrity (script-checked, `logs/assertion-diff.txt`): all 62 original requests are still present; the test script of every original request is byte-identical; no original `pm.test` title was removed or altered (93 → 113, +20, all in new requests). Changes to original requests are limited to: the auth variable of the "last super-admin (lock)" request, and a prerequest guard added to three requests. 12 requests were added; 3 original requests changed position (see §11 ISSUE-02).

## 11. Root cause confirmation and change per issue

### ISSUE-01 — confirmed test defect; already remediated in snapshot `5b519a8`; now executed
- Observed at `5b519a8` on a clean DB: the PE request returned 403 `PRIVILEGE_ESCALATION` and the follow-up read proved the target role permissions unchanged (all assertions of requests 34–41 and the six QA cleanup requests PASS).
- Change in this remediation: **none needed** for ISSUE-01. The fixture (actor with only `roles:update`, distinct target role, `/me` proof that the actor lacks `users:delete`, unchanged-state read, cleanup) was already in the snapshot. The work here is the first actual execution of it.
- Limit: the original failing run (47-request collection) cannot be reproduced because its Newman environment file is not in the repo; the cause identified in §3 (actor held the permissions) remains deduced from the 200 response and code reading, now corroborated by the fixed fixture passing.

### ISSUE-02 — confirmed test defect, with an extra defect found in the snapshot
- Reproduced at `5b519a8`: the lock request returned **403 `PRIVILEGE_ESCALATION`** (token = `managerToken`) — exactly the prediction in §3 (N1 runs before the last-super-admin guard). The unassign request, which already used a distinct full-permission actor, returned 409 `LAST_SUPER_ADMIN` and passed.
- Change: (a) the lock request now uses `{{qaActorToken}}` (the distinct actor holding all 10 permissions, no super-admin role); URL, method, body and assertions untouched; (b) lock and unassign get a prerequest guard that SKIPs them (with the reason in the console) unless the precondition flag is `true`; (c) two precondition requests compute that flag before any destructive-capable request: actor ≠ target, actor holds exactly the 10 permissions and not `super-admin`, target is the **only ACTIVE** super-admin; (d) two verification requests read the target after lock and after unassign: still `active`, still holds `super-admin`; (e) the actor-preparation requests (original #48/#49) and the lock request were moved so that lock runs after the actor exists with 10 permissions.
- Verified: both 409 `LAST_SUPER_ADMIN` assertions PASS in two clean runs; the target stays ACTIVE with the role. SKIP path demonstrated in a separate run with a deliberately wrong target: all four ISSUE-02 requests were skipped, 0 failures, super-admin untouched.

### ISSUE-03 — confirmed test defect (wrong fixture)
- Reproduced at `5b519a8`: `roleInUseId` resolved to the seeded system role, response `SYSTEM_ROLE_PROTECTED` (status 409 passed, code failed). The baseline environment was built with `roleInUseId` = system role to mirror the original failure.
- Change: four setup/verify requests create a custom role (`isSystem=false` asserted), create an ACTIVE user holding it, read `userCount=1` from `GET /roles?q=<code>`, and only then publish its id to `roleInUseId` (environment scope, same variable the unchanged DELETE request reads). After the 409 a verify request re-reads role and `userCount`. Four cleanup requests: soft-delete user → verify 404 → delete role → verify 404, role deletion skipped unless the user cleanup was verified.
- Verified: `ROLE_IN_USE` PASS in two clean runs; fixtures removed.

## 12. Classification after verification
All three remain **test defects**. No Backend defect was observed; no Backend, Frontend or Contract change was made. N1 stays a separate Contract discrepancy (§4 last paragraph, REMEDIATION-VERIFICATION.md §9) and was not touched.

## 13. Items from §8 that are now resolved / still open
- Resolved: behaviour of the 62-request collection (now executed); token identity/permissions of the PE actor (observed through `/me` assertions); manager lock path returning N1 403 (observed).
- Still open: the original Newman environment file; transaction-mode behaviour (5 tests SKIP); Frontend regression (not run); T01–T24 items outside scope.
