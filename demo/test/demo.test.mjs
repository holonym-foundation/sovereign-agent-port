import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENT_TYPES,
  SovereignAgentPort,
  signHardwarePasskeyApproval,
  signRevocationOrder,
  verifyReceiptBundleOffline,
} from '../../core/port-engine.mjs';
import { startDemoServer } from '../server.mjs';

test('SovereignAgentPort completes full 5-stage lifecycle and passes offline replay verification', () => {
  const port = new SovereignAgentPort({ portId: 'sg-test-port', deterministic: true });
  const officerVC = port.issueDemoOfficerCredential();

  // Stage 1: Mandate Issuance
  const issued = port.issueMandate({
    officerCredential: officerVC,
    agentId: 'coastal-audit-agent-01',
    spendCeilingUsd: 25.0,
    ttlSeconds: 3600,
  });
  assert.equal(issued.mandate.status, 'ACTIVE');
  assert.equal(issued.mandate.authorityEpoch, 1);
  assert.equal(issued.receipt.eventType, EVENT_TYPES.MANDATE_ISSUED);
  assert.equal(issued.receipt.sequence, 1);

  // Stage 2: Read-Only Confidential Analysis + Idempotency
  const read1 = port.executeConfidentialRead({
    mandateId: issued.mandate.mandateId,
    toolName: 'customs_manifest_risk_scan',
    estimatedCostUsd: 4.5,
    idempotencyKey: 'idem-read-001',
  });
  assert.equal(read1.admitted, true);
  assert.equal(read1.idempotentReplay, false);
  assert.equal(read1.receipt.eventType, EVENT_TYPES.CONFIDENTIAL_READ_EXECUTED);
  assert.equal(issued.mandate.spentUsd, 4.5);

  // Exact idempotent replay incurs zero additional debit
  const read1Replay = port.executeConfidentialRead({
    mandateId: issued.mandate.mandateId,
    toolName: 'customs_manifest_risk_scan',
    estimatedCostUsd: 4.5,
    idempotencyKey: 'idem-read-001',
  });
  assert.equal(read1Replay.admitted, true);
  assert.equal(read1Replay.idempotentReplay, true);
  assert.equal(read1Replay.incrementalCostUsd, 0);
  assert.equal(issued.mandate.spentUsd, 4.5);

  // Mutated payload reusing same idempotency key fails closed with 409
  const readConflict = port.executeConfidentialRead({
    mandateId: issued.mandate.mandateId,
    toolName: 'customs_manifest_risk_scan',
    estimatedCostUsd: 9.99,
    idempotencyKey: 'idem-read-001',
  });
  assert.equal(readConflict.admitted, false);
  assert.equal(readConflict.httpStatus, 409);
  assert.equal(readConflict.receipt.eventType, EVENT_TYPES.IDEMPOTENCY_CONFLICT_REFUSED);

  // Spend-ceiling guard refuses excess spend at $0.00
  const overCeiling = port.executeConfidentialRead({
    mandateId: issued.mandate.mandateId,
    toolName: 'customs_manifest_risk_scan',
    estimatedCostUsd: 100.0,
  });
  assert.equal(overCeiling.admitted, false);
  assert.equal(overCeiling.httpStatus, 402);
  assert.equal(overCeiling.reason, 'SPEND_CEILING_EXCEEDED');
  assert.equal(overCeiling.receipt.body.billedCostUsd, 0);

  // Stage 3: High-Risk Write Interception & Hardware Passkey Approval
  const proposed = port.proposeHighRiskWrite({
    mandateId: issued.mandate.mandateId,
    toolName: 'issue_customs_hold_notice',
    estimatedCostUsd: 7.5,
  });
  assert.equal(proposed.pausedForApproval, true);
  assert.equal(proposed.proposal.status, 'AWAITING_PASSKEY_APPROVAL');
  assert.equal(proposed.receipt.eventType, EVENT_TYPES.WRITE_INTERCEPTED);

  const passkeyAssertion = signHardwarePasskeyApproval({
    proposal: proposed.proposal,
    passkeyKeyPair: port.defaultOfficerPasskey,
    signCount: 1,
  });
  const resolved = port.resolveHighRiskWrite({
    proposalId: proposed.proposal.proposalId,
    decision: 'approve',
    passkeyAssertion,
  });
  assert.equal(resolved.executed, true);
  assert.equal(resolved.receipt.eventType, EVENT_TYPES.WRITE_EXECUTED);
  assert.equal(resolved.receipt.body.passkeyApprovalDigest, passkeyAssertion.approvalDigest);
  assert.equal(issued.mandate.spentUsd, 12.0);

  // First-resolve-wins: attempting to re-resolve throws PROPOSAL_ALREADY_RESOLVED
  assert.throws(
    () =>
      port.resolveHighRiskWrite({
        proposalId: proposed.proposal.proposalId,
        decision: 'deny',
      }),
    (err) => err.code === 'PROPOSAL_ALREADY_RESOLVED'
  );

  // Stage 4: Instant Kill-Switch Revocation & Verified Post-Revocation Refusal
  const revocationOrder = signRevocationOrder({
    mandate: issued.mandate,
    reason: 'Supervisory audit halt',
    passkeyKeyPair: port.defaultOfficerPasskey,
  });
  const revoked = port.revokeMandate({
    mandateId: issued.mandate.mandateId,
    reason: 'Supervisory audit halt',
    revocationOrder,
  });
  assert.equal(revoked.mandate.status, 'REVOKED');
  assert.equal(revoked.mandate.authorityEpoch, 2);
  assert.equal(revoked.receipt.eventType, EVENT_TYPES.MANDATE_REVOKED);

  const postRevokeRead = port.executeConfidentialRead({
    mandateId: issued.mandate.mandateId,
    toolName: 'customs_manifest_risk_scan',
    estimatedCostUsd: 2.0,
  });
  assert.equal(postRevokeRead.admitted, false);
  assert.equal(postRevokeRead.httpStatus, 401);
  assert.equal(postRevokeRead.reason, 'MANDATE_REVOKED');
  assert.equal(postRevokeRead.receipt.eventType, EVENT_TYPES.POST_REVOCATION_REFUSAL);
  assert.equal(postRevokeRead.receipt.body.billedCostUsd, 0);
  assert.equal(postRevokeRead.receipt.body.unreleasedOutputWithheld, true);
  assert.equal(issued.mandate.spentUsd, 12.0);

  // Stage 5: Independent Export & Offline Replay Verification
  const bundle = port.exportReceiptBundle(issued.mandate.mandateId);
  const verified = verifyReceiptBundleOffline(bundle);
  assert.equal(verified.valid, true, `Expected valid offline verification, errors: ${verified.errors.join('; ')}`);
  assert.equal(verified.summary.totalBilledUsd, 12.0);
  assert.equal(verified.summary.revocationRecorded, true);
  assert.equal(verified.summary.postRevocationRefusalCount, 1);
  assert.equal(bundle.localOutputAcceptanceSeam.domainOutputQualityCertified, false);

  // Tampering a single field must be caught offline
  const tampered = structuredClone(bundle);
  tampered.receipts[1].body.billedCostUsd = 0.01;
  const tamperedResult = verifyReceiptBundleOffline(tampered);
  assert.equal(tamperedResult.valid, false);
  assert.ok(tamperedResult.errors.some((e) => e.includes('Hash chain integrity broken')));
});

