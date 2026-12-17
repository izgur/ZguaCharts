const indicators = require('../indicators');
const names = ['Btc15mTrendPullbackV1','Btc15mSqueezeExpansionV1','Btc15mLiquiditySweepV1',
  'Btc15mDivergenceReversalV1','Btc15mRegimeAdaptiveV1'];
const isStrategy = name => names.includes(name);

function patterns(bar, previous) {
  const range=Math.max(bar.high-bar.low,1e-12),body=Math.abs(bar.close-bar.open);
  const lower=Math.min(bar.open,bar.close)-bar.low,upper=bar.high-Math.max(bar.open,bar.close);
  return {bodyFraction:body/range,closeLocation:(bar.close-bar.low)/range,
    bullishEngulfing:!!previous&&bar.close>bar.open&&previous.close<previous.open&&bar.open<=previous.close&&bar.close>=previous.open,
    bearishEngulfing:!!previous&&bar.close<bar.open&&previous.close>previous.open&&bar.open>=previous.close&&bar.close<=previous.open,
    hammer:lower>=2*Math.max(body,range*0.08)&&upper<=range*0.25&&(bar.close-bar.low)/range>=0.65,
    shootingStar:upper>=2*Math.max(body,range*0.08)&&lower<=range*0.25&&(bar.close-bar.low)/range<=0.35,
    doji:body/range<=0.1,inside:!!previous&&bar.high<previous.high&&bar.low>previous.low,
    outside:!!previous&&bar.high>previous.high&&bar.low<previous.low};
}

function enrich(frame) {
  let pv=0,v=0,pv2=0,day=null,activeHour=null,closedHour=null,hourEma50=null,hourEma100=null;
  const lows=[],highs=[];
  let lastBull=null,lastHidden=null,lastBear=null;
  const output=[];
  frame.forEach((bar,i)=> {
    const d=Math.floor(bar.time/86400),hour=Math.floor(bar.time/3600)*3600;
    if(d!==day){pv=0;v=0;pv2=0;day=d;}
    const typical=(bar.high+bar.low+bar.close)/3;
    pv+=typical*bar.volume;pv2+=typical*typical*bar.volume;v+=bar.volume;
    if(activeHour&&activeHour.time!==hour) {
      // Only a complete hour may become context; no unfinished-hour close leaks.
      if(activeHour.count===4) {
        closedHour=activeHour;
        hourEma50=hourEma50===null?closedHour.close:hourEma50+2/51*(closedHour.close-hourEma50);
        hourEma100=hourEma100===null?closedHour.close:hourEma100+2/101*(closedHour.close-hourEma100);
      }
      activeHour=null;
    }
    if(!activeHour)activeHour={time:hour,count:0,close:bar.close};
    activeHour.count++;activeHour.close=bar.close;
    const p=patterns(bar,frame[i-1]),previous=frame.slice(Math.max(0,i-20),i);
    const priorLow=previous.length===20?Math.min(...previous.map(b=>b.low)):null;
    const priorHigh=previous.length===20?Math.max(...previous.map(b=>b.high)):null;
    const erRows=frame.slice(Math.max(0,i-20),i+1);
    const noise=erRows.reduce((s,b,k)=>s+(k?Math.abs(b.close-erRows[k-1].close):0),0);
    const efficiency=erRows.length===21&&noise?Math.abs(bar.close-erRows[0].close)/noise:0;
    const pivot=i-3;
    if(pivot>=3) {
      const candidate=frame[pivot],neighbors=frame.slice(pivot-3,pivot+4);
      if(neighbors.every((b,k)=>k===3||candidate.low<b.low)) {
        const prior=lows.at(-1);
        if(prior&&pivot-prior.index>=5&&pivot-prior.index<=80) {
          const a=frame[prior.index],studies=['rsi14','macdHistogram','cmf20','stochRsiK'];
          const regular=studies.filter(key=>Number.isFinite(a[key])&&Number.isFinite(candidate[key])&&candidate[key]>a[key]);
          const hidden=studies.filter(key=>Number.isFinite(a[key])&&Number.isFinite(candidate[key])&&candidate[key]<a[key]);
          if(candidate.low<a.low&&regular.length>=2)lastBull={observed:i,pivot,previous:prior.index,studies:regular};
          if(candidate.low>a.low&&hidden.length>=2)lastHidden={observed:i,pivot,previous:prior.index,studies:hidden};
        }
        lows.push({index:pivot});
      }
      if(neighbors.every((b,k)=>k===3||candidate.high>b.high)) {
        const prior=highs.at(-1);
        if(prior&&pivot-prior.index>=5&&pivot-prior.index<=80) {
          const a=frame[prior.index],studies=['rsi14','macdHistogram','cmf20','stochRsiK'].filter(key=>Number.isFinite(a[key])&&Number.isFinite(candidate[key])&&candidate[key]<a[key]);
          if(candidate.high>a.high&&studies.length>=2)lastBear={observed:i,pivot,previous:prior.index,studies};
        }
        highs.push({index:pivot});
      }
    }
    output.push({...bar,priceAction:p,priorLow20:priorLow,priorHigh20:priorHigh,efficiency20:efficiency,
      sessionVwap:v?pv/v:null,sessionVwapStd:v?Math.sqrt(Math.max(0,pv2/v-(pv/v)**2)):null,
      hourClose:closedHour?.close??null,hourClosedAt:closedHour?closedHour.time+3600:null,hourEma50,hourEma100,
      regularBullDivergence:lastBull&&i-lastBull.observed<=5?lastBull:null,
      hiddenBullDivergence:lastHidden&&i-lastHidden.observed<=5?lastHidden:null,
      regularBearDivergence:lastBear&&i-lastBear.observed<=3?lastBear:null});
  });
  return output;
}

