# Sovereign Agent Port

**Open-Source Reference Implementation of a Cyber Port Authority for Sovereign AI Governance**

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](./LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/Node.js-%3E%3D24.0.0-brightgreen.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0-informational.svg)](#)

**Sovereign Agent Port** is a zero-dependency, Apache-2.0 reference implementation enabling national ministries, public procurement authorities, and regulated institutions to govern autonomous AI agents with:

- **Cryptographic Accountability:** Every admission, confidential analysis, write interception, approval, revocation, and refusal emits a SHA-256 hash-chained, Ed25519-signed tamper-evident audit receipt.
- **Hardware-Enforced Authority:** Delegated mandates bind accredited institutional W3C Verifiable Credentials, hard spend ceilings, tool allowlists, and FIDO2 hardware passkey write gates.
- **Zero-Leakage Confidential AI:** Designed for isolated single-tenant domestic VPC deployment with attested confidential compute enclaves, domestic KMS/HSM key custody, and zero citizen PII in audit receipts.
- **Instant Kill-Switch Revocation:** Mid-flight revocation increments the monotonic authority epoch, preserves unrelated agency mandates, and proves subsequent agent calls fail closed at `$0.00`.
- **Selective Regulatory Auditability:** Canonical JSON audit bundles verify completely offline with zero network calls and zero dependence on vendor infrastructure.

---

## Quickstart (Zero External Dependencies)

Requires **Node.js 24+**. No `npm install` or external package registry access is needed.

### 1. Run All Unit & End-to-End Tests

```bash
npm test
```

Runs the full `node:test` suite across the Sovereign Agent Port core engine, live HTTP demonstrator API, Accountable Agents connector, Singapore IMDA AI Verify / Moonshot benchmark plugin, and TrustVC / W3C Verifiable Credential adapter.

### 2. Launch the Interactive Sovereign Demonstrator

```bash
npm run demo
```

Open **`http://127.0.0.1:3000`** (defaults to `PORT=3000` bound on `0.0.0.0`, with a fast liveness check at `GET /healthz`) in your browser to walk a minister, procurement officer, or regulator through all 5 Cyber Port Authority lifecycle stages in real time:

1. **Agency Officer Authentication & Mandate Issuance** (W3C VC / TrustVC institutional credential verification + delegated spend ceiling & tool allowlist)
2. **Read-Only Confidential Analysis** (auto-runs under bounded confidential compute + spend-ceiling refusal drill)
3. **High-Risk Write Interception & Hardware Passkey Approval** (pauses before write; officer explicitly approves with FIDO2 passkey or denies)
4. **Instant Kill-Switch Revocation & Verified Post-Revocation Refusal** (revokes mid-flight; proves subsequent agent attempt fails closed with `HTTP 401` and `$0.00` charge)
5. **Independent Receipt Export & Offline Replay Verification** (exports canonical JSON bundle, verifies SHA-256 chain & Ed25519 signatures offline, and includes a live 1-character tamper detection test)

Click the **AI Customs & Tariff Border (Programmable TAP Broker)** tab (or open **`http://127.0.0.1:3000/#customs`**) to demonstrate live sovereign AI import/export accountability, exact BigInt minor-unit statutory tariff & National Treasury splitting, bounded `1:K` sponsor slot limits, conditional IMDA + Customs Officer FIDO2 passkey dual-sign inspection, and fail-closed border quarantine across `BARBADOS-PORT-01` and `SINGAPORE-PORT-01` schedules.

---

## Repository Structure

```text
sovereign-agent-port/
├── Dockerfile                                # Hardened non-root multi-stage Node 24 Alpine container for Cloud Run
├── .dockerignore                             # Keeps runtime build context minimal and excludes tests/docs/secrets
├── core/
│   ├── canonical.mjs                         # Deterministic canonical JSON, SHA-256, hash-chain, Ed25519 via node:crypto
│   ├── port-engine.mjs                       # Complete 5-stage Sovereign Agent Port engine + zero-network offline verifier
│   ├── customs-tariff-broker.mjs             # Programmable TAP Customs & Tariff Broker (Policy-as-Code, BigInt splits, W3C VC receipts)
│   └── customs-tariff-broker.test.mjs        # Unit & offline verification tests for customs, tariffs, dual-sign, and quarantine
├── demo/
│   ├── server.mjs                            # Zero-dependency Node 24 ESM HTTP server + institutional & customs REST API + /healthz
│   ├── public/                               # Clean institutional web console (Mandate Lifecycle + AI Customs & Tariff Border)
│   └── test/                                 # Engine, live HTTP server, and Cloud Run deployment-pack verification tests
├── connectors/
│   ├── accountable-agents/                   # Accountable Agents Framework (accountableagents.ai) bundle adapter + offline verifier
│   ├── imda-aiverify-moonshot/               # Singapore IMDA AI Verify / Moonshot live benchmark connector plugin
│   └── trustvc-w3c/                          # TrustVC (IMDA TradeTrust) / W3C VC v2.0 institutional issuer & receipt verifier
├── deploy/
│   ├── cloud-run.sh                          # Dry-run-by-default Google Cloud Run deployment helper for port.human.tech
│   └── single-tenant/                        # Isolated per-country/agency Docker Compose stack, env template & deployment runbook
└── docs/
    ├── DEPLOYMENT.md                         # Cloud Run deployment, port.human.tech domain/TLS mapping, and health smoke checks
    ├── PROGRAMMABLE-CUSTOMS-AND-TARIFFS.md   # Institutional briefing: Programmable TAP Brokers for AI Customs & Automated Tariffs
    └── sovereign-ai-procurement-rfp-kit.md   # Executive 10-section Sovereign AI Procurement & RFP Specification Kit
```

---

## Reference Connectors & Institutional Interoperability

| Connector | Path | Purpose | Test Command |
| --- | --- | --- | --- |
| **Accountable Agents Framework** | `connectors/accountable-agents/` | Translates Sovereign Agent Port receipt bundles into AAF verification bundles (Issuance, Authorization Evidence, Withdrawal, Dispute) + offline verifier | `node --test connectors/accountable-agents/test/*.test.mjs` |
| **Singapore IMDA AI Verify / Moonshot** | `connectors/imda-aiverify-moonshot/` | Executes live spend-ceiling, hardware-passkey, revocation-refusal, and offline-replay tests and emits IMDA Moonshot benchmark JSON with SHA-256 evidence hashes | `node --test connectors/imda-aiverify-moonshot/test/*.test.mjs` |
| **TrustVC / W3C Verifiable Credentials** | `connectors/trustvc-w3c/` | Validates `CorporateRegistryCredential`, `LicensedCustomsBrokerCredential`, and `MinistryOfficerCredential` controllers and emits W3C VC-shaped execution receipts | `node --test connectors/trustvc-w3c/test/*.test.mjs` |

---

## Cloud Run & Single-Tenant Sovereign Deployment

- **Cloud Run Public Demonstrator (`port.human.tech`):** See [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md), [`Dockerfile`](./Dockerfile), and [`deploy/cloud-run.sh`](./deploy/cloud-run.sh) (dry-run by default) for zero-secret Google Cloud Run deployment (`europe-west1`, `min-instances=0`, `max-instances=4`), custom domain/TLS verification, and `/healthz` smoke checks.
- **Single-Tenant Deployment Template:** See [`deploy/single-tenant/DEPLOYMENT.md`](./deploy/single-tenant/DEPLOYMENT.md), [`docker-compose.sovereign.yml`](./deploy/single-tenant/docker-compose.sovereign.yml), and [`env.sovereign.example`](./deploy/single-tenant/env.sovereign.example) for isolated per-country/agency domestic VPC and HSM/KMS deployment.
- **Sovereign AI Procurement & RFP Specification Kit:** See [`docs/sovereign-ai-procurement-rfp-kit.md`](./docs/sovereign-ai-procurement-rfp-kit.md) for the complete 10-section executive specification, governance control matrix mapped to UN AI Governance (May 2027) and Singapore IMDA frameworks, and copy-pasteable RFP tender clauses.

---

## Governance Honesty Boundary

Cryptographic execution receipts certify **delegated institutional authority**, **confidential compute isolation**, **hardware passkey write approvals**, **spend-ceiling enforcement**, and **fail-closed post-revocation refusal**. They do **not** certify substantive domain output accuracy; final voucher release remains an explicit seam for an **independent agency assessor**.

---

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).
