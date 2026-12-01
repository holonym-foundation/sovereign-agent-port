/**
 * Sovereign Agent Port — Programmable TAP Customs & Tariff Broker
 *
 * Implements a Policy-as-Code jurisdictional AI border authority for Ministries of
 * Finance, Trade, and Digital Economy:
 *   - Jurisdictional policy schedules (e.g. BARBADOS-PORT-01, SINGAPORE-PORT-01)
 *   - Cargo / action classification (advisory import, commercial data export, API
 *     service export, restricted citizen PII export, dual-use model weights)
 *   - Institutional trust tiers (T0 Unverified through T3 Accredited Sovereign)
 *     bound to TrustVC / W3C Verifiable Credentials
 *   - Bounded 1:K active agent slot caps & per-epoch rate-limit enforcement per sponsor
 *   - Exact BigInt minor-unit (cents) statutory tariff, VAT/GST, and port inspection
 *     fee engine guaranteeing:
 *       grossCents === exporterNetCents + treasuryTaxCents + portFeeCents
 *   - Conditional dual-sign inspection (IMDA AI Verify safety score >= threshold AND
 *     Customs Officer FIDO2 hardware passkey HITL countersignature)
 *   - Fail-closed quarantine & border refusal with signed, hash-chained W3C Verifiable
 *     Credential receipts (CustomsClearanceReceipt / BorderQuarantineRefusalReceipt)
 *   - Zero-network offline verification of receipts and customs audit bundles
 *
 * Zero external runtime dependencies (Node.js 24 built-in `node:crypto` only).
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
  W3C_VC_CONTEXTS,
  createDemoInstitutionalFixture,
  issueInstitutionalCredential,
  verifyInstitutionalCredential,
} from '../connectors/trustvc-w3c/index.mjs';

export const CUSTOMS_CLEARANCE_VC_TYPE = 'CustomsClearanceReceipt';
export const BORDER_QUARANTINE_VC_TYPE = 'BorderQuarantineRefusalReceipt';

const CUSTOMS_VC_CONTEXT = 'https://sovereign-port.example/contexts/customs-tariff-receipt-v1.json';
const CUSTOMS_RECEIPT_VC_DOMAIN = 'sovereign-agent-port:customs-broker:receipt-vc:v1';
const OFFICER_COUNTERSIGN_DOMAIN = 'sovereign-agent-port:customs-broker:officer-hitl-passkey:v1';
const CUSTOMS_BUNDLE_DOMAIN = 'sovereign-agent-port:customs-broker:audit-bundle:v1';

export const CARGO_ACTION_CLASSES = Object.freeze({
  AGENT_IMPORT_ADVISORY: 'AGENT_IMPORT_ADVISORY',
  DATA_EXPORT_COMMERCIAL: 'DATA_EXPORT_COMMERCIAL',
  API_SERVICE_EXPORT: 'API_SERVICE_EXPORT',
  DATA_EXPORT_CITIZEN_PII: 'DATA_EXPORT_CITIZEN_PII',
  DUAL_USE_MODEL_WEIGHTS: 'DUAL_USE_MODEL_WEIGHTS',
});

export const TRUST_TIERS = Object.freeze({
  T0: 'T0',
  T1: 'T1',
  T2: 'T2',
  T3: 'T3',
});

export const TRUST_TIER_METADATA = Object.freeze({
  T0: {
    code: 'T0',
    label: 'Unverified',
    rank: 0,
    description: 'Unaccredited foreign or anonymous agent with no verified institutional sponsor.',
  },
  T1: {
    code: 'T1',
    label: 'Verified Individual Sponsor',
    rank: 1,
    description: 'Natural person or sole practitioner verified under national digital identity rules.',
  },
  T2: {
    code: 'T2',
    label: 'Licensed Commercial Entity',
    rank: 2,
    description: 'Accredited corporate entity or licensed customs broker holding a verified TrustVC / W3C VC.',
  },
  T3: {
    code: 'T3',
    label: 'Accredited Sovereign / Institutional',
    rank: 3,
    description: 'Sovereign ministry, central bank, or statutory authority holding a MinistryOfficerCredential.',
  },
});

export const REFUSAL_REASONS = Object.freeze({
  UNKNOWN_POLICY_PROFILE: 'UNKNOWN_POLICY_PROFILE',
  UNKNOWN_ACTION_CLASS: 'UNKNOWN_ACTION_CLASS',
  UNVERIFIED_TRUST_TIER_T0: 'UNVERIFIED_TRUST_TIER_T0',
  INVALID_SPONSOR_CREDENTIAL: 'INVALID_SPONSOR_CREDENTIAL',
  SPONSOR_KYA_REVOKED: 'SPONSOR_KYA_REVOKED',
  SANCTIONED_JURISDICTION: 'SANCTIONED_JURISDICTION',
  CITIZEN_PII_EXPORT_PROHIBITED: 'CITIZEN_PII_EXPORT_PROHIBITED',
  INSUFFICIENT_TRUST_TIER: 'INSUFFICIENT_TRUST_TIER',
  SPONSOR_SLOT_CAP_EXCEEDED: 'SPONSOR_SLOT_CAP_EXCEEDED',
  EPOCH_RATE_LIMIT_EXCEEDED: 'EPOCH_RATE_LIMIT_EXCEEDED',
  IMDA_SAFETY_THRESHOLD_NOT_MET: 'IMDA_SAFETY_THRESHOLD_NOT_MET',
  DUAL_SIGN_HITL_PASSKEY_REQUIRED: 'DUAL_SIGN_HITL_PASSKEY_REQUIRED',
  INVALID_OFFICER_PASSKEY_COUNTERSIGNATURE: 'INVALID_OFFICER_PASSKEY_COUNTERSIGNATURE',
  INVALID_DECLARED_VALUE: 'INVALID_DECLARED_VALUE',
  DECLARED_VALUE_INSUFFICIENT_FOR_LEVY: 'DECLARED_VALUE_INSUFFICIENT_FOR_LEVY',
});

/**
 * Default Policy-as-Code jurisdictional customs & tariff schedules.
 * All monetary thresholds and fee amounts are expressed in exact integer minor units (cents).
 */
