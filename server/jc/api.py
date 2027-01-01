"""جهان چهارم — سرور پایتون (FastAPI). همهٔ مسیرها با /api و پاسخ JSON."""
from __future__ import annotations

import asyncio
import hmac
import json
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from . import actions
from .ai import AIBrain, en_digits
from .config import CFG
from .rules import can_view, is_banned_user, is_official
from .state import devices_for, history_page, state_delta, state_full, user_view
from .store import make_store
from .sync import Sync
from .util import (ADMIN_ID, AI_ID, DAY, EMBLEM_PRICES, FREE_EMBLEMS, OFFICIAL_ID, PREMIUM_DAYS, SITE_DEFAULTS, SLOT_PRICES, UN_CHANNEL, UN_GROUP, clean_data_url, digits,
                   is_premium, now, pbkdf2, phrase_hash, rand, sha256_hex, token_new, v_name, v_text)
from .world import World, shape_user

log = logging.getLogger('jc.api')


class Ctx:
    __slots__ = ('uid', 'admin', 'ghost', 'h', 'u')

    def __init__(self, uid, admin, ghost, h):
        self.uid, self.admin, self.ghost, self.h = uid, admin, ghost, h
        self.u = None


class Err(Exception):
    def __init__(self, status: int, msg: str):
        super().__init__(msg)
        self.status, self.msg = status, msg


def ok(d=None, **extra):
    out = dict(d or {})
    out.update(extra)
    return JSONResponse(out)


def fail(status: int, msg: str):
    return JSONResponse({'error': msg}, status_code=status)


@asynccontextmanager
async def lifespan(app: FastAPI):
    store = make_store(CFG)
    world = World(store, CFG)
    await world.load()
    app.state.world = world
    app.state.brain = AIBrain(world, CFG)
    app.state.store = store
    app.state.ip_rate = {}
    app.state.tok_rate = {}
    app.state.was_online = set()
    task = asyncio.create_task(sweeper(app))
    try:
        yield
    finally:
        task.cancel()
        try:
            await world.flush()
        except Exception:
            pass
        try:
            await store.close()
        except Exception:
            pass


async def sweeper(app: FastAPI) -> None:
    """کارهای پس‌زمینه: پایان حمله‌ها به‌موقع، نوشتن‌های عقب‌افتاده، حضور."""
    world: World = app.state.world
    last_presence_refresh = now()
    while True:
        try:
            await asyncio.sleep(1.5)
            actions.settle_attacks(world)
            await world.flush()
            # پاک‌سازی جدول‌های نرخ (قدیمی‌تر از ۲ دقیقه) برای جلوگیری از رشد بی‌پایان
            cutoff = time.time() - 120
            for tbl in (app.state.ip_rate, app.state.tok_rate):
                for k in [k for k, v in tbl.items() if v[1] < cutoff]:
                    tbl.pop(k, None)
            # حضور: تغییر وضعیت آنلاین/آفلاین
            online_now = {uid for uid in world.presence if world.online(uid)}
            for uid in online_now - app.state.was_online:
                if uid in world.users:
                    world.log_only('user', uid)
            for uid in app.state.was_online - online_now:
                if uid in world.users:
                    world.log_only('user', uid)
            app.state.was_online = online_now
            if now() - last_presence_refresh > 5 * 60_000:
                last_presence_refresh = now()
                for uid in online_now:
                    if uid in world.users:
                        world.log_only('user', uid)
            # پاک‌سازی نرخ‌ها
            t = time.time()
            for k in list(app.state.ip_rate):
                if t - app.state.ip_rate[k][1] > 120:
                    app.state.ip_rate.pop(k, None)
            for k in list(app.state.tok_rate):
                if t - app.state.tok_rate[k][1] > 120:
                    app.state.tok_rate.pop(k, None)
        except asyncio.CancelledError:
            return
        except Exception as e:
            log.exception('sweeper: %s', e)


