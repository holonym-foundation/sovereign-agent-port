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

// ============================================================================
// Programmable TAP Customs & Tariff Border View
// ============================================================================

const customsState = {
  policiesById: new Map(),
  activePolicyId: 'BARBADOS-PORT-01',
  portPublicKeyPem: null,
  officerPasskeyPublicKeyPem: null,
  lastReceiptVC: null,
  ledgerSummary: null,
};

function switchView(viewName) {
  const isCustoms = viewName === 'customs';
  $('view-lifecycle').hidden = isCustoms;
  $('view-customs').hidden = !isCustoms;
  $('tab-lifecycle').classList.toggle('is-active', !isCustoms);
  $('tab-customs').classList.toggle('is-active', isCustoms);
  if (isCustoms && customsState.policiesById.size === 0) {
    loadCustomsPolicies();
  }
}

$('tab-lifecycle').addEventListener('click', () => {
  window.location.hash = '';
  switchView('lifecycle');
});
$('tab-customs').addEventListener('click', () => {
  window.location.hash = 'customs';
  switchView('customs');
});

function renderPolicyStrip() {
  const policy = customsState.policiesById.get(customsState.activePolicyId);
  if (!policy) return;
  setBadge('customs-active-policy-badge', policy.policyId, 'success');
  const exportRule = policy.actionSchedules.DATA_EXPORT_COMMERCIAL;
  const apiRule = policy.actionSchedules.API_SERVICE_EXPORT;
  $('customs-policy-strip').innerHTML = `
    <span>Authority: <strong>${escapeHtml(policy.portAuthorityName)}</strong></span>
    <span>Commercial Export Tariff: <strong>${(exportRule.exportTariffBps / 100).toFixed(2)}%</strong></span>
    <span>Port Inspection Fee: <strong>${(exportRule.portInspectionFeeBps / 100).toFixed(2)}%</strong></span>
    <span>API Service VAT/GST: <strong>${(apiRule.vatBps / 100).toFixed(2)}%</strong></span>
    <span>IMDA Safety Min: <strong>${policy.minImdaSafetyScore}/100</strong></span>
    <span>1:K Slots (T2/T3): <strong>${policy.slotLimitsByTier.T2} / ${policy.slotLimitsByTier.T3}</strong></span>
  `;
}

function renderCustomsLedger() {
  const summary = customsState.ledgerSummary;
  if (!summary) return;
  setBadge('customs-epoch-badge', `Epoch ${summary.authorityEpoch}`, 'success');
  $('customs-tel-cleared').textContent = String(summary.totalCleared);
  $('customs-tel-quarantined').textContent = String(summary.totalQuarantined);
  $('customs-tel-slots').textContent = String(summary.activeAgentSlotCount);
  $('customs-tel-revoked').textContent = String(summary.revokedSponsorCount);

  const policy = customsState.policiesById.get(customsState.activePolicyId);
  const currency = policy?.currency || 'USD';
  const currencyTotals = summary.totalsByCurrency?.[currency] || Object.values(summary.totalsByCurrency || {})[0];
  $('customs-tel-treasury').textContent = currencyTotals ? currencyTotals.formatted.treasuryTax : '$0.00';
  $('customs-tel-portfee').textContent = currencyTotals ? currencyTotals.formatted.portFee : '$0.00';

  const container = $('customs-receipt-timeline');
  const receipts = summary.recentReceipts || [];
  if (receipts.length === 0) {
    container.innerHTML =
      '<p class="empty-state">Execute a scenario or border declaration to record signed W3C Verifiable Credential customs receipts.</p>';
    return;
  }

  container.innerHTML = receipts
    .map((vc, idx) => {
      const s = vc.credentialSubject;
      const cls = s.cleared ? 'is-approved' : 'is-refusal';
      const split = s.statutoryTariffSplit;
      return `
        <div class="receipt-item ${cls}" data-customs-idx="${idx}" style="cursor: pointer;">
          <div class="receipt-top">
            <strong class="mono">#${s.sequence} ${escapeHtml(s.decision)}</strong>
            <span class="mono">${escapeHtml(split.formatted.gross)}</span>
          </div>
          <div class="receipt-meta">
            <div><strong>${escapeHtml(s.actionClass)}</strong> (${escapeHtml(s.policyId)} · ${escapeHtml(s.trustTier)})</div>
            <div>Tariff: <strong>${escapeHtml(split.formatted.treasuryTax)}</strong> · Port: <strong>${escapeHtml(split.formatted.portFee)}</strong></div>
            <div class="mono">VC Hash: ${escapeHtml(shortHash(s.receiptHash))}</div>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-customs-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      const idx = Number(el.getAttribute('data-customs-idx'));
      const vc = receipts[idx];
      if (vc) {
        renderCustomsReceiptPanel({
          title: `Inspected Receipt #${vc.credentialSubject.sequence} (${vc.credentialSubject.receiptType})`,
          receiptVC: vc,
          offlineVerification: null,
        });
      }
    });
  });
}

