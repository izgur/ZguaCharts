"""Generate deterministic renderer fixtures from the real Python calculations."""
import json
import math
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from indicators import build_indicator_payload

rows=[]
for i in range(700):
    value=80000-i*1.4+math.sin(i/7)*(500+math.sin(i/65)*250)+math.sin(i/2)*45
    rows.append({'time':1792500000+i*180,'open':value-30*math.sin(i),'high':value+60,'low':value-60,'close':value,'volume':100+i%31})
payload=build_indicator_payload(rows,['market_structure','cipherb'])
target=ROOT/'reports/ui-checks/structure-fixture.json';target.parent.mkdir(parents=True,exist_ok=True)
target.write_text(json.dumps({'candles':rows,'indicators':payload},allow_nan=False),encoding='utf-8')
print('Structure segments:',sum(len(s.get('segments',[])) for s in payload['overlays']))
print('Cipher segments:',sum(len(s.get('segments',[])) for s in payload['panes'][0]['series']))