app = FastAPI(title='جهان چهارم', lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware('http')
async def mw(request: Request, call_next):
    t0 = time.time()
    world: World = getattr(request.app.state, 'world', None)
    try:
        if request.method == 'OPTIONS':
            return await call_next(request)
        if world:
            world.stats['requests'] += 1
        # اندازهٔ بدنه
        ln = int(request.headers.get('content-length') or 0)
        if ln > CFG.max_body:
            return fail(413, 'درخواست بزرگ‌تر از حد مجاز است')
        # نرخ: IP برای ورود/ثبت‌نام، توکن برای بقیه
        # آخرین مقدار X-Forwarded-For را پروکسی معتبر افزوده است (مقدارهای اول را کلاینت می‌تواند جعل کند)
        xff = [x.strip() for x in request.headers.get('x-forwarded-for', '').split(',') if x.strip()]
        ip = xff[-1] if xff else (request.client.host if request.client else 'local')
        path = request.url.path
        if path in ('/api/login', '/api/register', '/api/verify-phrase') and world:
            rec = request.app.state.ip_rate.get(ip)
            t = time.time()
            if rec and t - rec[1] < 60 and rec[0] >= 20:
                return fail(429, 'تعداد درخواست زیاد است؛ کمی بعد دوباره تلاش کنید')
            request.app.state.ip_rate[ip] = ((rec[0] + 1) if rec and t - rec[1] < 60 else 1, t)
        auth = request.headers.get('authorization', '')
        if auth.startswith('Bearer ') and world:
            h = sha256_hex(auth[7:])
            rec = request.app.state.tok_rate.get(h)
            t = time.time()
            if rec and t - rec[1] < 60 and rec[0] > 600:
                return fail(429, 'تعداد درخواست زیاد است')
            request.app.state.tok_rate[h] = ((rec[0] + 1) if rec and t - rec[1] < 60 else 1, t)
        resp = await call_next(request)
        if world and request.method == 'POST' and path.startswith('/api/') and path not in ('/api/login', '/api/register'):
            try:
                await world.flush()
            except Exception as e:
                log.error('flush after request: %s', e)
        resp.headers['X-Content-Type-Options'] = 'nosniff'
        resp.headers['Referrer-Policy'] = 'no-referrer'
        if CFG.origins:
            origin = request.headers.get('origin')
            if origin in CFG.origins:
                resp.headers['Access-Control-Allow-Origin'] = origin
                resp.headers['Vary'] = 'Origin'
        if path.startswith('/api/'):
            log.info('%s %s %s %.0fms', request.method, path, resp.status_code, (time.time() - t0) * 1000)
        return resp
    except Exception as e:
        log.exception('middleware: %s', e)
        if world:
            world.stats['errors'] += 1
        return fail(500, 'خطای سرور')


@app.exception_handler(Err)
async def err_handler(request: Request, e: Err):
    return fail(e.status, e.msg)


@app.exception_handler(Exception)
async def any_handler(request: Request, e: Exception):
    log.exception('unhandled: %s', e)
    w = getattr(request.app.state, 'world', None)
    if w:
        w.stats['errors'] += 1
    return fail(500, 'خطای سرور')


@app.get('/api/health')
async def health(request: Request):
    w: World = request.app.state.world
    return ok(ok=True, name='جهان چهارم', time=now(), engine=w.store.engine, users=len(w.users), chats=len(w.chats), messages=len(w.msgs), version=w.ver, epoch=w.epoch, ai=CFG.ai_enabled)


# ---------- احراز هویت ----------
def client_ip(request: Request) -> str:
    return request.headers.get('x-forwarded-for', '').split(',')[0].strip() or (request.client.host if request.client else 'local')


def device_of(body: dict) -> str:
    return v_text(body.get('device') or 'دستگاه', 60) or 'دستگاه'


async def json_body(request: Request) -> dict:
    try:
        d = await request.json()
    except Exception:
        raise Err(400, 'درخواست نامعتبر است')
    if not isinstance(d, dict):
        raise Err(400, 'درخواست نامعتبر است')
    return d


def issue_token(world: World, uid: str, device: str, ghost=False, pending=False) -> str:
    tok = token_new()
    h = sha256_hex(tok)
    world.tokens[h] = {'h': h, 'uid': uid, 'device': device, 'ghost': ghost, 'pending': pending, 'created': now(), 'exp': now() + 30 * DAY, 'last': now()}
    world.pending.append(('INSERT INTO tokens(h,uid,device,ghost,pending,created,exp,last) VALUES(?,?,?,?,?,?,?,?)', (h, uid, device, 1 if ghost else 0, 1 if pending else 0, now(), now() + 30 * DAY, now())))
    world.log_only('devices', uid)
    return tok


def auth(request: Request, need: bool = True, pending_ok: bool = False) -> Ctx | None:
    world: World = request.app.state.world
    a = request.headers.get('authorization', '')
    if not a.startswith('Bearer '):
        if need:
            raise Err(401, 'ابتدا وارد شوید')
        return None
    h = sha256_hex(a[7:])
    t = world.tokens.get(h)
    if not t or t.get('exp', 0) < now():
        world.tokens.pop(h, None)
        if need:
            raise Err(401, 'نشست شما پایان یافت؛ دوباره وارد شوید')
        return None
    if t.get('pending') and not pending_ok:
        raise Err(401, 'awaiting-phrase')
    u = world.user(t['uid'])
    if not u:
        raise Err(401, 'حساب پیدا نشد')
    if is_banned_user(u) and not t.get('ghost'):
        raise Err(403, 'این حساب توسط مدیریت مسدود شده است')
    t['last'] = now()
    world.seen(t['uid'])
    if now() + 6 * 3600_000 > (t.get('exp') or 0):  # تمدید 30 روزه؛ نوشتن حداکثر هر 6 ساعت
        t['exp'] = now() + 30 * DAY
        world.pending.append(('UPDATE tokens SET exp=?, last=? WHERE h=?', (t['exp'], now(), h)))
    elif now() - (t.get('last_persist') or 0) > 3600_000:
        t['last_persist'] = now()
        world.pending.append(('UPDATE tokens SET last=? WHERE h=?', (now(), h)))
    c = Ctx(t['uid'], world.is_admin(t['uid']), bool(t.get('ghost')), h)
    c.u = u
    return c


@app.post('/api/register')
async def register(request: Request):
    world: World = request.app.state.world
    b = await json_body(request)
    num = digits(b.get('num'))
    pw = digits(b.get('pass'))
    if not 6 <= len(num) <= 12:
        return fail(400, 'شناسه باید 6 تا 12 رقم باشد')
    if not 4 <= len(pw) <= 12:
        return fail(400, 'رمز باید 4 تا 12 رقم باشد')
    name = v_name(b.get('name'), 40)
    if not name:
        return fail(400, 'نام را وارد کنید')
    if any(u.get('num') == num for u in world.users.values()):
        return fail(400, 'این شناسه قبلاً ثبت شده؛ وارد شوید')
    bio = v_text(b.get('bio') or '', 120)
    avatar = clean_data_url(b.get('avatar'), 'image', 400_000)
    t = now()
    u = shape_user({'id': num, 'num': num, 'name': name, 'bio': bio, 'avatar': avatar, 'emoji': None, 'created': t, 'devicesSeen': True})
    world.users[num] = u
    salt = rand(12)
    world.auth[num] = {'salt': salt, 'hash': pbkdf2(pw, salt), 'it': 100_000}
    world.dirty.add(('user', num))
    for cid in (UN_GROUP, UN_CHANNEL):
        c = world.chat(cid)
        if c and num not in c['members']:
            actions.add_member(world, c, num, None, by_link=(cid == UN_GROUP))
    welcome = str(world.site.get('welcome') or '').replace('{name}', name).replace('{id}', num)
    actions.notify(world, num, 'system', welcome, force=True)
    tok = issue_token(world, num, device_of(b))
    return ok(token=tok, user=user_view(world, num, num, False), version=world.ver, epoch=world.epoch)


def _find_by_num(world: World, num: str):
    for u in world.users.values():
        if u.get('num') == num and u['id'] not in (OFFICIAL_ID, AI_ID):
            return u
    return None


@app.post('/api/login')
async def login(request: Request):
    world: World = request.app.state.world
    b = await json_body(request)
    num = digits(b.get('num'))
    pw = digits(b.get('pass'), 12)
    ip = client_ip(request)
    key = f'{ip}:{num}'
    rec = world.login_fail.get(key)
    if rec and rec[0] >= 10 and now() - rec[1] < 15 * 60_000:
        return fail(429, 'تلاش‌های زیاد؛ 15 دقیقه بعد دوباره امتحان کنید')
    u = _find_by_num(world, num)
    a = world.auth.get(u['id']) if u else None
    good = False
    if u and a and a.get('hash'):
        good = hmac.compare_digest(pbkdf2(pw, a.get('salt', ''), int(a.get('it') or 100_000)), a['hash'])
    if not good:
        world.login_fail[key] = ((rec[0] + 1) if rec else 1, now())
        return fail(401, 'شناسه یا رمز اشتباه است')
    world.login_fail.pop(key, None)
    if is_banned_user(u):
        return fail(403, 'این حساب توسط مدیریت مسدود شده است')
    admin = world.is_admin(u['id'])
    if not admin and u.get('devicesSeen'):
        actions.notify(world, u['id'], 'system', f"🔐 **ورود جدید به حساب شما**\nدستگاه: {device_of(b)}\nزمان: {time.strftime('%Y-%m-%d %H:%M', time.gmtime(now() / 1000))} UTC\nاگر این ورود را انجام نداده‌اید، فوراً رمز عبور را تغییر دهید و نشست‌های دیگر را از بخش «دستگاه‌ها» پایان دهید.")
    u['devicesSeen'] = True
    world.touch('user', u['id'])
    tok = issue_token(world, u['id'], device_of(b), pending=admin)
    return ok(token=tok, user=user_view(world, u['id'], u['id'], admin), version=world.ver, epoch=world.epoch, needPhrase=admin)


@app.post('/api/verify-phrase')
async def verify_phrase(request: Request):
    world: World = request.app.state.world
    b = await json_body(request)
    c = auth(request, pending_ok=True)
    if c.uid != ADMIN_ID or c.ghost:
        return fail(403, 'درخواست نامعتبر است')
    t = world.tokens[c.h]
    if not t.get('pending'):
        return ok(ok=True)
    ip = client_ip(request)
    rec = world.login_fail.get('p:' + ip)
    if rec and rec[0] >= 8 and now() - rec[1] < 10 * 60_000:
        return fail(429, 'تلاش‌های زیاد؛ کمی بعد دوباره')
    p = str(b.get('phrase') or '').strip()
    if not hmac.compare_digest(phrase_hash(p), str(world.site.get('adminPhraseHash') or '')):
        world.login_fail['p:' + ip] = ((rec[0] + 1) if rec else 1, now())
        return fail(403, 'جملهٔ امنیتی اشتباه است')
    world.login_fail.pop('p:' + ip, None)
    t['pending'] = False
    world.pending.append(('UPDATE tokens SET pending=0 WHERE h=?', (c.h,)))
    world.log_only('devices', c.uid)
    return ok(ok=True)


@app.post('/api/logout')
async def logout(request: Request):
    world: World = request.app.state.world
    a = request.headers.get('authorization', '')
    if a.startswith('Bearer '):
        h = sha256_hex(a[7:])
        if world.tokens.pop(h, None):
            world.pending.append(('DELETE FROM tokens WHERE h=?', (h,)))
    return ok(ok=True)


@app.post('/api/password')
async def password(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    if c.ghost or c.admin:
        return fail(403, 'این کار در این حالت ممکن نیست')
    b = await json_body(request)
    a = world.auth.get(c.uid) or {}
    if not hmac.compare_digest(pbkdf2(digits(b.get('old'), 12), a.get('salt', ''), int(a.get('it') or 100_000)), a.get('hash') or ''):
        return fail(403, 'رمز فعلی اشتباه است')
    nw = digits(b.get('nw'), 12)
    if len(nw) < 4:
        return fail(400, 'رمز جدید باید 4 تا 12 رقم باشد')
    salt = rand(12)
    world.auth[c.uid] = {'salt': salt, 'hash': pbkdf2(nw, salt), 'it': 100_000}
    world.dirty.add(('user', c.uid))
    for h in [h for h, t in world.tokens.items() if t['uid'] == c.uid and not t['ghost']]:
        world.tokens.pop(h, None)
    world.pending.append(('DELETE FROM tokens WHERE uid=? AND ghost=0', (c.uid,)))
    tok = issue_token(world, c.uid, 'پس از تغییر رمز')
    actions.notify(world, c.uid, 'system', '🔐 **رمز عبور شما تغییر کرد.**\nاگر این کار را انجام نداده‌اید، فوراً رمز را تغییر دهید و نشست‌های دیگر را از بخش «دستگاه‌ها» پایان دهید.')
    return ok(ok=True, token=tok)


@app.post('/api/delete-account')
async def delete_account(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    if c.ghost or c.admin:
        return fail(403, 'این حساب قابل حذف نیست')
    for h in [h for h, t in world.tokens.items() if t['uid'] == c.uid]:
        world.tokens.pop(h, None)
    actions.delete_account(world, c.uid)
    await world.flush()
    return ok(ok=True)


# ---------- وضعیت ----------
@app.get('/api/state')
async def state(request: Request, since: int = 0, ep: str = ''):
    world: World = request.app.state.world
    c = auth(request)
    actions.settle_attacks(world)
    if since and ep == world.epoch and since <= world.ver:
        return ok(state_delta(world, c.uid, since, c.admin, c.ghost, c.h))
    return ok(state_full(world, c.uid, c.admin, c.ghost, c.h))


@app.get('/api/users/find')
async def users_find(request: Request, q: str = ''):
    """پیدا کردن کاربر فقط با آیدی عددی (با احترام به حریم خصوصی «شناسه»)."""
    world: World = request.app.state.world
    c = auth(request)
    num = digits(q)
    if len(num) < 6:
        return ok({'user': None})
    u = next((x for x in world.users.values() if x.get('num') == num and x['id'] not in (OFFICIAL_ID, AI_ID)), None)
    if not u or not can_view(world, u, 'id', c.uid):
        return ok({'user': None})
    return ok({'user': user_view(world, c.uid, u['id'], c.admin)})


@app.get('/api/chats/{cid}/history')
async def history(request: Request, cid: str, before: str = ''):
    world: World = request.app.state.world
    c = auth(request)
    d = history_page(world, c.uid, cid, str(before or ''), 50, c.admin)
    if 'error' in d:
        return fail(404, d['error'])
    return ok(d)


@app.get('/api/devices')
async def devices(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    if c.ghost:
        return fail(403, 'در حالت روح ممکن نیست')
    return ok(devices=devices_for(world, c.uid, c.h))


def _can_kill(world: World, c: Ctx) -> bool:
    t = world.tokens.get(c.h)
    return bool(t) and now() - (t.get('created') or 0) >= DAY


@app.post('/api/devices/kill')
async def devices_kill(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    if c.ghost:
        return fail(403, 'در حالت روح ممکن نیست')
    if not _can_kill(world, c):
        return fail(403, 'برای امنیت، تا 24 ساعت پس از ورود نمی‌توانید نشست‌های دیگر را پایان دهید')
    b = await json_body(request)
    sid = str(b.get('sid') or '')
    for h, t in list(world.tokens.items()):
        if t['uid'] == c.uid and h != c.h and h.startswith(sid) and not t.get('ghost'):
            world.tokens.pop(h, None)
            world.pending.append(('DELETE FROM tokens WHERE h=?', (h,)))
    world.log_only('devices', c.uid)
    return ok(ok=True, devices=devices_for(world, c.uid, c.h))


@app.post('/api/devices/kill-all')
async def devices_kill_all(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    if c.ghost:
        return fail(403, 'در حالت روح ممکن نیست')
    if not _can_kill(world, c):
        return fail(403, 'برای امنیت، تا 24 ساعت پس از ورود نمی‌توانید نشست‌های دیگر را پایان دهید')
    for h, t in list(world.tokens.items()):
        if t['uid'] == c.uid and h != c.h and not t.get('ghost'):
            world.tokens.pop(h, None)
            world.pending.append(('DELETE FROM tokens WHERE h=?', (h,)))
    world.log_only('devices', c.uid)
    return ok(ok=True, devices=devices_for(world, c.uid, c.h))


# ---------- همگام‌سازی ----------
@app.post('/api/sync')
async def sync(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    actions.settle_attacks(world)
    b = await json_body(request)
    s = Sync(world, request.app.state.brain, c.uid, c.admin, c.ghost)
    ver_before = world.ver
    try:
        if b.get('chats'):
            s.chats(b['chats'])
        if b.get('delChats'):
            s.del_chats(b['delChats'])
        if b.get('newMsgs'):
            s.new_msgs(b['newMsgs'])
        if b.get('chgMsgs'):
            s.chg_msgs(b['chgMsgs'])
        if b.get('delMsgs'):
            s.del_msgs(b['delMsgs'])
        if b.get('users'):
            s.users(b['users'])
        if b.get('folders'):
            s.folders(b['folders'])
        if b.get('uc'):
            s.uc(b['uc'])
        if b.get('reports'):
            s.reports(b['reports'])
        if b.get('site'):
            s.site(b['site'])
    except Exception as e:
        log.exception('sync error: %s', e)
        world.stats['errors'] += 1
        return fail(500, 'خطای سرور در همگام‌سازی')
    # هر پیام تازه‌ای که سرور در این درخواست برای گفتگوهای من ساخت (سیستمی/اعلان/دستیار) بلافاصله برگردانده شود
    from .state import chat_visible, msg_view, unread_count as state_unread
    seen = {m['id'] for m in s.apply['messages']}
    for v, k, i in reversed(world.log):
        if v <= ver_before:
            break
        if k == 'msg' and i not in seen:
            m = world.msgs.get(i)
            ch = world.chats.get(m['chatId']) if m else None
            if m and ch and chat_visible(world, c.uid, ch, c.admin):
                s.apply['messages'].append(msg_view(world, m, ch))
                seen.add(i)
    unread = {}
    for m in s.apply['messages']:
        cid = m['chatId']
        if cid not in unread:
            unread[cid] = state_unread(world, c.uid, cid)
    return ok({'ok': True, 'version': world.ver, 'epoch': world.epoch, 'maps': s.maps, 'apply': s.apply, 'rejected': s.rejected, 'unread': unread})


# ---------- عمل‌های اختصاصی ----------
@app.post('/api/join')
async def join(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    b = await json_body(request)
    from .state import chat_view, message_window, msg_view
    from .util import v_link
    code = v_link(str(b.get('code') or ''))
    chat = next((x for x in world.chats.values() if x['type'] != 'private' and x.get('link') == code), None)
    if not chat:
        return fail(404, 'لینک معتبر نیست')
    if chat.get('banned') and not c.admin:
        return fail(403, 'این گفتگو توسط مدیریت سایت مسدود شده است')
    if c.uid not in chat['members']:
        if any(bd.get('id') == c.uid and (bd.get('until') or 0) > now() for bd in chat.get('bans', [])):
            return fail(403, 'شما از این گفتگو بن شده‌اید')
        actions.add_member(world, chat, c.uid, None, by_link=True)
    return ok({'ok': True, 'chat': chat_view(world, c.uid, chat, c.admin), 'messages': [msg_view(world, m, chat) for m in message_window(world, chat['id'], chat)], 'version': world.ver, 'epoch': world.epoch})


@app.post('/api/attack')
async def attack(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    b = await json_body(request)
    a, err = actions.start_attack(world, c.uid, str(b.get('chatId') or ''), str(b.get('type') or ''))
    if err:
        return fail(403 if 'موجودی' not in err else 400, err)
    await world.flush()
    from .state import attacks_view
    return ok(ok=True, version=world.ver, epoch=world.epoch, user=user_view(world, c.uid, c.uid, c.admin), attacks=attacks_view(world, c.uid, c.admin))


@app.post('/api/shield')
async def shield(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    b = await json_body(request)
    ok_, err = actions.set_shield(world, c.uid, str(b.get('chatId') or ''), bool(b.get('on')))
    if not ok_:
        return fail(403, err)
    from .state import attacks_view, chat_view
    return ok(ok=True, version=world.ver, epoch=world.epoch, chat=chat_view(world, c.uid, world.chat(b['chatId']), c.admin), attacks=attacks_view(world, c.uid, c.admin))


@app.post('/api/attack-stop')
async def attack_stop(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    b = await json_body(request)
    ok_, err = actions.stop_attack(world, c.uid, str(b.get('id') or ''))
    if not ok_:
        return fail(403, err)
    from .state import attacks_view
    return ok(ok=True, version=world.ver, epoch=world.epoch, attacks=attacks_view(world, c.uid, c.admin))


@app.post('/api/buy')
async def buy(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    b = await json_body(request)
    u = world.user(c.uid)
    kind = b.get('kind')
    if kind == 'slot':
        target = b.get('target')
        k = 'groups' if target == 'group' else 'channels' if target == 'channel' else None
        if not k:
            return fail(400, 'نوع نامعتبر است')
        cur = int((u.get('slots') or {}).get(k) or 2)
        price = SLOT_PRICES.get(cur + 1)
        if not price:
            return fail(400, 'به حداکثر ظرفیت رسیده‌اید')
        if not actions.debit(world, c.uid, price, 'slot', f'ظرفیت {cur + 1}'):
            return fail(400, 'موجودی کافی نیست')
        u['slots'][k] = cur + 1
        world.touch('user', c.uid)
        actions.notify(world, c.uid, 'wallet', f"🛒 **خرید ظرفیت {'گروه' if k == 'groups' else 'کانال'}**\nظرفیت شما به {cur + 1} رسید.\n− {price:,} تومان", force=True)
    elif kind == 'emblem':
        eid = str(b.get('target') or '')
        if eid not in FREE_EMBLEMS and eid not in EMBLEM_PRICES:
            return fail(400, 'نماد نامعتبر است')
        if eid not in (u.get('emblems') or []):
            price = 0 if c.admin else EMBLEM_PRICES.get(eid, 0)
            if price and not actions.debit(world, c.uid, price, 'emblem', 'خرید نماد'):
                return fail(400, 'موجودی کافی نیست')
            u.setdefault('emblems', []).append(eid)
            world.touch('user', c.uid)
            if price:
                actions.notify(world, c.uid, 'wallet', f'💠 **نماد خریداری شد** و کنار نام شما نمایش داده می‌شود.\n− {price:,} تومان', force=True)
        u['emblem'] = eid
        world.touch('user', c.uid)
    elif kind == 'premium':
        # خرید پریمیوم با کیف پول: قیمت فقط از تنظیمات سایت (سمت سرور)؛ مدیر سایت رایگان
        price = 0 if c.admin else int(world.site.get('premiumPrice', SITE_DEFAULTS['premiumPrice']))
        if price and not actions.debit(world, c.uid, price, 'premium', f'خرید پریمیوم {PREMIUM_DAYS} روزه'):
            return fail(400, 'موجودی کافی نیست')
        base = max(now(), int(u.get('premiumUntil') or 0))
        u['premiumUntil'] = base + PREMIUM_DAYS * DAY
        world.touch('user', c.uid)
        actions.notify(world, c.uid, 'wallet', f"💎 **پریمیوم فعال شد** (تا {PREMIUM_DAYS} روز دیگر{'؛ روی مدت قبلی اضافه شد' if base > now() else ''}).\nمزیت‌ها: نشان پریمیوم کنار نام، سقف پیام دستیار دو برابر، 2 تومان به‌ازای هر پیام گروه، یک گروه و یک کانال اضافه." + (f"\n− {price:,} تومان" if price else ''), force=True)
    else:
        return fail(400, 'نوع خرید نامعتبر است')
    return ok(ok=True, user=user_view(world, c.uid, c.uid, c.admin), version=world.ver)


# ---------- هوش مصنوعی ----------
def _ai_chat(world: World, uid: str) -> str:
    return actions.private_chat_id(world, AI_ID, uid)


@app.post('/api/ai/ask')
async def ai_ask(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    brain: AIBrain = request.app.state.brain
    b = await json_body(request)
    text = v_text(b.get('text') or '', 4000).strip()
    if not text:
        return fail(400, 'متن خالی است')
    if not CFG.ai_enabled:
        return fail(503, 'دستیار هوشمند فعلاً روی سرور تنظیم نشده است')
    reason = brain.limit_reason(c.uid)
    if reason:
        return fail(429, reason)
    brain.record(c.uid)
    cid = _ai_chat(world, c.uid)
    chat = world.chat(cid)
    hist = []
    for mid in world.chat_msgs.get(cid, [])[-10:]:
        m = world.msgs.get(mid)
        if m and not m.get('svc'):
            hist.append(('user' if m.get('senderId') == c.uid else 'assistant', m.get('text') or ''))
    um = actions.add_msg(world, cid, c.uid, text)
    if b.get('replyTo') and world.msg(str(b.get('replyTo'))):
        um['replyTo'] = str(b['replyTo'])
    st = world.uc.setdefault(c.uid, {}).setdefault(cid, {})
    st['readAt'] = now()
    world.touch('ud', c.uid)
    reply = await brain.answer(c.uid, text, hist)
    from .state import msg_view
    from .state import chat_view
    if reply is None:
        return ok(ok=True, ai=False, reason='دستیار فعلاً در دسترس نیست', messages=[msg_view(world, um, chat)], chat=chat_view(world, c.uid, chat, c.admin), version=world.ver, epoch=world.epoch)
    am = actions.add_msg(world, cid, AI_ID, reply)
    return ok(ok=True, ai=True, messages=[msg_view(world, um, chat), msg_view(world, am, chat)], chat=chat_view(world, c.uid, chat, c.admin), version=world.ver, epoch=world.epoch)


@app.post('/api/ai/translate')
async def ai_translate(request: Request):
    world: World = request.app.state.world
    c = auth(request)
    brain: AIBrain = request.app.state.brain
    b = await json_body(request)
    text = v_text(b.get('text') or '', 4000)
    if not text.strip():
        return fail(400, 'متن خالی است')
    if not CFG.ai_enabled:
        return fail(503, 'ترجمه فعلاً روی سرور تنظیم نشده است')
    reason = brain.limit_reason(c.uid)
    if reason:
        return fail(429, reason)
    brain.record(c.uid)
    out = await brain.translate_en(text)
    if out is None:
        return fail(503, 'ترجمه فعلاً در دسترس نیست؛ کمی بعد دوباره تلاش کنید')
    return ok(ok=True, text=en_digits(out))


# ---------- مدیر سایت ----------
def admin_ctx(request: Request) -> Ctx:
    c = auth(request)
    if not c.admin:
        raise Err(403, 'فقط مدیر سایت')
    return c


@app.post('/api/ghost')
async def ghost(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    target = str(b.get('target') or '')
    u = world.user(target)
    if not u or is_official(u):
        return fail(404, 'کاربر پیدا نشد')
    tok = issue_token(world, target, 'ورود روح مدیر', ghost=True)
    actions.admin_log(world, c.uid, 'ghost', target)
    return ok(ok=True, token=tok, user=user_view(world, target, target, True), version=world.ver, epoch=world.epoch)


@app.post('/api/admin/ban')
async def admin_ban(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    until = b.get('until')
    until = None if until in (None, '', 0, '0') else int(until)
    ok_, msg = actions.admin_ban(world, c.uid, str(b.get('id') or ''), until)
    if not ok_:
        return fail(400, msg)
    return ok(ok=True, message=msg, user=user_view(world, c.uid, str(b.get('id')), True), version=world.ver)


@app.post('/api/admin/restrict')
async def admin_restrict(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    ok_, msg = actions.admin_restrict(world, c.uid, str(b.get('id') or ''), b.get('restrict') or {})
    if not ok_:
        return fail(400, msg)
    return ok(ok=True, message=msg, user=user_view(world, c.uid, str(b.get('id')), True), version=world.ver)


@app.post('/api/admin/deposit')
async def admin_deposit(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    amt = int(b.get('amount') or 0)
    if amt < 0 or amt > 1_000_000_000:
        return fail(400, 'مبلغ نامعتبر است')
    cap = b.get('cap')
    cap = int(cap) if cap is not None else None
    ok_, msg = actions.admin_deposit(world, c.uid, str(b.get('id') or ''), amt, v_text(b.get('note') or '', 200), cap)
    if not ok_:
        return fail(400, msg)
    return ok(ok=True, message=msg, user=user_view(world, c.uid, str(b.get('id')), True), version=world.ver)


@app.post('/api/admin/premium')
async def admin_premium(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    try:
        days = int(b.get('days'))
    except Exception:
        return fail(400, 'تعداد روز نامعتبر است')
    ok_, msg = actions.admin_set_premium(world, c.uid, str(b.get('id') or ''), days)
    if not ok_:
        return fail(400, msg)
    return ok(ok=True, message=msg, user=user_view(world, c.uid, str(b.get('id')), True), version=world.ver)


@app.get('/api/admin/ai-status')
async def admin_ai_status(request: Request):
    """وضعیت هوش مصنوعی برای پنل مدیر — فقط تعداد کلیدها و مدل؛ خود کلیدها هرگز بیرون نمی‌رود."""
    world: World = request.app.state.world
    admin_ctx(request)
    brain = getattr(request.app.state, 'brain', None)
    cfg = brain.cfg if brain else None
    keys = list(cfg.ai_keys) if cfg else []
    dead = len([k for k in keys if brain and k in brain.dead])
    return ok(ok=True, provider='Agnes', model=(cfg.ai_model if cfg else ''), fallback=(cfg.ai_fallback_model if cfg else ''),
              keys=len(keys), dead=dead, base=(cfg.ai_base_url if cfg else ''), calls=int(world.stats.get('ai_calls', 0)), fails=int(world.stats.get('ai_fail', 0)))


@app.post('/api/admin/message')
async def admin_message(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    text = v_text(b.get('text') or '', 2000).strip()
    if not text:
        return fail(400, 'متن خالی است')
    ok_, cid = actions.admin_message(world, c.uid, str(b.get('id') or ''), text)
    if not ok_:
        return fail(400, cid)
    actions.admin_log(world, c.uid, 'message', str(b.get('id')), {'len': len(text)})
    from .state import chat_view
    return ok(ok=True, chat=chat_view(world, c.uid, world.chat(cid), True), version=world.ver)


@app.post('/api/admin/broadcast')
async def admin_broadcast(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    text = v_text(b.get('text') or '', 2000).strip()
    if not text:
        return fail(400, 'متن خالی است')
    n = actions.admin_broadcast(world, c.uid, text, bool(b.get('channel')))
    return ok(ok=True, count=n, version=world.ver)


@app.post('/api/admin/chat')
async def admin_chat(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    ok_, msg = actions.admin_chat_action(world, c.uid, str(b.get('id') or ''), str(b.get('action') or ''))
    if not ok_:
        return fail(400, msg)
    from .state import chat_view
    ch = world.chat(str(b.get('id')))
    return ok(ok=True, message=msg, chat=chat_view(world, c.uid, ch, True) if ch else None, version=world.ver)


@app.post('/api/admin/phrase')
async def admin_phrase(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    ok_, msg = actions.admin_phrase(world, c.uid, str(b.get('phrase') or ''))
    if not ok_:
        return fail(400, msg)
    return ok(ok=True, message=msg)


@app.post('/api/admin/site')
async def admin_site(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    ok_, msg = actions.admin_set_site(world, c.uid, b)
    if not ok_:
        return fail(400, msg)
    return ok(ok=True, message=msg, site={k: v for k, v in world.site.items() if k != 'adminPhraseHash'})


@app.post('/api/admin/report')
async def admin_report(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    rid = str(b.get('id') or '')
    if b.get('action') == 'delete':
        ok_, msg = actions.delete_report(world, c.uid, rid)
    else:
        ok_, msg = actions.resolve_report(world, c.uid, rid)
    if not ok_:
        return fail(400, msg)
    return ok(ok=True, message=msg, version=world.ver)


@app.post('/api/admin/delete-user')
async def admin_delete_user(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    b = await json_body(request)
    tid = str(b.get('id') or '')
    u = world.user(tid)
    if not u or tid in (ADMIN_ID, OFFICIAL_ID, AI_ID):
        return fail(400, 'این حساب قابل حذف نیست')
    for h in [h for h, t in world.tokens.items() if t['uid'] == tid]:
        world.tokens.pop(h, None)
    actions.delete_account(world, tid)
    actions.admin_log(world, c.uid, 'delete-user', tid, {'name': u.get('name')})
    await world.flush()
    return ok(ok=True, message='حساب حذف شد', version=world.ver)


@app.get('/api/admin/stats')
async def admin_stats(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    users = [u for u in world.users.values() if u['id'] not in (OFFICIAL_ID, AI_ID)]
    groups = [x for x in world.chats.values() if x['type'] == 'group']
    channels = [x for x in world.chats.values() if x['type'] == 'channel']
    open_reports = sum(1 for r in world.reports.values() if r.get('status') == 'open')
    return ok(users=len(users), groups=len(groups), channels=len(channels), messages=len(world.msgs), reports=open_reports,
              attacks_running=len(actions.running_attacks(world)), attacks_total=len(world.attacks), online=sum(1 for u in users if world.online(u['id'])),
              balance_total=sum(int((u.get('wallet') or {}).get('balance') or 0) for u in users), tokens=len(world.tokens), engine=world.store.engine,
              uptime_ms=now() - world.boot_at, stats=world.stats, site={k: v for k, v in world.site.items() if k != 'adminPhraseHash'}, log=list(world.admin_log)[:50])


@app.get('/api/admin/export')
async def admin_export(request: Request):
    world: World = request.app.state.world
    c = admin_ctx(request)
    data = {'format': 'jahanchaharom-backup', 'version': 4, 'exported': now(),
            'users': [{**u} for u in world.users.values()],
            'chats': [{**x} for x in world.chats.values()],
            'messages': list(world.msgs.values()), 'reports': list(world.reports.values()),
            'userdata': {uid: {'uc': world.uc.get(uid, {}), 'folders': world.folders.get(uid, [])} for uid in world.users},
            'attacks': list(world.attacks.values()), 'site': {k: v for k, v in world.site.items() if k != 'adminPhraseHash'}}
    body = json.dumps(data, ensure_ascii=False, indent=1)
    actions.admin_log(world, c.uid, 'export', '', {'bytes': len(body)})
    return Response(body, media_type='application/json', headers={'Content-Disposition': 'attachment; filename="jahanchaharom-backup.json"'})


# ---------- CORS ----------
@app.options('/api/{path:path}')
async def cors_options(request: Request, path: str):
    origin = request.headers.get('origin')
    headers = {'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'content-type,authorization', 'Access-Control-Max-Age': '86400'}
    if origin and origin in CFG.origins:
        headers['Access-Control-Allow-Origin'] = origin
        headers['Vary'] = 'Origin'
    return Response('', headers=headers)


# نسخهٔ ثابت برنامه (اختیاری): اگر پوشهٔ static/index.html موجود باشد، کل سایت از همین سرور هم قابل باز شدن است
_static = Path(__file__).resolve().parent.parent / 'static'
if (_static / 'index.html').exists():
    app.mount('/', StaticFiles(directory=str(_static), html=True), name='static')
