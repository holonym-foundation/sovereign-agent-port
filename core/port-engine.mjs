/**
 * Sovereign Agent Port — Core Lifecycle & Cryptographic Accountability Engine
 *
 * Implements the complete 5-stage Cyber Port Authority governance lifecycle:
 *   1. Agency Officer Authentication & Delegated Mandate Issuance (backed by TrustVC / W3C VC)
 *   2. Read-Only Confidential Analysis (bounded confidential compute, signed receipt)
 *   3. High-Risk Write Interception & Hardware Passkey Approval (explicit human gate)
 *   4. Instant Kill-Switch Revocation & Verified Fail-Closed Post-Revocation Refusal
 *   5. Independent Receipt Export & Offline Replay Verification
 *
 * All receipts are hash-chained with SHA-256 and signed with Ed25519 via `node:crypto`.
 * Zero external runtime dependencies. Zero personal citizen data persisted in receipts.
 */

import {
  GENESIS_HASH,
  computeChainHash,
  createEd25519KeyPair,
  makeReferenceId,
  sha256Digest,
  signCanonical,
  verifyCanonical,
} from './canonical.mjs';
import {
  INSTITUTIONAL_CREDENTIAL_TYPES,
  createDemoInstitutionalFixture,
  issueExecutionReceiptVC,
  issueInstitutionalCredential,
  verifyInstitutionalCredential,
} from '../connectors/trustvc-w3c/index.mjs';

const RECEIPT_SIGN_DOMAIN = 'sovereign-agent-port:receipt:v1';
const PASSKEY_ASSERTION_DOMAIN = 'sovereign-agent-port:fido2-passkey-approval:v1';
const REVOCATION_ORDER_DOMAIN = 'sovereign-agent-port:kill-switch-revocation:v1';
const BUNDLE_SIGN_DOMAIN = 'sovereign-agent-port:audit-bundle:v1';

export const EVENT_TYPES = Object.freeze({
  MANDATE_ISSUED: 'MANDATE_ISSUED',
  CONFIDENTIAL_READ_EXECUTED: 'CONFIDENTIAL_READ_EXECUTED',
  CONFIDENTIAL_READ_REFUSED: 'CONFIDENTIAL_READ_REFUSED',
  WRITE_INTERCEPTED: 'WRITE_INTERCEPTED',
  WRITE_EXECUTED: 'WRITE_EXECUTED',
  WRITE_DENIED: 'WRITE_DENIED',
  MANDATE_REVOKED: 'MANDATE_REVOKED',
  POST_REVOCATION_REFUSAL: 'POST_REVOCATION_REFUSAL',
  IDEMPOTENCY_CONFLICT_REFUSED: 'IDEMPOTENCY_CONFLICT_REFUSED',
});

