"""ساخت وضعیت برای هر کاربر — فقط داده‌ای که آن کاربر مجاز است ببیند؛ پیام‌ها پنجره‌ای (آخرین N پیام)."""
from __future__ import annotations

from .rules import can_manage, can_view, is_official
from .util import AI_ID, OFFICIAL_ID, now

WINDOW = 50
PUBLIC_SITE = ('welcome', 'earnCap', 'aiPerMin', 'aiPerDay', 'premiumPrice')


def read_at(world, uid: str, cid: str) -> int:
    return int(((world.uc.get(uid) or {}).get(cid) or {}).get('readAt') or 0)


def cleared_at(world, uid: str, cid: str) -> int:
    return int(((world.uc.get(uid) or {}).get(cid) or {}).get('clearedAt') or 0)


def user_view(world, viewer: str, uid: str, admin: bool) -> dict | None:
    u = world.users.get(uid)
    if not u:
        return None
    if uid == viewer or admin:
        o = dict(u)
        o['online'] = True if uid == viewer else world.online(uid)
        o['lastSeen'] = now() if uid == viewer else world.last_seen(uid)
        if admin and uid != viewer:
            o['online'] = world.online(uid)
        o.pop('auth', None)
        return o
    st = u.get('settings') or {}
    o = {
        'id': uid, 'num': u.get('num', '') if can_view(world, u, 'id', viewer) else '', 'name': u.get('name', ''), 'emoji': u.get('emoji'),
        'emblem': u.get('emblem'), 'isAI': bool(u.get('isAI')), 'isOfficial': bool(u.get('isOfficial')), 'created': u.get('created', 0),
        'avatar': u.get('avatar') if can_view(world, u, 'photo', viewer) else None,
        'bio': u.get('bio', '') if can_view(world, u, 'bio', viewer) else '',
        'allow': {k: can_view(world, u, k, viewer) for k in ('id', 'add', 'msg', 'photo', 'bio')},
        'online': world.online(uid), 'lastSeen': world.last_seen(uid) if st.get('lastSeen', True) else 0,
        'fullWins': u.get('fullWins', 0), 'shameUntil': u.get('shameUntil', 0), 'settings': {'lastSeen': st.get('lastSeen', True)},
    }
    return o


def chat_view(world, viewer: str, c: dict, admin: bool) -> dict:
    o = {k: v for k, v in c.items() if k not in ('bannedBy',)}
    manage = admin or can_manage(world, c, viewer)
    hidden = (c['type'] == 'channel' and not manage) or (c.get('hiddenMembers') and not manage)
    o['memberCount'] = len(c['members'])
    o['onlineCount'] = sum(1 for m in c['members'] if world.online(m) and m != AI_ID)
    if hidden:
        o['members'] = [viewer] if viewer in c['members'] else []
        o['membersHidden'] = True
        o['admins'] = [a for a in c.get('admins', []) if a == viewer]
        o['perms'] = {}
        o['titles'] = {}
        o['mutes'] = {k: v for k, v in (c.get('mutes') or {}).items() if k == viewer}
    else:
        o['members'] = list(c['members'])
    return o


def chat_visible(world, viewer: str, c: dict, admin: bool) -> bool:
    if admin:
        return True
    if c.get('banned') and c.get('owner') != viewer:
        return False
    return viewer in c['members'] or c['id'] in ('c_un_channel', 'c_un_group')


def msg_view(world, m: dict, c: dict) -> dict:
    o = dict(m)
    cid = m['chatId']
    if c['type'] == 'channel':
        cnt = 0
        for uid in c['members']:
            if read_at(world, uid, cid) >= m['date']:
                cnt += 1
        o['views'] = []
        o['viewCount'] = cnt
    else:
        rb = []
        for uid in c['members']:
            if uid != m.get('senderId') and read_at(world, uid, cid) >= m['date']:
                rb.append(uid)
        o['readBy'] = rb
    if c['type'] == 'channel' and c.get('comments'):
        o['cc'] = world.comment_counts.get(cid, {}).get(m['id'], 0)
    return o


