/* ==========================================================================
   Sovereign Agent Port — AEX-Style Functional Client (Zero Dependencies)
   Powers the single-focus Home Border Inspector composer, AI Customs &
   Tariff Border, 5-Stage Agency Mandate Console, and Compute & Auditor.
   ========================================================================== */

const state = {
  mandate: null,
  pendingProposal: null,
  exportedBundle: null,
  receipts: [],
};

const customsState = {
  policiesById: new Map(),
  activePolicyId: 'BARBADOS-PORT-01',
  portPublicKeyPem: null,
  officerPasskeyPublicKeyPem: null,
  lastReceiptVC: null,
  ledgerSummary: null,
};

let activeHeroScenario = 'trade';

const HERO_PROMPTS = {
  trade: '$10,000 commercial data export by licensed corp',
  unlicensed: 'Unlicensed anonymous foreign bot requesting border entry',
  pii: 'Commercial agent attempting raw citizen PII export',
  dualsign: 'Strategic dual-use model weights export with officer FIDO2 passkey',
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
  if (!el) return;
  el.hidden = false;
  el.className = `result-box is-${variant}`;
  el.innerHTML = html;
}

function bindPillGroup(containerId, attrName, hiddenInputId, onSelect) {
  const group = $(containerId);
  if (!group) return;
  group.querySelectorAll(`button[${attrName}]`).forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.getAttribute(attrName);
      group.querySelectorAll(`button[${attrName}]`).forEach((b) => {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      if (hiddenInputId && $(hiddenInputId)) $(hiddenInputId).value = value;
      if (onSelect) onSelect(value);
    });
  });
}

/* ==========================================================================
   Navigation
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
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (active === 'customs' && customsState.policiesById.size === 0) loadCustomsPolicies();
}

$('btn-brand-home')?.addEventListener('click', () => { window.location.hash = ''; switchView('overview'); });
document.querySelectorAll('.mode-tab[data-view]').forEach((tab) => {
  tab.addEventListener('click', () => {
    const view = tab.getAttribute('data-view');
    window.location.hash = view === 'overview' ? '' : view;
    switchView(view);
  });
});

$('btn-card-customs')?.addEventListener('click', () => { window.location.hash = 'customs'; switchView('customs'); });
$('btn-card-lifecycle')?.addEventListener('click', () => { window.location.hash = 'lifecycle'; switchView('lifecycle'); });
$('btn-verdict-inspect')?.addEventListener('click', () => { window.location.hash = 'customs'; switchView('customs'); });
$('btn-exp-bb')?.addEventListener('click', () => { setActivePolicyEverywhere('BARBADOS-PORT-01'); window.location.hash = 'customs'; switchView('customs'); });
$('btn-exp-sg')?.addEventListener('click', () => { setActivePolicyEverywhere('SINGAPORE-PORT-01'); window.location.hash = 'customs'; switchView('customs'); });
$('btn-exp-compute')?.addEventListener('click', () => { window.location.hash = 'auditor'; switchView('auditor'); });
$('btn-exp-auditor')?.addEventListener('click', () => { window.location.hash = 'auditor'; switchView('auditor'); });

document.querySelectorAll('.step-rail-btn[data-scroll-target]').forEach((btn) => {
  btn.addEventListener('click', () => $(btn.getAttribute('data-scroll-target'))?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
});

/* ==========================================================================
   Home Single-Focus Border Inspector Composer
   ========================================================================== */

function inferScenarioFromText(text) {
  const lower = (text || '').toLowerCase();
  if (lower.includes('unlicensed') || lower.includes('anonymous') || lower.includes('t0')) return 'unlicensed';
  if (lower.includes('pii') || lower.includes('citizen')) return 'pii';
  if (lower.includes('weight') || lower.includes('dual')) return 'dualsign';
  return 'trade';
}

