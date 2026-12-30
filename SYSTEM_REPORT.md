# System Architecture & Behavior Report (`NSEGDS`)

This report describes what actually exists in the codebase (`NSEGDS/backend` and `NSEGDS/frontend`), written in simple English. No passwords, secret keys, `.env` values, or real people's data are included.

---

## 1. ROLES

The backend (`NSEGDS/backend/src/middleware/auth.js` and `User.js`) normalizes all user roles into **5 canonical roles**, with office levels determined by `user.locationId.type` (`zone`, `woreda`, `kebele`, or `null` for Admin):

| Level | Role Name (Canonical) | Legacy Aliases Accepted | Office Type | Main Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **System** | `admin` | `SYSTEM_ADMIN`, `system_admin` | None (`null`) | System governance only: bootstrap the Zone office, create/manage/recover Zone Officers, and view the immutable Audit Log. Blocked from operational work (stock, goods, orders, households, distributions). |
| **Zone** | `zone_officer` | `ZONE_EXPERT`, `zone_expert` | `zone` | Trade governance: create Woredas/City Administrations, manage commodities & monthly quota rules, publish Zone→Woreda monthly allocations, review/approve Woreda supply orders, acknowledge shortages, manage Woreda Officers & Zone/Woreda Distributers, run alert scans. |
| **Zone** | `distributer` | `STOREKEEPER`, `store_manager` | `zone` | Physical stock handler at Zone store: receive stock from suppliers, dispatch approved Woreda orders using FEFO, record physical stock counts, request adjustments/write-offs. |
| **Woreda** | `woreda_officer` | `WOREDA_OFFICER` | `woreda` | Woreda governance: create Kebeles, verify or return Kebele-registered households, issue Collection Letters for Zone allocations, publish Woreda→Kebele monthly allocations, request goods from Zone, review/approve Kebele supply orders, manage Kebele Officers & Woreda/Kebele Distributers. |
| **Woreda** | `distributer` | `STOREKEEPER`, `store_manager` | `woreda` | Physical stock handler at Woreda store: confirm arrival of Zone shipments, dispatch approved Kebele orders using FEFO, record physical stock counts, request adjustments/write-offs. |
| **Kebele** | `kebele_officer` | `KEBELE_OFFICER` | `kebele` | Kebele governance: manage Gots, register/resubmit/suspend/transfer/remove households, request goods from Woreda, issue Collection Letters for Woreda allocations, approve/reject distribution reversals and stock adjustments, manage Kebele Distributers (with optional Got assignment). |
| **Kebele** | `distributer` | `STOREKEEPER`, `store_manager` | `kebele` | Counter/store handler at Kebele: confirm arrival of Woreda shipments, distribute goods to verified households (with FEFO & quota checks), request reversals, record physical stock counts, request adjustments/write-offs. |

---

## 2. MENUS AND DASHBOARDS

### A. Sidebar Menus
1. **Admin Sidebar** (`NSEGDS/frontend/src/components/AdminSidebar.jsx`) — shown only to `admin`:
   - **Zone Bootstrap** (`/admin?tab=zone`)
   - **Zone Officer Recovery** (`/admin?tab=users`)
   - **Immutable Audit Log** (`/admin/audit-logs`)
2. **Operational Sidebar** (`NSEGDS/frontend/src/components/Sidebar.jsx`):
   - **Zone Officer (`zone_officer`)**:
     - `Overview Dashboard` (`/`), `Zone Officer` (`/zone`), `Store Management` (`/inventory`), `Goods Requests` (`/requests`), `Households & Members` (`/beneficiaries`), `Distribution & Reversals` (`/distribution`), `Reports` (`/reports`), `Alerts & Notifications` (`/alerts`).
   - **Woreda Officer (`woreda_officer`)**:
     - `Overview Dashboard` (`/`), `Woreda Officer` (`/woreda`), `Store Management` (`/inventory`), `Goods Requests` (`/requests`), `Households & Members` (`/beneficiaries`), `Distribution & Reversals` (`/distribution`), `Reports` (`/reports`), `Alerts & Notifications` (`/alerts`).
   - **Kebele Officer (`kebele_officer`)**:
     - `Overview Dashboard` (`/`), `Kebele Officer` (`/kebele`), `Store Management` (`/inventory`), `Goods Requests` (`/requests`), `Households & Members` (`/beneficiaries`), `Distribution & Reversals` (`/distribution`), `Reports` (`/reports`), `Alerts & Notifications` (`/alerts`).
   - **Distributer (`distributer`, all 3 levels)**:
     - `Distributer Workstation` (`/store`)
     - `Store Management` (`/inventory`)
     - `Goods Requests` (`/requests`)
     - `Distribution & Reversals` (`/distribution` — shown **only** to Kebele Distributer)
     - `Alerts & Notifications` (`/alerts`)
     - *(Hidden from Distributer menu without deleting code: `Overview Dashboard`, `Households & Members`, `Reports`.)*

