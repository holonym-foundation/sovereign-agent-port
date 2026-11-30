import test from 'node:test';
import assert from 'node:assert/strict';
import { createEd25519KeyPair } from '../../../core/canonical.mjs';
import { SovereignAgentPort } from '../../../core/port-engine.mjs';
import {
  EXECUTION_RECEIPT_VC_TYPE,
  INSTITUTIONAL_CREDENTIAL_TYPES,
  createDemoInstitutionalFixture,
  issueExecutionReceiptVC,
  issueInstitutionalCredential,
  verifyExecutionReceiptVC,
  verifyInstitutionalCredential,
} from '../index.mjs';

test('TrustVC / W3C VC connector validates all three accredited institutional credential roles', () => {
  const { registry, issuerKeys } = createDemoInstitutionalFixture({ deterministic: true });
  const nowIso = '2026-11-30T10:00:00.000Z';
  const validUntil = '2027-11-30T10:00:00.000Z';

  // 1. Corporate Registry Credential
  const corpVC = issueInstitutionalCredential({
    issuerDid: 'did:web:acra-registry.gov.example',
    issuerName: 'National Corporate & Commercial Registry',
    issuerKeyPair: issuerKeys.corporate,
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
    validFrom: nowIso,
    validUntil,
    subject: {
      id: 'urn:gov:corp:UEN-201944812K',
      entityRegistrationNumber: '201944812K',
      legalEntityName: 'Meridian Sovereign Analytics Pte. Ltd.',
      authorizedSignatoryName: 'Dr. Marcus Lim',
      jurisdiction: 'SG',
      maxDelegatedSpendCeilingUsd: 500,
    },
  });
  const corpCheck = verifyInstitutionalCredential(corpVC, registry, {
    nowIso,
    requestedSpendCeilingUsd: 250,
  });
  assert.equal(corpCheck.valid, true, corpCheck.errors.join('; '));
  assert.equal(corpCheck.credentialType, INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY);

  // 2. Licensed Customs Broker Credential
  const brokerVC = issueInstitutionalCredential({
    issuerDid: 'did:web:registry.port-authority.gov.example',
    issuerName: 'National Maritime & Customs Port Authority',
    issuerKeyPair: issuerKeys.customs,
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.LICENSED_CUSTOMS_BROKER,
    validFrom: nowIso,
    validUntil,
    subject: {
      id: 'urn:gov:broker:MPA-CB-7719',
      brokerLicenseNumber: 'MPA-CB-2026-7719',
      portAuthorityCode: 'SGSIN-CPA-01',
      holderName: 'HarborLine Accredited Customs Clearance Ltd',
      jurisdiction: 'SG',
      maxDelegatedSpendCeilingUsd: 300,
    },
  });
  const brokerCheck = verifyInstitutionalCredential(brokerVC, registry, {
    nowIso,
    requestedSpendCeilingUsd: 100,
  });
  assert.equal(brokerCheck.valid, true, brokerCheck.errors.join('; '));

  // 3. Ministry Officer Credential
  const officerVC = issueInstitutionalCredential({
    issuerDid: 'did:web:identity.finance.gov.example',
    issuerName: 'Ministry of Finance',
    issuerKeyPair: issuerKeys.ministry,
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER,
    validFrom: nowIso,
    validUntil,
    subject: {
      id: 'urn:gov:officer:SG-MOF-0412',
      officerId: 'SG-MOF-0412',
      ministryName: 'Ministry of Finance',
      delegationOfAuthorityRef: 'DOA-MOF-2026-8841',
      jurisdiction: 'SG',
      maxDelegatedSpendCeilingUsd: 200,
    },
  });
  const officerCheck = verifyInstitutionalCredential(officerVC, registry, {
    nowIso,
    requestedSpendCeilingUsd: 150,
  });
  assert.equal(officerCheck.valid, true, officerCheck.errors.join('; '));
});