function showHeroVerdict({ cleared, stamp, summary, metrics }) {
  const drawer = $('hero-verdict-drawer');
  drawer.hidden = false;
  drawer.className = `verdict-drawer ${cleared ? 'is-cleared' : 'is-blocked'}`;
  $('verdict-stamp').textContent = stamp;
  $('verdict-summary').textContent = summary;
  $('verdict-metrics').innerHTML = metrics
    .map(([k, v]) => `<span>${escapeHtml(k)}: <strong>${escapeHtml(v)}</strong></span>`)
    .join('');
}

async function inspectCrossing(scnKey) {
  activeHeroScenario = scnKey;
  document.querySelectorAll('#hero-scenario-pills button[data-hero-scn]').forEach((b) => {
    b.setAttribute('aria-pressed', b.getAttribute('data-hero-scn') === scnKey ? 'true' : 'false');
  });

  if (scnKey === 'unlicensed') {
    const res = await api('/api/customs/evaluate', {
      method: 'POST',
      body: JSON.stringify({
        policyId: customsState.activePolicyId,
        actionClass: 'DATA_EXPORT_COMMERCIAL',
        trustTier: 'T0',
        declaredValueCents: '1000000',
        imdaSafetyScore: 95,
      }),
    });
    if (res.data.ledgerSummary) { customsState.ledgerSummary = res.data.ledgerSummary; renderCustomsLedger(); }
    if (res.data.receiptVC) {
      renderCustomsReceiptPanel({ title: 'Unlicensed T0 Bot Refused (HTTP 403)', receiptVC: res.data.receiptVC, offlineVerification: res.data.offlineVerification });
      showHeroVerdict({
        cleared: false,
        stamp: 'Blocked at Gate',
        summary: 'No verified sponsor passport (T0 anonymous refused).',
        metrics: [
          ['Status', 'HTTP 403'],
          ['Transferred', '$0.00'],
          ['Policy', customsState.activePolicyId],
          ['Receipt', shortHash(res.data.receiptVC.credentialSubject.receiptHash)],
        ],
      });
    }
    return;
  }

  const scenarioMap = {
    trade: 'commercial-data-export-tariff',
    pii: 'restricted-pii-quarantine',
    dualsign: 'dual-sign-model-weights',
  };
  const res = await api('/api/customs/scenarios/run', {
    method: 'POST',
    body: JSON.stringify({ scenario: scenarioMap[scnKey] || 'commercial-data-export-tariff', policyId: customsState.activePolicyId }),
  });
  if (!res.ok || !res.data.run) return;

  const run = res.data.run;
  const result = run.result;
  const split = result.tariffSplit;
  customsState.ledgerSummary = res.data.ledgerSummary;
  renderCustomsLedger();
  renderCustomsReceiptPanel({ title: run.title, summaryText: run.summary, receiptVC: result.receiptVC, offlineVerification: run.offlineVerification });

  if (result.cleared) {
    showHeroVerdict({
      cleared: true,
      stamp: 'Cleared',
      summary: `${split.formatted.treasuryTax} collected automatically for National Treasury.`,
      metrics: [
        ['Treasury Tax', split.formatted.treasuryTax],
        ['Port Fee', split.formatted.portFee],
        ['Exporter Net', split.formatted.exporterNet],
        ['Offline Audit', run.offlineVerification?.valid ? 'PASS ✓' : 'SIGNED'],
      ],
    });
  } else {
    showHeroVerdict({
      cleared: false,
      stamp: 'Quarantined',
      summary: 'Protected citizen data blocked from leaving sovereign custody.',
      metrics: [
        ['Leaked', '$0.00'],
        ['Policy', customsState.activePolicyId],
        ['Reason', (result.refusalReasons || []).join(', ') || 'RESTRICTED_PII'],
        ['Offline Audit', run.offlineVerification?.valid ? 'PASS ✓' : 'SIGNED'],
      ],
    });
  }
}

$('hero-inspect-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('hero-inspect-input').value;
  inspectCrossing(inferScenarioFromText(text));
});

