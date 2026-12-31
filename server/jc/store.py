"""لایهٔ ذخیره‌سازی — دو پیاده‌سازی با یک رابط:
   SQLiteStore: فایل محلی (تست، سرور شخصی، VPS)
   D1Store:     پایگاه دادهٔ Cloudflare D1 از طریق REST API (همان دیتابیس فعلی سایت)
   هیچ منطقی از برنامه این‌جا نیست؛ فقط اجرای دستور و خواندن ردیف."""
from __future__ import annotations

import asyncio
import json
import logging
import sqlite3
import time
from pathlib import Path

import httpx

log = logging.getLogger('jc.store')

SCHEMA = [
    'CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)',
    'CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, num TEXT, auth TEXT, data TEXT)',
    'CREATE TABLE IF NOT EXISTS tokens(h TEXT PRIMARY KEY, uid TEXT, device TEXT, ghost INTEGER DEFAULT 0, pending INTEGER DEFAULT 0, created INTEGER, exp INTEGER)',
    'CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY, data TEXT)',
    'CREATE TABLE IF NOT EXISTS msgs(id TEXT PRIMARY KEY, chat TEXT, data TEXT, created INTEGER)',
    'CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, data TEXT)',
    'CREATE TABLE IF NOT EXISTS changes(v INTEGER PRIMARY KEY AUTOINCREMENT, k TEXT, id TEXT)',
    'CREATE TABLE IF NOT EXISTS userdata(uid TEXT PRIMARY KEY, uc TEXT, folders TEXT)',
    'CREATE INDEX IF NOT EXISTS msgs_chat ON msgs(chat, created)',
]
# ستون‌ها/جدول‌های تازه (برای دیتابیس قدیمی بدون حذف هیچ چیزی)
MIGRATIONS = [
    ('tokens', 'last', 'ALTER TABLE tokens ADD COLUMN last INTEGER DEFAULT 0'),
]
EXTRA_TABLES = [
    'CREATE TABLE IF NOT EXISTS attacks(id TEXT PRIMARY KEY, chat TEXT, data TEXT)',
    'CREATE TABLE IF NOT EXISTS admin_log(id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, action TEXT, target TEXT, info TEXT, created INTEGER)',
]


def dumps(o) -> str:
    return json.dumps(o, ensure_ascii=False, separators=(',', ':'))


def loads(s):
    if s is None:
        return None
    try:
        return json.loads(s)
    except Exception:
        return None


class SQLiteStore:
    engine = 'sqlite'

    def __init__(self, path: str):
        self.path = path
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = asyncio.Lock()
        self.conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute('PRAGMA journal_mode=WAL')
        self.conn.execute('PRAGMA synchronous=NORMAL')
        self.conn.execute('PRAGMA busy_timeout=5000')

    async def init(self):
        async with self._lock:
            await asyncio.to_thread(self._init_sync)

    def _init_sync(self):
        for s in SCHEMA + EXTRA_TABLES:
            self.conn.execute(s)
        cols = {r['name'] for r in self.conn.execute('PRAGMA table_info(tokens)')}
        for _, col, stmt in MIGRATIONS:
            if col not in cols:
                self.conn.execute(stmt)

    async def fetch(self, sql: str, params: tuple = ()) -> list[dict]:
        def run():
            cur = self.conn.execute(sql, params)
            return [dict(r) for r in cur.fetchall()]
        return await asyncio.to_thread(run)

    async def fetch_one(self, sql: str, params: tuple = ()) -> dict | None:
        rows = await self.fetch(sql, params)
        return rows[0] if rows else None

    async def write(self, stmts: list[tuple[str, tuple]]) -> None:
        """همهٔ دستورها در یک تراکنش."""
        if not stmts:
            return
        async with self._lock:
            await asyncio.to_thread(self._write_sync, stmts)

    def _write_sync(self, stmts):
        for attempt in range(3):
            try:
                self.conn.execute('BEGIN IMMEDIATE')
                for sql, params in stmts:
                    self.conn.execute(sql, params)
                self.conn.execute('COMMIT')
                return
            except sqlite3.OperationalError as e:
                try:
                    self.conn.execute('ROLLBACK')
                except Exception:
                    pass
                if attempt == 2:
                    raise
                log.warning('sqlite retry: %s', e)
                time.sleep(0.2 * (attempt + 1))

    async def close(self):
        self.conn.close()


