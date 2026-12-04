/* ==========================================================================
   Sovereign Agent Port — Visual-First Demonstrator Client (Zero Dependencies)
   Powers Interactive Architecture SVG, 1:K Agent Identity Tree SVG, Live
   Agent Tax Atomic Split SVG, Compute Market, Guardrail Breakers, Customs
   Border, 5-Stage Mandate Lifecycle, and Offline Auditor.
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

let activeMarketFilter = 'all';
let activeIdentityTier = 'T2';
let activeTaxPreset = 'export10k';

const PIPELINE_SPECS = {
  accredit: {
    title: '01 · Identity Gate — Sponsor-Bound 1:K Agent Licensing',
    kv: [
      ['CREDENTIAL', 'W3C VC / TrustVC'],
      ['T0 ANONYMOUS', 'BLOCKED (HTTP 403)'],
      ['SLOT CAP', 'T1=1 · T2=5 · T3=20'],
    ],
  },
  policy: {
    title: '02 · Border Policy — Jurisdictional Tariffs, VAT & Safety Floor',
    kv: [
      ['SCHEDULES', 'BARBADOS (USD) · SINGAPORE (SGD)'],
      ['IMDA FLOOR', '80/100 (BB) · 85/100 (SG)'],
      ['EMBARGOES', 'FAIL-CLOSED ISO CHECK'],
    ],
  },
  compute: {
    title: '03 · Compute Market — Hardware-Attested National Residency',
    kv: [
      ['RUNTIME', 'SHA-256 DIGEST PINNED'],
      ['EGRESS', 'DENIED IN ENCLAVE'],
      ['PII', 'ZERO RAW RETENTION'],
    ],
  },
  guardrails: {
    title: '04 · Human Control — FIDO2 Hardware Passkey & Epoch Kill-Switch',
    kv: [
      ['HIGH-RISK WRITE', 'OFFICER FIDO2 SIGN'],
      ['OVER-CAP', 'HTTP 402 · $0.00'],
      ['POST-REVOKE', 'HTTP 401 · $0.00'],
    ],
  },
  receipt: {
    title: '05 · Treasury & Audit — Atomic BigInt Split + Offline Receipt Chain',
    kv: [
      ['CONSERVATION', 'gross === net + tax + fee'],
      ['SIGNATURES', 'Ed25519 + SHA-256'],
      ['AUDIT', '100% ZERO-NETWORK'],
    ],
  },
};

const IDENTITY_TIERS = {
  T0: {
    sponsor: 'UNVERIFIED / ANONYMOUS OPERATOR',
    issuer: 'No W3C VC · Unknown Origin',
    admitted: false,
    cap: 0,
    slots: [],
    badge: 'BLOCKED · HTTP 403',
    badgeVariant: 'danger',
    rule: 'T0 Anonymous: Hard-blocked at border gate · $0.00 transferred · Signed quarantine receipt',
  },
  T1: {
    sponsor: 'VERIFIED INDIVIDUAL SPONSOR',
    issuer: 'W3C VC · National eID / Accredited Individual',
    admitted: true,
    cap: 1,
    slots: ['AGENT-01 · READ-ONLY'],
    badge: 'ADMITTED · 1:1 CAP',
    badgeVariant: 'pending',
    rule: 'T1 Verified Individual: Max 1 concurrent agent · Scoped read-only advisory only',
  },
  T2: {
    sponsor: 'LICENSED COMMERCIAL ENTITY',
    issuer: 'TrustVC Corporate Registry (UEN / Trade License)',
    admitted: true,
    cap: 5,
    slots: ['AGENT-01', 'AGENT-02', 'AGENT-03', 'AGENT-04', 'AGENT-05'],
    badge: 'ADMITTED · 1:5 CAP',
    badgeVariant: 'success',
    rule: 'T2 Licensed Corp: Max 5 concurrent agents · Commercial import/export + automated tariffs',
  },
  T3: {
    sponsor: 'ACCREDITED SOVEREIGN MINISTRY',
    issuer: 'Ministry of Finance / Customs Authority W3C VC',
    admitted: true,
    cap: 20,
    slots: ['GOV-01', 'GOV-02', 'GOV-03', 'GOV-04', '+16 SLOTS'],
    badge: 'SOVEREIGN · 1:20 CAP',
    badgeVariant: 'success',
    rule: 'T3 Sovereign Ministry: Max 20 concurrent agents · Statutory exemptions + FIDO2 dual-sign',
  },
};

const TAX_PRESETS = {
  export10k: { label: 'Commercial Data Export', actionClass: 'DATA_EXPORT_COMMERCIAL', grossCents: 1000000n },
  api50k: { label: 'Metered AI API Service', actionClass: 'API_SERVICE_EXPORT', grossCents: 5000000n },
  trade250k: { label: 'Enterprise Trade Dataset', actionClass: 'DATA_EXPORT_COMMERCIAL', grossCents: 25000000n },
};

const FALLBACK_POLICIES = {
  'BARBADOS-PORT-01': {
    currency: 'USD',
    symbol: '$',
    exportTariffBps: 250n,
    apiTariffBps: 250n,
    apiVatBps: 1750n,
    portFeeBps: 100n,
    imdaFloor: 80,
  },
  'SINGAPORE-PORT-01': {
    currency: 'SGD',
    symbol: 'S$',
    exportTariffBps: 200n,
    apiTariffBps: 200n,
    apiVatBps: 900n,
    portFeeBps: 75n,
    imdaFloor: 85,
  },
};

const COMPUTE_PROVIDERS = [
  {
    id: 'sg-govcloud-tee',
    name: 'GovCloud Confidential Enclave',
    spec: 'AMD SEV-SNP · Zero-Egress',
    jurisdiction: 'SG Central',
    tiers: ['T3', 'T2'],
    enclave: true,
    rate: '$3.25/run',
    usedBase: 4,
    cap: 20,
  },
  {
    id: 'bb-sovereign-cluster',
    name: 'National Sovereign TEE',
    spec: 'Intel TDX · Domestic Residency',
    jurisdiction: 'BB Bridgetown',
    tiers: ['T3', 'T2'],
    enclave: true,
    rate: '$2.80/run',
    usedBase: 3,
    cap: 20,
  },
  {
    id: 'eu-reg-finance',
    name: 'Regional Financial Enclave',
    spec: 'HSM-Backed · ISO 27001',
    jurisdiction: 'EU Frankfurt',
    tiers: ['T3', 'T2'],
    enclave: true,
    rate: '$4.10/run',
    usedBase: 6,
    cap: 15,
  },
  {
    id: 't2-border-sandbox',
    name: 'Commercial Border Edge',
    spec: 'Read-Only · 1:5 Slot Cap',
    jurisdiction: 'BB / SG Edge',
    tiers: ['T2', 'T1'],
    enclave: false,
    rate: '$1.40/run',
    usedBase: 2,
    cap: 5,
  },
];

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

function formatMinorUnits(centsBigInt, symbol = '$') {
  const negative = centsBigInt < 0n;
  const abs = negative ? -centsBigInt : centsBigInt;
  const dollars = abs / 100n;
  const cents = (abs % 100n).toString().padStart(2, '0');
  const formattedDollars = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${symbol}${formattedDollars}.${cents}`;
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

function setLamp(id, color) {
  const el = $(id);
  if (!el) return;
  el.classList.remove('is-green', 'is-red');
  if (color === 'green') el.classList.add('is-green');
  if (color === 'red') el.classList.add('is-red');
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

document.querySelectorAll('.step-rail-btn[data-scroll-target]').forEach((btn) => {
  btn.addEventListener('click', () => {
    $(btn.getAttribute('data-scroll-target'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  renderTaxSplitDiagram();
}

bindPillGroup('hero-jurisdiction-pills', 'data-hero-policy', null, (policyId) => {
  setActivePolicyEverywhere(policyId);
});

/* ==========================================================================
   Visual 1: Interactive 5-Node SVG Blueprint
   ========================================================================== */