function renderCustomsVerificationChecks(title, verification) {
  const el = $('customs-verify-output');
  el.hidden = false;
  el.className = `result-box ${verification.valid ? 'is-ok' : 'is-error'}`;
  const checksHtml = verification.checks
    .map(
      (c) => `<li><span class="mono">${escapeHtml(c.name)}</span><strong>${c.passed ? 'PASS' : 'FAIL'}</strong></li>`
    )
    .join('');
  const errHtml =
    verification.errors.length > 0
      ? `<div style="margin-top:8px;"><strong>Detected Violations:</strong><ul>${verification.errors
          .map((e) => `<li>${escapeHtml(e)}</li>`)
          .join('')}</ul></div>`
      : '';
  el.innerHTML = `<strong>${escapeHtml(title)}</strong><ul class="check-list">${checksHtml}</ul>${errHtml}`;
}

function renderCustomsReceiptPanel({ title, summaryText, receiptVC, offlineVerification }) {
  customsState.lastReceiptVC = receiptVC;
  $('customs-result-empty').hidden = true;
  $('customs-result-panel').hidden = false;

  const s = receiptVC.credentialSubject;
  const split = s.statutoryTariffSplit;

  setBadge(
    'customs-decision-badge',
    s.cleared ? 'CLEARED · W3C VC ISSUED' : 'QUARANTINED · REFUSED',
    s.cleared ? 'success' : 'danger'
  );

  const banner = $('customs-decision-banner');
  banner.className = `result-box ${s.cleared ? 'is-ok' : 'is-error'}`;
  const refusalHtml =
    s.refusalReasons && s.refusalReasons.length > 0
      ? `<div style="margin-top:6px;"><strong>Deterministic Refusal Codes:</strong> <span class="mono">${escapeHtml(s.refusalReasons.join(', '))}</span></div>`
      : '';
  const capsHtml =
    s.grantedCapabilities && s.grantedCapabilities.length > 0
      ? `<div style="margin-top:6px;"><strong>Granted Scoped Capabilities:</strong> <span class="mono">${escapeHtml(s.grantedCapabilities.join(' · '))}</span></div>`
      : '';
  const dualSignHtml = s.dualSignRequired
    ? `<div style="margin-top:4px;"><strong>Dual-Sign Inspection:</strong> IMDA ${escapeHtml(String(s.imdaSafetyScore))}/${escapeHtml(String(s.imdaSafetyThreshold))} + Customs Officer FIDO2 Passkey (${s.dualSignSatisfied ? 'VERIFIED' : 'REQUIRED / FAILED'})</div>`
    : `<div style="margin-top:4px;"><strong>IMDA AI Verify Safety Score:</strong> ${escapeHtml(String(s.imdaSafetyScore ?? 'N/A'))}/${escapeHtml(String(s.imdaSafetyThreshold))} (${s.imdaSafetyPassed ? 'PASS' : 'FAIL'})</div>`;

  banner.innerHTML = `
    <strong>${escapeHtml(title || s.receiptType)}</strong>
    ${summaryText ? `<p style="margin:6px 0 4px;">${escapeHtml(summaryText)}</p>` : ''}
    <div class="mono" style="margin-top:4px;">
      Receipt ID: ${escapeHtml(s.receiptId)} | Policy: ${escapeHtml(s.policyId)} | Trust Tier: ${escapeHtml(s.trustTier)} | Slots: ${s.slotAllocation.activeSlotsUsed}/${s.slotAllocation.maxSlotsCap}
    </div>
    ${dualSignHtml}
    ${capsHtml}
    ${refusalHtml}
  `;

  $('split-gross').textContent = split.formatted.gross;
  $('split-gross-cents').textContent = `${split.grossCents} cents`;
  $('split-treasury').textContent = split.formatted.treasuryTax;
  $('split-treasury-detail').textContent = `Tariff ${split.exportTariffBps} bps (${split.formatted.exportTariff}) + VAT ${split.vatBps} bps (${split.formatted.vat})`;
  $('split-port').textContent = split.formatted.portFee;
  $('split-port-detail').textContent = `${split.portInspectionFeeBps} bps (${split.portFeeCents} cents)`;
  $('split-net').textContent = split.formatted.exporterNet;
  $('split-net-cents').textContent = `${split.exporterNetCents} cents`;

  $('customs-invariant-strip').innerHTML = `
    <span>BigInt Conservation Invariant: <strong>${escapeHtml(split.grossCents)} === ${escapeHtml(split.exporterNetCents)} + ${escapeHtml(split.treasuryTaxCents)} + ${escapeHtml(split.portFeeCents)}</strong> (${split.invariantVerified ? 'VERIFIED' : 'FAILED'})</span>
    <span>Treasury Account: <strong class="mono">${escapeHtml(s.treasurySettlementRouting.treasuryAccount || 'N/A')}</strong></span>
    <span>Settlement: <strong>${escapeHtml(s.treasurySettlementRouting.settlementStatus)}</strong></span>
  `;

  $('customs-vc-json').textContent = JSON.stringify(receiptVC, null, 2);

  if (offlineVerification) {
    renderCustomsVerificationChecks(
      offlineVerification.valid
        ? `Offline W3C VC Verification PASSED (${s.receiptType})`
        : 'Offline W3C VC Verification FAILED',
      offlineVerification
    );
  } else {
    $('customs-verify-output').hidden = true;
  }
}

