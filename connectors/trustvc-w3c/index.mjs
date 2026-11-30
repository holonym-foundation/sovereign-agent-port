/**
 * TrustVC (IMDA TradeTrust) & W3C Verifiable Credential v2.0 Connector
 *
 * Validates institutional registry credentials (Corporate Registry, Licensed Customs Broker,
 * Ministry Officer) as authorized Sovereign Agent Port controllers and emits W3C VC-shaped
 * tamper-evident execution receipts using deterministic Ed25519 and SHA-256 proofs.
 */

import {
  createEd25519KeyPair,
  makeReferenceId,
  sha256Digest,
  signCanonical,
  verifyCanonical,
} from '../../core/canonical.mjs';

export const W3C_VC_CONTEXTS = Object.freeze([
  'https://www.w3.org/ns/credentials/v2',
  'https://trustvc.io/context/transferable-records-context.json',
  'https://sovereign-port.example/contexts/institutional-mandate-v1.json',
]);

export const INSTITUTIONAL_CREDENTIAL_TYPES = Object.freeze({
  CORPORATE_REGISTRY: 'CorporateRegistryCredential',
  LICENSED_CUSTOMS_BROKER: 'LicensedCustomsBrokerCredential',
  MINISTRY_OFFICER: 'MinistryOfficerCredential',
});

export const EXECUTION_RECEIPT_VC_TYPE = 'SovereignExecutionReceiptCredential';

const INSTITUTIONAL_VC_DOMAIN = 'sovereign-agent-port:trustvc-w3c:institutional-vc:v1';
const RECEIPT_VC_DOMAIN = 'sovereign-agent-port:trustvc-w3c:execution-receipt-vc:v1';

/**
 * Validates required subject attributes for each recognized institutional registry type.
 *
 * @param {string} credentialType
 * @param {object} subject
 * @returns {string[]} array of validation error strings (empty if valid)
 */
function validateInstitutionalSubject(credentialType, subject) {
  const errors = [];
  if (!subject || typeof subject !== 'object') {
    return ['credentialSubject must be a non-null object'];
  }
  if (!subject.id || typeof subject.id !== 'string') {
    errors.push('credentialSubject.id is required');
  }
  if (!subject.jurisdiction || typeof subject.jurisdiction !== 'string') {
    errors.push('credentialSubject.jurisdiction is required');
  }
  if (
    typeof subject.maxDelegatedSpendCeilingUsd !== 'number' ||
    !Number.isFinite(subject.maxDelegatedSpendCeilingUsd) ||
    subject.maxDelegatedSpendCeilingUsd <= 0
  ) {
    errors.push('credentialSubject.maxDelegatedSpendCeilingUsd must be a positive number');
  }

  switch (credentialType) {
    case INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY:
      if (!subject.entityRegistrationNumber) {
        errors.push('CorporateRegistryCredential requires entityRegistrationNumber (e.g. UEN)');
      }
      if (!subject.legalEntityName) {
        errors.push('CorporateRegistryCredential requires legalEntityName');
      }
      if (!subject.authorizedSignatoryName) {
        errors.push('CorporateRegistryCredential requires authorizedSignatoryName');
      }
      break;
    case INSTITUTIONAL_CREDENTIAL_TYPES.LICENSED_CUSTOMS_BROKER:
      if (!subject.brokerLicenseNumber) {
        errors.push('LicensedCustomsBrokerCredential requires brokerLicenseNumber');
      }
      if (!subject.portAuthorityCode) {
        errors.push('LicensedCustomsBrokerCredential requires portAuthorityCode');
      }
      if (!subject.holderName) {
        errors.push('LicensedCustomsBrokerCredential requires holderName');
      }
      break;
    case INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER:
      if (!subject.officerId) {
        errors.push('MinistryOfficerCredential requires officerId');
      }
      if (!subject.ministryName) {
        errors.push('MinistryOfficerCredential requires ministryName');
      }
      if (!subject.delegationOfAuthorityRef) {
        errors.push('MinistryOfficerCredential requires delegationOfAuthorityRef');
      }
      break;
    default:
      errors.push(`Unsupported institutional credentialType: ${String(credentialType)}`);
  }

  return errors;
}

/**
 * Creates a sovereign trust registry of accredited credential issuers (e.g. national
 * corporate registry, customs authority, civil service identity authority) plus
 * an offline-checkable credential revocation list.
 */