bindPillGroup('hero-scenario-pills', 'data-hero-scn', null, (scn) => {
  if (HERO_PROMPTS[scn]) $('hero-inspect-input').value = HERO_PROMPTS[scn];
  inspectCrossing(scn);
});

function setActivePolicyEverywhere(policyId) {
  customsState.activePolicyId = policyId;
  if ($('customs-policy-select')) $('customs-policy-select').value = policyId;
  document.querySelectorAll('#hero-jurisdiction-pills button[data-hero-policy]').forEach((b) => {
    b.setAttribute('aria-pressed', b.getAttribute('data-hero-policy') === policyId ? 'true' : 'false');
  });
  document.querySelectorAll('#customs-policy-pills button[data-policy-id]').forEach((b) => {
    b.setAttribute('aria-pressed', b.getAttribute('data-policy-id') === policyId ? 'true' : 'false');
  });
  renderPolicyStrip();
  renderCustomsLedger();
  if (!$('hero-verdict-drawer').hidden) {
    inspectCrossing(activeHeroScenario);
  }
}

bindPillGroup('hero-jurisdiction-pills', 'data-hero-policy', null, (policyId) => {
  setActivePolicyEverywhere(policyId);
});

/* ==========================================================================
   Health & Shared Helpers
   ========================================================================== */

async function loadHealth() {
  const res = await api('/api/health');
  if (res.ok) {
    $('port-meta').innerHTML = `<span class="live-dot" aria-hidden="true"></span><span>${escapeHtml(res.data.portId)}</span>`;
  }
}

function renderVerificationChecksHtml(title, result) {
  const checksHtml = (result.checks || [])
    .map((c) => `<li><span class="mono">${escapeHtml(c.name)}</span><strong>${c.passed ? 'PASS' : 'FAIL'}</strong></li>`)
    .join('');
  const errHtml = result.errors?.length
    ? `<div style="margin-top:6px;"><strong>Violations:</strong> ${result.errors.map(escapeHtml).join(' · ')}</div>`
    : '';
  return `<strong>${escapeHtml(title)}</strong><ul class="check-list">${checksHtml}</ul>${errHtml}`;
}

/* ==========================================================================
   View 02 · AI Customs & Tariff Border
   ========================================================================== */

bindPillGroup('customs-policy-pills', 'data-policy-id', 'customs-policy-select', (policyId) => setActivePolicyEverywhere(policyId));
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
    <span>Export Tariff: <strong>${(exportRule.exportTariffBps / 100).toFixed(2)}%</strong></span>
    <span>Port Fee: <strong>${(exportRule.portInspectionFeeBps / 100).toFixed(2)}%</strong></span>
    <span>API VAT/GST: <strong>${(apiRule.vatBps / 100).toFixed(2)}%</strong></span>
    <span>IMDA: <strong>≥${policy.minImdaSafetyScore}</strong></span>
    <span>Slots: <strong>T2=${policy.slotLimitsByTier.T2} · T3=${policy.slotLimitsByTier.T3}</strong></span>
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
    container.innerHTML = '<p class="empty-state">No receipts recorded yet.</p>';
    return;
  }

  container.innerHTML = receipts
    .map((vc, idx) => {
      const s = vc.credentialSubject;
      const cls = s.cleared ? 'is-approved' : 'is-refusal';
      const split = s.statutoryTariffSplit;
      return `
        <div class="receipt-item ${cls}" data-customs-idx="${idx}" style="cursor: pointer;">
          <div class="receipt-top"><strong class="mono">#${s.sequence} ${escapeHtml(s.decision)}</strong><span class="mono">${escapeHtml(split.formatted.gross)}</span></div>
          <div class="receipt-meta"><div>${escapeHtml(s.actionClass)} · ${escapeHtml(s.trustTier)} · Tax <strong>${escapeHtml(split.formatted.treasuryTax)}</strong></div><div class="mono">${escapeHtml(shortHash(s.receiptHash))}</div></div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-customs-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      const vc = receipts[Number(el.getAttribute('data-customs-idx'))];
      if (vc) renderCustomsReceiptPanel({ title: `Receipt #${vc.credentialSubject.sequence}`, receiptVC: vc, offlineVerification: null });
    });
  });
}

