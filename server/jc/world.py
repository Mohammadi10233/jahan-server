"""حافظهٔ برنامه (World): همهٔ داده‌ها در حافظه + نوشتن پشت‌سرهم در پایگاه داده.
   - خواندن‌ها (نظرسنجی، وضعیت) همیشه از حافظه → فوری و بدون هزینهٔ پایگاه داده
   - هر درخواست نوشتن، در پایان یک batch تراکنشی می‌نویسد (SQLite یا D1)
   - حضور/آخرین بازدید فقط در حافظه است (نوشتن مداوم ندارد)"""
from __future__ import annotations

import asyncio
import copy
import json
import logging
import random
import re
import secrets
import time
from collections import defaultdict, deque

from .config import Config
from .store import dumps, loads
from .util import (ADMIN_ID, AI_ID, FREE_EMBLEMS, OFFICIAL_ID, SITE_DEFAULTS, UN_CHANNEL, UN_GROUP,
                   clean_data_url, now, pbkdf2, rand, sha256_hex)

log = logging.getLogger('jc.world')
SEQ_BLOCK = 200
ONLINE_MS = 15_000


# ---------- شکل پیش‌فرض موجودیت‌ها (بدون حذف هیچ فیلد موجود) ----------
def shape_user(u: dict) -> dict:
    u.setdefault('id', '')
    u.setdefault('num', '')
    u.setdefault('name', 'کاربر')
    u.setdefault('bio', '')
    u.setdefault('avatar', None)
    u.setdefault('emoji', None)
    u.setdefault('created', 0)
    u.setdefault('banned', False)
    u.setdefault('settings', {})
    if u.get('isAI'):
        u.setdefault('online', True)
        return u
    p = u.setdefault('privacy', {})
    for k in ('id', 'add', 'msg', 'photo', 'bio'):
        p.setdefault(k, 'all')
        x = p.get(k + 'X', [])
        p[k + 'X'] = [str(i) for i in x] if isinstance(x, list) else []
    w = u.setdefault('wallet', {})
    w['balance'] = int(w.get('balance') or 0)
    w['tx'] = [t for t in w.get('tx') or [] if isinstance(t, dict)][:300]
    s = u.setdefault('slots', {})
    s.setdefault('groups', 2)
    s.setdefault('channels', 2)
    u.setdefault('fullWins', 0)
    u.setdefault('attackBanUntil', 0)
    u.setdefault('shameUntil', 0)
    u.setdefault('ranksClaimed', [])
    r = u.setdefault('restrict', {})
    for k in ('msg', 'attack', 'create', 'earn'):
        r.setdefault(k, 0)
    u.setdefault('earnCap', None)
    u.setdefault('blocked', [])
    if not isinstance(u['blocked'], list):
        u['blocked'] = []
    u.setdefault('notif', {})
    em = u.setdefault('emblems', list(FREE_EMBLEMS))
    if not isinstance(em, list):
        em = list(FREE_EMBLEMS)
    for f in FREE_EMBLEMS:
        if f not in em:
            em.append(f)
    u['emblems'] = em
    u.setdefault('emblem', None)
    u.setdefault('devicesSeen', False)
    if u.get('avatar') and not clean_data_url(u['avatar'], 'image', 400_000):
        u['avatar'] = None
    return u


def shape_chat(c: dict) -> dict:
    c.setdefault('id', '')
    c.setdefault('type', 'group')
    c.setdefault('title', '')
    c.setdefault('about', '')
    c.setdefault('avatar', None)
    c.setdefault('emblem', None)
    c.setdefault('sign', None)
    c.setdefault('members', [])
    c['members'] = [str(m) for m in c['members'] if m]
    c.setdefault('admins', [])
    c.setdefault('perms', {})
    c.setdefault('mutes', {})
    c.setdefault('bans', [])
    c.setdefault('titles', {})
    c.setdefault('owner', None)
    c.setdefault('created', 0)
    c.setdefault('link', rand(15))
    c.setdefault('locked', False)
    c.setdefault('hiddenMembers', False)
    c.setdefault('comments', False)
    c.setdefault('shieldUntil', 0)
    c.setdefault('attacked', None)
    c.setdefault('noAttack', False)
    c.setdefault('pinned', None)
    c.setdefault('banned', False)
    c.setdefault('bannedBy', None)
    c['admins'] = [a for a in c['admins'] if a != c.get('owner')]
    if c.get('avatar') and not clean_data_url(c['avatar'], 'image', 900_000):
        c['avatar'] = None
    return c


