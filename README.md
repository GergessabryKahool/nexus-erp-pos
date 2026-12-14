# Nexus ERP POS

A full-stack, server-backed **Enterprise Retail, Restaurant, Inventory, Online Orders & Financial Accounting Suite** built with **Next.js 15**, **React 19**, **TypeScript**, and **PostgreSQL**.

> **Live Interactive Browser Demo (GitHub Pages Sandbox):**
> **[https://gergessabrykahool.github.io/nexus-erp-pos/](https://gergessabrykahool.github.io/nexus-erp-pos/)**
> *(Runs the real Nexus POS React 19 & Liquid Glass UI with an in-browser stateful sandbox for instant preview; clone and run with PostgreSQL below for full server-backed production persistence.)*

---

## Core Modules

- **Retail POS & Cashier**: Fast barcode / serial / IMEI checkout, discounts, taxes, split payments, wallet payments (Vodafone Cash / InstaPay SMS matching), thermal & A4 receipt printing, sales returns, and partial returns.
- **Cash Shifts & Drawer Reconciliation**: Opening balances, cash-in/cash-out movements, shift closing reports, variance tracking, and multi-branch shift monitoring.
- **Multi-Warehouse Inventory & Transfers**: Lot/batch tracking, expiry tracking, unit conversions, negative-stock protection, reservation floors, and full transfer workflow (`DRAFT → PENDING_APPROVAL → APPROVED → LOADED → IN_TRANSIT → RECEIVED`).
- **Purchasing & Suppliers**: Purchase orders, partial/full goods receipts, supplier invoices with VAT accounting, supplier returns, and credit refunds.
- **Restaurant & Kitchen Operations**: Table management, dine-in / takeaway / delivery orders, kitchen status board, modifiers, and automatic recipe ingredient deduction.
- **Online Orders, Couriers & Shipping**: Manual orders, CSV/XLSX bulk import, stock reservation, courier assignment & COD balance settlements, public order tracking links, and carrier webhook sync.
- **Customer Portal, Loyalty & Reservations**: OTP customer login, digital receipts, loyalty points & reward coupons, gift cards, online table/service reservations, and moderated customer reviews.
- **Double-Entry Financial Accounting & Reports**: Chart of accounts, balanced posted journal triggers, Trial Balance, Profit & Loss, Balance Sheet, historical AR/AP Aging, General Ledger drilldown, branch analytics, and CSV exports.
- **Security & Administration**: `scrypt` password hashing, `HttpOnly` / `SameSite=Strict` signed sessions, 84 granular RBAC permissions, branch-level data isolation, device authorization & Ed25519 licensing, append-only audit logs, AES-256-GCM encrypted backups, and real-time Server-Sent Events (SSE).

---

## Tech Stack

- **Framework:** Next.js 15.5 (App Router) + React 19 + TypeScript 5.8
- **Database:** PostgreSQL 16+ (`pg`) with 36 versioned SQL migrations (`db/migrations/`)
- **Testing:** Node.js Test Runner (`tsx --test`) + isolated PostgreSQL integration/security/report suites + Playwright E2E

---

## Quick Start

### 1. Start PostgreSQL

```bash
docker compose up -d
```

Or point `.env.local` to any local PostgreSQL instance.

### 2. Configure Environment

Copy `.env.example` to `.env.local` and set a strong `SESSION_SECRET` (32+ characters) and `DATABASE_URL`:

```bash
cp .env.example .env.local
```

### 3. Install Dependencies & Run Migrations

```bash
npm install
npm run db:migrate
```

For a fresh local development database (never run on a live database):

```bash
npm run db:seed
```

### 4. Start the Application

```bash
# Development
npm run dev

# Production
npm run build
npm run start
```

Open `http://localhost:3000`.

---

## Testing & Verification

All write, integration, security, report, and browser suites run against **isolated ephemeral local PostgreSQL databases** that are automatically dropped on teardown:

```bash
npm run typecheck
npm test
npm run test:deployment
npm run test:reports
npm run test:integration
npm run test:e2e
```

---

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture & transactional invariants
- [SECURITY.md](./SECURITY.md) — Security model & deployment hardening checklist
- [DEPLOYMENT-READY.ar.md](./DEPLOYMENT-READY.ar.md) — Production cutover & preflight guide (Arabic)
- [SYSTEM-FEATURES-GUIDE.ar.md](./SYSTEM-FEATURES-GUIDE.ar.md) — Feature guide (Arabic)
- [ONLINE-GUIDE.ar.md](./ONLINE-GUIDE.ar.md) — Online orders & courier guide (Arabic)
- [LICENSE-ACTIVATION.ar.md](./LICENSE-ACTIVATION.ar.md) — Cryptographic licensing guide (Arabic)
- [DEVICE-OPERATIONS.md](./DEVICE-OPERATIONS.md) — Device inspections, warranty & service operations
- [SALES-SHIPPING.md](./SALES-SHIPPING.md) — Sales portal & shipping rate rules