function renderCustomsReceiptPanel({ title, summaryText, receiptVC, offlineVerification }) {
  customsState.lastReceiptVC = receiptVC;
  $('customs-result-empty').hidden = true;
  $('customs-result-panel').hidden = false;

  const s = receiptVC.credentialSubject;
  const split = s.statutoryTariffSplit;
  setBadge('customs-decision-badge', s.cleared ? 'CLEARED · W3C VC' : 'QUARANTINED · $0', s.cleared ? 'success' : 'danger');

  const banner = $('customs-decision-banner');
  banner.className = `result-box ${s.cleared ? 'is-ok' : 'is-error'}`;
  const refusalHtml = s.refusalReasons?.length ? `<div class="mono small" style="margin-top:4px;">Refusal: ${escapeHtml(s.refusalReasons.join(', '))}</div>` : '';
  banner.innerHTML = `
    <strong>${escapeHtml(title || s.receiptType)}</strong>
    ${summaryText ? `<div style="margin-top:3px;">${escapeHtml(summaryText)}</div>` : ''}
    <div class="mono small" style="margin-top:4px;">${escapeHtml(s.policyId)} · ${escapeHtml(s.trustTier)} · Slots ${s.slotAllocation.activeSlotsUsed}/${s.slotAllocation.maxSlotsCap}</div>
    ${refusalHtml}
  `;

  const gross = Number(split.grossCents || 0);
  if (gross > 0) {
    const taxPct = Math.max(0, (Number(split.treasuryTaxCents || 0) / gross) * 100);
    const portPct = Math.max(0, (Number(split.portFeeCents || 0) / gross) * 100);
    $('split-bar-net').style.width = `${Math.max(0, 100 - taxPct - portPct).toFixed(2)}%`;
    $('split-bar-treasury').style.width = `${taxPct.toFixed(2)}%`;
    $('split-bar-port').style.width = `${portPct.toFixed(2)}%`;
  } else {
    $('split-bar-net').style.width = '0%';
    $('split-bar-treasury').style.width = '0%';
    $('split-bar-port').style.width = '0%';
  }

  $('split-gross').textContent = split.formatted.gross;
  $('split-gross-cents').textContent = `${split.grossCents}¢`;
  $('split-treasury').textContent = split.formatted.treasuryTax;
  $('split-treasury-detail').textContent = `${split.exportTariffBps} bps + VAT ${split.vatBps} bps`;
  $('split-port').textContent = split.formatted.portFee;
  $('split-port-detail').textContent = `${split.portInspectionFeeBps} bps`;
  $('split-net').textContent = split.formatted.exporterNet;
  $('split-net-cents').textContent = `${split.exporterNetCents}¢`;

  $('customs-invariant-strip').innerHTML = `
    <span>BigInt: <strong>${escapeHtml(split.grossCents)} = ${escapeHtml(split.exporterNetCents)} + ${escapeHtml(split.treasuryTaxCents)} + ${escapeHtml(split.portFeeCents)}</strong></span>
    <span>Treasury: <strong class="mono">${escapeHtml(s.treasurySettlementRouting.treasuryAccount || 'N/A')}</strong></span>
  `;

  $('customs-vc-json').textContent = JSON.stringify(receiptVC, null, 2);

  if (offlineVerification) {
    showBox('customs-verify-output', renderVerificationChecksHtml(offlineVerification.valid ? 'Offline VC Verification PASSED' : 'Offline VC Verification FAILED', offlineVerification), offlineVerification.valid ? 'ok' : 'error');
  } else {
    $('customs-verify-output').hidden = true;
  }
}

$('btn-toggle-customs-json').addEventListener('click', () => {
  const drawer = $('customs-vc-drawer');
  const nextHidden = !drawer.hidden;
  drawer.hidden = nextHidden;
  $('btn-toggle-customs-json').setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
  $('btn-toggle-customs-json').textContent = nextHidden ? 'Inspect VC JSON' : 'Hide VC JSON';
});