### B. Dashboards & Pages (Cards, Tabs, Buttons)
- **`AdminPage.jsx`** (`/admin`):
  - **Tabs**: `Zone Office`, `Zone Officers & Recovery`.
  - **Cards**: Governance Boundary banner, Zone Administrative Office table, Zone Officer Accounts table.
  - **Buttons**: `View Audit Log`, `Bootstrap Zone + First Zone Officer`, `Add Zone Officer`, `Remove All (count)`, per-row `Reset Password`, `Activate`/`Deactivate`, `Remove`.
- **`ZoneExpertPage.jsx`** (`/zone`):
  - **Tabs**: `Zone Overview`, `Monthly Woreda Allocations`, `Woredas / City Administrations`, `Goods & Quota Rules`, `Woreda Officers & Distributers`.
  - **Cards**: 4 KPI cards (`Woredas in Zone`, `Pending Supply Orders`, `Shortage Orders`, `Expiring (≤ 30 Days)`), Zone Store available stock cards, allocation summary cards.
  - **Buttons**: `Review Woreda Orders`, `Run Daily Alert Scan`, `Allocate Goods to Woredas`, `Allocate <Item>`, `Split Equally`, `Publish Monthly Allocations`, `Print/View Collection Letter`, `Add Woreda / City Administration`, `Add Woreda / City Admin + Officer`, `+ Add Commodity` (`Edit`/`Remove`), `Set Quota Rule` (`Edit`/`Remove`), `Add Woreda Officer`, `Add Woreda Distributer`, `Add Zone Distributer`, `Remove All (count)`, per-row `Reset Password`, `Activate`/`Deactivate`, `Remove`.
- **`WoredaOfficerPage.jsx`** (`/woreda`):
  - **Tabs**: `Verify Households`, `Monthly Allocations & Letters`, `Kebeles`, `Woreda & Kebele Staff`.
  - **Cards**: Alert banners (approved pickup orders, pending Zone allocations), Verify Households table, Allocations cards, Kebeles table, Staff table.
  - **Buttons**: `Supply Orders`, `Verify Selected (n)`, per-row `Verify` & `Return with Reason`, `Issue Letter`, `Print <letterNo>`, `Allocate to Kebeles`, `Add Kebele`, `Add Kebele + Kebele Officer`, `Add Kebele Officer`, `Add Kebele Distributer`, `Add Woreda Distributer`, `Remove All (count)`, per-row `Reset Password`, `Activate`/`Deactivate`, `Remove`.
- **`KebeleOfficerPage.jsx`** (`/kebele`):
  - **Tabs**: `Pending Reversals`, `Monthly Allocations & Letters`, `Returned Households`, `Kebele Distributers`, `Kebele Gots`.
  - **Cards**: Alert banners, Reversals table, Incoming Allocations table, Returned Households table, Gots card, Kebele Distributers table.
  - **Buttons**: `Households Registry`, `Order from Woreda`, `Approve Reversal`, `Reject`, `Issue Letter`, `Print <letterNo>`, `+ Add Got`, `Remove` / `Remove All (count)` (Gots & Staff), `Add Kebele Distributer`, per-row `Edit` (Target Got), `Reset Password`, `Activate`/`Deactivate`.
- **`StorekeeperPage.jsx`** (`/store` — Simple Distributer Dashboard for Zone, Woreda, Kebele):
  - **Tabs**: None.
  - **Cards**: 3 big summary cards (`Received`, `Given Out`, `Available Now`), Store Management summary table (click item to view batches), Last 5 Stock Movements list.
  - **Buttons**: Small `Count Stock` button; big level-specific buttons with waiting task counts:
    - Zone: `Receive from Supplier`, `Send to Woreda` (count)
    - Woreda: `Confirm Arrival from Zone` (count), `Send to Kebele` (count)
    - Kebele: `Confirm Arrival from Woreda` (count), `Give to Household`
