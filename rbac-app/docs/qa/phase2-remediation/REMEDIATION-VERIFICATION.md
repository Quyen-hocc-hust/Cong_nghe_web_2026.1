# Phase 2 Remediation — Implementation & Verification Report

Date: 2026-12-13 · Role: AI-3 QA · Status: **READY FOR MANAGER REVIEW — not committed, not pushed, not merged.**
Scope: Postman collection and QA documents only. Backend, Frontend and API Contract unchanged.

## 1. Result at a glance

| Check | Result |
|---|---|
| Newman, remediated collection, clean DB run 1 | **PASS** — 74 requests, 113 assertions, 0 failed |
| Newman, remediated collection, different clean DB run 2 | **PASS** — 74 requests, 113 assertions, 0 failed |
| Newman, run 3 on the exact file produced by applying the patch | **PASS** — 74 requests, 113 assertions, 0 failed |
| Newman, source collection `5b519a8` (baseline, clean DB) | 62 requests, 93 assertions, **3 failed** (ISSUE-02 ×2, ISSUE-03 ×1); ISSUE-01 PASS |
| Newman, SKIP path (precondition deliberately unmet) | PASS — 70 executed, 103 assertions, 0 failed, **4 requests SKIPPED** by design |
| Backend `npm test` @ `565ee02` | 69 tests: **64 PASS, 0 FAIL, 5 SKIP** |
| API smoke (26 cases) | **26 PASS, 0 FAIL** |
| Database after cleanup | Remediation fixtures removed (see §6) |
| Frontend regression | **NOT RUN** (see §8) |

## 2. Exact SHAs and tool versions

| Item | Value |
|---|---|
| Source / candidate branch HEAD | `test/docs/phase2-remediation-candidate` @ `5b519a8c3d8ff890b191793dc9c697af109a8ff7` (clean working tree at start; `cacfile_patch/` not present in the clone and never touched) |
| Backend tested | `fix/backend-hardening-s2` @ `565ee02a44d166756685dce7a6841718ee7af11f` (detached worktree, `git rev-parse HEAD` confirmed) |
| Frontend | `41964b6e9e7b61ffbd9b01ada876f89c1459d997` — recorded only, **not tested** |
| Collection before (git blob, `docs/postman_collection.json`) | `2a75f56c4239e7e1318564aff75182c671830b7b` |
| Collection after (git blob) | `5d9b9f844d783f582647f9bea9acfeae264b1d79` |
| Previously executed collection | `da4a6e1ae66b0572072da19643fc274660a3395e`, 47 requests (historical, not re-run) |
| Tools | Node v22.23.5, Newman 6.2.3, MongoDB 8.3.7 **standalone** (conda-forge, Linux sandbox) |

Note: the 62-request collection at `5b519a8` had never been executed before this task; it is now executed (baseline row above) and is **not** treated as previously verified.

## 3. Files changed (patch scope)

1. `rbac-app/docs/postman_collection.json` (modified)
2. `rbac-app/docs/qa/phase2-remediation/ROOT-CAUSE-ANALYSIS.md` (new)
3. `rbac-app/docs/qa/phase2-remediation/REMEDIATION-VERIFICATION.md` (new, this file)

## 4. Request and assertion count, before and after

| Collection | Requests | Assertions | Failed |
|---|---|---|---|
| `da4a6e1` (historical report) | 47 | 67 | 7 |
| `5b519a8` executed now | 62 | 93 | 3 |
| Remediated | 74 | 113 | 0 |

Integrity check (`logs/assertion-diff.txt`, script-generated from the two JSON files):
- original requests missing after change: **none**; original `pm.test` titles missing or changed: **none**; test scripts of all 62 original requests byte-identical: **true**;
- original requests with any change: 3 — lock request (`auth` token variable → `{{qaActorToken}}`, + prerequest guard), unassign request (+ prerequest guard), role-in-use request (+ prerequest guard);
- 3 original requests changed position: lock, and the two actor-preparation requests (moved before lock so the actor exists with 10 permissions);
- 12 requests added (+20 assertions): 2 precondition, 2 target-state verify, 3 role-in-use setup, 1 role-in-use verify, 4 role-in-use cleanup.

## 5. Commands and results

All runs used a freshly created MongoDB data directory and a new database; `collections_before_seed=0` is printed by the bootstrap before seeding (`logs/bootstrap-*.log`). Credentials were generated per run and are not in any log.

| Step | Command (abridged) | Result |
|---|---|---|
| Backend tests | `cd backend && MONGODB_URI_TEST=mongodb://127.0.0.1:27017 npm test` | 69 / 64 pass / 0 fail / 5 skip — `logs/backend-npm-test.log` |
| Baseline Newman | `newman run collection_62_original.json -e env-base62.json` | 62 req, 93 assertions, 3 failed — `logs/newman-base62.log` |
| Remediated run 1 | `newman run postman_collection.json -e env-rem1.json` | 74 / 113 / 0 failed — `logs/newman-rem1.log` |
| Remediated run 2 (other clean DB) | same, `env-rem2.json` | 74 / 113 / 0 failed — `logs/newman-rem2.log` |
| Remediated run 3 (third clean DB, **exact bytes of the patched file** applied from the patch onto a clean `5b519a8` worktree) | same, `env-rem3.json` | 74 / 113 / 0 failed — `logs/newman-rem3.log` |
| SKIP path | same, env with `lastSuperAdminUserId` ≠ real super-admin | 70 executed, 4 SKIPPED, 0 failed — `logs/newman-skip1.log` |
| API smoke | `QA_BASE_URL=http://127.0.0.1:3000 node docs/qa/phase2-api-smoke.js` | total 26, passed 26, failed 0 — `logs/api-smoke.log` |