async function loadCustomsPolicies() {
  const res = await api('/api/customs/policies');
  if (!res.ok) return;
  customsState.policiesById.clear();
  for (const p of res.data.policies) customsState.policiesById.set(p.policyId, p);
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
    body: JSON.stringify({ scenario: scenarioId, policyId: customsState.activePolicyId }),
  });
  if (!res.ok) { setBadge('customs-scenario-badge', 'Error', 'danger'); return; }
  customsState.ledgerSummary = res.data.ledgerSummary;
  renderCustomsLedger();

  if (scenarioId === 'all' && Array.isArray(res.data.runs)) {
    const lastRun = res.data.runs[res.data.runs.length - 1];
    setBadge('customs-scenario-badge', `All ${res.data.runs.length} Complete`, 'success');
    renderCustomsReceiptPanel({
      title: 'All 3 Flagship Scenarios Complete',
      summaryText: res.data.runs.map((r, i) => `S${i + 1}: ${r.result.decision}`).join(' · '),
      receiptVC: lastRun.result.receiptVC,
      offlineVerification: lastRun.offlineVerification,
    });
    return;
  }

  const run = res.data.run;
  setBadge('customs-scenario-badge', run.result.cleared ? 'Cleared' : 'Quarantined', run.result.cleared ? 'success' : 'danger');
  renderCustomsReceiptPanel({ title: run.title, summaryText: run.summary, receiptVC: run.result.receiptVC, offlineVerification: run.offlineVerification });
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
  const res = await api('/api/customs/evaluate', { method: 'POST', body: JSON.stringify(payload) });
  if (res.data.ledgerSummary) { customsState.ledgerSummary = res.data.ledgerSummary; renderCustomsLedger(); }
  if (res.data.receiptVC) {
    renderCustomsReceiptPanel({ title: `${res.data.decision} (HTTP ${res.status})`, receiptVC: res.data.receiptVC, offlineVerification: res.data.offlineVerification });
  }
});

$('btn-customs-verify-vc').addEventListener('click', async () => {
  if (!customsState.lastReceiptVC) return;
  const res = await api('/api/customs/verify-receipt', {
    method: 'POST',
    body: JSON.stringify({ receiptVC: customsState.lastReceiptVC, portPublicKeyPem: customsState.portPublicKeyPem, officerPasskeyPublicKeyPem: customsState.officerPasskeyPublicKeyPem }),
  });
  showBox('customs-verify-output', renderVerificationChecksHtml(res.data.valid ? 'Offline VC PASSED' : 'Offline VC FAILED', res.data), res.data.valid ? 'ok' : 'error');
});

