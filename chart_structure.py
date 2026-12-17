"""Original confirmed market-structure and oscillator-divergence annotations."""
import math
import numpy as np
import pandas as pd


def pivot(values,index,left,right,high):
    if index<left or index+right>=len(values): return False
    value=float(values[index])
    if not math.isfinite(value): return False
    others=[float(values[k]) for k in range(index-left,index+right+1) if k!=index]
    return all(math.isfinite(x) and (value>x if high else value<x) for x in others)


def structure_study(df,p):
    times=df.time.to_numpy();high=df.high.to_numpy();low=df.low.to_numpy();close=df.close.to_numpy()
    tr=pd.concat([df.high-df.low,(df.high-df.close.shift()).abs(),(df.low-df.close.shift()).abs()],axis=1).max(axis=1)
    atr=tr.rolling(14,min_periods=14).mean().to_numpy()
    events=[]
    for layer,length in [('Internal',p['internal_length']),('Swing',p['swing_length'])]:
        if not p['internal' if layer=='Internal' else 'swing']: continue
        levels={True:None,False:None};trend=0
        for i in range(len(df)-1):
            k=i-length
            for bullish,values in [(True,high),(False,low)]:
                if pivot(values,k,length,length,bullish):
                    levels[bullish]={'index':k,'price':float(values[k]),'broken':False,'swept':False}
                level=levels[bullish]
                if not level or level['broken']: continue
                crossed=close[i]>level['price'] if bullish else close[i]<level['price']
                if crossed:
                    direction=1 if bullish else -1
                    tag='CHoCH' if trend and trend!=direction else 'BOS'
                    events.append({'kind':tag,'layer':layer,'bullish':bullish,'first':level['index'],'end':i,'observed':i+1,'price':level['price']})
                    trend=direction;level['broken']=True
                elif p['sweeps'] and not level['swept'] and (high[i]>level['price'] if bullish else low[i]<level['price']):
                    events.append({'kind':'BSL sweep' if bullish else 'SSL sweep','layer':layer,'bullish':not bullish,'first':level['index'],'end':i,'observed':i+1,'price':level['price']})
                    level['swept']=True
    if p['equal_levels']:
        length=p['equal_length']
        for high_side,values in [(True,high),(False,low)]:
            previous=None
            for i in range(len(df)-1):
                k=i-length
                if not pivot(values,k,length,length,high_side): continue
                if previous is not None and math.isfinite(atr[i]) and abs(values[k]-values[previous])<=p['equal_atr']*atr[i]:
                    events.append({'kind':'EQH' if high_side else 'EQL','layer':'Liquidity','bullish':not high_side,'first':previous,'end':k,'observed':i+1,'firstPrice':float(values[previous]),'price':float(values[k])})
                previous=k
    # Identical internal/swing events share one label; prefer the swing layer.
    events=list({(e['kind'],e['bullish'],e['first'],e['end']):e for e in events}.values())
    all_events=events
    events=sorted(events,key=lambda e:(e['observed'],e['layer'],e['kind']))[-p['max_events']:]
    result=[]
    for layer in ['Internal','Swing','Liquidity']:
        for bullish in [True,False]:
            selected=[e for e in events if e['layer']==layer and e['bullish']==bullish]
            color='#32d59c' if bullish else '#ff657f';values=pd.Series(np.nan,index=df.index);markers=[];segments=[]
            for e in all_events:
                if e['layer']==layer and e['bullish']==bullish:values.iloc[e['observed']]=e['price']
            for e in selected:
                observed=int(times[e['observed']]);start=int(times[e['first']]);end=int(times[e['end']])
                values.iloc[e['observed']]=e['price']
                markers.append({'time':observed,'text':('i' if layer=='Internal' else '')+e['kind'],'color':color,'position':'belowBar' if bullish else 'aboveBar','shape':'arrowUp' if bullish else 'arrowDown','size':0.6,'confirmedAt':observed})
                if start<end: segments.append({'data':[{'time':start,'value':e.get('firstPrice',e['price'])},{'time':end,'value':e['price']}],'confirmedAt':observed,'label':e['kind']})
            result.append({'name':layer+(' bullish' if bullish else ' bearish'),'values':values,'type':'line','color':color,'pointOnly':True,'markerGroup':'structure','segments':segments,'markers':markers,'events':[{**e,'confirmedAt':int(times[e['observed']])} for e in selected],'lineStyle':2 if layer!='Swing' else 0})
    result.extend(liquidity_levels(df,p))
    return result


def liquidity_levels(df,p):
    """Confirmed pivot levels: solid to confirmation, dotted until first closed-bar touch."""
    result=[];times=df.time.to_numpy();length=p.get('liquidity_length',7)
    for high_side in [True,False]:
        values=(df.high if high_side else df.low).to_numpy();levels=[]
        if p.get('liquidity',1):
            for i in range(len(df)-1):
                k=i-length
                if not pivot(values,k,length,length,high_side):continue
                observed=i+1;end=len(df)-1;touched=False
                for j in range(observed,len(df)-1):
                    if (values[j]>=values[k] if high_side else values[j]<=values[k]):
                        end=j;touched=True;break
                levels.append((k,observed,end,touched,float(values[k])))
        segments=[];markers=[];observations=pd.Series(np.nan,index=df.index)
        for k,observed,end,touched,price in levels:observations.iloc[observed]=price
        # Preserve untouched levels even if newer pivots have already been revisited.
        visible=[level for level in levels if not level[3]][-3:]+[level for level in levels if level[3]][-1:]
        active=[level for level in visible if not level[3]]
        for k,observed,end,touched,price in visible:
            confirmed=int(times[observed]);name='Buyside liquidity' if high_side else 'Sellside liquidity'
            segments.append({'data':[{'time':int(times[k]),'value':price},{'time':int(times[observed-1]),'value':price}],'confirmedAt':confirmed,'lineStyle':0})
            if end>observed-1:
                segments.append({'data':[{'time':int(times[observed-1]),'value':price},{'time':int(times[end]),'value':price}],'confirmedAt':confirmed,'extension':True,'lineStyle':2})
            if not touched and active and observed==active[-1][1]:markers.append({'time':confirmed,'position':'aboveBar' if high_side else 'belowBar','shape':'circle','size':0,'text':name,'color':'#80c96b' if high_side else '#6acbd3'})
        result.append({'name':'Buyside liquidity' if high_side else 'Sellside liquidity','values':observations,'type':'line','color':'#80c96b' if high_side else '#6acbd3','pointOnly':True,'segments':segments,'markers':markers,'events':[]})
    return result


