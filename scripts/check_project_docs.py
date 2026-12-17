"""Offline guide checks; no app imports, network, or research execution."""
import argparse, hashlib, json, math, re
from pathlib import Path
from urllib.parse import unquote
ROOT=Path(__file__).resolve().parents[1]
GUIDES=("AGENTS.md","README.md","ARCHITECTURE.md","STRATEGIES.md","PROGRESS.md","docs/START-HERE.md","docs/research-state.md","docs/operations.md","docs/architecture-overview.md","docs/agent-guide-design.md")
REPORTS=("btc-plan1-4h-v1","btc-4h-context-research-v1","btc-4h-calendar-v2","btc-4h-activity-v1")
BEGIN="<!-- strategy-results:start -->";END="<!-- strategy-results:end -->"
HEADER="| 4h tactic (family order, not ranking) | N | Gross % | Fees-only % | Slippage % | Net % |\n|---|---:|---:|---:|---:|---:|"
PLAN=dict(zip(("BreakoutControl","CompressionBreakout","Momentum7d","Momentum28d","Momentum84d","TrendControl"),("breakout control","compression breakout","7-day momentum","28-day momentum","84-day momentum","trend control")))
DAYS=dict(zip(("Sat","Mon","Sun","Tue","Wed","Thu","Fri"),("Saturday","Monday","Sunday","Tuesday","Wednesday","Thursday","Friday")))
ACT=dict(zip(("DownReversalLow24h","DownReversalHigh24h","UpMomentumLow24h","UpMomentumHigh24h"),("down / low","down / high","up / low","up / high")))

def guide_checks(root,names=GUIDES):
 errors=[];unavailable=[]
 for name in names:
  file=root/name
  if not file.exists():errors.append("Missing source guide: "+name);continue
  try:text=file.read_text(encoding="utf-8")
  except UnicodeError:errors.append("Invalid UTF-8: "+name);continue
  if "\ufffd" in text or "\u00c2\u00b7" in text:errors.append("Encoding artifact: "+name)
  if text.count("```")%2:errors.append("Unbalanced code fences: "+name)
  for link in re.findall(r"\]\(([^)]+)\)",text):
   if "://" in link or link.startswith(("#","mailto:")):continue
   target=(file.parent/unquote(link.split("#",1)[0])).resolve()
   try:relative=target.relative_to(root.resolve()).as_posix()
   except ValueError:errors.append("Link escapes repository: "+name);continue
   if not target.exists():
    message=name+" -> "+relative
    (unavailable if relative.startswith(("reports/","data/","config/local/")) else errors).append(message)
  in_fence=False;columns=None
  for line in text.splitlines():
   if line.startswith("```"):in_fence=not in_fence
   if not in_fence and line.startswith("|"):
    if not line.rstrip().endswith("|"):errors.append("Unclosed table row: "+name)
    width=len(line.split("|"))-2
    if columns is not None and columns!=width:errors.append("Inconsistent table columns: "+name)
    columns=width
   else:columns=None
 for name,limit in (("AGENTS.md",4096),("docs/START-HERE.md",1800)):
  if name in names and (root/name).exists() and (root/name).stat().st_size>limit:errors.append("Byte budget exceeded: "+name)
 for name in ("PROGRESS.md","docs/research-state.md"):
  if name in names and (root/name).exists() and re.search(r"\b\d+/\d+\s+windows\b",(root/name).read_text(encoding="utf-8")):errors.append("Volatile download counter: "+name)
 return errors,unavailable

def load_report(root,name):
 file=root/"reports/research-campaigns"/name/"results.json"
 if not file.exists():return None
 if file.stat().st_size>8*1024*1024:raise ValueError("Completed report exceeds bounded reader: "+name)
 raw=file.read_bytes();receipt=json.loads(file.with_name(file.name+".receipt.json").read_text(encoding="utf-8"))
 if hashlib.sha256(raw).hexdigest()!=receipt.get("sha256"):raise ValueError("Receipt mismatch: "+name)
 return json.loads(raw)

