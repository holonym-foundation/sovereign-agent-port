/**
 * Sovereign Agent Port — Deterministic Canonicalization & Cryptographic Primitives
 *
 * Uses Node.js built-in `node:crypto` exclusively (zero external dependencies).
 * Implements deterministic canonical JSON serialization, SHA-256 content digests,
 * hash-chain linking, and Ed25519 digital signatures for offline-verifiable audit receipts.
 */

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'node:crypto';

export const GENESIS_HASH = `sha256:${'0'.repeat(64)}`;

// RFC 8410 ASN.1 PKCS#8 prefix for a 32-byte Ed25519 private seed
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

/**
 * Recursively produces a deterministic canonical JSON string with lexicographically
 * sorted object keys. Rejects non-finite numbers so digests are strictly unambiguous.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalize(value) {
  if (value === null) return 'null';
  const kind = typeof value;
  if (kind === 'boolean') return value ? 'true' : 'false';
  if (kind === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError(`Cannot canonicalize non-finite number: ${String(value)}`);
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (kind === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalize(item))).join(',')}]`;
  }
  if (kind === 'object') {
    const keys = Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort();
    const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`);
    return `{${entries.join(',')}}`;
  }
  throw new TypeError(`Unsupported value type in canonicalize: ${kind}`);
}

/**
 * Computes raw lowercase hex SHA-256 over a string, Buffer, or canonicalizable object.
 *
 * @param {string | Buffer | Uint8Array | object} input
 * @returns {string}
 */
export function sha256Hex(input) {
  const bytes =
    typeof input === 'string'
      ? Buffer.from(input, 'utf8')
      : Buffer.isBuffer(input) || input instanceof Uint8Array
        ? Buffer.from(input)
        : Buffer.from(canonicalize(input), 'utf8');
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Computes a prefixed SHA-256 digest (`sha256:<64-hex>`).
 *
 * @param {string | Buffer | Uint8Array | object} input
 * @returns {string}
 */
export function sha256Digest(input) {
  return `sha256:${sha256Hex(input)}`;
}

/**
 * Links a receipt body digest to its predecessor in an append-only hash chain.
 *
 * @param {string} previousHash
 * @param {string} payloadDigest
 * @returns {string}
 */
export function computeChainHash(previousHash, payloadDigest) {
  return sha256Digest({
    previousHash,
    payloadDigest,
  });
}

/**
 * Generates an Ed25519 signing key pair. When `deterministicSeedLabel` is provided,
 * derives a reproducible Ed25519 key pair from SHA-256(label) for deterministic
 * fixtures and offline verifier tests. Never use deterministic labels in production.
 *
 * @param {object} [options]
 * @param {string} [options.keyId]
 * @param {string} [options.controller]
 * @param {string} [options.deterministicSeedLabel]
 */
export function createEd25519KeyPair(options = {}) {
  const keyId = options.keyId || `key-${randomUUID().slice(0, 8)}`;
  const controller = options.controller || 'urn:sovereign-port:authority';

  let privateKeyObj;
  let publicKeyObj;

  if (options.deterministicSeedLabel) {
    const seed = createHash('sha256')
      .update(`sovereign-agent-port:ed25519-seed:v1:${options.deterministicSeedLabel}`)
      .digest();
    const pkcs8Der = Buffer.concat([ED25519_PKCS8_PREFIX, seed]);
    privateKeyObj = createPrivateKey({ key: pkcs8Der, format: 'der', type: 'pkcs8' });
    publicKeyObj = createPublicKey(privateKeyObj);
  } else {
    const pair = generateKeyPairSync('ed25519');
    privateKeyObj = pair.privateKey;
    publicKeyObj = pair.publicKey;
  }

  const publicKeyPem = publicKeyObj.export({ type: 'spki', format: 'pem' }).toString();
  const privateKeyPem = privateKeyObj.export({ type: 'pkcs8', format: 'pem' }).toString();
  const publicKeyJwk = publicKeyObj.export({ format: 'jwk' });
  const keyFingerprint = sha256Digest(publicKeyPem);

  return {
    keyId,
    controller,
    algorithm: 'Ed25519',
    publicKeyPem,
    privateKeyPem,
    publicKeyJwk,
    keyFingerprint,
    toPublicDescriptor() {
      return {
        keyId,
        controller,
        algorithm: 'Ed25519',
        publicKeyPem,
        publicKeyJwk,
        keyFingerprint,
      };
    },
  };
}

/**
 * Signs a canonicalized payload with domain separation using Ed25519.
 *
 * @param {string} domain - Domain separation tag preventing cross-context signature replay.
 * @param {unknown} payload
 * @param {string} privateKeyPem
 * @returns {string} base64url encoded signature
 */
export function signCanonical(domain, payload, privateKeyPem) {
  const message = Buffer.from(`${domain}\n${canonicalize(payload)}`, 'utf8');
  return cryptoSign(null, message, privateKeyPem).toString('base64url');
}

/**
 * Verifies a domain-separated Ed25519 signature over a canonicalized payload.
 *
 * @param {string} domain
 * @param {unknown} payload
 * @param {string} signatureBase64Url
 * @param {string} publicKeyPem
 * @returns {boolean}
 */
export function verifyCanonical(domain, payload, signatureBase64Url, publicKeyPem) {
  try {
    if (typeof signatureBase64Url !== 'string' || signatureBase64Url.length === 0) {
      return false;
    }
    const message = Buffer.from(`${domain}\n${canonicalize(payload)}`, 'utf8');
    const signature = Buffer.from(signatureBase64Url, 'base64url');
    return cryptoVerify(null, message, publicKeyPem, signature);
  } catch {
    return false;
  }
}

/**
 * Generates a short institutional reference ID.
 *
 * @param {string} prefix
 * @returns {string}
 */
export function makeReferenceId(prefix) {
  return `${prefix}-${randomUUID().slice(0, 12)}`;
}