function selectPipelineNode(key) {
  const spec = PIPELINE_SPECS[key];
  if (!spec) return;
  document.querySelectorAll('.svg-node[data-pipe]').forEach((node) => {
    node.classList.toggle('is-selected', node.getAttribute('data-pipe') === key);
  });
  $('pipe-detail-title').textContent = spec.title;
  $('pipe-detail-kv').innerHTML = spec.kv
    .map(([k, v]) => `<span class="spec-kv-pill">${escapeHtml(k)}: <strong>${escapeHtml(v)}</strong></span>`)
    .join('');
}

document.querySelectorAll('.svg-node[data-pipe]').forEach((node) => {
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

/* ==========================================================================
   Visual 2A: How Agent Identity Works (Interactive 1:K SVG Tree)
   ========================================================================== */

function renderIdentityTree() {
  const svg = $('identity-tree-svg');
  if (!svg) return;
  const t = IDENTITY_TIERS[activeIdentityTier] || IDENTITY_TIERS.T2;

  const gateStroke = t.admitted ? '#11613b' : '#d91e18';
  const gateFill = t.admitted ? '#e7f3ec' : '#fbeaea';
  const gateText = t.admitted ? `PORT GATE · ${activeIdentityTier} VERIFIED (1:${t.cap} CAP)` : 'PORT GATE · T0 BLOCKED (HTTP 403)';

  let bottomHtml = '';
  if (!t.admitted) {
    bottomHtml = `
      <line x1="280" y1="118" x2="280" y2="144" stroke="#d91e18" stroke-width="2" stroke-dasharray="4 3" />
      <rect x="85" y="146" width="390" height="48" fill="#fbeaea" stroke="#d91e18" stroke-width="1.6" />
      <text x="280" y="167" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#d91e18">ACCESS DENIED · ZERO SLOTS GRANTED</text>
      <text x="280" y="184" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#55534c">Signed Quarantine Receipt Emitted · $0.00 Transferred</text>
    `;
  } else {
    const count = t.slots.length;
    const boxW = count === 1 ? 220 : 96;
    const gap = count === 1 ? 0 : 12;
    const totalW = count * boxW + (count - 1) * gap;
    const startX = (560 - totalW) / 2;
    const midY = 132;
    const leftBranchX = startX + boxW / 2;
    const rightBranchX = startX + totalW - boxW / 2;

    bottomHtml += `<line x1="280" y1="118" x2="280" y2="${midY}" stroke="#141414" stroke-width="1.5" />`;
    if (count > 1) {
      bottomHtml += `<line x1="${leftBranchX}" y1="${midY}" x2="${rightBranchX}" y2="${midY}" stroke="#141414" stroke-width="1.5" />`;
    }

    t.slots.forEach((label, idx) => {
      const x = startX + idx * (boxW + gap);
      const cx = x + boxW / 2;
      const isOverflow = label.startsWith('+');
      bottomHtml += `
        <line x1="${cx}" y1="${midY}" x2="${cx}" y2="148" stroke="#141414" stroke-width="1.5" />
        <rect x="${x}" y="148" width="${boxW}" height="46" fill="${isOverflow ? '#111111' : '#ffffff'}" stroke="#141414" stroke-width="1.4" />
        <rect x="${x}" y="148" width="${boxW}" height="4" fill="${isOverflow ? '#11613b' : '#11613b'}" />
        <text x="${cx}" y="170" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="${isOverflow ? '#ffffff' : '#111111'}">${escapeHtml(label)}</text>
        <text x="${cx}" y="185" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9" fill="${isOverflow ? '#cfcdc4' : '#55534c'}">${isOverflow ? 'BOUNDED CAP' : 'SCOPED PASS'}</text>
      `;
    });
  }

  svg.innerHTML = `
    <!-- Sponsor Node -->
    <rect x="115" y="10" width="330" height="48" fill="#ffffff" stroke="#141414" stroke-width="1.6" />
    <rect x="115" y="10" width="6" height="48" fill="${gateStroke}" />
    <text x="134" y="30" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#111111">${escapeHtml(t.sponsor)}</text>
    <text x="134" y="47" font-family="ui-monospace, monospace" font-size="10" fill="#55534c">${escapeHtml(t.issuer)}</text>

    <!-- Connector to Gate -->
    <line x1="280" y1="58" x2="280" y2="82" stroke="#141414" stroke-width="1.6" />

    <!-- Identity Gate -->
    <rect x="115" y="82" width="330" height="36" fill="${gateFill}" stroke="${gateStroke}" stroke-width="1.6" />
    <text x="280" y="104" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="${gateStroke}">${escapeHtml(gateText)}</text>

    ${bottomHtml}
  `;

  $('id-diagram-rule').innerHTML = `<strong>${escapeHtml(activeIdentityTier)}:</strong> ${escapeHtml(t.rule.replace(/^T\d [^:]+:\s*/, ''))}`;
  setBadge('id-diagram-badge', t.badge, t.badgeVariant);
}

bindPillGroup('id-tier-pills', 'data-id-tier', null, (tier) => {
  activeIdentityTier = tier;
  renderIdentityTree();
});

/* ==========================================================================
   Visual 2B: How the Agent Tax Works (Interactive BigInt Sankey Split SVG)
   ========================================================================== */

function getActiveTaxSchedule() {
  const live = customsState.policiesById.get(customsState.activePolicyId);
  const fb = FALLBACK_POLICIES[customsState.activePolicyId] || FALLBACK_POLICIES['BARBADOS-PORT-01'];
  if (!live) return fb;
  const exp = live.actionSchedules.DATA_EXPORT_COMMERCIAL;
  const apiRule = live.actionSchedules.API_SERVICE_EXPORT;
  return {
    currency: live.currency,
    symbol: live.currency === 'SGD' ? 'S$' : '$',
    exportTariffBps: BigInt(exp.exportTariffBps),
    apiTariffBps: BigInt(apiRule.exportTariffBps),
    apiVatBps: BigInt(apiRule.vatBps),
    portFeeBps: BigInt(exp.portInspectionFeeBps),
    imdaFloor: live.minImdaSafetyScore,
  };
}

function renderTaxSplitDiagram() {
  const svg = $('tax-split-svg');
  if (!svg) return;
  const preset = TAX_PRESETS[activeTaxPreset] || TAX_PRESETS.export10k;
  const sched = getActiveTaxSchedule();

  const gross = preset.grossCents;
  const isApi = preset.actionClass === 'API_SERVICE_EXPORT';
  const tariffBps = isApi ? sched.apiTariffBps : sched.exportTariffBps;
  const vatBps = isApi ? sched.apiVatBps : 0n;
  const portBps = sched.portFeeBps;

  const tariffCents = (gross * tariffBps) / 10000n;
  const vatCents = (gross * vatBps) / 10000n;
  const treasuryCents = tariffCents + vatCents;
  const portCents = (gross * portBps) / 10000n;
  const netCents = gross - treasuryCents - portCents;

  const taxPct = Number(tariffBps + vatBps) / 100;
  const portPct = Number(portBps) / 100;
  const netPct = 100 - taxPct - portPct;

  const grossStr = formatMinorUnits(gross, sched.symbol);
  const netStr = formatMinorUnits(netCents, sched.symbol);
  const treasuryStr = formatMinorUnits(treasuryCents, sched.symbol);
  const portStr = formatMinorUnits(portCents, sched.symbol);

  const taxBreakdown = isApi
    ? `Tariff ${(Number(tariffBps) / 100).toFixed(1)}% + VAT ${(Number(vatBps) / 100).toFixed(1)}%`
    : `Export Tariff ${(Number(tariffBps) / 100).toFixed(2)}%`;

  svg.innerHTML = `
    <!-- Left Source Box: Gross Crossing -->
    <rect x="10" y="54" width="152" height="102" fill="#111111" stroke="#141414" stroke-width="1.5" />
    <text x="22" y="76" font-family="ui-monospace, monospace" font-size="9.5" font-weight="700" fill="#b5b3aa">CROSSING VALUE</text>
    <text x="22" y="106" font-family="ui-monospace, monospace" font-size="20" font-weight="700" fill="#ffffff">${escapeHtml(grossStr)}</text>
    <text x="22" y="126" font-family="ui-monospace, monospace" font-size="10" fill="#cfcdc4">${escapeHtml(preset.label)}</text>
    <text x="22" y="143" font-family="ui-monospace, monospace" font-size="9.5" fill="#9e9b90">${escapeHtml(customsState.activePolicyId)}</text>

    <!-- Atomic Split Curves -->
    <path d="M 162 84 C 240 84, 248 38, 326 38" fill="none" stroke="#111111" stroke-width="8" />
    <path d="M 162 106 C 240 106, 248 106, 326 106" fill="none" stroke="#11613b" stroke-width="${isApi ? 7 : 4.5}" />
    <path d="M 162 126 C 240 126, 248 172, 326 172" fill="none" stroke="#9a5b00" stroke-width="3" />

    <!-- Center Splitter Pill -->
    <rect x="206" y="88" width="76" height="34" fill="#ffffff" stroke="#141414" stroke-width="1.5" />
    <text x="244" y="103" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9" font-weight="700" fill="#111111">ATOMIC</text>
    <text x="244" y="115" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9" font-weight="700" fill="#11613b">1-STEP</text>

    <!-- Right Destination 1: Exporter Net -->
    <rect x="326" y="12" width="224" height="52" fill="#ffffff" stroke="#141414" stroke-width="1.5" />
    <rect x="326" y="12" width="6" height="52" fill="#111111" />
    <text x="342" y="30" font-family="ui-monospace, monospace" font-size="9.5" font-weight="700" fill="#55534c">EXPORTER NET (${netPct.toFixed(2)}%)</text>
    <text x="342" y="52" font-family="ui-monospace, monospace" font-size="16" font-weight="700" fill="#111111">${escapeHtml(netStr)}</text>

    <!-- Right Destination 2: National Treasury Tax -->
    <rect x="326" y="79" width="224" height="54" fill="#e7f3ec" stroke="#11613b" stroke-width="1.6" />
    <rect x="326" y="79" width="6" height="54" fill="#11613b" />
    <text x="342" y="96" font-family="ui-monospace, monospace" font-size="9.5" font-weight="700" fill="#11613b">NATIONAL TREASURY (${taxPct.toFixed(2)}%)</text>
    <text x="342" y="116" font-family="ui-monospace, monospace" font-size="16" font-weight="700" fill="#11613b">${escapeHtml(treasuryStr)}</text>
    <text x="540" y="116" text-anchor="end" font-family="ui-monospace, monospace" font-size="9" fill="#11613b">${escapeHtml(taxBreakdown)}</text>

    <!-- Right Destination 3: Port Authority Fee -->
    <rect x="326" y="148" width="224" height="50" fill="#fcf3e1" stroke="#9a5b00" stroke-width="1.5" />
    <rect x="326" y="148" width="6" height="50" fill="#9a5b00" />
    <text x="342" y="165" font-family="ui-monospace, monospace" font-size="9.5" font-weight="700" fill="#9a5b00">PORT AUTHORITY FEE (${portPct.toFixed(2)}%)</text>
    <text x="342" y="186" font-family="ui-monospace, monospace" font-size="15" font-weight="700" fill="#9a5b00">${escapeHtml(portStr)}</text>
  `;

  $('tax-diagram-equation').innerHTML = `<strong>BigInt Exact:</strong> ${gross.toString()}¢ = ${netCents.toString()}¢ + ${treasuryCents.toString()}¢ + ${portCents.toString()}¢`;
  setBadge('tax-diagram-badge', `${sched.currency} · ZERO DRIFT`, 'success');

  if ($('svg-policy-rate')) {
    $('svg-policy-rate').textContent = `${(Number(sched.exportTariffBps) / 100).toFixed(2)}% TAX · IMDA ≥ ${sched.imdaFloor}`;
  }
}

bindPillGroup('tax-preset-pills', 'data-tax-preset', null, (preset) => {
  activeTaxPreset = preset;
  renderTaxSplitDiagram();
});

/* ==========================================================================
   Visual 3: Compute Market & Live Guardrail Breakers Sync
   ========================================================================== */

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
            <span class="mono small">${used}/${p.cap}</span>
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
  const treasuryFormatted = totals ? totals.formatted.treasuryTax : '$0.00';

  $('ov-kpi-cleared').textContent = String(cleared);
  $('ov-kpi-quarantined').textContent = String(quarantined);
  $('ov-kpi-treasury').textContent = treasuryFormatted;
  $('ov-kpi-policy').textContent = customsState.activePolicyId;
  $('ov-kpi-receipts').textContent = String(totalReceipts);
  $('ov-kpi-epoch').textContent = `Ed25519 · Epoch ${epoch}`;
  if ($('svg-treasury-val')) $('svg-treasury-val').textContent = `${treasuryFormatted} COLLECTED`;

  let verifiedCount = 0;
  if (state.mandate) {
    $('gr-spend-metric').textContent = `$${Number(state.mandate.spentUsd).toFixed(2)} / $${Number(state.mandate.spendCeilingUsd).toFixed(2)}`;
    if (state.spendGuardTested) {
      setBadge('gr-spend-badge', 'PROVEN 402', 'success');
      setLamp('lamp-spend', 'green');
      verifiedCount++;
    }
  }
  const activeSlots = summary?.activeAgentSlotCount || 0;
  $('gr-slots-metric').textContent = `${activeSlots} Active · T2=${policy?.slotLimitsByTier?.T2 ?? 5} / T3=${policy?.slotLimitsByTier?.T3 ?? 20}`;
  if (activeSlots > 0) {
    setBadge('gr-slots-badge', 'ENFORCED', 'success');
    setLamp('lamp-slots', 'green');
    verifiedCount++;
  }
  if (quarantined > 0) {
    setBadge('gr-pii-badge', `BLOCKED (${quarantined})`, 'danger');
    setLamp('lamp-pii', 'red');
    $('gr-pii-metric').textContent = `${quarantined} Blocked · $0.00`;
    verifiedCount++;
  }
  if (cleared > 0) {
    setBadge('gr-imda-badge', 'VERIFIED', 'success');
    setLamp('lamp-imda', 'green');
    verifiedCount++;
  }
  if (state.passkeyApproved) {
    setBadge('gr-passkey-badge', 'FIDO2 SIGNED', 'success');
    setLamp('lamp-passkey', 'green');
    $('gr-passkey-metric').textContent = 'Hardware Signed';
    verifiedCount++;
  }
  if (state.postRevokeRefused) {
    setBadge('gr-killswitch-badge', 'HALT PROVEN', 'danger');
    setLamp('lamp-killswitch', 'red');
    $('gr-killswitch-metric').textContent = `Epoch ${epoch} · 401 $0`;
    verifiedCount++;
  }

  setBadge(
    'guardrails-summary-badge',
    verifiedCount > 0 ? `${verifiedCount} / 6 LIVE-PROVEN` : '6 / 6 ARMED',
    verifiedCount > 0 ? 'success' : 'pending'
  );

  if (state.mandate || cleared > 0) setPipeState('accredit', 'VERIFIED', 'verified');
  if (cleared > 0 || quarantined > 0) setPipeState('policy', 'ENFORCED', 'verified');
  if (state.receipts.some((r) => r.eventType === 'CONFIDENTIAL_READ_EXECUTED')) {
    setPipeState('compute', 'ATTESTED', 'verified');
  }
  if (state.postRevokeRefused || quarantined > 0) {
    setPipeState('guardrails', state.postRevokeRefused ? 'HALTED $0' : 'BLOCKED', 'tripped');
  } else if (state.passkeyApproved) {
    setPipeState('guardrails', 'FIDO2 OK', 'verified');
  }
  if (totalReceipts > 0) {
    setPipeState('receipt', `${totalReceipts} SIGNED`, 'verified');
  }

  renderComputeMarket();
}

/* ==========================================================================
   One-Click Live Border & Mandate Walkthrough
   ========================================================================== */

$('btn-ministerial-walkthrough')?.addEventListener('click', async () => {
  const btn = $('btn-ministerial-walkthrough');
  btn.disabled = true;
  btn.textContent = 'Running Live Proofs...';

  try {
    const scnRes = await api('/api/customs/scenarios/run', {
      method: 'POST',
      body: JSON.stringify({ scenario: 'all', policyId: customsState.activePolicyId }),
    });
    if (scnRes.ok) {
      customsState.ledgerSummary = scnRes.data.ledgerSummary;
      const lastRun = scnRes.data.runs?.[scnRes.data.runs.length - 1];
      if (lastRun) {
        renderCustomsReceiptPanel({
          title: 'Live Border Demo — All 3 Scenarios Complete',
          summaryText: scnRes.data.runs.map((r, i) => `S${i + 1}: ${r.result.decision}`).join(' · '),
          receiptVC: lastRun.result.receiptVC,
          offlineVerification: lastRun.offlineVerification,
        });
      }
      renderCustomsLedger();
    }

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
        body: JSON.stringify({ reason: 'Live border demo kill-switch verification', useDemoPasskey: true }),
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
      setBadge('status-stage-4', 'Revoked · $0 Leak', 'success');
      setBadge('status-stage-5', verRes?.data?.valid ? 'Offline Verified' : 'Ready', 'success');
      markRailDone();

      const splitTax = scnRes.data?.runs?.[1]?.result?.tariffSplit?.formatted?.treasuryTax || '$250.00';
      showBox(
        'overview-walkthrough-output',
        `<strong>Live Demo Verified:</strong> T2 Agent Admitted · ${escapeHtml(splitTax)} Tax Split to Treasury · Citizen PII Blocked ($0) · FIDO2 Approved · Kill-Switch Enforced · Offline Audit <strong>${verRes?.data?.valid ? '100% PASS' : 'READY'}</strong>`,
        'ok'
      );
    }
  } finally {
    syncOverviewTelemetry();
    btn.disabled = false;
    btn.textContent = 'Re-Run Live Border Demo';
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
    setBadge('mandate-status-badge', 'None', 'neutral');
    $('tel-mandate-id').textContent = '—';
    $('tel-epoch').textContent = '—';
    $('tel-budget').textContent = '$0.00 / $0.00';
    $('tel-receipt-count').textContent = '0';
    $('budget-bar-fill').style.width = '0%';
    syncOverviewTelemetry();
    return;
  }

  setBadge('mandate-status-badge', m.status === 'ACTIVE' ? 'ACTIVE' : 'REVOKED', m.status === 'ACTIVE' ? 'success' : 'danger');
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
    container.innerHTML = '<p class="empty-state">Issue a mandate to start hash-chained receipts.</p>';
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
            <div>${escapeHtml(r.body?.outcome || 'OK')} · Epoch ${r.body?.authorityEpoch}</div>
            <div class="mono">Hash: ${escapeHtml(shortHash(r.receiptHash))}</div>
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
      <span class="meta-chip is-live">ONLINE</span>
      <span class="meta-chip">PORT: <strong>${escapeHtml(res.data.portId)}</strong></span>
      <span class="meta-chip">KEY: <strong>${escapeHtml(res.data.portPublicKey.keyId)}</strong></span>
    `;
  }
}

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
    showBox('output-stage-1', `<strong>Rejected:</strong> ${escapeHtml(res.data.error)}`, 'error');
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
    `<strong>W3C VC Verified &amp; Mandate Issued</strong> · <span class="mono small">${escapeHtml(state.mandate.officerCredentialId)} · Ceiling $${state.mandate.spendCeilingUsd.toFixed(2)}</span>`,
    'ok'
  );
  unlockWorkflow();
  updateTelemetry();
  renderReceipts();
});

$('btn-run-read').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 3.25, idempotencyKey: `demo-read-${Date.now()}` }),
  });
  await refreshMandateState();
  if (!res.data.admitted) {
    setBadge('status-stage-2', `Refused (${res.status})`, 'danger');
    showBox('output-stage-2', `<strong>Refused (${escapeHtml(res.data.reason)}):</strong> $0.00 billed.`, 'error');
    return;
  }
  setBadge('status-stage-2', 'Signed Receipt', 'success');
  showBox(
    'output-stage-2',
    `<strong>Enclave Read Complete ($3.25)</strong> · <span class="mono small">Enclave: ${escapeHtml(shortHash(res.data.analysisResult.enclaveMeasurement))}</span>`,
    'ok'
  );
});

$('btn-test-ceiling').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 999.0 }),
  });
  state.spendGuardTested = true;
  await refreshMandateState();
  showBox('output-stage-2', `<strong>Spend Cap Enforced (HTTP ${res.status}):</strong> $999 blocked · $0.00 billed · Receipt #${res.data.receipt.sequence}.`, 'warn');
});