- **`DashboardPage.jsx`** (`/` — Officer Live Overview):
  - **Tabs**: None.
  - **Cards**: Hero banner (with Gregorian + Ethiopian date), Workstation quick-links, 6 KPI cards (`Households`, `Goods Requests`, `Month Distributions`, `Shortages & Variances`, `Expiring (≤ 30 Days)`, `Adjustments & Write-Offs`), Goods Requests overview, 2 charts (Live Unexpired Stock, Households by Status), `Stock by Woreda` table, per-commodity progress cards, Active Alerts table.
  - **Buttons**: `Goods Requests`, `Reports`, contextual order buttons (`Review / Decide`, `Dispatch (FEFO)`, `Print Approval`, `Confirm Received`, `View`), `View Inventory`, `Dismiss` alert.
- **`InventoryPage.jsx`** (`/inventory` — Store Management):
  - **Tabs**: For Officers: `Store Management`, `Physical Stock Counts`, `Permanent Stock Ledger`, `Adjustment Approvals`. For Distributers: complex tabs are hidden; only the `Store Management` summary table (with expandable batches) is shown.
  - **Buttons**: `Receive from Supplier` (Zone Distributer), `Count Stock` (Distributer), `Set Office Min Stock` (Officer), per-batch `Adjust` & `Write-Off` (Distributer), `Approve` / `Reject` adjustment requests (Officer).
- **`StockRequestsPage.jsx`** (`/requests`):
  - **Buttons**: `Request Goods`, `Calculate Quota Need`, `Review / Decide`, `FEFO Dispatch`, `Confirm Receipt`, `Acknowledge Shortage`, `Cancel`, `Print`.
- **`BeneficiariesPage.jsx`** (`/beneficiaries`):
  - **Buttons**: `Register Household`, `Export CSV`, `Import CSV`, `Remove All (count)` (Kebele Officer), per-row `Verify` / `Return` (Woreda Officer), `Resubmit`, `Add/Remove Member`, `Reassign Head`, `Suspend` / `Reinstate`, `Request Transfer` / `Approve Transfer`, `Remove` (Kebele Officer).
- **`DistributionPage.jsx`** (`/distribution`):
  - **Buttons**: Household search, `Distribute Goods` (Cash or Sample Gateway), `Verify Receipt`, `Request Reversal` (Kebele Distributer), `Approve` / `Reject Reversal` (Kebele Officer).
- **`ReportsPage.jsx`** (`/reports`), **`AlertsPage.jsx`** (`/alerts`), **`AuditLogPage.jsx`** (`/admin/audit-logs`):
  - Reporting tabs (`Inventory & Warehouse`, `Distribution Volume`, `Allocations & Letters`, `Transfers & Shortages`, `Beneficiaries Demographics`, `Stock Movements Ledger`) with `Export CSV (Excel)` & `Print / Save PDF`; Alert filter/dismiss + `Trigger Rule Scan Now` (Zone Officer); Audit Log action filter + `Inspect` JSON details.

---

## 3. FLOW OF GOODS (Supplier to Household)

| Step | Who Does It | Screen & Button | Status Before → After | How Stock Changes |
| :--- | :--- | :--- | :--- | :--- |
| **1. Supplier → Zone** | Zone `distributer` | `StorekeeperPage.jsx` (`Receive from Supplier`) or `InventoryPage.jsx` (`Receive from Supplier`) | New or existing `Inventory` batch → `available` | Zone `Inventory.quantity` **increases** immediately; `StockMovement` (`receipt`) is logged. |
| **2. Order / Letter Creation** | Child Officer (`woreda_officer` / `kebele_officer`) + Parent Officer | `StockRequestsPage.jsx` (`Request Goods` → `Review / Decide` → `Confirm Approval`), **or** `WoredaOfficerPage.jsx` / `KebeleOfficerPage.jsx` (`Issue Letter` on a `MonthlyAllocation`) | `SupplyOrder`: `pending` → `approved` (or created directly as `approved` from a Collection Letter; `MonthlyAllocation`: `allocated` → `letter_issued`) | **No stock change.** Approval does not reserve or deduct stock. |
| **3. FEFO Dispatch** | Supplying Office `distributer` (Zone or Woreda) | `StockRequestsPage.jsx` (`FEFO Dispatch` → `Confirm FEFO Dispatch`) or `StorekeeperPage.jsx` (`Send to Woreda` / `Send to Kebele`) | `SupplyOrder`: `approved` → `dispatched` (`MonthlyAllocation`: `letter_issued` → `dispatched`) | Supplying office `Inventory` is **deducted** in earliest-expiry (FEFO) order inside a DB transaction (`StockMovement`: `transfer_out`). Receiving office is **not** credited yet. |
| **4. Confirm Arrival** | Receiving Office `distributer` (Woreda or Kebele) | `StockRequestsPage.jsx` (`Confirm Receipt` → `Confirm Arrival`) or `StorekeeperPage.jsx` (`Confirm Arrival from Zone/Woreda`) | `SupplyOrder`: `dispatched` → `received` (or `received_with_shortage` if `received < sent`) | Receiving office `Inventory` **increases** by `quantityReceived` across the dispatched batches (`StockMovement`: `transfer_in`). |
| **5. Shortage Review** *(if any)* | Parent Approving Officer | `StockRequestsPage.jsx` (`Acknowledge Shortage` → `Submit Shortage Acknowledgement`) | `shortage_status`: `none` → `accepted` or `under_investigation` | **No stock change.** |
| **6. Kebele → Household** | Kebele `distributer` | `DistributionPage.jsx` (`Distribute Goods`) or `StorekeeperPage.jsx` (`Give to Household`) | `Distribution.status`: `Completed` | Kebele `Inventory` **deducted** by FEFO (`StockMovement`: `distribution`); household `QuotaBalance.used` **increases**. |

