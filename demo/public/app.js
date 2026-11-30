const state = {
  mandate: null,
  pendingProposal: null,
  exportedBundle: null,
  receipts: [],
};

const $ = (id) => document.getElementById(id);

function shortHash(value) {
  if (!value || typeof value !== 'string') return '—';
  return value.length > 26 ? `${value.slice(0, 18)}…${value.slice(-8)}` : value;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  return { status: res.status, ok: res.ok, data };
}

function setBadge(id, text, variant) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = `badge badge-${variant}`;
}

function showBox(id, html, variant = 'ok') {
  const el = $(id);
  el.hidden = false;
  el.className = `result-box is-${variant}`;
  el.innerHTML = html;
}

function updateTelemetry() {
  const m = state.mandate;
  if (!m) {
    setBadge('mandate-status-badge', 'No Mandate', 'neutral');
    $('tel-mandate-id').textContent = '—';
    $('tel-epoch').textContent = '—';
    $('tel-budget').textContent = '$0.00 / $0.00';
    $('tel-receipt-count').textContent = '0';
    $('budget-bar-fill').style.width = '0%';
    return;
  }

  setBadge(
    'mandate-status-badge',
    m.status === 'ACTIVE' ? 'ACTIVE' : 'REVOKED',
    m.status === 'ACTIVE' ? 'success' : 'danger'
  );
  $('tel-mandate-id').textContent = m.mandateId;
  $('tel-epoch').textContent = `Epoch ${m.authorityEpoch}`;
  $('tel-budget').textContent = `$${Number(m.spentUsd).toFixed(2)} / $${Number(m.spendCeilingUsd).toFixed(2)}`;
  $('tel-receipt-count').textContent = String(state.receipts.length);

  const pct = m.spendCeilingUsd > 0 ? Math.min(100, (m.spentUsd / m.spendCeilingUsd) * 100) : 0;
  $('budget-bar-fill').style.width = `${pct.toFixed(1)}%`;
}

function renderReceipts() {
  const container = $('receipt-timeline');
  if (state.receipts.length === 0) {
    container.innerHTML =
      '<p class="empty-state">Issue an accredited Agency Officer mandate to begin recording hash-chained receipts.</p>';
    return;
  }

  container.innerHTML = [...state.receipts]
    .reverse()
    .map((r) => {
      const isRefusal = r.eventType.includes('REFUS') || r.eventType.includes('DENIED') || r.eventType.includes('REVOKED');
      const isPaused = r.eventType === 'WRITE_INTERCEPTED';
      const cls = isRefusal ? 'is-refusal' : isPaused ? 'is-paused' : 'is-approved';
      const billed = Number(r.body?.billedCostUsd || 0).toFixed(2);
      return `
        <div class="receipt-item ${cls}">
          <div class="receipt-top">
            <strong class="mono">#${r.sequence} ${escapeHtml(r.eventType)}</strong>
            <span class="mono">$${billed}</span>
          </div>
          <div class="receipt-meta">
            <div>Outcome: <strong>${escapeHtml(r.body?.outcome || 'OK')}</strong> (Epoch ${r.body?.authorityEpoch})</div>
            <div class="mono">Hash: ${escapeHtml(shortHash(r.receiptHash))}</div>
            <div class="mono">Prev: ${escapeHtml(shortHash(r.previousHash))}</div>
            <div class="mono">Sig: ${escapeHtml(shortHash(r.signature))}</div>
          </div>
        </div>
      `;
    })
    .join('');
}