test('Demonstrator HTTP server serves UI and completes full REST API lifecycle cleanly', async () => {
  const srv = await startDemoServer({ port: 0, deterministic: true });
  try {
    // 1. Static HTML & Health
    const htmlRes = await fetch(`${srv.url}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('Sovereign Agent Port Demonstrator'));

    const healthRes = await fetch(`${srv.url}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');

    // 2. Stage 1: Issue Mandate
    const mRes = await fetch(`${srv.url}/api/mandates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spendCeilingUsd: 50, ttlSeconds: 3600 }),
    });
    assert.equal(mRes.status, 201);
    const { mandate } = await mRes.json();

    // 3. Stage 2: Confidential Read
    const rRes = await fetch(`${srv.url}/api/mandates/${mandate.mandateId}/confidential-read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estimatedCostUsd: 3.25 }),
    });
    assert.equal(rRes.status, 200);

    // 4. Stage 3: Write Intercept & Passkey Approval
    const pRes = await fetch(`${srv.url}/api/mandates/${mandate.mandateId}/propose-write`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estimatedCostUsd: 6.5 }),
    });
    assert.equal(pRes.status, 202);
    const { proposal } = await pRes.json();

    const aRes = await fetch(`${srv.url}/api/proposals/${proposal.proposalId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approve', useDemoPasskey: true }),
    });
    assert.equal(aRes.status, 200);
    const approvalData = await aRes.json();
    assert.equal(approvalData.executed, true);

    // 5. Stage 4: Kill-Switch Revocation & Post-Revocation Refusal
    const revRes = await fetch(`${srv.url}/api/mandates/${mandate.mandateId}/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'End-to-end smoke test halt', useDemoPasskey: true }),
    });
    assert.equal(revRes.status, 200);

    const refusedRes = await fetch(`${srv.url}/api/mandates/${mandate.mandateId}/confidential-read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estimatedCostUsd: 1.0 }),
    });
    assert.equal(refusedRes.status, 401);

    // 6. Stage 5: Export & Offline Verify
    const expRes = await fetch(`${srv.url}/api/mandates/${mandate.mandateId}/export-bundle`);
    assert.equal(expRes.status, 200);
    const { bundle } = await expRes.json();

    const verRes = await fetch(`${srv.url}/api/verify-offline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bundle }),
    });
    assert.equal(verRes.status, 200);
    const verification = await verRes.json();
    assert.equal(verification.valid, true);
    assert.equal(verification.summary.totalBilledUsd, 9.75);
    assert.equal(verification.summary.postRevocationRefusalCount, 1);
  } finally {
    await srv.close();
  }
});