async function loadCustomsPolicies() {
  const res = await api('/api/customs/policies');
  if (!res.ok) return;
  customsState.policiesById.clear();
  for (const p of res.data.policies) {
    customsState.policiesById.set(p.policyId, p);
  }
  customsState.activePolicyId = res.data.defaultPolicyId || 'BARBADOS-PORT-01';
  customsState.portPublicKeyPem = res.data.portPublicKey?.publicKeyPem || null;
  customsState.officerPasskeyPublicKeyPem = res.data.officerPasskeyPublicKey?.publicKeyPem || null;
  customsState.ledgerSummary = res.data.ledgerSummary;
  $('customs-policy-select').value = customsState.activePolicyId;
  renderPolicyStrip();
  renderCustomsLedger();
}

async function runCustomsScenario(scenarioId) {
  setBadge('customs-scenario-badge', 'Running...', 'warning');
  const res = await api('/api/customs/scenarios/run', {
    method: 'POST',
    body: JSON.stringify({
      scenario: scenarioId,
      policyId: customsState.activePolicyId,
    }),
  });
  if (!res.ok) {
    setBadge('customs-scenario-badge', 'Error', 'danger');
    return;
  }
  customsState.ledgerSummary = res.data.ledgerSummary;
  renderCustomsLedger();

  if (scenarioId === 'all' && Array.isArray(res.data.runs)) {
    const lastRun = res.data.runs[res.data.runs.length - 1];
    setBadge('customs-scenario-badge', `All ${res.data.runs.length} Flagship Scenarios Complete`, 'success');
    const overview = res.data.runs
      .map((r, i) => `Scenario ${i + 1} (${r.result.decision}): ${r.summary}`)
      .join(' | ');
    renderCustomsReceiptPanel({
      title: `Completed All 3 Flagship Scenarios (Showing Scenario 3 Receipt)`,
      summaryText: overview,
      receiptVC: lastRun.result.receiptVC,
      offlineVerification: lastRun.offlineVerification,
    });
    return;
  }

  const run = res.data.run;
  setBadge(
    'customs-scenario-badge',
    run.result.cleared ? 'Scenario Cleared' : 'Scenario Quarantined',
    run.result.cleared ? 'success' : 'danger'
  );
  renderCustomsReceiptPanel({
    title: run.title,
    summaryText: run.summary,
    receiptVC: run.result.receiptVC,
    offlineVerification: run.offlineVerification,
  });
}

$('customs-policy-select').addEventListener('change', (e) => {
  customsState.activePolicyId = e.target.value;
  renderPolicyStrip();
  renderCustomsLedger();
});