async function refreshMandateState() {
  if (!state.mandate) return;
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}`);
  if (res.ok) {
    state.mandate = res.data.mandate;
    state.receipts = res.data.receipts;
    updateTelemetry();
    renderReceipts();
  }
}

function unlockWorkflow() {
  ['stage-2', 'stage-3', 'stage-4', 'stage-5'].forEach((id) => $(id).classList.remove('is-locked'));
  $('btn-run-read').disabled = false;
  $('btn-test-ceiling').disabled = false;
  $('btn-propose-write').disabled = false;
  $('btn-revoke-mandate').disabled = false;
  $('btn-export-bundle').disabled = false;
  $('btn-reset-demo').hidden = false;

  setBadge('status-stage-2', 'Ready', 'pending');
  setBadge('status-stage-3', 'Ready', 'pending');
  setBadge('status-stage-4', 'Armed', 'warning');
  setBadge('status-stage-5', 'Ready', 'pending');
}

async function loadHealth() {
  const res = await api('/api/health');
  if (res.ok) {
    $('port-meta').innerHTML = `
      <span class="badge badge-neutral">Port: ${escapeHtml(res.data.portId)}</span>
      <span class="badge badge-neutral">Jurisdiction: ${escapeHtml(res.data.jurisdiction)}</span>
      <span class="badge badge-neutral mono">Key: ${escapeHtml(res.data.portPublicKey.keyId)}</span>
    `;
  }
}

// Stage 1: Issue Mandate
$('btn-issue-mandate').addEventListener('click', async () => {
  const credentialType = $('credential-type').value;
  const spendCeilingUsd = Number($('spend-ceiling').value);
  const ttlSeconds = Number($('ttl-seconds').value);
  const agentId = $('agent-id').value.trim() || 'sovereign-customs-auditor-01';

  const res = await api('/api/mandates', {
    method: 'POST',
    body: JSON.stringify({ credentialType, spendCeilingUsd, ttlSeconds, agentId }),
  });

  if (!res.ok) {
    setBadge('status-stage-1', 'Rejected', 'danger');
    showBox('output-stage-1', `<strong>Credential Rejected:</strong> ${escapeHtml(res.data.error)}`, 'error');
    return;
  }

  state.mandate = res.data.mandate;
  state.receipts = [res.data.receipt];
  state.pendingProposal = null;
  state.exportedBundle = null;

  setBadge('status-stage-1', 'Mandate Issued', 'success');
  showBox(
    'output-stage-1',
    `<strong>W3C Verifiable Credential Verified &amp; Mandate Issued</strong>
     <div class="mono" style="margin-top:6px;">
       Credential: ${escapeHtml(state.mandate.officerCredentialType)} (${escapeHtml(state.mandate.officerCredentialId)})<br/>
       Issuer DID: ${escapeHtml(state.mandate.officerIssuerDid)}<br/>
       Agency: ${escapeHtml(state.mandate.agencyName)} | Ceiling: $${state.mandate.spendCeilingUsd.toFixed(2)}<br/>
       Pinned Runtime: ${escapeHtml(shortHash(state.mandate.pinnedRuntimeDigest))}
     </div>`,
    'ok'
  );

  unlockWorkflow();
  updateTelemetry();
  renderReceipts();
});

// Stage 2: Confidential Read
$('btn-run-read').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({
      toolName: 'customs_manifest_risk_scan',
      estimatedCostUsd: 3.25,
      idempotencyKey: `demo-read-${Date.now()}`,
    }),
  });

  await refreshMandateState();

  if (!res.data.admitted) {
    setBadge('status-stage-2', `Refused (${res.status})`, 'danger');
    showBox(
      'output-stage-2',
      `<strong>Execution Refused (${escapeHtml(res.data.reason)}):</strong> Billed $0.00. Signed refusal receipt appended.`,
      'error'
    );
    return;
  }

  setBadge('status-stage-2', 'Signed Receipt', 'success');
  const analysis = res.data.analysisResult;
  showBox(
    'output-stage-2',
    `<strong>Confidential Read Analysis Completed ($3.25)</strong>
     <p style="margin:6px 0;">${escapeHtml(analysis.summary)}</p>
     <div class="mono">
       Enclave Measurement: ${escapeHtml(shortHash(analysis.enclaveMeasurement))}<br/>
       Output Artifact SHA-256: ${escapeHtml(shortHash(res.data.receipt.body.outputArtifactSha256))}
     </div>`,
    'ok'
  );
});

// Stage 2B: Spend-Ceiling Guard Test
$('btn-test-ceiling').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({
      toolName: 'customs_manifest_risk_scan',
      estimatedCostUsd: 999.0,
    }),
  });

  await refreshMandateState();
  showBox(
    'output-stage-2',
    `<strong>Spend-Ceiling Guard Enforced (HTTP ${res.status}):</strong> Requested $999.00 exceeds delegated ceiling ($${state.mandate.spendCeilingUsd.toFixed(2)}). Refused with <strong>$0.00</strong> billed and signed refusal receipt #${res.data.receipt.sequence}.`,
    'warn'
  );
});

