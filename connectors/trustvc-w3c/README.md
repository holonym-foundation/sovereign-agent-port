# TrustVC (IMDA TradeTrust) & W3C Verifiable Credential v2.0 Connector

Validates institutional registry credentials as authorized **Sovereign Agent Port** controllers and emits W3C Verifiable Credential v2.0 / TrustVC-shaped execution receipts signed deterministically with Ed25519 and SHA-256 via Node.js `node:crypto`.

## Supported Institutional Controller Credentials

1. **`CorporateRegistryCredential`** — Legal entities accredited via national corporate registries (e.g., ACRA UEN + authorized signatory + delegated spend ceiling).
2. **`LicensedCustomsBrokerCredential`** — Trade and maritime clearance operators licensed by a national port authority (`brokerLicenseNumber`, `portAuthorityCode`).
3. **`MinistryOfficerCredential`** — Civil servants and procurement officers holding a verified Delegation of Authority (`officerId`, `ministryName`, `delegationOfAuthorityRef`).

## Capabilities

- **Offline Accreditation & Status Verification:** Verifies W3C VC v2.0 structure, accredited issuer DID, credential-type authority, revocation status list, temporal validity window, canonical SHA-256 payload digest, Ed25519 signature, and delegated spend authority ceiling without live issuer callbacks.
- **W3C Execution Receipt Issuance (`SovereignExecutionReceiptCredential`):** Wraps Sovereign Agent Port audit receipts into portable TrustVC/W3C VC JSON-LD envelopes while explicitly preserving `domainOutputQualityCertified: false` for downstream agency assessors.

## Run Tests

```bash
node --test connectors/trustvc-w3c/test/trustvc-w3c.test.mjs
```
