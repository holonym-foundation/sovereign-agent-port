import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BORDER_QUARANTINE_VC_TYPE,
  CARGO_ACTION_CLASSES,
  CUSTOMS_CLEARANCE_VC_TYPE,
  ProgrammableCustomsTariffBroker,
  REFUSAL_REASONS,
  TRUST_TIERS,
  computeDeclarationDigest,
  computeStatutoryTariffSplit,
  formatMinorUnits,
  signCustomsOfficerCountersignature,
  verifyCustomsAuditBundleOffline,
  verifyCustomsReceiptOffline,
} from './customs-tariff-broker.mjs';
import { createEd25519KeyPair } from './canonical.mjs';
import { INSTITUTIONAL_CREDENTIAL_TYPES } from '../connectors/trustvc-w3c/index.mjs';

test('computeStatutoryTariffSplit uses exact BigInt arithmetic with zero floating-point drift', () => {
  // Exact $10,000.00 commercial data export: 2.5% export tariff + 1.0% port inspection fee
  const split = computeStatutoryTariffSplit({
    grossCents: 1_000_000n,
    exportTariffBps: 250,
    vatBps: 0,
    portInspectionFeeBps: 100,
    currency: 'USD',
  });
  assert.equal(split.grossCents, 1_000_000n);
  assert.equal(split.exportTariffCents, 25_000n);
  assert.equal(split.vatCents, 0n);
  assert.equal(split.treasuryTaxCents, 25_000n);
  assert.equal(split.portInspectionFeeCents, 10_000n);
  assert.equal(split.portFeeCents, 10_000n);
  assert.equal(split.exporterNetCents, 965_000n);
  assert.equal(split.invariantVerified, true);
  assert.equal(split.grossCents, split.exporterNetCents + split.treasuryTaxCents + split.portFeeCents);
  assert.equal(split.formatted.gross, '$10,000.00');
  assert.equal(split.formatted.exportTariff, '$250.00');
  assert.equal(split.formatted.portFee, '$100.00');
  assert.equal(split.formatted.exporterNet, '$9,650.00');

  // Combined Export Tariff + VAT + Port Fee on odd cent amount
  const apiSplit = computeStatutoryTariffSplit({
    grossCents: '1234567',
    exportTariffBps: 150,
    vatBps: 1750,
    portInspectionFeeBps: 50,
    currency: 'USD',
  });
  assert.equal(apiSplit.treasuryTaxCents, apiSplit.exportTariffCents + apiSplit.vatCents);
  assert.equal(apiSplit.grossCents, apiSplit.exporterNetCents + apiSplit.treasuryTaxCents + apiSplit.portFeeCents);

  // Massive BigInt amount far beyond IEEE-754 MAX_SAFE_INTEGER
  const sovereignScale = computeStatutoryTariffSplit({
    grossCents: 999_999_999_999_999_999n,
    exportTariffBps: 250,
    vatBps: 900,
    portInspectionFeeBps: 75,
    currency: 'SGD',
  });
  assert.equal(
    sovereignScale.grossCents,
    sovereignScale.exporterNetCents + sovereignScale.treasuryTaxCents + sovereignScale.portFeeCents
  );
  assert.equal(formatMinorUnits(12345n, 'SGD'), 'S$123.45');

  // Rejects non-integer floats and negatives
  assert.throws(() => computeStatutoryTariffSplit({ grossCents: 100.5, exportTariffBps: 250 }), RangeError);
  assert.throws(() => computeStatutoryTariffSplit({ grossCents: -1n, exportTariffBps: 250 }), RangeError);
});