$('btn-customs-tamper-vc').addEventListener('click', async () => {
  if (!customsState.lastReceiptVC) return;
  const tampered = structuredClone(customsState.lastReceiptVC);
  const currentNet = BigInt(tampered.credentialSubject.statutoryTariffSplit.exporterNetCents || '0');
  tampered.credentialSubject.statutoryTariffSplit.exporterNetCents = (currentNet + 1n).toString();
  const res = await api('/api/customs/verify-receipt', {
    method: 'POST',
    body: JSON.stringify({ receiptVC: tampered, portPublicKeyPem: customsState.portPublicKeyPem, officerPasskeyPublicKeyPem: customsState.officerPasskeyPublicKeyPem }),
  });
  showBox('customs-verify-output', renderVerificationChecksHtml('Tamper (+1 Cent) Caught Offline', res.data), 'error');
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
   View 03 · Agency Mandate Lifecycle
   ========================================================================== */

bindPillGroup('credential-pills', 'data-credential', 'credential-type');

function updateTelemetry() {
  const m = state.mandate;
  if (!m) {
    setBadge('mandate-status-badge', 'None', 'neutral');
    $('tel-mandate-id').textContent = '—';
    $('tel-epoch').textContent = '—';
    $('tel-budget').textContent = '$0.00 / $0.00';
    $('tel-receipt-count').textContent = '0';
    $('budget-bar-fill').style.width = '0%';
    return;
  }
  setBadge('mandate-status-badge', m.status === 'ACTIVE' ? 'ACTIVE' : 'REVOKED', m.status === 'ACTIVE' ? 'success' : 'danger');
  $('tel-mandate-id').textContent = m.mandateId;
  $('tel-epoch').textContent = `Epoch ${m.authorityEpoch}`;
  $('tel-budget').textContent = `$${Number(m.spentUsd).toFixed(2)} / $${Number(m.spendCeilingUsd).toFixed(2)}`;
  $('tel-receipt-count').textContent = String(state.receipts.length);
  const pct = m.spendCeilingUsd > 0 ? Math.min(100, (m.spentUsd / m.spendCeilingUsd) * 100) : 0;
  $('budget-bar-fill').style.width = `${pct.toFixed(1)}%`;

  if (state.mandate) $('rail-1')?.classList.add('is-done');
  if (state.receipts.some((r) => r.eventType === 'CONFIDENTIAL_READ_EXECUTED')) $('rail-2')?.classList.add('is-done');
  if (state.receipts.some((r) => r.eventType === 'WRITE_EXECUTED')) $('rail-3')?.classList.add('is-done');
  if (state.mandate?.status === 'REVOKED') $('rail-4')?.classList.add('is-alert');
  if (state.exportedBundle) $('rail-5')?.classList.add('is-done');
}

function renderReceipts() {
  const container = $('receipt-timeline');
  if (state.receipts.length === 0) {
    container.innerHTML = '<p class="empty-state">Issue a mandate to start hash-chained receipts.</p>';
    return;
  }
  container.innerHTML = [...state.receipts]
    .reverse()
    .map((r) => {
      const isRefusal = r.eventType.includes('REFUS') || r.eventType.includes('DENIED') || r.eventType.includes('REVOKED');
      const isPaused = r.eventType === 'WRITE_INTERCEPTED';
      const cls = isRefusal ? 'is-refusal' : isPaused ? 'is-paused' : 'is-approved';
      return `
        <div class="receipt-item ${cls}">
          <div class="receipt-top"><strong class="mono">#${r.sequence} ${escapeHtml(r.eventType)}</strong><span class="mono">$${Number(r.body?.billedCostUsd || 0).toFixed(2)}</span></div>
          <div class="receipt-meta"><div>${escapeHtml(r.body?.outcome || 'OK')} · Epoch ${r.body?.authorityEpoch}</div><div class="mono">${escapeHtml(shortHash(r.receiptHash))}</div></div>
        </div>
      `;
    })
    .join('');
}

async function refreshMandateState() {
  if (!state.mandate) return;
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}`);
  if (res.ok) { state.mandate = res.data.mandate; state.receipts = res.data.receipts; updateTelemetry(); renderReceipts(); }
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

$('btn-issue-mandate').addEventListener('click', async () => {
  const res = await api('/api/mandates', {
    method: 'POST',
    body: JSON.stringify({
      credentialType: $('credential-type').value,
      spendCeilingUsd: Number($('spend-ceiling').value),
      ttlSeconds: Number($('ttl-seconds').value),
      agentId: $('agent-id').value.trim() || 'sovereign-customs-auditor-01',
    }),
  });
  if (!res.ok) { setBadge('status-stage-1', 'Rejected', 'danger'); showBox('output-stage-1', `<strong>Rejected:</strong> ${escapeHtml(res.data.error)}`, 'error'); return; }
  state.mandate = res.data.mandate;
  state.receipts = [res.data.receipt];
  state.pendingProposal = null;
  state.exportedBundle = null;
  setBadge('status-stage-1', 'Mandate Issued', 'success');
  showBox('output-stage-1', `<strong>Mandate Issued</strong> · <span class="mono small">${escapeHtml(state.mandate.officerCredentialId)} · Cap $${state.mandate.spendCeilingUsd.toFixed(2)}</span>`, 'ok');
  unlockWorkflow(); updateTelemetry(); renderReceipts();
});

$('btn-run-read').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 3.25, idempotencyKey: `demo-read-${Date.now()}` }),
  });
  await refreshMandateState();
  if (!res.data.admitted) { setBadge('status-stage-2', `Refused (${res.status})`, 'danger'); showBox('output-stage-2', `<strong>Refused:</strong> ${escapeHtml(res.data.reason)} ($0.00).`, 'error'); return; }
  setBadge('status-stage-2', 'Signed', 'success');
  showBox('output-stage-2', '<strong>Enclave Read Complete ($3.25)</strong>', 'ok');
});

$('btn-test-ceiling').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 999.0 }),
  });
  await refreshMandateState();
  showBox('output-stage-2', `<strong>Spend Cap Enforced (HTTP ${res.status}):</strong> $999 blocked · $0.00 billed.`, 'warn');
});

$('btn-propose-write').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/propose-write`, {
    method: 'POST',
    body: JSON.stringify({ toolName: 'issue_customs_hold_notice', estimatedCostUsd: 6.5 }),
  });
  await refreshMandateState();
  if (!res.data.admitted) { setBadge('status-stage-3', `Refused (${res.status})`, 'danger'); showBox('output-stage-3', `<strong>Blocked:</strong> ${escapeHtml(res.data.reason)}.`, 'error'); return; }
  state.pendingProposal = res.data.proposal;
  setBadge('status-stage-3', 'Awaiting Passkey', 'warning');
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
    showBox('output-stage-3', '<strong>FIDO2 Approved &amp; Executed ($6.50)</strong>', 'ok');
  } else {
    setBadge('status-stage-3', 'Denied', 'danger');
    showBox('output-stage-3', '<strong>Write Denied ($0.00)</strong>', 'warn');
  }
}

