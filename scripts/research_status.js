const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {lastRecord} = require('./research_observer_guard');

const ROOT = path.resolve(__dirname, '..');
const BASE = path.join(ROOT, 'reports', 'research-campaigns');
const array = value => Array.isArray(value) ? value : [];

function variantSummary(forward) {
  if (!forward) return {active: null, total: null, unknownActivity: null, minReturnPct: null, maxReturnPct: null};
  const rows = array(forward.rows), returns = rows.map(r => r.returnPct).filter(Number.isFinite);
  return {active: rows.filter(r => Number.isFinite(r.trades) && r.trades > 0).length,
    total: rows.length, unknownActivity: rows.filter(r => !Number.isFinite(r.trades)).length,
    minReturnPct: returns.length ? Math.min(...returns) : null,
    maxReturnPct: returns.length ? Math.max(...returns) : null};
}

function exploratoryCells(summary, screenFailures) {
  const explicit = Array.isArray(screenFailures);
  const saved = array(screenFailures).filter(r => r && typeof r === 'object');
  const key = r => JSON.stringify([r.id ?? null, r.block ?? null, r.stress ?? null]);
  const rows = array(summary).filter(r => r && typeof r === 'object');
  const known = new Set(rows.map(key));
  for (const row of saved) if (!known.has(key(row))) { rows.push(row); known.add(key(row)); }
  return rows.map(r => {
    const metrics = r.metrics || {}, failures = [];
    for (const [key, failed, reason] of [
      ['trades', value => value < 30, 'insufficient_trades'],
      ['net', value => value <= 0, 'nonpositive_net'],
      ['profitFactor', value => value < 1.2, 'low_profit_factor'],
      ['drawdownPct', value => value > 15, 'excessive_drawdown']
    ]) {
      if (explicit) break;
      if (key === 'profitFactor' && metrics.profitFactor === null && metrics.profitFactorUnbounded === true) continue;
      if (!Number.isFinite(metrics[key])) failures.push(`unknown_${key}`);
      else if (failed(metrics[key])) failures.push(reason);
    }
    return {id: r.id ?? null, tactic: r.tactic ?? null, block: r.block ?? null, stress: r.stress ?? null,
      metrics, funnel: r.funnel ?? null, byRegime: r.byRegime ?? null,
      failures: explicit ? saved.filter(cell => key(cell) === key(r)).flatMap(cell => array(cell.failures)) : failures};
  });
}

function timestamp(value) {
  if (value === null || value === undefined) return null;
  const date = new Date(typeof value === 'number' ? value * 1000 : value);
  if (!Number.isFinite(date.getTime())) return null;
  const offset = -date.getTimezoneOffset(), sign = offset >= 0 ? '+' : '-';
  const pad = n => String(n).padStart(2, '0');
  const local = new Date(date.getTime() + offset * 60000).toISOString().slice(0, -1);
  return {utc: date.toISOString(), local: `${local}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`};
}

