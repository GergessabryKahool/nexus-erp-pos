# TEST MATRIX — Nexus ERP POS

**Isolated Build:** `.local-backups/qa-final` (rebuilt cleanly after all fixes on 2026-12-22)  
**Database Isolation:** 100% ephemeral child databases on local PostgreSQL 18 (`127.0.0.1:55473/postgres`), dropped after each suite. Zero writes to any operational database.  
**Counting Rule:** Named assertions are counted once within each suite. Navigation/route smoke checks are reported separately from business/SQL assertions.

---

## 1. Static Analysis, Unit Tests & Production Build

| Suite | Command | Assertions / Scope | Result | Status |
|---|---|---|---:|---|
| TypeScript static analysis | `npm run typecheck` | `tsc --noEmit` across `362` `src/` files + tests | `0` errors | **VERIFIED** |
| Unit, security, partial-refund & Cairo DST DB tests | `RUN_ASSISTANT_REPORT_DB_TESTS=1 npm test` | `45` test files (`tests/*.test.ts`, incl. `partial-refunds.test.ts` & `qa-domain-boundaries.test.ts`) | `266 / 266` | **VERIFIED** |
| Production Next.js build | `npm run build` | Compiled `.next` bundle in `.local-backups/qa-final` | `0` errors | **VERIFIED** |
| Source & schema inventory | `scripts/full-audit-inventory.ts` + `scripts/qa-inventory.ts` | `362` files, `15` pages, `90` API routes (`142` handlers), `196` leaves, `140` tables (`0` invalid FKs) | `100%` | **VERIFIED** |

---

## 2. Core QA Verification Suites (Post-Rebuild Clean Replay)

| Suite | Command | Business / SQL Scope | Checks | Status |
|---|---|---|---:|---|
| Integrity & Boundary Precision | `node scripts/test-integration.mjs --qa-integrity-only` | Schema/FK audit, `0.0001` tender & credit-limit rejection, mid-checkout SQL rollback + idempotent retry, exact journal trigger (`037`), fractional `COUNT` rejection across POS/inventory/workspace/movements/batch/transfers/online/restaurant, 4-decimal cost guards, `0.3 - 0.1 = 0.2` decimal stock reservation & sale | `30 / 30` | **VERIFIED** |
| Financial Reconciliation | `node scripts/test-integration.mjs --qa-reconciliation-only` | `REC-0`–`REC-6` (100-unit cash/return/credit/collection/expense/shift close reconciled across dashboard, reports, drawer, GL, Trial Balance, P&L, Balance Sheet, AR/AP aging, stock) + `REC-7` (split VAT refunds & `0.0001` AR/AP balances) | `16 / 16` | **VERIFIED** |
| Purchasing Boundaries & 5-Day Lifecycle | `node scripts/test-integration.mjs --qa-lifecycle-only` | Purchase order/receipt/return precision guards + 5-day 3-branch composite lifecycle (120 SKUs, PO, weighted cost receipt, credit sale, return, reprice, transfer, cycle count, historical snapshot check) | `20 / 20` | **VERIFIED** |
| Multi-User Concurrency (`A`–`M` × 3 rounds) | `node scripts/test-integration.mjs --qa-concurrency-only` | Real signed-in Chromium contexts with PostgreSQL lock barriers (`pg_blocking_pids = 2`): A last unit, B transfer dispatch vs sale, C simultaneous product edits (`409`), D online confirm vs POS sale, E payment vs credit sale, F live session permission revocation, G double return, H delayed checkout retry, I stock report vs receipt, J double shift close, K exact credit limit race, L gift-card double spend, M concurrent restaurant settlement | `47 / 47` | **VERIFIED** |
| Scale & Out-of-Page Search | `node scripts/test-integration.mjs --qa-scale-only` | `1k` & `10k` synthetic catalog/customers (`21ms` SKU, `30ms` barcode), `50k` credit sales (`106ms` dashboard), `100k` movements (`1ms` lookup), real Chrome POS scan + repricing + Product Catalog lookup for `QAS-10000` / `QA-EAN-10000` | `15 / 15` | **VERIFIED** |

---

## 3. API, Security, Deployment & Permission Binding Suites (`31 / 31` Passed)