Baseline failures (verbatim from `logs/newman-base62.log`):
1. `409 — Last super-admin protection (lock)`: expected 409, got 403
2. same request: expected `'PRIVILEGE_ESCALATION'` to equal `'LAST_SUPER_ADMIN'`
3. `409 — Role in use protection`: expected `'SYSTEM_ROLE_PROTECTED'` to equal `'ROLE_IN_USE'`

Remediated evidence (excerpt, `logs/newman-rem1.log`): PE request → 403 + `PRIVILEGE_ESCALATION`, then "Target role permissions remain unchanged" ✓; lock `PATCH … [409 Conflict]` ✓ `LAST_SUPER_ADMIN`, verify "still ACTIVE" ✓ and "still holds the super-admin role" ✓; unassign `DELETE … [409 Conflict]` ✓ with the same verification ✓; role-in-use `DELETE … [409 Conflict, 503B]` ✓ `ROLE_IN_USE`, then `userCount=1` re-checked ✓; cleanup order: holder user 204 → 404 → role 204 → 404.

## 6. Database state after cleanup (`logs/dbcheck-*.log`, read-only inspection)

Identical in remediated runs 1 and 2:
- roles named `qa-*`: **none** (actor, target and in-use roles all deleted);
- users `qa-pe-*` and `qa-inuse-*`: present only as `deleted` (soft-delete accepted for the isolated test DB; unique emails per run);
- super-admin holders: exactly one, `active`, equal to the expected id (never locked or unassigned);
- seeded users all `active` with their original roles;
- not introduced by this remediation, and unchanged in behaviour: roles `env-role-*` (bootstrap fixture used as `roleId`) and `postman-qa-role` (created by the original "Create custom role"), and active users `postman-user@example.test`, `postman-role-*@example.test`, which the original collection creates without cleaning. Baseline DB shows the same leftovers (RCA §7). The collection is therefore still **not re-runnable on the same DB**; repeatability was shown on a second, separate clean DB.

## 7. PASS / FAIL / SKIP / BLOCKED

- **PASS:** Newman 113/113 ×2; backend 64; smoke 26/26; ISSUE-01, ISSUE-02, ISSUE-03 target assertions; cleanup verification.
- **FAIL:** none in the remediated collection. Baseline (`5b519a8`) had 3 FAIL assertions, explained above.
- **SKIP:** 5 backend transaction tests (`[transaction] F1 …`, ids 28–32), reason "MongoDB standalone does not support transactions" — **not counted as PASS**. 4 Newman requests in the deliberate SKIP-path run (precondition unmet, reason printed in the console). In the normal runs no request is skipped.
- **BLOCKED / NOT RUN:** Frontend regression and any UI check (no browser automation in this environment); transaction-mode backend behaviour.

## 8. Not verified / limits

1. The original Newman environment file is not in the repo. A QA-only bootstrap (seed → create `roleId`, `customRoleId`, `targetUserId` fixtures → write env) reconstructed it; every variable the collection reads from the environment was filled with a real id or generated credential. Results depend on that reconstruction, not on the Manager's original environment.
2. Run on Linux with MongoDB 8.3.7 standalone, not on the Windows environment of earlier reports.
3. The smoke script needs a pre-existing fixture user `qa-target-n1@example.test` (super-admin role, `fullName` "QA Super Admin N1", active) that is not created by the repo seed. It was created through the API with the admin token before the smoke run; the original creation step is not in the repo.
4. ISSUE-01's original 47-request failure was not reproduced (environment unavailable); the fixed fixture passing is the evidence.
5. If the ISSUE-02 precondition holds but a future backend regression let the lock through, the super-admin of that test DB would really be locked. The guard and post-verification exist; keep these requests on an isolated database only.
6. Frontend `41964b6` was not run; no claim is made about it.

## 9. N1 — recorded separately, not handled here

N1 adds 403 `PRIVILEGE_ESCALATION` to `PATCH` and `DELETE /users/:id`, which the written contract error tables (sections 3.6, 3.7) do not list. It was **observed** in this work (baseline lock request returned it for `managerToken`) and is covered by smoke cases `N1-*` (PASS). It was not folded into this remediation; the collection only routes around it by using an actor that holds all permissions. Decision on whether N1 belongs in the contract stays with the Manager.

## 10. Proposed next step (not executed)

Review `phase2-remediation.patch`, apply on `5b519a8`, and if accepted commit the three files. Open decisions: (a) whether to add a versioned `newman-environment.template.json` and the QA bootstrap script (both left out of the patch as out-of-scope); (b) N1 contract decision; (c) whether to schedule Frontend regression separately.