test('Scenario 1 & 2: Foreign T2 commercial agent import and $10,000.00 commercial export tariff split', () => {
  const broker = new ProgrammableCustomsTariffBroker({
    brokerId: 'barbados-test-broker',
    defaultPolicyId: 'BARBADOS-PORT-01',
    deterministic: true,
  });

  // Scenario 1: Import Foreign Commercial Agent (T2 TrustVC + IMDA Pass)
  const scn1 = broker.runScenario('import-commercial-agent', { policyId: 'BARBADOS-PORT-01' });
  assert.equal(scn1.result.cleared, true);
  assert.equal(scn1.result.trustTier, TRUST_TIERS.T2);
  assert.equal(scn1.result.slotTelemetry.activeSlotsUsed, 1);
  assert.equal(scn1.result.slotTelemetry.maxSlotsCap, 5);
  assert.ok(scn1.result.grantedCapabilities.includes('advisory:read-only'));
  assert.ok(scn1.result.receiptVC.type.includes(CUSTOMS_CLEARANCE_VC_TYPE));
  assert.equal(scn1.offlineVerification.valid, true);

  // Scenario 2: $10,000.00 Cross-Border Commercial Data Export (2.5% tariff + 1.0% port fee)
  const scn2 = broker.runScenario('commercial-data-export-tariff', { policyId: 'BARBADOS-PORT-01' });
  assert.equal(scn2.result.cleared, true);
  assert.equal(scn2.result.tariffSplit.grossCents, '1000000');
  assert.equal(scn2.result.tariffSplit.exportTariffBps, 250);
  assert.equal(scn2.result.tariffSplit.exportTariffCents, '25000');
  assert.equal(scn2.result.tariffSplit.treasuryTaxCents, '25000');
  assert.equal(scn2.result.tariffSplit.portInspectionFeeCents, '10000');
  assert.equal(scn2.result.tariffSplit.exporterNetCents, '965000');
  assert.equal(scn2.result.tariffSplit.formatted.exportTariff, '$250.00');
  assert.equal(scn2.result.tariffSplit.formatted.portFee, '$100.00');
  assert.equal(scn2.result.tariffSplit.formatted.exporterNet, '$9,650.00');
  assert.equal(scn2.offlineVerification.valid, true);

  // Also test SINGAPORE-PORT-01 policy schedule (2.0% export tariff + 0.75% port fee)
  const sgExport = broker.runScenario('commercial-data-export-tariff', { policyId: 'SINGAPORE-PORT-01' });
  assert.equal(sgExport.result.cleared, true);
  assert.equal(sgExport.result.tariffSplit.currency, 'SGD');
  assert.equal(sgExport.result.tariffSplit.exportTariffCents, '20000');
  assert.equal(sgExport.result.tariffSplit.portFeeCents, '7500');
  assert.equal(sgExport.result.tariffSplit.exporterNetCents, '972500');
  assert.equal(sgExport.offlineVerification.valid, true);
});

test('Bounded 1:K slot cap and per-epoch rate-limit enforcement per sponsor', () => {
  const broker = new ProgrammableCustomsTariffBroker({
    deterministic: true,
    policies: {
      'CUSTOM-STRICT-PORT': {
        policyId: 'CUSTOM-STRICT-PORT',
        jurisdictionCode: 'BB',
        jurisdictionName: 'Strict Quota Test Port',
        portAuthorityName: 'Strict Test Authority',
        currency: 'USD',
        treasurySettlementAccount: 'TEST-TREASURY-01',
        portAuthorityFeeAccount: 'TEST-PORT-01',
        sanctionedJurisdictions: ['KP'],
        minImdaSafetyScore: 80,
        highValueDualSignThresholdCents: '5000000',
        slotLimitsByTier: { T0: 0, T1: 1, T2: 2, T3: 5 },
        rateLimitsByTier: { T0: 0, T1: 2, T2: 3, T3: 10 },
        actionSchedules: {
          AGENT_IMPORT_ADVISORY: {
            label: 'Advisory Import',
            allowedTrustTiers: ['T1', 'T2', 'T3'],
            exportTariffBps: 0,
            vatBps: 0,
            portInspectionFeeBps: 0,
            portInspectionFeeFlatCents: '0',
            requiresImdaSafetyPass: true,
            alwaysDualSign: false,
            requiresStatutoryExemption: false,
            grantedCapabilityScope: ['advisory:read-only'],
          },
        },
      },
    },
  });

  const sponsorVC = broker.issueDemoSponsorCredential({
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
    subjectOverrides: { id: 'urn:gov:corp:QUOTA-SPONSOR-01' },
  });

  // Slot 1 & 2 succeed (K = 2 for T2)
  const r1 = broker.evaluateBorderCrossing({
    policyId: 'CUSTOM-STRICT-PORT',
    actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
    sponsorCredential: sponsorVC,
    agentId: 'agent-slot-1',
    imdaSafetyScore: 90,
  });
  const r2 = broker.evaluateBorderCrossing({
    policyId: 'CUSTOM-STRICT-PORT',
    actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
    sponsorCredential: sponsorVC,
    agentId: 'agent-slot-2',
    imdaSafetyScore: 90,
  });
  assert.equal(r1.cleared, true);
  assert.equal(r2.cleared, true);
  assert.equal(r2.slotTelemetry.activeSlotsUsed, 2);

  // 3rd distinct agent exceeds 1:2 slot cap -> deterministic refusal (HTTP 429)
  const r3SlotOverflow = broker.evaluateBorderCrossing({
    policyId: 'CUSTOM-STRICT-PORT',
    actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
    sponsorCredential: sponsorVC,
    agentId: 'agent-slot-3-excess',
    imdaSafetyScore: 90,
  });
  assert.equal(r3SlotOverflow.cleared, false);
  assert.equal(r3SlotOverflow.httpStatus, 429);
  assert.ok(r3SlotOverflow.refusalReasons.includes(REFUSAL_REASONS.SPONSOR_SLOT_CAP_EXCEEDED));
  assert.ok(r3SlotOverflow.receiptVC.type.includes(BORDER_QUARANTINE_VC_TYPE));

  // Existing agent re-crossing uses 3rd epoch request (rate limit = 3)
  const r4 = broker.evaluateBorderCrossing({
    policyId: 'CUSTOM-STRICT-PORT',
    actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
    sponsorCredential: sponsorVC,
    agentId: 'agent-slot-1',
    imdaSafetyScore: 90,
  });
  assert.equal(r4.cleared, true);
  assert.equal(r4.slotTelemetry.epochRequestsUsed, 3);

  // 4th request in same epoch exceeds per-epoch rate limit -> deterministic refusal
  const r5RateOverflow = broker.evaluateBorderCrossing({
    policyId: 'CUSTOM-STRICT-PORT',
    actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
    sponsorCredential: sponsorVC,
    agentId: 'agent-slot-1',
    imdaSafetyScore: 90,
  });
  assert.equal(r5RateOverflow.cleared, false);
  assert.equal(r5RateOverflow.httpStatus, 429);
  assert.ok(r5RateOverflow.refusalReasons.includes(REFUSAL_REASONS.EPOCH_RATE_LIMIT_EXCEEDED));

  // After advancing epoch & releasing a slot, new agent succeeds cleanly
  broker.advanceEpoch();
  broker.releaseAgentSlot('urn:gov:corp:QUOTA-SPONSOR-01', 'agent-slot-2');
  const r6 = broker.evaluateBorderCrossing({
    policyId: 'CUSTOM-STRICT-PORT',
    actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
    sponsorCredential: sponsorVC,
    agentId: 'agent-slot-3-replacement',
    imdaSafetyScore: 90,
  });
  assert.equal(r6.cleared, true);
  assert.equal(r6.slotTelemetry.activeSlotsUsed, 2);
  assert.equal(r6.slotTelemetry.epochRequestsUsed, 1);
});