def cipher_divergences(df,wave,p):
    values=wave.to_numpy();times=df.time.to_numpy();events=[]
    for bullish in [True,False]:
        price=(df.low if bullish else df.high).to_numpy();references=[]
        for i in range(len(df)-1):
            k=i-p['div_right']
            if not pivot(values,k,p['div_left'],p['div_right'],not bullish): continue
            references=[a for a in references if k-a<=p['div_max_bars']]
            # A nearer micro-pivot must not discard an eligible earlier reference.
            for previous in reversed(references):
                if k-previous<p['div_min_bars']:continue
                regular=(price[k]<price[previous] and values[k]>values[previous]) if bullish else (price[k]>price[previous] and values[k]<values[previous])
                hidden=(price[k]>price[previous] and values[k]<values[previous]) if bullish else (price[k]<price[previous] and values[k]>values[previous])
                if (p['divergences'] and regular) or (p['hidden_divergences'] and hidden):
                    events.append({'first':previous,'end':k,'observed':i+1,'bullish':bullish,'kind':'regular' if regular else 'hidden'})
                    break
            references.append(k)
    result=[]
    for bullish in [True,False]:
        color='#32d59c' if bullish else '#ff657f';segments=[];markers=[];selected=[e for e in events if e['bullish']==bullish][-60:]
        for e in selected:
            confirmed=int(times[e['observed']]);a=e['first'];b=e['end']
            segments.append({'data':[{'time':int(times[a]),'value':float(values[a])},{'time':int(times[b]),'value':float(values[b])}],'confirmedAt':confirmed,'lineWidth':2,'lineStyle':2 if e['kind']=='hidden' else 0})
            markers.append({'time':confirmed,'position':'belowBar' if bullish else 'aboveBar','shape':'circle','color':color,'text':('H ' if e['kind']=='hidden' else '')+('Bull div' if bullish else 'Bear div'),'confirmedAt':confirmed})
        result.append({'name':'WT '+('bullish' if bullish else 'bearish')+' divergence','type':'line','color':color,'pointOnly':True,'markerGroup':'oscillator-divergence','data':[{'time':int(t),'value':float(v)} for t,v in zip(times,values) if math.isfinite(v)],'segments':segments,'markers':markers,'events':[{**e,'confirmedAt':int(times[e['observed']])} for e in selected]})
    return result


def cipher_context(df,wt1,wt2,flow,rsi,divergences):
    """Transparent closed-bar evidence tally, not a fitted probability or trading tactic."""
    i=len(df)-2
    rubric={'momentum':25,'flow':20,'rsi':15,'recentDivergence':25,'freshCross':15}
    scores={True:0,False:0};reasons={True:[],False:[]}
    if i<1 or not all(math.isfinite(float(s.iloc[i])) for s in (wt1,wt2,flow,rsi)):
        return {'action':'Wait - warming up','bullish':0,'bearish':0,'score':0,'rubric':rubric,'probability':False}
    def add(side,name):scores[side]+=rubric[name];reasons[side].append(name)
    for value,name in [(wt1.iloc[i]-wt2.iloc[i],'momentum'),(flow.iloc[i],'flow'),(rsi.iloc[i],'rsi')]:
        if value!=0:add(value>0,name)
    for side in [True,False]:
        if any(e['bullish']==side and 0<=i+1-e['observed']<=8 for s in divergences for e in s['events']):add(side,'recentDivergence')
        for j in range(max(1,i-2),i+1):
            before=wt1.iloc[j-1]-wt2.iloc[j-1];after=wt1.iloc[j]-wt2.iloc[j]
            extreme=min(wt1.iloc[j-1],wt1.iloc[j])<=-40 if side else max(wt1.iloc[j-1],wt1.iloc[j])>=40
            if extreme and (before<=0<after if side else before>=0>after):add(side,'freshCross');break
    side=scores[True]>=scores[False]
    fresh=any(x in reasons[side] for x in ('recentDivergence','freshCross'))
    action=('Review bullish setup' if side else 'Review bearish risk') if fresh and scores[side]>=60 else 'Wait - no aligned fresh setup'
    return {'action':action,'bullish':scores[True],'bearish':scores[False],'score':scores[True]-scores[False],
            'values':{'wt1':float(wt1.iloc[i]),'wt2':float(wt2.iloc[i]),'moneyFlow':float(flow.iloc[i]),'rsiLine':float(rsi.iloc[i])},
            'rubric':rubric,'reasons':{'bullish':reasons[True],'bearish':reasons[False]},'probability':False,'closedAt':int(df.time.iloc[i+1])}