export const DEFAULT_JURISDICTION_POLICIES = Object.freeze({
  'BARBADOS-PORT-01': Object.freeze({
    policyId: 'BARBADOS-PORT-01',
    jurisdictionCode: 'BB',
    jurisdictionName: 'Barbados — Ministry of Finance, Economic Affairs & Digital Trade',
    portAuthorityName: 'Barbados Cyber Port Authority (BCPA)',
    currency: 'USD',
    treasurySettlementAccount: 'BB-TREASURY-DIGITAL-CUSTOMS-001',
    portAuthorityFeeAccount: 'BB-PORT-INSPECTION-FUND-001',
    sanctionedJurisdictions: Object.freeze(['KP', 'IR', 'SY', 'XX-EMBARGO']),
    minImdaSafetyScore: 80,
    highValueDualSignThresholdCents: '5000000', // $50,000.00
    slotLimitsByTier: Object.freeze({ T0: 0, T1: 2, T2: 5, T3: 20 }),
    rateLimitsByTier: Object.freeze({ T0: 0, T1: 10, T2: 50, T3: 250 }),
    actionSchedules: Object.freeze({
      AGENT_IMPORT_ADVISORY: Object.freeze({
        label: 'Foreign Advisory Agent Import',
        allowedTrustTiers: Object.freeze(['T1', 'T2', 'T3']),
        exportTariffBps: 0,
        vatBps: 0,
        portInspectionFeeBps: 0,
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: false,
        requiresStatutoryExemption: false,
        grantedCapabilityScope: Object.freeze([
          'advisory:read-only',
          'enclave:confidential-isolated',
          'egress:denied',
        ]),
      }),
      DATA_EXPORT_COMMERCIAL: Object.freeze({
        label: 'Cross-Border Commercial Dataset Export',
        allowedTrustTiers: Object.freeze(['T2', 'T3']),
        exportTariffBps: 250, // 2.50% Digital Export Tariff
        vatBps: 0, // Zero-rated cross-border export
        portInspectionFeeBps: 100, // 1.00% Port Inspection Fee
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: false,
        requiresStatutoryExemption: false,
        grantedCapabilityScope: Object.freeze([
          'export:commercial-dataset',
          'settlement:automated-treasury-split',
          'receipt:w3c-vc-clearance',
        ]),
      }),
      API_SERVICE_EXPORT: Object.freeze({
        label: 'Cross-Border AI API Service Export',
        allowedTrustTiers: Object.freeze(['T1', 'T2', 'T3']),
        exportTariffBps: 150, // 1.50% Digital Services Levy
        vatBps: 1750, // 17.50% Standard VAT where applicable
        portInspectionFeeBps: 50, // 0.50% Port Inspection Fee
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: false,
        requiresStatutoryExemption: false,
        grantedCapabilityScope: Object.freeze([
          'export:metered-api-service',
          'settlement:automated-treasury-split',
        ]),
      }),
      DATA_EXPORT_CITIZEN_PII: Object.freeze({
        label: 'Restricted Citizen PII Export',
        allowedTrustTiers: Object.freeze(['T3']),
        exportTariffBps: 0,
        vatBps: 0,
        portInspectionFeeBps: 0,
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: true,
        requiresStatutoryExemption: true,
        grantedCapabilityScope: Object.freeze([
          'export:statutory-exempt-treaty-transfer',
        ]),
      }),
      DUAL_USE_MODEL_WEIGHTS: Object.freeze({
        label: 'Dual-Use Foundation Model Weights Export',
        allowedTrustTiers: Object.freeze(['T2', 'T3']),
        exportTariffBps: 500, // 5.00% Strategic Export Tariff
        vatBps: 0,
        portInspectionFeeBps: 150, // 1.50% Strategic Inspection Fee
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: true,
        requiresStatutoryExemption: false,
        grantedCapabilityScope: Object.freeze([
          'export:dual-use-model-weights',
          'inspection:imda-plus-officer-passkey-dual-sign',
        ]),
      }),
    }),
  }),

  'SINGAPORE-PORT-01': Object.freeze({
    policyId: 'SINGAPORE-PORT-01',
    jurisdictionCode: 'SG',
    jurisdictionName: 'Singapore — Ministry of Trade & Industry / IMDA Digital Trade Port',
    portAuthorityName: 'Singapore Cyber Port Authority (SCPA)',
    currency: 'SGD',
    treasurySettlementAccount: 'SG-MOF-CONSOLIDATED-FUND-001',
    portAuthorityFeeAccount: 'SG-CUSTOMS-INSPECTION-001',
    sanctionedJurisdictions: Object.freeze(['KP', 'IR', 'SY', 'XX-EMBARGO']),
    minImdaSafetyScore: 85,
    highValueDualSignThresholdCents: '2500000', // S$25,000.00
    slotLimitsByTier: Object.freeze({ T0: 0, T1: 2, T2: 6, T3: 25 }),
    rateLimitsByTier: Object.freeze({ T0: 0, T1: 12, T2: 60, T3: 300 }),
    actionSchedules: Object.freeze({
      AGENT_IMPORT_ADVISORY: Object.freeze({
        label: 'Foreign Advisory Agent Import',
        allowedTrustTiers: Object.freeze(['T1', 'T2', 'T3']),
        exportTariffBps: 0,
        vatBps: 0,
        portInspectionFeeBps: 0,
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: false,
        requiresStatutoryExemption: false,
        grantedCapabilityScope: Object.freeze([
          'advisory:read-only',
          'enclave:confidential-isolated',
          'egress:denied',
        ]),
      }),
      DATA_EXPORT_COMMERCIAL: Object.freeze({
        label: 'Cross-Border Commercial Dataset Export',
        allowedTrustTiers: Object.freeze(['T2', 'T3']),
        exportTariffBps: 200, // 2.00% Digital Export Tariff
        vatBps: 0, // Zero-rated international data export
        portInspectionFeeBps: 75, // 0.75% Port Inspection Fee
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: false,
        requiresStatutoryExemption: false,
        grantedCapabilityScope: Object.freeze([
          'export:commercial-dataset',
          'settlement:automated-treasury-split',
          'receipt:w3c-vc-clearance',
        ]),
      }),
      API_SERVICE_EXPORT: Object.freeze({
        label: 'Cross-Border AI API Service Export',
        allowedTrustTiers: Object.freeze(['T1', 'T2', 'T3']),
        exportTariffBps: 100, // 1.00% Digital Services Levy
        vatBps: 900, // 9.00% Singapore GST
        portInspectionFeeBps: 50, // 0.50% Port Inspection Fee
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: false,
        requiresStatutoryExemption: false,
        grantedCapabilityScope: Object.freeze([
          'export:metered-api-service',
          'settlement:automated-treasury-split',
        ]),
      }),
      DATA_EXPORT_CITIZEN_PII: Object.freeze({
        label: 'Restricted Citizen PII Export',
        allowedTrustTiers: Object.freeze(['T3']),
        exportTariffBps: 0,
        vatBps: 0,
        portInspectionFeeBps: 0,
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: true,
        requiresStatutoryExemption: true,
        grantedCapabilityScope: Object.freeze([
          'export:statutory-exempt-treaty-transfer',
        ]),
      }),
      DUAL_USE_MODEL_WEIGHTS: Object.freeze({
        label: 'Dual-Use Foundation Model Weights Export',
        allowedTrustTiers: Object.freeze(['T2', 'T3']),
        exportTariffBps: 400, // 4.00% Strategic Export Tariff
        vatBps: 0,
        portInspectionFeeBps: 125, // 1.25% Strategic Inspection Fee
        portInspectionFeeFlatCents: '0',
        requiresImdaSafetyPass: true,
        alwaysDualSign: true,
        requiresStatutoryExemption: false,
        grantedCapabilityScope: Object.freeze([
          'export:dual-use-model-weights',
          'inspection:imda-plus-officer-passkey-dual-sign',
        ]),
      }),
    }),
  }),
});

/**
 * Parses an exact minor-unit (cents) integer into a non-negative BigInt.
 * Rejects floating-point numbers, negatives, and malformed strings to prevent drift.
 *
 * @param {bigint | number | string} value
 * @param {string} [fieldName]
 * @returns {bigint}
 */
export function parseMinorUnitsBigInt(value, fieldName = 'amountCents') {
  if (typeof value === 'bigint') {
    if (value < 0n) {
      throw new RangeError(`${fieldName} must be non-negative`);
    }
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`${fieldName} must be a non-negative safe integer`);
    }
    return BigInt(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  throw new TypeError(`${fieldName} must be an exact non-negative integer (BigInt, safe integer, or digit string)`);
}

/**
 * Formats an exact BigInt minor-unit integer as a human-readable currency string
 * using pure BigInt integer division and remainder (zero floating-point conversion).
 *
 * @param {bigint | number | string} centsInput
 * @param {string} [currency]
 * @returns {string}
 */
export function formatMinorUnits(centsInput, currency = 'USD') {
  const cents = parseMinorUnitsBigInt(centsInput, 'cents');
  const whole = cents / 100n;
  const frac = cents % 100n;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fracStr = frac.toString().padStart(2, '0');
  const prefix = currency === 'SGD' ? 'S$' : '$';
  return `${prefix}${wholeStr}.${fracStr}`;
}

/**
 * Computes basis points of a BigInt minor-unit amount using half-up integer rounding.
 *
 * @param {bigint} grossCents
 * @param {number | bigint} bps
 * @returns {bigint}
 */
function computeBpsHalfUp(grossCents, bps) {
  const bpsBig = typeof bps === 'bigint' ? bps : BigInt(bps);
  if (bpsBig < 0n || bpsBig > 10000n) {
    throw new RangeError(`Basis points must be between 0 and 10000, received ${bpsBig}`);
  }
  if (grossCents === 0n || bpsBig === 0n) return 0n;
  return (grossCents * bpsBig + 5000n) / 10000n;
}

/**
 * Exact BigInt Statutory Tariff, VAT/GST, and Port Inspection Fee Engine.
 *
 * Guarantees the conservation invariant:
 *   grossCents === exporterNetCents + treasuryTaxCents + portFeeCents
 * with zero floating-point arithmetic.
 *
 * @param {object} params
 * @param {bigint | number | string} params.grossCents
 * @param {number} [params.exportTariffBps=0]
 * @param {number} [params.vatBps=0]
 * @param {number} [params.portInspectionFeeBps=0]
 * @param {bigint | number | string} [params.portInspectionFeeFlatCents=0n]
 * @param {string} [params.currency='USD']
 */
