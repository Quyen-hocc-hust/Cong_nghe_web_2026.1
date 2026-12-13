# Phase 2 exact SHA manifest

Verification date: 2026-12-13  
Verification method: isolated local clones at the Manager-provided commit IDs. Each clone was checked with `git rev-parse HEAD` separately after checkout. Tests were run only from these detached HEAD clones.

| Component | Requested branch | Requested SHA | Worktree path | Actual HEAD | Checkout state | Working tree |
|---|---|---|---|---|---|---|
| Backend | `fix/backend-hardening-s2` | `565ee02a44d166756685dce7a6841718ee7af11f` | `C:\Users\Admin\AppData\Local\Temp\asm8-rbac-phase2-final-20261213\backend` | `565ee02a44d166756685dce7a6841718ee7af11f` | Detached HEAD | Clean |
| Frontend | `fix/frontend-hardening-s2` | `41964b6e9e7b61ffbd9b01ada876f89c1459d997` | `C:\Users\Admin\AppData\Local\Temp\asm8-rbac-phase2-final-20261213\frontend` | `41964b6e9e7b61ffbd9b01ada876f89c1459d997` | Detached HEAD | Clean |
| QA | `test/docs/final-delivery-s2` | `da4a6e1ae66b0572072da19643fc274660a3395e` | `C:\Users\Admin\AppData\Local\Temp\asm8-rbac-phase2-final-20261213\qa` | `da4a6e1ae66b0572072da19643fc274660a3395e` | Detached HEAD | Clean |

The requested branch names identify the approved targets; exact SHA checkouts were used for verification. No branch-tip substitution occurred.

The original workspace remains on branch `test/docs/final-delivery-s2`, HEAD `84e207bbe4574e7bc80891f8e644e2604a5c7cd6`. Its pre-existing untracked `cacfile_patch/` directory was left untouched. The only new untracked workspace path is this QA evidence directory. No tracked application files are modified.