class World:
    def __init__(self, store, cfg: Config):
        self.store = store
        self.cfg = cfg
        self.epoch = secrets.token_hex(4)
        self.ver = 1
        self.log: deque[tuple[int, str, str]] = deque(maxlen=200_000)
        self.users: dict[str, dict] = {}
        self.auth: dict[str, dict] = {}
        self.chats: dict[str, dict] = {}
        self.msgs: dict[str, dict] = {}
        self.chat_msgs: dict[str, list[str]] = defaultdict(list)
        self.comment_counts: dict[str, dict[str, int]] = defaultdict(dict)
        self.reports: dict[str, dict] = {}
        self.report_order: list[str] = []
        self.uc: dict[str, dict] = {}
        self.folders: dict[str, list] = {}
        self.tokens: dict[str, dict] = {}
        self.kv: dict = {}
        self.attacks: dict[str, dict] = {}
        self.attack_order: list[str] = []
        self.seq = 0
        self.seq_end = 0
        self.presence: dict[str, int] = {}
        self.ai_use: dict[str, list[int]] = defaultdict(list)
        self.login_fail: dict[str, tuple[int, int]] = {}
        self.admin_log: deque[dict] = deque(maxlen=500)
        self.dirty: set[tuple[str, str]] = set()
        self.pending: list[tuple[str, tuple]] = []
        self.attack_dirty_at: dict[str, int] = {}
        self._flush_lock = asyncio.Lock()
        self.boot_at = now()
        self.stats = {'requests': 0, 'writes': 0, 'errors': 0, 'ai_calls': 0, 'ai_fail': 0, 'started': self.boot_at}

    # ================= بارگذاری =================
    async def load(self) -> None:
        t0 = time.time()
        await self.store.init()
        rows = await self.store.fetch('SELECT k, v FROM kv')
        for r in rows:
            self.kv[r['k']] = loads(r['v']) if r['v'] is not None else None
            if self.kv[r['k']] is None and r['v'] not in (None, 'null'):
                self.kv[r['k']] = r['v']
        for r in await self.store.fetch('SELECT id, num, auth, data FROM users'):
            u = loads(r['data']) or {}
            u['id'] = r['id']
            u['num'] = r['num'] or u.get('num') or ''
            self.users[r['id']] = shape_user(u)
            a = loads(r['auth'])
            self.auth[r['id']] = a if isinstance(a, dict) else {}
        for r in await self.store.fetch('SELECT id, data FROM chats'):
            c = loads(r['data']) or {}
            c['id'] = r['id']
            self.chats[r['id']] = shape_chat(c)
        # پیام‌ها: صفحه‌بندی بر اساس rowid تا حافظه و اندازهٔ پاسخ کنترل شود
        last = 0
        while True:
            rows = await self.store.fetch('SELECT rowid AS rid, id, chat, data, created FROM msgs WHERE rowid > ? ORDER BY rowid LIMIT 5000', (last,))
            if not rows:
                break
            for r in rows:
                m = loads(r['data']) or {}
                m['id'] = r['id']
                m['chatId'] = r['chat'] or m.get('chatId')
                m.setdefault('date', r['created'] or now())
                self.msgs[r['id']] = m
                self.chat_msgs[m['chatId']].append(r['id'])
                if m.get('commentTo'):
                    cc = self.comment_counts[m['chatId']]
                    cc[m['commentTo']] = cc.get(m['commentTo'], 0) + 1
                last = r['rid']
        for r in await self.store.fetch('SELECT id, data FROM reports'):
            rep = loads(r['data']) or {}
            rep['id'] = r['id']
            self.reports[r['id']] = rep
            self.report_order.append(r['id'])
        self.report_order.sort(key=lambda i: (self.reports[i].get('date') or 0))
        for r in await self.store.fetch('SELECT uid, uc, folders FROM userdata'):
            uc = loads(r['uc']) or {}
            self.uc[r['uid']] = uc if isinstance(uc, dict) else {}
            fo = loads(r['folders']) or []
            self.folders[r['uid']] = fo if isinstance(fo, list) else []
        for r in await self.store.fetch('SELECT h, uid, device, ghost, pending, created, exp FROM tokens'):
            r['ghost'] = bool(r['ghost'])
            r['pending'] = bool(r['pending'])
            r['last'] = r.get('last') or r['created'] or 0
            self.tokens[r['h']] = r
        for r in await self.store.fetch('SELECT id, chat, data FROM attacks'):
            a = loads(r['data']) or {}
            a['id'] = r['id']
            a['chatId'] = r['chat'] or a.get('chatId')
            self.attacks[r['id']] = a
            self.attack_order.append(r['id'])
        await self._migrate_legacy()
        await self._seed_if_empty()
        self.site = dict(SITE_DEFAULTS)
        s = self.kv.get('site')
        if isinstance(s, dict):
            self.site.update(s)
        self.seq = int(self.kv.get('seq_block') or 0)
        if not self.seq:
            self.seq = int(self.kv.get('seq') or 100)
            self.seq_end = self.seq + SEQ_BLOCK
            self.pending.append(('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', ('seq_block', dumps(self.seq_end))))
        else:
            self.seq_end = self.seq
        for al in await self.store.fetch('SELECT id, actor, action, target, info, created FROM admin_log ORDER BY id DESC LIMIT 300'):
            self.admin_log.appendleft({'actor': al['actor'], 'action': al['action'], 'target': al['target'], 'info': loads(al['info']), 'created': al['created']})
        # نشانه‌های قدیمی با فرمت قدیمی → فرمت جدید xxxxx.xxxxx.xxxxx
        await self.flush()
        log.info('loaded users=%d chats=%d msgs=%d tokens=%d attacks=%d in %.1fs', len(self.users), len(self.chats), len(self.msgs), len(self.tokens), len(self.attacks), time.time() - t0)

    async def _migrate_legacy(self) -> None:
        # حملات قدیمی که در kv بودند → جدول
        legacy = self.kv.get('attacks')
        if isinstance(legacy, list) and legacy:
            for a in legacy:
                if isinstance(a, dict) and a.get('id') and a['id'] not in self.attacks:
                    a.setdefault('chatId', '')
                    self.attacks[a['id']] = a
                    self.attack_order.append(a['id'])
                    self.dirty.add(('attack', a['id']))
        if 'attacks' in self.kv and self.kv['attacks'] != []:
            self.kv['attacks'] = []
            self.dirty.add(('kv', 'attacks'))
        # لینک‌های قدیمی
        used = set()
        for c in self.chats.values():
            if c['type'] == 'private':
                continue
            if not re.fullmatch(r'[a-z]{15}', str(c.get('link') or '')):
                while True:
                    nl = rand(15)
                    if nl not in used:
                        break
                c['link'] = nl
                self.dirty.add(('chat', c['id']))
            used.add(c['link'])

    async def _seed_if_empty(self) -> None:
        if self.users.get(ADMIN_ID):
            return
        t = now()
        admin = shape_user({'id': ADMIN_ID, 'num': ADMIN_ID, 'name': 'مدیر جهان چهارم', 'bio': 'مدیریت برنامهٔ جهان چهارم', 'emoji': '🛡️', 'created': t})
        admin['emblems'] = list(dict.fromkeys(FREE_EMBLEMS + ['crown', 'diamond', 'rocket', 'dragon', 'trophy', 'ring']))
        self.users[ADMIN_ID] = admin
        salt = rand(12)
        self.auth[ADMIN_ID] = {'salt': salt, 'hash': pbkdf2('08522580', salt), 'it': 100_000}
        self.pending.append(('INSERT INTO users(id,num,auth,data) VALUES(?,?,?,?)', (ADMIN_ID, ADMIN_ID, dumps(self.auth[ADMIN_ID]), dumps(admin))))
        self.users[OFFICIAL_ID] = shape_user({'id': OFFICIAL_ID, 'num': '', 'name': 'جهان چهارم', 'bio': 'مرکز اعلان‌های جهان چهارم — همهٔ اعلان‌های برنامه اینجا نمایش داده می‌شوند', 'emoji': '🌐', 'isOfficial': True})
        self.users[AI_ID] = shape_user({'id': AI_ID, 'num': '', 'name': 'دستیار هوشمند', 'bio': 'دستیار رسمی جهان چهارم؛ پاسخگوی سؤالات شما و مجری دستورات گروه‌ها', 'emoji': '🤖', 'isAI': True})
        for uid in (OFFICIAL_ID, AI_ID):
            self.auth[uid] = {}
            self.pending.append(('INSERT INTO users(id,num,auth,data) VALUES(?,?,?,?)', (uid, '', dumps({}), dumps(self.users[uid]))))
        for cid, typ, title, about in ((UN_CHANNEL, 'channel', 'سازمان ملل', 'کانال رسمی جهان چهارم — اخبار و اطلاعیه‌ها'), (UN_GROUP, 'group', 'سازمان ملل', 'گروه رسمی جهان چهارم')):
            c = shape_chat({'id': cid, 'type': typ, 'title': title, 'about': about, 'members': [ADMIN_ID, OFFICIAL_ID], 'owner': ADMIN_ID, 'created': t})
            self.chats[cid] = c
            self.dirty.add(('chat', cid))
        self.kv['site'] = {'adminPhraseHash': sha256_hex('phrase:دنیا دیگر جای زندگی نیست؛'), 'welcome': SITE_DEFAULTS['welcome'], 'earnCap': 4, 'aiPerMin': 3, 'aiPerDay': 90, 'premiumPrice': SITE_DEFAULTS['premiumPrice']}
        self.dirty.add(('kv', 'site'))
        self.dirty.add(('kv', 'seeded'))
        self.kv['seeded'] = 1
        log.info('seeded fresh database')

    # ================= نسخه و ثبت تغییر =================
    def touch(self, kind: str, ident: str, persist: bool = True) -> None:
        self.ver += 1
        self.log.append((self.ver, kind, str(ident)))
        if persist:
            self.dirty.add((kind, str(ident)))

    def log_only(self, kind: str, ident: str) -> None:
        self.ver += 1
        self.log.append((self.ver, kind, str(ident)))

    def changes_since(self, since: int) -> list[tuple[str, str]]:
        if since >= self.ver:
            return []
        out, seen = [], set()
        for v, k, i in reversed(self.log):
            if v <= since:
                break
            key = (k, i)
            if key in seen:
                continue
            seen.add(key)
            out.append((k, i))
        return out

    def next_seq(self) -> int:
        if self.seq >= self.seq_end:
            self.seq_end = self.seq + SEQ_BLOCK
            self.pending.append(('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', ('seq_block', dumps(self.seq_end))))
        self.seq += 1
        return self.seq

    # ================= نوشتن =================
    def _row(self, kind: str, ident: str):
        if kind == 'user':
            u = self.users.get(ident)
            if u is None:
                return None
            return ('INSERT INTO users(id,num,auth,data) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET num=excluded.num, auth=excluded.auth, data=excluded.data',
                    (ident, u.get('num') or '', dumps(self.auth.get(ident) or {}), dumps(u)))
        if kind == 'chat':
            c = self.chats.get(ident)
            if c is None:
                return None
            return ('INSERT INTO chats(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data', (ident, dumps(c)))
        if kind == 'msg':
            m = self.msgs.get(ident)
            if m is None:
                return None
            return ('INSERT INTO msgs(id,chat,data,created) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET chat=excluded.chat, data=excluded.data, created=excluded.created',
                    (ident, m.get('chatId') or '', dumps(m), int(m.get('date') or 0)))
        if kind == 'report':
            r = self.reports.get(ident)
            if r is None:
                return None
            return ('INSERT INTO reports(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data', (ident, dumps(r)))
        if kind == 'attack':
            a = self.attacks.get(ident)
            if a is None:
                return None
            return ('INSERT INTO attacks(id,chat,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET chat=excluded.chat, data=excluded.data', (ident, a.get('chatId') or '', dumps(a)))
        if kind == 'ud':
            return ('INSERT INTO userdata(uid,uc,folders) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET uc=excluded.uc, folders=excluded.folders',
                    (ident, dumps(self.uc.get(ident) or {}), dumps(self.folders.get(ident) or [])))
        if kind == 'kv':
            return ('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', (ident, dumps(self.kv.get(ident))))
        return None

    async def flush(self) -> None:
        if not self.dirty and not self.pending:
            return
        async with self._flush_lock:
            stmts, self.pending = self.pending, []
            snap, self.dirty = self.dirty, set()
            for kind, ident in snap:
                st = self._row(kind, ident)
                if st:
                    stmts.append(st)
            if not stmts:
                return
            try:
                await self.store.write(stmts)
                self.stats['writes'] += len(stmts)
            except Exception as e:
                # در نوشتن مجدد تلاش می‌شود؛ حافظه منبع نمایش است تا نوشتن موفق شود
                self.pending = stmts + self.pending
                self.dirty |= snap
                log.error('flush failed (%d stmts): %s', len(stmts), e)
                self.stats['errors'] += 1

    # ================= حضور =================
    def seen(self, uid: str) -> None:
        self.presence[uid] = now()

    def online(self, uid: str) -> bool:
        if uid == AI_ID:
            return True
        t = self.presence.get(uid)
        return bool(t) and now() - t < ONLINE_MS

    def last_seen(self, uid: str) -> int:
        return self.presence.get(uid, 0)

    # ================= ابزارهای موجودیت =================
    def user(self, uid: str):
        u = self.users.get(uid)
        return u

    def chat(self, cid: str):
        return self.chats.get(cid)

    def msg(self, mid: str):
        return self.msgs.get(mid)

    def my_chats(self, uid: str, admin: bool = False) -> list[dict]:
        if admin:
            return list(self.chats.values())
        return [c for c in self.chats.values() if uid in c['members'] or c['id'] in (UN_CHANNEL, UN_GROUP)]

    def is_admin(self, uid: str) -> bool:
        return uid == self.cfg.admin_id

    def public_user(self, uid: str) -> dict:
        u = self.users.get(uid)
        return u if u and not u.get('deleted') else None