function buildReport({base = BASE, io = fs, readLedger = lastRecord, now = Date.now()} = {}) {
  const warnings = [];
  function names(dir) {
    try { return io.readdirSync(dir, {withFileTypes: true}).filter(e => !e.isSymbolicLink()); }
    catch (error) { warnings.push(`${path.relative(base, dir) || '.'}: ${error.code || error.message}`); return []; }
  }
  function read(dir, files, name) {
    if (!files.has(name)) return null;
    try {
      const file = path.join(dir, name);
      if (io.statSync(file).size > 16 * 1024 * 1024) throw Error('exceeds 16MB metadata limit');
      const data = JSON.parse(io.readFileSync(file, 'utf8'));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('expected JSON object');
      return data;
    } catch (error) { warnings.push(`${path.basename(dir)}/${name}: unreadable or partial (${error.message})`); return null; }
  }
  function forward(dir, file) {
    let ledger;
    try { ledger = readLedger(path.join(dir, file)); }
    catch (error) { warnings.push(`${path.basename(dir)}/${file}: unreadable or partial (${error.message})`); }
    if (!ledger) return null;
    if (ledger.paperOnly === false || ledger.symbol && ledger.symbol !== 'BTCUSDT') {
      warnings.push(`${path.basename(dir)}/${file}: excluded incompatible scope`); return null;
    }
    return {from: timestamp(ledger.from), to: timestamp(ledger.to), rows: array(ledger.rows).filter(r => r && (!r.symbol || r.symbol === 'BTCUSDT')).map(r => ({
      id: r.id, tactic: r.tactic ?? null,
      ...Object.fromEntries(['trades', 'net', 'returnPct', 'profitFactor', 'drawdownPct'].map(k => [k, r.metrics?.[k] ?? null])),
      funnel: r.funnel ?? null,
      blockers: Object.fromEntries(Object.entries(r.metrics?.blockers || {}).filter(([, count]) => count > 0))
    }))};
  }
  const observers = [], experiments = [];
  const entries = names(base).filter(e => e.isDirectory() && /^btc(?:-|15m-)/i.test(e.name));
  const main = 'btc15m-entry-location-v3';
  if (!entries.some(e => e.name === main)) warnings.push(`${main}: main entry experiment directory missing; status unknown`);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const dir = path.join(base, entry.name), files = new Set(names(dir).filter(e => e.isFile()).map(e => e.name));
    const observer = files.has('research-observer.json') || files.has('research-observer-ledger.jsonl') || files.has('watch-status.json');
    const kind = /diagnostic/i.test(entry.name) ? 'diagnostic' : (/entry|opportunity/i.test(entry.name) || /^btc-spot-flow-(edge|followup)-v1$/.test(entry.name) || ['btc-prospective-flow-v1', 'btc-cost-structure-flow-lab-v1', 'btc-risk-relative-room-v1'].includes(entry.name)) ? 'entry experiment (new research)' : null;
    if (!observer && !kind) continue;
    const state = read(dir, files, 'research-observer.json');
    const watch = read(dir, files, observer ? 'watch-status.json' : 'status.json');
    const development = observer ? read(dir, files, 'development.json') : null;
    const plan = kind ? read(dir, files, 'plan.json') : null;
    if ([state, watch, development, plan].some(x => x && (x.symbol && x.symbol !== 'BTCUSDT' || x.policy?.symbol && x.policy.symbol !== 'BTCUSDT' || x.paperOnly === false))) {
      warnings.push(`${entry.name}: excluded incompatible symbol/paper scope`); continue;
    }
    const item = {name: entry.name, kind: observer ? 'monitoring (frozen hypotheses)' : kind,
      status: watch?.phase || (watch?.ok === true ? 'last watcher update OK' : watch?.ok === false ? 'error' : 'unknown'),
      at: timestamp(watch?.at), error: watch?.error || null};
    if (observer) {
      item.start = timestamp(state?.start);
      item.development = {status: development?.status || 'unknown', gateFailures: development?.gate?.failures ?? null};
      let ledger = null;
      try { ledger = readLedger(path.join(dir, 'research-observer-ledger.jsonl')); }
      catch (error) { warnings.push(`${entry.name}/research-observer-ledger.jsonl: unreadable or partial (${error.message})`); }
      item.forward = ledger ? {from: timestamp(ledger.from), to: timestamp(ledger.to), rows: array(ledger.rows).filter(r => r && (!r.symbol || r.symbol === 'BTCUSDT')).map(r => ({
        id: r.id, ...Object.fromEntries(['trades', 'returnPct', 'profitFactor', 'drawdownPct'].map(k => [k, r.metrics?.[k] ?? null])),
        blockers: Object.fromEntries(Object.entries(r.metrics?.blockers || {}).filter(([, count]) => count > 0))
      }))} : null;
      const started = [...files].map(f => /^observer-(\d+)\.started\.json$/.exec(f)).filter(Boolean).map(m => Number(m[1]));
      if (started.some(t => !ledger || !Number.isFinite(ledger.to) || t > ledger.to)) warnings.push(`${entry.name}: started interval lacks matching completed ledger; audit required (may be in progress)`);
      if (!item.forward) warnings.push(`${entry.name}: forward ledger unavailable; metrics unknown`);
      item.ledgerAgeHours = ledger?.to ? Math.round((now / 1000 - ledger.to) / 36) / 100 : null;
      const disposition = read(dir, files, 'observer-disposition.json');
      if (disposition) {
        const digest = file => { try { return crypto.createHash('sha256').update(io.readFileSync(path.join(dir, file))).digest('hex'); } catch { return null; } };
        if (disposition.symbol === 'BTCUSDT' && disposition.paperOnly === true && disposition.decision === 'retired_failed_development' && development?.status === 'REJECTED' && development?.gate?.pass === false &&
            /^[a-f0-9]{64}$/.test(disposition.developmentFileSha256 || '') && /^[a-f0-9]{64}$/.test(disposition.observerFileSha256 || '') &&
            disposition.developmentFileSha256 === digest('development.json') && disposition.observerFileSha256 === digest('research-observer.json')) {
          item.kind = 'retired observer (results preserved)';
          item.status = 'retired after failed development';
          item.previousWatchError = item.error;
          item.error = null;
          item.restartAllowed = false;
          item.disposition = disposition.reason;
        } else warnings.push(`${entry.name}: observer disposition does not match saved evidence; audit required`);
      }
      observers.push(item);
    } else {
      const summary = read(dir, files, 'summary.json');
      const report = read(dir, files, 'development-report.json') || read(dir, files, 'report.json') || read(dir, files, 'progress.json');
      if ([summary, report].some(x => x && (x.symbol && x.symbol !== 'BTCUSDT' || x.paperOnly === false))) {
        warnings.push(`${entry.name}: excluded incompatible result scope`); continue;
      }
      item.resultAt = timestamp(summary?.at || report?.finishedAt || report?.at);
      item.failures = watch?.failures ?? report?.failures ?? null;
      item.jobs = watch?.jobs ?? (Array.isArray(report?.jobs) ? report.jobs.length : null);
      item.progress = {done: watch?.done ?? null, total: watch?.total ?? (Array.isArray(plan?.jobs) ? plan.jobs.length : null), job: watch?.job ?? null};
      item.qualified = summary?.qualified ?? null;
      if (entry.name === 'btc-prospective-flow-v1') {
        item.kind = 'frozen prospective flow protocol';
        item.status = now < plan?.developmentStart ? 'waiting for prospective start' : now < plan?.developmentEnd ? 'development collection' : now < plan?.validationEnd ? 'validation locked' : 'validation assessment due';
        item.windows = Object.fromEntries(['developmentStart', 'developmentEnd', 'validationStart', 'validationEnd'].map(k => [k, Number.isFinite(plan?.[k]) ? new Date(plan[k]).toISOString() : null]));
        item.progress = { done: null, total: plan?.familySize ?? 6, job: 'fixed hypotheses; no optimization or live orders' };
        item.qualified = [];
        item.design = plan?.features ?? 'Frozen prospective spot-flow comparison';
        item.costViews = plan?.costs ?? null;
        item.exploratoryScreen = { evidence: 'PROSPECTIVE_PROTOCOL_NOT_YET_QUALIFIED', screened: 0, cells: [], note: 'Gross and Bybit-reference net disclosed together. Validation stays locked until its end; account fees and executable fills remain unverified.' };
      }
      if (entry.name === 'btc-spot-flow-followup-v1') {
        item.kind = 'bounded recorded-flow followup';
        item.qualified = [];
        item.review = watch?.review ?? null;
        item.progress = {done:watch?.checkpointCount ?? 0,total:plan?.maximumCheckpoints ?? null,job:'data checkpoints, not optimization trials'};
        item.design = 'Existing frozen spot-flow rules; one checkpoint per new UTC day after >=720 additional accepted publication minutes. No automatic deadline extension or tactic launch.';
        item.historicalStatus = watch?.readiness?.reason ?? watch?.review ?? 'unknown';
        const readiness=watch?.readiness;
        item.exploratoryScreen = {
          evidence:'MONITORING_ONLY',screened:0,failureSource:'readiness only, not strategy validation',
          note:`Eligible days=${watch?.currentEligibleDays ?? 'unknown'}/14; new accepted minutes=${readiness?.newPublishedMinutes ?? 'unknown'}; collection end=${readiness?.collectionEnd ?? watch?.collectionEnd ?? 'unknown'}; fees confirmed=${watch?.fees?.confirmed ?? 'unknown'}.`,
          cells:readiness?[{id:'data-readiness',block:'recorded-flow',stress:'unchanged-rules',metrics:{eligibleDays:readiness.eligibleDays},funnel:null,byRegime:null,
            failures:[...(readiness.eligibleDays<14?['insufficient_publication_proven_days']:[]),...(watch?.fees?.confirmed===false?['account_fee_review_required']:[])]}]:[]
        };
      }
      if (entry.name === 'btc-spot-flow-edge-v1') {
        item.kind = item.status === 'complete' ? 'completed recorded-flow audit' : 'recorded-flow audit';
        item.qualified = [];
        item.failures = null;
        item.review = report?.review ?? null;
        item.progress = {done:Array.isArray(report?.results)?report.results.length:null,total:4,job:null};
        item.design = 'Snapshot of recorded BTC spot flow with original-decision publication proofs; spot/perpetual and global/EU cost scenarios kept separate.';
        item.historicalStatus = report?.strategyExperimentStarted === false ? 'No tactic experiment started' : 'unknown';
        item.exploratoryScreen = {
          evidence: report?.validation ?? 'EXPLORATORY_RECORDED_FLOW_ONLY',screened:0,failureSource:'saved publication/sample/incremental-flow gates',
          note:`Publication-proven episode days=${report?.data?.eligibleDays ?? 'unknown'}; account fees unconfirmed; no final holdout.`,
          cells:array(report?.results).map(r=>({id:`15m-price-flow-${r.horizonMinutes}`,block:r.part,stress:'global-spot-reference',metrics:r.pricePlusFlow,funnel:null,byRegime:null,
            failures:array(report?.failures).filter(f=>!f.includes(':')||f.startsWith(`${r.horizonMinutes}-${r.part}:`))}))
        };
      }
      if (entry.name === 'btc-opportunity-panels-v1') {
        item.kind = item.status === 'complete' ? 'completed historical opportunity study' : 'historical opportunity study';
        item.qualified = report?.eligible ?? null;
        item.review = report?.review ?? null;
        item.design = 'Four six-month discovery panels; three later historical confirmation panels only for a discovery qualifier. No new live strategy trial.';
        item.historicalStatus = report?.exitComparison ?? 'unknown';
        item.exploratoryScreen = {
          evidence: report?.validation ?? 'REUSED_DEVELOPMENT_ONLY',
          note: `Selected=${array(report?.selected).length}; exits=${report?.exitComparison ?? 'unknown'}; fresh validation=${report?.freshValidationStarted ?? 'unknown'}.`,
          screened: Array.isArray(report?.eligible) ? report.eligible.length : null,
          failureSource: 'saved panel discovery gates',
          cells: array(report?.gates).map(g => ({id:g.id,block:'four-discovery-panels',stress:'normal-and-double-cost',metrics:{episodes:g.episodes,positivePanels:g.positivePanels},funnel:null,byRegime:null,failures:array(g.failures)}))
        };
      }
      if (entry.name === 'btc-entry-quality-v1') {
        item.kind = item.status === 'complete' ? 'completed historical entry audit' : 'historical entry audit';
        item.qualified = report?.eligible ?? null;
        item.review = report?.review ?? null;
        item.design = 'Historical engine oracle, fixed-horizon returns/excursions and exact week/regime-matched benchmarks; no new live strategy trial.';
        item.historicalStatus = report?.exitComparison ?? 'unknown';
        item.exploratoryScreen = {
          evidence: report?.validation ?? 'REUSED_DEVELOPMENT_ONLY',
          note: `Primary four-bar entry gate; exits=${report?.exitComparison ?? 'unknown'}; fresh assessment started=${report?.freshAssessmentStarted ?? 'unknown'}. Engine audit=${report?.engineAudit?.ok ?? 'unknown'}.`,
          screened: Array.isArray(report?.eligible) ? report.eligible.length : null,
          failureSource: 'saved historical entry-quality gate',
          cells: array(report?.results).map(r => ({id:r.id,tactic:r.tactic,block:r.block,stress:`horizon-${r.horizonBars}`,metrics:r.signal,funnel:null,byRegime:null,failures:array(r.screenFailures)}))
        };
      }
      if (entry.name === 'btc-entry-comparison-v4') {
        item.kind = item.status === 'complete' ? 'completed exploratory experiment' : 'entry experiment (fixed hypotheses)';
        item.qualified = report?.qualified ?? null;
        item.review = report?.review ?? watch?.review ?? null;
        item.design = plan?.protocol ?? 'Fixed paired entry comparison across intended 15m/1h/4h timeframes; reused development only.';
        item.exploratoryScreen = {
          evidence: report?.validation ?? 'REUSED_DEVELOPMENT_ONLY',
          note: 'Transfer diagnostics are not independent validation; sample thresholds differ by timeframe.',
          screened: Array.isArray(report?.qualified) ? report.qualified.length : null,
          failureSource: 'saved per-cell screenFailures',
          cells: exploratoryCells(report?.summary, array(report?.summary).map(r => ({id:r.id,block:r.block,stress:r.stress,failures:r.screenFailures})))
        };
      }
      if (entry.name === main || files.has('forward-ledger.jsonl')) {
        item.kind = 'entry experiment (unvalidated observation; not optimizing)';
        item.forward = forward(dir, 'forward-ledger.jsonl');
        item.design = 'Frozen four configurations: paired controls and intended 15m BreakoutRetestV3/PullbackContinuationV3; reused 180 development days (120/60). Forward start frozen before history; only if at least one new hypothesis clears the predeclared reused-development screen, observe 14 days then review only (UNVALIDATED). Otherwise complete without forward observation. No formal validation, holdout or promotion.';
        item.historicalStatus = report?.status ?? (report ? 'saved reused-development results' : 'unknown');
        item.historicalGate = report?.gate ?? null;
        item.exploratoryScreen = {
          evidence: report?.validation ?? 'REUSED_DEVELOPMENT_ONLY',
          note: 'Exploratory screens on reused development; not independent validation.',
          screened: Array.isArray(report?.screenedHypotheses) ? report.screenedHypotheses.length : null,
          failureSource: Array.isArray(report?.screenFailures) ? 'saved screenFailures' : 'inferred from metrics',
          cells: exploratoryCells(report?.summary, report?.screenFailures)
        };
        item.forwardSkipped = watch?.forwardSkipped === true;
        item.review = watch?.review ?? null;
        const screenRejected = item.status === 'complete' && item.forwardSkipped &&
          item.review === 'NO_QUALIFYING_EXPLORATORY_HYPOTHESES' && item.exploratoryScreen.screened === 0;
        if (screenRejected) {
          item.kind = 'completed exploratory experiment';
          if (Array.isArray(report?.summary)) {
            item.progress = {done: report.summary.length, total: report.summary.length, job: null};
          }
        }
        item.forwardStatus = screenRejected && !item.forward ? 'not started because screen failed' :
          item.forward ? 'unvalidated observation snapshot' : 'unknown';
        if (!item.forward && !screenRejected) warnings.push(`${entry.name}: forward ledger unavailable; unvalidated observation metrics unknown`);
      }
      item.gateFailures = array((summary || report)?.results).filter(r => r && typeof r === 'object').flatMap(r => {
        const failures = array(r.gate?.failures).slice();
        for (const [block, metrics] of Object.entries(r.blocks || {})) {
          if (!metrics || typeof metrics !== 'object') continue;
          if (metrics.adequateSample === false) failures.push(`${block}: insufficient_trades`);
          if (typeof metrics.net === 'number' && metrics.net <= 0) failures.push(`${block}: nonpositive_net`);
        }
        return failures.length ? [{id: r.id, failures}] : [];
      });
      if (entry.name === 'btc-prospective-diagnostics-v1') {
        const latest = [...files].filter(n => /^development-(?:\d{4}-\d{2}-\d{2}|final)\.json$/.test(n)).sort().at(-1);
        const diagnostic = latest ? read(dir, files, latest) : null;
        const receipt = latest ? read(dir, files, latest + '.receipt.json') : null;
        const valid = diagnostic && diagnostic.symbol === 'BTCUSDT' && diagnostic.paperOnly === true && diagnostic.diagnosticOnly === true && diagnostic.reservedHoldoutConsumed === false &&
          crypto.createHash('sha256').update(JSON.stringify(diagnostic)).digest('hex') === receipt?.hash;
        item.kind = 'development coverage and entry diagnostics';
        item.status = valid ? 'saved development diagnostic' : 'diagnostic unavailable';
        item.qualified = [];
        if (valid) {
          item.resultAt = timestamp(diagnostic.at);
          item.snapshotAsOf = new Date(diagnostic.asOfMs).toISOString();
          item.coverage = diagnostic.coverage;
          item.progress = { done: array(diagnostic.funnels).length, total: 3, job: 'diagnostic timeframes, not optimization trials' };
          item.exploratoryScreen = { evidence: 'DIAGNOSTIC_ONLY_NOT_STRATEGY_VALIDATION', screened: 0,
            note: 'Saved snapshot, not live coverage. Missing decisions included; publication-proven hours are not calendar days. Gross/net are proxy returns, not fills.',
            cells: array(diagnostic.funnels).flatMap(f => array(f.rules).map(r => ({ id: f.timeframe + '-' + r.rule, block: 'development snapshot', stress: 'spot 0.1% fees/side plus 2bps slippage/side',
              metrics: r.flowFiltered, funnel: r.evaluableOutcomeEvidence, byRegime: null, failures: [] }))) };
        } else if (latest) warnings.push(`${entry.name}: diagnostic receipt/scope mismatch; audit required`);
      }
      if (entry.name === 'btc-cost-structure-flow-lab-v1') {
        item.kind = 'sequential exploratory cost/structure/flow lab';
        item.qualified = [];
        const receipt = read(dir, files, 'report.json.receipt.json');
        const digest = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
        const stages = array(report?.sequence).map(name => read(dir, files, name + '.json'));
        const planReceipt = read(dir, files, 'plan.receipt.json');
        const valid = plan && digest(plan) === planReceipt?.hash && report?.paperOnly === true && report.reservedHoldoutConsumed === false && digest(report) === receipt?.hash && report.planHash === digest(plan) &&
          Array.isArray(report.sequence) && report.sequence.length === 3 && Array.isArray(report.stageHashes) && report.stageHashes.length === 3 &&
          digest(stages.map(digest)) === digest(report.stageHashes) && stages.every((stage, i) => stage?.paperOnly === true && stage.reservedHoldoutConsumed === false && stage.planHash === digest(plan) && digest(stage) === read(dir, files, report.sequence[i] + '.json.receipt.json')?.hash);
        if (report && !valid) item.status = 'stage integrity review required';
        item.review = valid ? report.recommendations?.decision : 'STAGE_INTEGRITY_REVIEW_REQUIRED';
        item.progress = { done: valid ? stages.length : null, total: 3, job: 'completed diagnostic stages, not deployed tactics' };
        item.exploratoryScreen = { evidence: 'REUSED_DEVELOPMENT_NOT_INDEPENDENT_VALIDATION', screened: 0,
          note: 'Gross, assumed spot fees and modeled execution costs disclosed together. Historical and recorded-flow screens are not live or validated strategies.',
          cells: valid ? stages.flatMap(stage => array(stage.models).flatMap(model => model.filtered ? [{ id: model.name, block: 'four reused historical panels', stress: 'spot reference and doubled costs', metrics: model.filtered, funnel: null, byRegime: null, failures: array(model.failures) }] : array(model.parts).map(part => ({ id: model.name, block: part.part, stress: 'spot reference and doubled costs', metrics: part.filtered, funnel: null, byRegime: null, failures: array(part.failures) })))) : [] };
        if (report && !valid) warnings.push(`${entry.name}: sequential stage receipt mismatch; audit required`);
      }
      if (entry.name === 'btc-risk-relative-room-v1') {
        const digest = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
        const valid = plan?.symbol === 'BTCUSDT' && plan.paperOnly === true && digest(plan) === read(dir, files, 'plan.receipt.json')?.hash &&
          report?.symbol === 'BTCUSDT' && report.paperOnly === true && report.reservedHoldoutConsumed === false &&
          report.planHash === digest(plan) && digest(report) === read(dir, files, 'report.json.receipt.json')?.hash;
        item.kind = 'historical risk-relative room screen';
        item.status = valid ? 'complete' : report ? 'integrity review required' : 'incomplete; inspect attempt marker';
        item.at = timestamp(report?.at || plan?.at);
        item.qualified = [];
        item.progress = { done: valid ? array(report.models).length : null, total: 3, job: 'exploratory comparisons, not deployed tactics' };
        item.review = valid ? array(report.models).some(m => m.eligibleForFreshProtocolReview) ? 'FRESH_PROTOCOL_REVIEW_ONLY' : 'NO_QUALIFYING_SCREEN' : 'INTEGRITY_OR_COMPLETION_REVIEW';
        item.exploratoryScreen = { evidence: 'REUSED_DEVELOPMENT_NOT_INDEPENDENT_VALIDATION', screened: 0,
          note: 'Mean spot episode returns: gross, assumed Bybit fees and modeled costs. No executed stops, independent validation or promotion.',
          cells: valid ? array(report.models).map(m => ({ id: m.name, block: 'four reused historical panels', stress: 'spot reference and doubled costs', metrics: m.selected, funnel: null, byRegime: null, failures: array(m.failures) })) : [] };
        if (report && !valid) warnings.push(`${entry.name}: report/plan receipt or scope mismatch; audit required`);
      }
      experiments.push(item);
    }
  }
  for (const item of [...observers, ...experiments]) item.variants = variantSummary(item.forward);
  return {symbol: 'BTCUSDT', paperOnly: true, generatedAt: timestamp(now / 1000), observers, experiments, warnings,
    note: 'Read-only saved snapshots; worker liveness and candle/execution coverage are not verified. Forward metrics are cumulative per candidate, not summed. Monitoring is not a new search. No search or reserved stage is launched; no promotion is implied.'};
}