def unread_count(world, uid: str, cid: str) -> int:
    st = (world.uc.get(uid) or {}).get(cid) or {}
    since = max(int(st.get('readAt') or 0), int(st.get('clearedAt') or 0))
    n = 0
    for mid in reversed(world.chat_msgs.get(cid, [])):
        m = world.msgs.get(mid)
        if not m or m.get('date', 0) <= since:
            break
        if m.get('senderId') != uid and not m.get('svc') and not m.get('commentTo'):
            n += 1
    return n


def devices_for(world, uid: str, current: str | None = None) -> list[dict]:
    out = []
    t = now()
    for h, tok in world.tokens.items():
        if tok['uid'] != uid or tok.get('ghost') or tok.get('pending') or (tok.get('exp') or 0) < t:
            continue
        out.append({'sid': h[:16], 'name': tok.get('device') or 'دستگاه', 'created': tok.get('created') or 0, 'last': tok.get('last') or 0, 'current': h == current})
    out.sort(key=lambda d: (not d['current'], -d['last']))
    return out


def site_public(world, admin: bool) -> dict:
    s = {k: world.site.get(k) for k in PUBLIC_SITE if k in world.site}
    if admin:
        s['hasPhrase'] = bool(world.site.get('adminPhraseHash'))
    return s


def attacks_view(world, viewer: str, admin: bool) -> list[dict]:
    out = []
    for aid in world.attack_order:
        a = world.attacks.get(aid)
        if not a:
            continue
        c = world.chats.get(a.get('chatId'))
        if c and chat_visible(world, viewer, c, admin):
            out.append(a)
    return out


def message_window(world, cid: str, c: dict) -> list[dict]:
    ids = world.chat_msgs.get(cid, [])[-WINDOW:]
    out = [world.msgs[i] for i in ids if i in world.msgs]
    pin = c.get('pinned')
    if pin and pin in world.msgs and all(m['id'] != pin for m in out):
        out.append(world.msgs[pin])
    out.sort(key=lambda m: m['date'])
    return out


def relevant_users(world, me: str) -> set:
    rel = {me, AI_ID, OFFICIAL_ID}
    for c in world.chats.values():
        if me in c['members']:
            rel.update(c['members'])
    return rel


def state_full(world, me: str, admin: bool, ghost: bool, current_hash: str | None = None) -> dict:
    u = world.user(me)
    chats, messages, unread, counts, has_more = [], [], {}, {}, {}
    relevant = {me, AI_ID, OFFICIAL_ID}
    for c in world.chats.values():
        if not chat_visible(world, me, c, admin):
            continue
        chats.append(chat_view(world, me, c, admin))
        relevant.update(c['members'])
        unread[c['id']] = unread_count(world, me, c['id'])
        total = len(world.chat_msgs.get(c['id'], []))
        counts[c['id']] = total
        win = message_window(world, c['id'], c)
        if total > len(win):
            has_more[c['id']] = True
        for m in win:
            messages.append(msg_view(world, m, c))
    reports = [r for r in world.reports.values() if admin or r.get('reporterId') == me]
    mine_uc = dict(world.uc.get(me) or {})
    users = []
    for uid in relevant if not admin else list(world.users):
        v = user_view(world, me, uid, admin)
        if v is not None:
            users.append(v)
    for cid in unread:
        mine_uc.setdefault(cid, {})
    return {
        'users': users, 'chats': chats, 'messages': messages, 'reports': reports, 'attacks': attacks_view(world, me, admin),
        'site': site_public(world, admin), 'devices': {me: devices_for(world, me, current_hash)} if not ghost else {},
        'folders': {me: world.folders.get(me) or []}, 'uc': {me: mine_uc}, 'unread': unread, 'counts': counts, 'more': sorted(has_more.keys()),
        'seq': world.seq, 'version': world.ver, 'epoch': world.epoch, 'me': me, 'serverTime': now(),
    }


