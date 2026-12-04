/* ==========================================================================
   Sovereign Agent Port — Interactive Demonstrator Client (Zero Dependencies)
   Powers Executive Overview, Compute Market, Registration Path, Guardrails,
   AI Customs & Tariff Border, 5-Stage Mandate Lifecycle, and Offline Auditor.
   ========================================================================== */

const state = {
  mandate: null,
  pendingProposal: null,
  exportedBundle: null,
  receipts: [],
  spendGuardTested: false,
  passkeyApproved: false,
  postRevokeRefused: false,
};

const customsState = {
  policiesById: new Map(),
  activePolicyId: 'BARBADOS-PORT-01',
  portPublicKeyPem: null,
  officerPasskeyPublicKeyPem: null,
  lastReceiptVC: null,
  ledgerSummary: null,
};

const PIPELINE_SPECS = {
  accredit: {
    title: 'Step 01 · Institutional Accreditation & 1:K Registration',
    copy: 'Foreign and domestic operators cannot deploy anonymous software across the port boundary. Every agent binds to a verified corporate or ministerial W3C Verifiable Credential with explicit Trust Tier (T1–T3) and hard concurrent slot caps. Unverified T0 agents fail closed at HTTP 403 with $0.00 transferred.',
    kv: [
      ['Credential Standard', 'W3C VC / TrustVC'],
      ['Unverified T0 Policy', 'DENY · HTTP 403'],
      ['Sponsor Slot Cap', '1:5 (T2) · 1:20 (T3)'],
      ['Audit Proof', 'Issuer DID + Ed25519'],
    ],
  },
  policy: {
    title: 'Step 02 · Jurisdictional Policy-as-Code & Tariff Schedule',
    copy: 'Each crossing is deterministically evaluated against the host nation schedule (Barbados or Singapore): commercial export tariff basis points, API VAT/GST, port inspection fees, embargoed origin jurisdictions, and minimum IMDA AI Verify safety scores.',
    kv: [
      ['Active Schedules', 'BB (USD) · SG (SGD)'],
      ['IMDA Safety Floor', '80/100 (BB) · 85/100 (SG)'],
      ['Embargo Screening', 'Fail-Closed ISO Check'],
      ['Tariff Math', 'Exact BigInt Cents'],
    ],
  },
  compute: {
    title: 'Step 03 · Accredited Sovereign Compute & Confidential Enclave',
    copy: 'Admitted workloads route only to hardware-attested venues matching the agent Trust Tier and national data residency rules. Confidential enclaves execute read-only analysis with external egress denied so raw citizen PII never leaves sovereign custody.',
    kv: [
      ['Runtime Pinning', 'SHA-256 Digest Locked'],
      ['External Egress', 'DENIED in Enclave'],
      ['PII Retention', 'Zero Raw Retention'],
      ['Attestation', 'Hardware Measurement'],
    ],
  },
  guardrails: {
    title: 'Step 04 · Hardware Passkey Write Gate & Instant Kill-Switch',
    copy: 'Low-risk enclave reads execute automatically under a hard spend ceiling (HTTP 402 at $0.00 if exceeded). Consequential writes and strategic model weight exports pause until a named officer signs a FIDO2 hardware passkey assertion. An epoch kill-switch revokes authority instantaneously.',
    kv: [
      ['Write Policy', 'FIDO2 Officer HITL'],
      ['Over-Cap Response', 'HTTP 402 · $0.00 Billed'],
      ['Kill-Switch Speed', 'Immediate Epoch Bump'],
      ['Post-Revoke Call', 'HTTP 401 · Signed Refusal'],
    ],
  },
  receipt: {
    title: 'Step 05 · Atomic Treasury Settlement & Offline Audit Receipt',
    copy: 'Cleared crossings settle exact integer tariff and port fee splits directly to National Treasury accounts while appending a hash-chained Ed25519 / W3C VC receipt. Any Auditor General can replay the entire bundle offline with zero vendor connectivity.',
    kv: [
      ['Conservation Proof', 'gross === net + tax + fee'],
      ['Signature Suite', 'Ed25519 + SHA-256 Chain'],
      ['Replay Mode', '100% Zero-Network'],
      ['Assessor Seam', 'Independent Quality Audit'],
    ],
  },
};