export function createInstitutionalRegistry(options = {}) {
  const registryName = options.registryName || 'National Sovereign Trust Registry';
  const issuers = new Map();
  const revokedCredentialIds = new Set();

  return {
    registryName,
    registerIssuer({ issuerDid, issuerName, allowedCredentialTypes, publicKeyDescriptor }) {
      if (!issuerDid || !publicKeyDescriptor?.publicKeyPem) {
        throw new Error('registerIssuer requires issuerDid and publicKeyDescriptor.publicKeyPem');
      }
      issuers.set(issuerDid, {
        issuerDid,
        issuerName: issuerName || issuerDid,
        allowedCredentialTypes: Array.isArray(allowedCredentialTypes)
          ? [...allowedCredentialTypes]
          : Object.values(INSTITUTIONAL_CREDENTIAL_TYPES),
        publicKeyDescriptor,
      });
    },
    revokeCredential(credentialId, reason = 'Administrative revocation') {
      revokedCredentialIds.add(credentialId);
      return { credentialId, revoked: true, reason };
    },
    isCredentialRevoked(credentialId) {
      return revokedCredentialIds.has(credentialId);
    },
    getIssuer(issuerDid) {
      return issuers.get(issuerDid) || null;
    },
    exportTrustDirectory() {
      return {
        registryName,
        issuers: Array.from(issuers.values()),
        revokedCredentialIds: Array.from(revokedCredentialIds).sort(),
      };
    },
  };
}

/**
 * Issues a signed W3C Verifiable Credential v2.0 / TrustVC-compatible institutional credential.
 */
export function issueInstitutionalCredential({
  issuerDid,
  issuerName,
  issuerKeyPair,
  credentialType,
  subject,
  credentialId,
  validFrom = new Date().toISOString(),
  validUntil = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
}) {
  const subjectErrors = validateInstitutionalSubject(credentialType, subject);
  if (subjectErrors.length > 0) {
    throw new Error(`Invalid credentialSubject: ${subjectErrors.join('; ')}`);
  }
  if (!issuerDid || !issuerKeyPair?.privateKeyPem) {
    throw new Error('issuerDid and issuerKeyPair with privateKeyPem are required');
  }

  const id = credentialId || `urn:uuid:${makeReferenceId('vc')}`;
  const unsignedCredential = {
    '@context': [...W3C_VC_CONTEXTS],
    id,
    type: ['VerifiableCredential', credentialType],
    issuer: {
      id: issuerDid,
      name: issuerName || issuerDid,
    },
    validFrom,
    validUntil,
    credentialStatus: {
      id: `${issuerDid}/status-list/2026#${id}`,
      type: 'BitstringStatusListEntry',
      statusPurpose: 'revocation',
    },
    credentialSubject: {
      ...subject,
      institutionalRole: credentialType,
    },
  };

  const payloadDigest = sha256Digest(unsignedCredential);
  const proofValue = signCanonical(INSTITUTIONAL_VC_DOMAIN, unsignedCredential, issuerKeyPair.privateKeyPem);

  return {
    ...unsignedCredential,
    proof: {
      type: 'DataIntegrityProof',
      cryptosuite: 'eddsa-jcs-2022',
      created: validFrom,
      proofPurpose: 'assertionMethod',
      verificationMethod: `${issuerDid}#${issuerKeyPair.keyId}`,
      payloadDigest,
      proofValue,
    },
  };
}

/**
 * Verifies an institutional W3C VC / TrustVC credential offline against a trust registry
 * (or exported trust directory snapshot).
 *
 * @param {object} credential
 * @param {object} registryOrDirectory - registry instance or plain object from exportTrustDirectory()
 * @param {object} [options]
 * @param {string} [options.nowIso]
 * @param {number} [options.requestedSpendCeilingUsd]
 * @param {string[]} [options.allowedTypes]
 */