| Group | Suite | Checks | Replay Status |
|---|---|---:|---|
| API | `scripts/test-integration.mjs` (full end-to-end) | `210 / 210` | **VERIFIED** (post-rebuild) |
| API | `scripts/test-report-audit.mjs` (SQL vs API reports) | `14 / 14` | **VERIFIED** (post-rebuild) |
| API | `scripts/test-audit-security.mjs` (adversarial security & races) | `18 / 18` | **VERIFIED** (post-rebuild) |
| API | `--operations-only` | `22 / 22` | **VERIFIED** (post-rebuild) |
| API | `--inventory-only` | `15 / 15` | **VERIFIED** (post-rebuild) |
| API | `--shifts-only` | `15 / 15` | **PASSED** |
| API | `--transfers-only` | `16 / 16` | **VERIFIED** (post-rebuild) |
| API | `--checkout-only` | `18 / 18` | **PASSED** |
| API | `--return-drafts-only` | `12 / 12` | **PASSED** |
| API | `--customer-only` | `11 / 11` | **PASSED** |
| API | `--products-account-only` | `24 / 24` | **PASSED** |
| API | `--commerce-only` | `17 / 17` | **VERIFIED** (post-rebuild) |
| API | `--resources-only` (all 50 generic CRUD resources) | `91 / 91` | **PASSED** |
| API | `--support-only` | `16 / 16` | **PASSED** |
| API | `--license-only` | `11 / 11` | **PASSED** |
| API | `--online-optin-edit-only` | `19 / 19` | **VERIFIED** (post-rebuild) |
| API | `--report-summaries-only` | `15 / 15` | **VERIFIED** (post-rebuild) |
| API | `--api-regressions-only` | `23 / 23` | **VERIFIED** (post-rebuild) |
| API | `--reset-fixture-only` | `9 / 9` | **PASSED** |
| Deployment | `--test scripts/test-production-validation.mjs` | `6 / 6` | **PASSED** |
| Deployment | `scripts/test-production-bootstrap.mjs --preflight-audit` | `13 / 13` | **PASSED** |
| Deployment | `scripts/test-production-bootstrap.mjs` | `1 / 1` | **PASSED** |
| Backup | `scripts/test-backup-restore.mjs` (`pg_dump` / `pg_restore` round-trip) | `1 / 1` | **PASSED** |
| Grants | `--permission-bindings-only` | `70 / 70` | **VERIFIED** (post-rebuild) |
| Grants | `--device-api-boundaries-only` | `10 / 10` | **PASSED** |
| Grants | `--resource-permission-bindings-only` | `86 / 86` | **PASSED** |
| Grants | `--operations-permission-bindings-only` | `30 / 30` | **VERIFIED** (post-rebuild) |
| Grants | `--posting-permission-bindings-only` | `38 / 38` | **VERIFIED** (post-rebuild) |
| Grants | `--resource-scope-bindings-only` | `274 / 274` | **PASSED** |
| Grants | `--google-auth-bindings-only` | `17 / 17` | **PASSED** |
| Grants | `--turbo-permission-bindings-only` | `16 / 16` | **PASSED** |

---

## 4. Real Browser Control, UI & Specialized E2E Suites (`29 / 29` Passed)

### A. Navigation, Route & Responsive Smoke Coverage (Separated from Business Assertions)
- **App Router Pages Rendered (`test-browser-audit.mjs`):** `15 / 15` **PASSED** (`0` HTTP 5xx, `0` JS errors)
- **Direct Menu Loads (`test-browser-audit.mjs`):** `196 / 196` **PASSED**
- **Sidebar Click Navigation (`test-browser-navigation.mjs`):** `196 / 196` **PASSED** (`8 / 8` navigation history/URL assertions)
- **Responsive Overflow & Direction (`test-browser-audit.mjs`):** `108 / 108` **PASSED** (`9` viewports `[320, 360, 390, 768, 1024, 1280, 1366, 1440, 1920]` × `6` workspaces × Arabic `RTL` & English `LTR`)

### B. Business, Role, Control, Report & Infrastructure Browser Suites