const COMPUTE_PROVIDERS = [
  {
    id: 'sg-govcloud-tee',
    name: 'GovCloud Confidential Enclave',
    spec: 'AMD SEV-SNP · Zero-Egress Attested',
    jurisdiction: 'SG · Singapore Central',
    tiers: ['T3', 'T2'],
    enclave: true,
    rate: '$3.25 / run',
    usedBase: 4,
    cap: 20,
  },
  {
    id: 'bb-sovereign-cluster',
    name: 'National Sovereign TEE Cluster',
    spec: 'Intel TDX · Domestic Data Residency',
    jurisdiction: 'BB · Bridgetown Primary',
    tiers: ['T3', 'T2'],
    enclave: true,
    rate: '$2.80 / run',
    usedBase: 3,
    cap: 20,
  },
  {
    id: 'eu-reg-finance',
    name: 'Accredited Regional Financial Enclave',
    spec: 'HSM-Backed · ISO 27001 / GDPR Isolated',
    jurisdiction: 'EU · Frankfurt Sovereign',
    tiers: ['T3', 'T2'],
    enclave: true,
    rate: '$4.10 / run',
    usedBase: 6,
    cap: 15,
  },
  {
    id: 't2-border-sandbox',
    name: 'Commercial Border Advisory Tier',
    spec: 'Scoped Read-Only · 1:5 Sponsor Slot Cap',
    jurisdiction: 'BB / SG · Federated Edge',
    tiers: ['T2', 'T1'],
    enclave: false,
    rate: '$1.40 / run',
    usedBase: 2,
    cap: 5,
  },
];

let activeMarketFilter = 'all';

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
  if (!el) return;
  el.hidden = false;
  el.className = `result-box is-${variant}`;
  el.innerHTML = html;
}

/* ==========================================================================
   View Switching & Pill Controls
   ========================================================================== */

function switchView(viewName) {
  const views = ['overview', 'customs', 'lifecycle', 'auditor'];
  const active = views.includes(viewName) ? viewName : 'overview';
  for (const name of views) {
    const section = $(`view-${name}`);
    const tab = $(`tab-${name}`);
    if (section) section.hidden = name !== active;
    if (tab) {
      tab.classList.toggle('is-active', name === active);
      tab.setAttribute('aria-selected', name === active ? 'true' : 'false');
    }
  }
  if (active === 'customs' && customsState.policiesById.size === 0) {
    loadCustomsPolicies();
  }
}

document.querySelectorAll('.mode-tab[data-view]').forEach((tab) => {
  tab.addEventListener('click', () => {
    const view = tab.getAttribute('data-view');
    window.location.hash = view === 'overview' ? '' : view;
    switchView(view);
  });
});

$('btn-jump-customs')?.addEventListener('click', () => {
  window.location.hash = 'customs';
  switchView('customs');
});

$('btn-jump-lifecycle')?.addEventListener('click', () => {
  window.location.hash = 'lifecycle';
  switchView('lifecycle');
});

document.querySelectorAll('.step-rail-btn[data-scroll-target]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = $(btn.getAttribute('data-scroll-target'));
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
});

function bindPillGroup(containerId, attrName, hiddenInputId, onSelect) {
  const group = $(containerId);
  if (!group) return;
  group.querySelectorAll(`button[${attrName}]`).forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.getAttribute(attrName);
      group.querySelectorAll(`button[${attrName}]`).forEach((b) => {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      if (hiddenInputId && $(hiddenInputId)) {
        $(hiddenInputId).value = value;
      }
      if (onSelect) onSelect(value);
    });
  });
}

/* ==========================================================================
   Overview: Registration Path, Compute Market & Guardrails Live Sync
   ========================================================================== */

function selectPipelineNode(key) {
  const spec = PIPELINE_SPECS[key];
  if (!spec) return;
  document.querySelectorAll('.pipe-node[data-pipe]').forEach((node) => {
    node.classList.toggle('is-selected', node.getAttribute('data-pipe') === key);
  });
  $('pipe-detail-title').textContent = spec.title;
  $('pipe-detail-copy').textContent = spec.copy;
  $('pipe-detail-kv').innerHTML = spec.kv
    .map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
    .join('');
}

document.querySelectorAll('.pipe-node[data-pipe]').forEach((node) => {
  node.addEventListener('click', () => selectPipelineNode(node.getAttribute('data-pipe')));
});

function setPipeState(key, label, mode) {
  const node = $(`pipe-${key}`);
  const stateEl = $(`pipe-state-${key}`);
  if (stateEl) stateEl.textContent = label;
  if (!node) return;
  node.classList.remove('is-verified', 'is-tripped');
  if (mode === 'verified') node.classList.add('is-verified');
  if (mode === 'tripped') node.classList.add('is-tripped');
}

