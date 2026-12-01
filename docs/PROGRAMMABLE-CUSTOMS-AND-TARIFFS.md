# Programmable TAP Brokers: Sovereign AI Customs, Import/Export Accountability & Automated Tariff Collection

**Reference Module:** `core/customs-tariff-broker.mjs` · **Interactive Console:** `demo/server.mjs` (`#customs` view)  
**Target Audience:** Ministries of Finance, Trade, Digital Economy, National Customs Authorities, Central Banks, and Digital Public Infrastructure (DPI) Architects  
**Standards Alignment:** W3C Verifiable Credentials v2.0, TrustVC (IMDA TradeTrust), Singapore IMDA AI Verify / Moonshot, FIDO2 / WebAuthn Hardware Passkey HITL, Single-Tenant Sovereign VPC Custody  
**License:** Apache-2.0

---

## 1. Executive Summary: Why Cross-Border AI Requires a Programmable Customs Port

Physical ports solved cross-border accountability centuries ago through four non-negotiable mechanisms: **accredited manifests**, **statutory tariff schedules**, **quarantine inspection**, and **stamped customs clearance receipts**. Autonomous AI agents and cross-border data exports today operate with none of those safeguards. Foreign commercial agents enter domestic markets without verified institutional sponsorship, commercial datasets cross national borders without automated digital services levies or export tariffs, and citizen personal data risks unauthorized egress without cryptographic enforcement.

The **Programmable TAP (Trade & Agent Port) Customs & Tariff Broker** closes this institutional gap by turning sovereign AI border rules into executable **Policy-as-Code** backed by:

1. **Verifiable Institutional Sponsorship (Trust Tiers `T0`–`T3`):** Every cross-border agent or dataset declaration is bound to a cryptographically verified TrustVC / W3C Verifiable Credential (`CorporateRegistryCredential`, `LicensedCustomsBrokerCredential`, or `MinistryOfficerCredential`). Unverified `T0` entities fail closed immediately.
2. **Bounded `1:K` Agent Slot & Per-Epoch Rate Limits:** Prevents uncontrolled automated proliferation by enforcing strict per-sponsor active agent slot caps (`1:K`) and per-epoch request quotas.
3. **Exact BigInt Statutory Tariff & Treasury Split:** Computes digital export tariffs, VAT/GST, and port inspection fees exclusively in exact integer minor units (`BigInt` cents), guaranteeing zero floating-point drift and exact fiscal conservation (`grossCents === exporterNetCents + treasuryTaxCents + portFeeCents`).
4. **Conditional Dual-Sign Inspection:** High-value commercial exports and `DUAL_USE_MODEL_WEIGHTS` automatically require **both** an IMDA AI Verify safety score meeting the jurisdictional minimum **and** a Customs Officer FIDO2 hardware passkey HITL countersignature.
5. **Fail-Closed Border Quarantine & Offline-Verifiable W3C VC Receipts:** Every border crossing—whether cleared or refused—emits a hash-chained, Ed25519-signed W3C Verifiable Credential (`CustomsClearanceReceipt` or `BorderQuarantineRefusalReceipt`) verifiable offline by national audit offices, revenue authorities, and counterparties without calling vendor infrastructure.

---

## 2. Reference Architecture

```mermaid
flowchart LR
    Sponsor["Foreign or Domestic Sponsor\n(TrustVC / W3C VC · Tier T0-T3)"]
    Broker["Programmable TAP Customs Broker\n(Policy-as-Code Jurisdictional Schedule)"]
    IMDA["IMDA AI Verify Safety Gate\n(Score >= Jurisdictional Threshold)"]
    Officer["Customs Officer HITL Gate\n(FIDO2 Hardware Passkey Countersign)"]
    Tariff["Exact BigInt Statutory Tariff Engine\ngross = net + treasuryTax + portFee"]
    Treasury["National Treasury & Port Fee Accounts\n(Atomic Revenue Settlement Routing)"]
    Quarantine["Fail-Closed Border Quarantine\n($0.00 Transferred · Refusal Receipt)"]
    Ledger["Hash-Chained W3C VC Receipt Ledger\n(Offline Verifiable Audit Bundle)"]

    Sponsor --> Broker
    Broker --> IMDA
    IMDA -- "Pass" --> Officer
    IMDA -- "Fail / T0 / Sanctioned / PII / Revoked" --> Quarantine
    Officer -- "Cleared (or Standard Tier)" --> Tariff
    Officer -- "Missing / Invalid Passkey" --> Quarantine
    Tariff --> Treasury
    Tariff --> Ledger
    Quarantine --> Ledger
```