def strategy_table(root):
 reports=[load_report(root,n) for n in REPORTS]
 if any(x is None for x in reports):return None
 rows=[]
 for t in reports[0]["fullScreens"]:
  ident=t["spec"]["id"]
  if not ident.startswith("Btc4hPlan1") or not ident.endswith("V1"):raise ValueError("Unexpected Plan1 identity")
  m=next(v for v in t["rows"] if v["scenario"]=="base")["metrics"]
  rows.append(("Plan1: "+PLAN[ident[10:-2]],m["trades"],m["grossPct"],m["feesOnlyPct"],m["slippageCurrency"]/100,m["netPct"]))
 for report,family in zip(reports[1:],("context","calendar","activity")):
  for t in report["trials"]:
   ident=t["id"];v=next(x for x in t["views"] if x["scenario"]=="base")
   if family=="context":
    if not re.fullmatch(r"Btc4hContextOiExpansionLag(?:4|8|24)hV1",ident):raise ValueError("Unexpected context identity")
    label="OI expansion: "+ident.split("Lag")[1][:-2].replace("h","h lag")
   elif family=="calendar":
    if not re.fullmatch(r"Btc4hCalendar(?:Sat|Mon|Sun|Tue|Wed|Thu|Fri)48hV2",ident):raise ValueError("Unexpected calendar identity")
    label="Calendar: "+DAYS[ident[len("Btc4hCalendar"):][:3]]
   else:
    if not ident.startswith("Btc4hActivity") or not ident.endswith("V1"):raise ValueError("Unexpected activity identity")
    label="Activity: "+ACT[ident[len("Btc4hActivity"):-2]]
   rows.append((label,v["count"],v["grossPct"],v["feesOnlyPct"],v["slippagePct"],v["netPct"]))
 if len(rows)!=20 or len(set(r[0] for r in rows))!=20:raise ValueError("Expected20 distinct completed result rows")
 out=[HEADER]
 for label,n,g,f,s,net in rows:
  if not isinstance(n,int) or isinstance(n,bool) or n<=0:raise ValueError("Invalid completed-episode count")
  if not all(isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) for v in (g,f,s,net)):raise ValueError("Missing/nonfinite cost metric")
  out.append("| {} | {} | {:+.2f} | {:+.2f} | {:.2f} | {:+.2f} |".format(label,n,g,f,s,net))
 return "\n".join(out)

def table_region(text):
 if text.count(BEGIN)!=1 or text.count(END)!=1:raise ValueError("Expected one strategy table marker pair")
 a=text.index(BEGIN)+len(BEGIN);b=text.index(END)
 if a>=b:raise ValueError("Reversed strategy markers")
 return a,b

def check_strategy(root,refresh=False):
 expected=strategy_table(root)
 if expected is None:
  if refresh:raise ValueError("Cannot refresh: completed local evidence unavailable")
  return ["Strategy values unavailable: completed local reports missing"]
 file=root/"STRATEGIES.md";text=file.read_text(encoding="utf-8");a,b=table_region(text)
 if refresh:
  # Only this marked block is writable, after every source receipt verifies.
  with file.open("w",encoding="utf-8",newline="\n") as out:out.write(text[:a]+"\n"+expected+"\n"+text[b:])
 elif text[a:b].strip()!=expected:raise ValueError("Strategy table differs from verified reports; review then refresh")
 return []

def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("--require-evidence",action="store_true");parser.add_argument("--refresh-strategies",action="store_true");args=parser.parse_args()
 errors,unavailable=guide_checks(ROOT)
 if not errors:
  try:unavailable+=check_strategy(ROOT,args.refresh_strategies)
  except (ValueError,KeyError,TypeError,OSError,StopIteration) as exc:errors.append(str(exc))
 for message in unavailable:print("EVIDENCE UNAVAILABLE: "+message)
 for message in errors:print("ERROR: "+message)
 if errors or (args.require_evidence and unavailable):return 1
 print("Documentation checks passed"+("; local evidence unavailable" if unavailable else ";20 strategy rows verified"));return 0
if __name__=="__main__":raise SystemExit(main())