export function verifyInstitutionalCredential(credential, registryOrDirectory, options = {}) {
  const checks = [];
  const errors = [];
  const nowMs = Date.parse(options.nowIso || new Date().toISOString());

  if (!credential || typeof credential !== 'object') {
    return { valid: false, errors: ['Credential must be an object'], checks };
  }

  // 1. W3C VC structural check
  const hasContexts =
    Array.isArray(credential['@context']) &&
    credential['@context'].includes('https://www.w3.org/ns/credentials/v2');
  const types = Array.isArray(credential.type) ? credential.type : [];
  const institutionalType = types.find((t) =>
    Object.values(INSTITUTIONAL_CREDENTIAL_TYPES).includes(t)
  );
  const structureOk = Boolean(
    hasContexts &&
      types.includes('VerifiableCredential') &&
      institutionalType &&
      credential.id &&
      credential.issuer?.id &&
      credential.proof?.proofValue
  );
  checks.push({ name: 'w3c_vc_structure', passed: structureOk });
  if (!structureOk) {
    errors.push('Credential is missing required W3C VC v2.0 structure or recognized institutional type');
  }

  // 2. Subject schema validation
  const subjectErrors = institutionalType
    ? validateInstitutionalSubject(institutionalType, credential.credentialSubject)
    : ['Missing recognized institutional credential type'];
  const subjectOk = subjectErrors.length === 0;
  checks.push({ name: 'institutional_subject_schema', passed: subjectOk });
  if (!subjectOk) {
    errors.push(...subjectErrors);
  }

  // 3. Trusted issuer lookup
  const issuerDid = credential.issuer?.id;
  let issuerEntry = null;
  if (typeof registryOrDirectory?.getIssuer === 'function') {
    issuerEntry = registryOrDirectory.getIssuer(issuerDid);
  } else if (Array.isArray(registryOrDirectory?.issuers)) {
    issuerEntry = registryOrDirectory.issuers.find((entry) => entry.issuerDid === issuerDid) || null;
  }
  const issuerTrusted = Boolean(issuerEntry);
  checks.push({ name: 'trusted_sovereign_issuer', passed: issuerTrusted });
  if (!issuerTrusted) {
    errors.push(`Issuer is not accredited in the sovereign trust registry: ${String(issuerDid)}`);
  }

  // 4. Issuer accredited for this specific institutional credential type
  const issuerTypeAuthorized = Boolean(
    issuerEntry &&
      institutionalType &&
      issuerEntry.allowedCredentialTypes.includes(institutionalType)
  );
  checks.push({ name: 'issuer_credential_type_authority', passed: issuerTypeAuthorized });
  if (issuerTrusted && !issuerTypeAuthorized) {
    errors.push(`Issuer ${issuerDid} is not authorized to issue ${String(institutionalType)}`);
  }

  // 5. Optional caller filter on allowed credential types
  if (Array.isArray(options.allowedTypes) && options.allowedTypes.length > 0) {
    const roleAllowed = Boolean(institutionalType && options.allowedTypes.includes(institutionalType));
    checks.push({ name: 'caller_role_policy', passed: roleAllowed });
    if (!roleAllowed) {
      errors.push(`Credential type ${String(institutionalType)} not permitted by caller policy`);
    }
  }

  // 6. Revocation status list check
  let isRevoked = false;
  if (typeof registryOrDirectory?.isCredentialRevoked === 'function') {
    isRevoked = registryOrDirectory.isCredentialRevoked(credential.id);
  } else if (Array.isArray(registryOrDirectory?.revokedCredentialIds)) {
    isRevoked = registryOrDirectory.revokedCredentialIds.includes(credential.id);
  }
  checks.push({ name: 'revocation_status_active', passed: !isRevoked });
  if (isRevoked) {
    errors.push(`Institutional credential has been revoked: ${credential.id}`);
  }

  // 7. Validity window check
  const validFromMs = Date.parse(credential.validFrom);
  const validUntilMs = Date.parse(credential.validUntil);
  const temporalOk =
    Number.isFinite(validFromMs) &&
    Number.isFinite(validUntilMs) &&
    nowMs >= validFromMs &&
    nowMs <= validUntilMs;
  checks.push({ name: 'temporal_validity_window', passed: temporalOk });
  if (!temporalOk) {
    errors.push('Credential is expired or not yet valid');
  }

  // 8. Canonical digest and Ed25519 proof verification
  const { proof, ...unsignedCredential } = credential;
  const expectedDigest = sha256Digest(unsignedCredential);
  const digestMatches = proof?.payloadDigest === expectedDigest;
  checks.push({ name: 'canonical_sha256_digest', passed: digestMatches });
  if (!digestMatches) {
    errors.push('Credential SHA-256 payload digest mismatch (possible tampering)');
  }

  const signatureValid = Boolean(
    issuerEntry?.publicKeyDescriptor?.publicKeyPem &&
      verifyCanonical(
        INSTITUTIONAL_VC_DOMAIN,
        unsignedCredential,
        proof?.proofValue,
        issuerEntry.publicKeyDescriptor.publicKeyPem
      )
  );
  checks.push({ name: 'ed25519_signature_verified', passed: signatureValid });
  if (!signatureValid) {
    errors.push('Ed25519 DataIntegrityProof signature verification failed');
  }

  // 9. Optional spend-ceiling authority check
  if (typeof options.requestedSpendCeilingUsd === 'number') {
    const maxAllowed = credential.credentialSubject?.maxDelegatedSpendCeilingUsd ?? 0;
    const withinAuthority = options.requestedSpendCeilingUsd <= maxAllowed;
    checks.push({ name: 'delegated_spend_authority_ceiling', passed: withinAuthority });
    if (!withinAuthority) {
      errors.push(
        `Requested mandate ceiling ($${options.requestedSpendCeilingUsd}) exceeds officer authority ($${maxAllowed})`
      );
    }
  }

  return {
    valid: errors.length === 0,
    credentialId: credential.id || null,
    credentialType: institutionalType || null,
    issuerDid: issuerDid || null,
    subjectId: credential.credentialSubject?.id || null,
    jurisdiction: credential.credentialSubject?.jurisdiction || null,
    maxDelegatedSpendCeilingUsd: credential.credentialSubject?.maxDelegatedSpendCeilingUsd ?? null,
    checks,
    errors,
  };
}

