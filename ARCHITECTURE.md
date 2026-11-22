# Architecture

## Request path

```mermaid
flowchart LR
  UI[Next.js client] --> API[Route handler]
  API --> AUTH[Signed session + RBAC]
  AUTH --> DOMAIN[Transactional business service]
  DOMAIN --> DB[(PostgreSQL)]
  DOMAIN --> AUDIT[Audit log + notifications]
```

The API is the authority for connected products, stock, pricing, sales, transfers, restaurant state, and user permissions. It uses parameterized PostgreSQL queries and transaction boundaries for state changes. All 196 visible menu leaves are mapped to current workspaces. Their source mapping, actual API/SQL/browser verification, unused modules and remaining provider/hardware boundaries are documented separately in [AUDIT_REPORT.md](./AUDIT_REPORT.md); navigation alone is not functional certification.

## Core invariants

- A completed sale writes sale, items, payments, stock ledger entries, shift cash movement, receivable when credit is used, and audit entry in one transaction.
- Inventory balance is locked before each movement. Negative stock is rejected by default, and every quantity change creates an immutable `inventory_movements` record.
- Receiving a transfer applies a destination movement only after the transfer reached `IN_TRANSIT`; dispatch applies source movements in the same status change transaction.
- Price calculation reads product price and the highest applicable active pricing rule on the server.
- Restaurant state changes are allow-listed and stored in `restaurant_order_status_history`; recipe ingredient movements are posted when an order is completed.
- User permission checks occur in each route handler through `requirePermission`. A UI tab being hidden never authorizes a request.

## Database

`db/migrations/001_initial.sql` defines normalized entities for users/RBAC, branches, inventory, purchasing, sales, accounting, cash/shifts, restaurant, HR, notifications, settings, and audit logs. `scripts/migrate.mjs` applies versioned migrations. `scripts/seed.mjs` creates a local administrator and minimal explicit test data.

## Scope of the current test application

The app now includes connected purchasing, HR actions and registers, balanced manual journals, receivable/payable collection, stock counts/reservations, label preparation, and database backup. Master-record CRUD uses server-owned table/field allowlists; transaction workflows use dedicated actions with permission, scope, and audit checks. Checkout and action request keys provide transactional retry protection. System administrators have global branch access; other actors retain their assigned branch scope. See [REVIEW-REPORT.ar.md](./REVIEW-REPORT.ar.md) for the remaining functionality and validation limits before deployment.
