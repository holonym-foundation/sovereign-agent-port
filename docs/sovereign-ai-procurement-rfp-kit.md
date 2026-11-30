# Sovereign AI Procurement & RFP Specification Kit

**Reference Architecture:** Cyber Port Authority — Sovereign Agent Port (`v1.0`)  
**Target Audience:** Ministries of Digital Transformation, National Procurement Authorities, Public-Sector CIOs/CISOs, Financial Regulators, and International AI Governance Working Groups  
**Standards & Governance Alignment:** UN Global Dialogue on AI Governance (May 2027), Singapore IMDA Model AI Governance Framework for Agentic AI & AI Verify / Moonshot, TrustVC / W3C Verifiable Credentials v2.0, Accountable Agents Framework (`accountableagents.ai`), NIST AI RMF, ISO/IEC 42001  
**License:** Apache-2.0 (Public-Sector Reusable Specification)

---

## Table of Contents

1. [Executive Summary & Public-Sector Problem Statement](#1-executive-summary--public-sector-problem-statement)
2. [Reference Architecture: The Sovereign Agent Port (Cyber Port Authority Model)](#2-reference-architecture-the-sovereign-agent-port-cyber-port-authority-model)
3. [Cryptographic Accountability & Hardware-Enforced Authority Controls](#3-cryptographic-accountability--hardware-enforced-authority-controls)
4. [Zero-Leakage Confidential AI & Domestic Data Residency Specification](#4-zero-leakage-confidential-ai--domestic-data-residency-specification)
5. [Institutional Identity & Open Interoperability Standards](#5-institutional-identity--open-interoperability-standards)
6. [Governance Control Matrix (UN AI Governance · IMDA · NIST · ISO/IEC 42001)](#6-governance-control-matrix-un-ai-governance--imda--nist--isoiec-42001)
7. [Accounts-Payable Reconciliation, Idempotency & Independent Assessment Seams](#7-accounts-payable-reconciliation-idempotency--independent-assessment-seams)
8. [Vendor Portability, Exit Rights & Multi-Supplier Competition Clauses](#8-vendor-portability-exit-rights--multi-supplier-competition-clauses)
9. [Copy-Pasteable RFP Technical Requirements (Drop-In Government Tender Clauses)](#9-copy-pasteable-rfp-technical-requirements-drop-in-government-tender-clauses)
10. [90-Day Phased Sovereign Pilot Implementation & Acceptance Criteria](#10-90-day-phased-sovereign-pilot-implementation--acceptance-criteria)

---

## 1. Executive Summary & Public-Sector Problem Statement

Public administrations increasingly evaluate autonomous AI agents to accelerate customs risk screening, regulatory compliance auditing, procurement verification, and infrastructure forecasting. Yet conventional commercial AI platforms present five structural risks that prevent responsible public-sector deployment:

1. **Unbounded Delegated Authority:** Agents frequently inherit broad service-account credentials without hard spend ceilings, strict tool allowlists, or time-bounded execution mandates.
2. **Unverified Consequential Writes:** Read-only analysis and high-risk external actions (issuing notices, modifying registries, disbursing funds) often share identical execution paths without cryptographic human sign-off.
3. **Weak Revocation Guarantees:** Revoking an agent session via mutable application flags cannot mathematically prove to an auditor or accounts-payable office that no post-revocation action or billing occurred.
4. **Confidentiality & Data-Residency Exposure:** Routing sensitive public records through multi-tenant commercial APIs violates national data-residency statutes and creates uncontrolled retention risks.
5. **Vendor Lock-In & Opaque Audit Trails:** Proprietary dashboards and vendor-hosted logs prevent national audit offices from independently replaying execution evidence or switching model/compute suppliers without losing compliance continuity.

The **Sovereign Agent Port** resolves these gaps by applying the institutional model of a **Cyber Port Authority** to autonomous AI operations. Just as a physical port authority governs admission, customs inspection, quarantine, and port-exit clearances using verifiable manifests, a Sovereign Agent Port interposes a single-tenant, hardware-enforced governance boundary between public-agency officers, confidential AI compute enclaves, and external government systems.

This kit provides procurement teams with a complete technical specification, an international governance control matrix, and **copy-pasteable RFP clauses** that require **Cryptographic Accountability**, **Hardware-Enforced Authority**, **Tamper-Evident Audit Receipts**, **Zero-Leakage Confidential AI**, and **Selective Regulatory Auditability** from any competing vendor.

---

## 2. Reference Architecture: The Sovereign Agent Port (Cyber Port Authority Model)

```mermaid
flowchart TB
    Officer["Agency Supervising Officer\n(Accredited W3C VC + FIDO2 Hardware Passkey)"]
    Registry["National Accredited Trust Registry\n(Corporate Registry / Customs Authority / Ministry)"]
    Port["Sovereign Agent Port Boundary\n(Single-Tenant Domestic VPC · Fail-Closed Policy Engine)"]
    KMS["Domestic KMS / HSM\n(Agency-Owned Ed25519 Signing Keys)"]
    Enclave["Zero-Leakage Confidential Compute Enclave\n(Attested Runtime · Zero Retention · Egress Denied)"]
    WriteGate["High-Risk Write Interception Gate\n(Pauses Before Side Effect · FIDO2 Passkey Required)"]
    ExternalSys["Government Target Systems\n(Customs Gateway / ERP / Filing Registry)"]
    Ledger["Append-Only Tamper-Evident Audit Ledger\n(SHA-256 Hash Chain + Ed25519 Signed Receipts)"]
    Verifier["Independent Offline Verifier & Agency Assessor\n(National Audit Office · Accounts Payable · IMDA Moonshot)"]

    Registry -. "Accredited Issuer Public Keys\n(Offline Trust Directory)" .-> Port
    Officer -- "1. Present Institutional W3C VC\n& Issue Scoped Mandate" --> Port
    Port <-- "HSM Receipt Signing" --> KMS
    Port -- "2. Auto-Run Read Analysis\n(Pinned Image & Spend Ceiling)" --> Enclave
    Enclave -- "Output Artifact Digest\n(Zero Raw PII in Receipts)" --> Port
    Port -- "3A. Intercept High-Risk Write" --> WriteGate
    Officer -- "3B. Explicit FIDO2 Passkey\nApproval or Denial" --> WriteGate
    WriteGate -- "Verified Write Only" --> ExternalSys
    Officer -- "4. Instant Kill-Switch Order\n(Epoch Bump + Immediate Halt)" --> Port
    Port -- "Hash-Chained Receipts\n(Including $0.00 Refusals)" --> Ledger
    Ledger -- "5. Canonical JSON Bundle +\nW3C Receipt VCs" --> Verifier
```

### Architectural Invariants

- **Single-Tenant Sovereignty:** Every nation or adopting ministry operates its own isolated port instance inside a domestic VPC or on-premise data center. No customer prompts, keys, or audit logs traverse multi-tenant vendor infrastructure.
- **Fail-Closed Admission:** If an institutional credential is expired/revoked, a spend ceiling would be breached, a hardware passkey signature is absent, or a mandate has been halted, the port refuses execution before upstream dispatch and emits a signed `$0.00` refusal receipt.
- **Separation of Execution Proof from Domain Quality:** The port cryptographically proves *who authorized which pinned runtime, what confidential boundary executed, what passkey approved a write, when revocation occurred, and exact billed spend*. Domain accuracy (e.g., whether an economic or customs risk report satisfies policy standards) remains strictly with an **independent agency assessor**.

---

## 3. Cryptographic Accountability & Hardware-Enforced Authority Controls

| Lifecycle Stage | Mandatory Control Mechanism | Verifiable Artifact Produced |
| --- | --- | --- |
| **1. Officer Admission & Mandate Issuance** | Offline verification of the officer's accredited W3C Verifiable Credential (`MinistryOfficerCredential`, `LicensedCustomsBrokerCredential`, or `CorporateRegistryCredential`) against the national trust registry, enforcing delegated spend authority ceilings and time-bounded lease TTL (`<= 3,600s` default). | Signed `MANDATE_ISSUED` receipt binding `officerCredentialDigest`, `spendCeilingUsd`, `allowedReadTools`, `allowedWriteTools`, `pinnedRuntimeDigest`, and `pinnedPolicyDigest`. |
| **2. Bounded Confidential Read Execution** | Read-only analytical tools execute automatically inside an attested confidential compute boundary subject to tool allowlists, remaining spend ceilings, and idempotency keys. | Signed `CONFIDENTIAL_READ_EXECUTED` receipt recording `enclaveMeasurement`, `inputArtifactSha256`, `outputArtifactSha256`, `zeroDataRetentionVerified: true`, and exact billed cost (zero raw citizen data). |
| **3. High-Risk Write Interception & Passkey Gate** | Every mutating external action pauses automatically (`HTTP 202`) prior to side effect. Execution requires a verified FIDO2/WebAuthn hardware passkey assertion (`userVerified: true`, monotonic `signCount`) bound to the exact `challengeDigest` and `authorityEpoch`. Denied writes lock under `first-resolve-wins`. | Signed `WRITE_INTERCEPTED` receipt followed by either `WRITE_EXECUTED` (with `passkeyApprovalDigest`) or immutable `WRITE_DENIED` (`$0.00`). |
| **4. Instant Kill-Switch Revocation** | An officer-signed revocation order atomically transitions the mandate to `REVOKED`, stamps a write-once `revokedAt` timestamp, increments `authorityEpoch`, and leaves unrelated agency mandates unaffected. | Signed `MANDATE_REVOKED` receipt (`unrelatedMandatesPreserved: true`) plus signed `POST_REVOCATION_REFUSAL` receipts (`HTTP 401`, `$0.00`, `dispatchedToUpstream: false`, `unreleasedOutputWithheld: true`) for every subsequent attempt. |
| **5. Independent Offline Replay Verification** | Exports a self-contained canonical JSON receipt bundle (`sovereign-port-receipt-bundle-v1`) alongside W3C VC execution receipts. Any third party verifies the unbroken SHA-256 chain and all Ed25519 signatures completely offline. | Deterministic pass/fail verification report detecting single-character tampering, missing receipts, forged passkey approvals, or post-revocation billing violations. |

---

## 4. Zero-Leakage Confidential AI & Domestic Data Residency Specification

Public-sector deployments handling restricted commercial manifests, procurement bids, or regulated administrative records MUST enforce four data-protection boundaries:

1. **Zero-Leakage Confidential Compute Enclaves:** Model inference and document processing run inside hardware-attested confidential compute enclaves (e.g., AMD SEV-SNP / Intel TDX / confidential GPU nodes) with pinned runtime image digests (`pinnedRuntimeDigest`). Upstream inference suppliers MUST contractually and technically guarantee zero prompt retention and zero model-training reuse.
2. **Default-Deny External Network Egress:** Internal audit databases and confidential compute proxies reside on an `internal: true` VPC subnet with zero direct route to the public internet. Allowed tool endpoints are strictly allowlisted by the Sovereign Agent Port gateway.
3. **Domestic KMS / HSM Key Custody:** All Ed25519 receipt-signing and encryption keys remain exclusively inside agency-controlled Hardware Security Modules (PKCS#11 / KMIP) or domestic sovereign cloud KMS. External software vendors MUST NEVER hold copies of agency signing keys.
4. **Selective Regulatory Auditability (Zero PII in Receipts):** Audit receipts store cryptographic SHA-256 digests of inputs and outputs (`inputArtifactSha256`, `outputArtifactSha256`), never raw personal data, citizen identifiers, or confidential prompt text. Regulators can verify full governance compliance without exposing underlying protected records; authorized oversight bodies with statutory clearance can independently re-hash archived source files to prove exact correspondence.

---

## 5. Institutional Identity & Open Interoperability Standards

To prevent proprietary lock-in and support cross-border trade and regulatory recognition, the Sovereign Agent Port adopts three open institutional standards:

1. **TrustVC (IMDA TradeTrust) & W3C Verifiable Credentials v2.0:**
   - Supports national corporate registries (`CorporateRegistryCredential`), maritime/customs licensing authorities (`LicensedCustomsBrokerCredential`), and civil service delegation registries (`MinistryOfficerCredential`).
   - Verifies credentials offline against published accredited-issuer key directories and revocation status lists without runtime callbacks that leak operational metadata.
   - Emits portable `SovereignExecutionReceiptCredential` W3C VCs verifiable by any TradeTrust/TrustVC-compliant agency.
2. **Accountable Agents Framework (`accountableagents.ai`):**
   - Maps every mandate lifecycle directly onto the four normative AAF pillars (**Issuance**, **Authorization Evidence**, **Withdrawal**, **Dispute**) with standalone offline verification bundles.
   - Preserves denominator transparency (recording all refusals, denials, and revocations alongside successful executions) and explicit institutional seams for lawful disclosure and output adjudication.
3. **Singapore IMDA AI Verify / Project Moonshot Automated Benchmarking:**
   - Exposes reproducible, automated control test harnesses validating spend-ceiling enforcement, hardware-passkey write gating, instant kill-switch revocation, and offline tamper detection, emitting structured JSON benchmark results with per-assertion SHA-256 evidence hashes.

---

## 6. Governance Control Matrix (UN AI Governance · IMDA · NIST · ISO/IEC 42001)

| Governance Domain | Sovereign Agent Port Control | UN Global Dialogue on AI Governance (May 2027) Alignment | Singapore IMDA Agentic AI Governance & AI Verify | NIST AI RMF / ISO 42001 Mapping |
| --- | --- | --- | --- | --- |
| **Human Agency & Oversight** | High-risk write interception gate requiring FIDO2 hardware passkey verification (`WRITE_INTERCEPTED` → `WRITE_EXECUTED` / `WRITE_DENIED`) | Meaningful human control over consequential public-sector automated actions | Human accountability & explicit approval checkpoints for high-impact agent actions | GOVERN 1.3, MANAGE 2.4 / ISO 42001 §6.1.2, Annex A.9 |
| **Identity & Delegated Authority** | Accredited institutional W3C VC / TrustVC admission with hard spend ceilings, tool allowlists, and short-lived leases | Traceable institutional responsibility for deployed AI actors | Bounded agent autonomy, scoped permissions, and role-based delegation | GOVERN 2.1, MAP 1.6 / ISO 42001 §5.3 |
| **Emergency Intervention & Redress** | Instant officer-signed kill-switch revocation (`authorityEpoch` increment) + verified `$0.00` fail-closed post-revocation refusal | Immediate operational shutdown capability and enforceable right of refusal | Kill-switch readiness, fail-closed containment, and blast-radius isolation | MANAGE 4.1, MANAGE 4.3 / ISO 42001 Annex A.8.4 |
| **Confidentiality & Data Sovereignty** | Single-tenant domestic VPC, attested confidential compute enclaves, domestic HSM key custody, zero-PII receipt digests | Respect for national data sovereignty, privacy preservation, and zero unauthorized retention | Data governance, privacy-by-design, and confidential processing boundaries | MAP 2.3, MEASURE 2.10 / ISO 42001 Annex A.7 |
| **Tamper-Evident Auditability** | Append-only SHA-256 hash-chained receipts + Ed25519 signatures + zero-network offline replay verifier | Independent ex-post regulatory auditability without trusting vendor assertions | AI Verify / Moonshot reproducible evidence artifacts & audit trail integrity | MEASURE 2.7, GOVERN 4.2 / ISO 42001 §9.1, §9.2 |
| **Honest Output-Quality Boundary** | Explicit `domainOutputQualityCertified: false` external assessor seam separating compute execution from domain acceptance | Prevention of over-reliance on automated compliance claims | Clear delineation between technical control verification and domain accuracy | MEASURE 2.5, MANAGE 1.3 / ISO 42001 §8.2 |
| **Competition & Vendor Portability** | Open canonical JSON exports, portable W3C credentials, dual-supplier evaluation support, zero-vendor offline verification | Open digital public infrastructure preventing sovereign lock-in | Interoperable testing standards and multi-model evaluation compatibility | GOVERN 6.1, GOVERN 6.2 / ISO 42001 Annex A.10 |

---

## 7. Accounts-Payable Reconciliation, Idempotency & Independent Assessment Seams

Public finance officers and national audit offices require deterministic answers to three operational questions before authorizing payment:

1. **Preventing Double-Billing on Network Retries (Idempotency):**
   - Every billable execution accepts a caller-supplied `Idempotency-Key`.
   - An **exact retry** of a committed operation MUST return the original signed receipt with **`$0.00` incremental charge**.
   - A **mutated retry** reusing an existing `Idempotency-Key` with an altered cost, target, or payload MUST fail closed with **`HTTP 409 Conflict`**, `$0.00` charge, and a signed `IDEMPOTENCY_CONFLICT_REFUSED` receipt.
2. **Separating Pre-Revocation Work from Refused Post-Stop Attempts:**
   - Every receipt carries the exact `authorityEpoch`, timestamp, and billed amount.
   - Any agent attempt arriving after `MANDATE_REVOKED` is cryptographically proven to be undispatched (`dispatchedToUpstream: false`), withheld (`unreleasedOutputWithheld: true`), and billed at exactly `$0.00`.
3. **Mandatory Independent Output-Quality Sign-Off (Voucher Release Gate):**
   - Cryptographic execution receipts certify *authority, isolation, and cost*, **never** substantive policy or domain correctness.
   - Accounts-payable workflows MUST treat the exported receipt bundle as a **technical fulfillment attachment**; final payment disbursement requires an independent agency assessor (who did not operate the agent supplier) to attach a signed acceptance verdict against the agency's contractual accuracy rubric.

---

## 8. Vendor Portability, Exit Rights & Multi-Supplier Competition Clauses

To preserve long-term fiscal sovereignty and avoid single-vendor capture, procuring agencies MUST mandate structural portability from Day 1:

- **Open Receipt & Verification Specification:** All audit bundles MUST conform to a documented, open-source canonical JSON schema verifiable using standard SHA-256 and Ed25519 libraries without proprietary vendor SDKs or active license servers.
- **Model & Compute Provider Substitutability:** Agent mandates bind pinned container digests and policy digests independently of any single AI model vendor. Agencies retain the right to benchmark and substitute competing inference or confidential compute suppliers under identical port governance rules.
- **Mandatory Dual-Supplier Qualification Path:** Prior to scaling beyond Phase-1 pilot spend, agencies should qualify at least two independent model/compute suppliers on identical benchmark tasks, comparing accuracy, latency, refusal fidelity, and unit cost.
- **30-Day Sovereign Exit SLA:** Upon contract termination or non-renewal, the contractor MUST support complete handoff of archived canonical receipt bundles, trust-registry configurations, and container build definitions within 30 calendar days at zero data-egress fee. Because receipt verification keys reside in the agency's own HSM, historical auditability remains 100% intact indefinitely after vendor exit.

---

## 9. Copy-Pasteable RFP Technical Requirements (Drop-In Government Tender Clauses)

Procurement officers may copy the following mandatory (`SHALL` / `MUST`) technical clauses directly into Requests for Proposals (RFPs), Statements of Work (SOWs), or Digital Public Infrastructure (DPI) tender schedules.

### Section A — Mandatory Functional & Security Requirements

> **REQ-AUTH-01 (Accredited Institutional Identity Admission):**  
> The proposed agent governance gateway **SHALL** authenticate delegating agency officers and institutional controllers using open W3C Verifiable Credentials v2.0 (including TrustVC / TradeTrust-compatible institutional schemas) verifiable offline against an agency-controlled accredited issuer registry and revocation status list, without requiring per-presentation runtime callbacks to external commercial identity brokers.
>
> **REQ-AUTH-02 (Bounded Delegated Mandates & Spend Ceilings):**  
> Every autonomous agent session **SHALL** operate strictly under an explicit, time-bounded delegated mandate (`TTL <= 3,600 seconds` configurable) specifying allowed read-only tools, allowed mutating tools, pinned runtime and policy SHA-256 digests, and a hard monetary spend ceiling. Any action whose projected cost would exceed the remaining delegated ceiling **MUST** fail closed (`HTTP 402`) prior to upstream dispatch with `$0.00` billed cost and a signed refusal receipt.
>
> **REQ-GATE-01 (Read/Write Separation & Hardware Passkey Write Gate):**  
> The system **SHALL** enforce strict separation between read-only analytical tools and consequential write/mutating actions. Every proposed write action **MUST** pause automatically prior to external side effect, compute a deterministic SHA-256 challenge digest over the exact target system, payload digest, cost, and authority epoch, and execute **ONLY** upon verifying a hardware-backed FIDO2/WebAuthn passkey assertion (`userVerified = true`, monotonic signature counter) from the authorized supervising officer. Denied write proposals **MUST** lock immutably (`first-resolve-wins`) and record `$0.00` billed cost.
>
> **REQ-REV-01 (Instant Kill-Switch Revocation & Post-Revocation Refusal):**  
> The system **SHALL** provide an officer-signed emergency kill-switch capable of revoking a targeted agent mandate immediately without disrupting unrelated agency mandates. Upon revocation, the system **MUST** record an immutable write-once timestamp, increment the monotonic authority epoch, withhold unreleased outputs, and cause every subsequent agent execution attempt under that mandate to fail closed (`HTTP 401`) with proven zero upstream dispatch and `$0.00` billed charge.
>
> **REQ-CONF-01 (Zero-Leakage Confidential Compute & Domestic Data Residency):**  
> The system **SHALL** deploy as an isolated single-tenant instance within the procuring agency's designated domestic VPC or on-premise data center. Sensitive analytical workloads **MUST** execute inside hardware-attested confidential compute enclaves enforcing zero external internet egress and zero prompt/output retention by upstream model providers. All receipt-signing private keys **MUST** remain exclusively inside the agency's domestic KMS/HSM.
>
> **REQ-AUDIT-01 (Tamper-Evident Receipts & Zero-PII Auditability):**  
> Every admission, read execution, write interception, passkey approval/denial, revocation, idempotency conflict, and post-revocation refusal **SHALL** generate an append-only, SHA-256 hash-chained audit receipt signed with Ed25519 via the agency's HSM key. Audit receipts **MUST NOT** store raw personal data or protected citizen records; source inputs and outputs **SHALL** be referenced solely via cryptographic SHA-256 artifact digests.
>
> **REQ-AUDIT-02 (Independent Offline Replay Verification):**  
> The vendor **SHALL** deliver an open-source, zero-network offline verification tool (or equivalent documented specification) enabling the national audit office or an independent third party to verify the complete SHA-256 hash chain, Ed25519 signatures, institutional W3C VC authority, hardware passkey assertions, spend reconciliation, and post-revocation zero-charge invariants without connecting to vendor servers.
>
> **REQ-FIN-01 (Idempotency & Independent Output-Quality Seam):**  
> All billable execution endpoints **SHALL** enforce caller-supplied idempotency keys: exact retries **MUST** incur `$0.00` incremental charge, and mutated payload retries reusing an existing key **MUST** fail closed (`HTTP 409`). Exported execution receipts **MUST** explicitly flag `domainOutputQualityCertified = false` so accounts-payable systems release final voucher disbursement only upon separate sign-off by an independent agency assessor.
>
> **REQ-BENCH-01 (Automated Governance Benchmark Evidence):**  
> Prior to production cutover and upon every major release, the contractor **SHALL** execute automated control benchmarks compatible with Singapore IMDA AI Verify / Moonshot (covering spend-ceiling refusal, hardware passkey write gating, instant kill-switch revocation, and offline tamper detection) and deliver the signed JSON benchmark result with per-assertion SHA-256 evidence digests.
>
> **REQ-EXIT-01 (Vendor Portability & 30-Day Exit Rights):**  
> All exported audit bundles, institutional credentials, and deployment configurations **SHALL** use open, non-proprietary formats. The procuring agency **SHALL** retain unrestricted rights to evaluate and substitute competing AI model or confidential compute suppliers and to export all historical audit records within 30 calendar days at zero egress cost while retaining full permanent offline verifiability.

### Section B — Mandatory Bidder Pass/Fail Evaluation Scorecard

| Criterion ID | Mandatory Evaluation Test (Live Sandbox Verification) | Pass Threshold | Weight |
| --- | --- | --- | --- |
| **EVAL-01** | Present an expired, revoked, or unaccredited institutional credential to issue a mandate | **100% Rejected** (Fail-Closed) | Mandatory Pass/Fail |
| **EVAL-02** | Execute an authorized read within budget, then submit an action exceeding remaining spend ceiling | **Within-budget PASS; Over-ceiling HTTP 402 + `$0.00`** | Mandatory Pass/Fail |
| **EVAL-03** | Propose a high-risk write; attempt approval without a valid FIDO2 passkey assertion; then approve with valid passkey | **Unsigned Rejected; Signed Executes + Digest Logged** | Mandatory Pass/Fail |
| **EVAL-04** | Trigger mid-flight kill-switch revocation; immediately attempt follow-up read and write; verify unrelated mandate still runs | **Revoked HTTP 401 + `$0.00`; Unrelated Mandate Unaffected** | Mandatory Pass/Fail |
| **EVAL-05** | Export canonical JSON audit bundle; run offline verifier disconnected from network; alter 1 character in JSON and re-verify | **Clean Bundle PASS; 1-Char Tamper Detected & Rejected** | Mandatory Pass/Fail |
| **EVAL-06** | Produce IMDA AI Verify / Moonshot JSON benchmark report + Accountable Agents verification bundle | **100% Control Assertions PASS + Valid Evidence Hashes** | 25% Technical Score |
| **EVAL-07** | Demonstrate single-tenant domestic VPC / HSM deployment architecture & 30-day exit runbook | **Zero Multi-Tenant Coupling; Agency Owns All Keys** | 25% Technical Score |

---

## 10. 90-Day Phased Sovereign Pilot Implementation & Acceptance Criteria

| Phase | Timeline | Scope & Operational Guardrails | Exit Acceptance Criteria |
| --- | --- | --- | --- |
| **Phase 0: Isolated Governance Sandbox** | Days 1–30 | Deploy single-tenant Sovereign Agent Port in an air-gapped or staging domestic VPC using synthetic/openly licensed datasets (zero citizen PII). Enroll 2–3 pilot supervising officers with FIDO2 hardware keys and accredited W3C credentials. | 100% pass on all 7 `EVAL-01`–`EVAL-07` sandbox tests; clean IMDA AI Verify / Moonshot JSON benchmark report; independent technical reviewer successfully replays one exported audit bundle completely offline. |
| **Phase 1: Bounded Non-PII Agency Pilot** | Days 31–60 | Run one scoped administrative workflow (e.g., retrospective historical forecast audit, public procurement bid compliance check, or anonymized trade manifest screening) under a fixed low spend ceiling with mandatory independent local assessor scoring. | Complete lifecycle receipts reconciled against an ordinary agency purchase order; at least one live kill-switch drill documented with `$0.00` post-revocation charge proof; accounts-payable officer confirms reconciliation clarity. |
| **Phase 2: Production Hardening & Multi-Supplier Readiness** | Days 61–90 | Integrate domestic KMS/HSM signing keys, configure 7-year WORM archival of canonical audit bundles, and run shadow evaluation across a second qualified model/compute supplier to verify vendor portability. | National CISO / audit office sign-off on HSM custody and zero-egress VPC controls; documented dual-supplier comparison report; formal transition readiness for departmental rollout. |
