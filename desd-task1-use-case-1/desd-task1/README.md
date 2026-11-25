# Bristol Regional Food Network - Use Case 1 (Camunda 8)

Producer Product Listing and Inventory Management, built as two executable BPMN processes,
Camunda Forms, Node.js job workers, a simulated external certification service and tests.

## What was tested and what was not
- **Tested here (17 passing unit tests, `npm test`):** validation rules, seasonal/stock helpers,
  the product store, every job handler (valid / rejected / outage paths) against the real mock
  service, and a check that every job type in the BPMN files has a handler. The BPMN XML and form
  JSON were checked for well-formedness and that every element has a diagram shape.
- **Not tested here:** running against a live Camunda cluster (no Docker or network in my
  environment). Open both `.bpmn` files in Camunda Modeler first and fix any version warning it
  shows. Match `@camunda8/sdk` to your cluster's minor version and check the SDK docs if a
  connection variable name differs from `.env.example`.

## How the solution works (big picture)
1. **Process 1 `product_listing`**: producer submits a form -> *Validate listing* -> invalid? the
   producer corrects it (loop) -> organic claimed? *Verify certificate* against the external
   service -> on outage an **error boundary event** starts a counted retry loop with a timer ->
   after 3 attempts an **admin does a manual check** -> *Publish product* -> *Notify producer*.
2. **Process 2 `inventory_update`**: starts from a producer form **or** from the message
   `stock-changed` (so the Use Case 2 order process can trigger it later). *Update stock* then
   gateways apply the rules: stock = 0 -> UNAVAILABLE; restocked, in season and currently
   UNAVAILABLE -> AVAILABLE; otherwise no change.
3. **Service tasks are jobs.** Each has a job type; `src/workers.js` polls Camunda and runs the
   matching function in `src/handlers.js`, then completes the job (or throws a BPMN error).
4. **The model makes the decisions.** Workers only compute facts (`isValid`, `inSeason`, ...);
   the gateways in the BPMN branch on them, which keeps the model and code traceable.

## Run it
```
npm install
cp .env.example .env        # edit for local Camunda 8 or SaaS
npm test                    # unit tests (no Camunda needed)
npm run mock-service        # terminal 1: fake certification service on :4010
npm run workers             # terminal 2: job workers
npm run deploy              # once: deploys forms then processes
npm run start-instance -- valid
```
Scenarios: `valid`, `invalid`, `organic-ok`, `organic-rejected`, `organic-outage`,
`stock-zero <productId>`, `stock-refill <productId> <qty>`. Watch instances in **Operate**; do
user tasks (correction, manual check) in **Tasklist**. To see the start forms, start the process
from Tasklist instead of the script. Product ids (`P-0001`...) appear in the worker log and in
`data/products.json`.

Suggested demo order: valid -> invalid (fix in Tasklist) -> organic-ok -> organic-rejected ->
organic-outage (wait ~30 s for 3 attempts, then complete the manual task) -> stock-zero P-0001
-> stock-refill P-0001 20.

## File guide
Code files explain themselves in their header comments; BPMN files carry XML comments on the key
elements. JSON cannot hold comments, so the forms are explained here.

| File | Purpose |
|---|---|
| `processes/product-listing.bpmn` | Process 1 (see above). Retry counter = FEEL script task; retry wait = timer; outage = error boundary event |
| `processes/inventory-update.bpmn` | Process 2. Two start events (form, message). Two tasks share job type `set-product-status`, with a task header `status` choosing UNAVAILABLE or AVAILABLE |
| `forms/listing-form.form` | Used by the start event **and** the correction task. Fields: name, description, category, price, quantity, availability dates, farm origin, harvest date, allergens, best-before, organic checkbox, certificate number (hidden unless organic ticked). A text block shows `{{validationMessage}}` only when there are problems |
| `forms/manual-verification-form.form` | Admin form: shows product and certificate, one checkbox `organicVerified` |
| `forms/stock-update-form.form` | Producer form: productId, new total quantity, optional new dates |
| `src/validation.js` | Pure validation rules for a listing |
| `src/inventory.js` | `isInSeason`, `initialStatus` |
| `src/product-store.js` | JSON-file product "database" (swap for a real DB later) |
| `src/mock-cert-service.js` | Simulated external service: `ORG-9999` = outage (503), `ORG-` + 4 digits = valid, else rejected |
| `src/handlers.js` | One function per job type; no SDK dependency, so it is unit testable |
| `src/workers.js` | Registers the handlers with Camunda; unexpected errors become job failures (then incidents) |
| `scripts/deploy.js` | Deploys forms first, then BPMN |
| `scripts/start-instance.js` | Starts the demo scenarios |
| `test/*.test.js` | The 17 unit tests |

## Mapping to the marking criteria
- **Operational BPMN (Sprint 2):** pools/lanes are *not* drawn yet - add Producer / Marketplace /
  Certification Service pools with message flows in Modeler for the top band. Alternative paths,
  exceptions (error boundary, timer, manual fallback) are already modelled.
- **Camunda automation / Sprint 3:** forms, user tasks, service tasks, variables, gateways, timers,
  errors, a message start event and an external service integration are all demonstrated.
- **Task 2 readiness:** publish `stock-changed` from the order process; product ids and the store
  interface are the integration points.

## Still to do for Task 1 (not in this repo)
Second functionality (Use Case 2 or 3), strategic BPMN, i* SD/SR models, product backlog and
sprint plan, LESP evaluation, and the contribution matrix. Known simplifications: published
products are AVAILABLE immediately (no timer opens the season on its start date), an unknown
productId raises an incident instead of a modelled error path, and notifications are logged.