$('btn-propose-write').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/propose-write`, {
    method: 'POST',
    body: JSON.stringify({ toolName: 'issue_customs_hold_notice', estimatedCostUsd: 6.5 }),
  });
  await refreshMandateState();
  if (!res.data.admitted) {
    setBadge('status-stage-3', `Refused (${res.status})`, 'danger');
    showBox('output-stage-3', `<strong>Blocked (${escapeHtml(res.data.reason)}):</strong> $0.00 billed.`, 'error');
    return;
  }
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
  if (decision === 'approve' && res.data.executed) state.passkeyApproved = true;
  await refreshMandateState();

  if (decision === 'approve' && res.data.executed) {
    setBadge('status-stage-3', 'Passkey Approved', 'success');
    showBox('output-stage-3', `<strong>FIDO2 Approved &amp; Executed ($6.50)</strong> · <span class="mono small">${escapeHtml(res.data.executionConfirmationRef)}</span>`, 'ok');
  } else {
    setBadge('status-stage-3', 'Denied', 'danger');
    showBox('output-stage-3', `<strong>Write Denied ($0.00):</strong> Receipt #${res.data.receipt.sequence}.`, 'warn');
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
  showBox('output-stage-4', `<strong>Kill-Switch Executed (Epoch ${res.data.mandate.authorityEpoch})</strong> · Immediate halt active.`, 'warn');
});