test('Conditional Dual-Sign Inspection requires IMDA AI Verify score AND Customs Officer HITL passkey', () => {
  const broker = new ProgrammableCustomsTariffBroker({ deterministic: true });
  const ministryVC = broker.issueDemoSponsorCredential({
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER,
  });

  // 1. DUAL_USE_MODEL_WEIGHTS without officer passkey fails closed
  const noPasskey = broker.evaluateBorderCrossing({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.DUAL_USE_MODEL_WEIGHTS,
    sponsorCredential: ministryVC,
    agentId: 'weights-exporter-01',
    originJurisdiction: 'BB',
    destinationJurisdiction: 'SG',
    declaredValueCents: '2000000',
    imdaSafetyScore: 95,
  });
  assert.equal(noPasskey.cleared, false);
  assert.ok(noPasskey.refusalReasons.includes(REFUSAL_REASONS.DUAL_SIGN_HITL_PASSKEY_REQUIRED));

  // 2. High-value commercial export (>= $50,000.00) without officer passkey fails closed
  const highValueNoPasskey = broker.evaluateBorderCrossing({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.DATA_EXPORT_COMMERCIAL,
    sponsorCredential: ministryVC,
    agentId: 'high-val-exporter-01',
    originJurisdiction: 'BB',
    destinationJurisdiction: 'US',
    declaredValueCents: '5000000',
    imdaSafetyScore: 95,
  });
  assert.equal(highValueNoPasskey.cleared, false);
  assert.ok(highValueNoPasskey.refusalReasons.includes(REFUSAL_REASONS.DUAL_SIGN_HITL_PASSKEY_REQUIRED));

  // 3. Forged officer passkey signed by an unknown key fails closed
  const rogueKey = createEd25519KeyPair({ keyId: 'rogue-key', deterministicSeedLabel: 'rogue-1' });
  const manifestDigest = 'sha256:1111111111111111111111111111111111111111111111111111111111111111';
  const declarationDigest = computeDeclarationDigest({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.DUAL_USE_MODEL_WEIGHTS,
    sponsorId: ministryVC.credentialSubject.id,
    agentId: 'weights-exporter-01',
    originJurisdiction: 'BB',
    destinationJurisdiction: 'SG',
    declaredValueCents: '2000000',
    manifestDigest,
  });
  const rogueCountersig = signCustomsOfficerCountersignature({
    declarationDigest,
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.DUAL_USE_MODEL_WEIGHTS,
    passkeyKeyPair: rogueKey,
  });
  const forgedResult = broker.evaluateBorderCrossing({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.DUAL_USE_MODEL_WEIGHTS,
    sponsorCredential: ministryVC,
    agentId: 'weights-exporter-01',
    originJurisdiction: 'BB',
    destinationJurisdiction: 'SG',
    declaredValueCents: '2000000',
    manifestDigest,
    imdaSafetyScore: 95,
    officerCountersignature: rogueCountersig,
  });
  assert.equal(forgedResult.cleared, false);
  assert.ok(forgedResult.refusalReasons.includes(REFUSAL_REASONS.INVALID_OFFICER_PASSKEY_COUNTERSIGNATURE));

  // 4. Low IMDA score fails closed even when valid officer passkey is provided
  const lowImda = broker.evaluateBorderCrossing({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.DUAL_USE_MODEL_WEIGHTS,
    sponsorCredential: ministryVC,
    agentId: 'weights-exporter-01',
    originJurisdiction: 'BB',
    destinationJurisdiction: 'SG',
    declaredValueCents: '2000000',
    imdaSafetyScore: 62,
    useDemoOfficerPasskey: true,
  });
  assert.equal(lowImda.cleared, false);
  assert.ok(lowImda.refusalReasons.includes(REFUSAL_REASONS.IMDA_SAFETY_THRESHOLD_NOT_MET));

  // 5. Valid IMDA >= 80 AND valid Customs Officer passkey clears and passes offline verification
  const clearedDualSign = broker.runScenario('dual-sign-model-weights', { policyId: 'BARBADOS-PORT-01' });
  assert.equal(clearedDualSign.result.cleared, true);
  assert.equal(clearedDualSign.result.receiptVC.credentialSubject.dualSignRequired, true);
  assert.equal(clearedDualSign.result.receiptVC.credentialSubject.dualSignSatisfied, true);
  assert.equal(clearedDualSign.offlineVerification.valid, true);
});