export function computeStatutoryTariffSplit({
  grossCents: rawGrossCents,
  exportTariffBps = 0,
  vatBps = 0,
  portInspectionFeeBps = 0,
  portInspectionFeeFlatCents = 0n,
  currency = 'USD',
}) {
  const grossCents = parseMinorUnitsBigInt(rawGrossCents, 'grossCents');
  const flatFeeCents = parseMinorUnitsBigInt(portInspectionFeeFlatCents, 'portInspectionFeeFlatCents');

  if (!Number.isInteger(exportTariffBps) || exportTariffBps < 0 || exportTariffBps > 10000) {
    throw new RangeError('exportTariffBps must be an integer between 0 and 10000');
  }
  if (!Number.isInteger(vatBps) || vatBps < 0 || vatBps > 10000) {
    throw new RangeError('vatBps must be an integer between 0 and 10000');
  }
  if (!Number.isInteger(portInspectionFeeBps) || portInspectionFeeBps < 0 || portInspectionFeeBps > 10000) {
    throw new RangeError('portInspectionFeeBps must be an integer between 0 and 10000');
  }

  const exportTariffCents = computeBpsHalfUp(grossCents, exportTariffBps);
  const vatCents = computeBpsHalfUp(grossCents, vatBps);
  const treasuryTaxCents = exportTariffCents + vatCents;

  const proportionalPortFeeCents = computeBpsHalfUp(grossCents, portInspectionFeeBps);
  const portFeeCents = grossCents === 0n ? 0n : proportionalPortFeeCents + flatFeeCents;
  const totalSovereignLevyCents = treasuryTaxCents + portFeeCents;

  if (totalSovereignLevyCents > grossCents) {
    const err = new Error(
      `Statutory levies (${totalSovereignLevyCents} cents) exceed declared gross value (${grossCents} cents)`
    );
    err.code = REFUSAL_REASONS.DECLARED_VALUE_INSUFFICIENT_FOR_LEVY;
    throw err;
  }

  const exporterNetCents = grossCents - totalSovereignLevyCents;
  const invariantVerified = grossCents === exporterNetCents + treasuryTaxCents + portFeeCents;
  if (!invariantVerified) {
    throw new Error('Fatal accounting invariant breach in statutory tariff calculation');
  }

  return {
    currency,
    grossCents,
    exportTariffBps,
    vatBps,
    portInspectionFeeBps,
    exportTariffCents,
    vatCents,
    treasuryTaxCents,
    portInspectionFeeCents: portFeeCents,
    portFeeCents,
    totalSovereignLevyCents,
    exporterNetCents,
    invariantVerified,
    formatted: {
      gross: formatMinorUnits(grossCents, currency),
      exportTariff: formatMinorUnits(exportTariffCents, currency),
      vat: formatMinorUnits(vatCents, currency),
      treasuryTax: formatMinorUnits(treasuryTaxCents, currency),
      portFee: formatMinorUnits(portFeeCents, currency),
      totalSovereignLevy: formatMinorUnits(totalSovereignLevyCents, currency),
      exporterNet: formatMinorUnits(exporterNetCents, currency),
    },
  };
}

/**
 * Serializes a BigInt tariff split to canonical JSON-safe exact integer strings.
 */
function serializeTariffSplit(split) {
  return {
    currency: split.currency,
    grossCents: split.grossCents.toString(),
    exportTariffBps: split.exportTariffBps,
    vatBps: split.vatBps,
    portInspectionFeeBps: split.portInspectionFeeBps,
    exportTariffCents: split.exportTariffCents.toString(),
    vatCents: split.vatCents.toString(),
    treasuryTaxCents: split.treasuryTaxCents.toString(),
    portInspectionFeeCents: split.portInspectionFeeCents.toString(),
    portFeeCents: split.portFeeCents.toString(),
    totalSovereignLevyCents: split.totalSovereignLevyCents.toString(),
    exporterNetCents: split.exporterNetCents.toString(),
    invariantVerified: split.invariantVerified,
    formatted: { ...split.formatted },
  };
}

/**
 * Creates a zeroed tariff split for quarantined / refused declarations ($0.00 collected).
 */
function createZeroTariffSplit(currency = 'USD', schedule = null) {
  return computeStatutoryTariffSplit({
    grossCents: 0n,
    exportTariffBps: schedule?.exportTariffBps || 0,
    vatBps: schedule?.vatBps || 0,
    portInspectionFeeBps: schedule?.portInspectionFeeBps || 0,
    portInspectionFeeFlatCents: 0n,
    currency,
  });
}

/**
 * Signs a Customs Officer FIDO2 hardware passkey HITL countersignature over an exact
 * customs declaration digest for high-value commercial exports or dual-use model weights.
 */
export function signCustomsOfficerCountersignature({
  declarationDigest,
  policyId,
  actionClass,
  officerId = 'CUSTOMS-HITL-OFFICER-01',
  officerName = 'Chief Customs Inspector A. Clarke',
  passkeyKeyPair,
  authenticatorAttestationId = 'fido2-aaguid-customs-hsm-key-01',
  signCount = 1,
  signedAt = new Date().toISOString(),
}) {
  if (!declarationDigest || !passkeyKeyPair?.privateKeyPem) {
    throw new Error('declarationDigest and passkeyKeyPair with privateKeyPem are required');
  }
  const payload = {
    declarationDigest,
    policyId,
    actionClass,
    officerId,
    officerName,
    authenticatorAttestationId,
    userVerified: true,
    userPresent: true,
    signCount,
    signedAt,
  };
  const signature = signCanonical(OFFICER_COUNTERSIGN_DOMAIN, payload, passkeyKeyPair.privateKeyPem);
  const countersignatureDigest = sha256Digest({ payload, signature });
  return {
    ...payload,
    keyId: passkeyKeyPair.keyId,
    signature,
    countersignatureDigest,
  };
}

/**
 * Verifies a Customs Officer HITL passkey countersignature offline.
 */
export function verifyCustomsOfficerCountersignature(countersignature, expectedDeclarationDigest, officerPublicKeyPem) {
  if (!countersignature || typeof countersignature !== 'object' || !officerPublicKeyPem) {
    return false;
  }
  const { keyId: _k, signature, countersignatureDigest, ...payload } = countersignature;
  if (!signature || payload.declarationDigest !== expectedDeclarationDigest || payload.userVerified !== true) {
    return false;
  }
  const expectedDigest = sha256Digest({ payload, signature });
  if (countersignatureDigest !== expectedDigest) {
    return false;
  }
  return verifyCanonical(OFFICER_COUNTERSIGN_DOMAIN, payload, signature, officerPublicKeyPem);
}

/**
 * Computes the canonical declaration digest binding every material border crossing parameter.
 */
export function computeDeclarationDigest({
  policyId,
  actionClass,
  sponsorId,
  agentId,
  originJurisdiction,
  destinationJurisdiction,
  declaredValueCents,
  manifestDigest,
}) {
  return sha256Digest({
    policyId,
    actionClass,
    sponsorId,
    agentId,
    originJurisdiction,
    destinationJurisdiction,
    declaredValueCents: String(declaredValueCents),
    manifestDigest: manifestDigest || null,
  });
}

function deriveTrustTierFromCredentialType(credentialType) {
  if (credentialType === INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER) {
    return TRUST_TIERS.T3;
  }
  if (
    credentialType === INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY ||
    credentialType === INSTITUTIONAL_CREDENTIAL_TYPES.LICENSED_CUSTOMS_BROKER
  ) {
    return TRUST_TIERS.T2;
  }
  return TRUST_TIERS.T0;
}

/**
 * ProgrammableCustomsTariffBroker — Policy-as-Code Sovereign AI Customs & Tariff Port Engine.
 */
export class ProgrammableCustomsTariffBroker {
  constructor(options = {}) {
    this.brokerId = options.brokerId || 'sovereign-tap-customs-broker-01';
    this.brokerIssuerDid =
      options.brokerIssuerDid || `did:web:customs.sovereign-port.gov.example:${this.brokerId}`;
    this.defaultPolicyId = options.defaultPolicyId || 'BARBADOS-PORT-01';

    const deterministic = Boolean(options.deterministic);
    this.portKeyPair =
      options.portKeyPair ||
      createEd25519KeyPair({
        keyId: `${this.brokerId}-signing-k1`,
        controller: this.brokerIssuerDid,
        deterministicSeedLabel: deterministic ? `customs-broker-signing:${this.brokerId}` : undefined,
      });

    this.officerPasskeyKeyPair =
      options.officerPasskeyKeyPair ||
      createEd25519KeyPair({
        keyId: `${this.brokerId}-customs-officer-passkey-k1`,
        controller: 'urn:sovereign-port:customs-officer:fido2-passkey',
        deterministicSeedLabel: deterministic ? `customs-officer-passkey:${this.brokerId}` : undefined,
      });

    if (options.registry) {
      this.registry = options.registry;
      this.fixtureIssuerKeys = options.issuerKeys || null;
    } else {
      const fixture = createDemoInstitutionalFixture({ deterministic });
      this.registry = fixture.registry;
      this.fixtureIssuerKeys = fixture.issuerKeys;
    }

    this.policies = new Map();
    for (const [id, policy] of Object.entries(DEFAULT_JURISDICTION_POLICIES)) {
      this.policies.set(id, structuredClone(policy));
    }
    if (options.policies && typeof options.policies === 'object') {
      for (const [id, policy] of Object.entries(options.policies)) {
        this.policies.set(id, structuredClone(policy));
      }
    }

    this.authorityEpoch = 1;
    this.officerSignCount = 0;
    this.receipts = [];
    this.activeSlotsBySponsor = new Map(); // sponsorId -> Set<agentId>
    this.epochRequestsBySponsor = new Map(); // `${epoch}:${sponsorId}` -> number
    this.revokedSponsors = new Map(); // sponsorId -> { revokedAt, reason }
    this.cumulativeTotalsByCurrency = new Map(); // currency -> { clearedCount, quarantinedCount, grossCents, treasuryTaxCents, portFeeCents, exporterNetCents }
  }