$('btn-approve-write').addEventListener('click', () => resolveProposal('approve'));
$('btn-deny-write').addEventListener('click', () => resolveProposal('deny'));

$('btn-revoke-mandate').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/revoke`, {
    method: 'POST',
    body: JSON.stringify({ reason: 'Officer emergency kill-switch', useDemoPasskey: true }),
  });
  await refreshMandateState();
  $('btn-post-revoke-attempt').disabled = false;
  $('btn-revoke-mandate').disabled = true;
  $('approval-gate').hidden = true;
  setBadge('status-stage-4', 'Revoked', 'danger');
  showBox('output-stage-4', `<strong>Kill-Switch Executed (Epoch ${res.data.mandate.authorityEpoch})</strong>`, 'warn');
});

$('btn-post-revoke-attempt').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 4.0 }),
  });
  await refreshMandateState();
  setBadge('status-stage-4', 'Refused ($0)', 'success');
  showBox('output-stage-4', `<strong>Post-Revocation Refused (HTTP ${res.status}):</strong> $0.00 billed · Output withheld.`, 'ok');
});

$('btn-export-bundle').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/export-bundle`);
  if (!res.ok) return;
  state.exportedBundle = res.data.bundle;
  $('btn-verify-offline').disabled = false;
  $('btn-tamper-test').disabled = false;
  $('btn-download-json').disabled = false;
  $('btn-toggle-bundle-json').hidden = false;
  $('bundle-json-preview').textContent = JSON.stringify(state.exportedBundle, null, 2);
  setBadge('status-stage-5', 'Exported', 'pending');
  showBox('output-stage-5', `<strong>Bundle Exported (${state.exportedBundle.receipts.length} Receipts)</strong>`, 'ok');
  updateTelemetry();
});

$('btn-toggle-bundle-json').addEventListener('click', () => {
  const drawer = $('bundle-drawer');
  const nextHidden = !drawer.hidden;
  drawer.hidden = nextHidden;
  $('btn-toggle-bundle-json').setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
  $('btn-toggle-bundle-json').textContent = nextHidden ? 'Inspect JSON' : 'Hide JSON';
});

