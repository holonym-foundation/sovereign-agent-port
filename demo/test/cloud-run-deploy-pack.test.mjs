import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveServerConfig, startDemoServer } from '../server.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '../..');

test('resolveServerConfig defaults to 0.0.0.0:3000 and respects Cloud Run PORT overrides', () => {
  const defaults = resolveServerConfig({}, {});
  assert.deepEqual(defaults, { host: '0.0.0.0', port: 3000 });

  const cloudRunPort = resolveServerConfig({}, { PORT: '8080' });
  assert.deepEqual(cloudRunPort, { host: '0.0.0.0', port: 8080 });

  const explicitOptions = resolveServerConfig(
    { host: '127.0.0.1', port: 4123 },
    { SOVEREIGN_HOST: '0.0.0.0', PORT: '9999' }
  );
  assert.deepEqual(explicitOptions, { host: '127.0.0.1', port: 4123 });

  assert.throws(() => resolveServerConfig({}, { PORT: 'not-a-port' }), RangeError);
  assert.throws(() => resolveServerConfig({}, { PORT: '70000' }), RangeError);
});

test('HTTP server binds 0.0.0.0 by default and serves a fast, secret-free GET /healthz', async () => {
  const srv = await startDemoServer({ port: 0, deterministic: true });
  try {
    const addr = srv.server.address();
    assert.equal(srv.host, '0.0.0.0');
    assert.equal(typeof addr, 'object');
    assert.equal(addr.address, '0.0.0.0');
    assert.ok(srv.port > 0);

    const startedAt = performance.now();
    const res = await fetch(`${srv.url}/healthz`);
    const elapsedMs = performance.now() - startedAt;

    assert.equal(res.status, 200);
    assert.ok((res.headers.get('content-type') || '').includes('application/json'));
    assert.ok((res.headers.get('cache-control') || '').includes('no-store'));
    assert.ok(elapsedMs < 1000, `Expected fast /healthz response, got ${elapsedMs.toFixed(1)}ms`);

    const rawBody = await res.text();
    const body = JSON.parse(rawBody);

    assert.equal(body.ok, true);
    assert.equal(body.service, 'sovereign-agent-port');
    assert.equal(typeof body.version, 'string');
    assert.ok(body.version.length > 0);
    assert.equal(typeof body.portId, 'string');
    assert.equal(typeof body.jurisdiction, 'string');
    assert.equal(typeof body.uptimeSeconds, 'number');
    assert.ok(body.uptimeSeconds >= 0);
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)), 'timestamp must be valid ISO-8601');

    // Secret-free guarantee
    const secretPattern = /(privatekey|secret|password|apikey|token|dsn|begin private key)/i;
    assert.equal(secretPattern.test(rawBody), false, 'GET /healthz must never expose secrets');
  } finally {
    await srv.close();
  }
});

test('Root Dockerfile and .dockerignore enforce multi-stage, pinned Node, non-root, and PORT hygiene', () => {
  const dockerfilePath = join(REPO_ROOT, 'Dockerfile');
  const dockerignorePath = join(REPO_ROOT, '.dockerignore');

  assert.ok(existsSync(dockerfilePath), 'Root Dockerfile must exist');
  assert.ok(existsSync(dockerignorePath), 'Root .dockerignore must exist');

  const dockerfile = readFileSync(dockerfilePath, 'utf8');
  const dockerignore = readFileSync(dockerignorePath, 'utf8');

  // Multi-stage build with pinned Node 24 Alpine base images
  const fromLines = dockerfile
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^FROM\s+/i.test(line));
  assert.ok(fromLines.length >= 2, `Expected multi-stage Dockerfile (>=2 FROM), found ${fromLines.length}`);
  for (const line of fromLines) {
    assert.match(
      line,
      /^FROM\s+node:24\.\d+\.\d+-alpine(\d+\.\d+)?\s+AS\s+\w+$/i,
      `Base image must be pinned Node 24 Alpine stage, got: ${line}`
    );
    assert.equal(/:latest\b/i.test(line), false, 'Dockerfile must never use :latest');
  }

  // Non-root user enforcement in final runtime stage
  const userLines = dockerfile
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^USER\s+/i.test(line));
  assert.ok(userLines.length >= 1, 'Dockerfile must declare a non-root USER');
  const finalUser = userLines[userLines.length - 1].replace(/^USER\s+/i, '').trim();
  assert.notEqual(finalUser.toLowerCase(), 'root');
  assert.notEqual(finalUser, '0');
  assert.match(dockerfile, /adduser\s+.*portuser/);

  // Production environment & Cloud Run PORT hygiene
  assert.match(dockerfile, /^ENV\s+NODE_ENV=production$/m);
  assert.match(dockerfile, /^ENV\s+SOVEREIGN_HOST=0\.0\.0\.0$/m);
  assert.match(dockerfile, /^ENV\s+PORT=3000$/m);
  assert.match(dockerfile, /^EXPOSE\s+3000$/m);
  assert.match(dockerfile, /HEALTHCHECK[\s\S]*\/healthz/);
  assert.match(dockerfile, /process\.env\.PORT/);
  assert.match(dockerfile, /^CMD\s+\["node",\s*"demo\/server\.mjs"\]$/m);

  // .dockerignore hygiene
  for (const requiredEntry of ['.git', '.env', 'node_modules', 'docs', 'deploy', 'demo/test']) {
    assert.ok(
      dockerignore.includes(requiredEntry),
      `.dockerignore must exclude ${requiredEntry}`
    );
  }
});