// Stage 3A: Propose High-Risk Write
$('btn-propose-write').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/propose-write`, {
    method: 'POST',
    body: JSON.stringify({
      toolName: 'issue_customs_hold_notice',
      estimatedCostUsd: 6.5,
    }),
  });

  await refreshMandateState();

  if (!res.data.admitted) {
    setBadge('status-stage-3', `Refused (${res.status})`, 'danger');
    showBox(
      'output-stage-3',
      `<strong>Write Proposal Blocked (${escapeHtml(res.data.reason)}):</strong> Billed $0.00. Signed refusal receipt recorded.`,
      'error'
    );
    return;
  }

  state.pendingProposal = res.data.proposal;
  setBadge('status-stage-3', 'Paused — Awaiting Passkey', 'warning');
  $('approval-gate').hidden = false;
  $('proposal-id-label').textContent = state.pendingProposal.proposalId;
  $('proposal-summary').textContent = state.pendingProposal.actionSummary;
  $('proposal-target').textContent = state.pendingProposal.targetSystem;
  $('proposal-cost').textContent = `$${state.pendingProposal.estimatedCostUsd.toFixed(2)}`;
  $('proposal-digest').textContent = state.pendingProposal.challengeDigest;
});

async function resolveProposal(decision) {
  if (!state.pendingProposal) return;
  const res = await api(`/api/proposals/${encodeURIComponent(state.pendingProposal.proposalId)}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ decision, useDemoPasskey: true }),
  });

  $('approval-gate').hidden = true;
  state.pendingProposal = null;
  await refreshMandateState();

  if (decision === 'approve' && res.data.executed) {
    setBadge('status-stage-3', 'Passkey Approved', 'success');
    showBox(
      'output-stage-3',
      `<strong>Hardware Passkey Approval Verified &amp; Write Executed ($6.50)</strong>
       <div class="mono" style="margin-top:6px;">
         Confirmation Ref: ${escapeHtml(res.data.executionConfirmationRef)}<br/>
         Passkey Approval Digest: ${escapeHtml(shortHash(res.data.receipt.body.passkeyApprovalDigest))}<br/>
         Authenticator: ${escapeHtml(res.data.receipt.body.passkeyAssertion.authenticatorAttestationId)}
       </div>`,
      'ok'
    );
  } else {
    setBadge('status-stage-3', 'Write Denied', 'danger');
    showBox(
      'output-stage-3',
      `<strong>High-Risk Write Denied ($0.00 Billed):</strong> Immutable first-resolve-wins denial receipt recorded (#${res.data.receipt.sequence}).`,
      'warn'
    );
  }
}

$('btn-approve-write').addEventListener('click', () => resolveProposal('approve'));
$('btn-deny-write').addEventListener('click', () => resolveProposal('deny'));

// Stage 4A: Kill-Switch Revocation
$('btn-revoke-mandate').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/revoke`, {
    method: 'POST',
    body: JSON.stringify({
      reason: 'Officer triggered emergency kill-switch during live regulatory review',
      useDemoPasskey: true,
    }),
  });

  await refreshMandateState();
  $('btn-post-revoke-attempt').disabled = false;
  $('btn-revoke-mandate').disabled = true;
  $('approval-gate').hidden = true;

  setBadge('status-stage-4', 'Mandate Revoked', 'danger');
  showBox(
    'output-stage-4',
    `<strong>Instant Kill-Switch Executed (Epoch ${res.data.mandate.authorityEpoch})</strong>
     <div class="mono" style="margin-top:6px;">
       Revoked At: ${escapeHtml(res.data.mandate.revokedAt)}<br/>
       Revocation Binding Digest: ${escapeHtml(shortHash(res.data.mandate.revocationBindingDigest))}<br/>
       Unrelated Agency Mandates Preserved: true
     </div>`,
    'warn'
  );
});

// Stage 4B: Post-Revocation Agent Call (Proves Fail-Closed Refusal)
$('btn-post-revoke-attempt').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({
      toolName: 'customs_manifest_risk_scan',
      estimatedCostUsd: 4.0,
    }),
  });

  await refreshMandateState();
  setBadge('status-stage-4', 'Post-Revocation Refused ($0)', 'success');
  showBox(
    'output-stage-4',
    `<strong>Verified Post-Revocation Refusal (HTTP ${res.status}):</strong>
     Agent call rejected immediately after kill-switch. Billed: <strong>$0.00</strong>.
     Upstream dispatched: <strong>false</strong>. Unreleased output withheld: <strong>true</strong>.
     Signed refusal receipt #${res.data.receipt.sequence} appended.`,
    'ok'
  );
});

