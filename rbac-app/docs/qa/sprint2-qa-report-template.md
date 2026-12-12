# Sprint 2 QA Report — Template

> This is a fill-in template, not a test report. At Phase 1, Sprint 2 execution is `NOT RUN`; no PASS/FAIL result or Sprint 2 screenshot is claimed here.

*Pre-final reference SHAs — Subject to replacement when AI-1/AI-2 deliver final validated commits.*

| Component | Pre-final reference SHA | Final validated / executed SHA | Status |
|---|---|---|---|
| Baseline (`main`) | `c3fbda77c0e82cf1bef46b17f8105f06cfb47ecf` | [record actual SHA] | Reference |
| Backend (`fix/backend-hardening-s2`) | `9631939ce1a5776305357f22a5ebf6544d68b581` | [record actual SHA] | Pending final validated commit (N1 patch) |
| Frontend (`fix/frontend-hardening-s2`) | `aa78a92fc863f2d2774e839ba8a8306d547d6ed6` | [record actual SHA] | Pending final validated commit (F4 browser test) |
| QA branch (`test/docs/final-delivery-s2`) | `c5cbc4e5439d6c2b766844828dcfc015f883da63` | [record actual SHA if updated] | Phase 1 HEAD |

## 1. Run information

- Execution date/time and timezone: [NOT RUN]
- Environment and browser: [NOT RUN]
- Test database identifier (non-sensitive): [NOT RUN]
- Commands and working directories: [NOT RUN]
- Evidence location: [PENDING]

## 2. Planned contract checks

| Test ID | Expected result | Status | Evidence / notes |
|---|---|---|---|
| T08 | HTTP 400; `error.code === "VALIDATION_ERROR"`; `error.details[].issue === "WEAK_PASSWORD"` | NOT RUN | [pending] |
| AUTH-04 | 401 codes distinguish `UNAUTHENTICATED`, `INVALID_TOKEN`, `TOKEN_EXPIRED` | NOT RUN | [pending] |
| AUTH-08 | `grantType` required; only `password` accepted | NOT RUN | [pending] |
| ROLE-01/07 | Roles `q`, `sort`, default `name`, and query validation | NOT RUN | [pending] |
| T23 | BR-04 last Super Admin invariant and F1/F3 role assignment/deletion race | NOT RUN | [pending] |
| T24 | F5 stale 401 session guard, F4 modal focus trap, N1 `users:update` on Super Admin | NOT RUN | [pending] |
| Integration | Final backend/frontend SHA pair verification and rerun | BLOCKED | Awaiting final validated AI-1/AI-2 SHAs |

## 3. Execution summary

| Area | Status | Summary |
|---|---|---|
| Backend | NOT RUN | [add command, counts, failures, log link] |
| Frontend | NOT RUN | [add browser/build, coverage, evidence link] |
| Integration | BLOCKED | [record final SHA pair, then result] |
| Postman | NOT RUN | Collection assertion update and execution pending a later authorized phase |
| Screenshots | PENDING | Follow [`screenshot-plan.md`](screenshot-plan.md); Sprint 1 images are not Sprint 2 evidence |

## 4. Findings and limitations

- [Finding, severity, affected SHA, evidence, disposition]
- [Blocked item and reason]
- Do not convert a planned case, source review, or Sprint 1 evidence into a Sprint 2 PASS.

## 5. Final decision

**Sprint 2 QA decision: NOT RUN**

Complete only after execution on the final validated SHA pair. Record unresolved failures, accepted risks, and evidence links before changing the decision.
