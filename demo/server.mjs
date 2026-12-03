/**
 * Sovereign Agent Port — Zero-Dependency Node 24 ESM Demonstrator HTTP Server
 *
 * Exposes a clean institutional REST API and static web console walking a minister,
 * procurement officer, or regulator through the complete 5-stage Cyber Port Authority
 * lifecycle in real time.
 */

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SovereignAgentPort, verifyReceiptBundleOffline } from '../core/port-engine.mjs';
import {
  CARGO_ACTION_CLASSES,
  ProgrammableCustomsTariffBroker,
  TRUST_TIER_METADATA,
  TRUST_TIERS,
  verifyCustomsReceiptOffline,
} from '../core/customs-tariff-broker.mjs';
import { INSTITUTIONAL_CREDENTIAL_TYPES } from '../connectors/trustvc-w3c/index.mjs';
import { canonicalize } from '../core/canonical.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = resolve(__dirname, 'public');
const PACKAGE_VERSION = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
).version;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB ceiling for offline bundle verification uploads

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error('Request payload exceeds maximum allowed size');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON request payload');
    err.statusCode = 400;
    throw err;
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'",
  });
  res.end(body);
}

async function serveStatic(res, pathname) {
  const normalized = pathname === '/' ? '/index.html' : pathname;
  const candidate = resolve(PUBLIC_DIR, `.${normalized}`);
  if (!candidate.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: 'Forbidden path' });
    return;
  }
  try {
    const data = await readFile(candidate);
    const ext = extname(candidate);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    res.end(data);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

/**
 * Creates a configured HTTP server backed by an isolated SovereignAgentPort instance.
 */
export function createDemoServer(options = {}) {
  const portEngine =
    options.portEngine ||
    new SovereignAgentPort({
      portId: options.portId || process.env.SOVEREIGN_PORT_ID || 'sovereign-port-sg-01',
      jurisdiction: options.jurisdiction || process.env.SOVEREIGN_JURISDICTION || 'SG',
      deterministic: Boolean(options.deterministic),
    });

  const makeCustomsBroker = () =>
    new ProgrammableCustomsTariffBroker({
      brokerId: options.brokerId || process.env.SOVEREIGN_CUSTOMS_BROKER_ID || 'sovereign-tap-customs-broker-01',
      defaultPolicyId: options.defaultPolicyId || process.env.SOVEREIGN_CUSTOMS_POLICY_ID || 'BARBADOS-PORT-01',
      deterministic: Boolean(options.deterministic),
    });

  let customsBroker = options.customsBroker || makeCustomsBroker();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const { pathname } = url;
    const method = req.method || 'GET';

    try {
      // Fast, secret-free liveness & readiness health endpoint (Cloud Run)
      if (method === 'GET' && pathname === '/healthz') {
        return sendJson(res, 200, {
          ok: true,
          service: 'sovereign-agent-port',
          version: PACKAGE_VERSION,
          portId: portEngine.portId,
          jurisdiction: portEngine.jurisdiction,
          uptimeSeconds: Math.floor(process.uptime()),
          timestamp: new Date().toISOString(),
        });
      }

      // Health & metadata endpoint
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          status: 'ok',
          service: 'sovereign-agent-port-demonstrator',
          portId: portEngine.portId,
          portIssuerDid: portEngine.portIssuerDid,
          jurisdiction: portEngine.jurisdiction,
          confidentialEnclaveMeasurement: portEngine.confidentialEnclaveMeasurement,
          portPublicKey: portEngine.portKeyPair.toPublicDescriptor(),
          trustRegistry: portEngine.registry.exportTrustDirectory(),
        });
      }

      // Stage 1: Authenticate officer via accredited W3C VC / TrustVC & issue mandate
      if (method === 'POST' && pathname === '/api/mandates') {
        const body = await readJsonBody(req);
        const officerCredential =
          body.officerCredential ||
          portEngine.issueDemoOfficerCredential({
            credentialType: body.credentialType,
            subject: body.subjectOverrides,
          });
        const result = portEngine.issueMandate({
          officerCredential,
          agentId: body.agentId || 'sovereign-customs-auditor-01',
          agencyName: body.agencyName,
          spendCeilingUsd: typeof body.spendCeilingUsd === 'number' ? body.spendCeilingUsd : 50.0,
          allowedReadTools: Array.isArray(body.allowedReadTools) ? body.allowedReadTools : undefined,
          allowedWriteTools: Array.isArray(body.allowedWriteTools) ? body.allowedWriteTools : undefined,
          ttlSeconds: typeof body.ttlSeconds === 'number' ? body.ttlSeconds : 3600,
        });
        return sendJson(res, 201, result);
      }

      // Inspect current mandate & receipt ledger
      const mandateStateMatch = pathname.match(/^\/api\/mandates\/([^/]+)$/);
      if (method === 'GET' && mandateStateMatch) {
        const state = portEngine.getMandateState(decodeURIComponent(mandateStateMatch[1]));
        if (!state) return sendJson(res, 404, { error: 'Mandate not found' });
        return sendJson(res, 200, state);
      }

      // Stage 2: Execute read-only confidential analysis
      const readMatch = pathname.match(/^\/api\/mandates\/([^/]+)\/confidential-read$/);
      if (method === 'POST' && readMatch) {
        const mandateId = decodeURIComponent(readMatch[1]);
        const body = await readJsonBody(req);
        const result = portEngine.executeConfidentialRead({
          mandateId,
          toolName: body.toolName || 'customs_manifest_risk_scan',
          inputSummary: body.inputSummary,
          inputPayload: body.inputPayload,
          estimatedCostUsd: typeof body.estimatedCostUsd === 'number' ? body.estimatedCostUsd : 3.25,
          idempotencyKey: body.idempotencyKey,
        });
        return sendJson(res, result.admitted ? 200 : result.httpStatus || 400, result);
      }

      // Stage 3A: Agent proposes high-risk write (intercepted & paused)
      const proposeWriteMatch = pathname.match(/^\/api\/mandates\/([^/]+)\/propose-write$/);
      if (method === 'POST' && proposeWriteMatch) {
        const mandateId = decodeURIComponent(proposeWriteMatch[1]);
        const body = await readJsonBody(req);
        const result = portEngine.proposeHighRiskWrite({
          mandateId,
          toolName: body.toolName || 'issue_customs_hold_notice',
          actionSummary: body.actionSummary,
          targetSystem: body.targetSystem,
          payload: body.payload,
          estimatedCostUsd: typeof body.estimatedCostUsd === 'number' ? body.estimatedCostUsd : 6.5,
        });
        return sendJson(res, result.admitted ? 202 : result.httpStatus || 400, result);
      }

      // Stage 3B: Officer explicitly approves (hardware passkey) or denies intercepted write
      const resolveWriteMatch = pathname.match(/^\/api\/proposals\/([^/]+)\/resolve$/);
      if (method === 'POST' && resolveWriteMatch) {
        const proposalId = decodeURIComponent(resolveWriteMatch[1]);
        const body = await readJsonBody(req);
        const result = portEngine.resolveHighRiskWrite({
          proposalId,
          decision: body.decision,
          passkeyAssertion: body.passkeyAssertion,
          denialReason: body.denialReason,
          useDemoPasskey: body.useDemoPasskey !== false && !body.passkeyAssertion,
        });
        return sendJson(res, result.executed ? 200 : result.httpStatus || 200, result);
      }

      // Stage 4: Instant kill-switch revocation
      const revokeMatch = pathname.match(/^\/api\/mandates\/([^/]+)\/revoke$/);
      if (method === 'POST' && revokeMatch) {
        const mandateId = decodeURIComponent(revokeMatch[1]);
        const body = await readJsonBody(req);
        const result = portEngine.revokeMandate({
          mandateId,
          reason: body.reason || 'Agency Officer triggered emergency kill-switch mid-flight',
          revocationOrder: body.revocationOrder,
          useDemoPasskey: body.useDemoPasskey !== false && !body.revocationOrder,
        });
        return sendJson(res, 200, result);
      }

      // Stage 5A: Export canonical signed receipt bundle
      const exportMatch = pathname.match(/^\/api\/mandates\/([^/]+)\/export-bundle$/);
      if (method === 'GET' && exportMatch) {
        const mandateId = decodeURIComponent(exportMatch[1]);
        const bundle = portEngine.exportReceiptBundle(mandateId);
        return sendJson(res, 200, {
          bundle,
          canonicalJson: canonicalize(bundle),
        });
      }

      // Stage 5B: Stateless offline replay verification (uses ZERO server state!)
      if (method === 'POST' && pathname === '/api/verify-offline') {
        const body = await readJsonBody(req);
        const bundle = body.bundle || body;
        const verification = verifyReceiptBundleOffline(bundle);
        return sendJson(res, 200, verification);
      }

      // ---------------------------------------------------------------------
      // Programmable TAP Customs & Tariff Broker Endpoints
      // ---------------------------------------------------------------------

      // List jurisdictional Policy-as-Code customs schedules and live treasury telemetry
      if (method === 'GET' && pathname === '/api/customs/policies') {
        return sendJson(res, 200, {
          brokerId: customsBroker.brokerId,
          brokerIssuerDid: customsBroker.brokerIssuerDid,
          defaultPolicyId: customsBroker.defaultPolicyId,
          portPublicKey: customsBroker.portKeyPair.toPublicDescriptor(),
          officerPasskeyPublicKey: customsBroker.officerPasskeyKeyPair.toPublicDescriptor(),
          actionClasses: CARGO_ACTION_CLASSES,
          trustTiers: TRUST_TIER_METADATA,
          policies: customsBroker.listPolicies(),
          ledgerSummary: customsBroker.getLedgerSummary(),
        });
      }

      // Evaluate a live AI border crossing declaration and issue a signed W3C VC receipt
      if (method === 'POST' && pathname === '/api/customs/evaluate') {
        const body = await readJsonBody(req);
        let sponsorCredential = body.sponsorCredential || null;
        const requestedTier = body.trustTier || TRUST_TIERS.T2;

        // For interactive simulator evaluations without a pre-signed VC payload,
        // issue a real accredited TrustVC / W3C VC matching the selected T2/T3 tier.
        if (!sponsorCredential && body.issueDemoCredential !== false) {
          if (requestedTier === TRUST_TIERS.T2) {
            sponsorCredential = customsBroker.issueDemoSponsorCredential({
              credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.CORPORATE_REGISTRY,
              subjectOverrides: {
                id: body.sponsorId || 'urn:gov:corp:INTERACTIVE-COMMERCIAL-01',
                legalEntityName: body.sponsorName || 'Accredited Cross-Border Commercial Entity Ltd.',
                jurisdiction: String(body.originJurisdiction || 'GB').toUpperCase(),
              },
            });
          } else if (requestedTier === TRUST_TIERS.T3) {
            sponsorCredential = customsBroker.issueDemoSponsorCredential({
              credentialType: INSTITUTIONAL_CREDENTIAL_TYPES.MINISTRY_OFFICER,
              subjectOverrides: {
                id: body.sponsorId || 'urn:gov:ministry:INTERACTIVE-SOVEREIGN-01',
                ministryName: body.sponsorName || 'Accredited Sovereign Ministry Directorate',
                jurisdiction: String(body.originJurisdiction || 'BB').toUpperCase(),
              },
            });
          }
        }

        const evaluation = customsBroker.evaluateBorderCrossing({
          policyId: body.policyId || customsBroker.defaultPolicyId,
          actionClass: body.actionClass || CARGO_ACTION_CLASSES.DATA_EXPORT_COMMERCIAL,
          trustTier: requestedTier,
          sponsorCredential,
          sponsorId: body.sponsorId || sponsorCredential?.credentialSubject?.id || 'urn:sponsor:unverified',
          sponsorName: body.sponsorName,
          agentId: body.agentId || 'sovereign-border-agent-01',
          originJurisdiction: body.originJurisdiction || 'BB',
          destinationJurisdiction: body.destinationJurisdiction || 'US',
          declaredValueCents: body.declaredValueCents ?? '0',
          imdaSafetyScore:
            typeof body.imdaSafetyScore === 'number' ? body.imdaSafetyScore : Number(body.imdaSafetyScore),
          statutoryExemptionRef: body.statutoryExemptionRef,
          useDemoOfficerPasskey: Boolean(body.useDemoOfficerPasskey),
          officerCountersignature: body.officerCountersignature,
          sponsorRevoked: Boolean(body.sponsorRevoked),
          manifestSummary: body.manifestSummary,
        });

        const offlineVerification = verifyCustomsReceiptOffline(evaluation.receiptVC, {
          portPublicKeyPem: customsBroker.portKeyPair.publicKeyPem,
          officerPasskeyPublicKeyPem: customsBroker.officerPasskeyKeyPair.publicKeyPem,
        });

        return sendJson(res, evaluation.httpStatus, {
          ...evaluation,
          offlineVerification,
          ledgerSummary: customsBroker.getLedgerSummary(),
        });
      }

      // Run one or all built-in executive customs & tariff scenarios
      if (method === 'POST' && pathname === '/api/customs/scenarios/run') {
        const body = await readJsonBody(req);
        const policyId = body.policyId || customsBroker.defaultPolicyId;
        const scenario = body.scenario || 'all';

        if (scenario === 'all') {
          const flagship = [
            'import-commercial-agent',
            'commercial-data-export-tariff',
            'restricted-pii-quarantine',
          ];
          const runs = flagship.map((id) => customsBroker.runScenario(id, { policyId }));
          return sendJson(res, 200, {
            policyId,
            scenario: 'all',
            runs,
            ledgerSummary: customsBroker.getLedgerSummary(),
          });
        }

        const run = customsBroker.runScenario(scenario, { policyId });
        return sendJson(res, 200, {
          policyId,
          scenario,
          run,
          ledgerSummary: customsBroker.getLedgerSummary(),
        });
      }

      // Stateless offline verification of a CustomsClearanceReceipt or BorderQuarantineRefusalReceipt VC
      if (method === 'POST' && pathname === '/api/customs/verify-receipt') {
        const body = await readJsonBody(req);
        const receiptVC = body.receiptVC || body;
        const verification = verifyCustomsReceiptOffline(receiptVC, {
          portPublicKeyPem: body.portPublicKeyPem || customsBroker.portKeyPair.publicKeyPem,
          officerPasskeyPublicKeyPem:
            body.officerPasskeyPublicKeyPem || customsBroker.officerPasskeyKeyPair.publicKeyPem,
        });
        return sendJson(res, 200, verification);
      }

      // Export signed customs & tariff audit bundle
      if (method === 'GET' && pathname === '/api/customs/export-bundle') {
        const bundle = customsBroker.exportCustomsAuditBundle();
        return sendJson(res, 200, {
          bundle,
          canonicalJson: canonicalize(bundle),
        });
      }

      // Reset customs broker demo ledger
      if (method === 'POST' && pathname === '/api/customs/reset') {
        customsBroker = makeCustomsBroker();
        return sendJson(res, 200, {
          reset: true,
          ledgerSummary: customsBroker.getLedgerSummary(),
        });
      }

      // Static UI routes
      if (method === 'GET') {
        return await serveStatic(res, pathname);
      }

      return sendJson(res, 405, { error: 'Method not allowed' });
    } catch (err) {
      const status =
        err.statusCode ||
        (err.code === 'MANDATE_NOT_FOUND' || err.code === 'PROPOSAL_NOT_FOUND'
          ? 404
          : err.code === 'PROPOSAL_ALREADY_RESOLVED'
            ? 409
            : 400);
      return sendJson(res, status, {
        error: err.message,
        code: err.code || 'REQUEST_ERROR',
        details: err.verification || undefined,
      });
    }
  });

  return { server, portEngine, getCustomsBroker: () => customsBroker };
}

