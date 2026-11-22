# Device operations and seller workflow

Open `/operations` while signed in. Links are available from Products and Online. These tools use the existing visual styles and server database. No new live password/account is generated.

Printing update (22 October 2026): use browser A4/thermal printing for Arabic receipts. Raw Web Serial printing currently accepts basic ASCII only and rejects unsupported Unicode or embedded printer control bytes before requesting a device. The writable-stream API and failure cleanup are covered by automated mocks; no physical printer, scale or camera was exercised in this review. Receipt QR contains invoice details and does not certify tax-authority approval.

## External device review

Open **التحقق من الجهاز**. Choose a catalog phone to prepare its IMEI, or type an IMEI for a prospective device, then open the source. The links do not automatically send device identifiers. Review each SIM's IMEI separately.

- [Telephony](https://telephony.gov.eg/) is the Egyptian registration/fee service. Its result is not a police theft clearance.
- [GSMA Device Check](https://devicecheck.gsma.com/rtlapp/index) covers reported lost/stolen and block-list status. GSMA is not an Egyptian government authority. Its service requires an account; the page includes its business contact link.

**Automatic government/GSMA lookup is not configured or implemented.** Authorized service access and documented API details are required before implementing a direct connector. No guessed endpoint, reverse-engineered mobile-app credential or synthetic clean-device result is used.

For an already cataloged device, staff with `devices.inspect` can record a manual observation: matching IMEI, source, source-appropriate result, fees if explicitly reported, observation date, reference and notes. Records always display manual provenance and reviewer/time. An absent record means unverified. A not-listed observation is not proof of ownership or absence of all reports. Records are history, not a live certificate; existing records cannot be edited from this tool. Device identity and product history remain protected.

Tab navigation was repaired to prevent rendering a previous tab's data. Empty forms now explain their requirements: inspection needs an available device, commissions need branch employees, warranty issuance needs a completed eligible invoice and service intake needs a recorded warranty (including expired warranties).

## 2. Used-device inspection

Choose the branch and device, complete all inspection checks, note defects/replaced parts and attach up to four JPEG/PNG/WebP images of at most 2 MB each. The server verifies image decoding, limits dimensions, re-encodes JPEG and strips metadata. Photos are stored privately in PostgreSQL, require inspection permission, and respect the inspection branch. A timestamp, inspector and identity snapshot are retained. Saving the same request twice creates one inspection. Inspection history prevents hard-deleting the device or changing its identity.

## 3. Verify devices at preparation and return

Online order items capture device identity. Preparing an identified device and physically receiving its return require a matching serial, IMEI 1 or IMEI 2 for each item. A mismatch rolls back the entire action and changes no stock. Non-serialized items retain their normal workflow. The ordinary invoice-return form also requires device scanning for identified products. Online sold orders still return through their existing online flow.

The scanner can act as a keyboard, or the operator can type the value. This checks against the stored identity; it is not a manufacturer's authenticity/blacklist check.

## 4. Overdue follow-up

The follow-up tab lists delayed confirmation, preparation, unchanged carrier status, pending returns and carrier sync errors. Defaults are 24/48/72/48 hours, editable per branch by preparation managers. The visible list refreshes once per minute. Managers can assign an active branch employee, notes and a next-contact time. The reason resolves when the operating status resolves; this is an in-app work list, not a new SMS/WhatsApp delivery service. Ordinary view-only users do not receive the employee picker.

## 5. Shipping rates and exceptions

Configure branch rates for a government or a specific area. A matching area rate takes priority over the government rate. Official locations must first be loaded from the seller portal. No tariff amounts are invented.

The seller portal fetches the rate when the destination/warehouse changes. An override, or a destination without a configured rate, requires a reason. The order may be saved, but confirmation and stock reservation are blocked until a user with `online.shipping` approves that exact order version. Editing the commercial shipping snapshot invalidates prior approval. Existing pre-feature orders are not retroactively assigned guessed tariffs.

## 6. Seller commissions

No live commission rule is enabled by default. An authorized manager chooses a fixed amount per order or a percentage of the product subtotal, excluding shipping/tax, for a branch seller. The rule is captured on new portal orders. Later rule changes do not reprice old orders.

Commission remains **expected** until internal delivery is completed and recorded courier collection transactions cover the order total. In the commission screen, allocate an already-recorded collection from the same courier; allocations cannot exceed the collection or the order, and do not deposit cash a second time. This is manual allocation for commission eligibility, not carrier statement import/reconciliation (recommendation 1 was not requested).

Pay a due commission through an open cash shift. The drawer and balanced expense journal are posted once. An unpaid returned/cancelled order loses eligibility; paid commission becomes recoverable. Confirm actual cash recovery separately; the system does not pretend the employee already repaid it. Duplicate request keys cannot double-pay or double-recover cash.

## 7. Warranty and service

An identified device with a positive configured warranty duration gets one invoice-linked certificate upon online delivery. Existing completed POS invoice items can be issued a certificate explicitly from this tab. The identity and expiry are stored. Completed returns void the affected certificate.

Intake requires the matching device scan and complaint. Service stages are Received → Diagnosed → Repairing → Ready → Handed over. Each step records operator, time and notes; handover requires another scan. The service device is customer property and is not added to sellable stock. The cost field is an **estimate only**, not a payment receipt or invoice. Coverage displayed at intake is based on date/return status; actual repair coverage must follow shop terms.

## Turbo and courier setup

Turbo now exists as a shipping-company courier record for each current branch, and is initialized during fresh setup/new branch creation. It does not mean an external shipment was created.

1. Record and approve the order, then prepare it (scan serialized devices).
2. Assign **Turbo — شركة الشحن** from the order's own branch.
3. Physically hand over the package, then use the existing Dispatch action to issue stock once.
4. In order details, link the **existing numeric Turbo shipment code** from the connected carrier account. The internal `ON-...` order number and barcode are not substitutes for that code.
5. The system verifies the code through Turbo and displays verified carrier status. The database records which internal order belongs to that shipment. No amount/name guesswork is used for matching.

The code submitted in the user's screenshot was checked read-only; the carrier returned HTTP 404 / Shipment not found. This was not a successfully linked shipment. Errors now distinguish missing shipment, denied provider access and provider rate limiting without exposing the key. For other failures, retain the last verified status and retry.

Carrier status sync remains separate from internal delivery accounting and physical returns. Public HTTPS and Turbo webhook registration are still required for incoming internet callbacks. The local polling worker must also be running; see [shipping setup](./SALES-SHIPPING.md).

## User privacy and supervisor role

The active-shift endpoint now returns only the actor's own shifts unless the actor has administrator/user-directory permissions. The browser no longer stores bootstrap/actor/user directories in the legacy localStorage keys, and the old demo identity list was removed. Cash-register reports remain behind their existing explicit financial permissions.

In Users → Add user, choose **Supervisor / مشرف** and a branch. The server applies the operational permission preset. It excludes account/credential administration, backend/backup access and commission disbursement. Creating a supervisor still requires user-management permission and authority to grant every preset permission. The owner supplies the username/password; no password is invented.

## Sales courier contact — 2026-10-14

The seller portal's own-order list now shows the assigned internal courier name/phone and, for bound shipments, Turbo's verified captain name and both available phone numbers. Valid numbers are callable links. Unassigned couriers and unavailable phone numbers have explicit empty states. Only contacts belonging to the seller's own branch-scoped orders are returned; no courier balances or full courier directory are added.

Edit an internal courier's phone under Online → Couriers. The seller sees the current value on the next visible-page refresh (every 15 seconds) or by pressing Refresh. Turbo contacts refresh through the existing authenticated shipment lookup/worker, with five-minute polling for due shipments. The portal's 15-second refresh reads the last verified data; it does not query Turbo every 15 seconds. Contact-only changes are persisted even with an unchanged shipment status. A successful provider response that clears a phone removes the previous value; provider errors retain the last verified contact/status.

## Completed 100-product demo reset

[Reset preview script](./scripts/reset-phone-shop.ts) prepares 60 phones, 10 other devices and 30 accessories, with 970 opening stock units. Every identified device is one SKU/piece; serials and IMEIs are explicitly synthetic, and prices/specifications are training examples. Three demo customers and suppliers are also prepared. Every opening movement uses the standard stock/ledger posting function.

The reset was tested twice in an isolated database: exactly 100 products each time, unique identifiers, balanced journals, and unchanged credentials/branches. The subsequent [live reset result](./review-results/phone-shop-live-reset.json), recorded on 2026-10-14, confirms application after the owner requested retaining login accounts. Users, roles, permissions, branches, warehouses and configuration were unchanged; a fresh database backup preceded the reset. A new read-only verification during the courier-contact continuation found 100 products, 60 phones, 970 units, six accounts and no sales/orders. The reset was not repeated in this continuation. Its apply mode still requires an explicitly matching database and scope confirmation and uses one transaction without `TRUNCATE ... CASCADE`.

Do not run the ordinary seed script on the live database to perform this reset; ordinary seeding can reset the administrator password.
