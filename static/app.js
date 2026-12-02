const $ = (sel) => document.querySelector(sel);

// --- UI prefs adapter (cross-device) -------------------------------------
// Drop-in replacement for the per-device localStorage calls that used to
// remember column layout, collapsed sections, active tab, and the options-
// history view mode. The Flask template injects the current values into
// window.__UI_PREFS__ at render time so reads are synchronous (no flash
// of defaults before hydration). Writes update the in-memory cache and
// fire-and-forget POST /api/ui-prefs to persist.
//
// localStorage stays as a degradation backstop: if the network is down
// when we try to write, the value still sits in window.__UI_PREFS__ for
// the rest of the session, and we mirror to localStorage so the next
// page load can re-attempt the upload (see hydrateUiPrefs migration).
const uiPrefs = (() => {
  const cache = (typeof window !== 'undefined' && window.__UI_PREFS__) || {};
  const inflight = new Set();
  function get(key, fallback) {
    if (cache[key] !== undefined) return cache[key];
    // Fall back to legacy localStorage on a per-key basis so the
    // pre-migration value still hydrates the UI until the upload
    // succeeds in hydrateUiPrefs().
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      try { return JSON.parse(raw); } catch (_) { return raw; }
    } catch (_) { return fallback; }
  }
  function set(key, value) {
    cache[key] = value;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* ignore */ }
    // De-dupe concurrent writes for the same key.
    if (inflight.has(key)) return;
    inflight.add(key);
    fetch('/api/ui-prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, value }),
    }).catch(() => { /* network down — value already in cache + localStorage */ })
      .finally(() => inflight.delete(key));
  }
  function batchUpload(prefs) {
    return fetch('/api/ui-prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefs }),
    }).catch(() => ({ ok: false }));
  }
  return { get, set, batchUpload, _cache: cache };
})();

// One-time migration: copy known legacy localStorage keys to the server
// (if the server-rendered cache didn't already have them), then trim
// localStorage so future writes flow only through the cache+server path.
// Called once at script init below.
function hydrateUiPrefs() {
  // Keys with prefixes from the old _v1 / hard-coded names get normalised
  // to their server-side counterparts here so the migration is invisible.
  const aliases = {
    'match_columns_order_v1':  'match_columns_order',
    'match_columns_hidden_v1': 'match_columns_hidden',
  };
  const knownLegacy = [
    'match_columns_order_v1', 'match_columns_hidden_v1',
    'collapse_filters', 'collapse_diagnose', 'collapse_rules',
    'collapse_picks', 'collapse_momentum', 'collapse_momentum_diagnose',
    'collapse_setups', 'collapse_options_history', 'collapse_options_scan',
    'app_tab', 'options_history_view',
  ];
  const toUpload = {};
  for (const legacyKey of knownLegacy) {
    const serverKey = aliases[legacyKey] || legacyKey;
    if (uiPrefs._cache[serverKey] !== undefined) {
      // Server already has it — drop the local copy.
      try { localStorage.removeItem(legacyKey); } catch (_) {}
      continue;
    }
    let raw;
    try { raw = localStorage.getItem(legacyKey); } catch (_) { raw = null; }
    if (raw == null) continue;
    // Legacy collapse booleans are stored as '0' / '1' strings, not JSON.
    // Tab + options-history-view are bare strings. Columns are JSON arrays.
    let parsed;
    if (raw === '0' || raw === '1') parsed = (raw === '1');
    else {
      try { parsed = JSON.parse(raw); } catch (_) { parsed = raw; }
    }
    toUpload[serverKey] = parsed;
    uiPrefs._cache[serverKey] = parsed;
  }
  if (Object.keys(toUpload).length) {
    uiPrefs.batchUpload(toUpload).then(() => {
      // On success: drop legacy localStorage entries.
      for (const legacyKey of Object.keys(toUpload)) {
        try { localStorage.removeItem(legacyKey); } catch (_) {}
        try { localStorage.removeItem(Object.keys(aliases).find((k) => aliases[k] === legacyKey) || legacyKey); } catch (_) {}
      }
    });
  }
}

const els = {
  runBtn: $('#run-btn'),
  warmBtn: $('#warm-btn'),
  cacheStatus: $('#cache-status'),
  prunedStatus: $('#pruned-status'),
  snapshotStatus: $('#snapshot-status'),
  status: $('#status-text'),
  matchCount: $('#match-count'),
  asOfLabel: $('#as-of-label'),
  body: $('#results-body'),
  thead: document.querySelector('#results-table thead'),
  selectAll: $('#select-all'),
  selectionCount: $('#selection-count'),
  actionsMenuBtn: $('#actions-menu-btn'),
  actionsMenu: $('#actions-menu'),
  fundAnalyseBtn: $('#fund-analyse-btn'),
  portfolioBuyBtn: $('#portfolio-buy-btn'),
  emailBtn: $('#email-btn'),
  shareBtn: $('#share-btn'),
  exportTvBtn: $('#export-tv-btn'),
  alertsAddBtn: $('#alerts-add-btn'),
  reportAddBtn: $('#report-add-btn'),
  exportBtn: $('#export-btn'),
  clearSelectionBtn: $('#clear-selection-btn'),
  columnsBtn: $('#columns-btn'),
  columnMenu: $('#column-menu'),
  exchangeDdBtn: $('#exchange-dd-btn'),
  exchangeDdMenu: $('#exchange-dd-menu'),
  rulesToggle: $('#rules-toggle'),
  rulesBody: $('#rules-body'),
  rulesList: $('#rules-list'),
  rulesClassifyNote: $('#rules-classify-note'),
  ruleName: $('#rule-name'),
  ruleScopeType: $('#rule-scope-type'),
  ruleScopeValue: $('#rule-scope-value'),
  ruleCreateBtn: $('#rule-create-btn'),
  rulesMsg: $('#rules-msg'),
  // Screener-rule criteria modal — opens on "Create rule" (screener type)
  // and on "Update criteria" for an existing screener rule.
  cmModal: $('#criteria-modal'),
  cmForm: $('#criteria-form'),
  cmTitle: $('#criteria-modal-title'),
  cmSubtitle: $('#criteria-modal-subtitle'),
  cmMeta: $('#criteria-modal-meta'),
  cmContext: $('#criteria-modal-context'),
  cmName: $('#cm_rule_name'),
  cmScopeType: $('#cm_rule_scope_type'),
  cmScopeValue: $('#cm_rule_scope_value'),
  cmScopeTickersField: $('#cm-scope-tickers-field'),
  cmScopeTickers: $('#cm_rule_scope_tickers'),
  cmSubmit: $('#criteria-modal-submit'),
  cmMsg: $('#criteria-modal-msg'),
  cmSectionScreener: $('#cm-criteria-screener'),
  cmSectionSetup: $('#cm-criteria-setup'),
  cmSectionStoch: $('#cm-criteria-stoch'),
  cmSectionTechnical: $('#cm-criteria-technical'),
  cmSectionChecklist: $('#cm-criteria-checklist'),
  diagnoseTicker: $('#diagnose-ticker'),
  diagnoseBtn: $('#diagnose-btn'),
  diagnoseClearBtn: $('#diagnose-clear-btn'),
  diagnoseStatus: $('#diagnose-status'),
  diagnoseOutput: $('#diagnose-output'),
  diagnoseBody: $('#diagnose-body'),
  diagnoseToggle: $('#diagnose-toggle'),
  filtersSection: $('#filters-section'),
  filtersToggle: $('#filters-toggle'),
  presetsSelect: $('#presets-select'),
  presetSaveBtn: $('#preset-save-btn'),
  presetDeleteBtn: $('#preset-delete-btn'),
  resetDefaultsBtn: $('#reset-defaults-btn'),
  defaultsMsg: $('#defaults-msg'),
  setupsToggle: $('#setups-toggle'),
  setupsBody: $('#setups-body'),
  setupsList: $('#setups-list'),
  picksToggle: $('#picks-toggle'),
  picksBody: $('#picks-body'),
  picksList: $('#picks-list'),
  picksAsOf: $('#picks-as-of'),
  picksAlertsToggleBtn: $('#picks-alerts-toggle-btn'),
  picksTuneBtn: $('#picks-tune-btn'),
  picksRunBtn: $('#picks-run-btn'),
  picksTune: $('#picks-tune'),
  picksWvc: $('#picks-w-vc'),
  picksWrs: $('#picks-w-rs'),
  picksWva: $('#picks-w-va'),
  picksWmt: $('#picks-w-mt'),
  picksWdp: $('#picks-w-dp'),
  picksWsr: $('#picks-w-sr'),
  picksWvcOut: $('#picks-w-vc-out'),
  picksWrsOut: $('#picks-w-rs-out'),
  picksWvaOut: $('#picks-w-va-out'),
  picksWmtOut: $('#picks-w-mt-out'),
  picksWdpOut: $('#picks-w-dp-out'),
  picksWsrOut: $('#picks-w-sr-out'),
  picksWconfirm: $('#picks-w-confirm'),
  picksWconfirmOut: $('#picks-w-confirm-out'),
  picksPriceMin: $('#picks-price-min'),
  picksPriceMax: $('#picks-price-max'),
  picksLimit: $('#picks-limit'),
  picksMinComposite: $('#picks-min-composite'),
  picksConfirmMin: $('#picks-confirm-min'),
  picksRequireConfirm: $('#picks-require-confirm'),
  picksCountLabel: $('#picks-count-label'),
  momentumToggle: $('#momentum-toggle'),
  momentumBody: $('#momentum-body'),
  momentumList: $('#momentum-list'),
  momentumAsOf: $('#momentum-as-of'),
  momentumCount: $('#momentum-count'),
  momentumSelectionToolbar: $('#momentum-selection-toolbar'),
  momentumSelectAll: $('#momentum-select-all'),
  momentumSelectionCount: $('#momentum-selection-count'),
  momentumClearSelectedBtn: $('#momentum-clear-selected-btn'),
  momentumClearAllBtn: $('#momentum-clear-all-btn'),
  momentumPctChange: $('#momentum-pct-change'),
  momentumRvol: $('#momentum-rvol'),
  momentumRvolLookback: $('#momentum-rvol-lookback'),
  momentumHighLookback: $('#momentum-high-lookback'),
  momentumVolMcap: $('#momentum-vol-mcap'),
  momentumMcapMin: $('#momentum-mcap-min'),
  momentumMcapMax: $('#momentum-mcap-max'),
  momentumSaveBtn: $('#momentum-save-btn'),
  momentumSaveMsg: $('#momentum-save-msg'),
  momentumAlertsToggleBtn: $('#momentum-alerts-toggle-btn'),
  momentumDiagnoseToggle: $('#momentum-diagnose-toggle'),
  momentumDiagnoseBody: $('#momentum-diagnose-body'),
  momentumDiagnoseTicker: $('#momentum-diagnose-ticker'),
  momentumDiagnoseDate: $('#momentum-diagnose-date'),
  momentumDiagnoseBtn: $('#momentum-diagnose-btn'),
  momentumDiagnoseClearBtn: $('#momentum-diagnose-clear-btn'),
  momentumDiagnoseStatus: $('#momentum-diagnose-status'),
  momentumDiagnoseOut: $('#momentum-diagnose-out'),
  optionsTicker: $('#options-ticker'),
  optionsDteMin: $('#options-dte-min'),
  optionsDteMax: $('#options-dte-max'),
  optionsLookupBtn: $('#options-lookup-btn'),
  optionsClearBtn: $('#options-clear-btn'),
  optionsResetDteBtn: $('#options-reset-dte-btn'),
  optionsStatus: $('#options-status'),
  optionsResult: $('#options-result'),
  optionsHistoryList: $('#options-history-list'),
  optionsHistoryStatus: $('#options-history-status'),
  optionsHistoryToggle: $('#options-history-toggle'),
  optionsHistoryBody: $('#options-history-body'),
  optionsHistoryDate: $('#options-history-date'),
  optionsHistoryRefresh: $('#options-history-refresh'),
  optionsScanBtn: $('#options-scan-btn'),
  optionsScanCancelBtn: $('#options-scan-cancel-btn'),
  optionsScanTopN: $('#options-scan-topn'),
  optionsScanPanel: $('#options-scan-panel'),
  optionsScanList: $('#options-scan-list'),
  optionsScanPreviewText: $('#options-scan-preview-text'),
  optionsScanPreviewRefresh: $('#options-scan-preview-refresh'),
  optionsScanAdvToggle: $('#options-scan-advanced-toggle'),
  optionsScanAdvBody: $('#options-scan-advanced-body'),
  optionsAdvPriceFloor: $('#options-adv-price-floor'),
  optionsAdvVolFloor: $('#options-adv-vol-floor'),
  optionsAdvMinDistance: $('#options-adv-min-distance'),
  optionsAdvMidMin: $('#options-adv-mid-min'),
  optionsAdvMidMax: $('#options-adv-mid-max'),
  optionsAdvDirection: $('#options-adv-direction'),
  optionsAdvSkipScanned: $('#options-adv-skip-scanned'),
  optionsAdvSave: $('#options-adv-save'),
  optionsAdvReset: $('#options-adv-reset'),
  optionsAdvStatus: $('#options-adv-status'),
  optionsScanSummary: $('#options-scan-summary'),
  optionsScanToggle: $('#options-scan-toggle'),
  optionsScanBody: $('#options-scan-body'),
  tabBtnStock: $('#tab-btn-stock'),
  tabBtnOptions: $('#tab-btn-options'),
  tabStock: $('#tab-stock'),
  tabOptions: $('#tab-options'),
  setupsStatus: $('#setups-status'),
  setupsMinScore: $('#setups-min-score'),
  setupsMinPrice: $('#setups-min-price'),
  setupsMaxPrice: $('#setups-max-price'),
  setupsMinDollarVol: $('#setups-min-dollar-vol'),
  setupsBaseMin: $('#setups-base-min'),
  setupsIgnitionMin: $('#setups-ignition-min'),
  setupsEarlinessMin: $('#setups-earliness-min'),
  setupsLimit: $('#setups-limit'),
  setupsRunBtn: $('#setups-run-btn'),
  setupsSelectionToolbar: $('#setups-selection-toolbar'),
  setupsSelectAll: $('#setups-select-all'),
  setupsSelectionCount: $('#setups-selection-count'),
  setupsAddWatchlistBtn: $('#setups-add-watchlist-btn'),
  setupsExportTvBtn: $('#setups-export-tv-btn'),
  setupsShareBtn: $('#setups-share-btn'),
  setupsClearSelectionBtn: $('#setups-clear-selection-btn'),
  setupsCreateAlertBtn: $('#setups-create-alert-btn'),
  ruleType: $('#rule-type'),
  hoverChart: $('#hover-chart'),
  hoverChartTitle: $('#hover-chart-title'),
  hoverChartStatus: $('#hover-chart-status'),
  hoverChartContainer: $('#hover-chart-container'),
  hoverChartCloseBtn: $('#hover-chart-close'),
};

const selectedTickers = new Set();

let lastResults = [];
let sortState = { key: null, dir: null }; // dir: 'asc' | 'desc'

const inputs = {
  high_lookback: $('#high_lookback'),
  streak_mode: $('#streak_mode'),
  rsi_min: $('#rsi_min'),
  rsi_max: $('#rsi_max'),
  rsi_dev_min_pct: $('#rsi_dev_min_pct'),
  rsi_dev_max_pct: $('#rsi_dev_max_pct'),
  rvol_lookback: $('#rvol_lookback'),
  rvol_min: $('#rvol_min'),
  avg_volume_min: $('#avg_volume_min'),
  price_min: $('#price_min'),
  price_max: $('#price_max'),
  price_dev_min_pct: $('#price_dev_min_pct'),
  price_dev_max_pct: $('#price_dev_max_pct'),
  ema_dev_min_pct: $('#ema_dev_min_pct'),
  ema_dev_max_pct: $('#ema_dev_max_pct'),
  price_sma10_dev_min_pct: $('#price_sma10_dev_min_pct'),
  price_sma10_dev_max_pct: $('#price_sma10_dev_max_pct'),
  sma10_sma20_dev_min_pct: $('#sma10_sma20_dev_min_pct'),
  sma10_sma20_dev_max_pct: $('#sma10_sma20_dev_max_pct'),
  macd_vs_signal_pct: $('#macd_vs_signal_pct'),
  turnover_min_pct: $('#turnover_min_pct'),
  turnover_max_pct: $('#turnover_max_pct'),
  market_cap_min_m: $('#market_cap_min_m'),
  market_cap_max_m: $('#market_cap_max_m'),
  pct_change_min: $('#pct_change_min'),
  sma_cross_lookback: $('#sma_cross_lookback'),
  sma_slope_turn_lookback: $('#sma_slope_turn_lookback'),
  sma_slope_window: $('#sma_slope_window'),
  sma_min_slope_pct: $('#sma_min_slope_pct'),
  sma_long_flat_max_pct: $('#sma_long_flat_max_pct'),
  sma_volume_mult: $('#sma_volume_mult'),
};

const refreshUniverseBtn = $('#refresh-universe-btn');

const toggles = {
  apply_high: $('#apply_high'),
  apply_rsi: $('#apply_rsi'),
  apply_rsi_dev: $('#apply_rsi_dev'),
  apply_rsi_rising: $('#apply_rsi_rising'),
  apply_rvol: $('#apply_rvol'),
  apply_avg_volume: $('#apply_avg_volume'),
  apply_price: $('#apply_price'),
  apply_price_dev: $('#apply_price_dev'),
  apply_ema_dev: $('#apply_ema_dev'),
  apply_price_sma10_dev: $('#apply_price_sma10_dev'),
  apply_sma10_sma20_dev: $('#apply_sma10_sma20_dev'),
  apply_macd_vs_signal: $('#apply_macd_vs_signal'),
  macd_within_pct: $('#macd_within_pct'),
  macd_above_signal: $('#macd_above_signal'),
  macd_line_rising: $('#macd_line_rising'),
  apply_macd_hist_rising: $('#apply_macd_hist_rising'),
  apply_turnover: $('#apply_turnover'),
  apply_market_cap: $('#apply_market_cap'),
  apply_pct_change: $('#apply_pct_change'),
  apply_sma_revival: $('#apply_sma_revival'),
  sma_require_long_flat: $('#sma_require_long_flat'),
  sma_require_volume: $('#sma_require_volume'),
};

// Parallel inputs/toggles for the screener-rule criteria modal — same keys
// so the same serialiser can build a query string from either set.
const modalInputs = {
  high_lookback: $('#cm_high_lookback'),
  streak_mode: $('#cm_streak_mode'),
  rsi_min: $('#cm_rsi_min'),
  rsi_max: $('#cm_rsi_max'),
  rsi_dev_min_pct: $('#cm_rsi_dev_min_pct'),
  rsi_dev_max_pct: $('#cm_rsi_dev_max_pct'),
  rvol_lookback: $('#cm_rvol_lookback'),
  rvol_min: $('#cm_rvol_min'),
  avg_volume_min: $('#cm_avg_volume_min'),
  price_min: $('#cm_price_min'),
  price_max: $('#cm_price_max'),
  price_dev_min_pct: $('#cm_price_dev_min_pct'),
  price_dev_max_pct: $('#cm_price_dev_max_pct'),
  ema_dev_min_pct: $('#cm_ema_dev_min_pct'),
  ema_dev_max_pct: $('#cm_ema_dev_max_pct'),
  price_sma10_dev_min_pct: $('#cm_price_sma10_dev_min_pct'),
  price_sma10_dev_max_pct: $('#cm_price_sma10_dev_max_pct'),
  sma10_sma20_dev_min_pct: $('#cm_sma10_sma20_dev_min_pct'),
  sma10_sma20_dev_max_pct: $('#cm_sma10_sma20_dev_max_pct'),
  macd_vs_signal_pct: $('#cm_macd_vs_signal_pct'),
  turnover_min_pct: $('#cm_turnover_min_pct'),
  turnover_max_pct: $('#cm_turnover_max_pct'),
  market_cap_min_m: $('#cm_market_cap_min_m'),
  market_cap_max_m: $('#cm_market_cap_max_m'),
  pct_change_min: $('#cm_pct_change_min'),
  sma_cross_lookback: $('#cm_sma_cross_lookback'),
  sma_slope_turn_lookback: $('#cm_sma_slope_turn_lookback'),
  sma_slope_window: $('#cm_sma_slope_window'),
  sma_min_slope_pct: $('#cm_sma_min_slope_pct'),
  sma_long_flat_max_pct: $('#cm_sma_long_flat_max_pct'),
  sma_volume_mult: $('#cm_sma_volume_mult'),
};
const modalToggles = {
  apply_high: $('#cm_apply_high'),
  apply_rsi: $('#cm_apply_rsi'),
  apply_rsi_dev: $('#cm_apply_rsi_dev'),
  apply_rsi_rising: $('#cm_apply_rsi_rising'),
  apply_rvol: $('#cm_apply_rvol'),
  apply_avg_volume: $('#cm_apply_avg_volume'),
  apply_price: $('#cm_apply_price'),
  apply_price_dev: $('#cm_apply_price_dev'),
  apply_ema_dev: $('#cm_apply_ema_dev'),
  apply_price_sma10_dev: $('#cm_apply_price_sma10_dev'),
  apply_sma10_sma20_dev: $('#cm_apply_sma10_sma20_dev'),
  apply_macd_vs_signal: $('#cm_apply_macd_vs_signal'),
  macd_within_pct: $('#cm_macd_within_pct'),
  macd_above_signal: $('#cm_macd_above_signal'),
  macd_line_rising: $('#cm_macd_line_rising'),
  apply_macd_hist_rising: $('#cm_apply_macd_hist_rising'),
  apply_turnover: $('#cm_apply_turnover'),
  apply_market_cap: $('#cm_apply_market_cap'),
  apply_pct_change: $('#cm_apply_pct_change'),
  apply_sma_revival: $('#cm_apply_sma_revival'),
  sma_require_long_flat: $('#cm_sma_require_long_flat'),
  sma_require_volume: $('#cm_sma_require_volume'),
};

// Setup-rule criteria fields inside the same modal (shown when rule
// type = setup). Keyed to match what the backend's setup_params expects.
const setupModalInputs = {
  score_min: $('#cm_setup_score_min'),
  min_price: $('#cm_setup_min_price'),
  max_price: $('#cm_setup_max_price'),
  min_dollar_vol: $('#cm_setup_min_dollar_vol'),
  // Optional per-sub-score floors (0–100, 0 = ignored). AND-stack with
  // score_min so a rule can require e.g. base ≥ 70 + ignition ≥ 50
  // without raising the composite gate (which would lose any setup
  // strong in one dimension but mid overall).
  base_min: $('#cm_setup_base_min'),
  ignition_min: $('#cm_setup_ignition_min'),
  earliness_min: $('#cm_setup_earliness_min'),
};

const listAllCb = $('#list_all');
const listCheckboxes = Array.from(document.querySelectorAll('input[data-list-key]'));
const asOfSelect = $('#as_of_offset');

function setStatus(text) { els.status.textContent = text; }

function fmtNum(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return Number(n).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function fmtVol(n) {
  if (!n && n !== 0) return '—';
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return String(n);
}

function getSelectedListKeys() {
  return listCheckboxes.filter((cb) => cb.checked).map((cb) => cb.dataset.listKey);
}

// --- cache-status indicator -----------------------------------------------
// Shows next to Run: "cache: 7950/8126 warm" — colour-coded so the user knows
// whether the next screen will be fast (disk) or slow (cold, hits Yahoo).
let _cacheStatusTimer = null;

async function refreshCacheStatus() {
  if (!els.cacheStatus) return;
  const sel = getSelectedListKeys();
  const qs = new URLSearchParams();
  if (sel.length && listCheckboxes.length && sel.length < listCheckboxes.length) {
    qs.set('lists', sel.join(','));
  }
  try {
    const res = await fetch('/api/admin/cache-status?' + qs.toString());
    if (!res.ok) return;
    const s = await res.json();
    if (!s.total) {
      els.cacheStatus.textContent = '';
      els.cacheStatus.classList.remove('warn', 'cold');
      return;
    }
    const pct = Math.round((100 * s.warm) / s.total);
    els.cacheStatus.textContent = `cache: ${s.warm.toLocaleString()}/${s.total.toLocaleString()} warm`;
    els.cacheStatus.classList.toggle('cold', pct < 10);
    els.cacheStatus.classList.toggle('warn', pct >= 10 && pct < 80);
    const tip = pct >= 80
      ? `${pct}% cached — screen will be fast.`
      : `${pct}% cached. A cold run on the rest (~${(s.total - s.warm).toLocaleString()} tickers) hits Yahoo and may take minutes — risks a gateway timeout. Click Warm cache first for a smooth run.`;
    els.cacheStatus.title = tip;
  } catch (_) { /* silent */ }
}

function scheduleCacheStatus(delayMs = 350) {
  if (_cacheStatusTimer) clearTimeout(_cacheStatusTimer);
  _cacheStatusTimer = setTimeout(() => {
    refreshCacheStatus();
    refreshPrunedStatus();
  }, delayMs);
}

// --- pruned-ticker indicator ---------------------------------------------
// The warm-cache prune logic drops tickers from the universe after they
// fail PRUNE_THRESHOLD consecutive days. Surface the count + a click
// path to restore so it's not a black-box change.

async function refreshPrunedStatus() {
  if (!els.prunedStatus) return;
  try {
    const res = await fetch('/api/admin/pruned-tickers', { cache: 'no-store' });
    if (!res.ok) return;
    const s = await res.json();
    const pruned = s.pruned || [];
    const near = s.near_prune || [];
    if (!pruned.length && !near.length) {
      els.prunedStatus.hidden = true;
      els.prunedStatus.textContent = '';
      return;
    }
    els.prunedStatus.hidden = false;
    const parts = [];
    if (pruned.length) parts.push(`${pruned.length} pruned`);
    if (near.length)   parts.push(`${near.length} near`);
    els.prunedStatus.textContent = parts.join(' · ');
    els.prunedStatus.classList.toggle('warn', pruned.length > 0);
    const sample = pruned.slice(0, 10).join(', ');
    const more = pruned.length > 10 ? `, +${pruned.length - 10} more` : '';
    const nearTxt = near.length
      ? `\n\n${near.length} ticker(s) ${'↑'} ${s.threshold} fail-days — one more failed day and they'll be pruned: ` + near.slice(0, 5).map((n) => `${n.ticker}(${n.fail_count})`).join(', ')
      : '';
    els.prunedStatus.title = pruned.length
      ? `Auto-pruned by warm-cache after ${s.threshold} consecutive failed days. Click to restore all.\n\nPruned: ${sample}${more}${nearTxt}`
      : `${near.length} ticker(s) approaching the prune threshold (${s.threshold} fail-days).${nearTxt}`;
  } catch (_) { /* silent */ }
}

async function restorePrunedAll() {
  if (!confirm('Restore all auto-pruned tickers and reset failure counters?')) return;
  try {
    const res = await fetch('/api/admin/pruned-tickers/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ all: true }),
    });
    if (!res.ok) {
      setStatus('restore failed: HTTP ' + res.status);
      return;
    }
    const data = await res.json();
    setStatus(`restored ${data.restored} ticker(s) to the universe`);
    refreshPrunedStatus();
    scheduleCacheStatus(100);
  } catch (err) {
    setStatus('restore failed: ' + (err && err.message ? err.message : 'network error'));
  }
}

if (els.prunedStatus) {
  els.prunedStatus.style.cursor = 'pointer';
  els.prunedStatus.addEventListener('click', restorePrunedAll);
}

async function refreshSnapshotStatus() {
  if (!els.snapshotStatus) return;
  try {
    const res = await fetch('/api/admin/snapshot/status');
    if (!res.ok) return;
    const s = await res.json();
    if (!s.enabled) {
      const diag = s.diagnostics || {};
      els.snapshotStatus.textContent = 'snapshot: off';
      els.snapshotStatus.classList.add('cold');
      els.snapshotStatus.classList.remove('warn');
      const reason = diag.init_error || (diag.database_url_set ? 'DB connection failed' : 'DATABASE_URL env var not set on this worker');
      els.snapshotStatus.title = `Snapshot disabled. ${reason}. `
        + `Worker sees: DATABASE_URL=${diag.database_url_set ? 'set' : 'unset'}`
        + (diag.database_url_host ? ` (host=${diag.database_url_host}, scheme=${diag.database_url_scheme})` : '')
        + (diag.driver_error ? ` · driver_error=${diag.driver_error}` : '');
      return;
    }
    const dates = s.available_dates || [];
    if (s.running) {
      const pct = s.total ? Math.round((100 * s.done) / s.total) : 0;
      const tag = s.cancelled ? ' (stopping…)' : '';
      els.snapshotStatus.textContent = `snapshot: writing ${s.done}/${s.total} (${pct}%)${tag} · click to stop`;
      els.snapshotStatus.classList.remove('cold');
      els.snapshotStatus.classList.add('warn');
      els.snapshotStatus.title = 'Snapshot write in progress. Click to cancel.';
      els.snapshotStatus.style.cursor = 'pointer';
      setTimeout(refreshSnapshotStatus, 4000);
      return;
    }
    els.snapshotStatus.style.cursor = 'pointer';
    const ran = !!(s.finished_at && s.started_at);
    const wrote = s.last_written || 0;

    // Latest run wrote 0 rows: foreground the skip breakdown right in
    // the pill text so the user can see *why* without hovering.
    const skipParts = [
      ['missing', s.skipped_missing],
      ['stale', s.skipped_stale],
      ['unenriched', s.skipped_unenriched],
      ['corrupt', s.skipped_corrupt],
      ['short', s.skipped_short],
      ['row_none', s.skipped_row_none],
    ].filter(([, n]) => n > 0).map(([k, n]) => `${k}=${n.toLocaleString()}`);
    if (ran && wrote === 0) {
      const skipTxt = skipParts.length ? ` (${skipParts.join(', ')})` : '';
      const errTxt = s.last_error ? ' · DB error' : '';
      els.snapshotStatus.textContent = `snapshot: 0 rows${skipTxt}${errTxt} · click to retry`;
      els.snapshotStatus.classList.remove('warn');
      els.snapshotStatus.classList.add('cold');
      const lines = [
        `Last run wrote 0 rows. Processed ${s.done}/${s.total} pickles.`,
        skipParts.length ? `Skipped: ${skipParts.join(', ')}` : '',
        s.last_error ? `DB error: ${s.last_error}` : '',
      ].filter(Boolean);
      els.snapshotStatus.title = lines.join(' · ');
      return;
    }

    if (!dates.length) {
      els.snapshotStatus.textContent = 'snapshot: empty · click to write';
      els.snapshotStatus.classList.remove('warn');
      els.snapshotStatus.classList.add('cold');
      els.snapshotStatus.title = 'No snapshot rows yet. Click to write the current pickle cache to the DB.';
      return;
    }
    const latest = dates[0];
    const counts = s.date_counts || [];
    const latestEntry = counts.find((d) => d.date === latest);
    // Show the real number of rows in the DB for the date — not
    // last_written, which only reflects the most recent write run.
    const dbRows = latestEntry ? latestEntry.rows : wrote;
    els.snapshotStatus.textContent = `snapshot: ${latest}, ${dbRows.toLocaleString()} rows · click to refresh`;
    els.snapshotStatus.classList.remove('cold', 'warn');
    const byDate = counts.map((d) => `${d.date}=${d.rows.toLocaleString()}`).join(', ');
    const skipTip = skipParts.length ? ` Skipped on last run: ${skipParts.join(', ')}.` : '';
    els.snapshotStatus.title = `Rows in DB by date: ${byDate || '(none)'}. `
      + `Last write run added ${wrote.toLocaleString()} rows.${skipTip} `
      + `Retention: ${s.retention_days} days. `
      + `Click to write a fresh snapshot from the current pickle cache.`;
  } catch (_) { /* silent */ }
}

function buildQuery() {
  const params = new URLSearchParams();
  for (const [k, el] of Object.entries(inputs)) {
    params.set(k, el.value);
  }
  for (const [k, el] of Object.entries(toggles)) {
    params.set(k, el.checked ? '1' : '0');
  }
  const selectedLists = getSelectedListKeys();
  if (listCheckboxes.length && selectedLists.length < listCheckboxes.length) {
    // Subset (or none) selected — send the explicit list. Empty string tells
    // the backend "no lists" (returns no candidates); the UI normally
    // disables the Run button before this can happen.
    params.set('lists', selectedLists.join(','));
  }
  if (asOfSelect) {
    // Send the literal date (drift-proof). Server still accepts
    // as_of_offset as a fallback for any legacy bookmark/link.
    const v = asOfSelect.value || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      params.set('as_of', v);
    } else {
      params.set('as_of_offset', v || '0');
    }
  }
  return params.toString();
}

function updateExchangeDdLabel() {
  if (!els.exchangeDdBtn || !listCheckboxes.length) return;
  const total = listCheckboxes.length;
  const checked = listCheckboxes.filter((cb) => cb.checked).length;
  els.exchangeDdBtn.textContent = checked === 0 ? 'No exchanges'
    : checked === total ? 'All exchanges'
    : `${checked} of ${total} exchanges`;
}

function updateListAllState() {
  if (!listAllCb || !listCheckboxes.length) return;
  const total = listCheckboxes.length;
  const checked = listCheckboxes.filter((cb) => cb.checked).length;
  listAllCb.checked = checked === total;
  listAllCb.indeterminate = checked > 0 && checked < total;
  updateExchangeDdLabel();
  // Disable Run if nothing is selected — empty universe is not a useful screen.
  if (els.runBtn) {
    if (checked === 0) {
      els.runBtn.disabled = true;
      els.runBtn.title = 'Select at least one list / exchange';
    } else {
      els.runBtn.disabled = false;
      els.runBtn.title = '';
    }
  }
}

function onListAllChange() {
  if (!listAllCb) return;
  const checked = listAllCb.checked;
  listCheckboxes.forEach((cb) => { cb.checked = checked; });
  updateListAllState();
}

function syncDisabledStates() {
  const map = {
    apply_high: 'high',
    apply_rsi: 'rsi',
    apply_rsi_dev: 'rsi_dev',
    apply_rsi_rising: 'rsi_rising',
    apply_rvol: 'rvol',
    apply_avg_volume: 'avg_volume',
    apply_price: 'price',
    apply_price_dev: 'price_dev',
    apply_ema_dev: 'ema_dev',
    apply_price_sma10_dev: 'price_sma10_dev',
    apply_sma10_sma20_dev: 'sma10_sma20_dev',
    apply_macd_vs_signal: 'macd_vs_signal',
    apply_macd_hist_rising: 'macd_hist_rising',
    apply_turnover: 'turnover',
    apply_market_cap: 'market_cap',
    apply_pct_change: 'pct_change',
    apply_sma_revival: 'sma_revival',
  };
  for (const [toggleId, groupKey] of Object.entries(map)) {
    const t = toggles[toggleId];
    const group = document.querySelector(`.filter-group[data-group="${groupKey}"]`);
    if (!t || !group) continue;
    group.classList.toggle('disabled', !t.checked);
  }
}

// --- saved filter presets ------------------------------------------------
// Named filter presets persisted SERVER-SIDE in Postgres so the same
// setups appear from every device and survive a browser refresh. The
// previous version stored them in localStorage which (a) was per-device
// and (b) could be evicted by Safari ITP / private mode.
//
// API contract:
//   GET  /api/filter-presets
//     → { presets: [{name, state, last_used_at}], last_used, max }
//   POST /api/filter-presets   body: {action, name?, state?}
//     actions: save | delete | select | reset
//     → same shape as GET, plus {ok, error?}
//
// The client keeps a small in-memory cache `_presetCache` so dropdown
// renders don't re-fetch. We refresh it on every mutation by reading
// the response body the server already returned.

const FILTER_PRESETS_KEY = 'filter_presets_v1';   // legacy localStorage
const FILTER_DEFAULTS_KEY = 'filter_defaults_v1'; // legacy single-default
const MAX_PRESETS = 5;
let _presetCache = { presets: [], last_used: null, max: MAX_PRESETS };
let _presetsHydrated = false;
// The name of the preset whose values are currently loaded. Tracked
// separately from the dropdown because the dropdown snaps back to its
// placeholder after each load (so the same preset can be re-selected —
// a native <select> won't re-fire 'change' for the option it already
// shows). Drives the Delete button.
let _presetActiveName = '';
// True once the user edits any filter after a preset loaded (or from a
// fresh/reset state) — i.e. the live filters no longer match what
// _presetActiveName was saved/loaded as. Paper-portfolio buys read this
// so a tweaked-but-unsaved filter set is labeled "manual" instead of
// misattributing P&L to a preset name that no longer describes it.
// Programmatic value changes (applyFilterState) don't fire input/change,
// so loading a preset doesn't spuriously mark itself dirty.
let _presetDirty = false;
(function () {
  const filters = document.getElementById('filters-section');
  if (!filters) return;
  const markDirty = () => { _presetDirty = true; };
  filters.addEventListener('input', markDirty);
  filters.addEventListener('change', markDirty);
})();

function setDefaultsMsg(text, kind) {
  if (!els.defaultsMsg) return;
  els.defaultsMsg.textContent = text || '';
  els.defaultsMsg.style.color = kind === 'error' ? 'var(--red)'
    : kind === 'ok' ? 'var(--green)' : '';
}

function collectFilterState() {
  const state = { inputs: {}, toggles: {}, exchanges: [] };
  for (const [k, el] of Object.entries(inputs)) {
    if (el) state.inputs[k] = el.value;
  }
  for (const [k, el] of Object.entries(toggles)) {
    if (el) state.toggles[k] = el.checked;
  }
  state.exchanges = listCheckboxes.filter((cb) => cb.checked).map((cb) => cb.dataset.listKey);
  return state;
}

function applyFilterState(state) {
  if (!state || typeof state !== 'object') return;
  for (const [k, v] of Object.entries(state.inputs || {})) {
    if (inputs[k] != null && v != null) inputs[k].value = v;
  }
  for (const [k, v] of Object.entries(state.toggles || {})) {
    if (toggles[k] != null) toggles[k].checked = !!v;
  }
  if (Array.isArray(state.exchanges)) {
    const want = new Set(state.exchanges);
    listCheckboxes.forEach((cb) => { cb.checked = want.has(cb.dataset.listKey); });
  }
  syncDisabledStates();
  updateListAllState();
  updateHighHeader();
  // Programmatic value changes don't fire input/change, so tell the
  // filter-summary (section badges + active chips) to recompute.
  document.dispatchEvent(new Event('filters:changed'));
}

// --- server-backed preset store -----------------------------------------

async function fetchPresets() {
  const res = await fetch('/api/filter-presets');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function mutatePresets(action, body) {
  const res = await fetch('/api/filter-presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...(body || {}) }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function renderPresetOptions(store, selectedName) {
  if (!els.presetsSelect) return;
  const sel = selectedName != null ? selectedName : els.presetsSelect.value;
  els.presetsSelect.innerHTML = '';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = store.presets.length ? '— select —' : '— none saved —';
  els.presetsSelect.appendChild(placeholder);
  store.presets.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.name;
    opt.textContent = p.name;
    els.presetsSelect.appendChild(opt);
  });
  els.presetsSelect.value = store.presets.some((p) => p.name === sel) ? sel : '';
  updatePresetButtonState(store);
}

function updatePresetButtonState(store) {
  const count = store.presets.length;
  // Delete keys off the tracked active preset, not the live dropdown
  // value, because the dropdown snaps back to its placeholder after each
  // load (see onPresetSelect).
  const hasActive = !!_presetActiveName
    && store.presets.some((p) => p.name === _presetActiveName);
  if (els.presetDeleteBtn) {
    els.presetDeleteBtn.disabled = !hasActive;
    els.presetDeleteBtn.title = hasActive
      ? `Delete the loaded filter "${_presetActiveName}".`
      : 'Load a saved filter to delete it.';
  }
  if (els.presetSaveBtn) {
    els.presetSaveBtn.title = count >= (store.max || MAX_PRESETS)
      ? `You have ${count} saved (the max). Saving will overwrite an existing name.`
      : `Save the current filters under a name (up to ${store.max || MAX_PRESETS}). Re-using a name overwrites it.`;
  }
}

function _applyStoreFromResponse(data, selectedName) {
  if (data && Array.isArray(data.presets)) {
    _presetCache = {
      presets: data.presets,
      last_used: data.last_used || null,
      max: typeof data.max === 'number' ? data.max : MAX_PRESETS,
    };
    renderPresetOptions(_presetCache, selectedName);
  }
}

async function savePreset() {
  // Pre-fill with the loaded preset's name (the dropdown snaps back to
  // its placeholder after loading) so "Save as…" defaults to overwriting
  // the filter you're currently working from.
  const current = _presetActiveName
    || (els.presetsSelect && els.presetsSelect.value) || '';
  let name = window.prompt(
    `Name this filter setup (up to ${_presetCache.max || MAX_PRESETS} saved). ` +
    `Re-use a name to overwrite it.`, current);
  if (name == null) return;
  name = name.trim();
  if (!name) { setDefaultsMsg('Enter a name to save.', 'error'); return; }

  setDefaultsMsg('Saving…', '');
  const { ok, status, data } = await mutatePresets('save', { name, state: collectFilterState() });
  if (ok) {
    _presetActiveName = data.name || name;
    _presetDirty = false;
    _applyStoreFromResponse(data, '');
    setDefaultsMsg(`Saved "${data.name || name}".`, 'ok');
  } else if (status === 409 && data.error === 'cap_reached') {
    setDefaultsMsg(
      `Limit is ${data.max || MAX_PRESETS} setups. Delete one, or re-use an existing name to overwrite.`,
      'error');
  } else if (data && data.error === 'no_db') {
    setDefaultsMsg('Could not save — server has no database configured.', 'error');
  } else {
    setDefaultsMsg('Could not save (server error). Try again in a moment.', 'error');
  }
}

async function onPresetSelect() {
  const name = (els.presetsSelect && els.presetsSelect.value) || '';
  // Snap the dropdown back to the placeholder so the SAME preset can be
  // selected again later. A native <select> doesn't re-fire 'change'
  // when you re-pick the option it already shows, so without this the
  // last-loaded / last-used preset silently fails to re-apply — the
  // reported bug where the pre-selected filter "does not populate".
  if (els.presetsSelect) els.presetsSelect.value = '';
  if (!name) { updatePresetButtonState(_presetCache); return; }
  const preset = _presetCache.presets.find((p) => p.name === name);
  if (!preset) { updatePresetButtonState(_presetCache); return; }
  _presetActiveName = name;
  _presetDirty = false;
  applyFilterState(preset.state);
  updatePresetButtonState(_presetCache);
  setDefaultsMsg(`Loaded "${name}".`, 'ok');
  // Best-effort touch — failure is fine, the values are already loaded.
  mutatePresets('select', { name }).then(({ data, ok }) => {
    if (ok) _presetCache.last_used = (data && data.last_used) || name;
  }).catch(() => { /* ignore */ });
}

async function deletePreset() {
  // Delete the loaded preset (the dropdown has snapped back to its
  // placeholder), falling back to the dropdown value just in case.
  const name = _presetActiveName
    || (els.presetsSelect && els.presetsSelect.value) || '';
  if (!name) return;
  setDefaultsMsg('Deleting…', '');
  const { ok, data } = await mutatePresets('delete', { name });
  if (ok) {
    if (_presetActiveName === name) _presetActiveName = '';
    _applyStoreFromResponse(data, '');
    setDefaultsMsg(`Deleted "${name}".`, '');
  } else {
    setDefaultsMsg('Could not delete (server error).', 'error');
  }
}

// --- one-time migration from legacy localStorage to the server --------
async function _migrateLegacyLocalstoragePresets() {
  let migrated = 0;
  // (1) New-format localStorage from PR #71 → server.
  try {
    const raw = localStorage.getItem(FILTER_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) || {};
      const presets = Array.isArray(parsed.presets) ? parsed.presets : [];
      for (const p of presets.slice(0, MAX_PRESETS)) {
        if (p && typeof p.name === 'string' && p.state) {
          await mutatePresets('save', { name: p.name, state: p.state }).catch(() => {});
          migrated++;
        }
      }
      if (parsed.lastUsed) {
        await mutatePresets('select', { name: parsed.lastUsed }).catch(() => {});
      }
      localStorage.removeItem(FILTER_PRESETS_KEY);
    }
  } catch (_) { /* ignore */ }
  // (2) Older single-default localStorage → "Default" preset.
  try {
    const legacy = localStorage.getItem(FILTER_DEFAULTS_KEY);
    if (legacy) {
      const state = JSON.parse(legacy);
      if (state && typeof state === 'object') {
        await mutatePresets('save', { name: 'Default', state }).catch(() => {});
        migrated++;
      }
      localStorage.removeItem(FILTER_DEFAULTS_KEY);
    }
  } catch (_) { /* ignore */ }
  return migrated;
}

// On page load: fetch presets from the server and auto-apply last-used.
async function loadFilterDefaults() {
  let data;
  try {
    data = await fetchPresets();
  } catch (err) {
    setDefaultsMsg('Saved filters unavailable (server unreachable).', 'error');
    return;
  }
  // First-run migration: server is empty AND something old lives in
  // localStorage → push it up so users don't lose their saved setups
  // from the PR #71 release.
  const hasLegacy = !!(localStorage.getItem(FILTER_PRESETS_KEY)
                       || localStorage.getItem(FILTER_DEFAULTS_KEY));
  if ((!data.presets || data.presets.length === 0) && hasLegacy) {
    await _migrateLegacyLocalstoragePresets();
    try { data = await fetchPresets(); } catch (_) { /* keep stale data */ }
  } else if (hasLegacy) {
    // Server already has presets — the user adopted server storage on
    // another device. Drop the local copies to avoid future confusion.
    try { localStorage.removeItem(FILTER_PRESETS_KEY); } catch (_) {}
    try { localStorage.removeItem(FILTER_DEFAULTS_KEY); } catch (_) {}
  }
  // Leave the dropdown on its placeholder (don't pre-select last_used),
  // so that selecting last_used later still fires 'change' and loads.
  _applyStoreFromResponse(data, '');
  if (data.last_used) {
    const preset = (data.presets || []).find((p) => p.name === data.last_used);
    if (preset) {
      _presetActiveName = data.last_used;
      _presetDirty = false;
      applyFilterState(preset.state);
      updatePresetButtonState(_presetCache);
      setDefaultsMsg(`Loaded "${data.last_used}" (last used).`, '');
    }
  }
  _presetsHydrated = true;
}

async function resetFilterDefaults() {
  // Clear server-side last_used (keeps saved presets) and reload to
  // restore the HTML `value=` defaults.
  try { await mutatePresets('reset', {}); } catch (_) { /* ignore */ }
  location.reload();
}

async function loadDates() {
  if (!asOfSelect) return;
  try {
    const res = await fetch('/api/dates');
    const data = await res.json();
    const dates = data.dates || [];
    if (!dates.length) return;
    asOfSelect.innerHTML = '';
    dates.forEach((d, i) => {
      const opt = document.createElement('option');
      // Value is the date string (not the offset) so submission carries
      // the user's literal choice. If the server's calendar advances
      // between page load and submit, the user still gets the date they
      // picked instead of "whatever offset 1 means now". `dataset.offset`
      // stays for any reader that still wants the index.
      opt.value = d.date;
      opt.dataset.offset = String(d.offset);
      const head = i === 0 ? `${d.date} (latest)` : d.date;
      // Only flag snapshot-backed dates explicitly — historical dates
      // outside the snapshot window just show the bare date.
      const tag = d.in_snapshot ? ' • snapshot' : '';
      opt.textContent = head + tag;
      opt.title = d.in_snapshot
        ? 'Served from the Postgres snapshot — fast.'
        : '';
      asOfSelect.appendChild(opt);
    });
  } catch (err) {
    console.warn('date list load failed:', err);
  }
}

let _screenAbort = null;

function setRunButtonState(running) {
  if (!els.runBtn) return;
  if (running) {
    els.runBtn.textContent = 'Stop';
    els.runBtn.classList.remove('primary');
    els.runBtn.classList.add('warn');
  } else {
    els.runBtn.textContent = 'Run screen';
    els.runBtn.classList.add('primary');
    els.runBtn.classList.remove('warn');
  }
}

async function runScreen() {
  if (_screenAbort) {
    // Already running — second click acts as Stop.
    _screenAbort.abort();
    return;
  }
  _screenAbort = new AbortController();
  setRunButtonState(true);
  setStatus('running…');
  els.body.innerHTML = `<tr class="empty"><td colspan="${emptyColspan()}">Fetching market data — this may take 30–90s on a cold cache…</td></tr>`;
  els.matchCount.textContent = '';
  if (els.asOfLabel) els.asOfLabel.textContent = '';
  updateHighHeader();
  try {
    const res = await fetch('/api/screen?' + buildQuery(), { signal: _screenAbort.signal });
    if (!res.ok) {
      // The server explains a refused cold run (503) in JSON — show that
      // rather than a bare status code.
      let detail = '';
      try { detail = (await res.json()).error || ''; } catch (e) { /* not JSON */ }
      throw new Error(detail || 'HTTP ' + res.status);
    }
    const data = await res.json();
    lastResults = data.results || [];
    renderTable();
    if (els.asOfLabel) {
      const d = data.as_of_date || (asOfSelect && asOfSelect.options[asOfSelect.selectedIndex]?.text) || '';
      // `note` is set when the server served an older snapshot date because
      // the requested one would have needed a cold full-universe run.
      els.asOfLabel.textContent = d ? `as of ${d}${data.note ? ' ⚠' : ''}` : '';
      els.asOfLabel.title = data.note || '';
    }
    setStatus(data.cached ? 'cached' : `done in ${data.elapsed_sec || '?'}s`);
    if (data.note) {
      els.body.insertAdjacentHTML('afterbegin',
        `<tr class="empty"><td colspan="${emptyColspan()}">${escapeHtml(data.note)}</td></tr>`);
    }
    if (asOfSelect && asOfSelect.options.length <= 1) loadDates();
  } catch (err) {
    if (err && err.name === 'AbortError') {
      setStatus('stopped');
      els.body.innerHTML = `<tr class="empty"><td colspan="${emptyColspan()}">Stopped.</td></tr>`;
    } else {
      console.error(err);
      setStatus('error');
      els.body.innerHTML = `<tr class="empty"><td colspan="${emptyColspan()}">Error: ${err.message}</td></tr>`;
    }
  } finally {
    _screenAbort = null;
    setRunButtonState(false);
    scheduleCacheStatus();  // a run warmed many ticker files; reflect that
  }
}

// The high-lookback column's header label is dynamic (e.g. "3d HC"),
// so a streak-input change just re-renders the header.
function updateHighHeader() {
  renderHeader();
}

function applySortIndicators() {
  if (!els.thead) return;
  els.thead.querySelectorAll('th[data-sort]').forEach((th) => {
    th.classList.remove('sort-asc', 'sort-desc');
    if (sortState.key && th.dataset.sort === sortState.key) {
      th.classList.add(sortState.dir === 'asc' ? 'sort-asc' : 'sort-desc');
    }
  });
}

function sortedResults() {
  if (!sortState.key) return lastResults;
  const th = els.thead && els.thead.querySelector(`th[data-sort="${sortState.key}"]`);
  const type = th ? th.dataset.type : 'text';
  const sign = sortState.dir === 'asc' ? 1 : -1;
  const out = lastResults.slice();
  out.sort((a, b) => {
    const va = a[sortState.key];
    const vb = b[sortState.key];
    if (va === vb) return 0;
    if (va === null || va === undefined) return 1;
    if (vb === null || vb === undefined) return -1;
    if (type === 'num') return (Number(va) - Number(vb)) * sign;
    return String(va).localeCompare(String(vb)) * sign;
  });
  return out;
}

// --- table columns (show / hide / reorder) --------------------------------
// Columns are data-driven so the user can hide them and drag-reorder them.
// The leading checkbox column is fixed and not part of this list. The order
// array and hidden-key set persist in localStorage.

const COLUMN_DEFS = [
  { key: 'ticker', label: 'Ticker', type: 'text',
    title: 'Stock ticker symbol. Hover a ticker in a row to pop up its price chart. Click the header to sort; drag it to reorder columns.',
    render: (r) => `<td data-ticker="${escapeHtml(r.ticker)}"><strong>${escapeHtml(r.ticker)}</strong></td>` },
  { key: 'momentum_score', label: 'Momentum', type: 'num',
    title: 'Heuristic 0-100 momentum-continuation score: a weighted blend of RSI position, EMA stack, MACD strength + slope, relative volume, streak breakout, and turnover. Higher = more indicators aligned for further upside. A ranking signal, not a calibrated probability.',
    render: (r) => {
      const m = r.momentum_score;
      const c = (m == null) ? '' : (m >= 70 ? 'pos' : (m < 40 ? 'neg' : ''));
      return `<td class="num ${c}"><strong>${m == null ? '—' : fmtNum(m, 1)}</strong></td>`;
    } },
  { key: 'name', label: 'Name', type: 'text',
    title: 'Company name.',
    render: (r) => `<td>${escapeHtml(r.name || '')}</td>` },
  { key: 'exchange', label: 'Ex.', type: 'text',
    title: 'Listing exchange — US or TSX (Canada).',
    render: (r) => `<td><span class="chip">${escapeHtml(r.exchange || '')}</span></td>` },
  { key: 'close', label: 'Prev close', type: 'num',
    title: "The previous trading day's closing price, in dollars — the bar the screen evaluates.",
    render: (r) => `<td class="num">${fmtNum(r.close)}</td>` },
  { key: 'pct_change', label: '% chg', type: 'num',
    title: "Percent change of the close versus the prior day's close. Green = up, red = down.",
    render: (r) => `<td class="num ${r.pct_change >= 0 ? 'pos' : 'neg'}">${r.pct_change >= 0 ? '+' : ''}${fmtNum(r.pct_change)}%</td>` },
  { key: 'high_lookback', label: '2d HH', type: 'num',
    title: 'End-of-streak value — the latest higher-high (or higher-close, per the streak mode) that completes the consecutive-up price streak.',
    render: (r) => `<td class="num">${fmtNum(r.high_lookback)}</td>` },
  { key: 'rsi', label: 'RSI(14)', type: 'num',
    title: 'Wilder RSI(14): a 0-100 momentum oscillator. Below ~30 is oversold, above ~70 overbought.',
    render: (r) => `<td class="num">${fmtNum(r.rsi)}</td>` },
  { key: 'rsi_sma9', label: '9d SMA', type: 'num',
    title: '9-day simple moving average of RSI(14) — a smoothed RSI baseline to compare the current RSI against.',
    render: (r) => `<td class="num">${fmtNum(r.rsi_sma9)}</td>` },
  { key: 'rsi_dev_pct', label: 'RSI dev', type: 'num',
    title: 'How far RSI(14) sits above (+) or below (-) its own 9-day average, in percent.',
    render: (r) => `<td class="num ${r.rsi_dev_pct >= 0 ? 'pos' : 'neg'}">${r.rsi_dev_pct >= 0 ? '+' : ''}${fmtNum(r.rsi_dev_pct)}%</td>` },
  { key: 'ema21', label: 'EMA(21)', type: 'num',
    title: '21-day exponential moving average of the closing price.',
    render: (r) => `<td class="num">${fmtNum(r.ema21)}</td>` },
  { key: 'price_ema21_dev_pct', label: 'vs EMA21', type: 'num',
    title: 'How far the close sits above (+) or below (-) the EMA(21), in percent.',
    render: (r) => `<td class="num ${r.price_ema21_dev_pct >= 0 ? 'pos' : 'neg'}">${r.price_ema21_dev_pct >= 0 ? '+' : ''}${fmtNum(r.price_ema21_dev_pct)}%</td>` },
  { key: 'ema50', label: 'EMA(50)', type: 'num',
    title: '50-day exponential moving average of the closing price.',
    render: (r) => `<td class="num">${fmtNum(r.ema50)}</td>` },
  { key: 'ema21_ema50_dev_pct', label: '21 vs 50', type: 'num',
    title: 'How far the EMA(21) sits above (+) or below (-) the EMA(50), in percent — a measure of uptrend strength.',
    render: (r) => `<td class="num ${r.ema21_ema50_dev_pct >= 0 ? 'pos' : 'neg'}">${r.ema21_ema50_dev_pct >= 0 ? '+' : ''}${fmtNum(r.ema21_ema50_dev_pct)}%</td>` },
  { key: 'macd_hist', label: 'MACD hist', type: 'num',
    title: 'MACD histogram: the MACD line (EMA12 - EMA26) minus its 9-day signal line. Positive and rising signals strengthening upward momentum.',
    render: (r) => `<td class="num ${r.macd_hist >= 0 ? 'pos' : 'neg'}">${fmtNum(r.macd_hist, 4)}</td>` },
  { key: 'sma10', label: 'SMA(10)', type: 'num',
    title: '10-day simple moving average of close.',
    render: (r) => `<td class="num">${r.sma10 == null ? '—' : fmtNum(r.sma10)}</td>` },
  { key: 'sma10_slope_pct', label: '10-SMA slope', type: 'num',
    title: '10-SMA slope as %/day, measured over the slope-window bars. Positive and rising means the trend is turning up.',
    render: (r) => `<td class="num ${r.sma10_slope_pct == null ? '' : (r.sma10_slope_pct >= 0 ? 'pos' : 'neg')}">${r.sma10_slope_pct == null ? '—' : ((r.sma10_slope_pct >= 0 ? '+' : '') + fmtNum(r.sma10_slope_pct, 3) + '%/d')}</td>` },
  { key: 'cross_days_ago', label: 'Cross↑', type: 'num',
    title: 'Days since the close crossed above the 10-SMA from below. 0 = today, 1 = yesterday. Empty = no cross within the lookback window.',
    render: (r) => `<td class="num">${r.cross_days_ago == null ? '—' : (r.cross_days_ago === 0 ? 'today' : r.cross_days_ago + 'd ago')}</td>` },
  { key: 'slope_turn_days_ago', label: 'Turn↑', type: 'num',
    title: 'Days since the 10-SMA slope crossed from ≤ 0 to > 0 — the inflection where the downtrend ended. Empty = no inflection in the lookback window.',
    render: (r) => `<td class="num">${r.slope_turn_days_ago == null ? '—' : (r.slope_turn_days_ago === 0 ? 'today' : r.slope_turn_days_ago + 'd ago')}</td>` },
  { key: 'rel_volume', label: 'RVol', type: 'num',
    title: "Relative volume: the day's volume divided by the average volume of the prior N days. Above 1× means the stock traded busier than usual.",
    render: (r) => `<td class="num">${fmtNum(r.rel_volume)}×</td>` },
  { key: 'volume', label: 'Volume', type: 'num',
    title: 'Number of shares traded on the previous trading day.',
    render: (r) => `<td class="num">${fmtVol(r.volume)}</td>` },
  { key: 'turnover_pct', label: 'Turnover %', type: 'num',
    title: 'Daily volume as a share of market cap (volume / shares outstanding × 100) — how much of the company changed hands that day.',
    render: (r) => `<td class="num" title="${r.market_cap ? 'mkt cap ' + fmtVol(r.market_cap) : 'shares outstanding unknown'}">${r.turnover_pct == null ? '—' : fmtNum(r.turnover_pct, 2) + '%'}</td>` },
];
const COLUMN_BY_KEY = Object.fromEntries(COLUMN_DEFS.map((d) => [d.key, d]));
const ALL_COLUMN_KEYS = COLUMN_DEFS.map((d) => d.key);
// Server-side pref keys — see ui_prefs.py KNOWN_KEYS. The legacy v1
// localStorage keys are aliased to these names in hydrateUiPrefs().
const COLS_ORDER_PREF  = 'match_columns_order';
const COLS_HIDDEN_PREF = 'match_columns_hidden';

function loadColumnOrder() {
  const saved = uiPrefs.get(COLS_ORDER_PREF, null);
  if (Array.isArray(saved)) {
    const valid = saved.filter((k) => COLUMN_BY_KEY[k]);
    for (const k of ALL_COLUMN_KEYS) if (!valid.includes(k)) valid.push(k);
    if (valid.length) return valid;
  }
  return ALL_COLUMN_KEYS.slice();
}
function loadHiddenColumns() {
  const saved = uiPrefs.get(COLS_HIDDEN_PREF, null);
  if (Array.isArray(saved)) return new Set(saved.filter((k) => COLUMN_BY_KEY[k]));
  return new Set();
}
let columnOrder = loadColumnOrder();
let hiddenColumns = loadHiddenColumns();

function saveColumnState() {
  uiPrefs.set(COLS_ORDER_PREF, columnOrder);
  uiPrefs.set(COLS_HIDDEN_PREF, Array.from(hiddenColumns));
}
function visibleColumns() {
  return columnOrder.map((k) => COLUMN_BY_KEY[k]).filter((d) => d && !hiddenColumns.has(d.key));
}
function emptyColspan() { return visibleColumns().length + 1; }

function columnLabel(def) {
  if (def.key === 'high_lookback') {
    const n = parseInt(inputs.high_lookback.value, 10);
    const mode = inputs.streak_mode ? inputs.streak_mode.value : 'high';
    const suffix = mode === 'close' ? 'HC'
      : mode === 'green' ? 'green'
      : mode === 'close_green' ? 'HC+G'
      : mode === 'high_green' ? 'HH+G'
      : 'HH';
    return (Number.isFinite(n) && n > 0) ? `${n}d ${suffix}` : suffix;
  }
  return def.label;
}

function renderHeader() {
  if (!els.thead) return;
  const tr = els.thead.querySelector('tr');
  if (!tr) return;
  // Keep the first th (.check — holds #select-all); rebuild the rest.
  while (tr.children.length > 1) tr.removeChild(tr.lastChild);
  for (const def of visibleColumns()) {
    const th = document.createElement('th');
    if (def.type === 'num') th.className = 'num';
    th.dataset.sort = def.key;
    th.dataset.type = def.type;
    th.dataset.colKey = def.key;
    th.draggable = true;
    th.textContent = columnLabel(def);
    if (def.title) th.title = def.title;
    tr.appendChild(th);
  }
  applySortIndicators();
}

// Column drag-to-reorder — HTML5 DnD on the th headers.
let _dragColKey = null;
function onHeadDragStart(ev) {
  const th = ev.target.closest('th[data-col-key]');
  if (!th) return;
  _dragColKey = th.dataset.colKey;
  ev.dataTransfer.effectAllowed = 'move';
  try { ev.dataTransfer.setData('text/plain', _dragColKey); } catch (_) {}
}
function onHeadDragOver(ev) {
  const th = ev.target.closest('th[data-col-key]');
  if (th && _dragColKey) {
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    th.classList.add('th-drag-over');
  }
}
function onHeadDragLeave(ev) {
  const th = ev.target.closest('th[data-col-key]');
  if (th) th.classList.remove('th-drag-over');
}
function onHeadDrop(ev) {
  const th = ev.target.closest('th[data-col-key]');
  if (th) th.classList.remove('th-drag-over');
  const dragKey = _dragColKey;
  _dragColKey = null;
  if (!th || !dragKey) return;
  ev.preventDefault();
  const targetKey = th.dataset.colKey;
  if (targetKey === dragKey) return;
  const order = columnOrder.slice();
  const from = order.indexOf(dragKey);
  if (from < 0) return;
  order.splice(from, 1);
  const to = order.indexOf(targetKey);
  if (to < 0) return;
  order.splice(to, 0, dragKey);  // insert before the drop target
  columnOrder = order;
  saveColumnState();
  renderTable();
}

function renderColumnMenu() {
  if (!els.columnMenu) return;
  els.columnMenu.innerHTML = '';
  for (const key of columnOrder) {
    const def = COLUMN_BY_KEY[key];
    if (!def) continue;
    const lbl = document.createElement('label');
    lbl.className = 'col-opt';
    const checked = hiddenColumns.has(key) ? '' : ' checked';
    lbl.innerHTML = `<input type="checkbox" data-col-toggle="${escapeHtml(key)}"${checked} /> ${escapeHtml(def.label)}`;
    els.columnMenu.appendChild(lbl);
  }
  const hint = document.createElement('div');
  hint.className = 'col-menu-hint';
  hint.textContent = 'Drag column headers in the table to reorder them.';
  els.columnMenu.appendChild(hint);
}
function toggleColumnMenu(show) {
  if (!els.columnMenu) return;
  const willShow = (show === undefined) ? els.columnMenu.classList.contains('hidden') : show;
  if (willShow) renderColumnMenu();
  els.columnMenu.classList.toggle('hidden', !willShow);
}

function renderResults(results) {
  els.matchCount.textContent = `(${results.length})`;
  if (!results.length) {
    els.body.innerHTML = `<tr class="empty"><td colspan="${emptyColspan()}">No matches with these filters.</td></tr>`;
    return;
  }
  const cols = visibleColumns();
  els.body.innerHTML = '';
  for (const r of results) {
    const tr = document.createElement('tr');
    if (r.rsi != null && r.rsi_sma9 != null && r.rsi === r.rsi_sma9) {
      tr.classList.add('row-equal');
    }
    const isSelected = selectedTickers.has(r.ticker);
    const checkTd = `<td class="check"><input type="checkbox" data-select="${escapeHtml(r.ticker)}"${isSelected ? ' checked' : ''} aria-label="Select ${escapeHtml(r.ticker)}" /></td>`;
    tr.innerHTML = checkTd + cols.map((c) => c.render(r)).join('');
    els.body.appendChild(tr);
  }
}

function renderTable() {
  pruneSelection();
  renderHeader();
  renderResults(sortedResults());
  updateSelectionUI();
}

function pruneSelection() {
  if (!selectedTickers.size) return;
  const visible = new Set(lastResults.map((r) => r.ticker));
  for (const t of Array.from(selectedTickers)) {
    if (!visible.has(t)) selectedTickers.delete(t);
  }
}

function updateSelectionUI() {
  const count = selectedTickers.size;
  if (els.selectionCount) {
    els.selectionCount.textContent = count === 1 ? '1 selected' : `${count} selected`;
  }
  [els.actionsMenuBtn, els.emailBtn, els.shareBtn, els.exportTvBtn, els.alertsAddBtn,
   els.reportAddBtn, els.exportBtn, els.clearSelectionBtn, els.portfolioBuyBtn,
   els.fundAnalyseBtn].forEach((b) => {
    if (b) b.disabled = count === 0;
  });
  // Close the actions menu when the selection empties out.
  if (count === 0 && els.actionsMenu) els.actionsMenu.classList.add('hidden');
  if (els.selectAll) {
    if (!lastResults.length) {
      els.selectAll.checked = false;
      els.selectAll.indeterminate = false;
    } else {
      const allChecked = lastResults.every((r) => selectedTickers.has(r.ticker));
      els.selectAll.checked = allChecked && count > 0;
      els.selectAll.indeterminate = count > 0 && !allChecked;
    }
  }
}

function onRowCheckboxChange(ev) {
  const cb = ev.target.closest('input[data-select]');
  if (!cb) return;
  const ticker = cb.dataset.select;
  if (cb.checked) selectedTickers.add(ticker);
  else selectedTickers.delete(ticker);
  updateSelectionUI();
}

function onSelectAllChange() {
  if (!els.selectAll) return;
  if (els.selectAll.checked) {
    lastResults.forEach((r) => selectedTickers.add(r.ticker));
  } else {
    lastResults.forEach((r) => selectedTickers.delete(r.ticker));
  }
  renderTable();
}

function selectedRows() {
  return lastResults.filter((r) => selectedTickers.has(r.ticker));
}

function summariseRow(r) {
  const parts = [
    r.ticker,
    r.name ? `— ${r.name}` : '',
    `$${r.close}`,
    `(${r.pct_change >= 0 ? '+' : ''}${r.pct_change}%)`,
    `RSI ${r.rsi}`,
    `RVol ${r.rel_volume}×`,
  ];
  return parts.filter(Boolean).join(' ');
}

function emailSelected() {
  const rows = selectedRows();
  if (!rows.length) return;
  const subject = `Trading-MA screen: ${rows.length} ticker${rows.length > 1 ? 's' : ''}`;
  const body = [
    `Trading-MA screen results — ${new Date().toISOString().slice(0, 10)}`,
    '',
    ...rows.map(summariseRow),
    '',
  ].join('\n');
  const href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = href;
}

async function shareSelected(rows, summariser) {
  rows = rows || selectedRows();
  summariser = summariser || summariseRow;
  if (!rows.length) return;
  const text = rows.map(summariser).join('\n');
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Trading-MA tickers', text });
      return;
    } catch (_) { /* user cancelled or unsupported */ }
  }
  // SMS fallback first; then clipboard.
  const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  if (isMobile) {
    const sep = /iPhone|iPad/i.test(navigator.userAgent) ? '&' : '?';
    window.location.href = `sms:${sep}body=${encodeURIComponent(text)}`;
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    setStatus('copied to clipboard');
  } catch (_) {
    window.prompt('Copy the tickers below:', text);
  }
}

function exportForTradingView(rows) {
  rows = rows || selectedRows();
  if (!rows.length) return;
  // TradingView's "Import watchlist" takes a .txt of comma-separated
  // symbols. EXCHANGE:SYMBOL is unambiguous; we fall back to a bare
  // symbol when the exchange is unknown. TSX/TSXV display symbols carry
  // a .TO / .V suffix that TradingView doesn't use — strip it.
  const EX = { nyse: 'NYSE', nasdaq: 'NASDAQ', amex: 'AMEX', tsx: 'TSX', tsxv: 'TSXV' };
  const symbols = rows.map((r) => {
    const sym = String(r.ticker || '').toUpperCase().replace(/\.(TO|V)$/, '');
    const key = (Array.isArray(r.lists) && r.lists[0]) || '';
    const ex = EX[key];
    return ex ? `${ex}:${sym}` : sym;
  });
  const blob = new Blob([symbols.join(',')], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tradingview-watchlist-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  setStatus(`exported ${rows.length} ticker${rows.length > 1 ? 's' : ''} for TradingView`);
}

async function exportSelected() {
  const rows = selectedRows();
  if (!rows.length) return;
  setStatus('exporting…');
  try {
    const res = await fetch('/api/export/xlsx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trading-ma-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setStatus('exported');
  } catch (err) {
    console.error(err);
    setStatus('export failed');
  }
}

function clearDiagnose() {
  if (els.diagnoseOutput) {
    els.diagnoseOutput.classList.add('hidden');
    els.diagnoseOutput.innerHTML = '';
  }
  if (els.diagnoseStatus) els.diagnoseStatus.textContent = '';
  if (els.diagnoseTicker) els.diagnoseTicker.value = '';
  if (els.diagnoseClearBtn) els.diagnoseClearBtn.disabled = true;
}

// --- collapsible sections (filters, diagnose) ----------------------------

function wireCollapse(toggleBtn, targets, storageKey) {
  if (!toggleBtn) return;
  const arr = (Array.isArray(targets) ? targets : [targets]).filter(Boolean);
  const apply = (collapsed) => {
    toggleBtn.classList.toggle('collapsed', collapsed);
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    arr.forEach((el) => el.classList.toggle('collapsed-section', collapsed));
  };
  // Server-stored as a JSON boolean; the legacy '0'/'1' strings are
  // normalised in hydrateUiPrefs() so === true / === false works here.
  apply(uiPrefs.get(storageKey, false) === true);
  toggleBtn.addEventListener('click', () => {
    const next = !toggleBtn.classList.contains('collapsed');
    apply(next);
    uiPrefs.set(storageKey, next);
  });
}

async function runDiagnose() {
  if (!els.diagnoseTicker) return;
  const ticker = (els.diagnoseTicker.value || '').trim().toUpperCase();
  if (!ticker) {
    els.diagnoseStatus.textContent = 'enter a ticker';
    return;
  }
  els.diagnoseStatus.textContent = 'checking…';
  els.diagnoseOutput.classList.add('hidden');
  try {
    const res = await fetch('/api/debug/' + encodeURIComponent(ticker) + '?' + buildQuery());
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    renderDiagnose(data);
    els.diagnoseStatus.textContent = '';
    if (els.diagnoseClearBtn) els.diagnoseClearBtn.disabled = false;
  } catch (err) {
    console.error(err);
    els.diagnoseStatus.textContent = 'error: ' + err.message;
  }
}

function renderDiagnose(d) {
  const out = els.diagnoseOutput;
  if (!out) return;
  out.classList.remove('hidden');
  const pillClass = d.all_pass ? 'pass' : 'fail';
  const header = `
    <div class="diagnose-header">
      <strong>${escapeHtml(d.ticker)}</strong>
      ${d.in_universe ? `<span class="pill">in universe: ${escapeHtml((d.lists || []).join(', ') || 'yes')}</span>` : '<span class="pill" style="color:var(--red)">NOT in universe</span>'}
      ${d.as_of_date ? `<span class="pill">as of ${escapeHtml(d.as_of_date)}</span>` : ''}
      ${d.data_bars ? `<span class="pill">${d.data_bars} bars</span>` : ''}
      <span class="pill" style="color:var(${d.all_pass ? '--green' : '--red'})">${d.all_pass ? 'all checks pass' : 'rejected'}</span>
    </div>
  `;
  if (d.error) {
    out.innerHTML = header + `<div style="color:var(--red)">${escapeHtml(d.error)}</div>`;
    return;
  }
  const fmt = (v) => (v === null || v === undefined) ? '—' : (typeof v === 'number' ? Number(v).toLocaleString(undefined, { maximumFractionDigits: 4 }) : String(v));
  const checks = (d.checks || []).map((c) => {
    const cls = !c.applied ? 'skip' : (c.pass ? 'pass' : 'fail');
    let extras = '';
    if (c.extra) {
      const parts = Object.entries(c.extra).slice(0, 4).map(([k, v]) => {
        if (Array.isArray(v)) {
          return `${k}=[${v.slice(0, 6).map(fmt).join(', ')}${v.length > 6 ? '…' : ''}]`;
        }
        return `${k}=${fmt(v)}`;
      });
      extras = parts.length ? ` <span class="ext">${escapeHtml(parts.join(' · '))}</span>` : '';
    }
    const bandTxt = c.band ? ` <span class="ext">band [${fmt(c.band[0])}, ${c.band[1] === null ? '∞' : fmt(c.band[1])}]</span>` : '';
    const status = !c.applied ? 'OFF' : (c.pass ? '✓' : '✗');
    return `
      <div class="diagnose-check ${cls}">
        <span class="name">${status} ${escapeHtml(c.label)}${bandTxt}${extras}</span>
        <span class="val">${fmt(c.value)}</span>
      </div>
    `;
  }).join('');
  out.innerHTML = header + `<div class="diagnose-checks">${checks}</div>`;
}

// --- warm-cache button + status polling ----------------------------------

let _warmPollTimer = null;
let _warmIsRunning = false;

function setWarmButtonState(running) {
  if (!els.warmBtn) return;
  _warmIsRunning = !!running;
  els.warmBtn.textContent = running ? 'Stop warming' : 'Warm cache';
  els.warmBtn.classList.toggle('warn', !!running);
  els.warmBtn.disabled = false;  // we never grey it out — it just changes role
}

async function pollWarmStatus() {
  try {
    const res = await fetch('/api/admin/warm-status');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const s = await res.json();
    if (s.running) {
      const pct = s.total ? Math.round((100 * s.done) / s.total) : 0;
      const tag = s.cancelled ? ' (stopping…)' : '';
      setStatus(`warming cache… ${s.done}/${s.total} (${pct}%)${tag}`);
      setWarmButtonState(true);
      _warmPollTimer = setTimeout(pollWarmStatus, 3000);
    } else {
      setWarmButtonState(false);
      scheduleCacheStatus(100);  // cache just got warm — refresh indicator
      // The post-warm snapshot fires ~immediately and takes ~30s on a warm
      // universe; poll a couple of times so the indicator updates.
      refreshSnapshotStatus();
      setTimeout(refreshSnapshotStatus, 10000);
      setTimeout(refreshSnapshotStatus, 45000);
      if (s.total) {
        const dur = s.finished_at && s.started_at
          ? Math.round(s.finished_at - s.started_at) + 's'
          : '';
        // "done" counts attempts; subtract errors to get the count of
        // tickers actually written to disk (matches the cache-status
        // "warm" number the user sees next to this).
        const ok = Math.max(0, (s.done || 0) - (s.errors || 0));
        const errs = s.errors
          ? ` · ${s.errors.toLocaleString()} failed (no Yahoo data)`
          : '';
        const verb = s.cancelled ? 'cancelled' : 'warmed';
        const sample = (s.failed_samples && s.failed_samples.length)
          ? ` — sample: ${s.failed_samples.slice(0, 5).join(', ')}${s.failed_samples.length > 5 ? '…' : ''}`
          : '';
        setStatus(
          `cache ${verb}: ${ok.toLocaleString()}/${s.total.toLocaleString()} cached`
          + `${errs}${dur ? ` in ${dur}` : ''}${sample}`
        );
      }
    }
  } catch (err) {
    setWarmButtonState(false);
    console.warn('warm-status poll failed:', err);
  }
}

async function warmCache() {
  if (!els.warmBtn) return;
  if (_warmIsRunning) {
    // Second click → cancel.
    setStatus('stopping warm cache…');
    try {
      await fetch('/api/admin/warm-cache/cancel', { method: 'POST' });
    } catch (_) { /* the next poll will reflect reality */ }
    return;
  }
  setStatus('starting warm cache…');
  try {
    const res = await fetch('/api/admin/warm-cache', { method: 'POST' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    await res.json();
    setWarmButtonState(true);
    pollWarmStatus();
  } catch (err) {
    setStatus('warm cache failed: ' + err.message);
    setWarmButtonState(false);
  }
}

async function refreshUniverse() {
  if (!refreshUniverseBtn) return;
  refreshUniverseBtn.disabled = true;
  setStatus('refreshing universe…');
  try {
    const res = await fetch('/api/admin/refresh-universe', { method: 'POST' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const sizes = data.sizes || {};
    const summary = Object.entries(sizes).map(([k, v]) => `${k}=${v}`).join(', ');
    const errs = data.errors || {};
    const errParts = Object.entries(errs).map(([file, msg]) => `${file}: ${msg}`);
    if (errParts.length) {
      setStatus(`universe refreshed (${summary}) — fetch errors: ${errParts.join('; ')}`);
      console.warn('refresh-universe fetch errors:', errs);
    } else {
      setStatus(`universe refreshed (${summary})`);
    }
  } catch (err) {
    console.error(err);
    setStatus('refresh failed');
  } finally {
    refreshUniverseBtn.disabled = false;
  }
}

function clearSelection() {
  if (!selectedTickers.size) return;
  selectedTickers.clear();
  renderTable();
}

function onSortHeaderClick(ev) {
  const th = ev.target.closest('th[data-sort]');
  if (!th) return;
  const key = th.dataset.sort;
  if (sortState.key === key) {
    sortState.dir = sortState.dir === 'asc' ? 'desc' : 'asc';
  } else {
    sortState = { key, dir: 'asc' };
  }
  renderTable();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));
}

// JSON-serialize a payload for embedding in an HTML attribute (e.g.
// data-buy='...') — escapeHtml already turns quotes into entities, which
// is exactly what's needed to sit safely inside a double-quoted attribute.
function _jsonAttr(obj) {
  return escapeHtml(JSON.stringify(obj));
}

// --- hover chart popover --------------------------------------------------
// Hovering a ticker cell opens a small daily chart anchored next to the
// cell. Pane 0 = candles + SMA(10/20/30/40) + volume bars overlaid in the
// bottom strip of the same pane (so volume reads as part of the price
// context). Pane 1 = RSI(14) + 9d SMA of RSI. Fetched payloads are cached
// per ticker for the session so a second hover is instant.

const HOVER_DELAY_MS = 220;
// Volume sits inside the price pane via an overlay scale; these margins
// reserve the bottom 18% of pane 0 for the volume histogram.
const VOL_SCALE_TOP_MARGIN = 0.82;
// Below this viewport width there is no room for an anchored popup (and
// no mouse to anchor it to), so the chart opens as a bottom sheet.
const HOVER_SHEET_MAX_W = 760;
const _chartCache = new Map();
let _hoverChart = null;
let _hoverShowTimer = null;
let _hoverTicker = null;
// Pinned = opened by a click/tap rather than a hover: the popup becomes
// interactive (crosshair, pinch-zoom) and stays until it is dismissed.
// Hover mode is still transient and pointer-transparent, so sweeping the
// mouse down a column behaves exactly as before.
let _hoverPinned = false;
// Measured pane heights, kept so positionPaneLabels() can place each
// label over its own pane instead of assuming a fixed strip height.
let _hoverPaneTops = [];
// The element the popup was anchored to, so a resize can re-anchor it
// instead of snapping to a corner.
let _hoverAnchorEl = null;

// The popup used to be a hard-coded 900x600, which overflowed any phone
// and left big screens under-used. Size it from the viewport instead:
// roughly two-thirds of a desktop window (capped so it stays a popup),
// and a near-full-width sheet once the viewport is narrow.
function hoverChartGeom() {
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  const sheet = vw <= HOVER_SHEET_MAX_W;
  if (sheet) {
    return {
      sheet: true,
      w: Math.max(280, vw - 16),
      h: Math.max(320, Math.min(Math.round(vh * 0.74), vh - 24)),
    };
  }
  return {
    sheet: false,
    w: Math.max(520, Math.min(1100, Math.round(vw * 0.62))),
    h: Math.max(420, Math.min(760, Math.round(vh * 0.78))),
  };
}

function applyHoverChartGeom(geom) {
  const g = geom || hoverChartGeom();
  els.hoverChart.style.setProperty('--hover-w', g.w + 'px');
  els.hoverChart.style.setProperty('--hover-h', g.h + 'px');
  els.hoverChart.classList.toggle('sheet', g.sheet);
  return g;
}

function disposeHoverChart() {
  if (_hoverChart && _hoverChart.remove) {
    try { _hoverChart.remove(); } catch (_) { /* ignore */ }
  }
  _hoverChart = null;
  if (els.hoverChartContainer) els.hoverChartContainer.innerHTML = '';
}

// `force` closes a pinned chart too; a plain mouseout must leave one open.
function hideHoverChart(force) {
  if (_hoverShowTimer) {
    clearTimeout(_hoverShowTimer);
    _hoverShowTimer = null;
  }
  if (_hoverPinned && !force) return;
  _hoverPinned = false;
  _hoverTicker = null;
  _hoverPaneTops = [];
  _hoverAnchorEl = null;
  if (els.hoverChart) {
    els.hoverChart.classList.add('hidden');
    els.hoverChart.classList.remove('pinned');
  }
  disposeHoverChart();
}

function positionHoverChart(rect, geom) {
  const g = applyHoverChartGeom(geom);
  if (g.sheet) {
    // Centred bottom sheet — there is no useful anchor on a phone, and
    // bottom-anchored keeps it clear of the address bar.
    els.hoverChart.style.left = Math.round((window.innerWidth - g.w) / 2) + 'px';
    els.hoverChart.style.top = Math.max(8, window.innerHeight - g.h - 8) + 'px';
    return g;
  }
  const margin = 12;
  let left = rect ? rect.right + margin : margin;
  if (left + g.w > window.innerWidth - margin) {
    left = (rect ? rect.left : window.innerWidth) - g.w - margin;
  }
  if (left < margin) left = margin;
  let top = rect ? rect.top : margin;
  if (top + g.h > window.innerHeight - margin) {
    top = window.innerHeight - g.h - margin;
  }
  if (top < margin) top = margin;
  els.hoverChart.style.left = left + 'px';
  els.hoverChart.style.top = top + 'px';
  return g;
}

async function showHoverChart(ticker, anchorEl, opts) {
  if (!els.hoverChart || typeof LightweightCharts === 'undefined') return;
  const pin = !!(opts && opts.pin);
  _hoverTicker = ticker;
  _hoverPinned = pin;
  _hoverAnchorEl = anchorEl || null;
  els.hoverChart.classList.toggle('pinned', pin);
  els.hoverChartTitle.textContent = ticker;
  els.hoverChartStatus.textContent = 'loading…';
  positionHoverChart(anchorEl ? anchorEl.getBoundingClientRect() : null);
  els.hoverChart.classList.remove('hidden');
  disposeHoverChart();
  let payload = _chartCache.get(ticker);
  if (!payload) {
    try {
      const res = await fetch('/api/chart/' + encodeURIComponent(ticker));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      payload = await res.json();
      _chartCache.set(ticker, payload);
    } catch (err) {
      if (_hoverTicker === ticker) {
        els.hoverChartStatus.textContent = 'failed';
      }
      return;
    }
  }
  if (_hoverTicker !== ticker) return; // user moved off before fetch completed
  // Show the company name beside the ticker in the chart header.
  const sym = payload.ticker || ticker;
  els.hoverChartTitle.textContent = (payload.name && payload.name !== sym)
    ? `${sym} — ${payload.name}`
    : sym;
  els.hoverChartStatus.textContent = '';
  drawHoverChart(payload);
}

function drawHoverChart(data) {
  const rows = (data.rows || []).filter((r) => r.close !== null);
  if (!rows.length) {
    els.hoverChartStatus.textContent = 'no data';
    return;
  }
  // Axis furniture scales with the popup: on a phone a 56px price gutter
  // and 12px labels eat the plot area, so both shrink with the width.
  const narrow = (els.hoverChartContainer.clientWidth || 900) < 560;
  const axisW = narrow ? 44 : 60;
  _hoverChart = LightweightCharts.createChart(els.hoverChartContainer, {
    layout: {
      background: { color: '#161b22' },
      textColor: '#c9d1d9',
      fontSize: narrow ? 10 : 12,
      attributionLogo: false,
      panes: { separatorColor: '#2a313c', separatorHoverColor: '#3a424e' },
    },
    grid: { vertLines: { color: '#22272e' }, horzLines: { color: '#22272e' } },
    rightPriceScale: { borderColor: '#2a313c', minimumWidth: axisW },
    leftPriceScale: { visible: false },
    timeScale: { borderColor: '#2a313c', rightOffset: 2, barSpacing: 4 },
    crosshair: { mode: 1 },
    // Pinch-zoom and drag only matter when the chart is pinned; a
    // transient hover popup is pointer-transparent anyway.
    handleScroll: _hoverPinned,
    handleScale: _hoverPinned,
    autoSize: true,
  });

  // Pane 0 — candles + SMA(10/20/30/40) + volume bars overlaid in the
  // bottom strip of the same pane (volume uses a separate "volume"
  // price scale so the candles aren't dragged into the bar range).
  const candle = _hoverChart.addSeries(LightweightCharts.CandlestickSeries, {
    upColor: '#3fb950', downColor: '#f85149',
    wickUpColor: '#3fb950', wickDownColor: '#f85149',
    borderVisible: false,
  }, 0);
  // Price scale margins reserve a band at the bottom for the volume
  // histogram so SMAs/candles don't collide with the bars.
  candle.priceScale().applyOptions({
    scaleMargins: { top: 0.05, bottom: 1 - VOL_SCALE_TOP_MARGIN + 0.02 },
  });
  // Four SMAs — colours match the legend chips in the pane label, ordered
  // shortest → longest so the eye reads them as a fan.
  const smaSeries = [
    { key: 'sma10', color: '#58a6ff' },
    { key: 'sma20', color: '#d2a8ff' },
    { key: 'sma30', color: '#ffa657' },
    { key: 'sma40', color: '#7ee787' },
  ].map(({ key, color }) => {
    const s = _hoverChart.addSeries(LightweightCharts.LineSeries, {
      color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false,
    }, 0);
    s.setData(rows.filter((r) => r[key] != null).map((r) => ({ time: r.time, value: r[key] })));
    return s;
  });
  candle.setData(rows.map((r) => ({
    time: r.time, open: r.open, high: r.high, low: r.low, close: r.close,
  })));

  // Volume overlay — same pane as candles, separate "volume" price scale
  // anchored to the bottom 18% of the pane. Bars coloured by day
  // direction (green up-day, red down-day).
  const vol = _hoverChart.addSeries(LightweightCharts.HistogramSeries, {
    priceFormat: { type: 'volume' },
    priceScaleId: 'volume',
    color: '#30363d',
    lastValueVisible: false,
    priceLineVisible: false,
  }, 0);
  _hoverChart.priceScale('volume').applyOptions({
    scaleMargins: { top: VOL_SCALE_TOP_MARGIN, bottom: 0 },
    visible: false,
  });
  vol.setData(rows.map((r) => ({
    time: r.time, value: r.volume || 0,
    color: r.close >= r.open ? 'rgba(63,185,80,0.55)' : 'rgba(248,81,73,0.55)',
  })));

  // Pane 1 — RSI(14) + 9d SMA of RSI. 30/70 bands dashed for the
  // classic oversold/overbought reference points.
  const rsi = _hoverChart.addSeries(LightweightCharts.LineSeries, {
    color: '#58a6ff', lineWidth: 2, priceLineVisible: false,
  }, 1);
  const rsiSma = _hoverChart.addSeries(LightweightCharts.LineSeries, {
    color: '#f0883e', lineWidth: 1, priceLineVisible: false, lastValueVisible: false,
  }, 1);
  rsi.setData(rows.filter((r) => r.rsi != null).map((r) => ({ time: r.time, value: r.rsi })));
  rsiSma.setData(rows.filter((r) => r.rsi_sma9 != null).map((r) => ({ time: r.time, value: r.rsi_sma9 })));
  rsi.createPriceLine({ price: 70, color: '#f85149', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
  rsi.createPriceLine({ price: 30, color: '#3fb950', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });

  // Pane 2 — MACD(12,26,9). Histogram first so the two lines draw over it,
  // coloured by sign the way a MACD panel is normally read. The values come
  // from the same enriched columns the MACD screener filters use.
  const macdRows = rows.filter((r) => r.macd != null);
  const histRows = rows.filter((r) => r.macd_hist != null);
  if (macdRows.length || histRows.length) {
    // MACD is an absolute price difference, so its magnitude tracks the
    // share price: ~0.02 on a $1.50 name, ~5 on a $500 one. Pick the
    // decimals from the data instead of showing "0.00" for everything.
    const peak = Math.max(
      ...macdRows.map((r) => Math.abs(r.macd)),
      ...histRows.map((r) => Math.abs(r.macd_hist)),
      0,
    );
    const precision = peak < 1 ? 4 : peak < 10 ? 3 : 2;
    const fmt = { type: 'price', precision, minMove: Math.pow(10, -precision) };
    const hist = _hoverChart.addSeries(LightweightCharts.HistogramSeries, {
      priceFormat: fmt, lastValueVisible: false, priceLineVisible: false,
    }, 2);
    hist.setData(histRows.map((r) => ({
      time: r.time, value: r.macd_hist,
      color: r.macd_hist >= 0 ? 'rgba(63,185,80,0.65)' : 'rgba(248,81,73,0.65)',
    })));
    const macdLine = _hoverChart.addSeries(LightweightCharts.LineSeries, {
      color: '#58a6ff', lineWidth: 2, priceLineVisible: false, priceFormat: fmt,
    }, 2);
    macdLine.setData(macdRows.map((r) => ({ time: r.time, value: r.macd })));
    const sigRows = rows.filter((r) => r.macd_signal != null);
    const sigLine = _hoverChart.addSeries(LightweightCharts.LineSeries, {
      color: '#f0883e', lineWidth: 1, priceLineVisible: false,
      lastValueVisible: false, priceFormat: fmt,
    }, 2);
    sigLine.setData(sigRows.map((r) => ({ time: r.time, value: r.macd_signal })));
    // Zero line — the cross that the MACD filters gate on.
    macdLine.createPriceLine({
      price: 0, color: '#6e7681', lineStyle: 2, lineWidth: 1,
      axisLabelVisible: false,
    });
  }

  // Lightweight-charts settles its layout over a frame or two, so the pane
  // split is applied again on the next frame and once more shortly after.
  layoutHoverPanes(axisW);
  requestAnimationFrame(() => layoutHoverPanes(axisW));
  setTimeout(() => layoutHoverPanes(axisW), 80);
}

// The two indicator panes get a share of the height rather than a fixed
// strip, so three panes still fit on a phone; the price pane absorbs
// whatever is left. Aligning right-side scale widths keeps the time axis
// straight across all panes. Called on draw and again on resize, which is
// why it lives out here rather than inside drawHoverChart.
function layoutHoverPanes(axisW) {
  if (!_hoverChart || !els.hoverChartContainer) return;
  const w = axisW || ((els.hoverChartContainer.clientWidth || 900) < 560 ? 44 : 60);
  try {
    const panes = _hoverChart.panes() || [];
    panes.forEach((p) => {
      try { p.priceScale('right').applyOptions({ minimumWidth: w }); } catch (_) {}
    });
    // Leave room for the time axis before splitting the rest.
    const plotH = Math.max(160, (els.hoverChartContainer.clientHeight || 0) - 30);
    // 22% each, but never more than 30% (which would starve the candles)
    // and never under 56px (below that the pane has no usable range).
    const indH = Math.max(56, Math.min(150, Math.round(plotH * 0.22),
                                       Math.floor(plotH * 0.30)));
    // Size the PRICE pane, not the indicator panes. setHeight spreads its
    // delta equally over every *other* pane, so two calls compound: sizing
    // RSI took pixels from MACD, then sizing MACD took them back out of RSI
    // and floored it at the library's 30px minimum. One call on pane 0
    // leaves the remainder split evenly between RSI and MACD, which is
    // exactly the layout wanted.
    const indCount = Math.max(1, panes.length - 1);
    const priceH = Math.max(120, plotH - indH * indCount);
    if (panes[0] && panes[0].setHeight) panes[0].setHeight(priceH);
  } catch (_) { /* ignore */ }
  try { _hoverChart.timeScale().fitContent(); } catch (_) {}
  positionPaneLabels();
}

// Each pane gets a small label in its top-left corner. Lightweight-charts
// has no native title support and wipes its container on dispose — so the
// label spans live as siblings of #hover-chart-container (inside
// #hover-chart) and are positioned relative to the popup wrapper. Pane 0
// is Price + SMAs + Volume, pane 1 RSI, pane 2 MACD. Offsets are measured
// from the panes themselves (getHeight) because the indicator strips are
// now sized as a share of the popup and the popup is sized from the
// viewport — nothing here can be a constant any more.
function positionPaneLabels() {
  if (!els.hoverChartContainer) return;
  const containerH = els.hoverChartContainer.clientHeight;
  if (!containerH) return;
  const base = els.hoverChartContainer.offsetTop;
  let heights = [];
  try {
    heights = (_hoverChart ? _hoverChart.panes() : []).map((p) => (
      p && p.getHeight ? p.getHeight() : 0));
  } catch (_) {
    heights = [];
  }
  // Separators sit between panes; a couple of pixels either way is
  // invisible on a 10px label, so they are folded into the offset.
  const SEP = 1;
  _hoverPaneTops = [];
  let y = base;
  for (let i = 0; i < 3; i++) {
    const label = document.getElementById('hover-pane-label-' + i);
    const h = heights[i] || 0;
    if (!label) { y += h + SEP; continue; }
    if (i > 0 && !h) {
      // Pane absent (e.g. a name with no MACD history yet) — hide its label
      // rather than stacking it on top of another pane's.
      label.style.display = 'none';
      continue;
    }
    label.style.display = '';
    label.style.top = (y + 4) + 'px';
    _hoverPaneTops.push(y);
    y += h + SEP;
  }
}

function onTickerEnter(ev) {
  const cell = ev.target.closest('[data-ticker]');
  if (!cell) return;
  // A pinned chart owns the popup until it is dismissed; drifting the
  // mouse over other tickers must not swap it out underneath the user.
  if (_hoverPinned) return;
  const ticker = cell.dataset.ticker;
  if (!ticker || _hoverTicker === ticker) return;
  if (_hoverShowTimer) clearTimeout(_hoverShowTimer);
  _hoverShowTimer = setTimeout(() => {
    showHoverChart(ticker, cell);
  }, HOVER_DELAY_MS);
}

function onTickerLeave(ev) {
  const cell = ev.target.closest('[data-ticker]');
  if (!cell) return;
  const related = ev.relatedTarget;
  if (related && cell.contains(related)) return;
  hideHoverChart();
}

// Click/tap a ticker to pin the chart open and interactive. This is the
// only way in on a touch screen — there is no hover there — and on a
// desktop it is how you get a crosshair readout, since the hover popup is
// deliberately pointer-transparent.
function onTickerClick(ev) {
  const cell = ev.target.closest('[data-ticker]');
  if (!cell || !cell.dataset.ticker) return;
  if (ev.target.closest('input, button, a, label')) return;
  if (_hoverShowTimer) { clearTimeout(_hoverShowTimer); _hoverShowTimer = null; }
  if (_hoverPinned && _hoverTicker === cell.dataset.ticker) {
    hideHoverChart(true);   // second tap on the same ticker closes it
    return;
  }
  _hoverPinned = false;     // let showHoverChart re-open it cleanly
  showHoverChart(cell.dataset.ticker, cell, { pin: true });
}

if (els.body) {
  els.body.addEventListener('mouseover', onTickerEnter);
  els.body.addEventListener('mouseout', onTickerLeave);
  els.body.addEventListener('click', onTickerClick);
  els.body.addEventListener('change', onRowCheckboxChange);
}
if (els.hoverChartCloseBtn) {
  els.hoverChartCloseBtn.addEventListener('click', () => hideHoverChart(true));
}
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && _hoverPinned) hideHoverChart(true);
});
// Tapping/clicking away closes a pinned chart. Capture phase so it runs
// before a handler that might stop propagation; the ticker's own click is
// excluded so opening one doesn't immediately close it.
document.addEventListener('click', (ev) => {
  if (!_hoverPinned) return;
  if (els.hoverChart && els.hoverChart.contains(ev.target)) return;
  if (ev.target.closest && ev.target.closest('[data-ticker]')) return;
  hideHoverChart(true);
}, true);
// A pinned chart stays put while the page scrolls under it; a transient
// hover popup is dismissed, as before.
window.addEventListener('scroll', () => hideHoverChart(false), true);
// Rotating a phone or resizing a window changes which layout applies, so
// re-measure. autoSize handles the canvas; the wrapper and the pane split
// are ours.
window.addEventListener('resize', () => {
  if (!els.hoverChart || els.hoverChart.classList.contains('hidden')) return;
  const anchor = _hoverAnchorEl && _hoverAnchorEl.isConnected
    ? _hoverAnchorEl.getBoundingClientRect() : null;
  positionHoverChart(anchor);
  layoutHoverPanes();
});

if (els.selectAll) els.selectAll.addEventListener('change', onSelectAllChange);
if (els.emailBtn) els.emailBtn.addEventListener('click', emailSelected);
if (els.shareBtn) els.shareBtn.addEventListener('click', () => shareSelected());
if (els.exportTvBtn) els.exportTvBtn.addEventListener('click', () => exportForTradingView());
if (els.exportBtn) els.exportBtn.addEventListener('click', exportSelected);
if (els.clearSelectionBtn) els.clearSelectionBtn.addEventListener('click', clearSelection);

// Column show/hide menu + drag-to-reorder headers.
if (els.columnsBtn) {
  els.columnsBtn.addEventListener('click', (ev) => { ev.stopPropagation(); toggleColumnMenu(); });
}
if (els.columnMenu) {
  els.columnMenu.addEventListener('change', (ev) => {
    const cb = ev.target.closest('input[data-col-toggle]');
    if (!cb) return;
    const key = cb.dataset.colToggle;
    if (cb.checked) {
      hiddenColumns.delete(key);
    } else {
      // Never let the user hide every column.
      if (hiddenColumns.size >= COLUMN_DEFS.length - 1) {
        cb.checked = true;
        setStatus('keep at least one column visible');
        return;
      }
      hiddenColumns.add(key);
    }
    saveColumnState();
    renderTable();
  });
}
if (els.thead) {
  els.thead.addEventListener('dragstart', onHeadDragStart);
  els.thead.addEventListener('dragover', onHeadDragOver);
  els.thead.addEventListener('dragleave', onHeadDragLeave);
  els.thead.addEventListener('drop', onHeadDrop);
}
document.addEventListener('click', (ev) => {
  if (els.columnMenu && !els.columnMenu.classList.contains('hidden')
      && !ev.target.closest('.column-menu-wrap')) {
    toggleColumnMenu(false);
  }
});
if (els.diagnoseBtn) els.diagnoseBtn.addEventListener('click', runDiagnose);
if (els.diagnoseClearBtn) els.diagnoseClearBtn.addEventListener('click', clearDiagnose);
if (els.diagnoseTicker) {
  els.diagnoseTicker.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runDiagnose(); }
  });
}

// Collapse / expand the filter and diagnose sections, persisted in
// localStorage so the user's preference survives reloads.
wireCollapse(els.filtersToggle, els.filtersSection, 'collapse_filters');
wireCollapse(
  els.diagnoseToggle,
  [els.diagnoseBody, els.diagnoseOutput],
  'collapse_diagnose'
);

updateSelectionUI();

// --- watchlist add ------------------------------------------------------
// The realtime alert engine (alerts.py) uses this watchlist as the scope
// for watchlist-scoped rules. The list itself isn't surfaced anywhere in
// the UI — adding feeds rules without needing a display panel.

async function addSelectedToAlerts(rows) {
  rows = rows || selectedRows();
  if (!rows.length) return;
  const tickers = rows.map((r) => r.ticker);
  try {
    const res = await fetch('/api/alerts/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tickers }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus('alert add failed: ' + (data.error || ('HTTP ' + res.status)));
      return;
    }
    setStatus(`added ${tickers.length} to alert watchlist`);
  } catch (_) {
    setStatus('alert add failed');
  }
}

if (els.alertsAddBtn) els.alertsAddBtn.addEventListener('click', () => addSelectedToAlerts());

async function addSelectedToReport(rows) {
  rows = rows || selectedRows();
  if (!rows.length) return;
  // Use each row's `as_of_date` for entry_date and its `close` for
  // entry_close — these are the same values the screener shows in the
  // table, so the report reflects exactly what the user saw at click.
  const payload = {
    source_kind:  'manual_screener',
    source_label: 'Screener selection',
    rows: rows.map((r) => ({
      ticker:      r.ticker,
      entry_date:  r.as_of_date,
      entry_close: r.close,
    })),
  };
  try {
    const res = await fetch('/api/outcomes/thumbs-up', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus('Add to report failed: ' + (data.error || ('HTTP ' + res.status)));
      return;
    }
    const n = data.recorded || 0;
    // The Report tab that used to show this has been removed from the UI;
    // the entries are still recorded (stock_outcomes) for now.
    setStatus(`Recorded ${n} ticker${n === 1 ? '' : 's'} for forward-return tracking.`);
  } catch (_) {
    setStatus('Add to report failed');
  }
}

if (els.reportAddBtn) els.reportAddBtn.addEventListener('click', () => addSelectedToReport());


// --- alert rules ----------------------------------------------------------
// Each rule scans a watchlist / sector / industry against its own filter
// criteria; the alert engine (alerts.py) walks every enabled rule each run.

let _alertScopes = { sectors: [], industries: [] };
// Cache the most recently rendered rule list so the Update-criteria
// modal can look up r.params by rule id without an extra round trip.
let _alertRules = [];

function renderRules(data) {
  const rules = (data && data.rules) || [];
  _alertRules = rules;
  // Classification coverage note — sector/industry rules need the
  // ticker_sector map, which the weekly "Classify universe" workflow builds.
  if (els.rulesClassifyNote) {
    const cl = (data && data.classification) || {};
    if (!data || data.enabled === false) {
      els.rulesClassifyNote.textContent = 'Alerts disabled — DATABASE_URL not set on the server.';
    } else if (!cl.classified) {
      els.rulesClassifyNote.textContent = 'Sector/industry map is empty — run the "Classify universe" workflow in GitHub Actions once to enable sector & industry rules. Watchlist rules work without it.';
    } else {
      els.rulesClassifyNote.textContent = `Sector/industry map: ${cl.classified.toLocaleString()} tickers classified`
        + (cl.last_classified_at ? ` (updated ${cl.last_classified_at.slice(0, 10)})` : '') + '.';
    }
  }
  if (!els.rulesList) return;
  if (!rules.length) {
    els.rulesList.innerHTML = '<p class="muted history-empty">No alert rules yet — create one above.</p>';
    return;
  }
  els.rulesList.innerHTML = '';
  for (const r of rules) {
    const isSetup = r.rule_type === 'setup';
    const scopeTxt = r.scope_type === 'watchlist'
      ? 'watchlist'
      : r.scope_type === 'all'
        ? 'all snapshot tickers'
        : `${r.scope_type}: ${r.scope_value}`;
    const crit = summarizeRuleParams(r.params || {}, r.rule_type);
    const critHtml = crit.length
      ? crit.map((c) => `<span class="rule-crit">${escapeHtml(c)}</span>`).join('')
      : '<span class="rule-crit-none">no filters enabled — every ticker in scope would alert</span>';
    // Header chip — most recent successful trigger (rule fired & sent
    // alerts). Reads from the alert_sent table via rules_with_last_trigger().
    const lastTxt = r.last_triggered_at
      ? `Last alert: ${formatTriggerTime(r.last_triggered_at)} · ${r.last_match_count} ${r.last_match_count === 1 ? 'ticker' : 'tickers'}`
      : 'Never triggered yet';
    const lastClass = r.last_triggered_at ? 'rule-last' : 'rule-last rule-last-none';
    // Scan stats from the most recent alerts.py run for this rule —
    // distinct from "Last alert" because alerts.py runs every ~15 min
    // during market hours but only ALERTS when there's a match. The
    // date is shown first so it's easy to compare against the header.
    const scanParts = [];
    if (r.last_run_at) {
      scanParts.push(`scope ${(r.scan_scope || 0).toLocaleString()}`);
      scanParts.push(`evaluated ${(r.scan_evaluated || 0).toLocaleString()}`);
      scanParts.push(`matched ${(r.scan_matched || 0).toLocaleString()}`);
      if (r.scan_no_data)  scanParts.push(`no_data ${r.scan_no_data.toLocaleString()}`);
      if (r.scan_errors)   scanParts.push(`errors ${r.scan_errors.toLocaleString()}`);
    }
    const scanLine = r.last_run_at
      ? `Last scan: ${formatTriggerTime(r.last_run_at)} · ${scanParts.join(' · ')}`
      : 'Not scanned yet (the alert engine hasn’t run since this rule was created).';
    const isStoch = r.rule_type === 'stoch';
    const isTech = r.rule_type === 'technical';
    const row = document.createElement('div');
    row.className = 'rule-row'
      + (r.enabled ? '' : ' rule-off')
      + (isSetup ? ' rule-setup' : '')
      + (isStoch ? ' rule-stoch' : '')
      + (isTech ? ' rule-technical' : '')
      + (r.rule_type === 'checklist' ? ' rule-checklist' : '');
    row.dataset.id = r.id;
    const isChecklist = r.rule_type === 'checklist';
    const typeChip = isSetup
      ? '<span class="rule-type-chip rule-type-setup">Setup</span>'
      : isStoch
      ? '<span class="rule-type-chip rule-type-stoch">Stoch</span>'
      : isTech
      ? '<span class="rule-type-chip rule-type-technical">Technical</span>'
      : isChecklist
      ? '<span class="rule-type-chip rule-type-checklist">Checklist</span>'
      : '<span class="rule-type-chip rule-type-screener">Screener</span>';
    row.innerHTML = `
      <div class="rule-head">
        ${typeChip}
        <span class="rule-name">${escapeHtml(r.name)}</span>
        <span class="rule-scope">${escapeHtml(scopeTxt)}</span>
        <span class="${lastClass}">${escapeHtml(lastTxt)}</span>
        <span class="rule-spacer"></span>
        <button type="button" data-act="toggle">${r.enabled ? 'Disable' : 'Enable'}</button>
        <button type="button" data-act="update" title="Edit this rule — name, scope, sector/industry, and criteria are all editable in the dialog.">Edit rule</button>
        <button type="button" data-act="history" title="Show this rule's recent trigger events (date, time, match count)">History</button>
        <button type="button" class="rule-delete" data-act="delete" title="Delete rule">×</button>
      </div>
      <div class="rule-criteria">${critHtml}</div>
      <div class="rule-scan">${escapeHtml(scanLine)}</div>
      <div class="rule-history hidden"></div>
    `;
    els.rulesList.appendChild(row);
  }
}

// Format an ISO timestamp from Postgres for display in the user's locale.
function formatTriggerTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
}

async function ruleShowHistory(id) {
  const row = els.rulesList && els.rulesList.querySelector(`.rule-row[data-id="${id}"]`);
  if (!row) return;
  const panel = row.querySelector('.rule-history');
  const btn = row.querySelector('button[data-act="history"]');
  if (!panel) return;
  const willShow = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !willShow);
  if (btn) btn.textContent = willShow ? 'Hide history' : 'History';
  if (!willShow) return;
  // Always re-fetch on open so the latest triggers are visible.
  panel.innerHTML = '<div class="muted">Loading…</div>';
  try {
    const res = await fetch(`/api/alerts/rules/history?id=${id}&limit=15`, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const events = data.history || [];
    if (!events.length) {
      panel.innerHTML = '<div class="muted">No triggers yet for this rule.</div>';
      return;
    }
    panel.innerHTML = events.map((e) => `
      <div class="rule-event">
        <span class="rule-event-time">${escapeHtml(formatTriggerTime(e.triggered_at))}</span>
        <span class="rule-event-count">${e.match_count} ${e.match_count === 1 ? 'ticker' : 'tickers'}</span>
      </div>
    `).join('');
    // Sync the row header to the freshest event in case the cached
    // /api/alerts/rules response (which seeded "Last alert") is behind.
    syncLastAlertFromHistory(row, events[0]);
  } catch (err) {
    panel.innerHTML = `<div style="color:var(--red)">Failed to load: ${escapeHtml(err.message || 'error')}</div>`;
  }
}

// Update the row's "Last alert" chip in-place if the freshest history
// event is newer than what the chip currently shows. Avoids waiting
// for the next poll to see today's triggers reflected in the header.
function syncLastAlertFromHistory(row, latestEvent) {
  if (!row || !latestEvent || !latestEvent.triggered_at) return;
  const chip = row.querySelector('.rule-last');
  if (!chip) return;
  const cached = _alertRules.find((r) => String(r.id) === row.dataset.id);
  const prevIso = cached && cached.last_triggered_at;
  if (prevIso && new Date(prevIso).getTime() >= new Date(latestEvent.triggered_at).getTime()) {
    return;  // header already up to date
  }
  const n = latestEvent.match_count;
  chip.textContent = `Last alert: ${formatTriggerTime(latestEvent.triggered_at)} · ${n} ${n === 1 ? 'ticker' : 'tickers'}`;
  chip.classList.remove('rule-last-none');
  if (cached) {
    cached.last_triggered_at = latestEvent.triggered_at;
    cached.last_match_count = n;
  }
}

// Human-readable summary of a rule's criteria — only the filters that
// are actually enabled (apply_* true) are listed.
function streakModeLabel(m) {
  return m === 'close' ? 'higher closes'
    : m === 'green' ? 'green bodies'
    : m === 'close_green' ? 'higher closes + green'
    : m === 'high_green' ? 'higher highs + green'
    : 'higher highs';
}
// Step-1 context vetoes, rendered the same way for stoch and technical
// rules. Only the side that actually applies to this rule's direction is
// shown — a put-side rule has no use for the call-side floor.
function summarizeRegimeFilters(p, bearish) {
  const n = (v) => Number(v).toLocaleString(undefined, { maximumFractionDigits: 3 });
  const out = [];
  if (p.apply_rsi_regime) {
    out.push(bearish
      ? `skip if RSI > ${n(p.rsi_max_for_puts)}`
      : `skip if RSI < ${n(p.rsi_min_for_calls)} and falling`);
  }
  if (p.apply_gap_filter) {
    out.push(`skip on unfilled gap ${bearish ? 'up' : 'down'}`
             + ` ≥ ${n(p.gap_veto_pct)}%`);
  }
  return out;
}

function summarizeRuleParams(p, ruleType) {
  const n = (v) => Number(v).toLocaleString(undefined, { maximumFractionDigits: 3 });
  if (ruleType === 'checklist') {
    const sides = p.sides === 'call' ? 'calls only'
                : p.sides === 'put' ? 'puts only' : 'puts + calls';
    const cross = p.trigger_mode === 'cross';
    const out = [`${p.interval || '5m'} bars · ${sides}`
                 + (p.closed_only === false ? ' · live bar' : ' · closed bars')
                 + (p.no_entry_after ? ` · no entry after ${p.no_entry_after}` : '')];
    // In cross mode most items are measured but not enforced, so listing
    // them as the gate would misdescribe the rule entirely.
    if (cross) {
      out.push(`Trigger: %K/%D cross out of the band (${n(p.k_len)}/${n(p.smooth)}/${n(p.d_len)}, `
               + `${n(p.oversold)}/${n(p.overbought)}, within ${n(p.lookback_bars)} bars) `
               + '· RSI direction confirms');
      out.push('Blocks: a formable target + stop'
               + (p.step4_rr ? ` · R:R ≥ ${n(p.min_rr)}:1` : ''));
      out.push('Printed, not gated: RSI level · volume · gap · session extreme · 9:30 bar');
      return out;
    }
    // Only the items actually enforced, so the row says what the gate is.
    const step1 = [];
    if (p.step1_gap) step1.push(`no unfilled gap ≥ ${n(p.gap_veto_pct)}%`);
    if (p.step1_rsi) step1.push(`RSI ${n(p.rsi_max_for_puts)}/${n(p.rsi_min_for_calls)}`);
    if (p.step1_failed_extreme) step1.push('failed at the session extreme');
    if (p.step1_open_bar) step1.push(`open ≤ ${n(p.open_bar_max_ratio)}× normal`);
    if (step1.length) out.push('Step 1: ' + step1.join(' · '));
    const step2 = [`%K ${n(p.k_len)}/${n(p.smooth)}/${n(p.d_len)}`,
                   `turn ≥ ${n(p.step2_turn_min)} pts`];
    if (p.step2_fast_k) step2.push('Fast %K');
    if (p.step2_kd) step2.push('%K vs %D');
    if (p.step2_exit_band) step2.push('back out of band');
    out.push('Step 2: ' + step2.join(' · '));
    const rest = [];
    if (p.step3_volume) {
      const w = Number(p.vol_window == null ? 2 : p.vol_window);
      rest.push(`vol ≥ ${n(p.vol_min_ratio)}× prior ${n(p.vol_lookback)}`
                + (w > 1 ? ` (within ${n(w)} bars)` : ''));
    }
    if (p.step4_rr) rest.push(`R:R ≥ ${n(p.min_rr)}`
                              + ` (target ≥ ${n(p.target_min_pct == null ? 0.15 : p.target_min_pct)}% away)`);
    if (rest.length) out.push(rest.join(' · '));
    return out;
  }
  if (ruleType === 'technical') {
    const bear = p.direction === 'bearish';
    const rel = bear ? '≤' : '≥';
    const side = bear ? 'below' : 'above';
    const out = [`${p.interval || '1d'} bars · ${bear ? 'bearish' : 'bullish'}`];
    if (p.apply_rsi_level) {
      out.push(`RSI(${n(p.rsi_length)}) ${rel} ${n(p.rsi_threshold)}`
               + ` (${p.rsi_mode || 'cross'})`);
    }
    if (p.apply_rsi_vs_sma) {
      out.push(`RSI ${side} SMA(${n(p.rsi_sma_length)})`
               + (Number(p.rsi_sma_min_gap_pct) > 0 ? ` by ${n(p.rsi_sma_min_gap_pct)}%` : '')
               + ` (${p.rsi_sma_mode || 'cross'})`);
    }
    if (p.apply_macd) {
      out.push(`MACD(${n(p.macd_fast)},${n(p.macd_slow)},${n(p.macd_signal)}) ${side} signal`
               + (Number(p.macd_min_gap_pct) > 0 ? ` by ${n(p.macd_min_gap_pct)}%` : '')
               + ` (${p.macd_mode || 'cross'})`
               + (p.macd_hist_rising ? ' + hist expanding' : ''));
    }
    if (p.apply_streak) {
      const modeTxt = { close: bear ? 'lower-close' : 'higher-close',
                        high: bear ? 'lower-low' : 'higher-high',
                        green: bear ? 'red' : 'green',
                        close_green: bear ? 'lower-close + red' : 'higher-close + green',
                        high_green: bear ? 'lower-low + red' : 'higher-high + green',
                      }[p.streak_mode] || p.streak_mode;
      out.push(`${n(p.streak_bars)}-bar ${modeTxt} streak`);
    }
    if (p.apply_avg_volume) {
      out.push(`avg vol ≥ ${n(p.avg_volume_min)} (${n(p.avg_volume_lookback)} bars)`);
    }
    if (p.apply_vol_expansion) {
      out.push(`vol ≥ ${n(p.vol_expansion_min_ratio)}× prior`
               + ` ${n(p.vol_expansion_lookback)} bars`);
    }
    out.push(...summarizeRegimeFilters(p, bear));
    return out;
  }
  if (ruleType === 'stoch') {
    const trigTxt = {
      curl_up: 'Slow %K curls up from oversold (calls)',
      entered_oversold: 'Slow %K enters oversold',
      curl_down: 'Slow %K curls down from overbought (puts)',
      entered_overbought: 'Slow %K enters overbought',
    }[p.trigger] || 'Slow %K curls up from oversold (calls)';
    const isCurl = p.trigger !== 'entered_oversold' && p.trigger !== 'entered_overbought';
    const out = [
      `${p.interval || '5m'} bars · ${trigTxt}`,
      `OS ≤ ${n(p.oversold)} · OB ≥ ${n(p.overbought)}`,
      `%K ${n(p.k_len)} · smooth ${n(p.smooth)}`
        + (isCurl ? ` · lookback ${n(p.lookback_bars)}` : '')
        + ` · re-arm ${n(p.rearm_level == null ? 50 : p.rearm_level)}`,
      `Δ ${n(p.opt_delta)} × ${n(p.opt_contracts)} contract${Number(p.opt_contracts) > 1 ? 's' : ''}`
        + ` · ${n(p.opt_dte_min)}–${n(p.opt_dte_max)} DTE`,
    ];
    if (Number(p.vol_expansion_min_ratio) > 0) {
      out.push(`vol ≥ ${n(p.vol_expansion_min_ratio)}× prior`
               + ` ${n(p.vol_expansion_lookback == null ? 5 : p.vol_expansion_lookback)} bars`);
    }
    if (p.apply_kd_cross) {
      const bearish = p.trigger === 'curl_down' || p.trigger === 'entered_overbought';
      out.push(`%K ${p.kd_mode === 'cross' ? 'crosses' : ''} ${bearish ? 'below' : 'above'}`
               + ` %D(${n(p.kd_d_len == null ? 3 : p.kd_d_len)})`.replace('  ', ' '));
    }
    out.push(...summarizeRegimeFilters(
      p, p.trigger === 'curl_down' || p.trigger === 'entered_overbought'));
    return out;
  }
  if (ruleType === 'setup') {
    const out = [`Setup score ≥ ${n(p.score_min)}`];
    if (p.min_price != null && p.max_price != null) {
      out.push(`Price $${n(p.min_price)}–$${n(p.max_price)}`);
    }
    if (p.min_dollar_vol != null) out.push(`$-vol/day ≥ $${n(p.min_dollar_vol)}`);
    // Surface active sub-score floors so an at-a-glance look at the rule
    // list makes it obvious whether Base/Ignition/Earliness gates are
    // contributing. Zero = off and stays hidden to avoid noise.
    if (Number(p.base_min) > 0) out.push(`Base ≥ ${n(p.base_min)}`);
    if (Number(p.ignition_min) > 0) out.push(`Ignition ≥ ${n(p.ignition_min)}`);
    if (Number(p.earliness_min) > 0) out.push(`Earliness ≥ ${n(p.earliness_min)}`);
    return out;
  }
  const out = [];
  if (p.apply_price) out.push(`Price $${n(p.price_min)}–$${n(p.price_max)}`);
  if (p.apply_high) out.push(`Streak ${p.high_lookback}d ${streakModeLabel(p.streak_mode)}`);
  if (p.apply_rsi) out.push(`RSI(14) ${n(p.rsi_min)}–${n(p.rsi_max)}`);
  if (p.apply_rsi_dev) out.push(`RSI dev ${n(p.rsi_dev_min_pct)}–${n(p.rsi_dev_max_pct)}%`);
  if (p.apply_rsi_rising) out.push('RSI rising');
  if (p.apply_price_dev) out.push(`vs EMA21 ${n(p.price_dev_min_pct)}–${n(p.price_dev_max_pct)}%`);
  if (p.apply_ema_dev) out.push(`EMA21 vs EMA50 ${n(p.ema_dev_min_pct)}–${n(p.ema_dev_max_pct)}%`);
  if (p.apply_price_sma10_dev) out.push(`vs SMA10 ${n(p.price_sma10_dev_min_pct)}–${n(p.price_sma10_dev_max_pct)}%`);
  if (p.apply_sma10_sma20_dev) out.push(`SMA10 vs SMA20 ${n(p.sma10_sma20_dev_min_pct)}–${n(p.sma10_sma20_dev_max_pct)}%`);
  if (p.apply_macd_vs_signal) {
    const parts = [];
    if (p.macd_within_pct) parts.push(`within ${n(p.macd_vs_signal_pct)}% of signal`);
    if (p.macd_above_signal) parts.push('≥ signal');
    if (p.macd_line_rising) parts.push('rising');
    out.push('MACD ' + (parts.join(' + ') || '(no condition)'));
  }
  if (p.apply_macd_hist_rising) out.push('MACD histogram rising');
  if (p.apply_rvol) out.push(`RVol ≥ ${n(p.rvol_min)}× (${p.rvol_lookback}d)`);
  if (p.apply_avg_volume) out.push(`Avg vol ≥ ${n(p.avg_volume_min)}`);
  if (p.apply_turnover) out.push(`Turnover ${n(p.turnover_min_pct)}–${n(p.turnover_max_pct)}%`);
  if (p.apply_market_cap) out.push(`Mcap $${n(p.market_cap_min_m)}M–$${n(p.market_cap_max_m)}M`);
  if (p.apply_pct_change) out.push(`Latest % change ≥ ${n(p.pct_change_min)}%`);
  return out;
}

async function loadRules() {
  if (!els.rulesList) return;
  try {
    // cache: 'no-store' guarantees a fresh response — without it some
    // browsers will serve a stale cached body and the row "Last alert"
    // field drifts behind the actual trigger history.
    const res = await fetch('/api/alerts/rules', { cache: 'no-store' });
    if (!res.ok) return;
    renderRules(await res.json());
  } catch (_) { /* silent */ }
}

// Auto-refresh the rule list every 60s so the "Last alert" and "Last
// scan" fields don't go stale between the alert engine runs (which
// happen every ~15 min in market hours). Pauses when the tab is
// hidden, and runs immediately when it becomes visible again.
let _rulesPollTimer = null;
function startRulesPolling() {
  if (_rulesPollTimer) return;
  _rulesPollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') loadRules();
  }, 60_000);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') loadRules();
});

async function loadAlertScopes() {
  try {
    const res = await fetch('/api/alerts/scopes');
    if (!res.ok) return;
    _alertScopes = await res.json();
    populateScopeValues();
  } catch (_) { /* silent */ }
}

function populateScopeValues() {
  if (!els.ruleScopeType || !els.ruleScopeValue) return;
  const type = els.ruleScopeType.value;
  if (type === 'watchlist') {
    els.ruleScopeValue.innerHTML = '<option value="">(the watchlist)</option>';
    els.ruleScopeValue.disabled = true;
    return;
  }
  if (type === 'all') {
    els.ruleScopeValue.innerHTML = '<option value="">(every snapshot ticker)</option>';
    els.ruleScopeValue.disabled = true;
    return;
  }
  const list = type === 'sector' ? _alertScopes.sectors : _alertScopes.industries;
  els.ruleScopeValue.disabled = false;
  if (!list || !list.length) {
    els.ruleScopeValue.innerHTML = '<option value="">— run Classify universe first —</option>';
    return;
  }
  els.ruleScopeValue.innerHTML = list
    .map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)} (${s.count})</option>`)
    .join('');
}

// Feedback for the rules panel — shown inline (the topbar status line is
// off-screen when you're working down at the rules panel).
function setRulesMsg(text, kind) {
  if (!els.rulesMsg) return;
  els.rulesMsg.textContent = text || '';
  els.rulesMsg.style.color = kind === 'error' ? 'var(--red)'
    : kind === 'ok' ? 'var(--green)' : 'var(--muted)';
}

async function createRule() {
  // Both screener AND setup rules go through the same criteria modal.
  // The modal handles validation + the POST itself, and picks the
  // type-appropriate default scope when no seed is supplied.
  const ruleType = (els.ruleType && els.ruleType.value) || 'screener';
  openCriteriaModal({
    mode: 'create',
    ruleType,
    seedName: (els.ruleName && els.ruleName.value || '').trim(),
  });
}

async function ruleAction(id, act) {
  if (act === 'history') {
    await ruleShowHistory(id);
    return;
  }
  let url, body;
  if (act === 'delete') {
    url = '/api/alerts/rules/delete'; body = { id };
  } else if (act === 'toggle') {
    const row = els.rulesList.querySelector(`.rule-row[data-id="${id}"]`);
    const enabling = row && row.classList.contains('rule-off');
    url = '/api/alerts/rules/toggle'; body = { id, enabled: !!enabling };
  } else if (act === 'update') {
    // Screener, setup, and stoch rules all use the criteria modal for
    // updates. The modal pre-fills from rule.params and POSTs on submit.
    const rule = _alertRules.find((r) => r.id === id) || {};
    const scopeText = rule.scope_type === 'watchlist'
      ? 'Watchlist'
      : rule.scope_type === 'all'
      ? 'All snapshot tickers'
      : (rule.scope_type
          ? rule.scope_type[0].toUpperCase() + rule.scope_type.slice(1)
            + (rule.scope_value ? ': ' + rule.scope_value : '')
          : '');
    openCriteriaModal({
      mode: 'update',
      ruleType: rule.rule_type || 'screener',
      ruleId: id,
      ruleName: rule.name || `#${id}`,
      scopeText,
      // Pass current meta so the modal can pre-fill the editable
      // name + scope fields (in addition to criteria).
      currentName:       rule.name || '',
      currentScopeType:  rule.scope_type || '',
      currentScopeValue: rule.scope_value || '',
      prefill: rule.params || {},
    });
    return;
  } else {
    return;
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setRulesMsg('Rule update failed: ' + (data.error || ('HTTP ' + res.status)), 'error');
      return;
    }
    renderRules({ enabled: true, rules: data.rules });
    loadRules();
    if (act === 'update') setRulesMsg('Rule criteria updated to the current filters.', 'ok');
    else if (act === 'delete') setRulesMsg('Rule deleted.', 'ok');
    else setRulesMsg('Rule ' + (data.rules ? 'updated' : 'changed') + '.', 'ok');
  } catch (err) {
    setRulesMsg('Rule update failed: ' + (err && err.message ? err.message : 'network error'), 'error');
  }
}

// --- criteria modal (screener rule create / update) ----------------------
// Same shape on both create and update — only the meta block (name +
// scope) differs. Backed by the parallel modalInputs / modalToggles
// maps so the same query-string serialiser fits the existing screener
// rule endpoints (POST /api/alerts/rules?<query> and POST
// /api/alerts/rules/update-criteria?<query>).

let _criteriaModalState = { mode: 'create', ruleId: null, ruleType: 'screener' };

function openCriteriaModal({ mode, ruleType, ruleId, ruleName, scopeText,
                              seedName, seedScopeType, seedScopeValue, prefill,
                              currentName, currentScopeType, currentScopeValue }) {
  if (!els.cmModal) return;
  ruleType = ruleType || 'screener';
  _criteriaModalState = { mode, ruleId: ruleId || null, ruleType };

  // Show only the criteria section that matches the rule type. All
  // sections live in the DOM so we can toggle without rebuilding.
  if (els.cmSectionScreener) els.cmSectionScreener.hidden = ruleType !== 'screener';
  if (els.cmSectionSetup) els.cmSectionSetup.hidden = ruleType !== 'setup';
  if (els.cmSectionStoch) els.cmSectionStoch.hidden = ruleType !== 'stoch';
  if (els.cmSectionTechnical) els.cmSectionTechnical.hidden = ruleType !== 'technical';
  if (els.cmSectionChecklist) els.cmSectionChecklist.hidden = ruleType !== 'checklist';

  // Pre-fill criteria. CREATE seeds from the relevant live form (main
  // filter form for screener, Setups toolbar for setup, defaults for
  // stoch) so the popup opens close to what the user was just looking
  // at. UPDATE uses the rule's stored params.
  if (ruleType === 'setup') {
    applySetupParamsToModal(prefill || readSetupToolbarAsParams());
  } else if (ruleType === 'stoch') {
    applyStochParamsToModal(prefill || _stochModalDefaults);
  } else if (ruleType === 'checklist') {
    applyChecklistParamsToModal(prefill || _clModalDefaults);
  } else if (ruleType === 'technical') {
    // Seed from the pristine defaults, not `{}`: an empty prefill leaves
    // whatever the LAST dialog put in the DOM, so creating a rule right
    // after editing one silently inherited that rule's conditions — and
    // an "off by default" gate would arrive pre-enabled.
    applyTechParamsToModal(prefill || _techModalDefaults);
  } else {
    applyParamsToModal(prefill || readMainFormAsParams());
  }

  // The "All snapshot tickers" scope option is only meaningful for
  // setup rules (alert engine has no efficient way to scan it for the
  // intraday screener path).
  if (els.cmScopeType) {
    const allOpt = els.cmScopeType.querySelector('option[value="all"]');
    if (allOpt) allOpt.hidden = ruleType !== 'setup';
  }

  if (mode === 'create') {
    const ruleLabel = ruleType === 'setup' ? 'setup'
      : ruleType === 'stoch' ? 'stochastic'
      : ruleType === 'technical' ? 'technical' : 'screener';
    if (els.cmTitle) els.cmTitle.textContent = `Create ${ruleLabel} alert rule`;
    if (els.cmSubtitle) {
      els.cmSubtitle.textContent = ruleType === 'setup'
        ? 'Setup rules rank the latest EOD snapshot. Pick a scope and set min-score + price / dollar-volume thresholds.'
        : ruleType === 'stoch'
        ? 'Stochastic rules watch intraday Slow %K for the oversold bounce (calls) or overbought rollover (puts). Give the rule its own ticker list below — each ticker costs one Yahoo fetch per check, so keep it curated.'
        : ruleType === 'technical'
        ? 'Technical rules AND together RSI, MACD and price-streak conditions on any interval. Give the rule its own ticker list below — each ticker costs one Yahoo fetch per check, so keep it curated.'
        : 'Pick a scope and adjust filter criteria. The realtime engine checks these every ~15 min in market hours.';
    }
    if (els.cmMeta) els.cmMeta.hidden = false;
    if (els.cmContext) { els.cmContext.textContent = ''; els.cmContext.hidden = true; }
    if (els.cmName) {
      els.cmName.value = seedName || '';
      els.cmName.disabled = false;
    }
    if (els.cmScopeType) {
      // Default scope per rule type: setup -> 'all', stoch -> its own
      // hand-typed ticker list (the shared watchlist is nightly-picker-
      // derived, not hand-managed), screener -> 'watchlist'.
      const defaultScope = ruleType === 'setup' ? 'all'
        : ruleType === 'stoch' ? 'tickers' : 'watchlist';
      const seed = seedScopeType && (ruleType === 'setup' || seedScopeType !== 'all')
        ? seedScopeType : defaultScope;
      els.cmScopeType.value = seed;
      els.cmScopeType.disabled = false;
    }
    if (els.cmScopeTickers) els.cmScopeTickers.value = '';
    populateModalScopeValues();
    if (els.cmScopeValue && seedScopeValue) {
      const opt = Array.from(els.cmScopeValue.options).find((o) => o.value === seedScopeValue);
      if (opt) els.cmScopeValue.value = seedScopeValue;
    }
    if (els.cmSubmit) els.cmSubmit.textContent = 'Create rule';
  } else {
    if (els.cmTitle) els.cmTitle.textContent = `Edit rule — ${ruleName || '(rule)'}`;
    if (els.cmSubtitle) {
      els.cmSubtitle.textContent = 'Edit the rule\'s name, scope, and criteria. Rule type is fixed once the rule exists — delete and recreate to change it.';
    }
    // Show + pre-populate the meta block. Rule type can't change
    // (would invalidate the saved params), so the create-form's
    // type select isn't part of this modal; we leave it as-is.
    if (els.cmMeta) els.cmMeta.hidden = false;
    if (els.cmContext) { els.cmContext.textContent = ''; els.cmContext.hidden = true; }
    if (els.cmName) {
      els.cmName.value = (currentName != null ? currentName : (ruleName || ''));
      els.cmName.disabled = false;
    }
    if (els.cmScopeType) {
      els.cmScopeType.value = currentScopeType || (ruleType === 'setup' ? 'all' : 'watchlist');
      els.cmScopeType.disabled = false;
    }
    if (els.cmScopeTickers) {
      // Pre-fill the per-rule ticker list, spaced for readability —
      // the server re-normalizes on save.
      els.cmScopeTickers.value = currentScopeType === 'tickers'
        ? String(currentScopeValue || '').split(',').join(', ')
        : '';
    }
    populateModalScopeValues();
    // For sector/industry scope, the rule's stored value may not be
    // in the populated dropdown (sector renamed, classify-universe
    // hasn't run yet, etc.). Append it as a fallback so the user
    // sees what's saved without losing it.
    if (els.cmScopeValue && (currentScopeType === 'sector' || currentScopeType === 'industry') && currentScopeValue) {
      const present = Array.from(els.cmScopeValue.options).some(o => o.value === currentScopeValue);
      if (!present) {
        const opt = document.createElement('option');
        opt.value = currentScopeValue;
        opt.textContent = currentScopeValue + ' (current)';
        els.cmScopeValue.appendChild(opt);
      }
      els.cmScopeValue.value = currentScopeValue;
    }
    if (els.cmSubmit) els.cmSubmit.textContent = 'Save rule';
  }

  setModalMsg('');
  syncModalDisabled();
  try { els.cmModal.showModal(); }
  catch (_) { /* dialog already open or unsupported */ }
}

function closeCriteriaModal() {
  if (els.cmModal && els.cmModal.open) els.cmModal.close();
}

function setModalMsg(text, kind) {
  if (!els.cmMsg) return;
  els.cmMsg.textContent = text || '';
  els.cmMsg.style.color = kind === 'error' ? 'var(--red)'
    : kind === 'ok' ? 'var(--green)' : 'var(--muted)';
}

// Push a params dict (same shape as rule.params) into the modal form.
function applyParamsToModal(p) {
  p = p || {};
  for (const [k, el] of Object.entries(modalInputs)) {
    if (!el) continue;
    if (p[k] !== undefined && p[k] !== null) el.value = String(p[k]);
  }
  for (const [k, el] of Object.entries(modalToggles)) {
    if (!el) continue;
    if (p[k] !== undefined && p[k] !== null) {
      const v = p[k];
      el.checked = !(v === false || v === 0 || v === '0' || v === 'false');
    }
  }
}

// Snapshot the main screener form's values into a params dict — used as
// the default seed for the Create flow so users don't lose what they
// were just tuning.
function readMainFormAsParams() {
  const out = {};
  for (const [k, el] of Object.entries(inputs)) if (el) out[k] = el.value;
  for (const [k, el] of Object.entries(toggles)) if (el) out[k] = !!el.checked;
  return out;
}

// Build a query string from the modal's filter form — matches what
// /api/screen and the alert-rule endpoints expect.
function buildModalQuery() {
  const params = new URLSearchParams();
  for (const [k, el] of Object.entries(modalInputs)) if (el) params.set(k, el.value);
  for (const [k, el] of Object.entries(modalToggles)) if (el) params.set(k, el.checked ? '1' : '0');
  return params.toString();
}

// --- setup-rule criteria helpers (same modal, different section) ---

function applySetupParamsToModal(p) {
  p = p || {};
  for (const [k, el] of Object.entries(setupModalInputs)) {
    if (!el) continue;
    if (p[k] !== undefined && p[k] !== null) el.value = String(p[k]);
  }
}

function readSetupToolbarAsParams() {
  return {
    score_min: Number(els.setupsMinScore && els.setupsMinScore.value) || 65,
    min_price: Number(els.setupsMinPrice && els.setupsMinPrice.value) || 0,
    max_price: Number(els.setupsMaxPrice && els.setupsMaxPrice.value) || 1000,
    min_dollar_vol: Number(els.setupsMinDollarVol && els.setupsMinDollarVol.value) || 0,
    // Sub-score floors flow from toolbar into the create-rule modal so a
    // rule created right after dialling-in the live filter inherits all
    // of the user's intent. Omitting these was the bug behind alerts
    // ignoring Base/Ignition/Earliness post-PR-75: applySetupParamsToModal
    // only overwrites fields whose source value is defined, so the modal's
    // HTML defaults (0) won and rules persisted with floors disabled.
    base_min: Number(els.setupsBaseMin && els.setupsBaseMin.value) || 0,
    ignition_min: Number(els.setupsIgnitionMin && els.setupsIgnitionMin.value) || 0,
    earliness_min: Number(els.setupsEarlinessMin && els.setupsEarlinessMin.value) || 0,
  };
}

function buildSetupParamsFromModal() {
  const out = {};
  for (const [k, el] of Object.entries(setupModalInputs)) {
    if (el) out[k] = Number(el.value);
  }
  return out;
}

// Stoch-rule criteria fields (shown when rule type = stoch). Keys match
// alerts.STOCH_DEFAULT_PARAMS.
const stochModalInputs = {
  interval: $('#cm_stoch_interval'),
  trigger: $('#cm_stoch_trigger'),
  k_len: $('#cm_stoch_k_len'),
  smooth: $('#cm_stoch_smooth'),
  oversold: $('#cm_stoch_oversold'),
  overbought: $('#cm_stoch_overbought'),
  lookback_bars: $('#cm_stoch_lookback'),
  rearm_level: $('#cm_stoch_rearm'),
  stop_buffer_pct: $('#cm_stoch_stop_buffer'),
  opt_delta: $('#cm_stoch_opt_delta'),
  opt_contracts: $('#cm_stoch_opt_contracts'),
  opt_dte_min: $('#cm_stoch_opt_dte_min'),
  opt_dte_max: $('#cm_stoch_opt_dte_max'),
  vol_expansion_min_ratio: $('#cm_stoch_volexp_ratio'),
  vol_expansion_lookback: $('#cm_stoch_volexp_lookback'),
  regime_rsi_length: $('#cm_stoch_regime_rsi_len'),
  rsi_max_for_puts: $('#cm_stoch_rsi_max_puts'),
  rsi_min_for_calls: $('#cm_stoch_rsi_min_calls'),
  gap_veto_pct: $('#cm_stoch_gap_veto_pct'),
  kd_d_len: $('#cm_stoch_kd_d_len'),
  kd_mode: $('#cm_stoch_kd_mode'),
};
// Stoch-side Step-1 filter toggles (the rest of that form is numeric).
const stochModalToggles = {
  apply_rsi_regime: $('#cm_stoch_apply_regime'),
  apply_gap_filter: $('#cm_stoch_apply_gap'),
  apply_kd_cross: $('#cm_stoch_apply_kd'),
};

// Technical-rule criteria fields. Keys match technicals.DEFAULT_PARAMS.
const techModalInputs = {
  interval: $('#cm_tech_interval'),
  direction: $('#cm_tech_direction'),
  rsi_length: $('#cm_tech_rsi_length'),
  rsi_threshold: $('#cm_tech_rsi_threshold'),
  rsi_mode: $('#cm_tech_rsi_mode'),
  rsi_sma_length: $('#cm_tech_rsi_sma_length'),
  rsi_sma_min_gap_pct: $('#cm_tech_rsi_sma_gap'),
  rsi_sma_mode: $('#cm_tech_rsi_sma_mode'),
  macd_fast: $('#cm_tech_macd_fast'),
  macd_slow: $('#cm_tech_macd_slow'),
  macd_signal: $('#cm_tech_macd_signal'),
  macd_min_gap_pct: $('#cm_tech_macd_gap'),
  macd_mode: $('#cm_tech_macd_mode'),
  streak_bars: $('#cm_tech_streak_bars'),
  streak_mode: $('#cm_tech_streak_mode'),
  avg_volume_lookback: $('#cm_tech_vol_lookback'),
  avg_volume_min: $('#cm_tech_vol_min'),
  vol_expansion_lookback: $('#cm_tech_volexp_lookback'),
  vol_expansion_min_ratio: $('#cm_tech_volexp_ratio'),
  regime_rsi_length: $('#cm_tech_regime_rsi_len'),
  rsi_max_for_puts: $('#cm_tech_rsi_max_puts'),
  rsi_min_for_calls: $('#cm_tech_rsi_min_calls'),
  gap_veto_pct: $('#cm_tech_gap_veto_pct'),
};
const techModalToggles = {
  apply_rsi_level: $('#cm_tech_apply_rsi'),
  apply_rsi_vs_sma: $('#cm_tech_apply_rsi_sma'),
  apply_macd: $('#cm_tech_apply_macd'),
  macd_hist_rising: $('#cm_tech_macd_hist'),
  apply_streak: $('#cm_tech_apply_streak'),
  apply_avg_volume: $('#cm_tech_apply_vol'),
  apply_vol_expansion: $('#cm_tech_apply_volexp'),
  apply_rsi_regime: $('#cm_tech_apply_regime'),
  apply_gap_filter: $('#cm_tech_apply_gap'),
};
// Numeric keys — everything else in techModalInputs is a select.
const _TECH_NUM_KEYS = new Set([
  'rsi_length', 'rsi_threshold', 'rsi_sma_length', 'rsi_sma_min_gap_pct',
  'macd_fast', 'macd_slow', 'macd_signal', 'macd_min_gap_pct',
  'streak_bars', 'avg_volume_lookback', 'avg_volume_min',
  'vol_expansion_lookback', 'vol_expansion_min_ratio',
  'regime_rsi_length', 'rsi_max_for_puts', 'rsi_min_for_calls', 'gap_veto_pct',
]);

// Pristine dialog state, captured once before any user interaction, so a
// CREATE can reset the form instead of inheriting the last rule's values.
// Snapshotting the DOM rather than duplicating a defaults table keeps this
// automatically in step with the markup (which mirrors the Python defaults).
function _snapshotModalState(inputs, toggles) {
  const out = {};
  for (const [k, el] of Object.entries(inputs || {})) if (el) out[k] = el.value;
  for (const [k, el] of Object.entries(toggles || {})) if (el) out[k] = !!el.checked;
  return out;
}
const _techModalDefaults = _snapshotModalState(techModalInputs, techModalToggles);
const _stochModalDefaults = _snapshotModalState(stochModalInputs, stochModalToggles);

// Checklist-rule criteria fields. Keys match checklist.DEFAULT_PARAMS.
const clModalInputs = {
  interval: $('#cm_cl_interval'),
  trigger_mode: $('#cm_cl_trigger_mode'),
  sides: $('#cm_cl_sides'),
  no_entry_after: $('#cm_cl_no_entry_after'),
  gap_veto_pct: $('#cm_cl_gap_veto_pct'),
  rsi_length: $('#cm_cl_rsi_length'),
  rsi_max_for_puts: $('#cm_cl_rsi_max_for_puts'),
  rsi_min_for_calls: $('#cm_cl_rsi_min_for_calls'),
  open_bar_max_ratio: $('#cm_cl_open_bar_max_ratio'),
  k_len: $('#cm_cl_k_len'),
  smooth: $('#cm_cl_smooth'),
  d_len: $('#cm_cl_d_len'),
  oversold: $('#cm_cl_oversold'),
  overbought: $('#cm_cl_overbought'),
  lookback_bars: $('#cm_cl_lookback_bars'),
  step2_turn_min: $('#cm_cl_step2_turn_min'),
  vol_lookback: $('#cm_cl_vol_lookback'),
  vol_min_ratio: $('#cm_cl_vol_min_ratio'),
  vol_window: $('#cm_cl_vol_window'),
  min_rr: $('#cm_cl_min_rr'),
  stop_buffer_pct: $('#cm_cl_stop_buffer_pct'),
  target_min_pct: $('#cm_cl_target_min_pct'),
};
const clModalToggles = {
  closed_only: $('#cm_cl_closed_only'),
  step1_gap: $('#cm_cl_step1_gap'),
  step1_rsi: $('#cm_cl_step1_rsi'),
  step1_failed_extreme: $('#cm_cl_step1_failed_extreme'),
  step1_open_bar: $('#cm_cl_step1_open_bar'),
  step2_fast_k: $('#cm_cl_step2_fast_k'),
  step2_kd: $('#cm_cl_step2_kd'),
  step2_exit_band: $('#cm_cl_step2_exit_band'),
  step3_volume: $('#cm_cl_step3_volume'),
  step4_rr: $('#cm_cl_step4_rr'),
};
// Everything in clModalInputs except these two selects is numeric.
// Fields read back as strings. Anything not listed here goes through
// parseFloat, which would turn a mode name into 0 and silently reset the
// rule to the default on every save.
const _CL_TEXT_KEYS = new Set(['interval', 'sides', 'no_entry_after',
                               'trigger_mode']);
// Declared after the maps above: this snapshot READS them, so hoisting
// it next to the other defaults puts it in their temporal dead zone.
const _clModalDefaults = _snapshotModalState(clModalInputs, clModalToggles);

function applyChecklistParamsToModal(p) {
  p = p || {};
  for (const [k, el] of Object.entries(clModalInputs)) {
    if (el && p[k] !== undefined && p[k] !== null) el.value = String(p[k]);
  }
  for (const [k, el] of Object.entries(clModalToggles)) {
    if (!el) continue;
    if (p[k] !== undefined && p[k] !== null) {
      const v = p[k];
      el.checked = !(v === false || v === 0 || v === '0' || v === 'false');
    }
  }
}

function buildChecklistParamsFromModal() {
  const out = {};
  for (const [k, el] of Object.entries(clModalInputs)) {
    if (!el) continue;
    if (_CL_TEXT_KEYS.has(k)) {
      out[k] = el.value;
    } else {
      const v = parseFloat(el.value);
      out[k] = Number.isFinite(v) ? v : 0;
    }
  }
  for (const [k, el] of Object.entries(clModalToggles)) {
    if (el) out[k] = !!el.checked;
  }
  return out;
}

function applyTechParamsToModal(p) {
  p = p || {};
  for (const [k, el] of Object.entries(techModalInputs)) {
    if (el && p[k] !== undefined && p[k] !== null) el.value = String(p[k]);
  }
  for (const [k, el] of Object.entries(techModalToggles)) {
    if (!el) continue;
    if (p[k] !== undefined && p[k] !== null) {
      const v = p[k];
      el.checked = !(v === false || v === 0 || v === '0' || v === 'false');
    }
  }
}

function buildTechParamsFromModal() {
  const out = {};
  for (const [k, el] of Object.entries(techModalInputs)) {
    if (!el) continue;
    if (_TECH_NUM_KEYS.has(k)) {
      const v = parseFloat(el.value);
      out[k] = Number.isFinite(v) ? v : 0;
    } else {
      out[k] = el.value;
    }
  }
  for (const [k, el] of Object.entries(techModalToggles)) {
    if (el) out[k] = !!el.checked;
  }
  return out;
}

function applyStochParamsToModal(p) {
  p = p || {};
  for (const [k, el] of Object.entries(stochModalInputs)) {
    if (!el) continue;
    if (p[k] !== undefined && p[k] !== null) el.value = String(p[k]);
  }
  for (const [k, el] of Object.entries(stochModalToggles)) {
    if (!el) continue;
    if (p[k] !== undefined && p[k] !== null) {
      const v = p[k];
      el.checked = !(v === false || v === 0 || v === '0' || v === 'false');
    }
  }
}

function buildStochParamsFromModal() {
  const num = (el, dflt) => {
    const v = parseFloat(el && el.value);
    return Number.isFinite(v) ? v : dflt;
  };
  return {
    interval: (stochModalInputs.interval && stochModalInputs.interval.value) || '5m',
    trigger: (stochModalInputs.trigger && stochModalInputs.trigger.value) || 'curl_up',
    k_len: num(stochModalInputs.k_len, 14),
    smooth: num(stochModalInputs.smooth, 3),
    oversold: num(stochModalInputs.oversold, 20),
    overbought: num(stochModalInputs.overbought, 80),
    lookback_bars: num(stochModalInputs.lookback_bars, 4),
    rearm_level: num(stochModalInputs.rearm_level, 50),
    stop_buffer_pct: num(stochModalInputs.stop_buffer_pct, 0.15),
    opt_delta: num(stochModalInputs.opt_delta, 0.35),
    opt_contracts: num(stochModalInputs.opt_contracts, 1),
    opt_dte_min: num(stochModalInputs.opt_dte_min, 2),
    opt_dte_max: num(stochModalInputs.opt_dte_max, 6),
    vol_expansion_min_ratio: num(stochModalInputs.vol_expansion_min_ratio, 0),
    vol_expansion_lookback: num(stochModalInputs.vol_expansion_lookback, 5),
    regime_rsi_length: num(stochModalInputs.regime_rsi_length, 14),
    rsi_max_for_puts: num(stochModalInputs.rsi_max_for_puts, 60),
    rsi_min_for_calls: num(stochModalInputs.rsi_min_for_calls, 40),
    gap_veto_pct: num(stochModalInputs.gap_veto_pct, 0.5),
    kd_d_len: num(stochModalInputs.kd_d_len, 3),
    kd_mode: (stochModalInputs.kd_mode && stochModalInputs.kd_mode.value) || 'state',
    apply_rsi_regime: !!(stochModalToggles.apply_rsi_regime
                         && stochModalToggles.apply_rsi_regime.checked),
    apply_gap_filter: !!(stochModalToggles.apply_gap_filter
                         && stochModalToggles.apply_gap_filter.checked),
    apply_kd_cross: !!(stochModalToggles.apply_kd_cross
                       && stochModalToggles.apply_kd_cross.checked),
  };
}

function populateModalScopeValues() {
  if (!els.cmScopeType || !els.cmScopeValue) return;
  const type = els.cmScopeType.value;
  // 'Specific tickers' swaps the sector/industry dropdown for the
  // free-text ticker input; every other scope hides it again.
  if (els.cmScopeTickersField) els.cmScopeTickersField.hidden = type !== 'tickers';
  const valueField = els.cmScopeValue.closest('.criteria-modal-field');
  if (valueField) valueField.hidden = type === 'tickers';
  if (type === 'tickers') {
    els.cmScopeValue.innerHTML = '<option value=""></option>';
    els.cmScopeValue.disabled = true;
    return;
  }
  if (type === 'watchlist') {
    els.cmScopeValue.innerHTML = '<option value="">(the watchlist)</option>';
    els.cmScopeValue.disabled = true;
    return;
  }
  if (type === 'all') {
    els.cmScopeValue.innerHTML = '<option value="">(every snapshot ticker)</option>';
    els.cmScopeValue.disabled = true;
    return;
  }
  const list = type === 'sector' ? _alertScopes.sectors : _alertScopes.industries;
  els.cmScopeValue.disabled = false;
  if (!list || !list.length) {
    els.cmScopeValue.innerHTML = '<option value="">— run Classify universe first —</option>';
    return;
  }
  els.cmScopeValue.innerHTML = list
    .map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)} (${s.count})</option>`)
    .join('');
}

// Visually grey out a filter group whose apply-toggle is off — mirrors
// the syncDisabledStates() behaviour on the main form.
function syncModalDisabled() {
  const map = {
    apply_high: 'cm_high',
    apply_rsi: 'cm_rsi',
    apply_rsi_dev: 'cm_rsi_dev',
    apply_rsi_rising: 'cm_rsi_rising',
    apply_rvol: 'cm_rvol',
    apply_avg_volume: 'cm_avg_volume',
    apply_price: 'cm_price',
    apply_price_dev: 'cm_price_dev',
    apply_ema_dev: 'cm_ema_dev',
    apply_price_sma10_dev: 'cm_price_sma10_dev',
    apply_sma10_sma20_dev: 'cm_sma10_sma20_dev',
    apply_macd_vs_signal: 'cm_macd_vs_signal',
    apply_macd_hist_rising: 'cm_macd_hist_rising',
    apply_turnover: 'cm_turnover',
    // Technical-rule condition blocks (own toggle map — see below).
    apply_market_cap: 'cm_market_cap',
    apply_pct_change: 'cm_pct_change',
    apply_sma_revival: 'cm_sma_revival',
  };
  for (const [toggleKey, groupKey] of Object.entries(map)) {
    const t = modalToggles[toggleKey];
    const g = els.cmModal && els.cmModal.querySelector(`[data-group="${groupKey}"]`);
    if (t && g) g.classList.toggle('disabled', !t.checked);
  }
  const techMap = {
    apply_rsi_level: 'cm_tech_rsi',
    apply_rsi_vs_sma: 'cm_tech_rsisma',
    apply_macd: 'cm_tech_macd',
    apply_streak: 'cm_tech_streak',
    apply_avg_volume: 'cm_tech_vol',
    apply_vol_expansion: 'cm_tech_volexp',
    apply_rsi_regime: 'cm_tech_regime',
    apply_gap_filter: 'cm_tech_gap',
  };
  for (const [toggleKey, groupKey] of Object.entries(techMap)) {
    const t = techModalToggles[toggleKey];
    const g = els.cmModal && els.cmModal.querySelector(`[data-group="${groupKey}"]`);
    if (t && g) g.classList.toggle('disabled', !t.checked);
  }
  const clMap = {
    step1_gap: 'cm_cl_gap', step1_rsi: 'cm_cl_rsi',
    step1_failed_extreme: 'cm_cl_ext', step1_open_bar: 'cm_cl_open',
    step2_fast_k: 'cm_cl_fastk', step2_kd: 'cm_cl_kd',
    step2_exit_band: 'cm_cl_band', step3_volume: 'cm_cl_vol',
    step4_rr: 'cm_cl_rr',
  };
  for (const [toggleKey, groupKey] of Object.entries(clMap)) {
    const t = clModalToggles[toggleKey];
    const g = els.cmModal && els.cmModal.querySelector(`[data-group="${groupKey}"]`);
    if (t && g) g.classList.toggle('disabled', !t.checked);
  }
}

async function submitCriteriaModal() {
  const ruleType = _criteriaModalState.ruleType || 'screener';
  // Scope value source depends on the scope type: free-text list for
  // 'tickers', the dropdown for sector/industry, empty otherwise.
  const readScopeValue = (scopeType) => scopeType === 'tickers'
    ? (els.cmScopeTickers && els.cmScopeTickers.value || '').trim()
    : (scopeType === 'watchlist' || scopeType === 'all')
    ? '' : (els.cmScopeValue && els.cmScopeValue.value) || '';
  if (_criteriaModalState.mode === 'create') {
    const name = (els.cmName && els.cmName.value || '').trim();
    const scopeType = (els.cmScopeType && els.cmScopeType.value)
      || (ruleType === 'setup' ? 'all' : 'watchlist');
    const scopeValue = readScopeValue(scopeType);
    if (!name) {
      setModalMsg('Enter a rule name.', 'error');
      if (els.cmName) els.cmName.focus();
      return;
    }
    if (scopeType === 'all' && ruleType !== 'setup') {
      setModalMsg('"All snapshot tickers" is only valid for setup rules.', 'error');
      return;
    }
    if (scopeType === 'tickers' && !scopeValue) {
      setModalMsg('Enter at least one ticker symbol for this rule\'s list.', 'error');
      if (els.cmScopeTickers) els.cmScopeTickers.focus();
      return;
    }
    if (scopeType !== 'watchlist' && scopeType !== 'all' && scopeType !== 'tickers' && !scopeValue) {
      setModalMsg('Pick a sector / industry — run "Classify universe" if the list is empty.', 'error');
      return;
    }
    setModalMsg('Creating rule…');
    if (els.cmSubmit) els.cmSubmit.disabled = true;
    try {
      let url, body;
      if (ruleType === 'setup') {
        url = '/api/alerts/rules';
        body = {
          name, scope_type: scopeType, scope_value: scopeValue,
          rule_type: 'setup',
          setup_params: buildSetupParamsFromModal(),
        };
      } else if (ruleType === 'stoch') {
        url = '/api/alerts/rules';
        body = {
          name, scope_type: scopeType, scope_value: scopeValue,
          rule_type: 'stoch',
          stoch_params: buildStochParamsFromModal(),
        };
      } else if (ruleType === 'technical') {
        url = '/api/alerts/rules';
        body = {
          name, scope_type: scopeType, scope_value: scopeValue,
          rule_type: 'technical',
          technical_params: buildTechParamsFromModal(),
        };
      } else if (ruleType === 'checklist') {
        url = '/api/alerts/rules';
        body = {
          name, scope_type: scopeType, scope_value: scopeValue,
          rule_type: 'checklist',
          checklist_params: buildChecklistParamsFromModal(),
        };
      } else {
        url = '/api/alerts/rules?' + buildModalQuery();
        body = { name, scope_type: scopeType, scope_value: scopeValue, rule_type: 'screener' };
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalMsg('Create rule failed: ' + (data.error || ('HTTP ' + res.status)), 'error');
        return;
      }
      if (els.ruleName) els.ruleName.value = '';
      renderRules({ enabled: true, rules: data.rules, classification: data.classification });
      loadRules();
      setRulesMsg(`Alert rule "${name}" created.`, 'ok');
      closeCriteriaModal();
    } catch (err) {
      setModalMsg('Create rule failed: ' + (err && err.message ? err.message : 'network error'), 'error');
    } finally {
      if (els.cmSubmit) els.cmSubmit.disabled = false;
    }
    return;
  }

  // UPDATE
  const ruleId = _criteriaModalState.ruleId;
  if (!ruleId) {
    setModalMsg('Internal error: rule id missing.', 'error');
    return;
  }
  // Read the now-editable meta fields. Validate same way as create.
  const name = (els.cmName && els.cmName.value || '').trim();
  const scopeType = (els.cmScopeType && els.cmScopeType.value)
    || (ruleType === 'setup' ? 'all' : 'watchlist');
  const scopeValue = readScopeValue(scopeType);
  if (!name) {
    setModalMsg('Enter a rule name.', 'error');
    if (els.cmName) els.cmName.focus();
    return;
  }
  if (scopeType === 'all' && ruleType !== 'setup') {
    setModalMsg('"All snapshot tickers" is only valid for setup rules.', 'error');
    return;
  }
  if (scopeType === 'tickers' && !scopeValue) {
    setModalMsg('Enter at least one ticker symbol for this rule\'s list.', 'error');
    if (els.cmScopeTickers) els.cmScopeTickers.focus();
    return;
  }
  if (scopeType !== 'watchlist' && scopeType !== 'all' && scopeType !== 'tickers' && !scopeValue) {
    setModalMsg('Pick a sector / industry — run "Classify universe" if the list is empty.', 'error');
    return;
  }

  setModalMsg('Saving rule…');
  if (els.cmSubmit) els.cmSubmit.disabled = true;
  try {
    // Two POSTs: meta first (cheap, fails fast on validation), then
    // criteria. Either failure surfaces in setModalMsg and stops the
    // flow — partial saves are visible to the user (no silent half-
    // update).
    const metaRes = await fetch('/api/alerts/rules/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: ruleId, name, scope_type: scopeType, scope_value: scopeValue,
      }),
    });
    const metaData = await metaRes.json().catch(() => ({}));
    if (!metaRes.ok || metaData.updated === false) {
      setModalMsg('Save rule failed (name/scope): '
                  + (metaData.error || ('HTTP ' + metaRes.status)), 'error');
      return;
    }

    const url = (ruleType === 'setup' || ruleType === 'stoch'
                 || ruleType === 'technical')
      ? '/api/alerts/rules/update-criteria'
      : '/api/alerts/rules/update-criteria?' + buildModalQuery();
    const reqBody = ruleType === 'setup'
      ? { id: ruleId, setup_params: buildSetupParamsFromModal() }
      : ruleType === 'stoch'
      ? { id: ruleId, stoch_params: buildStochParamsFromModal() }
      : ruleType === 'technical'
      ? { id: ruleId, technical_params: buildTechParamsFromModal() }
      : ruleType === 'checklist'
      ? { id: ruleId, checklist_params: buildChecklistParamsFromModal() }
      : { id: ruleId };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqBody),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.updated === false) {
      setModalMsg('Save rule failed (criteria): '
                  + (data.error || ('HTTP ' + res.status)), 'error');
      return;
    }
    renderRules({ enabled: true, rules: data.rules });
    loadRules();
    setRulesMsg(`Rule "${name}" updated.`, 'ok');
    closeCriteriaModal();
  } catch (err) {
    setModalMsg('Save rule failed: ' + (err && err.message ? err.message : 'network error'), 'error');
  } finally {
    if (els.cmSubmit) els.cmSubmit.disabled = false;
  }
}

// Modal wiring — submit, close (×, Cancel), scope-type change, group disable.
if (els.cmForm) {
  els.cmForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitCriteriaModal();
  });
}
if (els.cmModal) {
  els.cmModal.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-act="close"]')) {
      ev.preventDefault();
      closeCriteriaModal();
    }
  });
  // ESC -> dialog.close() — re-route through our msg-clearing close to
  // keep state consistent if the user re-opens it.
  els.cmModal.addEventListener('close', () => setModalMsg(''));
}
if (els.cmScopeType) {
  els.cmScopeType.addEventListener('change', populateModalScopeValues);
}
Object.values(modalToggles).forEach((t) => t && t.addEventListener('change', syncModalDisabled));
Object.values(techModalToggles).forEach((t) => t && t.addEventListener('change', syncModalDisabled));
Object.values(clModalToggles).forEach((t) => t && t.addEventListener('change', syncModalDisabled));


if (els.ruleScopeType) {
  els.ruleScopeType.addEventListener('change', populateScopeValues);
}
if (els.ruleCreateBtn) els.ruleCreateBtn.addEventListener('click', createRule);
if (els.rulesList) {
  els.rulesList.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-act]');
    const row = ev.target.closest('.rule-row');
    if (btn && row) ruleAction(Number(row.dataset.id), btn.dataset.act);
  });
}
wireCollapse(els.rulesToggle, els.rulesBody, 'collapse_rules');
populateScopeValues();
loadAlertScopes();
loadRules();
startRulesPolling();


// --- nightly watchlist picker --------------------------------------------
// Reads /api/picks for the latest persisted ranking, lets the user adjust
// weights + price range, and re-ranks live via /api/picks/run. Saved
// settings are picked up by the nightly cron at close+1hr.

const _PICKS_WEIGHT_KEYS = ['vc', 'rs', 'va', 'mt', 'dp', 'sr', 'confirm'];

function picksWeightFromUI() {
  const out = {};
  for (const k of _PICKS_WEIGHT_KEYS) {
    const el = els['picksW' + k];
    out[k] = el ? Number(el.value) : 0;
  }
  return out;
}

function picksApplyWeightsToUI(weights) {
  weights = weights || {};
  for (const k of _PICKS_WEIGHT_KEYS) {
    const el = els['picksW' + k];
    const out = els['picksW' + k + 'Out'];
    if (el && weights[k] !== undefined) el.value = String(weights[k]);
    if (out && el) out.textContent = el.value;
  }
}

function picksMiniBar(label, value) {
  // Compact 0-100 bar used inline next to each picked ticker.
  const v = Math.max(0, Math.min(100, Math.round(value || 0)));
  return `
    <span class="pick-bar" title="${escapeHtml(label)}: ${v}">
      <span class="pick-bar-label">${escapeHtml(label)}</span>
      <span class="pick-bar-track"><span class="pick-bar-fill" style="width:${v}%"></span></span>
      <span class="pick-bar-val">${v}</span>
    </span>
  `;
}

// Per-ticker intraday-trigger badges. Populated from /api/picks/intraday-alerts
// when the panel renders and updated alongside loadPicks polls.
let _picksIntradayByTicker = {};

const _PICK_TRIGGER_LABELS = {
  pivot_breakout: { glyph: '🎯', name: '20-day pivot breakout' },
  orb:            { glyph: '🚀', name: 'Opening range breakout' },
  // Kept for legacy alerts already in the DB from the prior trigger.
  vwap_reclaim:   { glyph: '⚡', name: 'VWAP reclaim' },
};

function renderPickTriggerBadges(ticker) {
  const fired = _picksIntradayByTicker[ticker];
  if (!fired || !fired.length) return '';
  return fired.map((evt) => {
    const meta = _PICK_TRIGGER_LABELS[evt.trigger_type] || { glyph: '⚡', name: evt.trigger_type };
    const ts = evt.fired_at ? formatTriggerTime(evt.fired_at) : '';
    const tip = `${meta.name} at ${ts}` + (evt.details ? ' — ' + evt.details : '');
    return `<span class="pick-trigger" title="${escapeHtml(tip)}">${meta.glyph} ${escapeHtml(meta.name)}</span>`;
  }).join('');
}

// Hydration latch — the tuning inputs (weight sliders, price band)
// must only be set from the server response on the FIRST render.
// Subsequent polls re-render the rows and leave the inputs alone,
// otherwise the 60s loadPicks tick wipes in-progress edits before
// the user can click Re-rank.
let _picksTuningHydrated = false;

function renderPicks(data) {
  const picks = (data && data.picks) || [];
  const cfg = (data && data.config) || null;
  if (cfg && !_picksTuningHydrated) {
    picksApplyWeightsToUI(cfg.weights);
    if (els.picksPriceMin && cfg.price_min != null) els.picksPriceMin.value = String(cfg.price_min);
    if (els.picksPriceMax && cfg.price_max != null) els.picksPriceMax.value = String(cfg.price_max);
    if (els.picksLimit && cfg.pick_limit != null) els.picksLimit.value = String(cfg.pick_limit);
    if (els.picksMinComposite && cfg.min_composite != null) els.picksMinComposite.value = String(cfg.min_composite);
    if (els.picksConfirmMin && cfg.confirm_min != null) els.picksConfirmMin.value = String(cfg.confirm_min);
    if (els.picksRequireConfirm) els.picksRequireConfirm.checked = !!cfg.require_confirmation;
    _picksTuningHydrated = true;
  }
  // Count label always reflects the latest saved limit (re-ranks change it).
  if (cfg && els.picksCountLabel && cfg.pick_limit != null) {
    els.picksCountLabel.textContent = String(cfg.pick_limit);
  }
  if (!els.picksList) return;
  if (!picks.length) {
    if (els.picksAsOf) els.picksAsOf.textContent = '';
    els.picksList.innerHTML = '<p class="muted history-empty">No picks yet — the nightly job hasn\'t run, or click "Re-rank now" to compute them on demand.</p>';
    return;
  }
  if (els.picksAsOf) {
    els.picksAsOf.textContent = `as of ${picks[0].pick_date || '?'}`;
  }
  const rows = picks.map((p) => {
    const close = p.close != null ? `$${Number(p.close).toFixed(2)}` : '';
    const ret = p.ret_20d != null ? `${(p.ret_20d * 100).toFixed(1)}% / 60d` : '';
    const dist = p.dist_pivot != null ? `${p.dist_pivot.toFixed(1)}% from pivot` : '';
    const atr = p.atr_ratio != null ? `ATR20/60 ${p.atr_ratio.toFixed(2)}` : '';
    const dvol = p.dvol_ratio != null ? `vol 10/60 ${p.dvol_ratio.toFixed(2)}` : '';
    const metaParts = [ret, dist, atr, dvol].filter(Boolean);
    const badges = renderPickTriggerBadges(p.ticker);
    return `
      <div class="pick-row">
        <span class="pick-rank">${p.rank}</span>
        <span class="pick-ticker" data-ticker="${escapeHtml(p.ticker)}">${escapeHtml(p.ticker)}</span>
        <span class="pick-close">${escapeHtml(close)}</span>
        <span class="pick-composite" title="Composite — weighted sum of the 5 sub-scores">${Math.round(p.composite)}</span>
        <span class="pick-bars">
          ${picksMiniBar('VC', p.vc_score)}
          ${picksMiniBar('RS', p.rs_score)}
          ${picksMiniBar('VA', p.va_score)}
          ${picksMiniBar('MT', p.mt_score)}
          ${picksMiniBar('DP', p.dp_score)}
          ${picksMiniBar('SR', p.sr_score)}
        </span>
        <span class="pick-meta muted">${escapeHtml(metaParts.join(' · '))}</span>
        ${badges ? `<span class="pick-triggers">${badges}</span>` : ''}
      </div>
    `;
  });
  els.picksList.innerHTML = rows.join('');
}

async function loadIntradayAlerts() {
  try {
    const res = await fetch('/api/picks/intraday-alerts', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const byTicker = {};
    for (const evt of (data.alerts || [])) {
      if (!byTicker[evt.ticker]) byTicker[evt.ticker] = [];
      byTicker[evt.ticker].push(evt);
    }
    _picksIntradayByTicker = byTicker;
  } catch (_) { /* silent */ }
}

// Update an "Alerts: ON/OFF" toggle button — shared by the picks panel
// and the momentum scanner panel. Uses the existing `button.warn` red
// style for the OFF state so it's hard to miss when alerts are paused.
// `label` names what the switch actually covers — the helper is shared by
// the picks panel and the momentum scanner, which gate different alerts.
// The picks one says "Intraday" because it covers only the VWAP-reclaim
// alerts on tonight's picks; a bare "Alerts: OFF" there read as though the
// nightly watchlist digest was off too, and that is sent by the picker cron
// and not gated here at all.
function applyAlertsToggleBtn(btn, enabled, label = 'Alerts') {
  if (!btn) return;
  btn.textContent = `${label}: ${enabled ? 'ON' : 'OFF'}`;
  btn.classList.toggle('warn', !enabled);
}

async function loadPicks() {
  if (!els.picksList) return;
  try {
    // Pull intraday triggers first so the renderer can badge each
    // row in a single pass.
    await loadIntradayAlerts();
    const res = await fetch('/api/picks', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    renderPicks(data);
    if (data && data.config) {
      applyAlertsToggleBtn(
        els.picksAlertsToggleBtn,
        data.config.intraday_alerts_enabled !== false,
        'Intraday alerts',
      );
    }
  } catch (_) { /* silent */ }
}

async function togglePicksIntradayAlerts() {
  if (!els.picksAlertsToggleBtn) return;
  const next = !els.picksAlertsToggleBtn.textContent.includes('ON');
  els.picksAlertsToggleBtn.disabled = true;
  try {
    const res = await fetch('/api/picks/intraday-alerts/enabled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus('Toggle failed: ' + (data.error || ('HTTP ' + res.status)));
      return;
    }
    applyAlertsToggleBtn(els.picksAlertsToggleBtn, !!data.enabled, 'Intraday alerts');
  } catch (err) {
    setStatus('Toggle failed: ' + (err && err.message ? err.message : 'network error'));
  } finally {
    els.picksAlertsToggleBtn.disabled = false;
  }
}

// Auto-refresh picks every 60s. The intraday cron fires at 5-min
// cadence so anything faster is wasted work; anything slower means
// triggers don't appear in the UI for too long.
let _picksPollTimer = null;
function startPicksPolling() {
  if (_picksPollTimer) return;
  _picksPollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') loadPicks();
  }, 60_000);
}

async function runPicks() {
  if (!els.picksRunBtn) return;
  els.picksRunBtn.disabled = true;
  const prevTxt = els.picksRunBtn.textContent;
  els.picksRunBtn.textContent = 'Ranking…';
  setStatus('Re-ranking watchlist — this may take 5-30s…');
  try {
    const body = {
      weights:   picksWeightFromUI(),
      price_min: Number(els.picksPriceMin && els.picksPriceMin.value) || 0,
      price_max: Number(els.picksPriceMax && els.picksPriceMax.value) || 1000,
      pick_limit: Number(els.picksLimit && els.picksLimit.value) || 25,
      min_composite: Number(els.picksMinComposite && els.picksMinComposite.value) || 0,
      confirm_min: Number(els.picksConfirmMin && els.picksConfirmMin.value) || 0,
      require_confirmation: !!(els.picksRequireConfirm && els.picksRequireConfirm.checked),
      save: true,
    };
    const res = await fetch('/api/picks/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus('Re-rank failed: ' + (data.error || ('HTTP ' + res.status)));
      return;
    }
    renderPicks(data);
    setStatus(`Re-ranked ${data.picks ? data.picks.length : 0} picks for ${data.as_of || '?'}`);
  } catch (err) {
    setStatus('Re-rank failed: ' + (err && err.message ? err.message : 'network error'));
  } finally {
    els.picksRunBtn.disabled = false;
    els.picksRunBtn.textContent = prevTxt;
  }
}

// Update the slider readouts as the user drags.
for (const k of _PICKS_WEIGHT_KEYS) {
  const el = els['picksW' + k];
  const out = els['picksW' + k + 'Out'];
  if (el && out) el.addEventListener('input', () => { out.textContent = el.value; });
}
if (els.picksTuneBtn && els.picksTune) {
  els.picksTuneBtn.addEventListener('click', () => {
    els.picksTune.classList.toggle('hidden');
    els.picksTuneBtn.textContent = els.picksTune.classList.contains('hidden') ? 'Tune…' : 'Hide tuning';
  });
}
if (els.picksRunBtn) els.picksRunBtn.addEventListener('click', runPicks);
if (els.picksAlertsToggleBtn) els.picksAlertsToggleBtn.addEventListener('click', togglePicksIntradayAlerts);
// Click a pick row → open the hover chart for that ticker. The hover
// trigger is narrowed to the ticker span only (data-ticker lives on
// .pick-ticker), but clicking anywhere on the row still works.
if (els.picksList) {
  els.picksList.addEventListener('click', (ev) => {
    const row = ev.target.closest('.pick-row');
    const tickerEl = row && row.querySelector('[data-ticker]');
    if (tickerEl) showHoverChart(tickerEl.dataset.ticker, tickerEl);
  });
  // Same mouseover/mouseout pattern the scanner table uses — the
  // shared onTickerEnter/Leave handlers key off any [data-ticker]
  // ancestor, and .pick-row carries that attribute.
  els.picksList.addEventListener('mouseover', onTickerEnter);
  els.picksList.addEventListener('mouseout', onTickerLeave);
}
wireCollapse(els.picksToggle, els.picksBody, 'collapse_picks');
loadPicks();
startPicksPolling();


// --- real-time momentum scanner ------------------------------------------
// Reads /api/momentum/alerts for today's hits and renders them; persists
// threshold changes via /api/momentum/config. The cron worker
// (scanner_momentum.py) reads the same config and fires Telegram +
// inserts a row here, which the panel picks up on the next poll.

function momentumApplyConfigToUI(cfg) {
  if (!cfg) return;
  if (els.momentumPctChange && cfg.pct_change_min != null)
    els.momentumPctChange.value = String(cfg.pct_change_min);
  if (els.momentumRvol && cfg.rvol_min != null)
    els.momentumRvol.value = String(cfg.rvol_min);
  if (els.momentumRvolLookback && cfg.rvol_lookback != null)
    els.momentumRvolLookback.value = String(cfg.rvol_lookback);
  if (els.momentumHighLookback && cfg.high_lookback != null)
    els.momentumHighLookback.value = String(cfg.high_lookback);
  if (els.momentumVolMcap && cfg.vol_mcap_min != null)
    els.momentumVolMcap.value = String(cfg.vol_mcap_min);
  if (els.momentumMcapMin && cfg.mcap_min_m != null)
    els.momentumMcapMin.value = String(cfg.mcap_min_m);
  if (els.momentumMcapMax && cfg.mcap_max_m != null)
    els.momentumMcapMax.value = String(cfg.mcap_max_m);
}

function momentumConfigFromUI() {
  return {
    pct_change_min: Number(els.momentumPctChange && els.momentumPctChange.value) || 0,
    rvol_min:       Number(els.momentumRvol && els.momentumRvol.value) || 0,
    rvol_lookback:  Number(els.momentumRvolLookback && els.momentumRvolLookback.value) || 0,
    high_lookback:  Number(els.momentumHighLookback && els.momentumHighLookback.value) || 0,
    vol_mcap_min:   Number(els.momentumVolMcap && els.momentumVolMcap.value) || 0,
    mcap_min_m:     Number(els.momentumMcapMin && els.momentumMcapMin.value) || 0,
    mcap_max_m:     Number(els.momentumMcapMax && els.momentumMcapMax.value) || 0,
  };
}

// Per-panel selection state — kept separate from the screener's
// selectedTickers so the two don't trample each other.
let momentumLastAlerts = [];
const momentumSelected = new Set();
let momentumLastDate = null;

function renderMomentumAlerts(alerts) {
  if (!els.momentumList) return;
  alerts = alerts || [];
  momentumLastAlerts = alerts;
  momentumLastDate = alerts.length ? alerts[0].alert_date || null : null;
  // Drop stale picks the server no longer has (e.g., they were
  // cleared in another tab or the day rolled over).
  const visible = new Set(alerts.map((a) => a.ticker));
  for (const t of [...momentumSelected]) {
    if (!visible.has(t)) momentumSelected.delete(t);
  }

  if (els.momentumAsOf) {
    els.momentumAsOf.textContent = alerts.length
      ? `as of ${alerts[0].alert_date || '?'}`
      : '';
  }
  if (els.momentumCount) {
    els.momentumCount.textContent = alerts.length
      ? `${alerts.length} alert${alerts.length === 1 ? '' : 's'} today`
      : '';
  }
  if (!alerts.length) {
    els.momentumList.innerHTML = '<p class="muted history-empty">No alerts yet today. The scanner runs every ~5 min during US market hours.</p>';
    momentumUpdateSelectionUI();
    return;
  }
  const rows = alerts.map((a) => {
    const t   = a.ticker || '';
    const px  = a.price != null ? `$${Number(a.price).toFixed(2)}` : '';
    const pct = a.pct_change != null ? `+${Number(a.pct_change).toFixed(1)}%` : '';
    const rv  = a.rvol != null ? `${Number(a.rvol).toFixed(1)}×` : '';
    const vf  = a.vol_mcap_pct != null ? `${Number(a.vol_mcap_pct).toFixed(2)}%` : '';
    const nh  = a.new_high != null ? `> $${Number(a.new_high).toFixed(2)}` : '';
    const fired = a.fired_at ? formatTriggerTime(a.fired_at) : '';
    const checked = momentumSelected.has(t) ? ' checked' : '';
    return `
      <div class="momentum-row" data-row-ticker="${escapeHtml(t)}">
        <label class="momentum-row-select" title="Select this alert">
          <input type="checkbox" class="momentum-row-cb" data-ticker-select="${escapeHtml(t)}"${checked} />
        </label>
        <span class="momentum-time">${escapeHtml(fired)}</span>
        <span class="momentum-ticker" data-ticker="${escapeHtml(t)}">${escapeHtml(t)}</span>
        <span class="momentum-price">${escapeHtml(px)}</span>
        <span class="momentum-metric momentum-pct" title="% change vs prior trading day's close">${escapeHtml(pct)}</span>
        <span class="momentum-metric" title="Relative volume — today's volume / prior N-day avg">${escapeHtml(rv)} RVOL</span>
        <span class="momentum-metric" title="Today's intraday high broke the prior N-day high">new high ${escapeHtml(nh)}</span>
        <span class="momentum-metric" title="Today's volume / shares outstanding">${escapeHtml(vf)} float</span>
      </div>
    `;
  });
  els.momentumList.innerHTML = rows.join('');
  momentumUpdateSelectionUI();
}

function momentumUpdateSelectionUI() {
  const total = momentumLastAlerts.length;
  const count = momentumSelected.size;
  if (els.momentumSelectionToolbar)
    els.momentumSelectionToolbar.classList.toggle('hidden', total === 0);
  if (els.momentumSelectionCount)
    els.momentumSelectionCount.textContent =
      count === 1 ? '1 selected' : `${count} selected`;
  if (els.momentumClearSelectedBtn)
    els.momentumClearSelectedBtn.disabled = count === 0;
  if (els.momentumClearAllBtn)
    els.momentumClearAllBtn.disabled = total === 0;
  if (els.momentumSelectAll) {
    if (!total) {
      els.momentumSelectAll.checked = false;
      els.momentumSelectAll.indeterminate = false;
    } else {
      const allChecked = momentumLastAlerts.every((a) => momentumSelected.has(a.ticker));
      els.momentumSelectAll.checked = allChecked && count > 0;
      els.momentumSelectAll.indeterminate = count > 0 && !allChecked;
    }
  }
}

async function momentumHide(tickers) {
  try {
    const body = { tickers };
    if (momentumLastDate) body.date = momentumLastDate;
    const res = await fetch('/api/momentum/alerts/hide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setStatus('Clear failed: ' + (data.error || ('HTTP ' + res.status)));
      return;
    }
    // Drop the cleared tickers from the selection set so the next
    // render doesn't try to keep them checked.
    if (tickers && tickers.length) {
      tickers.forEach((t) => momentumSelected.delete(t));
    } else {
      momentumSelected.clear();
    }
    await loadMomentumAlerts();
  } catch (err) {
    setStatus('Clear failed: ' + (err && err.message ? err.message : 'network error'));
  }
}

function momentumClearSelected() {
  if (momentumSelected.size === 0) return;
  momentumHide([...momentumSelected]);
}

function momentumClearAll() {
  if (momentumLastAlerts.length === 0) return;
  if (!window.confirm(`Clear all ${momentumLastAlerts.length} alert(s) for ${momentumLastDate || 'today'}?`)) return;
  // Empty list = "all" on the server side. We still pass the date
  // explicitly so a slow refresh between confirm and POST doesn't
  // accidentally clear a different day's rows.
  momentumHide([]);
}

async function loadMomentumConfig() {
  try {
    const res = await fetch('/api/momentum/config', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    momentumApplyConfigToUI(data.config);
    if (data && data.config) {
      applyAlertsToggleBtn(
        els.momentumAlertsToggleBtn,
        data.config.enabled !== false,
      );
    }
  } catch (_) { /* silent */ }
}

async function toggleMomentumAlerts() {
  if (!els.momentumAlertsToggleBtn) return;
  const next = !els.momentumAlertsToggleBtn.textContent.includes('ON');
  els.momentumAlertsToggleBtn.disabled = true;
  try {
    const res = await fetch('/api/momentum/enabled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus('Toggle failed: ' + (data.error || ('HTTP ' + res.status)));
      return;
    }
    applyAlertsToggleBtn(els.momentumAlertsToggleBtn, !!data.enabled);
  } catch (err) {
    setStatus('Toggle failed: ' + (err && err.message ? err.message : 'network error'));
  } finally {
    els.momentumAlertsToggleBtn.disabled = false;
  }
}

async function loadMomentumAlerts() {
  if (!els.momentumList) return;
  try {
    const res = await fetch('/api/momentum/alerts', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    renderMomentumAlerts(data.alerts || []);
  } catch (_) { /* silent */ }
}

async function saveMomentumConfig() {
  if (!els.momentumSaveBtn) return;
  const prevTxt = els.momentumSaveBtn.textContent;
  els.momentumSaveBtn.disabled = true;
  els.momentumSaveBtn.textContent = 'Saving…';
  if (els.momentumSaveMsg) els.momentumSaveMsg.textContent = '';
  try {
    const res = await fetch('/api/momentum/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(momentumConfigFromUI()),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (els.momentumSaveMsg) els.momentumSaveMsg.textContent = 'Save failed: ' + (data.error || ('HTTP ' + res.status));
      return;
    }
    momentumApplyConfigToUI(data.config);
    if (els.momentumSaveMsg) {
      els.momentumSaveMsg.textContent = 'Saved.';
      setTimeout(() => { if (els.momentumSaveMsg) els.momentumSaveMsg.textContent = ''; }, 2500);
    }
  } catch (err) {
    if (els.momentumSaveMsg) els.momentumSaveMsg.textContent = 'Save failed: ' + (err && err.message ? err.message : 'network error');
  } finally {
    els.momentumSaveBtn.disabled = false;
    els.momentumSaveBtn.textContent = prevTxt;
  }
}

// Auto-refresh alerts every 60s — cron fires at 5-min cadence so
// anything faster is wasted work.
let _momentumPollTimer = null;
function startMomentumPolling() {
  if (_momentumPollTimer) return;
  _momentumPollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') loadMomentumAlerts();
  }, 60_000);
}

if (els.momentumSaveBtn) els.momentumSaveBtn.addEventListener('click', saveMomentumConfig);
if (els.momentumAlertsToggleBtn) els.momentumAlertsToggleBtn.addEventListener('click', toggleMomentumAlerts);

function refreshMomentumDiagnoseDates(dates, keepSelected) {
  const sel = els.momentumDiagnoseDate;
  if (!sel || !Array.isArray(dates)) return;
  const want = keepSelected != null ? String(keepSelected) : sel.value;
  // Always keep "Today (live)" as the first option; replace the rest.
  while (sel.options.length > 1) sel.remove(1);
  for (const d of dates) {
    const o = document.createElement('option');
    o.value = d;
    o.textContent = d;
    sel.appendChild(o);
  }
  if (want && Array.from(sel.options).some(o => o.value === want)) {
    sel.value = want;
  }
}

function renderMomentumDiagnose(r) {
  if (!els.momentumDiagnoseOut) return;
  if (els.momentumDiagnoseClearBtn) els.momentumDiagnoseClearBtn.disabled = false;
  if (!r || r.error) {
    els.momentumDiagnoseOut.classList.remove('hidden');
    els.momentumDiagnoseOut.innerHTML =
      `<p class="muted">${escapeHtml((r && r.error) || 'Diagnose failed.')}</p>`;
    return;
  }
  if (Array.isArray(r.available_dates) && r.available_dates.length) {
    refreshMomentumDiagnoseDates(r.available_dates);
  }
  const fmt = (v, unit, digits) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    if (unit === 'M$') {
      // Compact dollar formatter for market-cap values stored in $M.
      const dollars = Number(v) * 1e6;
      const a = Math.abs(dollars);
      if (a >= 1e12) return '$' + (dollars / 1e12).toFixed(2) + 'T';
      if (a >= 1e9)  return '$' + (dollars / 1e9).toFixed(2)  + 'B';
      if (a >= 1e6)  return '$' + (dollars / 1e6).toFixed(0)  + 'M';
      return '$' + Math.round(dollars).toLocaleString();
    }
    return unit === '$' ? '$' + Number(v).toFixed(digits ?? 2)
         : unit === 'x' ? Number(v).toFixed(digits ?? 2) + '×'
         : unit === '%' ? Number(v).toFixed(digits ?? 2) + '%'
         : String(v);
  };
  const headerCls = r.passes_all
    ? (r.already_fired ? 'momentum-diag-header muted' : 'momentum-diag-header pass')
    : 'momentum-diag-header fail';
  // Four states worth distinguishing in the badge — source matters
  // because Alpaca-IEX intraday volume is a tiny fraction of SIP, so
  // a "live (Alpaca-IEX)" RVOL number is not directly comparable to
  // the snapshot's EOD value.
  let modeLabel = 'live';
  if (r.mode === 'historical') modeLabel = 'historical EOD';
  else if (r.source === 'snapshot') modeLabel = 'today EOD';
  else if (r.source === 'yahoo') modeLabel = 'live (Yahoo)';
  else if (r.source === 'alpaca-iex') modeLabel = 'live (Alpaca-IEX)';
  const modeBadge = ` <span class="muted">· ${modeLabel} · ${escapeHtml(r.today || '')}</span>`;
  const header = `
    <div class="${headerCls}">
      <strong>${escapeHtml(r.ticker)}</strong>${modeBadge}<br>
      ${escapeHtml(r.reason || '')}
    </div>`;

  const ctxRows = [];
  if (r.as_of_baseline)
    ctxRows.push(`Baseline from snapshot: <code>${escapeHtml(r.as_of_baseline)}</code>`);
  if (r.baseline) {
    ctxRows.push(
      `Prior close <code>${fmt(r.baseline.prior_close, '$')}</code> · ` +
      `avg vol <code>${Math.round(r.baseline.avg_vol).toLocaleString()}</code> · ` +
      `${r.config.high_lookback}-day high <code>${fmt(r.baseline.high_n, '$')}</code> · ` +
      `shares <code>${Math.round(r.baseline.shares).toLocaleString()}</code>`
    );
  }
  if (r.today_bar) {
    ctxRows.push(
      `Today price <code>${fmt(r.today_bar.price, '$')}</code> · ` +
      `today high <code>${fmt(r.today_bar.today_high, '$')}</code> · ` +
      `today vol <code>${Math.round(r.today_bar.today_vol).toLocaleString()}</code>`
    );
  }
  if (r.already_fired)
    ctxRows.push(`<strong>Already fired today</strong> — dedupe blocks a second alert.`);
  const ctx = ctxRows.length
    ? `<div class="momentum-diag-context">${ctxRows.map(s => `<div>${s}</div>`).join('')}</div>`
    : '';

  const rows = (r.filters || []).map((f) => {
    const tick = f.passes ? '✓' : '✗';
    const cls = f.passes ? 'pass' : 'fail';
    const measured = fmt(f.measured, f.unit);
    let threshold;
    if (f.name === 'new_high') threshold = `> ${fmt(f.threshold, f.unit)}`;
    else if (f.name === 'mcap_band')
      threshold = `${fmt(f.threshold, f.unit)} – ${fmt(f.threshold_max, f.unit)}`;
    else threshold = `≥ ${fmt(f.threshold, f.unit)}`;
    // Show the raw inputs to each ratio so the reader doesn't have to
    // back-solve them from the context block. Only render if we have
    // both today_bar and baseline (i.e. we got past every eligibility
    // gate); otherwise leave blank.
    let detail = '';
    if (r.today_bar && r.baseline) {
      const tb = r.today_bar, bl = r.baseline;
      const px = (v) => '$' + Number(v).toFixed(2);
      const vol = (v) => Math.round(v).toLocaleString();
      if (f.name === 'pct_change') {
        detail = `current price ${px(tb.price)} vs prior close ${px(bl.prior_close)}`;
      } else if (f.name === 'rvol') {
        detail = `today's vol ${vol(tb.today_vol)} ÷ ${r.config.rvol_lookback}-day avg ${vol(bl.avg_vol)}`;
      } else if (f.name === 'new_high') {
        detail = `today's high ${px(tb.today_high)} vs prior ${r.config.high_lookback}-day max ${px(bl.high_n)}`;
      } else if (f.name === 'vol_mcap') {
        detail = `today's vol ${vol(tb.today_vol)} ÷ shares outstanding ${vol(bl.shares)}`;
      } else if (f.name === 'mcap_band') {
        detail = `shares ${vol(bl.shares)} × current price ${px(tb.price)}`;
      }
    }
    const detailHtml = detail
      ? `<div class="momentum-diag-detail muted">${escapeHtml(detail)}</div>`
      : '';
    return `
      <div class="momentum-diag-row ${cls}">
        <span class="momentum-diag-tick">${tick}</span>
        <span class="momentum-diag-label">${escapeHtml(f.label)}${detailHtml}</span>
        <span class="momentum-diag-measured">${measured}</span>
        <span class="momentum-diag-threshold muted">${threshold}</span>
      </div>`;
  }).join('');

  els.momentumDiagnoseOut.classList.remove('hidden');
  els.momentumDiagnoseOut.innerHTML = header + ctx + (rows
    ? `<div class="momentum-diag-grid">${rows}</div>`
    : '');
}

async function runMomentumDiagnose() {
  if (!els.momentumDiagnoseBtn || !els.momentumDiagnoseTicker) return;
  const ticker = (els.momentumDiagnoseTicker.value || '').trim().toUpperCase();
  if (!ticker) {
    if (els.momentumDiagnoseStatus) els.momentumDiagnoseStatus.textContent = 'Enter a ticker first.';
    return;
  }
  const date = els.momentumDiagnoseDate ? (els.momentumDiagnoseDate.value || '').trim() : '';
  const prevTxt = els.momentumDiagnoseBtn.textContent;
  els.momentumDiagnoseBtn.disabled = true;
  els.momentumDiagnoseBtn.textContent = 'Checking…';
  if (els.momentumDiagnoseStatus) els.momentumDiagnoseStatus.textContent = '';
  try {
    let url = '/api/momentum/diagnose?ticker=' + encodeURIComponent(ticker);
    if (date) url += '&date=' + encodeURIComponent(date);
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      renderMomentumDiagnose({ error: data.error || ('HTTP ' + res.status) });
      return;
    }
    renderMomentumDiagnose(data);
  } catch (err) {
    renderMomentumDiagnose({ error: (err && err.message) || 'network error' });
  } finally {
    els.momentumDiagnoseBtn.disabled = false;
    els.momentumDiagnoseBtn.textContent = prevTxt;
  }
}

function clearMomentumDiagnose() {
  if (els.momentumDiagnoseOut) {
    els.momentumDiagnoseOut.classList.add('hidden');
    els.momentumDiagnoseOut.innerHTML = '';
  }
  if (els.momentumDiagnoseStatus) els.momentumDiagnoseStatus.textContent = '';
  if (els.momentumDiagnoseTicker) els.momentumDiagnoseTicker.value = '';
  if (els.momentumDiagnoseDate) els.momentumDiagnoseDate.value = '';
  refreshMomentumDiagnoseDates([]);
  if (els.momentumDiagnoseClearBtn) els.momentumDiagnoseClearBtn.disabled = true;
}

if (els.momentumDiagnoseBtn) els.momentumDiagnoseBtn.addEventListener('click', runMomentumDiagnose);
if (els.momentumDiagnoseClearBtn) els.momentumDiagnoseClearBtn.addEventListener('click', clearMomentumDiagnose);
if (els.momentumDiagnoseTicker) {
  els.momentumDiagnoseTicker.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); runMomentumDiagnose(); }
  });
}
if (els.momentumDiagnoseDate) {
  els.momentumDiagnoseDate.addEventListener('change', () => {
    const t = (els.momentumDiagnoseTicker && els.momentumDiagnoseTicker.value || '').trim();
    if (t) runMomentumDiagnose();
  });
}
wireCollapse(
  els.momentumDiagnoseToggle,
  [els.momentumDiagnoseBody, els.momentumDiagnoseOut],
  'collapse_momentum_diagnose',
);

if (els.momentumList) {
  els.momentumList.addEventListener('click', (ev) => {
    // Checkbox interactions update the selection set instead of
    // opening the chart.
    const cb = ev.target.closest('input.momentum-row-cb');
    if (cb) {
      const t = cb.dataset.tickerSelect;
      if (t) {
        if (cb.checked) momentumSelected.add(t);
        else momentumSelected.delete(t);
        momentumUpdateSelectionUI();
      }
      return;
    }
    // Click anywhere else on the row opens the chart, but the hover
    // trigger is narrowed to the ticker span only (so passing the
    // mouse over the metrics doesn't pop the chart).
    const row = ev.target.closest('.momentum-row');
    const tickerEl = row && row.querySelector('[data-ticker]');
    if (tickerEl) showHoverChart(tickerEl.dataset.ticker, tickerEl);
  });
  els.momentumList.addEventListener('mouseover', onTickerEnter);
  els.momentumList.addEventListener('mouseout', onTickerLeave);
}
if (els.momentumSelectAll) {
  els.momentumSelectAll.addEventListener('change', () => {
    if (els.momentumSelectAll.checked) {
      momentumLastAlerts.forEach((a) => momentumSelected.add(a.ticker));
    } else {
      momentumSelected.clear();
    }
    renderMomentumAlerts(momentumLastAlerts);
  });
}
if (els.momentumClearSelectedBtn)
  els.momentumClearSelectedBtn.addEventListener('click', momentumClearSelected);
if (els.momentumClearAllBtn)
  els.momentumClearAllBtn.addEventListener('click', momentumClearAll);
wireCollapse(els.momentumToggle, els.momentumBody, 'collapse_momentum');
loadMomentumConfig();
loadMomentumAlerts();
startMomentumPolling();


// --- setups scanner ------------------------------------------------------
// Hits /api/setups, ranks tickers from the latest snapshot by the
// base-breakout / momentum-ignition score and renders the top N.

function renderSetupBar(label, value) {
  const v = Math.max(0, Math.min(1, value || 0));
  const pct = Math.round(v * 100);
  return `
    <div class="setup-bar">
      <span class="setup-bar-label">${escapeHtml(label)}</span>
      <span class="setup-bar-track"><span class="setup-bar-fill" style="width:${pct}%"></span></span>
      <span class="setup-bar-val">${pct}</span>
    </div>
  `;
}

let lastSetupResults = [];
const selectedSetupTickers = new Set();

function renderSetupCard(r) {
  const sc = r.score || 0;
  const scoreClass = sc >= 80 ? 'setup-score-hi' : sc >= 65 ? 'setup-score-mid' : 'setup-score-lo';
  const b = r.breakdown || {};
  const checked = selectedSetupTickers.has(r.ticker) ? ' checked' : '';
  const selClass = checked ? ' setup-card-selected' : '';
  // Compact key-metric chips for at-a-glance interpretation.
  const chipBits = [];
  if (b.volume_burst_x != null) chipBits.push(`vol ${b.volume_burst_x.toFixed(1)}× base`);
  if (b.range_expansion_x != null && b.range_expansion_x >= 1.5) chipBits.push(`range ${b.range_expansion_x.toFixed(1)}× expansion`);
  if (b.cross_recency_score >= 0.7) chipBits.push('fresh EMA cross');
  if (b.macd_score >= 0.7) chipBits.push('MACD ignition');
  if (b.base_flatness_score >= 0.7) chipBits.push('flat base');
  if (b.tightness_score >= 0.7) chipBits.push('tight base');
  if (b.price_ema21_pct != null) chipBits.push(`+${b.price_ema21_pct.toFixed(1)}% vs EMA21`);
  if (b.rsi_now != null) chipBits.push(`RSI ${b.rsi_now.toFixed(0)}`);
  return `
    <div class="setup-card${selClass}">
      <div class="setup-head">
        <input type="checkbox" class="setup-check" data-setup-select="${escapeHtml(r.ticker)}"${checked} />
        <span class="setup-ticker" data-ticker="${escapeHtml(r.ticker)}"><strong>${escapeHtml(r.ticker)}</strong></span>
        <span class="setup-name">${escapeHtml(r.name || '')}</span>
        <span class="setup-spacer"></span>
        <span class="setup-close">$${fmtNum(r.close)}</span>
        <span class="setup-score ${scoreClass}">${sc.toFixed(1)}</span>
      </div>
      <div class="setup-bars">
        ${renderSetupBar('Base', r.base_quality)}
        ${renderSetupBar('Ignition', r.ignition)}
        ${renderSetupBar('Earliness', r.earliness)}
      </div>
      ${chipBits.length ? `<div class="setup-chips">${chipBits.map((c) => `<span class="setup-chip">${escapeHtml(c)}</span>`).join('')}</div>` : ''}
    </div>
  `;
}

function selectedSetupRows() {
  return lastSetupResults.filter((r) => selectedSetupTickers.has(r.ticker));
}

function summariseSetup(r) {
  return [
    r.ticker,
    r.name ? `— ${r.name}` : '',
    `$${fmtNum(r.close)}`,
    `setup ${(r.score || 0).toFixed(1)}/100`,
    `base ${((r.base_quality || 0) * 100).toFixed(0)}`,
    `ign ${((r.ignition || 0) * 100).toFixed(0)}`,
    `early ${((r.earliness || 0) * 100).toFixed(0)}`,
  ].filter(Boolean).join(' ');
}

function updateSetupSelectionUI() {
  const total = lastSetupResults.length;
  const count = selectedSetupTickers.size;
  if (els.setupsSelectionToolbar) els.setupsSelectionToolbar.hidden = total === 0;
  if (els.setupsSelectionCount) els.setupsSelectionCount.textContent = `${count} selected`;
  const disabled = count === 0;
  [els.setupsAddWatchlistBtn, els.setupsExportTvBtn, els.setupsShareBtn,
   els.setupsClearSelectionBtn].forEach((b) => { if (b) b.disabled = disabled; });
  if (els.setupsSelectAll) {
    els.setupsSelectAll.checked = total > 0 && count === total;
    els.setupsSelectAll.indeterminate = count > 0 && count < total;
  }
}

function applySetupCheckboxState(ticker, on) {
  if (!els.setupsList) return;
  const cb = els.setupsList.querySelector(`[data-setup-select="${CSS.escape(ticker)}"]`);
  if (!cb) return;
  cb.checked = on;
  const card = cb.closest('.setup-card');
  if (card) card.classList.toggle('setup-card-selected', on);
}

function toggleSetupSelection(ticker, on) {
  if (on) selectedSetupTickers.add(ticker);
  else selectedSetupTickers.delete(ticker);
  applySetupCheckboxState(ticker, on);
  updateSetupSelectionUI();
}

function setAllSetupSelections(on) {
  selectedSetupTickers.clear();
  if (on) lastSetupResults.forEach((r) => selectedSetupTickers.add(r.ticker));
  lastSetupResults.forEach((r) => applySetupCheckboxState(r.ticker, on));
  updateSetupSelectionUI();
}

async function runSetupsScan() {
  if (!els.setupsRunBtn || !els.setupsList) return;
  const minScore = Number(els.setupsMinScore && els.setupsMinScore.value) || 65;
  const minPrice = Number(els.setupsMinPrice && els.setupsMinPrice.value) || 0;
  const maxPrice = Number(els.setupsMaxPrice && els.setupsMaxPrice.value) || 1000;
  const minDollarVol = Number(els.setupsMinDollarVol && els.setupsMinDollarVol.value) || 0;
  const baseMin = Number(els.setupsBaseMin && els.setupsBaseMin.value) || 0;
  const ignitionMin = Number(els.setupsIgnitionMin && els.setupsIgnitionMin.value) || 0;
  const earlinessMin = Number(els.setupsEarlinessMin && els.setupsEarlinessMin.value) || 0;
  const limit = Number(els.setupsLimit && els.setupsLimit.value) || 20;
  els.setupsRunBtn.disabled = true;
  if (els.setupsStatus) els.setupsStatus.textContent = 'scanning… (5-15s)';
  // Fresh scan invalidates any prior selection — wipe before the new results render.
  selectedSetupTickers.clear();
  lastSetupResults = [];
  updateSetupSelectionUI();
  els.setupsList.innerHTML = '<p class="muted history-empty">Scanning the snapshot — base/ignition/earliness scoring across the pre-filtered candidate pool…</p>';
  try {
    const qs = new URLSearchParams({
      min_score: String(minScore),
      min_price: String(minPrice),
      max_price: String(maxPrice),
      min_dollar_vol: String(minDollarVol),
      limit: String(limit),
    });
    // Only send sub-score floors when set (omit zeros so the URL stays short).
    if (baseMin > 0) qs.set('base_min', String(baseMin));
    if (ignitionMin > 0) qs.set('ignition_min', String(ignitionMin));
    if (earlinessMin > 0) qs.set('earliness_min', String(earlinessMin));
    const res = await fetch('/api/setups?' + qs.toString());
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      els.setupsList.innerHTML = `<p class="history-empty" style="color:var(--red)">Scan failed: ${escapeHtml(data.error || ('HTTP ' + res.status))}</p>`;
      if (els.setupsStatus) els.setupsStatus.textContent = '';
      return;
    }
    const results = data.results || [];
    if (els.setupsStatus) {
      els.setupsStatus.textContent = `${results.length} setup${results.length === 1 ? '' : 's'} (score ≥ ${minScore}) · as of ${data.as_of} · ${data.elapsed_sec}s`;
    }
    if (!results.length) {
      els.setupsList.innerHTML = `<p class="muted history-empty">No tickers cleared the ${minScore} score threshold for ${escapeHtml(data.as_of)}. Try lowering Min score, or the market just didn't show this setup today.</p>`;
      return;
    }
    lastSetupResults = results;
    els.setupsList.innerHTML = results.map(renderSetupCard).join('');
    updateSetupSelectionUI();
  } catch (err) {
    els.setupsList.innerHTML = `<p class="history-empty" style="color:var(--red)">Scan failed: ${escapeHtml(err.message || 'network error')}</p>`;
    if (els.setupsStatus) els.setupsStatus.textContent = '';
  } finally {
    els.setupsRunBtn.disabled = false;
  }
}

if (els.setupsRunBtn) els.setupsRunBtn.addEventListener('click', runSetupsScan);
if (els.setupsList) {
  // Hover a setup card's ticker to open the same chart popover as the
  // matches table. Re-use the existing handlers.
  els.setupsList.addEventListener('mouseover', onTickerEnter);
  els.setupsList.addEventListener('mouseout', onTickerLeave);
  els.setupsList.addEventListener('change', (ev) => {
    const cb = ev.target.closest('[data-setup-select]');
    if (!cb) return;
    toggleSetupSelection(cb.dataset.setupSelect, cb.checked);
  });
}
if (els.setupsSelectAll) {
  els.setupsSelectAll.addEventListener('change', (ev) => setAllSetupSelections(ev.target.checked));
}
if (els.setupsClearSelectionBtn) {
  els.setupsClearSelectionBtn.addEventListener('click', () => setAllSetupSelections(false));
}
if (els.setupsAddWatchlistBtn) {
  els.setupsAddWatchlistBtn.addEventListener('click', () => addSelectedToAlerts(selectedSetupRows()));
}
if (els.setupsExportTvBtn) {
  els.setupsExportTvBtn.addEventListener('click', () => exportForTradingView(selectedSetupRows()));
}
if (els.setupsShareBtn) {
  els.setupsShareBtn.addEventListener('click', () => shareSelected(selectedSetupRows(), summariseSetup));
}
if (els.setupsCreateAlertBtn) {
  els.setupsCreateAlertBtn.addEventListener('click', () => {
    // Pre-populate the rule-create row with setup type + 'all' scope, then
    // scroll the user to it so they can name the rule and submit. Also
    // copy the toolbar values (score, price, $-vol, sub-score floors) into
    // the criteria modal's cm_setup_* inputs so the user doesn't have to
    // re-type what they just dialed in.
    if (els.ruleType) els.ruleType.value = 'setup';
    if (els.ruleScopeType) {
      els.ruleScopeType.value = 'all';
      populateScopeValues();
    }
    const seed = [
      ['cm_setup_score_min',     els.setupsMinScore],
      ['cm_setup_min_price',     els.setupsMinPrice],
      ['cm_setup_max_price',     els.setupsMaxPrice],
      ['cm_setup_min_dollar_vol',els.setupsMinDollarVol],
      ['cm_setup_base_min',      els.setupsBaseMin],
      ['cm_setup_ignition_min',  els.setupsIgnitionMin],
      ['cm_setup_earliness_min', els.setupsEarlinessMin],
    ];
    for (const [modalId, srcEl] of seed) {
      const target = document.getElementById(modalId);
      if (target && srcEl && srcEl.value !== '') target.value = srcEl.value;
    }
    syncRuleTypeUI();
    // The Alert rules live on a different sub-tab now — switch to it first,
    // then focus the name field so the user lands on the create-rule row.
    goTo('stocks', 'alerts');
    if (els.ruleName) {
      els.ruleName.focus();
      els.ruleName.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setRulesMsg('Name this setup alert, then click "Create rule".');
  });
}

// 'All' scope is setup-only — toggle its visibility, default the scope to
// the most useful value for the chosen rule type ('all' for Setup, since
// setups are EOD and the snapshot pre-filter keeps it cheap; 'watchlist'
// Both rule types now route their Create flow through the criteria
// modal, so the inline name + scope inputs are unused. The rule-type
// selector remains as a quick toggle for which modal mode to open.
function syncRuleTypeUI() {
  const rt = (els.ruleType && els.ruleType.value) || 'screener';
  if (els.ruleCreateBtn) {
    els.ruleCreateBtn.textContent = rt === 'setup'
      ? 'Create setup rule…'
      : rt === 'stoch'
      ? 'Create stochastic rule…'
      : rt === 'technical'
      ? 'Create technical rule…'
      : rt === 'checklist'
      ? 'Create checklist rule…'
      : 'Create screener rule…';
    els.ruleCreateBtn.title = rt === 'setup'
      ? 'Open the dialog to pick scope and setup score / price / volume thresholds'
      : rt === 'stoch'
      ? 'Open the dialog to pick scope, bar interval, and stochastic thresholds'
      : rt === 'technical'
      ? 'Open the dialog to pick scope, interval, and RSI / MACD / streak conditions'
      : rt === 'checklist'
      ? 'Open the dialog to pick scope and which Checklist-tab items the gate enforces'
      : 'Open the dialog to pick scope and screener filter criteria';
  }
  // Inline name + scope inputs are now redundant — the modal collects
  // them for both rule types. Keep them in the DOM for back-compat with
  // anything that reads their values, but hide them visually.
  if (els.ruleName) els.ruleName.style.display = 'none';
  if (els.ruleScopeType) els.ruleScopeType.style.display = 'none';
  if (els.ruleScopeValue) els.ruleScopeValue.style.display = 'none';
}
if (els.ruleType) els.ruleType.addEventListener('change', syncRuleTypeUI);
syncRuleTypeUI();

wireCollapse(els.setupsToggle, els.setupsBody, 'collapse_setups');

// Persist every Setups toolbar value through uiPrefs so a refresh
// doesn't reset the panel. Hydrates from the server-rendered cache
// on init, then writes back on `change` (commit, not per-keystroke,
// so the spinner / typing flow doesn't spam POSTs). Empty input →
// null, which uiPrefs.get will then ignore on next load and leave
// the HTML default in place.
function wirePersistedSetupsInput(el, key) {
  if (!el) return;
  const saved = uiPrefs.get(key, undefined);
  if (saved !== undefined && saved !== null && saved !== '') {
    el.value = String(saved);
  }
  el.addEventListener('change', () => {
    const raw = el.value;
    uiPrefs.set(key, raw === '' ? null : Number(raw));
  });
}
wirePersistedSetupsInput(els.setupsMinScore,     'setups_min_score');
wirePersistedSetupsInput(els.setupsMinPrice,     'setups_min_price');
wirePersistedSetupsInput(els.setupsMaxPrice,     'setups_max_price');
wirePersistedSetupsInput(els.setupsMinDollarVol, 'setups_min_dollar_vol');
wirePersistedSetupsInput(els.setupsBaseMin,      'setups_base_min');
wirePersistedSetupsInput(els.setupsIgnitionMin,  'setups_ignition_min');
wirePersistedSetupsInput(els.setupsEarlinessMin, 'setups_earliness_min');
wirePersistedSetupsInput(els.setupsLimit,        'setups_limit');


// --- options recommender (composite-score) -------------------------------
// Type a ticker (and optional DTE range), get a weighted-composite-score
// recommendation: 5 layers × weights → 0-100 → verdict + contract + prose.

const _OPTIONS_VERDICT_GLYPH = { BUY: '🟢', WATCH: '🟡', PASS: '🔴' };
const _OPTIONS_DIR_GLYPH     = { call: '📈', put: '📉' };
const _LAYER_LABELS = {
  price:         { label: 'Price Trajectory', desc: 'RSI · MACD · EMA stack · volume spike' },
  catalyst:      { label: 'Catalyst Events',  desc: 'earnings timing · analyst actions · news' },
  institutional: { label: 'Institutional',    desc: 'insider Form 4 · analyst sentiment' },
  fundamentals:  { label: 'Fundamentals',     desc: 'revenue growth · P/E reasonableness' },
  sector:        { label: 'Sector Trend',     desc: 'sector ETF 5d vs SPY 5d' },
};

function compositeColorClass(score) {
  if (score == null) return 'composite-neutral';
  if (score >= 75) return 'composite-strong-bull';
  if (score >= 65) return 'composite-bull';
  if (score >= 50) return 'composite-mild-bull';
  if (score > 35)  return 'composite-mild-bear';
  if (score > 25)  return 'composite-bear';
  return 'composite-strong-bear';
}

function renderCompositeBar(score, verdict) {
  if (score == null) return '';
  const pct = Math.max(0, Math.min(100, score));
  const cls = compositeColorClass(score);
  return `
    <div class="composite-bar-wrap">
      <div class="composite-bar ${cls}">
        <div class="composite-fill" style="width:${pct}%"></div>
        <div class="composite-thresh thresh-put"  style="left:35%" title="≤ 35 → BUY PUT"></div>
        <div class="composite-thresh thresh-call" style="left:65%" title="≥ 65 → BUY CALL"></div>
        <div class="composite-marker" style="left:${pct}%"></div>
      </div>
      <div class="composite-bar-labels muted">
        <span>0</span><span>35 (put)</span><span>50</span><span>65 (call)</span><span>100</span>
      </div>
    </div>`;
}

function renderLayerBreakdown(layers) {
  if (!layers || typeof layers !== 'object') return '';
  const rows = Object.entries(_LAYER_LABELS).map(([key, meta]) => {
    const layer = layers[key];
    if (!layer) return '';
    const score = Number(layer.score);
    const weight = Math.round((layer.weight ?? 0) * 100);
    const pct = Math.max(0, Math.min(100, score));
    const cls = compositeColorClass(score);
    const partial = layer.partial ? ' <span class="layer-partial-badge" title="Some sub-signals require paid data feeds we don\'t have access to (dark pool prints, unusual options flow, 13F).">partial data</span>' : '';
    const subs = layer.sub_scores
      ? Object.entries(layer.sub_scores).map(([k, v]) => `${k.replace(/_/g, ' ')} ${Math.round(v)}`).join(' · ')
      : '';
    return `
      <div class="layer-row">
        <div class="layer-row-head">
          <span class="layer-name"><b>${escapeHtml(meta.label)}</b> ${partial}<br><span class="muted">${escapeHtml(meta.desc)}</span></span>
          <span class="layer-score"><b>${Math.round(score)}</b><span class="muted"> / 100 · ${weight}%</span></span>
        </div>
        <div class="layer-bar ${cls}"><div class="layer-fill" style="width:${pct}%"></div></div>
        <div class="layer-subs muted">${escapeHtml(subs)}</div>
      </div>`;
  }).join('');
  return `<div class="layer-breakdown">${rows}</div>`;
}

function renderOptionsResult(rec) {
  if (!els.optionsResult) return;
  if (els.optionsClearBtn) els.optionsClearBtn.disabled = false;
  els.optionsResult.classList.remove('hidden');
  if (!rec || rec.error) {
    els.optionsResult.innerHTML = `<p class="muted">${escapeHtml((rec && rec.error) || 'Analysis failed.')}</p>`;
    return;
  }

  const verdict = rec.verdict || 'PASS';
  const verdictGlyph = _OPTIONS_VERDICT_GLYPH[verdict] || '⚪';
  const dirGlyph = _OPTIONS_DIR_GLYPH[rec.direction] || '·';
  const conviction = rec.conviction || 'none';
  const score = rec.composite_score;

  const header = `
    <div class="options-result-header verdict-${verdict.toLowerCase()}">
      <span class="options-verdict">${verdictGlyph} <b>${verdict}</b></span>
      ${rec.direction ? `<span class="options-direction">${dirGlyph} <b>${rec.direction.toUpperCase()}</b></span>` : ''}
      <span class="options-ticker-name"><b>${escapeHtml(rec.ticker)}</b></span>
      <span class="muted">· composite <b>${score != null ? Math.round(score) : '—'}</b>/100</span>
      ${conviction !== 'none' ? `<span class="muted">· ${escapeHtml(conviction)} conviction</span>` : ''}
      ${rec.post_earnings_override ? '<span class="badge-override" title="Expiry shifted to 7-10 days after the next earnings date to avoid IV crush.">post-earnings expiry</span>' : ''}
    </div>`;

  const compositeBar = renderCompositeBar(score, verdict);

  const prose = rec.prose_rationale
    ? `<div class="options-prose">${escapeHtml(rec.prose_rationale)}</div>`
    : '';

  let contractCard = '';
  if (rec.contract) {
    const c = rec.contract;
    contractCard = `
      <div class="options-contract-card">
        <div class="options-contract-line">
          <span class="muted">Suggested contract:</span>
          <span><b>${escapeHtml(c.contract_symbol || '')}</b></span>
          <button type="button" class="scan-buy-btn" data-action="buy" data-buy="${_jsonAttr({
            asset_type: 'option', ticker: rec.ticker, option_type: rec.direction,
            strike: c.strike, expiration: c.expiration, price: c.mid,
            source_label: 'options-analyze',
          })}" title="Buy this contract into the paper portfolio at mid $${fmtNum(c.mid, 2)}">Buy…</button>
        </div>
        <div class="options-contract-grid">
          <div><span class="muted">Strike</span><span>$${fmtNum(c.strike, 2)}</span></div>
          <div><span class="muted">Expiration</span><span>${escapeHtml(c.expiration || '')}</span></div>
          <div><span class="muted">DTE</span><span>${c.dte ?? '—'}d</span></div>
          <div><span class="muted">Delta</span><span>${c.delta != null ? (c.delta >= 0 ? '+' : '') + fmtNum(c.delta, 3) : '—'}</span></div>
          <div><span class="muted">Mid</span><span>$${fmtNum(c.mid, 2)}</span></div>
          <div><span class="muted">IV</span><span>${c.iv != null ? fmtNum(c.iv * 100, 1) + '%' : '—'}</span></div>
          <div><span class="muted">OI</span><span>${c.open_interest != null ? Math.round(c.open_interest).toLocaleString() : '—'}</span></div>
        </div>
        ${rec.earnings_spans_expiration ? '<div class="options-warn">⚠ Contract spans the next earnings date — IV crush risk after the announcement; consider closing before.</div>' : ''}
      </div>`;
  } else if (rec.reason) {
    contractCard = `<div class="options-reason muted">${escapeHtml(rec.reason)}</div>`;
  }

  const layerBreakdown = renderLayerBreakdown(rec.layers);

  const ivc = rec.iv_context || {};
  const ivLine = ivc.regime && ivc.regime !== 'unknown'
    ? `<div class="options-iv-context muted">
         IV regime: <b>${escapeHtml(ivc.regime)}</b>
         · ATM IV ${ivc.atm_iv != null ? fmtNum(ivc.atm_iv * 100, 1) + '%' : '—'}
         · 20d realized ${ivc.realized_vol_20d != null ? fmtNum(ivc.realized_vol_20d * 100, 1) + '%' : '—'}
         · ratio ${ivc.ratio != null ? fmtNum(ivc.ratio, 2) : '—'}
       </div>`
    : '';

  const earningsLine = rec.earnings_date
    ? `<div class="options-earnings muted">Next earnings: <b>${escapeHtml(rec.earnings_date)}</b>${rec.post_earnings_override ? ' (expiry adjusted)' : ''}</div>`
    : '';

  const reasons = Array.isArray(rec.reasons) && rec.reasons.length
    ? `<details class="options-reasons">
         <summary class="muted">Signal-level reasons (${rec.reasons.length})</summary>
         <ul>${rec.reasons.map(r => `<li>${escapeHtml(r)}</li>`).join('')}</ul>
       </details>`
    : '';

  const partialNote = rec.partial_data_note
    ? `<div class="options-partial-note muted"><i>${escapeHtml(rec.partial_data_note)}</i></div>`
    : '';

  const disclaimer = rec.disclaimer
    ? `<div class="options-disclaimer-inline muted"><i>${escapeHtml(rec.disclaimer)}</i></div>`
    : '';

  els.optionsResult.innerHTML =
    header + compositeBar + prose + contractCard + layerBreakdown + ivLine + earningsLine + reasons + partialNote + disclaimer;
}

// Pinned recs index keyed by `${ticker}|${as_of}` so the row renderer
// can decorate pinned entries with the filled button + note input. Also
// stores the pin id, needed for PATCH/DELETE. Rebuilt on every poll of
// /api/options/pinned.
const _pinnedIndex = new Map();

// Currently-selected view ("all" | "pinned") for the history panel.
// Driven by the radio buttons; persisted to localStorage so it survives
// reloads.
const _OH_VIEW_KEY = 'options_history_view';
let _ohView = uiPrefs.get(_OH_VIEW_KEY, 'all');

function _ohPinKey(ticker, as_of) {
  return `${(ticker || '').toUpperCase()}|${as_of || ''}`;
}

function _renderOptionsHistoryRow(r, opts) {
  opts = opts || {};
  const verdict = r.verdict || 'PASS';
  const glyph = _OPTIONS_VERDICT_GLYPH[verdict] || '⚪';
  const dir = (r.direction || '').toUpperCase();
  const dirGlyph = _OPTIONS_DIR_GLYPH[r.direction] || '·';
  const strikeStr = r.strike != null ? `$${fmtNum(r.strike, 2)}` : '';
  const midStr = r.mid_price != null ? `mid $${fmtNum(r.mid_price, 2)}` : '';
  const compositeStr = r.composite_score != null
    ? `composite ${Math.round(r.composite_score)}` : '';
  const ticker = r.ticker || '';
  const as_of = r.as_of || '';
  const pinKey = _ohPinKey(ticker, as_of);
  const pin = _pinnedIndex.get(pinKey);
  const isPinned = !!pin;
  // Always include the date alongside the rec — when viewing pinned-only
  // (which spans dates), the date is the main thing telling rows apart.
  const dateStr = as_of ? `<span class="muted">${escapeHtml(as_of)}</span>` : '';
  const pinBtn = `<button type="button" class="pin-btn ${isPinned ? 'pinned' : ''}" data-action="pin" data-ticker="${escapeHtml(ticker)}" data-as-of="${escapeHtml(as_of)}" data-pin-id="${pin ? pin.id : ''}" title="${isPinned ? 'Unpin this recommendation' : 'Pin so it stays accessible across days'}">📌${isPinned ? ' Pinned' : ' Pin'}</button>`;
  const buyBtn = (r.strike != null && r.mid_price != null)
    ? `<button type="button" class="scan-buy-btn" data-action="buy" data-buy="${_jsonAttr({
        asset_type: 'option', ticker, option_type: r.direction,
        strike: r.strike, expiration: r.expiration, price: r.mid_price,
        source_label: 'options-history',
      })}" title="Buy this contract into the paper portfolio at mid $${fmtNum(r.mid_price, 2)}">Buy…</button>`
    : '';
  const pinnedMeta = isPinned && pin && pin.pinned_at
    ? `<span class="pinned-meta">📌 pinned ${escapeHtml(pin.pinned_at.slice(0, 16).replace('T', ' '))}</span>`
    : '';
  const noteInput = isPinned
    ? `<input type="text" class="pin-note" data-action="note" data-pin-id="${pin.id}" placeholder="Add a note…" value="${escapeHtml(pin.note || '')}" />`
    : '';
  return `
    <div class="options-history-row verdict-${verdict.toLowerCase()}" data-ticker="${escapeHtml(ticker)}" data-as-of="${escapeHtml(as_of)}">
      <span class="options-history-verdict">${glyph} <b>${verdict}</b></span>
      <span class="options-history-dir">${dirGlyph} ${dir}</span>
      <span class="options-history-ticker"><b>${escapeHtml(ticker)}</b></span>
      ${dateStr}
      <span class="muted">${escapeHtml(r.expiration || '')} ${strikeStr}</span>
      <span class="muted">${midStr}</span>
      <span class="muted">${compositeStr}</span>
      ${buyBtn}
      ${pinBtn}
      ${pinnedMeta}
      ${noteInput}
    </div>`;
}

function renderOptionsHistory(items, opts) {
  if (!els.optionsHistoryList) return;
  items = items || [];
  opts = opts || {};
  const view = opts.view || _ohView;
  const dateLabel = opts.dateLabel || (items.length ? items[0].as_of : '?');
  if (els.optionsHistoryStatus) {
    els.optionsHistoryStatus.textContent = items.length
      ? (view === 'pinned'
          ? `(${items.length} pinned)`
          : `(${items.length} for ${dateLabel})`)
      : (view === 'pinned'
          ? '(no pinned recs yet — click 📌 on any row to keep it here)'
          : '(none yet — run a scan or analyze a ticker)');
  }
  els.optionsHistoryList.innerHTML = items.map((r) => _renderOptionsHistoryRow(r)).join('');
}

function _readDteRange() {
  const min = parseInt((els.optionsDteMin && els.optionsDteMin.value) || '15', 10);
  const max = parseInt((els.optionsDteMax && els.optionsDteMax.value) || '60', 10);
  if (!Number.isFinite(min) || min < 1) return [15, 60];
  if (!Number.isFinite(max) || max <= min) return [min, min + 1];
  return [min, max];
}

async function runOptionsLookup() {
  if (!els.optionsLookupBtn || !els.optionsTicker) return;
  const ticker = (els.optionsTicker.value || '').trim().toUpperCase();
  if (!ticker) {
    if (els.optionsStatus) els.optionsStatus.textContent = 'Enter a ticker first.';
    return;
  }
  const [dteMin, dteMax] = _readDteRange();
  const prevTxt = els.optionsLookupBtn.textContent;
  els.optionsLookupBtn.disabled = true;
  els.optionsLookupBtn.textContent = 'Analyzing…';
  if (els.optionsStatus) els.optionsStatus.textContent = '';
  try {
    const url = `/api/options/lookup?ticker=${encodeURIComponent(ticker)}&dte_min=${dteMin}&dte_max=${dteMax}`;
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      renderOptionsResult({ error: data.error || ('HTTP ' + res.status), ticker });
      return;
    }
    renderOptionsResult(data);
    loadOptionsHistory();
  } catch (err) {
    renderOptionsResult({ error: (err && err.message) || 'network error', ticker });
  } finally {
    els.optionsLookupBtn.disabled = false;
    els.optionsLookupBtn.textContent = prevTxt;
  }
}

function clearOptionsResult() {
  if (els.optionsResult) {
    els.optionsResult.classList.add('hidden');
    els.optionsResult.innerHTML = '';
  }
  if (els.optionsTicker) els.optionsTicker.value = '';
  if (els.optionsStatus) els.optionsStatus.textContent = '';
  if (els.optionsClearBtn) els.optionsClearBtn.disabled = true;
}

function resetDteRange() {
  if (els.optionsDteMin) els.optionsDteMin.value = '15';
  if (els.optionsDteMax) els.optionsDteMax.value = '60';
}

async function _fetchPinned() {
  // Refreshes _pinnedIndex from the server. Always called before
  // rendering so pin button state + note values stay in sync.
  try {
    const res = await fetch('/api/options/pinned', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    _pinnedIndex.clear();
    for (const pin of data.pinned || []) {
      // Each pin's full snapshot is also a complete rec dict — index
      // by (ticker, as_of) so we can decorate matching rows in the
      // by-date view AND list them in the pinned-only view.
      _pinnedIndex.set(_ohPinKey(pin.ticker, pin.as_of), pin);
    }
  } catch (_) { /* silent */ }
}

async function _fetchDates() {
  try {
    const res = await fetch('/api/options/recommendation_dates', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return data.dates || [];
  } catch (_) { return []; }
}

function _populateDatePicker(dates, selectedDate) {
  if (!els.optionsHistoryDate) return;
  const prev = selectedDate || els.optionsHistoryDate.value;
  els.optionsHistoryDate.innerHTML = dates.map(
    (d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`
  ).join('') || `<option value="">(no dates)</option>`;
  // Restore selection if still present; else fall back to most recent.
  if (prev && dates.indexOf(prev) >= 0) {
    els.optionsHistoryDate.value = prev;
  } else if (dates.length) {
    els.optionsHistoryDate.value = dates[0];
  }
}

async function loadOptionsHistory(opts) {
  // Two-mode loader. View "all": pull recs for the selected date and
  // render with the pinned overlay. View "pinned": render directly
  // from _pinnedIndex (no date fetch — pins span dates).
  opts = opts || {};
  await _fetchPinned();   // always — so pin decorations stay fresh
  if (_ohView === 'pinned') {
    // List the frozen snapshots in pinned_at-desc order (server already
    // returns them that way). Show the date column so cross-date pins
    // are easy to tell apart.
    const items = Array.from(_pinnedIndex.values())
      .sort((a, b) => (b.pinned_at || '').localeCompare(a.pinned_at || ''))
      .map((pin) => ({ ...pin.snapshot, as_of: pin.as_of, ticker: pin.ticker }));
    renderOptionsHistory(items, { view: 'pinned' });
    return;
  }
  // View "all": refresh date list (cheap), pick a date, fetch its recs.
  const dates = await _fetchDates();
  _populateDatePicker(dates, opts.selectDate);
  const picked = (els.optionsHistoryDate && els.optionsHistoryDate.value) || '';
  if (!picked) {
    renderOptionsHistory([], { view: 'all', dateLabel: '?' });
    return;
  }
  try {
    const res = await fetch(`/api/options/recommendations?date=${encodeURIComponent(picked)}`,
                            { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    renderOptionsHistory(data.recommendations || [], { view: 'all', dateLabel: picked });
  } catch (_) { /* silent */ }
}

// --- Calculators panel -----------------------------------------------------
// First calculator: Reverse Stochastic Slow %K. Self-contained — reads its
// own inputs, calls /api/calc/stoch-reverse, renders both directions
// (price to reach oversold AND price to reach overbought) every run.
(function () {
  const tickerEl = document.getElementById('calc-stoch-ticker');
  const intervalEl = document.getElementById('calc-stoch-interval');
  const pathEl = document.getElementById('calc-stoch-path');
  const horizonEl = document.getElementById('calc-stoch-horizon');
  const asOfEl = document.getElementById('calc-stoch-asof');
  const runBtn = document.getElementById('calc-stoch-run');
  const clearBtn = document.getElementById('calc-stoch-clear');
  const statusEl = document.getElementById('calc-stoch-status');
  const resultEl = document.getElementById('calc-stoch-result');
  if (!runBtn || !tickerEl) return;

  const setStatus = (msg) => {
    statusEl.textContent = msg || '';
    statusEl.hidden = !msg;
  };
  const fmtPx = (v) => v == null ? '—'
    : '$' + Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtK = (v) => v == null ? '—' : Number(v).toFixed(1);

  // One row of a direction table — same shape as the actual-outcome
  // rows ("bar N · timestamp" + price + move + Slow %K) so targets and
  // outcomes line up 1:1. `cmp` is ≤ for the oversold table (price must
  // be at or below by that bar) and ≥ for the overbought table. Row
  // timestamps are projected future bar times (regular session,
  // holidays not skipped).
  function rowHtml(r, cmp) {
    const barLbl = `bar ${r.bars}` + (r.d ? ` · ${escapeHtml(r.d)}` : '');
    if (r.price == null) {
      const txt = r.note || (r.achievable ? 'any price' : 'not achievable');
      return `<tr class="${r.achievable ? '' : 'calc-na'}"><td>${barLbl}</td>` +
             `<td colspan="3" class="calc-note-cell">${escapeHtml(txt)}</td></tr>`;
    }
    const mv = r.pct_move == null ? '—'
      : (r.pct_move >= 0 ? '+' : '') + r.pct_move.toFixed(2) + '%';
    const mvCls = r.pct_move == null ? '' : (r.pct_move >= 0 ? 'calc-up' : 'calc-down');
    return `<tr><td>${barLbl}</td><td class="num">${cmp} ${fmtPx(r.price)}</td>` +
           `<td class="num ${mvCls}">${mv}</td>` +
           `<td class="num">${fmtK(r.slow_k)}</td></tr>`;
  }

  function dirTable(rows, title, cmp) {
    return `
      <div class="calc-dir">
        <div class="calc-dir-title">${title}</div>
        <table class="calc-table">
          <thead><tr><th title="Projected future bar (market time)">Bar</th>
            <th title="Level price must reach by that bar">Price</th>
            <th>Move</th><th>Slow %K</th></tr></thead>
          <tbody>${rows.map((r) => rowHtml(r, cmp)).join('')}</tbody>
        </table>
      </div>`;
  }

  // Backtest outcome — the next bars' real closes + Slow %K, and when
  // each threshold was actually reached. Rendered only when anchored.
  function actualHtml(d) {
    if (!d.anchored) return '';
    const a = d.actual;
    if (!a || !a.rows || !a.rows.length) {
      return '<p class="muted calc-note">No bars after the anchor yet — nothing to compare against.</p>';
    }
    const rows = a.rows.map((r, i) => {
      const mv = r.pct_move == null ? '—'
        : (r.pct_move >= 0 ? '+' : '') + r.pct_move.toFixed(2) + '%';
      const mvCls = r.pct_move == null ? '' : (r.pct_move >= 0 ? 'calc-up' : 'calc-down');
      return `<tr><td>bar ${i + 1} · ${escapeHtml(r.d || '')}</td>` +
             `<td class="num">${fmtPx(r.close)}</td>` +
             `<td class="num ${mvCls}">${mv}</td>` +
             `<td class="num">${fmtK(r.slow_k)}</td></tr>`;
    }).join('');
    const hits = [];
    if (a.hit_oversold_after != null) hits.push(`hit oversold after ${a.hit_oversold_after} bar${a.hit_oversold_after > 1 ? 's' : ''}`);
    if (a.hit_overbought_after != null) hits.push(`hit overbought after ${a.hit_overbought_after} bar${a.hit_overbought_after > 1 ? 's' : ''}`);
    const verdict = hits.length
      ? `<span class="calc-hit">${escapeHtml(hits.join(' · '))}</span>`
      : '<span class="muted">neither threshold reached in these bars</span>';
    return `
      <div class="calc-dir calc-actual">
        <div class="calc-dir-title">What actually happened ${verdict}</div>
        <table class="calc-table">
          <thead><tr><th>Bar</th><th>Close</th><th>Move</th><th>Slow %K</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function render(d) {
    const stateCls = d.state === 'overbought' ? 'ob'
      : d.state === 'oversold' ? 'os' : 'neutral';
    // When already inside a zone, the same solve gives the boundary to
    // STAY there — label the table honestly for that case.
    const osTitle = (d.state === 'oversold' ? 'To stay oversold' : 'To reach oversold')
      + ` (Slow %K ≤ ${d.params.oversold})`;
    const obTitle = (d.state === 'overbought' ? 'To stay overbought' : 'To reach overbought')
      + ` (Slow %K ≥ ${d.params.overbought})`;
    const backtestChip = d.anchored
      ? `<span class="calc-backtest-chip" title="Computed using only bars at or before this moment">backtest @ ${escapeHtml(d.anchor || '')}</span>`
      : '';
    resultEl.innerHTML = `
      <div class="calc-result-head">
        <strong>${escapeHtml(d.ticker)}</strong>
        ${backtestChip}
        <span class="muted">· ${escapeHtml(d.interval_label)} bars · ${escapeHtml(d.source || '')}
          · ${d.bar_count} bars · as of ${escapeHtml(d.as_of || '')}</span>
      </div>
      <div class="calc-stats">
        <span>Price <b>${fmtPx(d.price)}</b></span>
        <span title="Fast %K — 100 × (close − lowest low) / (highest high − lowest low) over the %K window">Fast %K <b>${fmtK(d.fast_k)}</b></span>
        <span title="Slow %K — SMA(smoothing) of Fast %K; the line the thresholds apply to">Slow %K <b>${fmtK(d.slow_k)}</b></span>
        <span title="%D — SMA(smoothing) of Slow %K">%D <b>${fmtK(d.percent_d)}</b></span>
        <span class="calc-state ${stateCls}">${escapeHtml(d.state.toUpperCase())}</span>
      </div>
      <div class="calc-dirs">
        ${dirTable(d.to_oversold, osTitle, '≤')}
        ${dirTable(d.to_overbought, obTitle, '≥')}
        ${actualHtml(d)}
      </div>
      <p class="muted calc-note">
        ${d.path === 'drift'
          ? 'Assumes price drifts in a straight line from the current price to the level across the stated number of bars'
          : 'Assumes price gaps to the level and holds it for the stated number of bars'}
        (each bar open = high = low = close). %K ${d.params.k_len},
        smoothing ${d.params.smooth}.
      </p>`;
    resultEl.hidden = false;
  }

  async function runCalc() {
    const t = (tickerEl.value || '').trim().toUpperCase();
    if (!t) { setStatus('Enter a ticker symbol first.'); return; }
    runBtn.disabled = true;
    setStatus('Calculating…');
    try {
      const qs = new URLSearchParams({
        ticker: t,
        interval: intervalEl.value,
        k_len: document.getElementById('calc-stoch-klen').value || '14',
        smooth: document.getElementById('calc-stoch-smooth').value || '3',
        overbought: document.getElementById('calc-stoch-ob').value || '80',
        oversold: document.getElementById('calc-stoch-os').value || '20',
      });
      if (pathEl) qs.set('path', pathEl.value);
      if (horizonEl && horizonEl.value) qs.set('horizon', horizonEl.value);
      if (asOfEl && asOfEl.value) qs.set('as_of', asOfEl.value);
      const res = await fetch('/api/calc/stoch-reverse?' + qs.toString());
      const data = await res.json();
      if (!res.ok || data.error) {
        setStatus(data.error || ('HTTP ' + res.status));
        resultEl.hidden = true;
        return;
      }
      setStatus('');
      render(data);
      clearBtn.disabled = false;
    } catch (err) {
      setStatus('Failed: ' + (err.message || 'network error'));
      resultEl.hidden = true;
    } finally {
      runBtn.disabled = false;
    }
  }

  runBtn.addEventListener('click', runCalc);
  tickerEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') runCalc(); });
  clearBtn.addEventListener('click', () => {
    tickerEl.value = '';
    if (asOfEl) asOfEl.value = '';
    resultEl.hidden = true;
    resultEl.innerHTML = '';
    setStatus('');
    clearBtn.disabled = true;
  });
})();

// --- entry checklist -------------------------------------------------------
// A pre-trade gate, not a document: Step 1 must be fully ticked before the
// status bar clears. The side switch rewrites every mirrored line from its
// data-put / data-call pair rather than duplicating the DOM, so the two
// variants can never drift apart.
//
// State goes through uiPrefs (localStorage + /api/ui-prefs), so a half-filled
// checklist survives a reload and follows the user between devices — the
// point of having this in the app rather than in a standalone page.
(() => {
  const panel = document.querySelector('[data-tool="checklist"]');
  if (!panel) return;
  const PREF = 'entry_checklist';
  const boxes = Array.from(panel.querySelectorAll('input[type="checkbox"]'));
  const gate = Array.from(panel.querySelectorAll('.ck-gate input[type="checkbox"]'));
  const fields = ['ck-entry', 'ck-stop', 'ck-target'].map((id) => document.getElementById(id));
  const [fEntry, fStop, fTarget] = fields;
  const elVerdict = document.getElementById('ck-verdict');
  let side = 'put';

  const SIDE_NOTE = {
    put: 'Betting the underlying goes down. Every check below is set for the short side.',
    call: 'Betting the underlying goes up. Every check below is mirrored for the long side.',
  };
  const WORKED = {
    put: 'Worked example — 17 Sep: entry 715.85, stop 717.00, target 710.60 → risk 1.15, reward 5.25, 4.6 : 1. The numbers were fine; Step 1 is what failed.',
    call: 'Worked example — 15 Sep: entry 705.54, stop 703.90, target 709.16 (prior close) → risk 1.64, reward 3.62, 2.2 : 1.',
  };

  function applySide() {
    panel.setAttribute('data-side', side);
    const isPut = side === 'put';
    for (const [id, on] of [['ck-side-put', isPut], ['ck-side-call', !isPut]]) {
      const b = document.getElementById(id);
      if (b) { b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
    }
    document.getElementById('ck-side-note').textContent = SIDE_NOTE[side];
    document.getElementById('ck-worked').textContent = WORKED[side];
    // Only elements that actually differ carry both attributes; the rest
    // (event risk, sizing, expiry) read the same either way.
    panel.querySelectorAll('[data-put]').forEach((el) => {
      const txt = isPut ? el.dataset.put : el.dataset.call;
      if (txt) el.textContent = txt;
    });
    fStop.placeholder = isPut ? '717.00' : '703.90';
    fTarget.placeholder = isPut ? '710.60' : '709.16';
    calc();
  }

  const num = (el) => {
    const v = parseFloat(String(el.value).replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(v) ? v : null;
  };

  function calc() {
    const e = num(fEntry), s = num(fStop), t = num(fTarget);
    const isPut = side === 'put';
    const setRO = (id, v) => { document.getElementById(id).textContent = v; };
    setRO('ck-risk', '—'); setRO('ck-reward', '—'); setRO('ck-rr', '—');
    elVerdict.className = 'ck-verdict muted';

    const say = (msg, cls) => {
      elVerdict.textContent = msg;
      elVerdict.className = 'ck-verdict' + (cls ? ' ' + cls : ' muted');
    };
    const PROMPT = 'Enter all three prices to check the trade is worth taking.';
    if (e === null || (s === null && t === null)) return say(PROMPT);

    // Catch a stop or target on the wrong side of entry before doing any
    // arithmetic — that mistake is easy to make in a hurry and silently
    // produces a flattering ratio.
    if (s !== null) {
      if (isPut ? s <= e : s >= e) {
        return say(isPut
          ? 'Stop must sit ABOVE your entry on a put — that is where the idea is wrong.'
          : 'Stop must sit BELOW your entry on a call — that is where the idea is wrong.', 'bad');
      }
      setRO('ck-risk', Math.abs(e - s).toFixed(2));
    }
    if (t !== null) {
      if (isPut ? t >= e : t <= e) {
        return say(isPut
          ? 'Target must sit BELOW your entry on a put.'
          : 'Target must sit ABOVE your entry on a call.', 'bad');
      }
      setRO('ck-reward', Math.abs(t - e).toFixed(2));
    }
    if (s === null || t === null) return say(PROMPT);

    const risk = Math.abs(e - s), reward = Math.abs(t - e);
    if (risk < 0.005) return say('Stop is on top of your entry — give the trade room to breathe.', 'bad');
    setRO('ck-rr', (reward / risk).toFixed(2) + ' : 1');
    const rp = (risk / e * 100).toFixed(2), wp = (reward / e * 100).toFixed(2);
    const rr = reward / risk;
    if (rr >= 1.5) say(`Worth taking — risking ${rp}% to make ${wp}%.`, 'ok');
    else if (rr >= 1) say(`Thin. Risking ${rp}% to make ${wp}% — move the target or tighten the stop.`, 'mid');
    else say(`Skip it. You are risking more (${rp}%) than you stand to make (${wp}%).`, 'bad');
  }

  function status() {
    const gateDone = gate.filter((b) => b.checked).length;
    const allDone = boxes.filter((b) => b.checked).length;
    const title = document.getElementById('ck-status-title');
    const sub = document.getElementById('ck-status-sub');
    document.getElementById('ck-track-fill').style.width =
      (allDone / boxes.length * 100) + '%';
    title.className = 'ck-status-t';
    if (gateDone < gate.length) {
      title.textContent = 'Step 1 incomplete — do not enter';
      sub.textContent = `${gateDone} of ${gate.length} context checks confirmed`;
    } else if (allDone < boxes.length) {
      title.textContent = 'Context clear — keep going';
      title.classList.add('going');
      sub.textContent = `${allDone} of ${boxes.length} checks confirmed · ${boxes.length - allDone} left`;
    } else {
      title.textContent = 'All checks confirmed';
      title.classList.add('done');
      sub.textContent = 'Place the entry and the stop together.';
    }
  }

  function save() {
    const checks = {};
    boxes.forEach((b) => { if (b.checked) checks[b.id] = true; });
    uiPrefs.set(PREF, {
      side,
      checks,
      plan: { entry: fEntry.value, stop: fStop.value, target: fTarget.value },
    });
  }

  boxes.forEach((b) => b.addEventListener('change', () => { status(); save(); }));
  fields.forEach((f) => f.addEventListener('input', () => { calc(); save(); }));
  document.getElementById('ck-side-put').addEventListener('click', () => { side = 'put'; applySide(); save(); });
  document.getElementById('ck-side-call').addEventListener('click', () => { side = 'call'; applySide(); save(); });
  document.getElementById('ck-reset').addEventListener('click', () => {
    boxes.forEach((b) => { b.checked = false; });
    fields.forEach((f) => { f.value = ''; });
    status(); calc(); save();
    panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  const saved = uiPrefs.get(PREF, null) || {};
  if (saved.side === 'call') side = 'call';
  if (saved.checks) boxes.forEach((b) => { if (saved.checks[b.id]) b.checked = true; });
  if (saved.plan) {
    fEntry.value = saved.plan.entry || '';
    fStop.value = saved.plan.stop || '';
    fTarget.value = saved.plan.target || '';
  }
  applySide();
  status();
})();

// --- workspace + sub-tab navigation ---------------------------------------
// Two levels: a workspace (Stocks | Options) and, within it, a tool sub-tab.
// The Stocks tools all live in the #tab-stock panel and are shown one at a
// time via its data-active-tool attribute (CSS-driven visibility of the
// [data-tool] sections); the Reports and the Options screener are their own
// panels. No DOM is moved and every tool's interactive elements keep their
// original ids, so all handlers — including alert / momentum / picks config
// and the endpoints they call — are untouched.
const WS = {
  stocks:    { btn: 'tab-btn-stock',     strip: 'subtabs-stocks',
               subs: ['screener', 'watchlist', 'momentum', 'setups', 'alerts',
                      'calculators', 'checklist', 'fundamentals'] },
  options:   { btn: 'tab-btn-options',   strip: 'subtabs-options',
               subs: ['screener'] },
  // No sub-tab strip — a single view, so `strip` resolves to
  // document.getElementById(undefined) === null everywhere it's read,
  // which every call site already guards with `if (strip)`.
  portfolio: { btn: 'tab-btn-portfolio', strip: null, subs: ['overview'] },
};
const _ALL_PANELS = ['tab-stock', 'tab-options', 'tab-portfolio'];
const _lastSub = { stocks: 'screener', options: 'screener', portfolio: 'overview' };
let _route = { ws: 'stocks', sub: 'screener' };

// Which top-level panel a (workspace, sub-tab) route shows. When it resolves
// to #tab-stock, `sub` also picks which [data-tool] section is visible.
function _panelFor(ws, sub) {
  if (ws === 'stocks')  return 'tab-stock';
  if (ws === 'options') return 'tab-options';
  return 'tab-portfolio';
}

function goTo(ws, sub, persist = true) {
  if (!WS[ws]) ws = 'stocks';
  if (!WS[ws].subs.includes(sub)) sub = WS[ws].subs[0];
  _route = { ws, sub };
  _lastSub[ws] = sub;

  // Workspace buttons + which sub-tab strip is shown.
  for (const w of Object.keys(WS)) {
    const b = document.getElementById(WS[w].btn);
    if (b) { b.classList.toggle('active', w === ws); b.setAttribute('aria-selected', w === ws); }
    const strip = document.getElementById(WS[w].strip);
    if (strip) strip.hidden = w !== ws;
  }
  // Sub-tab buttons within the active strip.
  const strip = document.getElementById(WS[ws].strip);
  if (strip) strip.querySelectorAll('.subtab').forEach((b) => {
    const on = b.dataset.sub === sub;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on);
  });
  // Panels.
  const panelId = _panelFor(ws, sub);
  for (const p of _ALL_PANELS) {
    const el = document.getElementById(p);
    if (el) el.classList.toggle('hidden', p !== panelId);
  }
  // Which tool shows inside the stock panel.
  const stock = document.getElementById('tab-stock');
  if (stock && panelId === 'tab-stock') stock.setAttribute('data-active-tool', sub);

  // "Warm cache" belongs to the stock screener only. "Run screen" now
  // lives at the bottom of the filter rail (#rail-run-btn), so the
  // top-bar Run button is kept only as the wired click target and stays
  // hidden.
  const isScreener = ws === 'stocks' && sub === 'screener';
  const runBtn  = document.getElementById('run-btn');
  const warmBtn = document.getElementById('warm-btn');
  if (runBtn)  runBtn.classList.add('hidden');
  if (warmBtn) warmBtn.classList.toggle('hidden', !isScreener);

  if (persist) {
    uiPrefs.set('app_route', ws + '/' + sub);
    if (history && history.replaceState) {
      const hash = '#' + ws + '/' + sub;
      if (location.hash !== hash) history.replaceState(null, '', hash);
    }
  }
  // Portfolio state changes from buys/sells made anywhere in the app, so
  // refresh every time the tab is opened rather than lazy-loading once.
  if (ws === 'portfolio' && typeof loadPortfolio === 'function') loadPortfolio();
}

function _initialRoute() {
  const parse = (s) => {
    const [w, sub] = String(s || '').replace(/^#/, '').split('/');
    if (WS[w] && WS[w].subs.includes(sub)) return { ws: w, sub };
    // Back-compat: an old single-name route/hash ("stock", "options") or a
    // pre-removal Report hash ("stock-report", "options-report") maps onto
    // the current model — the Report sub-tab is gone, so those two land on
    // that workspace's screener instead of a dead sub.
    const legacy = { stock: ['stocks', 'screener'], options: ['options', 'screener'],
                     'stock-report': ['stocks', 'screener'], 'options-report': ['options', 'screener'] };
    const m = legacy[String(s || '').replace(/^#/, '')];
    return m ? { ws: m[0], sub: m[1] } : null;
  };
  return parse(location.hash) || parse(uiPrefs.get('app_route', ''))
      || parse(uiPrefs.get('app_tab', '')) || { ws: 'stocks', sub: 'screener' };
}

// Workspace buttons return you to the tool you last had open in that space.
document.querySelectorAll('.workspaces .app-tab').forEach((b) => {
  b.addEventListener('click', () => {
    const ws = b.dataset.ws;
    goTo(ws, _lastSub[ws] || WS[ws].subs[0]);
  });
});
document.querySelectorAll('.subtabs').forEach((strip) => {
  const ws = strip.id === 'subtabs-options' ? 'options' : 'stocks';
  strip.querySelectorAll('.subtab').forEach((b) => {
    b.addEventListener('click', () => goTo(ws, b.dataset.sub));
  });
});

// Apply the initial route now that the app is fully wired.
{ const r = _initialRoute(); goTo(r.ws, r.sub, false); }

if (els.optionsLookupBtn)   els.optionsLookupBtn  .addEventListener('click', runOptionsLookup);
if (els.optionsClearBtn)    els.optionsClearBtn   .addEventListener('click', clearOptionsResult);
if (els.optionsResetDteBtn) els.optionsResetDteBtn.addEventListener('click', resetDteRange);
if (els.optionsTicker) {
  els.optionsTicker.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); runOptionsLookup(); }
  });
}
if (els.optionsDteMin) {
  els.optionsDteMin.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); runOptionsLookup(); }
  });
}
if (els.optionsDteMax) {
  els.optionsDteMax.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); runOptionsLookup(); }
  });
}
async function _togglePin(ticker, as_of, currentPinId) {
  if (currentPinId) {
    // Unpin
    try {
      await fetch(`/api/options/pinned/${currentPinId}`, { method: 'DELETE' });
    } catch (_) { /* silent */ }
  } else {
    // Pin (snapshot the rec server-side)
    try {
      await fetch('/api/options/pinned', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker, as_of }),
      });
    } catch (_) { /* silent */ }
  }
  await loadOptionsHistory();   // refresh both index + render
}

// Debounce note updates so we PATCH once after the user stops typing.
const _noteDebounces = new Map();
function _savePinNote(pinId, note) {
  clearTimeout(_noteDebounces.get(pinId));
  _noteDebounces.set(pinId, setTimeout(async () => {
    try {
      await fetch(`/api/options/pinned/${pinId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note }),
      });
      // Refresh the index so a subsequent re-render keeps the value.
      // No re-render needed — the input the user is typing in stays as-is.
      await _fetchPinned();
    } catch (_) { /* silent */ }
  }, 600));
}

if (els.optionsHistoryList) {
  els.optionsHistoryList.addEventListener('click', (ev) => {
    // Buy button — handle before the row-click → analyze path.
    const buyBtn = ev.target.closest('[data-action="buy"]');
    if (buyBtn) {
      ev.stopPropagation();
      try { openOptionBuyModal(JSON.parse(buyBtn.dataset.buy)); } catch (_) { /* ignore */ }
      return;
    }
    // Pin/unpin button — handle before the row-click → analyze path.
    const pinBtn = ev.target.closest('button[data-action="pin"]');
    if (pinBtn) {
      ev.stopPropagation();
      const id = pinBtn.dataset.pinId ? parseInt(pinBtn.dataset.pinId, 10) : null;
      _togglePin(pinBtn.dataset.ticker, pinBtn.dataset.asOf, id);
      return;
    }
    // Clicking the note input shouldn't trigger the row-level analyze.
    if (ev.target.closest('input.pin-note')) return;
    const row = ev.target.closest('.options-history-row');
    if (row && row.dataset.ticker && els.optionsTicker) {
      els.optionsTicker.value = row.dataset.ticker;
      runOptionsLookup();
    }
  });
  // Debounced note PATCH on input.
  els.optionsHistoryList.addEventListener('input', (ev) => {
    const inp = ev.target.closest('input.pin-note');
    if (!inp) return;
    const id = parseInt(inp.dataset.pinId, 10);
    if (Number.isFinite(id)) _savePinNote(id, inp.value);
  });
}

if (els.optionsHistoryDate) {
  els.optionsHistoryDate.addEventListener('change', () => loadOptionsHistory());
}
if (els.optionsHistoryRefresh) {
  els.optionsHistoryRefresh.addEventListener('click', () => loadOptionsHistory());
}
document.querySelectorAll('input[name="options-history-view"]').forEach((r) => {
  // Initialise from persisted state.
  if (r.value === _ohView) r.checked = true;
  r.addEventListener('change', () => {
    if (!r.checked) return;
    _ohView = r.value;
    uiPrefs.set(_OH_VIEW_KEY, _ohView);
    // Date picker is only relevant in "all" view.
    if (els.optionsHistoryDate) els.optionsHistoryDate.disabled = (_ohView === 'pinned');
    loadOptionsHistory();
  });
});
if (els.optionsHistoryDate) {
  els.optionsHistoryDate.disabled = (_ohView === 'pinned');
}

wireCollapse(els.optionsHistoryToggle, els.optionsHistoryBody, 'collapse_options_history');
loadOptionsHistory();

// --- options universe scanner (manual trigger) ---------------------------
function renderScanCard(rec) {
  const verdict = rec.verdict || 'PASS';
  const verdictGlyph = _OPTIONS_VERDICT_GLYPH[verdict] || '⚪';
  const dirGlyph = _OPTIONS_DIR_GLYPH[rec.direction] || '·';
  const score = rec.composite_score;
  const c = rec.contract || {};
  const contractLine = c.contract_symbol
    ? `<div class="scan-card-contract">
         ${escapeHtml(c.expiration || '')}
         <b>$${fmtNum(c.strike, 2)}</b>
         ${(rec.direction || '').toUpperCase()} ·
         Δ ${c.delta != null ? (c.delta >= 0 ? '+' : '') + fmtNum(c.delta, 2) : '—'} ·
         mid $${fmtNum(c.mid, 2)} ·
         OI ${c.open_interest != null ? Math.round(c.open_interest).toLocaleString() : '—'}
       </div>`
    : `<div class="scan-card-contract muted">${escapeHtml(rec.reason || '')}</div>`;
  const prose = rec.prose_rationale
    ? `<div class="scan-card-prose">${escapeHtml(rec.prose_rationale)}</div>`
    : '';
  const badges = [];
  if (rec.conviction && rec.conviction !== 'none')
    badges.push(`<span class="scan-badge">${escapeHtml(rec.conviction)} conv</span>`);
  if (rec.post_earnings_override)
    badges.push('<span class="scan-badge badge-override">post-earn expiry</span>');
  if (rec.earnings_spans_expiration)
    badges.push('<span class="scan-badge badge-warn">spans earnings</span>');
  const buyBtn = c.contract_symbol
    ? `<button type="button" class="scan-buy-btn" data-action="buy" data-buy="${_jsonAttr({
        asset_type: 'option', ticker: rec.ticker, option_type: rec.direction,
        strike: c.strike, expiration: c.expiration, price: c.mid,
        source_label: 'options-scan',
      })}" title="Buy this contract into the paper portfolio at mid $${fmtNum(c.mid, 2)}">Buy…</button>`
    : '';
  return `
    <div class="scan-card verdict-${verdict.toLowerCase()}" data-ticker="${escapeHtml(rec.ticker)}">
      <div class="scan-card-head">
        <span class="scan-verdict">${verdictGlyph} <b>${verdict}</b></span>
        <span class="scan-direction">${dirGlyph} <b>${(rec.direction || '').toUpperCase()}</b></span>
        <span class="scan-ticker"><b>${escapeHtml(rec.ticker)}</b></span>
        <span class="muted">· composite <b>${score != null ? Math.round(score) : '—'}</b>/100</span>
        ${badges.join(' ')}
        ${buyBtn}
      </div>
      ${contractLine}
      ${prose}
    </div>`;
}

function renderScanResults(result) {
  if (!els.optionsScanPanel || !els.optionsScanList) return;
  els.optionsScanPanel.classList.remove('hidden');
  const digest = (result && result.digest) || [];
  const all = (result && result.recommendations) || [];
  const passCount = all.length - digest.length;
  if (els.optionsScanSummary) {
    els.optionsScanSummary.textContent = digest.length
      ? `(${digest.length} BUY/WATCH-high of ${all.length} scanned — ${passCount} other results omitted)`
      : `(${all.length} scanned, none cleared BUY or high-conviction WATCH)`;
  }
  if (!digest.length) {
    if (all.length) {
      // Empty digest doesn't mean the scan found nothing — every
      // ticker that ran the full pipeline produced a composite. Show
      // the top 10 by |composite − 50| so the user sees what almost
      // crossed the BUY / high-WATCH thresholds. Helpful for tuning
      // (e.g. "everything clustered at 60-64 — gates may be too
      // strict") and for spotting setups that fell just short.
      const top = all.slice(0, 10);
      const banner = `<div class="muted scan-empty">
        No BUY or high-conviction WATCH today.
        Highest composites scanned (informational — not actionable signals):
      </div>`;
      els.optionsScanList.innerHTML = banner + top.map(renderScanCard).join('');
    } else {
      els.optionsScanList.innerHTML = `<div class="muted scan-empty">
        No setups stacked enough across the 5 layers — sit out, or relax the DTE window and re-scan.
      </div>`;
    }
    return;
  }
  els.optionsScanList.innerHTML = digest.map(renderScanCard).join('');
}

// The scan runs server-side in a background thread; the UI kicks it
// off then polls /api/options/scan/status every few seconds for
// progress and a final result. Top 200 can run ~40 min, so the page
// stays usable throughout (you can navigate away and come back; the
// poll picks up wherever the server is).

const SCAN_POLL_MS = 2500;
let _scanPollTimer = null;
let _scanRunPrevBtnTxt = null;

function _setScanRunning(running) {
  if (els.optionsScanBtn) els.optionsScanBtn.disabled = running;
  if (els.optionsScanTopN) els.optionsScanTopN.disabled = running;
  if (els.optionsLookupBtn) els.optionsLookupBtn.disabled = running;
  if (els.optionsScanCancelBtn) els.optionsScanCancelBtn.classList.toggle('hidden', !running);
}

function _renderScanProgress(state) {
  const { done = 0, total = 0, current_ticker, started_at, phase,
          rate_limited_count = 0 } = state || {};
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const elapsed = started_at ? Math.max(0, Date.now() / 1000 - started_at) : 0;
  const elapsedTxt = elapsed >= 60
    ? `${Math.floor(elapsed / 60)}m ${Math.floor(elapsed % 60)}s`
    : `${Math.floor(elapsed)}s`;
  let etaTxt = '';
  if (done > 0 && total > done && elapsed > 0) {
    const remainingSec = (elapsed / done) * (total - done);
    etaTxt = remainingSec >= 60
      ? ` · ~${Math.ceil(remainingSec / 60)}m remaining`
      : ` · ~${Math.ceil(remainingSec)}s remaining`;
  }
  const isPreflight = phase === 'preflight' || (!current_ticker && done === 0);
  let statusLine, listMsg;
  if (isPreflight) {
    statusLine = `Pre-scoring universe · elapsed ${elapsedTxt}`;
    listMsg = `Pre-scoring the liquid snapshot universe. The per-ticker pipeline starts once this finishes (usually a few seconds; can take longer if Yahoo is throttling). Page updates every ${SCAN_POLL_MS / 1000}s.`;
  } else {
    statusLine = `Scanning ${done}/${total} (${pct}%) · elapsed ${elapsedTxt}${etaTxt}`;
    const ticker = current_ticker ? ` <strong>${escapeHtml(current_ticker)}</strong>` : '';
    listMsg = `Running the 5-layer pipeline on${ticker}. Page updates every ${SCAN_POLL_MS / 1000}s.`;
  }
  // Show a prominent banner when Yahoo is throttling us — surfaces the
  // root cause when the scan would otherwise look mysteriously slow
  // (each rate-limited ticker either times out at 60s or fails fast,
  // both of which produce no useful recommendation).
  //
  // Two-tier surface: at low counts (1-4 tickers AND <10% of done),
  // show a quiet inline note instead of the loud banner — some
  // yfinance flakiness is normal on every scan and the alarmist
  // banner was misleading users on counts that didn't matter. The
  // loud banner only fires when the failure rate suggests the scan
  // is meaningfully degraded.
  if (rate_limited_count > 0) {
    const ratio = done > 0 ? (rate_limited_count / done) : 0;
    const survived = Math.max(0, done - rate_limited_count);
    const loud = rate_limited_count >= 5 && ratio >= 0.10;
    if (loud) {
      listMsg = `<div class="scan-ratelimit-banner"><strong>⚠️ Yahoo Finance is throttling us</strong> — ${rate_limited_count} of ${done} tickers (${Math.round(ratio * 100)}%) hit rate-limits. ${survived} succeeded so far. The scan will continue, but the failure rate suggests most subsequent tickers will also be skipped. Try again in 5-10 minutes, or run after market close when traffic is lower.</div>` + listMsg;
    } else {
      listMsg = `<div class="scan-ratelimit-note"><span class="muted">⏱ ${rate_limited_count} ticker${rate_limited_count === 1 ? '' : 's'} throttled (one retry each); ${survived} succeeded so far.</span></div>` + listMsg;
    }
  }
  if (els.optionsStatus) els.optionsStatus.innerHTML = statusLine;
  if (els.optionsScanList)
    els.optionsScanList.innerHTML = `<div class="muted scan-running">${listMsg}</div>`;
}

async function _pollScanStatus() {
  try {
    const res = await fetch('/api/options/scan/status');
    const state = await res.json().catch(() => ({}));
    if (state.running) {
      _renderScanProgress(state);
      _scanPollTimer = setTimeout(_pollScanStatus, SCAN_POLL_MS);
      return;
    }
    // Finished. Render whatever the server has — last_result if the
    // scan completed (or was cancelled mid-flight with partial recs),
    // last_error if it crashed, or an empty-state message otherwise.
    _setScanRunning(false);
    if (els.optionsScanBtn && _scanRunPrevBtnTxt != null) {
      els.optionsScanBtn.textContent = _scanRunPrevBtnTxt;
    }
    if (state.last_error) {
      if (els.optionsStatus) els.optionsStatus.textContent = state.last_error;
      if (els.optionsScanList)
        els.optionsScanList.innerHTML = `<div class="muted">Scan failed: ${escapeHtml(state.last_error)}</div>`;
      return;
    }
    if (state.last_result) {
      renderScanResults(state.last_result);
      if (els.optionsStatus) {
        const cancelled = state.cancelled ? ' (cancelled — partial results)' : '';
        els.optionsStatus.textContent = `Done · ${state.done}/${state.total} tickers${cancelled}`;
      }
      loadOptionsHistory();
    }
  } catch (err) {
    _setScanRunning(false);
    if (els.optionsScanBtn && _scanRunPrevBtnTxt != null) {
      els.optionsScanBtn.textContent = _scanRunPrevBtnTxt;
    }
    if (els.optionsStatus) els.optionsStatus.textContent = (err && err.message) || 'network error';
  }
}

async function runOptionsScan() {
  if (!els.optionsScanBtn) return;
  const topN = parseInt((els.optionsScanTopN && els.optionsScanTopN.value) || '25', 10);
  const [dteMin, dteMax] = _readDteRange();
  if (_scanRunPrevBtnTxt == null) _scanRunPrevBtnTxt = els.optionsScanBtn.textContent;
  _setScanRunning(true);
  els.optionsScanBtn.textContent = `Scanning ${topN}…`;
  if (els.optionsScanPanel) els.optionsScanPanel.classList.remove('hidden');
  if (els.optionsStatus) els.optionsStatus.textContent = 'Starting scan…';
  try {
    const res = await fetch('/api/options/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        top_n: topN, dte_min: dteMin, dte_max: dteMax,
        ..._readAdvancedFilters(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      _setScanRunning(false);
      els.optionsScanBtn.textContent = _scanRunPrevBtnTxt;
      if (els.optionsStatus) els.optionsStatus.textContent = data.error || ('HTTP ' + res.status);
      return;
    }
    if (data.started === false && !data.running) {
      // Server refused but state is also "not running". With the
      // zombie-thread recovery in start_scan, this should only happen
      // in genuinely unexpected cases — surface the response so it's
      // debuggable rather than silently retrying.
      _setScanRunning(false);
      els.optionsScanBtn.textContent = _scanRunPrevBtnTxt;
      if (els.optionsStatus) {
        els.optionsStatus.textContent = data.thread_alive
          ? 'Previous scan still finishing — try again in a few seconds.'
          : 'Scan did not start (server refused). Check the server log.';
      }
      return;
    }
    // started=true OR another scan was already in flight — either
    // way, poll for progress.
    if (_scanPollTimer) clearTimeout(_scanPollTimer);
    _pollScanStatus();
  } catch (err) {
    _setScanRunning(false);
    els.optionsScanBtn.textContent = _scanRunPrevBtnTxt;
    if (els.optionsStatus) els.optionsStatus.textContent = (err && err.message) || 'network error';
  }
}

async function cancelOptionsScan() {
  if (els.optionsScanCancelBtn) els.optionsScanCancelBtn.disabled = true;
  try {
    await fetch('/api/options/scan/cancel', { method: 'POST' });
    if (els.optionsStatus) els.optionsStatus.textContent = 'Cancelling…';
  } catch (_) { /* poll will surface the next state */ }
  finally {
    if (els.optionsScanCancelBtn) els.optionsScanCancelBtn.disabled = false;
  }
}

if (els.optionsScanBtn) els.optionsScanBtn.addEventListener('click', runOptionsScan);
if (els.optionsScanCancelBtn) els.optionsScanCancelBtn.addEventListener('click', cancelOptionsScan);

// On page load, ask the server if a scan is already running (e.g. the
// user kicked one off and reloaded). If so, jump straight to polling
// so progress picks up where they left it.
(async () => {
  try {
    const res = await fetch('/api/options/scan/status');
    const state = await res.json();
    if (state && state.running) {
      if (els.optionsScanPanel) els.optionsScanPanel.classList.remove('hidden');
      _setScanRunning(true);
      _scanRunPrevBtnTxt = els.optionsScanBtn ? els.optionsScanBtn.textContent : 'Scan universe';
      if (els.optionsScanBtn) els.optionsScanBtn.textContent = `Scanning ${state.top_n}…`;
      _pollScanStatus();
    }
  } catch (_) { /* idle — ignore */ }
})();
if (els.optionsScanList) {
  els.optionsScanList.addEventListener('click', (ev) => {
    const buyBtn = ev.target.closest('[data-action="buy"]');
    if (buyBtn) {
      ev.stopPropagation();
      try { openOptionBuyModal(JSON.parse(buyBtn.dataset.buy)); } catch (_) { /* ignore */ }
      return;
    }
    const card = ev.target.closest('.scan-card');
    if (card && card.dataset.ticker && els.optionsTicker) {
      els.optionsTicker.value = card.dataset.ticker;
      runOptionsLookup();
      // The result panel renders ABOVE the scan list and is tall (prose,
      // layer breakdown, IV context). Without this scroll the scan list
      // gets pushed below the fold and the user thinks the other cards
      // disappeared. Scroll the result into view so the click visibly
      // does something — the scan list stays mounted, just scroll back
      // down to see it.
      if (els.optionsResult) {
        // Wait a tick so the panel has rendered and has a height.
        setTimeout(() => els.optionsResult.scrollIntoView({
          behavior: 'smooth', block: 'start',
        }), 50);
      }
    }
  });
}
if (els.optionsResult) {
  els.optionsResult.addEventListener('click', (ev) => {
    const buyBtn = ev.target.closest('[data-action="buy"]');
    if (!buyBtn) return;
    try { openOptionBuyModal(JSON.parse(buyBtn.dataset.buy)); } catch (_) { /* ignore */ }
  });
}
wireCollapse(els.optionsScanToggle, els.optionsScanBody, 'collapse_options_scan');


// --- Advanced filters + pool preview --------------------------------------

function _readAdvancedFilters() {
  // Read current values from the Advanced filter dropdowns. Returns
  // an object suitable for spreading into the scan POST body.
  const out = {};
  if (els.optionsAdvPriceFloor && els.optionsAdvPriceFloor.value)
    out.price_floor = parseFloat(els.optionsAdvPriceFloor.value);
  if (els.optionsAdvVolFloor && els.optionsAdvVolFloor.value)
    out.volume_floor = parseFloat(els.optionsAdvVolFloor.value);
  if (els.optionsAdvMinDistance && els.optionsAdvMinDistance.value)
    out.min_directional_distance = parseFloat(els.optionsAdvMinDistance.value);
  // Mid-price band on the chosen contract — number inputs (not
  // dropdowns) so parseFloat handles them too. Only include when
  // the user actually typed something so blank inputs fall back to
  // the persisted/saved value on the backend.
  if (els.optionsAdvMidMin && els.optionsAdvMidMin.value !== '')
    out.mid_min = parseFloat(els.optionsAdvMidMin.value);
  if (els.optionsAdvMidMax && els.optionsAdvMidMax.value !== '')
    out.mid_max = parseFloat(els.optionsAdvMidMax.value);
  // Direction filter — string enum ('both' | 'call' | 'put'). Always
  // include it so the backend doesn't fall back to a stale saved
  // value when the user explicitly flipped the dropdown.
  if (els.optionsAdvDirection && els.optionsAdvDirection.value)
    out.direction = els.optionsAdvDirection.value;
  // Skip-scanned is a checkbox — always include the current state so
  // the backend doesn't fall back to a stale saved value when the user
  // explicitly toggles it.
  if (els.optionsAdvSkipScanned)
    out.skip_scanned = !!els.optionsAdvSkipScanned.checked;
  return out;
}

function _applySettingsToUI(settings) {
  // Sync the dropdowns + top_n select to the supplied settings dict
  // (typically the GET /settings response). For each select, pick the
  // option whose value matches; if none, leave the current selection.
  if (!settings) return;
  const pickClosest = (sel, target) => {
    if (!sel || target == null) return;
    let best = null, bestDiff = Infinity;
    for (const opt of sel.options) {
      const v = parseFloat(opt.value);
      if (Number.isNaN(v)) continue;
      const d = Math.abs(v - target);
      if (d < bestDiff) { best = opt; bestDiff = d; }
    }
    if (best) sel.value = best.value;
  };
  pickClosest(els.optionsAdvPriceFloor, settings.price_floor);
  pickClosest(els.optionsAdvVolFloor,   settings.volume_floor);
  pickClosest(els.optionsAdvMinDistance, settings.min_directional_distance);
  pickClosest(els.optionsScanTopN,      settings.top_n);
  // Mid-price inputs aren't dropdowns — set the literal value.
  if (els.optionsAdvMidMin && settings.mid_min != null)
    els.optionsAdvMidMin.value = settings.mid_min;
  if (els.optionsAdvMidMax && settings.mid_max != null)
    els.optionsAdvMidMax.value = settings.mid_max;
  // Direction select — pick the option literally; default 'both'.
  if (els.optionsAdvDirection && settings.direction) {
    const want = String(settings.direction).toLowerCase();
    const opt = Array.from(els.optionsAdvDirection.options).find(o => o.value === want);
    if (opt) els.optionsAdvDirection.value = want;
  }
  // Skip-scanned checkbox — coerce truthy server values.
  if (els.optionsAdvSkipScanned && settings.skip_scanned !== undefined) {
    els.optionsAdvSkipScanned.checked = !!settings.skip_scanned;
  }
}

function _renderPreview(data) {
  if (!els.optionsScanPreviewText) return;
  if (!data || data.scanned === 0) {
    els.optionsScanPreviewText.textContent = 'Pool preview unavailable (no snapshot loaded yet).';
    return;
  }
  const topNVal = parseInt((els.optionsScanTopN && els.optionsScanTopN.value) || '25', 10);
  const pct = data.qualifying > 0
    ? Math.round((Math.min(topNVal, data.qualifying) / data.qualifying) * 100)
    : 0;
  const dateTxt = data.snap_date ? ` (${data.snap_date})` : '';
  const cached = data.cached ? ' · cached' : '';
  els.optionsScanPreviewText.innerHTML =
    `<strong>${data.qualifying}</strong> stocks qualify${dateTxt} ` +
    `· <strong>${data.call_bias}</strong> bull / <strong>${data.put_bias}</strong> bear ` +
    `· Top ${topNVal} captures ${pct}%${cached}`;
}

async function refreshPreview(force = false) {
  if (!els.optionsScanPreviewText) return;
  if (els.optionsScanPreviewRefresh) els.optionsScanPreviewRefresh.disabled = true;
  if (force) els.optionsScanPreviewText.textContent = 'Re-running pre-score…';
  try {
    const qs = new URLSearchParams(_readAdvancedFilters());
    if (force) qs.set('force', '1');
    const res = await fetch('/api/options/scan/preview?' + qs.toString());
    const data = await res.json();
    _renderPreview(data);
  } catch (err) {
    els.optionsScanPreviewText.textContent =
      'Preview failed: ' + ((err && err.message) || 'network error');
  } finally {
    if (els.optionsScanPreviewRefresh) els.optionsScanPreviewRefresh.disabled = false;
  }
}

async function loadSavedSettings() {
  try {
    const res = await fetch('/api/options/scan/settings');
    const data = await res.json();
    _applySettingsToUI(data.settings);
  } catch (_) { /* ignore — defaults already in DOM */ }
}

async function saveAdvSettings() {
  if (!els.optionsAdvSave) return;
  const payload = {
    ..._readAdvancedFilters(),
    top_n: parseInt(els.optionsScanTopN.value, 10),
    ...(_readDteRangePayload()),
  };
  els.optionsAdvSave.disabled = true;
  if (els.optionsAdvStatus) els.optionsAdvStatus.textContent = 'Saving…';
  try {
    const res = await fetch('/api/options/scan/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    _applySettingsToUI(data.settings);
    if (els.optionsAdvStatus) els.optionsAdvStatus.textContent = 'Saved · alerts will use these';
    refreshPreview(false);  // gates may have changed → cache key differs; will recompute
  } catch (err) {
    if (els.optionsAdvStatus) els.optionsAdvStatus.textContent = 'Save failed';
  } finally {
    els.optionsAdvSave.disabled = false;
    setTimeout(() => {
      if (els.optionsAdvStatus && els.optionsAdvStatus.textContent.startsWith('Saved'))
        els.optionsAdvStatus.textContent = '';
    }, 4000);
  }
}

async function resetAdvSettings() {
  // Send an empty body — the server clamps missing fields to its
  // DEFAULT_SETTINGS, so this is the canonical "go back to factory"
  // operation regardless of what the UI currently shows. Whatever the
  // server returns becomes the new UI state.
  if (els.optionsAdvStatus) els.optionsAdvStatus.textContent = 'Reverting…';
  try {
    const res = await fetch('/api/options/scan/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    _applySettingsToUI(data.settings);
    if (els.optionsAdvStatus) els.optionsAdvStatus.textContent = 'Reset to defaults';
    refreshPreview(false);
  } catch (_) {
    if (els.optionsAdvStatus) els.optionsAdvStatus.textContent = 'Reset failed';
  }
  setTimeout(() => {
    if (els.optionsAdvStatus && els.optionsAdvStatus.textContent === 'Reset to defaults')
      els.optionsAdvStatus.textContent = '';
  }, 4000);
}

function _readDteRangePayload() {
  // Same as _readDteRange but as an object so it can be spread into payloads.
  const [dte_min, dte_max] = _readDteRange();
  return { dte_min, dte_max };
}

// Advanced filters collapsible toggle (independent of wireCollapse since it
// doesn't persist — power-user feature, default collapsed).
if (els.optionsScanAdvToggle && els.optionsScanAdvBody) {
  els.optionsScanAdvToggle.addEventListener('click', () => {
    const isHidden = els.optionsScanAdvBody.classList.toggle('hidden');
    els.optionsScanAdvToggle.setAttribute('aria-expanded', String(!isHidden));
    const chev = els.optionsScanAdvToggle.querySelector('.chevron');
    if (chev) chev.textContent = isHidden ? '▸' : '▾';
  });
}

// Wire the Save / Reset buttons and the dropdown change handlers.
// Changing a dropdown immediately refreshes the preview (so the user
// sees the impact of relaxing/tightening before committing to Save).
if (els.optionsAdvSave) els.optionsAdvSave.addEventListener('click', saveAdvSettings);
if (els.optionsAdvReset) els.optionsAdvReset.addEventListener('click', resetAdvSettings);
['optionsAdvPriceFloor', 'optionsAdvVolFloor', 'optionsAdvMinDistance', 'optionsScanTopN']
  .forEach((k) => {
    const el = els[k];
    if (el) el.addEventListener('change', () => refreshPreview(false));
  });
if (els.optionsScanPreviewRefresh)
  els.optionsScanPreviewRefresh.addEventListener('click', () => refreshPreview(true));

// On page load: pull saved settings, populate the UI, then fetch the
// preview. Both calls are cheap (settings is a single DB read, preview
// is server-side cached). If the scan-running bootstrap below also
// kicks in, that's fine — they run in parallel.
(async () => {
  await loadSavedSettings();
  refreshPreview(false);
})();


// --- bootstrap -------------------------------------------------------------

els.runBtn.addEventListener('click', runScreen);

Object.values(toggles).forEach((t) => t && t.addEventListener('change', syncDisabledStates));
hydrateUiPrefs();      // one-time push of legacy localStorage UI prefs to the server
loadFilterDefaults();  // apply the user's saved filter defaults, if any
syncDisabledStates();
if (els.presetSaveBtn) els.presetSaveBtn.addEventListener('click', savePreset);
if (els.presetDeleteBtn) els.presetDeleteBtn.addEventListener('click', deletePreset);
if (els.presetsSelect) els.presetsSelect.addEventListener('change', onPresetSelect);
if (els.resetDefaultsBtn) els.resetDefaultsBtn.addEventListener('click', resetFilterDefaults);

if (els.thead) els.thead.addEventListener('click', onSortHeaderClick);
if (inputs.high_lookback) inputs.high_lookback.addEventListener('input', updateHighHeader);
if (inputs.streak_mode) inputs.streak_mode.addEventListener('change', updateHighHeader);
updateHighHeader();

if (listAllCb) listAllCb.addEventListener('change', onListAllChange);
listCheckboxes.forEach((cb) => cb.addEventListener('change', () => {
  updateListAllState();
  scheduleCacheStatus();
}));
if (listAllCb) listAllCb.addEventListener('change', () => scheduleCacheStatus());

// Exchange filter dropdown — toggle the checkbox popover, close on
// outside click.
if (els.exchangeDdBtn && els.exchangeDdMenu) {
  els.exchangeDdBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    els.exchangeDdMenu.classList.toggle('hidden');
  });
  document.addEventListener('click', (ev) => {
    if (!els.exchangeDdMenu.classList.contains('hidden')
        && !ev.target.closest('.exchange-dd')) {
      els.exchangeDdMenu.classList.add('hidden');
    }
  });
}
// Initial cache snapshot.
scheduleCacheStatus(50);
refreshSnapshotStatus();
updateListAllState();

if (refreshUniverseBtn) refreshUniverseBtn.addEventListener('click', refreshUniverse);
if (els.warmBtn) els.warmBtn.addEventListener('click', warmCache);
if (els.snapshotStatus) {
  els.snapshotStatus.addEventListener('click', async () => {
    // Cancel if currently writing; otherwise trigger a fresh snapshot
    // of whatever's already on disk (no Yahoo refetch).
    const txt = (els.snapshotStatus.textContent || '');
    const isWriting = txt.includes('writing');
    const url = isWriting ? '/api/admin/snapshot/cancel' : '/api/admin/snapshot';
    // Immediate visual feedback so the user knows the click registered
    // — without this, a POST that takes >50ms looks like nothing happened.
    els.snapshotStatus.textContent = isWriting ? 'snapshot: stopping…' : 'snapshot: starting…';
    els.snapshotStatus.classList.add('warn');
    els.snapshotStatus.classList.remove('cold');
    try {
      const res = await fetch(url, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 400) {
        els.snapshotStatus.textContent = `snapshot: HTTP ${res.status}`;
        els.snapshotStatus.classList.add('cold');
        els.snapshotStatus.classList.remove('warn');
        return;
      }
      if (data && data.error) {
        els.snapshotStatus.textContent = `snapshot: ${data.error}`;
        els.snapshotStatus.classList.add('cold');
        els.snapshotStatus.classList.remove('warn');
        return;
      }
      // Pick up the new running state on the next tick.
      setTimeout(refreshSnapshotStatus, 400);
    } catch (err) {
      els.snapshotStatus.textContent = 'snapshot: network error';
      els.snapshotStatus.classList.add('cold');
      els.snapshotStatus.classList.remove('warn');
      console.warn('snapshot click action failed:', err);
    }
  });
}
// If a warm job is already running (page reload mid-warm), pick up its
// progress.
fetch('/api/admin/warm-status').then((r) => r.json()).then((s) => {
  if (s && s.running) pollWarmStatus();
}).catch(() => {});

loadDates();

// --- filter summary: section badges + active-filter chips -----------------
// Additive & self-contained. Reads the live filter DOM (group toggles +
// their inputs) to (a) badge each section header with its active-filter
// count and (b) render removable chips above the results table. Recomputes
// on any filter input/change and on the 'filters:changed' event that
// applyFilterState() dispatches after loading a preset. Touches no
// existing state and no alert/notification code.
(function () {
  const filters = document.getElementById('filters-section');
  const chips = document.getElementById('active-chips');
  if (!filters) return;

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  function isActive(group) {
    const t = group.querySelector('.group-toggle input[type="checkbox"]');
    return t ? t.checked : false;
  }
  function groupLabel(group) {
    const t = group.querySelector('.group-toggle');
    if (t) return norm(t.textContent);
    const l = group.querySelector('.group-label');
    return l ? norm(l.textContent) : '';
  }
  // A chip's detail is the group's numeric values (range groups have a
  // min/max pair) plus the label of any <select> in the group — without
  // the select, a chip like "Price streak 3" hides the one setting that
  // decides what the streak means. Long option text would swamp the chip,
  // so an option can carry a short `data-chip` form.
  function groupValues(group) {
    const nums = [];
    group.querySelectorAll('input[type="number"], input[type="text"]').forEach((inp) => {
      if (inp.value !== '' && !inp.disabled) nums.push(inp.value);
    });
    const opts = [];
    group.querySelectorAll('select').forEach((sel) => {
      if (sel.disabled) return;
      const opt = sel.selectedOptions && sel.selectedOptions[0];
      if (!opt) return;
      const txt = norm(opt.dataset.chip || opt.textContent);
      if (txt) opts.push(txt);
    });
    const parts = [];
    // range-style groups have min/max; keep it terse
    if (nums.length) parts.push(nums.slice(0, 2).join('–'));
    parts.push(...opts.slice(0, 2));
    return parts;
  }

  function refresh() {
    // Section header badges.
    filters.querySelectorAll('.filter-section').forEach((sec) => {
      const hdr = sec.querySelector('.filter-section-header');
      if (!hdr) return;
      let n = 0;
      sec.querySelectorAll('.filter-group').forEach((g) => { if (isActive(g)) n++; });
      let badge = hdr.querySelector('.fsec-count');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'fsec-count';
        hdr.appendChild(badge);
      }
      badge.textContent = String(n);
      badge.classList.toggle('zero', n === 0);
    });

    // Active-filter chips.
    if (!chips) return;
    const active = [];
    filters.querySelectorAll('.filter-group').forEach((g) => { if (isActive(g)) active.push(g); });
    chips.textContent = '';
    if (!active.length) { chips.hidden = true; return; }
    chips.hidden = false;
    const lab = document.createElement('span');
    lab.className = 'chips-label';
    lab.textContent = 'Active';
    chips.appendChild(lab);
    active.forEach((g) => {
      const label = groupLabel(g);
      const vals = groupValues(g);
      const chip = document.createElement('span');
      chip.className = 'active-chip';
      const b = document.createElement('b');
      b.textContent = label;
      chip.appendChild(b);
      if (vals.length) chip.appendChild(document.createTextNode(' ' + vals.join(' · ')));
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'chip-x';
      x.textContent = '×';
      x.title = 'Turn off ' + label;
      x.addEventListener('click', () => {
        const t = g.querySelector('.group-toggle input[type="checkbox"]');
        if (t) { t.checked = false; t.dispatchEvent(new Event('change', { bubbles: true })); }
        refresh();
      });
      chip.appendChild(x);
      chips.appendChild(chip);
    });
  }

  filters.addEventListener('change', refresh);
  filters.addEventListener('input', refresh);
  document.addEventListener('filters:changed', refresh);
  refresh();
})();

// --- rail run bar: delegate to the existing Run / Reset, mirror count -----
// The Run + Reset buttons at the bottom of the filter rail reuse the
// original handlers (bound to #run-btn / #reset-defaults-btn) via a
// synthetic click, so no run/reset logic is duplicated. The rail also
// mirrors the live match count from the results header.
(function () {
  const railRun = document.getElementById('rail-run-btn');
  const railReset = document.getElementById('rail-reset-btn');
  const runBtn = document.getElementById('run-btn');
  const resetBtn = document.getElementById('reset-defaults-btn');
  const src = document.getElementById('match-count');
  const dst = document.getElementById('rail-match-count');
  if (railRun && runBtn) railRun.addEventListener('click', () => runBtn.click());
  if (railReset && resetBtn) railReset.addEventListener('click', () => resetBtn.click());
  if (src && dst) {
    const mirror = () => { dst.textContent = (src.textContent || '').trim(); };
    mirror();
    new MutationObserver(mirror).observe(src, { childList: true, characterData: true, subtree: true });
  }
})();

// --- actions dropdown (results toolbar) -----------------------------------
// Groups the selection actions behind one "Actions ▾" button. The action
// buttons keep their ids/handlers and disabled state (driven by
// updateSelectionUI); this only toggles the menu's visibility.
(function () {
  const btn = document.getElementById('actions-menu-btn');
  const menu = document.getElementById('actions-menu');
  if (!btn || !menu) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (btn.disabled) return;
    menu.classList.toggle('hidden');
  });
  menu.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (t && !t.disabled) menu.classList.add('hidden'); // action's own handler still runs
  });
  document.addEventListener('click', (e) => {
    if (!menu.classList.contains('hidden') && !e.target.closest('.actions-menu-wrap')) {
      menu.classList.add('hidden');
    }
  });
})();

// --- collapsible filter sections (rail) -----------------------------------
// Each filter-section header folds its grid, reusing the app's wireCollapse
// helper so the state persists like every other collapsible panel. The
// active-count badge stays in the header when collapsed, so a folded
// section still shows e.g. "Trend  1".
(function () {
  const filters = document.getElementById('filters-section');
  if (!filters || typeof wireCollapse !== 'function') return;
  filters.querySelectorAll('.filter-section').forEach((sec, idx) => {
    const hdr = sec.querySelector('.filter-section-header');
    const grid = sec.querySelector('.filter-section-grid');
    if (!hdr || !grid) return;
    if (!hdr.querySelector('.chevron')) {
      const chev = document.createElement('span');
      chev.className = 'chevron';
      chev.textContent = '▾';
      hdr.insertBefore(chev, hdr.firstChild);
    }
    hdr.setAttribute('role', 'button');
    hdr.setAttribute('tabindex', '0');
    hdr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hdr.click(); }
    });
    wireCollapse(hdr, grid, 'collapse_fsec_' + idx);
  });
})();

// ===========================================================================
// Paper portfolio (phase 3 UI) — buy modal + Portfolio tab
// ===========================================================================
// Backend already exists (paper_portfolio.py + /api/portfolio* endpoints,
// phases 1-2). This wires: a shared "Buy" modal opened from the stock
// screener's Actions menu and from options recommendation cards, and the
// Portfolio tab itself (summary, equity chart vs SPY, open/closed
// positions with Sell, and P&L grouped by the filter setup each buy came
// from). All reads/writes go through the existing REST endpoints; no new
// backend surface.

// --- element refs (appended to the shared `els` object) --------------------
els.pfCreatedAt      = $('#pf-created-at');
els.pfRefreshBtn     = $('#pf-refresh-btn');
els.pfTotalEquity    = $('#pf-total-equity');
els.pfTotalReturn    = $('#pf-total-return');
els.pfCash           = $('#pf-cash');
els.pfPositionsValue = $('#pf-positions-value');
els.pfRealized       = $('#pf-realized');
els.pfUnrealized     = $('#pf-unrealized');
els.pfChart          = $('#pf-chart');
els.pfChartEmpty     = $('#pf-chart-empty');
els.pfOpenCount      = $('#pf-open-count');
els.pfOpenBody       = $('#pf-open-body');
els.pfClosedToggle    = $('#pf-closed-toggle');
els.pfClosedPanelBody = $('#pf-closed-panel-body');
els.pfClosedCount     = $('#pf-closed-count');
els.pfClosedTbody     = $('#pf-closed-tbody');
els.pfSourceToggle    = $('#pf-source-toggle');
els.pfSourcePanelBody = $('#pf-source-panel-body');
els.pfSourceTbody     = $('#pf-source-tbody');

const buyEls = {
  modal:    $('#buy-modal'),
  title:    $('#buy-modal-title'),
  subtitle: $('#buy-modal-subtitle'),
  rows:     $('#buy-modal-rows'),
  totalCost: $('#buy-modal-total-cost'),
  cashAfter: $('#buy-modal-cash-after'),
  msg:      $('#buy-modal-msg'),
  submit:   $('#buy-modal-submit'),
};
let _buyItems = [];
let _portfolioCashCache = null;

// --- shared formatting helpers ---------------------------------------------

function _fmtMoney(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const sign = n < 0 ? '-' : '';
  return sign + '$' + Math.abs(n).toLocaleString(undefined,
    { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function _pnlColor(v) {
  if (v === null || v === undefined) return '';
  return v > 0 ? 'color:var(--green)' : v < 0 ? 'color:var(--red)' : '';
}
function _pnlText(v) {
  if (v === null || v === undefined) return '—';
  return (v > 0 ? '+' : '') + _fmtMoney(v);
}
function _positionTypeLabel(p) {
  if (p.asset_type === 'option') {
    return `${(p.option_type || 'call').toUpperCase()} $${fmtNum(p.strike, 2)} ${escapeHtml(p.expiration || '')}`;
  }
  return 'stock';
}

// --- buy modal ---------------------------------------------------------

function _buyItemDetail(item) {
  if (item.asset_type === 'option') {
    const dir = (item.option_type || 'call').toUpperCase();
    return `${dir} $${fmtNum(item.strike, 2)} ${escapeHtml(item.expiration || '')} @ mid $${fmtNum(item.price, 2)}`;
  }
  return `stock @ $${fmtNum(item.price, 2)}`;
}
function _buyItemMultiplier(item) { return item.asset_type === 'option' ? 100 : 1; }

function renderBuyModalRows() {
  if (!buyEls.rows) return;
  buyEls.rows.innerHTML = _buyItems.map((item, idx) => `
    <div class="buy-modal-row" data-idx="${idx}">
      <span class="buy-row-ticker"><b>${escapeHtml(item.ticker)}</b> <span class="muted">${_buyItemDetail(item)}</span></span>
      <label class="buy-row-qty">${item.asset_type === 'option' ? 'Contracts' : 'Shares'}
        <input type="number" min="1" step="1" value="${item.qty}" data-role="qty" data-idx="${idx}">
      </label>
      <span class="buy-row-cost" data-role="cost"></span>
    </div>
  `).join('');
  recomputeBuyModalTotals();
}

function recomputeBuyModalTotals() {
  if (!buyEls.rows) return;
  let total = 0;
  buyEls.rows.querySelectorAll('.buy-modal-row').forEach((rowEl) => {
    const idx = Number(rowEl.dataset.idx);
    const item = _buyItems[idx];
    if (!item) return;
    const qtyInput = rowEl.querySelector('[data-role="qty"]');
    const qty = Math.max(0, Number(qtyInput && qtyInput.value) || 0);
    item.qty = qty;
    const cost = qty * item.price * _buyItemMultiplier(item);
    total += cost;
    const costEl = rowEl.querySelector('[data-role="cost"]');
    if (costEl) costEl.textContent = _fmtMoney(cost);
  });
  if (buyEls.totalCost) buyEls.totalCost.textContent = _fmtMoney(total);
  if (buyEls.cashAfter) {
    const cash = _portfolioCashCache;
    if (cash == null) {
      buyEls.cashAfter.textContent = '—';
      buyEls.cashAfter.style.color = '';
    } else {
      const after = cash - total;
      buyEls.cashAfter.textContent = _fmtMoney(after);
      buyEls.cashAfter.style.color = after < 0 ? 'var(--red)' : '';
    }
  }
}

async function _refreshCashCache() {
  try {
    const res = await fetch('/api/portfolio', { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    _portfolioCashCache = data && data.portfolio ? data.portfolio.cash : null;
  } catch (_) {
    _portfolioCashCache = null;
  }
}

async function openBuyModal(items, title, subtitle) {
  if (!buyEls.modal || !items || !items.length) return;
  _buyItems = items;
  if (buyEls.title) buyEls.title.textContent = title || 'Buy';
  if (buyEls.subtitle) buyEls.subtitle.textContent = subtitle || '';
  if (buyEls.msg) { buyEls.msg.textContent = ''; buyEls.msg.style.color = ''; }
  await _refreshCashCache();
  renderBuyModalRows();
  try { buyEls.modal.showModal(); } catch (_) { /* already open */ }
}

function closeBuyModal() {
  if (buyEls.modal && buyEls.modal.open) buyEls.modal.close();
}

function openStockBuyModal() {
  const rows = selectedRows();
  if (!rows.length) return;
  // Only credit the loaded preset's name when the live filters still
  // match it — any edit since it loaded (or no preset ever loaded) means
  // this is a custom/unsaved combination, not that preset.
  const label = (_presetActiveName && !_presetDirty) ? _presetActiveName : 'manual';
  const filterState = collectFilterState();
  const items = rows.map((r) => ({
    asset_type: 'stock', ticker: r.ticker, price: r.close, qty: 100,
    entry_date: r.as_of_date, source_label: label, source_filter: filterState,
  }));
  openBuyModal(
    items,
    `Buy ${items.length} stock${items.length > 1 ? 's' : ''}`,
    `Booked at the close price shown in the screener. Source: "${escapeHtml(label)}".`
  );
}

function openOptionBuyModal(payload) {
  if (!payload || !payload.ticker) return;
  let sourceFilter = null;
  try { sourceFilter = typeof _readAdvancedFilters === 'function' ? _readAdvancedFilters() : null; }
  catch (_) { sourceFilter = null; }
  const item = {
    asset_type: 'option', ticker: payload.ticker, option_type: payload.option_type,
    strike: payload.strike, expiration: payload.expiration, price: payload.price,
    qty: 1, source_label: payload.source_label || 'options-scan',
    source_filter: sourceFilter,
  };
  openBuyModal(
    [item],
    `Buy ${item.ticker} ${(item.option_type || 'call').toUpperCase()} $${fmtNum(item.strike, 2)}`,
    '1 contract = 100 shares. Booked at the recommended mid price.'
  );
}

async function submitBuy() {
  if (!_buyItems.length) return;
  if (buyEls.submit) { buyEls.submit.disabled = true; buyEls.submit.textContent = 'Buying…'; }
  if (buyEls.msg) { buyEls.msg.textContent = ''; buyEls.msg.style.color = ''; }
  let okCount = 0;
  const failMsgs = [];
  for (const item of _buyItems) {
    if (!item.qty || item.qty <= 0) { failMsgs.push(`${item.ticker}: qty must be > 0`); continue; }
    const body = {
      asset_type: item.asset_type, ticker: item.ticker,
      source_label: item.source_label, source_filter: item.source_filter || null,
    };
    if (item.asset_type === 'stock') {
      body.qty = item.qty; body.price = item.price;
      if (item.entry_date) body.entry_date = item.entry_date;
    } else {
      body.contracts = item.qty; body.mid = item.price;
      body.option_type = item.option_type; body.strike = item.strike;
      body.expiration = item.expiration;
    }
    try {
      const res = await fetch('/api/portfolio/buy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) okCount++;
      else failMsgs.push(`${item.ticker}: ${data.error || ('HTTP ' + res.status)}`);
    } catch (_) {
      failMsgs.push(`${item.ticker}: network error`);
    }
  }
  if (buyEls.submit) { buyEls.submit.disabled = false; buyEls.submit.textContent = 'Buy'; }
  if (failMsgs.length) {
    if (buyEls.msg) {
      buyEls.msg.textContent = `${okCount} bought, ${failMsgs.length} failed — ${failMsgs.join('; ')}`;
      buyEls.msg.style.color = 'var(--red)';
    }
  } else {
    setStatus(`Bought ${okCount} position${okCount > 1 ? 's' : ''} into the paper portfolio.`);
    closeBuyModal();
  }
  if (typeof loadPortfolio === 'function') loadPortfolio();
}

if (buyEls.modal) {
  buyEls.modal.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-act="close"]')) { ev.preventDefault(); closeBuyModal(); }
  });
  buyEls.modal.addEventListener('close', () => {
    if (buyEls.msg) { buyEls.msg.textContent = ''; buyEls.msg.style.color = ''; }
  });
}
if (buyEls.rows) {
  buyEls.rows.addEventListener('input', (ev) => {
    if (ev.target.matches('[data-role="qty"]')) recomputeBuyModalTotals();
  });
  buyEls.rows.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.matches('[data-role="qty"]')) {
      ev.preventDefault();
      submitBuy();
    }
  });
}
if (buyEls.submit) buyEls.submit.addEventListener('click', submitBuy);
if (els.portfolioBuyBtn) els.portfolioBuyBtn.addEventListener('click', openStockBuyModal);

// --- Portfolio tab -------------------------------------------------------

function renderPortfolioSummary(portfolio, summary) {
  if (els.pfCreatedAt) {
    els.pfCreatedAt.textContent = portfolio && portfolio.created_at
      ? `· started ${String(portfolio.created_at).slice(0, 10)}` : '';
  }
  if (els.pfTotalEquity) els.pfTotalEquity.textContent = _fmtMoney(summary.total_equity);
  if (els.pfTotalReturn) {
    const pct = summary.total_return_pct || 0;
    els.pfTotalReturn.textContent = (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%';
    els.pfTotalReturn.style.cssText = _pnlColor(pct);
  }
  if (els.pfCash) els.pfCash.textContent = _fmtMoney(summary.cash);
  if (els.pfPositionsValue) els.pfPositionsValue.textContent = _fmtMoney(summary.positions_value);
  if (els.pfRealized) {
    els.pfRealized.textContent = _pnlText(summary.realized_pnl);
    els.pfRealized.style.cssText = _pnlColor(summary.realized_pnl);
  }
  if (els.pfUnrealized) {
    els.pfUnrealized.textContent = _pnlText(summary.unrealized_pnl);
    els.pfUnrealized.style.cssText = _pnlColor(summary.unrealized_pnl);
  }
}

function renderOpenPositions(rows) {
  if (!els.pfOpenBody) return;
  if (els.pfOpenCount) els.pfOpenCount.textContent = rows.length ? `(${rows.length})` : '';
  if (!rows.length) {
    els.pfOpenBody.innerHTML = '<tr class="empty"><td colspan="10">No open positions yet — buy from the Screener or Options tabs.</td></tr>';
    return;
  }
  els.pfOpenBody.innerHTML = rows.map((p) => `
    <tr data-id="${p.id}">
      <td class="l"><b>${escapeHtml(p.ticker)}</b></td>
      <td class="l">${_positionTypeLabel(p)}</td>
      <td>${fmtNum(p.qty, 0)}</td>
      <td class="l">${escapeHtml(p.entry_date || '')}</td>
      <td>$${fmtNum(p.entry_price, 2)}</td>
      <td>${p.last_price != null ? '$' + fmtNum(p.last_price, 2) : '—'}</td>
      <td>${p.market_value != null ? _fmtMoney(p.market_value) : '—'}</td>
      <td style="${_pnlColor(p.unrealized_pnl)}">${_pnlText(p.unrealized_pnl)}</td>
      <td class="l pf-source-cell" title="${escapeHtml(p.source_label || '')}">${escapeHtml(p.source_label || '(unlabeled)')}</td>
      <td><button type="button" class="pf-sell-btn" data-action="sell" data-id="${p.id}" title="Sell at the latest available price">Sell</button></td>
    </tr>`).join('');
}

function renderClosedPositions(rows) {
  if (!els.pfClosedTbody) return;
  if (els.pfClosedCount) els.pfClosedCount.textContent = rows.length ? `(${rows.length})` : '';
  if (!rows.length) {
    els.pfClosedTbody.innerHTML = '<tr class="empty"><td colspan="9">No closed positions yet.</td></tr>';
    return;
  }
  els.pfClosedTbody.innerHTML = rows.map((p) => `
    <tr>
      <td class="l"><b>${escapeHtml(p.ticker)}</b></td>
      <td class="l">${_positionTypeLabel(p)}</td>
      <td>${fmtNum(p.qty, 0)}</td>
      <td class="l">${escapeHtml(p.entry_date || '')}</td>
      <td>$${fmtNum(p.entry_price, 2)}</td>
      <td class="l">${escapeHtml(p.exit_date || '')}</td>
      <td>${p.exit_price != null ? '$' + fmtNum(p.exit_price, 2) : '—'}</td>
      <td style="${_pnlColor(p.realized_pnl)}">${_pnlText(p.realized_pnl)}</td>
      <td class="l pf-source-cell" title="${escapeHtml(p.source_label || '')}">${escapeHtml(p.source_label || '(unlabeled)')}</td>
    </tr>`).join('');
}

function renderBySource(rows) {
  if (!els.pfSourceTbody) return;
  if (!rows.length) {
    els.pfSourceTbody.innerHTML = '<tr class="empty"><td colspan="8">Buy a position to start tracking P&amp;L by setup.</td></tr>';
    return;
  }
  els.pfSourceTbody.innerHTML = rows.map((s) => `
    <tr>
      <td class="l pf-source-cell" title="${escapeHtml(s.source_label)}">${escapeHtml(s.source_label)}</td>
      <td>${s.positions}</td>
      <td>${s.open}</td>
      <td>${s.closed}</td>
      <td>${_fmtMoney(s.cost_basis)}</td>
      <td style="${_pnlColor(s.realized_pnl)}">${_pnlText(s.realized_pnl)}</td>
      <td style="${_pnlColor(s.unrealized_pnl)}">${_pnlText(s.unrealized_pnl)}</td>
      <td style="${_pnlColor(s.total_pnl)}"><b>${_pnlText(s.total_pnl)}</b></td>
    </tr>`).join('');
}

let _pfChart = null;
function renderPortfolioChart(equity) {
  if (!els.pfChart) return;
  const rows = (equity || []).filter((r) => r.as_of && r.total_equity != null);
  if (!rows.length) {
    if (els.pfChartEmpty) els.pfChartEmpty.hidden = false;
    els.pfChart.style.display = 'none';
    return;
  }
  if (els.pfChartEmpty) els.pfChartEmpty.hidden = true;
  els.pfChart.style.display = '';
  if (typeof LightweightCharts === 'undefined') return;
  if (!_pfChart) {
    _pfChart = LightweightCharts.createChart(els.pfChart, {
      layout: { background: { color: '#161b22' }, textColor: '#c9d1d9' },
      grid: { vertLines: { color: '#22272e' }, horzLines: { color: '#22272e' } },
      rightPriceScale: { borderColor: '#2a313c' },
      timeScale: { borderColor: '#2a313c' },
      crosshair: { mode: 1 },
      autoSize: true,
    });
    _pfChart._equitySeries = _pfChart.addSeries(LightweightCharts.LineSeries, {
      color: '#58a6ff', lineWidth: 2, title: 'Portfolio',
      priceFormat: { type: 'percent' },
    });
    _pfChart._spySeries = _pfChart.addSeries(LightweightCharts.LineSeries, {
      color: '#8b949e', lineWidth: 1, title: 'SPY (buy & hold)',
      priceFormat: { type: 'percent' },
    });
  }
  const startEquity = rows[0].total_equity;
  const spyRows = rows.filter((r) => r.spy_close != null);
  const startSpy = spyRows.length ? spyRows[0].spy_close : null;
  const equityPct = rows.map((r) => ({
    time: r.as_of, value: startEquity ? ((r.total_equity / startEquity - 1) * 100) : 0,
  }));
  _pfChart._equitySeries.setData(equityPct);
  if (startSpy) {
    _pfChart._spySeries.setData(spyRows.map((r) => ({
      time: r.as_of, value: (r.spy_close / startSpy - 1) * 100,
    })));
  }
  _pfChart.timeScale().fitContent();
}

async function sellPosition(positionId, btnEl) {
  if (!confirm('Sell this position at the latest available price?')) return;
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Selling…'; }
  try {
    const res = await fetch('/api/portfolio/sell', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ position_id: positionId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setStatus('Sell failed: ' + (data.error || ('HTTP ' + res.status)));
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'Sell'; }
      return;
    }
    setStatus(`Sold — realized P&L ${_pnlText(data.realized_pnl)}`);
    loadPortfolio();
  } catch (_) {
    setStatus('Sell failed: network error');
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'Sell'; }
  }
}

async function loadPortfolio() {
  try {
    const [pfRes, eqRes, srcRes] = await Promise.all([
      fetch('/api/portfolio', { cache: 'no-store' }),
      fetch('/api/portfolio/equity', { cache: 'no-store' }),
      fetch('/api/portfolio/by-source', { cache: 'no-store' }),
    ]);
    const pfData = await pfRes.json().catch(() => ({}));
    const eqData = await eqRes.json().catch(() => ({}));
    const srcData = await srcRes.json().catch(() => ({}));
    _portfolioCashCache = pfData.portfolio ? pfData.portfolio.cash : null;
    renderPortfolioSummary(pfData.portfolio || {}, pfData.summary || {});
    renderOpenPositions((pfData.positions && pfData.positions.open) || []);
    renderClosedPositions((pfData.positions && pfData.positions.closed) || []);
    renderPortfolioChart(eqData.equity || []);
    renderBySource(srcData.by_source || []);
  } catch (err) {
    setStatus('Failed to load portfolio: ' + (err && err.message ? err.message : 'error'));
  }
}

if (els.pfOpenBody) {
  els.pfOpenBody.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action="sell"]');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    if (id) sellPosition(id, btn);
  });
}
if (els.pfRefreshBtn) els.pfRefreshBtn.addEventListener('click', loadPortfolio);
wireCollapse(els.pfClosedToggle, els.pfClosedPanelBody, 'collapse_pf_closed');
wireCollapse(els.pfSourceToggle, els.pfSourcePanelBody, 'collapse_pf_source');

// --- fundamentals tab ------------------------------------------------------
// Reads /api/fundamentals and renders one card per ticker. The scorecard is
// shown as the rows that produced it rather than as a headline number: a
// verdict whose working is hidden is a verdict nobody can argue with, and
// these inputs are noisy enough that arguing with them is the point.

const fundEls = {
  input: $('#fund-tickers'),
  runBtn: $('#fund-run-btn'),
  aiWrap: $('#fund-ai-wrap'),
  ai: $('#fund-ai'),
  status: $('#fund-status'),
  results: $('#fund-results'),
};
let _fundBusy = false;

// Sign outside the currency symbol — "-$115.95B", not "$-115.95B", which
// reads as a typo on a cash-flow line.
function fundMoney(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [d, s] of units) {
    if (a >= d) return `${sign}$${(a / d).toFixed(2)}${s}`;
  }
  return `${sign}$${a.toFixed(0)}`;
}
function fundNum(v, digits = 1, suffix = '') {
  return (v === null || v === undefined || !Number.isFinite(v))
    ? '—' : `${v.toFixed(digits)}${suffix}`;
}
function fundScoreClass(s) {
  if (s === null || s === undefined) return 'na';
  if (s >= 2) return 'p2';
  if (s >= 1) return 'p1';
  if (s <= -2) return 'n2';
  if (s <= -1) return 'n1';
  return 'z';
}

// A statement rendered as periods across the top, line items down the side —
// the shape the filing itself uses, so it can be read against the source.
function fundTable(periods, rows) {
  const cols = (periods || []).slice(0, 5);
  if (!cols.length) return '';
  const live = rows.filter((r) => (r.values || []).some(
    (v) => v !== null && v !== undefined && Number.isFinite(v)));
  if (!live.length) return '';
  const head = cols.map((p) => `<th>${escapeHtml(p)}</th>`).join('');
  const body = live.map((r) => {
    const cells = cols.map((_, i) => {
      const v = (r.values || [])[i];
      const txt = r.pct ? fundNum(v, 1, '%') : fundMoney(v);
      const cls = (r.signed && Number.isFinite(v)) ? (v >= 0 ? 'pos' : 'neg') : '';
      return `<td class="${cls}">${txt}</td>`;
    }).join('');
    return `<tr><th scope="row">${escapeHtml(r.label)}</th>${cells}</tr>`;
  }).join('');
  // Wrapped in a scroll container rather than making the table itself
  // display:block — the row groups escape that and overflow the card on a
  // phone, which is exactly what it looked like.
  return `<div class="fund-table-wrap"><table class="fund-table">`
       + `<thead><tr><th></th>${head}</tr></thead>`
       + `<tbody>${body}</tbody></table></div>`;
}

function fundScoreBlock(title, sc) {
  if (!sc) return '';
  const items = (sc.items || []).map((i) => `
    <li class="fund-item ${fundScoreClass(i.score)}">
      <span class="fund-chip">${i.score === null || i.score === undefined
        ? '·' : (i.score > 0 ? '+' : '') + i.score}</span>
      <span class="fund-item-body">
        <b>${escapeHtml(i.label)}</b>
        <i>${escapeHtml(i.detail || '')}</i>
      </span>
    </li>`).join('');
  const d = sc.drivers || {};
  const drivers = [
    d.for ? `<div class="fund-driver pos">Strongest: ${escapeHtml(d.for.label)} — ${escapeHtml(d.for.detail || '')}</div>` : '',
    d.against ? `<div class="fund-driver neg">Weakest: ${escapeHtml(d.against.label)} — ${escapeHtml(d.against.detail || '')}</div>` : '',
  ].join('');
  const score = (sc.score === null || sc.score === undefined)
    ? '' : ` <span class="muted">(mean ${sc.score >= 0 ? '+' : ''}${sc.score.toFixed(2)} over ${sc.measured} measure${sc.measured === 1 ? '' : 's'})</span>`;
  return `
    <div class="fund-score">
      <h4>${escapeHtml(title)}: <span class="fund-verdict ${fundScoreClass(
        sc.score === null || sc.score === undefined ? null
        : Math.round(sc.score))}">${escapeHtml(sc.verdict || '—')}</span>${score}</h4>
      ${drivers}
      <ul class="fund-items">${items}</ul>
    </div>`;
}

function fundCatalystBlock(cat) {
  if (!cat) return '';
  const ev = (cat.events || []).map((e) => `
    <li><b>${escapeHtml(e.date || '')}</b> — ${escapeHtml(e.label || '')}
      ${e.detail ? `<i>${escapeHtml(e.detail)}</i>` : ''}</li>`).join('');
  const sp = (cat.recent_surprises || []).filter(
    (s) => s.surprise_pct !== null && s.surprise_pct !== undefined);
  const surprises = sp.length ? `
    <div class="fund-sub">EPS surprises: ${sp.map((s) =>
      `<span class="${s.surprise_pct >= 0 ? 'pos' : 'neg'}">${escapeHtml(s.date)} ${
        s.surprise_pct >= 0 ? '+' : ''}${s.surprise_pct.toFixed(1)}%</span>`).join(' · ')}</div>` : '';
  const news = (cat.news || []).length ? `
    <ul class="fund-news">${cat.news.slice(0, 5).map((n) =>
      `<li>${n.link ? `<a href="${escapeHtml(n.link)}" target="_blank" rel="noopener">${escapeHtml(n.title)}</a>`
                    : escapeHtml(n.title)}${n.publisher ? ` <i>${escapeHtml(n.publisher)}</i>` : ''}</li>`).join('')}</ul>`
    : '<div class="fund-sub muted">No recent headlines retrieved.</div>';
  if (!ev && !surprises && !(cat.news || []).length) return '';
  return `
    <div class="fund-block">
      <h4>Upcoming catalysts</h4>
      ${ev ? `<ul class="fund-events">${ev}</ul>`
           : '<div class="fund-sub muted">No dated event in the calendar.</div>'}
      ${surprises}
      ${news}
    </div>`;
}

function fundCard(r) {
  if (r.error) {
    return `<article class="fund-card err"><header><h3>${escapeHtml(r.ticker)}</h3></header>
      <div class="fund-sub">${escapeHtml(r.error)}</div></article>`;
  }
  const c = r.company || {};
  const rev = r.revenue || {}, opx = r.opex || {};
  const cf = r.cashflow || {}, bal = r.balance || {};
  const meta = [
    c.sector, c.industry, c.country,
    c.employees ? `${Number(c.employees).toLocaleString()} staff` : null,
  ].filter(Boolean).map((x) => escapeHtml(x)).join(' · ');
  const val = [
    ['Market cap', fundMoney(c.market_cap)],
    ['P/E (trailing)', fundNum(c.trailing_pe, 1)],
    ['P/E (forward)', fundNum(c.forward_pe, 1)],
    ['P/S', fundNum(c.price_to_sales, 2)],
    ['52w range', `${fundNum(c.week52_low, 2)} – ${fundNum(c.week52_high, 2)}`],
  ].map(([k, v]) => `<span><i>${k}</i><b>${v}</b></span>`).join('');

  const incTable = fundTable(rev.periods, [
    { label: 'Revenue', values: rev.revenue },
    { label: 'Revenue change', values: rev.revenue_change_pct, pct: true, signed: true },
    { label: 'Gross profit', values: rev.gross_profit },
    { label: 'R&D', values: opx.research_development },
    { label: 'SG&A', values: opx.sga },
    { label: 'Operating expense', values: opx.operating_expense },
    { label: 'Operating income', values: opx.operating_income, signed: true },
    { label: 'Net income', values: opx.net_income, signed: true },
  ]);
  const qTable = fundTable(rev.quarterly_periods, [
    { label: 'Revenue (quarterly)', values: rev.quarterly_revenue },
  ]);
  const cfTable = fundTable(cf.periods, [
    { label: 'Operating cash flow', values: cf.operating_cash_flow, signed: true },
    { label: 'Capital expenditure', values: cf.capital_expenditure },
    { label: 'Free cash flow', values: cf.free_cash_flow, signed: true },
  ]);
  const bsTable = fundTable(bal.periods, [
    { label: 'Cash', values: bal.cash },
    { label: 'Total debt', values: bal.total_debt },
    { label: 'Equity', values: bal.equity },
    { label: 'Current assets', values: bal.current_assets },
    { label: 'Current liabilities', values: bal.current_liabilities },
  ]);

  // A report can be rendered with pieces missing — most often Yahoo
  // throttling the profile endpoint while the statements come back fine.
  // Say which piece is missing, so a blank field is never read as a zero.
  const notes = (r.notes || []).length ? `
    <div class="fund-block fund-notes">${r.notes.map((n) =>
      `<div class="fund-sub muted">${escapeHtml(n)}</div>`).join('')}</div>` : '';

  const narrative = r.narrative ? `
    <div class="fund-block fund-narrative">
      <h4>Written analysis <span class="muted">— generated, explains the scorecard rather than deciding it</span></h4>
      ${r.narrative.split(/\n\s*\n/).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
    </div>` : (r.ai && r.ai.status === 'error' ? `
    <div class="fund-block"><div class="fund-sub muted">Written analysis unavailable (${escapeHtml(r.ai.detail || 'request failed')}). The scorecard above is unaffected.</div></div>` : '');

  return `
    <article class="fund-card">
      <header>
        <h3>${escapeHtml(r.ticker)} <span>${escapeHtml(c.name || '')}</span></h3>
        <div class="fund-meta">${meta}</div>
      </header>
      ${notes}
      <div class="fund-valuation">${val}</div>
      ${c.summary ? `<details class="fund-summary"><summary>What the business does</summary><p>${escapeHtml(c.summary)}</p></details>` : ''}
      <div class="fund-scores">
        ${fundScoreBlock('Long term (fundamentals)', (r.scorecard || {}).long_term)}
        ${fundScoreBlock('Short term (tape + events)', (r.scorecard || {}).short_term)}
      </div>
      ${narrative}
      ${fundCatalystBlock(r.catalysts)}
      ${incTable ? `<div class="fund-block"><h4>Revenue &amp; operating expenses</h4>${incTable}${qTable}</div>` : ''}
      ${cfTable ? `<div class="fund-block"><h4>Cash flow</h4>${cfTable}</div>` : ''}
      ${bsTable ? `<div class="fund-block"><h4>Balance sheet</h4>${bsTable}</div>` : ''}
      <footer class="fund-foot muted">Figures as filed, via Yahoo Finance · ${escapeHtml(r.as_of || '')} · informational only, not financial advice</footer>
    </article>`;
}

async function runFundamentals(tickers) {
  if (_fundBusy) return;
  const list = (tickers && tickers.length
    ? tickers
    : (fundEls.input ? fundEls.input.value : '').replace(/,/g, ' ').split(/\s+/))
    .map((t) => String(t).trim().toUpperCase()).filter(Boolean);
  if (!list.length) {
    if (fundEls.status) fundEls.status.textContent = 'Enter at least one ticker.';
    return;
  }
  _fundBusy = true;
  if (fundEls.runBtn) fundEls.runBtn.disabled = true;
  const wantAi = !!(fundEls.ai && fundEls.ai.checked);
  if (fundEls.status) {
    fundEls.status.textContent = `Analysing ${list.length} ticker${list.length === 1 ? '' : 's'}`
      + (wantAi ? ' with narrative' : '') + '… (statements are fetched per ticker)';
  }
  try {
    const res = await fetch('/api/fundamentals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tickers: list, narrative: wantAi }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    if (fundEls.aiWrap) fundEls.aiWrap.hidden = !data.ai_available;
    const reports = data.reports || [];
    const failed = reports.filter((r) => r.error).length;
    if (fundEls.results) {
      fundEls.results.innerHTML = reports.map(fundCard).join('');
    }
    if (fundEls.status) {
      fundEls.status.textContent =
        `${reports.length - failed} analysed`
        + (failed ? `, ${failed} unavailable` : '')
        + (data.truncated ? ` (capped at ${data.max_tickers})` : '');
    }
  } catch (err) {
    if (fundEls.status) fundEls.status.textContent = `Failed: ${err.message}`;
  } finally {
    _fundBusy = false;
    if (fundEls.runBtn) fundEls.runBtn.disabled = false;
  }
}

if (fundEls.runBtn) fundEls.runBtn.addEventListener('click', () => runFundamentals());
if (fundEls.input) {
  fundEls.input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); runFundamentals(); }
  });
}
// Whether the AI toggle is even offered is a server-side fact, so ask once.
fetch('/api/fundamentals/status').then((r) => r.json()).then((s) => {
  if (fundEls.aiWrap) fundEls.aiWrap.hidden = !(s && s.ai_available);
}).catch(() => {});

// Screener selection → this tab. Sends the tickers and switches to it, so
// the analysis starts from the rows that were actually screened.
function analyseSelectedFundamentals(rows) {
  const list = (rows && rows.length ? rows : selectedRows()).map((r) => r.ticker);
  if (!list.length) return;
  if (fundEls.input) fundEls.input.value = list.join(' ');
  goTo('stocks', 'fundamentals');
  if (els.actionsMenu) els.actionsMenu.classList.add('hidden');
  runFundamentals(list);
}
if (els.fundAnalyseBtn) {
  els.fundAnalyseBtn.addEventListener('click', () => analyseSelectedFundamentals());
}