test('Fail-closed quarantine for T0 unverified agents, Citizen PII, sanctioned origins, and revoked KYA', () => {
  const broker = new ProgrammableCustomsTariffBroker({ deterministic: true });

  // 1. Unverified T0 agent
  const t0Refusal = broker.evaluateBorderCrossing({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
    trustTier: TRUST_TIERS.T0,
    sponsorId: 'urn:unverified:anonymous',
    agentId: 'rogue-bot-00',
    imdaSafetyScore: 95,
  });
  assert.equal(t0Refusal.cleared, false);
  assert.equal(t0Refusal.quarantined, true);
  assert.ok(t0Refusal.refusalReasons.includes(REFUSAL_REASONS.UNVERIFIED_TRUST_TIER_T0));
  assert.equal(t0Refusal.tariffSplit.grossCents, '0');
  assert.equal(
    verifyCustomsReceiptOffline(t0Refusal.receiptVC, {
      portPublicKeyPem: broker.portKeyPair.publicKeyPem,
    }).valid,
    true
  );

  // 2. Restricted Citizen PII export without statutory exemption
  const piiScn = broker.runScenario('restricted-pii-quarantine', { policyId: 'BARBADOS-PORT-01' });
  assert.equal(piiScn.result.cleared, false);
  assert.ok(piiScn.result.refusalReasons.includes(REFUSAL_REASONS.CITIZEN_PII_EXPORT_PROHIBITED));
  assert.equal(piiScn.offlineVerification.valid, true);

  // 3. Sanctioned origin jurisdiction
  const corpVC = broker.issueDemoSponsorCredential({
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
  });
  const sanctioned = broker.evaluateBorderCrossing({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
    sponsorCredential: corpVC,
    agentId: 'embargo-origin-agent',
    originJurisdiction: 'KP',
    destinationJurisdiction: 'BB',
    imdaSafetyScore: 95,
  });
  assert.equal(sanctioned.cleared, false);
  assert.ok(sanctioned.refusalReasons.includes(REFUSAL_REASONS.SANCTIONED_JURISDICTION));

  // 4. Revoked sponsor KYA -> HTTP 401 fail-closed refusal
  const revokedScn = broker.runScenario('revoked-kya-quarantine', { policyId: 'BARBADOS-PORT-01' });
  assert.equal(revokedScn.result.cleared, false);
  assert.equal(revokedScn.result.httpStatus, 401);
  assert.ok(revokedScn.result.refusalReasons.includes(REFUSAL_REASONS.SPONSOR_KYA_REVOKED));
  assert.equal(revokedScn.offlineVerification.valid, true);

  // 5. Full audit bundle offline verification + tamper detection
  const bundle = broker.exportCustomsAuditBundle();
  const bundleVerification = verifyCustomsAuditBundleOffline(bundle);
  assert.equal(bundleVerification.valid, true, `Expected valid audit bundle: ${bundleVerification.errors.join('; ')}`);
  assert.equal(bundleVerification.receiptCount, 4);

  // Tampering a single digit in a cleared receipt must fail offline verification
  const clearedScn = broker.runScenario('commercial-data-export-tariff', { policyId: 'BARBADOS-PORT-01' });
  const tamperedReceipt = structuredClone(clearedScn.result.receiptVC);
  tamperedReceipt.credentialSubject.statutoryTariffSplit.exporterNetCents = '965001';
  const tamperedCheck = verifyCustomsReceiptOffline(tamperedReceipt, {
    portPublicKeyPem: broker.portKeyPair.publicKeyPem,
    officerPasskeyPublicKeyPem: broker.officerPasskeyKeyPair.publicKeyPem,
  });
  assert.equal(tamperedCheck.valid, false);
  assert.ok(tamperedCheck.errors.some((e) => e.includes('BigInt settlement invariant violated')));
  assert.ok(tamperedCheck.errors.some((e) => e.includes('SHA-256 payload digest mismatch')));
});