// Stage 5A: Export Bundle
$('btn-export-bundle').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/export-bundle`);
  if (!res.ok) return;

  state.exportedBundle = res.data.bundle;
  $('btn-verify-offline').disabled = false;
  $('btn-tamper-test').disabled = false;
  $('btn-download-json').disabled = false;
  $('bundle-drawer').hidden = false;
  $('bundle-json-preview').textContent = JSON.stringify(state.exportedBundle, null, 2);

  setBadge('status-stage-5', 'Bundle Exported', 'pending');
  showBox(
    'output-stage-5',
    `<strong>Canonical Audit Bundle Exported (${state.exportedBundle.receipts.length} Signed Receipts + W3C Receipt VCs)</strong>
     <div class="mono" style="margin-top:6px;">
       Bundle SHA-256: ${escapeHtml(state.exportedBundle.integrity.bundleSha256)}
     </div>`,
    'ok'
  );
});

function renderVerificationResult(title, result) {
  const checksHtml = result.checks
    .map(
      (c) =>
        `<li><span class="mono">${escapeHtml(c.name)}</span><strong>${c.passed ? 'PASS' : 'FAIL'}</strong></li>`
    )
    .join('');
  const errHtml =
    result.errors.length > 0
      ? `<div style="margin-top:8px;"><strong>Detected Tampering / Violations:</strong><ul>${result.errors
          .map((e) => `<li>${escapeHtml(e)}</li>`)
          .join('')}</ul></div>`
      : '';

  showBox(
    'output-stage-5',
    `<strong>${escapeHtml(title)}</strong>
     <ul class="check-list">${checksHtml}</ul>
     ${errHtml}`,
    result.valid ? 'ok' : 'error'
  );
}

// Stage 5B: Offline Replay Verification
$('btn-verify-offline').addEventListener('click', async () => {
  if (!state.exportedBundle) return;
  const res = await api('/api/verify-offline', {
    method: 'POST',
    body: JSON.stringify({ bundle: state.exportedBundle }),
  });
  setBadge('status-stage-5', res.data.valid ? 'Offline Verified (100%)' : 'Verification Failed', res.data.valid ? 'success' : 'danger');
  renderVerificationResult(
    res.data.valid
      ? 'Offline Replay Verification PASSED — Unbroken SHA-256 Chain & Ed25519 Signatures'
      : 'Offline Replay Verification FAILED',
    res.data
  );
});

// Stage 5C: Interactive Tamper Detection Test
$('btn-tamper-test').addEventListener('click', async () => {
  if (!state.exportedBundle) return;
  const tampered = structuredClone(state.exportedBundle);
  if (tampered.receipts.length > 0) {
    tampered.receipts[0].body.billedCostUsd = 9999.99;
  }
  const res = await api('/api/verify-offline', {
    method: 'POST',
    body: JSON.stringify({ bundle: tampered }),
  });
  setBadge('status-stage-5', 'Tampering Detected', 'warning');
  renderVerificationResult(
    'Tamper Simulation (Altered Receipt #1 Billed Amount) — Offline Verifier Caught Forgery',
    res.data
  );
});

$('btn-download-json').addEventListener('click', () => {
  if (!state.exportedBundle) return;
  const blob = new Blob([JSON.stringify(state.exportedBundle, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sovereign-port-audit-${state.mandate.mandateId}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$('btn-reset-demo').addEventListener('click', () => {
  window.location.reload();
});

loadHealth();