function formatReport(report, {details = false} = {}) {
  const time = t => t ? (details ? `${t.local} [${t.utc}]` : t.local) : 'unknown';
  const number = n => Number.isFinite(n) ? String(Math.round(n * 10000) / 10000) : '?';
  const lines = [`BTCUSDT paper-only research | ${time(report.generatedAt)}`];
  for (const item of [...report.observers, ...report.experiments]) {
    lines.push(`${item.name} | ${item.kind} | ${item.status} | updated ${time(item.at)}`);
    if (!details) {
      const v = item.variants || variantSummary(item.forward);
      const failures = [...new Set([
        ...array(item.development?.gateFailures), ...array(item.historicalGate?.failures),
        ...array(item.gateFailures).flatMap(g => array(g.failures)),
        ...array(item.exploratoryScreen?.cells).flatMap(c => c.failures)
      ])];
      const gatesKnown = item.development?.gateFailures != null || item.historicalGate?.failures != null ||
        item.exploratoryScreen?.cells.length > 0 || item.gateFailures?.length > 0;
      const fields = [`active variants=${v.active ?? '?'}/${v.total ?? '?'}${v.unknownActivity ? ` (${v.unknownActivity} unknown)` : ''}`,
        `per-variant return% min/max=${number(v.minReturnPct)}/${number(v.maxReturnPct)}`,
        `gate failures=${failures.length ? failures.join(',') : gatesKnown ? 'none recorded' : 'unknown'}`];
      if (item.development) fields.push(`development=${item.development.status}`);
      if (item.forward) fields.push(`forward to=${time(item.forward.to)}`);
      if (item.forwardStatus) fields.push(`forward=${item.forwardStatus}`);
      if (item.review) fields.push(`review=${item.review}`);
      if (item.progress) fields.push(`progress=${item.progress.done ?? '?'}/${item.progress.total ?? '?'}`);
      if (item.exploratoryScreen) fields.push(`${item.exploratoryScreen.evidence} (not independent validation)`, `screened=${item.exploratoryScreen.screened ?? '?'}`);
      else if ('qualified' in item) fields.push(`screened=${item.qualified ?? '?'}`);
      if (item.failures != null) fields.push(`job failures=${JSON.stringify(item.failures)}`);
      if (item.error) fields.push(`error=${item.error}`);
      lines.push(`  ${fields.join(' | ')}`);
      continue;
    }
    if (item.error) lines.push(`  error: ${item.error}`);
    if (item.development) lines.push(`  development ${item.development.status}; gate failures: ${JSON.stringify(item.development.gateFailures)}`);
    if (item.design) lines.push(`  ${item.design} Historical status: ${item.historicalStatus}; gate=${JSON.stringify(item.historicalGate)}`);
    if (item.forwardStatus === 'not started because screen failed') {
      lines.push(`  forward: ${item.forwardStatus}; review=${item.review}`);
    } else if ('forward' in item) {
      lines.push(`  forward ${time(item.forward?.from)} -> ${time(item.forward?.to)}; ledger age hours=${item.ledgerAgeHours ?? 'unknown'}`);
      for (const row of item.forward?.rows || []) lines.push(`  ${row.id}${row.tactic ? ' (' + row.tactic + ')' : ''}: trades=${row.trades ?? '?'} net=${row.net ?? '?'} return%=${row.returnPct ?? '?'} PF=${row.profitFactor ?? '?'} DD%=${row.drawdownPct ?? '?'} blockers=${JSON.stringify(row.blockers)}${row.funnel ? ' funnel=' + JSON.stringify(row.funnel) : ''}`);
    }
    if (!item.development) {
      lines.push(`  result ${time(item.resultAt)}; jobs=${item.jobs}; progress=${JSON.stringify(item.progress)}; qualified=${item.qualified ?? 'unknown'}; failures=${JSON.stringify(item.failures)}`);
      for (const gate of item.gateFailures) lines.push(`  ${gate.id}: ${gate.failures.join(', ')}`);
      if (item.exploratoryScreen) {
        lines.push(`  ${item.exploratoryScreen.evidence}: screened=${item.exploratoryScreen.screened ?? 'unknown'}; ${item.exploratoryScreen.note}`);
        for (const cell of item.exploratoryScreen.cells) lines.push(`  exploratory cell ${cell.id} (${cell.tactic ?? '?'}) block=${JSON.stringify(cell.block)} stress=${JSON.stringify(cell.stress)}: ${cell.failures.length ? cell.failures.join(', ') : 'screen passed'} metrics=${JSON.stringify(cell.metrics)} funnel=${JSON.stringify(cell.funnel)} byRegime=${JSON.stringify(cell.byRegime)}`);
      }
    }
  }
  if (!report.observers.length) lines.push('Monitoring: no observer snapshots found.');
  if (!report.experiments.length) lines.push('Diagnostics / entry experiments: no snapshots found.');
  lines.push(...report.warnings.map(w => `WARNING ${w}`), report.note);
  return lines.join('\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.some(arg => !['--json', '--details', '--help'].includes(arg))) {
    console.error('Usage: node scripts/research_status.js [--json] [--details] [--help]'); process.exitCode = 1;
  } else if (args.includes('--help')) console.log('Usage: node scripts/research_status.js [--json] [--details]\nCompact read-only BTCUSDT paper snapshots; --details includes rows and funnels. Active means trades > 0 in the latest cumulative forward snapshot. Returns span variants, never summed trades. Local ISO timestamps include UTC offsets.\nV3: only new hypotheses clearing the predeclared reused-development screen may enter 14-day UNVALIDATED observation, then review only. A complete status with forwardSkipped=true, review=NO_QUALIFYING_EXPLORATORY_HYPOTHESES and zero screened hypotheses means forward was not started because the screen failed; a missing ledger is expected. No formal validation, holdout or promotion.');
  else { const report = buildReport(); console.log(args.includes('--json') ? JSON.stringify(report, null, 2) : formatReport(report, {details: args.includes('--details')})); }
}
module.exports = {buildReport, formatReport, timestamp, variantSummary, exploratoryCells};