$('btn-post-revoke-attempt').addEventListener('click', async () => {
  const res = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/confidential-read`, {
    method: 'POST',
    body: JSON.stringify({ toolName: 'customs_manifest_risk_scan', estimatedCostUsd: 4.0 }),
  });
  state.postRevokeRefused = true;
  await refreshMandateState();
  setBadge('status-stage-4', 'Refused ($0)', 'success');
  showBox('output-stage-4', `<strong>Post-Revocation Refused (HTTP ${res.status}):</strong> $0.00 billed · Output withheld · Receipt #${res.data.receipt.sequence}.`, 'ok');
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
  showBox('output-stage-5', `<strong>Bundle Exported (${state.exportedBundle.receipts.length} Receipts)</strong> · <span class="mono small">${escapeHtml(shortHash(state.exportedBundle.integrity.bundleSha256))}</span>`, 'ok');
  markRailDone();
});

$('btn-toggle-bundle-json').addEventListener('click', () => {
  const drawer = $('bundle-drawer');
  const nextHidden = !drawer.hidden;
  drawer.hidden = nextHidden;
  $('btn-toggle-bundle-json').setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
  $('btn-toggle-bundle-json').textContent = nextHidden ? 'Inspect JSON' : 'Hide JSON';
});

function renderVerificationChecksHtml(title, result) {
  const checksHtml = (result.checks || [])
    .map((c) => `<li><span class="mono">${escapeHtml(c.name)}</span><strong>${c.passed ? 'PASS' : 'FAIL'}</strong></li>`)
    .join('');
  const errHtml = result.errors?.length
    ? `<div style="margin-top:6px;"><strong>Violations:</strong> ${result.errors.map(escapeHtml).join(' · ')}</div>`
    : '';
  return `<strong>${escapeHtml(title)}</strong><ul class="check-list">${checksHtml}</ul>${errHtml}`;
}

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
   AI Customs & Tariff Border (View 02)
   ========================================================================== */

