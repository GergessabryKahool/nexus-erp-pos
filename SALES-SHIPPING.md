# Sales portal and device inventory

## Open the portal

On the current local network: `http://192.168.1.6:3000/sales-portal`.
The address depends on the computer's current LAN IP. It is **not an internet URL**.
Administrators can open it with their existing login. For each representative, create an ordinary user in the existing user manager, assign a branch, and grant **salesportal.access / صفحة السيلز**. No additional online, product, inventory or administrator permission is necessary. Existing credentials and accounts were not changed.

Each seller sees only their own portal orders. The warehouse list and catalog are scoped to their branch. Catalog prices come from the existing pricing engine, with tax and shipping shown in the total; cost and device identifiers are not exposed in this portal. Catalog search returns up to 50 matching products. Orders paginate by 20.

## Phones and serials

In Products → Add product, choose Phone or Device. New devices default to pieces, ambient storage, no weight and no lot tracking. Enter NEW/USED, serial, IMEI 1/2, brand/model/color, storage/RAM, battery health, warranty months and accessories as appropriate. The Phones filter provides a dedicated catalog view.

A serial or IMEI identifies **one physical device per SKU**, not multiple units of the same model. Use a distinct SKU for each identified device. IMEIs must be 15 digits and cannot be duplicated in either IMEI slot. Creating the product does not add stock; receive one piece through Inventory. Identifiers cannot change once stock movements or online order items exist. Repeat generic receipts, negative stock, multiple pieces, variants and lot tracking are blocked for identified devices. Transfer and linked physical return workflows retain the identity.

## Orders and inventory

1. A seller chooses existing priced products, customer phone/address, government/area and shipping. Shipping is entered as a proposed amount: the carrier documentation does not supply a tariff quote API. The manager reviews it before confirmation.
2. The order appears in **Online → Pickup requests** with source SALES_PORTAL, still using DELIVERY fulfillment.
3. Confirm reserves stock; Prepare and Assign use existing workflow; Dispatch issues stock once.
4. Carrier status is separate from internal fulfillment/accounting. Binding a shipment and receiving callbacks do not issue stock, post sales or collect money.
5. A returned carrier status does not restock goods. Request return and Receive return after actual inspection using existing controls. Repeated action requests do not apply stock twice.

## Turbo: status-only integration

Open order details and enter its **existing Turbo shipment code**, then Verify and link. No shipment creation, update, cancellation, resend or deletion is called. The link is checked through the authenticated account at the fixed official HTTPS host. A shipment cannot belong to two internal orders. Rebinding an existing order is deliberately unavailable in this first version.

Server configuration (ignored local environment; never put keys in NEXT_PUBLIC variables):

```text
TURBO_API_KEY=<private server key>
TURBO_CLIENT_CODE=<private client code>
```

Run the status worker beside Next.js:

```powershell
npm run shipping:sync
```

The worker polls due shipments every 15 seconds in bounded batches; each successfully checked shipment is due again after five minutes. Provider failures keep the last verified status and schedule retry after a minute. The worker must be restarted when the computer/application restarts; production hosting should supervise it as a separate service. The current local worker has been started separately from the development server.

For callbacks, configure Turbo to POST to:

```text
https://<your-public-domain>/api/shipping/turbo/webhook
```

The sample webhook has no documented signature. Its body is treated only as an untrusted shipment-number hint. Only already-bound codes are checked using the server's authenticated carrier connection; unverified payload status, prices, reasons and remote IDs are never applied. Stored status comes exclusively from that verified lookup. Database leases serialize syncs, identical updates create no duplicate event, and callbacks cannot move inventory or money. A provider outage can delay updates; the worker retries. Repeated hints within the short lease are coalesced, with the periodic check recovering missed transitions.

The seller's visible order list refreshes every 15 seconds while the tab is visible. With a publicly reachable HTTPS callback, updates can normally appear on its next refresh after provider verification. This is not a guarantee of zero latency. On the current private LAN, Turbo cannot reach the callback; authenticated polling and manual sync are available for bound shipments.

No public HTTPS domain, reverse proxy or carrier-side callback registration was configured in this task. These require the deployment address from the owner. Do not provide the LAN URL to the carrier as a public callback.

Provider documentation: [Turbo external API](https://documenter.getpostman.com/view/15418034/2sBXc7L4mN). Governments and areas are fetched from the official service and cached in the database for one day; screenshot codes were not guessed. Live read-only government/area/status/search calls succeeded. End-to-end callbacks from Turbo over the internet remain unverified.

## Verification

Use the existing isolated integration runner (never reseed the live database):

```powershell
npm test
npm run build
node scripts/test-integration.mjs --commerce-only
npm run test:integration
```

Do not rebuild `.next` while integration tests run. Carrier tests use a synthetic HTTP transport only in their temporary server, with fake credentials and a temporary PostgreSQL database. The regular suite clears the real carrier environment. See [QA report](./QA-REPORT.md) for actual results and limitations.