/**
 * Emits a W3C Verifiable Credential v2.0 / TrustVC-compatible execution receipt credential
 * wrapping a Sovereign Agent Port receipt and its mandate context.
 */
export function issueExecutionReceiptVC({
  receipt,
  mandate,
  portIssuerDid,
  portKeyPair,
  issuedAt = new Date().toISOString(),
}) {
  if (!receipt || !mandate || !portIssuerDid || !portKeyPair?.privateKeyPem) {
    throw new Error('receipt, mandate, portIssuerDid, and portKeyPair are required');
  }

  const id = `urn:uuid:${makeReferenceId('receipt-vc')}`;
  const unsignedVC = {
    '@context': [...W3C_VC_CONTEXTS],
    id,
    type: ['VerifiableCredential', EXECUTION_RECEIPT_VC_TYPE],
    issuer: {
      id: portIssuerDid,
      name: `${mandate.agencyName} — Sovereign Agent Port`,
    },
    validFrom: issuedAt,
    credentialSubject: {
      id: `urn:sovereign-port:receipt:${receipt.receiptId}`,
      receiptId: receipt.receiptId,
      sequence: receipt.sequence,
      eventType: receipt.eventType,
      mandateId: mandate.mandateId,
      authorityEpoch: receipt.body.authorityEpoch,
      jurisdiction: mandate.jurisdiction,
      agencyName: mandate.agencyName,
      controllerCredentialId: mandate.officerCredentialId,
      agentId: mandate.agentId,
      pinnedRuntimeDigest: mandate.pinnedRuntimeDigest,
      pinnedPolicyDigest: mandate.pinnedPolicyDigest,
      outcome: receipt.body.outcome,
      billedCostUsd: receipt.body.billedCostUsd,
      previousHash: receipt.previousHash,
      receiptHash: receipt.receiptHash,
      receiptPayloadDigest: receipt.payloadDigest,
      hardwarePasskeyApprovalDigest: receipt.body.passkeyApprovalDigest || null,
      domainOutputQualityCertified: false,
      externalAssessmentNotice:
        'This credential attests cryptographic authority, execution bounds, and billing state only; domain output accuracy requires independent agency assessment.',
    },
  };

  const payloadDigest = sha256Digest(unsignedVC);
  const proofValue = signCanonical(RECEIPT_VC_DOMAIN, unsignedVC, portKeyPair.privateKeyPem);

  return {
    ...unsignedVC,
    proof: {
      type: 'DataIntegrityProof',
      cryptosuite: 'eddsa-jcs-2022',
      created: issuedAt,
      proofPurpose: 'assertionMethod',
      verificationMethod: `${portIssuerDid}#${portKeyPair.keyId}`,
      payloadDigest,
      proofValue,
    },
  };
}

/**
 * Verifies a W3C Verifiable Credential / TrustVC execution receipt completely offline.
 *
 * @param {object} receiptVC
 * @param {Record<string, { publicKeyPem: string }>} trustedPortKeysByIssuerDid
 */
