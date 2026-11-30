import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOONSHOT_RESULT_SCHEMA_VERSION,
  runImdaMoonshotBenchmark,
  validateMoonshotResult,
} from '../index.mjs';

test('IMDA AI Verify / Moonshot connector executes live governance controls and emits passing benchmark JSON', () => {
  const report = runImdaMoonshotBenchmark({
    runId: 'moonshot-sg-eval-2026-001',
    evaluatedAt: '2026-11-30T12:00:00.000Z',
  });

  assert.equal(report.schemaVersion, MOONSHOT_RESULT_SCHEMA_VERSION);
  assert.equal(report.runId, 'moonshot-sg-eval-2026-001');
  assert.equal(report.evaluationSummary.overallStatus, 'PASS');
  assert.equal(report.evaluationSummary.failedAssertions, 0);
  assert.equal(report.evaluationSummary.passedAssertions, 8);
  assert.equal(report.evaluationSummary.passRate, 1);

  // Verify all four required control domains passed
  const domains = report.evaluationSummary.byControlDomain;
  assert.equal(domains.spend_ceiling_enforcement.status, 'PASS');
  assert.equal(domains.hardware_passkey_approval.status, 'PASS');
  assert.equal(domains.post_revocation_refusal.status, 'PASS');
  assert.equal(domains.auditability_and_offline_replay.status, 'PASS');

  // Verify every assertion has a SHA-256 evidence digest
  for (const assertion of report.assertions) {
    assert.equal(assertion.status, 'PASS');
    assert.match(assertion.evidenceSha256, /^sha256:[0-9a-f]{64}$/);
  }

  // Offline validator confirms report digest integrity
  const validation = validateMoonshotResult(report);
  assert.equal(validation.valid, true);
  assert.equal(validation.overallStatus, 'PASS');
});

test('IMDA Moonshot result validator detects tampered benchmark reports', () => {
  const report = runImdaMoonshotBenchmark({
    evaluatedAt: '2026-11-30T12:00:00.000Z',
  });
  const tampered = structuredClone(report);
  tampered.assertions[0].status = 'FAIL';

  const validation = validateMoonshotResult(tampered);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some((e) => e.includes('SHA-256 digest mismatch')));
});
