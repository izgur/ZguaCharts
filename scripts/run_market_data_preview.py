"""Local dashboard preview; no alert or paper workers are started here."""
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from app import app

if __name__=='__main__':
    app.run(host='127.0.0.1',port=5013,debug=False,use_reloader=False,threaded=True)