---

## 4. ALLOCATIONS AND SUPPLY ORDERS

- **How they connect**:
  - A `MonthlyAllocation` is a plan/entitlement published by a parent officer (`zone_officer` → Woredas, or `woreda_officer` → Kebeles).
  - When the receiving officer clicks **Issue Letter**, the backend (`allocationController.issueCollectionLetter`) atomically assigns a collector (`assignedDistributerId`), generates `letterNo`, sets `MonthlyAllocation.status = 'letter_issued'`, and **creates a pre-approved `SupplyOrder`** (`status: 'approved'`, linked via `allocationId` and `supplyOrderId`).
- **Can goods be sent from an allocation without a request/SupplyOrder?**
  - **No.** All inter-office physical dispatch and receipt (`dispatchSupplyOrder`, `confirmReceipt`) operate only on `SupplyOrder` documents. A `MonthlyAllocation` cannot move stock until `Issue Letter` creates its linked `SupplyOrder`.
- **Who decides the amount at each level?**
  - **Monthly Allocations**:
    - *Zone → Woreda*: `zone_officer` sets `allocatedQuantity` per Woreda (must not exceed uncommitted Zone available stock) and sets `unitPrice`, `quotaPerPerson`, `minPerHousehold`, `maxPerHousehold`.
    - *Woreda → Kebele*: `woreda_officer` sets `allocatedQuantity` per Kebele (must not exceed uncommitted Woreda available stock), but **inherits** the Zone's `unitPrice` and quota rules.
  - **Ad-hoc Supply Orders**: Child officer (`woreda_officer` or `kebele_officer`) enters `quantityRequested`; parent officer (`zone_officer` or `woreda_officer`) decides `quantityApproved` (from `0` up to `min(quantityRequested, parentAvailableStock)`).

---

## 5. OTHER FLOWS

- **Household Registration & Verification**:
  - Kebele Officer registers a household (`status: 'registered'`, generates `rationCardId`, increments Kebele/Woreda counts).
  - Woreda Officer either **Verifies** (`'verified'`, eligible for distribution) or **Returns** with a reason (`'returned'`). Kebele Officer can edit and **Resubmit** (`'registered'`).
  - Adding a family member or reassigning the household head on a `'verified'` household resets status to `'registered'` for Woreda re-verification.
  - Kebele or Woreda Officer can **Suspend** (`'suspended'`) or **Reinstate** (`'registered'`). Transfers between Kebeles require request + approval and preserve monthly quota usage.
- **Quota Calculation**:
  - `computeAllowedQuota(rule, familySize)` (`NSEGDS/backend/src/utils/quotaHelper.js`): if `familyTiers` exist, uses the matching tier; otherwise `base = quantityPerPerson * familySize`, clamped by `minPerHousehold` and `maxPerHousehold`.
  - Tracked per Ethiopian Calendar month (`YYYY-MM`, folding Pagumen into month 12) in `QuotaBalance`, resetting to `0` each new Ethiopian month.
- **Distribution**:
  - Kebele Distributer selects a `'verified'` household (filtered by `assignedGots` if set on the Distributer), chooses `HEAD` or `PROXY` collector (name + ID), verifies quota and price ceiling, deducts stock via FEFO, and issues a `RC-...` receipt.
