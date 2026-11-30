/**
 * Sovereign Agent Port — Zero-Dependency Node 24 ESM Demonstrator HTTP Server
 *
 * Exposes a clean institutional REST API and static web console walking a minister,
 * procurement officer, or regulator through the complete 5-stage Cyber Port Authority
 * lifecycle in real time.
 */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SovereignAgentPort, verifyReceiptBundleOffline } from '../core/port-engine.mjs';
import { canonicalize } from '../core/canonical.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = resolve(__dirname, 'public');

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

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const { pathname } = url;
    const method = req.method || 'GET';

    try {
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

  return { server, portEngine };
}

/**
 * Starts the demonstrator server and resolves with `{ server, portEngine, url, close }`.
 */
export async function startDemoServer(options = {}) {
  const host = options.host || process.env.SOVEREIGN_HOST || '127.0.0.1';
  const port = options.port !== undefined ? Number(options.port) : Number(process.env.PORT || 3400);
  const { server, portEngine } = createDemoServer(options);

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, host, () => {
      server.removeListener('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}`;

  return {
    server,
    portEngine,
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
  console.log(`Sovereign Agent Port Demonstrator listening at ${instance.url}`);
  console.log(`Port Identity: ${instance.portEngine.portIssuerDid}`);
  console.log('Press Ctrl+C to stop.');
  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
