# Single-Tenant Sovereign Deployment Guide

This directory contains a clean, isolated **single-tenant deployment template** designed for national ministries, sovereign cloud regions, and regulated public agencies deploying their own dedicated **Sovereign Agent Port** instance.

## 1. Sovereign Isolation Architecture

Each adopting country or agency operates an **independent, single-tenant port boundary** with zero multi-tenant data sharing:

- **Dedicated Domestic VPC Residency:** All runtime containers, confidential compute gateways, and append-only audit databases run inside the agency's domestic sovereign cloud or on-premise data center.
- **Zero-Egress Internal Network (`sovereign_internal`):** The `audit-ledger-db` and `confidential-compute-proxy` services sit on a Docker `internal: true` network with no direct outbound route to the public internet.
- **Agency-Controlled Domestic KMS / HSM Custody:** Port Ed25519 receipt-signing keys are referenced via PKCS#11 / KMIP handles (`KMS_PORT_SIGNING_KEY_REF`). Raw private keys never leave the agency's Hardware Security Module and are never shared with external software vendors.
- **Read-Only Hardened Runtime:** The gateway container runs as an unprivileged user (`portuser`) with `read_only: true`, `cap_drop: [ALL]`, and `no-new-privileges:true`.

## 2. Pre-Deployment Checklist

1. **Provision Domestic Secrets & HSM Keys:**
   - Generate an Ed25519 receipt-signing key inside the agency HSM/KMS and publish its public key descriptor in the agency's verification directory.
   - Populate `AUDIT_DB_PASSWORD` from the domestic secrets vault (never commit `.env`).
2. **Pin Accredited Institutional Issuers:**
   - Mount the jurisdiction's accredited TrustVC / W3C Verifiable Credential issuer directory (e.g., national corporate registry, civil service identity provider, customs authority) at `TRUST_REGISTRY_BUNDLE_PATH`.
3. **Configure FIDO2 Hardware Passkey Relying Party:**
   - Set `FIDO2_RP_ID` to the agency's sovereign TLS hostname and enroll supervising officers' hardware security keys.
4. **Bind Confidential Compute Endpoint:**
   - Replace the `confidential-compute-proxy` sidecar command with the agency's attested confidential compute / private inference gateway endpoint and pin its expected measurement hash in `ENCLAVE_MEASUREMENT_ALLOWLIST`.

## 3. Launch Commands (Isolated Host / Domestic VPC)

```bash
cd deploy/single-tenant
cp env.sovereign.example .env
# Edit .env strictly on the sovereign host to bind domestic KMS/HSM and vault values

docker compose -f docker-compose.sovereign.yml up -d --build
```

Verify port health locally on the sovereign host:

```bash
curl -s http://127.0.0.1:3400/api/health
```

## 4. Audit Archival & Vendor-Portability Exit Procedure

Because every execution receipt bundle exported by the Sovereign Agent Port is a self-contained, canonical JSON document signed with the agency's own KMS/HSM public key and hash-chained with SHA-256:

1. **Statutory Archival (5–7+ Years):** Export canonical receipt bundles nightly to immutable domestic WORM storage (`OFFLINE_RECEIPT_EXPORT_DIR`).
2. **Zero-Vendor-Dependency Verification:** Any national audit office, procurement tribunal, or independent technical reviewer can verify archived receipts completely offline using `verifyReceiptBundleOffline()` (or an independent clean-room implementation of the open JSON/SHA-256/Ed25519 specification) even years after decommissioning or replacing the underlying AI vendor.
