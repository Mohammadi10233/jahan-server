#!/usr/bin/env python3
"""ابزار پایگاه داده:
   pull-d1   : خواندن همهٔ ردیف‌های D1 (فقط خواندنی) و ریختن در یک SQLite محلی — برای تست محلی با دادهٔ واقعی
   push-sqlite-to-d1 : (خطرناک) نوشتن محتوای یک SQLite محلی به D1 — فقط برای مهاجرت اولیه با تأیید
   stats     : تعداد ردیف‌ها و حجم تقریبی
   backup    : گرفتن خروجی JSON از دیتابیس (D1 یا SQLite) به یک فایل
   restore   : (خطرناک) بازگرداندن خروجی JSON به دیتابیس
متغیرها: CF_ACCOUNT_ID, CF_D1_DATABASE_ID, CF_API_TOKEN  یا  JC_SQLITE_PATH"""
import argparse
import json
import os
import sqlite3
import sys
import urllib.error
import urllib.request
import pathlib

TABLES = {'kv': ['k', 'v'], 'users': ['id', 'num', 'auth', 'data'], 'tokens': ['h', 'uid', 'device', 'ghost', 'pending', 'created', 'exp'],
          'chats': ['id', 'data'], 'msgs': ['id', 'chat', 'data', 'created'], 'reports': ['id', 'data'], 'userdata': ['uid', 'uc', 'folders'], 'attacks': ['id', 'chat', 'data']}
PK = {'kv': 'k', 'users': 'id', 'tokens': 'h', 'chats': 'id', 'msgs': 'id', 'reports': 'id', 'userdata': 'uid', 'attacks': 'id'}


def cf_query(sql: str, params=()):
    acc, db, tok = os.environ['CF_ACCOUNT_ID'], os.environ['CF_D1_DATABASE_ID'], os.environ['CF_API_TOKEN']
    body = json.dumps({'sql': sql, 'params': list(params)}).encode()
    req = urllib.request.Request(f'https://api.cloudflare.com/client/v4/accounts/{acc}/d1/database/{db}/query', data=body, headers={'Authorization': f'Bearer {tok}', 'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            d = json.load(r)
    except urllib.error.HTTPError as e:
        raise SystemExit(f'D1 HTTP {e.code}: {e.read()[:300].decode("utf-8", "ignore")}')
    if not d.get('success'):
        raise SystemExit('D1 error: ' + json.dumps(d.get('errors'))[:400])
    out = []
    for res in d.get('result') or []:
        out.extend(res.get('results') or [])
    return out


def local_conn():
    path = os.environ.get('JC_SQLITE_PATH', 'data/jahan.db')
    pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(path)
    for name, cols in TABLES.items():
        cols_ = [f'{x} PRIMARY KEY' if x == PK[name] else x for x in cols]
        c.execute(f'CREATE TABLE IF NOT EXISTS {name}({",".join(cols_)})')
    c.execute('CREATE INDEX IF NOT EXISTS msgs_chat ON msgs(chat, created)')
    return c


def cmd_pull(args):
    c = local_conn()
    for t, cols in TABLES.items():
        try:
            rows = cf_query(f'SELECT * FROM {t}')
        except SystemExit as e:
            if 'no such table' in str(e):
                rows = []
            else:
                raise
        if rows:
            c.executemany(f'INSERT OR REPLACE INTO {t}({",".join(cols)}) VALUES({",".join("?" * len(cols))})', [tuple(r.get(k) for k in cols) for r in rows])
        print(f'{t:10s} {len(rows)} rows')
    c.commit()


def cmd_stats(args):
    c = local_conn()
    total = 0
    for t in TABLES:
        n = c.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0]
        size = sum(len(str(x)) for x in c.execute(f'SELECT * FROM {t}').fetchall()) if n else 0
        total += size
        print(f'{t:10s} {n:7d} rows  {size/1024:9.1f} KB')
    print(f'TOTAL data ≈ {total/1024:.1f} KB')


def cmd_backup(args):
    c = local_conn()
    data = {}
    for t in TABLES:
        data[t] = [dict(zip([d[0] for d in c.execute(f'SELECT * FROM {t} LIMIT 0').description], r)) for r in c.execute(f'SELECT * FROM {t}')]
    out = pathlib.Path(args.out)
    out.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    print('backup written:', out, out.stat().st_size, 'bytes')


def cmd_restore(args):
    if input('این عمل همهٔ دادهٔ فعلی را جایگزین می‌کند. بنویسید RESTORE: ').strip() != 'RESTORE':
        raise SystemExit('لغو شد')
    c = local_conn()
    data = json.loads(pathlib.Path(args.file).read_text(encoding='utf-8'))
    for t, cols in TABLES.items():
        c.execute(f'DELETE FROM {t}')
        rows = data.get(t) or []
        c.executemany(f'INSERT INTO {t}({",".join(cols)}) VALUES({",".join("?" * len(cols))})', [tuple(r.get(k) for k in cols) for r in rows])
    c.commit()
    print('restored')


def cmd_push(args):
    """SQLite محلی → D1 (فقط برای مهاجرت اولیه)."""
    if input('این عمل جدول‌های D1 را با دادهٔ محلی جایگزین می‌کند. بنویسید PUSH: ').strip() != 'PUSH':
        raise SystemExit('لغو شد')
    c = local_conn()
    for t, cols in TABLES.items():
        cf_query(f'DELETE FROM {t}')
        rows = c.execute(f'SELECT * FROM {t}').fetchall()
        for i in range(0, len(rows), 40):
            chunk = rows[i:i + 40]
            cf_query(';'.join(f'INSERT INTO {t}({",".join(cols)}) VALUES({",".join("?" * len(cols))})' for _ in chunk), [v for r in chunk for v in r])
        print(t, len(rows))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['pull-d1', 'stats', 'backup', 'restore', 'push-sqlite-to-d1'])
    ap.add_argument('--out', default='backup.json')
    ap.add_argument('--file', default='backup.json')
    a = ap.parse_args()
    {'pull-d1': cmd_pull, 'stats': cmd_stats, 'backup': cmd_backup, 'restore': cmd_restore, 'push-sqlite-to-d1': cmd_push}[a.cmd](a)
