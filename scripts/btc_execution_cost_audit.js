const fs=require('fs'),path=require('path');
const SOURCES=[{url:'https://www.bybit.com/en/help-center/article/Trading-Fee-Structure',pageUpdated:'2026-09-02',scope:'Global published VIP0 crypto-crypto spot and perpetual base rates; actual account and region may differ.'},
 {url:'https://www.bybit.eu/en-EU/help-center/article/Bybit-Spot-Fees-Explained',pageUpdated:'2026-10-25',scope:'Bybit EU entry-tier published spot rate; volume/VIP tiers differ. My Fee Rate is authoritative for the account.'}];
function costProfile(id,market,feePct,slippageBps=2){return {id,market,feePctPerSide:feePct,slippageBpsPerSide:slippageBps,approxRoundTripBps:2*(feePct*100+slippageBps),accountVerified:false};}
function buildCostAudit(summary,publication,multi){
 return {at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,sources:SOURCES,profiles:[costProfile('global-spot-published-vip0','spot',.1),costProfile('eu-spot-published-entry-tier','spot',.25),{...costProfile('global-perpetual-published-vip0','linear-perpetual',.055),fundingIncluded:false,usableForSpotResearch:false}],
  originalResearch:{market:'bybit_spot',feePctPerSide:.1,slippagePctPerSide:.02,approxRoundTripBps:24,assessment:'Consistent with published global spot base rates, not verified for this account or EU tier. Frozen results remain unchanged.'},
  currentPaperCandidates:(multi.candidates||[]).filter(c=>c.enabled!==false).map(c=>({id:c.id,symbol:c.symbol||'BTCUSDT',source:c.source||multi.source||'bybit',market:(c.source||multi.source||'bybit')==='bybit'?'linear-perpetual':'unverified',takerFeePct:c.takerFeePct??multi.takerFeePct??.055,makerFeePct:c.makerFeePct??multi.makerFeePct??.02,slippageBps:c.slippageBps??multi.slippageBps??2,unchanged:true})),
  observedSpot:{minuteMeanSpreadBps:summary.minuteMeanSpreadBps,bookSamplesPerMinute:summary.bookSamplesPerMinute,receiveLagMs:summary.tradeReceiveMinusEventMs,publication:publication},
  blockers:['Account entity and actual maker/taker rates are unconfirmed.','Minute-mean spreads are not executable bid/ask quotes or depth impact.','Two-bps slippage remains a scenario assumption, not a calibrated fill estimate.','Perpetual fees/funding and spot fees cannot be interchanged.'],
  decision:'Do not lower fees, change frozen reports, assume maker fills, switch instruments or enable leverage to rescue results.'};
}
module.exports={costProfile,buildCostAudit,SOURCES};