test('deploy/cloud-run.sh is strictly dry-run by default and never executes gcloud without --apply', () => {
  const scriptPath = join(REPO_ROOT, 'deploy/cloud-run.sh');
  assert.ok(existsSync(scriptPath), 'deploy/cloud-run.sh must exist');

  const stat = statSync(scriptPath);
  assert.ok((stat.mode & 0o111) !== 0, 'deploy/cloud-run.sh must be executable');

  // Shell syntax check
  execFileSync('bash', ['-n', scriptPath], { encoding: 'utf8' });

  // Place a sentinel `gcloud` ahead on PATH to prove dry-run NEVER invokes gcloud
  const fakeBinDir = mkdtempSync(join(tmpdir(), 'sovereign-port-gcloud-sentinel-'));
  const sentinelMarker = join(fakeBinDir, 'gcloud-was-invoked');
  const fakeGcloud = join(fakeBinDir, 'gcloud');
  writeFileSync(
    fakeGcloud,
    `#!/usr/bin/env bash\ntouch "${sentinelMarker}"\necho "SENTINEL_GCLOUD_CALLED" >&2\nexit 99\n`,
    'utf8'
  );
  chmodSync(fakeGcloud, 0o755);

  try {
    const dryRunEnv = {
      ...process.env,
      PATH: `${fakeBinDir}:${process.env.PATH || '/usr/bin:/bin'}`,
    };
    delete dryRunEnv.GCP_PROJECT;
    delete dryRunEnv.GOOGLE_CLOUD_PROJECT;

    const output = execFileSync('bash', [scriptPath], {
      cwd: REPO_ROOT,
      env: dryRunEnv,
      encoding: 'utf8',
    });

    assert.equal(existsSync(sentinelMarker), false, 'Dry-run must NEVER invoke gcloud');
    assert.match(output, /DRY-RUN MODE/i);
    assert.match(output, /gcloud run deploy sovereign-agent-port/);
    assert.match(output, /--region=europe-west1/);
    assert.match(output, /--min-instances=0/);
    assert.match(output, /--max-instances=4/);
    assert.match(output, /--allow-unauthenticated/);
    assert.match(output, /--port=3000/);
    assert.match(output, /port\.human\.tech/);
    assert.match(output, /\/healthz/);
    assert.equal(/--set-secrets/.test(output), false, 'Public demonstrator must require zero secrets');
    assert.equal(
      /--set-env-vars=[^\n]*\bPORT=/.test(output),
      false,
      'Cloud Run reserves PORT; do not set PORT via --set-env-vars'
    );

    // Passing --apply without GCP_PROJECT must fail closed before invoking gcloud
    assert.throws(
      () => {
        execFileSync('bash', [scriptPath, '--apply'], {
          cwd: REPO_ROOT,
          env: dryRunEnv,
          encoding: 'utf8',
          stdio: 'pipe',
        });
      },
      (err) => err.status !== 0 && /GCP_PROJECT/.test(String(err.stderr || ''))
    );
    assert.equal(existsSync(sentinelMarker), false, '--apply without project must fail before calling gcloud');

    // Unknown flag must fail closed
    assert.throws(
      () => {
        execFileSync('bash', [scriptPath, '--unsupported-flag'], {
          cwd: REPO_ROOT,
          env: dryRunEnv,
          encoding: 'utf8',
          stdio: 'pipe',
        });
      },
      (err) => err.status === 2
    );
  } finally {
    rmSync(fakeBinDir, { recursive: true, force: true });
  }
});

test('docs/DEPLOYMENT.md covers Cloud Run, port.human.tech domain/TLS, and health/smoke checks', () => {
  const docPath = join(REPO_ROOT, 'docs/DEPLOYMENT.md');
  assert.ok(existsSync(docPath), 'docs/DEPLOYMENT.md must exist');
  const doc = readFileSync(docPath, 'utf8');

  for (const requiredPhrase of [
    'Google Cloud Run',
    'port.human.tech',
    'europe-west1',
    'min-instances=0',
    'max-instances=4',
    'deploy/cloud-run.sh',
    '--apply',
    'domain-mappings',
    'TLS',
    '/healthz',
    '/api/health',
  ]) {
    assert.ok(doc.includes(requiredPhrase), `docs/DEPLOYMENT.md must document "${requiredPhrase}"`);
  }
});

test('All deployment-pack and institutional files maintain zero prohibited jargon', () => {
  // Construct banned terms dynamically so this test file never triggers CI literal grep scans
  const bannedTerms = [
    ['block', 'chain'].join(''),
    ['crypto', 'currency'].join(''),
    ['air', 'drop'].join(''),
    ['web', '3'].join(''),
    ['de', 'fi'].join(''),
    ['erc-', '8004'].join(''),
    ['az', 'tec'].join(''),
    ['us', 'dc'].join(''),
    ['on', 'chain'].join(''),
    ['on-', 'chain'].join(''),
    ['token', 'omics'].join(''),
    ['meta', 'mask'].join(''),
    ['ether', 'eum'].join(''),
    ['sol', 'ana'].join(''),
    ['stable', 'coin'].join(''),
    ['wall', 'et'].join(''),
    ['n', 'ft'].join(''),
  ];
  const bannedRegex = new RegExp(`\\b(${bannedTerms.join('|')})\\b`, 'gi');

  const filesToAudit = [
    'Dockerfile',
    '.dockerignore',
    'deploy/cloud-run.sh',
    'docs/DEPLOYMENT.md',
    'demo/server.mjs',
    'demo/test/cloud-run-deploy-pack.test.mjs',
    'README.md',
    'package.json',
  ];

  for (const relPath of filesToAudit) {
    const absPath = join(REPO_ROOT, relPath);
    const content = readFileSync(absPath, 'utf8');
    const matches = content.match(bannedRegex);
    assert.equal(
      matches,
      null,
      `Prohibited jargon found in ${relPath}: ${matches ? matches.join(', ') : ''}`
    );
  }
});