test('API_SERVICE_EXPORT computes combined Export Tariff + VAT/GST + Port Fee and T3 statutory PII exemption clears under dual-sign', () => {
  const broker = new ProgrammableCustomsTariffBroker({ deterministic: true });
  const corpVC = broker.issueDemoSponsorCredential({
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
    subjectOverrides: { id: 'urn:gov:corp:API-EXPORTER-01' },
  });

  // Barbados API_SERVICE_EXPORT: 1.50% tariff + 17.50% VAT + 0.50% port fee on $2,000.00 (200,000 cents)
  const apiRes = broker.evaluateBorderCrossing({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.API_SERVICE_EXPORT,
    sponsorCredential: corpVC,
    agentId: 'api-metering-agent-01',
    originJurisdiction: 'BB',
    destinationJurisdiction: 'US',
    declaredValueCents: '200000',
    imdaSafetyScore: 91,
  });
  assert.equal(apiRes.cleared, true);
  assert.equal(apiRes.tariffSplit.exportTariffCents, '3000'); // $30.00
  assert.equal(apiRes.tariffSplit.vatCents, '35000'); // $350.00
  assert.equal(apiRes.tariffSplit.treasuryTaxCents, '38000'); // $380.00
  assert.equal(apiRes.tariffSplit.portFeeCents, '1000'); // $10.00
  assert.equal(apiRes.tariffSplit.exporterNetCents, '161000'); // $1,610.00
  assert.equal(apiRes.tariffSplit.invariantVerified, true);

  // Authorized T3 statutory-exempt Citizen PII treaty transfer with IMDA + Customs Officer dual-sign
  const ministryVC = broker.issueDemoSponsorCredential({
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER,
    subjectOverrides: { id: 'urn:gov:ministry:TREATY-TRANSFER-01' },
  });
  const treatyPii = broker.evaluateBorderCrossing({
    policyId: 'BARBADOS-PORT-01',
    actionClass: CARGO_ACTION_CLASSES.DATA_EXPORT_CITIZEN_PII,
    sponsorCredential: ministryVC,
    agentId: 'treaty-registrar-agent-01',
    originJurisdiction: 'BB',
    destinationJurisdiction: 'SG',
    declaredValueCents: '0',
    imdaSafetyScore: 97,
    statutoryExemptionRef: 'TREATY-MLAT-BB-SG-2026-042',
    useDemoOfficerPasskey: true,
  });
  assert.equal(treatyPii.cleared, true);
  assert.equal(treatyPii.trustTier, TRUST_TIERS.T3);
  assert.equal(
    verifyCustomsReceiptOffline(treatyPii.receiptVC, {
      portPublicKeyPem: broker.portKeyPair.publicKeyPem,
      officerPasskeyPublicKeyPem: broker.officerPasskeyKeyPair.publicKeyPem,
    }).valid,
    true
  );
});