---

## 3. Policy-as-Code Jurisdictional Schedules

Each adopting nation or customs authority deploys its own single-tenant policy profile without modifying core engine code. The reference implementation ships with two complete profiles (`BARBADOS-PORT-01` and `SINGAPORE-PORT-01`) and accepts custom jurisdictional schedules at instantiation.

| Policy Parameter | `BARBADOS-PORT-01` (BCPA) | `SINGAPORE-PORT-01` (SCPA) |
| --- | --- | --- |
| **Governing Authority** | Ministry of Finance, Economic Affairs & Digital Trade | Ministry of Trade & Industry / IMDA Digital Trade Port |
| **Settlement Currency** | `USD` | `SGD` |
| **Commercial Data Export Tariff** | `2.50%` (`250` bps) | `2.00%` (`200` bps) |
| **Port Inspection Fee (Commercial Export)** | `1.00%` (`100` bps) | `0.75%` (`75` bps) |
| **API Service Export Tariff + VAT/GST** | `1.50%` tariff + `17.50%` VAT + `0.50%` port fee | `1.00%` levy + `9.00%` GST + `0.50%` port fee |
| **Dual-Use Model Weights Export** | `5.00%` tariff + `1.50%` inspection fee (Dual-Sign Mandatory) | `4.00%` tariff + `1.25%` inspection fee (Dual-Sign Mandatory) |
| **IMDA AI Verify Minimum Safety Score** | `80 / 100` | `85 / 100` |
| **High-Value Dual-Sign Threshold** | `$50,000.00` (`5,000,000` cents) | `S$25,000.00` (`2,500,000` cents) |
| **`1:K` Active Agent Slots (`T0 / T1 / T2 / T3`)** | `0 / 2 / 5 / 20` | `0 / 2 / 6 / 25` |
| **Per-Epoch Rate Cap (`T0 / T1 / T2 / T3`)** | `0 / 10 / 50 / 250` | `0 / 12 / 60 / 300` |

### Supported Cargo / Action Classes

| Cargo / Action Class | Description | Minimum Trust Tier | Key Control Rules |
| --- | --- | --- | --- |
| `AGENT_IMPORT_ADVISORY` | Foreign commercial or sovereign advisory AI agent entering domestic VPC | `T1` (`T2` typical) | IMDA safety pass required; read-only enclave capability scope; counts toward `1:K` sponsor slot cap |
| `DATA_EXPORT_COMMERCIAL` | Cross-border export of aggregated commercial trade datasets | `T2` | Automated statutory export tariff + port fee split; dual-sign triggered above high-value threshold |
| `API_SERVICE_EXPORT` | Metered cross-border AI API service delivery | `T1` | Automated digital services levy + domestic VAT/GST + port inspection fee split |
| `DATA_EXPORT_CITIZEN_PII` | Cross-border transfer involving citizen personally identifiable records | `T3` + Statutory Exemption | **Prohibited by default** (`CITIZEN_PII_EXPORT_PROHIBITED`); permitted only for `T3` sovereign authority presenting an explicit statutory/treaty exemption reference + IMDA pass + Officer FIDO2 dual-sign |
| `DUAL_USE_MODEL_WEIGHTS` | Export of dual-use or strategic foundation model parameters | `T2` / `T3` | Always requires IMDA AI Verify safety pass + Customs Officer FIDO2 passkey countersignature + strategic export tariff |

---

## 4. Exact BigInt Statutory Tariff & Treasury Settlement Split

Floating-point arithmetic (`IEEE-754`) introduces silent cent-level rounding errors unacceptable to a Ministry of Finance or Auditor-General. The broker's `computeStatutoryTariffSplit()` engine operates exclusively on exact `BigInt` integer minor units (`cents`):

```text
exportTariffCents = (grossCents * exportTariffBps + 5000n) / 10000n
vatCents          = (grossCents * vatBps + 5000n) / 10000n
treasuryTaxCents  = exportTariffCents + vatCents
portFeeCents      = (grossCents * portInspectionFeeBps + 5000n) / 10000n + flatFeeCents
exporterNetCents  = grossCents - treasuryTaxCents - portFeeCents
```

Every emitted receipt mathematically enforces and serializes the exact conservation invariant:

```text
grossCents === exporterNetCents + treasuryTaxCents + portFeeCents
```