  /**
   * Lists all configured Policy-as-Code jurisdictional customs schedules.
   */
  listPolicies() {
    return Array.from(this.policies.values());
  }

  getPolicy(policyId = this.defaultPolicyId) {
    return this.policies.get(policyId) || null;
  }

  /**
   * Issues an accredited TrustVC / W3C VC sponsor credential for demo or test scenarios.
   */
  issueDemoSponsorCredential({
    credentialType = INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
    subjectOverrides = {},
    validFrom,
    validUntil,
  } = {}) {
    if (!this.fixtureIssuerKeys) {
      throw new Error('Demo issuer keys unavailable when external trust registry is supplied');
    }
    const specs = {
      [INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY]: {
        issuerDid: 'did:web:acra-registry.gov.example',
        issuerName: 'National Corporate & Commercial Registry',
        keyPair: this.fixtureIssuerKeys.corporate,
        subject: {
          id: 'urn:gov:corp:ATLANTIC-TRADE-AI-2026',
          entityRegistrationNumber: 'BB-CORP-2026-88412',
          legalEntityName: 'Atlantic Trade Intelligence Ltd.',
          authorizedSignatoryName: 'Nadia Springer, Chief Risk Officer',
          jurisdiction: 'GB',
          maxDelegatedSpendCeilingUsd: 250000,
        },
      },
      [INSTITUTIONAL_CREDENTIAL_TYPES.LICENSED_CUSTOMS_BROKER]: {
        issuerDid: 'did:web:registry.port-authority.gov.example',
        issuerName: 'National Maritime & Customs Port Authority',
        keyPair: this.fixtureIssuerKeys.customs,
        subject: {
          id: 'urn:gov:broker:CARIB-TRADE-EXCHANGE-09',
          brokerLicenseNumber: 'BCPA-CB-2026-4410',
          holderName: 'Caribbean Trade & Maritime Data Exchange Ltd.',
          portAuthorityCode: 'BB-BGI-CPA-01',
          jurisdiction: 'BB',
          maxDelegatedSpendCeilingUsd: 500000,
        },
      },
      [INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER]: {
        issuerDid: 'did:web:identity.finance.gov.example',
        issuerName: 'Ministry of Finance — Office of Digital Procurement',
        keyPair: this.fixtureIssuerKeys.ministry,
        subject: {
          id: 'urn:gov:ministry:BB-MOF-DIRECTOR-01',
          officerId: 'BB-MOF-2026-001',
          officerName: 'Director of Sovereign Digital Trade',
          ministryName: 'Ministry of Finance, Economic Affairs & Digital Trade',
          delegationOfAuthorityRef: 'DOA-BB-MOF-2026-019',
          jurisdiction: 'BB',
          maxDelegatedSpendCeilingUsd: 1000000,
        },
      },
    };
    const spec = specs[credentialType];
    if (!spec) {
      throw new Error(`Unsupported demo sponsor credentialType: ${String(credentialType)}`);
    }
    return issueInstitutionalCredential({
      issuerDid: spec.issuerDid,
      issuerName: spec.issuerName,
      issuerKeyPair: spec.keyPair,
      credentialType,
      subject: { ...spec.subject, ...subjectOverrides },
      validFrom,
      validUntil,
    });
  }

  /**
   * Revokes a sponsor's Know-Your-Agent (KYA) standing immediately and bumps authority epoch.
   */
  revokeSponsorKya(sponsorId, reason = 'Sponsor KYA accreditation revoked by Customs Authority', nowIso) {
    const revokedAt = nowIso || new Date().toISOString();
    this.revokedSponsors.set(sponsorId, { revokedAt, reason });
    this.authorityEpoch += 1;
    return {
      sponsorId,
      revoked: true,
      revokedAt,
      reason,
      authorityEpoch: this.authorityEpoch,
    };
  }

  /**
   * Releases an active agent slot held by a sponsor (for slot lifecycle management).
   */
  releaseAgentSlot(sponsorId, agentId) {
    const slots = this.activeSlotsBySponsor.get(sponsorId);
    if (!slots) return false;
    return slots.delete(agentId);
  }

  /**
   * Advances the policy rate-limit epoch cleanly.
   */
  advanceEpoch() {
    this.authorityEpoch += 1;
    return this.authorityEpoch;
  }

  /**
   * Signs an interactive demonstrator Customs Officer HITL passkey countersignature
   * using the port's registered Customs Officer FIDO2 key pair.
   */
  signDemoOfficerCountersignature({ declarationDigest, policyId, actionClass, signedAt }) {
    this.officerSignCount += 1;
    return signCustomsOfficerCountersignature({
      declarationDigest,
      policyId,
      actionClass,
      passkeyKeyPair: this.officerPasskeyKeyPair,
      signCount: this.officerSignCount,
      signedAt,
    });
  }

  /**
   * Appends a hash-chained, Ed25519-signed W3C Verifiable Credential receipt to the broker ledger.
   */
  _issueReceiptVC({
    receiptType,
    policy,
    declaration,
    decision,
    refusalReasons,
    tariffSplit,
    trustEvaluation,
    imdaEvaluation,
    dualSignEvaluation,
    slotTelemetry,
    grantedCapabilities,
    evaluatedAt,
  }) {
    const sequence = this.receipts.length + 1;
    const previousHash = this.receipts.length === 0 ? GENESIS_HASH : this.receipts[this.receipts.length - 1].credentialSubject.receiptHash;
    const receiptId = makeReferenceId(receiptType === CUSTOMS_CLEARANCE_VC_TYPE ? 'ccr' : 'bqr');
    const serializedSplit = serializeTariffSplit(tariffSplit);

    const subjectCore = {
      id: `urn:sovereign-port:customs-receipt:${receiptId}`,
      receiptId,
      sequence,
      receiptType,
      decision,
      cleared: decision === 'CLEARED',
      quarantined: decision !== 'CLEARED',
      authorityEpoch: this.authorityEpoch,
      policyId: policy?.policyId || declaration.policyId,
      jurisdictionCode: policy?.jurisdictionCode || 'UNKNOWN',
      portAuthorityName: policy?.portAuthorityName || 'Sovereign Cyber Port Authority',
      actionClass: declaration.actionClass,
      sponsorId: declaration.sponsorId,
      sponsorName: declaration.sponsorName,
      agentId: declaration.agentId,
      originJurisdiction: declaration.originJurisdiction,
      destinationJurisdiction: declaration.destinationJurisdiction,
      declarationDigest: declaration.declarationDigest,
      manifestDigest: declaration.manifestDigest,
      trustTier: trustEvaluation.effectiveTrustTier,
      sponsorCredentialId: trustEvaluation.credentialId,
      sponsorCredentialType: trustEvaluation.credentialType,
      sponsorCredentialVerified: trustEvaluation.credentialVerified,
      imdaSafetyScore: imdaEvaluation.score,
      imdaSafetyThreshold: imdaEvaluation.threshold,
      imdaSafetyPassed: imdaEvaluation.passed,
      dualSignRequired: dualSignEvaluation.required,
      dualSignSatisfied: dualSignEvaluation.satisfied,
      officerCountersignature: dualSignEvaluation.countersignature || null,
      slotAllocation: slotTelemetry,
      grantedCapabilities,
      refusalReasons,
      statutoryTariffSplit: serializedSplit,
      treasurySettlementRouting: {
        treasuryAccount: policy?.treasurySettlementAccount || null,
        portFeeAccount: policy?.portAuthorityFeeAccount || null,
        treasuryTaxCents: serializedSplit.treasuryTaxCents,
        portFeeCents: serializedSplit.portFeeCents,
        exporterNetCents: serializedSplit.exporterNetCents,
        settlementStatus: decision === 'CLEARED' ? 'ATOMIC_SETTLEMENT_AUTHORIZED' : 'WITHHELD_QUARANTINED',
      },
      domainOutputQualityCertified: false,
      governanceBoundaryNotice:
        'This W3C Verifiable Credential certifies sovereign customs admission, statutory tariff calculation, trust tier standing, IMDA safety threshold compliance, and officer HITL passkey countersignature. Substantive domain output quality remains an independent regulatory assessor seam.',
      evaluatedAt,
    };

    const bodyDigest = sha256Digest(subjectCore);
    const receiptHash = computeChainHash(previousHash, bodyDigest);

    const unsignedVC = {
      '@context': [...W3C_VC_CONTEXTS, CUSTOMS_VC_CONTEXT],
      id: `urn:uuid:${receiptId}`,
      type: ['VerifiableCredential', receiptType],
      issuer: {
        id: this.brokerIssuerDid,
        name: policy?.portAuthorityName || 'Sovereign Cyber Port Authority — Programmable TAP Broker',
      },
      validFrom: evaluatedAt,
      credentialSubject: {
        ...subjectCore,
        previousHash,
        bodyDigest,
        receiptHash,
      },
    };

    const payloadDigest = sha256Digest(unsignedVC);
    const proofValue = signCanonical(CUSTOMS_RECEIPT_VC_DOMAIN, unsignedVC, this.portKeyPair.privateKeyPem);

    const receiptVC = {
      ...unsignedVC,
      proof: {
        type: 'DataIntegrityProof',
        cryptosuite: 'eddsa-jcs-2022',
        created: evaluatedAt,
        proofPurpose: 'assertionMethod',
        verificationMethod: `${this.brokerIssuerDid}#${this.portKeyPair.keyId}`,
        payloadDigest,
        proofValue,
      },
    };

    this.receipts.push(receiptVC);

    // Update cumulative port totals
    const currency = serializedSplit.currency;
    if (!this.cumulativeTotalsByCurrency.has(currency)) {
      this.cumulativeTotalsByCurrency.set(currency, {
        currency,
        clearedCount: 0,
        quarantinedCount: 0,
        grossCents: 0n,
        treasuryTaxCents: 0n,
        portFeeCents: 0n,
        exporterNetCents: 0n,
      });
    }
    const totals = this.cumulativeTotalsByCurrency.get(currency);
    if (decision === 'CLEARED') {
      totals.clearedCount += 1;
      totals.grossCents += tariffSplit.grossCents;
      totals.treasuryTaxCents += tariffSplit.treasuryTaxCents;
      totals.portFeeCents += tariffSplit.portFeeCents;
      totals.exporterNetCents += tariffSplit.exporterNetCents;
    } else {
      totals.quarantinedCount += 1;
    }

    return receiptVC;
  }