/**
 * Resolves bind host and listening port for Cloud Run and local development.
 * Defaults to `0.0.0.0` and `process.env.PORT || 3000`.
 */
export function resolveServerConfig(options = {}, env = process.env) {
  const host = options.host || env.SOVEREIGN_HOST || env.HOST || '0.0.0.0';
  const rawPort = options.port !== undefined ? options.port : (env.PORT ?? 3000);
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new RangeError(`Invalid server port: ${rawPort}`);
  }
  return { host, port };
}

/**
 * Starts the demonstrator server and resolves with `{ server, portEngine, host, port, url, close }`.
 */
export async function startDemoServer(options = {}) {
  const { host, port } = resolveServerConfig(options);
  const { server, portEngine, getCustomsBroker } = createDemoServer(options);

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, host, () => {
      server.removeListener('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const clientHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const url = `http://${clientHost}:${actualPort}`;

  return {
    server,
    portEngine,
    getCustomsBroker,
    host,
    port: actualPort,
    url,
    close: () =>
      new Promise((resolveClose, rejectClose) => {
        server.close((err) => (err ? rejectClose(err) : resolveClose()));
      }),
  };
}

// Execute directly when invoked via `node demo/server.mjs`
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const instance = await startDemoServer();
  console.log(
    `Sovereign Agent Port Demonstrator listening on ${instance.host}:${instance.port} (${instance.url})`
  );
  console.log(`Health endpoint: ${instance.url}/healthz`);
  console.log(`Port Identity: ${instance.portEngine.portIssuerDid}`);
  console.log('Press Ctrl+C to stop.');
  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