def state_delta(world, me: str, since: int, admin: bool, ghost: bool, current_hash: str | None = None) -> dict:
    out = {'version': world.ver, 'epoch': world.epoch, 'me': me, 'users': [], 'chats': [], 'messages': [], 'reports': [], 'attacks': None, 'site': None,
           'folders': None, 'uc': None, 'devices': None, 'unread': {}, 'del': {'messages': [], 'chats': [], 'users': [], 'reports': []}}
    chats_touched = set()
    for kind, ident in world.changes_since(since):
        if kind == 'user':
            if not admin and ident not in (AI_ID, OFFICIAL_ID) and not any(ident in c['members'] for c in world.chats.values() if chat_visible(world, me, c, False)):
                continue
            v = user_view(world, me, ident, admin)
            if v is not None:
                out['users'].append(v)
            elif ident != me:
                out['del']['users'].append(ident)
        elif kind == 'chat':
            c = world.chats.get(ident)
            if c and chat_visible(world, me, c, admin):
                out['chats'].append(chat_view(world, me, c, admin))
                chats_touched.add(ident)
            else:
                out['del']['chats'].append(ident)
        elif kind == 'msg':
            m = world.msgs.get(ident)
            c = world.chats.get(m['chatId']) if m else None
            if m and c and chat_visible(world, me, c, admin):
                out['messages'].append(msg_view(world, m, c))
                chats_touched.add(c['id'])
            else:
                out['del']['messages'].append(ident)
        elif kind == 'report':
            r = world.reports.get(ident)
            if r and (admin or r.get('reporterId') == me):
                out['reports'].append(r)
            else:
                out['del']['reports'].append(ident)
        elif kind == 'attack':
            out['attacks'] = attacks_view(world, me, admin)
        elif kind == 'ud':
            if ident == me:
                out['uc'] = {me: dict(world.uc.get(me) or {})}
                out['folders'] = {me: world.folders.get(me) or []}
        elif kind == 'kv':
            if ident == 'site':
                out['site'] = site_public(world, admin)
                out['reports'] = [r for r in world.reports.values() if admin or r.get('reporterId') == me]
        elif kind == 'devices':
            if ident == me and not ghost:
                out['devices'] = {me: devices_for(world, me, current_hash)}
    # شمارندهٔ نخوانده‌ها برای گفتگوهای تغییرکرده
    for cid in chats_touched:
        out['unread'][cid] = unread_count(world, me, cid)
    for k in ('attacks', 'site', 'folders', 'uc', 'devices', 'reports'):
        if out[k] is None:
            out.pop(k, None)
    if not out['unread']:
        out.pop('unread')
    for k in ('messages', 'chats', 'users', 'reports'):
        if not out[k]:
            out.pop(k)
    return out


def history_page(world, me: str, cid: str, before_id: str, limit: int = 50, admin: bool = False) -> dict:
    """صفحهٔ پیام‌های قدیمی‌تر: before_id = شناسهٔ قدیمی‌ترین پیامِ بارگذاری‌شده (صفحه‌بندی بر اساس ترتیب، نه زمان)."""
    c = world.chats.get(cid)
    if not c or not chat_visible(world, me, c, admin):
        return {'error': 'گفتگو پیدا نشد'}
    limit = max(10, min(100, int(limit or 50)))
    ids = world.chat_msgs.get(cid, [])
    if before_id in ids:
        end = ids.index(before_id)
    else:
        end = len(ids)
    start = max(0, end - limit)
    out = [world.msgs[i] for i in ids[start:end] if i in world.msgs]
    return {'messages': [msg_view(world, m, c) for m in out], 'more': start > 0, 'oldest': out[0]['id'] if out else None, 'counts': {cid: len(ids)}}