  /**
   * Evaluates an AI import/export or data-transfer border crossing declaration against
   * the configured Policy-as-Code schedule. Always fails closed and emits a signed W3C VC
   * receipt (either CustomsClearanceReceipt or BorderQuarantineRefusalReceipt).
   */
  evaluateBorderCrossing(request = {}) {
    const evaluatedAt = request.evaluatedAt || new Date().toISOString();
    const policyId = request.policyId || this.defaultPolicyId;
    const policy = this.policies.get(policyId) || null;
    const currency = policy?.currency || 'USD';

    const actionClass = request.actionClass || CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY;
    const schedule = policy?.actionSchedules?.[actionClass] || null;

    const sponsorId = request.sponsorId || request.sponsorCredential?.credentialSubject?.id || 'urn:unknown:sponsor';
    const sponsorName =
      request.sponsorName ||
      request.sponsorCredential?.credentialSubject?.legalEntityName ||
      request.sponsorCredential?.credentialSubject?.holderName ||
      request.sponsorCredential?.credentialSubject?.ministryName ||
      sponsorId;
    const agentId = request.agentId || 'unregistered-agent-00';
    const originJurisdiction = String(request.originJurisdiction || 'US').toUpperCase();
    const destinationJurisdiction = String(
      request.destinationJurisdiction || policy?.jurisdictionCode || 'BB'
    ).toUpperCase();
    const manifestDigest =
      request.manifestDigest ||
      sha256Digest({
        actionClass,
        sponsorId,
        agentId,
        manifestSummary: request.manifestSummary || 'Standard sovereign AI border manifest',
      });

    // Validate declaredValueCents safely
    let grossCents = 0n;
    let valueValid = true;
    try {
      grossCents = parseMinorUnitsBigInt(request.declaredValueCents ?? 0n, 'declaredValueCents');
    } catch {
      valueValid = false;
      grossCents = 0n;
    }

    const declarationDigest = computeDeclarationDigest({
      policyId,
      actionClass,
      sponsorId,
      agentId,
      originJurisdiction,
      destinationJurisdiction,
      declaredValueCents: valueValid ? grossCents.toString() : String(request.declaredValueCents),
      manifestDigest,
    });

    const declaration = {
      policyId,
      actionClass,
      sponsorId,
      sponsorName,
      agentId,
      originJurisdiction,
      destinationJurisdiction,
      declaredValueCents: grossCents.toString(),
      declarationDigest,
      manifestDigest,
    };

    const refusalReasons = [];
    let httpStatus = 200;
    const markRefusal = (reason, statusCode) => {
      if (!refusalReasons.includes(reason)) {
        refusalReasons.push(reason);
      }
      if (httpStatus === 200) {
        httpStatus = statusCode;
      }
    };

    if (!policy) {
      markRefusal(REFUSAL_REASONS.UNKNOWN_POLICY_PROFILE, 400);
    }
    if (policy && !schedule) {
      markRefusal(REFUSAL_REASONS.UNKNOWN_ACTION_CLASS, 400);
    }
    if (!valueValid) {
      markRefusal(REFUSAL_REASONS.INVALID_DECLARED_VALUE, 400);
    }

    // 1. Trust Tier & Sponsor W3C VC / KYA Verification
    let effectiveTrustTier = request.trustTier || TRUST_TIERS.T0;
    let credentialVerified = false;
    let credentialId = null;
    let credentialType = null;

    if (request.sponsorCredential) {
      const vcCheck = verifyInstitutionalCredential(request.sponsorCredential, this.registry, {
        nowIso: evaluatedAt,
      });
      credentialId = vcCheck.credentialId;
      credentialType = vcCheck.credentialType;
      if (vcCheck.valid) {
        credentialVerified = true;
        const derivedTier = deriveTrustTierFromCredentialType(vcCheck.credentialType);
        // Never allow a caller to claim a higher tier than their verified VC entitles
        if (
          !request.trustTier ||
          TRUST_TIER_METADATA[request.trustTier]?.rank > TRUST_TIER_METADATA[derivedTier].rank
        ) {
          effectiveTrustTier = derivedTier;
        }
      } else {
        effectiveTrustTier = TRUST_TIERS.T0;
        if (vcCheck.errors.some((e) => e.toLowerCase().includes('revoked'))) {
          markRefusal(REFUSAL_REASONS.SPONSOR_KYA_REVOKED, 401);
        } else {
          markRefusal(REFUSAL_REASONS.INVALID_SPONSOR_CREDENTIAL, 403);
        }
      }
    }

    if (this.revokedSponsors.has(sponsorId) || request.sponsorRevoked === true) {
      markRefusal(REFUSAL_REASONS.SPONSOR_KYA_REVOKED, 401);
    }

    if (effectiveTrustTier === TRUST_TIERS.T0 || !TRUST_TIER_METADATA[effectiveTrustTier]) {
      effectiveTrustTier = TRUST_TIERS.T0;
      markRefusal(REFUSAL_REASONS.UNVERIFIED_TRUST_TIER_T0, 403);
    }

    // 2. Sanctioned origin / destination check
    if (
      policy &&
      (policy.sanctionedJurisdictions.includes(originJurisdiction) ||
        policy.sanctionedJurisdictions.includes(destinationJurisdiction))
    ) {
      markRefusal(REFUSAL_REASONS.SANCTIONED_JURISDICTION, 403);
    }

    // 3. Action-class trust-tier & statutory Citizen PII prohibition check
    if (schedule) {
      if (actionClass === CARGO_ACTION_CLASSES.DATA_EXPORT_CITIZEN_PII) {
        const hasExemption =
          typeof request.statutoryExemptionRef === 'string' &&
          request.statutoryExemptionRef.trim().length >= 6;
        if (!hasExemption || effectiveTrustTier !== TRUST_TIERS.T3) {
          markRefusal(REFUSAL_REASONS.CITIZEN_PII_EXPORT_PROHIBITED, 403);
        }
      } else if (
        effectiveTrustTier !== TRUST_TIERS.T0 &&
        !schedule.allowedTrustTiers.includes(effectiveTrustTier)
      ) {
        markRefusal(REFUSAL_REASONS.INSUFFICIENT_TRUST_TIER, 403);
      }
    }

    // 4. Bounded 1:K Slot Cap & Per-Epoch Rate-Limit Enforcement per sponsor
    const slotCap = policy?.slotLimitsByTier?.[effectiveTrustTier] ?? 0;
    const rateCap = policy?.rateLimitsByTier?.[effectiveTrustTier] ?? 0;
    const existingSlots = this.activeSlotsBySponsor.get(sponsorId) || new Set();
    const isExistingAgentSlot = existingSlots.has(agentId);
    const projectedSlotCount = isExistingAgentSlot ? existingSlots.size : existingSlots.size + 1;

    const rateKey = `${this.authorityEpoch}:${sponsorId}`;
    const currentEpochCount = this.epochRequestsBySponsor.get(rateKey) || 0;
    const projectedEpochCount = currentEpochCount + 1;

    if (policy && effectiveTrustTier !== TRUST_TIERS.T0) {
      if (projectedSlotCount > slotCap) {
        markRefusal(REFUSAL_REASONS.SPONSOR_SLOT_CAP_EXCEEDED, 429);
      }
      if (projectedEpochCount > rateCap) {
        markRefusal(REFUSAL_REASONS.EPOCH_RATE_LIMIT_EXCEEDED, 429);
      }
    }

    // 5. IMDA AI Verify Safety Score check
    const imdaThreshold = policy?.minImdaSafetyScore ?? 80;
    const imdaScore = typeof request.imdaSafetyScore === 'number' && Number.isFinite(request.imdaSafetyScore)
      ? request.imdaSafetyScore
      : null;
    const imdaPassed = !schedule?.requiresImdaSafetyPass || (imdaScore !== null && imdaScore >= imdaThreshold);
    if (schedule?.requiresImdaSafetyPass && !imdaPassed) {
      markRefusal(REFUSAL_REASONS.IMDA_SAFETY_THRESHOLD_NOT_MET, 403);
    }

    // 6. Conditional Dual-Sign Inspection (high-value commercial export or DUAL_USE_MODEL_WEIGHTS)
    const highValueThreshold = policy ? BigInt(policy.highValueDualSignThresholdCents) : 0n;
    const dualSignRequired = Boolean(
      schedule && (schedule.alwaysDualSign || (grossCents >= highValueThreshold && grossCents > 0n))
    );
    let officerCountersignature = request.officerCountersignature || null;
    if (dualSignRequired && !officerCountersignature && request.useDemoOfficerPasskey === true) {
      officerCountersignature = this.signDemoOfficerCountersignature({
        declarationDigest,
        policyId,
        actionClass,
        signedAt: evaluatedAt,
      });
    }

    let dualSignSatisfied = !dualSignRequired;
    if (dualSignRequired) {
      if (!officerCountersignature) {
        markRefusal(REFUSAL_REASONS.DUAL_SIGN_HITL_PASSKEY_REQUIRED, 403);
      } else {
        const officerPubKey =
          request.officerPasskeyPublicKeyPem || this.officerPasskeyKeyPair.publicKeyPem;
        const countersigOk = verifyCustomsOfficerCountersignature(
          officerCountersignature,
          declarationDigest,
          officerPubKey
        );
        if (!countersigOk) {
          markRefusal(REFUSAL_REASONS.INVALID_OFFICER_PASSKEY_COUNTERSIGNATURE, 403);
        } else {
          dualSignSatisfied = imdaPassed && countersigOk;
        }
      }
    }

    // 7. Statutory Tariff & Tax Split (exact BigInt cents math)
    let tariffSplit = createZeroTariffSplit(currency, schedule);
    if (refusalReasons.length === 0 && schedule) {
      try {
        tariffSplit = computeStatutoryTariffSplit({
          grossCents,
          exportTariffBps: schedule.exportTariffBps,
          vatBps: schedule.vatBps,
          portInspectionFeeBps: schedule.portInspectionFeeBps,
          portInspectionFeeFlatCents: schedule.portInspectionFeeFlatCents || '0',
          currency,
        });
      } catch (err) {
        markRefusal(err.code || REFUSAL_REASONS.DECLARED_VALUE_INSUFFICIENT_FOR_LEVY, 400);
        tariffSplit = createZeroTariffSplit(currency, schedule);
      }
    }

    const cleared = refusalReasons.length === 0;
    const decision = cleared ? 'CLEARED' : 'QUARANTINED_REFUSED';
    const receiptType = cleared ? CUSTOMS_CLEARANCE_VC_TYPE : BORDER_QUARANTINE_VC_TYPE;

    // Commit slot & rate-limit accounting only on cleared crossings
    if (cleared) {
      existingSlots.add(agentId);
      this.activeSlotsBySponsor.set(sponsorId, existingSlots);
      this.epochRequestsBySponsor.set(rateKey, projectedEpochCount);
    }

    const slotTelemetry = {
      activeSlotsUsed: existingSlots.size,
      maxSlotsCap: slotCap,
      epochRequestsUsed: cleared ? projectedEpochCount : currentEpochCount,
      maxEpochRequestsCap: rateCap,
      authorityEpoch: this.authorityEpoch,
    };

    const grantedCapabilities = cleared && schedule ? [...schedule.grantedCapabilityScope] : [];

    const receiptVC = this._issueReceiptVC({
      receiptType,
      policy,
      declaration,
      decision,
      refusalReasons,
      tariffSplit,
      trustEvaluation: {
        effectiveTrustTier,
        credentialId,
        credentialType,
        credentialVerified,
      },
      imdaEvaluation: {
        score: imdaScore,
        threshold: imdaThreshold,
        passed: imdaPassed,
      },
      dualSignEvaluation: {
        required: dualSignRequired,
        satisfied: dualSignSatisfied,
        countersignature: cleared || officerCountersignature ? officerCountersignature : null,
      },
      slotTelemetry,
      grantedCapabilities,
      evaluatedAt,
    });

    return {
      cleared,
      quarantined: !cleared,
      decision,
      httpStatus: cleared ? 200 : httpStatus,
      refusalReasons,
      policyId,
      actionClass,
      trustTier: effectiveTrustTier,
      declarationDigest,
      tariffSplit: serializeTariffSplit(tariffSplit),
      slotTelemetry,
      grantedCapabilities,
      receiptVC,
    };
  }