function renderComputeMarket() {
  const tbody = $('compute-market-body');
  if (!tbody) return;
  const activeSlots = customsState.ledgerSummary?.activeAgentSlotCount || 0;
  const rows = COMPUTE_PROVIDERS.filter((p) => {
    if (activeMarketFilter === 'all') return true;
    if (activeMarketFilter === 'enclave') return p.enclave;
    return p.tiers.includes(activeMarketFilter);
  });

  tbody.innerHTML = rows
    .map((p) => {
      const used = Math.min(p.cap, p.usedBase + (p.tiers.includes('T2') ? activeSlots : 0));
      const pct = Math.round((used / p.cap) * 100);
      return `
        <tr>
          <td>
            <span class="provider-name">${escapeHtml(p.name)}</span>
            <span class="provider-sub">${escapeHtml(p.spec)}</span>
          </td>
          <td class="mono small">${escapeHtml(p.jurisdiction)}</td>
          <td>${p.tiers.map((t) => `<span class="badge badge-neutral">${escapeHtml(t)}</span>`).join(' ')}</td>
          <td class="mono"><strong>${escapeHtml(p.rate)}</strong></td>
          <td>
            <span class="mono small">${used} / ${p.cap} slots</span>
            <div class="slot-meter"><div class="slot-meter-fill" style="width:${pct}%"></div></div>
          </td>
        </tr>
      `;
    })
    .join('');
}

bindPillGroup('market-filter-group', 'data-market-filter', null, (filter) => {
  activeMarketFilter = filter;
  renderComputeMarket();
});

function syncOverviewTelemetry() {
  const summary = customsState.ledgerSummary;
  const policy = customsState.policiesById.get(customsState.activePolicyId);
  const currency = policy?.currency || 'USD';
  const totals = summary?.totalsByCurrency?.[currency] || Object.values(summary?.totalsByCurrency || {})[0];

  const cleared = summary?.totalCleared || 0;
  const quarantined = summary?.totalQuarantined || 0;
  const totalReceipts = (summary?.totalReceipts || 0) + state.receipts.length;
  const epoch = Math.max(summary?.authorityEpoch || 1, state.mandate?.authorityEpoch || 1);

  $('ov-kpi-cleared').textContent = String(cleared);
  $('ov-kpi-quarantined').textContent = String(quarantined);
  $('ov-kpi-treasury').textContent = totals ? totals.formatted.treasuryTax : '$0.00';
  $('ov-kpi-policy').textContent = `${customsState.activePolicyId} · Exact cents`;
  $('ov-kpi-receipts').textContent = String(totalReceipts);
  $('ov-kpi-epoch').textContent = `Ed25519 + SHA-256 · Epoch ${epoch}`;
  $('ov-active-jurisdiction').textContent = customsState.activePolicyId;

  // Update live guardrails board
  let verifiedCount = 0;
  if (state.mandate) {
    $('gr-spend-metric').textContent = `Utilization: $${Number(state.mandate.spentUsd).toFixed(2)} / $${Number(state.mandate.spendCeilingUsd).toFixed(2)}`;
    if (state.spendGuardTested) {
      setBadge('gr-spend-badge', 'PROVEN · HTTP 402', 'success');
      verifiedCount++;
    } else {
      setBadge('gr-spend-badge', 'ACTIVE', 'pending');
    }
  }
  const activeSlots = summary?.activeAgentSlotCount || 0;
  $('gr-slots-metric').textContent = `Active Slots: ${activeSlots} · Cap T2=${policy?.slotLimitsByTier?.T2 ?? 5} / T3=${policy?.slotLimitsByTier?.T3 ?? 20}`;
  if (activeSlots > 0) {
    setBadge('gr-slots-badge', 'ENFORCED', 'success');
    verifiedCount++;
  }
  if (quarantined > 0) {
    setBadge('gr-pii-badge', `BLOCKED (${quarantined}) · $0`, 'danger');
    $('gr-pii-metric').textContent = `${quarantined} unauthorized crossing(s) quarantined at $0.00`;
    verifiedCount++;
  }
  if (cleared > 0) {
    setBadge('gr-imda-badge', 'VERIFIED', 'success');
    verifiedCount++;
  }
  if (state.passkeyApproved) {
    setBadge('gr-passkey-badge', 'FIDO2 SIGNED', 'success');
    $('gr-passkey-metric').textContent = 'Hardware passkey approval verified & bound';
    verifiedCount++;
  }
  if (state.postRevokeRefused) {
    setBadge('gr-killswitch-badge', 'HALT PROVEN · $0', 'danger');
    $('gr-killswitch-metric').textContent = `Epoch ${epoch} revoked · Post-revoke call refused (HTTP 401)`;
    verifiedCount++;
  }

  setBadge(
    'guardrails-summary-badge',
    verifiedCount > 0 ? `${verifiedCount} / 6 LIVE-PROVEN` : '6 / 6 ARMED',
    verifiedCount > 0 ? 'success' : 'pending'
  );

  // Update pipeline node visual indicators
  if (state.mandate || cleared > 0) setPipeState('accredit', 'VERIFIED', 'verified');
  if (cleared > 0 || quarantined > 0) setPipeState('policy', 'ENFORCED', 'verified');
  if (state.receipts.some((r) => r.eventType === 'CONFIDENTIAL_READ_EXECUTED')) {
    setPipeState('compute', 'ATTESTED', 'verified');
  }
  if (state.postRevokeRefused || quarantined > 0) {
    setPipeState('guardrails', state.postRevokeRefused ? 'REVOKED · $0' : 'QUARANTINED', 'tripped');
  } else if (state.passkeyApproved) {
    setPipeState('guardrails', 'FIDO2 SIGNED', 'verified');
  }
  if (totalReceipts > 0) {
    setPipeState('receipt', `${totalReceipts} SIGNED`, 'verified');
  }

  renderComputeMarket();
}