class D1Store:
    """Cloudflare D1 با REST API — هر write یک درخواست (batch تراکنشی)."""
    engine = 'd1'

    def __init__(self, account_id: str, database_id: str, api_token: str, api_base: str = 'https://api.cloudflare.com/client/v4'):
        if not (account_id and database_id and api_token):
            raise RuntimeError('برای JC_DB=d1 متغیرهای CF_ACCOUNT_ID، CF_D1_DATABASE_ID و CF_API_TOKEN لازم است')
        self.url = f'{api_base.rstrip("/")}/accounts/{account_id}/d1/database/{database_id}'
        self.headers = {'Authorization': f'Bearer {api_token}', 'content-type': 'application/json'}
        self.client = httpx.AsyncClient(timeout=40, headers=self.headers)
        self.last_meta = {}

    async def init(self):
        for s in SCHEMA + EXTRA_TABLES:
            await self.write([(s, ())])
        cols = await self.fetch("SELECT name FROM pragma_table_info('tokens')")
        names = {r['name'] for r in cols}
        for _, col, stmt in MIGRATIONS:
            if col not in names:
                await self.write([(stmt, ())])

    async def _call(self, body: list | dict) -> list[dict]:
        r = await self.client.post(self.url + '/query', json=body)
        try:
            d = r.json()
        except Exception:
            raise RuntimeError(f'D1 پاسخ نامعتبر: HTTP {r.status_code}')
        if not d.get('success'):
            errs = d.get('errors') or []
            raise RuntimeError('D1: ' + '; '.join(str(e.get('message') or e) for e in errs)[:300])
        out = []
        for res in d.get('result') or []:
            out.extend(res.get('results') or [])
            if res.get('meta'):
                self.last_meta = res['meta']
        return out

    async def fetch(self, sql: str, params: tuple = ()) -> list[dict]:
        for attempt in range(3):
            try:
                return await self._call({'sql': sql, 'params': list(params)})
            except RuntimeError as e:
                msg = str(e)
                # ستون ناموجود = جدول قدیمی؛ بدون تکرار گزارش شود
                if 'no such column' in msg or 'no such table' in msg:
                    raise
                if attempt == 2:
                    raise
                await asyncio.sleep(0.4 * (attempt + 1))
        return []

    async def fetch_one(self, sql: str, params: tuple = ()) -> dict | None:
        rows = await self.fetch(sql, params)
        return rows[0] if rows else None

    _sem = None

    async def write(self, stmts: list[tuple[str, tuple]]) -> None:
        if not stmts:
            return
        # REST رسمی D1 فقط یک دستور با پارامتر در هر درخواست می‌پذیرد (آرایه رد می‌شود)؛
        # دستورها با هم‌زمانی محدود و تکرار در خطا ارسال می‌شوند.
        if self._sem is None:
            self._sem = asyncio.Semaphore(6)

        async def one(s: str, p: tuple) -> bool:
            async with self._sem:
                for attempt in range(4):
                    try:
                        await self._call({'sql': s, 'params': list(p)})
                        return True
                    except Exception:
                        if attempt == 3:
                            return False
                        await asyncio.sleep(0.5 * (attempt + 1))
            return False
        results = await asyncio.gather(*(one(s, p) for s, p in stmts))
        if not all(results):
            raise RuntimeError('D1: نوشتن برخی از دستورها ناموفق بود')

    async def close(self):
        await self.client.aclose()


def make_store(cfg):
    if cfg.db_mode == 'd1':
        return D1Store(cfg.cf_account_id, cfg.cf_d1_database_id, cfg.cf_api_token, getattr(cfg, 'cf_api_base', 'https://api.cloudflare.com/client/v4'))
    return SQLiteStore(cfg.sqlite_path)