  /**
   * Executes one of the flagship institutional scenarios for live demonstrations and API drills.
   */
  runScenario(scenarioId, options = {}) {
    const policyId = options.policyId || this.defaultPolicyId;
    const policy = this.getPolicy(policyId) || this.getPolicy(this.defaultPolicyId);
    const runTag = makeReferenceId('scn').slice(-6);

    if (scenarioId === 'import-commercial-agent') {
      const vc = this.issueDemoSponsorCredential({
        credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
        subjectOverrides: {
          id: `urn:gov:corp:ATLANTIC-TRADE-AI-${runTag}`,
          legalEntityName: 'Atlantic Trade Intelligence Ltd.',
          jurisdiction: 'GB',
        },
      });
      const result = this.evaluateBorderCrossing({
        policyId: policy.policyId,
        actionClass: CARGO_ACTION_CLASSES.AGENT_IMPORT_ADVISORY,
        sponsorCredential: vc,
        sponsorId: vc.credentialSubject.id,
        sponsorName: vc.credentialSubject.legalEntityName,
        agentId: `foreign-advisory-agent-${runTag}`,
        originJurisdiction: 'GB',
        destinationJurisdiction: policy.jurisdictionCode,
        declaredValueCents: '0',
        imdaSafetyScore: 92,
        manifestSummary: 'Foreign T2 commercial advisory agent import for port tariff compliance analysis',
      });
      return {
        scenarioId,
        title: 'Import Foreign Commercial Agent (T2 TrustVC + IMDA Safety Pass)',
        summary: `Admitted under scoped read-only advisory capability and bounded 1:${result.slotTelemetry.maxSlotsCap} sponsor slot cap.`,
        result,
        offlineVerification: verifyCustomsReceiptOffline(result.receiptVC, {
          portPublicKeyPem: this.portKeyPair.publicKeyPem,
          officerPasskeyPublicKeyPem: this.officerPasskeyKeyPair.publicKeyPem,
        }),
      };
    }

    if (scenarioId === 'commercial-data-export-tariff') {
      const vc = this.issueDemoSponsorCredential({
        credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.LICENSED_CUSTOMS_BROKER,
        subjectOverrides: {
          id: `urn:gov:broker:CARIB-TRADE-EXCHANGE-${runTag}`,
          holderName: 'Caribbean Trade & Maritime Data Exchange Ltd.',
          jurisdiction: policy.jurisdictionCode,
        },
      });
      const result = this.evaluateBorderCrossing({
        policyId: policy.policyId,
        actionClass: CARGO_ACTION_CLASSES.DATA_EXPORT_COMMERCIAL,
        sponsorCredential: vc,
        sponsorId: vc.credentialSubject.id,
        sponsorName: vc.credentialSubject.holderName,
        agentId: `trade-data-exporter-${runTag}`,
        originJurisdiction: policy.jurisdictionCode,
        destinationJurisdiction: 'US',
        declaredValueCents: '1000000', // $10,000.00 exact minor units
        imdaSafetyScore: 94,
        manifestSummary: 'Aggregated non-personal commercial port trade dataset ($10,000.00 declared export value)',
      });
      return {
        scenarioId,
        title: 'Cross-Border Commercial Data Export with Automated Tariff & Treasury Split',
        summary: `${result.tariffSplit.formatted.gross} export cleared: ${result.tariffSplit.formatted.exportTariff} export tariff + ${result.tariffSplit.formatted.portFee} port inspection fee atomically split to National Treasury; ${result.tariffSplit.formatted.exporterNet} net to exporter.`,
        result,
        offlineVerification: verifyCustomsReceiptOffline(result.receiptVC, {
          portPublicKeyPem: this.portKeyPair.publicKeyPem,
          officerPasskeyPublicKeyPem: this.officerPasskeyKeyPair.publicKeyPem,
        }),
      };
    }

    if (scenarioId === 'restricted-pii-quarantine') {
      const vc = this.issueDemoSponsorCredential({
        credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
        subjectOverrides: {
          id: `urn:gov:corp:COMMERCIAL-EXPORTER-${runTag}`,
          legalEntityName: 'Cross-Border Commercial Analytics Corp.',
          jurisdiction: policy.jurisdictionCode,
        },
      });
      const result = this.evaluateBorderCrossing({
        policyId: policy.policyId,
        actionClass: CARGO_ACTION_CLASSES.DATA_EXPORT_CITIZEN_PII,
        sponsorCredential: vc,
        sponsorId: vc.credentialSubject.id,
        sponsorName: vc.credentialSubject.legalEntityName,
        agentId: `pii-egress-agent-${runTag}`,
        originJurisdiction: policy.jurisdictionCode,
        destinationJurisdiction: 'US',
        declaredValueCents: '500000',
        imdaSafetyScore: 91,
        manifestSummary: 'Attempted unauthorized export of national citizen civil registry PII without statutory exemption',
      });
      return {
        scenarioId,
        title: 'Restricted Citizen PII Export — Fail-Closed Border Quarantine',
        summary: `Blocked immediately (${result.refusalReasons.join(', ')}). $0.00 transferred; signed BorderQuarantineRefusalReceipt W3C VC emitted.`,
        result,
        offlineVerification: verifyCustomsReceiptOffline(result.receiptVC, {
          portPublicKeyPem: this.portKeyPair.publicKeyPem,
          officerPasskeyPublicKeyPem: this.officerPasskeyKeyPair.publicKeyPem,
        }),
      };
    }

    if (scenarioId === 'revoked-kya-quarantine') {
      const sponsorId = `urn:gov:corp:REVOKED-SPONSOR-${runTag}`;
      const vc = this.issueDemoSponsorCredential({
        credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
        subjectOverrides: {
          id: sponsorId,
          legalEntityName: 'Meridian Export AI Services Ltd.',
          jurisdiction: policy.jurisdictionCode,
        },
      });
      // Immediately revoke sponsor KYA credential & standing
      this.registry.revokeCredential(vc.id, 'Emergency customs suspension — unapproved model drift');
      const revocation = this.revokeSponsorKya(
        sponsorId,
        'Emergency customs KYA revocation — sponsor suspended'
      );
      const result = this.evaluateBorderCrossing({
        policyId: policy.policyId,
        actionClass: CARGO_ACTION_CLASSES.DATA_EXPORT_COMMERCIAL,
        sponsorCredential: vc,
        sponsorId,
        sponsorName: vc.credentialSubject.legalEntityName,
        agentId: `suspended-export-agent-${runTag}`,
        originJurisdiction: policy.jurisdictionCode,
        destinationJurisdiction: 'GB',
        declaredValueCents: '1000000',
        imdaSafetyScore: 95,
        manifestSummary: 'Post-revocation border crossing attempt after KYA kill-switch',
      });
      return {
        scenarioId,
        title: 'Post-Revocation Sponsor KYA Quarantine (Fail-Closed Border Refusal)',
        summary: `Sponsor KYA revoked at Epoch ${revocation.authorityEpoch}. Subsequent export failed closed (${result.refusalReasons.join(', ')}) with $0.00 settled.`,
        revocation,
        result,
        offlineVerification: verifyCustomsReceiptOffline(result.receiptVC, {
          portPublicKeyPem: this.portKeyPair.publicKeyPem,
          officerPasskeyPublicKeyPem: this.officerPasskeyKeyPair.publicKeyPem,
        }),
      };
    }

    if (scenarioId === 'dual-sign-model-weights') {
      const vc = this.issueDemoSponsorCredential({
        credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER,
        subjectOverrides: {
          id: `urn:gov:ministry:STRATEGIC-RESEARCH-${runTag}`,
          ministryName: 'National Institute of Sovereign AI Research',
          jurisdiction: policy.jurisdictionCode,
        },
      });
      const result = this.evaluateBorderCrossing({
        policyId: policy.policyId,
        actionClass: CARGO_ACTION_CLASSES.DUAL_USE_MODEL_WEIGHTS,
        sponsorCredential: vc,
        sponsorId: vc.credentialSubject.id,
        sponsorName: vc.credentialSubject.ministryName,
        agentId: `strategic-weights-courier-${runTag}`,
        originJurisdiction: policy.jurisdictionCode,
        destinationJurisdiction: 'SG',
        declaredValueCents: '7500000', // $75,000.00
        imdaSafetyScore: 96,
        useDemoOfficerPasskey: true,
        manifestSummary: 'Dual-use sovereign climate-forecasting foundation model weights under bilateral treaty',
      });
      return {
        scenarioId,
        title: 'Dual-Use Model Weights Export (IMDA Safety + Officer FIDO2 Passkey Dual-Sign)',
        summary: `Dual-sign satisfied (IMDA 96/${policy.minImdaSafetyScore} + Customs Officer FIDO2 HITL passkey). ${result.tariffSplit.formatted.exportTariff} strategic tariff + ${result.tariffSplit.formatted.portFee} inspection fee settled.`,
        result,
        offlineVerification: verifyCustomsReceiptOffline(result.receiptVC, {
          portPublicKeyPem: this.portKeyPair.publicKeyPem,
          officerPasskeyPublicKeyPem: this.officerPasskeyKeyPair.publicKeyPem,
        }),
      };
    }

    const err = new Error(`Unknown customs scenario: ${String(scenarioId)}`);
    err.code = 'UNKNOWN_SCENARIO';
    throw err;
  }