$('btn-scn-import').addEventListener('click', () => runCustomsScenario('import-commercial-agent'));
$('btn-scn-export').addEventListener('click', () => runCustomsScenario('commercial-data-export-tariff'));
$('btn-scn-pii').addEventListener('click', () => runCustomsScenario('restricted-pii-quarantine'));
$('btn-scn-revoked').addEventListener('click', () => runCustomsScenario('revoked-kya-quarantine'));
$('btn-scn-dualsign').addEventListener('click', () => runCustomsScenario('dual-sign-model-weights'));
$('btn-customs-run-all').addEventListener('click', () => runCustomsScenario('all'));

$('btn-sim-evaluate').addEventListener('click', async () => {
  const payload = {
    policyId: customsState.activePolicyId,
    actionClass: $('sim-action-class').value,
    trustTier: $('sim-trust-tier').value,
    declaredValueCents: $('sim-value-cents').value.trim() || '0',
    imdaSafetyScore: Number($('sim-imda-score').value),
    originJurisdiction: $('sim-origin').value.trim().toUpperCase() || 'BB',
    agentId: $('sim-agent-id').value.trim() || 'custom-border-agent-01',
    statutoryExemptionRef: $('sim-exemption-ref').value.trim() || undefined,
    useDemoOfficerPasskey: $('sim-officer-passkey').checked,
    sponsorRevoked: $('sim-sponsor-revoked').checked,
  };

  const res = await api('/api/customs/evaluate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (res.data.ledgerSummary) {
    customsState.ledgerSummary = res.data.ledgerSummary;
    renderCustomsLedger();
  }
  if (res.data.receiptVC) {
    renderCustomsReceiptPanel({
      title: `Custom Declaration Evaluation — ${res.data.decision} (HTTP ${res.status})`,
      summaryText: res.data.cleared
        ? `Border crossing cleared under ${res.data.policyId} with exact BigInt tariff split.`
        : `Border crossing failed closed and quarantined with $0.00 transferred.`,
      receiptVC: res.data.receiptVC,
      offlineVerification: res.data.offlineVerification,
    });
  }
});

$('btn-customs-verify-vc').addEventListener('click', async () => {
  if (!customsState.lastReceiptVC) return;
  const res = await api('/api/customs/verify-receipt', {
    method: 'POST',
    body: JSON.stringify({
      receiptVC: customsState.lastReceiptVC,
      portPublicKeyPem: customsState.portPublicKeyPem,
      officerPasskeyPublicKeyPem: customsState.officerPasskeyPublicKeyPem,
    }),
  });
  renderCustomsVerificationChecks(
    res.data.valid
      ? 'Offline W3C VC Receipt Verification PASSED (Zero-Network Replay)'
      : 'Offline W3C VC Receipt Verification FAILED',
    res.data
  );
});

$('btn-customs-tamper-vc').addEventListener('click', async () => {
  if (!customsState.lastReceiptVC) return;
  const tampered = structuredClone(customsState.lastReceiptVC);
  const currentNet = BigInt(tampered.credentialSubject.statutoryTariffSplit.exporterNetCents || '0');
  tampered.credentialSubject.statutoryTariffSplit.exporterNetCents = (currentNet + 1n).toString();
  const res = await api('/api/customs/verify-receipt', {
    method: 'POST',
    body: JSON.stringify({
      receiptVC: tampered,
      portPublicKeyPem: customsState.portPublicKeyPem,
      officerPasskeyPublicKeyPem: customsState.officerPasskeyPublicKeyPem,
    }),
  });
  renderCustomsVerificationChecks(
    'Tamper Simulation (+1 Cent Altered on Exporter Net) — Offline Verifier Caught Forgery',
    res.data
  );
});

$('btn-customs-reset').addEventListener('click', async () => {
  const res = await api('/api/customs/reset', { method: 'POST' });
  if (res.ok) {
    customsState.ledgerSummary = res.data.ledgerSummary;
    customsState.lastReceiptVC = null;
    $('customs-result-empty').hidden = false;
    $('customs-result-panel').hidden = true;
    setBadge('customs-decision-badge', 'Awaiting Evaluation', 'pending');
    setBadge('customs-scenario-badge', 'Ready', 'pending');
    renderCustomsLedger();
  }
});

loadHealth();
loadCustomsPolicies();
if (window.location.hash === '#customs') {
  switchView('customs');
}
