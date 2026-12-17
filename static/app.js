let STORAGE_KEY = "tvk-dashboard-state";
let UI_PREF_KEY = "zgua-ui-preferences";
let MANUAL_BACKTEST_COMPARISON_KEY = "zgua-manual-backtest-comparisons";
let GOOD_PEOPLE_PRESETS_KEY = "zgua-good-people-presets";
let DEFAULT_CHART_LAYOUT_KEY = "zgua-default-chart-layout-v2";
// Frontend boundary:
// This file owns UI state, chart rendering, marker rendering, websocket candle
// display, and API calls only. Indicator formulas, signal scoring, strategy
// rules, optimizer rankings, and backtest metrics belong in Python backend
// modules or the shared Node core under /core.
const BYBIT_WS = "wss://stream.bybit.com/v5/public/linear";
const HYPERLIQUID_WS = "wss://api.hyperliquid.xyz/ws";
const CHART_COUNTS = [1, 2, 4, 6, 8];
const CHART_LIBRARY_URLS = [
  "/static/lightweight-charts.standalone.production.js?v=20261018-log-range-1",
];
const WATCHLIST_REFRESH_MS = 30000;
const STRATEGY_CACHE_BUCKET_MS = 5 * 60 * 1000;
const STRATEGY_CACHE_LIMIT = 24;
const strategyResponseCache = new Map();
const DEFAULT_RESEARCH_STRATEGIES = "EmaBounceV2,BreakoutRetestV2,RegimeDonchian20,RegimeDonchianCloseConfirm,VolatilitySqueezeBreakout,RangeExpansionV2,RobustTrendFollowerV1,BtcMeanReversion4hV1,SqueezePullbackHold4hV1";

function defaultExecutionTimeframe(signalTimeframe = "1h") {
  const signalMinutes = timeframeMinutes(signalTimeframe);
  if (!signalMinutes || signalMinutes <= 5) return signalTimeframe || "5m";
  return "5m";
}

function timeframeMinutes(timeframe) {
  const text = String(timeframe || "").trim().toLowerCase();
  const value = Number(text.slice(0, -1));
  if (!Number.isFinite(value)) return null;
  if (text.endsWith("m")) return value;
  if (text.endsWith("s")) return value / 60;
  if (text.endsWith("h")) return value * 60;
  if (text.endsWith("d")) return value * 1440;
  return null;
}

const grid = document.querySelector("#chart-grid");
const countSelect = document.querySelector("#chart-count");
const template = document.querySelector("#pane-template");
const routePages = Array.from(document.querySelectorAll(".route-page"));
const navLinks = Array.from(document.querySelectorAll("[data-route]"));
const globalSourceSelect = document.querySelector("#global-source-select");
const globalSymbolSelect = document.querySelector("#global-symbol-select");
const globalTimeframeSelect = document.querySelector("#global-timeframe-select");
const globalIndicatorButton = document.querySelector("#global-indicator-button");
const globalIndicatorMenu = document.querySelector("#global-indicator-menu");
const globalIndicatorList = document.querySelector("#global-indicator-list");
const globalSignalToggle = document.querySelector("#global-signal-toggle");
const headerSignalStrip = document.querySelector("#header-signal-strip");
const activeSignalsList = document.querySelector("#active-signals-list");
const watchlistContent = document.querySelector("#watchlist-content");
const currentStrategyContent = document.querySelector("#current-strategy-content");
const currentStrategyTitle = document.querySelector("#current-strategy-title");
const watchlistAddCurrent = document.querySelector("#watchlist-add-current");
const watchlistSection = document.querySelector("#watchlist-section");
const activeSignalsSection = document.querySelector("#active-signals-section");
const bottomPanel = document.querySelector(".bottom-panel");
const bottomPanelContent = document.querySelector("#bottom-panel-content");
const backtestChartHost = document.querySelector("#backtest-chart-host");
const backtestResults = document.querySelector("#backtest-results");
const backtestModal = document.querySelector("#backtest-modal");
const backtestClose = document.querySelector("#backtest-close");
const backtestHistoryButton = document.querySelector("#backtest-history-button");
const backtestReplayButton = document.querySelector("#backtest-replay-button");
const backtestTitle = document.querySelector("#backtest-title");
const backtestContent = document.querySelector("#backtest-content");
const paperTabButton = document.querySelector("#paper-tab-button");
const paperPanel = document.querySelector("#paper-panel");
const paperPanelClose = document.querySelector("#paper-panel-close");
const paperPanelContent = document.querySelector("#paper-panel-content");

let config = null;
let state = loadState();
let uiPrefs = loadUiPrefs();
const chartPaint = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
let panes = [];
let chartsInitialized = false;
let chartsToolbarInitialized = false;
let backtestInitialized = false;
let goodPeopleInitialized = false;
let analysisInitialized = false;
let learningInitialized = false;
let opsInitialized = false;
let backtestPane = null;
let backtestStrategyMetadata = null;
let strategyBuilderParams = {};
let strategyBuilderCurrentPreset = "default";
let lastManualBacktestPayload = null;
let manualBacktestComparisons = loadManualBacktestComparisons();
let lastSensitivityResults = [];
let lastBrainPlanPayload = null;
let sensitivityRunActive = false;
let goodPeopleParams = {};
let goodPeopleSort = { key: "createdAt", direction: "desc" };
let goodPeopleHistoryRows = [];
let goodPeoplePresets = loadGoodPeoplePresets();
let goodPeopleSelectedIndicators = [];
let lastStrategyRankingPayload = null;
let lastOptimizationPayload = null;
let lastResearchSuggestion = null;
let lastLearningReport = null;
let lastPaperReplacementSuggestion = null;
let watchlistQuotes = new Map();
let watchlistRefreshTimer = null;
let watchlistRefreshInFlight = false;
let strategyFinderPollTimer = null;
let strategyFinderPollInFlight = false;

window.api = window.api || {
  get: apiGet,
};

function loadState() {
  try {
    const loaded = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    if (localStorage.getItem(DEFAULT_CHART_LAYOUT_KEY) !== "done") {
      const firstPane = loaded.panes?.[0] || {};
      const migrated = {
        ...loaded,
        count: 1,
        panes: [{
          ...firstPane,
          source: firstPane.source || "bybit",
          symbol: "BTCUSDT",
          timeframe: "1h",
        }],
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      localStorage.setItem(DEFAULT_CHART_LAYOUT_KEY, "done");
      return migrated;
    }
    return loaded;
  } catch {
    return {};
  }
}

function saveState() {
  const savedPanes = panes.map((pane) => ({
        source: pane.sourceSelect.value,
        symbol: pane.symbolSelect.value,
        marketInstrument: pane.marketInstrument,
        timeframe: pane.timeframeSelect.value,
        preset: pane.presetSelect.value,
        signalStrategy: pane.presetSelect.value,
        indicators: selectedIndicators(pane),
        signalMarkers: pane.signalMarkerToggle.checked,
        logarithmicScale: pane.logarithmicScale,
        chartStyle: pane.chartStyle,
        indicatorHeights: pane.indicatorHeights,
        indicatorSettings: pane.indicatorSettings,
        hiddenIndicators: Array.from(pane.hiddenIndicators || []),
        studyViewportHeight: pane.studyViewportHeight,
      }));
  state = {
    ...state,
    count: Number(countSelect.value),
    panes: [...savedPanes, ...(state.panes || []).slice(savedPanes.length)],
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (typeof window !== "undefined") window.ChartAccounts?.changed();
}

function loadUiPrefs() {
  try {
    const parsed = JSON.parse(localStorage.getItem(UI_PREF_KEY)) || {};
    const watchlistAliases = { PEPEUSDT: "1000PEPEUSDT" };
    const savedWatchlist = Array.isArray(parsed.watchlist) && parsed.watchlist.length ? parsed.watchlist : ["BTCUSDT"];
    return {
      watchlist: Array.from(new Set(savedWatchlist.map((symbol) => watchlistAliases[symbol] || symbol))),
      watchLists: parsed.watchLists,
      watchListTab: parsed.watchListTab,
      watchAllSource: parsed.watchAllSource,
      watchlistOpen: parsed.watchlistOpen !== false,
      activeSignalsOpen: parsed.activeSignalsOpen !== false,
      performanceOpen: parsed.performanceOpen !== false,
      performanceVisible: parsed.performanceVisible !== false,
      syncIndicators: parsed.syncIndicators !== false,
      watchColumns:parsed.watchPriceColumnsVersion===2&&Array.isArray(parsed.watchColumns)?parsed.watchColumns:[...new Set(['last','percent1h','percent4h','percent24h',...(Array.isArray(parsed.watchColumns)?parsed.watchColumns:['signal1h'])])],
      watchPriceColumnsVersion:2,
      tradeColumns: Array.isArray(parsed.tradeColumns) ? parsed.tradeColumns.filter(id => ['entryTime','exitTime','returnPct','priceMovePct','money','entryPrice','exitPrice'].includes(id)) : null,
      watchSort: parsed.watchSort && ['symbol',...watchlistColumns().map(([id])=>id)].includes(parsed.watchSort.column) && [1,-1].includes(parsed.watchSort.direction) ? parsed.watchSort : null,
      sidebarWidth: Number(parsed.sidebarWidth) || 230,
      compactWatchlist: parsed.compactWatchlist === true,
      uiFontSize: Math.max(10, Math.min(16, Number(parsed.uiFontSize) || 12)),
      chartFontSize: Math.max(10, Math.min(18, Number(parsed.chartFontSize) || 12)),
      detailFontSize: Math.max(8, Math.min(14, Number(parsed.detailFontSize) || 9)),
      headerFontSize: Math.max(9, Math.min(16, Number(parsed.headerFontSize) || 11)),
      watchFontSize: Math.max(9, Math.min(18, Number(parsed.watchFontSize) || 12)),
      panelFontSize: Math.max(10, Math.min(18, Number(parsed.panelFontSize) || 12)),
      tableFontSize: Math.max(9, Math.min(18, Number(parsed.tableFontSize) || 11)),
      headerTimeframes: Array.isArray(parsed.headerTimeframes) ? parsed.headerTimeframes.filter(value => typeof value === 'string') : null,
      campaignForm: parsed.campaignForm && typeof parsed.campaignForm === "object" ? parsed.campaignForm : {},
    };
  } catch {
    return { watchlist: ["BTCUSDT"], watchlistOpen: true, activeSignalsOpen: true, syncIndicators: true, campaignForm: {} };
  }
}

function saveUiPrefs() {
  localStorage.setItem(UI_PREF_KEY, JSON.stringify(uiPrefs));
  if (typeof window !== "undefined") window.ChartAccounts?.changed();
}

const fontSettingFields = [
  { key: "uiFontSize", label: "Interface", min: 10, max: 16, value: 12 },
  { key: "chartFontSize", label: "Chart axes", min: 10, max: 18, value: 12 },
  { key: "detailFontSize", label: "Indicator labels and footer", min: 8, max: 14, value: 9 },
  { key: "headerFontSize", label: "Header", min: 9, max: 16, value: 11 },
  { key: "watchFontSize", label: "Watchlist", min: 9, max: 18, value: 12 },
  { key: "panelFontSize", label: "Dialogs and panels", min: 10, max: 18, value: 12 },
  { key: "tableFontSize", label: "Backtest and data tables", min: 9, max: 18, value: 11 },
];
window.ChartTypography = {
  fields: fontSettingFields,
  get: (key) => uiPrefs[key] || fontSettingFields.find((field) => field.key === key)?.value,
  set: (key, value) => {
    const field = fontSettingFields.find((item) => item.key === key);
    if (!field || !Number.isFinite(value)) return;
    uiPrefs[key] = Math.max(field.min, Math.min(field.max, value)); applyFontSettings(); saveUiPrefs();
  },
  reset: () => { for (const field of fontSettingFields) uiPrefs[field.key] = field.value; applyFontSettings(); saveUiPrefs(); },
};
window.ChartHeaderTimeframes = {
  visible: (frames) => {
    if (!Array.isArray(uiPrefs.headerTimeframes)) { uiPrefs.headerTimeframes = frames.filter(value => !['1M','1y'].includes(value)); saveUiPrefs(); }
    return frames.filter(value => uiPrefs.headerTimeframes.includes(value));
  },
  options: () => [...new Set(Object.values(config?.sources || {}).flatMap(source => source.timeframes))].sort((a,b) => {
    const seconds = value => value === '1M' ? 2592000 : value === '1y' ? 31536000 : timeframeSeconds(value);
    return seconds(a) - seconds(b);
  }),
  get: () => [...(uiPrefs.headerTimeframes || [])],
  set: (frames) => {
    const allowed = window.ChartHeaderTimeframes.options();
    uiPrefs.headerTimeframes = [...new Set(frames)].filter(value => allowed.includes(value)); saveUiPrefs();
    for (const pane of panes) window.ChartWorkspace.timeframeControls(pane, config.sources[pane.sourceSelect.value].timeframes);
  },
};

function hasElement(...elements) {
  return elements.every(Boolean);
}

async function apiGet(url) {
  const response = await fetch(url);
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : { error: await response.text() };
  if (!response.ok) throw new Error(payload.error || `Request failed: ${response.status}`);
  return payload;
}

async function apiPost(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": window.ChartAccounts?.csrfToken() || "" },
    body: JSON.stringify(body),
  });
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : { error: await response.text() };
  if (!response.ok) {
    const error = new Error(payload.error || `Request failed: ${response.status}`);
    error.status = response.status;
    error.retryAfter = Math.max(1, Math.min(10, Number(response.headers.get('Retry-After')) || 3));
    throw error;
  }
  return payload;
}

async function postBacktestWhenAvailable(body, isCurrent, onWaiting) {
  const deadline = Date.now() + 120000;
  while (isCurrent()) {
    try { return await apiPost('/api/backtest/run-custom', body); }
    catch (error) {
      if (error.status !== 503 || !/backtest.*already running/i.test(error.message) || Date.now() >= deadline) throw error;
      onWaiting();
      await new Promise(resolve => setTimeout(resolve, error.retryAfter * 1000));
    }
  }
  throw new Error('The chart changed. Reopen Backtest for the current chart.');
}

function strategyCacheKey(pane, preset, candleLimit) {
  const lastCandleTime = pane.candles[pane.candles.length - 1]?.time || 0;
  const executionBucket = Math.floor(Date.now() / STRATEGY_CACHE_BUCKET_MS);
  return JSON.stringify([
    pane.sourceSelect.value,
    pane.symbolSelect.value,
    pane.timeframeSelect.value,
    defaultExecutionTimeframe(pane.timeframeSelect.value),
    preset.id,
    preset.params || {},
    candleLimit,
    lastCandleTime,
    executionBucket,
  ]);
}

async function cachedStrategyBacktest(key, request) {
  if (strategyResponseCache.has(key)) return { payload: strategyResponseCache.get(key), cached: true };
  const payload = await apiPost("/api/backtest/run-custom", request);
  strategyResponseCache.set(key, payload);
  while (strategyResponseCache.size > STRATEGY_CACHE_LIMIT) {
    strategyResponseCache.delete(strategyResponseCache.keys().next().value);
  }
  return { payload, cached: false };
}

async function boot() {
  await window.ChartAccounts?.ready;
  if (window.ChartAccounts) {
    STORAGE_KEY = window.ChartAccounts.key(STORAGE_KEY); UI_PREF_KEY = window.ChartAccounts.key(UI_PREF_KEY);
    DEFAULT_CHART_LAYOUT_KEY = window.ChartAccounts.key(DEFAULT_CHART_LAYOUT_KEY);
    MANUAL_BACKTEST_COMPARISON_KEY = window.ChartAccounts.key(MANUAL_BACKTEST_COMPARISON_KEY);
    GOOD_PEOPLE_PRESETS_KEY = window.ChartAccounts.key(GOOD_PEOPLE_PRESETS_KEY);
    state = loadState(); uiPrefs = loadUiPrefs(); manualBacktestComparisons = loadManualBacktestComparisons(); goodPeoplePresets = loadGoodPeoplePresets();
  }
  await loadChartLibrary();
  applyFontSettings();

  const response = await fetch("/api/config");
  config = await response.json();
  const chartLinkParams=new URLSearchParams(location.search);
  const dashboardOrigin=(()=>{try{return new URL(document.referrer).origin===location.origin&&new URL(document.referrer).pathname.startsWith('/community/market-data');}catch{return false;}})();
  if(window.parent===window){
    const returnArea=document.createElement('div');returnArea.className='chart-page-return';
    const close=document.createElement('button');close.type='button';close.title='Back to dashboard';close.setAttribute('aria-label','Close chart and return to dashboard');close.innerHTML='<i data-lucide="x"></i>';
    close.onclick=()=>{if(dashboardOrigin&&history.length>1)history.back();else location.assign('/dashboard');};
    returnArea.append(close);document.querySelector('#charts-page')?.append(returnArea);
  }
  if(chartLinkParams.get('layout')==='1'||dashboardOrigin)state={...state,count:1,panes:(state.panes||[]).slice(0,1)};
  const linkedSource=chartLinkParams.get('source')||'bybit',linkedSymbol=chartLinkParams.get('symbol'),linkedFrame=chartLinkParams.get('timeframe');
  if(location.pathname==='/charts'&&config.sources[linkedSource]&&/^[A-Za-z0-9.:@/^=_-]{1,96}$/.test(linkedSymbol||'')){
    const first={...(state.panes?.[0]||{}),source:linkedSource,symbol:linkedSymbol,marketInstrument:null};
    if(config.sources[linkedSource].timeframes.includes(linkedFrame))first.timeframe=linkedFrame;
    state={...state,panes:[first,...(state.panes||[]).slice(1)]};
  }
  if (!window.ChartAccounts?.canUseTactics()) config.chart_signal_strategies = [];
  window.ChartCustomIndicators.configure({ candles: () => panes[0]?.candles || [], changed: refreshCustomIndicatorMenus });
  config.indicators.push(...window.ChartCustomIndicators.list());
  window.ChartCustomTactics.configure({options: customTacticOptions, changed: refreshCustomTactics});
  mergeCustomTactics();
  window.ChartWatchlists.configure({prefs:uiPrefs,config,save:saveUiPrefs,render:renderWatchlist,refresh:scheduleWatchlistRefresh,
    status:(message)=>{document.querySelector('#watchlist-catalog-status').textContent=message;}});

  if (!hasElement(grid, countSelect, template, backtestModal, backtestClose, backtestContent)) {
    throw new Error("Dashboard HTML is incomplete. Please restart Flask and hard-refresh the page.");
  }

  setupNavigation();
  organizeWorkflowPages();
  setupWorkflowTabs();
  setupDashboardControls();
  setupSidebarToggle();
  backtestClose.addEventListener("click", closeBacktestModal);
  backtestHistoryButton?.addEventListener("click", openBacktestHistory);
  backtestReplayButton?.addEventListener("click", () => {
    if (!backtestReplayButton.dataset.researchReplay) return;
    replayResearchResult(backtestReplayButton);
  });
  backtestModal.addEventListener("click", (event) => {
    if (event.target === backtestModal) closeBacktestModal();
  });
  if (hasElement(paperTabButton, paperPanel, paperPanelClose, paperPanelContent)) {
    paperTabButton.addEventListener("click", openPaperPanel);
    paperPanelClose.addEventListener("click", () => {
      paperPanel.hidden = true;
    });
    paperPanelContent.addEventListener("click", (event) => {
      const button = event.target.closest("[data-paper-action]");
      if (button) handlePaperAction(button.dataset.paperAction);
      const replacementButton = event.target.closest("[data-promote-replacement]");
      if (replacementButton && lastPaperReplacementSuggestion?.candidate) {
        promoteResearchCandidate(lastPaperReplacementSuggestion.candidate, lastPaperReplacementSuggestion, "#paper-health-result");
      }
    });
  }
  bottomPanel?.querySelector("summary")?.addEventListener("click", (event) => {
    event.preventDefault();
    openBottomPanelModal();
  });

  document.addEventListener("click", (event) => {
    const diagnoseButton = event.target?.closest?.("[data-diagnose-backtest]");
    if (diagnoseButton) {
      runBacktestDiagnosis(diagnoseButton);
      return;
    }
    const researchCellButton = event.target?.closest?.("[data-research-cell]");
    if (researchCellButton) {
      replayResearchResult(researchCellButton);
      return;
    }
    const researchTestButton = event.target?.closest?.("[data-research-test]");
    if (researchTestButton) {
      copyResearchCellToStrategyBuilder(researchTestButton);
      return;
    }
    const researchReplayButton = event.target?.closest?.("[data-research-replay]");
    if (researchReplayButton) {
      replayResearchResult(researchReplayButton);
      return;
    }
    const ledgerButton = event.target?.closest?.("[data-ledger-record]");
    if (ledgerButton) {
      openResearchLedgerRecord(ledgerButton);
      return;
    }
    const brainRoundButton = event.target?.closest?.("[data-brain-round]");
    if (brainRoundButton) {
      openBrainLoopRound(brainRoundButton);
      return;
    }
    const infoButton = event.target?.closest?.(".indicator-info-button");
    const syncButton = event.target?.closest?.(".indicator-sync-button");
    if (infoButton || syncButton) {
      const paneNode = event.target.closest(".pane");
      const pane = panes.find((item) => item.node === paneNode);
      if (pane && infoButton) {
        const indicatorPane = pane.indicatorInfoById.get(infoButton.dataset.indicatorId);
        if (indicatorPane) openIndicatorInfo(indicatorPane);
        return;
      }
      if (pane && syncButton) {
        pane.syncIndicators = !pane.syncIndicators;
        uiPrefs.syncIndicators = pane.syncIndicators;
        syncButton.textContent = pane.syncIndicators ? "Sync on" : "Sync off";
        saveUiPrefs();
        syncIndicatorTimeRanges(pane);
        return;
      }
    }
    panes.forEach((pane) => {
      if (!pane.indicatorMenu.contains(event.target) && event.target !== pane.indicatorButton) {
        pane.indicatorMenu.hidden = true;
      }
    });
    if (globalIndicatorMenu && globalIndicatorButton && !globalIndicatorMenu.contains(event.target) && event.target !== globalIndicatorButton) {
      globalIndicatorMenu.hidden = true;
    }
  }, true);

  window.addEventListener("popstate", () => showPage(pathToPage(window.location.pathname)));
  showPage(pathToPage(window.location.pathname));
  window.BtcContextWorkspace?.start(()=>panes[0]);
  window.setInterval(() => refreshWatchlistData(), WATCHLIST_REFRESH_MS);
  refreshHeaderSignalStrip();
  window.setInterval(() => refreshHeaderSignalStrip(), 60000);
}

function setupNavigation() {
  const menu=document.querySelector('.brand-menu');let menuTimer;
  if(window.parent!==window&&new URLSearchParams(location.search).get('dashboardModal')==='3')menu.querySelector('.personal-dashboard-link').addEventListener('click',event=>{event.preventDefault();window.parent.postMessage({type:'zgua-dashboard-chart-action',action:'back'},location.origin);});
  menu.addEventListener('pointerenter',()=>{if(matchMedia('(hover:hover)').matches){clearTimeout(menuTimer);menuTimer=setTimeout(()=>{menu.open=true;},180);}});
  menu.addEventListener('pointerleave',()=>{clearTimeout(menuTimer);menuTimer=setTimeout(()=>{if(!menu.contains(document.activeElement))menu.open=false;},200);});
  document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target))menu.open=false;});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&menu.open){menu.open=false;menu.querySelector('summary').focus();}});
  const slot = document.querySelector("#active-chart-toolbar");
  if (slot) new ResizeObserver(() => positionActiveChartToolbar()).observe(slot);
  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const page = link.dataset.route;
      if (!page) return;
      event.preventDefault();
      const path = page === "charts" ? "/charts" : page === "dashboard" ? "/strategy-dashboard" : `/${page}`;
      history.pushState({}, "", path);
      showPage(page);
      document.querySelector(".page-menu").open = false;
    });
  });
}

function positionActiveChartToolbar() {
  const slot = document.querySelector("#active-chart-toolbar");
  if (!slot) return;
  const rect = slot.getBoundingClientRect();
  document.documentElement.style.setProperty("--active-toolbar-left", rect.left + "px");
  document.documentElement.style.setProperty("--active-toolbar-width", rect.width + "px");
}

function activateChartToolbar(pane) {
  if (pane.node.classList.contains("active-chart")) return;
  document.querySelectorAll('.tactic-menu[open]').forEach(menu=>menu.open=false);
  const right = pane.node.querySelector(".tactic-panel");
  right.querySelector('.tactic-visibility-button').after(pane.backtestButton);
  right.append(headerSignalStrip);
  document.querySelector('.topbar').append(document.querySelector('#layout-menu'),countSelect.closest('.count-control'));
  document.querySelectorAll("#chart-grid > .pane").forEach((node) => node.classList.toggle("active-chart", node === pane.node));
  positionActiveChartToolbar();
  renderWatchlist();
  refreshHeaderSignalStrip();
  window.ChartPerformance?.refresh();
}

function pathToPage(pathname) {
  if (pathname === "/") return "charts";
  if (pathname === "/strategy-dashboard") return "dashboard";
  if (pathname === "/backtest") return "backtest";
  if (pathname === "/good-people") return "good-people";
  if (pathname === "/analysis" || pathname === "/research") return "research";
  if (pathname === "/research/paper-review" || pathname === "/research/paper-operator") return "research";
  if (pathname === "/candidate" || pathname === "/paper") return "research";
  if (pathname === "/learning") return "research";
  if (pathname === "/ops") return "ops";
  if (pathname === "/settings") return "settings";
  return "charts";
}

function showPage(page) {
  if (!window.ChartAccounts?.canManageTactics() && page !== 'charts') {
    page = 'charts'; history.replaceState(null,'','/charts');
  }
  document.body.dataset.page = page;
  const label = document.querySelector("#current-page-label");
  if (label) label.textContent = navLinks.find((link) => link.dataset.route === page && link.closest(".app-nav"))?.textContent || "Charts";
  routePages.forEach((section) => {
    section.hidden = section.dataset.page !== page;
  });
  navLinks.forEach((link) => {
    link.classList.toggle("active", link.dataset.route === page);
  });
  if (page === "dashboard") renderDashboardPage();
  if (page === "charts") initChartsPage();
  if (page === "backtest") initBacktestPage();
  if (page === "good-people") initGoodPeoplePage();
  if (page === "analysis") renderAnalysisPage();
  if (page === "research" || page === "candidate" || page === "paper") renderWorkflowPage(page);
  if (page === "learning") renderLearningPage();
  if (page === "ops") renderOpsPage();
  if (page === "settings") renderSettingsPage();
}

function setupDashboardControls() {
  restoreCampaignForm();
  document.querySelectorAll("[data-campaign-field]").forEach((input) => {
    input.addEventListener("change", persistCampaignForm);
    input.addEventListener("input", persistCampaignForm);
  });
  document.querySelector("#dashboard-refresh")?.addEventListener("click", () => {
    loadBrainLoopStatus();
    loadResumableCampaignStatus();
    loadBrainPlan();
    loadWorkflowDashboard(true);
  });
  document.querySelector("#brain-plan-refresh")?.addEventListener("click", loadBrainPlan);
  document.querySelector("#brain-plan-apply")?.addEventListener("click", applyBrainPlan);
  document.querySelector("#campaign-status-refresh")?.addEventListener("click", loadResumableCampaignStatus);
  document.querySelector("#campaign-start")?.addEventListener("click", startResumableCampaign);
  document.querySelector("#campaign-stop")?.addEventListener("click", stopResumableCampaign);
  document.querySelector("#brain-loop-start")?.addEventListener("click", startBrainLoop);
  document.querySelector("#brain-loop-stop")?.addEventListener("click", stopBrainLoop);
  document.querySelector("#campaign-results-refresh")?.addEventListener("click", loadResearchResultsMatrix);
  document.querySelector("#research-champion-board-refresh")?.addEventListener("click", loadResearchChampionBoard);
  document.querySelector("#research-results-matrix-refresh")?.addEventListener("click", loadResearchResultsMatrix);
  document.querySelector("#research-results-ledger-refresh")?.addEventListener("click", loadResearchResultsLedger);
}

function campaignFormFields() {
  return {
    campaign: document.querySelector("#campaign-name"),
    symbols: document.querySelector("#campaign-symbols"),
    timeframes: document.querySelector("#campaign-timeframes"),
    strategies: document.querySelector("#campaign-strategies"),
    period: document.querySelector("#campaign-period"),
    depth: document.querySelector("#campaign-depth"),
    brainMode: document.querySelector("#brain-plan-mode"),
  };
}

function restoreCampaignForm() {
  const form = uiPrefs.campaignForm || {};
  if (!uiPrefs.btc4hAutoSearchDefaultApplied) {
    if (!form.symbols || form.symbols === "BTCUSDT,ETHUSDT") form.symbols = "BTCUSDT";
    if (!form.timeframes) form.timeframes = "4h";
    if (!form.strategies || form.strategies === "EmaBounceV2,BreakoutRetestV2") form.strategies = DEFAULT_RESEARCH_STRATEGIES;
    uiPrefs.btc4hAutoSearchDefaultApplied = true;
    uiPrefs.campaignForm = form;
    saveUiPrefs();
  }
  Object.entries(campaignFormFields()).forEach(([key, input]) => {
    if (input && form[key] !== undefined && form[key] !== null && form[key] !== "") input.value = form[key];
  });
}

function persistCampaignForm() {
  const values = {};
  Object.entries(campaignFormFields()).forEach(([key, input]) => {
    if (input) values[key] = input.value;
  });
  uiPrefs.campaignForm = values;
  saveUiPrefs();
}

function setupWorkflowTabs() {
  document.querySelectorAll("[data-workflow-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = button.dataset.workflowTab;
      const group = button.closest(".workflow-page");
      if (!target || !group) return;
      group.querySelectorAll("[data-workflow-tab]").forEach((item) => item.classList.toggle("active", item === button));
      group.querySelectorAll(".workflow-tab-panel").forEach((panel) => {
        panel.hidden = panel.id !== target;
      });
    });
  });
}

function panelBlockFor(panelId) {
  const panel = document.querySelector(`#${panelId}`);
  if (!panel) return null;
  const heading = panel.previousElementSibling?.classList?.contains("page-heading") ? panel.previousElementSibling : null;
  const card = document.createElement("section");
  card.className = "status-card workflow-panel-card";
  if (heading) {
    heading.classList.add("status-card-header");
    card.appendChild(heading);
  }
  card.appendChild(panel);
  return card;
}

function moveWorkflowPanel(panelId, targetId) {
  const target = document.querySelector(`#${targetId}`);
  const card = panelBlockFor(panelId);
  if (target && card) target.appendChild(card);
}

function organizeWorkflowPages() {
  const moves = [
    ["research-candidate-leaderboard-panel", "research-overview"],
    ["research-snapshot-export-panel", "research-overview"],
    ["paper-candidate-comparison-panel", "research-search"],
    ["paper-fast-discovery-panel", "research-search"],
    ["research-multi-strategy-matrix-panel", "research-search"],
    ["research-multi-strategy-optimizer-batch-panel", "research-search"],
    ["research-stability-first-challenger-search-panel", "research-search"],
    ["research-campaign-runner-panel", "research-overview"],
    ["research-autopilot-panel", "research-overview"],
    ["research-paper-candidates-panel", "research-overview"],
    ["research-paper-operator-panel", "research-overview"],
    ["research-candidate-evidence-ledger-panel", "research-overview"],
    ["research-result-diff-panel", "research-overview"],
    ["research-promotion-checklist-v2-panel", "research-overview"],
    ["research-timeframe-preset-search-panel", "research-search"],
    ["research-parameter-robustness-panel", "research-validation"],
    ["research-fee-slippage-stress-panel", "research-validation"],
    ["research-walk-forward-review-panel", "research-validation"],
    ["research-regime-breakdown-panel", "research-validation"],
    ["research-regime-filter-counterfactual-panel", "research-validation"],
    ["research-data-cost-audit-panel", "research-validation"],
    ["research-optimizer-reproducibility-audit-panel", "research-validation"],
    ["research-reproducible-candidate-drilldown-panel", "research-validation"],
    ["research-blocker-analytics-panel", "research-diagnostics"],
    ["paper-signal-diagnostics-panel", "research-diagnostics"],
    ["paper-forward-signal-diagnostics-panel", "research-diagnostics"],
    ["research-signal-replay-report-panel", "research-diagnostics"],
    ["research-strategy-variant-lab-panel", "research-diagnostics"],
    ["research-candidate-deep-compare-panel", "research-diagnostics"],
    ["research-lead-review-panel", "research-diagnostics"],
    ["candidate-review-panel", "research-overview"],
    ["research-candidate-review-report-panel", "research-overview"],
    ["research-evidence-scorecard-panel", "research-overview"],
    ["candidate-stability-panel", "research-overview"],
    ["research-activity-lab-panel", "research-overview"],
    ["paper-control-panel", "research-overview"],
    ["paper-readiness-panel", "research-overview"],
    ["paper-runtime-panel", "research-overview"],
    ["paper-tick-readiness-panel", "research-overview"],
    ["paper-active-observation-panel", "research-overview"],
    ["paper-session-panel", "research-overview"],
    ["paper-observation-report-panel", "research-overview"],
    ["paper-observation-counters-panel", "research-overview"],
    ["paper-observation-targets-panel", "research-overview"],
    ["paper-observation-panel", "research-overview"],
    ["paper-runner-instructions-panel", "research-overview"],
    ["paper-runner-summary-panel", "research-overview"],
    ["paper-run-quality-report-panel", "research-overview"],
    ["paper-session-events-panel", "research-overview"],
    ["paper-session-events-detail-panel", "research-overview"],
    ["paper-session-trades-panel", "research-overview"],
  ];
  moves.forEach(([panelId, targetId]) => moveWorkflowPanel(panelId, targetId));
  const overviewTarget = document.querySelector("#research-overview");
  ["research-search", "research-validation", "research-diagnostics"].forEach((panelId) => {
    const panel = document.querySelector(`#${panelId}`);
    if (overviewTarget && panel) {
      Array.from(panel.children).forEach((child) => overviewTarget.appendChild(child));
    }
  });
  const exportTarget = document.querySelector("#research-export");
  if (exportTarget) {
    exportTarget.innerHTML = `
      <section class="status-card">
        <div class="status-card-header">
          <div>
            <h2>Research Snapshot Export</h2>
            <p>Use the Overview tab to refresh or export the consolidated research snapshot.</p>
          </div>
          <span class="status-badge badge-raw">READ_ONLY</span>
        </div>
        <p class="muted-note">The export panel is shared with Research Overview so the same buttons and IDs keep working.</p>
      </section>
    `;
  }
}

function ensureWorkflowControls() {
  if (!learningInitialized) {
    setupLearningControls();
    learningInitialized = true;
  }
}

function renderWorkflowPage(page) {
  ensureWorkflowControls();
  if (page === "candidate") loadCandidateWorkflowSummary();
  if (page === "paper") loadPaperWorkflowSummary();
  if (page === "research") {
    loadResearchWorkflowSummary();
    if (window.location.pathname === "/research/paper-review") {
      loadResearchPaperCandidates();
      loadResearchPaperOperator();
      window.setTimeout(() => document.querySelector("#research-paper-candidates-panel")?.scrollIntoView({ block: "start" }), 0);
    }
    if (window.location.pathname === "/research/paper-operator") {
      loadResearchPaperOperator();
      window.setTimeout(() => document.querySelector("#research-paper-operator-panel")?.scrollIntoView({ block: "start" }), 0);
    }
  }
}

function statusBadgeClass(status) {
  const value = String(status || "").toUpperCase();
  if (["PASS", "READY", "GOOD", "OK", "HIGH", "CURRENT"].includes(value)) return "badge-pass";
  if (["WATCH", "TOO_EARLY", "MEDIUM", "RESEARCH_MORE", "READY_FOR_LONGER_PAPER", "AGING", "INCOMPLETE"].includes(value)) return "badge-watch";
  if (["FAIL", "BLOCKED", "DEGRADED", "INVALID", "LOW", "KEEP_BASELINE", "STALE", "MISSING"].includes(value)) return "badge-fail";
  if (["RUNNING", "PAPER_ENABLED", "ENABLED"].includes(value)) return "badge-running";
  return "badge-raw";
}

function statusBadge(status) {
  const label = status || "NOT_CHECKED";
  return `<span class="status-badge ${statusBadgeClass(label)}">${escapeHtml(label)}</span>`;
}

function freshnessLabel(item) {
  if (!item) return "-";
  const status = item.status || "-";
  const age = item.ageHours ?? item.latestClosedCandleAgeHours;
  if (age === null || age === undefined || age === "") return status;
  return `${status} · ${formatMaybeNumber(age)}h`;
}

function freshnessWarningList(items) {
  return (items || [])
    .filter((item) => item && ["AGING", "STALE", "MISSING"].includes(String(item.status || "").toUpperCase()))
    .map((item) => item.message || `${item.label || "Freshness"} is ${freshnessLabel(item)}.`);
}

function workflowCard(title, status, summary, metrics = [], action = "") {
  const metricHtml = metrics.map((item) => `
    <div class="metric-item"><span>${escapeHtml(item.label)}</span><strong>${escapeHtml(String(item.value ?? "-"))}</strong></div>
  `).join("");
  return `
    <section class="status-card">
      <div class="status-card-header">
        <div>
          <h2>${escapeHtml(title)}</h2>
          <p>${escapeHtml(summary || "")}</p>
        </div>
        ${statusBadge(status)}
      </div>
      ${metricHtml ? `<div class="metric-strip">${metricHtml}</div>` : ""}
      ${action ? `<div class="action-row">${action}</div>` : ""}
    </section>
  `;
}

async function safeDashboardGet(url) {
  try {
    return { ok: true, payload: await apiGet(url) };
  } catch (error) {
    return { ok: false, error: error.message, payload: null };
  }
}

function primaryCandidateMarket(candidate) {
  const active = (candidate?.activeSymbols || candidate?.activeMarkets || [])[0] || {};
  return {
    symbol: active.symbol || candidate?.symbol || "-",
    timeframe: active.interval || active.timeframe || candidate?.timeframe || candidate?.interval || "-",
  };
}

function dashboardNextAction(results) {
  const paperStatus = results.paperStatus?.payload || {};
  const quality = results.quality?.payload?.quality || {};
  const review = results.review?.payload || {};
  const report = results.observation?.payload || {};
  const handbrake = paperStatus.handbrake || {};
  if (handbrake.state === "PAPER_RECOVERY") return { action: "Handbrake: paper recovery", status: "BLOCKED", reason: handbrake.reason || "Real trading is blocked until paper recovery passes." };
  if (handbrake.state === "READY_FOR_MANUAL_RESUME") return { action: "Review handbrake resume", status: "READY", reason: handbrake.reason || "Paper recovery passed; manual approval required." };
  if (paperStatus.realTradingEnabled) return { action: "Do not enable real trading", status: "BLOCKED", reason: "Real trading safety flag is not false." };
  if (quality.status === "DEGRADED" || quality.status === "INVALID") return { action: "Investigate paper run quality", status: quality.status, reason: quality.recommendation?.reason || "Paper evidence reliability needs review." };
  if (report.verdict?.status === "READY_FOR_REVIEW" || review.verdict?.action === "READY_FOR_LONGER_PAPER") return { action: "Review longer paper observation", status: "READY", reason: "Paper/research evidence is ready for review, not automatic action." };
  if (review.verdict?.action === "RESEARCH_MORE") return { action: "Research more candidates", status: "WATCH", reason: review.verdict.reason || "No replacement is ready." };
  if (paperStatus.paperEnabled) return { action: "Continue paper observation", status: "RUNNING", reason: "Paper is enabled in the selected runtime context." };
  return { action: "Keep baseline", status: "DISABLED", reason: "Paper is disabled here and no replacement is eligible." };
}

async function renderDashboardPage() {
  loadBrainPlan();
  loadResumableCampaignStatus();
  loadBrainLoopStatus();
}

async function loadWorkflowDashboard(force = false) {
  const host = document.querySelector("#dashboard-status-cards");
  if (!host) return;
  if (force || !host.dataset.loaded) host.innerHTML = `<div class="status-card"><p class="pane-status">Loading dashboard workflow...</p></div>`;
  const entries = await Promise.all([
    safeDashboardGet("/api/candidate/current"),
    safeDashboardGet("/api/paper/status"),
    safeDashboardGet("/api/paper/runtime-status"),
    safeDashboardGet("/api/paper/observation-report"),
    safeDashboardGet("/api/paper/run-quality-report"),
    safeDashboardGet("/api/research/candidate-review-report"),
    safeDashboardGet("/api/paper/active-signal-diagnostics"),
  ]);
  const results = {
    candidate: entries[0],
    paperStatus: entries[1],
    runtime: entries[2],
    observation: entries[3],
    quality: entries[4],
    review: entries[5],
    signal: entries[6],
  };
  const candidatePayload = results.candidate.payload || {};
  const candidate = candidatePayload.candidate || candidatePayload.current || candidatePayload;
  const evidence = candidate.evidenceStatus || {};
  const market = primaryCandidateMarket(candidate);
  const paperStatus = results.paperStatus.payload || {};
  const runtime = results.runtime.payload || {};
  const observation = results.observation.payload || {};
  const quality = results.quality.payload || {};
  const review = results.review.payload || {};
  const signal = results.signal.payload || {};
  const signalDiag = signal.diagnostics || signal;
  const handbrake = paperStatus.handbrake || {};
  const handbrakeState = handbrake.state || "ARMED";
  const handbrakeBlocked = handbrakeState === "PAPER_RECOVERY";
  const handbrakeReady = handbrakeState === "READY_FOR_MANUAL_RESUME";
  const freshness = runtime.operationalFreshness || {};
  const freshnessWarnings = freshnessWarningList([
    { label: "Paper state", ...(freshness.paperState || {}) },
    { label: "Last tick", ...(freshness.lastTick || {}) },
    { label: "Active market data", ...(freshness.activeMarketData || {}) },
  ]);
  const next = dashboardNextAction(results);
  const failures = Object.entries(results).filter(([, result]) => !result.ok).map(([key, result]) => `${key}: ${result.error}`);
  host.dataset.loaded = "true";
  host.innerHTML = `
    ${workflowCard("Current Candidate", evidence.status || review.verdict?.action || candidatePayload.status || "ACTIVE", `${candidate.strategy || "-"} ${market.symbol} ${market.timeframe}`, [
      { label: "Strategy", value: candidate.strategy || "-" },
      { label: "Market", value: `${market.symbol} ${market.timeframe}` },
      { label: "Evidence", value: evidence.status || "-" },
      { label: "Config warnings", value: (candidate.configWarnings || []).length || 0 },
    ], `<a class="small-action-button" href="/research" data-route="research">Open Research</a>`)}
    ${workflowCard("Paper Status", paperStatus.paperEnabled ? "PAPER_ENABLED" : "DISABLED", runtime.initialized ? "Runtime initialized for active market." : "Runtime may need review before paper actions.", [
      { label: "Paper", value: paperStatus.paperEnabled ? "enabled" : "disabled" },
      { label: "Initialized", value: runtime.initialized ? "yes" : "no" },
      { label: "Last tick", value: runtime.lastTick?.updatedAt || "-" },
    ], `<a class="small-action-button" href="/research" data-route="research">Open Research</a>`)}
    ${workflowCard("Freshness", freshness.activeMarketData?.status || freshness.paperState?.status || "NOT_CHECKED", freshnessWarnings[0] || "Paper state, active data, and tick timing are current enough for review.", [
      { label: "Paper state", value: freshnessLabel(freshness.paperState) },
      { label: "Last tick", value: freshnessLabel(freshness.lastTick) },
      { label: "Active data", value: freshnessLabel(freshness.activeMarketData) },
    ], `<a class="small-action-button" href="/ops" data-route="ops">Open Ops</a>`)}
    ${workflowCard("Real Trading Safety", paperStatus.realTradingEnabled ? "BLOCKED" : "DISABLED", paperStatus.realTradingEnabled ? "Real trading flag is not false." : "Real trading is disabled.", [
      { label: "realTradingEnabled", value: String(Boolean(paperStatus.realTradingEnabled)) },
      { label: "Paper clone", value: "separate" },
      { label: "Handbrake", value: handbrakeState },
      { label: "Loss streak", value: handbrake.metrics?.lossStreak ?? "-" },
    ])}
    ${workflowCard("Handbrake", handbrakeBlocked ? "BLOCKED" : handbrakeReady ? "READY" : handbrakeState, handbrake.reason || "Handbrake monitors loss streak, drawdown, and recent paper/live performance.", [
      { label: "Recent avg PnL", value: handbrake.metrics?.recentAveragePnl ?? "-" },
      { label: "Drawdown", value: handbrake.metrics?.drawdownPct !== undefined ? `${handbrake.metrics.drawdownPct}%` : "-" },
      { label: "Recovery PF", value: handbrake.metrics?.recoveryProfitFactor ?? "-" },
      { label: "Manual resume", value: handbrake.rules?.requireManualResume === false ? "no" : "yes" },
    ])}
    ${workflowCard("Latest Signal", signalDiag.signal || signalDiag.action || "HOLD", signalDiag.reason || signalDiag.primaryBlocker || "No actionable active-market signal returned.", [
      { label: "Primary blocker", value: signalDiag.primaryBlocker || "-" },
      { label: "Signal", value: signalDiag.signal || signalDiag.action || "HOLD" },
    ])}
    ${workflowCard("Research Decision", review.verdict?.action || review.recommendation?.action || "KEEP_BASELINE", review.verdict?.reason || review.recommendation?.reason || "No replacement candidate is currently promoted from research.", [
      { label: "Winner", value: review.comparison?.winner || "-" },
      { label: "Eligible", value: String(Boolean(review.replacementEligibility?.eligible)) },
    ], `<a class="small-action-button" href="/research" data-route="research">Open Research</a>`)}
    ${workflowCard("Paper Progress", quality.quality?.status || observation.verdict?.status || "NOT_CHECKED", quality.quality?.recommendation?.reason || observation.verdict?.summary || "Refresh paper quality after a run finishes.", [
      { label: "Ticks", value: observation.evidence?.ticksObserved ?? observation.runnerTicksRun ?? "-" },
      { label: "Signals", value: observation.evidence?.signalsObserved ?? "-" },
      { label: "Closed", value: observation.evidence?.closedTrades ?? "-" },
      { label: "Trust", value: quality.quality?.evidenceTrust || "-" },
    ], `<a class="small-action-button" href="/research" data-route="research">Review Evidence</a>`)}
    ${workflowCard("Next Action", next.status, next.action, [
      { label: "Reason", value: next.reason },
    ])}
    ${failures.length ? workflowCard("Dashboard Fetch Notes", "WATCH", "Some dashboard cards could not refresh.", failures.slice(0, 4).map((failure, index) => ({ label: `Issue ${index + 1}`, value: failure }))) : ""}
  `;
}

function campaignRequestPayload() {
  persistCampaignForm();
  const depth = document.querySelector("#campaign-depth")?.value || "focused";
  const depthSettings = {
    quick: { maxCandidates: 80, maxCombosPerStrategy: 60, topN: 20, timeoutSeconds: 3600, runtimeBudgetSeconds: 3400 },
    focused: { maxCandidates: 240, maxCombosPerStrategy: 180, topN: 50, timeoutSeconds: 10800, runtimeBudgetSeconds: 10500 },
    deep: { maxCandidates: 300, maxCombosPerStrategy: 250, topN: 60, timeoutSeconds: 21600, runtimeBudgetSeconds: 21000 },
  }[depth] || {};
  return {
    campaign: document.querySelector("#campaign-name")?.value || "promising-4h",
    symbols: document.querySelector("#campaign-symbols")?.value || "BTCUSDT",
    timeframes: document.querySelector("#campaign-timeframes")?.value || "4h",
    strategies: document.querySelector("#campaign-strategies")?.value || DEFAULT_RESEARCH_STRATEGIES,
    period: document.querySelector("#campaign-period")?.value || "1460d",
    limit: "period",
    clearStop: true,
    ...depthSettings,
  };
}

async function loadBrainPlan() {
  const host = document.querySelector("#brain-plan-panel");
  if (!host) return;
  const button = document.querySelector("#brain-plan-refresh");
  const mode = encodeURIComponent(document.querySelector("#brain-plan-mode")?.value || "balanced");
  const depth = encodeURIComponent(document.querySelector("#campaign-depth")?.value || "focused");
  const symbols = encodeURIComponent(document.querySelector("#campaign-symbols")?.value || "BTCUSDT");
  const timeframes = encodeURIComponent(document.querySelector("#campaign-timeframes")?.value || "4h");
  try {
    button?.classList.add("is-loading");
    host.innerHTML = `<p class="pane-status">Thinking through the next safe campaign...</p>`;
    const payload = await apiGet(`/api/research/brain-plan?mode=${mode}&depth=${depth}&maxJobs=8&symbols=${symbols}&timeframes=${timeframes}`);
    lastBrainPlanPayload = payload;
    host.innerHTML = renderBrainPlan(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Brain plan failed: ${escapeHtml(error.message)}</p>`;
  } finally {
    button?.classList.remove("is-loading");
  }
}

function applyBrainPlan() {
  const payload = lastBrainPlanPayload;
  const plan = payload?.campaignPayload;
  const host = document.querySelector("#brain-plan-panel");
  if (!plan) {
    if (host) host.innerHTML = `<p class="pane-status">Load a brain plan first.</p>`;
    return;
  }
  const fields = {
    "#campaign-name": plan.campaign,
    "#campaign-symbols": plan.symbols,
    "#campaign-timeframes": plan.timeframes,
    "#campaign-strategies": plan.strategies,
    "#campaign-period": plan.period,
  };
  Object.entries(fields).forEach(([selector, value]) => {
    const input = document.querySelector(selector);
    if (input && value !== undefined && value !== null) input.value = value;
  });
  persistCampaignForm();
  document.querySelector("#brain-plan-apply")?.classList.add("is-applied");
  if (host) host.innerHTML = renderBrainPlan({ ...payload, applied: true });
  loadResumableCampaignStatus();
}

function renderBrainPlan(payload) {
  const plan = payload.campaignPayload || {};
  const rows = (payload.selectedJobs || []).slice(0, 10).map((job) => {
    const metrics = job.metrics || {};
    return `
      <tr>
        <td>${escapeHtml(job.bucket || "-")}</td>
        <td title="${escapeHtml(job.strategy || "-")}">${escapeHtml(shortStrategyName(job.strategy || "-"))}</td>
        <td>${escapeHtml(job.symbol || "-")} ${escapeHtml(job.timeframe || "")}</td>
        <td class="${Number(metrics.returnPct || 0) >= 0 ? "positive" : "negative"}">${metrics.returnPct === null || metrics.returnPct === undefined ? "-" : `${formatSigned(metrics.returnPct)}%`}</td>
        <td>${formatEndEquity(metrics.returnPct, metrics.endEquity)}</td>
        <td>${metrics.profitFactor === null || metrics.profitFactor === undefined ? "-" : formatNumber(metrics.profitFactor)}</td>
        <td>${metrics.trades ?? "-"}</td>
        <td>${escapeHtml(job.reason || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const steps = (payload.nextSteps || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  return `
    <div class="metric-grid">
      <div class="metric"><span>Mode</span><strong>${escapeHtml(payload.mode || "-")}</strong></div>
      <div class="metric"><span>Evidence rows</span><strong>${payload.ledgerSummary?.totalRecords ?? 0}</strong></div>
      <div class="metric"><span>Candidate rows</span><strong>${payload.candidateCount ?? 0}</strong></div>
      <div class="metric"><span>Applied</span><strong>${payload.applied ? "Yes" : "No"}</strong></div>
      <div class="metric"><span>Campaign</span><strong>${escapeHtml(plan.campaign || "-")}</strong></div>
      <div class="metric"><span>Base</span><strong>${escapeHtml(payload.campaignBaseName || "-")}</strong></div>
      <div class="metric"><span>Symbols</span><strong>${escapeHtml(plan.symbols || "-")}</strong></div>
      <div class="metric"><span>Timeframes</span><strong>${escapeHtml(plan.timeframes || "-")}</strong></div>
      <div class="metric"><span>Strategies</span><strong>${escapeHtml(plan.strategies || "-")}</strong></div>
      <div class="metric"><span>Combos</span><strong>${plan.maxCombosPerStrategy ?? "-"}</strong></div>
    </div>
    ${warnings ? `<ul class="ledger-notes">${warnings}</ul>` : ""}
    <div class="wide-table-wrap">
      <table class="trade-table brain-plan-table compact-table">
        <thead><tr><th>Bucket</th><th>Strat</th><th>Market</th><th>Return</th><th>$10k end</th><th>PF</th><th>Trades</th><th>Why</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="8">No brain-plan rows selected.</td></tr>`}</tbody>
      </table>
    </div>
    <pre class="copy-command">${escapeHtml(payload.command || "")}</pre>
    ${steps ? `<ol class="brain-plan-steps">${steps}</ol>` : ""}
    <p class="modal-note">Brain Plan is research-only. Apply fills the form; Run Campaign starts or continues one campaign. Pause Campaign stops before the next job.</p>
  `;
}

async function loadResumableCampaignStatus(options = {}) {
  const quiet = Boolean(options.quiet);
  const schedule = options.schedule !== false;
  const host = document.querySelector("#campaign-status-panel");
  if (!host) return;
  const campaign = encodeURIComponent(document.querySelector("#campaign-name")?.value || "promising-4h");
  try {
    if (!quiet) host.innerHTML = `<p class="pane-status">Loading strategy finder status...</p>`;
    const payload = await apiGet(`/api/research/resumable-campaign/status?campaign=${campaign}`);
    host.innerHTML = renderResumableCampaignStatus(payload);
    if (schedule) updateStrategyFinderPolling();
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Strategy finder status failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function startResumableCampaign() {
  const host = document.querySelector("#campaign-status-panel");
  const button = document.querySelector("#campaign-start");
  if (host) host.innerHTML = `<p class="pane-status">Starting strategy finder in the background...</p>`;
  try {
    button?.classList.add("is-loading");
    const payload = await apiPost("/api/research/resumable-campaign/start", campaignRequestPayload());
    if (host) host.innerHTML = renderResumableCampaignStatus(payload);
    updateStrategyFinderPolling();
  } catch (error) {
    if (host) host.innerHTML = `<p class="pane-status">Could not start strategy finder: ${escapeHtml(error.message)}</p>`;
  } finally {
    button?.classList.remove("is-loading");
  }
}

async function stopResumableCampaign() {
  const host = document.querySelector("#campaign-status-panel");
  const button = document.querySelector("#campaign-stop");
  if (host) host.innerHTML = `<p class="pane-status">Safe pause requested. The current optimizer job can finish; no new campaign job should start after that.</p>`;
  try {
    button?.classList.add("is-loading");
    const payload = await apiPost("/api/research/resumable-campaign/stop", { campaign: document.querySelector("#campaign-name")?.value || "promising-4h" });
    if (host) host.innerHTML = renderResumableCampaignStatus(payload);
    updateStrategyFinderPolling();
  } catch (error) {
    if (host) host.innerHTML = `<p class="pane-status">Could not request safe pause: ${escapeHtml(error.message)}</p>`;
  } finally {
    button?.classList.remove("is-loading");
  }
}

function renderResumableCampaignStatus(payload) {
  const counts = payload.counts || {};
  const settings = payload.settings || {};
  updateCampaignActionButtons(payload);
  const stateLabel = payload.running ? "Running" : payload.stopRequested ? "Pausing" : payload.pendingJobs ? "Ready" : "Complete";
  const stateClass = payload.running ? "badge-running" : payload.stopRequested ? "badge-watch" : payload.pendingJobs ? "badge-raw" : "badge-pass";
  const activeJob = (payload.jobs || payload.recentJobs || []).find((job) => String(job.status || "").toUpperCase() === "RUNNING");
  const nextJob = payload.nextJob || {};
  const progress = Number(payload.totalJobs || 0) ? Math.max(0, Math.min(100, ((Number(payload.totalJobs || 0) - Number(payload.pendingJobs || 0)) / Number(payload.totalJobs || 1)) * 100)) : 0;
  const actionText = payload.stopRequested
    ? "Safe pause is armed. The current optimizer job may finish, then the campaign runner should stop before the next job."
    : payload.running
      ? "Campaign runner is active in the background."
      : payload.pendingJobs
        ? "Campaign is ready to continue."
        : "Campaign has no pending jobs.";
  const recent = (payload.jobs || payload.recentJobs || []).map((job) => {
    const result = job.result || {};
    return `
    <tr>
      <td>${escapeHtml(job.status || "-")}</td>
      <td>${escapeHtml(job.strategy || "-")}</td>
      <td>${escapeHtml(job.symbol || "-")} ${escapeHtml(job.timeframe || "")}</td>
      <td>${job.attempts ?? 0}</td>
      <td class="${Number(result.returnPct || 0) >= 0 ? "positive" : "negative"}">${result.returnPct === null || result.returnPct === undefined ? "-" : `${formatSigned(result.returnPct)}%`}</td>
      <td>${formatEndEquity(result.returnPct, result.endEquity)}</td>
      <td>${result.profitFactor === null || result.profitFactor === undefined ? "-" : formatNumber(result.profitFactor)}</td>
      <td>${result.drawdownPct === null || result.drawdownPct === undefined ? "-" : `${formatNumber(result.drawdownPct)}%`}</td>
      <td>${result.trades ?? "-"}</td>
      <td>${escapeHtml(formatCompactDateTime(job.finishedAt || job.startedAt))}</td>
      <td>${escapeHtml(job.savedReport || "-")}</td>
    </tr>
  `;
  }).join("");
  return `
    <div class="finder-status-summary">
      <div class="finder-status-main">
        <span class="status-badge ${stateClass}">${stateLabel}</span>
        <strong>${escapeHtml(payload.campaign || document.querySelector("#campaign-name")?.value || "Campaign")}</strong>
        <span>${escapeHtml(actionText)}</span>
      </div>
      <div class="finder-progress" aria-label="Campaign progress"><span style="width: ${progress}%"></span></div>
    </div>
    <div class="metric-grid">
      <div class="metric"><span>Status</span><strong><span class="status-badge ${stateClass}">${stateLabel}</span></strong></div>
      <div class="metric"><span>Pending</span><strong>${payload.pendingJobs ?? 0}/${payload.totalJobs ?? 0}</strong></div>
      <div class="metric"><span>Done</span><strong>${counts.DONE || 0}</strong></div>
      <div class="metric"><span>Failed</span><strong>${counts.FAILED || 0}</strong></div>
      <div class="metric"><span>Active job</span><strong>${escapeHtml(activeJob ? `${shortStrategyName(activeJob.strategy || "-")} ${activeJob.symbol || ""} ${activeJob.timeframe || ""}` : "-")}</strong></div>
      <div class="metric"><span>Next job</span><strong>${escapeHtml(nextJob.strategy ? `${shortStrategyName(nextJob.strategy)} ${nextJob.symbol || ""} ${nextJob.timeframe || ""}` : "-")}</strong></div>
      <div class="metric"><span>Symbols</span><strong>${escapeHtml((settings.symbols || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Strategies</span><strong>${escapeHtml((settings.strategies || []).join(", ") || "-")}</strong></div>
    </div>
    <p class="modal-note">${escapeHtml(payload.message || (payload.running ? "Optimizer is running in the background." : payload.nextJob ? `Next: ${payload.nextJob.strategy} ${payload.nextJob.symbol} ${payload.nextJob.timeframe}` : "No pending jobs."))}</p>
    <div class="wide-table-wrap">
      <table class="trade-table campaign-job-table">
        <thead><tr><th>Status</th><th>Strategy</th><th>Market</th><th>Attempts</th><th>Return</th><th>$10k end</th><th>PF</th><th>DD</th><th>Trades</th><th>Time</th><th>Saved report</th></tr></thead>
        <tbody>${recent || `<tr><td colspan="11">No campaign jobs yet.</td></tr>`}</tbody>
      </table>
    </div>
    <p class="modal-note">State: ${escapeHtml(payload.statePath || "-")} · Stop file: ${escapeHtml(payload.stopFile || "-")}</p>
  `;
}

function updateCampaignActionButtons(payload) {
  const start = document.querySelector("#campaign-start");
  const stop = document.querySelector("#campaign-stop");
  start?.classList.toggle("is-running", Boolean(payload.running));
  stop?.classList.toggle("is-pausing", Boolean(payload.running && payload.stopRequested));
  start?.classList.toggle("is-complete", !payload.running && !payload.stopRequested && Number(payload.pendingJobs || 0) === 0 && Number(payload.totalJobs || 0) > 0);
}

async function loadBrainLoopStatus(options = {}) {
  const schedule = options.schedule !== false;
  const host = document.querySelector("#brain-loop-status-panel");
  if (!host) return;
  try {
    const payload = await apiGet("/api/research/brain-loop/status");
    host.innerHTML = renderBrainLoopStatus(payload);
    updateBrainLoopButtons(payload);
    if (schedule) updateStrategyFinderPolling();
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Auto search status failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function startBrainLoop() {
  const host = document.querySelector("#brain-loop-status-panel");
  const button = document.querySelector("#brain-loop-start");
  const mode = document.querySelector("#brain-plan-mode")?.value || "balanced";
  const depth = document.querySelector("#campaign-depth")?.value || "focused";
  const symbols = document.querySelector("#campaign-symbols")?.value || "BTCUSDT";
  const timeframes = document.querySelector("#campaign-timeframes")?.value || "4h";
  if (host) host.innerHTML = `<p class="pane-status">Starting autonomous research loop...</p>`;
  try {
    button?.classList.add("is-loading");
    const payload = await apiPost("/api/research/brain-loop/start", { mode, depth, symbols, timeframes, jobsPerCampaign: 12, maxRounds: 0, discoveryEveryRounds: 1, discoveryDays: 1095, discoveryTop: 40 });
    if (host) host.innerHTML = renderBrainLoopStatus(payload);
    updateBrainLoopButtons(payload);
    loadResumableCampaignStatus();
  } catch (error) {
    if (host) host.innerHTML = `<p class="pane-status">Could not start auto search: ${escapeHtml(error.message)}</p>`;
  } finally {
    button?.classList.remove("is-loading");
  }
}

async function stopBrainLoop() {
  const host = document.querySelector("#brain-loop-status-panel");
  const button = document.querySelector("#brain-loop-stop");
  if (host) host.innerHTML = `<p class="pane-status">Stop Auto requested. Auto Search will stop before launching another campaign; the current campaign is also being safe-paused.</p>`;
  try {
    button?.classList.add("is-loading");
    const payload = await apiPost("/api/research/brain-loop/stop", {});
    if (host) host.innerHTML = renderBrainLoopStatus(payload);
    updateBrainLoopButtons(payload);
    loadResumableCampaignStatus();
    updateStrategyFinderPolling();
  } catch (error) {
    if (host) host.innerHTML = `<p class="pane-status">Could not stop auto search: ${escapeHtml(error.message)}</p>`;
  } finally {
    button?.classList.remove("is-loading");
  }
}

function updateBrainLoopButtons(payload) {
  document.querySelector("#brain-loop-start")?.classList.toggle("is-running", Boolean(payload.running));
  document.querySelector("#brain-loop-stop")?.classList.toggle("is-pausing", Boolean(payload.running && payload.stopRequested));
}

function renderBrainLoopStatus(payload) {
  const campaign = payload.currentCampaignStatus || {};
  const loopLabel = payload.running ? (payload.stopRequested ? "Stopping" : "Running") : payload.stopRequested ? "Paused" : "Stopped";
  const loopClass = payload.running ? "badge-running" : payload.stopRequested ? "badge-watch" : "badge-raw";
  const campaignLabel = campaign.running ? (campaign.stopRequested ? "Pausing" : "Running") : campaign.stopRequested ? "Pause armed" : campaign.pendingJobs ? "Ready" : campaign.totalJobs ? "Complete" : "No campaign";
  const campaignClass = campaign.running ? "badge-running" : campaign.stopRequested ? "badge-watch" : campaign.pendingJobs ? "badge-raw" : "badge-pass";
  const activeJob = (campaign.jobs || campaign.recentJobs || []).find((job) => String(job.status || "").toUpperCase() === "RUNNING");
  const doneJobs = Number((campaign.counts || {}).DONE || 0);
  const totalJobs = Number(campaign.totalJobs || 0);
  const pendingJobs = Number(campaign.pendingJobs || 0);
  const progressText = totalJobs ? `${doneJobs}/${totalJobs} done, ${pendingJobs} pending` : "-";
  const campaignName = campaign.campaign || payload.currentRound?.campaign || payload.lastRound?.campaign || "-";
  const market = `${payload.symbols || "BTCUSDT"} ${payload.timeframes || "4h"}`;
  const discovery = payload.discovery || {};
  const currentDiscovery = payload.currentDiscovery || {};
  const lastDiscovery = payload.lastDiscovery || {};
  const discoveryTop = (currentDiscovery.top || lastDiscovery.top || [])[0] || {};
  const discoveryLabel = discovery.enabled === false ? "Off" : `Every ${discovery.everyRounds || 1} round`;
  const discoveryText = currentDiscovery.status
    ? `${currentDiscovery.status} ${currentDiscovery.symbol || ""} ${currentDiscovery.timeframe || ""}`
    : lastDiscovery.savedPath
      ? `${formatCompactDateTime(lastDiscovery.finishedAt)} ${lastDiscovery.symbol || ""} ${lastDiscovery.timeframe || ""}`
      : "-";
  const discoveryBestText = discoveryTop.pattern
    ? `${discoveryTop.pattern} ${discoveryTop.side || ""} ${formatSigned(discoveryTop.totalReturnPct || discoveryTop.test?.totalReturnPct || 0)}%`
    : "-";
  const stopText = payload.stopRequested
    ? "Stop request received. Auto Search will not launch another campaign, and the active campaign has been asked to safe-pause."
    : payload.running
      ? "Auto Search is choosing and running resumable campaigns."
      : "Auto Search is idle.";
  const rounds = (payload.recentRounds || []).map((round) => renderBrainLoopRoundRow(round)).join("");
  return `
    <div class="auto-search-strip">
      <div class="auto-search-title">
        <span class="status-badge ${loopClass}">${loopLabel}</span>
        <strong>Auto Search</strong>
        <span>${escapeHtml(market)}</span>
      </div>
      <div class="auto-search-facts">
        <span><b>Campaign</b> ${escapeHtml(campaignName)}</span>
        <span><b>State</b> <span class="status-badge ${campaignClass}">${campaignLabel}</span></span>
        <span><b>Progress</b> ${escapeHtml(progressText)}</span>
        <span><b>Now</b> ${escapeHtml(activeJob ? `${shortStrategyName(activeJob.strategy || "-")} ${activeJob.symbol || ""} ${activeJob.timeframe || ""}` : "-")}</span>
        <span><b>Rounds</b> ${payload.roundCount ?? 0}</span>
        <span><b>PID</b> ${payload.running ? payload.pid || "-" : "-"}</span>
        <span><b>Stop</b> ${payload.stopRequested ? "armed" : "off"}</span>
        <span><b>Discovery</b> ${escapeHtml(discoveryLabel)}</span>
        <span><b>Last discovery</b> ${escapeHtml(discoveryText)}</span>
        <span><b>Discovery best</b> ${escapeHtml(discoveryBestText)}</span>
      </div>
    </div>
    <p class="modal-note compact-note">${escapeHtml(stopText)}</p>
    <div class="wide-table-wrap">
      <table class="trade-table brain-plan-table compact-table auto-search-round-table">
        <thead><tr><th>Status</th><th>Campaign</th><th>Result / Change / Params</th><th>Jobs</th><th>Time</th></tr></thead>
        <tbody>${rounds || `<tr><td colspan="5">No loop rounds yet.</td></tr>`}</tbody>
      </table>
    </div>
    <p class="modal-note">State: ${escapeHtml(payload.statePath || "-")} · Stop file: ${escapeHtml(payload.stopFile || "-")}</p>
  `;
}

function renderBrainLoopRoundRow(round) {
  const summary = round.resultSummary || {};
  const best = summary.best || {};
  const hasReturn = best.returnPct !== null && best.returnPct !== undefined;
  const delta = best.returnDeltaPct;
  const deltaClass = Number(delta || 0) > 0 ? "positive" : Number(delta || 0) < 0 ? "negative" : "";
  const sampleWarning = best.sampleWarning || "";
  const bestText = hasReturn
    ? `${shortStrategyName(best.strategy || "-")} ${formatSigned(best.returnPct)}% PF ${formatNumber(best.profitFactor)} DD ${formatNumber(best.drawdownPct)}% ${best.trades ?? "-"}t${sampleWarning ? " WEAK" : ""}`
    : "-";
  const paramsText = (best.paramsSummary || [])
    .map((item) => `<span class="param-chip">${escapeHtml(item.key)}=${escapeHtml(String(item.value))}</span>`)
    .join("");
  const encodedRound = encodeURIComponent(JSON.stringify(round));
  const bestCell = normalizeResearchReplayRow({
    ...best,
    sourceSearch: round.campaignPayload || {},
    period: round.campaignPayload?.period || best.period || "1095d",
    sourceFile: best.sourceFile || summary.best?.sourceFile || round.resultSummary?.best?.sourceFile,
  });
  const encodedBest = encodeURIComponent(JSON.stringify(bestCell));
  const changeText = delta === null || delta === undefined
    ? "-"
    : `${Number(delta) > 0 ? "+" : ""}${formatNumber(delta, 2)}%${best.bestChanged ? "" : " same"}`;
  const paramChangeText = best.paramChange || "-";
  const changeLabel = sampleWarning ? "Status" : "Change";
  return `
    <tr>
      <td>${escapeHtml(round.status || "-")}</td>
      <td><button type="button" class="ledger-row-button auto-search-round-button" data-brain-round="${encodedRound}">${escapeHtml(round.campaign || "-")}</button></td>
      <td class="auto-search-best-cell">
        <div class="auto-search-result-stack">
          <div class="auto-search-result-line">
            ${hasReturn
              ? `<button type="button" class="ledger-row-button auto-search-result-main ${sampleWarning ? "weak-sample" : Number(best.returnPct || 0) >= 0 ? "positive" : "negative"}" data-research-cell="${encodedBest}">${escapeHtml(bestText)}</button>`
              : `<span class="auto-search-result-main negative">-</span>`}
            <span class="auto-search-result-change ${sampleWarning ? "weak-sample" : deltaClass}">${escapeHtml(changeLabel)} ${escapeHtml(sampleWarning || changeText)}</span>
          </div>
          <div class="auto-search-change-row">
            <span>Param change</span>
            <strong>${escapeHtml(paramChangeText)}</strong>
          </div>
        </div>
        ${paramsText ? `<div class="param-chip-cell auto-search-param-list">${paramsText}</div>` : ""}
      </td>
      <td>${summary.doneJobs ?? 0}/${summary.totalJobs ?? 0}</td>
      <td>${escapeHtml(formatCompactDateTime(round.finishedAt || round.startedAt))}</td>
    </tr>
  `;
}

function renderKeyValueRows(object, emptyText = "No data.") {
  const rows = Object.entries(object || {}).map(([key, value]) => `
    <tr><th>${escapeHtml(key)}</th><td>${escapeHtml(typeof value === "object" ? JSON.stringify(value) : String(value ?? "-"))}</td></tr>
  `).join("");
  return rows || `<tr><td>${escapeHtml(emptyText)}</td></tr>`;
}

function renderBrainRoundJobs(jobs) {
  return (jobs || []).slice(0, 20).map((job) => {
    const metrics = job.metrics || job.result || {};
    const replayCell = normalizeResearchReplayRow({
      ...job,
      ...metrics,
      params: job.params || metrics.params || {},
      sourceSearch: job.sourceSearch || {},
    });
    const encoded = encodeURIComponent(JSON.stringify(replayCell));
    return `
      <tr>
        <td><button type="button" class="ledger-row-button" data-research-cell="${encoded}">${escapeHtml(job.strategy || "-")}</button></td>
        <td>${escapeHtml(job.sourceType || job.status || "-")}</td>
        <td>${escapeHtml(job.symbol || "-")} ${escapeHtml(job.timeframe || "")}</td>
        <td class="${Number(metrics.returnPct || 0) >= 0 ? "positive" : "negative"}">${metrics.returnPct === null || metrics.returnPct === undefined ? "-" : `${formatSigned(metrics.returnPct)}%`}</td>
        <td>${metrics.profitFactor === null || metrics.profitFactor === undefined ? "-" : formatNumber(metrics.profitFactor)}</td>
        <td>${metrics.drawdownPct === null || metrics.drawdownPct === undefined ? "-" : `${formatNumber(metrics.drawdownPct)}%`}</td>
        <td>${metrics.trades ?? "-"}</td>
        <td>${escapeHtml(job.reason || job.sourceFile || "-")}</td>
      </tr>
    `;
  }).join("");
}

function renderBrainRoundDiscovery(runs) {
  return (runs || []).map((run) => {
    const top = (run.top || [])[0] || {};
    return `
      <tr>
        <td>${escapeHtml(run.status || "-")}</td>
        <td>${escapeHtml(run.symbol || "-")} ${escapeHtml(run.timeframe || "")}</td>
        <td>${escapeHtml(run.viableRows ?? "-")}</td>
        <td>${escapeHtml(top.pattern || "-")}</td>
        <td class="${Number(top.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${top.totalReturnPct === null || top.totalReturnPct === undefined ? "-" : `${formatSigned(top.totalReturnPct)}%`}</td>
        <td>${escapeHtml(run.savedPath || "-")}</td>
      </tr>
    `;
  }).join("");
}

function openBrainLoopRound(button) {
  try {
    const round = JSON.parse(decodeURIComponent(button.dataset.brainRound || "{}"));
    const summary = round.resultSummary || {};
    const best = summary.best || {};
    const plan = round.plan || {};
    const payload = round.campaignPayload || {};
    const jobs = plan.selectedJobs || [];
    const discoveryRuns = plan.discoveryRuns || [];
    openBacktestModal(`
      <div class="metric-grid">
        <div class="metric"><span>Status</span><strong>${escapeHtml(round.status || "-")}</strong></div>
        <div class="metric"><span>Campaign</span><strong>${escapeHtml(round.campaign || "-")}</strong></div>
        <div class="metric"><span>Best</span><strong>${escapeHtml(best.strategy || "-")}</strong></div>
        <div class="metric"><span>Return</span><strong>${best.returnPct === null || best.returnPct === undefined ? "-" : `${formatSigned(best.returnPct)}%`}</strong></div>
        <div class="metric"><span>PF</span><strong>${best.profitFactor === null || best.profitFactor === undefined ? "-" : formatNumber(best.profitFactor)}</strong></div>
        <div class="metric"><span>DD</span><strong>${best.drawdownPct === null || best.drawdownPct === undefined ? "-" : `${formatNumber(best.drawdownPct)}%`}</strong></div>
        <div class="metric"><span>$10k end</span><strong>${formatEndEquity(best.returnPct, best.endEquity)}</strong></div>
        <div class="metric"><span>Jobs</span><strong>${summary.doneJobs ?? 0}/${summary.totalJobs ?? 0}</strong></div>
      </div>
      <h3 class="modal-section-title">Campaign Payload</h3>
      <table class="trade-table"><tbody>${renderKeyValueRows(payload)}</tbody></table>
      <h3 class="modal-section-title">Selected Jobs</h3>
      <table class="trade-table compact-table"><thead><tr><th>Strategy</th><th>Source</th><th>Market</th><th>Return</th><th>PF</th><th>DD</th><th>Trades</th><th>Reason</th></tr></thead><tbody>${renderBrainRoundJobs(jobs) || `<tr><td colspan="8">No selected jobs stored.</td></tr>`}</tbody></table>
      <h3 class="modal-section-title">Discovery Runs</h3>
      <table class="trade-table compact-table"><thead><tr><th>Status</th><th>Market</th><th>Viable</th><th>Top pattern</th><th>Return</th><th>Report</th></tr></thead><tbody>${renderBrainRoundDiscovery(discoveryRuns) || `<tr><td colspan="6">No discovery run attached to this round.</td></tr>`}</tbody></table>
      <h3 class="modal-section-title">Raw Round JSON</h3>
      <pre class="copy-command">${escapeHtml(JSON.stringify(round, null, 2))}</pre>
    `, `${round.campaign || "Auto Search Round"}`);
  } catch (error) {
    openBacktestModal(`<p class="pane-status">${escapeHtml(error.message)}</p>`, "Auto Search round");
  }
}

function strategyFinderShouldPoll() {
  const campaignActive = document.querySelector("#campaign-start")?.classList.contains("is-running")
    || document.querySelector("#campaign-stop")?.classList.contains("is-pausing");
  const loopActive = document.querySelector("#brain-loop-start")?.classList.contains("is-running")
    || document.querySelector("#brain-loop-stop")?.classList.contains("is-pausing");
  return Boolean(campaignActive || loopActive);
}

function updateStrategyFinderPolling() {
  const shouldPoll = strategyFinderShouldPoll();
  if (!shouldPoll && strategyFinderPollTimer) {
    clearInterval(strategyFinderPollTimer);
    strategyFinderPollTimer = null;
    return;
  }
  if (!shouldPoll || strategyFinderPollTimer) return;
  strategyFinderPollTimer = setInterval(async () => {
    if (strategyFinderPollInFlight) return;
    strategyFinderPollInFlight = true;
    try {
      await Promise.all([
        loadResumableCampaignStatus({ quiet: true, schedule: false }),
        loadBrainLoopStatus({ schedule: false }),
      ]);
    } finally {
      strategyFinderPollInFlight = false;
      updateStrategyFinderPolling();
    }
  }, 5000);
}

async function loadResearchResultsMatrix() {
  const host = document.querySelector("#research-results-matrix-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading tested strategy matrix...</p>`;
    const payload = await apiGet("/api/research/results-matrix?fileLimit=120");
    host.innerHTML = renderResearchResultsMatrix(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Results matrix failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function loadResearchChampionBoard() {
  const host = document.querySelector("#research-champion-board-panel");
  if (!host) return;
  const symbol = encodeURIComponent(document.querySelector("#campaign-symbols")?.value || "BTCUSDT");
  const timeframe = encodeURIComponent(document.querySelector("#campaign-timeframes")?.value || "4h");
  try {
    host.innerHTML = `<p class="pane-status">Loading BTC 4h champion board...</p>`;
    const payload = await apiGet(`/api/research/champion-board?symbol=${symbol}&timeframe=${timeframe}&batchLimit=260&leadLimit=80`);
    host.innerHTML = renderResearchChampionBoard(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Champion board failed: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchChampionBoard(payload) {
  const scope = payload.scope || {};
  const champions = Object.values(payload.championsByTimeframe || {}).flat();
  const best = champions[0] || {};
  const active = payload.activeBaseline || {};
  const bestReturn = Number(best.returnPct || 0);
  const activeReturn = Number(active.returnPct || active.totalReturnPct || 0);
  const edge = bestReturn - activeReturn;
  const decision = bestReturn >= 25
    ? "New high-water mark found. Run lead review before considering promotion."
    : edge > 1
      ? "Small edge only. Keep researching, but more identical loops are low-value."
      : "Plateau: current search is mostly repeating the same 21-22% ceiling.";
  const notes = (payload.notes || []).map((note) => `<li>${escapeHtml(note)}</li>`).join("");
  const rows = champions.slice(0, 12).map((row, index) => renderChampionRow(row, index + 1)).join("");
  return `
    <div class="result-decision-strip">
      <span><b>Best</b> ${escapeHtml(best.strategy || "-")} ${best.returnPct === null || best.returnPct === undefined ? "-" : `${formatSigned(best.returnPct)}%`} PF ${best.profitFactor === null || best.profitFactor === undefined ? "-" : formatNumber(best.profitFactor)} DD ${best.maxDrawdownPct === null || best.maxDrawdownPct === undefined ? "-" : `${formatNumber(best.maxDrawdownPct)}%`}</span>
      <span><b>Baseline</b> ${escapeHtml(active.strategy || "-")} ${activeReturn ? `${formatSigned(activeReturn)}%` : "-"}</span>
      <span><b>Decision</b> ${escapeHtml(decision)}</span>
    </div>
    <div class="metric-grid">
      <div class="metric"><span>Scope</span><strong>${escapeHtml(`${scope.symbol || "BTCUSDT"} ${scope.timeframe || "4h"}`)}</strong></div>
      <div class="metric"><span>Reports read</span><strong>${payload.counts?.batchFilesRead ?? 0}</strong></div>
      <div class="metric"><span>Candidate rows</span><strong>${payload.counts?.candidateRows ?? 0}</strong></div>
      <div class="metric"><span>Review needed</span><strong>${(payload.reviewNeeded || []).length}</strong></div>
    </div>
    ${notes ? `<ul class="ledger-notes">${notes}</ul>` : ""}
    <div class="wide-table-wrap">
      <table class="trade-table champion-board-table">
        <thead><tr><th>#</th><th>Strategy</th><th>Return</th><th>$10k end</th><th>PF</th><th>DD</th><th>Trades</th><th>Time</th><th>Key params</th><th>Source</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="10">No champions found for this scope yet.</td></tr>`}</tbody>
      </table>
    </div>
    <p class="modal-note">This board ranks saved optimizer rows for the selected scope. It shows the best stored row per strategy/market, not every sampled parameter combination.</p>
  `;
}

function renderChampionRow(row, index) {
  const params = (row.paramsSummary || []).map((item) => `<span class="param-chip">${escapeHtml(item.key)}=${escapeHtml(String(item.value))}</span>`).join("");
  const encoded = encodeURIComponent(JSON.stringify(normalizeResearchReplayRow(row)));
  return `
    <tr>
      <td>${index}</td>
      <td title="${escapeHtml(row.strategy || "-")}"><button type="button" class="ledger-row-button" data-research-cell="${encoded}">${escapeHtml(row.strategy || "-")}</button></td>
      <td class="${Number(row.returnPct || 0) >= 0 ? "positive" : "negative"}">${row.returnPct === null || row.returnPct === undefined ? "-" : `${formatSigned(row.returnPct)}%`}</td>
      <td>${formatEndEquity(row.returnPct, row.endEquity)}</td>
      <td>${row.profitFactor === null || row.profitFactor === undefined ? "-" : formatNumber(row.profitFactor)}</td>
      <td>${row.maxDrawdownPct === null || row.maxDrawdownPct === undefined ? "-" : `${formatNumber(row.maxDrawdownPct)}%`}</td>
      <td>${row.trades ?? "-"}</td>
      <td>${escapeHtml(formatReportSourceTime(row.source))}</td>
      <td class="param-chip-cell">${params || "-"}</td>
      <td>${escapeHtml(row.source || "-")}</td>
    </tr>
  `;
}

function renderResearchResultsMatrix(payload) {
  const strategies = payload.strategies || [];
  const rows = payload.rows || [];
  const topCells = rows.flatMap((row) => strategies.map((strategy) => row.cells?.[strategy]).filter(Boolean))
    .filter((cell) => Number.isFinite(Number(cell.returnPct)))
    .sort((a, b) => Number(b.returnPct || 0) - Number(a.returnPct || 0))
    .slice(0, 5);
  const bestByMarket = rows.map((row) => {
    const best = strategies.map((strategy) => row.cells?.[strategy]).filter(Boolean)
      .filter((cell) => Number.isFinite(Number(cell.returnPct)))
      .sort((a, b) => Number(b.returnPct || 0) - Number(a.returnPct || 0))[0];
    return best ? { market: `${row.symbol || "-"} ${row.timeframe || "-"}`, best } : null;
  }).filter(Boolean);
  const topKeys = new Map(topCells.map((cell, index) => [`${cell.strategy}|${cell.symbol}|${cell.timeframe}`, index + 1]));
  const header = strategies.map((strategy) => `<th class="strategy-short-header" title="${escapeHtml(strategy)}">${escapeHtml(shortStrategyName(strategy))}</th>`).join("");
  const body = rows.map((row) => `
    <tr>
      <th>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</th>
      ${strategies.map((strategy) => renderResearchMatrixCompactCell(row.cells?.[strategy], topKeys)).join("")}
    </tr>
  `).join("");
  return `
    <div class="metric-grid">
      <div class="metric"><span>Reports read</span><strong>${payload.filesRead ?? 0}</strong></div>
      <div class="metric"><span>Variants</span><strong>${payload.variants ?? 0}</strong></div>
      <div class="metric"><span>Strategies</span><strong>${strategies.length}</strong></div>
    </div>
    <div class="best-market-strip">
      ${bestByMarket.map(({ market, best }) => `
        <span><b>${escapeHtml(market)}</b> ${escapeHtml(shortStrategyName(best.strategy || "-"))} ${formatSigned(best.returnPct || 0)}% PF ${formatNumber(best.profitFactor, 2)} DD ${formatNumber(best.drawdownPct, 1)}%</span>
      `).join("") || `<span class="muted">No timeframe winners yet.</span>`}
    </div>
    <div class="wide-table-wrap">
      <table class="trade-table strategy-matrix-table">
        <thead><tr><th>Market</th>${header}</tr></thead>
        <tbody>${body || `<tr><td colspan="${strategies.length + 1}">No saved optimizer rows found.</td></tr>`}</tbody>
      </table>
    </div>
    <p class="modal-note">Cells show return / PF / drawdown from saved optimizer reports. Click a cell for details and source report.</p>
  `;
}

async function loadResearchResultsLedger() {
  const host = document.querySelector("#research-results-ledger-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading research ledger...</p>`;
    const payload = await apiGet("/api/research/results-ledger?fileLimit=160&rowLimit=220");
    host.innerHTML = renderResearchResultsLedger(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Research ledger failed: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchResultsLedger(payload) {
  const records = payload.records || [];
  const bucketHtml = Object.entries(payload.groupedBuckets || payload.buckets || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, count]) => `<span class="ledger-bucket">${escapeHtml(label)} <strong>${count}</strong></span>`)
    .join("");
  const notes = (payload.plannerNotes || [])
    .map((note) => `<li>${escapeHtml(note)}</li>`)
    .join("");
  const rows = records.slice(0, 60).map((record) => renderLedgerRow(record)).join("");
  return `
    <div class="metric-grid">
      <div class="metric"><span>Raw rows</span><strong>${payload.totalRecords ?? 0}</strong></div>
      <div class="metric"><span>Unique rows</span><strong>${payload.uniqueRecords ?? payload.returnedRecords ?? 0}</strong></div>
      <div class="metric"><span>Shown</span><strong>${payload.returnedRecords ?? 0}</strong></div>
      <div class="metric"><span>Optimizer files</span><strong>${payload.filesRead?.optimizer ?? 0}</strong></div>
      <div class="metric"><span>Lead reviews</span><strong>${payload.filesRead?.lead_review ?? 0}</strong></div>
      <div class="metric"><span>Paper ticks</span><strong>${payload.filesRead?.paper_tick ?? 0}</strong></div>
    </div>
    <div class="ledger-buckets">${bucketHtml || `<span class="muted">No buckets yet.</span>`}</div>
    ${notes ? `<ul class="ledger-notes">${notes}</ul>` : `<p class="modal-note">No planner notes yet.</p>`}
    <div class="wide-table-wrap">
      <table class="trade-table ledger-table">
        <thead><tr><th>Bucket</th><th>Seen</th><th>Source</th><th>Market</th><th>Strategy</th><th>Return</th><th>$10k end</th><th>PF</th><th>DD</th><th>Trades</th><th>Verdict</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="11">No ledger records found.</td></tr>`}</tbody>
      </table>
    </div>
    <p class="modal-note">Ledger rows are grouped by source, market, strategy, params, and metrics. Seen shows repeated evidence from multiple saved campaign files. Click a row for params/source/evidence.</p>
  `;
}

function renderLedgerRow(record) {
  const encoded = encodeURIComponent(JSON.stringify(record));
  const replayEncoded = encodeURIComponent(JSON.stringify(normalizeResearchReplayRow(record)));
  const metrics = record.metrics || {};
  return `
    <tr>
      <td><button type="button" class="ledger-row-button" data-ledger-record="${encoded}">${escapeHtml(record.bucket || "-")}</button></td>
      <td>${Number(record.occurrenceCount || 1) > 1 ? `${record.occurrenceCount}x` : "1x"}</td>
      <td>${escapeHtml(record.sourceType || "-")}</td>
      <td>${escapeHtml(record.symbol || "-")} ${escapeHtml(record.timeframe || "")}</td>
      <td><button type="button" class="ledger-row-button" data-research-cell="${replayEncoded}">${escapeHtml(shortStrategyName(record.strategy || "-"))}</button></td>
      <td class="${Number(metrics.returnPct || 0) >= 0 ? "positive" : "negative"}">${metrics.returnPct === null || metrics.returnPct === undefined ? "-" : `${formatSigned(metrics.returnPct)}%`}</td>
      <td>${formatEndEquity(metrics.returnPct, metrics.endEquity)}</td>
      <td>${metrics.profitFactor === null || metrics.profitFactor === undefined ? "-" : formatNumber(metrics.profitFactor)}</td>
      <td>${metrics.drawdownPct === null || metrics.drawdownPct === undefined ? "-" : `${formatNumber(metrics.drawdownPct)}%`}</td>
      <td>${metrics.trades ?? "-"}</td>
      <td>${escapeHtml(record.verdict || record.reason || "-")}</td>
    </tr>
  `;
}

function openResearchLedgerRecord(button) {
  try {
    const record = JSON.parse(decodeURIComponent(button.dataset.ledgerRecord || "{}"));
    const replayRow = normalizeResearchReplayRow(record);
    const replayEncoded = encodeURIComponent(JSON.stringify(replayRow));
    const metrics = record.metrics || {};
    const evidence = Object.entries(record.evidence || {}).map(([key, value]) => `
      <tr><th>${escapeHtml(key)}</th><td>${escapeHtml(typeof value === "object" ? JSON.stringify(value) : String(value ?? "-"))}</td></tr>
    `).join("");
    const params = Object.entries(record.params || {}).map(([key, value]) => `
      <tr><th>${escapeHtml(key)}</th><td>${escapeHtml(String(value))}</td></tr>
    `).join("");
    openBacktestModal(`
      <div class="metric-grid">
        <div class="metric"><span>Bucket</span><strong>${escapeHtml(record.bucket || "-")}</strong></div>
        <div class="metric"><span>Return</span><strong>${metrics.returnPct === null || metrics.returnPct === undefined ? "-" : `${formatSigned(metrics.returnPct)}%`}</strong></div>
        <div class="metric"><span>$10k end</span><strong>${formatEndEquity(metrics.returnPct, metrics.endEquity)}</strong></div>
        <div class="metric"><span>PF</span><strong>${metrics.profitFactor === null || metrics.profitFactor === undefined ? "-" : formatNumber(metrics.profitFactor)}</strong></div>
        <div class="metric"><span>Trades</span><strong>${metrics.trades ?? "-"}</strong></div>
      </div>
      <table class="trade-table">
        <tbody>
          <tr><th>Source type</th><td>${escapeHtml(record.sourceType || "-")}</td></tr>
          <tr><th>Seen</th><td>${Number(record.occurrenceCount || 1)} time(s)</td></tr>
          <tr><th>Latest at</th><td>${escapeHtml(record.latestAt || record.createdAt || "-")}</td></tr>
          <tr><th>Strategy</th><td>${escapeHtml(record.strategy || "-")}</td></tr>
          <tr><th>Market</th><td>${escapeHtml(record.symbol || "-")} ${escapeHtml(record.timeframe || "-")}</td></tr>
          <tr><th>Period</th><td>${escapeHtml(record.period || "-")}</td></tr>
          <tr><th>Status</th><td>${escapeHtml(record.status || "-")}</td></tr>
          <tr><th>Verdict</th><td>${escapeHtml(record.verdict || "-")}</td></tr>
          <tr><th>Reason</th><td>${escapeHtml(record.reason || "-")}</td></tr>
          <tr><th>Source file</th><td>${escapeHtml(record.sourceFile || "-")}</td></tr>
          <tr><th>Source files counted</th><td>${escapeHtml((record.sourceFiles || []).slice(0, 8).join(", ") || "-")}</td></tr>
        </tbody>
      </table>
      <h3 class="modal-section-title">Evidence</h3>
      <table class="trade-table"><tbody>${evidence || `<tr><td>No evidence fields stored.</td></tr>`}</tbody></table>
      <div class="button-row">
        <button type="button" data-research-replay="${replayEncoded}">Open chart replay</button>
        <button type="button" data-research-test="${replayEncoded}">Copy to Backtest</button>
      </div>
      <h3 class="modal-section-title">Parameters</h3>
      <table class="trade-table"><tbody>${params || `<tr><td>No params stored.</td></tr>`}</tbody></table>
      <h3 class="modal-section-title">Raw JSON</h3>
      <pre class="params-preview">${escapeHtml(JSON.stringify(record, null, 2))}</pre>
    `, `${record.bucket || "Ledger"} ${record.strategy || ""} ${record.symbol || ""} ${record.timeframe || ""}`, "", { replayRow });
  } catch (error) {
    openBacktestModal(`<p class="pane-status">${escapeHtml(error.message)}</p>`, "Ledger record");
  }
}

function shortStrategyName(strategy) {
  const cleaned = String(strategy || "-").replace(/V\d+$/i, "").replace(/\d+m/i, "").replace(/[^A-Za-z0-9]/g, "");
  const initials = cleaned.match(/[A-Z0-9]/g)?.join("") || cleaned;
  return (initials || cleaned || "-").slice(0, 5);
}

function renderResearchMatrixCompactCell(cell, topKeys = new Map()) {
  if (!cell) return `<td class="muted-cell">-</td>`;
  const tone = cell.replacementEligible ? "positive" : cell.status === "ERROR" ? "error" : Number(cell.returnPct || 0) > 0 && Number(cell.profitFactor || 0) >= 1.5 ? "neutral" : "negative";
  const topRank = topKeys.get(`${cell.strategy}|${cell.symbol}|${cell.timeframe}`);
  const topClass = topRank ? "top-return" : "";
  const encoded = encodeURIComponent(JSON.stringify(cell));
  const tooltip = `${topRank ? `Top ${topRank} return · ` : ""}${cell.strategy || "-"} ${cell.symbol || ""} ${cell.timeframe || ""}: return ${formatSigned(cell.returnPct || 0)}%, PF ${formatNumber(cell.profitFactor)}, DD ${formatNumber(cell.drawdownPct)}%, trades ${cell.trades ?? "-"}`;
  return `
    <td>
      <button class="matrix-cell ${tone} ${topClass}" type="button" data-research-cell="${encoded}" title="${escapeHtml(tooltip)}">
        <strong>${formatSigned(cell.returnPct || 0)}%</strong>
        <span>PF ${formatNumber(cell.profitFactor, 2)} DD ${formatNumber(cell.drawdownPct, 1)}%</span>
        ${topRank ? `<em>#${topRank}</em>` : ""}
      </button>
    </td>
  `;
}

function renderResearchMatrixCell(cell) {
  if (!cell) return `<td class="muted-cell">-</td>`;
  const tone = cell.replacementEligible ? "positive" : Number(cell.returnPct || 0) > 0 && Number(cell.profitFactor || 0) >= 1.5 ? "neutral" : "negative";
  const encoded = encodeURIComponent(JSON.stringify(cell));
  return `
    <td>
      <button class="matrix-cell ${tone}" type="button" data-research-cell="${encoded}">
        <strong>${formatSigned(cell.returnPct || 0)}%</strong>
        <span>PF ${formatNumber(cell.profitFactor, 2)} DD ${formatNumber(cell.drawdownPct, 1)}%</span>
      </button>
    </td>
  `;
}

function openResearchMatrixCell(button) {
  try {
    const cell = JSON.parse(decodeURIComponent(button.dataset.researchCell || "{}"));
    const replayRow = normalizeResearchReplayRow(cell);
    const replayEncoded = encodeURIComponent(JSON.stringify(replayRow));
    const params = Object.entries(cell.params || {}).slice(0, 40).map(([key, value]) => `
      <tr><th>${escapeHtml(key)}</th><td>${escapeHtml(String(value))}</td></tr>
    `).join("");
    const encodedCell = encodeURIComponent(JSON.stringify(cell));
    const sourceSearch = cell.sourceSearch || {};
    const planned = cell.plannedCombinations ?? cell.optimizerGrid?.plannedCombinations ?? "-";
    const sampled = cell.sampledCombinations ?? cell.optimizerGrid?.sampledCombinations ?? sourceSearch.maxCombosPerStrategy ?? "-";
    const savedRows = cell.savedRowsForVariant ?? "-";
    const reportCount = cell.sourceReportCount ?? "-";
    const contextNote = `This is the best saved row for this strategy/market in the matrix, not proof that only one parameter set was tested. The optimizer report saved ${savedRows} row(s) for this exact variant from ${reportCount} report(s); this row's grid planned ${planned} combo(s) and sampled/tested ${sampled} combo(s) where that metadata was saved.`;
    openBacktestModal(`
      <div class="metric-grid">
        <div class="metric"><span>Return</span><strong>${formatSigned(cell.returnPct || 0)}%</strong></div>
        <div class="metric"><span>$10k end</span><strong>${formatEndEquity(cell.returnPct, cell.endEquity)}</strong></div>
        <div class="metric"><span>Profit factor</span><strong>${formatNumber(cell.profitFactor)}</strong></div>
        <div class="metric"><span>Drawdown</span><strong>${formatNumber(cell.drawdownPct)}%</strong></div>
        <div class="metric"><span>Trades</span><strong>${cell.trades ?? "-"}</strong></div>
        <div class="metric"><span>Status</span><strong>${escapeHtml(cell.status || "-")}</strong></div>
        <div class="metric"><span>Tier</span><strong>${escapeHtml(cell.tier || "-")}</strong></div>
      </div>
      <table class="trade-table">
        <tbody>
          <tr><th>Strategy</th><td>${escapeHtml(cell.strategy || "-")}</td></tr>
          <tr><th>Market</th><td>${escapeHtml(cell.symbol || "-")} ${escapeHtml(cell.timeframe || "-")}</td></tr>
          <tr><th>Replacement eligible</th><td>${cell.replacementEligible ? "yes" : "no"}</td></tr>
          <tr><th>Reason</th><td>${escapeHtml(cell.reason || "-")}</td></tr>
          <tr><th>Source</th><td>${escapeHtml(cell.sourceFile || "-")}</td></tr>
          <tr><th>Saved rows for this variant</th><td>${escapeHtml(String(savedRows))}</td></tr>
          <tr><th>Source reports for this variant</th><td>${escapeHtml(String(reportCount))}</td></tr>
          <tr><th>Grid planned combos</th><td>${escapeHtml(String(planned))}</td></tr>
          <tr><th>Grid sampled/tested combos</th><td>${escapeHtml(String(sampled))}</td></tr>
          <tr><th>Search period</th><td>${escapeHtml(String(sourceSearch.period || "-"))}</td></tr>
        </tbody>
      </table>
      <p class="modal-note">${escapeHtml(contextNote)}</p>
      <div class="button-row">
        <button type="button" data-research-replay="${replayEncoded}">Open chart replay</button>
        <button type="button" data-research-test="${encodedCell}">Test with these params</button>
      </div>
      <h3 class="modal-section-title">Parameters</h3>
      <table class="trade-table"><tbody>${params || `<tr><td>No params stored for this row.</td></tr>`}</tbody></table>
      <h3 class="modal-section-title">Raw JSON</h3>
      <pre class="params-preview">${escapeHtml(JSON.stringify(cell, null, 2))}</pre>
    `, `${cell.strategy || "Strategy"} ${cell.symbol || ""} ${cell.timeframe || ""}`, "", { replayRow });
  } catch (error) {
    openBacktestModal(`<p class="pane-status">${escapeHtml(error.message)}</p>`, "Strategy result");
  }
}

function normalizeResearchReplayRow(row = {}) {
  const metrics = row.metrics || {};
  const sourceSearch = row.sourceSearch || row.search || {};
  const returnPct = row.returnPct ?? row.totalReturnPct ?? metrics.returnPct;
  const drawdownPct = row.drawdownPct ?? row.maxDrawdownPct ?? metrics.drawdownPct ?? metrics.maxDrawdownPct;
  const period = row.period || sourceSearch.period || row.runContext?.period || "1095d";
  const timeframe = row.timeframe || row.interval || "4h";
  return {
    ...row,
    source: row.exchange || row.dataSource || "bybit",
    symbol: row.symbol || row.marketSymbol || "BTCUSDT",
    timeframe,
    executionTimeframe: row.executionTimeframe || row.executionInterval || defaultExecutionTimeframe(timeframe),
    strategy: row.strategy,
    period,
    returnPct,
    totalReturnPct: row.totalReturnPct ?? returnPct,
    profitFactor: row.profitFactor ?? metrics.profitFactor,
    drawdownPct,
    maxDrawdownPct: row.maxDrawdownPct ?? drawdownPct,
    trades: row.trades ?? metrics.trades,
    endEquity: row.endEquity ?? metrics.endEquity,
    params: row.params || {},
    sourceSearch,
  };
}

async function replayResearchResult(button) {
  let row = {};
  try {
    row = JSON.parse(decodeURIComponent(button.dataset.researchReplay || button.dataset.researchCell || "{}"));
    row = normalizeResearchReplayRow(row);
    if ((!row.params || !Object.keys(row.params).length) && row.sourceFile) {
      const resolved = await apiGet(`/api/research/result-row?${new URLSearchParams({
        sourceFile: row.sourceFile,
        strategy: row.strategy || "",
        symbol: row.symbol || "",
        timeframe: row.timeframe || "",
        returnPct: String(row.returnPct ?? row.totalReturnPct ?? ""),
      }).toString()}`);
      row = normalizeResearchReplayRow({ ...row, ...(resolved.row || {}) });
    }
    if (!row.strategy || !row.symbol || !row.timeframe || !row.params || !Object.keys(row.params).length) {
      openBacktestModal(`<p class="pane-status">This result does not contain enough saved params to replay.</p><pre class="params-preview">${escapeHtml(JSON.stringify(row, null, 2))}</pre>`, "Chart replay");
      return;
    }
    openBacktestModal(renderGoodPeopleStoredDetail({
      ...row,
      mode: "optimizer replay",
      totalReturnPct: row.totalReturnPct ?? row.returnPct,
    }, true, "Replaying saved optimizer params to load trades and chart..."), `${row.strategy || "Strategy"} ${row.symbol || ""} ${row.timeframe || ""}`);
    const replay = await apiPost("/api/backtest/run-custom", {
      source: row.source || "bybit",
      symbol: row.symbol,
      timeframe: row.timeframe,
      executionTimeframe: row.executionTimeframe || defaultExecutionTimeframe(row.timeframe),
      period: row.period || "1095d",
      strategy: row.strategy,
      limit: "period",
      params: row.params,
      paramsSource: "saved optimizer result replay",
      saveHistory: false,
      includeFullTrades: true,
      includeChartCandles: true,
    });
    backtestContent.innerHTML = renderGoodPeopleReplayDetail(row, replay) + `
      <h3 class="modal-section-title">Saved Result JSON</h3>
      <pre class="params-preview">${escapeHtml(JSON.stringify(row, null, 2))}</pre>
    `;
    await renderGoodPeopleReplayChart(row, replay);
  } catch (error) {
    openBacktestModal(`<p class="pane-status">Replay failed: ${escapeHtml(error.message)}</p><pre class="params-preview">${escapeHtml(JSON.stringify(row, null, 2))}</pre>`, "Chart replay");
  }
}

async function copyResearchCellToStrategyBuilder(button) {
  try {
    const cell = JSON.parse(decodeURIComponent(button.dataset.researchTest || "{}"));
    closeBacktestModal();
    history.pushState({}, "", "/backtest");
    showPage("backtest");
    await waitForStrategyBuilderReady();
    fillStrategyBuilderFromResearchCell(cell);
  } catch (error) {
    openBacktestModal(`<p class="pane-status">${escapeHtml(error.message)}</p>`, "Could not copy result");
  }
}

async function waitForStrategyBuilderReady() {
  const started = Date.now();
  while (Date.now() - started < 6000) {
    const strategySelect = document.querySelector("#lab-strategy-select");
    if (backtestStrategyMetadata && strategySelect?.options?.length) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function fillStrategyBuilderFromResearchCell(cell) {
  const sourceSelect = document.querySelector("#lab-source-select");
  const symbolSelect = document.querySelector("#lab-symbol-select");
  const timeframeSelect = document.querySelector("#lab-timeframe-select");
  const strategySelect = document.querySelector("#lab-strategy-select");
  const presetSelect = document.querySelector("#lab-preset-select");
  const periodSelect = document.querySelector("#lab-period-input");
  const status = document.querySelector("#backtest-results");
  if (sourceSelect) sourceSelect.value = "bybit";
  populateLabSymbolAndTimeframe();
  if (symbolSelect && Array.from(symbolSelect.options).some((option) => option.value === cell.symbol)) symbolSelect.value = cell.symbol;
  if (timeframeSelect && Array.from(timeframeSelect.options).some((option) => option.value === cell.timeframe)) timeframeSelect.value = cell.timeframe;
  if (strategySelect && Array.from(strategySelect.options).some((option) => option.value === cell.strategy)) {
    strategySelect.value = cell.strategy;
    onStrategyBuilderStrategyChange();
  }
  strategyBuilderParams = strategyApplicableParams(currentStrategyMetadata(), cell.params || {});
  if (presetSelect) presetSelect.value = Array.from(presetSelect.options).some((option) => option.value === "custom") ? "custom" : presetSelect.value;
  const period = cell.sourceSearch?.period || "1095d";
  if (periodSelect && Array.from(periodSelect.options).some((option) => option.value === period)) periodSelect.value = period;
  renderStrategyBuilderSummary(currentStrategyMetadata() || { name: cell.strategy, label: cell.strategy }, { name: "custom", label: "Copied matrix params" });
  renderStrategyParamEditor(currentStrategyMetadata() || { paramSchema: {} });
  if (status) {
    status.innerHTML = `<p class="pane-status">Copied ${escapeHtml(cell.strategy || "-")} ${escapeHtml(cell.symbol || "-")} ${escapeHtml(cell.timeframe || "-")} into the builder. Adjust params and run the backtest.</p>`;
  }
  document.querySelector("#strategy-param-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function loadResearchWorkflowSummary() {
  const host = document.querySelector("#research-next-action");
  if (!host) return;
  const review = await safeDashboardGet("/api/research/candidate-review-report");
  const action = review.payload?.verdict?.action || review.payload?.recommendation?.action || "KEEP_BASELINE";
  host.innerHTML = `Next action: <strong>${escapeHtml(action)}</strong>`;
}

async function loadCandidateWorkflowSummary() {
  const host = document.querySelector("#candidate-summary-cards");
  if (!host) return;
  host.innerHTML = `<section class="status-card"><p class="pane-status">Loading candidate summary...</p></section>`;
  const [current, review, quality] = await Promise.all([
    safeDashboardGet("/api/candidate/current"),
    safeDashboardGet("/api/research/candidate-review-report"),
    safeDashboardGet("/api/paper/run-quality-report"),
  ]);
  const candidatePayload = current.payload || {};
  const candidate = candidatePayload.candidate || candidatePayload.current || candidatePayload;
  const evidence = candidate.evidenceStatus || {};
  const market = primaryCandidateMarket(candidate);
  const verdict = review.payload?.verdict || review.payload?.recommendation || {};
  document.querySelector("#candidate-next-action").innerHTML = `Next action: <strong>${escapeHtml(verdict.action || "KEEP_BASELINE")}</strong>`;
  host.innerHTML = `
    ${workflowCard("Active Candidate", verdict.action || "ACTIVE", `${candidate.strategy || "-"} ${market.symbol} ${market.timeframe}`, [
      { label: "Strategy", value: candidate.strategy || "-" },
      { label: "Symbol", value: market.symbol },
      { label: "Timeframe", value: market.timeframe },
    ])}
    ${workflowCard("Evidence Trail", evidence.status || "NOT_CHECKED", evidence.recommendation?.reason || "Baseline, review package, and dossier status are backend checked.", [
      { label: "Baseline", value: evidence.baselineReady ? "ready" : "missing" },
      { label: "Review pkg", value: evidence.reviewPackageReady ? "ready" : "missing" },
      { label: "Dossier", value: evidence.dossierReady ? "ready" : "missing" },
      { label: "Missing", value: (evidence.missing || []).join(", ") || "-" },
    ])}
    ${workflowCard("Replacement Status", review.payload?.replacementEligibility?.eligible ? "READY" : "WATCH", verdict.reason || "No replacement is currently eligible.", [
      { label: "Eligible", value: String(Boolean(review.payload?.replacementEligibility?.eligible)) },
      { label: "Winner", value: review.payload?.comparison?.winner || "-" },
    ])}
    ${workflowCard("Paper Evidence Trust", quality.payload?.quality?.status || "NOT_CHECKED", quality.payload?.quality?.recommendation?.reason || "Run quality is read-only evidence.", [
      { label: "Trust", value: quality.payload?.quality?.evidenceTrust || "-" },
      { label: "Score", value: quality.payload?.quality?.score ?? "-" },
    ])}
  `;
}

async function loadPaperWorkflowSummary() {
  const host = document.querySelector("#paper-safety-strip");
  if (!host) return;
  host.innerHTML = `<section class="status-card"><p class="pane-status">Loading paper safety summary...</p></section>`;
  const [status, runtime, quality] = await Promise.all([
    safeDashboardGet("/api/paper/status"),
    safeDashboardGet("/api/paper/runtime-status"),
    safeDashboardGet("/api/paper/run-quality-report"),
  ]);
  const paper = status.payload || {};
  const runtimePayload = runtime.payload || {};
  const freshness = runtimePayload.operationalFreshness || {};
  const runQuality = quality.payload?.quality || {};
  const nextAction = runtimePayload.nextAction?.action || runQuality.recommendation?.action || (paper.paperEnabled ? "MONITOR_PAPER" : "REVIEW_STATUS");
  document.querySelector("#paper-next-action").innerHTML = `Real trading disabled. Next action: <strong>${escapeHtml(nextAction)}</strong>`;
  host.innerHTML = `
    ${workflowCard("Simulation", paper.paperEnabled ? "PAPER_ENABLED" : "DISABLED", paper.paperEnabled ? "Paper is enabled in this runtime." : "Paper is disabled in this working repo.", [
      { label: "paperEnabled", value: String(Boolean(paper.paperEnabled)) },
      { label: "realTradingEnabled", value: String(Boolean(paper.realTradingEnabled)) },
    ])}
    ${workflowCard("Runtime", runtimePayload.health?.status || runtimePayload.initializationStatus || "NOT_CHECKED", runtimePayload.health?.reasons?.[0] || "Runtime status is read-only.", [
      { label: "Initialized", value: runtimePayload.initialized ? "yes" : "no" },
      { label: "Active market", value: runtimePayload.lastTick?.activeMarket || "-" },
    ])}
    ${workflowCard("Freshness", freshness.activeMarketData?.status || freshness.paperState?.status || "NOT_CHECKED", runtimePayload.nextAction?.reason || "Freshness is read from backend runtime diagnostics.", [
      { label: "Paper state", value: freshnessLabel(freshness.paperState) },
      { label: "Last tick", value: freshnessLabel(freshness.lastTick) },
      { label: "Active data", value: freshnessLabel(freshness.activeMarketData) },
    ])}
    ${workflowCard("Run Quality", runQuality.status || "NOT_CHECKED", runQuality.recommendation?.reason || "Refresh after a paper runner session.", [
      { label: "Trust", value: runQuality.evidenceTrust || "-" },
      { label: "Score", value: runQuality.score ?? "-" },
    ])}
  `;
}

function initChartsPage() {
  if (!chartsToolbarInitialized) setupChartsToolbar();
  if (!chartsInitialized) {
    countSelect.value = CHART_COUNTS.includes(state.count) ? String(state.count) : "1";
    renderPanes(Number(countSelect.value));
    chartsInitialized = true;
  }
}

let chartSidebarInitialized=false;
function chartSidebarOpen(){return document.querySelector('#chart-sidebar-toggle')?.getAttribute('aria-expanded')==='true';}
function setupSidebarToggle(){
  const button=document.querySelector('#chart-sidebar-toggle'),workspace=document.querySelector('.charts-workspace'),sidebar=document.querySelector('.right-sidebar');
  button?.addEventListener('click',()=>{
    const open=!chartSidebarOpen();button.setAttribute('aria-expanded',String(open));
    button.title=open?'Close sidebar':'Open sidebar';button.setAttribute('aria-label',button.title);
    workspace.classList.toggle('sidebar-closed',!open);sidebar.hidden=!open;
    if(open){
      if(!chartSidebarInitialized){chartSidebarInitialized=true;setupSidebar();}
      else refreshWatchlistData(true);
      window.ChartPerformance?.refresh();refreshSidebarPaperStatus();
    }
    requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
  });
}
function setupSidebar() {
  window.ChartWorkspace.mountAlerts(document.querySelector('#chart-alerts-content'),()=>panes.find(pane=>pane.node.classList.contains('active-chart'))||panes[0]);
  setupSidebarResize();
  setupWatchlistColumns();
  window.ChartPerformance?.configure({active:()=>panes.find(pane=>pane.node.classList.contains('active-chart'))||panes[0],prefs:uiPrefs,save:saveUiPrefs,ready:()=>chartSidebarOpen()&&!!panes[0]?.historyLoaded});
  if (watchlistSection) {
    watchlistSection.open = uiPrefs.watchlistOpen;
    watchlistSection.addEventListener("toggle", () => {
      uiPrefs.watchlistOpen = watchlistSection.open;
      saveUiPrefs();
    });
  }
  if (activeSignalsSection) {
    activeSignalsSection.open = uiPrefs.activeSignalsOpen;
    activeSignalsSection.addEventListener("toggle", () => {
      uiPrefs.activeSignalsOpen = activeSignalsSection.open;
      saveUiPrefs();
    });
  }
  watchlistAddCurrent?.addEventListener("click", (event) => {
    event.preventDefault(); event.stopPropagation();
    const symbol = panes[0]?.symbolSelect?.value || globalSymbolSelect?.value || "BTCUSDT";
    addToWatchlist(symbol);
  });
  renderWatchlist();
  window.ChartWatchlists.load();
  if (watchlistContent) watchlistContent.hidden = false;
  watchlistContent?.addEventListener('scroll',scheduleWatchlistRefresh,{passive:true});
  refreshWatchlistData(true);
}

function setupChartsToolbar() {
  chartsToolbarInitialized = true;
  populateGlobalMarketControls();
  populateGlobalIndicatorMenu();
  countSelect.addEventListener("change", () => renderPanes(Number(countSelect.value)));
  [globalSourceSelect, globalSymbolSelect, globalTimeframeSelect].forEach((select) => {
    select?.addEventListener("change", applyGlobalMarketControls);
  });
  globalIndicatorButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    globalIndicatorMenu.hidden = !globalIndicatorMenu.hidden;
  });
  globalIndicatorList?.addEventListener("change", (event) => { if (event.target.type === "checkbox") applyGlobalIndicatorControls(); });
  globalSignalToggle?.addEventListener("change", applyGlobalSignalToggle);
}

function populateGlobalMarketControls() {
  if (!hasElement(globalSourceSelect, globalSymbolSelect, globalTimeframeSelect)) return;
  globalSourceSelect.innerHTML = Object.entries(config.sources)
    .map(([value, item]) => `<option value="${value}">${item.label}</option>`)
    .join("");
  globalSourceSelect.value = config.sources[state.panes?.[0]?.source] ? state.panes[0].source : "bybit";
  populateGlobalSymbolAndTimeframe(state.panes?.[0] || {});
}

function populateGlobalSymbolAndTimeframe(saved = {}) {
  const sourceConfig = config.sources[globalSourceSelect.value];
  globalSymbolSelect.innerHTML = sourceConfig.symbols.map((symbol) => `<option value="${symbol}">${symbol}</option>`).join("");
  globalTimeframeSelect.innerHTML = sourceConfig.timeframes.map((timeframe) => `<option value="${timeframe}">${timeframe}</option>`).join("");
  globalSymbolSelect.value = sourceConfig.symbols.includes(saved.symbol) ? saved.symbol : sourceConfig.symbols.includes("BTCUSDT") ? "BTCUSDT" : sourceConfig.symbols[0];
  globalTimeframeSelect.value = sourceConfig.timeframes.includes(saved.timeframe) ? saved.timeframe : sourceConfig.timeframes.includes("1h") ? "1h" : sourceConfig.timeframes[0];
}

function populateGlobalIndicatorMenu() {
  if (!globalIndicatorList) return;
  globalIndicatorList.innerHTML = (config.indicators || [])
    .map((indicator) => `
      <label class="indicator-option">
        <input type="checkbox" value="${indicator.id}">
        <span>${escapeHtml(indicator.label)}</span>
      </label>
    `)
    .join("");
  addIndicatorSearch(globalIndicatorList);
  restoreGlobalIndicators(state.panes?.[0]?.indicators || []);
  if (globalSignalToggle) globalSignalToggle.checked = state.panes?.[0]?.signalMarkers !== false;
  updateGlobalIndicatorButton();
}

function restoreGlobalIndicators(ids) {
  const selected = new Set(ids || []);
  globalIndicatorList?.querySelectorAll("input[type='checkbox']").forEach((input) => {
    input.checked = selected.has(input.value);
  });
}

function selectedGlobalIndicators() {
  return Array.from(globalIndicatorList?.querySelectorAll("input[type='checkbox']:checked") || []).map((input) => input.value);
}

function updateGlobalIndicatorButton() {
  if (!globalIndicatorButton) return;
  const count = selectedGlobalIndicators().length;
  globalIndicatorButton.textContent = count ? `Indicators ${count}` : "Indicators";
}

function applyGlobalMarketControls() {
  if (!panes.length) return;
  if (document.activeElement === globalSourceSelect) {
    populateGlobalSymbolAndTimeframe({
      symbol: globalSymbolSelect.value,
      timeframe: globalTimeframeSelect.value,
    });
  }
  panes.forEach((pane) => {
    pane.sourceSelect.value = globalSourceSelect.value;
    populateSymbolAndTimeframe(pane, {
      symbol: globalSymbolSelect.value,
      timeframe: globalTimeframeSelect.value,
    });
    startPane(pane);
  });
  saveState();
}

function applyGlobalIndicatorControls() {
  updateGlobalIndicatorButton();
  const selected = selectedGlobalIndicators();
  panes.forEach((pane) => {
    restoreIndicators(pane, selected);
    startPane(pane);
  });
  saveState();
}

function applyGlobalSignalToggle() {
  panes.forEach((pane) => {
    pane.signalMarkerToggle.checked = globalSignalToggle.checked;
    updateChartMarkers(pane);
  });
  saveState();
}

async function openPaperPanel() {
  if (!hasElement(paperPanel, paperPanelContent)) return;
  paperPanel.hidden = false;
  paperPanelContent.innerHTML = `<p class="pane-status">Loading paper simulation status...</p>`;
  try {
    const response = await fetch("/api/paper/status");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Paper status failed");
    paperPanelContent.innerHTML = renderPaperStatus(payload);
  } catch (error) {
    paperPanelContent.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperStatus(payload) {
  const positions = payload.openPositions || [];
  const trades = payload.closedTrades || [];
  const events = payload.lastSignals || [];
  const warnings = payload.warnings || [];
  const candidate = payload.candidate || {};
  const activeSymbols = candidate.activeSymbols || [];
  const watchSymbols = candidate.watchSymbols || [];
  const paperEnabled = Boolean(payload.paperEnabled ?? candidate.enabled);
  const handbrake = payload.handbrake || {};
  return `
    <div class="paper-warning">Simulated only. No real order execution, no exchange account connection, no API keys.</div>
    <div class="metric-grid">
      <div class="metric"><span>Enabled</span><strong>${paperEnabled ? "Yes" : "No"}</strong></div>
      <div class="metric"><span>Equity</span><strong>${formatPrice(Number(payload.equity || 0))}</strong></div>
      <div class="metric"><span>Realized PnL</span><strong class="${payload.realizedPnL >= 0 ? "positive" : "negative"}">${formatSigned(payload.realizedPnL)}</strong></div>
      <div class="metric"><span>Unrealized PnL</span><strong class="${payload.unrealizedPnL >= 0 ? "positive" : "negative"}">${formatSigned(payload.unrealizedPnL)}</strong></div>
      <div class="metric"><span>Fees</span><strong>${formatPrice(Number(payload.totalFees || 0))}</strong></div>
      <div class="metric"><span>Slippage</span><strong>${formatPrice(Number(payload.totalSlippage || 0))}</strong></div>
      <div class="metric"><span>Handbrake</span><strong>${escapeHtml(handbrake.state || "ARMED")}</strong></div>
      <div class="metric"><span>Loss streak</span><strong>${handbrake.metrics?.lossStreak ?? "-"}</strong></div>
      <div class="metric"><span>Strategy</span><strong>${escapeHtml(candidate.strategy || "-")}</strong></div>
      <div class="metric"><span>Fill</span><strong>${escapeHtml(candidate.fillModel || "-")}</strong></div>
    </div>
    <p class="modal-note">${escapeHtml(handbrake.reason || "Handbrake monitors loss streak, drawdown, and recent average PnL.")}</p>
    <h3 class="modal-section-title">Current Candidate</h3>
    <table class="trade-table">
      <tbody>
        <tr><th>Source</th><td>${escapeHtml(candidate.source || "-")}</td><th>Promoted</th><td>${candidate.promotedAt ? escapeHtml(new Date(candidate.promotedAt).toLocaleString()) : "-"}</td></tr>
        <tr><th>Active</th><td colspan="3">${activeSymbols.map((item) => `${escapeHtml(item.symbol)} ${escapeHtml(item.interval)}`).join(", ") || "-"}</td></tr>
        <tr><th>Watch</th><td colspan="3">${watchSymbols.map((item) => `${escapeHtml(item.symbol)} ${escapeHtml(item.interval)}`).join(", ") || "-"}</td></tr>
        <tr><th>Ranking</th><td colspan="3">${candidate.promotedFromRanking ? `Rank ${escapeHtml(candidate.promotedFromRanking.rank)} · Score ${escapeHtml(candidate.promotedFromRanking.score)} · PF ${escapeHtml(candidate.promotedFromRanking.profitFactor)} · Trades ${escapeHtml(candidate.promotedFromRanking.trades)}` : "-"}</td></tr>
      </tbody>
    </table>
    <div class="paper-actions">
      <button type="button" data-paper-action="validate">Validate Candidate</button>
      <button type="button" data-paper-action="enable">Enable Paper Simulation</button>
      <button type="button" data-paper-action="disable">Disable Paper Simulation</button>
    </div>
    <div id="paper-validation-result" class="paper-validation-result">
      <p class="modal-note">Validation must pass before paper simulation can be enabled without force. This is simulated only.</p>
    </div>
    <h3 class="modal-section-title">Candidate Health</h3>
    <div class="paper-actions">
      <button type="button" data-paper-action="health">Review Health</button>
      <button type="button" data-paper-action="replacement">Suggest Replacement</button>
    </div>
    <div id="paper-health-result" class="paper-validation-result">
      <p class="modal-note">Health compares forward paper performance against the promoted research baseline.</p>
    </div>
    ${warnings.length ? `<ul class="backtest-warnings">${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
    <h3 class="modal-section-title">Open Positions</h3>
    <table class="trade-table">
      <thead><tr><th>Symbol</th><th>Interval</th><th>Side</th><th>Entry</th><th>Last</th><th>Unrealized</th></tr></thead>
      <tbody>${positions.map((position) => `
        <tr>
          <td>${escapeHtml(position.symbol)}</td>
          <td>${escapeHtml(position.interval)}</td>
          <td>${escapeHtml(position.side)}</td>
          <td>${formatPrice(Number(position.entryFillPrice || 0))}</td>
          <td>${formatPrice(Number(position.lastPrice || 0))}</td>
          <td class="${position.unrealizedPnl >= 0 ? "positive" : "negative"}">${formatSigned(position.unrealizedPnl)}</td>
        </tr>
      `).join("") || `<tr><td colspan="6">No open simulated positions.</td></tr>`}</tbody>
    </table>
    <h3 class="modal-section-title">Recent Journal</h3>
    <table class="trade-table">
      <thead><tr><th>Time</th><th>Symbol</th><th>Type</th><th>Reason</th><th>Fill</th><th>PnL</th></tr></thead>
      <tbody>${events.slice().reverse().map((event) => `
        <tr>
          <td>${escapeHtml(new Date(event.timestamp).toLocaleString())}</td>
          <td>${escapeHtml(event.symbol)} ${escapeHtml(event.interval)}</td>
          <td>${escapeHtml(event.eventType)}</td>
          <td>${escapeHtml(event.reason)}</td>
          <td>${event.fillPrice === "" ? "-" : formatPrice(Number(event.fillPrice))}</td>
          <td class="${Number(event.netPnl || 0) >= 0 ? "positive" : "negative"}">${event.netPnl === "" ? "-" : formatSigned(event.netPnl)}</td>
        </tr>
      `).join("") || `<tr><td colspan="6">No journal events yet.</td></tr>`}</tbody>
    </table>
  `;
}

async function handlePaperAction(action) {
  const resultEl = document.querySelector("#paper-validation-result");
  try {
    if (action === "validate") {
      if (resultEl) resultEl.innerHTML = `<p class="pane-status">Validating candidate...</p>`;
      const payload = await apiGet("/api/candidate/validate");
      if (resultEl) resultEl.innerHTML = renderCandidateValidation(payload.validation);
      return;
    }
    if (action === "health") {
      const healthEl = document.querySelector("#paper-health-result");
      if (healthEl) healthEl.innerHTML = `<p class="pane-status">Reviewing paper health...</p>`;
      const payload = await apiGet("/api/candidate/health");
      if (healthEl) healthEl.innerHTML = renderCandidateHealth(payload.health);
      return;
    }
    if (action === "replacement") {
      const healthEl = document.querySelector("#paper-health-result");
      if (healthEl) healthEl.innerHTML = `<p class="pane-status">Searching saved research for replacement...</p>`;
      const payload = await apiPost("/api/research/suggest-replacement", {});
      lastPaperReplacementSuggestion = payload;
      if (healthEl) healthEl.innerHTML = renderReplacementSuggestion(payload);
      return;
    }
    if (action === "enable") {
      const ok = window.confirm("Enable paper simulation for this candidate?\n\nThis is still simulated only. No real exchange orders will be placed.");
      if (!ok) return;
      const payload = await apiPost("/api/paper/enable", {});
      if (resultEl) resultEl.innerHTML = renderPaperControlResult(payload, "Paper simulation enabled.");
      await openPaperPanel();
      await refreshPaperLearningPanels();
      return;
    }
    if (action === "disable") {
      const payload = await apiPost("/api/paper/disable", {});
      if (resultEl) resultEl.innerHTML = renderPaperControlResult(payload, "Paper simulation disabled.");
      await openPaperPanel();
      await refreshPaperLearningPanels();
    }
  } catch (error) {
    const targetEl = action === "health" || action === "replacement"
      ? document.querySelector("#paper-health-result")
      : resultEl;
    if (targetEl) targetEl.innerHTML = `<p class="pane-status">Paper action failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function refreshPaperLearningPanels() {
  await Promise.all([
    apiGet("/api/candidate/current").catch(() => null),
    loadPaperReadiness(),
    loadPaperObservationReport(),
    loadPaperSignalDiagnostics(),
    loadPaperCandidateComparison(),
    loadPaperSimulationControl(),
    loadPaperRuntimeMonitor(),
    loadPaperTickReadiness(),
    loadActivePaperObservation(),
    loadPaperSessionMonitor(),
    loadPaperSessionEventsSummary(),
    loadPaperSessionEventsDetail(),
    loadPaperSessionTrades(),
    loadPaperObservationCounters(),
    loadPaperObservationTargets(),
    loadPaperRunnerInstructions(),
    loadPaperRunnerSummary(),
    loadPaperObservationQuality(),
  ]);
}

function renderCandidateValidation(validation) {
  if (!validation) return `<p class="pane-status">No validation returned.</p>`;
  const statusClass = validation.status === "PASS" ? "positive" : validation.status === "FAIL" ? "negative" : "neutral";
  return `
    <h3 class="modal-section-title">Validation <span class="${statusClass}">${escapeHtml(validation.status)}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Markets</span><strong>${validation.summary?.marketsValidated || 0}</strong></div>
      <div class="metric"><span>Pass</span><strong>${validation.summary?.pass || 0}</strong></div>
      <div class="metric"><span>Warn</span><strong>${validation.summary?.warn || 0}</strong></div>
      <div class="metric"><span>Fail</span><strong>${validation.summary?.fail || 0}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Market</th><th>Status</th><th>Return</th><th>PF</th><th>DD</th><th>Trades</th><th>Reasons</th></tr></thead>
      <tbody>${(validation.rows || []).map((row) => `
        <tr>
          <td>${escapeHtml(row.symbol)} ${escapeHtml(row.timeframe)}</td>
          <td>${escapeHtml(row.status)}</td>
          <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
          <td>${formatNumber(row.profitFactor)}</td>
          <td>${formatNumber(row.maxDrawdown)}%</td>
          <td>${row.trades}</td>
          <td>${escapeHtml((row.reasons || []).join(" ")) || "-"}</td>
        </tr>
      `).join("")}</tbody>
    </table>
  `;
}

function renderCandidateHealth(health) {
  if (!health) return `<p class="pane-status">No health payload returned.</p>`;
  const statusClass = health.status === "HEALTHY" ? "positive" : health.status === "FAILED" || health.status === "DEGRADED" ? "negative" : "neutral";
  return `
    <h3 class="modal-section-title">Health <span class="${statusClass}">${escapeHtml(health.status)}</span></h3>
    <p class="modal-note">${escapeHtml(health.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper trades</span><strong>${health.paper?.closedTrades || 0}</strong></div>
      <div class="metric"><span>Paper PF</span><strong>${formatNumber(health.paper?.profitFactor)}</strong></div>
      <div class="metric"><span>Paper return</span><strong>${formatSigned(health.paper?.totalReturnPct)}%</strong></div>
      <div class="metric"><span>Expected PF</span><strong>${formatNumber(health.expected?.profitFactor)}</strong></div>
      <div class="metric"><span>Expected return</span><strong>${formatSigned(health.expected?.totalReturnPct)}%</strong></div>
      <div class="metric"><span>Recommendation</span><strong>${escapeHtml(health.recommendation?.action || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Metric</th><th>Expected</th><th>Paper</th></tr></thead>
      <tbody>
        <tr><td>Win rate</td><td>${formatNumber(health.expected?.winRate)}%</td><td>${formatNumber(health.paper?.winRate)}%</td></tr>
        <tr><td>Max drawdown</td><td>${formatNumber(health.expected?.maxDrawdown)}%</td><td>${formatNumber(health.paper?.maxDrawdown)}%</td></tr>
        <tr><td>Trades</td><td>${health.expected?.trades || 0}</td><td>${health.paper?.closedTrades || 0}</td></tr>
        <tr><td>Realized PnL</td><td>-</td><td>${formatSigned(health.paper?.realizedPnL)}</td></tr>
      </tbody>
    </table>
    ${(health.reasons || []).length ? `<ul class="backtest-warnings">${health.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>` : ""}
  `;
}

function renderReplacementSuggestion(payload) {
  const candidate = payload.candidate;
  return `
    ${renderCandidateHealth(payload.health)}
    <h3 class="modal-section-title">Replacement Suggestion</h3>
    <p class="modal-note"><strong>${escapeHtml(payload.action || "-")}</strong> ${escapeHtml(payload.reason || "")}</p>
    ${candidate ? `
      <table class="trade-table">
        <tbody>
          <tr><th>Candidate</th><td>${escapeHtml(candidate.strategy)} ${escapeHtml(candidate.symbol)} ${escapeHtml(candidate.timeframe)}</td></tr>
          <tr><th>Score</th><td>${formatNumber(candidate.score)}</td></tr>
          <tr><th>PF / Trades</th><td>${formatNumber(candidate.profitFactor)} / ${candidate.trades || 0}</td></tr>
        </tbody>
      </table>
      <button type="button" class="small-action-button" data-promote-replacement="1">Promote Suggested Replacement</button>
    ` : ""}
  `;
}

let sidebarPaperRequestId = 0;
async function refreshSidebarPaperStatus() {
  if(!chartSidebarOpen())return;
  if (!activeSignalsList) return;
  const requestId = ++sidebarPaperRequestId;
  try {
    const response = await fetch("/api/paper/status?summaryOnly=true");
    const payload = await response.json();
    if (requestId !== sidebarPaperRequestId) return;
    if (!response.ok) throw new Error(payload.error || "Paper status failed");
    const positions = payload.openPositions || [];
    const openTradeHtml = positions.length
      ? `
        <div class="open-trade-row">
          <strong>Open simulated trade</strong>
          <table class="compact-table">
            <tbody>${positions.slice(0, 4).map((position) => `
              <tr>
                <td>${escapeHtml(position.symbol)} ${escapeHtml(position.interval || position.timeframe || "")}</td>
                <td>${escapeHtml(position.side || position.direction || "-")}</td>
                <td>${formatPrice(Number(position.entryFillPrice || position.entryPrice || 0))}</td>
                <td>${formatPrice(Number(position.lastPrice || position.currentPrice || 0))}</td>
                <td class="${Number(position.unrealizedPnl || 0) >= 0 ? "positive" : "negative"}">${formatSigned(position.unrealizedPnl || 0)}</td>
              </tr>
            `).join("")}</tbody>
          </table>
        </div>
      `
      : `<div class="open-trade-row muted-row">No open simulated trades.</div>`;
    activeSignalsList.querySelectorAll(".open-trade-row").forEach((row) => row.remove());
    activeSignalsList.insertAdjacentHTML("beforeend", openTradeHtml);
  } catch (error) {
    if (requestId !== sidebarPaperRequestId) return;
    activeSignalsList.querySelectorAll(".open-trade-row").forEach((row) => row.remove());
    activeSignalsList.insertAdjacentHTML("beforeend", `<div class="open-trade-row muted-row">Paper status unavailable: ${escapeHtml(error.message)}</div>`);
  }
}

function addToWatchlist(symbol) {
  if (!symbol) return;
  const pane=panes[0];
  window.ChartWatchlists.add(pane?.marketInstrument?.symbol===symbol?pane.marketInstrument:window.ChartWatchlists.record(symbol,pane?.sourceSelect.value||'bybit'));
}

function setupSidebarResize() {
  const workspace = document.querySelector(".charts-workspace"), sidebar = workspace?.querySelector(".right-sidebar");
  if (!sidebar) return;
  if (!uiPrefs.compactWatchlist) {
    uiPrefs.sidebarWidth = Math.min(uiPrefs.sidebarWidth || 230, 380);
    uiPrefs.compactWatchlist = true;
    saveUiPrefs();
  }
  const handle = document.createElement("div"); handle.className = "sidebar-resize-handle";
  handle.tabIndex = 0; handle.setAttribute("role", "separator"); handle.setAttribute("aria-label", "Resize right sidebar");
  handle.setAttribute("aria-orientation", "vertical"); handle.setAttribute("aria-valuemin", "200");
  handle.title = "Resize sidebar"; workspace.insertBefore(handle, sidebar);
  const apply = (value) => {
    const width = window.ChartPresentation.sidebarWidth(value, workspace.clientWidth);
    workspace.style.setProperty("--sidebar-width", width + "px");
    handle.setAttribute("aria-valuenow", String(width)); handle.setAttribute("aria-valuemax", String(Math.max(200, Math.min(720, workspace.clientWidth - 320))));
    return width;
  };
  apply(uiPrefs.sidebarWidth || 230);
  let drag = null;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return; e.preventDefault();
    drag = { x: e.clientX, width: Number(handle.getAttribute("aria-valuenow")), pointer: e.pointerId };
    handle.setPointerCapture(e.pointerId); document.body.classList.add("resizing-sidebar");
  });
  handle.addEventListener("pointermove", (e) => { if (drag) apply(drag.width + drag.x - e.clientX); });
  const finish = (e) => {
    if (!drag) return;
    uiPrefs.sidebarWidth = Number(handle.getAttribute("aria-valuenow")); saveUiPrefs(); drag = null;
    if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    document.body.classList.remove("resizing-sidebar");
  };
  handle.addEventListener("pointerup", finish); handle.addEventListener("pointercancel", finish);
  handle.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home"].includes(e.key)) return; e.preventDefault();
    uiPrefs.sidebarWidth = apply(e.key === "Home" ? 230 : Number(handle.getAttribute("aria-valuenow")) + (e.key === "ArrowLeft" ? 20 : -20)); saveUiPrefs();
  });
  window.addEventListener("resize", () => apply(uiPrefs.sidebarWidth || 230));
}

function watchlistColumns() {
  return [
    ["last", "Last"], ["percent1h", "1h %"], ["percent4h", "4h %"], ["percent24h", "1d %"],
    ["change1h", "Change 1h"], ["change4h", "Change 4h"], ["change24h", "Change 1d"], ["volume", "Volume 1d"],
    ["signal4h", "S4h"], ["signal1h", "S1h"], ["signal15m", "S15m"],
  ];
}

function setupWatchlistColumns() {
  const settings=document.querySelector('#watchlist-column-settings'); if(!settings)return;
  const chosen=uiPrefs.watchColumns||['last','signal1h'];
  settings.innerHTML=watchlistColumns().map(([id,label])=>`<label><input type="checkbox" data-watch-column value="${id}" ${chosen.includes(id)?'checked':''}><span>${label}</span></label>`).join('')+
    '<hr><label>All exchange / market<select class="watch-all-source" aria-label="All watchlist exchange"></select></label><hr><button class="watch-new-list" type="button"><i data-lucide="plus"></i>Add new list</button><form class="watch-new-list-form" hidden><label>Name<input name="name" maxlength="24" required aria-label="List name"></label><div class="watch-colour-control"><span>Colour</span><input name="color" type="color" value="#53b5df" aria-label="List colour"></div><span role="status"></span><button type="submit">Create</button><button type="button" class="watch-list-cancel">Cancel</button></form>';
  const source=settings.querySelector('select');
  for(const [id,info]of Object.entries(config.sources)){const option=new Option(info.label,id);option.selected=id===window.ChartWatchlists.source;source.add(option);}
  source.onchange=()=>{watchlistContent.scrollTop=0;window.ChartWatchlists.setSource(source.value);};
  settings.querySelectorAll('input[data-watch-column]').forEach(input=>input.onchange=()=>{uiPrefs.watchColumns=Array.from(settings.querySelectorAll('input[data-watch-column]:checked'),input=>input.value);saveUiPrefs();renderWatchlist();refreshWatchlistData(true);});
  const performanceOption=document.createElement('label');performanceOption.innerHTML='<input type="checkbox" class="performance-visible"><span>Performance section</span>';settings.append(document.createElement('hr'),performanceOption);
  const performanceInput=performanceOption.querySelector('input');performanceInput.checked=uiPrefs.performanceVisible!==false;
  performanceInput.onchange=()=>{uiPrefs.performanceVisible=performanceInput.checked;document.querySelector('#chart-performance-section').hidden=!performanceInput.checked;saveUiPrefs();if(performanceInput.checked)window.ChartPerformance?.refresh();};
  const form=settings.querySelector('form'), add=settings.querySelector('.watch-new-list');
  add.onclick=()=>{form.hidden=false;form.elements.name.focus();};
  settings.querySelector('.watch-list-cancel').onclick=()=>{form.hidden=true;};
  form.onsubmit=event=>{event.preventDefault();try{window.ChartWatchlists.create(form.elements.name.value,form.elements.color.value);form.reset();form.hidden=true;add.disabled=window.ChartWatchlists.lists().length>=5;}catch(error){form.querySelector('[role="status"]').textContent=error.message;}};
  add.disabled=window.ChartWatchlists.lists().length>=5;
  window.lucide?.createIcons({root:settings});
}

function compactWatchPrice(value) {
  if(!Number.isFinite(value))return '-';
  const text=Number(value.toPrecision(6)).toString();
  return text.length<=7?text:value.toExponential(2).replace('e+','e');
}

function watchlistCell(quote, column) {
  if (column.startsWith("signal")) {
    const signal = quote?.signals?.[column.slice(6)];
    return `<td class="watch-score ${escapeHtml(signal?.tone || "neutral")}" title="${escapeHtml(signal?.direction || "Awaiting signal")}">${escapeHtml(String(signal?.score ?? "-"))}</td>`;
  }
  if (column === "last") return `<td class="watch-last" title="${escapeHtml(String(quote?.price??'-'))}">${compactWatchPrice(quote?.price)}</td>`;
  if (column === "volume") return `<td title="${escapeHtml(String(quote?.volume24h??'-'))}">${Number.isFinite(quote?.volume24h) ? new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(quote.volume24h) : '-'}</td>`;
  const percent = column.startsWith("percent"), timeframe = column.endsWith("24h") ? "24h" : column.endsWith('4h')?'4h':"1h";
  const value = quote?.["change" + timeframe]?.[percent ? "percent" : "value"];
  return `<td title="${escapeHtml(String(value??'-'))}" class="${Number.isFinite(value) ? value >= 0 ? "positive" : "negative" : ""}">${Number.isFinite(value) ? (percent?new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(value)+'%':compactWatchPrice(value)) : '-'}</td>`;
}

function sortedWatchlistRows() {
  const rows=[...window.ChartWatchlists.rows()], sort=uiPrefs.watchSort;
  if(!sort)return rows;
  const value=row=>{const quote=watchlistQuotes.get(window.ChartWatchlists.id(row));if(sort.column==='symbol')return row.displaySymbol||row.symbol;if(sort.column==='last')return quote?.price??null;if(sort.column==='volume')return quote?.volume24h??null;if(sort.column.startsWith('signal'))return quote?.signals?.[sort.column.slice(6)]?.score??null;const period=sort.column.endsWith('24h')?'24h':sort.column.endsWith('4h')?'4h':'1h';return quote?.['change'+period]?.[sort.column.startsWith('percent')?'percent':'value']??null;};
  return rows.sort((a,b)=>window.ChartTableSorting.compare(value(a),value(b),sort.direction===-1?-1:1));
}

function watchSortHeading(id,label) {
  const active=uiPrefs.watchSort?.column===id, direction=uiPrefs.watchSort?.direction;
  return `<th class="${id==='symbol'?'watch-symbol-heading':''}" data-column="${id}" ${active?'aria-sort="'+(direction===-1?'descending':'ascending')+'"':''}><button class="table-sort-button" type="button" data-watch-sort="${id}" title="Sort ${escapeHtml(label)} ascending / descending">${escapeHtml(label)}</button></th>`;
}

function renderWatchlist() {
  if(!watchlistContent||!window.ChartWatchlists)return;
  const sidebar=document.querySelector('.right-sidebar'), sidebarTop=sidebar?.scrollTop||0, top=watchlistContent.scrollTop,left=watchlistContent.scrollLeft;
  const model=window.ChartWatchlists, rows=sortedWatchlistRows(), columns=watchlistColumns().filter(([id])=>(uiPrefs.watchColumns||['last','signal1h']).includes(id));
  model.tabs(document.querySelector('#watchlist-tabs'));
  const active=panes[0]?.sourceSelect.value+':'+panes[0]?.symbolSelect.value;
  watchlistContent.innerHTML=`<table class="watchlist-table compact-table"><thead><tr><th class="watch-stars-heading"></th>${watchSortHeading('symbol','Symbol')}${columns.map(([id,label])=>watchSortHeading(id,label)).join('')}</tr></thead><tbody>${rows.map(row=>`<tr data-watch-id="${escapeHtml(model.id(row))}" class="${model.id(row)===active?'active-watch-symbol':''}"><td class="watch-stars">${model.lists().map(list=>`<button class="star-button" type="button" data-watch-list="${list.id}" aria-pressed="${list.members.some(member=>model.id(member)===model.id(row))}" style="--star-color:${list.color}" title="${escapeHtml(list.name)}" aria-label="${escapeHtml(list.name+': '+row.symbol)}">★</button>`).join('')}</td><td class="watch-symbol-cell"><button class="link-button watch-symbol-button" type="button" title="${escapeHtml((row.displaySymbol||row.symbol)+' · '+(config.sources[row.source]?.label||row.source))}" data-watch-symbol="${escapeHtml(row.symbol)}">${escapeHtml(row.displaySymbol||row.symbol)}</button></td>${columns.map(([id])=>watchlistCell(watchlistQuotes.get(model.id(row)),id)).join('')}</tr>`).join('')}</tbody></table>${!rows.length?'<p class="watchlist-empty">No symbols in this list</p>':''}`;
  watchlistContent.onclick=event=>{const sort=event.target.closest('[data-watch-sort]');if(sort){const column=sort.dataset.watchSort;uiPrefs.watchSort={column,direction:uiPrefs.watchSort?.column===column&&uiPrefs.watchSort.direction===1?-1:1};saveUiPrefs();renderWatchlist();scheduleWatchlistRefresh();return;}const tr=event.target.closest('[data-watch-id]');if(!tr)return;const row=model.rows().find(row=>model.id(row)===tr.dataset.watchId);if(!row)return;const star=event.target.closest('[data-watch-list]');if(star){model.toggle(star.dataset.watchList,row);return;}if(event.target.closest('[data-watch-symbol]'))selectWatchMarket(row);};
  if(currentStrategyContent&&window.ChartPresentation.replacePreservingScroll(currentStrategyContent,renderCurrentStrategySummary()))bindCurrentStrategyTrades();
  watchlistContent.scrollTop=top;watchlistContent.scrollLeft=left;if(sidebar)sidebar.scrollTop=sidebarTop;
  updateWatchlistSignalToggle();
}

function selectWatchMarket(record) {
  const pane=panes[0], source=config.sources[record.source];if(!pane||!source)return;
  if(!source.symbols.includes(record.symbol))source.symbols.push(record.symbol);
  const timeframe=pane.timeframeSelect.value;pane.sourceSelect.value=record.source;pane.marketInstrument=record;
  populateSymbolAndTimeframe(pane,{symbol:record.symbol,timeframe});pane.historicalSignalRequest=(pane.historicalSignalRequest||0)+1;
  pane.node.querySelector('.historical-signals')?.remove();syncChartsToolbarFromPane(pane);startPane(pane);saveState();renderWatchlist();
}

function watchVisibleRows() {
  const rows=window.ChartWatchlists.rows(), bounds=watchlistContent.getBoundingClientRect();
  const visible=new Set(Array.from(watchlistContent.querySelectorAll('tbody tr')).filter(tr=>{const box=tr.getBoundingClientRect();return box.bottom>=bounds.top-40&&box.top<=bounds.bottom+40;}).map(tr=>tr.dataset.watchId));
  return rows.filter(row=>visible.has(window.ChartWatchlists.id(row))).slice(0,30);
}

function watchlistRequestKey() {return JSON.stringify([window.ChartWatchlists.source,window.ChartWatchlists.tab,uiPrefs.watchColumns||['last','signal1h'],watchVisibleRows().map(row=>window.ChartWatchlists.id(row))]);}

function updateWatchQuoteRow(record) {
  const tr=watchlistContent.querySelector('[data-watch-id="'+CSS.escape(window.ChartWatchlists.id(record))+'"]');if(!tr)return;
  const columns=watchlistColumns().filter(([id])=>(uiPrefs.watchColumns||['last','signal1h']).includes(id));
  while(tr.children.length>2)tr.lastElementChild.remove();
  tr.insertAdjacentHTML('beforeend',columns.map(([id])=>watchlistCell(watchlistQuotes.get(window.ChartWatchlists.id(record)),id)).join(''));
}

function updateWatchlistSignalToggle() {
  for(const pane of panes){const button=pane.node.querySelector('.tactic-visibility-button');if(!button)continue;
    const visible=pane.signalMarkerToggle?.checked!==false;
    button.innerHTML='<i data-lucide="'+(visible?'eye':'eye-off')+'"></i>';
    button.setAttribute('aria-pressed',String(visible));button.title=(visible?'Hide':'Show')+' tactic signals and overlays';button.setAttribute('aria-label',button.title);
    window.lucide?.createIcons({root:button});
  }
}

function compactTradeDate(value) {
  const time=normalizeMarkerTime(value);if(time===null)return '-';
  const date=new Date(time*1000);
  return `<span class="trade-date">${escapeHtml(date.toLocaleDateString(undefined,{day:'2-digit',month:'2-digit'}))}</span><span class="trade-time">${escapeHtml(date.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',hour12:false}))}</span>`;
}

function renderCurrentStrategySummary() {
  const pane = panes.find((item) => item.node.classList.contains("active-chart")) || panes[0];
  const summary = pane?.strategySummary;
  if (currentStrategyTitle) {
    currentStrategyTitle.textContent = summary?.strategy || "Current Strategy";
  }
  if (!summary || summary.status === "off") {
    return `
      <section class="watch-strategy-summary is-off">
        <div class="watch-strategy-heading"><strong>Current strategy</strong><span>Off</span></div>
        <p>Select a strategy on the chart to see entries, exits, and results.</p>
      </section>
    `;
  }
  if (summary.status === "loading") {
    return `
      <section class="watch-strategy-summary">
        <div class="watch-strategy-heading"><strong>${escapeHtml(summary.strategy)}</strong><span>Loading</span></div>
      </section>
    `;
  }
  if (summary.status === "unsupported") {
    return `<section class="watch-strategy-summary"><div class="watch-strategy-heading"><strong>${escapeHtml(summary.strategy)}</strong><span>Timeframe unavailable</span></div><p>${escapeHtml(summary.message)}</p><a href="${escapeHtml(summary.compatibleChart)}">Open this symbol on 15m</a></section>`;
  }
  if (summary.status === "error") {
    return `
      <section class="watch-strategy-summary has-error">
        <div class="watch-strategy-heading"><strong>${escapeHtml(summary.strategy)}</strong><span>Error</span></div>
        <p>${escapeHtml(summary.message || "Strategy calculation failed.")}</p>
      </section>
    `;
  }
  const returnPct = Number(summary.totalReturnPct || 0);
  let referenceReturn = 0;
  const referenceBalances = (summary.trades || []).map(trade => {
    referenceReturn += Number(trade.returnPct) || 0;
    return 1000 * (1 + referenceReturn / 100);
  });
  const tradeRows = (summary.trades || []).map((trade, index) => `
    <tr class="strategy-trade-row ${Number(trade.returnPct) >= 0 ? 'trade-gain' : 'trade-loss'}" data-strategy-trade-index="${index}" tabindex="0" title="Zoom chart to this trade">
      <td data-trade-column="entryTime" title="${escapeHtml(formatCompactDateTime(trade.entryTime))}">${compactTradeDate(trade.entryTime)}</td>
      <td data-trade-column="exitTime" title="${escapeHtml(formatCompactDateTime(trade.exitTime))}">${compactTradeDate(trade.exitTime)}</td>
      <td data-trade-column="returnPct" class="${Number(trade.returnPct) >= 0 ? "positive" : "negative"}" title="Risk-sized account return; underlying price move ${formatSigned(trade.priceMovePct)}%">${formatSigned(trade.returnPct)}%</td>
      <td data-trade-column="priceMovePct" class="${Number(trade.priceMovePct) >= 0 ? "positive" : "negative"}" title="Underlying price change, without account sizing">${formatSigned(trade.priceMovePct)}%</td>
      <td data-trade-column="money" title="Reference balance after this trade, initial EUR 1,000; not currency conversion">${formatNumber(referenceBalances[index], 2)}€</td>
      <td data-trade-column="entryPrice" title="${escapeHtml(String(trade.entryPrice ?? 'Unavailable'))}">${Number.isFinite(trade.entryPrice) ? compactWatchPrice(trade.entryPrice) : '-'}</td>
      <td data-trade-column="exitPrice" title="${escapeHtml(String(trade.exitPrice ?? 'Unavailable'))}">${Number.isFinite(trade.exitPrice) ? compactWatchPrice(trade.exitPrice) : '-'}</td>
    </tr>
  `).join("");
  return `
    <section class="watch-strategy-summary">
      <div class="watch-strategy-heading">
        <strong>${escapeHtml(summary.strategy)}</strong>
        <span>${escapeHtml(summary.symbol)} ${escapeHtml(summary.timeframe)} · ${escapeHtml(summary.executionTimeframe)} exits</span>
      </div>
      <div class="watch-strategy-metrics">
        <span><small>TRADES</small><strong>${summary.completedTrades}</strong></span>
        <span><small>WIN</small><strong>${formatNumber(summary.winRate, 1)}%</strong></span>
        <span title="Realized net P&L / initial account equity; position size evolves with equity"><small>ACCT %</small><strong class="${returnPct >= 0 ? "positive" : "negative"}">${formatSigned(returnPct)}%</strong></span>
        <span><small>SPAN</small><strong>${summary.tradingDays}d</strong></span>
        <span title="Ending reference balance ${formatNumber(1000*(1+returnPct/100), 2)} EUR from initial EUR 1,000; realized trades only, not currency conversion"><small>1000€</small><strong>${formatNumber(1000*(1+returnPct/100), 0)}€</strong></span>
      </div>
      <p class="strategy-history-range" title="${escapeHtml(summary.historyLabel)}">${escapeHtml(summary.historyLabel)}</p>
      <p class="strategy-watcher-status">${escapeHtml(summary.executionTimeframe)} watcher · checked ${escapeHtml(formatClockTime(summary.checkedAt))}</p>
      <p class="strategy-cost-status" title="Costs per side; chart preview excludes open trades">Closed trades · fee ${formatNumber(summary.feePct || 0, 3)}% / slip ${formatNumber(summary.slippagePct || 0, 2)}%</p>
      <div class="watch-strategy-trades">
        <table class="compact-table">
          <thead><tr><th data-trade-column="entryTime">Buy</th><th data-trade-column="exitTime">Exit</th><th data-trade-column="returnPct" title="Net P&L divided by initial account equity">Acct. %</th><th data-trade-column="priceMovePct">Price %</th><th data-trade-column="money" title="Balance after trade, initial EUR 1,000">1000€</th><th data-trade-column="entryPrice">Entry px</th><th data-trade-column="exitPrice">Exit px</th></tr></thead>
          <tbody>${tradeRows || `<tr><td colspan="7">No completed trades.</td></tr>`}</tbody>
        </table>
      </div>
    </section>
  `;
}

function bindCurrentStrategyTrades() {
  currentStrategyContent?.querySelectorAll("[data-strategy-trade-index]").forEach((row) => {
    const activate = () => zoomToStrategyTrade(Number(row.dataset.strategyTradeIndex), row);
    row.addEventListener("click", activate);
    row.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      activate();
    });
  });
}

function zoomToStrategyTrade(index, row) {
  const pane = panes.find((item) => item.node.classList.contains("active-chart")) || panes[0];
  const trade = pane?.strategySummary?.trades?.[index];
  const entryTime = normalizeMarkerTime(trade?.entryTime);
  const exitTime = normalizeMarkerTime(trade?.exitTime);
  if (!pane?.chart || entryTime === null || exitTime === null) return;
  const duration = Math.max(1, exitTime - entryTime);
  const intervalSeconds = timeframeSeconds(pane.timeframeSelect.value);
  const padding = Math.max(intervalSeconds * 5, duration * 0.35);
  pane.chart.timeScale().setVisibleRange({ from: entryTime - padding, to: exitTime + padding });
  syncIndicatorTimeRanges(pane);
  currentStrategyContent?.querySelectorAll(".strategy-trade-row.is-selected").forEach((item) => item.classList.remove("is-selected"));
  row?.classList.add("is-selected");
}

function timeframeSeconds(timeframe) {
  if (timeframe === '1M') return 31 * 86400;
  if (timeframe === '1y') return 366 * 86400;
  const match = String(timeframe || "").toLowerCase().match(/^(\d+)(s|m|h|d|w)$/);
  if (!match) return 3600;
  return Number(match[1]) * ({ s:1, m: 60, h: 3600, d: 86400, w: 604800 }[match[2]] || 3600);
}
function candleCloseTime(time, timeframe) {
  const date = new Date(time * 1000);
  if (timeframe === '1M') return Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)/1000;
  if (timeframe === '1y') return Date.UTC(date.getUTCFullYear()+1,0,1)/1000;
  return time + timeframeSeconds(timeframe);
}

function scheduleWatchlistRefresh() {
  window.clearTimeout(watchlistRefreshTimer);
  watchlistRefreshTimer = window.setTimeout(() => refreshWatchlistData(), 250);
}

async function refreshWatchlistData(force = false) {
  if(!chartSidebarOpen())return;
  if(!watchlistContent||watchlistRefreshInFlight||!window.ChartWatchlists||!watchlistSection?.open)return;
  const rows=watchVisibleRows(), chosen=[...(uiPrefs.watchColumns||['last','signal1h'])], requestKey=watchlistRequestKey(), now=Date.now();
  const dataKey=JSON.stringify(chosen);
  const stale=rows.filter(row=>force||watchlistQuotes.get(window.ChartWatchlists.id(row))?.requestKey!==dataKey||now-(watchlistQuotes.get(window.ChartWatchlists.id(row))?.researchUpdatedAt||0)>WATCHLIST_REFRESH_MS);
  if(!stale.length)return;watchlistRefreshInFlight=true;
  try {for(const record of stale){if(requestKey!==watchlistRequestKey())break;const {source,symbol}=record,key=window.ChartWatchlists.id(record);
    try {const timeframe=timeframeForWatchSymbol(source,'1h');
      const payload=await apiGet('/api/candles?'+new URLSearchParams({source,symbol,timeframe,limit:'50',live_tail:'true',visible_charts:String(visibleChartCount())}));
      const signals=watchlistQuotes.get(key)?.signals||{};
      if(requestKey!==watchlistRequestKey())break;
      const candles=payload.candles||[],metrics=window.ChartPresentation.changes(candles),last=candles.at(-1),volume=candles.filter(row=>row.time>(last?.time||0)-86400);
      watchlistQuotes.set(key,{...watchlistQuotes.get(key),...metrics,signals,volume24h:metrics.change24h&&volume.every(row=>Number.isFinite(row.volume))?volume.reduce((sum,row)=>sum+row.volume,0):null,requestKey:dataKey,updatedAt:Date.now()});
      updateWatchQuoteRow(record);
    }catch(error){watchlistQuotes.set(key,{...watchlistQuotes.get(key),signals:Object.fromEntries(chosen.filter(id=>id.startsWith('signal')).map(id=>[id.slice(6),{score:'ERR',tone:'neutral',direction:'Signal unavailable'}])),requestKey:dataKey,researchUpdatedAt:Date.now()});updateWatchQuoteRow(record);}
  }
    // Publish every visible price before requesting any expensive signal calculation.
    await chartPaint();
    for(const record of stale){
      if(requestKey!==watchlistRequestKey())break;
      const {source,symbol}=record,key=window.ChartWatchlists.id(record),signals={};
      for(const interval of ['4h','1h','15m'].filter(value=>chosen.includes('signal'+value))){
        if(requestKey!==watchlistRequestKey())break;
        if(!config.sources[source]?.timeframes.includes(interval))continue;
        try{const signal=await apiGet('/api/signals?'+new URLSearchParams({source,symbol,timeframe:interval,limit:'300',include_timeframes:'false'}));signals[interval]={score:signal.score,tone:signal.tone||'neutral',direction:signal.signalDirection||'NEUTRAL'};}catch{signals[interval]={score:'ERR',tone:'neutral',direction:'Signal unavailable'};}
      }
      if(requestKey!==watchlistRequestKey())break;
      watchlistQuotes.set(key,{...watchlistQuotes.get(key),signals,researchUpdatedAt:Date.now()});updateWatchQuoteRow(record);
    }
  }finally{watchlistRefreshInFlight=false;if(requestKey!==watchlistRequestKey())scheduleWatchlistRefresh();}
}

function sourceForWatchSymbol(symbol, preferredSource) {
  const preferred = config?.sources?.[preferredSource];
  if (preferred?.symbols?.includes(symbol)) return preferredSource;
  if (config?.sources?.bybit?.symbols?.includes(symbol)) return "bybit";
  return Object.entries(config?.sources || {}).find(([, source]) => source.symbols?.includes(symbol))?.[0] || preferredSource || "bybit";
}

function timeframeForWatchSymbol(source, preferredTimeframe) {
  const timeframes = config?.sources?.[source]?.timeframes || [];
  if (timeframes.includes(preferredTimeframe)) return preferredTimeframe;
  return timeframes.includes("1h") ? "1h" : timeframes[0] || "1h";
}

function setPrimaryChartSymbol(symbol) {
  const pane = panes[0];
  if (!pane || !symbol) return;
  if (!Array.from(pane.symbolSelect.options).some((option) => option.value === symbol)) return;
  pane.symbolSelect.value = symbol;
  syncChartsToolbarFromPane(pane);
  startPane(pane);
  saveState();
  refreshWatchlistData(true);
}

async function loadChartLibrary() {
  if (window.LightweightCharts) return;

  for (const url of CHART_LIBRARY_URLS) {
    try {
      await loadScriptWithTimeout(url, 20000);
      if (window.LightweightCharts) return;
    } catch {
      continue;
    }
  }

  throw new Error("The bundled chart library could not be loaded. Please reload the page.");
}

function loadScriptWithTimeout(src, timeoutMs) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timer = window.setTimeout(() => {
      script.remove();
      reject(new Error(`Timed out loading ${src}`));
    }, timeoutMs);

    script.src = src;
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error(`Failed loading ${src}`));
    };
    document.head.appendChild(script);
  });
}

function chooseRelatedChartSymbol(symbol, available, used) {
  const quote = String(symbol || '').match(/(USDT|USDC|EUR|USD|BTC|ETH)$/)?.[1];
  const sameQuote = quote ? available.filter(value => value.endsWith(quote)) : available;
  const preferred = quote ? ['BTC','ETH','SOL','BNB','XRP','ADA','AVAX','LINK','DOGE','LTC'].map(base => base + quote) : [];
  return [...preferred.filter(value => sameQuote.includes(value)), ...sameQuote, ...available].find(value => !used.has(value)) || symbol || available[0];
}

function renderPanes(count) {
  if (panes.length) saveState();
  const activePane = panes.find(pane => pane.node.classList.contains('active-chart')) || panes[0];
  const anchor = activePane ? state.panes[activePane.index] : state.panes?.[0];
  const source = config.sources[anchor?.source] ? anchor.source : 'bybit';
  const available = config.sources[source]?.symbols || [];
  const saved = [...(state.panes || [])];
  const used = new Set(saved.slice(0,count).map(pane => pane?.symbol).filter(Boolean));
  for (let index = 0; index < count; index += 1) {
    if (saved[index]?.symbol) continue;
    const symbol = index === 0 && !anchor ? (available.includes('BTCUSDT') ? 'BTCUSDT' : available[0]) : chooseRelatedChartSymbol(anchor?.symbol, available, used);
    saved[index] = {...(anchor || {}), source, symbol, marketInstrument: undefined};
    used.add(symbol);
  }
  state = {...state, panes:saved};
  const topbar=document.querySelector('.topbar');
  topbar.append(document.querySelector('#layout-menu'),countSelect.closest('.count-control'));
  document.querySelector(".topbar").append(headerSignalStrip);
  cleanupPanes();
  grid.className = `chart-grid layout-${count}`;
  grid.innerHTML = "";
  panes = [];

  for (let index = 0; index < count; index += 1) {
    const node = template.content.firstElementChild.cloneNode(true);
    grid.appendChild(node);
    panes.push(createPane(node, index));
  }

  saveState();
  syncChartsToolbarFromPane(panes[0]);
}

function cleanupPanes() {
  panes.forEach((pane) => {
    pane.disposed = true;
    if (pane.indicatorList?.indicatorFavouriteListener) window.removeEventListener("indicator-favourites-changed", pane.indicatorList.indicatorFavouriteListener);
    pane.requestId += 1;
    pane.indicatorRequestId += 1;
    pane.strategyRequestId += 1;
    if (pane.ws) pane.ws.close();
    if (pane.pollTimer) clearInterval(pane.pollTimer);
    if (pane.strategyPollTimer) clearTimeout(pane.strategyPollTimer);
    if (pane.resizeObserver) pane.resizeObserver.disconnect();
    pane.drawingTools?.destroy();
    pane.cleanupWorkspace?.();
    pane.cleanupPresentation?.();
    pane.cleanupRangeInteraction?.();
    cancelPaneRangeSync(pane);
  });
  // Stop all callbacks before disposing charts; drawings sync across panes.
  panes.forEach((pane) => {
    clearIndicatorSeries(pane);
    if (pane.chart) pane.chart.remove();
  });
}

function createPane(node, index) {
  const pane = {
    node,
    index,
    disposed: false,
    sourceSelect: node.querySelector(".source-select"),
    symbolSelect: node.querySelector(".symbol-select"),
    timeframeSelect: node.querySelector(".timeframe-select"),
    presetSelect: node.querySelector(".preset-select"),
    backtestButton: node.querySelector(".backtest-button"),
    indicatorButton: node.querySelector(".indicator-button"),
    indicatorMenu: node.querySelector(".indicator-menu"),
    indicatorList: node.querySelector(".indicator-list"),
    signalMarkerToggle: node.querySelector(".signal-marker-toggle"),
    scaleToggle: node.querySelector(".chart-scale-toggle"),
    nowButton: node.querySelector(".chart-now-button"),
    signalBadge: node.querySelector(".signal-badge"),
    ticker: node.querySelector(".ticker"),
    tickerSymbol: node.querySelector(".ticker-symbol"),
    tickerPrice: node.querySelector(".ticker-price"),
    chartEl: node.querySelector(".chart"),
    indicatorPanesEl: node.querySelector(".indicator-panes"),
    markerDetailEl: node.querySelector(".marker-detail-popover"),
    status: node.querySelector(".pane-status"),
    dataDiagnosticsEl: null,
    chart: null,
    series: null,
    overlaySeries: [],
    backtestOverlaySeries: [],
    indicatorCharts: [],
    indicatorInfoById: new Map(),
    signalMarkers: [],
    backtestMarkers: [],
    markerDetailsByTime: new Map(),
    candles: [],
    signalMarkerPrimitive: null,
    ws: null,
    pollTimer: null,
    strategyPollTimer: null,
    strategyWatcherRunning: false,
    pollFailures: 0,
    resizeObserver: null,
    lastPrice: null,
    requestId: 0,
    indicatorRequestId: 0,
    strategyRequestId: 0,
    lastSignalPayload: null,
    strategySummary: { status: "off" },
    logarithmicScale: false,
    rangeSyncing: false,
    rangeSyncFrame: null,
    pendingRangeSyncSource: null,
    syncIndicators: uiPrefs.syncIndicators !== false,
    performanceTimings: {},
  };
  pane.dataDiagnosticsEl = document.createElement("div");
  pane.dataDiagnosticsEl.className = "data-diagnostics";
  pane.status.replaceWith(pane.dataDiagnosticsEl);
  pane.dataDiagnosticsEl.append(pane.status);
  pane.status.classList.add("chart-feed-status");
  node.addEventListener("pointerdown", () => activateChartToolbar(pane));
  node.querySelector(".chart-context").addEventListener("click", () => activateChartToolbar(pane));
  if (index === 0) activateChartToolbar(pane);

  setupChart(pane);
  populateSourceSelect(pane);
  populatePresetSelect(pane);
  populateIndicatorMenu(pane);

  const saved = state.panes?.[index] || {};
  pane.indicatorHeights = saved.indicatorHeights || {};
  pane.indicatorSettings = saved.indicatorSettings || {};
  pane.hiddenIndicators = new Set(saved.hiddenIndicators || []);
  pane.marketInstrument = saved.marketInstrument;
  pane.studyViewportHeight = Number(saved.studyViewportHeight) || null;
  pane.sourceSelect.value = config.sources[saved.source] ? saved.source : "bybit";
  pane.presetSelect.value = config.chart_signal_strategies?.some((preset) => preset.id === saved.signalStrategy)
    ? saved.signalStrategy
    : "none";
  if (!window.ChartAccounts?.canManageTactics()) pane.presetSelect.value = 'demo_relativestrengthv2';
  populateSymbolAndTimeframe(pane, saved);
  setupSymbolSearch(pane);
  restoreIndicators(pane, saved.indicators || []);
  pane.signalMarkerToggle.checked = saved.signalMarkers !== false;
  pane.logarithmicScale = saved.logarithmicScale === true;
  pane.chartStyle = window.ChartPresentation.styles.some(([id]) => id === saved.chartStyle) ? saved.chartStyle : "candles";
  setupChartPresentation(pane);
  pane.cleanupWorkspace = window.ChartWorkspace.attach(pane, {
    pause: () => {
      pane.replayTimeline = pane.candles.map(({ time }) => ({ time }));
      pane.replayNeedsReset = true;
      pane.replayTimeOptions = pane.chart.timeScale().options();
      pane.chart.timeScale().applyOptions({ shiftVisibleRangeOnNewBar: false, allowShiftVisibleRangeOnWhitespaceReplacement: false });
      const priceScale = pane.chart.priceScale("right");
      pane.replayPriceRange = priceScale.getVisibleRange();
      pane.replayAutoScale = priceScale.options().autoScale;
      if (pane.replayPriceRange) restorePriceRange(priceScale,pane.replayPriceRange);
      for (const item of pane.indicatorCharts) {
        const scale = item.chart.priceScale("right"), range = scale.getVisibleRange();
        if (range) restorePriceRange(scale,range);
        item.replayPriceRange = range;
      }
      pane.requestId++; pane.indicatorRequestId++; pane.strategyRequestId++;
      pane.ws?.close(); pane.ws = null;
      clearInterval(pane.pollTimer); clearTimeout(pane.strategyPollTimer);
      clearBacktestOverlaySeries(pane); hideMarkerDetails(pane);
      pane.backtestDiagnostics = {};
      document.querySelector(`.historical-signals[data-pane="${pane.index}"]`)?.remove();
      pane.signalBadge.textContent = "REPLAY";
      window.ChartEntryReadiness.invalidate('Replay: select candle');
      pane.status.textContent = "Replay paused - select a starting candle";
      updateChartMarkers(pane);
    },
    slice: (rows, fullRows) => applyReplaySlice(pane, rows, fullRows),
    resume: (rows, restore) => {
      pane.chart.priceScale("right").applyOptions({ autoScale: pane.replayAutoScale });
      pane.chart.timeScale().applyOptions({ shiftVisibleRangeOnNewBar: pane.replayTimeOptions.shiftVisibleRangeOnNewBar, allowShiftVisibleRangeOnWhitespaceReplacement: pane.replayTimeOptions.allowShiftVisibleRangeOnWhitespaceReplacement });
      pane.replayTimeline = null;
      pane.indicatorRequestId++;
      pane.candles = rows;
      refreshHeaderSignalStrip();
      if (restore && !pane.disposed) { startPane(pane); startStrategyWatcher(pane); }
    },
  });
  applyPanePriceScale(pane);

  [pane.sourceSelect, pane.symbolSelect, pane.timeframeSelect].forEach((select) => {
    select.addEventListener("change", () => {
      pane.historicalSignalRequest = (pane.historicalSignalRequest || 0) + 1;
      document.querySelector(`.historical-signals[data-pane="${pane.index}"]`)?.remove();
      if (select === pane.sourceSelect) {
        populateSymbolAndTimeframe(pane, {
          symbol: pane.symbolSelect.value,
          timeframe: pane.timeframeSelect.value,
        });
      }
      updateSymbolPickerButton(pane);
      window.ChartWorkspace.timeframeControls(pane, config.sources[pane.sourceSelect.value].timeframes);
      startPane(pane);
      saveState();
      renderWatchlist();
      refreshWatchlistData(true);
    });
  });

  pane.presetSelect.addEventListener("change", () => {
    pane.historicalSignalRequest = (pane.historicalSignalRequest || 0) + 1;
    pane.node.querySelector('.historical-signals')?.remove();
    refreshHeaderSignalStrip();
    if (pane.presetSelect.value === "__new_tactic") { pane.presetSelect.value = "none"; renderSelectedStrategy(pane, pane.requestId); saveState(); window.ChartCustomTactics.openEditor(null, pane); return; }
    renderSelectedStrategy(pane, pane.requestId);
    updateWatchlistSignalToggle();
    saveState();
  });

  const tacticMenu=node.querySelector('.tactic-menu');
  if(window.parent!==window&&new URLSearchParams(location.search).get('dashboardModal')==='3'){
    const actions=document.createElement('div');actions.className='dashboard-chart-actions';
    for(const [action,label]of [['open','Open Charts'],['back','Back to Dashboard']]){
      const button=document.createElement('button');button.type='button';button.dataset.dashboardAction=action;button.innerHTML=`<i data-lucide="${action==='open'?'external-link':'arrow-left'}"></i><span>${label}</span>`;button.title=label;
      button.onclick=()=>window.parent.postMessage({type:'zgua-dashboard-chart-action',action},location.origin);actions.append(button);
    }
    tacticMenu.after(actions);
  }
  tacticMenu.addEventListener('toggle',()=>{
    if(!tacticMenu.open)return;
    renderTacticDescription(pane);
    const panel=node.querySelector('.tactic-panel'),rect=tacticMenu.getBoundingClientRect();
    panel.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-panel.offsetWidth-8))+'px';
    panel.style.top=Math.max(8,Math.min(rect.bottom+5,window.innerHeight-panel.offsetHeight-8))+'px';
  });
  document.addEventListener('pointerdown',event=>{if(!tacticMenu.contains(event.target))tacticMenu.open=false;});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')tacticMenu.open=false;});
  window.addEventListener('resize',()=>{tacticMenu.open=false;});

  pane.node.querySelector('.tactic-source-button').onclick = () => window.ChartCustomTactics.openEditor(
    config.chart_signal_strategies.find((item) => item.id === pane.presetSelect.value), pane);

  pane.node.querySelector('.tactic-visibility-button').onclick = () => {
    pane.signalMarkerToggle.checked=!pane.signalMarkerToggle.checked;
    if(pane===panes[0]&&globalSignalToggle)globalSignalToggle.checked=pane.signalMarkerToggle.checked;
    updateChartMarkers(pane); updateWatchlistSignalToggle(); saveState();
  };
  pane.indicatorButton.addEventListener("click", (event) => {
    event.stopPropagation();
    const focusStack = pane.node.querySelector(".chart-stack.chart-focus");
    (focusStack || pane.node.querySelector(".indicator-control")).append(pane.indicatorMenu);
    pane.indicatorMenu.style.position = "fixed";
    pane.indicatorMenu.style.left = Math.max(12, Math.min(pane.indicatorButton.getBoundingClientRect().left, window.innerWidth - Math.min(510, window.innerWidth - 24) - 12)) + "px";
    pane.indicatorMenu.style.top = focusStack ? "34px" : document.querySelector(".topbar").getBoundingClientRect().bottom + "px";
    pane.indicatorMenu.hidden = !pane.indicatorMenu.hidden;
  });

  pane.indicatorList.addEventListener("change", (event) => {
    if (event.target.type !== "checkbox") return;
    if (event.target.checked) { pane.hiddenIndicators.delete(event.target.value); pane.drawingTools?.showIndicators(); }
    startPane(pane);
    saveState();
  });

  pane.signalMarkerToggle.addEventListener("change", () => {
    updateChartMarkers(pane);
    updateWatchlistSignalToggle();
    saveState();
  });
  pane.signalBadge.addEventListener("click", () => openSignalDetails(pane));
  pane.signalBadge.setAttribute("role", "button");
  pane.signalBadge.tabIndex = 0;
  pane.signalBadge.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openSignalDetails(pane); }
  });

  pane.backtestButton.addEventListener("click", () => openBacktestControls(pane));
  pane.scaleToggle.addEventListener("click", () => {
    pane.logarithmicScale = !pane.logarithmicScale;
    applyPanePriceScale(pane);
    saveState();
  });
  pane.nowButton.addEventListener("click", () => jumpPaneToNow(pane));

  startPane(pane);
  startStrategyWatcher(pane);
  return pane;
}

function applyPanePriceScale(pane) {
  const normalMode = LightweightCharts.PriceScaleMode?.Normal ?? 0;
  const logarithmicMode = LightweightCharts.PriceScaleMode?.Logarithmic ?? 1;
  pane.chart.priceScale("right").applyOptions({ mode: pane.logarithmicScale ? logarithmicMode : normalMode });
  pane.scaleToggle.classList.toggle("is-active", pane.logarithmicScale);
  pane.scaleToggle.setAttribute("aria-pressed", String(pane.logarithmicScale));
  pane.scaleToggle.title = `${pane.logarithmicScale ? "Disable" : "Enable"} logarithmic price scale`;
}

function setupChartPresentation(pane) {
  const control = pane.node.querySelector(".chart-style-control"), menu = control.querySelector(".chart-style-menu");
  menu.innerHTML = window.ChartPresentation.styles.map(([id, label]) => `<button type="button" role="menuitemradio" aria-checked="${pane.chartStyle === id}" data-chart-style="${id}">${label}</button>`).join("");
  const select = (style) => {
    const range = pane.chart.timeScale().getVisibleLogicalRange();
    if (pane.signalMarkerPrimitive) { pane.signalMarkerPrimitive.detach(); pane.signalMarkerPrimitive = null; }
    pane.chart.removeSeries(pane.series); pane.chartStyle = style;
    const definition = window.ChartPresentation.styles.find(([id]) => id === style);
    const colors = { upColor: "#12b886", downColor: "#ff5c7a", borderUpColor: "#12b886", borderDownColor: "#ff5c7a", wickUpColor: "#12b886", wickDownColor: "#ff5c7a" };
    const options = definition[2] === "CandlestickSeries" ? { ...colors, ...(style === "hollow" ? { upColor: "#11161d" } : {}) }
      : definition[2] === "BarSeries" ? { upColor: colors.upColor, downColor: colors.downColor }
      : { color: "#58c4dc", lineColor: "#58c4dc", topColor: "#58c4dc40", bottomColor: "#58c4dc05", pointMarkersVisible: style === "markers", lineType: style === "step" ? LightweightCharts.LineType.WithSteps : LightweightCharts.LineType.Simple };
    if (style === "baseline") options.baseValue = { type: "price", price: pane.candles[0]?.close || 0 };
    pane.series = pane.chart.addSeries(LightweightCharts[definition[2]], options);
    pane.series.setData(window.ChartPresentation.seriesData(pane.candles, style));
    applyPanePriceScale(pane); updateChartMarkers(pane);
    if (range) pane.chart.timeScale().setVisibleLogicalRange(range);
    menu.querySelectorAll("[data-chart-style]").forEach((button) => button.setAttribute("aria-checked", String(button.dataset.chartStyle === style)));
    control.querySelector("summary").title = "Chart style: " + definition[1];
    control.open = false; saveState();
  };
  menu.addEventListener("click", (e) => { const button = e.target.closest("[data-chart-style]"); if (button) select(button.dataset.chartStyle); });
  if (pane.chartStyle !== "candles") select(pane.chartStyle);
  pane.node.querySelector(".chart-auto-button").addEventListener("click", () => {
    pane.viewRevision = (pane.viewRevision || 0) + 1;
    pane.liveLogicalRange = null;
    cancelPaneRangeSync(pane);
    pane.autoFitPending = true;
    pane.chart.timeScale().fitContent();
    fitMainCandlePrices(pane);
    for (const { chart } of pane.indicatorCharts) { chart.priceScale("right").applyOptions({ autoScale: true }); chart.timeScale().fitContent(); }
    syncIndicatorTimeRanges(pane);
    requestAnimationFrame(() => requestAnimationFrame(() => { pane.autoFitPending = false; }));
  });
  const stack = pane.node.querySelector(".chart-stack"), fullscreen = pane.node.querySelector(".chart-fullscreen-button");
  const focusIcon = active => {fullscreen.innerHTML=`<i data-lucide="${active?'minimize-2':'maximize-2'}"></i>`;fullscreen.title=active?'Exit fullscreen':'Fullscreen chart and indicators';fullscreen.setAttribute('aria-label',active?'Exit fullscreen':'Fullscreen chart');window.lucide?.createIcons({root:fullscreen});};
  const exitFocus = () => { stack.classList.remove("chart-focus"); fullscreen.setAttribute("aria-pressed", "false"); focusIcon(false); };
  fullscreen.addEventListener("click", async () => {
    if (stack.classList.contains("chart-focus")) { if (document.fullscreenElement === stack) await document.exitFullscreen(); exitFocus(); return; }
    stack.classList.add("chart-focus"); fullscreen.setAttribute("aria-pressed", "true");
    focusIcon(true);
    try { if (stack.requestFullscreen) await stack.requestFullscreen(); } catch { /* Embedded browsers retain in-page focus mode. */ }
  });
  const onFullscreen = () => { if (document.fullscreenElement !== stack) exitFocus(); };
  const onKey = (e) => { if (e.key === "Escape") { if (document.fullscreenElement === stack) document.exitFullscreen().catch(() => {}); exitFocus(); } };
  document.addEventListener("fullscreenchange", onFullscreen); document.addEventListener("keydown", onKey);
  pane.cleanupPresentation = () => { document.removeEventListener("fullscreenchange", onFullscreen); document.removeEventListener("keydown", onKey); exitFocus(); };
}

function validPriceRange(range) {
  return range && Number.isFinite(range.from) && Number.isFinite(range.to) && range.to > range.from;
}

function restorePriceRange(scale, range) {
  if (!validPriceRange(range)) return;
  scale.setVisibleRange(range);
}

function fitMainCandlePrices(pane) {
  let low=Infinity,high=-Infinity;
  for(const bar of pane.candles||[]){
    if(Number.isFinite(bar.low)&&Number.isFinite(bar.high)&&bar.high>=bar.low){low=Math.min(low,bar.low);high=Math.max(high,bar.high);}
  }
  const scale=pane.chart.priceScale('right');
  if(!Number.isFinite(low)||!Number.isFinite(high)){scale.applyOptions({autoScale:true});return;}
  const pad=Math.max((high-low)*.06,Math.abs(high)*.001,1e-12);
  restorePriceRange(scale,{from:pane.logarithmicScale?Math.max(low-pad,low*.5):low-pad,to:high+pad});
}

function updatePresentationSeries(pane, candle) {
  if (pane.chartStyle === "baseline" && pane.candles.length) pane.series.applyOptions({ baseValue: { type: "price", price: pane.candles[0].close } });
  const data = window.ChartPresentation.seriesData(pane.candles, pane.chartStyle);
  if (pane.chartStyle === "heikin" || !candle) pane.series.setData(data);
  else if (data.length) pane.series.update(data.at(-1));
}

function jumpPaneToNow(pane) {
  const candleCount = pane.candles?.length || 0;
  const visibleCount = Math.min(candleCount, 180);
  const range = visibleCount
    ? { from: candleCount - visibleCount, to: candleCount + 4 }
    : null;
  const scrollToLatest = (chart) => {
    const timeScale = chart?.timeScale?.();
    if (range && timeScale?.setVisibleLogicalRange) timeScale.setVisibleLogicalRange(range);
    else if (timeScale?.scrollToRealTime) timeScale.scrollToRealTime();
    else timeScale?.scrollToPosition?.(0, true);
  };
  scrollToLatest(pane.chart);
  pane.indicatorCharts.forEach((item) => scrollToLatest(item.chart));
}

function startStrategyWatcher(pane) {
  if (pane.disposed || pane.replayActive) return;
  if (pane.strategyPollTimer) clearTimeout(pane.strategyPollTimer);
  const intervalMs = 5 * 60 * 1000;
  const closeGraceMs = 5000;
  const now = Date.now();
  const nextCheckAt = (Math.floor(now / intervalMs) + 1) * intervalMs + closeGraceMs;
  pane.strategyPollTimer = setTimeout(async () => {
    if (pane.disposed) return;
    if (pane.presetSelect.value && pane.presetSelect.value !== "none" && !pane.strategyWatcherRunning) {
      pane.strategyWatcherRunning = true;
      try {
        await renderSelectedStrategy(pane, pane.requestId, { silent: true });
      } finally {
        pane.strategyWatcherRunning = false;
      }
    }
    startStrategyWatcher(pane);
  }, Math.max(1000, nextCheckAt - now));
}

function syncChartsToolbarFromPane(pane) {
  if (!pane || !hasElement(globalSourceSelect, globalSymbolSelect, globalTimeframeSelect)) return;
  globalSourceSelect.value = pane.sourceSelect.value;
  populateGlobalSymbolAndTimeframe({
    symbol: pane.symbolSelect.value,
    timeframe: pane.timeframeSelect.value,
  });
  pane.indicatorPanesEl.addEventListener("click", (event) => {
    const infoButton = event.target?.closest?.(".indicator-info-button");
    if (infoButton) {
      const indicatorPane = pane.indicatorInfoById.get(infoButton.dataset.indicatorId);
      if (indicatorPane) openIndicatorInfo(indicatorPane);
    }
    const syncButton = event.target?.closest?.(".indicator-sync-button");
    if (syncButton) {
      pane.syncIndicators = !pane.syncIndicators;
      uiPrefs.syncIndicators = pane.syncIndicators;
      syncButton.textContent = pane.syncIndicators ? "Sync on" : "Sync off";
      saveUiPrefs();
      syncIndicatorTimeRanges(pane);
    }
  });
  restoreGlobalIndicators(selectedIndicators(pane));
  if (globalSignalToggle) globalSignalToggle.checked = pane.signalMarkerToggle.checked;
  updateGlobalIndicatorButton();
}

function setupChart(pane) {
  pane.chart = createBaseChart(pane.chartEl, { height: undefined });
  pane.cleanupRangeInteraction = bindChartRangeInteraction(pane, pane.chart, pane.chartEl);

  const candleOptions = {
    upColor: "#12b886",
    downColor: "#ff5c7a",
    borderUpColor: "#12b886",
    borderDownColor: "#ff5c7a",
    wickUpColor: "#12b886",
    wickDownColor: "#ff5c7a",
  };

  pane.series = addSeries(pane.chart, "candlestick", candleOptions);
  pane.drawingTools = window.ChartDrawingTools.attach(pane, {
    onIndicators: () => {
      const rect = pane.chartEl.getBoundingClientRect();
      pane.node.querySelector(".chart-stack").append(pane.indicatorMenu);
      pane.indicatorMenu.style.position = "fixed";
      pane.indicatorMenu.style.left = Math.max(12, Math.min(rect.left + 44, window.innerWidth - Math.min(510, window.innerWidth - 24) - 12)) + "px";
      pane.indicatorMenu.style.top = Math.min(rect.top + 24, window.innerHeight - 200) + "px";
      pane.indicatorMenu.hidden = !pane.indicatorMenu.hidden;
    },
    getIndicators: () => selectedIndicators(pane),
    setIndicators: (ids) => { restoreIndicators(pane, ids); updateIndicatorButton(pane); saveState(); startPane(pane); },
    onVisibilityChange: () => updateChartMarkers(pane),
  });

  pane.resizeObserver = new ResizeObserver(() => {
    applyIndicatorHeights(pane);
    schedulePaneRangeSync(pane, pane.chart);
  });
  pane.resizeObserver.observe(pane.chartEl);
  pane.resizeObserver.observe(pane.node.querySelector(".chart-stack"));
  if (pane.chart.timeScale().subscribeVisibleLogicalRangeChange) {
    pane.chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      schedulePaneRangeSync(pane, pane.chart);
      if (range && range.from < 20) loadOlderChartHistory(pane);
    });
  } else if (pane.chart.timeScale().subscribeVisibleTimeRangeChange) {
    pane.chart.timeScale().subscribeVisibleTimeRangeChange(() => schedulePaneRangeSync(pane, pane.chart));
  }
  if (pane.chart.subscribeCrosshairMove) {
    pane.chart.subscribeCrosshairMove((param) => { showMarkerDetailsForCrosshair(pane, param); syncPaneCrosshair(pane, pane.chart, param); });
  }
  pane.chart.subscribeClick((param) => {
    if (String(param.hoveredObjectId || '').startsWith('zgua:')) { inspectZguaDivergence(pane, param.hoveredObjectId); return; }
    showHistoricalSignalStrength(pane, param);
  });
}

function syncPaneCrosshair(pane, sourceChart, param) {
  const targets = panes.flatMap((item) => [{ chart: item.chart, host: item.chartEl },
    ...item.indicatorCharts.map((study) => ({ chart: study.chart, host: study.element.querySelector('.indicator-chart') }))]);
  for (const target of targets) {
    if (!target.host || !target.chart) continue;
    let line = target.host.querySelector('.synced-time-crosshair');
    if (!line) { line = document.createElement('div'); line.className = 'synced-time-crosshair'; target.host.append(line); }
    const x = param.point && param.time !== undefined ? target.chart.timeScale().timeToCoordinate(param.time) : null;
    line.hidden = x === null || x < 0 || x > target.host.clientWidth;
    if (!line.hidden) line.style.left = x + 'px';
  }
}

function isCandleBodyClick(pane, param) {
  if (!param.point || !["candles", "hollow", "heikin"].includes(pane.chartStyle)) return false;
  const time = normalizeMarkerTime(param.time);
  const candle = pane.chartStyle === "heikin"
    ? window.ChartPresentation.seriesData(pane.candles, "heikin").find((row) => row.time === time)
    : pane.candles.find((row) => row.time === time);
  if (!candle) return false;
  const x = pane.chart.timeScale().timeToCoordinate(time);
  const open = pane.series.priceToCoordinate(candle.open), close = pane.series.priceToCoordinate(candle.close);
  if (x === null || open === null || close === null) return false;
  const halfWidth = Math.max(0.5, pane.chart.timeScale().options().barSpacing * 0.7 / 2);
  const minY = Math.min(open, close), maxY = Math.max(open, close);
  return Math.abs(param.point.x - x) <= halfWidth && param.point.y >= minY - (maxY - minY < 1 ? 0.5 : 0) && param.point.y <= maxY + (maxY - minY < 1 ? 0.5 : 0);
}

async function showHistoricalSignalStrength(pane, param) {
  if (!window.ChartAccounts?.canUseTactics() || !pane.presetSelect.value || pane.presetSelect.value === 'none' || pane.presetSelect.value === '__new_tactic') return;
  if (pane.replayActive) return;
  if (!param.time || pane.disposed || pane.drawingTools?.isInteracting()) return;
  if (!isCandleBodyClick(pane, param)) return;
  const time = normalizeMarkerTime(param.time);
  const source = pane.sourceSelect.value, symbol = pane.symbolSelect.value, requestId = pane.requestId;
  const asOf = Math.min(Math.floor(Date.now() / 1000), candleCloseTime(time,pane.timeframeSelect.value));
  const id = (pane.historicalSignalRequest || 0) + 1; pane.historicalSignalRequest = id;
  pane.node.querySelector(".historical-signals")?.remove();
  const panel = document.createElement("div"); panel.className = "historical-signals"; panel.setAttribute("aria-live", "polite");
  panel.dataset.pane = String(pane.index);
  pane.node.querySelector(".chart-stack").append(panel);
  panel.innerHTML = `<button type="button" class="historical-signals-close" aria-label="Close historical signals" title="Close"><i data-lucide="x"></i></button><strong>${escapeHtml(symbol)} · ${escapeHtml(formatCompactDateTime(asOf))}</strong><small>${escapeHtml(config.sources[source].label)} · Closed bars as of candle close</small><div class="historical-signals-body">Loading 4h / 1h / 15m...</div>`;
  window.lucide.createIcons();
  panel.querySelector("button").onclick = () => { pane.historicalSignalRequest++; panel.remove(); };
  const handle = panel.querySelector("strong");
  handle.tabIndex = 0; handle.title = "Move signal details";
  handle.setAttribute("aria-label", "Move signal details");
  let drag;
  const move = (x, y) => {
    const parent = panel.parentElement;
    panel.style.right = "auto";
    panel.style.left = Math.max(42, Math.min(Math.max(42, parent.clientWidth - panel.offsetWidth), x)) + "px";
    panel.style.top = Math.max(0, Math.min(Math.max(0, parent.clientHeight - panel.offsetHeight), y)) + "px";
  };
  handle.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    const box = panel.getBoundingClientRect(); drag = { x: event.clientX - box.left, y: event.clientY - box.top };
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointermove = (event) => {
    if (!drag) return;
    const box = panel.parentElement.getBoundingClientRect(); move(event.clientX - box.left - drag.x, event.clientY - box.top - drag.y);
  };
  handle.onpointerup = handle.onpointercancel = () => { drag = null; };
  handle.onkeydown = (event) => {
    const delta = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
    if (delta) { event.preventDefault(); move(panel.offsetLeft + delta[0], panel.offsetTop + delta[1]); }
  };
  try {
    const preset = config.chart_signal_strategies.find(item=>item.id===pane.presetSelect.value);
    if (preset) {
      const rows = await window.ChartEntryReadiness.evaluate(pane,preset,asOf);
      if (!panel.isConnected || pane.disposed || requestId !== pane.requestId || id !== pane.historicalSignalRequest) return;
      panel.querySelector('small').textContent = preset.label + ' · Direction / entry quality';
      panel.querySelector('.historical-signals-body').innerHTML = rows.map(row=>`<div class="historical-signal-row ${row.score>=60?'positive':row.score!==null&&row.score<=40?'negative':'neutral'}" title="${escapeHtml(window.ChartEntryReadiness.title(row,preset,source,symbol))}"><b>${row.timeframe}</b><span>${escapeHtml(row.direction||'Unavailable')} ${row.score ?? ''} · ${escapeHtml(row.status)}</span></div>`).join('');
      return;
    }
    const payload = await apiGet(`/api/signals/at?${new URLSearchParams({ source, symbol, as_of: String(asOf) })}`);
    if (!panel.isConnected || pane.disposed || requestId !== pane.requestId || id !== pane.historicalSignalRequest || source !== pane.sourceSelect.value || symbol !== pane.symbolSelect.value) return;
    panel.querySelector(".historical-signals-body").innerHTML = payload.timeframes.map((row) => `<div class="historical-signal-row ${escapeHtml(row.tone || "neutral")}" title="${escapeHtml(row.error || 'Closed bars only; last bar ' + formatCompactDateTime(row.lastClosedTime))}"><b>${row.timeframe}</b>${row.error ? `<span>Unavailable: ${escapeHtml(row.error)}</span>` : `<span>${escapeHtml(row.direction)} ${row.score}</span><span>L ${row.longPct}% / S ${row.shortPct}%</span>`}</div>`).join("");
  } catch (error) { if (panel.isConnected && !pane.disposed && id === pane.historicalSignalRequest) panel.querySelector(".historical-signals-body").textContent = error.message; }
}

function updateSymbolPickerButton(pane) {
  const button = pane.node.querySelector(".symbol-picker-button");
  if (!button) return;
  const market = config.sources[pane.sourceSelect.value];
  const display = pane.marketInstrument?.symbol === pane.symbolSelect.value ? pane.marketInstrument.displaySymbol : pane.symbolSelect.value + (market.marketType === "Perpetual" ? ".P" : "");
  button.querySelector(".selected-symbol").textContent = display;
  button.querySelector(".selected-market").textContent = config.sources[pane.sourceSelect.value].label;
  button.title = pane.symbolSelect.value + " · " + config.sources[pane.sourceSelect.value].label;
  const context = pane.node.querySelector(".chart-context");
  if (context) context.textContent = display + " · " + pane.timeframeSelect.value + " · " + market.exchange;
}

function setupSymbolSearch(pane) {
  const button = pane.node.querySelector(".symbol-picker-button");
  updateSymbolPickerButton(pane);
  button.addEventListener("click", () => window.SymbolPicker.open({
    sources: config.sources, source: pane.sourceSelect.value, symbol: button.querySelector(".selected-symbol").textContent,
    onSelect: (record) => {
      if (pane.disposed) return;
      const timeframe = pane.timeframeSelect.value;
      const sourceConfig = config.sources[record.source];
      if (!sourceConfig.symbols.includes(record.symbol)) sourceConfig.symbols.push(record.symbol);
      pane.sourceSelect.value = record.source;
      pane.marketInstrument = record;
      populateSymbolAndTimeframe(pane, { symbol: record.symbol, timeframe });
      pane.historicalSignalRequest = (pane.historicalSignalRequest || 0) + 1;
      pane.node.querySelector(".historical-signals")?.remove();
      startPane(pane); saveState(); renderWatchlist(); refreshWatchlistData(true);
    },
  }));
}

function createBaseChart(element, overrides = {}) {
  const chart=LightweightCharts.createChart(element, {
    autoSize: true,
    layout: {
      background: { color: "#11161d" },
      textColor: "#9ca8b7",
      fontFamily: getComputedStyle(document.body).fontFamily,
      fontSize: Number(uiPrefs.chartFontSize) || 12,
    },
    grid: {
      vertLines: { color: "rgba(255, 255, 255, 0.05)" },
      horzLines: { color: "rgba(255, 255, 255, 0.05)" },
    },
    rightPriceScale: { borderColor: "#26313d", minimumWidth: 0 },
    timeScale: { borderColor: "#26313d", timeVisible: true, secondsVisible: false, shiftVisibleRangeOnNewBar: false, allowShiftVisibleRangeOnWhitespaceReplacement: false },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    ...overrides,
  });
  if(window.ChartLocalTime)chart.applyOptions(ChartLocalTime.options());
  return chart;
}

function addSeries(chart, type, options) {
  if (type === "candlestick") {
    return chart.addCandlestickSeries
      ? chart.addCandlestickSeries(options)
      : chart.addSeries(LightweightCharts.CandlestickSeries, options);
  }
  if (type === "histogram") {
    return chart.addHistogramSeries
      ? chart.addHistogramSeries(options)
      : chart.addSeries(LightweightCharts.HistogramSeries, options);
  }
  return chart.addLineSeries
    ? chart.addLineSeries(options)
    : chart.addSeries(LightweightCharts.LineSeries, options);
}

function populateSourceSelect(pane) {
  pane.sourceSelect.innerHTML = Object.entries(config.sources)
    .map(([value, item]) => `<option value="${value}">${item.label}</option>`)
    .join("");
}

function populatePresetSelect(pane) {
  if (!window.ChartAccounts?.canManageTactics()) {
    pane.presetSelect.innerHTML = '<option value="demo_relativestrengthv2">RelativeStrengthV2</option>';
    pane.presetSelect.disabled = true; pane.presetSelect.title = 'Guest demo: RelativeStrengthV2 only';return;
  }
  pane.presetSelect.disabled = false;
  pane.presetSelect.innerHTML = [
    `<option value="none">None (signals off)</option>`,
    ...(config.chart_signal_strategies || []).filter((preset) => !preset.custom).map((preset) => `<option value="${preset.id}">${escapeHtml(preset.label)}</option>`),
    '<optgroup label="My tactics">' + (config.chart_signal_strategies || []).filter((preset) => preset.custom).map((preset) => `<option value="${preset.id}">${escapeHtml(preset.label)}</option>`).join('') + '</optgroup>',
    '<option value="__new_tactic">+ New tactic</option>',
  ].join("");
}

function mergeCustomTactics() {
  if (!window.ChartAccounts?.canManageTactics()) return;
  config.chart_signal_strategies = (config.chart_signal_strategies || []).filter((item) => !item.custom).concat(
    window.ChartCustomTactics.list().map((item) => ({id:item.id, label:item.name, strategy:item.baseStrategy, params:{}, custom:true})));
}

function refreshCustomTactics() {
  mergeCustomTactics();
  for (const pane of panes) {
    const previous = pane.presetSelect.value; populatePresetSelect(pane);
    pane.presetSelect.value = config.chart_signal_strategies.some(item => item.id === previous) ? previous : 'none';
    renderSelectedStrategy(pane, pane.requestId).catch(console.error);
  }
  saveState();
}

async function customTacticOptions(pane, record) {
  if (['1M','1y'].includes(pane.timeframeSelect.value)) throw new Error('Monthly and yearly are chart-inspection timeframes; calendar tactic execution is not validated yet.');
  if (record?.baseStrategy === 'ZGUA' || /BASE_STRATEGY\s*=\s*['"]ZGUA['"]/.test(record?.code || '')) {
    const candles = pane.candles.slice(-5000);
    const response = await fetch('/api/zgua/events', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({candles, params:pane.indicatorSettings.zgua || {}})});
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Divergence detection failed');
    return {candles, divergenceEvents:payload.events, interval:pane.timeframeSelect.value, symbol:pane.symbolSelect.value, source:pane.sourceSelect.value};
  }
  if (pane.timeframeSelect.value.endsWith('s')) throw new Error('Use a minute-or-higher chart for tactic backtests; 1s is inspection-only.');
  if (!pane?.candles?.length) throw new Error('Wait for chart candles before backtesting.');
  const response = await fetch('/api/candles?source=bybit&symbol=BTCUSDT&timeframe=4h&limit=2500');
  const payload = await response.json();
  if (!response.ok || !payload.candles?.length) throw new Error(payload.error || 'BTC benchmark candles unavailable.');
  const options = {candles:pane.candles.slice(-5000), regimeCandles:payload.candles, benchmarkCandles:payload.candles,
    interval:pane.timeframeSelect.value, benchmarkInterval:'4h', symbol:pane.symbolSelect.value, source:pane.sourceSelect.value};
  if (record?.baseStrategy === 'RelativeStrengthFreshV3' || /BASE_STRATEGY\s*=\s*['"]RelativeStrengthFreshV3['"]/.test(record?.code || '') || record?.code?.includes('researchExitMode')) {
    const asOf=pane.replayActive?pane.candles.at(-1).time+timeframeSeconds(options.interval):Math.floor(Date.now()/1000);
    options.asOf = asOf;
    options.candles=options.candles.filter(bar=>bar.time+timeframeSeconds(options.interval)<=asOf);
    const limit=Math.min(50000,Math.max(300,Math.ceil(options.candles.length*timeframeSeconds(options.interval)/300)));
    const execution=await apiGet('/api/candles?'+new URLSearchParams({source:options.source,symbol:options.symbol,timeframe:'5m',limit:String(limit),before:String(asOf)}));
    options.executionCandles=(execution.candles||[]).filter(bar=>bar.time+300<=asOf);
    options.executionInterval='5m';
  }
  return options;
}

function populateSymbolAndTimeframe(pane, saved) {
  const sourceConfig = config.sources[pane.sourceSelect.value];
  if (/^[A-Za-z0-9.:@/^=_-]{1,96}$/.test(saved.symbol || "") && !sourceConfig.symbols.includes(saved.symbol)) sourceConfig.symbols.push(saved.symbol);
  pane.symbolSelect.innerHTML = sourceConfig.symbols
    .map((symbol) => `<option value="${escapeHtml(symbol)}">${escapeHtml(symbol)}</option>`)
    .join("");
  pane.timeframeSelect.innerHTML = sourceConfig.timeframes
    .map((timeframe) => `<option value="${timeframe}">${timeframe}</option>`)
    .join("");

  pane.symbolSelect.value = sourceConfig.symbols.includes(saved.symbol) ? saved.symbol : sourceConfig.symbols.includes("BTCUSDT") ? "BTCUSDT" : sourceConfig.symbols[0];
  pane.timeframeSelect.value = sourceConfig.timeframes.includes(saved.timeframe) ? saved.timeframe : sourceConfig.timeframes.includes("1h") ? "1h" : sourceConfig.timeframes[0];
  window.ChartWorkspace.timeframeControls(pane, sourceConfig.timeframes);
  updateSymbolPickerButton(pane);
}

function populateIndicatorMenu(pane) {
  pane.indicatorList.innerHTML = config.indicators
    .map((indicator) => `
      <label class="indicator-option">
        <input type="checkbox" value="${indicator.id}">
        <span>${escapeHtml(indicator.label)}</span>
      </label>
    `)
    .join("");
  addIndicatorSearch(pane.indicatorList);
}

function addIndicatorSearch(host) {
  host.classList.add("indicator-picker");
  const nav = document.createElement("nav"); nav.className = "indicator-categories";
  nav.setAttribute("aria-label", "Indicator categories");
  const content = document.createElement("div"); content.className = "indicator-picker-content";
  while (host.firstChild) content.append(host.firstChild);
  host.append(nav, content);
  let category = "all";
  for (const [id, title, icon] of [["all", "All", "list"], ["favourites", "Favourites", "star"], ["top", "Top", "trending-up"], ["my", "Personal", "user-round"]]) {
    const button = document.createElement("button"); button.type = "button"; button.dataset.category = id;
    button.innerHTML = `<i data-lucide="${icon}"></i><span>${title}</span>`;
    if (id === "top") button.title = "Curated popular studies; not a live TradingView ranking";
    button.onclick = () => { category = id; update(); };
    nav.append(button);
  }
  const create = document.createElement("button"); create.type = "button";
  create.innerHTML = '<i data-lucide="plus"></i><span>New indicator</span>';
  create.onclick = () => window.ChartCustomIndicators.openEditor(null); nav.append(create);
  for (const label of content.querySelectorAll(".indicator-option")) {
    const row = document.createElement("div"); row.className = "indicator-picker-row";
    label.replaceWith(row); row.append(label);
    const star = document.createElement("button"); star.type = "button"; star.className = "indicator-favourite";
    star.innerHTML = '<i data-lucide="star"></i>';
    star.onclick = (event) => {
      event.stopPropagation();
      const favourites = indicatorFavourites(), id = label.querySelector("input").value;
      if (favourites.has(id)) favourites.delete(id); else favourites.add(id);
      localStorage.setItem(indicatorFavouriteKey(), JSON.stringify([...favourites]));
      window.ChartAccounts?.changed();
      window.dispatchEvent(new Event("indicator-favourites-changed"));
    };
    const source = document.createElement("button"); source.type = "button"; source.className = "indicator-source-button";
    source.title = "View Python source"; source.setAttribute("aria-label", "View Python source: " + label.textContent.trim());
    source.innerHTML = '<i data-lucide="code-2"></i>';
    source.onclick = (event) => { event.stopPropagation(); showIndicatorSource(label.querySelector("input").value); };
    row.append(star, source);
  }
  const search = document.createElement("input"); search.type = "search";
  search.className = "indicator-search"; search.placeholder = "Search indicators"; search.setAttribute("aria-label", "Search indicators");
  const empty = document.createElement("p"); empty.className = "indicator-search-empty"; empty.textContent = "No matching indicators"; empty.hidden = true;
  content.prepend(search); content.append(empty);
  const update = () => {
    const favourites = indicatorFavourites(); let matches = 0;
    for (const button of nav.querySelectorAll("[data-category]")) button.setAttribute("aria-pressed", String(button.dataset.category === category));
    for (const row of content.querySelectorAll(".indicator-picker-row")) {
      const label = row.querySelector("label"), id = label.querySelector("input").value, star = row.querySelector(".indicator-favourite");
      star.setAttribute("aria-pressed", String(favourites.has(id)));
      star.title = (favourites.has(id) ? "Remove from" : "Add to") + " favourites";
      star.setAttribute("aria-label", star.title + ": " + label.textContent.trim());
      row.hidden = !indicatorPickerMatches(id, label.textContent, search.value, category, favourites);
      if (!row.hidden) matches++;
    }
    empty.textContent = category === "favourites" && !search.value.trim() ? "No favourite indicators yet" : "No matching indicators";
    empty.hidden = matches > 0;
  };
  search.oninput = update;
  if (host.indicatorFavouriteListener) window.removeEventListener("indicator-favourites-changed", host.indicatorFavouriteListener);
  host.indicatorFavouriteListener = update;
  window.addEventListener("indicator-favourites-changed", update);
  update();
  window.lucide?.createIcons({ root: host });
}

function indicatorFavouriteKey() {
  return window.ChartAccounts?.key("zgua-indicator-favourites-v1") || "zgua-indicator-favourites-v1";
}

function showIndicatorSource(id) { return window.ChartCustomIndicators.openEditor(id); }

function refreshCustomIndicatorMenus() {
  config.indicators = config.indicators.filter((item) => !item.custom).concat(window.ChartCustomIndicators.list());
  for (const pane of panes) {
    const selected = selectedIndicators(pane);
    populateIndicatorMenu(pane); restoreIndicators(pane, selected);
    renderIndicators(pane, pane.requestId).catch((error) => { console.error(error); });
  }
  populateGlobalIndicatorMenu();
  saveState();
}

function indicatorFavourites() {
  try {
    const stored = JSON.parse(localStorage.getItem(indicatorFavouriteKey()));
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : []);
  } catch { return new Set(); }
}

function indicatorPickerMatches(id, label, query, category, favourites) {
  const top = ["rsi", "macd", "ema", "sma", "bbands", "volume", "vwap", "atr", "supertrend", "stochrsi", "adx", "squeeze", "wavetrend", "cipherb", "market_structure", "utbot", "squeeze_lb", "wavetrend_lb", "vixfix", "supertrend_kivanc"];
  return (label + " " + id).toLowerCase().includes(query.trim().toLowerCase())
    && (category !== "favourites" || favourites.has(id))
    && (category !== "top" || top.includes(id))
    && (category !== "my" || id.startsWith("custom_"));
}

function restoreIndicators(pane, ids) {
  const selected = new Set(ids);
  pane.indicatorList.querySelectorAll("input[type='checkbox']").forEach((input) => {
    input.checked = selected.has(input.value);
  });
}

function selectedIndicators(pane) {
  return Array.from(pane.indicatorList.querySelectorAll("input[type='checkbox']:checked")).map((input) => input.value);
}

async function startPane(pane) {
  if(pane.node.classList.contains('active-chart'))window.ChartPerformance?.refresh();
  if (pane.disposed) return;
  if (pane.replayActive) pane.exitReplay(false);
  updateSymbolPickerButton(pane);
  const loadStartedAt = performance.now();
  const requestId = pane.requestId + 1;
  pane.requestId = requestId;
  if (pane.ws) pane.ws.close();
  if (pane.pollTimer) clearInterval(pane.pollTimer);
  pane.ws = null;
  pane.pollTimer = null;
  pane.lastPrice = null;
  pane.historyLoaded = false;
  window.BtcContextWorkspace?.ready(pane);
  refreshHeaderSignalStrip();
  pane.historyError = null;
  pane.olderHistoryExhausted = false;
  pane.olderHistoryLoading = false;
  pane.olderHistoryRetryAt = 0;
  clearIndicatorSeries(pane);
  clearSignalMarkers(pane);
  clearBacktestMarkers(pane);
  pane.status.textContent = "Loading candles...";
  pane.tickerSymbol.textContent = pane.symbolSelect.value;
  pane.tickerPrice.textContent = "Loading";

  try {
    const candlePayload = await loadCandles(pane, { limit: historyLimitForPane() });
    if (requestId !== pane.requestId) return;
    const candles = candlePayload.candles;
    if (!candles.length) throw new Error("No historical candles returned");
    pane.candleDiagnostics = candlePayload.diagnostics || {};
    pane.candles = candles;
    const price=Math.abs(candles.at(-1).close);
    const precision=price>=100?2:price>=1?4:Math.min(12,Math.max(6,Math.ceil(-Math.log10(price||1))+4));
    pane.series.applyOptions({priceFormat:{type:'price',precision,minMove:10**-precision}});
    const priceContext=[pane.sourceSelect.value,pane.symbolSelect.value,pane.timeframeSelect.value].join(':');
    if(pane.priceContext!==priceContext){pane.priceContext=priceContext;pane.chart.priceScale('right').applyOptions({autoScale:true});}
    pane.chart.timeScale().applyOptions({secondsVisible:pane.timeframeSelect.value.endsWith('s')});
    if (candlePayload.diagnostics?.liveOnly) pane.olderHistoryExhausted=true;
    pane.historyLoaded = true;
    refreshHeaderSignalStrip();
    const chartStartedAt = performance.now();
    if (pane.chartStyle && pane.chartStyle !== "candles") updatePresentationSeries(pane);
    else pane.series.setData(candles);
    pane.performanceTimings.chartSetDataMs = Math.round((performance.now() - chartStartedAt) * 10) / 10;
    jumpPaneToNow(pane);
    if(pane.index===0&&!pane.openedFullscreenFromLink&&new URLSearchParams(location.search).get('fullscreen')==='1'){
      pane.openedFullscreenFromLink=true;
      pane.node.querySelector('.chart-fullscreen-button').click();
    }
    if (candles.length) updateTicker(pane, candles[candles.length - 1].close);
    const strategySelected = pane.presetSelect.value && pane.presetSelect.value !== "none";
    const indicators = () => renderIndicators(pane, requestId).catch((error) => {
        if (pane.disposed || requestId !== pane.requestId) return;
        const failure = document.createElement("div"); failure.className = "indicator-load-error";
        failure.setAttribute("role", "alert"); failure.textContent = "Indicators unavailable: " + error.message;
        pane.indicatorPanesEl.replaceChildren(failure);
        pane.indicatorPanesEl.style.gridTemplateRows = "64px";
        console.error("Indicator rendering failed", error);
      });
    await Promise.allSettled([indicators(),renderSelectedStrategy(pane,requestId),renderSignals(pane,requestId,{sidebarOnly:strategySelected})]);
    if (pane.disposed || requestId !== pane.requestId) return;
    pane.status.textContent = candleStatusText(candlePayload);
    pane.performanceTimings.totalLoadMs = Math.round((performance.now() - loadStartedAt) * 10) / 10;
    console.debug("ZguaCharts render timing", pane.symbolSelect.value, pane.timeframeSelect.value, pane.performanceTimings);
    renderDataDiagnostics(pane);
    window.BtcContextWorkspace?.ready(pane);
  } catch (error) {
    if (requestId !== pane.requestId) return;
    pane.historyError = error.message;
    pane.status.textContent = `Historical candles unavailable: ${error.message}`;
  }

  startPaneFeed(pane,requestId);
}

function startPaneFeed(pane,requestId) {
  if (pane.disposed || requestId !== pane.requestId) return;
  if(pane.feedRequestId===requestId)return;
  pane.feedRequestId=requestId;
  const aggregatedTimeframe = ["2m", "6m", "12m", "1M", "1y"].includes(pane.timeframeSelect.value);
  if (pane.sourceSelect.value.startsWith('bybit') && pane.timeframeSelect.value === '1s') {
    window.ChartSecondCandles.connect(pane,requestId);
  } else if (pane.sourceSelect.value === "bybit" && !aggregatedTimeframe) {
    connectBybit(pane, requestId);
  } else if (pane.sourceSelect.value === "hyperliquid" && !aggregatedTimeframe) {
    connectHyperliquid(pane, requestId);
  }

  if (pane.sourceSelect.value === "yfinance") {
    startYfinancePolling(pane);
  }
  if (!(pane.sourceSelect.value.startsWith('bybit')&&pane.timeframeSelect.value==='1s') && pane.sourceSelect.value !== "yfinance" && (aggregatedTimeframe || config.sources[pane.sourceSelect.value].live === "polling")) startBinancePolling(pane);
}

function startBinancePolling(pane) {
  const requestId = pane.requestId;
  const refresh = async () => {
    if (pane.disposed || pane.requestId !== requestId || pane.replayActive) return;
    try {
      const payload = await loadCandles(pane, { limit: ['1M','1y'].includes(pane.timeframeSelect.value) ? 2 : 50, liveTail: true });
      if (pane.disposed || pane.requestId !== requestId || pane.replayActive) return;
      if (payload.diagnostics?.degraded_to_stale_cache) throw new Error('Latest candles unavailable; cached data is stale.');
      const merged = new Map(pane.candles.map((row) => [row.time, row]));
      const changed = payload.candles.some(row => {
        const old = merged.get(row.time);
        return !old || ['open','high','low','close','volume'].some(key => old[key] !== row[key]);
      });
      for (const row of payload.candles) merged.set(row.time, row);
      pane.candles = [...merged.values()].sort((a, b) => a.time - b.time);
      if(pane.timeframeSelect.value==='1s')pane.candles=pane.candles.slice(-5000);
      const range = pane.chart.timeScale().getVisibleLogicalRange();
      if (changed) {
        freezeLivePriceScale(pane);
        const priceRange = pane.autoFitPending ? null : pane.chart.priceScale('right').getVisibleRange();
        alignStudyTimelines(pane);
        if (pane.chartStyle && pane.chartStyle !== "candles") updatePresentationSeries(pane); else pane.series.setData(pane.candles);
        if (priceRange) restorePriceRange(pane.chart.priceScale('right'),priceRange);
        if (range) pane.chart.timeScale().setVisibleLogicalRange(range);
      }
      if (pane.candles.length) updateTicker(pane, pane.candles.at(-1).close);
      if (changed && (pane.timeframeSelect.value !== '1s' || Date.now()-(pane.secondStudyRefreshAt||0)>2000)) {
        pane.secondStudyRefreshAt=Date.now();
        await renderIndicators(pane,requestId);
      }
    } catch (error) { if (!pane.disposed && pane.requestId === requestId) pane.status.textContent = "Market feed: " + error.message; }
    if (!pane.disposed && pane.requestId === requestId && !pane.replayActive) pane.pollTimer = setTimeout(refresh, pane.timeframeSelect.value==='1s'?1000:10000);
  };
  pane.pollTimer = setTimeout(refresh, pane.timeframeSelect.value==='1s'?1000:10000);
}

async function renderSignals(pane, requestId, options = {}) {
  if (['1M','1y'].includes(pane.timeframeSelect.value)) { clearSignalMarkers(pane); return; }
  if (!window.ChartAccounts?.canUseTactics()) { clearSignalMarkers(pane); return; }
  if (pane.timeframeSelect.value.endsWith('s')) return;
  // Signals are scored by /api/signals. The browser only renders the returned
  // badge, details, and optional chart markers.
  if (!options.sidebarOnly) {
    resetSignalBadge(pane);
    clearSignalMarkers(pane);
  }

  const params = new URLSearchParams({
    source: pane.sourceSelect.value,
    symbol: pane.symbolSelect.value,
    timeframe: pane.timeframeSelect.value,
    limit: String(Math.min(Math.max(pane.candles.length, 300), 500)),
    include_timeframes: "false",
  });
  const response = await fetch(`/api/signals?${params}`);
  const payload = await response.json();
  if (requestId !== pane.requestId) return;
  if (!response.ok) throw new Error(payload.error || "Signal request failed");

  pane.lastSignalPayload = payload;
  watchlistQuotes.set(pane.sourceSelect.value+':'+pane.symbolSelect.value, {
    ...(watchlistQuotes.get(pane.sourceSelect.value+':'+pane.symbolSelect.value) || {}),
    score: payload.score,
    tone: payload.tone || "neutral",
    direction: payload.signalDirection || "NEUTRAL",
    updatedAt: Date.now(),
  });
  if (!options.sidebarOnly) {
    pane.signalMarkers = payload.markers || [];
    updateSignalBadge(pane, payload);
    updateChartMarkers(pane);
  }
  updateChartsPanels(pane, payload);
}

async function renderSelectedStrategy(pane, requestId, options = {}) {
  updateTacticVisibility();
  if (!window.ChartAccounts?.canUseTactics()) {
    pane.strategyPayload=null;pane.strategySummary={status:'off'};
    clearSignalMarkers(pane);clearBacktestMarkers(pane);return;
  }
  if (pane.timeframeSelect.value.endsWith('s')) {pane.strategyPayload=null;pane.strategySummary={status:'off'};pane.signalBadge.textContent='1s VIEW';pane.signalBadge.title='Sub-minute chart inspection only; tactic backtests and paper configuration unchanged.';return;}
  if (['1M','1y'].includes(pane.timeframeSelect.value)) { pane.strategyPayload=null;pane.strategySummary={status:'off'};clearSignalMarkers(pane);clearBacktestMarkers(pane);pane.signalBadge.textContent='CALENDAR VIEW';pane.signalBadge.title='Monthly/yearly charts and indicators; calendar tactic execution is not validated yet.';return; }
  if (pane.replayActive) return;
  if (!pane.historyLoaded || !pane.candles.length) return;
  const strategyRequestId = ++pane.strategyRequestId;
  if (!options.silent) {
    pane.strategyPayload = null;
    clearSignalMarkers(pane);
    clearBacktestMarkers(pane);
    resetSignalBadge(pane);
  }

  const presetId = pane.presetSelect.value;
  if (!presetId || presetId === "none") {
    pane.strategyPayload = null;
    pane.strategySummary = { status: "off" };
    pane.signalBadge.textContent = "SIGNALS OFF";
    pane.signalBadge.title = "Choose a tested strategy to show entries and exits.";
    renderWatchlist();
    return;
  }

  const preset = (config.chart_signal_strategies || []).find((item) => item.id === presetId);
  if(preset?.strategy==='RelativeStrengthFreshV3'&&(timeframeSeconds(pane.timeframeSelect.value)<=300||timeframeSeconds(pane.timeframeSelect.value)%300!==0)){
    pane.strategyPayload=null;clearSignalMarkers(pane);clearBacktestMarkers(pane);
    pane.strategySummary={status:'unsupported',strategy:preset.label,message:'FreshV3 requires a signal timeframe above 5 minutes, divisible by 5 minutes, and real 5m execution history. Use 15m, 30m, 1h or 4h.',compatibleChart:'/charts?'+new URLSearchParams({source:pane.sourceSelect.value,symbol:pane.symbolSelect.value,timeframe:'15m'})};
    pane.signalBadge.textContent='USE 15m+';pane.signalBadge.title=pane.strategySummary.message;renderWatchlist();return;
  }
  if (!options.silent) pane.strategySummary = { status: "loading", strategy: preset?.label || presetId };
  if (!options.silent) {
    pane.signalBadge.textContent = "LOADING";
    pane.signalBadge.title = preset?.label || presetId;
    renderWatchlist();
  }
  try {
    const strategyStartedAt = performance.now();
    const strategyCandleLimit = Math.min(Math.max(pane.candles.length, 300), preset.demo ? 2500 : 5000);
    const request = {
      source: pane.sourceSelect.value,
      symbol: pane.symbolSelect.value,
      timeframe: pane.timeframeSelect.value,
      executionTimeframe: preset.strategy === 'ZGUA' ? pane.timeframeSelect.value : defaultExecutionTimeframe(pane.timeframeSelect.value),
      period: periodForChartCandles(pane.timeframeSelect.value, strategyCandleLimit),
      strategy: preset.strategy,
      params: preset.strategy === 'ZGUA' ? {...preset.params, ...pane.indicatorSettings.zgua} : preset.params || {},
      paramsSource: preset.label,
      limit: String(strategyCandleLimit),
      feePct: ['ZGUA','RelativeStrengthFreshV3'].includes(preset.strategy) || preset.params?.researchExitMode || preset.demo ? 0.055 : 0,
      slippagePct: ['ZGUA','RelativeStrengthFreshV3'].includes(preset.strategy) || preset.params?.researchExitMode || preset.demo ? 0.02 : 0,
      allowShorts: false,
      includeFullTrades: true,
      saveHistory: false,
      mode: "chart-preview",
    };
    const cachedResult = preset.custom
      ? {payload: await window.ChartCustomTactics.backtest(window.ChartCustomTactics.get(preset.id), pane), cached: false}
      : await cachedStrategyBacktest(strategyCacheKey(pane, {...preset, params:request.params}, strategyCandleLimit), request);
    const payload = cachedResult.payload;
    pane.performanceTimings.strategyMs = Math.round((performance.now() - strategyStartedAt) * 10) / 10;
    pane.performanceTimings.strategyCached = cachedResult.cached;
    if (requestId !== pane.requestId || strategyRequestId !== pane.strategyRequestId) return;

    pane.backtestMarkers = markersFromBacktestPayload(payload, {
      includeEndOfDataExit: false,
      prefix: "",
      strategyName: preset.label,
      strategyParams: preset.params || {},
    });
    renderBacktestOverlays(pane, payload);
    pane.backtestDiagnostics = payload.diagnostics?.overlay_rendering || payload.overlayDiagnostics || {};
    updateChartMarkers(pane);
    renderDataDiagnostics(pane);
    pane.strategyPayload = payload;
    updateStrategyBadge(pane, payload, preset);
    const trades = normalizedTrades(payload);
    const completedTrades = trades.filter((trade) => !/end of data/i.test(String(trade.exit_reason ?? trade.exitReason ?? "")));
    const winningTrades = completedTrades.filter((trade) => Number(trade.return_pct ?? trade.returnPct ?? 0) > 0).length;
    const completedReturnPct = completedTrades.reduce(
      (total, trade) => total + Number(trade.return_pct ?? trade.returnPct ?? 0),
      0,
    );
    const entryTimes = completedTrades.map((trade) => normalizeMarkerTime(trade.entry_time ?? trade.entryTime)).filter((time) => time !== null);
    const exitTimes = completedTrades.map((trade) => normalizeMarkerTime(trade.exit_time ?? trade.exitTime)).filter((time) => time !== null);
    const tradingDays = entryTimes.length && exitTimes.length
      ? Math.max(1, Math.ceil((Math.max(...exitTimes) - Math.min(...entryTimes)) / 86400))
      : 0;
    const strategyCandles = pane.candles.slice(-strategyCandleLimit);
    const historyStart = strategyCandles[0]?.time;
    const historyEnd = strategyCandles[strategyCandles.length - 1]?.time;
    pane.strategySummary = {
      status: "ready",
      strategy: preset.label,
      symbol: pane.symbolSelect.value,
      timeframe: pane.timeframeSelect.value,
      executionTimeframe: payload.executionTimeframe || payload.executionInterval || defaultExecutionTimeframe(pane.timeframeSelect.value),
      completedTrades: completedTrades.length,
      winRate: completedTrades.length ? (winningTrades / completedTrades.length) * 100 : 0,
      totalReturnPct: completedReturnPct,
      feePct: preset.custom ? 0.055 : request.feePct,
      slippagePct: preset.custom ? 0.02 : request.slippagePct,
      candlesEvaluated: strategyCandleLimit,
      historyLabel: `${strategyCandleLimit} candles · ${formatCompactDate(historyStart)} to ${formatCompactDate(historyEnd)}`,
      checkedAt: Date.now(),
      tradingDays,
      trades: completedTrades.map((trade) => ({
        entryTime: trade.entry_time ?? trade.entryTime,
        exitTime: trade.exit_time ?? trade.exitTime,
        entryPrice: Number(trade.entry_price ?? trade.entryPrice ?? trade.entry_fill_price ?? trade.entryFillPrice),
        exitPrice: Number(trade.exit_price ?? trade.exitPrice ?? trade.exit_fill_price ?? trade.exitFillPrice),
        returnPct: Number(trade.return_pct ?? trade.returnPct ?? 0),
        priceMovePct: (() => {
          const entry = Number(trade.entry_price ?? trade.entryPrice ?? trade.entry_fill_price ?? trade.entryFillPrice);
          const exit = Number(trade.exit_price ?? trade.exitPrice ?? trade.exit_fill_price ?? trade.exitFillPrice);
          return entry > 0 && Number.isFinite(exit) ? ((exit - entry) / entry) * 100 : 0;
        })(),
        entryReason: trade.entry_reason ?? trade.entryReason ?? "-",
        exitReason: trade.exit_reason ?? trade.exitReason ?? "-",
      })),
    };
    renderWatchlist();
  } catch (error) {
    if (requestId !== pane.requestId || strategyRequestId !== pane.strategyRequestId) return;
    if (options.silent) {
      pane.strategySummary = { ...pane.strategySummary, watcherError: error.message };
      renderWatchlist();
      return;
    }
    pane.signalBadge.textContent = "ERROR";
    pane.signalBadge.title = error.message;
    pane.strategySummary = {
      status: "error",
      strategy: preset?.label || presetId,
      message: error.message,
    };
    renderWatchlist();
  }
}

function periodForChartCandles(timeframe, candleCount) {
  const match = String(timeframe || "").toLowerCase().match(/^(\d+)(m|h|d|w)$/);
  if (!match) return "365d";
  const amount = Number(match[1]);
  const unitMinutes = { m: 1, h: 60, d: 1440, w: 10080 }[match[2]];
  const days = Math.max(2, Math.ceil((amount * unitMinutes * candleCount) / 1440));
  return `${days}d`;
}

function updateStrategyBadge(pane, payload, preset) {
  const trades = normalizedTrades(payload);
  const latest = trades[trades.length - 1];
  const stillOpen = latest && /end of data/i.test(String(latest.exit_reason ?? latest.exitReason ?? ""));
  const side = String(latest?.side || "LONG").toUpperCase();
  const direction = stillOpen ? (side === "SHORT" ? "SHORT" : "LONG") : "FLAT";
  pane.signalBadge.textContent = direction;
  pane.signalBadge.classList.remove("buy", "sell", "neutral");
  pane.signalBadge.classList.add(direction === "LONG" ? "buy" : direction === "SHORT" ? "sell" : "neutral");
  pane.signalBadge.title = `${preset?.label || pane.presetSelect.value}: ${direction}. ${direction === 'FLAT' ? 'No simulated position remains open at the last loaded candle.' : 'A simulated position remains open at the last loaded candle.'}\n${trades.length} completed or current trade(s). Click for tactic preview results and trades.\nPreview runs are not saved to History; use Backtest for a saved run. This is not a live account position.`;
}

async function loadCandles(pane, options = {}) {
  const params = new URLSearchParams({
    source: pane.sourceSelect.value,
    symbol: pane.symbolSelect.value,
    timeframe: pane.timeframeSelect.value,
    limit: String(options.limit || 240),
    visible_charts: String(visibleChartCount()),
  });
  if (options.before) params.set("before", String(options.before));
  if (options.liveTail) params.set("live_tail", "true");
  const response = await fetch(`/api/candles?${params}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Candle request failed");
  return payload;
}

async function loadOlderChartHistory(pane) {
  if (pane.replayActive) return;
  if (pane.disposed || !pane.historyLoaded || pane.olderHistoryLoading || pane.olderHistoryExhausted || Date.now() < (pane.olderHistoryRetryAt || 0) || !pane.candles?.length || pane.candles.length >= 50000) return;
  const id = pane.requestId, before = pane.candles[0].time;
  pane.olderHistoryLoading = true;
  try {
    const payload = await loadCandles(pane, { before, limit: Math.min(1000, 50000 - pane.candles.length) });
    if (pane.disposed || pane.requestId !== id) return;
    const older = payload.candles.filter((row) => row.time < before);
    if (!older.length) { pane.olderHistoryExhausted = true; return; }
    const range = pane.chart.timeScale().getVisibleLogicalRange();
    const merged = new Map([...older, ...pane.candles].map((row) => [row.time, row]));
    const added = merged.size - pane.candles.length;
    pane.candles = [...merged.values()].sort((a, b) => a.time - b.time);
    alignStudyTimelines(pane);
    if (pane.chartStyle && pane.chartStyle !== "candles") updatePresentationSeries(pane); else pane.series.setData(pane.candles);
    if (range) pane.chart.timeScale().setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
    if(pane.syncIndicators&&range)syncPaneTimeRange(pane,{type:'logical',range:{from:range.from+added,to:range.to+added}},pane.chart);
    pane.status.textContent = `${pane.candles.length} candles loaded`;
    await renderIndicators(pane, id);
    if (!pane.disposed && pane.requestId === id) syncIndicatorTimeRanges(pane);
  } catch (error) {
    if (!pane.disposed && pane.requestId === id) {
      pane.olderHistoryRetryAt = Date.now() + 30000;
      pane.status.textContent = "Older history: " + error.message;
    }
  } finally {
    if (pane.requestId === id) pane.olderHistoryLoading = false;
  }
}

function candleStatusText(payload) {
  const count = payload.candles?.length || 0;
  const warnings = payload.diagnostics?.warnings || [];
  if (payload.diagnostics?.liveOnly) return `${count} trade-built 1s bars · Limited recent/live history; seed may be partial`;
  if (payload.diagnostics?.degraded_to_stale_cache) {
    return `${count} cached candles loaded; ${warnings[0] || "data may be stale"}`;
  }
  return `${count} candles loaded`;
}

function visibleChartCount() {
  return panes.length || Number(countSelect.value) || 1;
}

function historyLimitForPane() {
  return 2000;
}

async function renderIndicators(pane, requestId) {
  // Indicators are calculated by /api/indicators. Keep formula changes in the
  // backend/core modules and render the returned time-aligned series here.
  const indicators = selectedIndicators(pane);
  const nativeIds = indicators.filter((id) => !id.startsWith("custom_"));
  const customIds = indicators.filter((id) => id.startsWith("custom_"));
  const indicatorRequestId = ++pane.indicatorRequestId;
  updateIndicatorButton(pane);
  renderIndicatorLabels(pane);
  if (!indicators.length) {
    clearIndicatorSeries(pane);
    pane.indicatorDiagnostics = {};
    renderDataDiagnostics(pane);
    return;
  }

  const params = new URLSearchParams({
    source: pane.sourceSelect.value,
    symbol: pane.symbolSelect.value,
    timeframe: pane.timeframeSelect.value,
    indicators: nativeIds.join(","),
    limit: String(Math.max(pane.candles.length, 1)),
    chart_candles_count: String(pane.candles.length),
    first_chart_candle_time: String(pane.candles[0]?.time || ""),
    last_chart_candle_time: String(pane.candles[pane.candles.length - 1]?.time || ""),
  });
  let payload = { overlays: [], panes: [], diagnostics: {} };
  if (nativeIds.length) {
    const settings = Object.fromEntries(Object.entries(pane.indicatorSettings || {}).filter(([id]) => !id.startsWith("custom_")));
    const response = await fetch(`/api/indicators?${params}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ candles: pane.candles, settings }),
    });
    payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Indicator request failed");
  }
  if (customIds.length) {
    const custom = await window.ChartCustomIndicators.calculate(customIds, pane.candles, pane.indicatorSettings,
      () => requestId === pane.requestId && indicatorRequestId === pane.indicatorRequestId);
    payload.overlays.push(...custom.overlays); payload.panes.push(...custom.panes);
  }
  if (requestId !== pane.requestId || indicatorRequestId !== pane.indicatorRequestId) return;
  const viewRevision = pane.viewRevision || 0;
  const candidatePriceRange = pane.historyLoaded && !pane.autoFitPending ? pane.chart.priceScale('right').getVisibleRange() : null;
  const mainPriceRange = validPriceRange(candidatePriceRange) ? candidatePriceRange : null;
  const mainLogicalRange = pane.historyLoaded && !pane.autoFitPending ? (pane.liveLogicalRange?.requestId === requestId ? pane.liveLogicalRange.range : currentVisibleLogicalRange(pane.chart)) : null;

  const inspection = pane.divergenceInspection;
  if (inspection && inspection.context === [pane.sourceSelect.value,pane.symbolSelect.value,pane.timeframeSelect.value].join(':') && indicators.includes('zgua') && pane.candles.some(bar=>bar.time===inspection.event.confirmedAt)) {
    const study = inspection.studies[inspection.selected || 0];
    payload.panes.push({id:'zgua-inspection', title:`${inspection.event.kind} ${inspection.event.bullish ? 'bullish' : 'bearish'}: ${study.name} ${study.firstValue.toPrecision(4)} → ${study.pivotValue.toPrecision(4)}`, series:study.series, markers:study.markers});
  }
  const timeline = pane.replayActive && pane.replayTimeline ? pane.replayTimeline : pane.candles;
  const forward = Math.max(0, ...[...payload.overlays, ...payload.panes.flatMap(study => study.series)].map(series => series.offset || 0));
  pane.indicatorTimeline = timeline.map(({time}) => ({time}));
  const step = Math.max(1, timeline.at(-1)?.time - timeline.at(-2)?.time || 60);
  for (let index = 0; index < forward; index++) pane.indicatorTimeline.push({time: ['1M','1y'].includes(pane.timeframeSelect.value) ? candleCloseTime(pane.indicatorTimeline.at(-1).time,pane.timeframeSelect.value) : timeline.at(-1).time + (index + 1) * step});

  const seriesShape = ({data,markers,segments,events,...style}) => style;
  const renderSignature = JSON.stringify([requestId,indicators,pane.indicatorSettings,
    payload.overlays.map(seriesShape),payload.panes.map(study=>[study.id,study.series.map(seriesShape)])]);
  // Stable studies update in place so refreshes never tear down canvases or axes.
  if (pane.indicatorRenderSignature === renderSignature && pane.overlaySeries.length === payload.overlays.length && pane.indicatorCharts.length === payload.panes.length) {
    cancelPaneRangeSync(pane);
    const previousSyncing=pane.rangeSyncing;
    pane.rangeSyncing=true;
    const studyViews=pane.indicatorCharts.map(item=>({price:item.chart.priceScale('right').getVisibleRange(),logical:currentVisibleLogicalRange(item.chart)}));
    try {
    pane.overlayPayload = payload.overlays;
    payload.overlays.forEach((overlay, index) => {
      pane.overlaySeries[index].setData(indicatorSeriesData(pane, overlay.data, overlay.offset));
      setSeriesMarkers(pane.overlaySeries[index], normalizeMarkers(overlay.markers || []));
      updateIndicatorSegments(pane, pane.overlaySeries[index], overlay);
    });
    payload.panes.forEach((study, index) => {
      const item = pane.indicatorCharts[index];
      pane.indicatorInfoById?.set(study.id || study.title, study);
      item.element.querySelector('.indicator-info-button').textContent=study.title;
      item.element.querySelector('.indicator-info-button').title=study.signal?.action||study.title;
      study.series.forEach((data, seriesIndex) => {
        item.series[seriesIndex].setData(indicatorSeriesData(pane, data.data, data.offset));
        setSeriesMarkers(item.series[seriesIndex], normalizeMarkers(data.markers || []));
        updateIndicatorSegments(pane,item.series[seriesIndex],data,item.chart);
      });
      if (item.markerSeries) setSeriesMarkers(item.markerSeries, normalizeMarkers(study.markers || []));
    });
    groupDivergenceMarkers(pane, payload.overlays, pane.overlaySeries);
    applyIndividualIndicatorVisibility(pane);
    if(mainPriceRange)restorePriceRange(pane.chart.priceScale('right'),mainPriceRange);
    if(mainLogicalRange)restoreVisibleLogicalRange(pane.chart,mainLogicalRange);
    pane.indicatorCharts.forEach((item,index)=>{
      const view=studyViews[index];
      if(!pane.autoFitPending&&validPriceRange(view.price))restorePriceRange(item.chart.priceScale('right'),view.price);
      const logical=pane.syncIndicators?mainLogicalRange:view.logical;
      if(logical)restoreVisibleLogicalRange(item.chart,logical);
    });
    } finally {pane.rangeSyncing=previousSyncing;}
    syncIndicatorTimeRanges(pane);
    pane.indicatorDiagnostics=payload.diagnostics||{};
    renderDataDiagnostics(pane);
    return;
  }

  const oldOverlaySeries = pane.overlaySeries;
  const oldIndicatorCharts = pane.indicatorCharts;
  const savedStudyViews = new Map(oldIndicatorCharts.map(item => [item.element.dataset.indicatorId, {
    key: item.viewKey, price: item.chart.priceScale('right').getVisibleRange(), logical: currentVisibleLogicalRange(item.chart),
  }]));
  const nextOverlaySeries = [];
  const nextIndicatorCharts = [];
  const nextPaneElements = [];
  pane.indicatorInfoById = new Map();
  pane.overlayPayload = payload.overlays;

  payload.overlays.forEach((overlay) => {
    const series = addSeries(pane.chart, overlay.type, seriesOptions(overlay));
    series.indicatorName = overlay.name;
    series.indicatorId = overlay.indicatorId;
    series.setData(indicatorSeriesData(pane, overlay.data, overlay.offset));
    if (overlay.markers) setSeriesMarkers(series, normalizeMarkers(overlay.markers));
    updateIndicatorSegments(pane, series, overlay);
    nextOverlaySeries.push(series);
  });
  groupDivergenceMarkers(pane, payload.overlays, nextOverlaySeries);
  window.ChartStudyClouds.attach(payload.overlays, nextOverlaySeries);

  payload.panes.forEach((indicatorPane) => {
    const indicatorId = indicatorPane.id || indicatorPane.title || `indicator-${nextPaneElements.length}`;
    pane.indicatorInfoById.set(indicatorId, indicatorPane);
    const paneEl = document.createElement("div");
    paneEl.className = "indicator-pane";
    paneEl.dataset.indicatorId = indicatorId;
    paneEl.hidden = !!pane.hiddenIndicators?.has(indicatorId);
    paneEl.innerHTML = `
      <div class="indicator-title">
        <button class="indicator-info-button" type="button" data-indicator-id="${escapeHtml(indicatorId)}">${escapeHtml(indicatorPane.title)}</button>
        <button class="indicator-sync-button" type="button">${pane.syncIndicators ? "Sync on" : "Sync off"}</button>
        <button class="indicator-fit-button" type="button" title="Fit visible indicator values vertically" aria-label="Fit visible indicator values vertically"><i data-lucide="arrow-up-down"></i></button>
        <button class="indicator-help-button" type="button" title="Indicator guide" aria-label="Indicator guide"><i data-lucide="info"></i></button>
        <button class="lower-study-settings" type="button" title="Indicator parameters" aria-label="Indicator parameters"><i data-lucide="settings-2"></i></button>
        <button class="lower-study-remove" type="button" title="Remove indicator" aria-label="Remove indicator"><i data-lucide="trash-2"></i></button>
      </div>
      <div class="indicator-chart"></div>
    `;
    nextPaneElements.push({ element: paneEl, pane: indicatorPane });
    if (indicatorId === 'zgua-inspection') {
      const header = paneEl.querySelector('.indicator-title');
      const select = document.createElement('select'); select.className = 'zgua-study-select'; select.setAttribute('aria-label','Divergence oscillator');
      pane.divergenceInspection.studies.forEach((study,index)=>select.add(new Option(study.name,String(index))));
      select.value = String(pane.divergenceInspection.selected || 0);
      select.onchange=()=>{pane.divergenceInspection.selected=Number(select.value);renderIndicators(pane,pane.requestId);};
      const close=document.createElement('button'); close.type='button'; close.textContent='×'; close.title='Close divergence inspection'; close.setAttribute('aria-label',close.title);
      close.onclick=()=>{pane.divergenceInspection=null;renderIndicators(pane,pane.requestId);};
      header.append(select,close);
      header.title=`Price swings: ${new Date(pane.divergenceInspection.event.firstTime*1000).toLocaleString()} / ${new Date(pane.divergenceInspection.event.pivotTime*1000).toLocaleString()}. Confirmed: ${new Date(pane.divergenceInspection.event.confirmedAt*1000).toLocaleString()}. Coloured straight line connects the actual oscillator values at those price swings; it is not a separate signal.`;
    }
    const helpInfo=config.indicators.find(item=>item.id===indicatorId);
    paneEl.querySelector('.indicator-info-button').title=indicatorPane.signal?.action||indicatorPane.title;
    if(helpInfo){
      for(const button of paneEl.querySelectorAll('.indicator-help-button,.indicator-info-button'))window.ChartIndicatorHelp.attach(button,helpInfo,()=>pane.indicatorInfoById.get(indicatorId)?.series||[]);
      paneEl.querySelector('.lower-study-settings').onclick=()=>editIndicatorParameters(pane,helpInfo);
      paneEl.querySelector('.lower-study-remove').onclick=async()=>{pane.indicatorList.querySelector(`input[value="${indicatorId}"]`).checked=false;saveState();await renderIndicators(pane,pane.requestId);};
    }
    setupIndicatorResize(pane, paneEl, indicatorId);
  });

  oldOverlaySeries.forEach((series) => {
    try {
      for (const child of series.indicatorSegments || []) pane.chart.removeSeries(child);
      pane.chart.removeSeries(series);
    } catch {
      // A pane can be destroyed while an async indicator request is still returning.
    }
  });
  cancelPaneRangeSync(pane);
  oldIndicatorCharts.forEach((item) => { item.cleanupRangeInteraction?.(); item.chart.remove(); });
  pane.indicatorPanesEl.innerHTML = "";
  nextPaneElements.forEach((item) => pane.indicatorPanesEl.appendChild(item.element));
  applyIndicatorHeights(pane);
  nextPaneElements.forEach((item) => {
    const chart = createBaseChart(item.element.querySelector(".indicator-chart"), {
      rightPriceScale: { borderColor: '#26313d', minimumWidth: 0, scaleMargins: { top: 0.18, bottom: 0.08 } },
    });
    item.element.querySelector('.indicator-fit-button').onclick = () => chart.priceScale('right').applyOptions({ autoScale: true });
    chart.subscribeCrosshairMove((param) => syncPaneCrosshair(pane, chart, param));
    if (pane.replayActive) chart.timeScale().applyOptions({ shiftVisibleRangeOnNewBar: false, allowShiftVisibleRangeOnWhitespaceReplacement: false });
    let markerSeries = null;
    const studySeries = [];
    item.pane.series.forEach((seriesConfig) => {
      const series = addSeries(chart, seriesConfig.type, seriesOptions(seriesConfig));
      series.setData(indicatorSeriesData(pane, seriesConfig.data, seriesConfig.offset));
      if (seriesConfig.markers) setSeriesMarkers(series, normalizeMarkers(seriesConfig.markers));
      updateIndicatorSegments(pane,series,seriesConfig,chart);
      studySeries.push(series);
      if (item.pane.markerSeriesName ? seriesConfig.name === item.pane.markerSeriesName : !markerSeries && !seriesConfig.guide) markerSeries = series;
    });
    const paneMarkers = normalizeMarkers(item.pane.markers || []);
    if (markerSeries && paneMarkers.length) setSeriesMarkers(markerSeries, paneMarkers);
    const id = item.element.dataset.indicatorId;
    const viewKey = JSON.stringify([pane.requestId, id, pane.indicatorSettings?.[id] || {}]);
    const savedView = savedStudyViews.get(id);
    nextIndicatorCharts.push({ chart, element: item.element, series: studySeries, markerSeries, viewKey,
      cleanupRangeInteraction: bindChartRangeInteraction(pane, chart, item.element.querySelector('.indicator-chart')) });
    if (pane.replayActive) {
      const previous = oldIndicatorCharts.find((study) => study.element.dataset.indicatorId === item.pane.id);
      if (previous?.replayPriceRange) restorePriceRange(chart.priceScale("right"),previous.replayPriceRange);
      restoreVisibleLogicalRange(chart, currentVisibleLogicalRange(pane.chart));
    } else {
      restoreVisibleLogicalRange(chart, currentVisibleLogicalRange(pane.chart));
      if (savedView?.key === viewKey && !pane.autoFitPending) {
        if (savedView.price) restorePriceRange(chart.priceScale('right'),savedView.price);
        if (!pane.syncIndicators && savedView.logical) restoreVisibleLogicalRange(chart, savedView.logical);
      }
    }
    if (chart.timeScale().subscribeVisibleLogicalRangeChange) {
      chart.timeScale().subscribeVisibleLogicalRangeChange(() => schedulePaneRangeSync(pane, chart));
    } else if (chart.timeScale().subscribeVisibleTimeRangeChange) {
      chart.timeScale().subscribeVisibleTimeRangeChange(() => schedulePaneRangeSync(pane, chart));
    }
  });
  pane.overlaySeries = nextOverlaySeries;
  pane.indicatorCharts = nextIndicatorCharts;
  for (const study of pane.indicatorCharts) study.chart.timeScale().applyOptions({secondsVisible:pane.timeframeSelect.value.endsWith('s')});
  pane.replayIndicatorSignature = indicators.join(",");
  pane.indicatorRenderSignature = renderSignature;
  applyIndicatorHeights(pane);
  pane.drawingTools?.refreshVisibility();
  applyIndividualIndicatorVisibility(pane);
  syncIndicatorTimeRanges(pane);
  if (mainPriceRange) restorePriceRange(pane.chart.priceScale('right'),mainPriceRange);
  if (mainLogicalRange) requestAnimationFrame(() => {
    if (pane.disposed || requestId !== pane.requestId || indicatorRequestId !== pane.indicatorRequestId || viewRevision !== (pane.viewRevision || 0)) return;
    restoreVisibleLogicalRange(pane.chart, mainLogicalRange);
    if (pane.syncIndicators) syncPaneTimeRange(pane, { type: 'logical', range: mainLogicalRange }, pane.chart);
  });
  pane.indicatorDiagnostics = payload.diagnostics || {};
  window.lucide?.createIcons({root:pane.indicatorPanesEl});
  renderDataDiagnostics(pane);
}

async function applyReplaySlice(pane, rows, fullRows) {
  if (pane.disposed || !pane.replayActive) return;
  // Read the user's latest view, not the viewport saved when Replay was opened.
  const view = currentVisibleLogicalRange(pane.chart);
  const priceRange = pane.chart.priceScale("right").getVisibleRange();
  pane.replayTimeline = fullRows.map(({ time }) => ({ time }));
  pane.candles = rows;
  refreshHeaderSignalStrip();
  cancelPaneRangeSync(pane);
  if (pane.replayNeedsReset) {
    for (const series of pane.overlaySeries) {
      series.setData(pane.replayTimeline);
      setSeriesMarkers(series, []);
      for (const child of series.indicatorSegments || []) pane.chart.removeSeries(child);
      series.indicatorSegments = [];
    }
    for (const item of pane.indicatorCharts) {
      for (const series of item.series) series.setData(pane.replayTimeline);
      if (item.markerSeries) setSeriesMarkers(item.markerSeries, []);
    }
    pane.replayNeedsReset = false;
  }
  pane.series.setData([...window.ChartPresentation.seriesData(rows, pane.chartStyle), ...fullRows.slice(rows.length).map(({ time }) => ({ time }))]);
  restoreVisibleLogicalRange(pane.chart, view);
  if (priceRange) restorePriceRange(pane.chart.priceScale("right"),priceRange);
  pane.status.textContent = "Replay - " + rows.length + " visible candles";
  await renderIndicators(pane, pane.requestId);
  if (!pane.disposed && pane.replayActive) renderDataDiagnostics(pane);
}

function indicatorSeriesData(pane, data, offset = 0) {
  const normalized = normalizeSeriesData(data);
  const timeline = pane.indicatorTimeline || (pane.replayActive && pane.replayTimeline ? pane.replayTimeline : pane.candles);
  if (!timeline?.length) return normalized;
  if (offset) {
    const indexes = new Map(timeline.map((row, index) => [row.time, index]));
    const shifted = new Map();
    for (const point of normalized) {
      if (pane.replayActive && point.time > (pane.candles.at(-1)?.time || 0)) continue;
      const index = indexes.get(point.time);
      const target = index === undefined ? null : timeline[index + offset];
      if (target) shifted.set(target.time, {...point, time: target.time});
    }
    return timeline.map(row => shifted.get(row.time) || {time: row.time});
  }
  const points = new Map(normalized.map(point => [point.time, point]));
  const lastTime = pane.candles.at(-1)?.time || 0;
  // Every series gets the identical timestamp spine, including warmup whitespace.
  return timeline.map(row => pane.replayActive && row.time > lastTime ? {time:row.time} : points.get(row.time) || {time:row.time});
}

function alignStudyTimelines(pane, appendTime) {
  const series=[...(pane.overlaySeries||[]),...(pane.indicatorCharts||[]).flatMap(item=>item.series)];
  const timeline=appendTime?null:[...new Set([...pane.candles.map(row=>row.time),...(pane.indicatorTimeline||[]).filter(row=>row.time>(pane.candles.at(-1)?.time||0)).map(row=>row.time)])].sort((a,b)=>a-b);
  const syncing=pane.rangeSyncing;
  pane.rangeSyncing=true;
  try{for(const line of series){
    const data=line.data();
    if(appendTime){if(!data.length||data.at(-1).time<appendTime)line.update({time:appendTime});}
    else {const values=new Map(data.map(row=>[row.time,row]));line.setData(timeline.map(time=>values.get(time)||{time}));}
  }}finally{pane.rangeSyncing=syncing;}
}

function renderIndicatorLabels(pane) {
  let host = pane.node.querySelector(".chart-indicator-labels");
  if (!host) { host = document.createElement("div"); host.className = "chart-indicator-labels"; pane.node.querySelector(".main-chart-wrap").append(host); }
  host.replaceChildren();
  for (const id of selectedIndicators(pane)) {
    const info = config.indicators.find((item) => item.id === id);
    if (!info) continue;
    if (info.placement === 'pane') continue;
    const row = document.createElement("div"); row.className = "chart-indicator-label"; row.tabIndex = 0;
    row.dataset.indicatorId = id;
    row.hidden = !!pane.hiddenIndicators?.has(id);
    row.classList.toggle("study-hidden", pane.hiddenIndicators?.has(id));
    const label = document.createElement("span");
    const basis = { ema: "close", sma: "close", rsi: "close", macd: "close", bbands: "close; population variance", atr: "true range", supertrend: "HL2", stochrsi: "close", volume: "volume", cipherb: "HLC3; scale 0.015; levels 60, 53, 0, -53, -60" };
    const values = (info.schema || []).map((field) => `${field.label.trim()} ${pane.indicatorSettings[id]?.[field.name] ?? field.default}`).join("; ");
    label.textContent = info.label.replace(/ (?:\d.*|\+ MA\d+)$/, "");
    label.title = values || info.parameters || 'Indicator parameters';
    label.setAttribute("role", "button"); label.tabIndex = 0;
    label.onclick = () => editIndicatorParameters(pane, info);
    label.onkeydown = (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); editIndicatorParameters(pane, info); } };
    row.append(label);
    for (const [action, icon, title] of [["visibility", "eye", "Show or hide indicator"], ["settings", "settings-2", "Indicator parameters"], ["source", "code-2", "View Python source"], ["remove", "trash-2", "Remove indicator"], ["info", "info", "Indicator guide"]]) {
      const button = document.createElement("button"); button.type = "button"; button.title = title; button.setAttribute("aria-label", `${title}: ${info.label}`); button.innerHTML = `<i data-lucide="${icon}"></i>`;
      if(action==='info'){button.classList.add('indicator-help-button');window.ChartIndicatorHelp.attach(button,info,()=>pane.indicatorInfoById?.get(id)?.series||(pane.overlayPayload||[]).filter(item=>item.indicatorId===id||({ema:/^EMA /,sma:/^SMA /,vwap:/^VWAP/,bbands:/^BB /,supertrend:/^Supertrend/}[id])?.test(item.name)));row.append(button);continue;}
      button.onclick = async () => {
        if (action === "source") { showIndicatorSource(id); return; }
        if (action === "remove") { pane.indicatorList.querySelector(`input[value="${id}"]`).checked = false; saveState(); await renderIndicators(pane, pane.requestId); }
        else if (action === "visibility") {
          pane.hiddenIndicators ||= new Set();
          const hidden = !pane.hiddenIndicators.has(id);
          hidden ? pane.hiddenIndicators.add(id) : pane.hiddenIndicators.delete(id);
          row.classList.toggle("study-hidden", hidden); button.setAttribute("aria-pressed", String(hidden));
          applyIndividualIndicatorVisibility(pane); saveState();
        } else {
          editIndicatorParameters(pane, info);
        }
      }; row.append(button);
    }
    host.append(row);
  }
  window.lucide?.createIcons();
}

function applyIndividualIndicatorVisibility(pane) {
  for (const label of pane.node.querySelectorAll('.chart-indicator-label')) {
    label.hidden = !!pane.hiddenIndicators?.has(label.dataset.indicatorId);
  }
  for (const study of pane.indicatorCharts) {
    study.element.hidden = !!pane.hiddenIndicators?.has(study.element.dataset.indicatorId);
    study.element.style.visibility = '';
  }
  applyIndicatorHeights(pane);
  const names = { ema: /^EMA /, sma: /^SMA /, vwap: /^VWAP/, bbands: /^BB /, supertrend: /^Supertrend/ };
  for (const series of pane.overlaySeries) {
    const id = series.indicatorId || Object.keys(names).find((name) => names[name].test(series.indicatorName || ""));
    const visible = !pane.node.classList.contains("drawing-hide-indicators") && !pane.hiddenIndicators?.has(id);
    series.applyOptions({ visible });
    for (const child of series.indicatorSegments || []) child.applyOptions({ visible });
  }
}

function applyIndicatorHeights(pane) {
  const items = Array.from(pane.indicatorPanesEl.children).filter(item => !item.hidden);
  const heights = items.map((item) => Math.max(64, Math.min(600, Number(pane.indicatorHeights?.[item.dataset.indicatorId]) || (item.dataset.indicatorId==='cipherb'?220:128))));
  const total = heights.reduce((sum, height) => sum + height, 0);
  const stack = pane.node.querySelector(".chart-stack");
  const requested = Math.min(Number(pane.studyViewportHeight) || total, total);
  const stackHeight = stack.getBoundingClientRect?.().height || stack.clientHeight || total + 142;
  const available = Math.min(requested, Math.max(64, stackHeight - 142));
  // Compact layouts share the available study space before resorting to scrolling.
  const fitted = total > available && available >= items.length * 64
    ? heights.map((height) => 64 + (height - 64) * (available - items.length * 64) / (total - items.length * 64)) : heights;
  pane.indicatorPanesEl.style.gridTemplateRows = fitted.map((height) => height + "px").join(" ");
  pane.node.style.setProperty("--study-viewport-height", available + "px");
  stack.classList.toggle("has-lower-studies", items.some((item) => item.classList.contains("indicator-pane")));
}

function editIndicatorParameters(pane, info) {
  pane.node.querySelector(".indicator-parameter-popover")?.remove();
  const panel = document.createElement("form"); panel.className = "indicator-parameter-popover";
  const heading = document.createElement("strong"); heading.textContent = info.label.replace(/ (?:\d.*|\+ MA\d+)$/, "");
  panel.append(heading);
  for (const field of info.schema || []) {
    const label = document.createElement("label"); label.textContent = field.label;
    const input = document.createElement("input"); input.type = field.type === "boolean" ? "checkbox" : "number"; input.name = field.name;
    input.min = field.min; input.max = field.max; input.step = field.step; input.required = field.type !== "boolean";
    const value = pane.indicatorSettings[info.id]?.[field.name] ?? field.default;
    if (field.type === "boolean") { input.checked = Boolean(value); label.className = "indicator-boolean-field"; }
    else input.value = value;
    label.append(input); panel.append(label);
  }
  if (!info.schema?.length) { const description = document.createElement("p"); description.textContent = info.parameters; panel.append(description); }
  const error = document.createElement("p"); error.className = "account-error"; error.setAttribute("role", "status");
  const footer = document.createElement("footer");
  for (const title of ["Reset", "Cancel", "Apply"]) {
    const button = document.createElement("button"); button.textContent = title; button.type = title === "Apply" ? "submit" : "button";
    if (title === "Cancel") button.onclick = () => panel.remove();
    if (title === "Reset") button.onclick = () => {
      for (const field of info.schema || []) {
        const input = panel.elements.namedItem(field.name);
        if (field.type === "boolean") input.checked = Boolean(field.default); else input.value = field.default;
      }
    };
    footer.append(button);
  }
  panel.append(error, footer); pane.node.querySelector(".chart-stack").append(panel);
  panel.onsubmit = async (event) => {
    event.preventDefault(); const previous = pane.indicatorSettings[info.id];
    pane.indicatorSettings[info.id] = Object.fromEntries((info.schema || []).map((field) => {
      const input = panel.elements.namedItem(field.name);
      return [field.name, field.type === "boolean" ? Number(input.checked) : Number(input.value)];
    }));
    const submit = footer.lastElementChild; submit.disabled = true;
    try { await renderIndicators(pane, pane.requestId); pane.hiddenIndicators.delete(info.id); pane.drawingTools?.showIndicators(); applyIndividualIndicatorVisibility(pane); renderIndicatorLabels(pane); saveState(); panel.remove(); }
    catch (failure) { if (previous) pane.indicatorSettings[info.id] = previous; else delete pane.indicatorSettings[info.id]; renderIndicatorLabels(pane); error.textContent = failure.message; submit.disabled = false; }
  };
  panel.querySelector("input,button")?.focus();
}

function setupIndicatorResize(pane, element, id) {
  const handle = document.createElement("div"); handle.className = "indicator-resize-handle";
  handle.setAttribute("role", "separator"); handle.setAttribute("aria-orientation", "horizontal");
  handle.setAttribute("aria-label", "Resize " + id + " height"); handle.tabIndex = 0; handle.title = "Drag to resize indicator height";
  element.prepend(handle);
  const apply = (height, viewport) => {
    pane.indicatorHeights[id] = Math.max(64, Math.min(600, Math.round(height)));
    pane.studyViewportHeight = Math.max(64, Math.min(600, Math.round(viewport)));
    handle.setAttribute("aria-valuenow", String(pane.indicatorHeights[id])); applyIndicatorHeights(pane);
  };
  handle.setAttribute("aria-valuemin", "64"); handle.setAttribute("aria-valuemax", "600");
  handle.setAttribute("aria-valuenow", String(pane.indicatorHeights[id] || 128));
  let drag;
  handle.addEventListener("pointerdown", (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); drag = { y: e.clientY, height: element.getBoundingClientRect().height, viewport: pane.indicatorPanesEl.clientHeight }; handle.setPointerCapture(e.pointerId); });
  handle.addEventListener("pointermove", (e) => { if (drag) { const delta = drag.y - e.clientY; apply(drag.height + delta, drag.viewport + delta); } });
  const finish = (e) => { if (!drag) return; drag = null; if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId); saveState(); };
  handle.addEventListener("pointerup", finish); handle.addEventListener("pointercancel", finish);
  handle.addEventListener("keydown", (e) => { if (!["ArrowUp", "ArrowDown"].includes(e.key)) return; e.preventDefault(); const delta = e.key === "ArrowUp" ? 16 : -16; apply(element.getBoundingClientRect().height + delta, pane.indicatorPanesEl.clientHeight + delta); saveState(); });
}

function normalizeSeriesData(data) {
  return (data || []).map((point) => {
    const normalized = { ...point, time: normalizeMarkerTime(point.time) };
    if (point.value === null || point.value === undefined || Number.isNaN(Number(point.value))) {
      delete normalized.value;
    } else {
      normalized.value = Number(point.value);
    }
    return normalized;
  }).filter((point) => point.time !== null);
}

function seriesOptions(series) {
  if (series.type === "histogram") {
    return {
      color: series.color || "#748ffc",
      priceFormat: { type: "volume" },
    };
  }
  return {
    color: series.color || "#ced4da",
    lineWidth: series.guide ? 1 : 2,
    lineVisible: !series.pointOnly,
    pointMarkersVisible: series.pointOnly === true && !series.markerGroup && series.indicatorId!=='market_structure',
    pointMarkersRadius: 2,
    lineStyle: series.lineStyle ?? (series.guide && LightweightCharts.LineStyle ? LightweightCharts.LineStyle.Dashed : undefined),
    priceLineVisible: false,
    lastValueVisible: !series.guide && !series.markerGroup && series.indicatorId!=='market_structure',
    autoscaleInfoProvider: series.guide || series.markerGroup || series.indicatorId==='market_structure' ? () => null : undefined,
  };
}

function groupDivergenceMarkers(pane, overlays, series) {
  const groups = new Map();
  overlays.forEach((config, index) => {
    if (config.indicatorId !== 'zgua' && !config.markerGroup) return;
    const id = config.indicatorId || 'zgua';
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(index);
  });
  for (const indices of groups.values()) {
    const markers = indices.flatMap(index => {
      setSeriesMarkers(series[index], []);
      return (overlays[index].markers || []).map(marker => {
        const match = /^([A-Z]{2})\s+(.+)$/.exec(marker.text);
        return {...marker, text: match ? match[1]+' ('+match[2].replace(/ \+ break$/, '').split('/').length+')'+(marker.text.endsWith('+ break')?' +':'') : marker.text};
      });
    });
    if (!markers.length) continue;
    for (const position of ['aboveBar','belowBar']) {
      const selected=markers.filter(marker=>marker.position===position);
      if(!selected.length)continue;
      const host = addSeries(pane.chart, 'line', {lineVisible:false,pointMarkersVisible:false,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
      host.setData(pane.candles.map(({time,high,low})=>({time,value:position==='aboveBar'?high:low})));
      setSeriesMarkers(host, normalizeMarkers(selected).sort((a,b)=>a.time-b.time));
      series[indices[0]].indicatorSegments ||= [];
      series[indices[0]].indicatorSegments.push(host);
    }
  }
}

async function inspectZguaDivergence(pane, markerId) {
  const parts = markerId.split(':');
  if (parts.length !== 6) return;
  const event = {kind:parts[1], bullish:parts[2]==='1', firstTime:Number(parts[3]), pivotTime:Number(parts[4]), confirmedAt:Number(parts[5])};
  const requestId = pane.requestId, inspectionId = (pane.inspectionRequestId || 0)+1;
  pane.inspectionRequestId = inspectionId;
  try {
    const response = await fetch('/api/zgua/inspect', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({candles:pane.candles, params:pane.indicatorSettings.zgua || {}, event})});
    const payload = await response.json();
    if (requestId !== pane.requestId || inspectionId !== pane.inspectionRequestId) return;
    if (!response.ok) throw new Error(payload.error || 'Divergence inspection failed');
    pane.divergenceInspection = {...payload, selected:0, context:[pane.sourceSelect.value,pane.symbolSelect.value,pane.timeframeSelect.value].join(':')};
    await renderIndicators(pane,requestId);
  } catch (error) { console.error('Zgua inspection:',error); }
}

function updateIndicatorSegments(pane, series, config, chart=pane.chart) {
  for (const child of series.indicatorSegments || []) chart.removeSeries(child);
  series.indicatorSegments = [];
  const times = new Set(pane.candles.map(row => row.time));
  for (const segment of (config.segments || []).slice(-200)) {
    if (!times.has(segment.confirmedAt) || !Array.isArray(segment.data) || segment.data.length !== 2 || !segment.data.every(point => times.has(point.time) && Number.isFinite(point.value)) || segment.data[0].time >= segment.data[1].time || (!segment.extension && segment.data[1].time >= segment.confirmedAt) || (segment.extension && segment.data[0].time >= segment.confirmedAt)) continue;
    const child = addSeries(chart, 'line', {color: config.color, lineStyle:segment.lineStyle??config.lineStyle??0, lineWidth: segment.lineWidth??1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null});
    child.setData(segment.data);
    series.indicatorSegments.push(child);
  }
}

function clearIndicatorSeries(pane) {
  pane.indicatorRenderSignature = null;
  pane.indicatorTimeline = null;
  pane.overlaySeries.forEach((series) => {
    try {
      for (const child of series.indicatorSegments || []) pane.chart.removeSeries(child);
      pane.chart.removeSeries(series);
    } catch {
      // A pane can be destroyed while an async indicator request is still returning.
    }
  });
  pane.overlaySeries = [];
  pane.indicatorCharts.forEach((item) => { item.cleanupRangeInteraction?.(); item.chart.remove(); });
  pane.indicatorCharts = [];
  pane.indicatorPanesEl.innerHTML = "";
  pane.indicatorPanesEl.style.gridTemplateRows = "";
  pane.node.querySelector(".chart-stack").classList.remove("has-lower-studies");
}

function clearBacktestOverlaySeries(pane) {
  pane.backtestOverlaySeries.forEach((series) => {
    try {
      pane.chart.removeSeries(series);
    } catch {
      // Async backtest overlays may return after a pane has been rebuilt.
    }
  });
  pane.backtestOverlaySeries = [];
}

function updateSignalBadge(pane, payload) {
  const direction = payload.signalDirection || (Number(payload.score) < -25 ? "SHORT" : Number(payload.score) > 25 ? "LONG" : "NEUTRAL");
  pane.signalBadge.textContent = `${direction} ${payload.score}`;
  pane.signalBadge.setAttribute("role", "button");
  pane.signalBadge.tabIndex = 0;
  pane.signalBadge.title = [
    "Click for score details.",
    ...(payload.components || []).map((item) => `${item.name}: ${item.score}`),
    ...(payload.warnings || []),
  ].join("\n");
  pane.signalBadge.classList.remove("buy", "sell", "neutral");
  pane.signalBadge.classList.add(payload.tone || "neutral");
}

function resetSignalBadge(pane) {
  pane.signalBadge.textContent = "NEUTRAL";
  pane.signalBadge.title = "";
  pane.lastSignalPayload = null;
  pane.signalBadge.classList.remove("buy", "sell");
  pane.signalBadge.classList.add("neutral");
}

function updateChartMarkers(pane) {
  const overlaysVisible = pane.signalMarkerToggle.checked && !pane.drawingPositionsHidden && !pane.replayActive && Boolean(pane.presetSelect?.value) && pane.presetSelect.value !== 'none';
  for (const series of pane.backtestOverlaySeries || []) series.applyOptions({visible: overlaysVisible});
  const visibleMarkers = pane.signalMarkerToggle.checked && !pane.drawingPositionsHidden && !pane.replayActive
    ? [...pane.signalMarkers, ...pane.backtestMarkers].sort((a, b) => a.time - b.time)
    : [];
  pane.markerDetailsByTime = buildMarkerDetailsMap(visibleMarkers);
  if (pane.series.setMarkers) {
    pane.series.setMarkers(visibleMarkers);
    return;
  }
  if (!LightweightCharts.createSeriesMarkers) return;
  if (pane.signalMarkerPrimitive) {
    pane.signalMarkerPrimitive.setMarkers(visibleMarkers);
  } else {
    pane.signalMarkerPrimitive = LightweightCharts.createSeriesMarkers(pane.series, visibleMarkers);
  }
}

function normalizeMarkers(markers) {
  return (markers || []).map((marker) => ({
    ...marker,
    time: normalizeMarkerTime(marker.time),
  })).filter((marker) => marker.time !== null);
}

function setSeriesMarkers(series, markers) {
  if (series.setMarkers) {
    series.setMarkers(markers);
    return;
  }
  if (LightweightCharts.createSeriesMarkers) {
    if (!series.markerPlugin) series.markerPlugin = LightweightCharts.createSeriesMarkers(series, markers);
    else series.markerPlugin.setMarkers(markers);
  }
}

function clearSignalMarkers(pane) {
  pane.signalMarkers = [];
  hideMarkerDetails(pane);
  updateChartMarkers(pane);
}

function clearBacktestMarkers(pane) {
  pane.backtestMarkers = [];
  hideMarkerDetails(pane);
  clearBacktestOverlaySeries(pane);
  if (pane.series && pane.series.setMarkers) {
    updateChartMarkers(pane);
  } else if (pane.signalMarkerPrimitive) {
    updateChartMarkers(pane);
  }
}

function currentVisibleRange(chart) {
  try {
    return chart.timeScale().getVisibleRange?.() || null;
  } catch {
    return null;
  }
}

function currentVisibleLogicalRange(chart) {
  try {
    return chart.timeScale().getVisibleLogicalRange?.() || null;
  } catch {
    return null;
  }
}

function currentVisibleSyncRange(chart) {
  const time = currentVisibleRange(chart);
  if (time) return { type: "time", range: time };
  const logical = currentVisibleLogicalRange(chart);
  if (logical) return { type: "logical", range: logical };
  return null;
}

function restoreVisibleRange(chart, range) {
  try {
    if (!range?.from || !range?.to) return;
    const current = currentVisibleRange(chart);
    if (current && String(current.from) === String(range.from) && String(current.to) === String(range.to)) return;
    chart.timeScale().setVisibleRange(range);
  } catch {
    // If the chart library rejects a stale range, leave the current viewport as-is.
  }
}

function restoreVisibleLogicalRange(chart, range) {
  try {
    if (Number.isFinite(range?.from) && Number.isFinite(range?.to)) {
      const current = currentVisibleLogicalRange(chart);
      if (current && Math.abs(current.from - range.from) < 0.001 && Math.abs(current.to - range.to) < 0.001) {
        return true;
      }
      chart.timeScale().setVisibleLogicalRange(range);
      return true;
    }
  } catch {
    // If the chart library rejects a stale range, leave the current viewport as-is.
  }
  return false;
}

function syncIndicatorTimeRanges(pane) {
  const charts = [pane.chart, ...pane.indicatorCharts.map((item) => item.chart)];
  const font = Number(uiPrefs.chartFontSize) || 12;
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
  context.font = `${font}px ${getComputedStyle(document.body).fontFamily}`;
  const labels = charts.flatMap((chart) => {
    const range = chart.priceScale('right').getVisibleRange();
    return validPriceRange(range) ? [range.from, range.to].map((value) => Number(value).toFixed(2)) : [];
  });
  const axisWidth = Math.ceil(Math.max(32, ...labels.map((label) => context.measureText(label).width)) + 24);
  charts.forEach((chart) => {const scale=chart.priceScale('right');if(scale.options().minimumWidth!==axisWidth)scale.applyOptions({ minimumWidth: axisWidth });});
  pane.node?.style.setProperty('--chart-axis-width',(pane.chart.priceScale('right').width()||96)+'px');
  if (!pane.syncIndicators) return;
  if (pane.rangeSyncing) return;
  const logical = currentVisibleLogicalRange(pane.chart);
  const syncRange = logical ? { type: "logical", range: logical } : currentVisibleSyncRange(pane.chart);
  if (!syncRange?.range) return;
  syncPaneTimeRange(pane, syncRange, pane.chart);
}

function bindChartRangeInteraction(pane, chart, host) {
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  const begin = (duration) => {
    pane.rangeInteraction = { chart, until: performance.now() + duration };
    pane.viewRevision = (pane.viewRevision || 0) + 1;
    pane.liveLogicalRange = null;
  };
  host.addEventListener('pointerdown', () => begin(60000), options);
  host.addEventListener('wheel', () => begin(500), options);
  const end = () => {
    if (pane.rangeInteraction?.chart === chart) pane.rangeInteraction.until = performance.now() + 500;
  };
  document.addEventListener('pointerup', end, options);
  document.addEventListener('pointercancel', end, options);
  return () => {
    controller.abort();
    if (pane.rangeInteraction?.chart === chart) pane.rangeInteraction = null;
  };
}

function schedulePaneRangeSync(pane, sourceChart) {
  if (pane.disposed || !pane.syncIndicators || pane.rangeSyncing) return;
  if (pane.replayActive && sourceChart !== pane.chart) return;
  // Lower-chart layout/data callbacks are not navigation. Only user gestures
  // may make a lower chart the leader; otherwise the main viewport wins.
  const interaction = pane.rangeInteraction;
  if (sourceChart !== pane.chart && !(interaction?.chart === sourceChart && interaction.until > performance.now())) {
    sourceChart = pane.chart;
  }
  pane.pendingRangeSyncSource = sourceChart;
  if (pane.rangeSyncFrame !== null) return;
  pane.rangeSyncFrame = requestAnimationFrame(() => {
    pane.rangeSyncFrame = null;
    const latestSource = pane.pendingRangeSyncSource;
    pane.pendingRangeSyncSource = null;
    if (pane.disposed || !latestSource) return;
    if (latestSource !== pane.chart && !pane.indicatorCharts.some((item) => item.chart === latestSource)) return;
    if (latestSource === pane.chart) {
      syncIndicatorTimeRanges(pane);
    } else {
      syncPaneTimeRangeFromChart(pane, latestSource);
    }
  });
}

function cancelPaneRangeSync(pane) {
  if (pane.rangeSyncFrame !== null) cancelAnimationFrame(pane.rangeSyncFrame);
  pane.rangeSyncFrame = null;
  pane.pendingRangeSyncSource = null;
}

function syncPaneTimeRangeFromChart(pane, sourceChart) {
  if (pane.replayActive) return;
  if (!pane.syncIndicators) return;
  if (pane.rangeSyncing) return;
  const logical = currentVisibleLogicalRange(sourceChart);
  const syncRange = logical ? { type: "logical", range: logical } : currentVisibleSyncRange(sourceChart);
  if (!syncRange) return;
  syncPaneTimeRange(pane, syncRange, sourceChart);
}

function syncPaneTimeRange(pane, syncRange, sourceChart = null) {
  const { type, range } = syncRange || {};
  const restoreRange = (chart) => {
    if (type === "logical" && restoreVisibleLogicalRange(chart, range)) return;
    restoreVisibleRange(chart, range);
  };
  pane.rangeSyncing = true;
  try {
    if (sourceChart !== pane.chart) restoreRange(pane.chart);
    pane.indicatorCharts.forEach((item) => {
      if (item.chart !== sourceChart) restoreRange(item.chart);
    });
  } finally {
    pane.rangeSyncing = false;
  }
}

function backtestLimitOptions(selected = "auto") {
  const values = ["auto", "1000", "5000", "9000", "20000", "35000", "50000"];
  return values.map((value) => `<option value="${value}" ${String(selected) === value ? "selected" : ""}>${value === "auto" ? "Auto" : value}</option>`).join("");
}

function openBacktestControls(pane) {
  if (['1M','1y'].includes(pane.timeframeSelect.value)) { openBacktestModal('<p class="modal-note">Monthly and yearly are calendar chart views. Tactic execution on these periods is not validated yet; use a minute, hour, day or week chart for backtests.</p>','Calendar chart');return; }
  const controlsRequestId = pane.requestId;
  if (pane.timeframeSelect.value.endsWith('s')) {openBacktestModal('<p class="modal-note">1s is for chart inspection. Use a minute-or-higher timeframe for the existing tactic backtests; limited trade-built history must not be treated as a complete test.</p>','Sub-minute chart');return;}
  const options = (config.chart_signal_strategies || [])
    .map((preset) => `<option value="${escapeHtml(preset.id)}" ${preset.id === pane.presetSelect.value ? "selected" : ""}>${escapeHtml(preset.label)}</option>`)
    .join("");
  openBacktestModal(`
    <div class="backtest-controls">
      <p class="modal-note">${escapeHtml(pane.sourceSelect.value)} / ${escapeHtml(pane.symbolSelect.value)} / ${escapeHtml(pane.timeframeSelect.value)} / ${escapeHtml(defaultExecutionTimeframe(pane.timeframeSelect.value))} execution</p>
      <label>
        <span>Tactic</span>
        <select id="modal-preset-select">${options}</select>
      </label>
      <label>
        <span>Limit</span>
        <select id="modal-limit-input">${backtestLimitOptions("auto")}</select>
      </label>
      <label>
        <span>Fee % / side</span>
        <input id="modal-fee-input" type="number" min="0" step="0.005" value="0.055">
      </label>
      <label>
        <span>Slippage % / side</span>
        <input id="modal-slippage-input" type="number" min="0" step="0.01" value="0.02">
      </label>
      <label class="allow-short-toggle">
        <input id="modal-allow-shorts" type="checkbox">
        <span>Allow shorts when strategy supports them</span>
      </label>
      <div id="modal-rs-params" class="relative-strength-params" hidden>
        <label>RS lookback<input id="modal-rs-lookback" type="number" min="2" max="200" step="1" value="24"></label>
        <label>RS advantage %<input id="modal-rs-threshold" type="number" min="-10" max="10" step="0.1" value="0"></label>
        <label>Long RSI minimum<input id="modal-rsi-min" type="number" min="1" max="99" value="48"></label>
        <label>Long RSI maximum<input id="modal-rsi-max" type="number" min="1" max="99" value="74"></label>
        <label>ATR stop multiplier<input id="modal-atr-multiplier" type="number" min="0.25" max="10" step="0.05" value="2.4"></label>
        <label>Cooldown bars<input id="modal-cooldown-bars" type="number" min="0" max="200" step="1" value="0"></label>
        <label>Trend filter<select id="modal-regime-mode"><option value="looseBtcBull">BTC above/below EMA200</option><option value="strictBtcBull">BTC confirmed trend</option><option value="symbolTrend">Symbol above/below EMA200</option><option value="symbolFastTrend">Symbol EMA50/200</option><option value="noRegime">None</option></select></label>
      </div>
      <p class="modal-note">Short mode enables explicit short-side strategy rules where implemented; long-only presets remain long-only.</p>
      <div class="backtest-actions">
        <button id="modal-run-backtest" type="button">Run Backtest</button>
      </div>
      <p id="modal-preset-note" class="modal-note"></p>
    </div>
    <div id="modal-results"></div>
  `);

  const presetSelect = document.querySelector("#modal-preset-select");
  if (!window.ChartAccounts?.canManageTactics()) presetSelect.disabled = true;
  const note = document.querySelector("#modal-preset-note");
  const syncNote = () => {
    const preset = (config.chart_signal_strategies || []).find((item) => item.id === presetSelect.value);
    note.textContent = preset?.custom ? 'Personal tactic: isolated local backtest; worker cost and 1x limits apply.' : 'Historical simulation, not evidence that this tactic is profitable. Modeled costs are included.';
    for (const id of ['modal-limit-input','modal-fee-input','modal-slippage-input','modal-allow-shorts']) {
      const input = document.getElementById(id);
      input.disabled = Boolean(preset?.custom || (preset?.demo && ['modal-fee-input','modal-slippage-input'].includes(id)));
      input.title = preset?.custom ? 'Personal tactics use loaded candles and fixed isolated-worker costs/settings.' : '';
    }
    document.getElementById('modal-rs-params').hidden = preset?.strategy !== 'RelativeStrengthV2' || Boolean(preset?.custom);
    const defaults = {rsLookback:24,rsThreshold:0,rsiMin:48,rsiMax:74,atrMultiplier:2.4,cooldownBars:0,regimeMode:'looseBtcBull',...preset?.params};
    for (const [id,key] of [['modal-rs-lookback','rsLookback'],['modal-rs-threshold','rsThreshold'],['modal-rsi-min','rsiMin'],['modal-rsi-max','rsiMax'],['modal-atr-multiplier','atrMultiplier'],['modal-cooldown-bars','cooldownBars'],['modal-regime-mode','regimeMode']]) {
      document.getElementById(id).value = key === 'rsThreshold' ? defaults[key] * 100 : defaults[key];
    }
    if (preset?.demo) document.getElementById('modal-limit-input').innerHTML = '<option value="auto">Auto</option><option value="1000">1000</option><option value="2500">2500</option>';
  };
  presetSelect.addEventListener("change", syncNote);
  syncNote();

  document.querySelector("#modal-run-backtest").addEventListener("click", () => {
    if (pane.disposed || pane.requestId !== controlsRequestId) {
      document.querySelector('#modal-results').textContent = 'The chart changed. Reopen Backtest for the current chart.';
      return;
    }
    runBacktest(pane, presetSelect.value);
  });
}

function backtestSettings(presetId) {
  return {
    preset: presetId,
    limit: document.querySelector("#modal-limit-input")?.value || "auto",
    fee_pct: document.querySelector("#modal-fee-input")?.value || "0",
    slippage_pct: document.querySelector("#modal-slippage-input")?.value || "0",
    allowShorts: document.querySelector("#modal-allow-shorts")?.checked ? "true" : "false",
  };
}

function buildMarkerDetailsMap(markers) {
  const map = new Map();
  markers.forEach((marker) => {
    const time = normalizeMarkerTime(marker.time);
    if (time === null) return;
    if (!map.has(time)) map.set(time, []);
    map.get(time).push(marker);
  });
  return map;
}

function showMarkerDetailsForCrosshair(pane, param) {
  if (!pane.markerDetailEl) return;
  if (pane.drawingTools?.isInteracting()) { pane.markerDetailEl.hidden = true; return; }
  const time = normalizeMarkerTime(param?.time);
  if (time === null) {
    hideMarkerDetails(pane);
    return;
  }
  const markers = pane.markerDetailsByTime?.get(time);
  if (!markers?.length) {
    hideMarkerDetails(pane);
    return;
  }
  pane.markerDetailEl.innerHTML = renderMarkerDetails(markers, time);
  pane.markerDetailEl.hidden = false;
}

function hideMarkerDetails(pane) {
  if (pane.markerDetailEl) pane.markerDetailEl.hidden = true;
}

function renderMarkerDetails(markers, time) {
  return markers.map((marker) => {
    const rows = markerRows(marker);
    return `
      <section>
        <h3>${escapeHtml(marker.text || marker.type || "Marker")} - ${formatDateTime(time)}</h3>
        <p>${escapeHtml(marker.reason || marker.summary || "Backend-returned marker detail.")}</p>
        <dl class="marker-detail-list">
          ${rows.map(([label, value, tone]) => `<div class="${tone || ""}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}
        </dl>
      </section>
    `;
  }).join("");
}

function markerRows(marker) {
  const rows = [];
  if (marker.score !== undefined) rows.push(["Score", String(marker.score)]);
  if (marker.label) rows.push(["Label", marker.label]);
  if (marker.components) {
    marker.components.forEach((item) => rows.push([item.name, formatSigned(item.score)]));
  }
  if (marker.details) {
    marker.details.forEach((item) => rows.push([item.name, `${item.value} (${item.theory})`]));
  }
  if (rows.length) {
    return rows;
  }
  if (marker.trade) {
    const returnPct = Number(marker.trade.return_pct ?? marker.trade.returnPct ?? 0);
    const entryTime = marker.trade.entry_time ?? marker.trade.entryTime;
    const exitTime = marker.trade.exit_time ?? marker.trade.exitTime;
    const entryPrice = marker.trade.entry_price ?? marker.trade.entryPrice ?? 0;
    const exitPrice = marker.trade.exit_price ?? marker.trade.exitPrice ?? 0;
    const exitReason = marker.trade.exit_reason ?? marker.trade.exitReason ?? "-";
    const parameterRows = Object.entries(marker.strategyParams || {}).map(([name, value]) => [
      `Parameter: ${name}`,
      typeof value === "object" ? JSON.stringify(value) : String(value),
    ]);
    return [
      ["Strategy", marker.strategyName || "Backtest strategy"],
      ["Entry rules", "Passed - strategy generated this signal"],
      ["Entry", `${formatDateTime(entryTime)} @ ${formatPrice(Number(entryPrice))}`],
      ["Exit", `${formatDateTime(exitTime)} @ ${formatPrice(Number(exitPrice))}`],
      ["Bars held", String(marker.trade.bars_held ?? marker.trade.barsHeld ?? "-")],
      ["Return", `${formatSigned(returnPct)}%`, returnPct >= 0 ? "positive" : "negative"],
      ["Exit reason", exitReason],
      ...parameterRows,
    ];
  }
  return [
    ["Score", marker.score ?? "-"],
    ["Label", marker.label || marker.text || "-"],
  ];
}

function initBacktestPage() {
  if (backtestInitialized) return;
  backtestInitialized = true;
  populateLabControls();
  document.querySelector("#lab-run-backtest")?.addEventListener("click", runLabBacktest);
  document.querySelector("#lab-reset-preset")?.addEventListener("click", resetStrategyBuilderPreset);
  document.querySelector("#lab-source-select")?.addEventListener("change", populateLabSymbolAndTimeframe);
  document.querySelector("#lab-strategy-select")?.addEventListener("change", onStrategyBuilderStrategyChange);
  document.querySelector("#lab-preset-select")?.addEventListener("change", onStrategyBuilderPresetChange);
  document.querySelector("#lab-show-optional-params")?.addEventListener("change", () => renderStrategyParamEditor(currentStrategyMetadata() || { paramSchema: {} }));
  document.querySelector("#sensitivity-generate-values")?.addEventListener("click", generateSensitivityValues);
  document.querySelector("#sensitivity-run")?.addEventListener("click", runParamSensitivityLab);
  document.querySelector("#sensitivity-add-all")?.addEventListener("click", addAllSensitivityRowsToComparison);
  document.querySelector("#sensitivity-results")?.addEventListener("click", onSensitivityResultClick);
  document.querySelector("#manual-comparison-add")?.addEventListener("click", addCurrentManualBacktestComparison);
  document.querySelector("#manual-comparison-clear")?.addEventListener("click", clearManualBacktestComparisons);
  document.querySelector("#manual-comparison-export")?.addEventListener("click", exportManualBacktestComparisons);
  document.querySelector("#manual-comparison-table")?.addEventListener("click", onManualComparisonClick);
  document.querySelector("#manual-comparison-table")?.addEventListener("change", onManualComparisonChange);
  renderManualBacktestComparisons();
}

function initGoodPeoplePage() {
  if (goodPeopleInitialized) {
    loadGoodPeopleHistory();
    return;
  }
  goodPeopleInitialized = true;
  document.querySelector("#good-symbol-select")?.addEventListener("change", onGoodPeopleSymbolChange);
  document.querySelector("#good-mode-select")?.addEventListener("change", onGoodPeopleModeChange);
  document.querySelector("#good-strategy-select")?.addEventListener("change", onGoodPeopleStrategyChange);
  document.querySelector("#good-preset-select")?.addEventListener("change", onGoodPeoplePresetChange);
  document.querySelector("#good-run-button")?.addEventListener("click", runGoodPeople);
  document.querySelector("#good-open-optimizer")?.addEventListener("click", openGoodPeopleOptimizerPlan);
  document.querySelector("#good-save-preset")?.addEventListener("click", saveGoodPeoplePreset);
  document.querySelector("#good-refresh-history")?.addEventListener("click", loadGoodPeopleHistory);
  document.querySelectorAll("#good-filter-symbol, #good-filter-timeframe, #good-filter-strategy, #good-filter-params").forEach((input) => {
    input.addEventListener("input", renderGoodPeopleHistory);
    input.addEventListener("input", () => showGoodPeopleFilterSuggestions(input));
    input.addEventListener("focus", () => showGoodPeopleFilterSuggestions(input));
    input.addEventListener("click", () => showGoodPeopleFilterSuggestions(input));
  });
  document.querySelector("#good-filter-suggestions")?.addEventListener("mousedown", onGoodPeopleSuggestionPick);
  document.querySelector("#good-history-body")?.addEventListener("click", onGoodPeopleHistoryClick);
  backtestContent?.addEventListener("change", onGoodPeopleOptimizerModalChange);
  backtestContent?.addEventListener("click", onGoodPeopleOptimizerModalClick);
  document.addEventListener("click", (event) => {
    if (!event.target?.closest?.(".good-history-toolbar")) hideGoodPeopleFilterSuggestions();
  });
  document.querySelector("#good-history-body")?.closest("table")?.querySelectorAll("[data-good-sort]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.goodSort;
      if (goodPeopleSort.key === key) {
        goodPeopleSort.direction = goodPeopleSort.direction === "asc" ? "desc" : "asc";
      } else {
        goodPeopleSort = { key, direction: key === "totalReturnPct" ? "desc" : "asc" };
      }
      renderGoodPeopleHistory();
    });
  });
  populateGoodPeopleControls();
  onGoodPeopleModeChange();
  loadGoodPeopleHistory();
}

async function populateGoodPeopleControls() {
  const strategySelect = document.querySelector("#good-strategy-select");
  if (!strategySelect) return;
  try {
    if (!backtestStrategyMetadata) {
      backtestStrategyMetadata = await apiGet("/api/backtest/strategy-metadata");
    }
    const strategies = (backtestStrategyMetadata.strategies || []).filter((strategy) => strategy.supported);
    strategySelect.innerHTML = strategies
      .map((strategy) => `<option value="${escapeHtml(strategy.name)}">${escapeHtml(goodPeopleStrategyOptionLabel(strategy))}</option>`)
      .join("");
    strategySelect.value = strategies.some((strategy) => strategy.name === "SimpleAtrTrendV2") ? "SimpleAtrTrendV2" : (strategies[0]?.name || "");
    onGoodPeopleStrategyChange();
    renderGoodPeopleHistory();
  } catch (error) {
    document.querySelector("#good-strategy-summary").innerHTML = `<span class="danger-note">${escapeHtml(error.message)}</span>`;
  }
}

function goodPeopleStrategyMetadata() {
  const name = document.querySelector("#good-strategy-select")?.value;
  return (backtestStrategyMetadata?.strategies || []).find((strategy) => strategy.name === name) || null;
}

function goodPeopleStrategyOptionLabel(strategy) {
  const hasOptimizerGrid = (strategy.presets || []).some((preset) => preset.name === "gridSeed");
  const source = hasOptimizerGrid ? "[O]" : "[S]";
  return `${source} ${strategy.label || strategy.name}`;
}

function onGoodPeopleSymbolChange() {
  const selected = Boolean(document.querySelector("#good-symbol-select")?.value);
  const panel = document.querySelector("#good-params-panel");
  if (panel) panel.hidden = !selected;
  populateGoodPeoplePresetSelect();
  renderGoodPeopleHistory();
}

function onGoodPeopleModeChange() {
  const mode = document.querySelector("#good-mode-select")?.value || "manual";
  const combo = document.querySelector("#good-max-combos-input")?.closest("label");
  const preset = document.querySelector("#good-preset-select")?.closest("label");
  const save = document.querySelector("#good-save-preset");
  if (combo) combo.hidden = mode !== "optimizer";
  if (preset) preset.hidden = mode !== "manual";
  if (save) save.disabled = mode !== "manual";
  const note = document.querySelector("#good-mode-note");
  if (note) {
    note.textContent = mode === "optimizer"
      ? "Showing optimizer history and optimizer run controls."
      : "Showing manual history and manual run controls.";
  }
  renderGoodPeopleHistory();
}

function onGoodPeopleStrategyChange() {
  const strategy = goodPeopleStrategyMetadata();
  if (!strategy) return;
  const preset = (strategy.presets || []).find((item) => item.name === "gridSeed")
    || (strategy.presets || []).find((item) => item.name === "default")
    || { name: "default", params: strategy.defaultParams || {} };
  goodPeopleParams = structuredCloneSafe(preset.params || strategy.defaultParams || {});
  goodPeopleSelectedIndicators = goodPeopleIndicatorGroups(strategy).map((group) => group.id);
  renderGoodPeopleStrategySummary(strategy, preset);
  renderGoodPeopleParamEditor(strategy);
  populateGoodPeoplePresetSelect();
}

function onGoodPeoplePresetChange() {
  const select = document.querySelector("#good-preset-select");
  const strategy = goodPeopleStrategyMetadata();
  if (!select || !strategy) return;
  const value = select.value;
  const builtIn = (strategy.presets || []).find((preset) => `builtin:${preset.name}` === value);
  const saved = goodPeopleSavedPresetOptions().find((preset) => preset.value === value);
  const params = builtIn?.params || saved?.params;
  if (!params) return;
  goodPeopleParams = structuredCloneSafe(params);
  goodPeopleSelectedIndicators = goodPeopleIndicatorGroups(strategy).map((group) => group.id);
  renderGoodPeopleStrategySummary(strategy, builtIn || saved);
  renderGoodPeopleParamEditor(strategy);
}

function renderGoodPeopleStrategySummary(strategy, preset = {}) {
  const host = document.querySelector("#good-strategy-summary");
  if (!host) return;
  host.innerHTML = `
    <strong>${escapeHtml(strategy.label || strategy.name)}</strong>
    <span>${escapeHtml(strategy.description || "Backend strategy metadata.")}</span>
    <span>Preset: ${escapeHtml(preset.label || preset.name || "custom")}. Starting equity for display: $10,000.</span>
  `;
}

function renderGoodPeopleParamEditor(strategy) {
  const host = document.querySelector("#good-param-editor");
  if (!host) return;
  const schema = strategy.paramSchema || {};
  const groups = goodPeopleIndicatorGroups(strategy);
  if (!goodPeopleSelectedIndicators.length) {
    goodPeopleSelectedIndicators = groups.map((group) => group.id);
  }
  const selected = new Set(goodPeopleSelectedIndicators);
  const visibleGroups = groups.filter((group) => selected.has(group.id));
  const hiddenGroups = groups.filter((group) => !selected.has(group.id));
  const visibleKeys = visibleGroups.flatMap((group) => group.params || []).filter((key) => schema[key]);
  host.innerHTML = `
    <div class="good-param-editor-heading">
      <h3>Strategy Params</h3>
      <span>${visibleKeys.length}/${Object.keys(schema).length} visible</span>
    </div>
    <div class="good-indicator-picker">
      <div class="good-indicator-tags">
        ${visibleGroups.map((group) => `
          <button type="button" class="good-indicator-tag" data-good-remove-indicator="${escapeHtml(group.id)}" title="Hide this parameter family">
            <span>${escapeHtml(group.label)}</span><strong>x</strong>
          </button>
        `).join("") || `<span class="muted">No parameter families selected.</span>`}
      </div>
      ${hiddenGroups.length ? `<label><span>Add family</span><select id="good-indicator-add-select">
        <option value="">Choose...</option>
        ${hiddenGroups.map((group) => `<option value="${escapeHtml(group.id)}">${escapeHtml(group.label)}</option>`).join("")}
      </select></label>` : `<div class="good-no-hidden-families">All families visible</div>`}
    </div>
    <div class="good-indicator-groups">
      ${visibleGroups.map((group) => renderGoodPeopleParamGroup(group, schema)).join("")}
    </div>
  `;
  host.querySelectorAll("[data-good-param-key]").forEach((input) => {
    input.addEventListener("input", onGoodPeopleParamEdit);
    input.addEventListener("change", onGoodPeopleParamEdit);
  });
  host.querySelectorAll("[data-good-remove-indicator]").forEach((button) => {
    button.addEventListener("click", () => {
      goodPeopleSelectedIndicators = goodPeopleSelectedIndicators.filter((id) => id !== button.dataset.goodRemoveIndicator);
      renderGoodPeopleParamEditor(strategy);
    });
  });
  host.querySelector("#good-indicator-add-select")?.addEventListener("change", (event) => {
    const id = event.target.value;
    if (!id) return;
    if (!goodPeopleSelectedIndicators.includes(id)) goodPeopleSelectedIndicators.push(id);
    renderGoodPeopleParamEditor(strategy);
  });
}

function goodPeopleIndicatorGroups(strategy) {
  const schema = strategy?.paramSchema || {};
  const fromMetadata = Array.isArray(strategy?.indicatorGroups) ? strategy.indicatorGroups : [];
  const groups = fromMetadata.length ? fromMetadata : Object.entries(schema).reduce((items, [key, entry]) => {
    const id = entry.group || entry.indicator || "other";
    let group = items.find((item) => item.id === id);
    if (!group) {
      group = { id, label: entry.groupLabel || entry.indicatorLabel || id, params: [] };
      items.push(group);
    }
    group.params.push(key);
    return items;
  }, []);
  return groups
    .map((group) => ({
      id: group.id,
      label: group.label || group.id,
      params: (group.params || []).filter((key) => schema[key]),
    }))
    .filter((group) => group.params.length);
}

function renderGoodPeopleParamGroup(group, schema) {
  return `
    <section class="good-indicator-group" data-good-indicator-group="${escapeHtml(group.id)}">
      <div class="good-indicator-group-title">
        <strong>${escapeHtml(group.label)}</strong>
        <span>${group.params.length} param${group.params.length === 1 ? "" : "s"}</span>
        <button type="button" class="good-indicator-remove-link" data-good-remove-indicator="${escapeHtml(group.id)}" title="Hide this parameter family">hide</button>
      </div>
      <div class="good-param-fields">
        ${group.params.map((key) => renderGoodPeopleParamField(key, schema[key], goodPeopleParams[key])).join("")}
      </div>
    </section>
  `;
}

function renderGoodPeopleParamField(key, schema, value) {
  const label = schema.label || key;
  const resolvedValue = value !== undefined ? value : schema.defaultValue;
  const title = `${schema.description || `${label} strategy parameter.`}${schema.optional ? " Optional for this selected strategy; only affects runs if the backend strategy reads this parameter." : ""}`;
  const common = `data-good-param-key="${escapeHtml(key)}"`;
  const labelHtml = `<span class="good-param-label" data-tip="${escapeHtml(title)}">${escapeHtml(label)}${schema.optional ? " *" : ""}</span>`;
  if (schema.type === "boolean") {
    return `<label class="param-field param-boolean"><input ${common} type="checkbox" ${resolvedValue ? "checked" : ""}>${labelHtml}</label>`;
  }
  if (schema.type === "select") {
    const options = schema.options || [];
    return `<label class="param-field">${labelHtml}<select ${common}>${options.map((option) => `<option value="${escapeHtml(String(option))}" ${String(option) === String(resolvedValue) ? "selected" : ""}>${escapeHtml(String(option))}</option>`).join("")}</select></label>`;
  }
  if (schema.type === "number") {
    const min = schema.min !== undefined ? ` min="${escapeHtml(String(schema.min))}"` : "";
    const max = schema.max !== undefined ? ` max="${escapeHtml(String(schema.max))}"` : "";
    const step = schema.step !== undefined ? ` step="${escapeHtml(String(schema.step))}"` : ` step="0.01"`;
    return `<label class="param-field">${labelHtml}<input ${common} type="number"${min}${max}${step} value="${escapeHtml(String(resolvedValue ?? ""))}"></label>`;
  }
  return `<label class="param-field">${labelHtml}<input ${common} type="text" value="${escapeHtml(String(resolvedValue ?? ""))}"></label>`;
}

function onGoodPeopleParamEdit(event) {
  const input = event.target;
  const key = input.dataset.goodParamKey;
  const strategy = goodPeopleStrategyMetadata();
  if (!key || !strategy) return;
  const schema = strategy.paramSchema?.[key] || {};
  if (schema.type === "boolean") {
    goodPeopleParams[key] = input.checked;
  } else if (schema.type === "number") {
    goodPeopleParams[key] = Number(input.value);
  } else {
    goodPeopleParams[key] = input.value;
  }
}

function loadGoodPeoplePresets() {
  try {
    const parsed = JSON.parse(localStorage.getItem(GOOD_PEOPLE_PRESETS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGoodPeoplePresets() {
  localStorage.setItem(GOOD_PEOPLE_PRESETS_KEY, JSON.stringify(goodPeoplePresets.slice(-200)));
}

function goodPeopleSavedPresetOptions() {
  const symbol = document.querySelector("#good-symbol-select")?.value || "";
  const strategy = document.querySelector("#good-strategy-select")?.value || "";
  return goodPeoplePresets
    .filter((preset) => preset.strategy === strategy && (preset.scope === "all" || preset.symbol === symbol))
    .map((preset) => ({ ...preset, value: `saved:${preset.id}` }));
}

function populateGoodPeoplePresetSelect() {
  const select = document.querySelector("#good-preset-select");
  const strategy = goodPeopleStrategyMetadata();
  if (!select || !strategy) return;
  const builtIns = (strategy.presets || []).map((preset) => ({
    value: `builtin:${preset.name}`,
    label: `${goodPeoplePresetSourceIcon(preset.name)} ${preset.label || preset.name}`,
  }));
  const saved = goodPeopleSavedPresetOptions().map((preset) => ({
    value: preset.value,
    label: `[M] ${preset.name} (${preset.scope === "all" ? "all" : preset.symbol})`,
  }));
  select.innerHTML = [...builtIns, ...saved]
    .map((preset) => `<option value="${escapeHtml(preset.value)}">${escapeHtml(preset.label)}</option>`)
    .join("");
}

function goodPeoplePresetSourceIcon(name) {
  if (name === "gridSeed") return "[O]";
  if (name === "activeCandidate") return "[A]";
  return "[S]";
}

function saveGoodPeoplePreset() {
  const name = (document.querySelector("#good-preset-name")?.value || "").trim();
  const symbol = document.querySelector("#good-symbol-select")?.value || "";
  const strategy = document.querySelector("#good-strategy-select")?.value || "";
  const scope = document.querySelector("#good-preset-scope")?.value || "symbol";
  const status = document.querySelector("#good-run-status");
  if (!name || !strategy || !symbol) {
    if (status) status.textContent = "Preset needs a name, symbol, and strategy.";
    return;
  }
  goodPeoplePresets.push({
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name,
    symbol,
    strategy,
    scope,
    params: structuredCloneSafe(goodPeopleParams),
    createdAt: new Date().toISOString(),
  });
  saveGoodPeoplePresets();
  populateGoodPeoplePresetSelect();
  if (status) status.textContent = `Saved preset "${name}" for ${scope === "all" ? "all symbols" : symbol}.`;
}

function goodPeopleBaseRequest() {
  const timeframe = document.querySelector("#good-timeframe-select")?.value || "1h";
  return {
    source: "bybit",
    symbol: document.querySelector("#good-symbol-select")?.value || "BTCUSDT",
    timeframe,
    executionTimeframe: defaultExecutionTimeframe(timeframe),
    period: document.querySelector("#good-period-select")?.value || "365d",
    strategy: document.querySelector("#good-strategy-select")?.value || "SimpleAtrTrendV2",
    limit: document.querySelector("#good-limit-select")?.value || "period",
    feePct: Number(document.querySelector("#good-fee-input")?.value || 0),
    slippagePct: Number(document.querySelector("#good-slippage-input")?.value || 0),
  };
}

async function runGoodPeople() {
  const button = document.querySelector("#good-run-button");
  const status = document.querySelector("#good-run-status");
  const request = goodPeopleBaseRequest();
  if (!request.symbol) return;
  button.disabled = true;
  if (status) status.textContent = "Running manual backtest...";
  try {
    const payload = await apiPost("/api/backtest/run-custom", {
      ...request,
      params: structuredCloneSafe(goodPeopleParams),
      paramsSource: document.querySelector("#good-preset-select")?.selectedOptions?.[0]?.textContent || "custom",
    });
    const result = payload.result || {};
    if (status) status.textContent = `Backtest finished: ${formatSigned(result.totalReturnPct)}%, ${result.trades ?? 0} trades.`;
    await loadGoodPeopleHistory();
  } catch (error) {
    if (status) status.textContent = `Run failed: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

function openGoodPeopleOptimizerPlan() {
  const request = goodPeopleBaseRequest();
  const strategy = goodPeopleStrategyMetadata();
  const grid = strategy?.optimizerGrid;
  if (!request.symbol || !strategy) {
    const status = document.querySelector("#good-run-status");
    if (status) status.textContent = "Choose a symbol and strategy before opening optimizer plan.";
    return;
  }
  if (!grid?.params || !Object.keys(grid.params).length) {
    openBacktestModal(`<p class="pane-status">No optimizer grid metadata is available for ${escapeHtml(strategy?.name || "-")}.</p>`, "Optimizer Plan");
    return;
  }
  openBacktestModal(renderGoodPeopleOptimizerPlan(strategy, grid, request), "Optimizer Plan");
  updateGoodPeopleOptimizerPlanCounts();
}

function renderGoodPeopleOptimizerPlan(strategy, grid, request) {
  const rows = Object.entries(grid.params || {}).map(([key, values]) => {
    const valueList = Array.isArray(values) ? values : [values];
    const current = goodPeopleParams[key];
    const description = strategy.paramSchema?.[key]?.description || `${key} optimizer parameter.`;
    return `
      <tr>
        <td><label class="allow-short-toggle"><input type="checkbox" data-good-opt-param="${escapeHtml(key)}" checked><span>${escapeHtml(key)}</span></label></td>
        <td>${escapeHtml(current === undefined ? "default" : String(current))}</td>
        <td>${valueList.length}</td>
        <td class="good-optimizer-values"><input data-good-opt-values="${escapeHtml(key)}" value="${escapeHtml(valueList.map((value) => String(value)).join(", "))}"></td>
        <td>${escapeHtml(description)}</td>
      </tr>
    `;
  }).join("");
  return `
    <div class="good-optimizer-modal">
      <p class="modal-note">This is research-only. It runs bounded backtests over selected parameter values, saves an optimizer report, and does not touch paper/live trading.</p>
      <div class="metric-grid diagnostics-grid">
        <div class="metric"><span>Symbol</span><strong>${escapeHtml(request.symbol)}</strong></div>
        <div class="metric"><span>Timeframe</span><strong>${escapeHtml(request.timeframe)}</strong></div>
        <div class="metric"><span>Strategy</span><strong>${escapeHtml(strategy.name)}</strong></div>
        <div class="metric"><span>Period</span><strong>${escapeHtml(request.period)}</strong></div>
        <div class="metric"><span>Grid</span><strong>${escapeHtml(grid.humanName || grid.gridName || "-")}</strong></div>
        <div class="metric"><span>Risk</span><strong>${escapeHtml(grid.riskLevel || "-")}</strong></div>
      </div>
      <div class="mini-lab-controls">
        <label><span>Max tests to run</span><input id="good-optimizer-max-combos" type="number" min="1" max="250" value="${escapeHtml(document.querySelector("#good-max-combos-input")?.value || "80")}"></label>
        <label><span>Saved top rows</span><input id="good-optimizer-top-n" type="number" min="1" max="100" value="5"></label>
      </div>
      <div id="good-optimizer-counts" class="pane-status">Calculating optimizer matrix...</div>
      <table class="trade-table compact-table">
        <thead><tr><th>Vary</th><th>Current</th><th>Values</th><th>Matrix values</th><th>Explanation</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="button-row">
        <button id="good-optimizer-select-all" type="button">Select All</button>
        <button id="good-optimizer-select-none" type="button">Select None</button>
        <button id="good-optimizer-run" type="button">Run Optimizer</button>
      </div>
      <div id="good-optimizer-result" class="paper-validation-result"><p class="pane-status">Review the matrix, choose which params may vary, then run optimizer.</p></div>
    </div>
  `;
}

function selectedGoodOptimizerParams() {
  return Array.from(document.querySelectorAll("[data-good-opt-param]:checked")).map((input) => input.dataset.goodOptParam);
}

function parseGoodOptimizerValue(raw) {
  const text = String(raw || "").trim();
  if (text === "") return null;
  if (text === "true") return true;
  if (text === "false") return false;
  const number = Number(text);
  return Number.isFinite(number) ? number : text;
}

function goodOptimizerValueOverrides() {
  const overrides = {};
  document.querySelectorAll("[data-good-opt-values]").forEach((input) => {
    const key = input.dataset.goodOptValues;
    const values = String(input.value || "")
      .split(",")
      .map((part) => parseGoodOptimizerValue(part))
      .filter((value) => value !== null);
    if (key && values.length) overrides[key] = Array.from(new Set(values.map((value) => JSON.stringify(value)))).map((value) => JSON.parse(value));
  });
  return overrides;
}

function updateGoodPeopleOptimizerPlanCounts() {
  const selected = selectedGoodOptimizerParams();
  const selectedKeys = selected;
  const overrides = goodOptimizerValueOverrides();
  const planned = selectedKeys.reduce((product, key) => {
    const values = overrides[key] || [];
    return product * Math.max(1, Array.isArray(values) ? values.length : 1);
  }, 1);
  const maxCombos = Number(document.querySelector("#good-optimizer-max-combos")?.value || 80);
  const willRun = Math.max(1, Math.min(planned || 1, maxCombos || planned || 1));
  const host = document.querySelector("#good-optimizer-counts");
  if (host) {
    host.textContent = `${selectedKeys.length} varying param(s), ${planned} possible combination(s), ${willRun} planned test(s) after caps.`;
  }
}

function onGoodPeopleOptimizerModalChange(event) {
  if (event.target?.matches?.("[data-good-opt-param], [data-good-opt-values], #good-optimizer-max-combos")) {
    updateGoodPeopleOptimizerPlanCounts();
  }
}

function onGoodPeopleOptimizerModalClick(event) {
  if (event.target?.id === "good-optimizer-select-all") {
    document.querySelectorAll("[data-good-opt-param]").forEach((input) => { input.checked = true; });
    updateGoodPeopleOptimizerPlanCounts();
  }
  if (event.target?.id === "good-optimizer-select-none") {
    document.querySelectorAll("[data-good-opt-param]").forEach((input) => { input.checked = false; });
    updateGoodPeopleOptimizerPlanCounts();
  }
  if (event.target?.id === "good-optimizer-run") {
    runGoodPeopleOptimizerFromModal(event.target);
  }
}

async function runGoodPeopleOptimizerFromModal(button) {
  const request = goodPeopleBaseRequest();
  const selected = selectedGoodOptimizerParams();
  const resultHost = document.querySelector("#good-optimizer-result");
  button.disabled = true;
  if (resultHost) resultHost.innerHTML = `<p class="pane-status">Running optimizer batch...</p>`;
  try {
    const params = new URLSearchParams({
      symbols: request.symbol,
      timeframes: request.timeframe,
      strategies: request.strategy,
      period: request.period,
      limit: request.limit,
      maxCandidates: "1",
      maxCombosPerStrategy: String(document.querySelector("#good-optimizer-max-combos")?.value || "80"),
      topN: String(document.querySelector("#good-optimizer-top-n")?.value || "5"),
      includeWalkForward: "false",
      includeStress: "false",
      includeReproAudit: "false",
      feePct: String(request.feePct),
      slippagePct: String(request.slippagePct),
      optimizerParams: selected.length ? selected.join(",") : "__none__",
      optimizerGridOverrides: JSON.stringify(goodOptimizerValueOverrides()),
      optimizerBaseParams: JSON.stringify(goodPeopleParams || {}),
      save: "true",
      timeout_seconds: "900",
    });
    const payload = await apiGet(`/api/research/multi-strategy-optimizer-batch?${params.toString()}`);
    const rows = (payload.rows || []).filter((row) => !row.isActiveBaseline);
    if (resultHost) resultHost.innerHTML = renderGoodPeopleOptimizerResult(payload, rows);
    const status = document.querySelector("#good-run-status");
    if (status) status.textContent = `Optimizer finished: ${rows.length} candidate row(s).`;
    await loadGoodPeopleHistory();
  } catch (error) {
    if (resultHost) resultHost.innerHTML = `<p class="pane-status">Optimizer failed: ${escapeHtml(error.message)}</p>`;
  } finally {
    button.disabled = false;
  }
}

function renderGoodPeopleOptimizerResult(payload, rows) {
  const body = rows.slice(0, 15).map((row) => `
    <tr>
      <td>${escapeHtml(row.strategy || "-")} ${escapeHtml(row.symbol || "")} ${escapeHtml(row.timeframe || "")}</td>
      <td class="${Number(row.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
      <td>${row.trades ?? 0}</td>
      <td>${formatNumber(row.winRate, 1)}%</td>
      <td>${escapeHtml(row.finalCandidateTier || row.status || "-")}</td>
      <td>${escapeHtml(compactParamsText(row.params || {}))}</td>
    </tr>
  `).join("");
  return `
    <p class="modal-note"><strong>Saved:</strong> ${escapeHtml(payload.savedPath || "-")}</p>
    <table class="trade-table compact-table">
      <thead><tr><th>Market</th><th>Return</th><th>Trades</th><th>Win</th><th>Tier</th><th>Params</th></tr></thead>
      <tbody>${body || `<tr><td colspan="6">No optimizer rows returned.</td></tr>`}</tbody>
    </table>
  `;
}

async function loadGoodPeopleHistory() {
  const body = document.querySelector("#good-history-body");
  if (body) body.innerHTML = `<tr><td colspan="11">Loading history...</td></tr>`;
  try {
    const payload = await apiGet("/api/good-people/history?limit=80");
    goodPeopleHistoryRows = payload.rows || [];
    updateGoodPeopleFilterOptions();
    renderGoodPeopleHistory();
  } catch (error) {
    if (body) body.innerHTML = `<tr><td colspan="11">History failed: ${escapeHtml(error.message)}</td></tr>`;
  }
}

function updateGoodPeopleFilterOptions() {
  const setOptions = (selector, values) => {
    const datalist = document.querySelector(selector);
    if (!datalist) return;
    datalist.innerHTML = Array.from(new Set(values.filter(Boolean).map((value) => String(value))))
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 160)
      .map((value) => `<option value="${escapeHtml(value)}"></option>`)
      .join("");
  };
  const rows = goodPeopleHistoryRows || [];
  setOptions("#good-symbol-options", rows.map((row) => row.symbol));
  setOptions("#good-timeframe-options", rows.map((row) => row.timeframe));
  setOptions("#good-strategy-options", rows.map((row) => row.strategy));
  const paramOptions = [];
  rows.forEach((row) => {
    Object.entries(row.params || {}).forEach(([key, value]) => {
      paramOptions.push(key);
      paramOptions.push(`${key}=${String(value)}`);
    });
  });
  setOptions("#good-param-options", paramOptions);
}

function goodPeopleSuggestionValues(input) {
  const rows = goodPeopleHistoryRows || [];
  const id = input?.id || "";
  if (id === "good-filter-symbol") return rows.map((row) => row.symbol);
  if (id === "good-filter-timeframe") return rows.map((row) => row.timeframe);
  if (id === "good-filter-strategy") return rows.map((row) => row.strategy);
  if (id === "good-filter-params") {
    const values = [];
    rows.forEach((row) => {
      Object.entries(row.params || {}).forEach(([key, value]) => {
        values.push(key);
        values.push(`${key}=${String(value)}`);
      });
    });
    return values;
  }
  return [];
}

function showGoodPeopleFilterSuggestions(input) {
  updateGoodPeopleFilterOptions();
  const panel = document.querySelector("#good-filter-suggestions");
  if (!panel || !input) return;
  const needle = String(input.value || "").trim().toLowerCase();
  const values = Array.from(new Set(goodPeopleSuggestionValues(input).filter(Boolean).map((value) => String(value))))
    .filter((value) => !needle || value.toLowerCase().includes(needle))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 24);
  if (!values.length) {
    panel.hidden = true;
    return;
  }
  panel.dataset.targetInput = input.id;
  panel.innerHTML = values.map((value) => `<button type="button" data-good-suggestion="${escapeHtml(value)}">${escapeHtml(value)}</button>`).join("");
  const toolbar = input.closest(".good-history-toolbar");
  const inputRect = input.getBoundingClientRect();
  const toolbarRect = toolbar.getBoundingClientRect();
  panel.style.left = `${Math.max(0, inputRect.left - toolbarRect.left)}px`;
  panel.style.top = `${inputRect.bottom - toolbarRect.top + 4}px`;
  panel.style.width = `${Math.max(160, inputRect.width)}px`;
  panel.hidden = false;
}

function hideGoodPeopleFilterSuggestions() {
  const panel = document.querySelector("#good-filter-suggestions");
  if (panel) panel.hidden = true;
}

function onGoodPeopleSuggestionPick(event) {
  const button = event.target?.closest?.("[data-good-suggestion]");
  if (!button) return;
  event.preventDefault();
  const panel = document.querySelector("#good-filter-suggestions");
  const input = document.querySelector(`#${panel?.dataset?.targetInput || ""}`);
  if (input) {
    input.value = button.dataset.goodSuggestion || "";
    renderGoodPeopleHistory();
  }
  hideGoodPeopleFilterSuggestions();
}

function goodPeopleFilters() {
  const symbol = (document.querySelector("#good-filter-symbol")?.value || document.querySelector("#good-symbol-select")?.value || "").trim().toLowerCase();
  return {
    mode: (document.querySelector("#good-mode-select")?.value || "").trim().toLowerCase(),
    symbol,
    timeframe: (document.querySelector("#good-filter-timeframe")?.value || "").trim().toLowerCase(),
    strategy: (document.querySelector("#good-filter-strategy")?.value || "").trim().toLowerCase(),
    params: (document.querySelector("#good-filter-params")?.value || "").trim().toLowerCase(),
  };
}

function renderGoodPeopleHistory() {
  const body = document.querySelector("#good-history-body");
  if (!body) return;
  const filters = goodPeopleFilters();
  const filtered = goodPeopleHistoryRows.filter((row) => {
    const paramsText = JSON.stringify(row.params || {}).toLowerCase();
    return (!filters.mode || String(row.mode || "").toLowerCase() === filters.mode)
      && (!filters.symbol || String(row.symbol || "").toLowerCase().includes(filters.symbol))
      && (!filters.timeframe || String(row.timeframe || "").toLowerCase().includes(filters.timeframe))
      && (!filters.strategy || String(row.strategy || "").toLowerCase().includes(filters.strategy))
      && (!filters.params || paramsText.includes(filters.params));
  });
  const sorted = filtered.sort((a, b) => {
    const av = a[goodPeopleSort.key];
    const bv = b[goodPeopleSort.key];
    const an = Number(av);
    const bn = Number(bv);
    const result = Number.isFinite(an) && Number.isFinite(bn)
      ? an - bn
      : String(av || "").localeCompare(String(bv || ""));
    return goodPeopleSort.direction === "asc" ? result : -result;
  });
  body.innerHTML = sorted.slice(0, 250).map(renderGoodPeopleHistoryRow).join("")
    || `<tr><td colspan="10">No history rows match the current filters.</td></tr>`;
}

function renderGoodPeopleHistoryRow(row) {
  const returnPct = Number(row.totalReturnPct || 0);
  const paramsHtml = renderGoodPeopleHistoryParams(row);
  const outcome = `
    <strong class="${returnPct >= 0 ? "positive" : "negative"}">${formatSigned(returnPct)}%</strong>
    <span>$${formatNumber(row.endEquity || 10000 * (1 + returnPct / 100), 2)}</span>
    <small>${row.trades ?? 0} trades / win ${formatNumber(row.winRate, 1)}%</small>
  `;
  return `
    <tr>
      <td>
        <code>${escapeHtml(String(row.id || "-").slice(0, 18))}</code><br>
        <span class="muted">${escapeHtml(row.mode || "manual")}</span>
      </td>
      <td class="good-time-cell">${formatGoodPeopleTime(row.createdAt)}</td>
      <td>${escapeHtml(row.symbol || "-")}</td>
      <td>${escapeHtml(row.timeframe || "-")}</td>
      <td>${escapeHtml(row.strategy || "-")}</td>
      <td>${escapeHtml(row.period || "-")}</td>
      <td class="good-param-cell" title="${escapeHtml(JSON.stringify(row.params || {}))}">${paramsHtml}</td>
      <td class="good-trades-cell">${row.trades ?? 0}</td>
      <td class="good-outcome-cell"><button type="button" class="good-outcome-button" data-good-detail-id="${escapeHtml(row.id || "")}">${outcome}</button></td>
      <td class="good-actions-cell">
        <span class="good-action-link disabled" title="Paper start/stop is disabled in this research-only iteration">paper</span>
        <span class="good-action-link disabled" title="Real trading is disabled">trade</span>
        <button type="button" class="good-action-link good-copy-button" data-good-copy-id="${escapeHtml(row.id || "")}" title="Copy this row to the setup panel">copy</button>
      </td>
    </tr>
  `;
}

function onGoodPeopleHistoryClick(event) {
  const copyButton = event.target?.closest?.("[data-good-copy-id]");
  if (copyButton) {
    const row = goodPeopleHistoryRows.find((item) => String(item.id || "") === String(copyButton.dataset.goodCopyId || ""));
    if (row) copyGoodPeopleRowToSetup(row);
    return;
  }
  const button = event.target?.closest?.("[data-good-detail-id]");
  if (!button) return;
  const row = goodPeopleHistoryRows.find((item) => String(item.id || "") === String(button.dataset.goodDetailId || ""));
  if (row) openGoodPeopleResultDetail(row);
}

function copyGoodPeopleRowToSetup(row) {
  const symbolSelect = document.querySelector("#good-symbol-select");
  const modeSelect = document.querySelector("#good-mode-select");
  const timeframeSelect = document.querySelector("#good-timeframe-select");
  const periodSelect = document.querySelector("#good-period-select");
  const strategySelect = document.querySelector("#good-strategy-select");
  const feeInput = document.querySelector("#good-fee-input");
  const slippageInput = document.querySelector("#good-slippage-input");
  const status = document.querySelector("#good-run-status");
  if (symbolSelect) symbolSelect.value = row.symbol || "";
  if (modeSelect) modeSelect.value = ["manual", "optimizer"].includes(row.mode) ? row.mode : "manual";
  onGoodPeopleSymbolChange();
  if (timeframeSelect && row.timeframe) timeframeSelect.value = row.timeframe;
  if (periodSelect && row.period) periodSelect.value = row.period;
  if (strategySelect && row.strategy) strategySelect.value = row.strategy;
  const strategy = goodPeopleStrategyMetadata();
  goodPeopleParams = structuredCloneSafe(row.params || {});
  if (!Object.keys(goodPeopleParams).length && strategy?.defaultParams) {
    goodPeopleParams = structuredCloneSafe(strategy.defaultParams);
  }
  if (feeInput && goodPeopleParams.feePct !== undefined) feeInput.value = goodPeopleParams.feePct;
  if (slippageInput && goodPeopleParams.slippagePct !== undefined) slippageInput.value = goodPeopleParams.slippagePct;
  goodPeopleSelectedIndicators = goodPeopleIndicatorGroups(strategy).map((group) => group.id);
  renderGoodPeopleStrategySummary(strategy || { name: row.strategy, label: row.strategy }, { label: `Copied ${row.mode || "history"} row`, name: row.id || "history" });
  renderGoodPeopleParamEditor(strategy || { paramSchema: {}, indicatorGroups: [] });
  populateGoodPeoplePresetSelect();
  onGoodPeopleModeChange();
  const panel = document.querySelector("#good-params-panel");
  if (panel) panel.hidden = false;
  if (status) status.textContent = `Copied ${row.symbol || "-"} ${row.timeframe || "-"} ${row.strategy || "-"} into setup. Adjust params, then run manually or open optimizer plan.`;
  document.querySelector("#good-params-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderGoodPeopleHistoryParams(row) {
  const params = row.params || {};
  const entries = Object.entries(params);
  if (!entries.length) {
    return `<span class="muted">${row.mode === "manual" ? "params not stored for this older manual row" : "no params"}</span>`;
  }
  const defaults = goodPeopleDefaultParams(row.strategy);
  return `
    <div class="good-param-mini-grid">
      ${entries.map(([key, value]) => {
        const tone = goodPeopleParamTone(value, defaults[key]);
        const delta = goodPeopleParamDelta(value, defaults[key]);
        return `
          <span class="good-param-chip">
            <span class="good-param-name" title="${escapeHtml(key)}">${escapeHtml(shortGoodParamName(key))}</span>
            <span class="good-param-value ${tone}" title="${escapeHtml(delta)}">${escapeHtml(String(value))}</span>
          </span>
        `;
      }).join("")}
    </div>
  `;
}

function compactParamsText(params) {
  return Object.entries(params || {})
    .slice(0, 8)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(", ");
}

function shortGoodParamName(key) {
  const map = {
    regimeMode: "regime",
    useRsiFilter: "rsi?",
    atrMultiplier: "atr",
    emaFast: "emaF",
    emaSlow: "emaS",
    emaTrend: "emaT",
    emaTrendLength: "emaTL",
    emaMomentumSlow: "momS",
    emaTrendFast: "trF",
    rsiMin: "rsiMin",
    rsiMax: "rsiMax",
    rsiPullbackLevel: "rsiPb",
    rsiReclaimLevel: "rsiRc",
    stopAtr: "stop",
    takeProfitAtr: "tp",
    trailingAtr: "trail",
    cooldownBars: "cool",
    minHoldBars: "hold",
    volumeFilter: "vol",
    requireVolume: "vol?",
    requireBreakout: "brk?",
    donchianEntry: "donIn",
    donchianExit: "donOut",
    adxThreshold: "adx",
    retestLookback: "rtBars",
    retestAtr: "rtAtr",
    squeezeLookback: "sqz",
    squeezePercentile: "sqzPct",
    rangeLookback: "rng",
    rangeSma: "rngSma",
    closeHighPct: "hiPct",
    rsLookback: "rs",
    rsThreshold: "rsThr",
    shortMode: "short",
    fillModel: "fill",
    feePct: "fee",
    slippagePct: "slip",
  };
  return map[key] || String(key).replace(/[a-z]+/g, (part) => part.slice(0, 4));
}

function goodPeopleDefaultParams(strategyName) {
  const strategy = (backtestStrategyMetadata?.strategies || []).find((item) => item.name === strategyName);
  return strategy?.defaultParams || {};
}

function goodPeopleParamTone(value, defaultValue) {
  const current = Number(value);
  const base = Number(defaultValue);
  if (!Number.isFinite(current) || !Number.isFinite(base)) return "muted";
  if (current > base) return "positive";
  if (current < base) return "negative";
  return "muted";
}

function goodPeopleParamDelta(value, defaultValue) {
  const current = Number(value);
  const base = Number(defaultValue);
  if (!Number.isFinite(current) || !Number.isFinite(base)) return "No numeric default comparison";
  if (current > base) return `Higher than default ${defaultValue}`;
  if (current < base) return `Lower than default ${defaultValue}`;
  return `Same as default ${defaultValue}`;
}

function formatGoodPeopleTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return escapeHtml(String(value));
  const dateText = date.toISOString().slice(0, 10);
  const timeText = date.toTimeString().slice(0, 5);
  return `<small>${escapeHtml(dateText)}</small><small>${escapeHtml(timeText)}</small>`;
}

async function openGoodPeopleResultDetail(row) {
  openBacktestModal(renderGoodPeopleStoredDetail(row, true), `Test ${row.symbol || ""} ${row.timeframe || ""}`);
  const params = row.params && Object.keys(row.params).length ? row.params : null;
  if (!params) {
    backtestContent.innerHTML = renderGoodPeopleStoredDetail(row, false, "Exact replay is unavailable because this history row has no stored params.");
    return;
  }
  try {
    const replay = await apiPost("/api/backtest/run-custom", {
      source: row.source || "bybit",
      symbol: row.symbol,
      timeframe: row.timeframe,
      period: row.period || "365d",
      strategy: row.strategy,
      limit: "period",
      params,
      paramsSource: row.paramsSource || `${row.mode || "history"} replay`,
      saveHistory: false,
      includeFullTrades: true,
      includeChartCandles: true,
    });
    backtestContent.innerHTML = renderGoodPeopleReplayDetail(row, replay);
    await renderGoodPeopleReplayChart(row, replay);
  } catch (error) {
    backtestContent.innerHTML = renderGoodPeopleStoredDetail(row, false, `Replay failed: ${error.message}`);
  }
}

function renderGoodPeopleStoredDetail(row, loading = false, note = "") {
  return `
    <div class="good-result-detail">
      <p class="modal-note">${escapeHtml(note || (loading ? "Replaying saved params to load trades and chart..." : "Stored summary only."))}</p>
      <div class="metric-grid diagnostics-grid">
        <div class="metric"><span>Mode</span><strong>${escapeHtml(row.mode || "-")}</strong></div>
        <div class="metric"><span>Market</span><strong>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "")}</strong></div>
        <div class="metric"><span>Strategy</span><strong>${escapeHtml(row.strategy || "-")}</strong></div>
        <div class="metric"><span>Period</span><strong>${escapeHtml(row.period || "-")}</strong></div>
        <div class="metric"><span>Return</span><strong class="${Number(row.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</strong></div>
        <div class="metric"><span>End $</span><strong>$${formatNumber(row.endEquity || 10000 * (1 + Number(row.totalReturnPct || 0) / 100), 2)}</strong></div>
        <div class="metric"><span>Trades</span><strong>${row.trades ?? 0}</strong></div>
        <div class="metric"><span>Win</span><strong>${formatNumber(row.winRate, 1)}%</strong></div>
      </div>
      <h3 class="modal-section-title">Params</h3>
      <pre class="params-preview">${escapeHtml(JSON.stringify(row.params || {}, null, 2))}</pre>
    </div>
  `;
}

function renderGoodPeopleReplayDetail(row, payload) {
  const result = payload.result || {};
  const diagnostics = payload.diagnostics || {};
  const trades = payload.trades || [];
  const chartCandles = payload.chartCandles || [];
  const expectedTrades = payload.tradeCount ?? result.trades ?? row.trades ?? trades.length;
  const replayReturn = Number(result.totalReturnPct || 0);
  const savedReturn = Number(row.totalReturnPct ?? row.returnPct ?? replayReturn);
  const returnDelta = replayReturn - savedReturn;
  const paramsUsed = payload.paramsUsed || row.params || {};
  const paramChips = compactParamChips(paramsUsed, 18);
  const tradeRows = trades.slice(0, 80).map((trade) => `
    <tr>
      <td>${formatDateTime(trade.entry_time || trade.entryTime)}</td>
      <td>${formatDateTime(trade.exit_time || trade.exitTime)}</td>
      <td>${formatPrice(trade.entry_price || trade.entryPrice)}</td>
      <td>${formatPrice(trade.exit_price || trade.exitPrice)}</td>
      <td class="${Number(trade.return_pct ?? trade.returnPct ?? 0) >= 0 ? "positive" : "negative"}">${formatSigned(trade.return_pct ?? trade.returnPct)}%</td>
      <td>${escapeHtml(trade.exit_reason || trade.exitReason || "-")}</td>
    </tr>
  `).join("");
  return `
    <div class="good-result-detail replay-detail-compact">
      <div class="replay-summary-row">
        <div class="replay-title-block">
          <strong>${escapeHtml(row.strategy || "-")}</strong>
          <span>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")} signal / ${escapeHtml(payload.executionTimeframe || diagnostics.executionTimeframe || row.executionTimeframe || row.timeframe || "-")} execution · ${escapeHtml(row.period || payload.period || "-")}</span>
        </div>
        <div class="replay-result-line ${replayReturn >= 0 ? "positive" : "negative"}">
          ${formatSigned(replayReturn)}% / $${formatNumber(10000 * (1 + replayReturn / 100), 2)}
          <span>PF ${formatNumber(result.profitFactor, 2)} DD ${formatNumber(result.maxDrawdownPct, 2)}% ${expectedTrades}t</span>
        </div>
      </div>
      <div class="auto-result-subline replay-subline">
        <span>Status ${escapeHtml(result.status || "-")}</span>
        <span>Saved ${formatSigned(savedReturn)}%</span>
        <span class="${returnDelta >= 0 ? "positive" : "negative"}">Replay change ${formatSigned(returnDelta)}%</span>
        <span>Win ${formatNumber(result.winRate, 1)}%</span>
        <span>Candles ${chartCandles.length || diagnostics.candlesLoaded || "-"}</span>
      </div>
      <div class="param-chip-row replay-param-row">${paramChips || `<span class="param-chip">No params stored</span>`}</div>
      <div id="good-detail-chart" class="good-detail-chart"><p class="pane-status">Loading ${chartCandles.length || "test"} candles...</p></div>
      <p id="good-detail-chart-note" class="modal-note">Chart uses the same ${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")} candles as this replay. Exit marker color shows win/loss.</p>
      <details class="compact-replay-details">
        <summary>All parameters and raw replay data</summary>
        <pre class="params-preview">${escapeHtml(JSON.stringify(paramsUsed, null, 2))}</pre>
      </details>
      <h3 class="modal-section-title">Trades</h3>
      <table class="trade-table compact-table">
        <thead><tr><th>Entry</th><th>Exit</th><th>Entry Price</th><th>Exit Price</th><th>Return</th><th>Reason</th></tr></thead>
        <tbody>${tradeRows || `<tr><td colspan="6">No closed trades returned.</td></tr>`}</tbody>
      </table>
      ${trades.length > 80 ? `<p class="modal-note">Showing first 80 trade rows; chart markers include all ${escapeHtml(String(trades.length))} returned trades.</p>` : ""}
    </div>
  `;
}

function compactParamChips(params = {}, limit = 14) {
  return Object.entries(params || {})
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .slice(0, limit)
    .map(([key, value]) => `<span class="param-chip">${escapeHtml(key)}=${escapeHtml(String(value))}</span>`)
    .join("");
}

async function renderGoodPeopleReplayChart(row, payload) {
  const host = document.querySelector("#good-detail-chart");
  if (!host) return;
  try {
    await loadChartLibrary();
    let sourceLabel = "replay";
    let rawCandles = payload.chartCandles || [];
    if (!rawCandles.length) {
      const limit = goodPeopleChartLimit(row.timeframe, row.period);
      const candlesPayload = await apiGet(`/api/candles?${new URLSearchParams({
        source: row.source || "bybit",
        symbol: row.symbol || "BTCUSDT",
        timeframe: row.timeframe || "1h",
        limit: String(limit),
        visible_charts: "1",
      }).toString()}`);
      rawCandles = candlesPayload.candles || [];
      sourceLabel = "chart API fallback";
    }
    const candles = rawCandles.map((candle) => ({
      time: normalizeMarkerTime(candle.time),
      open: Number(candle.open),
      high: Number(candle.high),
      low: Number(candle.low),
      close: Number(candle.close),
    })).filter((candle) => candle.time && Number.isFinite(candle.close));
    host.innerHTML = "";
    if (!candles.length) {
      host.innerHTML = `<p class="pane-status">No candles returned for chart.</p>`;
      return;
    }
    const chart = createBaseChart(host);
    const series = addSeries(chart, "candlestick", {});
    series.setData(candles);
    const markerPayload = goodPeopleTradeMarkers(payload, candles[0].time, candles[candles.length - 1].time);
    setSeriesMarkers(series, markerPayload.markers);
    chart.timeScale().fitContent();
    setReplayChartVisibleRange(chart, candles, row, payload);
    const note = document.querySelector("#good-detail-chart-note");
    if (note) {
      note.textContent = `${row.symbol || "-"} ${row.timeframe || "-"} chart loaded from ${sourceLabel}: ${candles.length} candles, ${markerPayload.visibleTrades}/${markerPayload.totalTrades} trades plotted. Exit marker color shows win/loss.`;
    }
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Chart failed: ${escapeHtml(error.message)}</p>`;
  }
}

function setReplayChartVisibleRange(chart, candles, row = {}, payload = {}) {
  if (!chart?.timeScale || !candles.length) return;
  const chartTimeframe = payload.executionTimeframe || payload.diagnostics?.executionTimeframe || row.executionTimeframe || row.timeframe || "4h";
  const minutes = timeframeMinutes(chartTimeframe) || timeframeMinutes(row.timeframe) || 240;
  const desiredDays = minutes <= 5 ? 120 : minutes <= 15 ? 180 : 365;
  const desiredCandles = Math.max(120, Math.ceil(desiredDays * 1440 / minutes));
  const to = candles.length - 1;
  const from = Math.max(0, to - Math.min(desiredCandles, candles.length - 1));
  try {
    chart.timeScale().setVisibleLogicalRange({ from, to });
  } catch (_) {
    chart.timeScale().fitContent();
  }
}

function goodPeopleChartLimit(timeframe, period) {
  const days = parsePeriodDays(period) || 365;
  const minutes = timeframe === "15m" ? 15 : timeframe === "4h" ? 240 : 60;
  return Math.max(300, Math.min(9000, Math.ceil(days * 1440 / minutes)));
}

function goodPeopleTradeMarkers(payload, firstTime, lastTime) {
  const markers = [];
  let visibleTrades = 0;
  const trades = normalizedTrades(payload);
  trades.forEach((trade, index) => {
    const entryTime = normalizeMarkerTime(trade.entry_time ?? trade.entryTime);
    const exitTime = normalizeMarkerTime(trade.exit_time ?? trade.exitTime);
    const entryPrice = Number(trade.entry_price ?? trade.entryPrice);
    const exitPrice = Number(trade.exit_price ?? trade.exitPrice);
    const returnPct = Number(trade.return_pct ?? trade.returnPct ?? 0);
    const resultText = Number.isFinite(returnPct) ? `${returnPct >= 0 ? "+" : ""}${returnPct.toFixed(2)}%` : "";
    const exitIsVisible = exitTime && exitTime >= firstTime && exitTime <= lastTime;
    const entryIsVisible = entryTime && entryTime >= firstTime && entryTime <= lastTime;
    if (entryIsVisible || exitIsVisible) visibleTrades += 1;
    if (entryTime && entryTime >= firstTime && entryTime <= lastTime) {
      const priceText = Number.isFinite(entryPrice) ? ` @ ${formatPrice(entryPrice)}` : "";
      markers.push({ time: entryTime, position: "belowBar", color: "#12b886", shape: "arrowUp", text: `BUY #${index + 1}${priceText}` });
    }
    if (exitTime && exitTime >= firstTime && exitTime <= lastTime) {
      const priceText = Number.isFinite(exitPrice) ? ` @ ${formatPrice(exitPrice)}` : "";
      markers.push({ time: exitTime, position: "aboveBar", color: returnPct >= 0 ? "#0ca678" : "#ff5c7a", shape: "arrowDown", text: `SELL${priceText} ${resultText}` });
    }
  });
  markers.sort((a, b) => a.time - b.time);
  return { markers, totalTrades: trades.length, visibleTrades };
}

async function populateLabControls() {
  const sourceSelect = document.querySelector("#lab-source-select");
  const strategySelect = document.querySelector("#lab-strategy-select");
  if (!hasElement(sourceSelect, strategySelect)) return;
  sourceSelect.innerHTML = Object.entries(config.sources)
    .map(([value, item]) => `<option value="${value}">${item.label}</option>`)
    .join("");
  sourceSelect.value = "bybit";
  populateLabSymbolAndTimeframe();
  try {
    backtestStrategyMetadata = await apiGet("/api/backtest/strategy-metadata");
    const strategies = (backtestStrategyMetadata.strategies || []).filter((strategy) => strategy.supported);
    strategySelect.innerHTML = strategies
      .map((strategy) => `<option value="${escapeHtml(strategy.name)}">${escapeHtml(strategy.label || strategy.name)}</option>`)
      .join("");
    const active = backtestStrategyMetadata.activeCandidate || {};
    strategySelect.value = strategies.some((strategy) => strategy.name === active.strategy) ? active.strategy : (strategies[0]?.name || "SimpleAtrTrendV2");
    applyActiveCandidateMarketDefaults();
    onStrategyBuilderStrategyChange();
  } catch (error) {
    document.querySelector("#strategy-builder-summary").innerHTML = `<span class="danger-note">${escapeHtml(error.message)}</span>`;
  }
}

function populateLabSymbolAndTimeframe() {
  const source = document.querySelector("#lab-source-select")?.value || "bybit";
  const symbolSelect = document.querySelector("#lab-symbol-select");
  const timeframeSelect = document.querySelector("#lab-timeframe-select");
  if (!hasElement(symbolSelect, timeframeSelect)) return;
  const sourceConfig = config.sources[source];
  symbolSelect.innerHTML = sourceConfig.symbols.map((symbol) => `<option value="${symbol}">${symbol}</option>`).join("");
  const allowedTimeframes = ["15m", "1h", "4h"].filter((timeframe) => sourceConfig.timeframes.includes(timeframe));
  timeframeSelect.innerHTML = allowedTimeframes.map((timeframe) => `<option value="${timeframe}">${timeframe}</option>`).join("");
  symbolSelect.value = sourceConfig.symbols.includes("ETHUSDT") ? "ETHUSDT" : sourceConfig.symbols[0];
  timeframeSelect.value = allowedTimeframes.includes("1h") ? "1h" : allowedTimeframes[0];
}

function activeCandidateMarketFromMetadata() {
  const candidate = backtestStrategyMetadata?.activeCandidate || {};
  const active = (candidate.activeSymbols || candidate.symbols || [])[0] || {};
  return {
    symbol: active.symbol || candidate.symbol || "ETHUSDT",
    timeframe: active.interval || active.timeframe || candidate.timeframe || "1h",
  };
}

function applyActiveCandidateMarketDefaults() {
  const market = activeCandidateMarketFromMetadata();
  const symbolSelect = document.querySelector("#lab-symbol-select");
  const timeframeSelect = document.querySelector("#lab-timeframe-select");
  if (symbolSelect && Array.from(symbolSelect.options).some((option) => option.value === market.symbol)) symbolSelect.value = market.symbol;
  if (timeframeSelect && Array.from(timeframeSelect.options).some((option) => option.value === market.timeframe)) timeframeSelect.value = market.timeframe;
}

function currentStrategyMetadata() {
  const name = document.querySelector("#lab-strategy-select")?.value;
  return (backtestStrategyMetadata?.strategies || []).find((strategy) => strategy.name === name) || null;
}

function onStrategyBuilderStrategyChange() {
  const strategy = currentStrategyMetadata();
  const presetSelect = document.querySelector("#lab-preset-select");
  if (!strategy || !presetSelect) return;
  const presets = [...(strategy.presets || []), { name: "custom", label: "Custom", params: strategyBuilderParams }];
  presetSelect.innerHTML = presets
    .map((preset) => `<option value="${escapeHtml(preset.name)}">${escapeHtml(preset.label || preset.name)}</option>`)
    .join("");
  const defaultPreset = (strategy.presets || []).some((preset) => preset.name === "activeCandidate") ? "activeCandidate" : "default";
  presetSelect.value = defaultPreset;
  applyStrategyPreset(defaultPreset);
}

function onStrategyBuilderPresetChange() {
  applyStrategyPreset(document.querySelector("#lab-preset-select")?.value || "default");
}

function resetStrategyBuilderPreset() {
  const preset = document.querySelector("#lab-preset-select")?.value || strategyBuilderCurrentPreset || "default";
  applyStrategyPreset(preset === "custom" ? strategyBuilderCurrentPreset : preset);
}

function applyStrategyPreset(presetName) {
  const strategy = currentStrategyMetadata();
  if (!strategy) return;
  const preset = (strategy.presets || []).find((item) => item.name === presetName) || strategy.presets?.[0] || { name: "default", params: {} };
  strategyBuilderCurrentPreset = preset.name;
  strategyBuilderParams = strategyApplicableParams(strategy, preset.params || strategy.defaultParams || {});
  const presetSelect = document.querySelector("#lab-preset-select");
  if (presetSelect && presetSelect.value !== preset.name) presetSelect.value = preset.name;
  renderStrategyBuilderSummary(strategy, preset);
  renderStrategyParamEditor(strategy);
}

function structuredCloneSafe(value) {
  return JSON.parse(JSON.stringify(value || {}));
}

function strategyApplicableParams(strategy, params = {}) {
  const schema = strategy?.paramSchema || {};
  const defaults = strategy?.defaultParams || {};
  const next = {};
  usableStrategyParamKeys(strategy).forEach((key) => {
    if (params[key] !== undefined) next[key] = params[key];
    else if (defaults[key] !== undefined) next[key] = defaults[key];
  });
  return next;
}

function isUsableStrategyParam(entry = {}) {
  return !entry.hidden && !entry.internal && !entry.deprecated && !entry.notUsed && !entry.unused && !entry.readOnly;
}

function usableStrategyParamKeys(strategy, options = {}) {
  const schema = strategy?.paramSchema || {};
  const includeOptional = options.includeOptional ?? true;
  return Object.keys(schema).filter((key) => {
    const entry = schema[key] || {};
    if (!isUsableStrategyParam(entry)) return false;
    return includeOptional || (!entry.optional && !entry.advanced);
  });
}

function visibleStrategyParamKeys(strategy) {
  const includeOptional = Boolean(document.querySelector("#lab-show-optional-params")?.checked);
  return usableStrategyParamKeys(strategy, { includeOptional });
}

function renderStrategyBuilderSummary(strategy, preset) {
  const host = document.querySelector("#strategy-builder-summary");
  if (!host) return;
  const active = backtestStrategyMetadata?.activeCandidate || {};
  const activeText = active.strategy ? `${active.strategy} ${activeCandidateMarketFromMetadata().symbol} ${activeCandidateMarketFromMetadata().timeframe}` : "-";
  host.innerHTML = `
    <strong>${escapeHtml(strategy.label || strategy.name)}</strong>
    <span>${escapeHtml(strategy.description || "Manual backtest strategy.")}</span>
    <span>Preset: ${escapeHtml(preset.label || preset.name)}. Active candidate: ${escapeHtml(activeText)}.</span>
    ${(strategy.warnings || []).length ? `<ul class="backtest-warnings">${strategy.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

function renderStrategyParamEditor(strategy) {
  const host = document.querySelector("#strategy-param-editor");
  if (!host) return;
  const schema = strategy.paramSchema || {};
  const keys = visibleStrategyParamKeys(strategy);
  const allUsableKeys = usableStrategyParamKeys(strategy, { includeOptional: true });
  const coreKeys = usableStrategyParamKeys(strategy, { includeOptional: false });
  const hiddenOptionalCount = allUsableKeys.length - keys.length;
  const optionalToggle = document.querySelector("#lab-show-optional-params")?.closest("label");
  if (optionalToggle) {
    optionalToggle.hidden = allUsableKeys.length === coreKeys.length;
    const label = optionalToggle.querySelector("span");
    if (label) label.textContent = `Show optional params${allUsableKeys.length === coreKeys.length ? "" : ` (${allUsableKeys.length - coreKeys.length})`}`;
  }
  strategyBuilderParams = strategyApplicableParams(strategy, strategyBuilderParams);
  host.innerHTML = `
    <h3>Parameters used by ${escapeHtml(strategy.label || strategy.name || "selected strategy")}</h3>
    ${keys.length ? keys.map((key) => renderStrategyParamField(key, schema[key], strategyBuilderParams[key])).join("") : `<p class="pane-status">This strategy exposes no editable parameters.</p>`}
    ${hiddenOptionalCount > 0 ? `<p class="details-collapsed">${hiddenOptionalCount} optional param${hiddenOptionalCount === 1 ? "" : "s"} hidden.</p>` : ""}
    <details class="details-collapsed">
      <summary>Params Used JSON</summary>
      <pre>${escapeHtml(JSON.stringify(strategyBuilderParams, null, 2))}</pre>
    </details>
  `;
  host.querySelectorAll("[data-param-key]").forEach((input) => {
    input.addEventListener("input", onStrategyParamEdit);
    input.addEventListener("change", onStrategyParamEdit);
  });
  populateSensitivityParamSelect(strategy);
}

function formatParamChipValue(value) {
  if (value === undefined || value === null || value === "") return "N/A";
  if (Number.isNaN(value)) return "N/A";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function renderStrategyParamField(key, schema, value) {
  const label = schema.label || key;
  const common = `data-param-key="${escapeHtml(key)}"`;
  if (schema.type === "boolean") {
    return `
      <label class="param-field param-boolean">
        <input ${common} type="checkbox" ${value ? "checked" : ""}>
        <span>${escapeHtml(label)}</span>
      </label>
    `;
  }
  if (schema.type === "select") {
    const options = schema.options || [];
    return `
      <label class="param-field"><span>${escapeHtml(label)}</span>
        <select ${common}>${options.map((option) => `<option value="${escapeHtml(String(option))}" ${String(option) === String(value) ? "selected" : ""}>${escapeHtml(String(option))}</option>`).join("")}</select>
      </label>
    `;
  }
  if (schema.type === "number") {
    const min = schema.min !== undefined ? ` min="${escapeHtml(String(schema.min))}"` : "";
    const max = schema.max !== undefined ? ` max="${escapeHtml(String(schema.max))}"` : "";
    const step = schema.step !== undefined ? ` step="${escapeHtml(String(schema.step))}"` : ` step="0.01"`;
    return `<label class="param-field"><span>${escapeHtml(label)}</span><input ${common} type="number"${min}${max}${step} value="${escapeHtml(String(value ?? ""))}"></label>`;
  }
  return `<label class="param-field"><span>${escapeHtml(label)}</span><input ${common} type="text" value="${escapeHtml(String(value ?? ""))}"></label>`;
}

function onStrategyParamEdit(event) {
  const input = event.target;
  const key = input.dataset.paramKey;
  const strategy = currentStrategyMetadata();
  if (!key || !strategy) return;
  const schema = strategy.paramSchema?.[key] || {};
  if (schema.type === "boolean") {
    strategyBuilderParams[key] = input.checked;
  } else if (schema.type === "number") {
    strategyBuilderParams[key] = Number(input.value);
  } else {
    strategyBuilderParams[key] = input.value;
  }
  const presetSelect = document.querySelector("#lab-preset-select");
  if (presetSelect && presetSelect.value !== "custom") {
    presetSelect.value = "custom";
  }
  const json = document.querySelector("#strategy-param-editor pre");
  if (json) json.textContent = JSON.stringify(strategyBuilderParams, null, 2);
  populateSensitivityParamSelect(strategy, key);
}

function labBacktestSettings() {
  return {
    strategy: document.querySelector("#lab-strategy-select")?.value || "SimpleAtrTrendV2",
    preset: document.querySelector("#lab-preset-select")?.value || "default",
    period: document.querySelector("#lab-period-input")?.value || "365d",
    limit: document.querySelector("#lab-limit-input")?.value || "auto",
    fee_pct: document.querySelector("#lab-fee-input")?.value || "0",
    slippage_pct: document.querySelector("#lab-slippage-input")?.value || "0",
    allowShorts: document.querySelector("#lab-allow-shorts")?.checked ? "true" : "false",
  };
}

function labBacktestRequest(paramsOverride = null, paramsSourceOverride = null) {
  const settings = labBacktestSettings();
  const strategy = currentStrategyMetadata();
  const params = strategyApplicableParams(strategy, paramsOverride || strategyBuilderParams);
  const timeframe = document.querySelector("#lab-timeframe-select")?.value || "1h";
  return {
    source: document.querySelector("#lab-source-select")?.value || "bybit",
    symbol: document.querySelector("#lab-symbol-select")?.value || "ETHUSDT",
    timeframe,
    executionTimeframe: defaultExecutionTimeframe(timeframe),
    period: settings.period,
    strategy: settings.strategy,
    limit: settings.limit,
    feePct: Number(settings.fee_pct || 0),
    slippagePct: Number(settings.slippage_pct || 0),
    allowShorts: settings.allowShorts === "true",
    paramsSource: paramsSourceOverride || settings.preset,
    params,
  };
}

async function runLabBacktest() {
  const button = document.querySelector("#lab-run-backtest");
  button.disabled = true;
  backtestResults.innerHTML = `<p class="pane-status">Running strategy test...</p>`;
  try {
    const payload = await apiPost("/api/backtest/run-custom", labBacktestRequest());
    lastManualBacktestPayload = payload;
    backtestResults.innerHTML = renderCustomBacktestResult(payload);
    const addButton = document.querySelector("#manual-comparison-add");
    if (addButton) addButton.disabled = false;
  } catch (error) {
    backtestResults.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
  } finally {
    button.disabled = false;
  }
}

function numericStrategyParams(strategy = currentStrategyMetadata()) {
  const schema = strategy?.paramSchema || {};
  const visible = new Set(visibleStrategyParamKeys(strategy));
  return Object.entries(schema)
    .filter(([key]) => visible.has(key))
    .filter(([, item]) => item?.type === "number")
    .map(([key, item]) => ({ key, schema: item }));
}

function populateSensitivityParamSelect(strategy = currentStrategyMetadata(), preferredKey = null) {
  const select = document.querySelector("#sensitivity-param-select");
  if (!select || !strategy) return;
  const currentValue = select.value;
  const numericParams = numericStrategyParams(strategy);
  select.innerHTML = numericParams
    .map(({ key, schema }) => `<option value="${escapeHtml(key)}">${escapeHtml(schema.label || key)}</option>`)
    .join("");
  const nextValue = preferredKey || currentValue || numericParams[0]?.key || "";
  if (nextValue && numericParams.some((item) => item.key === nextValue)) {
    select.value = nextValue;
  }
}

function selectedSensitivityParam() {
  const key = document.querySelector("#sensitivity-param-select")?.value || "";
  const strategy = currentStrategyMetadata();
  const schema = strategy?.paramSchema?.[key] || {};
  return { key, schema, value: Number(strategyBuilderParams[key]) };
}

function normalizeSensitivityNumber(value, schema = {}) {
  let next = Number(value);
  if (!Number.isFinite(next)) return null;
  if (schema.min !== undefined) next = Math.max(Number(schema.min), next);
  if (schema.max !== undefined) next = Math.min(Number(schema.max), next);
  const step = Number(schema.step || 0);
  const integerStep = Number.isInteger(step) && step >= 1;
  if (integerStep || Number.isInteger(Number(schema.min)) && Number.isInteger(Number(schema.max))) {
    next = Math.round(next);
  } else {
    next = Number(next.toFixed(6));
  }
  return next;
}

function parseSensitivityValues() {
  const { schema } = selectedSensitivityParam();
  const raw = document.querySelector("#sensitivity-values-input")?.value || "";
  const seen = new Set();
  return raw.split(",")
    .map((item) => normalizeSensitivityNumber(item.trim(), schema))
    .filter((value) => value !== null)
    .filter((value) => {
      const key = String(value);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function generateSensitivityValues() {
  const input = document.querySelector("#sensitivity-values-input");
  const { value, schema } = selectedSensitivityParam();
  if (!input || !Number.isFinite(value)) return;
  const configuredStep = Math.abs(Number(schema.step || 0));
  const span = Math.max(configuredStep * 5, Math.abs(value) * 0.2, 1);
  const values = [-2, -1, 0, 1, 2]
    .map((offset) => normalizeSensitivityNumber(value + offset * span, schema))
    .filter((item) => item !== null);
  input.value = Array.from(new Set(values.map((item) => String(item)))).join(",");
}

function sensitivityRowFromPayload(payload, paramName, testedValue, baselineValue, baselineAutoAdded = false) {
  const result = payload.result || {};
  const context = payload.runContext || {};
  const warnings = [
    ...(result.warnings || []),
    ...(result.reasons || []),
    ...(payload.warnings || []),
  ].filter(Boolean);
  return {
    id: `sensitivity-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    paramName,
    testedValue,
    baseline: Number(testedValue) === Number(baselineValue),
    baselineAutoAdded,
    payload,
    status: result.status,
    trades: result.trades,
    tradesPerMonth: result.tradesPerMonth,
    profitFactor: result.profitFactor,
    totalReturnPct: result.totalReturnPct,
    maxDrawdownPct: result.maxDrawdownPct,
    winRate: result.winRate,
    expectancyPctPerTrade: result.expectancyPctPerTrade,
    score: result.score,
    candlesUsed: context.candlesUsed,
    warnings: warnings.slice(0, 5),
  };
}

function sensitivityErrorRow(paramName, testedValue, baselineValue, error) {
  return {
    id: `sensitivity-error-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    paramName,
    testedValue,
    baseline: Number(testedValue) === Number(baselineValue),
    status: "ERROR",
    error: error.message || String(error),
    warnings: [error.message || String(error)],
  };
}

function sensitivityBaselineRow() {
  return lastSensitivityResults.find((row) => row.baseline && !row.error) || null;
}

function sensitivitySortKey(row) {
  const statusRank = row.status === "PASS" ? 3 : row.status === "WARN" ? 2 : row.status === "NO_TRADES" ? 1 : 0;
  return [
    statusRank,
    Number(row.score || 0),
    Number(row.profitFactor || 0),
    Number(row.totalReturnPct || 0),
    -Number(row.maxDrawdownPct || 999),
  ];
}

function compareSensitivityRows(a, b) {
  const left = sensitivitySortKey(a);
  const right = sensitivitySortKey(b);
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return right[index] - left[index];
  }
  return Number(a.testedValue || 0) - Number(b.testedValue || 0);
}

function buildSensitivitySummary() {
  const successful = lastSensitivityResults.filter((row) => row.payload && !row.error);
  const baseline = sensitivityBaselineRow();
  if (!successful.length) {
    return {
      status: "NO_RESULTS",
      bestValue: null,
      baselineValue: baseline?.testedValue,
      baselineRank: null,
      plateauValues: [],
      summary: "No successful sensitivity rows are available yet.",
    };
  }
  const ranked = [...successful].sort(compareSensitivityRows);
  const best = ranked[0];
  const baselineRank = baseline ? ranked.findIndex((row) => row.id === baseline.id) + 1 : null;
  const bestScore = Number(best.score || 0);
  const plateau = ranked.filter((row) => {
    const scoreGap = Math.abs(Number(row.score || 0) - bestScore);
    const returnGap = Math.abs(Number(row.totalReturnPct || 0) - Number(best.totalReturnPct || 0));
    return scoreGap <= 5 && returnGap <= 2 && row.status !== "FAIL" && row.status !== "ERROR";
  });
  const failCount = successful.filter((row) => ["FAIL", "ERROR", "NO_TRADES"].includes(row.status)).length;
  const baselineScoreGap = baseline ? bestScore - Number(baseline.score || 0) : 0;
  const baselineReturnGap = baseline ? Number(best.totalReturnPct || 0) - Number(baseline.totalReturnPct || 0) : 0;
  let status = "UNKNOWN";
  let summary = "Sensitivity needs more rows before classification.";
  if (successful.length >= 3) {
    if (baseline && baselineRank && baselineRank <= 2 && plateau.some((row) => row.id === baseline.id) && plateau.length >= 3) {
      status = "STABLE_PLATEAU";
      summary = "The current value sits inside a stable-looking plateau of nearby successful values.";
    } else if (baseline && (baselineScoreGap > 10 || baselineReturnGap > 3)) {
      status = "REVIEW_BETTER_VALUE";
      summary = "A tested value materially outperformed the current value. Review manually before changing anything.";
    } else if (failCount >= Math.ceil(successful.length / 2)) {
      status = "UNSTABLE";
      summary = "Many tested values failed, so this parameter region looks unstable.";
    } else if (plateau.length <= 1) {
      status = "SENSITIVE";
      summary = "Performance appears concentrated around a narrow value rather than a broad plateau.";
    } else {
      status = "WATCH";
      summary = "Some nearby values behave similarly, but the current value is not clearly centered in the best plateau.";
    }
  }
  return {
    status,
    bestValue: best.testedValue,
    bestStatus: best.status,
    bestScore: best.score,
    baselineValue: baseline?.testedValue,
    baselineRank,
    rowCount: successful.length,
    plateauValues: plateau.map((row) => row.testedValue),
    failCount,
    summary,
  };
}

async function runParamSensitivityLab() {
  if (sensitivityRunActive) return;
  const button = document.querySelector("#sensitivity-run");
  const addAllButton = document.querySelector("#sensitivity-add-all");
  const progress = document.querySelector("#sensitivity-progress");
  const { key, value: baselineValue } = selectedSensitivityParam();
  const resultsHost = document.querySelector("#sensitivity-results");
  if (!key || !Number.isFinite(baselineValue)) {
    if (resultsHost) resultsHost.innerHTML = `<p class="pane-status">Choose a numeric parameter with a current value first.</p>`;
    return;
  }
  const parsedValues = parseSensitivityValues();
  if (!parsedValues.length) {
    if (resultsHost) resultsHost.innerHTML = `<p class="pane-status">Enter at least one numeric value.</p>`;
    return;
  }
  const hasBaseline = parsedValues.some((item) => Number(item) === Number(baselineValue));
  const values = hasBaseline ? parsedValues : [baselineValue, ...parsedValues];
  sensitivityRunActive = true;
  lastSensitivityResults = [];
  if (button) button.disabled = true;
  if (addAllButton) addAllButton.disabled = true;
  if (progress) {
    progress.hidden = false;
    progress.textContent = `Running 0/${values.length} sensitivity rows...`;
  }
  renderSensitivityResults();
  for (let index = 0; index < values.length; index += 1) {
    const testedValue = values[index];
    if (progress) progress.textContent = `Running ${index + 1}/${values.length}: ${key}=${testedValue}`;
    const params = structuredCloneSafe(strategyBuilderParams);
    params[key] = testedValue;
    try {
      const payload = await apiPost(
        "/api/backtest/run-custom",
        labBacktestRequest(params, `sensitivity:${key}=${testedValue}`)
      );
      lastSensitivityResults.push(sensitivityRowFromPayload(payload, key, testedValue, baselineValue, !hasBaseline && index === 0));
    } catch (error) {
      lastSensitivityResults.push(sensitivityErrorRow(key, testedValue, baselineValue, error));
    }
    renderSensitivityResults();
  }
  sensitivityRunActive = false;
  if (button) button.disabled = false;
  if (addAllButton) addAllButton.disabled = !lastSensitivityResults.some((row) => row.payload);
  if (progress) progress.textContent = `Sensitivity complete: ${lastSensitivityResults.length} rows.`;
}

function sensitivityDeltaCell(row, baseline, key, suffix = "", invert = false) {
  if (!baseline || row.error) return `<td class="muted">-</td>`;
  if (row.id === baseline.id) return `<td class="muted">base</td>`;
  const delta = Number(row[key] || 0) - Number(baseline[key] || 0);
  const positive = invert ? delta <= 0 : delta >= 0;
  return `<td class="${positive ? "positive" : "negative"}">${formatSigned(delta)}${suffix}</td>`;
}

function renderSensitivityResults() {
  const host = document.querySelector("#sensitivity-results");
  if (!host) return;
  if (!lastSensitivityResults.length) {
    host.innerHTML = `<p class="pane-status">No sensitivity run yet.</p>`;
    return;
  }
  const baseline = sensitivityBaselineRow();
  const summary = buildSensitivitySummary();
  const summaryTone = summary.status === "STABLE_PLATEAU" ? "positive" : summary.status === "REVIEW_BETTER_VALUE" || summary.status === "SENSITIVE" || summary.status === "UNSTABLE" ? "negative" : "neutral";
  const rows = lastSensitivityResults.map((row) => `
    <tr>
      <td>${escapeHtml(row.paramName || "-")}</td>
      <td>${escapeHtml(String(row.testedValue ?? "-"))}${row.baseline ? ` <span class="status-badge badge-raw">BASE</span>` : ""}${row.baselineAutoAdded ? ` <span class="muted">auto</span>` : ""}</td>
      <td>${statusBadge(row.status || "-")}</td>
      <td>${row.trades ?? "-"}</td>
      <td>${formatNumber(row.tradesPerMonth, 2)}</td>
      <td>${formatNumber(row.profitFactor, 4)}</td>
      <td class="${Number(row.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${row.totalReturnPct === undefined ? "-" : `${formatSigned(row.totalReturnPct)}%`}</td>
      <td>${row.maxDrawdownPct === undefined ? "-" : `${formatNumber(row.maxDrawdownPct, 4)}%`}</td>
      <td>${row.winRate === undefined ? "-" : `${formatNumber(row.winRate, 2)}%`}</td>
      <td>${row.expectancyPctPerTrade === undefined ? "-" : `${formatSigned(row.expectancyPctPerTrade)}%`}</td>
      <td>${formatNumber(row.score, 2)}</td>
      ${sensitivityDeltaCell(row, baseline, "totalReturnPct", "%")}
      ${sensitivityDeltaCell(row, baseline, "profitFactor")}
      ${sensitivityDeltaCell(row, baseline, "maxDrawdownPct", "%", true)}
      ${sensitivityDeltaCell(row, baseline, "trades")}
      ${sensitivityDeltaCell(row, baseline, "score")}
      <td>${row.candlesUsed ?? "-"}</td>
      <td>${escapeHtml((row.warnings || []).join("; ") || "-")}</td>
      <td>${row.payload ? `<button class="small-action-button" type="button" data-sensitivity-save="${escapeHtml(row.id)}">Save</button>` : "-"}</td>
    </tr>
  `).join("");
  host.innerHTML = `
    <div class="status-card compact-card">
      <h3 class="modal-section-title">Sensitivity Summary <span class="${summaryTone}">${escapeHtml(summary.status || "UNKNOWN")}</span></h3>
      <p class="modal-note">${escapeHtml(summary.summary || "")}</p>
      <div class="metric-grid diagnostics-grid">
        <div class="metric"><span>Best value</span><strong>${summary.bestValue ?? "-"}</strong></div>
        <div class="metric"><span>Best score</span><strong>${formatNumber(summary.bestScore, 2)}</strong></div>
        <div class="metric"><span>Current/base value</span><strong>${summary.baselineValue ?? "-"}</strong></div>
        <div class="metric"><span>Base rank</span><strong>${summary.baselineRank ? `${summary.baselineRank}/${summary.rowCount}` : "-"}</strong></div>
        <div class="metric"><span>Plateau values</span><strong>${escapeHtml((summary.plateauValues || []).join(", ") || "-")}</strong></div>
        <div class="metric"><span>Failed rows</span><strong>${summary.failCount ?? 0}</strong></div>
      </div>
      <p class="modal-note">Summary is browser-session research only. It does not change candidate config or paper state.</p>
    </div>
    <div class="comparison-table-wrap">
      <table class="trade-table manual-sensitivity-grid">
        <thead>
          <tr>
            <th>Param</th><th>Value</th><th>Status</th><th>Trades</th><th>T/mo</th><th>PF</th><th>Return</th><th>DD</th><th>Win</th><th>Expect</th><th>Score</th>
            <th>Return Delta</th><th>PF Delta</th><th>DD Delta</th><th>Trades Delta</th><th>Score Delta</th><th>Candles</th><th>Warnings/reasons</th><th></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    ${baseline ? "" : `<p class="modal-note">No successful baseline row is available for deltas.</p>`}
  `;
}

function sensitivityComparisonLabel(row) {
  const payload = row.payload || {};
  const context = payload.runContext || {};
  return `${payload.strategy || "-"} ${payload.symbol || "-"} ${payload.timeframe || "-"} ${row.paramName}=${row.testedValue} ${payload.period || context.period || ""}`.trim();
}

function saveSensitivityRowToComparison(row) {
  if (!row?.payload) return;
  manualBacktestComparisons.push(manualComparisonRowFromPayload(row.payload, {
    label: sensitivityComparisonLabel(row),
  }));
  saveManualBacktestComparisons();
  renderManualBacktestComparisons();
}

function onSensitivityResultClick(event) {
  const rowId = event.target?.dataset?.sensitivitySave;
  if (!rowId) return;
  const row = lastSensitivityResults.find((item) => item.id === rowId);
  saveSensitivityRowToComparison(row);
}

function addAllSensitivityRowsToComparison() {
  lastSensitivityResults.filter((row) => row.payload).forEach(saveSensitivityRowToComparison);
}

async function runBacktest(pane, presetId) {
  // Backtest trades, markers, overlays, metrics, and diagnostics are produced
  // by /api/backtest. The UI renders the payload without duplicating strategy
  // or metric formulas.
  pane.backtestButton.disabled = true;
  pane.backtestButton.setAttribute('aria-busy', 'true');
  const resultsEl = document.querySelector("#modal-results") || backtestContent;
  const requestId = pane.requestId;
  const runButton = document.querySelector('#modal-run-backtest');
  if (runButton?.disabled) return;
  if (runButton) runButton.disabled = true;
  resultsEl.innerHTML = `<p class="pane-status">Running backtest for ${pane.symbolSelect.value}...</p>`;

  try {
    const settings = backtestSettings(presetId);
    const preset = (config.chart_signal_strategies || []).find(item => item.id === presetId);
    if (!preset) throw new Error('Choose an available chart tactic.');
    const params = {...preset.params};
    if (preset.strategy === 'RelativeStrengthV2' && !preset.custom) {
      for (const [id,key] of [['modal-rs-lookback','rsLookback'],['modal-rs-threshold','rsThreshold'],['modal-rsi-min','rsiMin'],['modal-rsi-max','rsiMax'],['modal-atr-multiplier','atrMultiplier'],['modal-cooldown-bars','cooldownBars']]) {
        const input = document.getElementById(id);
        if (!input || !input.checkValidity()) throw new Error('Check the RelativeStrengthV2 parameter values.');
        params[key] = Number(input.value) / (key === 'rsThreshold' ? 100 : 1);
      }
      if (params.rsiMin > params.rsiMax) throw new Error('RSI minimum must not exceed its maximum.');
      params.regimeMode = document.getElementById('modal-regime-mode').value;
    }
    const limit = settings.limit === 'auto' ? Math.min(5000, Math.max(300, pane.candles.length)) : Number(settings.limit);
    const payload = preset.custom
      ? await window.ChartCustomTactics.backtest(window.ChartCustomTactics.get(preset.id), pane)
      : await postBacktestWhenAvailable({
      source: pane.sourceSelect.value,
      symbol: pane.symbolSelect.value,
      timeframe: pane.timeframeSelect.value,
      executionTimeframe: defaultExecutionTimeframe(pane.timeframeSelect.value),
      period: periodForChartCandles(pane.timeframeSelect.value, limit),
      strategy: preset.strategy, params, paramsSource: preset.label,
      limit, feePct: Number(settings.fee_pct), slippagePct: Number(settings.slippage_pct),
      allowShorts: settings.allowShorts === 'true', includeFullTrades: true,
      saveHistory: !preset.demo, mode: preset.demo ? 'guest-demo' : 'manual',
    }, () => !pane.disposed && pane.requestId === requestId && resultsEl.isConnected && !backtestModal.hidden,
    () => { resultsEl.textContent = 'Waiting for the previous backtest to finish...'; });

    if (pane.disposed || pane.requestId !== requestId) {
      resultsEl.innerHTML = '<p>The chart changed during the backtest. Reopen Backtest for the current chart.</p>';
      return;
    }
    pane.backtestMarkers = markersFromBacktestPayload(payload);
    renderBacktestOverlays(pane, payload);
    pane.backtestDiagnostics = payload.diagnostics?.overlay_rendering || payload.overlayDiagnostics || {};
    updateChartMarkers(pane);
    renderDataDiagnostics(pane);
    resultsEl.innerHTML = renderBacktestResults(payload);
  } catch (error) {
    resultsEl.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
  } finally {
    if (runButton?.isConnected) runButton.disabled = false;
    pane.backtestButton.disabled = false;
    pane.backtestButton.removeAttribute('aria-busy');
  }
}

async function runBacktestDiagnosis(button) {
  const target = button.closest(".zero-trade-panel")?.querySelector(".zero-trade-diagnostics");
  if (target) target.innerHTML = `<p class="pane-status">Running backend diagnosis...</p>`;
  button.disabled = true;
  try {
    const payload = await apiGet(`/api/backtest/diagnose?${button.dataset.diagnoseBacktest || ""}`);
    if (target) target.innerHTML = renderTradeGenerationDiagnostics(payload.tradeGenerationDiagnostics || payload);
  } catch (error) {
    if (target) target.innerHTML = `<p class="pane-status">Diagnosis failed: ${escapeHtml(error.message)}</p>`;
  } finally {
    button.disabled = false;
  }
}

function renderBacktestOverlays(pane, payload) {
  const overlays=payload.overlays||[];
  const signature=JSON.stringify([pane.requestId,overlays.map(({data,markers,segments,...shape})=>shape)]);
  const price=pane.chart.priceScale('right').getVisibleRange(),logical=currentVisibleLogicalRange(pane.chart);
  if(pane.backtestOverlaySignature===signature&&pane.backtestOverlaySeries.length===overlays.length){
    overlays.forEach((overlay,index)=>pane.backtestOverlaySeries[index].setData(indicatorSeriesData(pane,overlay.data)));
  }else{
    clearBacktestOverlaySeries(pane);
    overlays.forEach((overlay) => {
    const series = addSeries(pane.chart, overlay.type || "line", seriesOptions(overlay));
    series.setData(indicatorSeriesData(pane, overlay.data));
    pane.backtestOverlaySeries.push(series);
    });
    pane.backtestOverlaySignature=signature;
  }
  if(validPriceRange(price))restorePriceRange(pane.chart.priceScale('right'),price);
  if(logical)restoreVisibleLogicalRange(pane.chart,logical);
  pane.drawingTools?.refreshVisibility();
  updateChartMarkers(pane);
}

function markersFromBacktestPayload(payload, options = {}) {
  const trades = normalizedTrades(payload);
  const markers = [];
  const prefix = options.prefix === undefined ? "BT " : options.prefix;
  trades.forEach((trade) => {
    const entryTime = normalizeMarkerTime(trade.entry_time ?? trade.entryTime);
    const exitTime = normalizeMarkerTime(trade.exit_time ?? trade.exitTime);
    const side = String(trade.side || "LONG").toUpperCase();
    const isShort = side === "SHORT";
    const exitReason = String(trade.exit_reason ?? trade.exitReason ?? "strategy exit");
    if (entryTime !== null) {
      markers.push({
        time: entryTime,
        position: isShort ? "aboveBar" : "belowBar",
        color: isShort ? "#ff5c7a" : "#12b886",
        shape: isShort ? "arrowDown" : "arrowUp",
        text: `${prefix}${isShort ? "SHORT" : "BUY"}`,
        reason: "Backtest entry returned by the backend strategy engine.",
        trade,
        strategyName: options.strategyName,
        strategyParams: options.strategyParams,
      });
    }
    if (exitTime !== null && (options.includeEndOfDataExit !== false || !/end of data/i.test(exitReason))) {
      markers.push({
        time: exitTime,
        position: isShort ? "belowBar" : "aboveBar",
        color: isShort ? "#12b886" : "#ff5c7a",
        shape: isShort ? "arrowUp" : "arrowDown",
        text: `${prefix}${isShort ? "COVER" : "EXIT"}`,
        reason: `Backtest exit: ${exitReason}.`,
        trade,
        strategyName: options.strategyName,
        strategyParams: options.strategyParams,
      });
    }
  });
  for (const trade of trades) for (const fill of trade.partialExits || []) {
    const time=normalizeMarkerTime(fill.time);
    if (time!==null) markers.push({time,position:String(trade.side||'long').toLowerCase()==='short'?'belowBar':'aboveBar',
      color:'#69d7bb',shape:'circle',text:prefix+'25% @ '+fill.targetR+'R',reason:'Research partial profit target; modeled costs applied.',
      trade,strategyName:options.strategyName,strategyParams:options.strategyParams});
  }
  return markers.sort((a,b)=>a.time-b.time);
}

function normalizedTrades(payload) {
  if (Array.isArray(payload.trades)) return payload.trades;
  if (Array.isArray(payload.trade_list)) return payload.trade_list;
  if (Array.isArray(payload.tradeList)) {
    return payload.tradeList.map((trade) => ({
      ...trade,
      entry_time: trade.entryTime,
      exit_time: trade.exitTime,
      entry_price: trade.entryPrice,
      exit_price: trade.exitPrice,
      return_pct: trade.returnPct,
      bars_held: trade.barsHeld,
      exit_reason: trade.exitReason,
    }));
  }
  return [];
}

function normalizeMarkerTime(value) {
  const number = Number(value);
  if (Number.isFinite(number)) {
    return number > 1_000_000_000_000 ? Math.floor(number / 1000) : Math.floor(number);
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.floor(parsed / 1000);
}

async function testPresets(pane) {
  const resultsEl = document.querySelector("#modal-results") || backtestContent;
  resultsEl.innerHTML = `<p class="pane-status">Testing all presets for ${pane.symbolSelect.value}...</p>`;
  const rows = [];

  for (const preset of config.strategy_presets || []) {
    const settings = backtestSettings(preset.id);
    const params = new URLSearchParams({
      source: pane.sourceSelect.value,
      symbol: pane.symbolSelect.value,
      timeframe: pane.timeframeSelect.value,
      period: "60d",
      ...settings,
    });
    try {
      rows.push(await apiGet(`/api/backtest?${params}`));
    } catch (error) {
      rows.push({ preset: preset.label || preset.id, total_return_pct: 0, number_of_trades: 0, win_rate: 0, max_drawdown: 0, profit_factor: 0, average_bars_held: 0, error: error.message });
    }
  }

  resultsEl.innerHTML = renderPresetComparison(rows);
}

async function optimizeStrategy(pane, presetId) {
  const resultsEl = document.querySelector("#modal-results") || backtestContent;
  resultsEl.innerHTML = `<p class="pane-status">Running staged optimization for ${pane.symbolSelect.value}...</p>`;
  const settings = backtestSettings(presetId);
  const params = new URLSearchParams({
    source: pane.sourceSelect.value,
    symbol: pane.symbolSelect.value,
    timeframe: pane.timeframeSelect.value,
    period: "365d",
    preset: settings.preset,
    limit: settings.limit || "9000",
    max_combos: "1000",
  });
  try {
    const response = await fetch(`/api/optimize?${params}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Optimization failed");
    resultsEl.innerHTML = renderOptimizationSummary(payload);
  } catch (error) {
    resultsEl.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
  }
}

function openBacktestModal(html, title = "Backtest", className = "", options = {}) {
  if (backtestTitle) backtestTitle.textContent = title;
  backtestContent.innerHTML = html;
  backtestModal.classList.toggle("signal-modal", className === "signal-modal");
  if (backtestReplayButton) {
    const replayRow = options.replayRow || null;
    backtestReplayButton.hidden = !replayRow;
    if (replayRow) {
      backtestReplayButton.dataset.researchReplay = encodeURIComponent(JSON.stringify(normalizeResearchReplayRow(replayRow)));
    } else {
      delete backtestReplayButton.dataset.researchReplay;
    }
  }
  backtestModal.hidden = false;
}

async function openBacktestHistory() {
  if (backtestTitle) backtestTitle.textContent = "Backtest History";
  backtestModal.classList.remove("signal-modal");
  backtestModal.hidden = false;
  backtestContent.innerHTML = `<p class="pane-status">Loading backtest history...</p>`;
  try {
    const payload = await apiGet("/api/backtest-history?limit=150");
    backtestContent.innerHTML = renderBacktestHistory(payload);
  } catch (error) {
    backtestContent.innerHTML = `
      <p class="pane-status">Backend history could not load: ${escapeHtml(error.message)}</p>
      <p class="modal-note">History is stored by the Flask backend after successful /api/backtest runs.</p>
    `;
  }
}

function renderBacktestHistory(payload) {
  const runs = payload.runs || [];
  const runRows = runs.map((run) => `
    <tr>
      <td>${escapeHtml(new Date(run.createdAt).toLocaleString())}</td>
      <td title="${escapeHtml(JSON.stringify(run.params || {}))}">${escapeHtml(run.strategy)}</td>
      <td>${escapeHtml(run.source || "Unknown")} · ${escapeHtml(run.symbol)} ${escapeHtml(run.timeframe)}</td>
      <td title="${escapeHtml(run.firstCandleTime ? formatDateTime(run.firstCandleTime) + ' to ' + formatDateTime(run.lastCandleTime) : 'Legacy run: actual candle coverage was not saved')}">${escapeHtml(run.period || "-")}${run.candlesLoaded ? ' / ' + run.candlesLoaded + ' bars' : ''}</td>
      <td>${escapeHtml(run.executionTimeframe || "Not saved")}</td>
      <td>${run.params?.feePct == null ? '?' : formatNumber(run.params.feePct, 3)} / ${run.params?.slippagePct == null ? '?' : formatNumber(run.params.slippagePct, 3)}%</td>
      <td class="${run.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(run.totalReturnPct)}%</td>
      <td title="${run.includesEndOfData ? 'Includes a forced End of data exit; sidebar excludes it' : 'Legacy runs may include End of data exits'}">${run.trades}${run.closedTrades != null ? ' / ' + run.closedTrades : ''}</td>
      <td>${formatNumber(run.winRate, 1)}%</td>
      <td>${formatNumber(run.profitFactor, 2)}</td>
      <td>${formatNumber(run.maxDrawdown, 2)}%</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Saved Backtests (${payload.totalRuns || runs.length})</h3>
    <p class="modal-note">Overlapping runs are not independent returns. Legacy runs can lack execution/coverage metadata. Chart previews exclude open trades and are not saved automatically.</p>
    <table class="trade-table">
      <thead><tr><th>Time</th><th>Strategy</th><th>Source / Market</th><th>Window</th><th>Exit TF</th><th>Fee / Slip</th><th>Account return</th><th>Total / Closed</th><th>Win</th><th>PF</th><th>DD</th></tr></thead>
      <tbody>${runRows || `<tr><td colspan="11">No saved backtests.</td></tr>`}</tbody>
    </table>
  `;
}

function openBottomPanelModal() {
  const html = bottomPanelContent?.innerHTML?.trim();
  if (!html) return;
  openBacktestModal(`<div class="signal-modal-content">${html}</div>`, "Indicators and Signal Details", "signal-modal");
}

function openIndicatorInfo(indicatorPane) {
  const legend = indicatorPane.legend || {};
  const signal = indicatorPane.signal || {};
  const lines = legend.lines || [];
  const zones = legend.zones || [];
  const signals = legend.signals || [];
  openBacktestModal(`
    <div class="indicator-info-modal">
      <div class="signal-detail-header compact">
        <div>
          <h3>${escapeHtml(indicatorPane.title || "Indicator")}</h3>
          <p>${escapeHtml(legend.summary || "Backend-calculated indicator. The UI renders returned values only.")}</p>
        </div>
        <div class="signal-badge ${signal.action === "SHORT" ? "sell" : signal.action === "LONG" ? "buy" : "neutral"}">${escapeHtml(signal.action || "INFO")}</div>
      </div>
      <div class="indicator-info-grid">
        <section>
          <h3 class="modal-section-title">Color / Line Legend</h3>
          <table class="trade-table compact-table">
            <tbody>${lines.map((line) => `
              <tr><td><span class="color-dot" style="background:${escapeHtml(line.color || "#9ca8b7")}"></span>${escapeHtml(line.name)}</td><td>${escapeHtml(line.meaning)}</td></tr>
            `).join("") || `<tr><td colspan="2">No legend returned.</td></tr>`}</tbody>
          </table>
        </section>
        <section>
          <h3 class="modal-section-title">Value Zones</h3>
          <table class="trade-table compact-table">
            <tbody>${zones.map((zone) => `
              <tr><td>${escapeHtml(zone.zone)}</td><td>${escapeHtml(zone.range ?? zone.value ?? "-")}</td><td>${escapeHtml(zone.meaning)}</td></tr>
            `).join("") || `<tr><td colspan="3">No zones returned.</td></tr>`}</tbody>
          </table>
        </section>
        <section>
          <h3 class="modal-section-title">Signals</h3>
          <table class="trade-table compact-table">
            <tbody>${signals.map((item) => `
              <tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.meaning)}</td></tr>
            `).join("") || `<tr><td colspan="2">No signal notes returned.</td></tr>`}</tbody>
          </table>
        </section>
        <section>
          <h3 class="modal-section-title">Current Values</h3>
          <table class="trade-table compact-table">
            <tbody>${Object.entries(signal.values || {}).map(([key, value]) => `
              <tr><td>${escapeHtml(key)}</td><td>${escapeHtml(value)}</td></tr>
            `).join("") || `<tr><td colspan="2">No current values returned.</td></tr>`}</tbody>
          </table>
        </section>
      </div>
    </div>
  `, "Indicator Details", "signal-modal");
}

function openSignalDetails(pane) {
  if (pane.strategyPayload && pane.presetSelect.value !== 'none') {
    openBacktestModal('<p class="modal-note">Chart preview, not a saved backtest. History lists completed saved runs only.</p>' + renderBacktestResults(pane.strategyPayload), (pane.strategySummary?.strategy || pane.presetSelect.value) + ' · Preview');
    return;
  }
  const payload = pane.lastSignalPayload;
  if (!payload) { openBacktestModal('<p class="modal-note">Select a tactic and wait for its chart preview to finish.</p>', 'Tactic details'); return; }
  if (bottomPanelContent && !document.querySelector("#charts-page")?.hidden) {
    bottomPanelContent.innerHTML = renderSignalDetails(pane, payload);
  }
  openBacktestModal(renderSignalDetails(pane, payload), "Signal Details", "signal-modal");
}

function updateChartsPanels(pane, payload) {
  if (pane.index !== 0) return;
  if (activeSignalsList) {
    const direction = payload.signalDirection || (Number(payload.score) < -25 ? "SHORT" : Number(payload.score) > 25 ? "LONG" : "NEUTRAL");
    activeSignalsList.innerHTML = `
      <div class="sidebar-signal">
        <strong>${escapeHtml(pane.symbolSelect.value)} ${escapeHtml(pane.timeframeSelect.value)}</strong>
        <span class="${payload.tone || "neutral"}">${escapeHtml(direction)} ${escapeHtml(payload.label)} ${escapeHtml(String(payload.score))}</span>
      </div>
    `;
    refreshSidebarPaperStatus();
  }
  if (bottomPanelContent) {
    bottomPanelContent.innerHTML = renderSignalDetails(pane, payload);
  }
  renderWatchlist();
}

function renderSignalDetails(pane, payload) {
  const warnings = payload.warnings || [];
  const direction = payload.signalDirection || (Number(payload.score) < -25 ? "SHORT" : Number(payload.score) > 25 ? "LONG" : "NEUTRAL");
  return `
    <div class="signal-detail-header">
      <div>
        <h3>${escapeHtml(pane.symbolSelect.value)} ${escapeHtml(pane.timeframeSelect.value)}</h3>
        <p>Technical-analysis hint only. This is not financial advice and no trade is placed.</p>
      </div>
      <div class="signal-badge ${payload.tone || "neutral"}">${escapeHtml(direction)} ${escapeHtml(String(payload.score))}</div>
    </div>
    ${warnings.length ? `<ul class="backtest-warnings">${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
    <section>
      <h3 class="modal-section-title">Score Components - All Timeframes</h3>
      ${renderTimeframeSignalMatrix(payload)}
    </section>
  `;
}

async function refreshHeaderSignalStrip() {
  updateTacticVisibility();
  const active = panes.find(pane=>pane.node.classList.contains('active-chart')) || panes[0];
  if (!window.ChartAccounts?.canUseTactics() || !active?.presetSelect.value || active.presetSelect.value==='none' || active.presetSelect.value==='__new_tactic') return;
  return window.ChartEntryReadiness.refresh();
}

function updateTacticVisibility() {
  const signedIn=!!window.ChartAccounts?.canUseTactics();
  for (const pane of panes) {
    pane.node.classList.toggle('no-tactic',!signedIn || !pane.presetSelect.value || pane.presetSelect.value==='none' || pane.presetSelect.value==='__new_tactic');
    pane.node.querySelector('.tactic-menu-name').textContent=pane.presetSelect.selectedOptions[0]?.textContent || 'No tactic';
    if(pane.node.querySelector('.tactic-menu').open)renderTacticDescription(pane);
  }
  const active=panes.find(pane=>pane.node.classList.contains('active-chart')) || panes[0];
  headerSignalStrip.hidden=!signedIn || !active || active.node.classList.contains('no-tactic');
  if (headerSignalStrip.hidden) headerSignalStrip.replaceChildren();
}

let tacticDescriptionRequest;
let tacticPublicDescription;
const tacticDescriptionExports=new Map();
async function renderTacticDescription(pane) {
  const host=pane.node.querySelector('.tactic-description');if(!host)return;
  const selection=pane.presetSelect.value,choice=config.chart_signal_strategies.find(row=>row.id===selection),name=choice?.strategy;
  host.textContent='Loading tactic details...';
  try {
    let publicDetails;
    if(!window.ChartAccounts?.canManageTactics()){tacticPublicDescription ||= apiGet('/api/tactic-source/RelativeStrengthV2').catch(error=>{tacticPublicDescription=null;throw error;});const source=await tacticPublicDescription;publicDetails={description:source.description,entryDescription:source.entryDescription,exitDescription:source.exitDescription,optimizerGrid:{notes:source.notes||[]},warnings:source.riskLevel?['Risk classification: '+source.riskLevel]:[]};}
    else if(!backtestStrategyMetadata){tacticDescriptionRequest ||= apiGet('/api/backtest/strategy-metadata').finally(()=>{tacticDescriptionRequest=null;});backtestStrategyMetadata=await tacticDescriptionRequest;}
    if(pane.presetSelect.value!==selection)return;
    let details=publicDetails||backtestStrategyMetadata?.strategies?.find(row=>row.name===name);
    if(!publicDetails&&['RelativeStrengthV2','RelativeStrengthFreshV3','SimpleAtrTrendV2','PullbackReclaimV2','EmaBounceV2','BreakoutRetestV2'].includes(name)){
      if(!tacticDescriptionExports.has(name))tacticDescriptionExports.set(name,apiGet('/api/tactic-source/'+name).catch(error=>{tacticDescriptionExports.delete(name);throw error;}));
      try{const exported=await tacticDescriptionExports.get(name);details={...details,entryDescription:exported.entryDescription,exitDescription:exported.exitDescription};}catch{}
      if(pane.presetSelect.value!==selection)return;
    }
    const paragraphs=[details?.entryDescription||details?.description,details?.exitDescription,choice?.source,...(details?.optimizerGrid?.notes||[]),...(details?.warnings||[])].filter(Boolean);
    host.innerHTML=`<h3>${escapeHtml(choice?.label||pane.presetSelect.selectedOptions[0]?.textContent||'Tactic')}</h3>${[...new Set(paragraphs)].map(text=>`<p>${escapeHtml(text)}</p>`).join('')}${details?.indicatorGroups?.length?`<p><strong>Inputs:</strong> ${details.indicatorGroups.map(group=>escapeHtml(group.label||group.id)).join(', ')}</p>`:''}<p>Timeframe bias is technical context, not a calibrated probability of profit. Research tactics have not been promoted as proven strategies.</p>`;
    const panel=host.closest('.tactic-panel'),rect=host.closest('.tactic-menu').getBoundingClientRect();panel.style.left=Math.max(8,Math.min(rect.left,innerWidth-panel.offsetWidth-8))+'px';panel.style.top=Math.max(8,Math.min(rect.bottom+5,innerHeight-panel.offsetHeight-8))+'px';
  }catch{host.textContent=(choice?.source||'Tactic details are temporarily unavailable.')+' Historical results do not guarantee future performance.';}
}

function renderTimeframeSignalMatrix(payload) {
  const matrix = payload.timeframeMatrix || [];
  if (!matrix.length) return `<p class="pane-status">No timeframe matrix returned.</p>`;
  const componentNames = Array.from(new Set(matrix.flatMap((item) => (item.components || []).map((component) => component.name))));
  const header = matrix.map((item) => `
    <th class="${item.selected ? "selected-timeframe" : ""}">
      ${escapeHtml(item.timeframe)}
      <br><span class="${item.tone || "neutral"}">${escapeHtml(item.label || "-")}</span>
    </th>
  `).join("");
  const directionRow = `
    <tr>
      <td>Signal</td>
      ${matrix.map((item) => `<td class="${item.selected ? "selected-timeframe" : ""}">${item.error ? "ERR" : escapeHtml(item.signalDirection || "NEUTRAL")}</td>`).join("")}
    </tr>
  `;
  const longRow = `
    <tr>
      <td>LONG signal %</td>
      ${matrix.map((item) => `<td class="${item.selected ? "selected-timeframe" : ""}">${item.error ? "ERR" : `${item.longSignalPct ?? item.buySuggestionPct ?? 0}%`}</td>`).join("")}
    </tr>
  `;
  const shortRow = `
    <tr>
      <td>SHORT signal %</td>
      ${matrix.map((item) => `<td class="${item.selected ? "selected-timeframe" : ""}">${item.error ? "ERR" : `${item.shortSignalPct ?? 0}%`}</td>`).join("")}
    </tr>
  `;
  const scoreRow = `
    <tr>
      <td>Total score</td>
      ${matrix.map((item) => `<td class="${item.selected ? "selected-timeframe" : ""} ${Number(item.score) >= 0 ? "positive" : "negative"}">${item.score ?? "-"}</td>`).join("")}
    </tr>
  `;
  const rows = componentNames.map((name) => `
    <tr>
      <td>${escapeHtml(name)}</td>
      ${matrix.map((item) => {
        const component = (item.components || []).find((entry) => entry.name === name);
        const value = component ? formatSigned(component.score) : "-";
        return `<td class="${item.selected ? "selected-timeframe" : ""} ${Number(component?.score || 0) >= 0 ? "positive" : "negative"}">${value}</td>`;
      }).join("")}
    </tr>
  `).join("");
  return `
    <p class="modal-note">Backend signal score by timeframe. LONG/SHORT percentages are technical hints only, not financial advice.</p>
    <table class="trade-table timeframe-score-table">
      <thead><tr><th>Metric</th>${header}</tr></thead>
      <tbody>${directionRow}${longRow}${shortRow}${scoreRow}${rows}</tbody>
    </table>
  `;
}

function closeBacktestModal() {
  backtestModal.hidden = true;
}

function renderCustomBacktestResult(payload) {
  const result = payload.result || {};
  const diagnostics = payload.diagnostics || {};
  const params = payload.paramsUsed || {};
  const runContext = payload.runContext || {};
  const comparison = payload.activeCandidateComparison || {};
  const comparability = payload.comparability || {};
  const warnings = [...(result.warnings || []), ...(payload.warnings || [])]
    .filter(Boolean)
    .filter((item, index, list) => list.indexOf(item) === index);
  const reasons = result.reasons || [];
  const trades = payload.trades || [];
  const metrics = [
    ["Status", result.status || "-"],
    ["Trades", result.trades ?? 0],
    ["Trades/month", formatNumber(result.tradesPerMonth, 2)],
    ["PF", formatNumber(result.profitFactor, 4)],
    ["Return", `${formatSigned(result.totalReturnPct)}%`],
    ["Max DD", `${formatNumber(result.maxDrawdownPct, 4)}%`],
    ["Win rate", `${formatNumber(result.winRate, 2)}%`],
    ["Avg bars held", formatNumber(result.avgBarsHeld, 2)],
    ["Expectancy/trade", `${formatSigned(result.expectancyPctPerTrade)}%`],
    ["Score", formatNumber(result.score, 2)],
  ];
  const context = [
    ["Strategy", payload.strategy],
    ["Symbol", payload.symbol],
    ["Timeframe", payload.timeframe],
    ["Execution TF", payload.executionTimeframe || diagnostics.executionTimeframe || diagnostics.execution_timeframe || payload.timeframe],
    ["Period", payload.period],
    ["Read-only", payload.readOnly ? "yes" : "no"],
    ["Paper enabled", String(Boolean(payload.paperEnabled))],
    ["Real trading", String(Boolean(payload.realTradingEnabled))],
    ["Candles", diagnostics.candlesLoaded],
  ];
  const contextMetrics = [
    ["Period", runContext.period],
    ["Requested limit", runContext.requestedLimit],
    ["Effective limit", runContext.effectiveLimit],
    ["Candles used", runContext.candlesUsed],
    ["Expected candles", runContext.expectedCandles],
    ["First candle", runContext.firstCandleTime],
    ["Last candle", runContext.lastCandleTime],
    ["Source", runContext.source],
    ["Execution TF", runContext.executionTimeframe || payload.executionTimeframe || diagnostics.executionTimeframe || "-"],
    ["Fill model", runContext.fillModel],
    ["Maker fee", runContext.makerFeePct],
    ["Taker fee", runContext.takerFeePct],
    ["Slippage bps", runContext.slippageBps],
    ["Params source", runContext.paramsSource],
  ];
  const diffRows = (comparison.diffs || []).slice(0, 12).map((diff) => `
    <tr>
      <td>${escapeHtml(diff.param || "-")}</td>
      <td>${escapeHtml(JSON.stringify(diff.active ?? null))}</td>
      <td>${escapeHtml(JSON.stringify(diff.run ?? null))}</td>
    </tr>
  `).join("");
  const tradeRows = trades.slice(0, 20).map((trade) => `
    <tr>
      <td>${formatDateTime(trade.entry_time || trade.entryTime)}</td>
      <td>${formatDateTime(trade.exit_time || trade.exitTime)}</td>
      <td>${formatPrice(trade.entry_price || trade.entryPrice)}</td>
      <td>${formatPrice(trade.exit_price || trade.exitPrice)}</td>
      <td class="${Number(trade.return_pct ?? trade.returnPct ?? 0) >= 0 ? "positive" : "negative"}">${formatSigned(trade.return_pct ?? trade.returnPct)}%</td>
      <td>${escapeHtml(trade.exit_reason || trade.exitReason || "-")}</td>
    </tr>
  `).join("");
  return `
    <div class="status-card">
      <div class="status-card-header">
        <div>
          <h2>Manual Backtest Result</h2>
          <p>${escapeHtml(payload.strategy || "-")} ${escapeHtml(payload.symbol || "-")} ${escapeHtml(payload.timeframe || "-")} using editable params.</p>
        </div>
        ${statusBadge(result.status || "NOT_CHECKED")}
      </div>
      <div class="metric-grid">
        ${metrics.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${displayValue(value)}</strong></div>`).join("")}
      </div>
      <h3 class="modal-section-title">Context</h3>
      <div class="metric-grid diagnostics-grid">
        ${context.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${displayValue(value)}</strong></div>`).join("")}
      </div>
      <h3 class="modal-section-title">Run Context</h3>
      <div class="metric-grid diagnostics-grid">
        ${contextMetrics.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${displayValue(value)}</strong></div>`).join("")}
      </div>
      <h3 class="modal-section-title">Active Candidate Comparison</h3>
      <p class="modal-note">${escapeHtml(comparison.summary || "No active candidate comparison returned.")}</p>
      <div class="metric-grid diagnostics-grid">
        <div class="metric"><span>Comparability</span><strong>${escapeHtml(comparability.status || "-")}</strong></div>
        <div class="metric"><span>Candle coverage</span><strong>${comparability.candleCoverageRatio === undefined || comparability.candleCoverageRatio === null ? "-" : `${formatNumber(comparability.candleCoverageRatio * 100, 1)}%`}</strong></div>
        <div class="metric"><span>Matches active params</span><strong>${comparison.matchesActiveCandidate ? "yes" : "no"}</strong></div>
        <div class="metric"><span>Same strategy/market</span><strong>${comparison.sameStrategySymbolTimeframe ? "yes" : "no"}</strong></div>
        <div class="metric"><span>Param diffs</span><strong>${comparison.diffCount ?? 0}</strong></div>
      </div>
      <p class="modal-note"><strong>${escapeHtml(comparability.status || "UNKNOWN")}</strong> ${escapeHtml(comparability.summary || "")}</p>
      ${(comparability.reasons || []).length ? `<ul class="backtest-warnings">${comparability.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>` : ""}
      ${(comparison.diffs || []).length ? `
        <table class="trade-table compact-table">
          <thead><tr><th>Param</th><th>Active</th><th>Run</th></tr></thead>
          <tbody>${diffRows}</tbody>
        </table>
      ` : ""}
      ${reasons.length ? `<h3 class="modal-section-title">Reasons</h3><ul class="backtest-warnings">${reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>` : ""}
      ${warnings.length ? `<h3 class="modal-section-title">Warnings</h3><ul class="backtest-warnings">${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
      <h3 class="modal-section-title">Params Used</h3>
      <pre class="params-preview">${escapeHtml(JSON.stringify(params, null, 2))}</pre>
      <h3 class="modal-section-title">Recent Trades</h3>
      <table class="trade-table">
        <thead><tr><th>Entry</th><th>Exit</th><th>Entry Price</th><th>Exit Price</th><th>Return</th><th>Reason</th></tr></thead>
        <tbody>${tradeRows || `<tr><td colspan="6">No closed trades returned for this manual run.</td></tr>`}</tbody>
      </table>
    </div>
  `;
}

function loadManualBacktestComparisons() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MANUAL_BACKTEST_COMPARISON_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveManualBacktestComparisons() {
  localStorage.setItem(MANUAL_BACKTEST_COMPARISON_KEY, JSON.stringify(manualBacktestComparisons));
}

function manualComparisonDefaultLabel(payload) {
  const context = payload.runContext || {};
  const comparison = payload.activeCandidateComparison || {};
  const diffs = comparison.diffs || [];
  const preset = context.paramsSource || "custom";
  const diffText = preset === "custom" && diffs.length
    ? ` ${diffs.slice(0, 2).map((diff) => `${diff.param}=${diff.run}`).join(" ")}`
    : "";
  return `${payload.strategy || "-"} ${payload.symbol || "-"} ${payload.timeframe || "-"} ${preset}${diffText} ${payload.period || context.period || ""}`.trim();
}

function compactParamDiffs(diffs) {
  if (!Array.isArray(diffs) || !diffs.length) return "-";
  const shown = diffs.slice(0, 4).map((diff) => `${diff.param}: ${JSON.stringify(diff.active)} -> ${JSON.stringify(diff.run)}`);
  return `${shown.join("; ")}${diffs.length > shown.length ? ` +${diffs.length - shown.length} more` : ""}`;
}

function manualComparisonRowFromPayload(payload, overrides = {}) {
  const result = payload.result || {};
  const context = payload.runContext || {};
  const comparison = payload.activeCandidateComparison || {};
  return {
    id: `manual-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    label: overrides.label || manualComparisonDefaultLabel(payload),
    savedAt: new Date().toISOString(),
    strategy: payload.strategy,
    symbol: payload.symbol,
    timeframe: payload.timeframe,
    period: payload.period || context.period,
    paramsSource: context.paramsSource || "custom",
    trades: result.trades,
    tradesPerMonth: result.tradesPerMonth,
    profitFactor: result.profitFactor,
    totalReturnPct: result.totalReturnPct,
    maxDrawdownPct: result.maxDrawdownPct,
    winRate: result.winRate,
    expectancyPctPerTrade: result.expectancyPctPerTrade,
    score: result.score,
    status: result.status,
    candlesUsed: context.candlesUsed,
    firstCandleTime: context.firstCandleTime,
    lastCandleTime: context.lastCandleTime,
    matchesActiveCandidate: Boolean(comparison.matchesActiveCandidate),
    comparabilityStatus: (payload.comparability || {}).status,
    keyParamDiffs: compactParamDiffs(comparison.diffs),
    paramsUsed: payload.paramsUsed || {},
    runContext: context,
    activeCandidateComparison: comparison,
    ...overrides,
  };
}

function addCurrentManualBacktestComparison() {
  if (!lastManualBacktestPayload) return;
  manualBacktestComparisons.push(manualComparisonRowFromPayload(lastManualBacktestPayload));
  saveManualBacktestComparisons();
  renderManualBacktestComparisons();
}

function clearManualBacktestComparisons() {
  manualBacktestComparisons = [];
  saveManualBacktestComparisons();
  renderManualBacktestComparisons();
}

function exportManualBacktestComparisons() {
  const blob = new Blob([JSON.stringify({
    exportedAt: new Date().toISOString(),
    rows: manualBacktestComparisons,
  }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `manual-backtest-comparisons-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function manualComparisonBaseline() {
  return manualBacktestComparisons.find((row) => row.baseline) || manualBacktestComparisons[0] || null;
}

function deltaCell(row, baseline, key, suffix = "", invert = false) {
  if (!baseline || row.id === baseline.id) return `<td class="muted">baseline</td>`;
  const delta = Number(row[key] || 0) - Number(baseline[key] || 0);
  const positive = invert ? delta <= 0 : delta >= 0;
  return `<td class="${positive ? "positive" : "negative"}">${formatSigned(delta)}${suffix}</td>`;
}

function renderManualBacktestComparisons() {
  const host = document.querySelector("#manual-comparison-table");
  if (!host) return;
  if (!manualBacktestComparisons.length) {
    host.innerHTML = `<p class="pane-status">No manual backtests saved for comparison yet.</p>`;
    return;
  }
  const baseline = manualComparisonBaseline();
  const rows = manualBacktestComparisons.map((row) => `
    <tr>
      <td><input class="comparison-label-input" data-comparison-label="${escapeHtml(row.id)}" value="${escapeHtml(row.label || "")}"></td>
      <td><button class="small-action-button" type="button" data-comparison-baseline="${escapeHtml(row.id)}">${row.id === baseline?.id ? "Baseline" : "Set baseline"}</button></td>
      <td>${escapeHtml(row.strategy || "-")}</td>
      <td>${escapeHtml(row.symbol || "-")}</td>
      <td>${escapeHtml(row.timeframe || "-")}</td>
      <td>${escapeHtml(row.period || "-")}</td>
      <td>${escapeHtml(row.paramsSource || "-")}</td>
      <td>${row.trades ?? "-"}</td>
      <td>${formatNumber(row.tradesPerMonth, 2)}</td>
      <td>${formatNumber(row.profitFactor, 4)}</td>
      <td class="${Number(row.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
      <td>${formatNumber(row.maxDrawdownPct, 4)}%</td>
      <td>${formatNumber(row.winRate, 2)}%</td>
      <td>${formatSigned(row.expectancyPctPerTrade)}%</td>
      <td>${formatNumber(row.score, 2)}</td>
      <td>${statusBadge(row.status || "-")}</td>
      <td>${row.candlesUsed ?? "-"}</td>
      <td>${escapeHtml(row.firstCandleTime || "-")}</td>
      <td>${escapeHtml(row.lastCandleTime || "-")}</td>
      <td>${row.matchesActiveCandidate ? "yes" : "no"}</td>
      <td>${escapeHtml(row.comparabilityStatus || "-")}</td>
      <td>${escapeHtml(row.keyParamDiffs || "-")}</td>
      ${deltaCell(row, baseline, "totalReturnPct", "%")}
      ${deltaCell(row, baseline, "profitFactor")}
      ${deltaCell(row, baseline, "maxDrawdownPct", "%", true)}
      ${deltaCell(row, baseline, "trades")}
      ${deltaCell(row, baseline, "score")}
      <td><button class="small-action-button" type="button" data-comparison-remove="${escapeHtml(row.id)}">Remove</button></td>
    </tr>
  `).join("");
  host.innerHTML = `
    <div class="comparison-table-wrap">
      <table class="trade-table manual-comparison-grid">
        <thead>
          <tr>
            <th>Label</th><th>Baseline</th><th>Strategy</th><th>Symbol</th><th>TF</th><th>Period</th><th>Params</th>
            <th>Trades</th><th>T/mo</th><th>PF</th><th>Return</th><th>DD</th><th>Win</th><th>Expect</th><th>Score</th><th>Status</th>
            <th>Candles</th><th>First</th><th>Last</th><th>Active match</th><th>Comparable</th><th>Param diffs</th>
            <th>Return Delta</th><th>PF Delta</th><th>DD Delta</th><th>Trades Delta</th><th>Score Delta</th><th></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function onManualComparisonClick(event) {
  const baselineId = event.target?.dataset?.comparisonBaseline;
  const removeId = event.target?.dataset?.comparisonRemove;
  if (baselineId) {
    manualBacktestComparisons = manualBacktestComparisons.map((row) => ({ ...row, baseline: row.id === baselineId }));
    saveManualBacktestComparisons();
    renderManualBacktestComparisons();
  }
  if (removeId) {
    manualBacktestComparisons = manualBacktestComparisons.filter((row) => row.id !== removeId);
    if (manualBacktestComparisons.length && !manualBacktestComparisons.some((row) => row.baseline)) {
      manualBacktestComparisons[0].baseline = true;
    }
    saveManualBacktestComparisons();
    renderManualBacktestComparisons();
  }
}

function onManualComparisonChange(event) {
  const labelId = event.target?.dataset?.comparisonLabel;
  if (!labelId) return;
  manualBacktestComparisons = manualBacktestComparisons.map((row) => row.id === labelId ? { ...row, label: event.target.value } : row);
  saveManualBacktestComparisons();
}

function renderBacktestResults(payload) {
  const diagnostics = normalizedBacktestDiagnostics(payload);
  const coverage = diagnostics.historicalCoverage || diagnostics.historical_coverage || {};
  const overlayDiagnostics = diagnostics.overlay_rendering || payload.overlayDiagnostics || {};
  const warningsList = [
    ...(diagnostics.warnings || []),
    ...coverageWarnings(payload, diagnostics, coverage)
  ];
  const metrics = [
    ["Total return", `${formatSigned(payload.total_return_pct)}%`],
    ["Trades", payload.number_of_trades],
    ["Win rate", `${payload.win_rate}%`],
    ["Average win", `${payload.average_win}%`],
    ["Average loss", `${payload.average_loss}%`],
    ["Max drawdown", `${payload.max_drawdown}%`],
    ["Profit factor", payload.profit_factor],
    ["Avg bars held", payload.average_bars_held],
    ["Period", payload.period],
  ];
  const diagnosticMetrics = [
    ["Preset", diagnostics.preset],
    ["Strategy", diagnostics.strategy],
    ["Source", diagnostics.source],
    ["Symbol", diagnostics.symbol],
    ["First candle", formatBacktestTime(diagnostics.firstCandleTime || diagnostics.first_candle_time || diagnostics.first_candle_date)],
    ["Last candle", formatBacktestTime(diagnostics.lastCandleTime || diagnostics.last_candle_time || diagnostics.last_candle_date)],
    ["Candles loaded", diagnostics.candlesLoaded],
    ["Timeframe", diagnostics.timeframe],
    ["Execution TF", diagnostics.executionTimeframe || diagnostics.execution_timeframe || payload.executionTimeframe || diagnostics.timeframe],
    ["Actual days", diagnostics.actualDays],
    ["Reliability", diagnostics.backtest_reliability],
    ["Warmup skipped", diagnostics.warmup_candles_skipped],
    ["Warmup %", `${diagnostics.warmup_pct ?? 0}%`],
    ["Average ATR %", diagnostics.average_atr_pct],
    ["Average volume", formatCompact(diagnostics.average_volume)],
    ["Trades/day", diagnostics.trades_per_day],
    ["Fee/side", `${formatNumber(diagnostics.feePct ?? diagnostics.fee_pct_per_side ?? payload.fee_pct ?? 0, 4)}%`],
    ["Slippage/side", `${formatNumber(diagnostics.slippagePct ?? diagnostics.slippage_pct_per_side ?? payload.slippage_pct ?? 0, 4)}%`],
    ["Raw score", diagnostics.raw_latest_score],
    ["Smoothed score", diagnostics.smoothed_latest_score],
  ];
  const coverageMetrics = [
    ["Requested period", coverage.requested_period || diagnostics.period || payload.period],
    ["Requested limit", coverage.requested_limit],
    ["Required candles", coverage.period_required_candles],
    ["Effective limit", coverage.effective_limit],
    ["Provider cap", coverage.provider_max_candles],
    ["Returned candles", coverage.returned_candles ?? diagnostics.actual_returned_candles ?? diagnostics.candlesLoaded],
    ["Coverage days", coverage.approximate_days_returned !== undefined ? `~${coverage.approximate_days_returned}d` : undefined],
    ["First candle", formatBacktestTime(coverage.first_candle_time || diagnostics.firstCandleTime)],
    ["Last candle", formatBacktestTime(coverage.last_candle_time || diagnostics.lastCandleTime)],
    ["Full period", coverage.full_period_covered === undefined ? "-" : (coverage.full_period_covered ? "yes" : "no")],
  ];
  const overlayMetrics = [
    ["Chart candles", overlayDiagnostics.chartCandlesCount],
    ["Backtest candles", overlayDiagnostics.backtestCandlesCount ?? diagnostics.candlesLoaded],
    ["First chart candle", formatBacktestTime(overlayDiagnostics.firstChartCandleTime)],
    ["Last chart candle", formatBacktestTime(overlayDiagnostics.lastChartCandleTime)],
    ["First backtest candle", formatBacktestTime(diagnostics.firstCandleTime)],
    ["Last backtest candle", formatBacktestTime(diagnostics.lastCandleTime)],
    ["First overlay", formatBacktestTime(overlayDiagnostics.firstOverlayTime)],
    ["Last overlay", formatBacktestTime(overlayDiagnostics.lastOverlayTime)],
    ["Dropped bars", overlayDiagnostics.droppedBarsReason],
  ];
  const skipped = diagnostics.skipped_trade_reasons || {};
  const skippedRows = Object.entries(skipped).sort((a, b) => b[1] - a[1]).map(([reason, count]) => `
    <tr><td>${formatReason(reason)}</td><td>${count}</td></tr>
  `).join("");
  const warnings = Array.from(new Set(warningsList.filter(Boolean))).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const trades = normalizedTrades(payload);
  const zeroTradePanel = trades.length === 0 ? renderZeroTradePanel(payload) : "";
  const resultParams = payload.params || payload.paramsUsed || diagnostics.params || {};
  const resultParamEntries = Object.entries(resultParams).filter(([key]) => key !== undefined && key !== null);
  const resultParamChips = resultParamEntries.length
    ? resultParamEntries.map(([key, value]) => `<span class="param-chip">${escapeHtml(key)}=${escapeHtml(formatParamChipValue(value))}</span>`).join("")
    : `<span class="pane-status">No params returned with this result.</span>`;
  const rows = trades.map((trade) => `
    <tr>
      <td>${formatDateTime(trade.entry_time)}</td>
      <td>${formatDateTime(trade.exit_time)}</td>
      <td>${formatPrice(trade.entry_price)}</td>
      <td>${formatPrice(trade.exit_price)}</td>
      <td class="${trade.return_pct >= 0 ? "positive" : "negative"}">${formatSigned(trade.return_pct)}%</td>
      <td>${trade.bars_held}</td>
      <td>${escapeHtml(trade.entry_reason ?? trade.entryReason ?? '-')}</td>
      <td>${escapeHtml(trade.exit_reason ?? trade.exitReason ?? '-')}</td>
    </tr>
  `).join("");

  return `
    <div class="metric-grid">
      ${metrics.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${value}</strong></div>`).join("")}
    </div>
    <h3 class="modal-section-title">Params Used</h3>
    <div class="param-chip-cell backtest-result-param-chips">${resultParamChips}</div>
    <h3 class="modal-section-title">Diagnostics</h3>
    <div class="metric-grid diagnostics-grid">
      ${diagnosticMetrics.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${displayValue(value)}</strong></div>`).join("")}
    </div>
    <h3 class="modal-section-title">History Coverage</h3>
    <div class="metric-grid diagnostics-grid">
      ${coverageMetrics.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${displayValue(value)}</strong></div>`).join("")}
    </div>
    <h3 class="modal-section-title">Data Diagnostics</h3>
    <div class="metric-grid diagnostics-grid">
      ${overlayMetrics.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${displayValue(value)}</strong></div>`).join("")}
    </div>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
    <h3 class="modal-section-title">Skipped Entry Reasons</h3>
    <table class="trade-table skipped-table">
      <tbody>${skippedRows || `<tr><td>No skipped score>=70 candles.</td><td>0</td></tr>`}</tbody>
    </table>
    ${zeroTradePanel}
    <h3 class="modal-section-title">Trades</h3>
    <table class="trade-table">
      <thead>
        <tr>
          <th>Entry</th>
          <th>Exit</th>
          <th>Entry Price</th>
          <th>Exit Price</th>
          <th>Return</th>
          <th>Bars</th>
          <th>Entry reason</th><th>Exit reason</th>
        </tr>
      </thead>
      <tbody>${rows || `<tr><td colspan="7">No trades for this period.</td></tr>`}</tbody>
    </table>
  `;
}

function renderZeroTradePanel(payload) {
  const diagnostics = normalizedBacktestDiagnostics(payload);
  const tradeDiag = payload.tradeGenerationDiagnostics;
  const params = new URLSearchParams({
    source: payload.source || diagnostics.source || "bybit",
    symbol: payload.symbol || diagnostics.symbol || "BTCUSDT",
    timeframe: payload.timeframe || diagnostics.timeframe || "1h",
    period: payload.period || diagnostics.period || "365d",
    preset: payload.preset_id || diagnostics.preset || payload.preset || "conservative_trend",
    limit: diagnostics.requestedLimitRaw || diagnostics.requestedLimit || "auto",
    fee_pct: payload.fee_pct ?? diagnostics.feePct ?? "0",
    slippage_pct: payload.slippage_pct ?? diagnostics.slippagePct ?? "0",
    allowShorts: diagnostics.allowShorts || "false",
    debug: "true",
  });
  return `
    <section class="zero-trade-panel">
      <h3 class="modal-section-title">Why no trades?</h3>
      <p class="modal-note">Backend-owned trade-generation diagnostics. Strategy formulas are not calculated in the browser.</p>
      ${tradeDiag ? renderTradeGenerationDiagnostics(tradeDiag) : `<table class="diagnostics-table"><thead><tr><th>Entry blocker</th><th>Bars</th></tr></thead><tbody>${Object.entries(payload.diagnostics?.blockerCounts || {}).filter(([,count])=>count>0).sort((a,b)=>b[1]-a[1]).map(([reason,count])=>`<tr><td>${escapeHtml(formatReason(reason))}</td><td>${Number(count)}</td></tr>`).join('') || '<tr><td colspan="2">No eligible entries in this period.</td></tr>'}</tbody></table>`}
      ${payload.guestDemo ? '' : `<button type="button" class="small-action-button" data-diagnose-backtest="${escapeHtml(params.toString())}">Diagnose Backtest</button>`}
      <div class="zero-trade-diagnostics"></div>
    </section>
  `;
}

function renderTradeGenerationDiagnostics(payload) {
  const summary = payload.summary || {};
  const diagnostics = payload.diagnostics || {};
  const counters = payload.reasonCounters || {};
  const strategy = payload.strategy || {};
  const counterRows = Object.entries(counters)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map(([reason, count]) => `<tr><td>${escapeHtml(formatReason(reason))}</td><td>${count}</td></tr>`)
    .join("");
  const actions = (payload.suggestedActions || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  return `
    <div class="metric-grid diagnostics-grid">
      <div class="metric"><span>Likely reason</span><strong>${escapeHtml(summary.likelyReason || "-")}</strong></div>
      <div class="metric"><span>Confidence</span><strong>${escapeHtml(summary.confidence || "LOW")}</strong></div>
      <div class="metric"><span>Candles</span><strong>${displayValue(diagnostics.candlesLoaded)}</strong></div>
      <div class="metric"><span>Usable candles</span><strong>${displayValue(diagnostics.usableCandlesAfterWarmup)}</strong></div>
      <div class="metric"><span>Strategy</span><strong>${escapeHtml(strategy.name || "-")}</strong></div>
      <div class="metric"><span>Primary blocker</span><strong>${escapeHtml(diagnostics.primaryBlocker || "-")}</strong></div>
    </div>
    <table class="trade-table skipped-table">
      <thead><tr><th>Reason counter</th><th>Count</th></tr></thead>
      <tbody>${counterRows || `<tr><td>No counters returned.</td><td>0</td></tr>`}</tbody>
    </table>
    ${actions ? `<h3 class="modal-section-title">Suggested Actions</h3><ul class="backtest-warnings">${actions}</ul>` : ""}
  `;
}

function renderPresetComparison(results) {
  if (!results.length) return "<p>No preset results returned.</p>";
  const rows = results.map((item) => `
    <tr>
      <td>${escapeHtml(item.preset)}</td>
      <td class="${item.total_return_pct >= 0 ? "positive" : "negative"}">${formatSigned(item.total_return_pct)}%</td>
      <td>${item.number_of_trades}</td>
      <td>${item.win_rate}%</td>
      <td>${item.max_drawdown}%</td>
      <td>${item.profit_factor}</td>
      <td>${item.average_bars_held}</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Preset Comparison</h3>
    <table class="trade-table">
      <thead>
        <tr>
          <th>Preset</th>
          <th>Return</th>
          <th>Trades</th>
          <th>Win Rate</th>
          <th>Max DD</th>
          <th>Profit Factor</th>
          <th>Avg Bars</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function renderOptimizationSummary(payload) {
  const topRows = (payload.top5 || []).map((row) => `
    <tr>
      <td>${escapeHtml(JSON.stringify(row.params))}</td>
      <td>${row.score}</td>
      <td>${row.train?.trades ?? "-"}</td>
      <td>${formatSigned(row.test?.totalReturn ?? 0)}%</td>
      <td>${row.test?.profitFactor ?? "-"}</td>
      <td>${row.test?.maxDrawdown ?? "-"}%</td>
      <td>${row.tradeAudit?.ok ? "ok" : "check"}</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Optimization Summary</h3>
    <div class="metric-grid">
      <div><span>Candles</span><strong>${payload.candlesUsed ?? "-"}</strong></div>
      <div><span>Stage 1</span><strong>${payload.combinationsTested?.stage1 ?? "-"}</strong></div>
      <div><span>Stage 2</span><strong>${payload.combinationsTested?.stage2 ?? "-"}</strong></div>
      <div><span>Valid</span><strong>${payload.validCandidates ?? 0}</strong></div>
    </div>
    <p class="modal-note">${escapeHtml(payload.robustnessAssessment || "Research output only; not financial advice.")}</p>
    <table class="trade-table">
      <thead><tr><th>Params</th><th>Score</th><th>Train Trades</th><th>Test Return</th><th>Test PF</th><th>Test DD</th><th>Audit</th></tr></thead>
      <tbody>${topRows}</tbody>
    </table>
  `;
}

function normalizedBacktestDiagnostics(payload) {
  const diagnostics = { ...(payload.diagnostics || {}) };
  const coverage = diagnostics.historicalCoverage || diagnostics.historical_coverage || payload.historicalCoverage || payload.historical_coverage || {};
  const candlesLoaded = diagnostics.candlesLoaded
    ?? diagnostics.number_of_candles_loaded
    ?? payload.candlesLoaded
    ?? coverage.returned_candles
    ?? diagnostics.actual_returned_candles;
  const firstCandleTime = diagnostics.firstCandleTime
    ?? diagnostics.first_candle_time
    ?? payload.firstCandleTime
    ?? coverage.first_candle_time;
  const lastCandleTime = diagnostics.lastCandleTime
    ?? diagnostics.last_candle_time
    ?? payload.lastCandleTime
    ?? coverage.last_candle_time;
  const actualDays = diagnostics.actualDays
    ?? diagnostics.actual_days_returned
    ?? payload.actualDays
    ?? coverage.approximate_days_returned;
  return {
    ...diagnostics,
    source: diagnostics.source || payload.source || "N/A",
    symbol: diagnostics.symbol || payload.symbol || "N/A",
    timeframe: diagnostics.timeframe || diagnostics.interval || payload.timeframe || "N/A",
    period: diagnostics.period || payload.period || "N/A",
    candlesLoaded,
    number_of_candles_loaded: candlesLoaded,
    firstCandleTime,
    lastCandleTime,
    actualDays,
    feePct: diagnostics.feePct ?? diagnostics.fee_pct_per_side ?? payload.fee_pct ?? 0,
    slippagePct: diagnostics.slippagePct ?? diagnostics.slippage_pct_per_side ?? payload.slippage_pct ?? 0,
    preset: diagnostics.preset || payload.preset || payload.preset_id || "N/A",
    strategy: diagnostics.strategy || payload.strategy || payload.preset || "N/A",
    historicalCoverage: coverage,
    historical_coverage: coverage
  };
}

function coverageWarnings(payload, diagnostics, coverage) {
  const warnings = [];
  const selectedDays = parsePeriodDays(diagnostics.period || payload.period);
  const actualDays = Number(diagnostics.actualDays ?? coverage.approximate_days_returned);
  if (selectedDays && Number.isFinite(actualDays) && actualDays > 0) {
    if (actualDays > selectedDays * 1.25 || actualDays < selectedDays * 0.75) {
      warnings.push(`Selected period is ${diagnostics.period || payload.period}, but returned history spans about ${actualDays} days.`);
    }
  }
  if (coverage.period_capped) warnings.push("Selected history was capped by the provider/cache candle limit.");
  (coverage.warnings || []).forEach((warning) => warnings.push(warning));
  return warnings;
}

function parsePeriodDays(period) {
  const text = String(period || "").trim().toLowerCase();
  if (!text || text === "max" || text === "all") return null;
  const number = Number.parseFloat(text);
  if (!Number.isFinite(number)) return null;
  if (text.endsWith("w")) return number * 7;
  if (text.endsWith("mo")) return number * 30;
  if (text.endsWith("m")) return number * 30;
  if (text.endsWith("y")) return number * 365;
  return number;
}

function displayValue(value) {
  if (value === undefined || value === null || value === "") return "N/A";
  if (Number.isNaN(value)) return "N/A";
  return escapeHtml(value);
}

function renderAnalysisPage() {
  if (!analysisInitialized) {
    setupAnalysisControls();
    analysisInitialized = true;
  }
  loadResearchRuns();
}

function renderLearningPage() {
  if (!learningInitialized) {
    setupLearningControls();
    learningInitialized = true;
  }
  loadLearningConfig();
  loadLearningAuditSummary();
  loadLearningAudit();
  loadLearningDecisions();
  loadLearningReports();
}

function renderOpsPage() {
  if (!opsInitialized) {
    setupOpsControls();
    opsInitialized = true;
  }
  loadSystemHealth(true);
  loadMarketCacheStatus();
  loadResearchDataReadiness();
}

function setupOpsControls() {
  document.querySelector("#ops-refresh-full")?.addEventListener("click", () => loadSystemHealth(false));
  document.querySelector("#ops-refresh-quick")?.addEventListener("click", () => loadSystemHealth(true));
  document.querySelector("#cache-validate-symbols")?.addEventListener("click", validateBybitSymbols);
  document.querySelector("#cache-refresh-status")?.addEventListener("click", loadMarketCacheStatus);
  document.querySelector("#cache-prefetch-selected")?.addEventListener("click", prefetchMarketCache);
  document.querySelector("#readiness-check")?.addEventListener("click", loadResearchDataReadiness);
}

async function loadSystemHealth(quick = true) {
  const status = document.querySelector("#ops-status");
  const summary = document.querySelector("#ops-summary");
  const body = document.querySelector("#ops-checks-body");
  const details = document.querySelector("#ops-details");
  if (!status || !summary || !body || !details) return;
  status.textContent = quick ? "Running quick backend health check..." : "Running full backend health check...";
  summary.innerHTML = "";
  body.innerHTML = `<tr><td colspan="4">Loading diagnostics...</td></tr>`;
  details.innerHTML = "";
  try {
    const payload = await apiGet(quick ? "/api/system/health/quick" : "/api/system/health");
    renderSystemHealth(payload, quick);
  } catch (error) {
    status.textContent = `System health check failed: ${error.message}`;
    body.innerHTML = `<tr><td colspan="4">Health check failed: ${escapeHtml(error.message)}</td></tr>`;
  }
}

function renderSystemHealth(payload, quick) {
  const status = document.querySelector("#ops-status");
  const summary = document.querySelector("#ops-summary");
  const body = document.querySelector("#ops-checks-body");
  const details = document.querySelector("#ops-details");
  if (!status || !summary || !body || !details) return;
  const counts = payload.summary || {};
  status.textContent = `${quick ? "Quick" : "Full"} health check ${payload.ok ? "passed" : "needs attention"} at ${formatLearningTime(payload.generatedAt)}.`;
  summary.innerHTML = `
    <div class="metric"><span>Overall</span><strong class="${payload.ok ? "positive" : "negative"}">${payload.ok ? "OK" : "Attention"}</strong></div>
    <div class="metric"><span>PASS</span><strong class="positive">${counts.pass || 0}</strong></div>
    <div class="metric"><span>WARN</span><strong class="neutral">${counts.warn || 0}</strong></div>
    <div class="metric"><span>FAIL</span><strong class="negative">${counts.fail || 0}</strong></div>
  `;
  const checks = payload.checks || [];
  body.innerHTML = checks.map((check) => `
    <tr>
      <td class="${healthTone(check.status)}">${escapeHtml(check.status || "-")}</td>
      <td>${escapeHtml(check.label || check.id || "-")}</td>
      <td>${escapeHtml(check.message || "")}</td>
      <td><code>${escapeHtml(compactJson(check.details || {}))}</code></td>
    </tr>
  `).join("") || `<tr><td colspan="4">No checks returned.</td></tr>`;
  details.innerHTML = renderOpsDetails(checks);
}

function cacheParams() {
  return {
    symbols: document.querySelector("#cache-symbols")?.value || "BTCUSDT,ETHUSDT,SOLUSDT",
    timeframes: document.querySelector("#cache-timeframes")?.value || "15m,1h,4h",
    period: document.querySelector("#cache-period")?.value || "max",
    limit: document.querySelector("#cache-limit")?.value || "50000",
  };
}

function readinessParams() {
  return {
    symbols: document.querySelector("#readiness-symbols")?.value || "BTCUSDT,ETHUSDT,SOLUSDT",
    timeframes: document.querySelector("#readiness-timeframes")?.value || "15m,1h,4h",
    period: document.querySelector("#readiness-period")?.value || "365d",
    limit: document.querySelector("#readiness-limit")?.value || "auto",
  };
}

async function validateBybitSymbols() {
  const host = document.querySelector("#cache-symbol-validation");
  const status = document.querySelector("#cache-status");
  const params = cacheParams();
  if (status) status.textContent = "Validating Bybit symbols...";
  try {
    const payload = await apiGet(`/api/market/bybit/symbols?${new URLSearchParams({ symbols: params.symbols })}`);
    if (host) host.innerHTML = renderBybitValidation(payload);
    if (status) status.textContent = `Validation complete. Invalid: ${(payload.invalidSymbols || []).length}.`;
  } catch (error) {
    if (status) status.textContent = `Symbol validation failed: ${error.message}`;
  }
}

async function loadMarketCacheStatus() {
  const status = document.querySelector("#cache-status");
  const summary = document.querySelector("#cache-summary");
  const body = document.querySelector("#cache-rows-body");
  const params = cacheParams();
  if (!summary || !body) return;
  if (status) status.textContent = "Loading market cache status...";
  try {
    const payload = await apiGet(`/api/market/cache/status?${new URLSearchParams({ source: "bybit", symbols: params.symbols, timeframes: params.timeframes })}`);
    renderMarketCacheStatus(payload);
    if (status) status.textContent = "Market cache status loaded.";
  } catch (error) {
    if (status) status.textContent = `Cache status failed: ${error.message}`;
    body.innerHTML = `<tr><td colspan="8">${escapeHtml(error.message)}</td></tr>`;
  }
}

async function prefetchMarketCache() {
  const status = document.querySelector("#cache-status");
  const params = cacheParams();
  if (status) status.textContent = "Prefetching selected history. This can take a while...";
  try {
    const payload = await apiPost("/api/market/cache/prefetch", {
      source: "bybit",
      symbols: csvStringValues(params.symbols),
      timeframes: csvStringValues(params.timeframes),
      period: params.period,
      limit: Number(params.limit || 50000),
      force: false,
    });
    renderPrefetchResult(payload);
    await loadMarketCacheStatus();
    if (status) status.textContent = `Prefetch complete. OK: ${payload.summary?.ok || 0}, errors: ${payload.summary?.errors || 0}.`;
  } catch (error) {
    if (status) status.textContent = `Prefetch failed: ${error.message}`;
  }
}

function csvStringValues(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function renderBybitValidation(payload) {
  const aliases = payload.suggestedAliases || {};
  return `
    <h3 class="modal-section-title">Bybit Symbol Validation</h3>
    <div class="metric-grid">
      <div class="metric"><span>Configured</span><strong>${(payload.configuredSymbols || []).length}</strong></div>
      <div class="metric"><span>Valid</span><strong class="positive">${(payload.validSymbols || []).length}</strong></div>
      <div class="metric"><span>Invalid</span><strong class="${(payload.invalidSymbols || []).length ? "negative" : "positive"}">${(payload.invalidSymbols || []).length}</strong></div>
      <div class="metric"><span>Aliases</span><strong>${Object.keys(aliases).length}</strong></div>
    </div>
    <table class="trade-table">
      <tbody>
        <tr><th>Invalid</th><td>${escapeHtml((payload.invalidSymbols || []).join(", ") || "-")}</td></tr>
        <tr><th>Aliases</th><td>${escapeHtml(Object.entries(aliases).map(([from, to]) => `${from} -> ${to}`).join(", ") || "-")}</td></tr>
      </tbody>
    </table>
    ${(payload.warnings || []).length ? `<ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

function renderMarketCacheStatus(payload) {
  const summary = document.querySelector("#cache-summary");
  const body = document.querySelector("#cache-rows-body");
  if (!summary || !body) return;
  const item = payload.summary || {};
  summary.innerHTML = `
    <div class="metric"><span>Symbols</span><strong>${item.symbols || 0}</strong></div>
    <div class="metric"><span>Timeframes</span><strong>${item.timeframes || 0}</strong></div>
    <div class="metric"><span>Cached candles</span><strong>${formatCompact(item.totalCachedCandles || 0)}</strong></div>
    <div class="metric"><span>Missing</span><strong>${item.missingPairs || 0}</strong></div>
    <div class="metric"><span>Partial</span><strong>${item.partialPairs || 0}</strong></div>
    <div class="metric"><span>Stale</span><strong>${item.stalePairs || 0}</strong></div>
  `;
  body.innerHTML = (payload.rows || []).map((row) => `
    <tr>
      <td>${escapeHtml(row.symbol || "-")}</td>
      <td>${escapeHtml(row.timeframe || "-")}</td>
      <td class="${row.status === "OK" ? "positive" : row.status === "MISSING" ? "negative" : "neutral"}">${escapeHtml(row.status || "-")}</td>
      <td>${row.cachedCandles || 0}</td>
      <td>${formatNumber(row.approximateDays)}</td>
      <td>${formatDateTime(row.firstCandleTime)}</td>
      <td>${formatDateTime(row.lastCandleTime)}</td>
      <td>${escapeHtml((row.warnings || []).join("; "))}</td>
    </tr>
  `).join("") || `<tr><td colspan="8">No cache rows returned.</td></tr>`;
}

async function loadResearchDataReadiness() {
  const status = document.querySelector("#readiness-status");
  const summary = document.querySelector("#readiness-summary");
  const body = document.querySelector("#readiness-rows-body");
  const params = readinessParams();
  if (!summary || !body) return;
  if (status) status.textContent = "Checking research data readiness...";
  try {
    const payload = await apiGet(`/api/research/data-readiness?${new URLSearchParams({ source: "bybit", ...params })}`);
    renderResearchDataReadiness(payload);
    if (status) status.textContent = "Research data readiness loaded.";
  } catch (error) {
    if (status) status.textContent = `Readiness check failed: ${error.message}`;
    body.innerHTML = `<tr><td colspan="10">${escapeHtml(error.message)}</td></tr>`;
  }
}

function renderResearchDataReadiness(payload) {
  const summary = document.querySelector("#readiness-summary");
  const body = document.querySelector("#readiness-rows-body");
  if (!summary || !body) return;
  const item = payload.summary || {};
  summary.innerHTML = `
    <div class="metric"><span>Ready</span><strong class="positive">${item.readyPairs || 0}</strong></div>
    <div class="metric"><span>Partial</span><strong class="neutral">${item.partialPairs || 0}</strong></div>
    <div class="metric"><span>Missing</span><strong class="${item.missingPairs ? "negative" : "positive"}">${item.missingPairs || 0}</strong></div>
    <div class="metric"><span>Stale</span><strong class="neutral">${item.stalePairs || 0}</strong></div>
    <div class="metric"><span>Capped</span><strong class="neutral">${item.cappedPairs || 0}</strong></div>
    <div class="metric"><span>Errors</span><strong class="${item.errorPairs ? "negative" : "positive"}">${item.errorPairs || 0}</strong></div>
  `;
  body.innerHTML = (payload.rows || []).map((row) => `
    <tr>
      <td>${escapeHtml(row.symbol || "-")}</td>
      <td>${escapeHtml(row.timeframe || "-")}</td>
      <td class="${readinessTone(row.status)}">${escapeHtml(row.status || "-")}</td>
      <td>${row.cachedCandles || 0}</td>
      <td>${row.requiredCandles ?? "N/A"}</td>
      <td>${formatNumber(row.approximateDays || 0)}</td>
      <td>${formatDateTime(row.firstCandleTime)}</td>
      <td>${formatDateTime(row.lastCandleTime)}</td>
      <td>${escapeHtml((row.warnings || []).join("; "))}</td>
      <td>${escapeHtml(row.recommendedAction || "-")}</td>
    </tr>
  `).join("") || `<tr><td colspan="10">No readiness rows returned.</td></tr>`;
}

function readinessTone(status) {
  if (status === "READY") return "positive";
  if (status === "MISSING" || status === "ERROR") return "negative";
  return "neutral";
}

function renderPrefetchResult(payload) {
  const host = document.querySelector("#cache-symbol-validation");
  if (!host) return;
  const rows = (payload.results || []).slice(0, 20).map((item) => `
    <tr>
      <td>${escapeHtml(item.symbol || "-")}</td>
      <td>${escapeHtml(item.timeframe || "-")}</td>
      <td class="${item.status === "OK" ? "positive" : "negative"}">${escapeHtml(item.status || "-")}</td>
      <td>${item.candles || 0}</td>
      <td>${escapeHtml(item.error || (item.warnings || []).join("; ") || "-")}</td>
    </tr>
  `).join("");
  host.innerHTML = `
    <h3 class="modal-section-title">Prefetch Result</h3>
    <div class="metric-grid">
      <div class="metric"><span>Pairs</span><strong>${payload.summary?.pairsRequested || 0}</strong></div>
      <div class="metric"><span>OK</span><strong class="positive">${payload.summary?.ok || 0}</strong></div>
      <div class="metric"><span>Errors</span><strong class="${payload.summary?.errors ? "negative" : "positive"}">${payload.summary?.errors || 0}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Symbol</th><th>Timeframe</th><th>Status</th><th>Candles</th><th>Message</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="5">No prefetch rows returned.</td></tr>`}</tbody>
    </table>
  `;
}

function healthTone(status) {
  if (status === "PASS") return "positive";
  if (status === "FAIL") return "negative";
  return "neutral";
}

function compactJson(value) {
  const json = JSON.stringify(value);
  return json.length > 260 ? `${json.slice(0, 260)}...` : json;
}

function findHealthCheck(checks, id) {
  return checks.find((check) => check.id === id) || {};
}

function renderOpsDetails(checks) {
  const generated = findHealthCheck(checks, "generated_data_sizes").details || {};
  const learning = findHealthCheck(checks, "learning_runner_config").details || {};
  const candidate = findHealthCheck(checks, "paper_candidate_summary").details || {};
  const auto = findHealthCheck(checks, "auto_promotion").details || {};
  const freshnessRows = [
    ["Paper state", findHealthCheck(checks, "paper_state_freshness").details || {}],
    ["Research memory", findHealthCheck(checks, "research_memory_freshness").details || {}],
    ["Learning reports", findHealthCheck(checks, "learning_report_freshness").details || {}],
    ["Learning decisions", findHealthCheck(checks, "decision_log_freshness").details || {}],
  ].map(([label, item]) => `
    <tr><th>${escapeHtml(label)}</th><td>${escapeHtml(item.status || "-")}</td><td>${escapeHtml(String(item.ageHours ?? "-"))}</td><td>${escapeHtml(item.updatedAt || item.latestAt || "-")}</td></tr>
  `).join("");
  const firstActive = (candidate.activeSymbols || [])[0] || {};
  const fileRows = Object.entries(generated).map(([name, info]) => `
    <tr><th>${escapeHtml(name)}</th><td>${info.exists ? `${formatNumber(info.sizeKb)} KB` : "missing"}</td><td>${escapeHtml(info.updatedAt || "-")}</td></tr>
  `).join("");
  return `
    <div class="metric-grid">
      <div class="metric"><span>Learning enabled</span><strong>${escapeHtml(String(learning.enabled ?? false))}</strong></div>
      <div class="metric"><span>Next run</span><strong>${escapeHtml(formatLearningTime(learning.nextRunAt))}</strong></div>
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(firstActive.symbol || "")} ${escapeHtml(firstActive.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Auto-promote</span><strong>${escapeHtml(String(auto.autoPromote ?? false))}</strong></div>
    </div>
    <h3 class="modal-section-title">Operational Freshness</h3>
    <table class="trade-table">
      <thead><tr><th>Item</th><th>Status</th><th>Age h</th><th>Timestamp</th></tr></thead>
      <tbody>${freshnessRows}</tbody>
    </table>
    <h3 class="modal-section-title">Generated Data Sizes</h3>
    <table class="trade-table">
      <thead><tr><th>File</th><th>Size</th><th>Updated</th></tr></thead>
      <tbody>${fileRows || `<tr><td colspan="3">No generated files reported.</td></tr>`}</tbody>
    </table>
    <p class="modal-note">Diagnostics are read-only. Secrets are not read or displayed, and no paper or real trading action is performed.</p>
  `;
}

function setupLearningControls() {
  document.querySelector("#learning-run-button")?.addEventListener("click", runLearningCycle);
  document.querySelector("#learning-save-config")?.addEventListener("click", saveLearningConfig);
  document.querySelector("#learning-tick-button")?.addEventListener("click", runLearningTick);
  document.querySelector("#learning-audit-summary-button")?.addEventListener("click", loadLearningAuditSummary);
  document.querySelector("#candidate-review-refresh")?.addEventListener("click", loadCandidateReview);
  document.querySelector("#candidate-review-preview")?.addEventListener("click", previewCandidatePromotion);
  document.querySelector("#research-candidate-review-report-refresh")?.addEventListener("click", loadResearchCandidateReviewReport);
  document.querySelector("#research-evidence-scorecard-refresh")?.addEventListener("click", loadResearchEvidenceScorecard);
  document.querySelector("#candidate-stability-refresh")?.addEventListener("click", loadCandidateStability);
  document.querySelector("#paper-readiness-refresh")?.addEventListener("click", loadPaperReadiness);
  document.querySelector("#paper-observation-report-refresh")?.addEventListener("click", loadPaperObservationReport);
  document.querySelector("#paper-signal-diagnostics-refresh")?.addEventListener("click", loadPaperSignalDiagnostics);
  document.querySelector("#paper-forward-signal-diagnostics-refresh")?.addEventListener("click", loadPaperForwardSignalDiagnostics);
  document.querySelector("#research-signal-replay-report-refresh")?.addEventListener("click", loadResearchSignalReplayReport);
  document.querySelector("#research-blocker-analytics-refresh")?.addEventListener("click", loadResearchBlockerAnalytics);
  document.querySelector("#research-snapshot-export-refresh")?.addEventListener("click", loadResearchSnapshotExport);
  document.querySelector("#research-snapshot-export-markdown")?.addEventListener("click", exportResearchSnapshotMarkdown);
  document.querySelector("#paper-candidate-comparison-refresh")?.addEventListener("click", loadPaperCandidateComparison);
  document.querySelector("#paper-fast-discovery-refresh")?.addEventListener("click", loadPaperFastDiscovery);
  document.querySelector("#research-candidate-leaderboard-refresh")?.addEventListener("click", loadResearchCandidateLeaderboard);
  document.querySelector("#research-campaign-runner-refresh")?.addEventListener("click", loadResearchCampaignRunner);
  document.querySelector("#research-autopilot-status")?.addEventListener("click", () => loadResearchAutopilot("status"));
  document.querySelector("#research-autopilot-plan")?.addEventListener("click", () => loadResearchAutopilot("plan"));
  document.querySelector("#research-autopilot-run-next")?.addEventListener("click", () => loadResearchAutopilot("runNext"));
  document.querySelector("#research-autopilot-run-batch")?.addEventListener("click", () => loadResearchAutopilot("runBatch"));
  document.querySelector("#research-autopilot-summary")?.addEventListener("click", () => loadResearchAutopilot("summary"));
  document.querySelector("#research-autopilot-journal")?.addEventListener("click", () => loadResearchAutopilot("journal"));
  document.querySelector("#research-paper-candidates-refresh")?.addEventListener("click", loadResearchPaperCandidates);
  document.querySelector("#research-candidate-evidence-ledger-refresh")?.addEventListener("click", loadResearchCandidateEvidenceLedger);
  document.querySelector("#research-result-diff-refresh")?.addEventListener("click", loadResearchResultDiff);
  document.querySelector("#research-promotion-checklist-v2-refresh")?.addEventListener("click", loadResearchPromotionChecklistV2);
  document.querySelector("#research-fee-slippage-stress-refresh")?.addEventListener("click", loadResearchFeeSlippageStress);
  document.querySelector("#research-walk-forward-review-refresh")?.addEventListener("click", loadResearchWalkForwardReview);
  document.querySelector("#research-regime-breakdown-refresh")?.addEventListener("click", loadResearchRegimeBreakdown);
  document.querySelector("#research-regime-filter-counterfactual-refresh")?.addEventListener("click", loadResearchRegimeFilterCounterfactual);
  document.querySelector("#research-data-cost-audit-refresh")?.addEventListener("click", loadResearchDataCostAudit);
  document.querySelector("#research-timeframe-preset-search-refresh")?.addEventListener("click", loadResearchTimeframePresetSearch);
  document.querySelector("#research-candidate-deep-compare-refresh")?.addEventListener("click", loadResearchCandidateDeepCompare);
  document.querySelector("#research-optimizer-reproducibility-audit-refresh")?.addEventListener("click", loadResearchOptimizerReproducibilityAudit);
  document.querySelector("#research-multi-strategy-matrix-refresh")?.addEventListener("click", loadResearchMultiStrategyMatrix);
  document.querySelector("#research-multi-strategy-optimizer-batch-refresh")?.addEventListener("click", loadResearchMultiStrategyOptimizerBatch);
  document.querySelector("#research-stability-first-challenger-search-refresh")?.addEventListener("click", loadResearchStabilityFirstChallengerSearch);
  document.querySelector("#research-reproducible-candidate-drilldown-refresh")?.addEventListener("click", loadResearchReproducibleCandidateDrilldown);
  document.querySelector("#research-lead-review-refresh")?.addEventListener("click", loadResearchLeadReview);
  document.querySelector("#research-activity-lab-refresh")?.addEventListener("click", loadResearchActivityLab);
  document.querySelector("#research-parameter-robustness-refresh")?.addEventListener("click", loadResearchParameterRobustness);
  document.querySelector("#research-strategy-variant-lab-refresh")?.addEventListener("click", loadResearchStrategyVariantLab);
  document.querySelector("#paper-control-refresh")?.addEventListener("click", loadPaperSimulationControl);
  document.querySelector("#paper-enable-preview")?.addEventListener("click", previewPaperEnable);
  document.querySelector("#paper-enable-run")?.addEventListener("click", enablePaperSimulation);
  document.querySelector("#paper-disable-run")?.addEventListener("click", disablePaperSimulation);
  document.querySelector("#paper-runtime-refresh")?.addEventListener("click", loadPaperRuntimeMonitor);
  document.querySelector("#paper-tick-readiness-refresh")?.addEventListener("click", loadPaperTickReadiness);
  document.querySelector("#paper-tick-readiness-panel")?.addEventListener("click", handlePaperTickReadinessAction);
  document.querySelector("#paper-active-observation-refresh")?.addEventListener("click", loadActivePaperObservation);
  document.querySelector("#paper-session-refresh")?.addEventListener("click", loadPaperSessionMonitor);
  document.querySelector("#paper-session-events-refresh")?.addEventListener("click", loadPaperSessionEventsSummary);
  document.querySelector("#paper-session-events-detail-refresh")?.addEventListener("click", loadPaperSessionEventsDetail);
  document.querySelector("#paper-session-trades-refresh")?.addEventListener("click", loadPaperSessionTrades);
  document.querySelector("#paper-observation-counters-refresh")?.addEventListener("click", loadPaperObservationCounters);
  document.querySelector("#paper-observation-targets-refresh")?.addEventListener("click", loadPaperObservationTargets);
  document.querySelector("#paper-runner-instructions-refresh")?.addEventListener("click", loadPaperRunnerInstructions);
  document.querySelector("#paper-runner-summary-refresh")?.addEventListener("click", loadPaperRunnerSummary);
  document.querySelector("#paper-run-quality-report-refresh")?.addEventListener("click", loadPaperRunQualityReport);
  document.querySelector("#paper-observation-refresh")?.addEventListener("click", loadPaperObservationQuality);
  document.querySelector("#learning-evidence-refresh")?.addEventListener("click", loadLearningEvidence);
  document.querySelector("#learning-audit-button")?.addEventListener("click", loadLearningAudit);
  document.querySelector("#learning-auto-status-button")?.addEventListener("click", loadAutoPromoteStatus);
  document.querySelector("#learning-auto-run-button")?.addEventListener("click", runAutoPromote);
  document.querySelector("#learning-decisions-refresh")?.addEventListener("click", loadLearningDecisions);
  document.querySelector("#learning-recommendation")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-promote-learning]");
    if (button && lastLearningReport?.recommendation?.candidate) {
      promoteResearchCandidate(lastLearningReport.recommendation.candidate, lastLearningReport, "#learning-recommendation");
    }
  });
  document.querySelector("#learning-reports-body")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-load-learning-report]");
    if (button) loadLearningReport(button.dataset.loadLearningReport);
  });
}

async function loadLearningConfig() {
  const status = document.querySelector("#learning-status");
  try {
    const config = await apiGet("/api/learning/config");
    const scheduleStatus = await apiGet("/api/learning/status");
    document.querySelector("#learning-symbols").value = (config.symbols || []).join(",");
    document.querySelector("#learning-timeframes").value = (config.timeframes || []).join(",");
    document.querySelector("#learning-period").value = config.period || "365d";
    document.querySelector("#learning-min-trades").value = config.minTrades ?? 20;
    document.querySelector("#learning-max-ranking").value = config.maxRankingRuns ?? 20;
    document.querySelector("#learning-max-opt").value = config.maxOptimizationCombos ?? 300;
    document.querySelector("#learning-enabled").checked = Boolean(config.enabled);
    document.querySelector("#learning-schedule-enabled").checked = Boolean(config.schedule?.enabled);
    document.querySelector("#learning-interval-minutes").value = config.schedule?.intervalMinutes ?? 1440;
    document.querySelector("#learning-run-hour").value = config.schedule?.runAtHour ?? 3;
    document.querySelector("#learning-run-minute").value = config.schedule?.runAtMinute ?? 0;
    document.querySelector("#learning-auto-promote").checked = Boolean(config.autoPromote);
    loadAutoPromoteStatus();
    if (status) status.textContent = `Learning config loaded. Last: ${formatLearningTime(scheduleStatus.lastRunAt)} Next: ${formatLearningTime(scheduleStatus.nextRunAt)}. Auto-promotion is ${config.autoPromote ? "enabled for candidate-only mode" : "disabled"}.`;
  } catch (error) {
    if (status) status.textContent = `Learning config unavailable: ${error.message}`;
  }
}

async function saveLearningConfig() {
  const status = document.querySelector("#learning-status");
  try {
    const payload = learningConfigPayload();
    const config = await apiPost("/api/learning/config", payload);
    if (status) status.textContent = `Learning config saved. Schedule ${config.schedule?.enabled ? "enabled" : "disabled"}. Auto-promotion remains disabled.`;
    await loadLearningConfig();
  } catch (error) {
    if (status) status.textContent = `Could not save learning config: ${error.message}`;
  }
}

async function runLearningTick() {
  const status = document.querySelector("#learning-status");
  if (status) status.textContent = "Checking scheduled learning tick...";
  try {
    const payload = await apiPost("/api/learning/tick", {});
    if (payload.report) {
      lastLearningReport = payload.report;
      renderLearningReport(payload.report);
      loadLearningAuditSummary();
      loadLearningAudit();
      loadLearningDecisions();
      loadLearningReports();
    }
    if (status) status.textContent = `${payload.ran ? "Learning tick ran" : "Learning tick skipped"}: ${payload.reason} Next: ${formatLearningTime(payload.nextRunAt)}`;
  } catch (error) {
    if (status) status.textContent = `Learning tick failed: ${error.message}`;
  }
}

function learningConfigPayload() {
  return {
    enabled: document.querySelector("#learning-enabled")?.checked || false,
    symbols: csvInputValues("#learning-symbols"),
    timeframes: csvInputValues("#learning-timeframes"),
    period: document.querySelector("#learning-period")?.value || "365d",
    minTrades: Number(document.querySelector("#learning-min-trades")?.value || 20),
    maxRankingRuns: Number(document.querySelector("#learning-max-ranking")?.value || 20),
    maxOptimizationCombos: Number(document.querySelector("#learning-max-opt")?.value || 300),
    schedule: {
      enabled: document.querySelector("#learning-schedule-enabled")?.checked || false,
      mode: "interval",
      intervalMinutes: Number(document.querySelector("#learning-interval-minutes")?.value || 1440),
      runAtHour: Number(document.querySelector("#learning-run-hour")?.value || 3),
      runAtMinute: Number(document.querySelector("#learning-run-minute")?.value || 0),
      timezone: "local",
    },
    autoPromote: document.querySelector("#learning-auto-promote")?.checked || false,
    autoPromoteMode: "candidate_only",
    autoEnablePaper: false,
  };
}

function formatLearningTime(value) {
  if (!value) return "-";
  try {
    return new Date(value).toLocaleString();
  } catch (error) {
    return value;
  }
}

async function runLearningCycle() {
  const status = document.querySelector("#learning-status");
  const summary = document.querySelector("#learning-summary");
  const recommendation = document.querySelector("#learning-recommendation");
  if (status) status.textContent = "Running backend learning cycle...";
  if (summary) summary.innerHTML = "";
  if (recommendation) recommendation.innerHTML = `<p class="pane-status">Research cycle running. This may take a while.</p>`;
  const body = {
    symbols: csvInputValues("#learning-symbols"),
    timeframes: csvInputValues("#learning-timeframes"),
    period: document.querySelector("#learning-period")?.value || "365d",
    minTrades: Number(document.querySelector("#learning-min-trades")?.value || 20),
    maxRankingRuns: Number(document.querySelector("#learning-max-ranking")?.value || 20),
    maxOptimizationCombos: Number(document.querySelector("#learning-max-opt")?.value || 300),
  };
  try {
    const report = await apiPost("/api/learning/run", body);
    lastLearningReport = report;
    renderLearningReport(report);
    loadLearningAuditSummary();
    loadLearningAudit();
    loadLearningDecisions();
    loadLearningReports();
    if (status) status.textContent = `Learning cycle ${report.status}. Recommendation: ${report.recommendation?.action || "-"}.`;
  } catch (error) {
    if (status) status.textContent = `Learning cycle failed: ${error.message}`;
    if (recommendation) recommendation.innerHTML = `<p class="pane-status">${escapeHtml(error.message)}</p>`;
  }
}

function csvInputValues(selector) {
  return (document.querySelector(selector)?.value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

async function loadLearningReports() {
  const body = document.querySelector("#learning-reports-body");
  if (!body) return;
  try {
    const payload = await apiGet("/api/learning/reports?limit=20");
    body.innerHTML = (payload.reports || []).map((report) => `
      <tr>
        <td>${report.createdAt ? escapeHtml(new Date(report.createdAt).toLocaleString()) : "-"}</td>
        <td>${escapeHtml(report.status || "-")}</td>
        <td>${escapeHtml(report.recommendation?.action || "-")}</td>
        <td>${(report.rankingRunIds || []).length}</td>
        <td>${(report.optimizationRunIds || []).length}</td>
        <td><button type="button" class="small-action-button" data-load-learning-report="${escapeHtml(report.id)}">Load</button></td>
      </tr>
    `).join("") || `<tr><td colspan="6">No learning reports yet.</td></tr>`;
  } catch (error) {
    body.innerHTML = `<tr><td colspan="6">Learning reports could not load: ${escapeHtml(error.message)}</td></tr>`;
  }
}

async function loadLearningDecisions() {
  const summary = document.querySelector("#learning-decision-summary");
  const body = document.querySelector("#learning-decisions-body");
  if (!summary || !body) return;
  try {
    const payload = await apiGet("/api/learning/decisions?limit=50");
    renderLearningDecisionSummary(payload.summary || {});
    body.innerHTML = (payload.decisions || []).map((decision) => {
      const candidate = decision.candidate || {};
      const candidateLabel = candidate.strategy
        ? `${candidate.strategy} ${candidate.symbol || ""} ${candidate.timeframe || ""}`.trim()
        : "-";
      return `
        <tr>
          <td>${decision.createdAt ? escapeHtml(new Date(decision.createdAt).toLocaleString()) : "-"}</td>
          <td>${escapeHtml(decision.action || "-")}</td>
          <td>${escapeHtml(candidateLabel)}</td>
          <td>${escapeHtml(decision.auditStatus || "-")}</td>
          <td>${formatNumber(decision.robustnessScore)}</td>
          <td class="${decision.promoted ? "positive" : "neutral"}">${decision.promoted ? "yes" : "no"}</td>
          <td>${escapeHtml(decision.reason || "")}</td>
        </tr>
      `;
    }).join("") || `<tr><td colspan="7">No learning decisions recorded yet.</td></tr>`;
  } catch (error) {
    summary.innerHTML = "";
    body.innerHTML = `<tr><td colspan="7">Decision log could not load: ${escapeHtml(error.message)}</td></tr>`;
  }
}

function renderLearningDecisionSummary(summary) {
  const host = document.querySelector("#learning-decision-summary");
  if (!host) return;
  const churn = summary.candidateChurn || {};
  const latestPromoted = summary.latestPromotedCandidate || {};
  host.innerHTML = `
    <div class="metric"><span>Total decisions</span><strong>${summary.totalDecisions || 0}</strong></div>
    <div class="metric"><span>Auto-promoted</span><strong>${summary.autoPromotions || 0}</strong></div>
    <div class="metric"><span>Rejected</span><strong>${summary.rejectedAutoPromotions || 0}</strong></div>
    <div class="metric"><span>Latest action</span><strong>${escapeHtml(summary.latestAction || "-")}</strong></div>
    <div class="metric"><span>Candidate churn</span><strong>${churn.uniqueCandidates || 0}/${churn.observations || 0}</strong></div>
    <div class="metric"><span>Last promoted</span><strong>${latestPromoted.strategy ? `${escapeHtml(latestPromoted.strategy)} ${escapeHtml(latestPromoted.symbol || "")}` : "-"}</strong></div>
  `;
}

async function loadLearningAudit() {
  const host = document.querySelector("#learning-audit");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading learning quality audit...</p>`;
    const payload = await apiGet("/api/learning/audit");
    host.innerHTML = renderLearningAudit(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Learning audit could not load: ${escapeHtml(error.message)}</p>`;
  }
}

async function loadLearningAuditSummary() {
  const host = document.querySelector("#learning-audit-summary");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading audit summary...</p>`;
    const payload = await apiGet("/api/learning/audit-summary");
    host.innerHTML = renderLearningAuditSummary(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Audit summary could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderLearningAuditSummary(payload) {
  const latest = payload.latestLearningReport || {};
  const opt = payload.optimizerQuality || {};
  const gridAudit = payload.gridAudit || {};
  const zero = payload.zeroTrade || {};
  const readiness = payload.readiness || {};
  const next = payload.nextAction || {};
  const recommended = payload.latestLearningRecommendationCandidate || {};
  const latestOptimizer = payload.latestOptimizerRun || payload.latestOptimizationRun || {};
  const best = payload.bestSavedCandidate || {};
  const current = payload.currentPaperCandidate || {};
  const comparison = payload.candidateComparison || {};
  const commands = (next.commands || []).map((command) => `<code>${escapeHtml(command)}</code>`).join("<br>");
  const rejectionRows = (opt.topRejectionReasons || []).slice(0, 5).map((item) => `
    <tr><td>${escapeHtml(item.label || item.reason || "-")}</td><td>${item.count || 0}</td></tr>
  `).join("");
  const recommendedRobustnessRows = renderCandidateRobustnessRows(recommended);
  const comparisonNotes = (comparison.notes || []).map(escapeHtml).join("; ");
  return `
    <h3 class="modal-section-title">Audit Summary <span class="${payload.ok ? "positive" : "negative"}">${payload.ok ? "OK" : "Check"}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Learning</span><strong>${escapeHtml(latest.status || "none")}</strong></div>
      <div class="metric"><span>Optimizer</span><strong>${escapeHtml(opt.latestSelectedStatus || "UNKNOWN")}</strong></div>
      <div class="metric"><span>Grid audit</span><strong>${escapeHtml(gridAudit.diagnosis || "UNKNOWN")}</strong></div>
      <div class="metric"><span>PASS/WARN/FAIL</span><strong>${opt.passCandidates || 0}/${opt.warnCandidates || 0}/${opt.failCandidates || 0}</strong></div>
      <div class="metric"><span>Zero-trade</span><strong>${zero.hasZeroTradeProblem ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Paper</span><strong>${current.enabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Next</span><strong>${escapeHtml(next.action || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <table class="trade-table">
      <tbody>
        <tr><th>Latest recommended candidate</th><td>${recommended.strategy ? `${escapeHtml(recommended.strategy)} ${escapeHtml(recommended.symbol || "")} ${escapeHtml(recommended.timeframe || "")} - ${escapeHtml(recommended.qualityStatus || "-")} - PF ${formatNumber(recommended.profitFactor)} - T ${recommended.trades || 0}` : "-"}</td></tr>
        ${recommendedRobustnessRows}
        <tr><th>Best saved candidate</th><td>${best.strategy ? `${escapeHtml(best.strategy)} ${escapeHtml(best.symbol || "")} ${escapeHtml(best.timeframe || "")} - PF ${formatNumber(best.profitFactor)} - T ${best.trades || 0}` : "-"}</td></tr>
        <tr><th>Current paper candidate</th><td>${current.strategy ? `${escapeHtml(current.strategy)} ${escapeHtml((current.activeSymbols || [])[0]?.symbol || "")}` : "-"}</td></tr>
        <tr><th>Latest optimizer run</th><td>${latestOptimizer.id ? `${escapeHtml((latestOptimizer.strategies || [])[0] || "-")} ${escapeHtml((latestOptimizer.symbols || [])[0] || "")} ${escapeHtml((latestOptimizer.timeframes || [])[0] || "")} - ${escapeHtml(latestOptimizer.latestSelectedStatus || opt.latestSelectedStatus || "UNKNOWN")}` : "-"}</td></tr>
        <tr><th>Candidate comparison</th><td>${comparison.recommendedStrategy ? `${escapeHtml(comparison.recommendedStrategy || "-")} ${escapeHtml(comparison.recommendedSymbol || "")} ${escapeHtml(comparison.recommendedTimeframe || "")} vs ${escapeHtml(comparison.currentPaperStrategy || "-")} ${escapeHtml(comparison.currentPaperSymbol || "")} - same ${comparison.sameAsCurrentPaper ? "yes" : "no"} - better ${comparison.recommendedBetterThanCurrent === null || comparison.recommendedBetterThanCurrent === undefined ? "unknown" : comparison.recommendedBetterThanCurrent ? "yes" : "no"}` : "-"}</td></tr>
        ${comparisonNotes ? `<tr><th>Comparison notes</th><td>${comparisonNotes}</td></tr>` : ""}
        <tr><th>Safe for manual review</th><td class="${readiness.safeForManualReview ? "positive" : "neutral"}">${readiness.safeForManualReview ? "yes" : "no"}</td></tr>
        <tr><th>Manual inspection candidate</th><td class="${payload.latestLearningRecommendationUsableForManualInspection ? "positive" : "neutral"}">${payload.latestLearningRecommendationUsableForManualInspection ? "yes" : "no"}</td></tr>
        <tr><th>Suggested commands</th><td>${commands || "-"}</td></tr>
      </tbody>
    </table>
    <h3 class="modal-section-title">Top Rejection Reasons</h3>
    <table class="trade-table">
      <thead><tr><th>Reason</th><th>Count</th></tr></thead>
      <tbody>${rejectionRows || `<tr><td colspan="2">No optimizer rejection reasons available.</td></tr>`}</tbody>
    </table>
    ${(zero.suggestedActions || []).length ? `<ul class="backtest-warnings">${zero.suggestedActions.map((action) => `<li>${escapeHtml(action)}</li>`).join("")}</ul>` : ""}
    ${(payload.warnings || []).length ? `<ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

async function loadCandidateReview() {
  const host = document.querySelector("#candidate-review-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading candidate review...</p>`;
    const payload = await apiGet("/api/candidate/review");
    host.innerHTML = renderCandidateReview(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Candidate review could not load: ${escapeHtml(error.message)}</p>`;
  }
}

async function previewCandidatePromotion() {
  const host = document.querySelector("#candidate-review-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Building config-only promotion preview...</p>`;
    const payload = await apiPost("/api/candidate/promote-preview", {});
    host.innerHTML = renderPromotionPreview(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Promotion preview failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function loadResearchCandidateReviewReport() {
  const host = document.querySelector("#research-candidate-review-report-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading candidate review report...</p>`;
    const payload = await apiGet("/api/research/candidate-review-report?includeDetails=false");
    host.innerHTML = renderResearchCandidateReviewReport(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Candidate review report could not load: ${escapeHtml(error.message)}</p>`;
  }
}

async function loadResearchEvidenceScorecard() {
  const host = document.querySelector("#research-evidence-scorecard-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading research evidence scorecard...</p>`;
    const payload = await apiGet("/api/research/evidence-scorecard");
    host.innerHTML = renderResearchEvidenceScorecard(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Research evidence scorecard could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchEvidenceScorecard(payload) {
  const verdict = payload.verdict || {};
  const next = verdict.nextAction || {};
  const scores = payload.scores || {};
  const candidate = payload.candidate || {};
  const sections = payload.sections || [];
  const primaryIssues = verdict.primaryIssues || [];
  const watchSections = verdict.watchSections || [];
  const walkDrill = (payload.drilldowns || {}).walkForwardRegime || {};
  const tone = verdict.status === "OBSERVE_PAPER_LONGER" ? "positive" : verdict.status === "PAUSE_RECOMMENDED" ? "negative" : "neutral";
  const rows = sections.map((section) => {
    const severityTone = section.severity === "PASS" ? "positive" : section.severity === "FAIL" ? "negative" : "neutral";
    return `
      <tr>
        <td>${escapeHtml(section.name || "-")}</td>
        <td class="${severityTone}">${escapeHtml(section.status || "-")}</td>
        <td>${escapeHtml(section.severity || "-")}</td>
        <td>${escapeHtml(section.summary || "-")}</td>
      </tr>
    `;
  }).join("");
  const foldSummary = walkDrill.foldSummary || {};
  const latestFold = walkDrill.latestFold || {};
  const bestFold = walkDrill.bestFold || {};
  const worstFold = walkDrill.worstFold || {};
  const bestRegime = walkDrill.bestRegime || {};
  const worstRegime = walkDrill.worstRegime || {};
  const failedFoldRows = (walkDrill.failedFolds || []).map((fold) => `
    <tr>
      <td>${fold.fold ?? "-"}</td>
      <td>${escapeHtml(fold.status || "-")}</td>
      <td>${escapeHtml(fold.startTime || "-")}</td>
      <td>${escapeHtml(fold.endTime || "-")}</td>
      <td>${fold.trades ?? 0}</td>
      <td class="${Number(fold.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(fold.totalReturnPct)}%</td>
      <td>${formatNumber(fold.profitFactor)}</td>
      <td>${escapeHtml(fold.mainFailureReason || "-")}</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Research Evidence Scorecard <span class="${tone}">${escapeHtml(verdict.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(verdict.title || "-")}</strong> ${escapeHtml(verdict.summary || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(candidate.symbol || "")} ${escapeHtml(candidate.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Overall score</span><strong>${formatNumber(scores.overallScore)}</strong></div>
      <div class="metric"><span>Activity</span><strong>${formatNumber(scores.activityScore)}</strong></div>
      <div class="metric"><span>Robustness</span><strong>${formatNumber(scores.robustnessScore)}</strong></div>
      <div class="metric"><span>Paper</span><strong>${formatNumber(scores.paperScore)}</strong></div>
      <div class="metric"><span>Primary issues</span><strong>${primaryIssues.length}</strong></div>
      <div class="metric"><span>Watch sections</span><strong>${watchSections.length}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    <table class="trade-table">
      <tbody>
        <tr><th>Next action</th><td><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</td></tr>
        <tr><th>Search</th><td>${escapeHtml(payload.search?.strategy || "-")} ${escapeHtml(payload.search?.symbol || "-")} ${escapeHtml(payload.search?.timeframe || "-")} ${escapeHtml(payload.search?.period || "-")}</td></tr>
      </tbody>
    </table>
    <table class="trade-table compact-table">
      <thead><tr><th>Evidence</th><th>Status</th><th>Severity</th><th>Summary</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="4">No scorecard sections returned.</td></tr>`}</tbody>
    </table>
    ${primaryIssues.length ? `<p class="modal-note"><strong>Primary issues</strong></p><ul class="backtest-warnings">${primaryIssues.map((issue) => `<li>${escapeHtml(issue.name || "-")}: ${escapeHtml(issue.summary || issue.status || "-")}</li>`).join("")}</ul>` : ""}
    <h3 class="modal-section-title">Why This Verdict?</h3>
    <p class="modal-note"><strong>${escapeHtml(walkDrill.currentMarketRead || "-")}</strong> ${escapeHtml(walkDrill.currentMarketReason || "")}</p>
    <div class="metric-grid diagnostics-grid">
      <div class="metric"><span>Passing folds</span><strong>${foldSummary.passingFolds ?? 0}/${foldSummary.totalFolds ?? 0}</strong></div>
      <div class="metric"><span>Failed folds</span><strong>${foldSummary.failedFolds ?? 0}</strong></div>
      <div class="metric"><span>Negative folds</span><strong>${foldSummary.negativeFolds ?? "-"}</strong></div>
      <div class="metric"><span>Pass/fail return</span><strong>${formatSigned(foldSummary.passingReturnPct || 0)}% / ${formatSigned(foldSummary.failedReturnPct || 0)}%</strong></div>
      <div class="metric"><span>Latest fold</span><strong>#${latestFold.fold ?? "-"} ${escapeHtml(latestFold.status || "-")} ${formatSigned(latestFold.totalReturnPct || 0)}%</strong></div>
      <div class="metric"><span>Best fold</span><strong>#${bestFold.fold ?? "-"} ${formatSigned(bestFold.totalReturnPct || 0)}%</strong></div>
      <div class="metric"><span>Worst fold</span><strong>#${worstFold.fold ?? "-"} ${formatSigned(worstFold.totalReturnPct || 0)}%</strong></div>
      <div class="metric"><span>Regime dependency</span><strong>${escapeHtml(walkDrill.regimeDependencyStatus || "-")}</strong></div>
      <div class="metric"><span>Best regime</span><strong>${escapeHtml(bestRegime.regime || "-")} ${formatSigned(bestRegime.totalReturnPct || 0)}%</strong></div>
      <div class="metric"><span>Worst regime</span><strong>${escapeHtml(worstRegime.regime || "-")} ${formatSigned(worstRegime.totalReturnPct || 0)}%</strong></div>
    </div>
    <table class="trade-table compact-table">
      <thead><tr><th>Failed fold</th><th>Status</th><th>Start</th><th>End</th><th>Trades</th><th>Return</th><th>PF</th><th>Reason</th></tr></thead>
      <tbody>${failedFoldRows || `<tr><td colspan="8">No failed folds returned.</td></tr>`}</tbody>
    </table>
    ${payload.warnings?.length ? `<p class="modal-note"><strong>Warnings</strong></p><ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
    <p class="modal-note">This scorecard is read-only research guidance. It never promotes, enables paper, runs paper ticks, or recommends real trading.</p>
  `;
}

function renderResearchCandidateReviewReport(payload) {
  const verdict = payload.verdict || {};
  const scores = payload.scores || {};
  const evidence = payload.evidence || {};
  const activity = evidence.activity || {};
  const robust = evidence.robustness || {};
  const blockers = evidence.blockers || {};
  const variants = evidence.variants || {};
  const paper = evidence.paper || {};
  const paperEvidence = paper.evidence || {};
  const signal = evidence.signalDiagnostics || {};
  const next = verdict.nextAction || {};
  const tone = verdict.status === "READY_FOR_LONGER_PAPER" || verdict.status === "KEEP_OBSERVING" ? "positive" : verdict.status === "RESEARCH_ALTERNATIVES" ? "neutral" : "negative";
  const list = (items) => (items || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const topBlockers = (blockers.topBlockers || []).map((item) => `${item.name}:${item.count}`).join(", ");
  const bestTradeoff = variants.bestTradeoff || {};
  const mostActive = variants.mostActivePassing || {};
  return `
    <h3 class="modal-section-title">Candidate Review Report <span class="${tone}">${escapeHtml(verdict.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(verdict.title || "-")}</strong> ${escapeHtml(verdict.summary || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Overall score</span><strong>${formatNumber(scores.overallScore)}</strong></div>
      <div class="metric"><span>Activity</span><strong>${formatNumber(scores.activityScore)}</strong></div>
      <div class="metric"><span>Robustness</span><strong>${formatNumber(scores.robustnessScore)}</strong></div>
      <div class="metric"><span>Paper</span><strong>${formatNumber(scores.paperScore)}</strong></div>
      <div class="metric"><span>Variant</span><strong>${formatNumber(scores.variantScore)}</strong></div>
      <div class="metric"><span>Blocker</span><strong>${formatNumber(scores.blockerScore)}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    <table class="trade-table">
      <tbody>
        <tr><th>Next action</th><td><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</td></tr>
        <tr><th>Activity</th><td>${escapeHtml(activity.status || "-")} &middot; ${activity.trades ?? 0} trades &middot; PF ${formatNumber(activity.profitFactor)} &middot; Return ${formatSigned(activity.totalReturnPct || 0)}% &middot; ${formatNumber(activity.tradesPerMonth)}/mo</td></tr>
        <tr><th>Robustness</th><td>${escapeHtml(robust.status || "-")} &middot; Pass ${formatNumber((robust.passRate || 0) * 100)}% &middot; Median PF ${formatNumber(robust.medianProfitFactor)} &middot; Median return ${formatSigned(robust.medianReturnPct || 0)}%</td></tr>
        <tr><th>Blockers</th><td>Main ${escapeHtml(blockers.mainBlocker || "-")} &middot; ${escapeHtml(topBlockers || "-")}</td></tr>
        <tr><th>Variants</th><td>Best tradeoff ${escapeHtml(bestTradeoff.variantName || "-")} &middot; Most active ${escapeHtml(mostActive.variantName || "-")} ${formatNumber(mostActive.tradesPerMonth)}/mo</td></tr>
        <tr><th>Paper evidence</th><td>${paperEvidence.runnerTicksRun ?? paperEvidence.ticksObserved ?? 0} useful tick(s) &middot; ${paperEvidence.signalsObserved ?? 0} signal(s) &middot; ${paperEvidence.closedTrades ?? 0} closed trade(s)</td></tr>
        <tr><th>Latest signal</th><td>${escapeHtml(signal.signal || "-")} &middot; ${escapeHtml(signal.reason || "")}</td></tr>
      </tbody>
    </table>
    <div class="metric-grid">
      <div class="metric"><span>Strengths</span><strong>${(payload.strengths || []).length}</strong></div>
      <div class="metric"><span>Weaknesses</span><strong>${(payload.weaknesses || []).length}</strong></div>
      <div class="metric"><span>Risks</span><strong>${(payload.risks || []).length}</strong></div>
      <div class="metric"><span>Recommendations</span><strong>${(payload.recommendations || []).length}</strong></div>
    </div>
    ${payload.strengths?.length ? `<p class="modal-note"><strong>Strengths</strong></p><ul class="modal-note-list">${list(payload.strengths)}</ul>` : ""}
    ${payload.weaknesses?.length ? `<p class="modal-note"><strong>Weaknesses</strong></p><ul class="backtest-warnings">${list(payload.weaknesses)}</ul>` : ""}
    ${payload.risks?.length ? `<p class="modal-note"><strong>Risks</strong></p><ul class="backtest-warnings">${list(payload.risks)}</ul>` : ""}
    ${payload.recommendations?.length ? `<p class="modal-note"><strong>Recommendations</strong></p><ul class="modal-note-list">${list(payload.recommendations)}</ul>` : ""}
    ${payload.warnings?.length ? `<p class="modal-note"><strong>Warnings</strong></p><ul class="backtest-warnings">${list(payload.warnings)}</ul>` : ""}
  `;
}

function renderDiffRows(rows, emptyText) {
  return (rows || []).map((item) => `
    <tr><td>${escapeHtml(item.field || "-")}</td><td>${escapeHtml(formatDiffValue(item.current))}</td><td>${escapeHtml(formatDiffValue(item.recommended ?? item.preview))}</td></tr>
  `).join("") || `<tr><td colspan="3">${escapeHtml(emptyText)}</td></tr>`;
}

function formatDiffValue(value) {
  if (value === null || value === undefined) return "-";
  if (typeof value === "object") return compactJson(value);
  return String(value);
}

function renderCandidateReview(payload) {
  const rec = payload.recommendedCandidate || {};
  const current = payload.currentPaperCandidate || {};
  const comparison = payload.comparison || {};
  const readiness = payload.readiness || {};
  const next = payload.nextAction || {};
  const active = (current.activeSymbols || [])[0] || {};
  return `
    <h3 class="modal-section-title">Candidate Review <span class="${readiness.canPromoteConfigOnly ? "positive" : "neutral"}">${escapeHtml(next.action || "-")}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Recommended</span><strong>${rec.strategy ? `${escapeHtml(rec.strategy)} ${escapeHtml(rec.symbol || "")} ${escapeHtml(rec.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Current</span><strong>${current.strategy ? `${escapeHtml(current.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Audit</span><strong>${escapeHtml(readiness.auditStatus || "-")}</strong></div>
      <div class="metric"><span>Paper</span><strong>${readiness.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Config-only</span><strong>${readiness.canPromoteConfigOnly ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Enable paper</span><strong>${readiness.canEnablePaper ? "yes" : "no"}</strong></div>
    </div>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <table class="trade-table">
      <tbody>
        <tr><th>Comparison</th><td>${escapeHtml(comparison.summary || "-")}</td></tr>
        <tr><th>Same strategy</th><td>${comparison.sameStrategy ? "yes" : "no"}</td></tr>
        <tr><th>Same symbol</th><td>${comparison.sameSymbol ? "yes" : "no"}</td></tr>
        <tr><th>Same timeframe</th><td>${comparison.sameTimeframe ? "yes" : "no"}</td></tr>
        <tr><th>Expected metrics</th><td>PF ${formatMaybeNumber(rec.profitFactor)} / Train ${formatMaybeNumber(candidateMetric(rec, "train", "totalReturn"))}% / Test ${formatMaybeNumber(candidateMetric(rec, "test", "totalReturn", ["totalReturnPct"]))}% / Full ${formatMaybeNumber(candidateMetric(rec, "full", "totalReturn"))}% / Test trades ${candidateMetric(rec, "test", "trades", ["trades"]) ?? "-"}</td></tr>
      </tbody>
    </table>
    <h3 class="modal-section-title">Parameter Differences</h3>
    <table class="trade-table"><thead><tr><th>Field</th><th>Current</th><th>Recommended</th></tr></thead><tbody>${renderDiffRows(comparison.paramDiffs, "No parameter differences.")}</tbody></table>
    <h3 class="modal-section-title">Expected Metric Differences</h3>
    <table class="trade-table"><thead><tr><th>Metric</th><th>Current</th><th>Preview</th></tr></thead><tbody>${renderDiffRows(comparison.expectedMetricDiffs, "No expected metric differences.")}</tbody></table>
    ${(payload.warnings || []).length ? `<ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

function renderPromotionPreview(payload) {
  const preview = payload.candidateConfigPreview || {};
  const expected = payload.expectedBaselineMetrics || {};
  const active = (preview.symbols || []).find((item) => item.mode === "active") || {};
  return `
    <h3 class="modal-section-title">Promotion Preview <span class="${payload.paperRemainsDisabled ? "positive" : "negative"}">${payload.paperRemainsDisabled ? "Paper disabled" : "Check paper"}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Strategy</span><strong>${escapeHtml(preview.strategy || "-")}</strong></div>
      <div class="metric"><span>Primary</span><strong>${escapeHtml(active.symbol || "-")} ${escapeHtml(active.interval || "")}</strong></div>
      <div class="metric"><span>Enabled</span><strong>${preview.enabled ? "yes" : "no"}</strong></div>
      <div class="metric"><span>PF</span><strong>${formatMaybeNumber(expected.profitFactor)}</strong></div>
      <div class="metric"><span>Trades</span><strong>${expected.trades ?? "-"}</strong></div>
      <div class="metric"><span>Return</span><strong>${formatMaybeNumber(expected.totalReturnPct)}%</strong></div>
    </div>
    <p class="modal-note">${escapeHtml(payload.message || "Dry run only; no config was written.")}</p>
    <table class="trade-table"><thead><tr><th>Field</th><th>Current</th><th>Preview</th></tr></thead><tbody>${renderDiffRows(payload.changedFields, "No config fields would change.")}</tbody></table>
    ${(payload.warnings || []).length ? `<ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

async function loadCandidateStability() {
  const host = document.querySelector("#candidate-stability-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Running bounded stability validation...</p>`;
    const payload = await apiGet("/api/candidate/stability");
    host.innerHTML = renderCandidateStability(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Candidate stability could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderCandidateStability(payload) {
  const candidate = payload.candidate || {};
  const validation = payload.validation || {};
  const comparison = payload.comparisonToCurrent || {};
  const next = payload.nextAction || {};
  const statusTone = validation.status === "PASS" ? "positive" : validation.status === "FAIL" ? "negative" : "neutral";
  const rows = (validation.windows || []).map((row) => `
    <tr>
      <td>${escapeHtml(row.period || row.label || "-")}</td>
      <td class="${row.status === "PASS" ? "positive" : row.status === "FAIL" ? "negative" : "neutral"}">${escapeHtml(row.status || "UNKNOWN")}</td>
      <td>${row.trades ?? "-"}</td>
      <td>${formatMaybeNumber(row.profitFactor)}</td>
      <td>${formatMaybeNumber(row.totalReturnPct)}%</td>
      <td>${formatMaybeNumber(row.maxDrawdownPct)}%</td>
      <td>${formatMaybeNumber(row.winRate)}%</td>
    </tr>
  `).join("");
  const diffRows = (comparison.metricDiffs || []).map((item) => `
    <tr><td>${escapeHtml(item.field || "-")}</td><td>${formatMaybeNumber(item.candidate)}</td><td>${formatMaybeNumber(item.current)}</td><td>${formatMaybeNumber(item.diff)}</td></tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Candidate Stability <span class="${statusTone}">${escapeHtml(validation.status || "UNKNOWN")}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(candidate.symbol || "")} ${escapeHtml(candidate.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Trades</span><strong>${validation.aggregate?.trades ?? "-"}</strong></div>
      <div class="metric"><span>PF</span><strong>${formatMaybeNumber(validation.aggregate?.profitFactor)}</strong></div>
      <div class="metric"><span>Return</span><strong>${formatMaybeNumber(validation.aggregate?.totalReturnPct)}%</strong></div>
      <div class="metric"><span>Drawdown</span><strong>${formatMaybeNumber(validation.aggregate?.maxDrawdownPct)}%</strong></div>
      <div class="metric"><span>Next</span><strong>${escapeHtml(next.action || "-")}</strong></div>
    </div>
    <p class="modal-note">${escapeHtml(validation.summary || "")}</p>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <table class="trade-table">
      <thead><tr><th>Window</th><th>Status</th><th>Trades</th><th>PF</th><th>Return</th><th>Drawdown</th><th>Win</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="7">No validation windows returned.</td></tr>`}</tbody>
    </table>
    <h3 class="modal-section-title">Comparison To Current</h3>
    <p class="modal-note">${escapeHtml(comparison.summary || "-")}</p>
    <table class="trade-table">
      <thead><tr><th>Metric</th><th>Candidate</th><th>Current</th><th>Diff</th></tr></thead>
      <tbody>${diffRows || `<tr><td colspan="4">No current-candidate comparison available.</td></tr>`}</tbody>
    </table>
    ${(validation.robustnessFlags || []).length ? `<p class="modal-note"><strong>Flags:</strong> ${validation.robustnessFlags.map(escapeHtml).join(", ")}</p>` : ""}
    ${(validation.warnings || []).length ? `<ul class="backtest-warnings">${validation.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

async function loadPaperReadiness() {
  const host = document.querySelector("#paper-readiness-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Checking paper readiness...</p>`;
    const payload = await apiGet("/api/paper/readiness");
    host.innerHTML = renderPaperReadiness(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper readiness could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperReadiness(payload) {
  const candidate = payload.candidate || {};
  const summary = payload.summary || {};
  const next = payload.nextAction || {};
  const active = (candidate.activeSymbols || [])[0] || {};
  const tone = payload.status === "READY_FOR_PAPER_REVIEW" ? "positive" : payload.status === "BLOCKED" ? "negative" : "neutral";
  const rows = (payload.checks || []).map((check) => `
    <tr>
      <td>${escapeHtml(check.name || "-")}</td>
      <td class="${check.pass ? "positive" : check.severity === "BLOCK" ? "negative" : "neutral"}">${check.pass ? "yes" : "no"}</td>
      <td>${escapeHtml(check.severity || "-")}</td>
      <td>${escapeHtml(check.detail || "-")}</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Paper Readiness <span class="${tone}">${escapeHtml(payload.status || "UNKNOWN")}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Ready</span><strong>${payload.ready ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Blocking</span><strong>${summary.blockingIssues ?? 0}</strong></div>
      <div class="metric"><span>Warnings</span><strong>${summary.warnings ?? 0}</strong></div>
      <div class="metric"><span>Paper</span><strong>${summary.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${summary.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Validation</span><strong>${escapeHtml(summary.validationStatus || "-")}</strong></div>
      <div class="metric"><span>Stability</span><strong>${escapeHtml(summary.stabilityStatus || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <table class="trade-table">
      <thead><tr><th>Check</th><th>Pass</th><th>Severity</th><th>Detail</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="4">No readiness checks returned.</td></tr>`}</tbody>
    </table>
    ${(payload.warnings || []).length ? `<ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

async function loadPaperSimulationControl() {
  const host = document.querySelector("#paper-control-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper simulation control...</p>`;
    const payload = await apiGet("/api/paper/status");
    host.innerHTML = renderPaperSimulationControl(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper simulation control could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperSimulationControl(payload) {
  const candidate = payload.candidate || {};
  const readiness = payload.readiness || {};
  const next = readiness.nextAction || {};
  const summary = readiness.summary || {};
  const active = (candidate.activeSymbols || [])[0] || {};
  const tone = payload.paperEnabled ? "positive" : readiness.ready ? "positive" : readiness.status === "BLOCKED" ? "negative" : "neutral";
  return `
    <h3 class="modal-section-title">Paper Simulation Control <span class="${tone}">${payload.paperEnabled ? "PAPER ENABLED" : escapeHtml(readiness.status || "UNKNOWN")}</span></h3>
    <div class="paper-warning">Paper simulation only. No real trades. Real trading disabled.</div>
    <div class="metric-grid">
      <div class="metric"><span>Paper enabled</span><strong>${payload.paperEnabled ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Readiness</span><strong>${escapeHtml(readiness.status || "-")}</strong></div>
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Blocking</span><strong>${summary.blockingIssues ?? 0}</strong></div>
      <div class="metric"><span>Warnings</span><strong>${summary.warnings ?? 0}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
  `;
}

function renderPaperControlResult(payload, fallbackMessage) {
  const changed = (payload.changedFields || []).map((item) => `
    <tr><td>${escapeHtml(item.field || "-")}</td><td>${escapeHtml(formatDiffValue(item.current))}</td><td>${escapeHtml(formatDiffValue(item.preview))}</td></tr>
  `).join("");
  const readiness = payload.readiness || {};
  const candidate = payload.candidateConfig || payload.previewConfig || {};
  const active = (candidate.symbols || []).find((item) => item.mode === "active") || {};
  return `
    <p class="pane-status">${escapeHtml(payload.message || fallbackMessage)}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper enabled</span><strong>${payload.paperEnabled ?? payload.previewConfig?.enabled ?? "-"}</strong></div>
      <div class="metric"><span>Would enable</span><strong>${payload.wouldEnablePaper === undefined ? "-" : payload.wouldEnablePaper ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled || payload.paperRemainsRealOnlyFalse === false ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Readiness</span><strong>${escapeHtml(readiness.status || "-")}</strong></div>
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Backup</span><strong>${escapeHtml(payload.backupPath || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Field</th><th>Current</th><th>Preview</th></tr></thead>
      <tbody>${changed || `<tr><td colspan="3">No config fields changed.</td></tr>`}</tbody>
    </table>
    ${(payload.warnings || []).length ? `<ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

async function previewPaperEnable() {
  const host = document.querySelector("#paper-control-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Building paper enable preview...</p>`;
    const payload = await apiPost("/api/paper/enable-preview", {});
    host.innerHTML = renderPaperControlResult(payload, "Preview only; paper simulation was not enabled.");
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper enable preview failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function enablePaperSimulation() {
  const host = document.querySelector("#paper-control-panel");
  if (!host) return;
  const ok = window.confirm("Enable paper simulation for this candidate?\n\nPaper simulation only. No real trades will be placed.");
  if (!ok) return;
  try {
    host.innerHTML = `<p class="pane-status">Enabling paper simulation...</p>`;
    const payload = await apiPost("/api/paper/enable", {});
    host.innerHTML = renderPaperControlResult(payload, "Paper simulation enabled.");
    await refreshPaperLearningPanels();
    if (paperPanel && !paperPanel.hidden) await openPaperPanel();
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper enable failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function disablePaperSimulation() {
  const host = document.querySelector("#paper-control-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Disabling paper simulation...</p>`;
    const payload = await apiPost("/api/paper/disable", {});
    host.innerHTML = renderPaperControlResult(payload, "Paper simulation disabled.");
    await refreshPaperLearningPanels();
    if (paperPanel && !paperPanel.hidden) await openPaperPanel();
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper disable failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function loadPaperObservationReport() {
  const host = document.querySelector("#paper-observation-report-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper observation report...</p>`;
    const payload = await apiGet("/api/paper/observation-report");
    host.innerHTML = renderPaperObservationReport(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper observation report could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperObservationReport(payload) {
  const verdict = payload.verdict || {};
  const evidence = payload.evidence || {};
  const progress = payload.progress || {};
  const performance = payload.performance || {};
  const baseline = payload.baseline || {};
  const active = payload.activeMarket || {};
  const next = verdict.nextAction || {};
  const tone = verdict.status === "READY_FOR_REVIEW" ? "positive" : verdict.status === "PAUSE_RECOMMENDED" || payload.realTradingEnabled ? "negative" : verdict.status === "WATCH" ? "negative" : "neutral";
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const info = (payload.informationalWarnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const baselineText = baseline.available
    ? `PF ${baseline.expectedProfitFactor ?? "-"} · Return ${baseline.expectedReturnPct ?? "-"}% · Trades ${baseline.expectedTrades ?? "-"}`
    : "No baseline";
  const paperText = `PF ${performance.profitFactor ?? "-"} · Return ${performance.returnPct ?? "-"}% · Drawdown ${performance.maxDrawdownPct ?? "-"}%`;
  return `
    <h3 class="modal-section-title">Paper Observation Report <span class="${tone}">${escapeHtml(verdict.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(verdict.title || "Paper observation")}</strong> ${escapeHtml(verdict.summary || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Active market</span><strong>${escapeHtml(active.symbol || "-")} ${escapeHtml(active.timeframe || "")}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Tick readiness</span><strong>${escapeHtml(active.tickReadinessStatus || "-")}</strong></div>
      <div class="metric"><span>Session hours</span><strong>${evidence.sessionAgeHours ?? 0} / ${progress.minSessionHours ?? "-"}</strong></div>
      <div class="metric"><span>Ticks</span><strong>${evidence.ticksObserved ?? 0} / ${progress.minPaperTicks ?? "-"}</strong></div>
      <div class="metric"><span>Closed trades</span><strong>${evidence.closedTrades ?? 0} / ${progress.minClosedTrades ?? "-"}</strong></div>
      <div class="metric"><span>Signals</span><strong>${evidence.signalsObserved ?? 0}</strong></div>
      <div class="metric"><span>Open positions</span><strong>${evidence.openPositions ?? 0}</strong></div>
      <div class="metric"><span>Active warnings</span><strong>${evidence.activeWarnings ?? 0}</strong></div>
      <div class="metric"><span>Stop rules</span><strong>${escapeHtml(evidence.stopRulesStatus || "-")}</strong></div>
      <div class="metric"><span>Targets</span><strong>${escapeHtml(evidence.observationTargetStatus || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <tbody>
        <tr><th>Next action</th><td><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</td></tr>
        <tr><th>Remaining</th><td>${progress.remainingSessionHours ?? 0}h · ${progress.remainingPaperTicks ?? 0} tick(s) · ${progress.remainingClosedTrades ?? 0} closed trade(s)</td></tr>
        <tr><th>Paper performance</th><td>${escapeHtml(paperText)}</td></tr>
        <tr><th>Baseline</th><td>${escapeHtml(baselineText)}</td></tr>
      </tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
    ${info ? `<ul class="modal-note-list">${info}</ul>` : ""}
  `;
}

async function loadPaperSignalDiagnostics() {
  const host = document.querySelector("#paper-signal-diagnostics-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading active signal diagnostics...</p>`;
    const payload = await apiGet("/api/paper/active-signal-diagnostics");
    host.innerHTML = renderPaperSignalDiagnostics(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Active signal diagnostics could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperSignalDiagnostics(payload) {
  const diagnostic = payload.diagnostics || {};
  const active = payload.activeMarket || {};
  const latest = payload.latestCandle || {};
  const snapshot = diagnostic.indicatorSnapshot || {};
  const position = diagnostic.positionState || {};
  const next = payload.nextAction || {};
  const signal = diagnostic.signal || "UNKNOWN";
  const tone = ["BUY", "SHORT", "EXIT"].includes(signal) ? "positive" : payload.ok === false ? "negative" : "neutral";
  const checks = (diagnostic.checks || []).slice(0, 8).map((check) => `
    <tr>
      <td>${escapeHtml(check.name || "-")}</td>
      <td class="${check.pass === true ? "positive" : check.pass === false ? "negative" : "neutral"}">${check.pass === null || check.pass === undefined ? "n/a" : check.pass ? "pass" : "block"}</td>
      <td><code>${escapeHtml(compactJson(check.value ?? "-"))}</code></td>
      <td>${escapeHtml(check.threshold || "-")}</td>
    </tr>
  `).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Active Signal Diagnostics <span class="${tone}">${escapeHtml(signal)}</span></h3>
    <p class="modal-note">${escapeHtml(diagnostic.reason || payload.error || "No diagnostic reason returned.")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Active market</span><strong>${escapeHtml(active.symbol || "-")} ${escapeHtml(active.timeframe || "")}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Latest candle</span><strong>${escapeHtml(latest.isoTime || "-")}</strong></div>
      <div class="metric"><span>Close</span><strong>${latest.close ?? "-"}</strong></div>
      <div class="metric"><span>Position</span><strong>${position.hasOpenPosition ? escapeHtml(position.side || "open") : "flat"}</strong></div>
      <div class="metric"><span>Next</span><strong>${escapeHtml(next.action || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <tbody>
        <tr><th>Next action</th><td><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</td></tr>
        <tr><th>Snapshot</th><td>Close ${snapshot.close ?? "-"} · EMA fast ${snapshot.emaFast ?? "-"} · EMA slow ${snapshot.emaSlow ?? "-"} · EMA trend ${snapshot.emaTrend ?? "-"} · ATR ${snapshot.atr ?? "-"} · RSI ${snapshot.rsi ?? "-"}</td></tr>
      </tbody>
    </table>
    <table class="trade-table">
      <thead><tr><th>Check</th><th>Status</th><th>Value</th><th>Threshold</th></tr></thead>
      <tbody>${checks || `<tr><td colspan="4">No checks returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadPaperForwardSignalDiagnostics() {
  const host = document.querySelector("#paper-forward-signal-diagnostics-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading forward signal diagnostics...</p>`;
    const payload = await apiGet("/api/paper/forward-signal-diagnostics");
    host.innerHTML = renderPaperForwardSignalDiagnostics(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Forward signal diagnostics could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperForwardSignalDiagnostics(payload) {
  const verdict = payload.verdict || {};
  const next = verdict.nextAction || {};
  const forward = payload.forward || {};
  const expected = payload.historicalExpectation || {};
  const latest = payload.latestSignalDiagnostics || {};
  const active = payload.activeMarket || {};
  const tone = verdict.status === "NORMAL_QUIET" || verdict.status === "ACTIVE" ? "positive" : verdict.status === "SUSPICIOUSLY_QUIET" || verdict.status === "BLOCKED" ? "negative" : "neutral";
  const blockers = Array.isArray(latest.blockers) ? latest.blockers.slice(0, 8).map((item) => `<li>${escapeHtml(typeof item === "string" ? item : compactJson(item))}</li>`).join("") : "";
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Forward Signal Diagnostics <span class="${tone}">${escapeHtml(verdict.status || "UNKNOWN")}</span></h3>
    <p class="modal-note">${escapeHtml(verdict.summary || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Active market</span><strong>${escapeHtml(active.symbol || "-")} ${escapeHtml(active.timeframe || "")}</strong></div>
      <div class="metric"><span>Useful ticks</span><strong>${forward.usefulTicks ?? 0}</strong></div>
      <div class="metric"><span>Signals observed</span><strong>${forward.signalsObserved ?? 0}</strong></div>
      <div class="metric"><span>Expected events</span><strong>${formatNumber(expected.expectedEventsForObservedTicks, 2)}</strong></div>
      <div class="metric"><span>Historical trades/mo</span><strong>${formatNumber(expected.tradesPerMonth, 2)}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    <table class="trade-table">
      <tbody>
        <tr><th>Next action</th><td><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</td></tr>
        <tr><th>Historical baseline</th><td>${expected.historicalTrades ?? 0} trade(s) over ${escapeHtml(expected.period || "-")} · ${formatNumber(expected.expectedEventsPerUsefulTick, 4)} expected event(s) per useful tick</td></tr>
        <tr><th>Latest signal</th><td>${escapeHtml(latest.signal || "-")} · ${escapeHtml(latest.reason || "")}</td></tr>
      </tbody>
    </table>
    ${blockers ? `<p class="modal-note"><strong>Current blockers</strong></p><ul class="backtest-warnings">${blockers}</ul>` : ""}
    ${warnings ? `<p class="modal-note"><strong>Warnings</strong></p><ul class="backtest-warnings">${warnings}</ul>` : ""}
    <p class="modal-note">This panel explains paper-only signal frequency. It never runs a paper tick, changes config, or recommends real trading.</p>
  `;
}

async function loadResearchSignalReplayReport() {
  const host = document.querySelector("#research-signal-replay-report-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading signal replay report...</p>`;
    const payload = await apiGet("/api/research/signal-replay-report");
    host.innerHTML = renderResearchSignalReplayReport(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Signal replay report could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchSignalReplayReport(payload) {
  const summary = payload.summary || {};
  const verdict = payload.verdict || {};
  const next = verdict.nextAction || {};
  const search = payload.search || {};
  const tone = verdict.status === "SIGNALS_PRESENT" ? "positive" : verdict.status === "NEAR_MISSES_ONLY" ? "neutral" : "neutral";
  const candleRows = (payload.recentCandles || []).slice(-12).map((row) => `
    <tr>
      <td>${escapeHtml(row.time || "-")}</td>
      <td>${formatNumber(row.close)}</td>
      <td>${escapeHtml(row.signal || "-")}</td>
      <td>${escapeHtml((row.blockers || []).join(", ") || "-")}</td>
      <td>${escapeHtml(row.reason || "-")}</td>
    </tr>
  `).join("");
  const nearRows = (payload.nearMisses || []).slice(-8).map((row) => `
    <tr>
      <td>${escapeHtml(row.time || "-")}</td>
      <td>${formatNumber(row.close)}</td>
      <td>${formatNumber(row.nearMissScore)}</td>
      <td>${escapeHtml((row.failedBlockers || []).join(", ") || "-")}</td>
    </tr>
  `).join("");
  const tradeRows = (payload.recentTradeMarkers || []).slice(-8).map((trade) => `
    <tr>
      <td>${escapeHtml(trade.entryTime || "-")}</td>
      <td>${escapeHtml(trade.exitTime || "-")}</td>
      <td>${escapeHtml(trade.side || "-")}</td>
      <td>${formatNumber(trade.entryPrice)}</td>
      <td>${formatNumber(trade.exitPrice)}</td>
      <td class="${Number(trade.returnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(trade.returnPct)}%</td>
    </tr>
  `).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Signal Replay Report <span class="${tone}">${escapeHtml(verdict.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(search.strategy || "-")} ${escapeHtml(search.symbol || "-")} ${escapeHtml(search.timeframe || "-")}</strong> ${escapeHtml(verdict.summary || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Candles reviewed</span><strong>${summary.candlesReviewed ?? 0}</strong></div>
      <div class="metric"><span>Signal candles</span><strong>${summary.signalCandles ?? 0}</strong></div>
      <div class="metric"><span>Hold candles</span><strong>${summary.holdCandles ?? 0}</strong></div>
      <div class="metric"><span>Near misses</span><strong>${summary.nearMisses ?? 0}</strong></div>
      <div class="metric"><span>Trade markers</span><strong>${summary.tradeMarkers ?? 0}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    <table class="trade-table"><tbody><tr><th>Next action</th><td><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</td></tr></tbody></table>
    <table class="trade-table">
      <thead><tr><th>Recent candle</th><th>Close</th><th>Signal</th><th>Blockers</th><th>Reason</th></tr></thead>
      <tbody>${candleRows || `<tr><td colspan="5">No recent candles returned.</td></tr>`}</tbody>
    </table>
    <table class="trade-table">
      <thead><tr><th>Near miss</th><th>Close</th><th>Score</th><th>Failed blockers</th></tr></thead>
      <tbody>${nearRows || `<tr><td colspan="4">No near misses returned.</td></tr>`}</tbody>
    </table>
    <table class="trade-table">
      <thead><tr><th>Entry</th><th>Exit</th><th>Side</th><th>Entry price</th><th>Exit price</th><th>Return</th></tr></thead>
      <tbody>${tradeRows || `<tr><td colspan="6">No trade markers returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
    <p class="modal-note">Replay is read-only and uses existing backtest/diagnostic paths. It does not change strategy logic or paper state.</p>
  `;
}

async function loadResearchBlockerAnalytics() {
  const host = document.querySelector("#research-blocker-analytics-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading strategy blocker analytics...</p>`;
    const payload = await apiGet("/api/research/blocker-analytics");
    host.innerHTML = renderResearchBlockerAnalytics(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Strategy blocker analytics could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchBlockerAnalytics(payload) {
  const search = payload.search || {};
  const summary = payload.summary || {};
  const recommendation = summary.recommendation || {};
  const candidate = payload.candidate || {};
  const active = (candidate.activeSymbols || [])[0] || {};
  const blockers = (payload.blockers || []).slice(0, 10).map((row) => {
    const tone = row.severity === "HIGH" ? "negative" : row.severity === "MEDIUM" ? "neutral" : "positive";
    return `
      <tr>
        <td>${escapeHtml(row.name || "-")}</td>
        <td>${row.count ?? 0}</td>
        <td>${formatNumber(row.pctOfCandles)}%</td>
        <td>${formatNumber(row.pctOfHoldCandles)}%</td>
        <td>${row.recentCount ?? 0}</td>
        <td class="${tone}">${escapeHtml(row.severity || "-")}</td>
        <td>${escapeHtml(row.detail || "-")}</td>
      </tr>
    `;
  }).join("");
  const recent = (payload.recentCandles || []).slice(-10).map((row) => `
    <tr>
      <td>${escapeHtml(row.time || "-")}</td>
      <td>${formatNumber(row.close)}</td>
      <td>${escapeHtml(row.signal || "-")}</td>
      <td>${escapeHtml((row.blockers || []).join(", ") || "-")}</td>
      <td>${escapeHtml(row.reason || "-")}</td>
    </tr>
  `).join("");
  const nearMisses = (payload.nearMisses || []).slice(-8).map((row) => `
    <tr>
      <td>${escapeHtml(row.time || "-")}</td>
      <td>${formatNumber(row.close)}</td>
      <td>${formatNumber(row.nearMissScore)}</td>
      <td>${escapeHtml((row.failedBlockers || []).join(", ") || "-")}</td>
      <td>${escapeHtml(row.detail || "-")}</td>
    </tr>
  `).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Strategy Blocker Analytics <span class="neutral">${escapeHtml(recommendation.action || "OBSERVE")}</span></h3>
    <p class="modal-note"><strong>Active:</strong> ${escapeHtml(candidate.strategy || "-")} ${escapeHtml(active.symbol || search.symbol || "-")} ${escapeHtml(active.interval || search.timeframe || "")}. ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Market</span><strong>${escapeHtml(search.symbol || "-")} ${escapeHtml(search.timeframe || "-")}</strong></div>
      <div class="metric"><span>Strategy</span><strong>${escapeHtml(search.strategy || "-")}</strong></div>
      <div class="metric"><span>Candles</span><strong>${summary.candlesAnalyzed ?? 0}</strong></div>
      <div class="metric"><span>Trades</span><strong>${summary.tradeCount ?? 0}</strong></div>
      <div class="metric"><span>Signal rate</span><strong>${formatNumber(summary.signalRatePct)}%</strong></div>
      <div class="metric"><span>Signals/month</span><strong>${formatNumber(summary.approximateSignalsPerMonth)}</strong></div>
      <div class="metric"><span>Main blocker</span><strong>${escapeHtml(summary.mainBlocker || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Blocker</th><th>Count</th><th>% Candles</th><th>% Holds</th><th>Recent</th><th>Severity</th><th>Detail</th></tr></thead>
      <tbody>${blockers || `<tr><td colspan="7">No blocker rows returned.</td></tr>`}</tbody>
    </table>
    <table class="trade-table">
      <thead><tr><th>Recent candle</th><th>Close</th><th>Signal</th><th>Blockers</th><th>Reason</th></tr></thead>
      <tbody>${recent || `<tr><td colspan="5">No recent candle diagnostics returned.</td></tr>`}</tbody>
    </table>
    <table class="trade-table">
      <thead><tr><th>Near miss</th><th>Close</th><th>Score</th><th>Failed blockers</th><th>Detail</th></tr></thead>
      <tbody>${nearMisses || `<tr><td colspan="5">No near misses returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchSnapshotExport() {
  const host = document.querySelector("#research-snapshot-export-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Building research snapshot...</p>`;
    const payload = await apiGet("/api/research/snapshot-export");
    host.innerHTML = renderResearchSnapshotExport(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Research snapshot could not load: ${escapeHtml(error.message)}</p>`;
  }
}

async function exportResearchSnapshotMarkdown() {
  const host = document.querySelector("#research-snapshot-export-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Exporting markdown snapshot...</p>`;
    const payload = await apiGet("/api/research/snapshot-export?format=markdown&save=true");
    host.innerHTML = renderResearchSnapshotExport(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Markdown snapshot could not export: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchSnapshotExport(payload) {
  const candidate = payload.candidate || {};
  const verdict = payload.verdict || {};
  const next = verdict.nextAction || {};
  const executive = payload.executiveSummary || {};
  const evidence = payload.evidence || {};
  const activity = (evidence.activity || {}).activeRow || {};
  const leaderboard = evidence.leaderboard || {};
  const fee = evidence.feeSlippageStress || {};
  const walk = evidence.walkForward || {};
  const regime = evidence.regimeBreakdown || {};
  const signal = evidence.signalDiagnostics || {};
  const paper = evidence.paperObservation || {};
  const strengths = (payload.strengths || []).slice(0, 6).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const weaknesses = (payload.weaknesses || []).slice(0, 6).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const risks = (payload.risks || []).slice(0, 6).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const recommendations = (payload.recommendations || []).slice(0, 6).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const warnings = (payload.warnings || []).slice(0, 8).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const markdownPreview = payload.markdown ? `<pre class="json-preview">${escapeHtml(payload.markdown.slice(0, 1600))}</pre>` : "";
  return `
    <h3 class="modal-section-title">Research Snapshot Export <span class="neutral">${escapeHtml(verdict.status || payload.format || "SNAPSHOT")}</span></h3>
    <p class="modal-note"><strong>Candidate:</strong> ${escapeHtml(candidate.strategy || "-")} ${escapeHtml(candidate.symbol || "-")} ${escapeHtml(candidate.timeframe || "-")}. ${escapeHtml(verdict.summary || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Generated</span><strong>${escapeHtml(payload.generatedAt || "-")}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Next action</span><strong>${escapeHtml(next.action || executive.paperRecommendation || "-")}</strong></div>
      <div class="metric"><span>Leaderboard rank</span><strong>${leaderboard.activeCandidateRank ?? "-"}</strong></div>
      <div class="metric"><span>Activity</span><strong>${escapeHtml(activity.status || "-")} PF ${formatNumber(activity.profitFactor)}</strong></div>
      <div class="metric"><span>Fee stress</span><strong>${escapeHtml(fee.status || "-")}</strong></div>
      <div class="metric"><span>Walk-forward</span><strong>${escapeHtml((walk.stability || {}).status || "-")}</strong></div>
      <div class="metric"><span>Regime</span><strong>${escapeHtml(regime.dependencyStatus || "-")}</strong></div>
      <div class="metric"><span>Signal</span><strong>${escapeHtml(signal.signal || "-")}</strong></div>
      <div class="metric"><span>Paper trades</span><strong>${paper.included ? ((paper.evidence || {}).closedTrades ?? 0) : "not included"}</strong></div>
      <div class="metric"><span>Saved path</span><strong>${escapeHtml(payload.savedPath || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <tbody>
        <tr><th>Current decision</th><td>${escapeHtml(executive.currentDecision || verdict.status || "-")}</td></tr>
        <tr><th>Safety</th><td>Real trading readiness: ${escapeHtml(executive.realTradingReadiness || "NOT_READY")}</td></tr>
        <tr><th>Next reason</th><td>${escapeHtml(next.reason || "-")}</td></tr>
      </tbody>
    </table>
    <div class="research-grid">
      <div>
        <h4>Strengths</h4>
        <ul class="backtest-warnings">${strengths || "<li>No strengths recorded.</li>"}</ul>
      </div>
      <div>
        <h4>Weaknesses</h4>
        <ul class="backtest-warnings">${weaknesses || "<li>No weaknesses recorded.</li>"}</ul>
      </div>
      <div>
        <h4>Risks</h4>
        <ul class="backtest-warnings">${risks || "<li>No risks recorded.</li>"}</ul>
      </div>
      <div>
        <h4>Recommendations</h4>
        <ul class="backtest-warnings">${recommendations || "<li>No recommendations recorded.</li>"}</ul>
      </div>
    </div>
    ${markdownPreview}
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadPaperCandidateComparison() {
  const host = document.querySelector("#paper-candidate-comparison-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading candidate timeframe comparison...</p>`;
    const payload = await apiGet("/api/paper/candidate-comparison");
    host.innerHTML = renderPaperCandidateComparison(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Candidate comparison could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperCandidateComparison(payload) {
  const active = payload.activePaperCandidate || {};
  const activeMarket = (active.activeSymbols || [])[0] || {};
  const recommendation = payload.recommendation || {};
  const rows = (payload.rows || []).map((row) => {
    const tone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    const flags = [];
    if (row.comparableToActive) flags.push("active");
    if (row.diagnostics?.moreActiveThanCurrent) flags.push("more active");
    if (row.diagnostics?.enoughTrades) flags.push("enough trades");
    return `
      <tr>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td class="${tone}">${escapeHtml(row.status || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.winRate)}%</td>
        <td>${formatNumber(row.score)}</td>
        <td>${escapeHtml(flags.join(", ") || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Candidate Timeframe Comparison <span class="neutral">${escapeHtml(recommendation.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Active:</strong> ${escapeHtml(active.strategy || "-")} ${escapeHtml(activeMarket.symbol || "-")} ${escapeHtml(activeMarket.interval || "")}. ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Rows</span><strong>${payload.rows?.length || 0}</strong></div>
      <div class="metric"><span>Strategy</span><strong>${escapeHtml(payload.request?.strategy || "-")}</strong></div>
      <div class="metric"><span>Period</span><strong>${escapeHtml(payload.request?.period || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Market</th><th>Status</th><th>Trades</th><th>PF</th><th>Return</th><th>DD</th><th>Win</th><th>Score</th><th>Notes</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="9">No comparison rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadPaperFastDiscovery() {
  const host = document.querySelector("#paper-fast-discovery-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading fast candidate discovery...</p>`;
    const payload = await apiGet("/api/paper/discover-fast-candidate");
    host.innerHTML = renderPaperFastDiscovery(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Fast candidate discovery could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperFastDiscovery(payload) {
  const search = payload.search || {};
  const best = payload.bestCandidate || {};
  const recommendation = payload.recommendation || {};
  const rows = (payload.rows || []).map((row) => {
    const tone = row.qualityStatus === "PASS" ? "positive" : row.qualityStatus === "WARN" ? "neutral" : "negative";
    return `
      <tr>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td class="${tone}">${escapeHtml(row.qualityStatus || row.status || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.winRate)}%</td>
        <td>${formatNumber(row.score)}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const bestText = payload.bestCandidate
    ? `${best.symbol} ${best.timeframe} PF ${best.profitFactor} Return ${best.totalReturnPct}% Trades ${best.trades}`
    : "No reviewable fast candidate";
  return `
    <h3 class="modal-section-title">Fast Candidate Discovery <span class="neutral">${escapeHtml(recommendation.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(bestText)}</strong> ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Symbols</span><strong>${escapeHtml((search.symbols || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Timeframes</span><strong>${escapeHtml((search.timeframes || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Strategy</span><strong>${escapeHtml(search.strategy || "-")}</strong></div>
      <div class="metric"><span>Max combos</span><strong>${search.maxCombos ?? "-"}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Market</th><th>Quality</th><th>Trades</th><th>PF</th><th>Return</th><th>DD</th><th>Win</th><th>Score</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="8">No discovery rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchCandidateLeaderboard() {
  const host = document.querySelector("#research-candidate-leaderboard-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading research candidate leaderboard...</p>`;
    const payload = await apiGet("/api/research/candidate-leaderboard");
    host.innerHTML = renderResearchCandidateLeaderboard(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Research candidate leaderboard could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchCandidateLeaderboard(payload) {
  const search = payload.search || {};
  const summary = payload.summary || {};
  const recommendation = summary.recommendation || {};
  const best = summary.bestOverall || {};
  const active = summary.activeCandidate || {};
  const rows = (payload.rows || []).slice(0, 12).map((row) => {
    const tone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    const activeFlag = row.isActivePaperCandidate ? "yes" : "";
    return `
      <tr>
        <td>${row.rank ?? "-"}</td>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td class="${tone}">${escapeHtml(row.status || "-")}</td>
        <td>${activeFlag}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.tradesPerMonth)}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.score)}</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const bestText = best.symbol ? `${best.strategy} ${best.symbol} ${best.timeframe} PF ${best.profitFactor} Return ${best.totalReturnPct}%` : "-";
  return `
    <h3 class="modal-section-title">Research Candidate Leaderboard <span class="neutral">${escapeHtml(recommendation.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Best:</strong> ${escapeHtml(bestText)}. ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Active rank</span><strong>${summary.activeCandidateRank ?? "-"}</strong></div>
      <div class="metric"><span>PASS/WARN</span><strong>${summary.passCount ?? 0}</strong></div>
      <div class="metric"><span>FAIL/ERROR</span><strong>${summary.failCount ?? 0}</strong></div>
      <div class="metric"><span>Rows</span><strong>${payload.rows?.length || 0}</strong></div>
      <div class="metric"><span>Symbols</span><strong>${escapeHtml((search.symbols || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Timeframes</span><strong>${escapeHtml((search.timeframes || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Active</span><strong>${active.symbol ? `${escapeHtml(active.symbol)} ${escapeHtml(active.timeframe || "")}` : "-"}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Rank</th><th>Strategy</th><th>Market</th><th>Status</th><th>Active</th><th>Trades</th><th>/Month</th><th>PF</th><th>Return</th><th>DD</th><th>Score</th><th>Reason</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="12">No leaderboard rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchCampaignRunner() {
  const host = document.querySelector("#research-campaign-runner-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Running read-only research campaign...</p>`;
    const payload = await apiGet("/api/research/campaign-runner");
    host.innerHTML = renderResearchCampaignRunner(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Research campaign could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchCampaignRunner(payload) {
  const search = payload.search || {};
  const modules = payload.modules || {};
  const stability = modules.stabilityFirstSearch || {};
  const stabilitySummary = stability.summary || {};
  const recommendation = payload.recommendation || {};
  const active = payload.activePaperCandidate || {};
  const bestResearched = stabilitySummary.bestResearchedCandidate || {};
  const bestStable = stabilitySummary.bestStableCandidate || {};
  const bestEligible = stabilitySummary.bestEligibleChallenger || {};
  const topRows = ((stabilitySummary.topCandidates || [])).slice(0, 8).map((row) => {
    const tone = row.eligibilityStatus === "CHALLENGER_ELIGIBLE" ? "positive" : row.tier === "STABILITY_WATCH" ? "neutral" : "negative";
    return `
      <tr>
        <td>${row.rank ?? "-"}</td>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td class="${tone}">${escapeHtml(row.tier || "-")}</td>
        <td>${escapeHtml(row.eligibilityStatus || "-")}</td>
        <td>${formatNumber(row.stabilityScore)}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${(row.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct || 0)}%</td>
        <td>${row.foldPassCount ?? "-"}</td>
        <td>${row.negativeFoldCount ?? "-"}</td>
        <td>${formatNumber(row.returnConcentrationPct)}%</td>
        <td>${escapeHtml(row.stressStatus || "-")}</td>
      </tr>
    `;
  }).join("");
  const validationRows = (modules.deepValidation || []).map((item) => {
    const candidate = item.candidate || {};
    return `
      <tr>
        <td>${escapeHtml(candidate.strategy || "-")}</td>
        <td>${escapeHtml(candidate.symbol || "-")} ${escapeHtml(candidate.timeframe || "-")}</td>
        <td>${escapeHtml(item.feeSlippageStress?.status || "-")}</td>
        <td>${escapeHtml(item.walkForward?.stability?.status || "-")}</td>
        <td>${escapeHtml(item.regimeBreakdown?.dependencyStatus || "-")}</td>
        <td>${escapeHtml((item.warnings || []).slice(0, 2).join("; ") || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).slice(0, 8).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const bestText = bestResearched.strategy ? `${bestResearched.strategy} ${bestResearched.symbol} ${bestResearched.timeframe} score ${bestResearched.stabilityScore ?? "-"}` : "none";
  const stableText = bestStable.strategy ? `${bestStable.strategy} ${bestStable.symbol} ${bestStable.timeframe}` : "none";
  const eligibleText = bestEligible.strategy ? `${bestEligible.strategy} ${bestEligible.symbol} ${bestEligible.timeframe}` : "none";
  return `
    <h3 class="modal-section-title">Research Campaign Runner <span class="neutral">${escapeHtml(recommendation.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Best researched:</strong> ${escapeHtml(bestText)}. <strong>Best stable:</strong> ${escapeHtml(stableText)}. <strong>Best eligible:</strong> ${escapeHtml(eligibleText)}. ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Active</span><strong>${active.strategy ? `${escapeHtml(active.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Symbols</span><strong>${escapeHtml((search.symbols || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Timeframes</span><strong>${escapeHtml((search.timeframes || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Strategies</span><strong>${escapeHtml(search.strategies || "-")}</strong></div>
      <div class="metric"><span>Raw combos</span><strong>${stabilitySummary.search?.rawCombosEvaluated ?? "-"}</strong></div>
      <div class="metric"><span>Chronological</span><strong>${stabilitySummary.search?.candidatesChronologicallyTested ?? "-"}</strong></div>
      <div class="metric"><span>Validate top</span><strong>${search.validateTop ?? 0}</strong></div>
      <div class="metric"><span>Saved</span><strong>${escapeHtml(payload.savedPath || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Rank</th><th>Strategy</th><th>Market</th><th>Tier</th><th>Eligibility</th><th>Stability</th><th>Trades</th><th>PF</th><th>Return</th><th>Folds</th><th>Neg</th><th>Concentration</th><th>Stress</th></tr></thead>
      <tbody>${topRows || `<tr><td colspan="13">No campaign candidates returned.</td></tr>`}</tbody>
    </table>
    <table class="trade-table">
      <thead><tr><th>Strategy</th><th>Market</th><th>Cost Stress</th><th>Walk-Forward</th><th>Regime</th><th>Warnings</th></tr></thead>
      <tbody>${validationRows || `<tr><td colspan="6">No deep validation rows requested.</td></tr>`}</tbody>
    </table>
    <p class="modal-note">Manual research only. This campaign does not promote candidates, write config, run paper ticks, change paper state, or touch real trading.</p>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchAutopilot(action = "status") {
  const host = document.querySelector("#research-autopilot-panel");
  if (!host) return;
  const labels = {
    status: "Loading research autopilot status...",
    plan: "Planning bounded research jobs...",
    runNext: "Running one queued research job...",
    runBatch: "Running a small research batch...",
    summary: "Building research autopilot summary...",
    journal: "Building research autopilot journal...",
  };
  try {
    host.innerHTML = `<p class="pane-status">${labels[action] || labels.status}</p>`;
    let payload;
    if (action === "plan") payload = await apiPost("/api/research/autopilot/plan", researchAutopilotPlanOptions());
    else if (action === "runNext") payload = await apiPost("/api/research/autopilot/run-next", {});
    else if (action === "runBatch") payload = await apiPost("/api/research/autopilot/run-batch", { maxJobs: 3 });
    else if (action === "summary") payload = await apiGet("/api/research/autopilot/summary");
    else if (action === "journal") payload = await apiGet("/api/research/autopilot/journal");
    else payload = await apiGet("/api/research/autopilot/status");
    host.innerHTML = renderResearchAutopilot(payload, action);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Research autopilot could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function researchAutopilotPlanOptions() {
  const mode = document.querySelector("#research-autopilot-mode")?.value || "balanced";
  const includeCooled = Boolean(document.querySelector("#research-autopilot-include-cooled")?.checked);
  const forceStrategy = (document.querySelector("#research-autopilot-force-strategy")?.value || "").trim();
  const forceBranch = (document.querySelector("#research-autopilot-force-branch")?.value || "").trim();
  const rawMaxJobs = Number.parseInt(document.querySelector("#research-autopilot-max-jobs")?.value || "5", 10);
  const maxJobs = Math.max(1, Math.min(Number.isFinite(rawMaxJobs) ? rawMaxJobs : 5, 20));
  return {
    planningMode: ["conservative", "balanced", "exploratory"].includes(mode) ? mode : "balanced",
    includeCooled,
    forceStrategy,
    forceBranch,
    maxJobs,
  };
}

function formatAutopilotGate(gate) {
  if (!gate) return "-";
  if (typeof gate === "string") return gate;
  return [gate.name, gate.detail].filter(Boolean).join(": ") || "-";
}

function renderAutopilotJob(job) {
  const strategies = job.strategies || (job.strategy ? [job.strategy] : []);
  const symbols = job.symbols || (job.symbol ? [job.symbol] : []);
  const timeframes = job.timeframes || (job.timeframe ? [job.timeframe] : []);
  const evidence = job.previousEvidenceSummary || {};
  const gates = (evidence.failedGates || []).slice(0, 5).map((gate) => `<li>${escapeHtml(formatAutopilotGate(gate))}</li>`).join("");
  const result = job.resultSummary || {};
  const sourceLabel = {
    rare_lower_timeframe: "Rare lower-timeframe follow-up",
    rare_symbol_expansion: "Rare symbol expansion",
    rare_period_confirmation: "Rare period confirmation",
    broad_search: "Broad safe search",
    eligible_confirmation: "Eligible confirmation",
    forced_branch: "Forced branch",
    seed: "Initial seed scan",
  }[job.generatedBy] || job.generatedBy || "-";
  return `
    <details class="paper-validation-result">
      <summary><strong>${escapeHtml(job.status || "QUEUED")}</strong> ${escapeHtml(strategies.join(", ") || "-")} ${escapeHtml(symbols.join(", ") || "-")} ${escapeHtml(timeframes.join(", ") || "-")} <span class="neutral">${escapeHtml(sourceLabel)}</span></summary>
      <div class="metric-grid">
        <div class="metric"><span>Job ID</span><strong>${escapeHtml(job.jobId || "-")}</strong></div>
        <div class="metric"><span>Status</span><strong>${escapeHtml(job.status || "QUEUED")}</strong></div>
        <div class="metric"><span>Priority</span><strong>${job.priority ?? "-"}</strong></div>
        <div class="metric"><span>Generated by</span><strong>${escapeHtml(job.generatedBy || "-")}</strong></div>
        <div class="metric"><span>Strategies</span><strong>${escapeHtml(strategies.join(", ") || "-")}</strong></div>
        <div class="metric"><span>Symbols</span><strong>${escapeHtml(symbols.join(", ") || "-")}</strong></div>
        <div class="metric"><span>Timeframes</span><strong>${escapeHtml(timeframes.join(", ") || "-")}</strong></div>
        <div class="metric"><span>Period</span><strong>${escapeHtml(job.period || "-")}</strong></div>
        <div class="metric"><span>Max combos</span><strong>${job.maxCombosPerStrategy ?? "-"}</strong></div>
        <div class="metric"><span>Top N</span><strong>${job.topN ?? "-"}</strong></div>
        <div class="metric"><span>Stress</span><strong>${job.includeStress ? "yes" : "no"}</strong></div>
        <div class="metric"><span>Recent</span><strong>${job.includeRecentWindows ? "yes" : "no"}</strong></div>
        <div class="metric"><span>Repro</span><strong>${job.includeReproAudit ? "yes" : "no"}</strong></div>
        <div class="metric"><span>Timeout</span><strong>${job.timeoutSeconds ?? "-"}</strong></div>
        <div class="metric"><span>Parent</span><strong>${escapeHtml(job.parentJobId || "-")}</strong></div>
        <div class="metric"><span>Created</span><strong>${escapeHtml(job.createdAt || "-")}</strong></div>
        <div class="metric"><span>Started</span><strong>${escapeHtml(job.startedAt || "-")}</strong></div>
        <div class="metric"><span>Finished</span><strong>${escapeHtml(job.finishedAt || "-")}</strong></div>
        <div class="metric"><span>Saved</span><strong>${escapeHtml(job.savedPath || result.savedPath || "-")}</strong></div>
        <div class="metric"><span>Result code</span><strong>${job.resultStatusCode ?? "-"}</strong></div>
      </div>
      <p class="modal-note"><strong>Reason:</strong> ${escapeHtml(job.reason || "-")}</p>
      <p class="modal-note"><strong>Result:</strong> ${escapeHtml(result.recommendation?.action || result.recommendation?.reason || job.error || "-")}</p>
      <h4 class="modal-section-title">Why This Job Exists</h4>
      <div class="metric-grid">
        <div class="metric"><span>Branch</span><strong>${escapeHtml(evidence.branchKey || "-")}</strong></div>
        <div class="metric"><span>Strategy</span><strong>${escapeHtml(evidence.strategy || "-")}</strong></div>
        <div class="metric"><span>Symbol</span><strong>${escapeHtml(evidence.symbol || "-")}</strong></div>
        <div class="metric"><span>Timeframe</span><strong>${escapeHtml(evidence.timeframe || "-")}</strong></div>
        <div class="metric"><span>Period</span><strong>${escapeHtml(evidence.period || "-")}</strong></div>
        <div class="metric"><span>PF</span><strong>${formatNumber(evidence.profitFactor)}</strong></div>
        <div class="metric"><span>Return</span><strong>${formatSigned(evidence.totalReturnPct || 0)}%</strong></div>
        <div class="metric"><span>Trades</span><strong>${evidence.fullTrades ?? "-"}</strong></div>
        <div class="metric"><span>Category</span><strong>${escapeHtml(evidence.reasonCategory || "-")}</strong></div>
        <div class="metric"><span>Source</span><strong>${escapeHtml(evidence.sourceReport || "-")}</strong></div>
      </div>
      ${gates ? `<ul class="backtest-warnings">${gates}</ul>` : `<p class="modal-note">No parent failed gates recorded.</p>`}
    </details>
  `;
}

function renderAutopilotBranch(row) {
  return `
    <tr>
      <td>${escapeHtml(row.reasonCategory || "-")}</td>
      <td>${escapeHtml(row.strategy || "-")}</td>
      <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
      <td>${escapeHtml(row.period || "-")}</td>
      <td>${row.fullTrades ?? "-"}</td>
      <td>${formatNumber(row.profitFactor)}</td>
      <td class="${(row.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct || 0)}%</td>
      <td>${row.negativeFolds ?? "-"}</td>
      <td>${escapeHtml(row.stressStatus || "-")}</td>
    </tr>
  `;
}

function renderAutopilotSkip(item) {
  return `
    <tr>
      <td>${escapeHtml(item.skipReason || "-")}</td>
      <td>${escapeHtml(item.branchKey || "-")}</td>
      <td>${escapeHtml(item.generatedBy || "-")}</td>
      <td>${escapeHtml(item.detail || "-")}</td>
    </tr>
  `;
}

function renderAutopilotJournalEntry(entry) {
  const branch = entry.branch || {};
  const job = entry.job || {};
  return `
    <details class="paper-validation-result">
      <summary><strong>${escapeHtml(entry.type || "entry")}</strong> ${escapeHtml(entry.title || "-")} <span class="neutral">${escapeHtml(entry.time || "")}</span></summary>
      <p class="modal-note">${escapeHtml(entry.text || "-")}</p>
      <div class="metric-grid">
        <div class="metric"><span>Job</span><strong>${escapeHtml(entry.jobId || job.jobId || "-")}</strong></div>
        <div class="metric"><span>Status</span><strong>${escapeHtml(job.status || "-")}</strong></div>
        <div class="metric"><span>Branch</span><strong>${escapeHtml(branch.branchKey || "-")}</strong></div>
        <div class="metric"><span>Category</span><strong>${escapeHtml(branch.reasonCategory || "-")}</strong></div>
        <div class="metric"><span>PF</span><strong>${formatNumber(branch.profitFactor)}</strong></div>
        <div class="metric"><span>Trades</span><strong>${branch.fullTrades ?? "-"}</strong></div>
      </div>
    </details>
  `;
}

function renderAutopilotFamily(family) {
  const best = family.bestBranch || {};
  return `
    <details class="paper-validation-result">
      <summary><strong>${escapeHtml(family.strategy || "-")}</strong> <span class="neutral">${escapeHtml(family.familyStatus || "ACTIVE")}</span></summary>
      <p class="modal-note">${escapeHtml(family.reason || "-")}</p>
      <div class="metric-grid">
        <div class="metric"><span>Branches</span><strong>${family.branchesTested ?? 0}</strong></div>
        <div class="metric"><span>Rejected</span><strong>${family.rejectedBranches ?? 0}</strong></div>
        <div class="metric"><span>Negative</span><strong>${family.negativeReturnBranches ?? 0}</strong></div>
        <div class="metric"><span>Stress collapse</span><strong>${family.stressCollapseBranches ?? 0}</strong></div>
        <div class="metric"><span>Weak recent</span><strong>${family.recentlyWeakBranches ?? 0}</strong></div>
        <div class="metric"><span>Insufficient</span><strong>${family.insufficientEvidenceBranches ?? 0}</strong></div>
        <div class="metric"><span>Promising rare</span><strong>${family.promisingRareBranches ?? 0}</strong></div>
        <div class="metric"><span>Eligible/stable</span><strong>${family.eligibleOrStableBranches ?? 0}</strong></div>
        <div class="metric"><span>Best branch</span><strong>${escapeHtml(best.branchKey || "-")}</strong></div>
        <div class="metric"><span>Best PF</span><strong>${formatNumber(family.bestPF)}</strong></div>
        <div class="metric"><span>Best return</span><strong>${formatSigned(family.bestReturnPct || 0)}%</strong></div>
        <div class="metric"><span>Best trades</span><strong>${family.bestTrades ?? "-"}</strong></div>
      </div>
      <p class="modal-note"><strong>Next action:</strong> ${escapeHtml(family.recommendedNextAction || "-")}</p>
    </details>
  `;
}

function renderResearchAutopilot(payload, action = "status") {
  if (action === "journal") {
    const entries = (payload.entries || []).map(renderAutopilotJournalEntry).join("");
    const nextJobs = (payload.nextRecommendedJobs || []).map(renderAutopilotJob).join("");
    const families = (payload.strategyFamilies || []).map(renderAutopilotFamily).join("");
    return `
      <h3 class="modal-section-title">Research Journal</h3>
      <p class="modal-note">${escapeHtml(payload.summaryText || "No journal summary available.")}</p>
      <div class="metric-grid">
        <div class="metric"><span>Entries</span><strong>${(payload.entries || []).length}</strong></div>
        <div class="metric"><span>Open hypotheses</span><strong>${(payload.openHypotheses || []).length}</strong></div>
        <div class="metric"><span>Rejected</span><strong>${(payload.rejectedBranches || []).length}</strong></div>
        <div class="metric"><span>Next jobs</span><strong>${(payload.nextRecommendedJobs || []).length}</strong></div>
        <div class="metric"><span>Research only</span><strong>${payload.safety?.researchOnly ? "yes" : "no"}</strong></div>
        <div class="metric"><span>Real trading</span><strong>${payload.safety?.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      </div>
      <h4 class="modal-section-title">Strategy Families</h4>
      ${families || `<p class="modal-note">No strategy-family memory yet.</p>`}
      <h4 class="modal-section-title">Timeline</h4>
      ${entries || `<p class="modal-note">No journal entries yet.</p>`}
      <h4 class="modal-section-title">Next Tests</h4>
      ${nextJobs || `<p class="modal-note">No queued next tests.</p>`}
      <p class="modal-note">Journal is read-only. It summarizes research jobs, lessons, rejected branches, and still-open hypotheses.</p>
    `;
  }
  if (action === "summary") {
    const jobs = (payload.nextRecommendedJobs || []).map(renderAutopilotJob).join("");
    const learning = (payload.learningEvents || []).slice(0, 5).map((event) => `<li>${escapeHtml(event.text || "-")}</li>`).join("");
    const rejected = (payload.branchesRejected || []).slice(0, 8).map(renderAutopilotBranch).join("");
    const insufficient = (payload.branchesInsufficientEvidence || []).slice(0, 8).map(renderAutopilotBranch).join("");
    const more = (payload.branchesWorthMoreTesting || []).slice(0, 8).map(renderAutopilotBranch).join("");
    return `
      <h3 class="modal-section-title">Research Autopilot Summary</h3>
      <p class="modal-note">${escapeHtml(payload.summaryText || "No summary available.")}</p>
      ${learning ? `<h4 class="modal-section-title">What Autopilot Learned</h4><ul class="backtest-warnings">${learning}</ul>` : ""}
      <div class="metric-grid">
        <div class="metric"><span>Branches tested</span><strong>${payload.branchesTested ?? 0}</strong></div>
        <div class="metric"><span>Real trading</span><strong>${payload.safety?.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
        <div class="metric"><span>Research only</span><strong>${payload.safety?.researchOnly ? "yes" : "no"}</strong></div>
      </div>
      <h4 class="modal-section-title">Next Jobs</h4>
      ${jobs || `<p class="modal-note">No queued recommended jobs.</p>`}
      <h4 class="modal-section-title">Worth More Testing</h4>
      <table class="trade-table"><thead><tr><th>Category</th><th>Strategy</th><th>Market</th><th>Period</th><th>Trades</th><th>PF</th><th>Return</th><th>Neg Folds</th><th>Stress</th></tr></thead><tbody>${more || `<tr><td colspan="9">No branches currently marked for more testing.</td></tr>`}</tbody></table>
      <h4 class="modal-section-title">Insufficient Evidence</h4>
      <table class="trade-table"><thead><tr><th>Category</th><th>Strategy</th><th>Market</th><th>Period</th><th>Trades</th><th>PF</th><th>Return</th><th>Neg Folds</th><th>Stress</th></tr></thead><tbody>${insufficient || `<tr><td colspan="9">No insufficient-evidence branches in memory.</td></tr>`}</tbody></table>
      <h4 class="modal-section-title">Rejected</h4>
      <table class="trade-table"><thead><tr><th>Category</th><th>Strategy</th><th>Market</th><th>Period</th><th>Trades</th><th>PF</th><th>Return</th><th>Neg Folds</th><th>Stress</th></tr></thead><tbody>${rejected || `<tr><td colspan="9">No rejected branches in memory.</td></tr>`}</tbody></table>
      <p class="modal-note">Research-only summary. No promotion, config write, paper enablement, paper tick, or live order action is available here.</p>
    `;
  }
  const queue = payload.queue || {};
  const counts = queue.counts || {};
  const memory = payload.memory || {};
  const leads = (memory.topLeads || []).slice(0, 8).map(renderAutopilotBranch).join("");
  const rare = (memory.promisingButRare || []).slice(0, 8).map(renderAutopilotBranch).join("");
  const rejected = (memory.rejectedBranches || []).slice(0, 8).map(renderAutopilotBranch).join("");
  const families = (memory.strategyFamilies || payload.strategyFamilies || []).slice(0, 8).map(renderAutopilotFamily).join("");
  const jobs = ((queue.nextJobs || payload.addedJobs || (payload.job ? [payload.job] : []))).slice(0, 8).map(renderAutopilotJob).join("");
  const skipped = ((payload.skippedJobs || queue.lastPlanSkippedJobs || [])).slice(0, 12).map(renderAutopilotSkip).join("");
  const actionNote = action === "plan" ? `${payload.addedJobs?.length || 0} job(s) added, ${payload.skippedJobs?.length || 0} skip(s) recorded.` : action === "runNext" ? `Ran job ${payload.job?.jobId || "-"}.` : action === "runBatch" ? `Attempted ${payload.jobsAttempted || 0} job(s).` : "Queue and research memory are loaded.";
  const warnings = (payload.warnings || []).slice(0, 8).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const plannerOptions = payload.plannerOptions || {};
  const plannerOptionPanel = action === "plan" ? `
    <h4 class="modal-section-title">Planner Options</h4>
    <div class="metric-grid">
      <div class="metric"><span>Mode</span><strong>${escapeHtml(plannerOptions.planningMode || "balanced")}</strong></div>
      <div class="metric"><span>Include cooled</span><strong>${plannerOptions.includeCooled ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Force strategy</span><strong>${escapeHtml(plannerOptions.forceStrategy || "-")}</strong></div>
      <div class="metric"><span>Force branch</span><strong>${escapeHtml(plannerOptions.forceBranch || "-")}</strong></div>
      <div class="metric"><span>Max jobs</span><strong>${plannerOptions.maxJobs ?? "-"}</strong></div>
    </div>
  ` : "";
  return `
    <h3 class="modal-section-title">Research Autopilot <span class="neutral">${escapeHtml(actionNote)}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Queue length</span><strong>${queue.length ?? 0}</strong></div>
      <div class="metric"><span>Queued</span><strong>${counts.QUEUED ?? 0}</strong></div>
      <div class="metric"><span>Running</span><strong>${counts.RUNNING ?? 0}</strong></div>
      <div class="metric"><span>Done</span><strong>${counts.DONE ?? 0}</strong></div>
      <div class="metric"><span>Failed</span><strong>${counts.FAILED ?? 0}</strong></div>
      <div class="metric"><span>Branches</span><strong>${memory.branchesTested ?? 0}</strong></div>
      <div class="metric"><span>Candidates</span><strong>${memory.candidates ?? 0}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.safety?.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    ${plannerOptionPanel}
    <h4 class="modal-section-title">Job Details</h4>
    ${jobs || `<p class="modal-note">No queued jobs yet. Plan next jobs to seed the queue.</p>`}
    <h4 class="modal-section-title">Last Plan Skips</h4>
    <table class="trade-table"><thead><tr><th>Reason</th><th>Branch</th><th>Generated By</th><th>Detail</th></tr></thead><tbody>${skipped || `<tr><td colspan="4">No skipped jobs recorded for the last plan.</td></tr>`}</tbody></table>
    <h4 class="modal-section-title">Strategy Families</h4>
    ${families || `<p class="modal-note">No strategy-family memory yet.</p>`}
    <h4 class="modal-section-title">Top Leads</h4>
    <table class="trade-table"><thead><tr><th>Category</th><th>Strategy</th><th>Market</th><th>Period</th><th>Trades</th><th>PF</th><th>Return</th><th>Neg Folds</th><th>Stress</th></tr></thead><tbody>${leads || `<tr><td colspan="9">No leads in memory yet.</td></tr>`}</tbody></table>
    <h4 class="modal-section-title">Promising But Rare</h4>
    <table class="trade-table"><thead><tr><th>Category</th><th>Strategy</th><th>Market</th><th>Period</th><th>Trades</th><th>PF</th><th>Return</th><th>Neg Folds</th><th>Stress</th></tr></thead><tbody>${rare || `<tr><td colspan="9">No rare promising branches found.</td></tr>`}</tbody></table>
    <h4 class="modal-section-title">Rejected Branches</h4>
    <table class="trade-table"><thead><tr><th>Category</th><th>Strategy</th><th>Market</th><th>Period</th><th>Trades</th><th>PF</th><th>Return</th><th>Neg Folds</th><th>Stress</th></tr></thead><tbody>${rejected || `<tr><td colspan="9">No rejected branches in memory.</td></tr>`}</tbody></table>
    <p class="modal-note">Autopilot is research-only. It may save reports and queue state under ignored reports directories, but it cannot promote candidates, write config, enable paper, run paper ticks, or touch live orders.</p>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchPaperCandidates() {
  const host = document.querySelector("#research-paper-candidates-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading review candidates...</p>`;
    const payload = await apiGet("/api/research/paper-candidates");
    host.innerHTML = renderResearchPaperCandidates(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Could not load review candidates.</p>`;
  }
}

async function loadResearchPaperOperator() {
  const host = document.querySelector("#research-paper-operator-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper operator status...</p>`;
    const [payload, audits, observation] = await Promise.all([
      apiGet("/api/research/paper-operator-check"),
      apiGet("/api/research/paper-tick-audits"),
      apiGet("/api/research/paper-observation-summary"),
    ]);
    host.innerHTML = renderResearchPaperOperator(payload, audits, observation);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Could not load paper operator status.</p>`;
  }
}

function renderPaperOperatorValue(label, value) {
  const shown = value === true ? "true" : value === false ? "false" : value ?? "-";
  return `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(shown)}</strong></div>`;
}

function paperOperatorBadgeClass(value) {
  const normalized = String(value || "").toUpperCase();
  if (["FRESH", "ALIGNED", "SAFE_TO_RUN_SINGLE_CONFIRMED_TICK"].includes(normalized)) return "positive";
  if (["WAIT_FOR_NEXT_CLOSED_CANDLE", "HOLD", "NO ACTION"].includes(normalized)) return "neutral";
  if (["BLOCKED", "CATCH_UP_REQUIRED", "STALE", "MISSING", "MISMATCH"].includes(normalized)) return "negative";
  return "neutral";
}

function renderPaperOperatorSafety(safety = {}) {
  const rows = [
    ["Paper tick", safety.paperTickRan, "Paper tick OFF"],
    ["Paper state", safety.paperStateChanged, "Paper state unchanged"],
    ["Live orders", safety.liveOrdersTouched, "Live orders OFF"],
    ["Real trading", safety.realTradingEnabled, "Real trading OFF"],
    ["Auto tick", safety.autoTickEnabled, "Auto tick OFF"],
    ["Scheduler", safety.schedulerEnabled, "Scheduler OFF"],
  ];
  return `<div class="paper-review-safety paper-operator-safety">${rows.map(([label, value, offLabel]) => `<span class="paper-review-flag ${value ? "negative" : "positive"}">${escapeHtml(value ? `${label} ON` : offLabel)}</span>`).join("")}</div>`;
}

function renderPaperOperatorCard(title, rows) {
  return `
    <section class="paper-operator-card">
      <h4 class="modal-section-title">${escapeHtml(title)}</h4>
      <div class="paper-review-identity paper-operator-grid">
        ${rows.join("")}
      </div>
    </section>
  `;
}

function renderPaperObservationSummary(payload = {}) {
  const reasons = Object.entries(payload.noTradeReasonCounts || {}).slice(0, 6).map(([reason, count]) => `
    <tr><td>${escapeHtml(reason)}</td><td>${escapeHtml(count)}</td></tr>
  `).join("");
  const rows = [
    renderPaperOperatorValue("Processed ticks", payload.totalProcessedPaperTicks),
    renderPaperOperatorValue("Processed candles", payload.processedCandleCount),
    renderPaperOperatorValue("Last candle", payload.lastProcessedCandleAt),
    renderPaperOperatorValue("Next expected", payload.nextExpectedCandleAt),
    renderPaperOperatorValue("Tick due", payload.tickDue),
    renderPaperOperatorValue("Catch-up required", payload.catchUpRequired),
    renderPaperOperatorValue("Next human action", payload.nextHumanAction),
    renderPaperOperatorValue("Equity drift", `${payload.equityDrift ?? "-"} (${payload.equityDriftPct ?? "-"}%)`),
    renderPaperOperatorValue("Open positions", payload.openPositionsCount),
    renderPaperOperatorValue("Opened / closed", `${payload.openedTradesCount ?? 0} / ${payload.closedTradesCount ?? 0}`),
    renderPaperOperatorValue("HOLD streak", payload.holdStreak),
    renderPaperOperatorValue("Signals / 10 candles", payload.signalsPer10Candles),
  ];
  return `
    <section class="paper-operator-card">
      <h4 class="modal-section-title">Paper Observation Summary</h4>
      <div class="paper-review-identity paper-operator-grid">${rows.join("")}</div>
      <div class="table-scroll">
        <table class="trade-table">
          <thead><tr><th>No-trade reason</th><th>Count</th></tr></thead>
          <tbody>${reasons || `<tr><td colspan="2">No no-trade reasons recorded yet.</td></tr>`}</tbody>
        </table>
      </div>
      <p class="modal-note">Read-only summary. stateUnchanged=${escapeHtml(payload.stateUnchanged)}, observationSummaryOnly=${escapeHtml(payload.observationSummaryOnly)}</p>
    </section>
  `;
}

function paperAuditResult(row = {}) {
  if (row.skipped || row.alreadyProcessed) return "SKIPPED_DUPLICATE";
  if (row.paperTickRan || row.tickRan) return "PROCESSED";
  return "ATTEMPT";
}

function paperAuditResultClass(row = {}) {
  if (row.liveOrdersTouched || row.realTradingEnabled) return "negative";
  if (row.skipped || row.alreadyProcessed) return "neutral";
  if (row.paperTickRan || row.tickRan) return "positive";
  return "neutral";
}

function renderPaperTickAuditHistory(payload = {}) {
  const rows = payload.audits || [];
  const summary = payload.summary || {};
  const body = rows.map((row) => {
    const result = paperAuditResult(row);
    const trade = row.openedTrade ? "OPENED" : row.closedTrade ? "CLOSED" : "none";
    const safety = row.liveOrdersTouched || row.realTradingEnabled ? "DANGER" : "paper only";
    const equity = `${row.equityBefore ?? "-"} -> ${row.equityAfter ?? "-"}`;
    return `
      <tr class="${row.skipped || row.alreadyProcessed ? "paper-audit-skipped" : ""}">
        <td>${escapeHtml(row.auditAt || "-")}</td>
        <td>${escapeHtml(row.expectedLatestClosedCandleAt || row.processedCandleAt || "-")}</td>
        <td><span class="paper-review-flag ${paperAuditResultClass(row)}">${escapeHtml(result)}</span></td>
        <td>${escapeHtml(row.previewSignal || "-")}</td>
        <td>${escapeHtml(row.previewProposedAction || "-")}</td>
        <td>${escapeHtml(trade)}</td>
        <td>${escapeHtml(equity)}</td>
        <td><span class="paper-review-flag ${safety === "DANGER" ? "negative" : "positive"}">${escapeHtml(safety)}</span></td>
        <td><code>${escapeHtml(row.auditPath || "-")}</code></td>
      </tr>
    `;
  }).join("");
  return `
    <section class="paper-operator-card paper-audit-history">
      <div class="paper-review-card-header">
        <div>
          <h4 class="modal-section-title">Paper Tick Audit History</h4>
          <p class="modal-note">Read-only audit files for the active paper candidate. processed=${escapeHtml(summary.processedCount ?? 0)}, skipped=${escapeHtml(summary.skippedCount ?? 0)}, malformed=${escapeHtml(summary.malformedAuditCount ?? 0)}</p>
        </div>
      </div>
      <div class="table-scroll">
        <table class="trade-table">
          <thead>
            <tr><th>Time</th><th>Candle</th><th>Result</th><th>Signal</th><th>Action</th><th>Trade</th><th>Equity</th><th>Safety</th><th>Audit path</th></tr>
          </thead>
          <tbody>${body || `<tr><td colspan="9">No paper tick audits found.</td></tr>`}</tbody>
        </table>
      </div>
    </section>
  `;
}

function renderResearchPaperOperator(payload = {}, audits = {}, observation = {}) {
  const status = payload.statusSummary || {};
  const freshness = payload.freshnessSummary || {};
  const alignment = payload.alignmentSummary || {};
  const due = payload.dueSummary || {};
  const preview = payload.previewSummary || null;
  const safety = payload.safety || {};
  const action = payload.nextHumanAction || "WAIT_FOR_NEXT_CLOSED_CANDLE";
  const actionLabel = action === "WAIT_FOR_NEXT_CLOSED_CANDLE"
    ? "Waiting"
    : action === "SAFE_TO_RUN_SINGLE_CONFIRMED_TICK"
      ? "Manual CLI tick available"
      : action === "CATCH_UP_REQUIRED"
        ? "Catch-up required"
        : action === "BLOCKED"
          ? "Blocked"
          : "Review preview";
  const candidateCard = renderPaperOperatorCard("Candidate", [
    renderPaperOperatorValue("Strategy", status.strategy),
    renderPaperOperatorValue("Symbol", status.symbol),
    renderPaperOperatorValue("Timeframe", status.timeframe),
    renderPaperOperatorValue("Paper enabled", status.paperEnabled),
    renderPaperOperatorValue("Equity", status.equity),
    renderPaperOperatorValue("Open positions", status.openPositions),
  ]);
  const lastTickCard = renderPaperOperatorCard("Last Processed Tick", [
    renderPaperOperatorValue("Last processed candle", status.lastProcessedCandleAt),
    renderPaperOperatorValue("Signal", status.lastProcessedTickSignal),
    renderPaperOperatorValue("Action", status.lastProcessedTickAction),
    renderPaperOperatorValue("Opened trade", status.lastProcessedTickOpenedTrade),
    renderPaperOperatorValue("Closed trade", status.lastProcessedTickClosedTrade),
  ]);
  const dataCard = renderPaperOperatorCard("Current Data", [
    renderPaperOperatorValue("Freshness", freshness.freshnessStatus),
    renderPaperOperatorValue("Latest cached candle", freshness.latestCachedCandleAt),
    renderPaperOperatorValue("Cached candle open", freshness.latestCachedCandleIsOpen),
    renderPaperOperatorValue("Latest closed candle", freshness.latestClosedCandleAt),
    renderPaperOperatorValue("Latest open candle", freshness.latestOpenCandleAt),
  ]);
  const alignmentCard = renderPaperOperatorCard("Alignment", [
    renderPaperOperatorValue("Status", alignment.candleAlignmentStatus),
    renderPaperOperatorValue("Expected closed candle", alignment.expectedLatestClosedCandleAt),
    renderPaperOperatorValue("Signal candle", alignment.signalEvaluationCandleAt),
    renderPaperOperatorValue("Tick dry-run candle", alignment.tickDryRunCandleAt),
    renderPaperOperatorValue("Open tail ignored", alignment.openTailIgnored),
  ]);
  const dueRows = [
    renderPaperOperatorValue("Tick due", due.tickDue),
    renderPaperOperatorValue("Reason", due.reason),
    renderPaperOperatorValue("Next human action", action),
    renderPaperOperatorValue("Missed closed candles", due.missedClosedCandleCount),
    renderPaperOperatorValue("First missed candle", due.firstMissedCandleAt),
    renderPaperOperatorValue("Latest missed candle", due.latestMissedCandleAt),
  ];
  const dueCard = `
    <section class="paper-operator-card">
      <h4 class="modal-section-title">Due / Next Action</h4>
      ${due.catchUpRequired ? `<p class="paper-warning">Multiple closed candles are pending. Sequential manual catch-up required. Process only the first missed candle.</p>` : ""}
      <div class="paper-review-identity paper-operator-grid">${dueRows.join("")}</div>
      ${due.requiredConfirmation && !due.catchUpRequired ? `<p class="modal-note"><strong>Required confirmation:</strong> <code>${escapeHtml(due.requiredConfirmation)}</code></p>` : ""}
      ${due.nextSafeCommand && !due.catchUpRequired ? `<p class="modal-note"><strong>Next safe CLI command:</strong> <code>${escapeHtml(due.nextSafeCommand)}</code></p>` : ""}
      ${due.catchUpRequiredConfirmation ? `<p class="modal-note"><strong>Catch-up confirmation:</strong> <code>${escapeHtml(due.catchUpRequiredConfirmation)}</code></p>` : ""}
      ${due.catchUpNextSafeCommand ? `<p class="modal-note"><strong>Catch-up CLI command:</strong> <code>${escapeHtml(due.catchUpNextSafeCommand)}</code></p>` : ""}
    </section>
  `;
  const previewCard = preview ? renderPaperOperatorCard("Preview", [
    renderPaperOperatorValue("Signal", preview.signal),
    renderPaperOperatorValue("Proposed action", preview.proposedAction),
    renderPaperOperatorValue("Proposed order", preview.proposedOrder ? JSON.stringify(preview.proposedOrder) : null),
    renderPaperOperatorValue("Current position", preview.currentPaperPosition ? JSON.stringify(preview.currentPaperPosition) : null),
    renderPaperOperatorValue("Blockers", (preview.blockers || []).join(", ") || "-"),
    renderPaperOperatorValue("Warnings", (preview.warnings || []).join(", ") || "-"),
  ]) : "";
  const observationCard = renderPaperObservationSummary(observation);
  return `
    <section class="paper-operator-panel">
      <div class="paper-operator-banner">Read-only paper operator view. This page cannot run paper ticks or live orders.</div>
      <div class="paper-review-card-header">
        <div>
          <h3 class="modal-section-title">Paper Operator <span class="neutral">Display only</span></h3>
          <p class="modal-note">Operator check only: refreshAttempted=${escapeHtml(payload.refreshAttempted)}, operatorCheckOnly=${escapeHtml(payload.operatorCheckOnly)}</p>
        </div>
        <span class="paper-review-badge ${paperOperatorBadgeClass(action)}">${escapeHtml(actionLabel)}</span>
      </div>
      <div class="paper-operator-cards">
        ${candidateCard}
        ${lastTickCard}
        ${dataCard}
        ${alignmentCard}
        ${dueCard}
        ${previewCard}
        ${observationCard}
      </div>
      <h4 class="modal-section-title">Safety</h4>
      ${renderPaperOperatorSafety(safety)}
      ${renderPaperTickAuditHistory(audits)}
    </section>
  `;
}

function renderPaperCandidateList(items, tone = "caution") {
  const list = (items || []).filter(Boolean).slice(0, 8);
  return list.length ? `<ul class="paper-review-list ${tone}">${list.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : `<p class="modal-note">None recorded.</p>`;
}

function renderPaperCandidateReports(items) {
  const list = (items || []).filter(Boolean).slice(0, 8);
  return list.length ? `<ul class="paper-review-paths">${list.map((item) => `<li><code>${escapeHtml(item)}</code></li>`).join("")}</ul>` : `<p class="modal-note">No source reports recorded.</p>`;
}

function renderPaperCandidateSafety(safety = {}) {
  const flags = safety || {};
  const rows = [
    ["Paper", flags.paperEnabled, "Paper OFF"],
    ["Live", flags.realTradingEnabled, "Live OFF"],
    ["Config write", flags.configWritten, "Config write OFF"],
    ["Paper tick", flags.paperTickRan, "Paper tick OFF"],
  ];
  return `<div class="paper-review-safety">${rows.map(([label, value, offLabel]) => `<span class="paper-review-flag ${value ? "negative" : "positive"}">${escapeHtml(value ? `${label} ON` : offLabel)}</span>`).join("")}</div>`;
}

function renderPaperCandidateReadiness(readiness = {}) {
  return `
    <section class="paper-readiness-checklist">
      <div class="paper-readiness-header">
        <h4 class="modal-section-title">Paper Candidate Readiness Checklist</h4>
        <span class="paper-review-badge">${escapeHtml(readiness.verdict || "WATCH_BEFORE_ENABLE")}</span>
      </div>
      <div class="paper-review-columns">
        <section>
          <h4 class="modal-section-title">PASS</h4>
          ${renderPaperCandidateList(readiness.passItems, "positive")}
        </section>
        <section>
          <h4 class="modal-section-title">WARN</h4>
          ${renderPaperCandidateList(readiness.warnItems, "caution")}
        </section>
      </div>
      <h4 class="modal-section-title">Required Before Enabling Paper</h4>
      ${renderPaperCandidateList(readiness.requiredBeforeEnabling, "caution")}
      <p class="modal-note"><strong>Still disabled:</strong> ${escapeHtml(readiness.safetyReminder || "No paper enablement, config write, paper tick, or live trading action is available here.")}</p>
    </section>
  `;
}

function renderResearchPaperCandidate(candidate) {
  const identity = candidate.candidateIdentity || {};
  const periods = (candidate.confirmedChainPeriods || []).join(" + ");
  return `
    <article class="paper-review-card">
      <div class="paper-review-card-header">
        <div>
          <div class="paper-review-title">${escapeHtml(identity.strategy || "-")} ${escapeHtml(identity.symbol || "-")} ${escapeHtml(identity.timeframe || "-")}</div>
          <div class="paper-review-subtitle">Confirmed chain: ${escapeHtml(periods || "-")}</div>
        </div>
        <span class="paper-review-badge">DISABLED / REVIEW ONLY</span>
      </div>
      <div class="paper-review-identity">
        <div><span>Strategy</span><strong>${escapeHtml(identity.strategy || "-")}</strong></div>
        <div><span>Symbol</span><strong>${escapeHtml(identity.symbol || "-")}</strong></div>
        <div><span>Timeframe</span><strong>${escapeHtml(identity.timeframe || "-")}</strong></div>
        <div><span>Params hash</span><strong>${escapeHtml(candidate.paramsHash || identity.paramsHash || "-")}</strong></div>
        <div><span>Status</span><strong>${escapeHtml(candidate.status || "DISABLED_REVIEW_ONLY")}</strong></div>
        <div><span>Confirmed chain</span><strong>${escapeHtml(periods || "-")}</strong></div>
      </div>
      ${renderPaperCandidateSafety(candidate.safety)}
      <div class="paper-review-columns">
        <section>
          <h4 class="modal-section-title">Strengths</h4>
          ${renderPaperCandidateList(candidate.strengths, "positive")}
        </section>
        <section>
          <h4 class="modal-section-title">Warnings</h4>
          ${renderPaperCandidateList(candidate.warnings, "caution")}
        </section>
      </div>
      <h4 class="modal-section-title">Source Paths</h4>
      <p class="modal-note"><strong>Dossier:</strong> <code>${escapeHtml(candidate.dossierPath || "-")}</code></p>
      ${renderPaperCandidateReports(candidate.sourceReports)}
      ${renderPaperCandidateReadiness(candidate.readiness)}
    </article>
  `;
}

function renderResearchPaperCandidates(payload) {
  const candidates = (payload.candidates || []).map(renderResearchPaperCandidate).join("");
  const ignored = (payload.ignoredPackages || []).slice(0, 6).map((item) => `<li>${escapeHtml(item.path || "-")}: ${escapeHtml(item.reason || "ignored")}</li>`).join("");
  return `
    <h3 class="modal-section-title">Manual Paper Review Candidates <span class="neutral">Display only</span></h3>
    ${candidates || `<p class="pane-status">No disabled paper-review candidates found.</p>`}
    <p class="modal-note">Display-only panel. It reads disabled review packages and cannot enable paper trading, write active config, mutate paper state, start paper ticks, or touch live orders.</p>
    ${ignored ? `<h4 class="modal-section-title">Ignored Packages</h4><ul class="backtest-warnings">${ignored}</ul>` : ""}
  `;
}

async function loadResearchCandidateEvidenceLedger() {
  const host = document.querySelector("#research-candidate-evidence-ledger-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading candidate evidence ledger...</p>`;
    const payload = await apiGet("/api/research/candidate-evidence-ledger");
    host.innerHTML = renderResearchCandidateEvidenceLedger(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Candidate evidence ledger could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchCandidateEvidenceLedger(payload) {
  const summary = payload.summary || {};
  const rec = payload.recommendation || {};
  const active = payload.activePaperCandidate || {};
  const rows = (payload.rows || []).slice(0, 25).map((row) => {
    const tone = row.eligibleSightings ? "positive" : row.stableResearchSightings ? "neutral" : "negative";
    const metrics = row.latestMetrics || {};
    return `
      <tr>
        <td>${row.ledgerRank ?? "-"}</td>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td>${row.isActivePaperCandidate ? "yes" : ""}</td>
        <td>${row.sightings ?? 0}</td>
        <td>${row.bestRank ?? "-"}</td>
        <td>${formatNumber(row.bestStabilityScore)}</td>
        <td>${formatNumber(row.averageStabilityScore)}</td>
        <td>${formatNumber(row.latestStabilityScore)}</td>
        <td class="${tone}">${escapeHtml(row.latestEligibilityStatus || "-")}</td>
        <td>${row.eligibleSightings ?? 0}</td>
        <td>${row.stableResearchSightings ?? 0}</td>
        <td>${metrics.trades ?? "-"}</td>
        <td>${formatNumber(metrics.profitFactor)}</td>
        <td class="${(metrics.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(metrics.totalReturnPct || 0)}%</td>
        <td>${escapeHtml((row.sources || []).slice(0, 3).join(", ") || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).slice(0, 8).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Candidate Evidence Ledger <span class="neutral">${escapeHtml(rec.action || "NO_ACTION")}</span></h3>
    <p class="modal-note">${escapeHtml(rec.reason || "Saved campaign evidence is summarized read-only.")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Active</span><strong>${active.strategy ? `${escapeHtml(active.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Active ledger rank</span><strong>${summary.activeCandidateLedgerRank ?? "-"}</strong></div>
      <div class="metric"><span>Candidates</span><strong>${summary.candidateCount ?? 0}</strong></div>
      <div class="metric"><span>Eligible</span><strong>${summary.eligibleCandidateCount ?? 0}</strong></div>
      <div class="metric"><span>Stable research</span><strong>${summary.stableResearchCandidateCount ?? 0}</strong></div>
      <div class="metric"><span>Files</span><strong>${(payload.sourceFiles || []).length}</strong></div>
      <div class="metric"><span>Entries</span><strong>${payload.entriesRead ?? 0}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Rank</th><th>Strategy</th><th>Market</th><th>Active</th><th>Sightings</th><th>Best Rank</th><th>Best Stability</th><th>Avg Stability</th><th>Latest Stability</th><th>Eligibility</th><th>Eligible Seen</th><th>Stable Seen</th><th>Trades</th><th>PF</th><th>Return</th><th>Sources</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="16">No saved candidate evidence found yet. Run campaign-runner with save=true after meaningful scans.</td></tr>`}</tbody>
    </table>
    <p class="modal-note">Read-only memory. This ledger reads ignored reports and does not run backtests, write config, change paper, or touch real trading.</p>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchResultDiff() {
  const host = document.querySelector("#research-result-diff-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading research result diff...</p>`;
    const payload = await apiGet("/api/research/result-diff");
    host.innerHTML = renderResearchResultDiff(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Research result diff could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchResultDiff(payload) {
  const rec = payload.recommendation || {};
  const counts = payload.counts || {};
  const verdict = payload.verdict || {};
  const changedRows = (payload.changedCandidates || []).slice(0, 16).map((row) => `
    <tr>
      <td>${escapeHtml(row.strategy || "-")}</td>
      <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
      <td>${row.previousRank ?? "-"} -> ${row.currentRank ?? "-"}</td>
      <td>${formatSigned(row.rankDelta || 0)}</td>
      <td>${formatNumber(row.previousStabilityScore)}</td>
      <td>${formatNumber(row.currentStabilityScore)}</td>
      <td>${formatSigned(row.stabilityScoreDelta || 0)}</td>
      <td>${escapeHtml(row.previousEligibilityStatus || "-")} -> ${escapeHtml(row.currentEligibilityStatus || "-")}</td>
    </tr>
  `).join("");
  const addedRows = (payload.addedCandidates || []).slice(0, 8).map((row) => `${row.strategy} ${row.symbol} ${row.timeframe}`).join(", ");
  const removedRows = (payload.removedCandidates || []).slice(0, 8).map((row) => `${row.strategy} ${row.symbol} ${row.timeframe}`).join(", ");
  const warnings = (payload.warnings || []).slice(0, 8).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const currentVerdict = verdict.current?.action || verdict.current?.status || "-";
  const previousVerdict = verdict.previous?.action || verdict.previous?.status || "-";
  return `
    <h3 class="modal-section-title">Research Result Diff <span class="neutral">${escapeHtml(rec.action || "NO_ACTION")}</span></h3>
    <p class="modal-note">${escapeHtml(rec.reason || "Latest saved reports are compared read-only.")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Current</span><strong>${escapeHtml(payload.currentFile || "-")}</strong></div>
      <div class="metric"><span>Previous</span><strong>${escapeHtml(payload.previousFile || "-")}</strong></div>
      <div class="metric"><span>Verdict</span><strong>${escapeHtml(previousVerdict)} -> ${escapeHtml(currentVerdict)}</strong></div>
      <div class="metric"><span>Verdict changed</span><strong>${verdict.changed ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Added</span><strong>${counts.added ?? 0}</strong></div>
      <div class="metric"><span>Removed</span><strong>${counts.removed ?? 0}</strong></div>
      <div class="metric"><span>Changed</span><strong>${counts.changed ?? 0}</strong></div>
    </div>
    <p class="modal-note"><strong>Added:</strong> ${escapeHtml(addedRows || "none")} <strong>Removed:</strong> ${escapeHtml(removedRows || "none")}</p>
    <table class="trade-table">
      <thead><tr><th>Strategy</th><th>Market</th><th>Rank</th><th>Rank Delta</th><th>Prev Stability</th><th>Current Stability</th><th>Score Delta</th><th>Eligibility</th></tr></thead>
      <tbody>${changedRows || `<tr><td colspan="8">No material candidate rank, stability, or eligibility changes.</td></tr>`}</tbody>
    </table>
    <p class="modal-note">Read-only report comparison. This does not run backtests, write config, change paper, or touch real trading.</p>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchPromotionChecklistV2() {
  const host = document.querySelector("#research-promotion-checklist-v2-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading promotion checklist...</p>`;
    const payload = await apiGet("/api/research/promotion-checklist-v2");
    host.innerHTML = renderResearchPromotionChecklistV2(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Promotion checklist could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchPromotionChecklistV2(payload) {
  const verdict = payload.verdict || {};
  const counts = payload.counts || {};
  const candidate = payload.candidate || {};
  const rows = (payload.checks || []).map((check) => {
    const tone = check.pass ? "positive" : check.severity === "BLOCK" ? "negative" : "neutral";
    return `
      <tr>
        <td>${check.pass ? "PASS" : escapeHtml(check.severity || "WARN")}</td>
        <td>${escapeHtml(check.name || "-")}</td>
        <td class="${tone}">${check.pass ? "yes" : "no"}</td>
        <td>${escapeHtml(check.detail || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).slice(0, 8).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Promotion Checklist v2 <span class="neutral">${escapeHtml(verdict.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(verdict.action || "NO_ACTION")}:</strong> ${escapeHtml(verdict.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(candidate.symbol || "")} ${escapeHtml(candidate.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Pass</span><strong>${counts.pass ?? 0}</strong></div>
      <div class="metric"><span>Warn</span><strong>${counts.warn ?? 0}</strong></div>
      <div class="metric"><span>Block</span><strong>${counts.block ?? 0}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Severity</th><th>Check</th><th>Pass</th><th>Detail</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="4">No checklist rows returned.</td></tr>`}</tbody>
    </table>
    <p class="modal-note">Manual review only. This checklist does not promote, write config, enable paper, run paper ticks, or touch real trading.</p>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchFeeSlippageStress() {
  const host = document.querySelector("#research-fee-slippage-stress-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading fee/slippage stress lab...</p>`;
    const payload = await apiGet("/api/research/fee-slippage-stress");
    host.innerHTML = renderResearchFeeSlippageStress(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Fee/slippage stress lab could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchFeeSlippageStress(payload) {
  const search = payload.search || {};
  const stress = payload.stress || {};
  const rec = stress.recommendation || {};
  const base = (payload.rows || []).find((row) => row.scenario === "baseline") || {};
  const worst = stress.worstPassingScenario || {};
  const firstFail = stress.firstFailureScenario || {};
  const tone = stress.status === "RESILIENT" ? "positive" : stress.status === "FAIL" || stress.status === "FRAGILE" ? "negative" : "neutral";
  const rows = (payload.rows || []).map((row) => {
    const rowTone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    const degrade = row.degradationVsBaseline || {};
    return `
      <tr>
        <td>${escapeHtml(row.scenario || "-")}</td>
        <td class="${rowTone}">${escapeHtml(row.status || "-")}</td>
        <td>${formatNumber(row.takerFeePct)}%</td>
        <td>${formatNumber(row.slippageBps)}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatSigned(degrade.returnDiffPct || 0)}%</td>
        <td>${formatSigned(degrade.profitFactorDiff || 0)}</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Fee/Slippage Stress Lab <span class="${tone}">${escapeHtml(stress.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(rec.action || "-")}</strong> ${escapeHtml(rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Market</span><strong>${escapeHtml(search.symbol || "-")} ${escapeHtml(search.timeframe || "-")}</strong></div>
      <div class="metric"><span>Baseline</span><strong>${base.status ? `${escapeHtml(base.status)} PF ${formatNumber(base.profitFactor)}` : "-"}</strong></div>
      <div class="metric"><span>Worst pass</span><strong>${worst.scenario ? `${escapeHtml(worst.scenario)} PF ${formatNumber(worst.profitFactor)}` : "-"}</strong></div>
      <div class="metric"><span>First failure</span><strong>${firstFail.scenario ? `${escapeHtml(firstFail.scenario)} ${escapeHtml(firstFail.mainFailureReason || "")}` : "-"}</strong></div>
      <div class="metric"><span>Survived</span><strong>${(stress.survivingScenarios || []).length}</strong></div>
      <div class="metric"><span>Failed</span><strong>${(stress.failedScenarios || []).length}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Scenario</th><th>Status</th><th>Taker fee</th><th>Slip bps</th><th>Trades</th><th>PF</th><th>Return</th><th>DD</th><th>Return diff</th><th>PF diff</th><th>Reason</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="11">No fee/slippage stress rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchWalkForwardReview() {
  const host = document.querySelector("#research-walk-forward-review-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading walk-forward review...</p>`;
    const payload = await apiGet("/api/research/walk-forward-review");
    host.innerHTML = renderResearchWalkForwardReview(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Walk-forward review could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchWalkForwardReview(payload) {
  const search = payload.search || {};
  const full = payload.full || {};
  const stability = payload.stability || {};
  const rec = stability.recommendation || {};
  const worst = stability.worstFold || {};
  const best = stability.bestFold || {};
  const tone = stability.status === "STABLE" ? "positive" : stability.status === "FAIL" || stability.status === "FRAGILE" ? "negative" : "neutral";
  const windowRows = (payload.recentWindows || []).map((row) => {
    const rowTone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    return `
      <tr>
        <td>${escapeHtml(row.label || "-")}</td>
        <td class="${rowTone}">${escapeHtml(row.status || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.winRate)}%</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
      </tr>
    `;
  }).join("");
  const foldRows = (payload.folds || []).map((row) => {
    const rowTone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    return `
      <tr>
        <td>${row.fold ?? "-"}</td>
        <td class="${rowTone}">${escapeHtml(row.status || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${escapeHtml((row.startTime || "").slice(0, 10))}</td>
        <td>${escapeHtml((row.endTime || "").slice(0, 10))}</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Walk-Forward Review <span class="${tone}">${escapeHtml(stability.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(rec.action || "-")}</strong> ${escapeHtml(rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Market</span><strong>${escapeHtml(search.symbol || "-")} ${escapeHtml(search.timeframe || "-")}</strong></div>
      <div class="metric"><span>Full</span><strong>${escapeHtml(full.status || "-")} PF ${formatNumber(full.profitFactor)}</strong></div>
      <div class="metric"><span>Full return</span><strong>${formatSigned(full.totalReturnPct || 0)}%</strong></div>
      <div class="metric"><span>Pass/fail folds</span><strong>${stability.passFoldCount ?? 0}/${stability.failFoldCount ?? 0}</strong></div>
      <div class="metric"><span>Negative folds</span><strong>${stability.negativeFoldCount ?? 0}</strong></div>
      <div class="metric"><span>Median fold PF</span><strong>${formatNumber(stability.medianFoldProfitFactor)}</strong></div>
      <div class="metric"><span>Worst fold</span><strong>${worst.fold ? `#${worst.fold} ${formatSigned(worst.totalReturnPct || 0)}%` : "-"}</strong></div>
      <div class="metric"><span>Best fold</span><strong>${best.fold ? `#${best.fold} ${formatSigned(best.totalReturnPct || 0)}%` : "-"}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Window</th><th>Status</th><th>Trades</th><th>PF</th><th>Return</th><th>DD</th><th>Win</th><th>Reason</th></tr></thead>
      <tbody>${windowRows || `<tr><td colspan="8">No recent windows returned.</td></tr>`}</tbody>
    </table>
    <table class="trade-table">
      <thead><tr><th>Fold</th><th>Status</th><th>Trades</th><th>PF</th><th>Return</th><th>DD</th><th>Start</th><th>End</th><th>Reason</th></tr></thead>
      <tbody>${foldRows || `<tr><td colspan="9">No folds returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchRegimeBreakdown() {
  const host = document.querySelector("#research-regime-breakdown-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading regime breakdown lab...</p>`;
    const payload = await apiGet("/api/research/regime-breakdown");
    host.innerHTML = renderResearchRegimeBreakdown(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Regime breakdown lab could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchRegimeBreakdown(payload) {
  const search = payload.search || {};
  const summary = payload.summary || {};
  const rec = summary.recommendation || {};
  const full = payload.full || {};
  const best = summary.bestRegime || {};
  const worst = summary.worstRegime || {};
  const active = summary.highestTradeCountRegime || {};
  const tone = summary.regimeDependencyStatus === "LOW" ? "positive" : summary.regimeDependencyStatus === "HIGH" ? "negative" : "neutral";
  const rows = (payload.regimes || []).map((row) => {
    const rowTone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    return `
      <tr>
        <td>${escapeHtml(row.regime || "-")}</td>
        <td class="${rowTone}">${escapeHtml(row.status || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.winRate)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.avgBarsHeld)}</td>
        <td>${formatSigned(row.contributionPct || 0)}%</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Regime Breakdown Lab <span class="${tone}">${escapeHtml(summary.regimeDependencyStatus || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(rec.action || "-")}</strong> ${escapeHtml(rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Market</span><strong>${escapeHtml(search.symbol || "-")} ${escapeHtml(search.timeframe || "-")}</strong></div>
      <div class="metric"><span>Basis</span><strong>${escapeHtml(search.regimeBasis || "-")}</strong></div>
      <div class="metric"><span>Full</span><strong>${full.trades ?? 0} trades PF ${formatNumber(full.profitFactor)}</strong></div>
      <div class="metric"><span>Best regime</span><strong>${best.regime ? `${escapeHtml(best.regime)} ${formatSigned(best.totalReturnPct || 0)}%` : "-"}</strong></div>
      <div class="metric"><span>Worst regime</span><strong>${worst.regime ? `${escapeHtml(worst.regime)} ${formatSigned(worst.totalReturnPct || 0)}%` : "-"}</strong></div>
      <div class="metric"><span>Most trades</span><strong>${active.regime ? `${escapeHtml(active.regime)} ${active.trades || 0}` : "-"}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Regime</th><th>Status</th><th>Trades</th><th>PF</th><th>Return</th><th>Win</th><th>DD</th><th>Bars</th><th>Contribution</th><th>Reason</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="10">No regime rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchRegimeFilterCounterfactual() {
  const host = document.querySelector("#research-regime-filter-counterfactual-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading regime filter counterfactual lab...</p>`;
    const payload = await apiGet("/api/research/regime-filter-counterfactual?includeRecentWindows=true");
    host.innerHTML = renderResearchRegimeFilterCounterfactual(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Regime filter counterfactual lab could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchRegimeFilterCounterfactual(payload) {
  const verdict = payload.verdict || {};
  const audit = payload.antiLookaheadAudit || {};
  const comparison = payload.comparison || {};
  const context = payload.runContext || {};
  const baseline = payload.baseline || {};
  const baselineFull = baseline.fullPeriod || {};
  const baselineWf = (baseline.walkForward || {}).summary || {};
  const tone = verdict.action === "REVIEW_REGIME_FILTER" ? "positive" : verdict.action === "RESEARCH_MORE" ? "neutral" : "negative";
  const rows = (payload.variants || []).map((variant) => {
    const full = variant.fullPeriod || {};
    const wf = (variant.walkForward || {}).summary || {};
    const retention = variant.tradeRetention || {};
    const eligibility = variant.eligibility || {};
    const rowTone = eligibility.status === "REVIEWABLE" ? "positive" : variant.id === "baseline" ? "neutral" : "negative";
    return `
      <tr>
        <td>${escapeHtml(variant.id || "-")}</td>
        <td class="${rowTone}">${escapeHtml(eligibility.status || variant.stabilityStatus || "-")}</td>
        <td>${escapeHtml(variant.stabilityStatus || "-")}</td>
        <td>${full.trades ?? "-"}</td>
        <td>${formatNumber(retention.retainedPct)}%</td>
        <td>${formatNumber(full.profitFactor)}</td>
        <td class="${Number(full.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(full.totalReturnPct || 0)}%</td>
        <td>${formatNumber(full.maxDrawdownPct)}%</td>
        <td>${wf.passFoldCount ?? 0}/${(variant.walkForward?.folds || []).length || "-"}</td>
        <td>${wf.negativeFoldCount ?? 0}</td>
        <td class="${Number(wf.worstFoldReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(wf.worstFoldReturnPct || 0)}%</td>
        <td>${escapeHtml(wf.returnConcentrationStatus || "-")}</td>
      </tr>
    `;
  }).join("");
  const foldDetails = (payload.variants || []).map((variant) => {
    const foldRows = ((variant.walkForward || {}).folds || []).map((fold) => `
      <tr>
        <td>${escapeHtml(variant.id || "-")}</td>
        <td>${fold.fold ?? "-"}</td>
        <td class="${fold.status === "PASS" ? "positive" : fold.status === "WATCH" ? "neutral" : "negative"}">${escapeHtml(fold.status || "-")}</td>
        <td>${fold.trades ?? 0}</td>
        <td>${formatNumber(fold.profitFactor)}</td>
        <td class="${Number(fold.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(fold.totalReturnPct || 0)}%</td>
        <td>${formatNumber(fold.maxDrawdownPct)}%</td>
        <td>${escapeHtml(fold.startTime || "-")}</td>
        <td>${escapeHtml(fold.endTime || "-")}</td>
      </tr>
    `).join("");
    return foldRows;
  }).join("");
  const auditItems = (audit.details || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const warnings = (payload.warnings || []).concat(audit.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Regime Filter Counterfactual <span class="${tone}">${escapeHtml(verdict.action || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(verdict.reason || "-")}</strong> ${escapeHtml(verdict.nextAction || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Market</span><strong>${escapeHtml((payload.candidate || {}).symbol || "-")} ${escapeHtml((payload.candidate || {}).timeframe || "-")}</strong></div>
      <div class="metric"><span>Baseline</span><strong>${baselineFull.trades ?? 0} trades PF ${formatNumber(baselineFull.profitFactor)}</strong></div>
      <div class="metric"><span>Baseline folds</span><strong>${baselineWf.passFoldCount ?? 0} pass / ${baselineWf.negativeFoldCount ?? 0} negative</strong></div>
      <div class="metric"><span>Best stability</span><strong>${escapeHtml(comparison.bestStabilityVariant || "-")}</strong></div>
      <div class="metric"><span>Best conservative</span><strong>${escapeHtml(comparison.bestConservativeVariant || "-")}</strong></div>
      <div class="metric"><span>Anti-lookahead</span><strong>${escapeHtml(audit.status || "-")}</strong></div>
      <div class="metric"><span>Candles</span><strong>${context.candlesUsed ?? "-"} ${escapeHtml(context.firstCandleTime || "")}</strong></div>
      <div class="metric"><span>Costs</span><strong>${formatNumber(context.takerFeePct, 4)}% / ${formatNumber(context.slippageBps, 2)} bps</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Variant</th><th>Eligibility</th><th>Stability</th><th>Trades</th><th>Retained</th><th>PF</th><th>Return</th><th>DD</th><th>Pass folds</th><th>Neg</th><th>Worst</th><th>Concentration</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="12">No counterfactual variants returned.</td></tr>`}</tbody>
    </table>
    <details>
      <summary>Fold details</summary>
      <table class="trade-table">
        <thead><tr><th>Variant</th><th>Fold</th><th>Status</th><th>Trades</th><th>PF</th><th>Return</th><th>DD</th><th>Start</th><th>End</th></tr></thead>
        <tbody>${foldDetails || `<tr><td colspan="9">No fold rows returned.</td></tr>`}</tbody>
      </table>
    </details>
    <details>
      <summary>Anti-lookahead audit</summary>
      <ul class="backtest-warnings">${auditItems || `<li>No audit details returned.</li>`}</ul>
    </details>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
    <p class="modal-note">Research-only counterfactual. It does not promote, write config, enable paper, run paper ticks, or touch real trading.</p>
  `;
}

async function loadResearchDataCostAudit() {
  const host = document.querySelector("#research-data-cost-audit-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading data/cost consistency audit...</p>`;
    const payload = await apiGet("/api/research/data-cost-consistency-audit");
    host.innerHTML = renderResearchDataCostAudit(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Data/cost consistency audit could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchDataCostAudit(payload) {
  const summary = payload.summary || {};
  const rec = payload.recommendation || {};
  const context = payload.runContext || {};
  const comparable = payload.comparability || {};
  const tone = payload.status === "CONSISTENT" ? "positive" : payload.status === "FAIL" ? "negative" : "neutral";
  const rows = (payload.checks || []).map((check) => {
    const rowTone = check.pass ? "positive" : check.severity === "FAIL" ? "negative" : "neutral";
    return `
      <tr>
        <td>${escapeHtml(check.name || "-")}</td>
        <td class="${rowTone}">${check.pass ? "pass" : "review"}</td>
        <td>${escapeHtml(check.severity || "-")}</td>
        <td>${escapeHtml(check.detail || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Data/Cost Consistency Audit <span class="${tone}">${escapeHtml(payload.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(rec.action || "-")}</strong> ${escapeHtml(rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Passing</span><strong>${summary.passing ?? 0}/${summary.checks ?? 0}</strong></div>
      <div class="metric"><span>Warnings</span><strong>${summary.warnings ?? 0}</strong></div>
      <div class="metric"><span>Blocking</span><strong>${summary.blocking ?? 0}</strong></div>
      <div class="metric"><span>Comparable</span><strong>${escapeHtml(comparable.status || "-")}</strong></div>
      <div class="metric"><span>Source</span><strong>${escapeHtml(context.source || "-")}</strong></div>
      <div class="metric"><span>Fill model</span><strong>${escapeHtml(context.fillModel || "-")}</strong></div>
      <div class="metric"><span>Fees/slip</span><strong>${formatNumber(context.takerFeePct, 4)}% / ${formatNumber(context.slippageBps, 2)} bps</strong></div>
      <div class="metric"><span>Candles</span><strong>${context.candlesUsed ?? "-"} / ${context.expectedCandles ?? "-"}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Check</th><th>Status</th><th>Severity</th><th>Detail</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="4">No consistency checks returned.</td></tr>`}</tbody>
    </table>
    <table class="trade-table">
      <tbody>
        <tr><th>Run window</th><td>${escapeHtml(context.firstCandleTime || "-")} to ${escapeHtml(context.lastCandleTime || "-")}</td></tr>
        <tr><th>Comparability</th><td><strong>${escapeHtml(comparable.status || "-")}</strong> ${escapeHtml(comparable.summary || "")}</td></tr>
      </tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
    <p class="modal-note">Audit is read-only. It does not promote, write config, enable paper, run paper ticks, or touch real trading.</p>
  `;
}

async function loadResearchTimeframePresetSearch() {
  const host = document.querySelector("#research-timeframe-preset-search-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading timeframe preset search...</p>`;
    const payload = await apiGet("/api/research/timeframe-preset-search");
    host.innerHTML = renderResearchTimeframePresetSearch(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Timeframe preset search could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function presetSummaryText(row) {
  if (!row) return "-";
  return `${escapeHtml(row.timeframe || "-")} ${escapeHtml(row.presetFamily || "-")} PF ${formatNumber(row.profitFactor)} Ret ${formatSigned(row.totalReturnPct || 0)}%`;
}

function renderResearchTimeframePresetSearch(payload) {
  const search = payload.search || {};
  const summary = payload.summary || {};
  const rec = summary.recommendation || {};
  const rows = (payload.rows || []).slice(0, 30).map((row) => {
    const tone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    const horizon = row.timeHorizon || {};
    return `
      <tr>
        <td>${escapeHtml(row.presetFamily || "-")}</td>
        <td>${escapeHtml(row.presetName || "-")}</td>
        <td>${escapeHtml(row.timeframe || "-")}</td>
        <td class="${tone}">${escapeHtml(row.status || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.tradesPerMonth)}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(horizon.emaTrendHours)}h</td>
        <td>${formatNumber(horizon.cooldownHours)}h</td>
        <td>${formatNumber(row.score)}</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Timeframe Preset Search Lab <span class="neutral">${escapeHtml(rec.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(rec.action || "-")}</strong> ${escapeHtml(rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Symbol</span><strong>${escapeHtml(search.symbol || "-")}</strong></div>
      <div class="metric"><span>Timeframes</span><strong>${escapeHtml((search.timeframes || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Baseline</span><strong>${presetSummaryText(summary.baseline)}</strong></div>
      <div class="metric"><span>Best 15m</span><strong>${presetSummaryText(summary.best15m)}</strong></div>
      <div class="metric"><span>Best 1h</span><strong>${presetSummaryText(summary.best1h)}</strong></div>
      <div class="metric"><span>Best 4h</span><strong>${presetSummaryText(summary.best4h)}</strong></div>
      <div class="metric"><span>Best normalized</span><strong>${presetSummaryText(summary.bestTimeNormalized)}</strong></div>
      <div class="metric"><span>Rows</span><strong>${payload.rows?.length || 0}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Family</th><th>Preset</th><th>TF</th><th>Status</th><th>Trades</th><th>/Month</th><th>PF</th><th>Return</th><th>DD</th><th>Trend hrs</th><th>Cooldown hrs</th><th>Score</th><th>Reason</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="13">No preset rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchCandidateDeepCompare() {
  const host = document.querySelector("#research-candidate-deep-compare-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading candidate deep compare...</p>`;
    const payload = await apiGet("/api/research/candidate-deep-compare");
    host.innerHTML = renderResearchCandidateDeepCompare(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Candidate deep compare could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderCompareMetricRow(label, baseline, challenger, formatter) {
  const fmt = formatter || ((value) => value ?? "-");
  return `
    <tr>
      <td>${escapeHtml(label)}</td>
      <td>${fmt(baseline)}</td>
      <td>${fmt(challenger)}</td>
    </tr>
  `;
}

function renderResearchCandidateDeepCompare(payload) {
  const comparison = payload.comparison || {};
  const recommendation = payload.recommendation || {};
  const evidence = payload.evidence || {};
  const activity = evidence.activity || {};
  const stress = evidence.stress || {};
  const walk = evidence.walkForward || {};
  const regime = evidence.regime || {};
  const selectedSource = payload.selectedChallengerSource || {};
  const eligibility = payload.replacementEligibility || {};
  const researchVerdict = payload.researchVerdict || {};
  const baseline = payload.baseline || {};
  const challenger = payload.challenger || {};
  const ba = activity.baseline || {};
  const ca = activity.challenger || {};
  const tone = comparison.winner === "CHALLENGER" ? "positive" : comparison.winner === "BASELINE" ? "neutral" : "negative";
  const verdictTone = researchVerdict.action === "REVIEW_CHALLENGER" ? "positive" : researchVerdict.action === "RESEARCH_CHALLENGER_MORE" ? "neutral" : "negative";
  const eligibilityTone = eligibility.eligible ? "positive" : "negative";
  const metricRows = [
    renderCompareMetricRow("Status", ba.status, ca.status, (value) => escapeHtml(value || "-")),
    renderCompareMetricRow("Trades", ba.trades, ca.trades),
    renderCompareMetricRow("Trades/month", ba.tradesPerMonth, ca.tradesPerMonth, formatNumber),
    renderCompareMetricRow("Profit factor", ba.profitFactor, ca.profitFactor, formatNumber),
    renderCompareMetricRow("Return", ba.totalReturnPct, ca.totalReturnPct, (value) => `${formatSigned(value || 0)}%`),
    renderCompareMetricRow("Max DD", ba.maxDrawdownPct, ca.maxDrawdownPct, (value) => `${formatNumber(value)}%`),
    renderCompareMetricRow("Walk-forward", walk.baseline?.status, walk.challenger?.status, (value) => escapeHtml(value || "-")),
    renderCompareMetricRow("Stress", stress.baseline?.status, stress.challenger?.status, (value) => escapeHtml(value || "-")),
    renderCompareMetricRow("Regime", regime.baseline?.regimeDependencyStatus, regime.challenger?.regimeDependencyStatus, (value) => escapeHtml(value || "-"))
  ].join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const eligibilityReasons = (eligibility.reasons || []).join(", ") || "none";
  const lowTradeWarning = (eligibility.reasons || []).includes("LOW_TRADE_COUNT") || (payload.warnings || []).includes("LOW_TRADE_COUNT");
  return `
    <h3 class="modal-section-title">Candidate Deep Compare <span class="${tone}">${escapeHtml(comparison.winner || "NO_DECISION")}</span></h3>
    <p class="modal-note"><strong class="${verdictTone}">${escapeHtml(researchVerdict.action || recommendation.action || "-")}</strong> ${escapeHtml(researchVerdict.reason || recommendation.reason || comparison.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Baseline</span><strong>${escapeHtml(baseline.symbol || "-")} ${escapeHtml(baseline.timeframe || "-")}</strong></div>
      <div class="metric"><span>Challenger</span><strong>${escapeHtml(challenger.symbol || "-")} ${escapeHtml(challenger.timeframe || "-")}</strong></div>
      <div class="metric"><span>Source</span><strong>${escapeHtml(selectedSource.source || "preset")}</strong></div>
      <div class="metric"><span>Source rank</span><strong>${selectedSource.rank ?? "-"}</strong></div>
      <div class="metric"><span>Preset</span><strong>${escapeHtml(challenger.presetName || "-")}</strong></div>
      <div class="metric"><span>Replacement eligible</span><strong class="${eligibilityTone}">${eligibility.eligible ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Low trade warning</span><strong class="${lowTradeWarning ? "negative" : "positive"}">${lowTradeWarning ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Score diff</span><strong>${formatSigned(comparison.scoreDiff || 0)}</strong></div>
    </div>
    <p class="modal-note"><strong>Eligibility:</strong> ${escapeHtml(eligibilityReasons)}. <strong>Params:</strong> ${escapeHtml(selectedSource.paramsSource || challenger.presetFamily || "-")}${selectedSource.batchFile ? `. Batch: ${escapeHtml(selectedSource.batchFile)}` : ""}</p>
    <p class="modal-note">${escapeHtml(comparison.tradeoffSummary || comparison.reason || "")}</p>
    <table class="trade-table">
      <thead><tr><th>Metric</th><th>Baseline</th><th>Challenger</th></tr></thead>
      <tbody>${metricRows}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchOptimizerReproducibilityAudit() {
  const host = document.querySelector("#research-optimizer-reproducibility-audit-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Running optimizer reproducibility audit...</p>`;
    const payload = await apiGet("/api/research/optimizer-reproducibility-audit");
    host.innerHTML = renderResearchOptimizerReproducibilityAudit(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Optimizer reproducibility audit could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchOptimizerReproducibilityAudit(payload) {
  const source = payload.source || {};
  const summary = payload.summary || {};
  const rec = summary.recommendation || {};
  const worst = summary.worstMismatch || {};
  const rows = (payload.rows || []).slice(0, 20).map((row) => {
    const rerun = (row.reruns || [])[0] || {};
    const diffs = row.diffs || {};
    const tone = row.reproducibilityStatus === "REPRODUCIBLE" ? "positive" : row.reproducibilityStatus === "WATCH" ? "neutral" : "negative";
    return `
      <tr>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td class="${tone}">${escapeHtml(row.reproducibilityStatus || "-")}</td>
        <td>${escapeHtml(row.original?.status || "-")} -> ${escapeHtml(rerun.status || "-")}</td>
        <td>${row.original?.trades ?? 0} -> ${rerun.trades ?? 0}</td>
        <td>${formatNumber(row.original?.profitFactor)} -> ${formatNumber(rerun.profitFactor)}</td>
        <td>${formatSigned(row.original?.totalReturnPct || 0)}% -> ${formatSigned(rerun.totalReturnPct || 0)}%</td>
        <td>${formatNumber(diffs.returnDiffMax)}%</td>
        <td>${formatNumber(diffs.profitFactorDiffMax)}</td>
        <td>${escapeHtml((row.rejectionReasons || []).join(", ") || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const worstText = worst.strategy ? `${worst.strategy} ${worst.symbol} ${worst.timeframe} ${worst.reproducibilityStatus}` : "-";
  return `
    <h3 class="modal-section-title">Optimizer Reproducibility Audit <span class="neutral">${escapeHtml(rec.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Worst mismatch:</strong> ${escapeHtml(worstText)}. ${escapeHtml(rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Source</span><strong>${source.generatedBatch ? "generated batch" : "batch file"}</strong></div>
      <div class="metric"><span>Top N</span><strong>${source.topN ?? "-"}</strong></div>
      <div class="metric"><span>Reruns</span><strong>${source.reruns ?? "-"}</strong></div>
      <div class="metric"><span>Reproducible</span><strong>${summary.reproducibleCount ?? 0}</strong></div>
      <div class="metric"><span>Watch</span><strong>${summary.watchCount ?? 0}</strong></div>
      <div class="metric"><span>Unstable</span><strong>${summary.unstableCount ?? 0}</strong></div>
      <div class="metric"><span>Fail</span><strong>${summary.failCount ?? 0}</strong></div>
      <div class="metric"><span>Saved path</span><strong>${escapeHtml(payload.savedPath || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Strategy</th><th>Market</th><th>Audit</th><th>Status</th><th>Trades</th><th>PF</th><th>Return</th><th>Ret diff</th><th>PF diff</th><th>Reasons</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="10">No audit rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchMultiStrategyMatrix() {
  const host = document.querySelector("#research-multi-strategy-matrix-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading multi-strategy matrix...</p>`;
    const payload = await apiGet("/api/research/multi-strategy-matrix");
    host.innerHTML = renderResearchMultiStrategyMatrix(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Multi-strategy matrix could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchMultiStrategyMatrix(payload) {
  const search = payload.search || {};
  const summary = payload.summary || {};
  const rec = summary.recommendation || {};
  const best = summary.bestRawCandidate || summary.bestOverall || {};
  const bestReplacement = summary.bestReplacementCandidate || {};
  const active = (payload.rows || []).find((row) => row.isActiveBaseline) || {};
  const rows = (payload.rows || []).slice(0, 25).map((row) => {
    const tone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    const eligibleTone = row.replacementEligible ? "positive" : row.isActiveBaseline ? "neutral" : "negative";
    const rejection = (row.replacementRejectionReasons || []).join(", ") || "-";
    return `
      <tr>
        <td>${row.rawRank ?? row.rank ?? "-"}</td>
        <td>${row.practicalRank ?? "-"}</td>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td>${row.isActiveBaseline ? "yes" : ""}</td>
        <td class="${tone}">${escapeHtml(row.status || "-")}</td>
        <td class="${eligibleTone}">${row.replacementEligible ? "yes" : "no"}</td>
        <td>${escapeHtml(row.evidenceTier || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.tradesPerMonth)}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.practicalScore)}</td>
        <td>${escapeHtml(rejection)}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const bestText = best.strategy ? `${best.strategy} ${best.symbol} ${best.timeframe} PF ${best.profitFactor} Ret ${best.totalReturnPct}%` : "-";
  const replacementText = bestReplacement.strategy ? `${bestReplacement.strategy} ${bestReplacement.symbol} ${bestReplacement.timeframe} PF ${bestReplacement.profitFactor} Ret ${bestReplacement.totalReturnPct}%` : "none";
  return `
    <h3 class="modal-section-title">Multi-Strategy Search Matrix <span class="neutral">${escapeHtml(rec.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Best raw:</strong> ${escapeHtml(bestText)}. <strong>Best replacement:</strong> ${escapeHtml(replacementText)}. ${escapeHtml(summary.recommendationExplanation || rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Active raw rank</span><strong>${summary.activeBaselineRawRank ?? summary.activeBaselineRank ?? "-"}</strong></div>
      <div class="metric"><span>Active practical rank</span><strong>${summary.activeBaselinePracticalRank ?? "-"}</strong></div>
      <div class="metric"><span>Eligible replacements</span><strong>${summary.replacementEligibleCount ?? 0}</strong></div>
      <div class="metric"><span>PASS/WARN</span><strong>${summary.passCount ?? 0}</strong></div>
      <div class="metric"><span>FAIL</span><strong>${summary.failCount ?? 0}</strong></div>
      <div class="metric"><span>Unsupported</span><strong>${summary.unsupportedCount ?? 0}</strong></div>
      <div class="metric"><span>Rows</span><strong>${payload.rows?.length || 0}</strong></div>
      <div class="metric"><span>Active</span><strong>${active.strategy ? `${escapeHtml(active.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Symbols</span><strong>${escapeHtml((search.symbols || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Timeframes</span><strong>${escapeHtml((search.timeframes || []).join(", ") || "-")}</strong></div>
    </div>
    <p class="modal-note">${escapeHtml(summary.rankingExplanation || "")}</p>
    <table class="trade-table">
      <thead><tr><th>Raw</th><th>Practical</th><th>Strategy</th><th>Market</th><th>Active</th><th>Status</th><th>Eligible</th><th>Tier</th><th>Trades</th><th>/Month</th><th>PF</th><th>Return</th><th>DD</th><th>Practical Score</th><th>Replacement Rejection</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="15">No matrix rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchMultiStrategyOptimizerBatch() {
  const host = document.querySelector("#research-multi-strategy-optimizer-batch-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Running bounded optimizer batch...</p>`;
    const payload = await apiGet("/api/research/multi-strategy-optimizer-batch");
    host.innerHTML = renderResearchMultiStrategyOptimizerBatch(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Multi-strategy optimizer batch could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchMultiStrategyOptimizerBatch(payload) {
  const search = payload.search || {};
  const summary = payload.summary || {};
  const rec = summary.recommendation || {};
  const best = summary.bestRawCandidate || summary.bestOverall || {};
  const bestRepro = summary.bestReproducibleCandidate || {};
  const replacement = summary.bestReplacementCandidate || {};
  const active = payload.activeBaseline || {};
  const skipped = (payload.skippedStrategies || []).map((item) => `${item.strategy}: ${item.reason}`).join(", ");
  const rows = (payload.rows || []).slice(0, 25).map((row) => {
    const tone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    const eligibleTone = row.replacementEligible ? "positive" : row.isActiveBaseline ? "neutral" : "negative";
    const reproTone = row.reproducibilityStatus === "REPRODUCIBLE" ? "positive" : row.reproducibilityStatus === "WATCH" || row.reproducibilityStatus === "NOT_CHECKED" ? "neutral" : "negative";
    const gateTone = row.qualityGateStatus === "REPRODUCIBLE" ? "positive" : row.qualityGateStatus === "WATCH" || row.qualityGateStatus === "RAW_ONLY" ? "neutral" : "negative";
    const rejection = (row.replacementRejectionReasons || []).join(", ") || "-";
    return `
      <tr>
        <td>${row.rawRank ?? row.rank ?? "-"}</td>
        <td>${row.practicalRank ?? "-"}</td>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td>${row.isActiveBaseline ? "yes" : ""}</td>
        <td class="${tone}">${escapeHtml(row.status || "-")}</td>
        <td class="${reproTone}">${escapeHtml(row.reproducibilityStatus || "NOT_CHECKED")}</td>
        <td class="${gateTone}">${escapeHtml(row.qualityGateStatus || "RAW_ONLY")}</td>
        <td>${escapeHtml(row.finalCandidateTier || "RAW")}</td>
        <td class="${eligibleTone}">${row.replacementEligible ? "yes" : "no"}</td>
        <td>${escapeHtml(row.evidenceTier || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.tradesPerMonth)}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.score)}</td>
        <td>${formatNumber(row.practicalScore)}</td>
        <td>${escapeHtml(row.paramsSource || "-")}</td>
        <td>${escapeHtml(rejection)}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const bestText = best.strategy ? `${best.strategy} ${best.symbol} ${best.timeframe} PF ${best.profitFactor} Ret ${best.totalReturnPct}%` : "-";
  const reproText = bestRepro.strategy ? `${bestRepro.strategy} ${bestRepro.symbol} ${bestRepro.timeframe} ${bestRepro.reproducibilityStatus} PF ${bestRepro.profitFactor} Ret ${bestRepro.totalReturnPct}%` : "none";
  const replacementText = replacement.strategy ? `${replacement.strategy} ${replacement.symbol} ${replacement.timeframe} PF ${replacement.profitFactor} Ret ${replacement.totalReturnPct}%` : "none";
  return `
    <h3 class="modal-section-title">Multi-Strategy Optimizer Batch <span class="neutral">${escapeHtml(rec.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Best raw:</strong> ${escapeHtml(bestText)}. <strong>Best reproducible/watch:</strong> ${escapeHtml(reproText)}. <strong>Best replacement:</strong> ${escapeHtml(replacementText)}. ${escapeHtml(rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Active practical rank</span><strong>${summary.activeBaselinePracticalRank ?? "-"}</strong></div>
      <div class="metric"><span>Eligible replacements</span><strong>${summary.replacementEligibleCount ?? 0}</strong></div>
      <div class="metric"><span>Raw candidates</span><strong>${summary.rawCandidateCount ?? 0}</strong></div>
      <div class="metric"><span>Reproducible</span><strong>${summary.reproducibleCandidateCount ?? 0}</strong></div>
      <div class="metric"><span>Watch</span><strong>${summary.watchCandidateCount ?? 0}</strong></div>
      <div class="metric"><span>Unstable</span><strong>${summary.unstableCandidateCount ?? 0}</strong></div>
      <div class="metric"><span>Gate rejected</span><strong>${summary.rejectedByQualityGateCount ?? 0}</strong></div>
      <div class="metric"><span>PASS/WARN</span><strong>${summary.passCount ?? 0}</strong></div>
      <div class="metric"><span>FAIL</span><strong>${summary.failCount ?? 0}</strong></div>
      <div class="metric"><span>Skipped</span><strong>${summary.skippedCount ?? 0}</strong></div>
      <div class="metric"><span>Rows</span><strong>${payload.rows?.length || 0}</strong></div>
      <div class="metric"><span>Evaluated combos</span><strong>${search.evaluatedCombos ?? "-"}</strong></div>
      <div class="metric"><span>Grid cap</span><strong>${search.maxCombosPerStrategy ?? "-"}</strong></div>
      <div class="metric"><span>Active</span><strong>${active.strategy ? `${escapeHtml(active.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Saved path</span><strong>${escapeHtml(payload.savedPath || "-")}</strong></div>
    </div>
    <p class="modal-note">${escapeHtml(summary.qualityGateExplanation || "")}</p>
    <p class="modal-note"><strong>Discovered:</strong> ${escapeHtml((payload.discoveredStrategies || []).join(", ") || "-")}</p>
    ${skipped ? `<p class="modal-note"><strong>Skipped:</strong> ${escapeHtml(skipped)}</p>` : ""}
    <table class="trade-table">
      <thead><tr><th>Raw</th><th>Practical</th><th>Strategy</th><th>Market</th><th>Active</th><th>Status</th><th>Repro</th><th>Gate</th><th>Final tier</th><th>Eligible</th><th>Evidence</th><th>Trades</th><th>/Month</th><th>PF</th><th>Return</th><th>DD</th><th>Score</th><th>Practical</th><th>Source</th><th>Rejection</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="20">No optimizer batch rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchStabilityFirstChallengerSearch() {
  const host = document.querySelector("#research-stability-first-challenger-search-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Running stability-first challenger search...</p>`;
    const payload = await apiGet("/api/research/stability-first-challenger-search");
    host.innerHTML = renderResearchStabilityFirstChallengerSearch(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Stability-first challenger search could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchStabilityFirstChallengerSearch(payload) {
  const search = payload.search || {};
  const summary = payload.summary || {};
  const verdict = payload.verdict || {};
  const benchmark = payload.benchmark || {};
  const benchmarkFull = benchmark.fullPeriod || {};
  const benchmarkWalk = benchmark.walkForward || {};
  const bestStable = payload.bestStableCandidate || {};
  const bestEligible = payload.bestEligibleChallenger || {};
  const bestResearched = payload.bestResearchedCandidate || {};
  const topRaw = payload.topRawScreeningCandidate || payload.bestRawCandidate || {};
  const formatGate = (gate) => typeof gate === "string" ? gate : `${gate.name || "gate"}: ${gate.detail || ""}`.trim();
  const topRows = (payload.topCandidates || []).slice(0, 20).map((row) => {
    const full = row.fullPeriod || {};
    const walk = row.walkForward || {};
    const stress = row.stress || {};
    const repro = row.reproducibility || {};
    const concentration = row.returnConcentration || {};
    const eligible = row.eligibility || {};
    const tone = eligible.status === "CHALLENGER_ELIGIBLE" ? "positive" : row.tier === "CHRONOLOGICALLY_TESTED" ? "neutral" : "negative";
    const foldTotal = walk.foldsEvaluated ?? (walk.folds || []).length ?? 0;
    const foldText = `${walk.foldPassCount ?? 0}/${foldTotal}`;
    const reasons = (eligible.failedGates || eligible.reasons || row.rejectionReasons || []).slice(0, 3).map(formatGate).join(", ") || "-";
    const params = row.params ? JSON.stringify(row.params) : "{}";
    return `
      <tr>
        <td>${row.rank ?? "-"}</td>
        <td class="${tone}">${escapeHtml(row.tier || "-")}</td>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td>${formatNumber(row.stabilityScore)}</td>
        <td>${full.trades ?? row.trades ?? 0}</td>
        <td>${formatNumber(full.profitFactor ?? row.profitFactor)}</td>
        <td class="${(full.totalReturnPct ?? row.totalReturnPct ?? 0) >= 0 ? "positive" : "negative"}">${formatSigned(full.totalReturnPct ?? row.totalReturnPct ?? 0)}%</td>
        <td>${formatNumber(full.maxDrawdownPct ?? row.maxDrawdownPct)}%</td>
        <td>${escapeHtml(foldText)}</td>
        <td>${walk.negativeFoldCount ?? 0}</td>
        <td class="${(walk.worstFoldReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(walk.worstFoldReturnPct || 0)}%</td>
        <td>${formatNumber(walk.medianFoldProfitFactor)}</td>
        <td>${formatNumber(concentration.bestFoldContributionPct)}%</td>
        <td>${escapeHtml(stress.status || "-")}</td>
        <td>${escapeHtml(repro.status || "-")}</td>
        <td class="${tone}">${escapeHtml(eligible.status || "-")}</td>
        <td>${escapeHtml(reasons)}</td>
        <td><details><summary>Params</summary><code>${escapeHtml(params)}</code></details></td>
      </tr>
    `;
  }).join("");
  const skipped = (search.strategiesSkipped || payload.strategiesSkipped || []).map((item) => `${item.strategy}: ${item.reason}`).join(", ");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const benchmarkText = benchmark.strategy ? `${benchmark.strategy} ${benchmark.symbol} ${benchmark.timeframe}` : "-";
  const bestStableText = bestStable.strategy ? `${bestStable.strategy} ${bestStable.symbol} ${bestStable.timeframe} score ${bestStable.stabilityScore ?? "-"}` : "none";
  const bestEligibleText = bestEligible.strategy ? `${bestEligible.strategy} ${bestEligible.symbol} ${bestEligible.timeframe} score ${bestEligible.stabilityScore ?? "-"}` : "none";
  const bestResearchedText = bestResearched.strategy ? `${bestResearched.strategy} ${bestResearched.symbol} ${bestResearched.timeframe} ${bestResearched.eligibility?.status || bestResearched.tier || ""} score ${bestResearched.stabilityScore ?? "-"}` : "none";
  const topRawText = topRaw.strategy ? `${topRaw.strategy} ${topRaw.symbol} ${topRaw.timeframe} ret ${topRaw.totalReturnPct ?? "-"}%` : "none";
  return `
    <h3 class="modal-section-title">Stability-First Challenger Search <span class="neutral">${escapeHtml(verdict.action || "NO_ACTION")}</span></h3>
    <p class="modal-note">${escapeHtml(verdict.summary || verdict.reason || "Research-only challenger search. Candidates must survive chronological validation before review.")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Benchmark</span><strong>${escapeHtml(benchmarkText)}</strong></div>
      <div class="metric"><span>Benchmark score</span><strong>${formatNumber(benchmark.stabilityScore)}</strong></div>
      <div class="metric"><span>Benchmark folds</span><strong>${benchmarkWalk.foldPassCount ?? 0}/${benchmarkWalk.foldsEvaluated ?? (benchmarkWalk.folds || []).length ?? 0}</strong></div>
      <div class="metric"><span>Benchmark PF</span><strong>${formatNumber(benchmarkFull.profitFactor)}</strong></div>
      <div class="metric"><span>Benchmark return</span><strong>${formatSigned(benchmarkFull.totalReturnPct || 0)}%</strong></div>
      <div class="metric"><span>Score direction</span><strong>${escapeHtml(payload.stabilityScoreDirection || "higher_is_better")}</strong></div>
      <div class="metric"><span>Top raw</span><strong>${escapeHtml(topRawText)}</strong></div>
      <div class="metric"><span>Best researched</span><strong>${escapeHtml(bestResearchedText)}</strong></div>
      <div class="metric"><span>Best stable</span><strong>${escapeHtml(bestStableText)}</strong></div>
      <div class="metric"><span>Best eligible</span><strong>${escapeHtml(bestEligibleText)}</strong></div>
      <div class="metric"><span>Raw combos</span><strong>${search.rawCombosEvaluated ?? summary.rawCombosEvaluated ?? 0}</strong></div>
      <div class="metric"><span>Chronological</span><strong>${search.candidatesChronologicallyTested ?? summary.chronologicalValidationCount ?? 0}</strong></div>
      <div class="metric"><span>Eligible</span><strong>${summary.eligibleCount ?? summary.eligibleChallengerCount ?? 0}</strong></div>
      <div class="metric"><span>Skipped strategies</span><strong>${(search.strategiesSkipped || []).length}</strong></div>
      <div class="metric"><span>Saved report</span><strong>${escapeHtml(payload.savedPath || payload.savedReportPath || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>Scoring:</strong> ${escapeHtml(summary.scoringSummary || "Stability score rewards fold consistency, recent-window consistency, cost-stress survival, reproducibility, and low return concentration. Full-period return is tertiary.")}</p>
    <p class="modal-note"><strong>Markets:</strong> ${escapeHtml((search.marketsSearched || []).map((market) => typeof market === "string" ? market : `${market.symbol || "-"} ${market.timeframe || "-"}`).join(", ") || "-")} <strong>Strategies:</strong> ${escapeHtml((search.strategiesSearched || []).join(", ") || "-")}</p>
    ${skipped ? `<p class="modal-note"><strong>Skipped:</strong> ${escapeHtml(skipped)}</p>` : ""}
    <table class="trade-table">
      <thead><tr><th>Rank</th><th>Tier</th><th>Strategy</th><th>Market</th><th>Stability</th><th>Trades</th><th>PF</th><th>Return</th><th>DD</th><th>Folds</th><th>Neg</th><th>Worst Fold</th><th>Median PF</th><th>Concentration</th><th>Stress</th><th>Repro</th><th>Eligibility</th><th>Reason</th><th>Params</th></tr></thead>
      <tbody>${topRows || `<tr><td colspan="19">No challengers entered chronological validation.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchReproducibleCandidateDrilldown() {
  const host = document.querySelector("#research-reproducible-candidate-drilldown-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Running reproducible candidate drilldown...</p>`;
    const payload = await apiGet("/api/research/reproducible-candidate-drilldown");
    host.innerHTML = renderResearchReproducibleCandidateDrilldown(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Reproducible candidate drilldown could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchReproducibleCandidateDrilldown(payload) {
  const summary = payload.summary || {};
  const source = payload.source || {};
  const rec = summary.recommendation || {};
  const best = summary.bestCandidate || {};
  const rows = (payload.candidates || []).slice(0, 20).map((row) => {
    const verdict = row.verdict || {};
    const eligibility = row.replacementEligibility || {};
    const scorecard = row.scorecard || {};
    const tone = verdict.action === "REVIEW_FOR_PROMOTION" ? "positive" : verdict.action === "RESEARCH_MORE" || verdict.action === "WATCH" ? "neutral" : "negative";
    const reasons = (eligibility.reasons || []).join(", ") || "-";
    return `
      <tr>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td>${escapeHtml(row.reproducibilityStatus || "-")}</td>
        <td>${escapeHtml(row.activity?.status || "-")}</td>
        <td>${escapeHtml(row.stress?.status || "-")}</td>
        <td>${escapeHtml(row.walkForward?.status || "-")}</td>
        <td>${escapeHtml(row.regime?.regimeDependencyStatus || "-")}</td>
        <td>${row.activity?.trades ?? 0}</td>
        <td>${formatNumber(row.activity?.profitFactor)}</td>
        <td class="${(row.activity?.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(row.activity?.totalReturnPct || 0)}%</td>
        <td>${formatNumber(scorecard.overallScore)}</td>
        <td class="${tone}">${escapeHtml(verdict.action || "-")}</td>
        <td>${escapeHtml(reasons)}</td>
      </tr>
    `;
  }).join("");
  const bestText = best.strategy ? `${best.strategy} ${best.symbol} ${best.timeframe} ${best.verdict?.action || ""} score ${best.scorecard?.overallScore ?? "-"}` : "none";
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Reproducible Candidate Drilldown <span class="neutral">${escapeHtml(rec.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Best:</strong> ${escapeHtml(bestText)}. ${escapeHtml(rec.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Selected</span><strong>${summary.selectedCount ?? source.selectedCount ?? 0}</strong></div>
      <div class="metric"><span>Review</span><strong>${summary.reviewForPromotionCount ?? 0}</strong></div>
      <div class="metric"><span>Research more</span><strong>${summary.researchMoreCount ?? 0}</strong></div>
      <div class="metric"><span>Watch</span><strong>${summary.watchCount ?? 0}</strong></div>
      <div class="metric"><span>Discard</span><strong>${summary.discardCount ?? 0}</strong></div>
      <div class="metric"><span>Source</span><strong>${source.generatedBatch ? "generated batch" : source.batchFile ? "batch file" : "-"}</strong></div>
      <div class="metric"><span>Saved path</span><strong>${escapeHtml(payload.savedPath || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Strategy</th><th>Market</th><th>Repro</th><th>Activity</th><th>Stress</th><th>Walk</th><th>Regime</th><th>Trades</th><th>PF</th><th>Return</th><th>Score</th><th>Verdict</th><th>Reasons</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="13">No reproducible/watch candidates selected.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchLeadReview() {
  const host = document.querySelector("#research-lead-review-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Running research lead review...</p>`;
    const payload = await apiGet("/api/research/lead-review");
    host.innerHTML = renderResearchLeadReview(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Research lead review could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchLeadReview(payload) {
  const baseline = payload.baseline || {};
  const lead = payload.lead || {};
  const evidence = payload.evidence || {};
  const activity = evidence.activity || {};
  const baselineActivity = activity.baseline || {};
  const leadActivity = activity.lead || {};
  const comparison = payload.comparison || {};
  const eligibility = payload.replacementEligibility || {};
  const verdict = payload.verdict || {};
  const statuses = [
    ["Activity", leadActivity.status || "-"],
    ["Robustness", evidence.robustness?.status || "-"],
    ["Cost stress", evidence.feeSlippageStress?.status || "-"],
    ["Walk-forward", evidence.walkForward?.status || "-"],
    ["Regime", evidence.regimeBreakdown?.regimeDependencyStatus || "-"],
    ["Deep compare", evidence.deepCompare?.status || "-"]
  ].map(([label, value]) => `
    <div class="metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>
  `).join("");
  const warningItems = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const reasonItems = (eligibility.reasons || []).map((reason) => `<li>${escapeHtml(reason)}</li>`).join("");
  const tone = verdict.action === "REVIEW_FOR_PROMOTION" ? "positive" : verdict.action === "RESEARCH_MORE" ? "neutral" : "negative";
  return `
    <h3 class="modal-section-title">Research Lead Review <span class="${tone}">${escapeHtml(verdict.action || "NO_DECISION")}</span></h3>
    <p class="modal-note">${escapeHtml(verdict.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Lead</span><strong>${escapeHtml(lead.strategy || "-")} ${escapeHtml(lead.symbol || "-")} ${escapeHtml(lead.timeframe || "-")}</strong></div>
      <div class="metric"><span>Lead params</span><strong>${escapeHtml(lead.paramsSource || "-")}</strong></div>
      <div class="metric"><span>Baseline</span><strong>${escapeHtml(baseline.strategy || "-")} ${escapeHtml(baseline.symbol || "-")} ${escapeHtml(baseline.timeframe || "-")}</strong></div>
      <div class="metric"><span>Winner</span><strong>${escapeHtml(comparison.winner || "-")}</strong></div>
      <div class="metric"><span>Eligible</span><strong>${eligibility.eligible ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Saved path</span><strong>${escapeHtml(payload.savedPath || "-")}</strong></div>
      ${statuses}
    </div>
    <table class="trade-table">
      <thead><tr><th>Candidate</th><th>Trades</th><th>Trades/mo</th><th>PF</th><th>Return</th><th>Drawdown</th><th>Win rate</th><th>Status</th></tr></thead>
      <tbody>
        <tr>
          <td>Baseline</td>
          <td>${baselineActivity.trades ?? 0}</td>
          <td>${formatNumber(baselineActivity.tradesPerMonth)}</td>
          <td>${formatNumber(baselineActivity.profitFactor)}</td>
          <td class="${(baselineActivity.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(baselineActivity.totalReturnPct || 0)}%</td>
          <td>${formatNumber(baselineActivity.maxDrawdownPct)}%</td>
          <td>${formatNumber(baselineActivity.winRate)}%</td>
          <td>${escapeHtml(baselineActivity.status || "-")}</td>
        </tr>
        <tr>
          <td>Lead</td>
          <td>${leadActivity.trades ?? 0}</td>
          <td>${formatNumber(leadActivity.tradesPerMonth)}</td>
          <td>${formatNumber(leadActivity.profitFactor)}</td>
          <td class="${(leadActivity.totalReturnPct || 0) >= 0 ? "positive" : "negative"}">${formatSigned(leadActivity.totalReturnPct || 0)}%</td>
          <td>${formatNumber(leadActivity.maxDrawdownPct)}%</td>
          <td>${formatNumber(leadActivity.winRate)}%</td>
          <td>${escapeHtml(leadActivity.status || "-")}</td>
        </tr>
      </tbody>
    </table>
    <p class="modal-note"><strong>Tradeoff:</strong> ${escapeHtml(comparison.tradeoffSummary || "")}</p>
    ${reasonItems ? `<p class="modal-note"><strong>Eligibility blockers</strong></p><ul class="backtest-warnings">${reasonItems}</ul>` : ""}
    ${warningItems ? `<p class="modal-note"><strong>Warnings</strong></p><ul class="backtest-warnings">${warningItems}</ul>` : ""}
  `;
}

async function loadResearchActivityLab() {
  const host = document.querySelector("#research-activity-lab-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading backtest activity lab...</p>`;
    const payload = await apiGet("/api/research/activity-lab");
    host.innerHTML = renderResearchActivityLab(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Backtest activity lab could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchActivityLab(payload) {
  const search = payload.search || {};
  const active = payload.activePaperCandidate || {};
  const activeMarket = (active.activeSymbols || [])[0] || {};
  const summary = payload.summary || {};
  const recommendation = summary.recommendation || {};
  const rows = (payload.rows || []).map((row) => {
    const tone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    return `
      <tr>
        <td>${escapeHtml(row.strategy || "-")}</td>
        <td>${escapeHtml(row.symbol || "-")} ${escapeHtml(row.timeframe || "-")}</td>
        <td>${escapeHtml(row.mode || "-")}</td>
        <td class="${tone}">${escapeHtml(row.status || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.tradesPerMonth)}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.expectancyPctPerTrade)}%</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
      </tr>
    `;
  }).join("");
  const best15 = summary.best15m || {};
  const best1h = summary.best1h || {};
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Backtest Activity Lab <span class="neutral">${escapeHtml(recommendation.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Active:</strong> ${escapeHtml(active.strategy || "-")} ${escapeHtml(activeMarket.symbol || "-")} ${escapeHtml(activeMarket.interval || "")}. ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Mode</span><strong>${search.optimize ? "optimized" : "current params"}</strong></div>
      <div class="metric"><span>Symbols</span><strong>${escapeHtml((search.symbols || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Timeframes</span><strong>${escapeHtml((search.timeframes || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Strategies</span><strong>${escapeHtml((search.strategies || []).join(", ") || "-")}</strong></div>
      <div class="metric"><span>Fee/slip</span><strong>${formatNumber(search.feePct)}% / ${formatNumber(search.slippagePct)}%</strong></div>
      <div class="metric"><span>Rows</span><strong>${payload.rows?.length || 0}</strong></div>
      <div class="metric"><span>Best 15m</span><strong>${best15.symbol ? `${escapeHtml(best15.symbol)} ${formatNumber(best15.tradesPerMonth)}/mo` : "-"}</strong></div>
      <div class="metric"><span>Best 1h</span><strong>${best1h.symbol ? `${escapeHtml(best1h.symbol)} ${formatNumber(best1h.tradesPerMonth)}/mo` : "-"}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Strategy</th><th>Market</th><th>Mode</th><th>Status</th><th>Trades</th><th>/Month</th><th>PF</th><th>Return</th><th>DD</th><th>Expectancy</th><th>Reason</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="11">No activity lab rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchParameterRobustness() {
  const host = document.querySelector("#research-parameter-robustness-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading parameter robustness lab...</p>`;
    const payload = await apiGet("/api/research/parameter-robustness");
    host.innerHTML = renderResearchParameterRobustness(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Parameter robustness lab could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderChangedParams(params) {
  const keys = Object.keys(params || {});
  if (!keys.length) return "base";
  return keys.map((key) => `${key}=${params[key]}`).join(", ");
}

function renderResearchParameterRobustness(payload) {
  const search = payload.search || {};
  const base = payload.baseResult || {};
  const robust = payload.robustness || {};
  const recommendation = robust.recommendation || {};
  const best = robust.bestVariant || {};
  const worst = robust.worstVariant || {};
  const tone = robust.status === "ROBUST" ? "positive" : robust.status === "FAIL" || robust.status === "FRAGILE" ? "negative" : "neutral";
  const rows = (payload.variants || []).slice(0, 30).map((row) => {
    const rowTone = row.status === "PASS" ? "positive" : row.status === "WARN" ? "neutral" : "negative";
    return `
      <tr>
        <td class="${rowTone}">${escapeHtml(row.status || "-")}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.tradesPerMonth)}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.expectancyPctPerTrade)}%</td>
        <td>${formatNumber(row.score)}</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
        <td>${escapeHtml(renderChangedParams(row.changedParams || {}))}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Parameter Robustness Lab <span class="${tone}">${escapeHtml(robust.status || "UNKNOWN")}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(recommendation.action || "-")}</strong> ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Market</span><strong>${escapeHtml(search.symbol || "-")} ${escapeHtml(search.timeframe || "-")}</strong></div>
      <div class="metric"><span>Strategy</span><strong>${escapeHtml(search.strategy || "-")}</strong></div>
      <div class="metric"><span>Variants</span><strong>${robust.testedVariants ?? 0}</strong></div>
      <div class="metric"><span>Pass rate</span><strong>${formatNumber((robust.passRate || 0) * 100)}%</strong></div>
      <div class="metric"><span>Median PF</span><strong>${formatNumber(robust.medianProfitFactor)}</strong></div>
      <div class="metric"><span>Median return</span><strong>${formatSigned(robust.medianReturnPct || 0)}%</strong></div>
      <div class="metric"><span>Median DD</span><strong>${formatNumber(robust.medianMaxDrawdownPct)}%</strong></div>
      <div class="metric"><span>Median trades</span><strong>${formatNumber(robust.medianTrades)}</strong></div>
      <div class="metric"><span>Base</span><strong>${escapeHtml(base.status || "-")} PF ${formatNumber(base.profitFactor)}</strong></div>
      <div class="metric"><span>Best</span><strong>${escapeHtml(best.status || "-")} PF ${formatNumber(best.profitFactor)}</strong></div>
      <div class="metric"><span>Worst</span><strong>${escapeHtml(worst.status || "-")} PF ${formatNumber(worst.profitFactor)}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Status</th><th>Trades</th><th>/Month</th><th>PF</th><th>Return</th><th>DD</th><th>Expectancy</th><th>Score</th><th>Reason</th><th>Changed Params</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="10">No robustness variants returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadResearchStrategyVariantLab() {
  const host = document.querySelector("#research-strategy-variant-lab-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading strategy variant lab...</p>`;
    const payload = await apiGet("/api/research/strategy-variant-lab");
    host.innerHTML = renderResearchStrategyVariantLab(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Strategy variant lab could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderResearchStrategyVariantLab(payload) {
  const search = payload.search || {};
  const base = payload.baseCandidate || {};
  const active = (base.activeSymbols || [])[0] || {};
  const summary = payload.summary || {};
  const recommendation = summary.recommendation || {};
  const baseline = summary.baseline || {};
  const bestTradeoff = summary.bestTradeoff || {};
  const mostActive = summary.mostActivePassing || {};
  const rows = (payload.rows || []).map((row) => {
    const tone = row.status === "PASS" ? "positive" : row.status === "WARN" || row.status === "SKIPPED" ? "neutral" : "negative";
    const blockers = (row.blockerSummary || []).map((item) => `${item.name}:${item.count}`).join(", ");
    return `
      <tr>
        <td>${escapeHtml(row.variantName || "-")}</td>
        <td class="${tone}">${escapeHtml(row.status || "-")}</td>
        <td>${row.experimental ? "yes" : "no"}</td>
        <td>${row.trades ?? 0}</td>
        <td>${formatNumber(row.tradesPerMonth)}</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.maxDrawdownPct)}%</td>
        <td>${formatNumber(row.expectancyPctPerTrade)}%</td>
        <td>${formatNumber(row.score)}</td>
        <td>${escapeHtml(row.mainFailureReason || "-")}</td>
        <td>${escapeHtml(blockers || "-")}</td>
      </tr>
    `;
  }).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Strategy Variant Lab <span class="neutral">${escapeHtml(recommendation.action || "NO_ACTION")}</span></h3>
    <p class="modal-note"><strong>Active:</strong> ${escapeHtml(base.strategy || search.baseStrategy || "-")} ${escapeHtml(active.symbol || search.symbol || "-")} ${escapeHtml(active.interval || search.timeframe || "")}. ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Market</span><strong>${escapeHtml(search.symbol || "-")} ${escapeHtml(search.timeframe || "-")}</strong></div>
      <div class="metric"><span>Variants</span><strong>${payload.rows?.length || 0}</strong></div>
      <div class="metric"><span>Baseline</span><strong>${baseline.variantName ? `${baseline.trades ?? 0} trades PF ${formatNumber(baseline.profitFactor)}` : "-"}</strong></div>
      <div class="metric"><span>Best tradeoff</span><strong>${bestTradeoff.variantName ? `${escapeHtml(bestTradeoff.variantName)} PF ${formatNumber(bestTradeoff.profitFactor)}` : "-"}</strong></div>
      <div class="metric"><span>Most active pass</span><strong>${mostActive.variantName ? `${escapeHtml(mostActive.variantName)} ${formatNumber(mostActive.tradesPerMonth)}/mo` : "-"}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Variant</th><th>Status</th><th>Experimental</th><th>Trades</th><th>/Month</th><th>PF</th><th>Return</th><th>DD</th><th>Expectancy</th><th>Score</th><th>Reason</th><th>Top Blockers</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="12">No strategy variant rows returned.</td></tr>`}</tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
  `;
}

async function loadPaperRuntimeMonitor() {
  const host = document.querySelector("#paper-runtime-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper runtime monitor...</p>`;
    const [runtime, stopRules] = await Promise.all([
      apiGet("/api/paper/runtime-status"),
      apiGet("/api/paper/stop-rules"),
    ]);
    host.innerHTML = renderPaperRuntimeMonitor(runtime, stopRules);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper runtime monitor could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperRuntimeMonitor(runtime, stopRules) {
  const candidate = runtime.candidate || {};
  const active = (candidate.activeSymbols || [])[0] || {};
  const health = runtime.health || {};
  const journal = runtime.journal || {};
  const lastTick = runtime.lastTick || {};
  const lastSignal = runtime.lastSignal || {};
  const freshness = runtime.operationalFreshness || {};
  const next = runtime.nextAction || {};
  const stopNext = stopRules.nextAction || {};
  const healthTone = health.status === "BLOCKED" ? "negative" : health.status === "WATCH" ? "neutral" : "positive";
  const stopTone = stopRules.status === "STOP_RECOMMENDED" ? "negative" : stopRules.status === "WATCH" ? "neutral" : "positive";
  const initCommand = runtime.initializationStatus === "NEEDS_INIT" ? `<p class="modal-note"><strong>Init command:</strong> npm run paper:init</p>` : "";
  const stopRows = (stopRules.rules || []).map((rule) => `
    <tr>
      <td>${escapeHtml(rule.name || "-")}</td>
      <td class="${rule.pass ? "positive" : rule.severity === "STOP" ? "negative" : "neutral"}">${rule.pass ? "yes" : "no"}</td>
      <td>${escapeHtml(rule.severity || "-")}</td>
      <td>${escapeHtml(rule.detail || "-")}</td>
    </tr>
  `).join("");
  const reasonRows = (health.reasons || []).map((reason) => `<li>${escapeHtml(reason)}</li>`).join("");
  const activeWarningRows = (journal.activeWarnings || []).map((warning) => `<li>${escapeHtml(warning.reason || warning.message || "-")}</li>`).join("");
  const watchWarningRows = (journal.watchWarnings || []).map((warning) => `<li>${escapeHtml(warning.reason || warning.message || "-")}</li>`).join("");
  return `
    <h3 class="modal-section-title">Paper Runtime Monitor <span class="${healthTone}">${escapeHtml(health.status || "UNKNOWN")}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Initialized</span><strong>${runtime.initialized ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Init status</span><strong>${escapeHtml(runtime.initializationStatus || "-")}</strong></div>
      <div class="metric"><span>Paper</span><strong>${runtime.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${runtime.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Last tick</span><strong>${escapeHtml(lastTick.updatedAt || "-")}</strong></div>
      <div class="metric"><span>Tick freshness</span><strong>${escapeHtml(freshnessLabel(freshness.lastTick))}</strong></div>
      <div class="metric"><span>State freshness</span><strong>${escapeHtml(freshnessLabel(freshness.paperState))}</strong></div>
      <div class="metric"><span>Active data</span><strong>${escapeHtml(freshnessLabel(freshness.activeMarketData))}</strong></div>
      <div class="metric"><span>Last signal</span><strong>${escapeHtml(lastSignal.processedAt || "-")}</strong></div>
      <div class="metric"><span>Stop rules</span><strong class="${stopTone}">${escapeHtml(stopRules.status || "-")}</strong></div>
      <div class="metric"><span>Active warnings</span><strong>${journal.activeWarningCount ?? (journal.activeWarnings || []).length}</strong></div>
      <div class="metric"><span>Watch warnings</span><strong>${journal.watchWarningCount ?? (journal.watchWarnings || []).length}</strong></div>
      <div class="metric"><span>Stale watch</span><strong>${journal.staleWatchWarningCount ?? (journal.staleWatchWarnings || []).length}</strong></div>
    </div>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <p class="modal-note"><strong>${escapeHtml(stopNext.action || "-")}</strong> ${escapeHtml(stopNext.reason || "")}</p>
    ${initCommand}
    ${reasonRows ? `<ul class="backtest-warnings">${reasonRows}</ul>` : ""}
    ${activeWarningRows ? `<p class="modal-note"><strong>Active warnings:</strong></p><ul class="backtest-warnings">${activeWarningRows}</ul>` : ""}
    ${watchWarningRows ? `<p class="modal-note"><strong>Watch warnings:</strong> informational only.</p><ul class="backtest-warnings">${watchWarningRows}</ul>` : ""}
    <table class="trade-table">
      <thead><tr><th>Stop Rule</th><th>Pass</th><th>Severity</th><th>Detail</th></tr></thead>
      <tbody>${stopRows || `<tr><td colspan="4">No stop rules returned.</td></tr>`}</tbody>
    </table>
  `;
}

async function loadPaperTickReadiness() {
  const host = document.querySelector("#paper-tick-readiness-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper tick readiness...</p>`;
    const payload = await apiGet("/api/paper/tick-readiness");
    host.innerHTML = renderPaperTickReadiness(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper tick readiness could not load: ${escapeHtml(error.message)}</p>`;
  }
}

async function handlePaperTickReadinessAction(event) {
  const runButton = event.target.closest("[data-paper-run-once]");
  if (runButton) {
    await runPaperOnceFromPanel();
    return;
  }
  const button = event.target.closest("[data-paper-refresh-active]");
  if (!button) return;
  const host = document.querySelector("#paper-tick-readiness-panel");
  if (!host) return;
  const thenTick = button.dataset.paperRefreshActive === "tick";
  try {
    host.innerHTML = `<p class="pane-status">${thenTick ? "Refreshing active market and checking tick usefulness..." : "Refreshing active market..."}</p>`;
    const payload = await apiPost(`/api/paper/refresh-active-market${thenTick ? "?thenTick=true" : ""}`, {});
    host.innerHTML = renderPaperTickReadiness(payload.after ? {
      paperEnabled: payload.paperEnabled,
      realTradingEnabled: payload.realTradingEnabled,
      freshness: payload.after.freshness,
      tickReadiness: payload.after.tickReadiness,
      nextAction: payload.nextAction,
    } : payload) + renderPaperRefreshResult(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Active market refresh failed: ${escapeHtml(error.message)}</p>`;
  }
}

async function runPaperOnceFromPanel() {
  const host = document.querySelector("#paper-tick-readiness-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Running safe paper once...</p>`;
    const payload = await apiPost("/api/paper/run-once", {});
    await Promise.all([
      loadPaperSimulationControl(),
      loadPaperRuntimeMonitor(),
      loadActivePaperObservation(),
      loadPaperSessionMonitor(),
      loadPaperSessionEventsSummary(),
      loadPaperSessionEventsDetail(),
      loadPaperSessionTrades(),
      loadPaperObservationTargets(),
      loadPaperRunnerInstructions(),
      loadPaperRunnerSummary(),
      loadPaperObservationQuality(),
    ]);
    host.innerHTML = renderPaperTickReadiness(payload.tickReadinessAfter || payload.tickReadinessAfterRefresh || payload.tickReadinessBefore || payload) + renderPaperRunOnceResult(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper run-once failed: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperTickReadiness(payload) {
  const readiness = payload.tickReadiness || {};
  const next = payload.nextAction || {};
  const active = ((payload.freshness || {}).active || [])[0] || {};
  const status = readiness.status || "UNKNOWN";
  const tone = status === "READY" ? "positive" : status === "BLOCKED" || status === "DATA_STALE" || status === "NOT_INITIALIZED" ? "negative" : "neutral";
  const rows = [
    ...(readiness.reasons || []).map((detail) => ({ type: "Reason", detail })),
    ...(readiness.blockingWarnings || []).map((detail) => ({ type: "Active warning", detail })),
    ...(readiness.informationalWarnings || []).map((detail) => ({ type: "Watch info", detail })),
  ].map((item) => `<tr><td>${escapeHtml(item.type)}</td><td>${escapeHtml(item.detail || "-")}</td></tr>`).join("");
  return `
    <h3 class="modal-section-title">Paper Tick Readiness <span class="${tone}">${escapeHtml(status)}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Useful now</span><strong>${readiness.usefulNow ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Active market</span><strong>${active.marketKey ? escapeHtml(active.marketKey) : "-"}</strong></div>
      <div class="metric"><span>Latest candle</span><strong>${escapeHtml(active.latestCandleAt || "-")}</strong></div>
      <div class="metric"><span>Last processed</span><strong>${escapeHtml(active.lastProcessedCandleAt || "-")}</strong></div>
      <div class="metric"><span>Next closed</span><strong>${escapeHtml(readiness.nextExpectedClosedCandleTime || active.nextExpectedClosedCandleAt || "-")}</strong></div>
      <div class="metric"><span>Next useful</span><strong>${escapeHtml(readiness.nextUsefulTickAt || "-")}</strong></div>
      <div class="metric"><span>Wait</span><strong>${readiness.secondsUntilNextUsefulTick === null || readiness.secondsUntilNextUsefulTick === undefined ? "-" : formatDurationSeconds(readiness.secondsUntilNextUsefulTick)}</strong></div>
      <div class="metric"><span>Stale</span><strong>${active.isStale ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Active warn</span><strong>${(readiness.activeWarnings || []).length}</strong></div>
      <div class="metric"><span>Watch info</span><strong>${(readiness.watchWarnings || []).length}</strong></div>
      <div class="metric"><span>Command</span><strong>${escapeHtml(next.recommendedCommand || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>Active:</strong> ${escapeHtml(readiness.activeMarketReason || "-")}</p>
    <div class="button-row">
      <button type="button" data-paper-run-once="true">Run Paper Once</button>
      <button type="button" data-paper-refresh-active="refresh">Refresh Active Market</button>
      <button type="button" data-paper-refresh-active="tick">Refresh + Tick if Useful</button>
    </div>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <table class="trade-table">
      <thead><tr><th>Type</th><th>Detail</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="2">No tick readiness reasons returned.</td></tr>`}</tbody>
    </table>
  `;
}

function renderPaperRunOnceResult(payload) {
  const summary = payload.summary || {};
  const next = payload.nextAction || {};
  const refresh = payload.refresh || {};
  const tick = payload.tickResult || {};
  return `
    <h3 class="modal-section-title">Paper Run Once <span class="${payload.ok ? "positive" : "negative"}">${payload.ok ? "OK" : "CHECK"}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Tick ran</span><strong>${payload.tickRan ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Refresh</span><strong>${refresh.ok === undefined ? refresh.attempted === false ? "skipped" : "-" : refresh.ok ? "ok" : "failed"}</strong></div>
      <div class="metric"><span>Before</span><strong>${escapeHtml(summary.readinessBefore || "-")}</strong></div>
      <div class="metric"><span>After</span><strong>${escapeHtml(summary.readinessAfter || "-")}</strong></div>
      <div class="metric"><span>Stop before</span><strong>${escapeHtml(summary.stopRulesBefore || "-")}</strong></div>
      <div class="metric"><span>Stop after</span><strong>${escapeHtml(summary.stopRulesAfter || "-")}</strong></div>
      <div class="metric"><span>Targets</span><strong>${escapeHtml(summary.observationTargetStatus || payload.observationTargets?.status || "-")}</strong></div>
      <div class="metric"><span>Processed</span><strong>${summary.processedCandlesDelta ?? tick.summary?.processedCandlesDelta ?? "-"}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
  `;
}

function renderPaperRefreshResult(payload) {
  const refresh = payload.refresh || {};
  const rows = (refresh.markets || []).map((market) => `
    <tr>
      <td>${escapeHtml(market.symbol || "-")} ${escapeHtml(market.timeframe || "")}</td>
      <td>${escapeHtml(market.status || "-")}</td>
      <td>${market.candlesBefore ?? "-"}</td>
      <td>${market.candlesAfter ?? "-"}</td>
      <td>${escapeHtml(String(market.latestCandleTimeBefore ?? "-"))}</td>
      <td>${escapeHtml(String(market.latestCandleTimeAfter ?? "-"))}</td>
    </tr>
  `).join("");
  const thenTick = payload.thenTick || {};
  return `
    <h3 class="modal-section-title">Active Market Refresh <span class="${payload.ok ? "positive" : "negative"}">${payload.ok ? "OK" : "FAILED"}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(payload.nextAction?.action || "-")}</strong> ${escapeHtml(payload.nextAction?.reason || "")}</p>
    ${thenTick.requested ? `<p class="modal-note"><strong>Refresh + tick:</strong> ${thenTick.ran ? "tick ran" : "tick not run"} - ${escapeHtml(thenTick.reason || "")}</p>` : ""}
    <table class="trade-table">
      <thead><tr><th>Market</th><th>Status</th><th>Candles Before</th><th>Candles After</th><th>Latest Before</th><th>Latest After</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6">No active market refresh rows returned.</td></tr>`}</tbody>
    </table>
  `;
}

async function loadActivePaperObservation() {
  const host = document.querySelector("#paper-active-observation-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading active paper observation...</p>`;
    const payload = await apiGet("/api/paper/active-observation");
    host.innerHTML = renderActivePaperObservation(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Active paper observation could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderActivePaperObservation(payload) {
  const market = payload.activeMarket || {};
  const session = payload.session || {};
  const tick = payload.tickReadiness || {};
  const signals = payload.signals || {};
  const warnings = payload.warnings || {};
  const trades = payload.trades || {};
  const targets = payload.observationTargets || {};
  const targetProgress = targets.progress || {};
  const next = payload.nextAction || {};
  const status = tick.status || targets.status || "UNKNOWN";
  const tone = status === "READY" || targets.status === "READY_FOR_PAPER_REVIEW" ? "positive" : status === "DATA_STALE" || targets.status === "PAUSE_RECOMMENDED" ? "negative" : "neutral";
  const latestSignal = signals.latest || {};
  const latestWarning = warnings.latest || {};
  return `
    <h3 class="modal-section-title">Active Paper Observation <span class="${tone}">${escapeHtml(status)}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Active market</span><strong>${escapeHtml(market.marketKey || `${market.symbol || "-"}:${market.timeframe || "-"}`)}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Session</span><strong>${escapeHtml(session.status || "-")}</strong></div>
      <div class="metric"><span>Tick readiness</span><strong>${escapeHtml(tick.status || "-")}</strong></div>
      <div class="metric"><span>Useful now</span><strong>${tick.usefulNow ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Signals</span><strong>${signals.count ?? 0}</strong></div>
      <div class="metric"><span>Warnings</span><strong>${warnings.count ?? 0}</strong></div>
      <div class="metric"><span>Trade events</span><strong>${trades.tradeEventCount ?? 0}</strong></div>
      <div class="metric"><span>Open trades</span><strong>${trades.openCount ?? 0}</strong></div>
      <div class="metric"><span>Closed trades</span><strong>${trades.closedCount ?? 0}</strong></div>
      <div class="metric"><span>Target</span><strong>${escapeHtml(targets.status || "-")}</strong></div>
      <div class="metric"><span>Ticks target</span><strong>${targetProgress.ticksObserved ?? 0} / ${targetProgress.targetTicks ?? "-"}</strong></div>
      <div class="metric"><span>Closed target</span><strong>${targetProgress.closedTrades ?? 0} / ${targetProgress.targetClosedTrades ?? "-"}</strong></div>
      <div class="metric"><span>Next</span><strong>${escapeHtml(next.action || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>Active:</strong> ${escapeHtml(tick.activeMarketReason || "-")}</p>
    <p class="modal-note"><strong>Latest signal:</strong> ${latestSignal.processedAt ? `${escapeHtml(latestSignal.processedAt)} ${escapeHtml(latestSignal.action || latestSignal.signal || "")} ${formatMaybeNumber(latestSignal.price)}` : "none"}</p>
    <p class="modal-note"><strong>Latest warning:</strong> ${latestWarning.reason ? escapeHtml(latestWarning.reason) : "none"}</p>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
  `;
}

async function loadPaperSessionMonitor() {
  const host = document.querySelector("#paper-session-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper session monitor...</p>`;
    const [summary, events] = await Promise.all([
      apiGet("/api/paper/session-summary"),
      apiGet("/api/paper/recent-events?limit=20"),
    ]);
    host.innerHTML = renderPaperSessionMonitor(summary, events);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper session monitor could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperSessionMonitor(summary, eventsPayload) {
  const session = summary.session || {};
  const activity = summary.activity || {};
  const performance = summary.performance || {};
  const baseline = summary.baselineComparison || {};
  const next = summary.nextAction || {};
  const status = session.status || "UNKNOWN";
  const tone = status === "RUNNING" ? "positive" : status === "STOP_RECOMMENDED" ? "negative" : "neutral";
  const rows = (eventsPayload.events || []).slice().reverse().map((event) => `
    <tr>
      <td>${escapeHtml(event.timestamp || "-")}</td>
      <td>${escapeHtml(event.eventType || "-")}</td>
      <td>${escapeHtml(event.symbol || "-")} ${escapeHtml(event.interval || "")}</td>
      <td>${event.currentSession ? "yes" : "no"}</td>
      <td>${event.stale ? "yes" : "no"}</td>
      <td>${escapeHtml(event.reason || event.message || "-")}</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Paper Session Monitor <span class="${tone}">${escapeHtml(status)}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${summary.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Duration</span><strong>${escapeHtml(formatDurationSeconds(session.durationSeconds || 0))}</strong></div>
      <div class="metric"><span>Ticks</span><strong>${activity.ticks ?? 0}</strong></div>
      <div class="metric"><span>Processed</span><strong>${activity.processedCandles ?? 0}</strong></div>
      <div class="metric"><span>Signals</span><strong>${activity.signals ?? 0}</strong></div>
      <div class="metric"><span>Open</span><strong>${activity.openPositions ?? 0}</strong></div>
      <div class="metric"><span>Closed</span><strong>${activity.closedTrades ?? 0}</strong></div>
      <div class="metric"><span>Realized</span><strong>${formatSigned(performance.realizedPnl || 0)}</strong></div>
      <div class="metric"><span>Unrealized</span><strong>${formatSigned(performance.unrealizedPnl || 0)}</strong></div>
      <div class="metric"><span>Return</span><strong>${formatMaybeNumber(performance.returnPct)}%</strong></div>
      <div class="metric"><span>Baseline</span><strong>${escapeHtml(baseline.status || "-")}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${summary.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
    </div>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <table class="trade-table">
      <thead><tr><th>Time</th><th>Type</th><th>Market</th><th>Session</th><th>Stale</th><th>Message</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6">No paper events available.</td></tr>`}</tbody>
    </table>
    ${(summary.warnings || []).length ? `<ul class="backtest-warnings">${summary.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

async function loadPaperSessionEventsSummary() {
  const host = document.querySelector("#paper-session-events-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper session events summary...</p>`;
    const payload = await apiGet("/api/paper/session-events-summary");
    host.innerHTML = renderPaperSessionEventsSummary(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper session events summary could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperSessionEventsSummary(payload) {
  const counts = payload.counts || {};
  const session = payload.session || {};
  const next = payload.nextAction || {};
  const tone = counts.currentSessionEvents > 0 ? "positive" : "neutral";
  const warningRows = (payload.recentWarnings || payload.warnings || []).slice(-10).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const eventRows = (payload.recentEvents || []).slice().reverse().map((event) => `
    <tr>
      <td>${escapeHtml(event.timestamp || "-")}</td>
      <td>${escapeHtml(event.eventType || "-")}</td>
      <td>${escapeHtml(event.marketKey || "-")}</td>
      <td>${event.stale ? "yes" : "no"}</td>
      <td>${escapeHtml(event.reason || event.message || "-")}</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Paper Session Events Summary <span class="${tone}">${counts.currentSessionEvents ?? 0} events</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Signals</span><strong>${counts.signals ?? 0}</strong></div>
      <div class="metric"><span>Warnings</span><strong>${counts.warnings ?? 0}</strong></div>
      <div class="metric"><span>State warnings</span><strong>${counts.stateWarnings ?? 0}</strong></div>
      <div class="metric"><span>Opened</span><strong>${counts.openedVirtualTrades ?? 0}</strong></div>
      <div class="metric"><span>Closed</span><strong>${counts.closedVirtualTrades ?? 0}</strong></div>
      <div class="metric"><span>Session events</span><strong>${counts.currentSessionEvents ?? 0}</strong></div>
      <div class="metric"><span>Stale events</span><strong>${counts.staleEvents ?? 0}</strong></div>
      <div class="metric"><span>Active events</span><strong>${counts.activeMarketEvents ?? 0}</strong></div>
      <div class="metric"><span>Watch events</span><strong>${counts.watchMarketEvents ?? 0}</strong></div>
      <div class="metric"><span>Latest</span><strong>${escapeHtml(payload.latestEventTime || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>Session:</strong> ${escapeHtml(session.startedAt || "-")} to ${escapeHtml(session.endedAt || "running")}</p>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    ${warningRows ? `<ul class="backtest-warnings">${warningRows}</ul>` : ""}
    <table class="trade-table">
      <thead><tr><th>Time</th><th>Type</th><th>Market</th><th>Stale</th><th>Message</th></tr></thead>
      <tbody>${eventRows || `<tr><td colspan="5">No current-session events returned.</td></tr>`}</tbody>
    </table>
  `;
}

async function loadPaperSessionEventsDetail() {
  const host = document.querySelector("#paper-session-events-detail-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper session events...</p>`;
    const payload = await apiGet("/api/paper/session-events?limit=10&currentSession=all");
    host.innerHTML = renderPaperSessionEventsDetail(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper session events could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperSessionEventsDetail(payload) {
  const counts = payload.counts || {};
  const filters = payload.filters || {};
  const rows = (payload.events || []).slice().reverse().map((event) => `
    <tr>
      <td>${escapeHtml(event.processedAt || "-")}</td>
      <td>${escapeHtml(event.eventType || "-")}</td>
      <td>${escapeHtml(event.marketKey || "-")}</td>
      <td>${escapeHtml(event.marketRole || "-")}</td>
      <td>${event.currentSession ? "yes" : "no"}</td>
      <td>${event.stale ? "yes" : "no"}</td>
      <td>${escapeHtml(event.action || event.signal || "-")}</td>
      <td>${formatMaybeNumber(event.price)}</td>
      <td>${escapeHtml(event.reason || "-")}</td>
    </tr>
  `).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Paper Session Events <span class="neutral">${(payload.events || []).length} shown</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Signals</span><strong>${counts.signals ?? 0}</strong></div>
      <div class="metric"><span>Warnings</span><strong>${counts.warnings ?? 0}</strong></div>
      <div class="metric"><span>State warnings</span><strong>${counts.stateWarnings ?? 0}</strong></div>
      <div class="metric"><span>Open events</span><strong>${counts.openTrades ?? 0}</strong></div>
      <div class="metric"><span>Close events</span><strong>${counts.closeTrades ?? 0}</strong></div>
      <div class="metric"><span>Active</span><strong>${counts.active ?? 0}</strong></div>
      <div class="metric"><span>Watch</span><strong>${counts.watch ?? 0}</strong></div>
      <div class="metric"><span>Current</span><strong>${counts.currentSession ?? 0}</strong></div>
      <div class="metric"><span>Stale</span><strong>${counts.stale ?? 0}</strong></div>
      <div class="metric"><span>Filter</span><strong>${escapeHtml(`${filters.type || "all"} / ${filters.market || "all"}`)}</strong></div>
    </div>
    <p class="modal-note"><strong>Session:</strong> ${escapeHtml(payload.sessionStartedAt || "-")} to ${escapeHtml(payload.sessionEndedAt || "running")}</p>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
    <table class="trade-table">
      <thead><tr><th>Time</th><th>Type</th><th>Market</th><th>Role</th><th>Session</th><th>Stale</th><th>Action</th><th>Price</th><th>Reason</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="9">No paper session events match the current filters.</td></tr>`}</tbody>
    </table>
  `;
}

async function loadPaperSessionTrades() {
  const host = document.querySelector("#paper-session-trades-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper session trades...</p>`;
    const payload = await apiGet("/api/paper/session-trades");
    host.innerHTML = renderPaperSessionTrades(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper session trades could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperSessionTrades(payload) {
  const totals = payload.totals || {};
  const tradeRows = (payload.recentTradeEvents || []).slice(-10).reverse().map((event) => `
    <tr>
      <td>${escapeHtml(event.processedAt || "-")}</td>
      <td>${escapeHtml(event.eventType || "-")}</td>
      <td>${escapeHtml(event.marketKey || "-")}</td>
      <td>${escapeHtml(event.side || "-")}</td>
      <td>${formatMaybeNumber(event.price)}</td>
      <td>${formatMaybeNumber(event.pnl)}</td>
      <td>${event.currentSession ? "yes" : "no"}</td>
      <td>${escapeHtml(event.reason || "-")}</td>
    </tr>
  `).join("");
  const openRows = (payload.openTrades || []).slice(-10).map((trade) => `
    <tr><td>${escapeHtml(trade.tradeId || "-")}</td><td>${escapeHtml(trade.symbol || "-")}</td><td>${escapeHtml(trade.side || "-")}</td><td>${formatMaybeNumber(trade.entryPrice)}</td><td>${formatMaybeNumber(trade.size)}</td><td>${escapeHtml(trade.openedAt || "-")}</td></tr>
  `).join("");
  const closedRows = (payload.closedTrades || []).slice(-10).reverse().map((trade) => `
    <tr><td>${escapeHtml(trade.tradeId || "-")}</td><td>${escapeHtml(trade.symbol || "-")}</td><td>${formatMaybeNumber(trade.entryPrice)}</td><td>${formatMaybeNumber(trade.exitPrice)}</td><td>${formatMaybeNumber(trade.pnl)}</td><td>${escapeHtml(trade.closedAt || "-")}</td></tr>
  `).join("");
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Paper Session Trades <span class="neutral">${totals.closedTrades ?? 0} closed</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Open trades</span><strong>${(payload.openTrades || []).length}</strong></div>
      <div class="metric"><span>Closed trades</span><strong>${totals.closedTrades ?? 0}</strong></div>
      <div class="metric"><span>Trade events</span><strong>${totals.recentTradeEvents ?? 0}</strong></div>
      <div class="metric"><span>Session trade events</span><strong>${totals.currentSessionTradeEvents ?? 0}</strong></div>
      <div class="metric"><span>Realized</span><strong>${formatSigned(totals.realizedPnl || 0)}</strong></div>
      <div class="metric"><span>Fees</span><strong>${formatMaybeNumber(totals.fees)}</strong></div>
      <div class="metric"><span>Win rate</span><strong>${formatMaybeNumber(totals.winRate)}%</strong></div>
      <div class="metric"><span>Avg win</span><strong>${formatMaybeNumber(totals.avgWin)}</strong></div>
      <div class="metric"><span>Avg loss</span><strong>${formatMaybeNumber(totals.avgLoss)}</strong></div>
    </div>
    <p class="modal-note"><strong>Session:</strong> ${escapeHtml(payload.sessionStartedAt || "-")} to ${escapeHtml(payload.sessionEndedAt || "running")}</p>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
    <h3 class="modal-section-title">Latest Trade Events</h3>
    <table class="trade-table">
      <thead><tr><th>Time</th><th>Type</th><th>Market</th><th>Side</th><th>Price</th><th>PnL</th><th>Session</th><th>Reason</th></tr></thead>
      <tbody>${tradeRows || `<tr><td colspan="8">No virtual trade events available yet.</td></tr>`}</tbody>
    </table>
    <h3 class="modal-section-title">Open Virtual Trades</h3>
    <table class="trade-table"><thead><tr><th>ID</th><th>Symbol</th><th>Side</th><th>Entry</th><th>Size</th><th>Opened</th></tr></thead><tbody>${openRows || `<tr><td colspan="6">No open virtual trades.</td></tr>`}</tbody></table>
    <h3 class="modal-section-title">Closed Virtual Trades</h3>
    <table class="trade-table"><thead><tr><th>ID</th><th>Symbol</th><th>Entry</th><th>Exit</th><th>PnL</th><th>Closed</th></tr></thead><tbody>${closedRows || `<tr><td colspan="6">No closed virtual trades.</td></tr>`}</tbody></table>
  `;
}

async function loadPaperObservationCounters() {
  const host = document.querySelector("#paper-observation-counters-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper observation counters...</p>`;
    const payload = await apiGet("/api/paper/observation-counters");
    host.innerHTML = renderPaperObservationCounters(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper observation counters could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperObservationCounters(payload) {
  const sources = payload.counterSources || {};
  const runnerSource = sources.runnerLog || {};
  const runner = payload.runnerCounters || {};
  const session = payload.sessionCounters || {};
  const active = payload.activeMarketCounters || {};
  const consistency = payload.consistency || {};
  const tone = consistency.status === "OK" ? "positive" : "neutral";
  const warningRows = (consistency.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Paper Observation Counters <span class="${tone}">${escapeHtml(consistency.status || "UNKNOWN")}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Runner iterations</span><strong>${runner.iterations ?? 0}</strong></div>
      <div class="metric"><span>Runner ticks run</span><strong>${runner.ticksRun ?? 0}</strong></div>
      <div class="metric"><span>Runner ticks skipped</span><strong>${runner.ticksSkipped ?? 0}</strong></div>
      <div class="metric"><span>Runner errors</span><strong>${runner.errors ?? 0}</strong></div>
      <div class="metric"><span>Processed delta</span><strong>${runner.processedCandleDeltaTotal ?? 0}</strong></div>
      <div class="metric"><span>Session paper ticks</span><strong>${session.paperTicks ?? "-"}</strong></div>
      <div class="metric"><span>Session signals</span><strong>${session.signals ?? 0}</strong></div>
      <div class="metric"><span>Closed trades</span><strong>${session.closedTrades ?? 0}</strong></div>
      <div class="metric"><span>Open positions</span><strong>${session.openPositions ?? 0}</strong></div>
      <div class="metric"><span>Trade events</span><strong>${session.currentSessionTradeEvents ?? 0}</strong></div>
      <div class="metric"><span>Active market</span><strong>${escapeHtml(active.marketKey || `${active.symbol || "-"}:${active.timeframe || "-"}`)}</strong></div>
      <div class="metric"><span>Active signals</span><strong>${active.signals ?? 0}</strong></div>
      <div class="metric"><span>Active warnings</span><strong>${active.warnings ?? 0}</strong></div>
      <div class="metric"><span>Active candle count</span><strong>${active.processedCandleCount ?? "-"}</strong></div>
    </div>
    <p class="modal-note"><strong>Runner log:</strong> ${escapeHtml(runnerSource.path || "-")} (${escapeHtml(runnerSource.selectedBy || "-")}, ${runnerSource.entriesRead ?? 0} entries)</p>
    <p class="modal-note"><strong>Active candle count:</strong> ${escapeHtml(active.processedCandleCountExplanation || "No explanation returned.")}</p>
    ${warningRows ? `<ul class="backtest-warnings">${warningRows}</ul>` : ""}
  `;
}

async function loadPaperObservationTargets() {
  const host = document.querySelector("#paper-observation-targets-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper observation targets...</p>`;
    const payload = await apiGet("/api/paper/observation-targets");
    host.innerHTML = renderPaperObservationTargets(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper observation targets could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperObservationTargets(payload) {
  const candidate = payload.candidate || {};
  const active = (candidate.activeSymbols || [])[0] || {};
  const targets = payload.targets || {};
  const progress = payload.progress || {};
  const readiness = payload.readiness || {};
  const next = payload.nextAction || {};
  const status = payload.status || "UNKNOWN";
  const tone = status === "READY_FOR_PAPER_REVIEW" ? "positive" : status === "PAUSE_RECOMMENDED" ? "negative" : "neutral";
  const rows = [
    ...(payload.blockingIssues || []).map((detail) => ({ type: "Blocking", detail })),
    ...(payload.warnings || []).map((detail) => ({ type: "Warning", detail })),
    ...(payload.informationalWarnings || []).map((detail) => ({ type: "Info", detail })),
  ].map((item) => `<tr><td>${escapeHtml(item.type)}</td><td>${escapeHtml(item.detail || "-")}</td></tr>`).join("");
  return `
    <h3 class="modal-section-title">Paper Observation Targets <span class="${tone}">${escapeHtml(status)}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Session age</span><strong>${formatMaybeNumber(progress.sessionAgeHours)} / ${formatMaybeNumber(targets.minSessionHours)}h</strong></div>
      <div class="metric"><span>Ticks</span><strong>${progress.ticksObserved ?? 0} / ${targets.minPaperTicks ?? "-"}</strong></div>
      <div class="metric"><span>Closed trades</span><strong>${progress.closedTrades ?? 0} / ${targets.minClosedTrades ?? "-"}</strong></div>
      <div class="metric"><span>Preferred trades</span><strong>${progress.closedTrades ?? 0} / ${targets.preferredClosedTrades ?? "-"}</strong></div>
      <div class="metric"><span>Signals</span><strong>${progress.signalsObserved ?? 0}</strong></div>
      <div class="metric"><span>Open</span><strong>${progress.openPositions ?? 0}</strong></div>
      <div class="metric"><span>Active warnings</span><strong>${progress.activeWarningCount ?? 0}</strong></div>
      <div class="metric"><span>Watch warnings</span><strong>${progress.watchWarningCount ?? 0}</strong></div>
      <div class="metric"><span>Quality</span><strong>${escapeHtml(progress.observationQualityStatus || "-")}</strong></div>
      <div class="metric"><span>Minimum met</span><strong>${readiness.minimumTargetsMet ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Meaningful</span><strong>${readiness.meaningfulEvidence ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Next</span><strong>${escapeHtml(next.action || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>Active market:</strong> ${escapeHtml(progress.activeMarket || "-")} latest ${escapeHtml(progress.latestClosedCandleTime || "-")} processed ${escapeHtml(progress.lastProcessedCandleTime || "-")}</p>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <table class="trade-table">
      <thead><tr><th>Type</th><th>Detail</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="2">No observation target issues returned.</td></tr>`}</tbody>
    </table>
  `;
}

async function loadPaperRunnerInstructions() {
  const host = document.querySelector("#paper-runner-instructions-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper runner instructions...</p>`;
    const payload = await apiGet("/api/paper/runner-instructions");
    host.innerHTML = renderPaperRunnerInstructions(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper runner instructions could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperRunnerInstructions(payload) {
  const candidate = payload.candidate || {};
  const active = (candidate.activeSymbols || [])[0] || {};
  const targets = payload.observationTargets || {};
  const progress = targets.progress || {};
  const next = payload.nextAction || {};
  const tone = targets.status === "READY_FOR_PAPER_REVIEW" ? "positive" : targets.status === "PAUSE_RECOMMENDED" ? "negative" : "neutral";
  const warnings = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const notes = (payload.notes || []).map((note) => `<li>${escapeHtml(note)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Paper Runner Instructions <span class="${tone}">${escapeHtml(targets.status || "UNKNOWN")}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Target status</span><strong>${escapeHtml(targets.status || "-")}</strong></div>
      <div class="metric"><span>Ticks</span><strong>${progress.ticksObserved ?? 0} / ${progress.targetTicks ?? "-"}</strong></div>
      <div class="metric"><span>Closed trades</span><strong>${progress.closedTrades ?? 0} / ${progress.targetClosedTrades ?? "-"}</strong></div>
      <div class="metric"><span>Next</span><strong>${escapeHtml(next.action || "-")}</strong></div>
    </div>
    <table class="trade-table">
      <tbody>
        <tr><th>One-shot command</th><td><code>${escapeHtml(payload.oneShotCommand || "-")}</code></td></tr>
        <tr><th>Guided command</th><td><code>${escapeHtml(payload.guidedCommand || "-")}</code></td></tr>
        <tr><th>Loop command</th><td><code>${escapeHtml(payload.loopCommand || "-")}</code></td></tr>
        <tr><th>Guided loop command</th><td><code>${escapeHtml(payload.guidedLoopCommand || "-")}</code></td></tr>
        <tr><th>Next action</th><td><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</td></tr>
      </tbody>
    </table>
    ${warnings ? `<ul class="backtest-warnings">${warnings}</ul>` : ""}
    ${notes ? `<ul class="modal-note-list">${notes}</ul>` : ""}
  `;
}

async function loadPaperRunnerSummary() {
  const host = document.querySelector("#paper-runner-summary-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper runner summary...</p>`;
    const payload = await apiGet("/api/paper/runner-summary");
    host.innerHTML = renderPaperRunnerSummary(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper runner summary could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperRunnerSummary(payload) {
  const counts = payload.counts || {};
  const latest = payload.latestIteration || {};
  const latestSummary = payload.latestSummary || {};
  const next = payload.nextAction || {};
  const tone = payload.exists ? counts.errors > 0 ? "negative" : counts.iterations > 0 ? "positive" : "neutral" : "neutral";
  const skipRows = (payload.recentSkipReasons || []).map((reason) => `<li>${escapeHtml(reason)}</li>`).join("");
  const actionRows = (payload.recentActions || []).slice().reverse().map((item) => `
    <tr>
      <td>${item.iteration ?? "-"}</td>
      <td>${escapeHtml(item.timestamp || "-")}</td>
      <td>${escapeHtml(item.action || "-")}</td>
      <td>${escapeHtml(item.reason || "-")}</td>
    </tr>
  `).join("");
  const warningRows = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  return `
    <h3 class="modal-section-title">Paper Runner Summary <span class="${tone}">${payload.exists ? `${counts.iterations ?? 0} iterations` : "no log"}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Entries read</span><strong>${payload.entriesRead ?? 0}</strong></div>
      <div class="metric"><span>Iterations</span><strong>${counts.iterations ?? 0}</strong></div>
      <div class="metric"><span>Summaries</span><strong>${counts.summaries ?? 0}</strong></div>
      <div class="metric"><span>Ticks run</span><strong>${counts.ticksRun ?? 0}</strong></div>
      <div class="metric"><span>Ticks skipped</span><strong>${counts.ticksSkipped ?? 0}</strong></div>
      <div class="metric"><span>Errors</span><strong>${counts.errors ?? 0}</strong></div>
      <div class="metric"><span>Refresh OK</span><strong>${counts.refreshOk ?? 0}</strong></div>
      <div class="metric"><span>Refresh skipped</span><strong>${counts.refreshSkipped ?? 0}</strong></div>
      <div class="metric"><span>Wait candle</span><strong>${counts.waitForNextCandle ?? 0}</strong></div>
      <div class="metric"><span>Paper disabled</span><strong>${counts.paperDisabled ?? 0}</strong></div>
      <div class="metric"><span>Stop blocks</span><strong>${counts.stopRuleBlocks ?? 0}</strong></div>
      <div class="metric"><span>Latest target</span><strong>${escapeHtml(latest.observationTargetStatus || latestSummary.finalObservationTargetStatus || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>Log:</strong> ${escapeHtml(payload.logFile || "-")}</p>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    ${skipRows ? `<p class="modal-note"><strong>Recent skip reasons:</strong></p><ul class="backtest-warnings">${skipRows}</ul>` : ""}
    ${warningRows ? `<ul class="backtest-warnings">${warningRows}</ul>` : ""}
    <table class="trade-table">
      <thead><tr><th>Iteration</th><th>Time</th><th>Action</th><th>Reason</th></tr></thead>
      <tbody>${actionRows || `<tr><td colspan="4">No runner actions returned.</td></tr>`}</tbody>
    </table>
  `;
}

async function loadPaperRunQualityReport() {
  const host = document.querySelector("#paper-run-quality-report-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper run quality report...</p>`;
    const payload = await apiGet("/api/paper/run-quality-report");
    host.innerHTML = renderPaperRunQualityReport(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper run quality report could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperRunQualityReport(payload) {
  const runner = payload.runnerSummary || {};
  const quality = payload.quality || {};
  const recommendation = quality.recommendation || {};
  const network = payload.networkErrors || {};
  const byType = network.byType || {};
  const journal = payload.journalSummary || {};
  const state = payload.stateSummary || {};
  const status = quality.status || "UNKNOWN";
  const tone = status === "GOOD" ? "positive" : status === "WATCH" ? "neutral" : "negative";
  const bucketRows = Object.keys(byType).map((key) => `
    <tr><td>${escapeHtml(key)}</td><td>${byType[key] ?? 0}</td></tr>
  `).join("");
  const reasonRows = (quality.reasons || []).map((reason) => `<li>${escapeHtml(reason)}</li>`).join("");
  const warningRows = (payload.warnings || []).map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
  const examples = (network.examples || []).slice(0, 5).map((item) => `
    <tr>
      <td>${escapeHtml(item.type || "-")}</td>
      <td>${item.iteration ?? "-"}</td>
      <td>${escapeHtml(item.timestamp || "-")}</td>
      <td>${escapeHtml(item.text || "-")}</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Paper Run Quality Report <span class="${tone}">${escapeHtml(status)}</span></h3>
    <p class="modal-note"><strong>${escapeHtml(recommendation.action || "-")}</strong> ${escapeHtml(recommendation.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Score</span><strong>${quality.score ?? 0}</strong></div>
      <div class="metric"><span>Trust</span><strong>${escapeHtml(quality.evidenceTrust || "-")}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Iterations</span><strong>${runner.iterationsTotal ?? 0}</strong></div>
      <div class="metric"><span>Ticks run</span><strong>${runner.ticksRun ?? 0}</strong></div>
      <div class="metric"><span>Ticks skipped</span><strong>${runner.ticksSkipped ?? 0}</strong></div>
      <div class="metric"><span>Errors</span><strong>${runner.errors ?? 0}</strong></div>
      <div class="metric"><span>Error rate</span><strong>${formatMaybeNumber(runner.errorRatePct)}%</strong></div>
      <div class="metric"><span>Network errors</span><strong>${network.total ?? 0}</strong></div>
      <div class="metric"><span>Stop non-OK</span><strong>${runner.stopRulesNonOkCount ?? 0}</strong></div>
      <div class="metric"><span>Real true</span><strong>${runner.realTradingTrueCount ?? 0}</strong></div>
      <div class="metric"><span>Processed delta</span><strong>${runner.processedCandleDeltaTotal ?? 0}</strong></div>
      <div class="metric"><span>Max delta</span><strong>${runner.maxProcessedCandlesDelta ?? 0}</strong></div>
      <div class="metric"><span>Signals</span><strong>${runner.newSignalsTotal ?? 0}</strong></div>
      <div class="metric"><span>Elapsed</span><strong>${formatMaybeNumber(payload.runWindow?.elapsedHours)}h</strong></div>
      <div class="metric"><span>Journal warnings</span><strong>${journal.journalWarnings ?? 0}</strong></div>
      <div class="metric"><span>Active market</span><strong>${escapeHtml(state.activeMarketKey || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>Log:</strong> ${escapeHtml(payload.selectedLogFile || "-")}</p>
    <p class="modal-note"><strong>Window:</strong> ${escapeHtml(payload.runWindow?.firstTimestamp || "-")} to ${escapeHtml(payload.runWindow?.lastTimestamp || "-")}</p>
    ${reasonRows ? `<p class="modal-note"><strong>Suspicious findings</strong></p><ul class="backtest-warnings">${reasonRows}</ul>` : ""}
    ${warningRows ? `<ul class="backtest-warnings">${warningRows}</ul>` : ""}
    <table class="trade-table">
      <thead><tr><th>Network bucket</th><th>Count</th></tr></thead>
      <tbody>${bucketRows || `<tr><td colspan="2">No network buckets returned.</td></tr>`}</tbody>
    </table>
    <table class="trade-table">
      <thead><tr><th>Type</th><th>Iteration</th><th>Time</th><th>Example</th></tr></thead>
      <tbody>${examples || `<tr><td colspan="4">No network error examples.</td></tr>`}</tbody>
    </table>
  `;
}

async function loadPaperObservationQuality() {
  const host = document.querySelector("#paper-observation-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading paper observation quality...</p>`;
    const payload = await apiGet("/api/paper/observation-quality");
    host.innerHTML = renderPaperObservationQuality(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Paper observation quality could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderPaperObservationQuality(payload) {
  const candidate = payload.candidate || {};
  const active = (candidate.activeSymbols || [])[0] || {};
  const evidence = payload.evidence || {};
  const performance = payload.performance || {};
  const baseline = payload.baseline || {};
  const quality = payload.quality || {};
  const next = payload.nextAction || {};
  const status = quality.status || "UNKNOWN";
  const tone = status === "PAUSE_RECOMMENDED" ? "negative" : status === "WATCH" ? "neutral" : status === "DISABLED" || status === "TOO_EARLY" ? "neutral" : "positive";
  const baselineSummary = baseline.available
    ? `PF ${formatMaybeNumber(baseline.expectedProfitFactor)} / Return ${formatMaybeNumber(baseline.expectedReturnPct)}% / Trades ${baseline.expectedTrades ?? "-"} / DD ${formatMaybeNumber(baseline.expectedMaxDrawdownPct)}%`
    : "No promoted baseline available";
  const reasonRows = [
    ...(quality.reasons || []).map((item) => ({ type: "Reason", detail: item })),
    ...(quality.warnings || []).map((item) => ({ type: "Warning", detail: item })),
  ].map((item) => `
    <tr><td>${escapeHtml(item.type)}</td><td>${escapeHtml(item.detail || "-")}</td></tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Paper Observation Quality <span class="${tone}">${escapeHtml(status)}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Score</span><strong>${quality.score ?? 0}</strong></div>
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(active.symbol || "")} ${escapeHtml(active.interval || "")}` : "-"}</strong></div>
      <div class="metric"><span>Paper</span><strong>${payload.paperEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Real trading</span><strong>${payload.realTradingEnabled ? "enabled" : "disabled"}</strong></div>
      <div class="metric"><span>Ticks</span><strong>${evidence.ticks ?? 0}</strong></div>
      <div class="metric"><span>Signals</span><strong>${evidence.signals ?? 0}</strong></div>
      <div class="metric"><span>Closed</span><strong>${evidence.closedTrades ?? 0}</strong></div>
      <div class="metric"><span>Open</span><strong>${evidence.openPositions ?? 0}</strong></div>
      <div class="metric"><span>Return</span><strong>${formatMaybeNumber(performance.returnPct ?? performance.paperTotalReturnPct)}%</strong></div>
      <div class="metric"><span>Drawdown</span><strong>${formatMaybeNumber(performance.maxDrawdownPct)}%</strong></div>
      <div class="metric"><span>Enough trades</span><strong>${evidence.enoughTrades ? "yes" : "no"}</strong></div>
      <div class="metric"><span>Next</span><strong>${escapeHtml(next.action || "-")}</strong></div>
    </div>
    <p class="modal-note"><strong>Baseline:</strong> ${escapeHtml(baselineSummary)}</p>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || "")}</p>
    <table class="trade-table">
      <thead><tr><th>Type</th><th>Detail</th></tr></thead>
      <tbody>${reasonRows || `<tr><td colspan="2">No observation quality reasons returned.</td></tr>`}</tbody>
    </table>
  `;
}

function formatDurationSeconds(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = Math.floor(total % 60);
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

async function loadLearningEvidence() {
  const host = document.querySelector("#learning-evidence-panel");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Loading learning evidence...</p>`;
    const payload = await apiGet("/api/learning/evidence");
    host.innerHTML = renderLearningEvidence(payload);
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Learning evidence could not load: ${escapeHtml(error.message)}</p>`;
  }
}

function renderLearningEvidence(payload) {
  const candidate = payload.latestRecommendedCandidate || {};
  const repeat = payload.repeatability || {};
  const readiness = repeat.readiness || {};
  const metric = repeat.metricStability || {};
  const familyMetric = repeat.familyMetricStability || {};
  const drift = repeat.paramDrift || {};
  const churn = repeat.churn || {};
  const next = payload.nextAction || {};
  const stability = payload.candidateStability || {};
  const tone = ["READY_FOR_CONFIG_REVIEW", "FAMILY_STABLE"].includes(readiness.status) ? "positive" : readiness.status === "BLOCKED" ? "negative" : "neutral";
  const changedParams = (drift.changedParams || []).slice(0, 10).map((item) => `${escapeHtml(item.param)}: ${escapeHtml((item.values || []).map((value) => String(value)).join(" -> "))}`).join("<br>");
  const stableParams = (drift.stableParams || []).slice(0, 10).map((item) => `${escapeHtml(item.param)}: ${escapeHtml(String(item.value))}`).join("<br>");
  const appearanceRows = (repeat.recentAppearances || []).slice(-8).reverse().map((item) => `
    <tr>
      <td>${escapeHtml(formatLearningTime(item.createdAt))}</td>
      <td>${item.exactMatches || item.matches ? "exact" : item.familyMatches ? "family" : "no"}</td>
      <td>${escapeHtml(item.strategy || "-")} ${escapeHtml(item.symbol || "")} ${escapeHtml(item.timeframe || "")}</td>
      <td>${formatMaybeNumber(item.profitFactor)}</td>
      <td>${formatMaybeNumber(item.returnPct)}%</td>
      <td>${item.trades ?? "-"}</td>
    </tr>
  `).join("");
  return `
    <h3 class="modal-section-title">Learning Evidence <span class="${tone}">${escapeHtml(readiness.status || "UNKNOWN")}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Candidate</span><strong>${candidate.strategy ? `${escapeHtml(candidate.strategy)} ${escapeHtml(candidate.symbol || "")} ${escapeHtml(candidate.timeframe || "")}` : "-"}</strong></div>
      <div class="metric"><span>Exact repeat</span><strong>${repeat.exactRepeatCount ?? repeat.repeatCount ?? 0}/${repeat.requiredExactRepeatCount ?? repeat.requiredRepeatCount ?? 0}</strong></div>
      <div class="metric"><span>Family repeat</span><strong>${repeat.familyRepeatCount ?? 0}/${repeat.requiredFamilyRepeatCount ?? 0}</strong></div>
      <div class="metric"><span>Reports</span><strong>${repeat.reportsConsidered || 0}</strong></div>
      <div class="metric"><span>Churn</span><strong>${formatMaybeNumber(churn.churnRatio)}</strong></div>
      <div class="metric"><span>Missing</span><strong>${readiness.missingReports || 0}</strong></div>
      <div class="metric"><span>Stability</span><strong>${escapeHtml(stability.status || "not run")}</strong></div>
      <div class="metric"><span>Param drift</span><strong>${escapeHtml(drift.driftStatus || "UNKNOWN")}</strong></div>
      <div class="metric"><span>Next</span><strong>${escapeHtml(next.action || "-")}</strong></div>
    </div>
    <p class="modal-note">Exact <code>${escapeHtml(repeat.exactCandidateKey || repeat.candidateKey || "-")}</code></p>
    <p class="modal-note">Family <code>${escapeHtml(repeat.familyCandidateKey || "-")}</code></p>
    <p class="modal-note"><strong>${escapeHtml(next.action || "-")}</strong> ${escapeHtml(next.reason || readiness.reason || "")}</p>
    <table class="trade-table">
      <tbody>
        <tr><th>PF spread</th><td>${formatMaybeNumber(metric.profitFactorMin)} - ${formatMaybeNumber(metric.profitFactorMax)} (${formatMaybeNumber(metric.profitFactorSpread)})</td></tr>
        <tr><th>Return spread</th><td>${formatMaybeNumber(metric.returnMin)}% - ${formatMaybeNumber(metric.returnMax)}% (${formatMaybeNumber(metric.returnSpread)}%)</td></tr>
        <tr><th>Family PF spread</th><td>${formatMaybeNumber(familyMetric.profitFactorMin)} - ${formatMaybeNumber(familyMetric.profitFactorMax)} (${formatMaybeNumber(familyMetric.profitFactorSpread)})</td></tr>
        <tr><th>Family return spread</th><td>${formatMaybeNumber(familyMetric.returnMin)}% - ${formatMaybeNumber(familyMetric.returnMax)}% (${formatMaybeNumber(familyMetric.returnSpread)}%)</td></tr>
        <tr><th>Max drawdown</th><td>${formatMaybeNumber(metric.drawdownMax)}%</td></tr>
        <tr><th>Trades min</th><td>${metric.tradesMin ?? "-"}</td></tr>
        <tr><th>Unique candidates</th><td>${churn.uniqueCandidates ?? "-"} exact / ${churn.uniqueFamilies ?? "-"} family / ${churn.totalRecommendations ?? "-"} total</td></tr>
        <tr><th>Drift summary</th><td>${escapeHtml(drift.summary || "-")}</td></tr>
      </tbody>
    </table>
    <h3 class="modal-section-title">Parameter Drift</h3>
    <table class="trade-table">
      <thead><tr><th>Changed Params</th><th>Stable Params</th></tr></thead>
      <tbody><tr><td>${changedParams || "-"}</td><td>${stableParams || "-"}</td></tr></tbody>
    </table>
    <h3 class="modal-section-title">Recent Appearances</h3>
    <table class="trade-table">
      <thead><tr><th>Report</th><th>Match</th><th>Candidate</th><th>PF</th><th>Return</th><th>Trades</th></tr></thead>
      <tbody>${appearanceRows || `<tr><td colspan="6">No recommendation appearances available.</td></tr>`}</tbody>
    </table>
    ${(payload.warnings || []).length ? `<ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

function candidateMetric(candidate, section, key, fallbackKeys = []) {
  const quality = candidate?.qualityMetrics || {};
  const qualityAliases = {
    totalReturn: `${section}ReturnPct`,
    trades: `${section}Trades`,
    maxDrawdown: `${section}MaxDrawdownPct`,
    profitFactor: `${section}ProfitFactor`,
  };
  const qualityKeys = [qualityAliases[key], `${section}${key.charAt(0).toUpperCase()}${key.slice(1)}`].filter(Boolean);
  for (const qualityKey of qualityKeys) {
    if (quality[qualityKey] !== undefined && quality[qualityKey] !== null) return quality[qualityKey];
  }
  const bucket = candidate?.[section] || {};
  if (bucket[key] !== undefined && bucket[key] !== null) return bucket[key];
  for (const fallback of fallbackKeys) {
    if (candidate?.[fallback] !== undefined && candidate?.[fallback] !== null) return candidate[fallback];
  }
  return null;
}

function candidateReasonLabels(candidate) {
  const reasons = (candidate?.rejectionReasons || []).map((item) => item.label || item.code || item.reason || String(item));
  const warnings = candidate?.warnings || [];
  return [...reasons, ...warnings].filter(Boolean);
}

function candidateRobustnessFlags(candidate) {
  const trainReturn = Number(candidateMetric(candidate, "train", "totalReturn") || 0);
  const testReturn = Number(candidateMetric(candidate, "test", "totalReturn", ["totalReturnPct"]) || 0);
  const fullReturn = Number(candidateMetric(candidate, "full", "totalReturn") || 0);
  const testTrades = Number(candidateMetric(candidate, "test", "trades", ["trades"]) || 0);
  const labels = candidateReasonLabels(candidate).join(" ").toLowerCase();
  const flags = [];
  if (fullReturn < 0 || labels.includes("negative full-period return")) flags.push("Negative full-period return");
  if ((trainReturn < 0 && testReturn > 0) || labels.includes("train/test direction mismatch")) flags.push("Train/test mismatch");
  if ((testTrades >= 10 && testTrades <= 12) || labels.includes("low test-trade evidence")) flags.push("Low test-trade evidence");
  return flags;
}

function formatMaybeNumber(value) {
  return value === null || value === undefined || value === "" ? "-" : formatNumber(value);
}

function renderCandidateRobustnessRows(candidate) {
  if (!candidate || !candidate.strategy) return "";
  const trainReturn = candidateMetric(candidate, "train", "totalReturn");
  const testReturn = candidateMetric(candidate, "test", "totalReturn", ["totalReturnPct"]);
  const fullReturn = candidateMetric(candidate, "full", "totalReturn");
  const trainTestGap = candidate?.qualityMetrics?.trainTestReturnGapPct;
  const fullTrades = candidateMetric(candidate, "full", "trades");
  const testTrades = candidateMetric(candidate, "test", "trades", ["trades"]);
  const flags = candidateRobustnessFlags(candidate);
  const reasons = candidateReasonLabels(candidate);
  return `
    <tr><th>Quality</th><td>${escapeHtml(candidate.qualityStatus || "-")}</td></tr>
    <tr><th>Returns</th><td>Train ${formatMaybeNumber(trainReturn)}% / Test ${formatMaybeNumber(testReturn)}% / Full ${formatMaybeNumber(fullReturn)}%</td></tr>
    <tr><th>Trades</th><td>Test ${testTrades ?? "-"} / Full ${fullTrades ?? "-"}</td></tr>
    <tr><th>Train/test gap</th><td>${formatMaybeNumber(trainTestGap)}%</td></tr>
    ${flags.length ? `<tr><th>Robustness flags</th><td class="negative">${flags.map(escapeHtml).join("; ")}</td></tr>` : ""}
    ${reasons.length ? `<tr><th>Reasons</th><td>${reasons.map(escapeHtml).join("; ")}</td></tr>` : ""}
  `;
}

function renderLearningAudit(payload) {
  const stability = payload.candidateStability || {};
  const trend = payload.scoreTrend || {};
  const summary = payload.summary || {};
  const rec = payload.recommendation || {};
  const best = summary.bestSavedCandidate || {};
  const statusTone = payload.status === "NOT_READY" ? "negative" : payload.status === "WATCH" ? "neutral" : "positive";
  return `
    <h3 class="modal-section-title">Audit <span class="${statusTone}">${escapeHtml(payload.status || "-")}</span></h3>
    <div class="metric-grid">
      <div class="metric"><span>Robustness</span><strong>${formatNumber(summary.robustnessScore)}</strong></div>
      <div class="metric"><span>Reports</span><strong>${summary.learningReports || 0}</strong></div>
      <div class="metric"><span>Repeated</span><strong>${stability.topCandidateCount || 0}</strong></div>
      <div class="metric"><span>Churn</span><strong>${formatNumber(stability.recommendationChurn)}</strong></div>
      <div class="metric"><span>Trend</span><strong>${escapeHtml(trend.direction || "-")}</strong></div>
      <div class="metric"><span>Action</span><strong>${escapeHtml(rec.action || "-")}</strong></div>
    </div>
    <p class="modal-note">${escapeHtml(rec.reason || "")}</p>
    <table class="trade-table">
      <tbody>
        <tr><th>Latest recommendation</th><td>${escapeHtml(payload.latestRecommendation?.action || "-")}</td></tr>
        <tr><th>Previous recommendation</th><td>${escapeHtml(payload.previousRecommendation?.action || "-")}</td></tr>
        <tr><th>Top candidate key</th><td><code>${escapeHtml(stability.topCandidateKey || "-")}</code></td></tr>
        <tr><th>Latest score</th><td>${trend.latestScore === null || trend.latestScore === undefined ? "-" : formatNumber(trend.latestScore)}</td></tr>
        <tr><th>Paper health</th><td>${escapeHtml(payload.paperHealth?.status || "UNKNOWN")}</td></tr>
        ${renderCandidateRobustnessRows(best)}
      </tbody>
    </table>
    ${(payload.warnings || []).length ? `<ul class="backtest-warnings">${payload.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
  `;
}

async function loadAutoPromoteStatus() {
  const host = document.querySelector("#learning-auto-promote-result");
  if (!host) return;
  try {
    host.innerHTML = `<p class="pane-status">Checking auto-promotion eligibility...</p>`;
    const payload = await apiGet("/api/learning/auto-promote/status");
    host.innerHTML = renderAutoPromoteResult(payload);
    loadLearningDecisions();
  } catch (error) {
    host.innerHTML = `<p class="pane-status">Auto-promote status unavailable: ${escapeHtml(error.message)}</p>`;
  }
}

async function runAutoPromote() {
  const host = document.querySelector("#learning-auto-promote-result");
  if (host) host.innerHTML = `<p class="pane-status">Running auto-promotion evaluator...</p>`;
  try {
    const payload = await apiPost("/api/learning/auto-promote", {});
    if (host) host.innerHTML = renderAutoPromoteResult(payload);
    loadLearningDecisions();
    openPaperPanel();
  } catch (error) {
    if (host) host.innerHTML = `<p class="pane-status">Auto-promote rejected: ${escapeHtml(error.message)}</p>`;
    loadLearningDecisions();
  }
}

function renderAutoPromoteResult(payload) {
  const checks = payload.checks || [];
  const promoted = payload.promoted ?? payload.allowed;
  const candidate = payload.candidate;
  return `
    <h3 class="modal-section-title">Auto-Promote <span class="${promoted ? "positive" : "neutral"}">${promoted ? "Allowed" : "Blocked"}</span></h3>
    <p class="modal-note">${escapeHtml(payload.reason || "")}</p>
    <div class="metric-grid">
      <div class="metric"><span>Enabled</span><strong>${escapeHtml(String(payload.autoPromote ?? payload.attempted ?? false))}</strong></div>
      <div class="metric"><span>Mode</span><strong>${escapeHtml(payload.autoPromoteMode || "candidate_only")}</strong></div>
      <div class="metric"><span>Paper auto-enable</span><strong>${escapeHtml(String(payload.autoEnablePaper || false))}</strong></div>
      <div class="metric"><span>Candidate</span><strong>${candidate ? `${escapeHtml(candidate.strategy || "-")} ${escapeHtml(candidate.symbol || "")}` : "-"}</strong></div>
    </div>
    <table class="trade-table">
      <thead><tr><th>Check</th><th>Pass</th><th>Detail</th></tr></thead>
      <tbody>${checks.map((check) => `
        <tr>
          <td>${escapeHtml(check.name || "-")}</td>
          <td class="${check.passed ? "positive" : "negative"}">${check.passed ? "yes" : "no"}</td>
          <td>${escapeHtml(check.detail || "")}</td>
        </tr>
      `).join("") || `<tr><td colspan="3">No checks returned.</td></tr>`}</tbody>
    </table>
    <p class="modal-note">Auto-promotion only changes the paper candidate config. It does not enable paper simulation and does not trade.</p>
  `;
}

async function loadLearningReport(reportId) {
  const status = document.querySelector("#learning-status");
  try {
    const report = await apiGet(`/api/learning/reports/${encodeURIComponent(reportId)}`);
    lastLearningReport = report;
    renderLearningReport(report);
    if (status) status.textContent = `Loaded learning report ${report.id}.`;
  } catch (error) {
    if (status) status.textContent = `Could not load learning report: ${error.message}`;
  }
}

function renderLearningReport(report) {
  const summary = document.querySelector("#learning-summary");
  const recommendation = document.querySelector("#learning-recommendation");
  const rec = report.recommendation || {};
  const health = report.candidateHealth || {};
  const best = report.bestSavedCandidate || {};
  if (summary) {
    summary.innerHTML = `
      <div class="metric"><span>Status</span><strong>${escapeHtml(report.status || "-")}</strong></div>
      <div class="metric"><span>Ranking runs</span><strong>${(report.rankingRunIds || []).length}</strong></div>
      <div class="metric"><span>Optimization runs</span><strong>${(report.optimizationRunIds || []).length}</strong></div>
      <div class="metric"><span>Health</span><strong>${escapeHtml(health.status || "UNKNOWN")}</strong></div>
      <div class="metric"><span>Best saved</span><strong>${best.strategy ? `${escapeHtml(best.strategy)} ${escapeHtml(best.symbol)} ${escapeHtml(best.timeframe)}` : "-"}</strong></div>
      <div class="metric"><span>Action</span><strong>${escapeHtml(rec.action || "-")}</strong></div>
    `;
  }
  if (recommendation) {
    recommendation.innerHTML = `
      <h3 class="modal-section-title">Recommendation</h3>
      <p class="modal-note"><strong>${escapeHtml(rec.action || "-")}</strong> ${escapeHtml(rec.reason || "")}</p>
      ${rec.candidate ? `
        <table class="trade-table">
          <tbody>
            <tr><th>Candidate</th><td>${escapeHtml(rec.candidate.strategy)} ${escapeHtml(rec.candidate.symbol)} ${escapeHtml(rec.candidate.timeframe)}</td></tr>
            <tr><th>Score</th><td>${formatNumber(rec.candidate.score)}</td></tr>
            <tr><th>PF / Trades</th><td>${formatNumber(rec.candidate.profitFactor)} / ${rec.candidate.trades || 0}</td></tr>
          </tbody>
        </table>
        <button type="button" class="small-action-button" data-promote-learning="1">Promote config only</button>
        <p class="modal-note">Paper remains disabled. No trades will be placed.</p>
      ` : ""}
      ${renderCandidateHealth(health)}
      ${report.autoPromotion ? `<h3 class="modal-section-title">Auto-Promotion</h3>${renderAutoPromoteResult(report.autoPromotion)}` : ""}
      ${(report.warnings || []).length ? `<ul class="backtest-warnings">${report.warnings.map((warning) => `<li>${escapeHtml(typeof warning === "string" ? warning : JSON.stringify(warning))}</li>`).join("")}</ul>` : ""}
      ${(report.errors || []).length ? `<ul class="backtest-warnings">${report.errors.map((error) => `<li>${escapeHtml(typeof error === "string" ? error : JSON.stringify(error))}</li>`).join("")}</ul>` : ""}
    `;
  }
}

function setupAnalysisControls() {
  const sourceFilter = document.querySelector("#analysis-source-filter");
  const symbolFilter = document.querySelector("#analysis-symbol-filter");
  const timeframeFilter = document.querySelector("#analysis-timeframe-filter");
  const presetFilter = document.querySelector("#analysis-preset-filter");
  if (!hasElement(sourceFilter, symbolFilter, timeframeFilter, presetFilter)) return;

  sourceFilter.innerHTML = Object.entries(config.sources)
    .map(([value, item]) => `<option value="${value}">${item.label}</option>`)
    .join("");
  sourceFilter.value = "bybit";
  presetFilter.innerHTML = (config.strategy_presets || [])
    .map((preset) => `<option value="${preset.id}" ${preset.id === config.default_strategy_preset ? "selected" : ""}>${preset.label}</option>`)
    .join("");
  populateAnalysisMarketFilters();
  populateOptimizationControls();
  sourceFilter.addEventListener("change", populateAnalysisMarketFilters);
  document.querySelector("#analysis-run-ranking")?.addEventListener("click", runStrategyRanking);
  document.querySelector("#analysis-run-optimization")?.addEventListener("click", runStrategyOptimization);
  document.querySelector("#analysis-table-body")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-promote-ranking]");
    if (!button) return;
    const index = Number(button.dataset.promoteRanking);
    const row = lastStrategyRankingPayload?.rows?.[index];
    if (row) promoteRankingCandidate(row);
  });
  document.querySelector("#optimization-table-body")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-promote-optimization]");
    if (!button) return;
    const index = Number(button.dataset.promoteOptimization);
    const row = lastOptimizationPayload?.topCandidates?.[index];
    if (row) promoteOptimizedCandidate(row);
  });
  document.querySelector("#research-runs-table-body")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-load-research-run]");
    if (button) loadResearchRun(button.dataset.loadResearchRun);
  });
  document.querySelector("#research-suggest-candidate")?.addEventListener("click", suggestResearchCandidate);
  document.querySelector("#research-suggestion")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-promote-suggestion]");
    if (button && lastResearchSuggestion?.candidate) promoteResearchCandidate(lastResearchSuggestion.candidate, lastResearchSuggestion);
  });
}

function populateAnalysisMarketFilters() {
  const source = document.querySelector("#analysis-source-filter")?.value || "bybit";
  const sourceConfig = config.sources[source];
  const symbolFilter = document.querySelector("#analysis-symbol-filter");
  const timeframeFilter = document.querySelector("#analysis-timeframe-filter");
  if (!hasElement(symbolFilter, timeframeFilter, sourceConfig)) return;
  symbolFilter.innerHTML = (sourceConfig.symbols || [])
    .map((symbol) => `<option value="${symbol}" ${symbol === "BTCUSDT" ? "selected" : ""}>${symbol}</option>`)
    .join("");
  timeframeFilter.innerHTML = (sourceConfig.timeframes || [])
    .map((timeframe) => `<option value="${timeframe}" ${timeframe === "1h" ? "selected" : ""}>${timeframe}</option>`)
    .join("");
  populateOptimizationControls();
}

function populateOptimizationControls() {
  const source = document.querySelector("#analysis-source-filter")?.value || "bybit";
  const sourceConfig = config.sources?.[source] || {};
  const strategySelect = document.querySelector("#opt-strategy-filter");
  const symbolSelect = document.querySelector("#opt-symbol-filter");
  const timeframeSelect = document.querySelector("#opt-timeframe-filter");
  if (!hasElement(strategySelect, symbolSelect, timeframeSelect)) return;
  strategySelect.innerHTML = (config.optimizer_strategy_presets || config.strategy_presets || [])
    .map((preset) => `<option value="${preset.id}" ${preset.id === "SimpleAtrTrendV2" ? "selected" : ""}>${preset.label}</option>`)
    .join("");
  symbolSelect.innerHTML = (sourceConfig.symbols || [])
    .map((symbol) => `<option value="${symbol}" ${symbol === "BTCUSDT" ? "selected" : ""}>${symbol}</option>`)
    .join("");
  timeframeSelect.innerHTML = (sourceConfig.timeframes || [])
    .map((timeframe) => `<option value="${timeframe}" ${timeframe === "1h" ? "selected" : ""}>${timeframe}</option>`)
    .join("");
}

function selectedOptionValues(select) {
  return Array.from(select?.selectedOptions || []).map((option) => option.value).filter(Boolean);
}

async function runStrategyRanking() {
  const status = document.querySelector("#analysis-status");
  const body = document.querySelector("#analysis-table-body");
  const cardsEl = document.querySelector("#analysis-cards");
  if (status) status.textContent = "Running backend strategy ranking...";
  if (cardsEl) cardsEl.innerHTML = "";
  if (body) body.innerHTML = `<tr><td colspan="12">Loading ranking results...</td></tr>`;
  const symbolSelect = document.querySelector("#analysis-symbol-filter");
  const timeframeSelect = document.querySelector("#analysis-timeframe-filter");
  const presetSelect = document.querySelector("#analysis-preset-filter");
  const params = new URLSearchParams({
    source: document.querySelector("#analysis-source-filter")?.value || "bybit",
    symbols: selectedOptionValues(symbolSelect).join(","),
    timeframes: selectedOptionValues(timeframeSelect).join(","),
    presets: selectedOptionValues(presetSelect).join(","),
    period: document.querySelector("#analysis-period-filter")?.value || "365d",
    min_trades: document.querySelector("#analysis-min-trades")?.value || "0",
    limit: document.querySelector("#analysis-limit-filter")?.value || "auto",
    fee_pct: document.querySelector("#analysis-fee-filter")?.value || "0",
    slippage_pct: document.querySelector("#analysis-slippage-filter")?.value || "0",
  });
  try {
    const response = await fetch(`/api/strategy-ranking?${params}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Strategy ranking failed");
    lastStrategyRankingPayload = payload;
    renderStrategyRanking(payload);
    loadResearchRuns();
    if (status) {
      const summary = payload.summary || {};
      status.textContent = `Completed ${summary.runsCompleted || 0}/${summary.runsRequested || 0} backend runs. ${summary.validCandidates || 0} valid candidates. ${summary.errors || 0} errors.`;
    }
  } catch (error) {
    if (status) status.textContent = error.message;
    if (body) body.innerHTML = `<tr><td colspan="12">${escapeHtml(error.message)}</td></tr>`;
  }
}

function renderStrategyRanking(payload) {
  const rows = payload.rows || [];
  const cardsPayload = payload.cards || {};
  const cardsEl = document.querySelector("#analysis-cards");
  const body = document.querySelector("#analysis-table-body");
  if (cardsEl) {
    const cards = [
      ["Best overall", cardsPayload.bestOverall],
      ["Best win rate", cardsPayload.bestWinRate],
      ["Lowest drawdown", cardsPayload.lowestDrawdown],
      ["Worst result", cardsPayload.worstResult],
    ];
    cardsEl.innerHTML = cards.map(([label, row]) => `
      <div class="metric">
        <span>${label}</span>
        <strong>${row ? `${escapeHtml(row.strategy)} ${escapeHtml(row.symbol)} ${escapeHtml(row.timeframe)} · ${formatSigned(row.totalReturnPct)}%` : "-"}</strong>
      </div>
    `).join("");
  }
  if (body) {
    body.innerHTML = rows.map((row, index) => `
      <tr class="${row.valid ? "" : "invalid-row"}">
        <td>${row.rank}</td>
        <td>${escapeHtml(row.strategy)}${row.valid ? "" : " <span class=\"status-pill muted\">invalid</span>"}</td>
        <td>${escapeHtml(row.symbol)}</td>
        <td>${escapeHtml(row.timeframe)}</td>
        <td class="${row.totalReturnPct >= 0 ? "positive" : "negative"}">${formatSigned(row.totalReturnPct)}%</td>
        <td>${formatNumber(row.winRate)}%</td>
        <td>${formatNumber(row.maxDrawdown)}%</td>
        <td>${formatNumber(row.profitFactor)}</td>
        <td>${row.trades}</td>
        <td title="${escapeHtml((row.warnings || []).join("; "))}">${formatNumber(row.score)}</td>
        <td title="${escapeHtml((row.dataReadiness?.warnings || []).join("; "))}">${escapeHtml(row.dataReadiness?.status || (row.partialData ? "PARTIAL" : "READY"))}</td>
        <td><button type="button" class="small-action-button" data-promote-ranking="${index}" ${row.valid ? "" : "disabled"}>Promote</button></td>
      </tr>
    `).join("") || `<tr><td colspan="12">No rows matched the filters.</td></tr>`;
  }
}

async function promoteRankingCandidate(row) {
  const status = document.querySelector("#analysis-status");
  const minTrades = Number(lastStrategyRankingPayload?.requested?.minTrades || document.querySelector("#analysis-min-trades")?.value || 10);
  const ok = window.confirm(`Promote ${row.strategy} on ${row.symbol} ${row.timeframe} as the paper candidate?\n\nPaper simulation will stay disabled until you explicitly enable it.`);
  if (!ok) return;
  const requestBody = {
    source: lastStrategyRankingPayload?.source || document.querySelector("#analysis-source-filter")?.value || "bybit",
    symbol: row.symbol,
    timeframe: row.timeframe,
    preset: row.preset,
    strategy: row.strategy,
    period: row.period || lastStrategyRankingPayload?.period,
    params: row.params || {},
    minTrades,
    rankingSnapshot: {
      valid: row.valid,
      rank: row.rank,
      score: row.score,
      totalReturnPct: row.totalReturnPct,
      winRate: row.winRate,
      maxDrawdown: row.maxDrawdown,
      profitFactor: row.profitFactor,
      trades: row.trades,
    },
  };
  try {
    if (status) status.textContent = "Promoting candidate...";
    const payload = await apiPost("/api/candidate/promote", requestBody);
    if (status) status.textContent = `${payload.message} Candidate remains disabled.`;
    if (!paperPanel?.hidden) openPaperPanel();
  } catch (error) {
    if (status) status.textContent = `Promotion failed: ${error.message}`;
  }
}

async function runStrategyOptimization() {
  const status = document.querySelector("#optimization-status");
  const body = document.querySelector("#optimization-table-body");
  if (status) status.textContent = "Running backend strategy optimization...";
  if (body) body.innerHTML = `<tr><td colspan="8">Loading optimization results...</td></tr>`;
  const params = new URLSearchParams({
    source: document.querySelector("#analysis-source-filter")?.value || "bybit",
    symbol: document.querySelector("#opt-symbol-filter")?.value || "BTCUSDT",
    timeframe: document.querySelector("#opt-timeframe-filter")?.value || "1h",
    strategy: document.querySelector("#opt-strategy-filter")?.value || "regime_filtered_trend",
    period: document.querySelector("#opt-period-filter")?.value || "365d",
    limit: document.querySelector("#opt-limit-filter")?.value || "auto",
    max_combos: document.querySelector("#opt-max-combos-filter")?.value || "500",
    train_ratio: document.querySelector("#opt-train-ratio-filter")?.value || "0.7",
    fee_pct: document.querySelector("#analysis-fee-filter")?.value || "0",
    slippage_pct: document.querySelector("#analysis-slippage-filter")?.value || "0",
  });
  try {
    const response = await fetch(`/api/strategy-optimize?${params}`);
    const payload = await response.json();
    if (!response.ok) throw Object.assign(new Error(payload.error || "Strategy optimization failed"), { payload });
    lastOptimizationPayload = payload;
    renderStrategyOptimization(payload);
    loadResearchRuns();
    if (status) {
      const summary = payload.summary || {};
      const readiness = payload.dataReadiness?.summary || {};
      const grid = payload.optimizerGrid || {};
      const gridAudit = payload.gridAudit || {};
      const zero = payload.zeroTradeSummary || {};
      const quality = payload.qualitySummary || {};
      const fallback = grid.fallbackUsed ? " Fallback grid used." : "";
      const zeroText = payload.allZeroTradeCandidates ? ` All candidates had zero trades: ${zero.suggestedGridAction || "inspect diagnostics"}.` : "";
      const qualityText = quality.totalCandidates !== undefined
        ? ` Quality PASS/WARN/FAIL ${quality.passCandidates || 0}/${quality.warnCandidates || 0}/${quality.failCandidates || 0}; selected=${quality.selectedStatus || "n/a"}.`
        : "";
      const gridAuditText = gridAudit.diagnosis ? ` Grid audit: ${gridAudit.diagnosis}.` : "";
      status.textContent = `Optimization complete using ${grid.gridName || "optimizer grid"}. Tested ${grid.candidateCountTested || JSON.stringify(summary.combinationsTested || 0)}/${grid.candidateCountPlanned || "?"} combos. ${summary.validCandidates || 0} acceptable candidates.${qualityText} Data ready ${readiness.readyPairs || 0}/${readiness.totalPairs || 0}; partial=${payload.partialData ? "yes" : "no"}.${fallback}${zeroText}${gridAuditText}`;
    }
  } catch (error) {
    if (status) status.textContent = `Optimization failed: ${error.message}`;
    if (body) {
      const diagnostic = error.payload?.zeroTradeDiagnostics;
      body.innerHTML = `
        <tr><td colspan="8">${escapeHtml(error.message)}</td></tr>
        ${diagnostic ? `<tr><td colspan="8">${renderTradeGenerationDiagnostics(diagnostic)}</td></tr>` : ""}
      `;
    }
  }
}

function renderStrategyOptimization(payload) {
  const body = document.querySelector("#optimization-table-body");
  const rows = payload.topCandidates || [];
  const rejectedRows = payload.rejectedCandidates || [];
  if (!body) return;
  const zeroSummary = payload.zeroTradeSummary || {};
  const qualitySummary = payload.qualitySummary || {};
  const gridAudit = payload.gridAudit || {};
  const topQualityReason = qualitySummary.topRejectionReasons?.[0];
  const metaRows = `
    <tr class="diagnostic-row">
      <td colspan="8">
        Grid: <strong>${escapeHtml(payload.optimizerGrid?.gridName || "-")}</strong>
        · planned ${payload.optimizerGrid?.candidateCountPlanned ?? "-"}
        · tested ${payload.optimizerGrid?.candidateCountTested ?? "-"}
        ${payload.optimizerGrid?.fallbackUsed ? " · fallback used" : ""}
        ${qualitySummary.totalCandidates !== undefined ? ` · quality PASS/WARN/FAIL ${qualitySummary.passCandidates || 0}/${qualitySummary.warnCandidates || 0}/${qualitySummary.failCandidates || 0}` : ""}
        ${qualitySummary.selectedStatus ? ` · selected ${escapeHtml(qualitySummary.selectedStatus)}` : ""}
        ${topQualityReason ? ` · top rejection ${escapeHtml(topQualityReason.label || topQualityReason.reason)}` : ""}
        ${zeroSummary.zeroTradeCandidates ? ` · zero-trade candidates ${zeroSummary.zeroTradeCandidates}/${zeroSummary.totalCandidates}` : ""}
        ${zeroSummary.topReasons?.length ? ` · top reason ${escapeHtml(zeroSummary.topReasons[0].reason)}` : ""}
      </td>
    </tr>
  `;
  const gridAuditRow = gridAudit.diagnosis ? `
    <tr class="diagnostic-row">
      <td colspan="8">Grid audit: <strong>${escapeHtml(gridAudit.diagnosis)}</strong>${(gridAudit.suggestedChanges || []).length ? ` · ${escapeHtml(gridAudit.suggestedChanges[0])}` : ""}</td>
    </tr>
  ` : "";
  const candidateRows = rows.map((row, index) => {
    const quality = row.qualityStatus || (row.valid ? "PASS" : "FAIL");
    const reasons = optimizerReasonText(row);
    return `
    <tr class="${quality === "FAIL" ? "invalid-row" : ""}">
      <td>${row.rank}</td>
      <td>${formatNumber(row.score)} <span class="status-pill muted" title="${escapeHtml(reasons)}">${escapeHtml(quality)}</span></td>
      <td><code>${escapeHtml(JSON.stringify(row.params || {}))}</code></td>
      <td>${formatOptimizationMetric(row.train)}</td>
      <td>${formatOptimizationMetric(row.test)}</td>
      <td>${row.full && Object.keys(row.full).length ? formatOptimizationMetric(row.full) : "-"}</td>
      <td title="${escapeHtml(reasons)}">${escapeHtml(row.overfitWarning || (row.warnings || [])[0] || reasons || "-")}</td>
      <td><button type="button" class="small-action-button" data-promote-optimization="${index}" ${quality === "FAIL" ? "disabled" : ""}>Promote</button></td>
    </tr>
  `;
  }).join("");
  const rejectedPreview = rejectedRows.length ? `
    <tr class="diagnostic-row"><td colspan="8">Rejected candidates preview</td></tr>
    ${rejectedRows.slice(0, 10).map((row) => `
      <tr class="invalid-row">
        <td>R${row.rank}</td>
        <td>${formatNumber(row.score)} <span class="status-pill muted">FAIL</span></td>
        <td><code>${escapeHtml(JSON.stringify(row.params || {}))}</code></td>
        <td>${formatOptimizationMetric(row.train)}</td>
        <td>${formatOptimizationMetric(row.test)}</td>
        <td>${row.full && Object.keys(row.full).length ? formatOptimizationMetric(row.full) : "-"}</td>
        <td colspan="2" title="${escapeHtml(optimizerReasonText(row))}">${escapeHtml(optimizerReasonText(row) || "Rejected by optimizer quality policy")}</td>
      </tr>
    `).join("")}
  ` : "";
  const empty = !candidateRows && !rejectedPreview
    ? `<tr><td colspan="8">No optimization candidates returned.</td></tr>`
    : (!candidateRows ? `<tr><td colspan="8">No acceptable optimizer candidate found.</td></tr>` : "");
  body.innerHTML = metaRows + gridAuditRow + candidateRows + empty + rejectedPreview;
}

function optimizerReasonText(row) {
  const reasons = (row.rejectionReasons || []).map((item) => item.label || item.code || String(item));
  return [...reasons, ...(row.warnings || [])].filter(Boolean).join("; ");
}

function formatOptimizationMetric(metric) {
  if (!metric) return "-";
  return `R ${formatSigned(metric.totalReturn)}% · PF ${formatNumber(metric.profitFactor)} · DD ${formatNumber(metric.maxDrawdown)}% · T ${metric.trades || 0}`;
}

async function promoteOptimizedCandidate(row) {
  const status = document.querySelector("#optimization-status");
  const payload = lastOptimizationPayload || {};
  const minTrades = Number(document.querySelector("#analysis-min-trades")?.value || 20);
  const ok = window.confirm(`Promote optimized ${payload.strategy} on ${payload.symbol} ${payload.timeframe} as the paper candidate?\n\nPaper simulation will stay disabled until validation passes and you explicitly enable it.`);
  if (!ok) return;
  const test = row.test || {};
  const full = row.full || {};
  const requestBody = {
    source: payload.source || "bybit",
    symbol: payload.symbol,
    timeframe: payload.timeframe,
    preset: payload.strategy,
    strategy: payload.strategy,
    period: payload.period,
    params: row.params || {},
    minTrades,
    rankingSnapshot: {
      valid: row.valid,
      rank: row.rank,
      score: row.score,
      totalReturnPct: test.totalReturn ?? full.totalReturn ?? 0,
      winRate: test.winRate ?? full.winRate ?? 0,
      maxDrawdown: test.maxDrawdown ?? full.maxDrawdown ?? 0,
      profitFactor: test.profitFactor ?? full.profitFactor ?? 0,
      trades: test.trades ?? full.trades ?? 0,
    },
    optimizationSnapshot: {
      rank: row.rank,
      score: row.score,
      train: row.train,
      test: row.test,
      full: row.full,
      warnings: row.warnings,
      overfitWarning: row.overfitWarning,
      requested: payload.requested,
    },
  };
  try {
    if (status) status.textContent = "Promoting optimized candidate...";
    const result = await apiPost("/api/candidate/promote", requestBody);
    if (status) status.textContent = `${result.message} Candidate remains disabled.`;
    if (!paperPanel?.hidden) openPaperPanel();
  } catch (error) {
    if (status) status.textContent = `Promotion failed: ${error.message}`;
  }
}

async function loadResearchRuns() {
  const body = document.querySelector("#research-runs-table-body");
  const cards = document.querySelector("#research-summary-cards");
  if (!body || !cards) return;
  try {
    const payload = await apiGet("/api/research/runs?limit=20");
    renderResearchRuns(payload);
  } catch (error) {
    body.innerHTML = `<tr><td colspan="7">Research history could not load: ${escapeHtml(error.message)}</td></tr>`;
  }
}

function renderResearchRuns(payload) {
  const body = document.querySelector("#research-runs-table-body");
  const cards = document.querySelector("#research-summary-cards");
  const summary = payload.summary || {};
  const best = summary.bestSavedCandidate;
  if (cards) {
    cards.innerHTML = `
      <div class="metric"><span>Total runs</span><strong>${summary.totalRuns || 0}</strong></div>
      <div class="metric"><span>Ranking runs</span><strong>${summary.rankingRuns || 0}</strong></div>
      <div class="metric"><span>Optimization runs</span><strong>${summary.optimizationRuns || 0}</strong></div>
      <div class="metric"><span>Best saved</span><strong>${best ? `${escapeHtml(best.strategy)} ${escapeHtml(best.symbol)} ${escapeHtml(best.timeframe)} · ${formatNumber(best.score)}` : "-"}</strong></div>
    `;
  }
  if (!body) return;
  if (cards) loadCandidateHealthSummary();
  body.innerHTML = (payload.runs || []).map((run) => {
    const candidate = run.bestCandidate || {};
    return `
      <tr>
        <td>${run.createdAt ? escapeHtml(new Date(run.createdAt).toLocaleString()) : "-"}</td>
        <td>${escapeHtml(run.type || "-")}</td>
        <td>${escapeHtml((run.symbols || []).join(","))} ${escapeHtml((run.timeframes || []).join(","))}</td>
        <td>${candidate ? `${escapeHtml(candidate.strategy || "-")} ${escapeHtml(candidate.symbol || "")} ${escapeHtml(candidate.timeframe || "")}` : "-"}</td>
        <td>${candidate?.score !== undefined ? formatNumber(candidate.score) : "-"}</td>
        <td>${escapeHtml(run.status || "-")}</td>
        <td><button type="button" class="small-action-button" data-load-research-run="${escapeHtml(run.id)}">Load run</button></td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="7">No saved research runs yet.</td></tr>`;
}

async function loadCandidateHealthSummary() {
  const cards = document.querySelector("#research-summary-cards");
  if (!cards) return;
  const renderCard = (label) => {
    const existing = document.querySelector("#research-health-card");
    const html = `
      <div class="metric" id="research-health-card">
        <span>Candidate health</span>
        <strong>${escapeHtml(label)}</strong>
      </div>
    `;
    if (existing) existing.outerHTML = html;
    else cards.insertAdjacentHTML("beforeend", html);
  };
  try {
    const payload = await apiGet("/api/candidate/health");
    renderCard(payload.health?.status || "UNKNOWN");
  } catch (error) {
    renderCard("Unavailable");
  }
}

async function loadResearchRun(runId) {
  const suggestion = document.querySelector("#research-suggestion");
  try {
    const run = await apiGet(`/api/research/runs/${encodeURIComponent(runId)}`);
    if (run.type === "ranking") {
      const payload = {
        source: run.source,
        period: run.period,
        requested: { symbols: run.symbols || [], timeframes: run.timeframes || [], presets: run.presets || [] },
        summary: run.summary || {},
        cards: { bestOverall: run.bestCandidate, bestWinRate: run.bestCandidate, lowestDrawdown: run.bestCandidate, worstResult: run.bestCandidate },
        rows: run.rows || [],
        errors: run.errors || [],
      };
      lastStrategyRankingPayload = payload;
      renderStrategyRanking(payload);
    } else if (run.type === "optimization") {
      const payload = {
        source: run.source,
        strategy: (run.strategies || [])[0],
        symbol: (run.symbols || [])[0],
        timeframe: (run.timeframes || [])[0],
        period: run.period,
        requested: { limit: run.limit, maxCombos: run.max_combos, trainRatio: run.train_ratio, feePct: run.fee_pct, slippagePct: run.slippage_pct },
        summary: run.summary || {},
        topCandidates: run.topCandidates || [],
      };
      lastOptimizationPayload = payload;
      renderStrategyOptimization(payload);
    }
    if (suggestion) suggestion.textContent = `Loaded saved ${run.type} run ${run.id}.`;
  } catch (error) {
    if (suggestion) suggestion.textContent = `Could not load research run: ${error.message}`;
  }
}

async function suggestResearchCandidate() {
  const suggestion = document.querySelector("#research-suggestion");
  try {
    if (suggestion) suggestion.textContent = "Asking backend for candidate suggestion...";
    const payload = await apiPost("/api/research/suggest-candidate", {});
    lastResearchSuggestion = payload;
    renderResearchSuggestion(payload);
  } catch (error) {
    if (suggestion) suggestion.textContent = `Suggestion failed: ${error.message}`;
  }
}

function renderResearchSuggestion(payload) {
  const suggestion = document.querySelector("#research-suggestion");
  const candidate = payload.candidate;
  if (!suggestion) return;
  suggestion.innerHTML = `
    <strong>${escapeHtml(payload.action || "-")}</strong>
    <span>${escapeHtml(payload.reason || "")}</span>
    ${candidate ? `<button type="button" class="small-action-button" data-promote-suggestion="1">Promote suggested candidate</button>` : ""}
  `;
}

async function promoteResearchCandidate(candidate, suggestionPayload, targetSelector = "#research-suggestion") {
  const suggestion = document.querySelector(targetSelector);
  const ok = window.confirm(`Promote saved ${candidate.strategy} on ${candidate.symbol} ${candidate.timeframe} as the paper candidate?\n\nPaper simulation will stay disabled until validation passes and you explicitly enable it.`);
  if (!ok) return;
  const requestBody = {
    source: candidate.source || "bybit",
    symbol: candidate.symbol,
    timeframe: candidate.timeframe,
    preset: candidate.preset || candidate.strategy,
    strategy: candidate.strategy,
    period: candidate.period,
    params: candidate.params || {},
    minTrades: Number(document.querySelector("#analysis-min-trades")?.value || 20),
    rankingSnapshot: {
      valid: candidate.valid,
      rank: candidate.rank,
      score: candidate.score,
      totalReturnPct: candidate.totalReturnPct,
      winRate: candidate.winRate,
      maxDrawdown: candidate.maxDrawdown,
      profitFactor: candidate.profitFactor,
      trades: candidate.trades,
    },
    optimizationSnapshot: candidate.origin === "optimization" ? {
      researchRunId: candidate.researchRunId,
      score: candidate.score,
      train: candidate.train,
      test: candidate.test,
      full: candidate.full,
      warnings: candidate.warnings,
    } : suggestionPayload?.health ? {
      replacementSuggestedFromHealth: suggestionPayload.health.status,
      researchRunId: candidate.researchRunId,
      score: candidate.score,
      warnings: candidate.warnings,
    } : undefined,
  };
  try {
    const result = await apiPost("/api/candidate/promote", requestBody);
    if (suggestion) suggestion.textContent = `${result.message} Candidate remains disabled.`;
    if (!paperPanel?.hidden) openPaperPanel();
  } catch (error) {
    if (suggestion) suggestion.textContent = `Promotion failed: ${error.message}`;
  }
}

function renderSettingsPage() {
  const settingsContent = document.querySelector("#settings-content");
  if (!settingsContent) return;
  const symbolChips = (id, source) => `
    <div class="symbol-chip-grid">
      ${(source.symbols || []).map((symbol) => `
        <button class="symbol-chip" type="button" data-settings-source="${escapeHtml(id)}" data-settings-symbol="${escapeHtml(symbol)}">${escapeHtml(symbol)}</button>
      `).join("")}
    </div>
  `;
  settingsContent.innerHTML = `
    <section class="settings-panel font-settings">
      <h3>Typography</h3>
      ${fontSettingFields.map((field) => `<label>${escapeHtml(field.label)} <input type="number" data-font-setting="${field.key}" aria-label="${escapeHtml(field.label)} font size" min="${field.min}" max="${field.max}" value="${uiPrefs[field.key] || field.value}"> px</label>`).join("")}
    </section>
    <div class="metric"><span>Default source</span><strong>Bybit</strong></div>
    <div class="metric"><span>Default chart count</span><strong>1</strong></div>
    <div class="metric"><span>Default preset</span><strong>${escapeHtml(config.default_strategy_preset || "-")}</strong></div>
    <div class="metric"><span>Architecture</span><strong>API-render only</strong></div>
    <section class="settings-panel">
      <h3>Available Sources</h3>
      <table class="trade-table">
        <thead><tr><th>Source</th><th>Symbols</th><th>Timeframes</th></tr></thead>
        <tbody>${Object.entries(config.sources || {}).map(([id, source]) => `
          <tr>
            <td>${escapeHtml(source.label || id)}</td>
            <td>${symbolChips(id, source)}</td>
            <td>${escapeHtml((source.timeframes || []).join(", "))}</td>
          </tr>
        `).join("")}</tbody>
      </table>
    </section>
  `;
  settingsContent.querySelectorAll("[data-settings-symbol]").forEach((button) => {
    button.addEventListener("click", () => {
      showPage("charts");
      history.pushState({}, "", "/charts");
      const pane = panes[0];
      if (!pane) return;
      pane.sourceSelect.value = button.dataset.settingsSource || "bybit";
      populateSymbolAndTimeframe(pane, { symbol: button.dataset.settingsSymbol });
      syncChartsToolbarFromPane(pane);
      startPane(pane);
      saveState();
    });
  });
  settingsContent.querySelectorAll("[data-font-setting]").forEach((input) => {
    const update = () => {
      if (!input.value || !input.checkValidity()) return;
      uiPrefs[input.dataset.fontSetting] = Number(input.value); applyFontSettings(); saveUiPrefs();
    };
    input.addEventListener("input", update); input.addEventListener("change", update);
  });
}

function applyFontSettings() {
  document.documentElement.style.setProperty("--ui-font-scale", (Number(uiPrefs.uiFontSize) || 12) / 12);
  document.documentElement.style.setProperty("--detail-font-size", (Number(uiPrefs.detailFontSize) || 9) + "px");
  document.documentElement.style.setProperty("--header-font-size", (Number(uiPrefs.headerFontSize) || 11) + "px");
  document.documentElement.style.setProperty("--watch-font-size", (Number(uiPrefs.watchFontSize) || 12) + "px");
  document.documentElement.style.setProperty("--panel-font-size", (Number(uiPrefs.panelFontSize) || 12) + "px");
  document.documentElement.style.setProperty("--table-font-size", (Number(uiPrefs.tableFontSize) || 11) + "px");
  for (const pane of [...panes, ...(backtestPane ? [backtestPane] : [])]) {
    for (const chart of [pane.chart, ...(pane.indicatorCharts || []).map((item) => item.chart)]) chart?.applyOptions({ layout: { fontSize: Number(uiPrefs.chartFontSize) || 12 } });
  }
}

function formatIsoDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString();
}

function formatBacktestTime(value) {
  if (!value) return "N/A";
  if (typeof value === "number" || /^\d+$/.test(String(value))) {
    return formatDateTime(Number(value));
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleString();
}

function renderDataDiagnostics(pane) {
  if (!pane.dataDiagnosticsEl) return;
  const indicator = pane.indicatorDiagnostics || {};
  const backtest = pane.backtestDiagnostics || {};
  const firstEma200 = indicator.firstNonNullOverlayTime?.["EMA 200"];
  const lastOverlay = backtest.lastOverlayTime || indicator.lastOverlayTime;
  const overlayPoints = backtest.overlayPoints || indicator.overlayPoints || {};
  const indicatorCount = overlayPoints["EMA 200"] || overlayPoints["EMA 50"] || Object.values(overlayPoints)[0] || 0;
  pane.dataDiagnosticsEl.innerHTML = `
    <span class="feed-status-slot"></span>
    <span>Indicators ${indicatorCount || 0}</span>
    <span>First ${formatDateTime(pane.candles[0]?.time)}</span>
    <span>EMA200 ${formatDateTime(firstEma200)}</span>
    <span>Last ${formatDateTime(pane.candles[pane.candles.length - 1]?.time)}</span>
    <span>Overlay last ${formatDateTime(lastOverlay)}</span>
    <span class="chart-disclaimer">Signals are technical-analysis hints, not financial advice.</span>
  `;
  pane.dataDiagnosticsEl.querySelector(".feed-status-slot").replaceWith(pane.status);
}

function formatCompact(value) {
  const number = Number(value || 0);
  return Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 }).format(number);
}

function formatReason(reason) {
  return reason.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatSigned(value) {
  const number = Number(value || 0);
  return `${number > 0 ? "+" : ""}${number.toFixed(2)}`;
}

function formatNumber(value, digits = 2) {
  const number = Number(value || 0);
  return number.toFixed(digits);
}

function equityFromReturn(returnPct, startEquity = 10000) {
  const number = Number(returnPct);
  if (!Number.isFinite(number)) return null;
  return startEquity * (1 + number / 100);
}

function formatEndEquity(returnPct, endEquity) {
  const explicit = Number(endEquity);
  const computed = Number.isFinite(explicit) && explicit > 0 ? explicit : equityFromReturn(returnPct);
  return Number.isFinite(computed) ? `$${formatNumber(computed, 2)}` : "-";
}

function formatDateTime(timestamp) {
  if (!timestamp) return "-";
  const numeric = Number(timestamp);
  const date = Number.isFinite(numeric)
    ? new Date(numeric > 1_000_000_000_000 ? numeric : numeric * 1000)
    : new Date(timestamp);
  if (Number.isNaN(date.getTime())) return escapeHtml(String(timestamp));
  return date.toLocaleString();
}

function formatCompactDateTime(value) {
  if (!value) return "-";
  const numeric = Number(value);
  const date = Number.isFinite(numeric)
    ? new Date(numeric > 1_000_000_000_000 ? numeric : numeric * 1000)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatClockTime(value) {
  if (!value) return "-";
  const date = new Date(Number(value));
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatCompactDate(value) {
  if (!value) return "-";
  const numeric = Number(value);
  const date = Number.isFinite(numeric)
    ? new Date(numeric > 1_000_000_000_000 ? numeric : numeric * 1000)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatReportSourceTime(source) {
  const match = String(source || "").match(/(\d{8})-(\d{6})/);
  if (!match) return "-";
  const date = match[1];
  const time = match[2];
  const iso = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6)}Z`;
  return formatCompactDateTime(iso);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function updateIndicatorButton(pane) {
  const count = selectedIndicators(pane).length;
  const badge = pane.indicatorButton.querySelector(".indicator-count");
  badge.textContent = count;
  badge.hidden = !count;
  pane.indicatorButton.setAttribute("aria-label", count ? `Indicators ${count}` : "Indicators");
}

function connectBybit(pane, requestId) {
  if (pane.disposed || requestId !== pane.requestId) return;
  const symbol = pane.symbolSelect.value;
  const timeframe = bybitInterval(pane.timeframeSelect.value);
  const ws = new WebSocket(BYBIT_WS);
  pane.ws = ws;

  ws.addEventListener("open", () => {
    if (pane.disposed || requestId !== pane.requestId || pane.ws !== ws) { ws.close(); return; }
    ws.send(JSON.stringify({
      op: "subscribe",
      args: [`kline.${timeframe}.${symbol}`],
    }));
    if (requestId === pane.requestId && !pane.historyLoaded) {
      pane.status.textContent = pane.historyError
        ? `Live feed connected; history unavailable: ${pane.historyError}`
        : "Live feed connected; loading history...";
    }
  });

  ws.addEventListener("message", (event) => {
    if (pane.disposed || requestId !== pane.requestId || pane.ws !== ws) return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message || typeof message !== "object") return;
    const row = message.data?.[0];
    if (!row || !message.topic?.startsWith("kline.")) return;
    const candle = {
      time: Math.floor(Number(row.start) / 1000),
      open: Number(row.open),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      volume: Number(row.volume),
    };
    if (!mergeLiveCandle(pane, candle)) return;
    freezeLivePriceScale(pane);
    if (pane.chartStyle && pane.chartStyle !== "candles") updatePresentationSeries(pane, candle);
    else pane.series.update(candle);
    updateTicker(pane, candle.close);
  });

  ws.addEventListener("close", () => {
    if (pane.ws === ws && requestId === pane.requestId) pane.status.textContent = "Bybit websocket closed";
  });

  ws.addEventListener("error", () => {
    if (!pane.disposed && pane.ws === ws && requestId === pane.requestId) pane.status.textContent = "Bybit websocket error";
  });
}

function freezeLivePriceScale(pane) {
  if (pane.autoFitPending) return;
  const scale = pane.chart.priceScale('right'), range = scale.getVisibleRange();
  const view = { range: currentVisibleLogicalRange(pane.chart), requestId: pane.requestId, revision: pane.viewRevision || 0 };
  pane.liveLogicalRange = view;
  if (validPriceRange(range)) {if(scale.options().autoScale)restorePriceRange(scale,range);}
  else scale.applyOptions({autoScale:true});
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (pane.disposed || pane.requestId !== view.requestId || pane.liveLogicalRange !== view || view.revision !== (pane.viewRevision || 0)) return;
    if (view.range) restoreVisibleLogicalRange(pane.chart, view.range);
    pane.liveLogicalRange = null;
  }));
}

function mergeLiveCandle(pane, candle) {
  if (![candle.time, candle.open, candle.high, candle.low, candle.close].every(Number.isFinite)) return false;
  if (!Array.isArray(pane.candles)) pane.candles = [];
  const last = pane.candles[pane.candles.length - 1];
  if (last && candle.time < last.time) return false;
  if (candle.volume === undefined && last?.time === candle.time) candle.volume = last.volume;
  if (!Number.isFinite(candle.volume) || candle.volume < 0) return false;
  if (!last || candle.time > last.time) {pane.candles.push(candle);alignStudyTimelines(pane,candle.time);}
  else if (candle.time === last.time) pane.candles[pane.candles.length - 1] = candle;
  return true;
}

function connectHyperliquid(pane, requestId) {
  if (pane.disposed || requestId !== pane.requestId) return;
  const symbol = pane.symbolSelect.value;
  const timeframe = pane.timeframeSelect.value;
  const ws = new WebSocket(HYPERLIQUID_WS);
  pane.ws = ws;

  ws.addEventListener("open", () => {
    if (pane.disposed || requestId !== pane.requestId || pane.ws !== ws) { ws.close(); return; }
    ws.send(JSON.stringify({
      method: "subscribe",
      subscription: { type: "candle", coin: symbol, interval: timeframe },
    }));
    if (requestId === pane.requestId && !pane.historyLoaded) {
      pane.status.textContent = pane.historyError
        ? `Live feed connected; history unavailable: ${pane.historyError}`
        : "Live feed connected; loading history...";
    }
  });

  ws.addEventListener("message", (event) => {
    if (pane.disposed || requestId !== pane.requestId || pane.ws !== ws) return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message || typeof message !== "object") return;
    if (message.channel !== "candle" || !message.data) return;
    const row = message.data;
    const candle = {
      time: Math.floor(row.t / 1000),
      open: Number(row.o),
      high: Number(row.h),
      low: Number(row.l),
      close: Number(row.c),
      volume: Number(row.v),
    };
    if (!mergeLiveCandle(pane, candle)) return;
    freezeLivePriceScale(pane);
    if (pane.chartStyle && pane.chartStyle !== "candles") updatePresentationSeries(pane, candle);
    else pane.series.update(candle);
    updateTicker(pane, candle.close);
  });

  ws.addEventListener("close", () => {
    if (pane.ws === ws && requestId === pane.requestId) pane.status.textContent = "Hyperliquid websocket closed";
  });

  ws.addEventListener("error", () => {
    if (!pane.disposed && pane.ws === ws && requestId === pane.requestId) pane.status.textContent = "Hyperliquid websocket error";
  });
}

function bybitInterval(timeframe) {
  if (timeframe.endsWith("m")) return timeframe.slice(0, -1);
  if (timeframe.endsWith("h")) return String(Number(timeframe.slice(0, -1)) * 60);
  if (timeframe === "1d") return "D";
  if (timeframe === "1w") return "W";
  return timeframe;
}

function startYfinancePolling(pane) {
  if (pane.disposed) return;
  const requestId = pane.requestId;
  const refresh = async () => {
    if (pane.disposed || requestId !== pane.requestId || pane.sourceSelect.value !== "yfinance") return;
    try {
      const candles = await loadCandles(pane);
      if (pane.disposed || requestId !== pane.requestId) return;
      pane.candleDiagnostics = candles.diagnostics || {};
      pane.candles = candles.candles || [];
      if (!pane.candles.length) {
        pane.status.textContent = "No yfinance candles returned";
        return;
      }
      pane.pollFailures = 0;
      freezeLivePriceScale(pane);
      const priceRange = pane.autoFitPending ? null : pane.chart.priceScale('right').getVisibleRange();
      const logicalRange = currentVisibleLogicalRange(pane.chart);
      alignStudyTimelines(pane);
      if (pane.chartStyle && pane.chartStyle !== "candles") updatePresentationSeries(pane);
      else pane.series.setData(pane.candles);
      if (priceRange) restorePriceRange(pane.chart.priceScale('right'),priceRange);
      if (logicalRange) restoreVisibleLogicalRange(pane.chart, logicalRange);
      updateTicker(pane, pane.candles[pane.candles.length - 1].close);
      await renderIndicators(pane, requestId);
      if (pane.disposed || requestId !== pane.requestId) return;
      await renderSelectedStrategy(pane, requestId);
      if (pane.disposed || requestId !== pane.requestId) return;
      renderDataDiagnostics(pane);
      pane.status.textContent = `yfinance refreshed ${new Date().toLocaleTimeString()}`;
    } catch (error) {
      if (pane.disposed || requestId !== pane.requestId) return;
      pane.status.textContent = error.message;
      pane.pollFailures = (pane.pollFailures || 0) + 1;
      if (pane.pollFailures >= 3) {
        clearInterval(pane.pollTimer);
        pane.pollTimer = null;
        pane.status.textContent = `${error.message}. Automatic refresh paused.`;
      }
    }
  };

  pane.pollFailures = 0;
  pane.pollTimer = setInterval(refresh, 15000);
}

function updateTicker(pane, price) {
  const direction = pane.lastPrice === null ? "neutral" : price >= pane.lastPrice ? "up" : "down";
  pane.lastPrice = price;
  pane.lastQuoteAt = Date.now();
  window.ChartEntryReadiness?.refreshQuote(pane);
  pane.tickerSymbol.textContent = pane.symbolSelect.value;
  pane.tickerPrice.textContent = formatPrice(price);
  pane.ticker.classList.remove("up", "down", "neutral");
  pane.ticker.classList.add(direction);
  const watchSource = sourceForWatchSymbol(pane.symbolSelect.value, panes[0]?.sourceSelect?.value);
  if (pane.sourceSelect.value === watchSource) {
    watchlistQuotes.set(pane.sourceSelect.value+':'+pane.symbolSelect.value, {
      ...(watchlistQuotes.get(pane.sourceSelect.value+':'+pane.symbolSelect.value) || {}),
      ...window.ChartPresentation.refreshPrice(watchlistQuotes.get(pane.sourceSelect.value+':'+pane.symbolSelect.value),price),
      updatedAt: Date.now(),
    });
    renderWatchlist();
  }

  window.clearTimeout(pane.flashTimer);
  pane.flashTimer = window.setTimeout(() => {
    pane.ticker.classList.remove("up", "down");
    pane.ticker.classList.add("neutral");
  }, 450);
}

function formatPrice(price) {
  if (price >= 1000) return price.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (price >= 1) return price.toLocaleString(undefined, { maximumFractionDigits: 4 });
  return price.toLocaleString(undefined, { maximumFractionDigits: 8 });
}

boot().catch((error) => {
  if (grid) {
    grid.innerHTML = `<div class="fatal">${error.message}</div>`;
  } else {
    console.error(error);
  }
});