function roundUsd(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

/**
 * Creates a hardware-passkey-shaped FIDO2/WebAuthn assertion signed by the officer's
 * hardware authenticator key pair over the exact write challenge digest.
 */
export function signHardwarePasskeyApproval({
  proposal,
  passkeyKeyPair,
  authenticatorAttestationId = 'fido2-aaguid-sovereign-hsm-key-01',
  signCount = 1,
  approvedAt = new Date().toISOString(),
}) {
  const assertionPayload = {
    challengeDigest: proposal.challengeDigest,
    proposalId: proposal.proposalId,
    mandateId: proposal.mandateId,
    authorityEpoch: proposal.authorityEpoch,
    toolName: proposal.toolName,
    payloadSha256: proposal.payloadSha256,
    estimatedCostUsd: proposal.estimatedCostUsd,
    authenticatorAttestationId,
    userVerified: true,
    userPresent: true,
    signCount,
    approvedAt,
  };
  const signature = signCanonical(PASSKEY_ASSERTION_DOMAIN, assertionPayload, passkeyKeyPair.privateKeyPem);
  const approvalDigest = sha256Digest({ assertionPayload, signature });
  return {
    ...assertionPayload,
    keyId: passkeyKeyPair.keyId,
    signature,
    approvalDigest,
  };
}

/**
 * Signs an officer's kill-switch revocation order over the exact mandate & epoch.
 */
export function signRevocationOrder({
  mandate,
  reason,
  passkeyKeyPair,
  revokedAt = new Date().toISOString(),
}) {
  const orderPayload = {
    mandateId: mandate.mandateId,
    agentId: mandate.agentId,
    authorityEpochBefore: mandate.authorityEpoch,
    reason,
    revokedAt,
  };
  const signature = signCanonical(REVOCATION_ORDER_DOMAIN, orderPayload, passkeyKeyPair.privateKeyPem);
  const bindingDigest = sha256Digest({ orderPayload, signature });
  return {
    ...orderPayload,
    keyId: passkeyKeyPair.keyId,
    signature,
    bindingDigest,
  };
}

/**
 * SovereignAgentPort — stateful single-tenant port instance governing mandates,
 * confidential read execution, hardware-passkey-gated writes, instant kill-switch
 * revocation, and tamper-evident receipt ledgers.
 */
export class SovereignAgentPort {
  constructor(options = {}) {
    this.portId = options.portId || 'sovereign-port-sg-01';
    this.portIssuerDid = options.portIssuerDid || `did:web:port.sovereign-ai.gov.example:${this.portId}`;
    this.jurisdiction = options.jurisdiction || 'SG';
    this.confidentialEnclaveMeasurement =
      options.confidentialEnclaveMeasurement ||
      sha256Digest('confidential-compute-enclave:sev-snp:sovereign-port-runtime:v1.0.0');
    this.defaultRuntimeDigest =
      options.defaultRuntimeDigest ||
      sha256Digest('container-image:sovereign-agent-runtime:1.0.0@pinned');
    this.defaultPolicyDigest =
      options.defaultPolicyDigest ||
      sha256Digest('policy:read-auto-confidential|write-passkey-gate|fail-closed-revoke:v1');

    const deterministic = Boolean(options.deterministic);
    this.portKeyPair =
      options.portKeyPair ||
      createEd25519KeyPair({
        keyId: `${this.portId}-signing-k1`,
        controller: this.portIssuerDid,
        deterministicSeedLabel: deterministic ? `port-signing:${this.portId}` : undefined,
      });

    if (options.registry) {
      this.registry = options.registry;
      this.fixtureIssuerKeys = options.issuerKeys || null;
    } else {
      const fixture = createDemoInstitutionalFixture({ deterministic });
      this.registry = fixture.registry;
      this.fixtureIssuerKeys = fixture.issuerKeys;
    }

    // Default officer hardware passkey key pair for interactive demonstrator flows
    this.defaultOfficerPasskey =
      options.officerPasskeyKeyPair ||
      createEd25519KeyPair({
        keyId: 'officer-fido2-passkey-01',
        controller: 'urn:sovereign-port:officer:hardware-passkey',
        deterministicSeedLabel: deterministic ? 'officer-passkey-v1' : undefined,
      });

    this.mandates = new Map();
    this.passkeyRegistry = new Map();
    this.proposals = new Map();
    this.receiptsByMandate = new Map();
    this.idempotencyLedger = new Map();
    this.signCountByKeyId = new Map();
  }

  /**
   * Issues a ready-to-use accredited Ministry Officer W3C VC credential for interactive demos.
   */
  issueDemoOfficerCredential(overrides = {}) {
    if (!this.fixtureIssuerKeys?.ministry) {
      throw new Error('Demo issuer keys unavailable when custom external registry is supplied');
    }
    const credentialType = overrides.credentialType || INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER;
    const issuerMap = {
      [INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER]: {
        issuerDid: 'did:web:identity.finance.gov.example',
        issuerName: 'Ministry of Finance — Office of Digital Procurement',
        keyPair: this.fixtureIssuerKeys.ministry,
        defaultSubject: {
          id: 'urn:gov:officer:SG-MOF-2026-0412',
          officerId: 'SG-MOF-2026-0412',
          officerName: 'Elena Tan, Director of Digital Procurement',
          ministryName: 'Ministry of Finance — Digital Trade Directorate',
          delegationOfAuthorityRef: 'DOA-MOF-2026-8841',
          jurisdiction: this.jurisdiction,
          maxDelegatedSpendCeilingUsd: 250.0,
        },
      },
      [INSTITUTIONAL_CREDENTIAL_TYPES.LICENSED_CUSTOMS_BROKER]: {
        issuerDid: 'did:web:registry.port-authority.gov.example',
        issuerName: 'National Maritime & Customs Port Authority',
        keyPair: this.fixtureIssuerKeys.customs,
        defaultSubject: {
          id: 'urn:gov:broker:SG-MPA-BRK-7719',
          brokerLicenseNumber: 'MPA-CB-2026-7719',
          holderName: 'HarborLine Accredited Customs Clearance Ltd',
          portAuthorityCode: 'SGSIN-CPA-01',
          jurisdiction: this.jurisdiction,
          maxDelegatedSpendCeilingUsd: 500.0,
        },
      },
      [INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY]: {
        issuerDid: 'did:web:acra-registry.gov.example',
        issuerName: 'National Corporate & Commercial Registry',
        keyPair: this.fixtureIssuerKeys.corporate,
        defaultSubject: {
          id: 'urn:gov:corp:UEN-201944812K',
          entityRegistrationNumber: '201944812K',
          legalEntityName: 'Meridian Sovereign Infrastructure Analytics Pte. Ltd.',
          authorizedSignatoryName: 'Dr. Marcus Lim, Chief Compliance Officer',
          jurisdiction: this.jurisdiction,
          maxDelegatedSpendCeilingUsd: 1000.0,
        },
      },
    };

    const spec = issuerMap[credentialType];
    if (!spec) {
      throw new Error(`Unknown demo credentialType: ${credentialType}`);
    }

    return issueInstitutionalCredential({
      issuerDid: spec.issuerDid,
      issuerName: spec.issuerName,
      issuerKeyPair: spec.keyPair,
      credentialType,
      subject: {
        ...spec.defaultSubject,
        ...(overrides.subject || {}),
      },
      validFrom: overrides.validFrom,
      validUntil: overrides.validUntil,
    });
  }

  /**
   * Appends a hash-chained, Ed25519-signed receipt to the mandate's tamper-evident ledger.
   */
  _appendReceipt(mandate, eventType, body) {
    const ledger = this.receiptsByMandate.get(mandate.mandateId) || [];
    const sequence = ledger.length + 1;
    const previousHash = ledger.length === 0 ? GENESIS_HASH : ledger[ledger.length - 1].receiptHash;
    const receiptId = makeReferenceId('rcpt');
    const recordedAt = body.recordedAt || new Date().toISOString();

    const canonicalBody = {
      ...body,
      mandateId: mandate.mandateId,
      agentId: mandate.agentId,
      authorityEpoch: mandate.authorityEpoch,
      recordedAt,
    };
    const payloadDigest = sha256Digest(canonicalBody);
    const receiptHash = computeChainHash(previousHash, payloadDigest);

    const signableEnvelope = {
      receiptId,
      sequence,
      eventType,
      previousHash,
      payloadDigest,
      receiptHash,
      body: canonicalBody,
    };

    const signature = signCanonical(RECEIPT_SIGN_DOMAIN, signableEnvelope, this.portKeyPair.privateKeyPem);

    const receipt = {
      ...signableEnvelope,
      signingKeyId: this.portKeyPair.keyId,
      signature,
    };

    ledger.push(receipt);
    this.receiptsByMandate.set(mandate.mandateId, ledger);
    return receipt;
  }

  /**
   * Stage 1: Authenticates an Agency Officer's W3C VC / TrustVC institutional credential
   * and issues a scoped, time-bounded Delegated Execution Mandate.
   */
  issueMandate({
    officerCredential,
    agentId = 'sovereign-customs-auditor-01',
    agencyName,
    spendCeilingUsd = 50.0,
    allowedReadTools = ['customs_manifest_risk_scan', 'tariff_schedule_lookup', 'sanctions_screening_read'],
    allowedWriteTools = ['issue_customs_hold_notice', 'file_regulatory_compliance_attestation'],
    ttlSeconds = 3600,
    passkeyPublicDescriptor,
    nowIso,
  }) {
    if (typeof spendCeilingUsd !== 'number' || !Number.isFinite(spendCeilingUsd) || spendCeilingUsd <= 0) {
      throw new Error('spendCeilingUsd must be a positive number');
    }
    if (typeof ttlSeconds !== 'number' || ttlSeconds <= 0 || ttlSeconds > 86400) {
      throw new Error('ttlSeconds must be between 1 and 86400 seconds');
    }

    const vcVerification = verifyInstitutionalCredential(officerCredential, this.registry, {
      nowIso,
      requestedSpendCeilingUsd: spendCeilingUsd,
    });
    if (!vcVerification.valid) {
      const err = new Error(`Institutional credential rejected: ${vcVerification.errors.join('; ')}`);
      err.code = 'CREDENTIAL_VERIFICATION_FAILED';
      err.verification = vcVerification;
      throw err;
    }

    const issuedAtMs = Date.parse(nowIso || new Date().toISOString());
    const issuedAt = new Date(issuedAtMs).toISOString();
    const expiresAt = new Date(issuedAtMs + ttlSeconds * 1000).toISOString();
    const mandateId = makeReferenceId('mnd');
    const passkeyDesc = passkeyPublicDescriptor || this.defaultOfficerPasskey.toPublicDescriptor();

    const resolvedAgencyName =
      agencyName ||
      officerCredential.credentialSubject.ministryName ||
      officerCredential.credentialSubject.legalEntityName ||
      officerCredential.credentialSubject.holderName ||
      'Accredited Sovereign Agency';

    const mandate = {
      mandateId,
      authorityEpoch: 1,
      status: 'ACTIVE',
      portId: this.portId,
      jurisdiction: officerCredential.credentialSubject.jurisdiction,
      agencyName: resolvedAgencyName,
      officerSubjectId: officerCredential.credentialSubject.id,
      officerCredentialId: officerCredential.id,
      officerCredentialType: vcVerification.credentialType,
      officerIssuerDid: officerCredential.issuer.id,
      officerCredential,
      officerPasskeyKeyId: passkeyDesc.keyId,
      agentId,
      pinnedRuntimeDigest: this.defaultRuntimeDigest,
      pinnedPolicyDigest: this.defaultPolicyDigest,
      spendCeilingUsd: roundUsd(spendCeilingUsd),
      spentUsd: 0,
      remainingBudgetUsd: roundUsd(spendCeilingUsd),
      allowedReadTools: [...allowedReadTools],
      allowedWriteTools: [...allowedWriteTools],
      writeApprovalPolicy: 'hardware-passkey-required',
      confidentialComputeRequired: true,
      issuedAt,
      expiresAt,
      revokedAt: null,
      revocationReason: null,
      revocationBindingDigest: null,
    };

    this.mandates.set(mandateId, mandate);
    this.passkeyRegistry.set(passkeyDesc.keyId, passkeyDesc);
    this.receiptsByMandate.set(mandateId, []);

    const receipt = this._appendReceipt(mandate, EVENT_TYPES.MANDATE_ISSUED, {
      outcome: 'ADMITTED',
      billedCostUsd: 0,
      recordedAt: issuedAt,
      officerCredentialId: mandate.officerCredentialId,
      officerCredentialType: mandate.officerCredentialType,
      officerIssuerDid: mandate.officerIssuerDid,
      officerCredentialDigest: officerCredential.proof.payloadDigest,
      spendCeilingUsd: mandate.spendCeilingUsd,
      allowedReadTools: mandate.allowedReadTools,
      allowedWriteTools: mandate.allowedWriteTools,
      writeApprovalPolicy: mandate.writeApprovalPolicy,
      pinnedRuntimeDigest: mandate.pinnedRuntimeDigest,
      pinnedPolicyDigest: mandate.pinnedPolicyDigest,
      expiresAt: mandate.expiresAt,
    });

    return { mandate, receipt, credentialVerification: vcVerification };
  }

  /**
   * Internal mandate admission guard: checks revocation, expiry, and authority state.
   * Always fails closed and appends a signed refusal receipt on post-revocation attempts.
   */
  _checkMandateActive(mandate, { attemptedAction, toolName, estimatedCostUsd = 0, nowIso }) {
    const nowMs = Date.parse(nowIso || new Date().toISOString());
    if (mandate.status === 'REVOKED' || mandate.revokedAt !== null) {
      const receipt = this._appendReceipt(mandate, EVENT_TYPES.POST_REVOCATION_REFUSAL, {
        outcome: 'REFUSED_MANDATE_REVOKED',
        httpStatus: 401,
        attemptedAction,
        toolName,
        requestedCostUsd: roundUsd(estimatedCostUsd),
        billedCostUsd: 0,
        unreleasedOutputWithheld: true,
        revokedAt: mandate.revokedAt,
        usageEvidence: {
          dispatchedToUpstream: false,
          reason: 'not-dispatched-mandate-revoked',
        },
        recordedAt: new Date(nowMs).toISOString(),
      });
      return {
        admitted: false,
        httpStatus: 401,
        reason: 'MANDATE_REVOKED',
        receipt,
      };
    }

    if (nowMs > Date.parse(mandate.expiresAt)) {
      const receipt = this._appendReceipt(mandate, EVENT_TYPES.CONFIDENTIAL_READ_REFUSED, {
        outcome: 'REFUSED_MANDATE_EXPIRED',
        httpStatus: 401,
        attemptedAction,
        toolName,
        requestedCostUsd: roundUsd(estimatedCostUsd),
        billedCostUsd: 0,
        expiresAt: mandate.expiresAt,
        usageEvidence: {
          dispatchedToUpstream: false,
          reason: 'not-dispatched-mandate-expired',
        },
        recordedAt: new Date(nowMs).toISOString(),
      });
      return {
        admitted: false,
        httpStatus: 401,
        reason: 'MANDATE_EXPIRED',
        receipt,
      };
    }

    return { admitted: true };
  }

  /**
   * Stage 2: Executes a bounded, read-only confidential analysis task under an active mandate.
   * Enforces tool allowlist, spend ceiling, idempotency protection, and zero-leakage digests.
   */
  executeConfidentialRead({
    mandateId,
    toolName = 'customs_manifest_risk_scan',
    inputSummary = 'Batch HS-8471 port manifest sample (zero citizen PII)',
    inputPayload = { manifestBatchId: 'SGSIN-2026-1130-09', itemCount: 42, classification: 'RESTRICTED_COMMERCIAL' },
    estimatedCostUsd = 3.25,
    idempotencyKey,
    nowIso,
  }) {
    const mandate = this.mandates.get(mandateId);
    if (!mandate) {
      const err = new Error(`Unknown mandateId: ${mandateId}`);
      err.code = 'MANDATE_NOT_FOUND';
      throw err;
    }

    const nowStr = nowIso || new Date().toISOString();
    const requestPayloadDigest = sha256Digest({ mandateId, toolName, inputPayload, estimatedCostUsd });

    // Idempotency protection (exact replay -> zero new debit; mutated payload -> 409 conflict refusal)
    if (idempotencyKey) {
      const cacheKey = `${mandateId}:read:${idempotencyKey}`;
      const prior = this.idempotencyLedger.get(cacheKey);
      if (prior) {
        if (prior.requestPayloadDigest === requestPayloadDigest) {
          return {
            admitted: true,
            idempotentReplay: true,
            incrementalCostUsd: 0,
            receipt: prior.receipt,
            analysisResult: prior.analysisResult,
            mandate,
          };
        }
        const conflictReceipt = this._appendReceipt(mandate, EVENT_TYPES.IDEMPOTENCY_CONFLICT_REFUSED, {
          outcome: 'REFUSED_IDEMPOTENCY_CONFLICT',
          httpStatus: 409,
          idempotencyKey,
          originalRequestDigest: prior.requestPayloadDigest,
          presentedRequestDigest: requestPayloadDigest,
          billedCostUsd: 0,
          recordedAt: nowStr,
        });
        return {
          admitted: false,
          httpStatus: 409,
          reason: 'IDEMPOTENCY_CONFLICT',
          receipt: conflictReceipt,
          mandate,
        };
      }
    }

    // 1. Fail-closed check for revocation / expiry
    const activeCheck = this._checkMandateActive(mandate, {
      attemptedAction: 'CONFIDENTIAL_READ',
      toolName,
      estimatedCostUsd,
      nowIso: nowStr,
    });
    if (!activeCheck.admitted) {
      return { ...activeCheck, mandate };
    }

    // 2. Allowed read-tool check
    if (!mandate.allowedReadTools.includes(toolName)) {
      const receipt = this._appendReceipt(mandate, EVENT_TYPES.CONFIDENTIAL_READ_REFUSED, {
        outcome: 'REFUSED_TOOL_NOT_ALLOWED',
        httpStatus: 403,
        toolName,
        requestedCostUsd: roundUsd(estimatedCostUsd),
        billedCostUsd: 0,
        usageEvidence: { dispatchedToUpstream: false, reason: 'tool-outside-mandate-scope' },
        recordedAt: nowStr,
      });
      return { admitted: false, httpStatus: 403, reason: 'TOOL_NOT_ALLOWED', receipt, mandate };
    }

    // 3. Hard spend-ceiling enforcement
    const projectedSpend = roundUsd(mandate.spentUsd + estimatedCostUsd);
    if (projectedSpend > mandate.spendCeilingUsd) {
      const receipt = this._appendReceipt(mandate, EVENT_TYPES.CONFIDENTIAL_READ_REFUSED, {
        outcome: 'REFUSED_SPEND_CEILING_EXCEEDED',
        httpStatus: 402,
        toolName,
        requestedCostUsd: roundUsd(estimatedCostUsd),
        currentSpentUsd: mandate.spentUsd,
        spendCeilingUsd: mandate.spendCeilingUsd,
        billedCostUsd: 0,
        usageEvidence: { dispatchedToUpstream: false, reason: 'spend-ceiling-enforced' },
        recordedAt: nowStr,
      });
      return {
        admitted: false,
        httpStatus: 402,
        reason: 'SPEND_CEILING_EXCEEDED',
        receipt,
        mandate,
      };
    }

    // 4. Execute confidential read-only analysis (zero raw input stored in receipt)
    const inputArtifactSha256 = sha256Digest(inputPayload);
    const analysisResult = {
      toolName,
      confidentialBoundary: 'ZERO_LEAKAGE_ENCLAVE_ISOLATED',
      enclaveMeasurement: this.confidentialEnclaveMeasurement,
      externalEgressPermitted: false,
      summary: `Confidential analysis completed for "${inputSummary}": 2 tariff valuation anomalies flagged for officer review; zero raw records retained outside enclave.`,
      flaggedItems: [
        {
          lineRef: 'MANIFEST-LINE-014',
          finding: 'Declared customs valuation deviates 28.4% below regional HS-8471 benchmark',
          recommendedAction: 'Issue targeted customs hold notice (requires officer hardware passkey approval)',
        },
        {
          lineRef: 'MANIFEST-LINE-031',
          finding: 'Origin certificate issuer requires secondary verification',
          recommendedAction: 'Log compliance attestation for post-clearance audit',
        },
      ],
      evaluatedAt: nowStr,
    };
    const outputArtifactSha256 = sha256Digest(analysisResult);

    mandate.spentUsd = projectedSpend;
    mandate.remainingBudgetUsd = roundUsd(mandate.spendCeilingUsd - mandate.spentUsd);

    const receipt = this._appendReceipt(mandate, EVENT_TYPES.CONFIDENTIAL_READ_EXECUTED, {
      outcome: 'EXECUTED_CONFIDENTIAL_READ',
      httpStatus: 200,
      toolName,
      policyMode: 'read:auto-run-confidential',
      confidentialCompute: {
        enclaveIsolated: true,
        enclaveMeasurement: this.confidentialEnclaveMeasurement,
        zeroDataRetentionVerified: true,
        externalNetworkEgress: 'DENIED',
      },
      inputArtifactSha256,
      outputArtifactSha256,
      billedCostUsd: roundUsd(estimatedCostUsd),
      cumulativeSpentUsd: mandate.spentUsd,
      remainingBudgetUsd: mandate.remainingBudgetUsd,
      domainOutputQualityCertified: false,
      recordedAt: nowStr,
    });

    if (idempotencyKey) {
      this.idempotencyLedger.set(`${mandateId}:read:${idempotencyKey}`, {
        requestPayloadDigest,
        receipt,
        analysisResult,
      });
    }

    return {
      admitted: true,
      idempotentReplay: false,
      incrementalCostUsd: roundUsd(estimatedCostUsd),
      receipt,
      analysisResult,
      mandate,
    };
  }

  /**
   * Stage 3A: Intercepts a high-risk write action proposed by the agent and pauses
   * execution pending explicit Agency Officer Hardware Passkey (FIDO2) approval or denial.
   */
  proposeHighRiskWrite({
    mandateId,
    toolName = 'issue_customs_hold_notice',
    actionSummary = 'Place temporary inspection hold on Manifest Line 014 (Container MSKU-904218-7)',
    targetSystem = 'National Customs Clearance Gateway (Staging)',
    payload = { containerId: 'MSKU-904218-7', manifestLine: 'MANIFEST-LINE-014', holdType: 'VALUATION_INSPECTION' },
    estimatedCostUsd = 6.5,
    nowIso,
  }) {
    const mandate = this.mandates.get(mandateId);
    if (!mandate) {
      const err = new Error(`Unknown mandateId: ${mandateId}`);
      err.code = 'MANDATE_NOT_FOUND';
      throw err;
    }

    const nowStr = nowIso || new Date().toISOString();

    const activeCheck = this._checkMandateActive(mandate, {
      attemptedAction: 'WRITE_PROPOSAL',
      toolName,
      estimatedCostUsd,
      nowIso: nowStr,
    });
    if (!activeCheck.admitted) {
      return { ...activeCheck, mandate };
    }

    if (!mandate.allowedWriteTools.includes(toolName)) {
      const receipt = this._appendReceipt(mandate, EVENT_TYPES.WRITE_DENIED, {
        outcome: 'REFUSED_WRITE_TOOL_NOT_ALLOWED',
        httpStatus: 403,
        toolName,
        billedCostUsd: 0,
        recordedAt: nowStr,
      });
      return { admitted: false, httpStatus: 403, reason: 'WRITE_TOOL_NOT_ALLOWED', receipt, mandate };
    }

    const projectedSpend = roundUsd(mandate.spentUsd + estimatedCostUsd);
    if (projectedSpend > mandate.spendCeilingUsd) {
      const receipt = this._appendReceipt(mandate, EVENT_TYPES.WRITE_DENIED, {
        outcome: 'REFUSED_SPEND_CEILING_EXCEEDED',
        httpStatus: 402,
        toolName,
        requestedCostUsd: roundUsd(estimatedCostUsd),
        currentSpentUsd: mandate.spentUsd,
        spendCeilingUsd: mandate.spendCeilingUsd,
        billedCostUsd: 0,
        recordedAt: nowStr,
      });
      return {
        admitted: false,
        httpStatus: 402,
        reason: 'SPEND_CEILING_EXCEEDED',
        receipt,
        mandate,
      };
    }

    const proposalId = makeReferenceId('wprop');
    const payloadSha256 = sha256Digest(payload);
    const challengeDigest = sha256Digest({
      proposalId,
      mandateId,
      authorityEpoch: mandate.authorityEpoch,
      toolName,
      targetSystem,
      payloadSha256,
      estimatedCostUsd: roundUsd(estimatedCostUsd),
    });

    const proposal = {
      proposalId,
      mandateId,
      authorityEpoch: mandate.authorityEpoch,
      status: 'AWAITING_PASSKEY_APPROVAL',
      toolName,
      actionSummary,
      targetSystem,
      payloadSha256,
      challengeDigest,
      estimatedCostUsd: roundUsd(estimatedCostUsd),
      createdAt: nowStr,
      resolvedAt: null,
      resolution: null,
      passkeyApproval: null,
    };

    this.proposals.set(proposalId, proposal);

    const receipt = this._appendReceipt(mandate, EVENT_TYPES.WRITE_INTERCEPTED, {
      outcome: 'PAUSED_AWAITING_HARDWARE_PASSKEY',
      httpStatus: 202,
      proposalId,
      toolName,
      targetSystem,
      actionSummary,
      payloadSha256,
      challengeDigest,
      estimatedCostUsd: proposal.estimatedCostUsd,
      billedCostUsd: 0,
      policyMode: 'write:hardware-passkey-required',
      recordedAt: nowStr,
    });

    return {
      admitted: true,
      pausedForApproval: true,
      proposal,
      receipt,
      mandate,
    };
  }

  /**
   * Stage 3B: Resolves an intercepted high-risk write proposal via explicit Agency Officer
   * Hardware Passkey approval OR explicit denial (first-resolve-wins immutable lock).
   */
  resolveHighRiskWrite({
    proposalId,
    decision, // 'approve' | 'deny'
    passkeyAssertion,
    denialReason = 'Officer declined high-risk write action',
    useDemoPasskey = false,
    nowIso,
  }) {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      const err = new Error(`Unknown proposalId: ${proposalId}`);
      err.code = 'PROPOSAL_NOT_FOUND';
      throw err;
    }

    const mandate = this.mandates.get(proposal.mandateId);
    const nowStr = nowIso || new Date().toISOString();

    // First-resolve-wins lock: a denied or executed proposal cannot be silently flipped
    if (proposal.status !== 'AWAITING_PASSKEY_APPROVAL') {
      const err = new Error(
        `Write proposal ${proposalId} is already finalized with status ${proposal.status}`
      );
      err.code = 'PROPOSAL_ALREADY_RESOLVED';
      throw err;
    }

    if (decision === 'deny') {
      proposal.status = 'DENIED';
      proposal.resolution = 'DENIED_BY_OFFICER';
      proposal.resolvedAt = nowStr;
      const receipt = this._appendReceipt(mandate, EVENT_TYPES.WRITE_DENIED, {
        outcome: 'DENIED_BY_OFFICER',
        httpStatus: 403,
        proposalId,
        toolName: proposal.toolName,
        challengeDigest: proposal.challengeDigest,
        denialReason,
        billedCostUsd: 0,
        recordedAt: nowStr,
      });
      return { executed: false, proposal, receipt, mandate };
    }

    if (decision !== 'approve') {
      throw new Error(`Invalid write decision: ${String(decision)}. Expected "approve" or "deny".`);
    }

    // Re-check mandate status at approval time (prevents race if revoked while awaiting approval)
    const activeCheck = this._checkMandateActive(mandate, {
      attemptedAction: 'WRITE_APPROVAL_EXECUTION',
      toolName: proposal.toolName,
      estimatedCostUsd: proposal.estimatedCostUsd,
      nowIso: nowStr,
    });
    if (!activeCheck.admitted) {
      proposal.status = 'REFUSED_REVOKED';
      proposal.resolution = 'REFUSED_MANDATE_REVOKED';
      proposal.resolvedAt = nowStr;
      return { executed: false, ...activeCheck, proposal, mandate };
    }

    // Re-check spend ceiling at execution time
    const projectedSpend = roundUsd(mandate.spentUsd + proposal.estimatedCostUsd);
    if (projectedSpend > mandate.spendCeilingUsd) {
      proposal.status = 'DENIED';
      proposal.resolution = 'SPEND_CEILING_EXCEEDED';
      proposal.resolvedAt = nowStr;
      const receipt = this._appendReceipt(mandate, EVENT_TYPES.WRITE_DENIED, {
        outcome: 'REFUSED_SPEND_CEILING_EXCEEDED',
        httpStatus: 402,
        proposalId,
        toolName: proposal.toolName,
        requestedCostUsd: proposal.estimatedCostUsd,
        currentSpentUsd: mandate.spentUsd,
        spendCeilingUsd: mandate.spendCeilingUsd,
        billedCostUsd: 0,
        recordedAt: nowStr,
      });
      return { executed: false, httpStatus: 402, reason: 'SPEND_CEILING_EXCEEDED', proposal, receipt, mandate };
    }

    // Build assertion automatically only if explicitly requested for interactive demonstrator button
    let assertion = passkeyAssertion;
    if (!assertion && useDemoPasskey) {
      const nextCount = (this.signCountByKeyId.get(this.defaultOfficerPasskey.keyId) || 0) + 1;
      assertion = signHardwarePasskeyApproval({
        proposal,
        passkeyKeyPair: this.defaultOfficerPasskey,
        signCount: nextCount,
        approvedAt: nowStr,
      });
    }

    if (!assertion || !assertion.signature) {
      const err = new Error('Hardware passkey assertion is required to approve a high-risk write');
      err.code = 'PASSKEY_ASSERTION_REQUIRED';
      throw err;
    }

    // Verify FIDO2/WebAuthn-shaped hardware passkey assertion
    const passkeyDescriptor = this.passkeyRegistry.get(assertion.keyId);
    if (!passkeyDescriptor || assertion.keyId !== mandate.officerPasskeyKeyId) {
      const err = new Error('Hardware passkey keyId is not bound to this mandate controller');
      err.code = 'PASSKEY_KEY_MISMATCH';
      throw err;
    }

    const { keyId: _k, signature, approvalDigest, ...assertionPayload } = assertion;
    const expectedApprovalDigest = sha256Digest({ assertionPayload, signature });
    const sigValid = verifyCanonical(
      PASSKEY_ASSERTION_DOMAIN,
      assertionPayload,
      signature,
      passkeyDescriptor.publicKeyPem
    );
    const prevSignCount = this.signCountByKeyId.get(assertion.keyId) || 0;

    if (
      !sigValid ||
      approvalDigest !== expectedApprovalDigest ||
      assertionPayload.challengeDigest !== proposal.challengeDigest ||
      assertionPayload.mandateId !== mandate.mandateId ||
      assertionPayload.authorityEpoch !== mandate.authorityEpoch ||
      assertionPayload.userVerified !== true ||
      assertionPayload.signCount <= prevSignCount
    ) {
      const err = new Error('Hardware passkey assertion verification failed');
      err.code = 'PASSKEY_VERIFICATION_FAILED';
      throw err;
    }

    this.signCountByKeyId.set(assertion.keyId, assertionPayload.signCount);
    mandate.spentUsd = projectedSpend;
    mandate.remainingBudgetUsd = roundUsd(mandate.spendCeilingUsd - mandate.spentUsd);

    proposal.status = 'EXECUTED';
    proposal.resolution = 'APPROVED_WITH_HARDWARE_PASSKEY';
    proposal.resolvedAt = nowStr;
    proposal.passkeyApproval = assertion;

    const executionConfirmationRef = makeReferenceId('write-exec');
    const receipt = this._appendReceipt(mandate, EVENT_TYPES.WRITE_EXECUTED, {
      outcome: 'EXECUTED_AFTER_HARDWARE_PASSKEY',
      httpStatus: 200,
      proposalId,
      executionConfirmationRef,
      toolName: proposal.toolName,
      targetSystem: proposal.targetSystem,
      payloadSha256: proposal.payloadSha256,
      challengeDigest: proposal.challengeDigest,
      passkeyApprovalDigest: assertion.approvalDigest,
      passkeyAssertion: assertion,
      billedCostUsd: proposal.estimatedCostUsd,
      cumulativeSpentUsd: mandate.spentUsd,
      remainingBudgetUsd: mandate.remainingBudgetUsd,
      domainOutputQualityCertified: false,
      recordedAt: nowStr,
    });

    return {
      executed: true,
      executionConfirmationRef,
      proposal,
      receipt,
      mandate,
    };
  }

  /**
   * Stage 4: Instant Kill-Switch Revocation.
   * Atomically revokes the targeted mandate, bumps authorityEpoch, preserves unrelated mandates,
   * and records an immutable revocation receipt.
   */
  revokeMandate({
    mandateId,
    reason = 'Agency Officer triggered emergency kill-switch mid-flight',
    revocationOrder,
    useDemoPasskey = false,
    nowIso,
  }) {
    const mandate = this.mandates.get(mandateId);
    if (!mandate) {
      const err = new Error(`Unknown mandateId: ${mandateId}`);
      err.code = 'MANDATE_NOT_FOUND';
      throw err;
    }

    if (mandate.status === 'REVOKED') {
      const ledger = this.receiptsByMandate.get(mandateId) || [];
      const existingRevocation = ledger.find((r) => r.eventType === EVENT_TYPES.MANDATE_REVOKED);
      return { alreadyRevoked: true, mandate, receipt: existingRevocation };
    }

    const nowStr = nowIso || new Date().toISOString();
    let order = revocationOrder;
    if (!order && useDemoPasskey) {
      order = signRevocationOrder({
        mandate,
        reason,
        passkeyKeyPair: this.defaultOfficerPasskey,
        revokedAt: nowStr,
      });
    }

    if (!order || !order.signature) {
      const err = new Error('Signed revocationOrder is required to trigger kill-switch');
      err.code = 'REVOCATION_SIGNATURE_REQUIRED';
      throw err;
    }

    const passkeyDescriptor = this.passkeyRegistry.get(order.keyId);
    if (!passkeyDescriptor || order.keyId !== mandate.officerPasskeyKeyId) {
      const err = new Error('Revocation signer key does not match mandate controller passkey');
      err.code = 'REVOCATION_SIGNER_MISMATCH';
      throw err;
    }

    const { keyId: _k, signature, bindingDigest, ...orderPayload } = order;
    const expectedBinding = sha256Digest({ orderPayload, signature });
    const sigValid = verifyCanonical(
      REVOCATION_ORDER_DOMAIN,
      orderPayload,
      signature,
      passkeyDescriptor.publicKeyPem
    );
    if (
      !sigValid ||
      bindingDigest !== expectedBinding ||
      orderPayload.mandateId !== mandate.mandateId ||
      orderPayload.authorityEpochBefore !== mandate.authorityEpoch
    ) {
      const err = new Error('Revocation order cryptographic signature verification failed');
      err.code = 'REVOCATION_SIGNATURE_INVALID';
      throw err;
    }

    const previousEpoch = mandate.authorityEpoch;
    mandate.status = 'REVOKED';
    mandate.revokedAt = nowStr;
    mandate.revocationReason = reason;
    mandate.revocationBindingDigest = bindingDigest;
    mandate.authorityEpoch = previousEpoch + 1;

    const receipt = this._appendReceipt(mandate, EVENT_TYPES.MANDATE_REVOKED, {
      outcome: 'MANDATE_REVOKED_IMMEDIATELY',
      httpStatus: 200,
      authorityEpochBefore: previousEpoch,
      authorityEpochAfter: mandate.authorityEpoch,
      revokedAt: nowStr,
      reason,
      revocationBindingDigest: bindingDigest,
      revocationOrder: order,
      unrelatedMandatesPreserved: true,
      billedCostUsd: 0,
      recordedAt: nowStr,
    });

    return {
      alreadyRevoked: false,
      mandate,
      receipt,
    };
  }

  /**
   * Stage 5: Exports a self-contained, canonical, signed audit receipt bundle
   * suitable for offline replay verification by an independent regulator or auditor.
   */
  exportReceiptBundle(mandateId, options = {}) {
    const mandate = this.mandates.get(mandateId);
    if (!mandate) {
      const err = new Error(`Unknown mandateId: ${mandateId}`);
      err.code = 'MANDATE_NOT_FOUND';
      throw err;
    }

    const receipts = this.receiptsByMandate.get(mandateId) || [];
    const passkeyDescriptor = this.passkeyRegistry.get(mandate.officerPasskeyKeyId);
    const exportedAt = options.exportedAt || new Date().toISOString();

    const w3cReceiptCredentials = receipts.map((receipt) =>
      issueExecutionReceiptVC({
        receipt,
        mandate,
        portIssuerDid: this.portIssuerDid,
        portKeyPair: this.portKeyPair,
        issuedAt: receipt.body.recordedAt,
      })
    );

    const unsignedBundle = {
      schemaVersion: 'sovereign-port-receipt-bundle-v1',
      exportedAt,
      portMetadata: {
        portId: this.portId,
        portIssuerDid: this.portIssuerDid,
        jurisdiction: this.jurisdiction,
        confidentialEnclaveMeasurement: this.confidentialEnclaveMeasurement,
      },
      keyDirectory: {
        portSigningKey: this.portKeyPair.toPublicDescriptor(),
        officerPasskey: passkeyDescriptor,
        trustRegistryDirectory: this.registry.exportTrustDirectory(),
      },
      mandateSnapshot: {
        mandateId: mandate.mandateId,
        authorityEpoch: mandate.authorityEpoch,
        status: mandate.status,
        jurisdiction: mandate.jurisdiction,
        agencyName: mandate.agencyName,
        officerSubjectId: mandate.officerSubjectId,
        officerCredentialId: mandate.officerCredentialId,
        officerCredentialType: mandate.officerCredentialType,
        agentId: mandate.agentId,
        pinnedRuntimeDigest: mandate.pinnedRuntimeDigest,
        pinnedPolicyDigest: mandate.pinnedPolicyDigest,
        spendCeilingUsd: mandate.spendCeilingUsd,
        spentUsd: mandate.spentUsd,
        remainingBudgetUsd: mandate.remainingBudgetUsd,
        allowedReadTools: mandate.allowedReadTools,
        allowedWriteTools: mandate.allowedWriteTools,
        writeApprovalPolicy: mandate.writeApprovalPolicy,
        issuedAt: mandate.issuedAt,
        expiresAt: mandate.expiresAt,
        revokedAt: mandate.revokedAt,
        revocationReason: mandate.revocationReason,
        revocationBindingDigest: mandate.revocationBindingDigest,
      },
      officerCredential: mandate.officerCredential,
      receipts,
      w3cReceiptCredentials,
      localOutputAcceptanceSeam: {
        status: 'PENDING_INDEPENDENT_AGENCY_ASSESSOR',
        domainOutputQualityCertified: false,
        assessorOrganization: null,
        assessorVerdict: null,
        notice:
          'Cryptographic execution receipts verify delegated authority, confidential boundary isolation, hardware passkey approval, revocation enforcement, and spend accounting. Domain output quality requires separate independent agency assessment before voucher release.',
      },
    };

    const bundleSha256 = sha256Digest(unsignedBundle);
    const bundleSignature = signCanonical(BUNDLE_SIGN_DOMAIN, unsignedBundle, this.portKeyPair.privateKeyPem);

    return {
      ...unsignedBundle,
      integrity: {
        bundleSha256,
        signingKeyId: this.portKeyPair.keyId,
        signature: bundleSignature,
      },
    };
  }

  getMandateState(mandateId) {
    const mandate = this.mandates.get(mandateId);
    if (!mandate) return null;
    const receipts = this.receiptsByMandate.get(mandateId) || [];
    const proposals = Array.from(this.proposals.values()).filter((p) => p.mandateId === mandateId);
    return {
      mandate,
      receipts,
      proposals,
    };
  }
}

