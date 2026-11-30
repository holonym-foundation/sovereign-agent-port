# Accountable Agents Framework (`accountableagents.ai`) Reference Connector

Translates canonical **Sovereign Agent Port** audit bundles into structured **Accountable Agents Framework (AAF)** verification bundles and provides a zero-network offline verifier for independent relying agencies, oversight boards, and technical reviewers.

## Lifecycle Pillar Mapping

| AAF Pillar | Sovereign Agent Port Evidence | Offline Verification Check |
| --- | --- | --- |
| **1. Issuance** | Accredited institutional W3C VC (`MinistryOfficerCredential`, `LicensedCustomsBrokerCredential`, `CorporateRegistryCredential`) + embedded trust key directory | Zero per-presentation issuer callbacks required; Ed25519 signature and authority ceiling verified offline |
| **2. Authorization Evidence** | Scoped mandate (`pinnedRuntimeDigest`, `pinnedPolicyDigest`, TTL, tool allowlists), confidential enclave read digests, and FIDO2 hardware passkey write assertions | Every executed write must carry a valid passkey signature bound to the exact `challengeDigest` and `authorityEpoch` |
| **3. Withdrawal (Revocation)** | Officer-signed kill-switch revocation order, monotonic `authorityEpoch` bump, unrelated mandate isolation, and `POST_REVOCATION_REFUSAL` receipts | Proves every post-revocation attempt failed closed (`HTTP 401`), withheld output, and billed `$0.00` |
| **4. Dispute & Reconciliation** | Unbroken SHA-256 hash chain, Ed25519 receipt signatures, idempotency conflict refusals, reconciled spend totals, and explicit `externalInstitutionalSeams` | Explicitly preserves `domainOutputQualityCertified: false` so local agency assessors retain final voucher sign-off |

## Usage

```js
import {
  translateToAccountableAgentsBundle,
  verifyAccountableAgentsBundleOffline,
} from './index.mjs';

const aafBundle = translateToAccountableAgentsBundle(portBundle);
const result = verifyAccountableAgentsBundleOffline(aafBundle, {
  requireRevocationProof: true,
});
console.log(result.valid, result.pillars);
```

## Run Tests

```bash
node --test connectors/accountable-agents/test/accountable-agents.test.mjs
```