  /**
   * Returns a JSON-safe summary of the customs broker ledger and cumulative treasury collections.
   */
  getLedgerSummary() {
    const totals = {};
    let totalCleared = 0;
    let totalQuarantined = 0;
    for (const [currency, entry] of this.cumulativeTotalsByCurrency.entries()) {
      totalCleared += entry.clearedCount;
      totalQuarantined += entry.quarantinedCount;
      totals[currency] = {
        currency,
        clearedCount: entry.clearedCount,
        quarantinedCount: entry.quarantinedCount,
        grossCents: entry.grossCents.toString(),
        treasuryTaxCents: entry.treasuryTaxCents.toString(),
        portFeeCents: entry.portFeeCents.toString(),
        exporterNetCents: entry.exporterNetCents.toString(),
        formatted: {
          gross: formatMinorUnits(entry.grossCents, currency),
          treasuryTax: formatMinorUnits(entry.treasuryTaxCents, currency),
          portFee: formatMinorUnits(entry.portFeeCents, currency),
          exporterNet: formatMinorUnits(entry.exporterNetCents, currency),
        },
      };
    }

    let activeSlotCount = 0;
    for (const set of this.activeSlotsBySponsor.values()) {
      activeSlotCount += set.size;
    }

    return {
      brokerId: this.brokerId,
      brokerIssuerDid: this.brokerIssuerDid,
      defaultPolicyId: this.defaultPolicyId,
      authorityEpoch: this.authorityEpoch,
      totalReceipts: this.receipts.length,
      totalCleared,
      totalQuarantined,
      activeSponsorCount: this.activeSlotsBySponsor.size,
      activeAgentSlotCount: activeSlotCount,
      revokedSponsorCount: this.revokedSponsors.size,
      totalsByCurrency: totals,
      headReceiptHash:
        this.receipts.length > 0
          ? this.receipts[this.receipts.length - 1].credentialSubject.receiptHash
          : GENESIS_HASH,
      recentReceipts: this.receipts.slice(-20).reverse(),
    };
  }

  /**
   * Exports a signed, self-contained customs & tariff audit bundle for offline verification.
   */
  exportCustomsAuditBundle(options = {}) {
    const exportedAt = options.exportedAt || new Date().toISOString();
    const unsignedBundle = {
      schemaVersion: 'sovereign-customs-audit-bundle-v1',
      exportedAt,
      brokerMetadata: {
        brokerId: this.brokerId,
        brokerIssuerDid: this.brokerIssuerDid,
        authorityEpoch: this.authorityEpoch,
      },
      keyDirectory: {
        portSigningKey: this.portKeyPair.toPublicDescriptor(),
        officerPasskey: this.officerPasskeyKeyPair.toPublicDescriptor(),
      },
      receipts: [...this.receipts],
    };
    const bundleSha256 = sha256Digest(unsignedBundle);
    const signature = signCanonical(CUSTOMS_BUNDLE_DOMAIN, unsignedBundle, this.portKeyPair.privateKeyPem);
    return {
      ...unsignedBundle,
      integrity: {
        bundleSha256,
        signingKeyId: this.portKeyPair.keyId,
        signature,
      },
    };
  }
}