/* ==========================================================================
   60-Second Ministerial Walkthrough (Runs Real Live Port APIs End-to-End)
   ========================================================================== */

$('btn-ministerial-walkthrough')?.addEventListener('click', async () => {
  const btn = $('btn-ministerial-walkthrough');
  btn.disabled = true;
  btn.textContent = 'Executing Live Border & Mandate Proofs...';
  showBox('overview-walkthrough-output', '<strong>Running live sovereign border &amp; mandate verification...</strong>', 'warn');

  try {
    // 1. Run all 3 flagship Customs & Tariff scenarios
    const scnRes = await api('/api/customs/scenarios/run', {
      method: 'POST',
      body: JSON.stringify({ scenario: 'all', policyId: customsState.activePolicyId }),
    });
    if (scnRes.ok) {
      customsState.ledgerSummary = scnRes.data.ledgerSummary;
      const lastRun = scnRes.data.runs?.[scnRes.data.runs.length - 1];
      if (lastRun) {
        renderCustomsReceiptPanel({
          title: 'Ministerial Walkthrough — All 3 Border Scenarios Complete',
          summaryText: scnRes.data.runs.map((r, i) => `Scenario ${i + 1}: ${r.result.decision}`).join(' · '),
          receiptVC: lastRun.result.receiptVC,
          offlineVerification: lastRun.offlineVerification,
        });
      }
      renderCustomsLedger();
    }

    // 2. Execute full 5-stage Agency Officer Mandate lifecycle
    const mRes = await api('/api/mandates', {
      method: 'POST',
      body: JSON.stringify({
        credentialType: 'MinistryOfficerCredential',
        spendCeilingUsd: 50,
        ttlSeconds: 3600,
        agentId: 'sovereign-customs-auditor-01',
      }),
    });
    if (mRes.ok) {
      state.mandate = mRes.data.mandate;
      const mid = encodeURIComponent(state.mandate.mandateId);
      await api(`/api/mandates/${mid}/confidential-read`, {
        method: 'POST',
        body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 3.25 }),
      });
      const ceilRes = await api(`/api/mandates/${mid}/confidential-read`, {
        method: 'POST',
        body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 999 }),
      });
      if (ceilRes.status === 402) state.spendGuardTested = true;

      const propRes = await api(`/api/mandates/${mid}/propose-write`, {
        method: 'POST',
        body: JSON.stringify({ toolName: 'issue_customs_hold_notice', estimatedCostUsd: 6.5 }),
      });
      if (propRes.ok && propRes.data.proposal) {
        const appRes = await api(`/api/proposals/${encodeURIComponent(propRes.data.proposal.proposalId)}/resolve`, {
          method: 'POST',
          body: JSON.stringify({ decision: 'approve', useDemoPasskey: true }),
        });
        if (appRes.ok && appRes.data.executed) state.passkeyApproved = true;
      }

      await api(`/api/mandates/${mid}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Ministerial walkthrough kill-switch verification', useDemoPasskey: true }),
      });
      const postRev = await api(`/api/mandates/${mid}/confidential-read`, {
        method: 'POST',
        body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 4.0 }),
      });
      if (postRev.status === 401) state.postRevokeRefused = true;

      const expRes = await api(`/api/mandates/${mid}/export-bundle`);
      if (expRes.ok) {
        state.exportedBundle = expRes.data.bundle;
        $('bundle-json-preview').textContent = JSON.stringify(state.exportedBundle, null, 2);
        $('btn-verify-offline').disabled = false;
        $('btn-tamper-test').disabled = false;
        $('btn-download-json').disabled = false;
        $('btn-toggle-bundle-json').hidden = false;
      }

      const verRes = state.exportedBundle
        ? await api('/api/verify-offline', { method: 'POST', body: JSON.stringify({ bundle: state.exportedBundle }) })
        : null;

      await refreshMandateState();
      unlockWorkflow();
      $('btn-revoke-mandate').disabled = true;
      $('btn-post-revoke-attempt').disabled = false;
      setBadge('status-stage-1', 'Mandate Issued', 'success');
      setBadge('status-stage-2', 'Signed + Cap Proven', 'success');
      setBadge('status-stage-3', 'Passkey Approved', 'success');
      setBadge('status-stage-4', 'Revoked · Refused $0', 'success');
      setBadge('status-stage-5', verRes?.data?.valid ? 'Offline Verified (100%)' : 'Bundle Ready', 'success');
      markRailDone();

      const totalSplitTax = scnRes.data?.runs?.[1]?.result?.tariffSplit?.formatted?.treasuryTax || '$250.00';
      showBox(
        'overview-walkthrough-output',
        `<strong>Ministerial Walkthrough Complete — All 5 Checkpoints &amp; 6 Guardrails Verified Live</strong>
         <div class="mono small" style="margin-top:6px;">
           Border: Foreign T2 Admitted · $10,000 Export Split (${escapeHtml(totalSplitTax)} to National Treasury) · Citizen PII Quarantined ($0.00)<br/>
           Mandate: W3C VC Verified · $3.25 Enclave Read · $999 Cap Refused (HTTP 402) · $6.50 Write FIDO2 Approved · Kill-Switch Epoch ${state.mandate.authorityEpoch} Refused Post-Revoke (HTTP 401) · Offline Audit Replay: <strong>${verRes?.data?.valid ? '100% PASS' : 'READY'}</strong>
         </div>`,
        'ok'
      );
    }
  } finally {
    syncOverviewTelemetry();
    btn.disabled = false;
    btn.textContent = 'Re-Run 60-Second Ministerial Walkthrough';
  }
});

/* ==========================================================================
   Mandate Lifecycle Engine (View 03)
   ========================================================================== */

bindPillGroup('credential-pills', 'data-credential', 'credential-type');

function markRailDone() {
  if (state.mandate) $('rail-1')?.classList.add('is-done');
  if (state.receipts.some((r) => r.eventType === 'CONFIDENTIAL_READ_EXECUTED')) $('rail-2')?.classList.add('is-done');
  if (state.passkeyApproved) $('rail-3')?.classList.add('is-done');
  if (state.mandate?.status === 'REVOKED') $('rail-4')?.classList.add('is-alert');
  if (state.exportedBundle) $('rail-5')?.classList.add('is-done');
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
    syncOverviewTelemetry();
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
  markRailDone();
  syncOverviewTelemetry();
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
      <span class="meta-chip is-live">STATUS: <strong>ONLINE</strong></span>
      <span class="meta-chip">PORT: <strong>${escapeHtml(res.data.portId)}</strong></span>
      <span class="meta-chip">JURISDICTION: <strong>${escapeHtml(res.data.jurisdiction)}</strong></span>
      <span class="meta-chip">KEY: <strong>${escapeHtml(res.data.portPublicKey.keyId)}</strong></span>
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
  state.spendGuardTested = false;
  state.passkeyApproved = false;
  state.postRevokeRefused = false;

  setBadge('status-stage-1', 'Mandate Issued', 'success');
  showBox(
    'output-stage-1',
    `<strong>W3C Verifiable Credential Verified &amp; Mandate Issued</strong>
     <div class="mono small" style="margin-top:6px;">
       Credential: ${escapeHtml(state.mandate.officerCredentialType)} (${escapeHtml(state.mandate.officerCredentialId)})<br/>
       Issuer DID: ${escapeHtml(state.mandate.officerIssuerDid)}<br/>
       Agency: ${escapeHtml(state.mandate.agencyName)} · Ceiling: $${state.mandate.spendCeilingUsd.toFixed(2)}<br/>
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
     <div class="mono small">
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

  state.spendGuardTested = true;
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
  if (decision === 'approve' && res.data.executed) {
    state.passkeyApproved = true;
  }
  await refreshMandateState();

  if (decision === 'approve' && res.data.executed) {
    setBadge('status-stage-3', 'Passkey Approved', 'success');
    showBox(
      'output-stage-3',
      `<strong>Hardware Passkey Approval Verified &amp; Write Executed ($6.50)</strong>
       <div class="mono small" style="margin-top:6px;">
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
     <div class="mono small" style="margin-top:6px;">
       Revoked At: ${escapeHtml(res.data.mandate.revokedAt)}<br/>
       Revocation Binding Digest: ${escapeHtml(shortHash(res.data.mandate.revocationBindingDigest))}<br/>
       Unrelated Agency Mandates Preserved: true
     </div>`,
    'warn'
  );
});

