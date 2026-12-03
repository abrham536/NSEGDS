# System Architecture & UML Diagrams
**Essential Goods Distribution and Inventory Management System — North Shewa Zone (Revised)**

---

## 1. Three-Tier System Architecture

```mermaid
flowchart LR
    Browser["Presentation Layer\nReact 18 + Vite SPA\n(English / Amharic i18n, Ethiopian Calendar)"]
    API["Application Layer\nNode.js + Express REST API\n(JWT Auth, Strict 5-Role RBAC, Zod Validation, FEFO, Daily Job)"]
    DB["Data Layer\nMongoDB Replica Set\n(ACID Multi-Document Transactions)"]

    Browser -->|"HTTPS / JSON (Bearer JWT)"| API
    API -->|"Mongoose ODM"| DB
```

---

## 2. Actors & Strict Separation of Duties ("One Owner Per Step")

```mermaid
flowchart TD
    Admin["Admin (admin)"]
    Zone["Zone Officer (zone_officer)"]
    Woreda["Woreda Officer (woreda_officer)"]
    Kebele["Kebele Officer (kebele_officer)"]
    Dist["Distributer (Zone / Woreda / Kebele)"]
    Cron["Daily Alert Job"]

    Admin --> UC1["Bootstrap Zone + First Zone Officer & Recover Locked Zone Officer"]
    Admin --> UC2["Read Immutable Audit Log (Cannot touch stock, orders, or households)"]
    Zone --> UC3["Create Woredas, Woreda Officers & Zone Distributers"]
    Zone --> UC4["Manage Goods & Quota Rules; Approve Woreda Orders; Zone Live Dashboard"]
    Woreda --> UC5["Create Kebeles, Kebele Officers & Woreda Distributers"]
    Woreda --> UC6["Order from Zone; Approve Kebele Orders; Verify or Return Households"]
    Kebele --> UC7["Create Kebele Distributers; Register Households & Members; Approve Reversals"]
    Kebele --> UC8["Order from Woreda; Reassign Household Head; Set Kebele Min Stock"]
    Dist --> UC9["Zone: Receive Supplier Stock (BR-05); All Offices: FEFO Dispatch, Receipt, StockCount (W7)"]
    Dist --> UC10["Kebele Only: Counter Distribution (W4), Proxy Collector (BR-20) & Reversal Request (W8)"]
    Cron --> UC11["Daily Scan: Low Stock, 30-Day Expiry, Overdue Transfers (>3 Days)"]
```

---

## 3. SupplyOrder, Household & Distribution Sequence

```mermaid
sequenceDiagram
    actor KebeleOff as Kebele Officer
    actor WoredaOff as Woreda Officer
    actor ParentDist as Parent Distributer
    actor KebeleDist as Kebele Distributer
    participant API as Express API & Services
    participant DB as MongoDB Replica Set

    KebeleOff->>API: POST /api/v1/supply-orders (Kebele -> Woreda)
    API->>DB: Create SupplyOrder (pending) + Notify Woreda Officer
    WoredaOff->>API: POST /api/v1/supply-orders/:id/decide (approve <= available stock)
    API->>DB: Update status=approved + Notify Kebele Officer & Woreda Distributer

    ParentDist->>API: POST /api/v1/supply-orders/:id/dispatch (FEFO)
    API->>DB: Deduct earliest-expiry batches + status=dispatched + Notify Kebele
    KebeleDist->>API: POST /api/v1/supply-orders/:id/receive
    API->>DB: Credit Kebele Inventory + status=received / received_with_shortage

    KebeleOff->>API: POST /api/v1/beneficiaries (Unique ID check)
    API->>DB: Save household (status=registered) + Notify Woreda Officer
    WoredaOff->>API: POST /api/v1/beneficiaries/:id/verify (or /return with reason)
    API->>DB: Update status=verified + Notify Kebele Officer

    KebeleDist->>API: POST /api/v1/distributions (Head or Proxy Collector)
    API->>DB: ACID Tx (Ethiopian Month Quota -> FEFO Deduct -> QuotaBalance -> Receipt)
    API-->>KebeleDist: Return Official Receipt (RC-KEB-EC_YYYY-MM-XXXX)
```

---

## 4. Revised Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    LOCATION ||--o{ LOCATION : "parentId (Zone->Woreda->Kebele)"
    LOCATION ||--o{ USER : "assigned office (createdBy hierarchy)"
    LOCATION ||--o{ INVENTORY : "holds FEFO batches"
    LOCATION ||--o{ STOCK_COUNT : "physical shelf counts"
    LOCATION ||--o{ BENEFICIARY : "kebeleId / woredaId"
    GOODS ||--o{ INVENTORY : "batch item"
    GOODS ||--o{ QUOTA_RULE : "monthly limit"
    BENEFICIARY ||--o{ QUOTA_BALANCE : "Ethiopian month usage"
    BENEFICIARY ||--o{ DISTRIBUTION : "receives / reverses"
    SUPPLY_ORDER ||--o{ STOCK_MOVEMENT : "dispatched & received ledger"
    USER ||--o{ AUDIT_LOG : "immutable audit trail"
    USER ||--o{ NOTIFICATION : "workflow & daily alerts"
```