function defaults() {
  return {riskPct:0.0025,maxPositionPct:100,maxNotional:10000,regimeMode:'noRegime',shortMode:false,reversionDirection:'long',
    volumeFilter:false,atrMultiplier:2.2,initialStopAtrMultiplier:2.2,takeProfitAtr:5.5,
    trailingActivationR:1.5,trailingAtrMultiplier:2.8,breakEvenAtR:1.5,fillModel:'next-open',
    minHoldBars:2,maxHoldBars:48,donchianExit:20,setupProfile:'balanced',disableFeature:'none',minRewardCostMultiple:2};
}

function setup(frame,i,params,family) {
  const b=frame[i],a=frame[i-1],c=b.priceAction;
  const off=key=>params.disableFeature===key,strict=params.setupProfile==='selective';
  const bullish=b.hourClose>b.hourEma50&&b.hourEma50>b.hourEma100;
  const bear=b.hourClose<b.hourEma100&&b.hourEma50<b.hourEma100;
  const candle=off('candles')||c.bullishEngulfing||c.hammer||(b.close>b.open&&c.bodyFraction>=0.5&&c.closeLocation>=0.7);
  const flow=off('volume')||(b.cmf20>=-0.03&&b.obv>=b.obvMa20&&b.volume>=b.volumeMa20*(strict?1.1:0.8));
  if(family==='trend')return (off('context')||bullish)&&b.ema20>b.ema50&&b.close>b.ema50&&
    (a.low<=a.ema20||b.low<=b.ema20)&&b.close>b.ema20&&b.rsi14>=45&&b.rsi14<70&&b.adx14>=(strict?22:16)&&
    b.efficiency20>=0.15&&candle&&flow;
  if(family==='squeeze')return (off('context')||!bear)&&frame.slice(Math.max(0,i-8),i).some(x=>x.squeezeOn)&&
    b.close>b.priorHigh20&&b.close>b.bbUpper&&b.close>b.ema50&&(off('candles')||(c.bodyFraction>=(strict?0.65:0.5)&&c.closeLocation>=0.75))&&
    (off('volume')||b.volume>=b.volumeMa20*(strict?1.5:1.2))&&b.adx14>a.adx14&&b.macdHistogram>0;
  if(family==='sweep')return (off('context')||!bear)&&b.priorLow20!==null&&b.low<b.priorLow20&&b.close>b.priorLow20&&
    b.close<b.sessionVwap&&b.adx14<=(strict?23:28)&&b.choppiness14>=45&&(off('candles')||c.closeLocation>=0.65)&&candle&&flow&&
    (!strict||off('divergence')||!!b.regularBullDivergence);
  if(family==='divergence')return (off('context')||!bear)&&
    (off('divergence')||!!b.regularBullDivergence||(bullish&&!!b.hiddenBullDivergence))&&
    b.close>b.ema9&&b.rsi14>a.rsi14&&b.rsi14<65&&candle&&flow;
  return false;
}

function entry(frame,i,state,params) {
  const b=frame[i],blockers=[];
  if(i<400||!b.priceAction||!(b.atr14>0)||b.hourClosedAt===null)blockers.push('warmupMissing');
  if(state.position||state.pendingEntry)blockers.push('alreadyInPosition');
  if(state.cooldown>0)blockers.push('cooldownBlocked');
  if(blockers.length)return {passed:false,side:'long',blockers};
  const roundTrip=2*(Number(params.takerFeePct||0)+Number(params.slippagePct||0));
  if(100*b.atr14*params.takeProfitAtr/b.close<roundTrip*params.minRewardCostMultiple)blockers.push('rewardTooSmallAfterCosts');
  let family={Btc15mTrendPullbackV1:'trend',Btc15mSqueezeExpansionV1:'squeeze',Btc15mLiquiditySweepV1:'sweep',Btc15mDivergenceReversalV1:'divergence'}[params.strategyName];
  if(!family)family=b.adx14>=22&&b.efficiency20>=0.2?'trend':b.choppiness14>=48?'sweep':'divergence';
  if(!setup(frame,i,params,family))blockers.push(`${family}SetupNotConfirmed`);
  return {passed:!blockers.length,side:'long',blockers,setupFamily:family,divergence:b.regularBullDivergence||b.hiddenBullDivergence};
}

function exit(frame,i,position,params) {
  const b=frame[i],held=i-position.entryIndex;
  if(held>=params.maxHoldBars)return {price:b.close,reason:'BTC 15m time stop',kind:'close-signal'};
  if(held<params.minHoldBars)return null;
  if(params.disableFeature!=='divergence'&&b.regularBearDivergence&&b.close<b.ema9)return {price:b.close,reason:'BTC 15m confirmed bearish divergence',kind:'close-signal'};
  const reversion=['Btc15mLiquiditySweepV1','Btc15mDivergenceReversalV1'].includes(params.strategyName);
  if(reversion&&b.close>=b.sessionVwap&&b.rsi14>=55)return {price:b.close,reason:'BTC 15m session VWAP recovery',kind:'close-signal'};
  if(!reversion&&b.close<b.ema50&&b.macdHistogram<0)return {price:b.close,reason:'BTC 15m trend/momentum failure',kind:'close-signal'};
  return null;
}

function candidates() {
  return names.flatMap(strategy=>[2.2,3].flatMap((atrMultiplier,stop)=>['balanced','selective'].map((setupProfile,variant)=>({
    id:`${strategy}:${atrMultiplier}:${variant}`,strategy,atrMultiplier,variant,
    params:{...defaults(),atrMultiplier,initialStopAtrMultiplier:atrMultiplier,takeProfitAtr:atrMultiplier*2.5,setupProfile}}))));
}
module.exports={names,isStrategy,patterns,enrich,defaults,entry,exit,candidates};