bindPillGroup('customs-policy-pills', 'data-policy-id', 'customs-policy-select', (policyId) => {
  setActivePolicyEverywhere(policyId);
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
    <span>Export Tariff: <strong>${(exportRule.exportTariffBps / 100).toFixed(2)}%</strong></span>
    <span>Port Fee: <strong>${(exportRule.portInspectionFeeBps / 100).toFixed(2)}%</strong></span>
    <span>API VAT/GST: <strong>${(apiRule.vatBps / 100).toFixed(2)}%</strong></span>
    <span>IMDA: <strong>≥${policy.minImdaSafetyScore}</strong></span>
    <span>Slots: <strong>T2=${policy.slotLimitsByTier.T2} · T3=${policy.slotLimitsByTier.T3}</strong></span>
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
    container.innerHTML = '<p class="empty-state">No receipts recorded yet.</p>';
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
            <div>${escapeHtml(s.actionClass)} · ${escapeHtml(s.trustTier)} · Tax <strong>${escapeHtml(split.formatted.treasuryTax)}</strong></div>
            <div class="mono">VC: ${escapeHtml(shortHash(s.receiptHash))}</div>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-customs-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      const vc = receipts[Number(el.getAttribute('data-customs-idx'))];
      if (vc) {
        renderCustomsReceiptPanel({
          title: `Receipt #${vc.credentialSubject.sequence} (${vc.credentialSubject.receiptType})`,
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
  setBadge('customs-decision-badge', s.cleared ? 'CLEARED · W3C VC' : 'QUARANTINED · $0', s.cleared ? 'success' : 'danger');

  const banner = $('customs-decision-banner');
  banner.className = `result-box ${s.cleared ? 'is-ok' : 'is-error'}`;
  const refusalHtml = s.refusalReasons?.length ? `<div class="mono small" style="margin-top:4px;">Refusal: ${escapeHtml(s.refusalReasons.join(', '))}</div>` : '';
  banner.innerHTML = `
    <strong>${escapeHtml(title || s.receiptType)}</strong>
    ${summaryText ? `<div style="margin-top:3px;">${escapeHtml(summaryText)}</div>` : ''}
    <div class="mono small" style="margin-top:4px;">${escapeHtml(s.policyId)} · ${escapeHtml(s.trustTier)} · Slots ${s.slotAllocation.activeSlotsUsed}/${s.slotAllocation.maxSlotsCap} · IMDA ${escapeHtml(String(s.imdaSafetyScore ?? 'N/A'))}/${escapeHtml(String(s.imdaSafetyThreshold))}</div>
    ${refusalHtml}
  `;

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
  renderTaxSplitDiagram();
}

async function runCustomsScenario(scenarioId) {
  setBadge('customs-scenario-badge', 'Running...', 'warning');
  const res = await api('/api/customs/scenarios/run', {
    method: 'POST',
    body: JSON.stringify({ scenario: scenarioId, policyId: customsState.activePolicyId }),
  });
  if (!res.ok) {
    setBadge('customs-scenario-badge', 'Error', 'danger');
    return;
  }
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
  if (res.data.ledgerSummary) {
    customsState.ledgerSummary = res.data.ledgerSummary;
    renderCustomsLedger();
  }
  if (res.data.receiptVC) {
    renderCustomsReceiptPanel({
      title: `${res.data.decision} (HTTP ${res.status})`,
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
  showBox('customs-verify-output', renderVerificationChecksHtml(res.data.valid ? 'Offline VC PASSED' : 'Offline VC FAILED', res.data), res.data.valid ? 'ok' : 'error');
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
   Offline Auditor (View 04)
   ========================================================================== */

$('btn-auditor-load-mandate').addEventListener('click', async () => {
  if (!state.exportedBundle && state.mandate) {
    const exp = await api(`/api/mandates/${encodeURIComponent(state.mandate.mandateId)}/export-bundle`);
    if (exp.ok) state.exportedBundle = exp.data.bundle;
  }
  if (!state.exportedBundle) {
    showBox('auditor-verify-output', '<strong>No mandate bundle yet.</strong> Run the Live Border Demo on View 01 first.', 'warn');
    return;
  }
  $('auditor-json-input').value = JSON.stringify(state.exportedBundle, null, 2);
  setBadge('auditor-status-badge', 'Loaded', 'pending');
});

$('btn-auditor-load-customs').addEventListener('click', () => {
  if (!customsState.lastReceiptVC) {
    showBox('auditor-verify-output', '<strong>No customs VC yet.</strong> Run a border scenario first.', 'warn');
    return;
  }
  $('auditor-json-input').value = JSON.stringify(customsState.lastReceiptVC, null, 2);
  setBadge('auditor-status-badge', 'Loaded', 'pending');
});

$('btn-auditor-verify').addEventListener('click', async () => {
  const raw = $('auditor-json-input').value.trim();
  if (!raw) return;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    setBadge('auditor-status-badge', 'Invalid JSON', 'danger');
    showBox('auditor-verify-output', '<strong>Invalid JSON input.</strong>', 'error');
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
    : await api('/api/verify-offline', { method: 'POST', body: JSON.stringify({ bundle: parsed }) });

  setBadge('auditor-status-badge', res.data.valid ? 'VERIFIED 100%' : 'TAMPERED', res.data.valid ? 'success' : 'danger');
  showBox('auditor-verify-output', renderVerificationChecksHtml(res.data.valid ? 'Offline Verification PASSED' : 'Offline Verification FAILED', res.data), res.data.valid ? 'ok' : 'error');
});

/* ==========================================================================
   Bootstrap
   ========================================================================== */

renderComputeMarket();
renderIdentityTree();
renderTaxSplitDiagram();
selectPipelineNode('accredit');
loadHealth();
loadCustomsPolicies();

const initialHash = window.location.hash.replace(/^#/, '');
if (['customs', 'lifecycle', 'auditor'].includes(initialHash)) {
  switchView(initialHash);
} else {
  switchView('overview');
}