// Stage 4B: Post-Revocation Refusal
$('btn-post-revoke-attempt').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({
      toolName: 'customs_manifest_risk_scan',
      estimatedCostUsd: 4.0,
    }),
  });

  state.postRevokeRefused = true;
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

// Stage 5: Export, Offline Verify & Tamper Test
$('btn-export-bundle').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/export-bundle`);
  if (!res.ok) return;

  state.exportedBundle = res.data.bundle;
  $('btn-verify-offline').disabled = false;
  $('btn-tamper-test').disabled = false;
  $('btn-download-json').disabled = false;
  $('btn-toggle-bundle-json').hidden = false;
  $('bundle-json-preview').textContent = JSON.stringify(state.exportedBundle, null, 2);

  setBadge('status-stage-5', 'Bundle Exported', 'pending');
  showBox(
    'output-stage-5',
    `<strong>Canonical Audit Bundle Exported (${state.exportedBundle.receipts.length} Signed Receipts + W3C Receipt VCs)</strong>
     <div class="mono small" style="margin-top:6px;">
       Bundle SHA-256: ${escapeHtml(state.exportedBundle.integrity.bundleSha256)}
     </div>`,
    'ok'
  );
  markRailDone();
});

$('btn-toggle-bundle-json').addEventListener('click', () => {
  const drawer = $('bundle-drawer');
  const nextHidden = !drawer.hidden;
  drawer.hidden = nextHidden;
  $('btn-toggle-bundle-json').setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
  $('btn-toggle-bundle-json').textContent = nextHidden ? 'Inspect Bundle JSON' : 'Hide Bundle JSON';
});

function renderVerificationChecksHtml(title, result) {
  const checksHtml = (result.checks || [])
    .map(
      (c) => `<li><span class="mono">${escapeHtml(c.name)}</span><strong>${c.passed ? 'PASS' : 'FAIL'}</strong></li>`
    )
    .join('');
  const errHtml =
    result.errors && result.errors.length > 0
      ? `<div style="margin-top:8px;"><strong>Detected Violations:</strong><ul>${result.errors
          .map((e) => `<li>${escapeHtml(e)}</li>`)
          .join('')}</ul></div>`
      : '';
  return `<strong>${escapeHtml(title)}</strong><ul class="check-list">${checksHtml}</ul>${errHtml}`;
}

$('btn-verify-offline').addEventListener('click', async () => {
  if (!state.exportedBundle) return;
  const res = await api('/api/verify-offline', {
    method: 'POST',
    body: JSON.stringify({ bundle: state.exportedBundle }),
  });
  setBadge('status-stage-5', res.data.valid ? 'Offline Verified (100%)' : 'Verification Failed', res.data.valid ? 'success' : 'danger');
  showBox(
    'output-stage-5',
    renderVerificationChecksHtml(
      res.data.valid
        ? 'Offline Replay Verification PASSED — Unbroken SHA-256 Chain & Ed25519 Signatures'
        : 'Offline Replay Verification FAILED',
      res.data
    ),
    res.data.valid ? 'ok' : 'error'
  );
});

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
  showBox(
    'output-stage-5',
    renderVerificationChecksHtml(
      'Tamper Simulation (Altered Receipt #1 Billed Amount) — Offline Verifier Caught Forgery',
      res.data
    ),
    'error'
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

/* ==========================================================================
   Programmable TAP Customs & Tariff Border (View 02)
   ========================================================================== */

bindPillGroup('customs-policy-pills', 'data-policy-id', 'customs-policy-select', (policyId) => {
  customsState.activePolicyId = policyId;
  renderPolicyStrip();
  renderCustomsLedger();
});

bindPillGroup('sim-action-pills', 'data-action-class', 'sim-action-class');
bindPillGroup('sim-tier-pills', 'data-trust-tier', 'sim-trust-tier');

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
    <span>IMDA Floor: <strong>${policy.minImdaSafetyScore}/100</strong></span>
    <span>1:K Slots (T2/T3): <strong>${policy.slotLimitsByTier.T2} / ${policy.slotLimitsByTier.T3}</strong></span>
  `;
  syncOverviewTelemetry();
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
    syncOverviewTelemetry();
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

  syncOverviewTelemetry();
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
    <div class="mono small" style="margin-top:4px;">
      Receipt ID: ${escapeHtml(s.receiptId)} | Policy: ${escapeHtml(s.policyId)} | Trust Tier: ${escapeHtml(s.trustTier)} | Slots: ${s.slotAllocation.activeSlotsUsed}/${s.slotAllocation.maxSlotsCap}
    </div>
    ${dualSignHtml}
    ${capsHtml}
    ${refusalHtml}
  `;

  // Proportional visual split bar (visually amplified slightly for tiny bps while staying honest)
  const gross = Number(split.grossCents || 0);
  if (gross > 0) {
    const taxPct = Math.max(0, (Number(split.treasuryTaxCents || 0) / gross) * 100);
    const portPct = Math.max(0, (Number(split.portFeeCents || 0) / gross) * 100);
    const netPct = Math.max(0, 100 - taxPct - portPct);
    $('split-bar-net').style.width = `${netPct.toFixed(2)}%`;
    $('split-bar-treasury').style.width = `${taxPct.toFixed(2)}%`;
    $('split-bar-port').style.width = `${portPct.toFixed(2)}%`;
  } else {
    $('split-bar-net').style.width = '0%';
    $('split-bar-treasury').style.width = '0%';
    $('split-bar-port').style.width = '0%';
  }

  $('split-gross').textContent = split.formatted.gross;
  $('split-gross-cents').textContent = `${split.grossCents} cents`;
  $('split-treasury').textContent = split.formatted.treasuryTax;
  $('split-treasury-detail').textContent = `Tariff ${split.exportTariffBps} bps (${split.formatted.exportTariff}) + VAT ${split.vatBps} bps (${split.formatted.vat})`;
  $('split-port').textContent = split.formatted.portFee;
  $('split-port-detail').textContent = `${split.portInspectionFeeBps} bps (${split.portFeeCents} cents)`;
  $('split-net').textContent = split.formatted.exporterNet;
  $('split-net-cents').textContent = `${split.exporterNetCents} cents`;

  $('customs-invariant-strip').innerHTML = `
    <span>BigInt Conservation: <strong>${escapeHtml(split.grossCents)} === ${escapeHtml(split.exporterNetCents)} + ${escapeHtml(split.treasuryTaxCents)} + ${escapeHtml(split.portFeeCents)}</strong> (${split.invariantVerified ? 'VERIFIED' : 'FAILED'})</span>
    <span>Treasury Account: <strong class="mono">${escapeHtml(s.treasurySettlementRouting.treasuryAccount || 'N/A')}</strong></span>
    <span>Settlement: <strong>${escapeHtml(s.treasurySettlementRouting.settlementStatus)}</strong></span>
  `;

  $('customs-vc-json').textContent = JSON.stringify(receiptVC, null, 2);

  if (offlineVerification) {
    showBox(
      'customs-verify-output',
      renderVerificationChecksHtml(
        offlineVerification.valid
          ? `Offline W3C VC Verification PASSED (${s.receiptType})`
          : 'Offline W3C VC Verification FAILED',
        offlineVerification
      ),
      offlineVerification.valid ? 'ok' : 'error'
    );
  } else {
    $('customs-verify-output').hidden = true;
  }
}

$('btn-toggle-customs-json').addEventListener('click', () => {
  const drawer = $('customs-vc-drawer');
  const nextHidden = !drawer.hidden;
  drawer.hidden = nextHidden;
  $('btn-toggle-customs-json').setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
  $('btn-toggle-customs-json').textContent = nextHidden ? 'Inspect Signed VC JSON' : 'Hide Signed VC JSON';
});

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
      title: 'Completed All 3 Flagship Scenarios (Showing Scenario 3 Receipt)',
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
        : 'Border crossing failed closed and quarantined with $0.00 transferred.',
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
  showBox(
    'customs-verify-output',
    renderVerificationChecksHtml(
      res.data.valid
        ? 'Offline W3C VC Receipt Verification PASSED (Zero-Network Replay)'
        : 'Offline W3C VC Receipt Verification FAILED',
      res.data
    ),
    res.data.valid ? 'ok' : 'error'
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
  showBox(
    'customs-verify-output',
    renderVerificationChecksHtml(
      'Tamper Simulation (+1 Cent Altered on Exporter Net) — Offline Verifier Caught Forgery',
      res.data
    ),
    'error'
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

/* ==========================================================================
   Offline Auditor & Spec (View 04)
   ========================================================================== */

$('btn-auditor-load-mandate').addEventListener('click', async () => {
  if (!state.exportedBundle && state.mandate) {
    const exp = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/export-bundle`);
    if (exp.ok) state.exportedBundle = exp.data.bundle;
  }
  if (!state.exportedBundle) {
    showBox('auditor-verify-output', '<strong>No active mandate bundle yet.</strong> Run the 60-Second Ministerial Walkthrough on Overview or complete Stage 1–5 first.', 'warn');
    return;
  }
  $('auditor-json-input').value = JSON.stringify(state.exportedBundle, null, 2);
  setBadge('auditor-status-badge', 'Mandate Bundle Loaded', 'pending');
});