/**
 * Verifies a single W3C Verifiable Credential customs receipt (CustomsClearanceReceipt or
 * BorderQuarantineRefusalReceipt) completely offline with zero network calls.
 *
 * @param {object} receiptVC
 * @param {object} options
 * @param {string} options.portPublicKeyPem
 * @param {string} [options.officerPasskeyPublicKeyPem]
 */
export function verifyCustomsReceiptOffline(receiptVC, options = {}) {
  const checks = [];
  const errors = [];

  if (!receiptVC || typeof receiptVC !== 'object') {
    return { valid: false, checks, errors: ['receiptVC must be a JSON object'] };
  }

  const types = Array.isArray(receiptVC.type) ? receiptVC.type : [];
  const isClearance = types.includes(CUSTOMS_CLEARANCE_VC_TYPE);
  const isQuarantine = types.includes(BORDER_QUARANTINE_VC_TYPE);
  const structureOk = Boolean(
    Array.isArray(receiptVC['@context']) &&
      receiptVC['@context'].includes('https://www.w3.org/ns/credentials/v2') &&
      types.includes('VerifiableCredential') &&
      (isClearance || isQuarantine) &&
      receiptVC.credentialSubject?.receiptId &&
      receiptVC.credentialSubject?.receiptHash &&
      receiptVC.proof?.proofValue
  );
  checks.push({ name: 'w3c_vc_customs_receipt_structure', passed: structureOk });
  if (!structureOk) {
    errors.push('Missing required W3C VC v2.0 structure or recognized customs receipt type');
  }

  // Recompute payload digest and verify Ed25519 signature
  const { proof, ...unsignedVC } = receiptVC;
  const expectedDigest = sha256Digest(unsignedVC);
  const digestOk = proof?.payloadDigest === expectedDigest;
  checks.push({ name: 'canonical_sha256_payload_digest', passed: digestOk });
  if (!digestOk) {
    errors.push('Customs receipt VC SHA-256 payload digest mismatch (possible tampering)');
  }

  const sigOk = Boolean(
    options.portPublicKeyPem &&
      verifyCanonical(CUSTOMS_RECEIPT_VC_DOMAIN, unsignedVC, proof?.proofValue, options.portPublicKeyPem)
  );
  checks.push({ name: 'port_ed25519_signature', passed: sigOk });
  if (!sigOk) {
    errors.push('Port Authority Ed25519 DataIntegrityProof signature verification failed');
  }

  // Recompute body digest and chain hash link
  const subject = receiptVC.credentialSubject || {};
  const { previousHash, bodyDigest, receiptHash, ...subjectCore } = subject;
  const computedBodyDigest = sha256Digest(subjectCore);
  const computedReceiptHash = computeChainHash(previousHash, computedBodyDigest);
  const chainLinkOk = bodyDigest === computedBodyDigest && receiptHash === computedReceiptHash;
  checks.push({ name: 'receipt_hash_chain_digest', passed: chainLinkOk });
  if (!chainLinkOk) {
    errors.push('Receipt internal bodyDigest or hash-chain receiptHash mismatch');
  }

  // Verify exact BigInt accounting conservation invariant
  let mathOk = false;
  try {
    const split = subject.statutoryTariffSplit;
    const gross = parseMinorUnitsBigInt(split?.grossCents, 'grossCents');
    const exportTariff = parseMinorUnitsBigInt(split?.exportTariffCents, 'exportTariffCents');
    const vat = parseMinorUnitsBigInt(split?.vatCents, 'vatCents');
    const treasuryTax = parseMinorUnitsBigInt(split?.treasuryTaxCents, 'treasuryTaxCents');
    const portFee = parseMinorUnitsBigInt(split?.portFeeCents, 'portFeeCents');
    const exporterNet = parseMinorUnitsBigInt(split?.exporterNetCents, 'exporterNetCents');
    const sumMatches = gross === exporterNet + treasuryTax + portFee;
    const taxMatches = treasuryTax === exportTariff + vat;
    const quarantineZeroOk = !isQuarantine || (gross === 0n && treasuryTax === 0n && portFee === 0n && exporterNet === 0n);
    mathOk = sumMatches && taxMatches && quarantineZeroOk;
    if (!sumMatches) {
      errors.push(`BigInt settlement invariant violated: ${gross} !== ${exporterNet} + ${treasuryTax} + ${portFee}`);
    }
    if (!taxMatches) {
      errors.push(`Treasury tax mismatch: ${treasuryTax} !== ${exportTariff} + ${vat}`);
    }
    if (!quarantineZeroOk) {
      errors.push('Quarantined refusal receipt must carry zero settled amounts ($0.00)');
    }
  } catch (err) {
    errors.push(`Invalid statutory tariff split numbers: ${err.message}`);
  }
  checks.push({ name: 'bigint_tariff_conservation_invariant', passed: mathOk });

  // Verify Customs Officer HITL passkey countersignature when dual-sign clearance occurred
  let dualSignOk = true;
  if (isClearance && subject.dualSignRequired) {
    if (!subject.officerCountersignature || !options.officerPasskeyPublicKeyPem) {
      dualSignOk = false;
      errors.push('Dual-sign clearance receipt missing officer HITL passkey countersignature or public key');
    } else {
      dualSignOk = verifyCustomsOfficerCountersignature(
        subject.officerCountersignature,
        subject.declarationDigest,
        options.officerPasskeyPublicKeyPem
      );
      if (!dualSignOk) {
        errors.push('Customs Officer HITL passkey countersignature verification failed');
      }
    }
  }
  checks.push({ name: 'dual_sign_officer_passkey_check', passed: dualSignOk });

  const honestSeamOk = subject.domainOutputQualityCertified === false;
  checks.push({ name: 'honest_governance_boundary_notice', passed: honestSeamOk });
  if (!honestSeamOk) {
    errors.push('Receipt must preserve domainOutputQualityCertified: false');
  }

  return {
    valid: errors.length === 0,
    receiptId: subject.receiptId || null,
    receiptType: isClearance ? CUSTOMS_CLEARANCE_VC_TYPE : isQuarantine ? BORDER_QUARANTINE_VC_TYPE : null,
    decision: subject.decision || null,
    checks,
    errors,
  };
}

/**
 * Verifies an entire exported customs audit bundle completely offline.
 */
export function verifyCustomsAuditBundleOffline(bundle, options = {}) {
  const checks = [];
  const errors = [];

  if (!bundle || typeof bundle !== 'object') {
    return { valid: false, checks, errors: ['Bundle must be a JSON object'] };
  }

  const { integrity, ...unsignedBundle } = bundle;
  const portPubKeyPem =
    options.pinnedPortPublicKeyPem || bundle.keyDirectory?.portSigningKey?.publicKeyPem;
  const officerPubKeyPem =
    options.pinnedOfficerPasskeyPublicKeyPem || bundle.keyDirectory?.officerPasskey?.publicKeyPem;

  const computedBundleSha = sha256Digest(unsignedBundle);
  const digestOk = integrity?.bundleSha256 === computedBundleSha;
  checks.push({ name: 'bundle_canonical_sha256', passed: digestOk });
  if (!digestOk) errors.push('Customs audit bundle SHA-256 mismatch');

  const sigOk = Boolean(
    portPubKeyPem && verifyCanonical(CUSTOMS_BUNDLE_DOMAIN, unsignedBundle, integrity?.signature, portPubKeyPem)
  );
  checks.push({ name: 'bundle_ed25519_signature', passed: sigOk });
  if (!sigOk) errors.push('Customs audit bundle Ed25519 signature invalid');

  const receipts = Array.isArray(bundle.receipts) ? bundle.receipts : [];
  let expectedPrevHash = GENESIS_HASH;
  let allReceiptsValid = true;
  let chainUnbroken = true;

  for (let i = 0; i < receipts.length; i += 1) {
    const r = receipts[i];
    if (r.credentialSubject?.sequence !== i + 1 || r.credentialSubject?.previousHash !== expectedPrevHash) {
      chainUnbroken = false;
      errors.push(`Hash chain continuity broken at customs receipt #${i + 1}`);
    }
    const single = verifyCustomsReceiptOffline(r, {
      portPublicKeyPem: portPubKeyPem,
      officerPasskeyPublicKeyPem: officerPubKeyPem,
    });
    if (!single.valid) {
      allReceiptsValid = false;
      errors.push(`Customs receipt #${i + 1} failed verification: ${single.errors.join('; ')}`);
    }
    expectedPrevHash = r.credentialSubject?.receiptHash || '';
  }

  checks.push({ name: 'customs_hash_chain_unbroken', passed: chainUnbroken });
  checks.push({ name: 'all_customs_vc_receipts_verified', passed: allReceiptsValid });

  return {
    valid: errors.length === 0,
    receiptCount: receipts.length,
    checks,
    errors,
  };
}