- **Reversal**:
  - Within `reversalWindowDays` (default 7 days), Kebele Distributer requests reversal (`status: 'Reversal requested'`). Kebele Officer approves or rejects. Approval atomically restores stock to the original batch, reduces `QuotaBalance.used`, marks original `'Reversed'`, refunds any electronic `PaymentTransaction`, and creates a `REV-...` record.
- **Stock Count**:
  - Distributer records shelf count (`StockCount`). If variance exceeds `stockCountVariancePct` (default 5%), flags `isAboveThreshold` and alerts office officers. Does not change stock directly.
- **Adjustment & Write-Off**:
  - Distributer submits adjustment or write-off with a reason. Positive adjustments apply immediately. Reductions/write-offs whose monthly cumulative total exceeds `adjustmentApprovalPct` (default 5% of batch `originalQuantity`) create a `StockAdjustmentRequest` (`pending`) for a same-office Officer to approve/reject.
- **Shortage & Low-Stock Alerts**:
  - Delivery shortages (`received < sent`) set `SupplyOrder.status = 'received_with_shortage'` and require parent officer acknowledgement (`accepted` or `under_investigation`).
  - Low-stock thresholds (`StockLevel.minLevel`) trigger `low_stock` alerts after deductions/adjustments; daily `alertJob.js` scans for expiring batches (`<= 30 days`) and overdue dispatches (`> 3 days`).
- **Collection Letters**:
  - Issued once per `MonthlyAllocation` (`LTR-...` + verification code), printable via `CollectionLetterModal.jsx`, and automatically create the `approved` `SupplyOrder` for pickup.

---

## 6. BUSINESS RULES ENFORCED BY THE BACKEND

- **Strict Separation of Duties**:
  - `admin` cannot perform operational actions; only creates Zone + Zone Officers and views Audit Logs.
  - Officers approve/verify/set rules/acknowledge shortages; Distributers handle physical stock (receive, FEFO dispatch, confirm arrival, distribute, count, request adjustments/reversals).
  - Requesters cannot approve their own `StockAdjustmentRequest`.
  - One user = one role & one office (`updateUser` blocks role/location changes).
  - Creator-only user deletion (`createdBy === req.user._id`) and no self-deactivation/self-deletion.
  - *Note*: No explicit "last active officer" check was found in `userController.js` or `locationController.js`.
- **Office Scoping (`locationScope.js`)**: Every query/action is restricted to the user's own office or descendant offices (Kebele Distributer also restricted to `assignedGots` if set).
- **BR-05 (Supplier Entry)**: Supplier stock can enter **only** at a `zone` store by a Zone `distributer`.
- **BR-06 (FEFO & No Expired Stock)**: `deductStockFEFO` and `previewBatchesFEFO` sort by `expiryDate: 1` and strictly exclude expired or non-available batches.
- **BR-08 (Uniqueness)**:
  - Household **Fayda ID**: exact 16 digits, globally unique across all heads and active (non-`removed`) members.
  - Non-Fayda ID: unique per `(idType, normalizedId, issuingKebeleId)`.
  - Household **Phone**: exact 10 digits starting with `09` or `07`, globally unique across `Beneficiary`.
  - Staff **Email**: unique when non-empty; **Username**: unique lowercase.
- **Password Policy (`passwordValidator.js`)**: 8–64 chars, no spaces, not letters-only or numbers-only, ≥1 uppercase, ≥1 lowercase, ≥1 digit, ≥1 special char (excluding `.`), must not contain username, and not in common passwords list.

---

## 7. PAYMENT

- **No real online payment integration exists.**
- `paymentGatewayController.js`, `paymentGatewayService.js`, `PaymentTransaction.js`, `SamplePaymentModal.jsx`, and `DistributionPage.jsx` implement **Cash at Counter (`CASH`) plus a simulated sandbox gateway (`mode: 'SANDBOX_SAMPLE'`)**.
- The sandbox includes 3 sample providers (`TELEBIRR_SAMPLE`, `CBE_BIRR_SAMPLE`, `CHAPA_SAMPLE`), a fixed test OTP, 15-minute expiry, and `"Simulate Declined"` / `"Authorize Sample Payment"` buttons for demonstration and testing.

---

## 8. COMPLEXITY