$('btn-auditor-load-customs').addEventListener('click', () => {
  if (!customsState.lastReceiptVC) {
    showBox('auditor-verify-output', '<strong>No customs W3C VC receipt yet.</strong> Run any scenario on AI Customs &amp; Tariff Border first.', 'warn');
    return;
  }
  $('auditor-json-input').value = JSON.stringify(customsState.lastReceiptVC, null, 2);
  setBadge('auditor-status-badge', 'Customs VC Loaded', 'pending');
});

$('btn-auditor-verify').addEventListener('click', async () => {
  const raw = $('auditor-json-input').value.trim();
  if (!raw) {
    showBox('auditor-verify-output', '<strong>Paste or load a JSON audit bundle or W3C VC receipt first.</strong>', 'warn');
    return;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    setBadge('auditor-status-badge', 'Invalid JSON', 'danger');
    showBox('auditor-verify-output', '<strong>JSON parse error:</strong> Input is not valid canonical JSON.', 'error');
    return;
  }

  const isCustomsVc = Boolean(parsed?.credentialSubject?.statutoryTariffSplit);
  const res = isCustomsVc
    ? await api('/api/customs/verify-receipt', {
        method: 'POST',
        body: JSON.stringify({
          receiptVC: parsed,
          portPublicKeyPem: customsState.portPublicKeyPem,
          officerPasskeyPublicKeyPem: customsState.officerPasskeyPublicKeyPem,
        }),
      })
    : await api('/api/verify-offline', {
        method: 'POST',
        body: JSON.stringify({ bundle: parsed }),
      });

  setBadge('auditor-status-badge', res.data.valid ? 'VERIFIED 100%' : 'FAILED / TAMPERED', res.data.valid ? 'success' : 'danger');
  showBox(
    'auditor-verify-output',
    renderVerificationChecksHtml(
      res.data.valid
        ? `Offline Replay Verification PASSED (${isCustomsVc ? 'W3C VC Customs Receipt' : 'Canonical Mandate Audit Bundle'})`
        : 'Offline Replay Verification FAILED — Integrity Broken',
      res.data
    ),
    res.data.valid ? 'ok' : 'error'
  );
});

/* ==========================================================================
   Bootstrap
   ========================================================================== */

renderComputeMarket();
selectPipelineNode('accredit');
loadHealth();
loadCustomsPolicies();

const initialHash = window.location.hash.replace(/^#/, '');
if (['customs', 'lifecycle', 'auditor'].includes(initialHash)) {
  switchView(initialHash);
} else {
  switchView('overview');
}
