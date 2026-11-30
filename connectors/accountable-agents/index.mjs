/**
 * Accountable Agents Framework (accountableagents.ai) Reference Connector
 *
 * Translates Sovereign Agent Port canonical audit receipt bundles into structured
 * Accountable Agents Framework (AAF) verification bundles covering all four normative
 * lifecycle pillars (Issuance, Authorization Evidence, Withdrawal, Dispute) and provides
 * a zero-network offline verifier for independent regulators and relying agencies.
 */

import { sha256Digest } from '../../core/canonical.mjs';
import { EVENT_TYPES, verifyReceiptBundleOffline } from '../../core/port-engine.mjs';

export const AAF_BUNDLE_SCHEMA_VERSION = 'accountable-agents-verification-bundle-v1';

/**
 * Translates a Sovereign Agent Port receipt bundle into an Accountable Agents Framework
 * (accountableagents.ai) verification bundle.
 *
 * @param {object} portBundle - Bundle returned by `port.exportReceiptBundle(mandateId)`
 * @returns {object} Accountable Agents Framework verification bundle
 */
export function translateToAccountableAgentsBundle(portBundle) {
  if (!portBundle || portBundle.schemaVersion !== 'sovereign-port-receipt-bundle-v1') {
    throw new Error('Input must be a valid sovereign-port-receipt-bundle-v1 object');
  }

  const receipts = Array.isArray(portBundle.receipts) ? portBundle.receipts : [];
  const mandate = portBundle.mandateSnapshot;

  const readReceipts = receipts.filter((r) => r.eventType === EVENT_TYPES.CONFIDENTIAL_READ_EXECUTED);
  const writeIntercepts = receipts.filter((r) => r.eventType === EVENT_TYPES.WRITE_INTERCEPTED);
  const writeExecutions = receipts.filter((r) => r.eventType === EVENT_TYPES.WRITE_EXECUTED);
  const writeDenials = receipts.filter((r) => r.eventType === EVENT_TYPES.WRITE_DENIED);
  const revocationReceipt = receipts.find((r) => r.eventType === EVENT_TYPES.MANDATE_REVOKED) || null;
  const postRevocationRefusals = receipts.filter(
    (r) => r.eventType === EVENT_TYPES.POST_REVOCATION_REFUSAL
  );
  const idempotencyConflicts = receipts.filter(
    (r) => r.eventType === EVENT_TYPES.IDEMPOTENCY_CONFLICT_REFUSED
  );

  const bundleBody = {
    schemaVersion: AAF_BUNDLE_SCHEMA_VERSION,
    frameworkReference: 'https://accountableagents.ai',
    generatedAt: portBundle.exportedAt,
    portAuthority: {
      portId: portBundle.portMetadata.portId,
      portIssuerDid: portBundle.portMetadata.portIssuerDid,
      jurisdiction: portBundle.portMetadata.jurisdiction,
      confidentialEnclaveMeasurement: portBundle.portMetadata.confidentialEnclaveMeasurement,
    },

    // AAF Pillar 1: Issuance
    issuance: {
      controllerCredentialId: mandate.officerCredentialId,
      controllerCredentialType: mandate.officerCredentialType,
      controllerSubjectId: mandate.officerSubjectId,
      accreditedIssuerDid: portBundle.officerCredential?.issuer?.id || null,
      accreditedIssuerName: portBundle.officerCredential?.issuer?.name || null,
      agentIdentifier: mandate.agentId,
      offlineKeyDirectoryEmbedded: Boolean(portBundle.keyDirectory?.trustRegistryDirectory),
      perPresentationIssuerCallbackRequired: false,
      credentialPayloadDigest: portBundle.officerCredential?.proof?.payloadDigest || null,
    },

    // AAF Pillar 2: Authorization Evidence
    authorizationEvidence: {
      mandateId: mandate.mandateId,
      authorityEpochFinal: mandate.authorityEpoch,
      jurisdiction: mandate.jurisdiction,
      agencyName: mandate.agencyName,
      validFrom: mandate.issuedAt,
      validUntil: mandate.expiresAt,
      pinnedRuntimeDigest: mandate.pinnedRuntimeDigest,
      pinnedPolicyDigest: mandate.pinnedPolicyDigest,
      delegatedSpendCeilingUsd: mandate.spendCeilingUsd,
      allowedReadTools: mandate.allowedReadTools,
      allowedWriteTools: mandate.allowedWriteTools,
      writeApprovalPolicy: mandate.writeApprovalPolicy,
      confidentialReadsAuthorized: readReceipts.map((r) => ({
        receiptId: r.receiptId,
        sequence: r.sequence,
        toolName: r.body.toolName,
        enclaveIsolated: r.body.confidentialCompute?.enclaveIsolated === true,
        inputArtifactSha256: r.body.inputArtifactSha256,
        outputArtifactSha256: r.body.outputArtifactSha256,
        billedCostUsd: r.body.billedCostUsd,
        receiptHash: r.receiptHash,
      })),
      highRiskWriteApprovals: writeExecutions.map((r) => ({
        receiptId: r.receiptId,
        sequence: r.sequence,
        proposalId: r.body.proposalId,
        toolName: r.body.toolName,
        challengeDigest: r.body.challengeDigest,
        passkeyApprovalDigest: r.body.passkeyApprovalDigest,
        billedCostUsd: r.body.billedCostUsd,
        receiptHash: r.receiptHash,
      })),
      writeInterceptionsCount: writeIntercepts.length,
      writeDenialsCount: writeDenials.length,
    },

    // AAF Pillar 3: Withdrawal (Revocation)
    withdrawal: {
      revoked: Boolean(revocationReceipt),
      revokedAt: revocationReceipt?.body?.revokedAt || null,
      authorityEpochBefore: revocationReceipt?.body?.authorityEpochBefore ?? null,
      authorityEpochAfter: revocationReceipt?.body?.authorityEpochAfter ?? null,
      revocationBindingDigest: revocationReceipt?.body?.revocationBindingDigest || null,
      unrelatedMandatesPreserved: revocationReceipt?.body?.unrelatedMandatesPreserved ?? null,
      postRevocationRefusals: postRevocationRefusals.map((r) => ({
        receiptId: r.receiptId,
        sequence: r.sequence,
        attemptedAction: r.body.attemptedAction,
        httpStatus: r.body.httpStatus,
        billedCostUsd: r.body.billedCostUsd,
        unreleasedOutputWithheld: r.body.unreleasedOutputWithheld,
        dispatchedToUpstream: r.body.usageEvidence?.dispatchedToUpstream ?? null,
        receiptHash: r.receiptHash,
      })),
    },

    // AAF Pillar 4: Dispute & Reconciliation
    dispute: {
      totalReceiptCount: receipts.length,
      headReceiptHash: receipts.length > 0 ? receipts[receipts.length - 1].receiptHash : null,
      totalSettledUsd: mandate.spentUsd,
      remainingBudgetUsd: mandate.remainingBudgetUsd,
      spendCeilingUsd: mandate.spendCeilingUsd,
      idempotencyConflictsRefusedCount: idempotencyConflicts.length,
      w3cReceiptCredentialCount: Array.isArray(portBundle.w3cReceiptCredentials)
        ? portBundle.w3cReceiptCredentials.length
        : 0,
      externalInstitutionalSeams: {
        domainOutputQualityCertified: false,
        independentAssessorRequiredBeforeVoucherRelease: true,
        lawfulDisclosureAndIdentityEscrowOwner: 'SOVEREIGN_AGENCY_LEGAL_GOVERNANCE',
        notice:
          'Software receipts establish issuance, delegated authorization, hardware-approved writes, revocation enforcement, and spend accounting. Domain output quality adjudication and lawful identity disclosure procedures belong to the sovereign agency.',
      },
    },

    // Full underlying canonical bundle retained for zero-trust cryptographic replay
    sourcePortBundle: portBundle,
  };

  return {
    ...bundleBody,
    aafIntegrity: {
      aafBundleSha256: sha256Digest(bundleBody),
      sourceBundleSha256: portBundle.integrity?.bundleSha256 || null,
    },
  };
}

