"""Isolated dashboard browser checks; never contact providers or account databases."""
import logging
import os
from pathlib import Path
import sys
import threading

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.update(DATABASE_URL='', DATABASE_URL_UNPOOLED='', ZGUA_LOAD_DOTENV='0',
                  ZGUA_ENV='test', ZGUA_PUBLIC_ACCOUNTS='0')

if __name__ == '__main__':
    from app import app
    from werkzeug.serving import make_server
    from services.hidden_subprocess import run
    logging.getLogger('werkzeug').setLevel(logging.ERROR)
    server = make_server('127.0.0.1', 5014, app, threaded=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        result = run(['node', str(ROOT/'tests/market_data_browser.js')], cwd=str(ROOT), timeout=180, capture_output=True, text=True)
        print(result.stdout)
        print(result.stderr)
        sys.exit(result.returncode)
    finally:
        server.shutdown()
