"""تست حالت D1 — با یک سرور جعلی که همان شکل REST پایگاه دادهٔ Cloudflare D1 را دارد (بدون دست زدن به حساب واقعی)."""
import importlib
import json
import os
import sqlite3
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient


class FakeD1:
    """REST جعلی D1: همان مسیر /accounts/{a}/d1/database/{d}/query، پاسخ‌ها با شکل واقعی."""

    def __init__(self, db_path: str):
        self.conn = sqlite3.connect(db_path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.lock = threading.Lock()
        self.calls = 0
        handler = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                n = int(self.headers.get('content-length') or 0)
                body = json.loads(self.rfile.read(n) or b'{}')
                if isinstance(body, list):  # مثل REST واقعی D1: آرایه رد می‌شود
                    out = json.dumps({'success': False, 'errors': [{'code': 7400, 'message': 'Invalid input: Expected object, received array'}]}).encode()
                    self.send_response(400); self.send_header('content-type', 'application/json'); self.send_header('content-length', str(len(out))); self.end_headers(); self.wfile.write(out)
                    return
                items = [body]
                handler.calls += 1
                results, errors = [], []
                with handler.lock:
                    try:
                        cur = handler.conn.cursor()
                        for it in items:
                            cur.execute(it['sql'], list(it.get('params') or []))
                            rows = [dict(r) for r in cur.fetchall()] if cur.description else []
                            results.append({'results': rows, 'success': True, 'meta': {'changes': cur.rowcount, 'duration': 0.1}})
                        handler.conn.commit()
                    except Exception as e:  # noqa: BLE001
                        handler.conn.rollback()
                        errors.append({'code': 7500, 'message': str(e)})
                out = json.dumps({'success': not errors, 'errors': errors, 'messages': [], 'result': results if not errors else []}).encode()
                self.send_response(200)
                self.send_header('content-type', 'application/json')
                self.send_header('content-length', str(len(out)))
                self.end_headers()
                self.wfile.write(out)

        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), H)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.port = self.httpd.server_address[1]

    def close(self):
        self.httpd.shutdown()


@pytest.fixture
def d1_client():
    tmp = tempfile.mkdtemp(prefix='jc_d1_')
    fake = FakeD1(os.path.join(tmp, 'fake.db'))
    os.environ['JC_DB'] = 'd1'
    os.environ['CF_ACCOUNT_ID'] = 'acct'
    os.environ['CF_D1_DATABASE_ID'] = 'db'
    os.environ['CF_API_TOKEN'] = 'tok'
    os.environ['CF_API_BASE'] = f'http://127.0.0.1:{fake.port}'
    os.environ['AI_KEYS'] = ''
    from jc import api, config
    importlib.reload(config)  # CFG تازه با CF_API_BASE همین تست
    mod = importlib.reload(api)
    with TestClient(mod.app) as c:
        yield c, fake
    os.environ['JC_DB'] = 'sqlite'
    os.environ['CF_API_BASE'] = ''
    os.environ['CF_ACCOUNT_ID'] = os.environ['CF_D1_DATABASE_ID'] = os.environ['CF_API_TOKEN'] = ''
    fake.close()


def test_d1_roundtrip(d1_client):
    c, fake = d1_client
    r = c.post('/api/register', json={'num': '111222', 'pass': '1234', 'name': 'کاربر D1', 'device': 'pytest'})
    assert r.status_code == 200, r.text
    tok = {'authorization': 'Bearer ' + r.json()['token']}
    r = c.post('/api/sync', json={'chats': [{'id': 'g1', 'type': 'group', 'title': 'گروه D1', 'members': []}]}, headers=tok)
    assert r.status_code == 200 and r.json()['maps'].get('g1'), r.text
    gid = r.json()['maps']['g1']
    r = c.post('/api/sync', json={'newMsgs': [{'id': 'm1', 'chatId': gid, 'senderId': '111222', 'text': 'سلام D1', 'date': 1}]}, headers=tok)
    assert r.status_code == 200 and r.json()['maps'].get('m1'), r.text
    assert fake.calls > 3
    # داده‌ها واقعاً در «D1» (SQLite جعلی) نوشته شده‌اند
    rows = fake.conn.execute("SELECT data FROM msgs WHERE data LIKE '%سلام D1%'").fetchall()
    assert len(rows) == 1
    rows = fake.conn.execute("SELECT data FROM users WHERE data LIKE '%کاربر D1%'").fetchall()
    assert len(rows) == 1


def test_d1_restart_keeps_data(d1_client):
    """با ری‌استارت (World جدید روی همان پایگاه) همه‌چیز سر جایش است."""
    c, fake = d1_client
    r = c.post('/api/register', json={'num': '333444', 'pass': '1234', 'name': 'ماندگار', 'device': 'pytest'})
    assert r.status_code == 200, r.text
    tok = r.json()['token']
    import time
    for _ in range(20):
        if fake.conn.execute("SELECT count(*) FROM users").fetchone()[0] > 3:
            break
        time.sleep(0.1)
    # World تازه روی همان پایگاه
    from jc import api as mod
    import asyncio
    from jc.world import World
    from jc.store import make_store
    async def reload():
        st = make_store(mod.CFG)
        w = World(st, mod.CFG)
        await w.load()
        return w
    w = asyncio.run(reload())
    assert '333444' in w.users and w.users['333444']['name'] == 'ماندگار'
    assert any(u.get('isAI') for u in w.users.values())
