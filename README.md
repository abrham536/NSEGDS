# Web-Based Essential Goods Distribution and Inventory Management System
### North Shewa Zone Administration — Amhara National Regional State, Ethiopia

A full-stack, role-based inventory management and essential goods distribution platform built for the administrative hierarchy (**Zone → Woreda → Kebele → Household**) of North Shewa Zone, Amhara Region, Ethiopia.

---

## Core Design Principles

1. **One Owner Per Step (Strict Separation of Duties)**:
   - Nobody verifies or approves their own work.
   - **Admin** only bootstraps the Zone office & first Zone Officer, helps recover locked Zone Officer accounts, and reads the immutable Audit Log—Admin cannot touch stock, orders, goods, quotas, households, or distributions.
   - **Officers** (`Zone Officer`, `Woreda Officer`, `Kebele Officer`) manage child offices/accounts, rules, approvals, and household verification—never physical stock.
   - **Distributers** *(Zone, Woreda, Kebele)* are the sole handlers of physical goods (`receive` from supplier at Zone only, `FEFO dispatch`, `confirm receipt`, `adjust/write-off`, `StockCount`, and at Kebele only: `distribute` to households).
2. **One Permanent Ledger**:
   - All physical inventory lives in one FEFO-ordered `Inventory` + immutable `StockMovement` ledger. Nothing is edited or deleted; counter errors are corrected by Kebele Officer-approved **Distribution Reversals**, and shelf discrepancies are reconciled via **Physical Stock Counts** + reasoned adjustments.
3. **System-Driven Communication**:
   - Every status transition (`SupplyOrder`, household registration/verification/return, quota blocks, reversal requests, and daily alerts) creates targeted in-app `Notification` records for the next responsible actor.

---

## Actors & Hierarchy ("Who Creates Whom")

| Role | Scope | Creates / Manages | Core Responsibilities |
|---|---|---|---|
| **Admin (`admin`)** | System | Zone office + first `zone_officer` | Bootstraps Zone, recovers locked Zone Officer accounts, reads immutable `AuditLog`. |
| **Zone Officer (`zone_officer`)** | Zone | Woredas + `woreda_officer` + Zone `distributer` | Manages Goods & Quota Rules, approves/rejects Woreda `SupplyOrder`s, sets Zone min stock, monitors Zone live dashboard (`BR-22`). |
| **Woreda Officer (`woreda_officer`)** | Woreda + Kebeles | Kebeles + `kebele_officer` + Woreda `distributer` | Submits orders to Zone, approves Kebele orders, **verifies or returns households** (`BR-11`), approves inter-Kebele household moves. |
| **Kebele Officer (`kebele_officer`)** | Kebele | Kebele `distributer` | Registers/corrects households & members, reassigns head, submits orders to Woreda, sets Kebele min stock, **approves distribution reversals** (`W8`). |
| **Distributer (`distributer`)** | Zone, Woreda, or Kebele | — | Zone supplier receipts (`BR-05`), FEFO dispatch & receipt confirmation (`W2`), Physical Stock Counts (`W7`), and at Kebele: household handover (`W4`) + proxy capture (`BR-20`). |

---

## Key Business Rules (`BR-01` – `BR-22`)

- **`BR-01`–`BR-04` Unified `SupplyOrder`**: `pending → approved | rejected | cancelled → dispatched → received | received_with_shortage`. Approval is capped at parent office's available unexpired stock and does not reserve stock; shortages at arrival are permanently logged and flagged to both Requester and Approver Officers.
- **`BR-05`–`BR-07` Stock & FEFO**: Stock enters **only** from suppliers at the Zone store. Earliest-expiry-first (`FEFO`) batch issuing blocks expired stock. Corrections occur strictly via permanent ledger adjustments with mandatory reasons.
- **`BR-08`–`BR-11` Households**: System-wide unique ID numbers (16-digit Fayda / Kebele ID) with soft warnings for matching name + phone in the same Kebele. Adding a member or reassigning head triggers Woreda re-verification; removing a member (e.g., `"deceased"`, `"marriage"`) applies immediately.
- **`BR-12`–`BR-15` Ethiopian Calendar Quotas & Atomic Distribution**:
  `Allowed = min(QuantityPerPerson × ActiveFamilySize, MaxPerHousehold)` per Ethiopian Calendar month (`YYYY-MM` E.C., folding 5–6 day *Pagume* into *Nehase*). Multiple visits per month are allowed until quota is exhausted (`BR-15`).
- **`BR-19` Physical Stock Count (`W7`)**: Immutable shelf counts vs. book balance; differences > 5% notify the office Officer and are closed via reasoned adjustments.
- **`BR-20` Proxy Collector**: Records proxy collector name & ID on `Distribution` and receipt; warns Kebele Officer if the same collector ID collects for > 3 households in a month.
- **`BR-21` Distribution Reversal (`W8`)**: Kebele Distributer requests reversal with reason within 7 days (once per receipt); Kebele Officer approves/rejects; approval atomically restores batch stock, reduces quota used, and writes a linked reversal record.

---

## Quick Start Guide

### 1. Backend Setup & Seed
```bash
cd backend
npm install
npm run seed
npm start
# API runs at http://localhost:5000 (Health: /api/v1/health)
```

### 2. Run Tests
```bash
cd backend
npm test
```

### 3. Start Frontend Client
```bash
cd frontend
npm install
npm run dev
# Vite runs at http://localhost:5173
```

---

## Seeded Demo Credentials
All seeded accounts share the default password **`Admin@123456`**:

| Username | Role | Office |
|---|---|---|
| `admin` | Admin | System Governance (`/admin`) |
| `zone_officer` | Zone Officer | North Shewa Zone |
| `zone_distributer` | Distributer | North Shewa Zone Store |
| `woreda_officer` | Woreda Officer | Debre Berhan City Administration |
| `woreda_distributer` | Distributer | Debre Berhan Woreda Store |
| `kebele_officer` | Kebele Officer | Baso Kebele |
| `kebele_distributer` | Distributer | Baso Kebele Store |