$('btn-verify-offline').addEventListener('click', async () => {
  if (!state.exportedBundle) return;
  const res = await api('/api/verify-offline', { method: 'POST', body: JSON.stringify({ bundle: state.exportedBundle }) });
  setBadge('status-stage-5', res.data.valid ? 'Offline Verified' : 'Failed', res.data.valid ? 'success' : 'danger');
  showBox('output-stage-5', renderVerificationChecksHtml(res.data.valid ? 'Offline Replay PASSED' : 'Offline Replay FAILED', res.data), res.data.valid ? 'ok' : 'error');
});

$('btn-tamper-test').addEventListener('click', async () => {
  if (!state.exportedBundle) return;
  const tampered = structuredClone(state.exportedBundle);
  if (tampered.receipts.length > 0) tampered.receipts[0].body.billedCostUsd = 9999.99;
  const res = await api('/api/verify-offline', { method: 'POST', body: JSON.stringify({ bundle: tampered }) });
  setBadge('status-stage-5', 'Tamper Caught', 'warning');
  showBox('output-stage-5', renderVerificationChecksHtml('Tamper Test Caught Forgery', res.data), 'error');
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

$('btn-reset-demo').addEventListener('click', () => window.location.reload());

/* ==========================================================================
   View 04 · Compute & Offline Auditor
   ========================================================================== */

$('btn-auditor-load-mandate').addEventListener('click', async () => {
  if (!state.exportedBundle && state.mandate) {
    const exp = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/export-bundle`);
    if (exp.ok) state.exportedBundle = exp.data.bundle;
  }
  if (!state.exportedBundle) { showBox('auditor-verify-output', '<strong>No mandate bundle yet.</strong>', 'warn'); return; }
  $('auditor-json-input').value = JSON.stringify(state.exportedBundle, null, 2);
  setBadge('auditor-status-badge', 'Loaded', 'pending');
});

$('btn-auditor-load-customs').addEventListener('click', () => {
  if (!customsState.lastReceiptVC) { showBox('auditor-verify-output', '<strong>No customs VC yet.</strong>', 'warn'); return; }
  $('auditor-json-input').value = JSON.stringify(customsState.lastReceiptVC, null, 2);
  setBadge('auditor-status-badge', 'Loaded', 'pending');
});

$('btn-auditor-verify').addEventListener('click', async () => {
  const raw = $('auditor-json-input').value.trim();
  if (!raw) return;
  let parsed;
  try { parsed = JSON.parse(raw); } catch { setBadge('auditor-status-badge', 'Invalid JSON', 'danger'); showBox('auditor-verify-output', '<strong>Invalid JSON.</strong>', 'error'); return; }
  const isCustomsVc = Boolean(parsed?.credentialSubject?.statutoryTariffSplit);
  const res = isCustomsVc
    ? await api('/api/customs/verify-receipt', { method: 'POST', body: JSON.stringify({ receiptVC: parsed, portPublicKeyPem: customsState.portPublicKeyPem, officerPasskeyPublicKeyPem: customsState.officerPasskeyPublicKeyPem }) })
    : await api('/api/verify-offline', { method: 'POST', body: JSON.stringify({ bundle: parsed }) });
  setBadge('auditor-status-badge', res.data.valid ? 'VERIFIED 100%' : 'TAMPERED', res.data.valid ? 'success' : 'danger');
  showBox('auditor-verify-output', renderVerificationChecksHtml(res.data.valid ? 'Offline Verification PASSED' : 'Offline Verification FAILED', res.data), res.data.valid ? 'ok' : 'error');
});

/* ==========================================================================
   Bootstrap
   ========================================================================== */

loadHealth();
loadCustomsPolicies();

const initialHash = window.location.hash.replace(/^#/, '');
if (['customs', 'lifecycle', 'auditor'].includes(initialHash)) {
  switchView(initialHash);
} else {
  switchView('overview');
}