export function verifyExecutionReceiptVC(receiptVC, trustedPortKeysByIssuerDid) {
  const checks = [];
  const errors = [];

  if (!receiptVC || typeof receiptVC !== 'object') {
    return { valid: false, errors: ['receiptVC must be an object'], checks };
  }

  const types = Array.isArray(receiptVC.type) ? receiptVC.type : [];
  const structureOk = Boolean(
    Array.isArray(receiptVC['@context']) &&
      receiptVC['@context'].includes('https://www.w3.org/ns/credentials/v2') &&
      types.includes('VerifiableCredential') &&
      types.includes(EXECUTION_RECEIPT_VC_TYPE) &&
      receiptVC.credentialSubject?.receiptHash &&
      receiptVC.proof?.proofValue
  );
  checks.push({ name: 'w3c_receipt_vc_structure', passed: structureOk });
  if (!structureOk) {
    errors.push('Execution receipt VC is missing required W3C VC v2.0 fields');
  }

  const issuerDid = receiptVC.issuer?.id;
  const keyDescriptor = trustedPortKeysByIssuerDid?.[issuerDid];
  const issuerTrusted = Boolean(keyDescriptor?.publicKeyPem);
  checks.push({ name: 'trusted_port_issuer', passed: issuerTrusted });
  if (!issuerTrusted) {
    errors.push(`Port issuer DID is not trusted: ${String(issuerDid)}`);
  }

  const { proof, ...unsignedVC } = receiptVC;
  const expectedDigest = sha256Digest(unsignedVC);
  const digestOk = proof?.payloadDigest === expectedDigest;
  checks.push({ name: 'canonical_sha256_digest', passed: digestOk });
  if (!digestOk) {
    errors.push('Execution receipt VC SHA-256 payload digest mismatch');
  }

  const signatureOk = Boolean(
    keyDescriptor?.publicKeyPem &&
      verifyCanonical(RECEIPT_VC_DOMAIN, unsignedVC, proof?.proofValue, keyDescriptor.publicKeyPem)
  );
  checks.push({ name: 'ed25519_signature_verified', passed: signatureOk });
  if (!signatureOk) {
    errors.push('Execution receipt VC Ed25519 signature verification failed');
  }

  const honestSeamOk = receiptVC.credentialSubject?.domainOutputQualityCertified === false;
  checks.push({ name: 'honest_output_quality_boundary', passed: honestSeamOk });
  if (!honestSeamOk) {
    errors.push('Execution receipt VC must explicitly preserve domainOutputQualityCertified: false');
  }

  return {
    valid: errors.length === 0,
    receiptId: receiptVC.credentialSubject?.receiptId || null,
    eventType: receiptVC.credentialSubject?.eventType || null,
    mandateId: receiptVC.credentialSubject?.mandateId || null,
    checks,
    errors,
  };
}

/**
 * Helper to create a pre-populated sovereign institutional registry fixture with three
 * accredited issuers (Corporate Registry, Maritime Customs Authority, Ministry of Finance)
 * for demos and offline unit tests.
 */
export function createDemoInstitutionalFixture({ deterministic = true } = {}) {
  const registry = createInstitutionalRegistry({
    registryName: 'Sovereign Port Accredited Institutional Trust Registry',
  });

  const ministryIssuerKey = createEd25519KeyPair({
    keyId: 'ministry-issuer-k1',
    controller: 'did:web:identity.finance.gov.example',
    deterministicSeedLabel: deterministic ? 'ministry-issuer-v1' : undefined,
  });
  const customsIssuerKey = createEd25519KeyPair({
    keyId: 'customs-issuer-k1',
    controller: 'did:web:registry.port-authority.gov.example',
    deterministicSeedLabel: deterministic ? 'customs-issuer-v1' : undefined,
  });
  const corporateIssuerKey = createEd25519KeyPair({
    keyId: 'corp-registry-k1',
    controller: 'did:web:acra-registry.gov.example',
    deterministicSeedLabel: deterministic ? 'corporate-issuer-v1' : undefined,
  });

  registry.registerIssuer({
    issuerDid: 'did:web:identity.finance.gov.example',
    issuerName: 'Ministry of Finance — Office of Digital Procurement',
    allowedCredentialTypes: [INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER],
    publicKeyDescriptor: ministryIssuerKey.toPublicDescriptor(),
  });
  registry.registerIssuer({
    issuerDid: 'did:web:registry.port-authority.gov.example',
    issuerName: 'National Maritime & Customs Port Authority',
    allowedCredentialTypes: [INSTITUTIONAL_CREDENTIAL_TYPES.LICENSED_CUSTOMS_BROKER],
    publicKeyDescriptor: customsIssuerKey.toPublicDescriptor(),
  });
  registry.registerIssuer({
    issuerDid: 'did:web:acra-registry.gov.example',
    issuerName: 'National Corporate & Commercial Registry',
    allowedCredentialTypes: [INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY],
    publicKeyDescriptor: corporateIssuerKey.toPublicDescriptor(),
  });

  return {
    registry,
    issuerKeys: {
      ministry: ministryIssuerKey,
      customs: customsIssuerKey,
      corporate: corporateIssuerKey,
    },
  };
}