/**
 * Independent Offline Verifier for Accountable Agents Framework verification bundles.
 *
 * Requires ZERO network calls and ZERO live Sovereign Agent Port connectivity.
 * Validates AAF structural invariants, cross-checks all four AAF pillars against the
 * embedded canonical receipt bundle, and runs full cryptographic offline replay.
 *
 * @param {object} aafBundle
 * @param {object} [options]
 * @param {boolean} [options.requireRevocationProof=false]
 * @param {string} [options.pinnedPortPublicKeyPem]
 * @param {object} [options.pinnedTrustDirectory]
 */
export function verifyAccountableAgentsBundleOffline(aafBundle, options = {}) {
  const checks = [];
  const errors = [];

  if (!aafBundle || typeof aafBundle !== 'object') {
    return { valid: false, checks, errors: ['AAF bundle must be an object'], pillars: null };
  }

  // 1. AAF schema and envelope digest
  const schemaOk = aafBundle.schemaVersion === AAF_BUNDLE_SCHEMA_VERSION;
  checks.push({ name: 'aaf_schema_version', passed: schemaOk });
  if (!schemaOk) {
    errors.push(`Invalid AAF schemaVersion: ${String(aafBundle.schemaVersion)}`);
  }

  const { aafIntegrity, ...unsignedAafBody } = aafBundle;
  const expectedAafSha256 = sha256Digest(unsignedAafBody);
  const aafDigestOk = aafIntegrity?.aafBundleSha256 === expectedAafSha256;
  checks.push({ name: 'aaf_bundle_canonical_sha256', passed: aafDigestOk });
  if (!aafDigestOk) {
    errors.push('AAF bundle canonical SHA-256 digest mismatch');
  }

  // 2. Full cryptographic offline replay of underlying Sovereign Agent Port bundle
  const portReplay = verifyReceiptBundleOffline(aafBundle.sourcePortBundle, {
    pinnedPortPublicKeyPem: options.pinnedPortPublicKeyPem,
    pinnedTrustDirectory: options.pinnedTrustDirectory,
  });
  checks.push({ name: 'underlying_port_bundle_offline_replay', passed: portReplay.valid });
  if (!portReplay.valid) {
    errors.push(...portReplay.errors.map((e) => `Port replay: ${e}`));
  }

  // 3. Cross-check AAF Pillar consistency with cryptographically verified source bundle
  const issuanceConsistent = Boolean(
    aafBundle.issuance?.controllerCredentialId ===
      aafBundle.sourcePortBundle?.mandateSnapshot?.officerCredentialId &&
      aafBundle.issuance?.perPresentationIssuerCallbackRequired === false
  );
  checks.push({ name: 'aaf_pillar_1_issuance_consistent', passed: issuanceConsistent });
  if (!issuanceConsistent) {
    errors.push('AAF Pillar 1 (Issuance) metadata does not match verified source mandate');
  }

  const authConsistent = Boolean(
    aafBundle.authorizationEvidence?.mandateId ===
      aafBundle.sourcePortBundle?.mandateSnapshot?.mandateId &&
      aafBundle.authorizationEvidence?.highRiskWriteApprovals?.length ===
        portReplay.summary?.writeExecutedCount
  );
  checks.push({ name: 'aaf_pillar_2_authorization_consistent', passed: authConsistent });
  if (!authConsistent) {
    errors.push('AAF Pillar 2 (Authorization Evidence) write approval count or mandateId mismatch');
  }

  const withdrawalConsistent = Boolean(
    aafBundle.withdrawal?.revoked === portReplay.summary?.revocationRecorded &&
      (aafBundle.withdrawal?.postRevocationRefusals?.length || 0) ===
        (portReplay.summary?.postRevocationRefusalCount || 0)
  );
  checks.push({ name: 'aaf_pillar_3_withdrawal_consistent', passed: withdrawalConsistent });
  if (!withdrawalConsistent) {
    errors.push('AAF Pillar 3 (Withdrawal) revocation state or refusal count mismatch');
  }

  if (options.requireRevocationProof) {
    const hasRevocationAndRefusal = Boolean(
      aafBundle.withdrawal?.revoked &&
        (aafBundle.withdrawal?.postRevocationRefusals?.length || 0) >= 1
    );
    checks.push({ name: 'aaf_pillar_3_revocation_proof_present', passed: hasRevocationAndRefusal });
    if (!hasRevocationAndRefusal) {
      errors.push('Policy requires a verified revocation receipt and at least one post-revocation refusal');
    }
  }

  const disputeConsistent = Boolean(
    aafBundle.dispute?.totalSettledUsd === portReplay.summary?.totalBilledUsd &&
      aafBundle.dispute?.headReceiptHash === portReplay.summary?.headReceiptHash &&
      aafBundle.dispute?.externalInstitutionalSeams?.domainOutputQualityCertified === false
  );
  checks.push({ name: 'aaf_pillar_4_dispute_and_honest_seams', passed: disputeConsistent });
  if (!disputeConsistent) {
    errors.push('AAF Pillar 4 (Dispute) accounting mismatch or missing external output-quality seam');
  }

  return {
    valid: errors.length === 0,
    checks,
    errors,
    pillars: {
      issuance: issuanceConsistent && portReplay.valid,
      authorizationEvidence: authConsistent && portReplay.valid,
      withdrawal: withdrawalConsistent && portReplay.valid,
      dispute: disputeConsistent && portReplay.valid,
    },
    portReplaySummary: portReplay.summary,
  };
}