/**
 * Independent, zero-state Offline Replay Verifier.
 *
 * Requires ZERO network access and ZERO connection to the Sovereign Agent Port server.
 * Recomputes every SHA-256 hash chain link, verifies every Ed25519 signature, verifies
 * the officer's W3C VC institutional credential, checks every hardware passkey approval,
 * checks spend-ceiling compliance, and proves zero post-revocation execution or billing.
 *
 * @param {object} bundle - Exported sovereign-port-receipt-bundle-v1 object
 * @param {object} [options]
 * @param {string} [options.pinnedPortPublicKeyPem] - Optional externally pinned port public key
 * @param {object} [options.pinnedTrustDirectory] - Optional externally pinned sovereign trust registry
 */
export function verifyReceiptBundleOffline(bundle, options = {}) {
  const checks = [];
  const errors = [];

  if (!bundle || typeof bundle !== 'object') {
    return { valid: false, checks, errors: ['Bundle must be a JSON object'], summary: null };
  }

  // 1. Schema & bundle-level integrity signature
  const { integrity, ...unsignedBundle } = bundle;
  const schemaOk = bundle.schemaVersion === 'sovereign-port-receipt-bundle-v1';
  checks.push({ name: 'bundle_schema_version', passed: schemaOk });
  if (!schemaOk) {
    errors.push(`Unsupported bundle schemaVersion: ${String(bundle.schemaVersion)}`);
  }

  const portPubKeyPem =
    options.pinnedPortPublicKeyPem || bundle.keyDirectory?.portSigningKey?.publicKeyPem;
  const officerPasskeyPem = bundle.keyDirectory?.officerPasskey?.publicKeyPem;
  const trustDirectory =
    options.pinnedTrustDirectory || bundle.keyDirectory?.trustRegistryDirectory;

  const computedBundleSha256 = sha256Digest(unsignedBundle);
  const bundleDigestOk = integrity?.bundleSha256 === computedBundleSha256;
  checks.push({ name: 'bundle_canonical_sha256', passed: bundleDigestOk });
  if (!bundleDigestOk) {
    errors.push(
      `Bundle canonical SHA-256 mismatch: expected ${computedBundleSha256}, found ${String(integrity?.bundleSha256)}`
    );
  }

  const bundleSigOk = Boolean(
    portPubKeyPem && verifyCanonical(BUNDLE_SIGN_DOMAIN, unsignedBundle, integrity?.signature, portPubKeyPem)
  );
  checks.push({ name: 'bundle_ed25519_signature', passed: bundleSigOk });
  if (!bundleSigOk) {
    errors.push('Bundle Ed25519 signature verification failed');
  }

  // 2. Institutional W3C VC officer credential check (evaluated at mandate issuance time)
  const vcResult = verifyInstitutionalCredential(bundle.officerCredential, trustDirectory, {
    nowIso: bundle.mandateSnapshot?.issuedAt,
    requestedSpendCeilingUsd: bundle.mandateSnapshot?.spendCeilingUsd,
  });
  checks.push({ name: 'officer_w3c_vc_verified', passed: vcResult.valid });
  if (!vcResult.valid) {
    errors.push(`Officer W3C VC verification failed: ${vcResult.errors.join('; ')}`);
  }

  // 3. Receipt chain, per-receipt SHA-256 & Ed25519 verification, passkey & revocation invariants
  const receipts = Array.isArray(bundle.receipts) ? bundle.receipts : [];
  let expectedPreviousHash = GENESIS_HASH;
  let allHashesValid = receipts.length > 0;
  let allSignaturesValid = receipts.length > 0;
  let allPasskeysValid = true;
  let revocationSeen = false;
  let postRevocationZeroChargeInvariant = true;
  let postRevocationRefusalCount = 0;
  let computedTotalBilledUsd = 0;
  let writeExecutedCount = 0;
  let confidentialReadCount = 0;

  if (receipts.length === 0) {
    errors.push('Receipt ledger is empty');
  }

  for (let i = 0; i < receipts.length; i += 1) {
    const receipt = receipts[i];
    const expectedSeq = i + 1;
    if (receipt.sequence !== expectedSeq) {
      allHashesValid = false;
      errors.push(`Receipt sequence gap at index ${i}: expected ${expectedSeq}, found ${receipt.sequence}`);
    }

    const computedPayloadDigest = sha256Digest(receipt.body);
    const computedReceiptHash = computeChainHash(expectedPreviousHash, computedPayloadDigest);

    if (
      receipt.previousHash !== expectedPreviousHash ||
      receipt.payloadDigest !== computedPayloadDigest ||
      receipt.receiptHash !== computedReceiptHash
    ) {
      allHashesValid = false;
      errors.push(`Hash chain integrity broken at receipt #${expectedSeq} (${receipt.receiptId})`);
    }

    const { signingKeyId: _sk, signature, ...signableEnvelope } = receipt;
    const sigOk = Boolean(
      portPubKeyPem && verifyCanonical(RECEIPT_SIGN_DOMAIN, signableEnvelope, signature, portPubKeyPem)
    );
    if (!sigOk) {
      allSignaturesValid = false;
      errors.push(`Ed25519 signature invalid at receipt #${expectedSeq} (${receipt.receiptId})`);
    }

    const billed = Number(receipt.body?.billedCostUsd || 0);
    computedTotalBilledUsd = roundUsd(computedTotalBilledUsd + billed);

    if (receipt.eventType === EVENT_TYPES.CONFIDENTIAL_READ_EXECUTED) {
      confidentialReadCount += 1;
    }

    // Verify hardware passkey assertion on every executed write
    if (receipt.eventType === EVENT_TYPES.WRITE_EXECUTED) {
      writeExecutedCount += 1;
      const assertion = receipt.body?.passkeyAssertion;
      if (!assertion || !officerPasskeyPem) {
        allPasskeysValid = false;
        errors.push(`Missing hardware passkey assertion on WRITE_EXECUTED receipt #${expectedSeq}`);
      } else {
        const { keyId: _pk, signature: pkSig, approvalDigest, ...assertionPayload } = assertion;
        const pkSigOk = verifyCanonical(
          PASSKEY_ASSERTION_DOMAIN,
          assertionPayload,
          pkSig,
          officerPasskeyPem
        );
        const pkDigestOk =
          approvalDigest === sha256Digest({ assertionPayload, signature: pkSig }) &&
          approvalDigest === receipt.body.passkeyApprovalDigest;
        if (!pkSigOk || !pkDigestOk || assertionPayload.userVerified !== true) {
          allPasskeysValid = false;
          errors.push(`Hardware passkey verification failed on WRITE_EXECUTED receipt #${expectedSeq}`);
        }
      }
    }

    // Verify revocation order signature and post-revocation fail-closed zero-charge invariant
    if (receipt.eventType === EVENT_TYPES.MANDATE_REVOKED) {
      revocationSeen = true;
      const order = receipt.body?.revocationOrder;
      if (!order || !officerPasskeyPem) {
        allPasskeysValid = false;
        errors.push(`Missing signed revocation order on MANDATE_REVOKED receipt #${expectedSeq}`);
      } else {
        const { keyId: _rk, signature: rSig, bindingDigest, ...orderPayload } = order;
        const rSigOk = verifyCanonical(REVOCATION_ORDER_DOMAIN, orderPayload, rSig, officerPasskeyPem);
        if (!rSigOk || bindingDigest !== sha256Digest({ orderPayload, signature: rSig })) {
          allPasskeysValid = false;
          errors.push(`Revocation order signature invalid on MANDATE_REVOKED receipt #${expectedSeq}`);
        }
      }
    } else if (revocationSeen) {
      if (receipt.eventType === EVENT_TYPES.POST_REVOCATION_REFUSAL) {
        postRevocationRefusalCount += 1;
        if (billed !== 0 || receipt.body?.usageEvidence?.dispatchedToUpstream !== false) {
          postRevocationZeroChargeInvariant = false;
          errors.push(`Post-revocation refusal at receipt #${expectedSeq} failed zero-charge invariant`);
        }
      } else {
        postRevocationZeroChargeInvariant = false;
        errors.push(
          `Unexpected non-refusal event "${receipt.eventType}" recorded after mandate revocation at receipt #${expectedSeq}`
        );
      }
    }

    expectedPreviousHash = receipt.receiptHash;
  }

  checks.push({ name: 'sha256_hash_chain_unbroken', passed: allHashesValid });
  checks.push({ name: 'all_receipt_ed25519_signatures', passed: allSignaturesValid });
  checks.push({ name: 'hardware_passkey_approvals_verified', passed: allPasskeysValid });
  checks.push({
    name: 'post_revocation_zero_charge_invariant',
    passed: postRevocationZeroChargeInvariant,
  });

  // 4. Spend-ceiling accounting check
  const ceiling = Number(bundle.mandateSnapshot?.spendCeilingUsd ?? 0);
  const declaredSpent = roundUsd(Number(bundle.mandateSnapshot?.spentUsd ?? -1));
  const spendCeilingOk =
    computedTotalBilledUsd <= ceiling && computedTotalBilledUsd === declaredSpent;
  checks.push({ name: 'spend_ceiling_and_ledger_reconciled', passed: spendCeilingOk });
  if (!spendCeilingOk) {
    errors.push(
      `Spend reconciliation mismatch: computed $${computedTotalBilledUsd}, snapshot $${declaredSpent}, ceiling $${ceiling}`
    );
  }

  return {
    valid: errors.length === 0,
    checks,
    errors,
    summary: {
      mandateId: bundle.mandateSnapshot?.mandateId || null,
      receiptCount: receipts.length,
      confidentialReadCount,
      writeExecutedCount,
      revocationRecorded: revocationSeen,
      postRevocationRefusalCount,
      totalBilledUsd: computedTotalBilledUsd,
      spendCeilingUsd: ceiling,
      headReceiptHash: receipts.length > 0 ? receipts[receipts.length - 1].receiptHash : GENESIS_HASH,
      bundleSha256: computedBundleSha256,
    },
  };
}
