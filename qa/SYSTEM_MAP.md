# SYSTEM MAP — Nexus ERP POS

**Baseline Commit:** `d45cbbd` (`main`) + verified QA remediation diff (`db/migrations/037`–`038`, domain/API/UI hardening)  
**Verified Date:** 2026-12-22  
**Source Snapshot:** `362` files under `src/` (enumerated via `scripts/full-audit-inventory.ts` and `scripts/qa-inventory.ts`)

---

## 1. Runtime & Stack Architecture

- **Framework:** Next.js `15.5.29` (App Router) + React `19.1.0` + TypeScript `5.8.2`
- **Runtime (QA Environment):** Node.js `v24.20.0`, Windows, headless Chrome via Playwright `1.64.1`
- **Database:** PostgreSQL `18` (`pg 8.16.3`), isolated loopback QA maintenance cluster on `127.0.0.1:55473` (`DATABASE_URL` pointing to `postgres` maintenance DB; every suite creates and drops its own ephemeral child database)
- **Schema Depth:** `38` SQL migrations (`001_initial.sql` through `038_catalog_barcode_lookup.sql`), `140` applied public tables, `306` foreign-key constraints (`0` unvalidated). Complete table/key/index catalog in `qa/SCHEMA.md`.

```
Browser (Chrome / POS / Portal / Customer)
   │
   ├─► Next.js Middleware + App Router (15 page routes, RTL Arabic / LTR English)
   │
   ├─► API Route Layer (90 route modules / 142 HTTP handlers)
   │     ├─ Auth, Signed Sessions (HttpOnly, SameSite=Strict), Device Authorization, Ed25519 License
   │     ├─ 84 RBAC Permissions + Branch Isolation (permanent vs temporary grant boundaries)
   │     ├─ 50 Generic Resources (/api/resources/[resource])
   │     └─ 29 Transactional Posting Actions (/api/actions/[action])
   │
   ├─► Domain Services (src/lib/domain/* & src/lib/server/*)
   │     ├─ Atomic POS Checkout (/api/checkout) & Sales (/api/sales)
   │     ├─ Returns, Credit Allocation, Loyalty & Gift Cards
   │     ├─ Multi-Warehouse Inventory, Batches, Transfers, Purchasing & Counts
   │     ├─ Restaurant Orders, Kitchen KDS, Recipes & Settlement
   │     ├─ Online Orders, Couriers, Shipping Rates, Commissions & Turbo Carrier
   │     ├─ Cash Shifts, Drawer Movements & Immutable Closure Snapshots
   │     ├─ Double-Entry General Ledger & Financial Statements
   │     └─ Support Tickets, Notifications, Realtime SSE Bus, Encrypted Backups
   │
   └─► PostgreSQL 18
         ├─ Deferred exact-balance posted journal trigger (036 + 037: line_count >= 2, SUM(debit) = SUM(credit))
         ├─ Append-only audit_logs immutability trigger (036)
         ├─ Advisory transaction locks (sale idempotency, shifts, device scans, wallets, shipping rates)
         └─ Catalog & barcode lookup indexes (038: product_barcodes_product_unit_idx)
```

---

## 2. Application Surface Inventory

Detailed per-item declarations and runtime trace statuses are maintained in `qa/INVENTORY.md`.

| Surface | Count | Scope |
|---|---:|---|
| Next.js App Router pages (`src/app/**/page.tsx`) | 15 | Public (`/login`, `/register`, `/license`, `/book`, `/reviews`, `/customer/login`), Capability-token (`/track/[token]`, `/reservation/[token]`), Customer (`/customer`, `/customer/receipt/[id]`), Staff (`/`, `/backend`, `/operations`, `/sales-portal`, `/manage/customer-reviews`) |
| Navigation menu leaves (`src/features/retail/navigation.ts`) | 196 | Mapped across `26` workflow families (`0` unmapped leaves) |
| API route modules / HTTP handlers | 90 / 142 | REST JSON, multipart uploads, CSV/JSON/PGDMP downloads, and `/api/realtime/events` SSE |
| RBAC permission codes (`src/lib/permissions.ts`) | 84 | Enforced on routes, resources, actions, SSE delivery, and navigation |
| Generic CRUD resources (`/api/resources/[resource]`) | 50 | Declarative read/write permissions + branch scope SQL |
| Server posting actions (`/api/actions/[action]`) | 29 | Strict DTO parsing (`src/lib/domain/action-input.ts`) + UUID idempotency keys |
| Native JSX control declarations | 1,148 | Static inventory in `qa/INVENTORY.md` |
| PostgreSQL tables / FK links / migrations | 140 / 306 / 38 | Full applied schema in `qa/SCHEMA.md` |

---

## 3. Financial & Inventory Accounting Invariants

1. **Exact Posted Ledger Balance (Migration `037`):** Deferred constraint triggers on `journal_entries` and `journal_lines` reject at `COMMIT` any `POSTED` journal entry with `< 2` lines or `SUM(debit) <> SUM(credit)` down to a single `numeric(18,4)` unit (`0.0001`).
2. **Exact Monetary & Quantity Boundaries:**
   - Monetary values: `numeric(18,4)` (`0.0001` precision) enforced on sales tenders, split payments, customer credit limits, AR/AP settlements, purchase order/receipt costs, inventory workspace/movement costs, wallet transfers, commission allocations, and financial statement balance checks.
   - Stock quantities: `numeric(18,6)` (`0.000001` precision) with `COUNT` units restricted to integers (`0` decimals) across POS sales, returns, stock counts, reservations, inventory workspace, inventory movements API, batch receipts, stock transfers, purchase orders/receipts/returns, restaurant orders, and online orders.
   - Cumulative return allocation (`src/lib/domain/returns.ts`): prevents repeated partial returns from exceeding original line totals or leaving unreversed VAT behind.
3. **Concurrency & Locking Discipline:**
   - Row-level locks (`FOR UPDATE`) and deterministic `pg_advisory_xact_lock` keys serialize competing sales on last stock, transfer dispatches, online reservations, simultaneous product edits (microsecond `editVersion` returning `409 Conflict`), customer credit limit checks, gift card spending, shift closures, return posting, wallet verification, and restaurant order settlements.
4. **Security & Multi-Branch Isolation:**
   - Branch-scoped actors cannot read or mutate foreign branch resources, shifts, wallets, support tickets, operations records, or SSE streams.
   - Temporary `user_permission_grants` cannot be escalated into permanent role assignments.
   - Wallet sales require atomic `/api/checkout` with transfer evidence; cash/return/expense movements reconcile against open shift drawers and immutable `shift_closure_reports`.