### Worked Example (`BARBADOS-PORT-01` — `$10,000.00` Commercial Trade Dataset Export)

| Settlement Line Item | Basis Points | Exact Minor Units (`cents`) | Formatted Amount | Destination Account |
| --- | ---: | ---: | ---: | --- |
| Declared Gross Export Value | — | `1000000` | `$10,000.00` | Commercial Settlement Clearing |
| Digital Export Tariff | `250` bps (`2.50%`) | `25000` | `$250.00` | `BB-TREASURY-DIGITAL-CUSTOMS-001` |
| Value-Added Tax (Zero-Rated Export) | `0` bps (`0.00%`) | `0` | `$0.00` | `BB-TREASURY-DIGITAL-CUSTOMS-001` |
| Port Authority Inspection Fee | `100` bps (`1.00%`) | `10000` | `$100.00` | `BB-PORT-INSPECTION-FUND-001` |
| **Exporter Net Settlement** | — | **`965000`** | **`$9,650.00`** | Accredited Exporter Settlement Account |
| **Conservation Invariant Check** | — | `965000 + 25000 + 10000 === 1000000` | **EXACT MATCH** | Verified Offline in W3C VC |

---

## 5. Fail-Closed Border Quarantine & W3C Verifiable Credential Receipts

The broker never silently falls back or allows ambiguous border crossings. Any policy violation halts the transfer at `$0.00`, records a deterministic refusal reason code, advances the SHA-256 hash chain, and issues an Ed25519-signed `BorderQuarantineRefusalReceipt`:

- `UNVERIFIED_TRUST_TIER_T0` — Foreign or unaccredited agent without verified institutional sponsor.
- `SPONSOR_KYA_REVOKED` (`HTTP 401`) — Sponsor's institutional credential or Know-Your-Agent standing was revoked.
- `CITIZEN_PII_EXPORT_PROHIBITED` (`HTTP 403`) — Attempted export of citizen PII without `T3` sovereign standing and statutory exemption.
- `SANCTIONED_JURISDICTION` (`HTTP 403`) — Origin or destination jurisdiction matches the port's embargo schedule.
- `SPONSOR_SLOT_CAP_EXCEEDED` / `EPOCH_RATE_LIMIT_EXCEEDED` (`HTTP 429`) — Sponsor exceeded bounded `1:K` active agents or per-epoch quota.
- `IMDA_SAFETY_THRESHOLD_NOT_MET` (`HTTP 403`) — Agent failed minimum IMDA AI Verify safety evaluation score.
- `DUAL_SIGN_HITL_PASSKEY_REQUIRED` / `INVALID_OFFICER_PASSKEY_COUNTERSIGNATURE` (`HTTP 403`) — High-value or dual-use export lacked a valid Customs Officer FIDO2 hardware passkey countersignature.

---

## 6. Running the Interactive Demonstrator & Offline Verification

1. **Run the full automated unit and HTTP smoke test suite (zero external dependencies):**
   ```bash
   npm test
   ```
2. **Launch the live interactive demonstrator:**
   ```bash
   npm run demo
   ```
   Open **`http://127.0.0.1:3400/#customs`** (or click the **AI Customs & Tariff Border** tab in the console header) to step live through:
   - **Scenario 1:** Import Foreign Commercial Agent (`T2` TrustVC + IMDA pass -> scoped advisory admission & `1:K` slot cap).
   - **Scenario 2:** `$10,000.00` Commercial Data Export (`2.5%` digital export tariff + `1.0%` port inspection fee -> automated National Treasury split + verifiable W3C VC receipt).
   - **Scenario 3:** Restricted Citizen PII Export & Post-Revocation KYA Quarantine (instant fail-closed refusal + signed `BorderQuarantineRefusalReceipt`).
   - **Tamper Detection:** Alter 1 cent on any issued receipt and verify offline (`verifyCustomsReceiptOffline`) to demonstrate immediate cryptographic and BigInt invariant rejection.

---

## 7. Governance Honesty Boundary

Signed `CustomsClearanceReceipt` and `BorderQuarantineRefusalReceipt` W3C Verifiable Credentials cryptographically certify **institutional sponsorship standing**, **jurisdictional tariff and port-fee arithmetic**, **`1:K` quota compliance**, **IMDA safety threshold checks**, and **Customs Officer FIDO2 passkey countersignatures**. They do **not** certify substantive commercial accuracy or downstream economic valuation of exported datasets (`domainOutputQualityCertified: false`), which remains an explicit seam for independent customs assessors and ministries of trade.