test('TrustVC / W3C VC connector rejects untrusted issuers, revoked credentials, expired credentials, and excess spend authority', () => {
  const { registry, issuerKeys } = createDemoInstitutionalFixture({ deterministic: true });
  const rogueKey = createEd25519KeyPair({ keyId: 'rogue-k1', deterministicSeedLabel: 'rogue-seed' });
  const validFrom = '2026-01-01T00:00:00.000Z';
  const validUntil = '2026-06-01T00:00:00.000Z';

  // Untrusted issuer
  const rogueVC = issueInstitutionalCredential({
    issuerDid: 'did:web:unaccredited.example',
    issuerKeyPair: rogueKey,
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER,
    validFrom,
    validUntil,
    subject: {
      id: 'urn:rogue:1',
      officerId: 'ROGUE-1',
      ministryName: 'Unaccredited Office',
      delegationOfAuthorityRef: 'NONE',
      jurisdiction: 'SG',
      maxDelegatedSpendCeilingUsd: 500,
    },
  });
  const rogueCheck = verifyInstitutionalCredential(rogueVC, registry, {
    nowIso: '2026-03-01T00:00:00.000Z',
  });
  assert.equal(rogueCheck.valid, false);
  assert.ok(rogueCheck.errors.some((e) => e.includes('not accredited')));

  // Valid officer credential tested against expiry, spend excess, tampering, and revocation
  const officerVC = issueInstitutionalCredential({
    issuerDid: 'did:web:identity.finance.gov.example',
    issuerKeyPair: issuerKeys.ministry,
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER,
    validFrom,
    validUntil,
    subject: {
      id: 'urn:gov:officer:SG-MOF-0999',
      officerId: 'SG-MOF-0999',
      ministryName: 'Ministry of Finance',
      delegationOfAuthorityRef: 'DOA-MOF-2026-9999',
      jurisdiction: 'SG',
      maxDelegatedSpendCeilingUsd: 100,
    },
  });

  // Expired
  const expiredCheck = verifyInstitutionalCredential(officerVC, registry, {
    nowIso: '2026-12-01T00:00:00.000Z',
  });
  assert.equal(expiredCheck.valid, false);
  assert.ok(expiredCheck.errors.some((e) => e.includes('expired')));

  // Spend ceiling above delegated officer authority
  const overCeilingCheck = verifyInstitutionalCredential(officerVC, registry, {
    nowIso: '2026-03-01T00:00:00.000Z',
    requestedSpendCeilingUsd: 250,
  });
  assert.equal(overCeilingCheck.valid, false);
  assert.ok(overCeilingCheck.errors.some((e) => e.includes('exceeds officer authority')));

  // Tampered subject field
  const tamperedVC = structuredClone(officerVC);
  tamperedVC.credentialSubject.maxDelegatedSpendCeilingUsd = 999999;
  const tamperedCheck = verifyInstitutionalCredential(tamperedVC, registry, {
    nowIso: '2026-03-01T00:00:00.000Z',
  });
  assert.equal(tamperedCheck.valid, false);
  assert.ok(tamperedCheck.errors.some((e) => e.includes('SHA-256 payload digest mismatch')));

  // Revoked in institutional status list
  registry.revokeCredential(officerVC.id, 'Officer rotated out of procurement role');
  const revokedCheck = verifyInstitutionalCredential(officerVC, registry, {
    nowIso: '2026-03-01T00:00:00.000Z',
  });
  assert.equal(revokedCheck.valid, false);
  assert.ok(revokedCheck.errors.some((e) => e.includes('revoked')));
});

test('TrustVC / W3C VC connector issues and offline-verifies deterministic W3C execution receipt credentials', () => {
  const port = new SovereignAgentPort({ portId: 'trustvc-port-01', deterministic: true });
  const officerVC = port.issueDemoOfficerCredential({
    credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.LICENSED_CUSTOMS_BROKER,
  });
  const { mandate } = port.issueMandate({
    officerCredential: officerVC,
    spendCeilingUsd: 100,
  });
  const readRes = port.executeConfidentialRead({
    mandateId: mandate.mandateId,
    estimatedCostUsd: 4.0,
  });

  const receiptVC = issueExecutionReceiptVC({
    receipt: readRes.receipt,
    mandate,
    portIssuerDid: port.portIssuerDid,
    portKeyPair: port.portKeyPair,
    issuedAt: '2026-11-30T11:00:00.000Z',
  });

  assert.ok(receiptVC.type.includes(EXECUTION_RECEIPT_VC_TYPE));
  assert.equal(receiptVC.credentialSubject.domainOutputQualityCertified, false);
  assert.match(receiptVC.proof.payloadDigest, /^sha256:[0-9a-f]{64}$/);

  const trustedPortKeys = {
    [port.portIssuerDid]: port.portKeyPair.toPublicDescriptor(),
  };
  const verified = verifyExecutionReceiptVC(receiptVC, trustedPortKeys);
  assert.equal(verified.valid, true, verified.errors.join('; '));

  // Tampering billedCostUsd must fail offline verification
  const tamperedReceiptVC = structuredClone(receiptVC);
  tamperedReceiptVC.credentialSubject.billedCostUsd = 0.0;
  const tamperedRes = verifyExecutionReceiptVC(tamperedReceiptVC, trustedPortKeys);
  assert.equal(tamperedRes.valid, false);
});
