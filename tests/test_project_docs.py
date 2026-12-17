"""Isolated documentation fixtures; no market data, application, or network."""
import hashlib, importlib.util, json, tempfile, unittest
from pathlib import Path
SPEC=importlib.util.spec_from_file_location("project_docs",Path(__file__).resolve().parents[1]/"scripts/check_project_docs.py")
m=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(m)

class ProjectDocsTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(prefix="project-docs-fixture-");self.addCleanup(self.tmp.cleanup);self.root=Path(self.tmp.name)
 def guide(self,text):
  (self.root/"guide.md").write_text(text,encoding="utf-8")
  return m.guide_checks(self.root,("guide.md",))
 def reports(self):
  metrics={"trades":100,"grossPct":1.0,"feesOnlyPct":0.8,"slippageCurrency":20.0,"netPct":0.6}
  view={"scenario":"base","count":100,"grossPct":1.0,"feesOnlyPct":0.8,"slippagePct":0.2,"netPct":0.6}
  plan={"fullScreens":[{"spec":{"id":"Btc4hPlan1"+k+"V1"},"rows":[{"scenario":"base","metrics":metrics}]} for k in m.PLAN]}
  ids=[["Btc4hContextOiExpansionLag"+k+"hV1" for k in ["8","4","24"]],["Btc4hCalendar"+k+"48hV2" for k in m.DAYS],["Btc4hActivity"+k+"V1" for k in m.ACT]]
  values=[plan]+[{"trials":[{"id":k,"views":[view]} for k in group]} for group in ids]
  for name,value in zip(m.REPORTS,values):
   d=self.root/"reports/research-campaigns"/name;d.mkdir(parents=True)
   raw=json.dumps(value).encode();(d/"results.json").write_bytes(raw)
   (d/"results.json.receipt.json").write_text(json.dumps({"sha256":hashlib.sha256(raw).hexdigest()}),encoding="utf-8")
 def page(self,table):
  text="Human introduction\n"+m.BEGIN+"\n"+table+"\n"+m.END+"\nHuman conclusion\n"
  (self.root/"STRATEGIES.md").write_text(text,encoding="utf-8");return text
 def test_missing_source_vs_ignored_evidence(self):
  errors,warnings=self.guide("[source](missing.py)\n[evidence](reports/missing.json)")
  self.assertEqual(len(errors),1);self.assertEqual(len(warnings),1)
 def test_escaping_link_and_markdown_fail(self):
  errors,_=self.guide("[outside](../outside.md)\n"+chr(96)*3+"python\n")
  self.assertTrue(any("escapes" in e for e in errors));self.assertTrue(any("fences" in e for e in errors))
  errors,_=self.guide("| A | B |\n| one |")
  self.assertTrue(any("columns" in e for e in errors))
 def test_encoding_artifact(self):
  errors,_=self.guide("\u00c2\u00b7");self.assertTrue(errors)
 def test_missing_evidence_never_zero_or_refresh(self):
  self.page("untouched")
  self.assertTrue(m.check_strategy(self.root))
  before=(self.root/"STRATEGIES.md").read_bytes()
  with self.assertRaises(ValueError):m.check_strategy(self.root,True)
  self.assertEqual(before,(self.root/"STRATEGIES.md").read_bytes())
 def test_table_verification_and_narrow_refresh(self):
  self.reports();expected=m.strategy_table(self.root);self.assertEqual(len(expected.splitlines()),22)
  original=self.page(expected);self.assertEqual(m.check_strategy(self.root),[])
  file=self.root/"STRATEGIES.md";file.write_text(original.replace("+1.00","+9.00",1),encoding="utf-8")
  with self.assertRaises(ValueError):m.check_strategy(self.root)
  m.check_strategy(self.root,True);self.assertEqual(file.read_text(encoding="utf-8"),original)
 def test_bad_receipt_fails_closed(self):
  self.reports();self.page(m.strategy_table(self.root))
  file=self.root/"reports/research-campaigns"/m.REPORTS[0]/"results.json";file.write_bytes(file.read_bytes()+b" ")
  with self.assertRaisesRegex(ValueError,"Receipt mismatch"):m.check_strategy(self.root,True)
 def test_duplicate_identity_rejected(self):
  self.reports();file=self.root/"reports/research-campaigns"/m.REPORTS[0]/"results.json";value=json.loads(file.read_text());value["fullScreens"][1]=value["fullScreens"][0];raw=json.dumps(value).encode();file.write_bytes(raw)
  file.with_name(file.name+".receipt.json").write_text(json.dumps({"sha256":hashlib.sha256(raw).hexdigest()}),encoding="utf-8")
  with self.assertRaisesRegex(ValueError,"distinct"):m.strategy_table(self.root)
 def test_reversed_markers(self):
  with self.assertRaises(ValueError):m.table_region(m.END+m.BEGIN)
if __name__=="__main__":unittest.main()
