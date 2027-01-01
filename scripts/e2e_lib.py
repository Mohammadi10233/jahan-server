"""کیت تست زندهٔ برنامهٔ جهان چهارم — سرور تست محلی + مرورگر واقعی.
   استفاده:  from e2e_lib import Lab ; async with Lab() as lab: ...
   هر Lab یک کپی تازه از پایگاه داده، سرور پایتون روی پورت و یک سرور استاتیک برای فایل برنامه بالا می‌آورد."""
from __future__ import annotations

import asyncio
import functools
import http.server
import json
import os
import pathlib
import shutil
import socket
import subprocess
import sys
import threading
import time

import httpx
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import build as jbuild  # noqa: E402

ADMIN = ('25802580', '08522580', 'دنیا دیگر جای زندگی نیست؛')


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


class Lab:
    def __init__(self, src_db: str = '/tmp/jc_local/real.db', fresh: bool = False, ai_keys: str = '', fast: bool = True):
        self.port = free_port()
        self.static_port = free_port()
        self.base = f'http://127.0.0.1:{self.port}'
        self.web = f'http://127.0.0.1:{self.static_port}/index.html'
        self.dir = pathlib.Path('/tmp/jc_e2e/app')
        self.dir.mkdir(parents=True, exist_ok=True)
        self.db = '/tmp/jc_e2e/lab.db'
        if fresh:
            if os.path.exists(self.db):
                os.remove(self.db)
            src = None
        else:
            src = src_db
        if src:
            shutil.copy(src, self.db)
        self.ai_keys = ai_keys
        self.fast = fast
        self.proc = None
        self.pw = None
        self.browser = None
        self.log = open('/tmp/jc_e2e/lab_server.log', 'w')
        self._ids = 0

    # ---------- سرورها ----------
    async def __aenter__(self):
        env = dict(os.environ, JC_DB='sqlite', JC_SQLITE_PATH=self.db, PORT=str(self.port), JC_TEST_FAST='1' if self.fast else '0',
                   CORS_ORIGINS=f'http://127.0.0.1:{self.static_port}', AI_KEYS=self.ai_keys, LOG_LEVEL='WARNING')
        self.proc = subprocess.Popen([sys.executable, 'run.py'], cwd=str(ROOT / 'server'), env=env, stdout=self.log, stderr=subprocess.STDOUT)
        async with httpx.AsyncClient(timeout=30) as c:
            for _ in range(60):
                try:
                    r = await c.get(self.base + '/api/health')
                    if r.status_code == 200:
                        break
                except Exception:
                    pass
                await asyncio.sleep(0.25)
            else:
                raise RuntimeError('server did not start: ' + open('/tmp/jc_e2e/lab_server.log').read()[-800:])
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(self.dir))
        self.httpd = http.server.ThreadingHTTPServer(('127.0.0.1', self.static_port), handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        # ساخت برنامه با آدرس همین سرور
        (self.dir / 'index.html').write_text(jbuild.build(self.base, False), encoding='utf-8')
        (self.dir / 'local.html').write_text(jbuild.build(None, False), encoding='utf-8')
        # فونت‌های فارسی هم مثل سایت واقعی کنار index.html قرار می‌گیرند
        (self.dir / 'fonts').mkdir(exist_ok=True)
        for f in (ROOT / 'app' / 'fonts').glob('*.woff2'):
            shutil.copy(f, self.dir / 'fonts' / f.name)
        self.pw = await async_playwright().start()
        self.browser = await self.pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        return self

    async def __aexit__(self, *a):
        try:
            await self.browser.close()
        except Exception:
            pass
        try:
            await self.pw.stop()
        except Exception:
            pass
        self.httpd.shutdown()
        self.proc.terminate()
        try:
            self.proc.wait(5)
        except Exception:
            self.proc.kill()
        self.log.close()

    # ---------- API ----------
    async def api(self, path: str, body=None, tok: str | None = None, method: str | None = None):
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.request(method or ('GET' if body is None else 'POST'), self.base + path, json=body, headers={'authorization': 'Bearer ' + tok} if tok else {})
            try:
                return r.status_code, r.json()
            except Exception:
                return r.status_code, {'raw': r.text[:200]}

    def nid(self) -> str:
        """شناسهٔ یکتا برای کاربر تست."""
        self._ids += 1
        return str(71000000 + int(time.time() * 1000) % 10000000 + self._ids)

    async def user(self, name='کاربر تست', pw='1234', num=None):
        num = num or self.nid()
        st, d = await self.api('/api/register', {'num': num, 'pass': pw, 'name': name, 'device': 'api'})
        assert st == 200, d
        return {'num': num, 'pw': pw, 'name': name, 'token': d['token']}

    async def admin_token(self):
        st, d = await self.api('/api/login', {'num': ADMIN[0], 'pass': ADMIN[1], 'device': 'api'})
        assert st == 200, d
        tok = d['token']
        st, d = await self.api('/api/verify-phrase', {'phrase': ADMIN[2]}, tok)
        assert st == 200, d
        return tok

    # ---------- مرورگر ----------
    async def page(self, mobile=True):
        ctx = await self.browser.new_context(viewport={'width': 390, 'height': 800} if mobile else {'width': 1280, 'height': 800},
                                             user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' if mobile else 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0 Safari/537.36',
                                             permissions=['microphone'] if mobile else [])
        pg = await ctx.new_page()
        pg.errors = []
        pg.on('pageerror', lambda e: pg.errors.append(str(e)))
        # خطاهای کنسول؛ پیام «Failed to load resource» برای پاسخ‌های غیر 2xxِ عمدی (تست‌های منفی) حساب نمی‌شود
        pg.on('console', lambda m: pg.errors.append('console.' + m.type + ': ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        await pg.goto(self.web)
        await pg.wait_for_selector('#auth-form', timeout=20000)
        return pg

    async def login(self, pg, u):
        await pg.fill('[name=num]', u['num'])
        await pg.fill('[name=pass]', u['pw'])
        await pg.click('button[type=submit]')
        await pg.wait_for_selector('#chat-list', timeout=20000)
        await pg.wait_for_timeout(600)

    async def open_chat(self, pg, cid):
        """باز کردن گفتگو با شناسه از طریق ناوبری برنامه."""
        await pg.evaluate("cid => nav.reset([{page:'chat', id:cid}])", cid)
        await pg.wait_for_timeout(400)

    async def text(self, pg, sel):
        return (await pg.text_content(sel) or '').strip() if await pg.query_selector(sel) else None

    async def toasts(self, pg):
        return [t.strip() for t in await pg.eval_on_selector_all('.toast', 'els => els.map(e => e.textContent)')]

    def server_errors(self):
        self.log.flush()
        txt = open('/tmp/jc_e2e/lab_server.log').read()
        return [l for l in txt.splitlines() if 'ERROR' in l or 'Traceback' in l or 'unhandled' in l]


async def register_ui(lab, name, pw='1234'):
    num = lab.nid()
    pg = await lab.page()
    await pg.click('[data-mode="register"]')
    await pg.fill('[name=name]', name)
    await pg.fill('[name=num]', num)
    await pg.fill('[name=pass]', pw)
    await pg.click('button[type=submit]')
    await pg.wait_for_selector('#chat-list', timeout=20000)
    await pg.wait_for_timeout(500)
    return {'num': num, 'pw': pw, 'name': name, 'token': await pg.evaluate("syncToken(SYNC.curNum)")}, pg


async def admin_ui(lab):
    pg = await lab.page()
    await pg.fill('[name=num]', ADMIN[0]); await pg.fill('[name=pass]', ADMIN[1]); await pg.click('button[type=submit]')
    await pg.wait_for_selector('#phrase-form', timeout=15000)
    await pg.fill('#phrase-input', ADMIN[2]); await pg.click('#phrase-form button[type=submit]')
    await pg.wait_for_selector('#chat-list', timeout=15000); await pg.wait_for_timeout(600)
    return pg


