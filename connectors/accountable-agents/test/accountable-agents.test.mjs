import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SovereignAgentPort,
  signHardwarePasskeyApproval,
  signRevocationOrder,
} from '../../../core/port-engine.mjs';
import {
  AAF_BUNDLE_SCHEMA_VERSION,
  translateToAccountableAgentsBundle,
  verifyAccountableAgentsBundleOffline,
} from '../index.mjs';

function buildCompletePortBundle() {
  const port = new SovereignAgentPort({ portId: 'aaf-test-port', deterministic: true });
  const officerVC = port.issueDemoOfficerCredential();
  const { mandate } = port.issueMandate({
    officerCredential: officerVC,
    agentId: 'aaf-auditor-01',
    spendCeilingUsd: 40.0,
    ttlSeconds: 3600,
  });

  port.executeConfidentialRead({
    mandateId: mandate.mandateId,
    toolName: 'customs_manifest_risk_scan',
    estimatedCostUsd: 3.5,
  });

  const { proposal } = port.proposeHighRiskWrite({
    mandateId: mandate.mandateId,
    toolName: 'issue_customs_hold_notice',
    estimatedCostUsd: 6.5,
  });
  const passkeyAssertion = signHardwarePasskeyApproval({
    proposal,
    passkeyKeyPair: port.defaultOfficerPasskey,
    signCount: 1,
  });
  port.resolveHighRiskWrite({
    proposalId: proposal.proposalId,
    decision: 'approve',
    passkeyAssertion,
  });

  const revocationOrder = signRevocationOrder({
    mandate,
    reason: 'AAF withdrawal verification exercise',
    passkeyKeyPair: port.defaultOfficerPasskey,
  });
  port.revokeMandate({
    mandateId: mandate.mandateId,
    reason: 'AAF withdrawal verification exercise',
    revocationOrder,
  });

  port.executeConfidentialRead({
    mandateId: mandate.mandateId,
    toolName: 'customs_manifest_risk_scan',
    estimatedCostUsd: 1.0,
  });

  return port.exportReceiptBundle(mandate.mandateId);
}

test('Accountable Agents connector translates receipt bundle and verifies all 4 AAF pillars offline', () => {
  const portBundle = buildCompletePortBundle();
  const aafBundle = translateToAccountableAgentsBundle(portBundle);

  assert.equal(aafBundle.schemaVersion, AAF_BUNDLE_SCHEMA_VERSION);
  assert.equal(aafBundle.issuance.perPresentationIssuerCallbackRequired, false);
  assert.equal(aafBundle.authorizationEvidence.confidentialReadsAuthorized.length, 1);
  assert.equal(aafBundle.authorizationEvidence.highRiskWriteApprovals.length, 1);
  assert.equal(aafBundle.withdrawal.revoked, true);
  assert.equal(aafBundle.withdrawal.postRevocationRefusals.length, 1);
  assert.equal(aafBundle.dispute.totalSettledUsd, 10.0);
  assert.equal(aafBundle.dispute.externalInstitutionalSeams.domainOutputQualityCertified, false);

  const verified = verifyAccountableAgentsBundleOffline(aafBundle, {
    requireRevocationProof: true,
  });
  assert.equal(verified.valid, true, `Unexpected AAF verification errors: ${verified.errors.join('; ')}`);
  assert.deepEqual(verified.pillars, {
    issuance: true,
    authorizationEvidence: true,
    withdrawal: true,
    dispute: true,
  });
});

test('Accountable Agents offline verifier detects tampered pillar summaries and altered receipts', () => {
  const portBundle = buildCompletePortBundle();
  const aafBundle = translateToAccountableAgentsBundle(portBundle);

  // Tamper Dispute totalSettledUsd
  const tamperedSummary = structuredClone(aafBundle);
  tamperedSummary.dispute.totalSettledUsd = 0.0;
  const res1 = verifyAccountableAgentsBundleOffline(tamperedSummary);
  assert.equal(res1.valid, false);
  assert.ok(res1.errors.some((e) => e.includes('canonical SHA-256')));

  // Tamper underlying receipt inside embedded source bundle
  const tamperedSource = structuredClone(aafBundle);
  tamperedSource.sourcePortBundle.receipts[0].body.spendCeilingUsd = 99999;
  const res2 = verifyAccountableAgentsBundleOffline(tamperedSource);
  assert.equal(res2.valid, false);
  assert.ok(res2.errors.some((e) => e.includes('Port replay')));
});

test('Accountable Agents verifier enforces requireRevocationProof when mandate was never revoked', () => {
  const port = new SovereignAgentPort({ portId: 'aaf-unrevoked-port', deterministic: true });
  const officerVC = port.issueDemoOfficerCredential();
  const { mandate } = port.issueMandate({
    officerCredential: officerVC,
    spendCeilingUsd: 20.0,
  });
  port.executeConfidentialRead({ mandateId: mandate.mandateId, estimatedCostUsd: 2.0 });

  const aafBundle = translateToAccountableAgentsBundle(port.exportReceiptBundle(mandate.mandateId));
  const relaxed = verifyAccountableAgentsBundleOffline(aafBundle, { requireRevocationProof: false });
  assert.equal(relaxed.valid, true);

  const strict = verifyAccountableAgentsBundleOffline(aafBundle, { requireRevocationProof: true });
  assert.equal(strict.valid, false);
  assert.ok(strict.errors.some((e) => e.includes('revocation receipt')));
});
