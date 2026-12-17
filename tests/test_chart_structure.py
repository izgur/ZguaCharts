import math
import unittest
import pandas as pd
from chart_structure import cipher_divergences,structure_study,liquidity_levels,cipher_context
from indicators import INDICATOR_DEFAULTS,build_indicator_payload,normalize_indicator_settings,cipher_b_markers


def frame(values):
    return pd.DataFrame([{'time':1700000000+i*180,'open':v-.1,'high':v+.3,'low':v-.3,'close':v,'volume':100+i} for i,v in enumerate(values)])


class ChartStructureTests(unittest.TestCase):
    def test_divergence_skips_too_close_pivot_and_waits_for_confirmation(self):
        df=frame([100,90,100,95,100,80,100,101,102])
        wave=pd.Series([0,-8,0,-7,0,-6,0,1,0])
        p={**INDICATOR_DEFAULTS['cipherb'],'div_left':1,'div_right':1,'div_min_bars':4}
        study=cipher_divergences(df,wave,p)[0]
        self.assertEqual([(e['first'],e['end']) for e in study['events']],[(1,5)])
        self.assertEqual(study['segments'][0]['confirmedAt'],int(df.time.iloc[7]))
        self.assertFalse(cipher_divergences(df.iloc[:7],wave.iloc[:7],p)[0]['events'])

    def test_extreme_markers_rearm_only_after_zero_and_are_prefix_stable(self):
        wave=pd.Series([-50.,-43.,-46.,-43.,-46.,-43.,-46.,-43.,0.,-50.,-43.,-46.,-43.,0.])
        signal=pd.Series([-44.]*len(wave));df=frame([10]*len(wave))
        markers=cipher_b_markers(df,wave,signal)
        self.assertEqual([m['time'] for m in markers],[int(df.time.iloc[2]),int(df.time.iloc[11])])
        for n in range(4,len(df)):
            self.assertEqual(cipher_b_markers(df.iloc[:n],wave.iloc[:n],signal.iloc[:n]),[m for m in markers if m['time']<=df.time.iloc[n-1]])
        self.assertEqual(len(cipher_b_markers(df,-wave,-signal)),2)

    def test_bos_then_character_change_and_no_duplicate_break(self):
        df=frame([10,12,10,13,11,9,10,14,10])
        p={**INDICATOR_DEFAULTS['market_structure'],'internal':1,'internal_length':1,'swing':0,'equal_levels':0,'sweeps':0}
        events=[e for s in structure_study(df,p) for e in s['events']]
        self.assertTrue(any(e['kind']=='BOS' and e['bullish'] for e in events))
        self.assertTrue(any(e['kind']=='CHoCH' and not e['bullish'] for e in events))
        self.assertEqual(len(events),len({(e['first'],e['bullish']) for e in events}))

    def test_cipher_regular_lines_use_actual_wave_values_and_confirmation(self):
        df=frame([100,90,100,101,100,80,100,101])
        wave=pd.Series([0,-5,0,1,0,-3,0,1])
        p={**INDICATOR_DEFAULTS['cipherb'],'div_left':1,'div_right':1,'div_min_bars':3}
        series=cipher_divergences(df,wave,p)[0]
        self.assertEqual(len(series['segments']),1)
        segment=series['segments'][0]
        self.assertEqual([x['value'] for x in segment['data']],[-5,-3])
        self.assertEqual(segment['confirmedAt'],int(df.time.iloc[7]))
        self.assertEqual(len(cipher_divergences(df.iloc[:7],wave.iloc[:7],p)[0]['segments']),0)
        self.assertEqual(len(cipher_divergences(df,wave,{**p,'divergences':0})[0]['segments']),0)

    def test_wick_sweep_and_equal_levels(self):
        df=frame([10,12,10,11,10,12,10,11,10,11,10,11,10,11,10,12,10,11,10])
        df.loc[17,'high']=13
        p={**INDICATOR_DEFAULTS['market_structure'],'internal':1,'internal_length':1,'swing':0,'equal_length':1}
        events=[e for s in structure_study(df,p) for e in s['events']]
        self.assertTrue(any(e['kind']=='EQH' for e in events))
        self.assertTrue(any(e['kind']=='BSL sweep' for e in events))

    def test_prefix_stability_and_bounded_output(self):
        df=frame([100+math.sin(i*.55)*4+math.sin(i*.13)*2 for i in range(120)])
        p={**INDICATOR_DEFAULTS['market_structure'],'internal_length':2,'swing_length':5,'max_events':150}
        whole=[e for s in structure_study(df,p) for e in s['events']]
        for n in (35,60,90):
            prefix=[e for s in structure_study(df.iloc[:n],p) for e in s['events']]
            self.assertEqual(prefix,[e for e in whole if e['confirmedAt']<=int(df.time.iloc[n-1])])
        bounded=structure_study(df,{**p,'max_events':3})
        self.assertLessEqual(sum(len(s['events']) for s in bounded),3)

    def test_payload_and_settings(self):
        df=frame([100-i*.02+math.sin(i*.4)*4 for i in range(250)])
        payload=build_indicator_payload(df.to_dict('records'),['market_structure','cipherb'])
        self.assertEqual(len(payload['overlays']),8)
        self.assertEqual(len(payload['panes']),1)
        self.assertTrue(any('divergence' in s['name'] for s in payload['panes'][0]['series']))
        with self.assertRaises(ValueError):normalize_indicator_settings({'cipherb':{'div_min_bars':100,'div_max_bars':5}})

    def test_liquidity_confirmed_extension_stops_at_first_touch(self):
        df=frame([10,14,11,12,13,15,10,11])
        p={**INDICATOR_DEFAULTS['market_structure'],'liquidity_length':1}
        segments=liquidity_levels(df,p)[0]['segments']
        extension=next(s for s in segments if s.get('extension') and s['data'][0]['value']==14.3)
        self.assertEqual(extension['confirmedAt'],int(df.time.iloc[3]))
        self.assertEqual(extension['data'][-1]['time'],int(df.time.iloc[5]))
        self.assertFalse(liquidity_levels(df.iloc[:3],p)[0]['segments'])
        self.assertFalse(liquidity_levels(df,{**p,'liquidity':0})[0]['segments'])

    def test_context_ignores_forming_candle_and_never_claims_probability(self):
        df=frame([10]*20);wave=pd.Series([-45.]*20);signal=pd.Series([-46.]*20)
        flow=pd.Series([1.]*20);rsi=pd.Series([1.]*20)
        first=cipher_context(df,wave,signal,flow,rsi,[])
        wave.iloc[-1]=500;flow.iloc[-1]=-100
        self.assertEqual(first,cipher_context(df,wave,signal,flow,rsi,[]))
        self.assertEqual(first['bullish'],60)
        self.assertIn('Wait',first['action'])
        self.assertFalse(first['probability'])
        for key in ('bullish','bearish'):self.assertTrue(0<=first[key]<=100)

    def test_cross_markers_filter_midrange_and_wait_for_closed_candle(self):
        df=frame([10]*9)
        wave=pd.Series([-50.,-45.,-43.,-46.,-43.,-46.,-43.,-46.,-43.])
        signal=pd.Series([-44.]*9)
        markers=cipher_b_markers(df,wave,signal)
        self.assertEqual(len(markers),1)
        self.assertEqual(markers[0]['time'],int(df.time.iloc[3]))
        self.assertFalse(cipher_b_markers(df,wave+50,signal+50))
        self.assertFalse(cipher_b_markers(df.iloc[:3],wave.iloc[:3],signal.iloc[:3]))


if __name__=='__main__':unittest.main()