- **Repeated / Unused Backend Code**:
  - `stockRequestRoutes.js` + `stockRequestController.js`, `transferRoutes.js` + `transferController.js`, `enterpriseDistributionRoutes.js` + `enterpriseDistributionController.js`, and `systemAdminController.js` exist in `NSEGDS/backend/src/` but are **not mounted** in `app.js`.
- **Dangerous / High-Impact UI Actions**:
  - **`Remove All (N)`** on `BeneficiariesPage.jsx` (Kebele Officer), `AdminPage.jsx`, `ZoneExpertPage.jsx`, `WoredaOfficerPage.jsx`, and `KebeleOfficerPage.jsx` (Staff & Gots) uses only a browser `window.confirm` (or direct action) without typed confirmation.
  - **Bulk CSV Import** on `BeneficiariesPage.jsx` allows up to 1,000 rows at once.
- **Confusing / Overlapping UI Areas**:
  - **Dual Supply Paths**: Users can move stock via *both* `MonthlyAllocation` → `Issue Letter` *and* ad-hoc `Request Goods` on `StockRequestsPage.jsx`.
  - **Payment UI Edge Case**: On `DistributionPage.jsx`, if `totalPayable === 0`, selecting a sample gateway hides the gateway button and silently submits `CASH`.
  - **Shared `errorMsg` in Modals**: `DistributionPage.jsx` displays the page-level `errorMsg` inside reversal modals as well as at the top of the page.

---

## 9. SIMPLIFY (UI-Only vs Backend Changes & Risk)

| Simplification Idea | Scope Needed | Risk | Notes |
| :--- | :--- | :--- | :--- |
| **Hide complex tabs/menus for Distributers & show simple Store Summary** | **UI-only** *(already done)* | **Low** | Does not touch models, FEFO, quotas, or approvals. |
| **Hide `Remove All` buttons or replace with a safer confirmation modal** | **UI-only** | **Low** | Prevents accidental mass deletion during demo/defense without touching backend routes. |
| **Hide `Bulk CSV Import` or `Reports` extra tabs from specific roles** | **UI-only** | **Low** | Keeps backend endpoints intact while simplifying screens. |
| **Replace `window.confirm` on `Remove` buttons with styled modals** | **UI-only** | **Low** | Improves UX consistency without API changes. |
| **Remove/hide ad-hoc `Request Goods` and force Allocation-only flow** | **UI + Backend** | **Medium** | Would require disabling `POST /supply-orders` for ad-hoc requests and updating tests (`revisedWorkflows.test.js`). |
| **Delete unmounted legacy files (`stockRequest*`, `transfer*`, `enterpriseDistribution*`)** | **Backend cleanup** | **Low–Medium** | Safe only if no unit tests import them directly; verify test imports first. |
| **Connect real Telebirr / CBE Birr / Chapa live APIs** | **Backend + External Keys** | **High** | Requires merchant credentials, webhooks, and security/reconciliation changes; not recommended right before defense. |
| **Change quota/FEFO/verification rules or add "last active officer" lock** | **Backend + Tests** | **Medium–High** | Touches core transactions and existing Jest suites. |

---

## 10. TESTS (`npm test`)

Command run: `npm --prefix NSEGDS/backend test` (`jest --runInBand --detectOpenHandles --forceExit`)

- **Overall Result**: `12 passed, 1 failed` out of `13` test suites | `104 passed, 1 failed` out of `105` tests (`126.411 s`).
- **Passing Suites (12)**:
  - `PASS tests/revisedWorkflows.test.js` (`63.126 s`)
  - `PASS tests/monthlyAllocationAndLetters.test.js` (`12.812 s`)
  - `PASS tests/hierarchicalOnboarding.test.js` (`11.096 s`)
  - `PASS tests/paymentGatewayIntegration.test.js` (`9.065 s`)
  - `PASS tests/businessRules.test.js` (`10.656 s`)
  - `PASS tests/auth.test.js` (`6.729 s`)
  - `PASS tests/defenseFeatures.test.js`
  - `PASS tests/securityAndScoping.test.js`
  - `PASS tests/revisedBusinessLogic.test.js`
  - `PASS tests/validationMiddleware.test.js`
  - `PASS tests/paymentGatewayUnit.test.js`
  - `PASS tests/passwordValidator.test.js`
- **Failing Suite (1)**:
  - `FAIL tests/userPasswordRules.test.js` (`5.246 s`) — 1 test failed (`accepts strong compliant password and creates user`): `TypeError: Location.findById(...).select is not a function` at `userController.js:391`, because the unit test's `Location.findById` mock returns a plain object without a `.select()` chain method.