| Category | Suite | Checks | Scope Notes | Status |
|---|---|---:|---|---|
| Controls | `test-browser-auth-controls.mjs` | `9 / 9` | Login, registration, password reset, session controls | **PASSED** |
| Controls | `test-browser-assistant-controls.mjs` | `13 / 13` | AI assistant RBAC, quick reports, ticket creation | **PASSED** |
| Controls | `test-browser-backend-devices.mjs` | `12 / 12` | Backend gate, device approval/blocking, grants, CSV safety | **PASSED** |
| Controls | `test-browser-license-controls.mjs` | `10 / 10` | Pre-login fingerprint, Ed25519 activation, replay/foreign denial | **PASSED** |
| Controls | `test-browser-turbo-controls.mjs` | `8 / 8` | Turbo settings, shipping booking/sync/cancel with synthetic transport | **PASSED** |
| Controls | `test-browser-expense-guidance.mjs` | `4 / 4` | Expense account guidance and validation | **PASSED** |
| Controls | `test-browser-posting-actions.mjs` | `33 / 33` | All `29` posting actions: validation, cancel, submit, persistence | **PASSED** |
| Controls | `test-browser-posting-role-bridge.mjs` | `29 / 29` | Exact permission bridge for all `29` posting actions | **PASSED** |
| Controls | `test-browser-missing-api-bindings.mjs` | `9 / 9` | Campaign dispatch, print & missing API bindings | **PASSED** |
| Controls | `test-browser-navigation.mjs` | `8 / 8` | All `196` menu click loads, Back/Forward, canonical URLs | **PASSED** |
| Controls | `test-browser-online-permissions.mjs` | `13 / 13` | Online role-scoped workflows (create/prepare/dispatch/deliver/return/finance/print) | **VERIFIED** (post-rebuild) |
| UI E2E | `test-browser-audit.mjs` | `14 / 14` | Multi-role journeys, `196` leaves, `15` routes, `108` responsive checks | **PASSED** |
| UI E2E | `test-browser-business.mjs` | `6 / 6` | PO → receipt → transfer → POS sale → return → ledger | **VERIFIED** (post-rebuild) |
| UI E2E | `test-browser-catalog-inventory.mjs` | `10 / 10` | Arabic product CRUD, inventory adjustments, CSV, batches, labels | **VERIFIED** (post-rebuild) |
| UI E2E | `test-browser-customer-positive.mjs` | `8 / 8` | Customer OTP login, receipt link, print, review persistence | **PASSED** |
| UI E2E | `test-browser-restaurant.mjs` | `7 / 7` | Table orders modal, modifiers, kitchen KDS, direct checkout | **VERIFIED** (post-rebuild) |
| UI E2E | `test-browser-sales-portal.mjs` | `8 / 8` | Seller-scoped portal login, quotes, retry, pagination, logout | **VERIFIED** (post-rebuild) |
| UI E2E | `test-browser-operations.mjs` | `11 / 11` | All `13` Operations mutations (inspections, rates, commissions, warranty, service) | **VERIFIED** (post-rebuild) |
| UI E2E | `test-browser-resource-forms.mjs` | `55 / 55` | All `50` generic resource forms + aborted GET recovery | **PASSED** |
| UI E2E | `test-browser-support-settings.mjs` | `30 / 30` | Support lifecycle/attachments, notifications, account avatar/password, settings groups | **PASSED** |
| UI E2E | `test-browser-wallet-backup.mjs` | `7 / 7` | Wallet confirm/reject/SMS/pagination + encrypted JSON & PGDMP backups | **VERIFIED** (post-rebuild) |
| UI E2E | `test-browser-legacy-password.mjs` | `6 / 6` | Legacy password verification & migration | **PASSED** |
| Extra Audit | `test-phase4-ui-bindings.mjs` | `8 / 8` | Quantitative DOM/chart/CSV/AI bindings vs raw SQL | **VERIFIED** (post-rebuild) |
| Extra Audit | `test-report-exports.mjs` | `19 / 19` | All `22` report APIs + `14` UI CSV/filter/print/PDF suites | **VERIFIED** (post-rebuild) |
| Extra Audit | `test-realtime-http-bindings.mjs` | `4 / 4` | Live SSE branch/permission isolation & session revocation | **VERIFIED** (post-rebuild) |
| Extra Audit | `test-http-failure-boundaries.mjs` | `3 / 3` | Safe generic `500` on PG fault, native retry recovery, `503` on down DB | **PASSED** |
| Extra Audit | `test-local-language-deadlines.mjs` | `16 / 16` | Fragmented UTF-8, `3×5MiB` PDFs, `413` ingress cap, `320px`/`768px` English, `408` slow-stream deadlines | **VERIFIED** |
| Extra Audit | `test-security-history.mjs` | `7 / 7` | Dry-run, explicit apply guards, rollback on malformed legacy payload, key-mismatch guard, 500-row batch encryption & verification | **VERIFIED** |
| Migrations | Empirical `035`–`038` upgrade/idempotency/rollback audit | `6 / 6` | Simulated `001`–`034` DB → `scripts/migrate.mjs` → no-op re-run → raw-SQL re-run → `0` dup FKs/triggers → `038`→`034` rollback & re-apply | **VERIFIED** |

---

## 5. Out-of-Scope / Not Applicable Items

| Item | Status | Reason |
|---|---|---|
| Exhaustive state matrix for all `1,148` static JSX controls | **NOT TESTED** (partial via suites) | `qa/INVENTORY.md` explicitly preserves static control declarations as `NOT TESTED` for individual button state permutations not directly mapped to a dedicated assertion. |
| Live external providers & physical peripherals | **NOT APPLICABLE** | Resend email, SMS webhooks, Google OAuth servers, Turbo live carrier API, thermal ESC/POS serial printers, and physical barcode scanners are intentionally excluded from local QA execution. |
