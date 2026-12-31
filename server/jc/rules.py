"""قواعد دسترسی و حریم خصوصی — منبع حقیقت؛ مرورگر فقط نمایش می‌دهد."""
from __future__ import annotations

from .util import AI_ID, DAY, FOREVER, OFFICIAL_ID, SYSTEM_ID, UN_CHANNEL, UN_GROUP, now


def is_official(u) -> bool:
    return bool(u) and u.get('id') == OFFICIAL_ID


def is_ai(u) -> bool:
    return bool(u) and u.get('id') == AI_ID


def is_system_chat(c) -> bool:
    return bool(c) and c.get('id') in (UN_CHANNEL, UN_GROUP)


def role(c, uid: str) -> str:
    if not c or c.get('type') == 'private':
        return ''
    if c.get('owner') == uid:
        return 'owner'
    if uid in c.get('admins', []):
        return 'admin'
    return ''


def has_perm(world, c, uid: str, key: str) -> bool:
    if not c or c.get('type') == 'private' or uid not in c.get('members', []):
        return False
    if c.get('owner') == uid or world.is_admin(uid):
        return True
    if uid == AI_ID:
        return True
    if uid not in c.get('admins', []):
        return False
    return bool((c.get('perms', {}).get(uid) or {}).get(key))


def can_manage(world, c, uid: str) -> bool:
    return bool(c) and c.get('type') != 'private' and uid in c.get('members', []) and (c.get('owner') == uid or uid in c.get('admins', []) or world.is_admin(uid))


def is_muted(c, uid: str) -> bool:
    return (c.get('mutes', {}).get(uid) or 0) > now()


def is_banned_in(c, uid: str) -> bool:
    return any((b.get('id') == uid and (b.get('until') or FOREVER) > now()) for b in c.get('bans', []) if isinstance(b, dict))


def privacy_allows(world, target, key: str, actor: str) -> bool:
    """آیا actor مجاز است عملیت key را روی target انجام دهد؟"""
    if not target or is_ai(target) or is_official(target):
        return True
    if world.is_admin(actor):
        return True
    if actor in (target.get('blocked') or []):
        return False
    p = target.get('privacy') or {}
    rule = p.get(key, 'all')
    X = p.get(key + 'X') or []
    if actor == target.get('id'):
        return True
    return actor in X if rule == 'nobody' else actor not in X


def can_view(world, target, key: str, viewer: str) -> bool:
    if not target:
        return False
    if viewer == target.get('id') or world.is_admin(viewer):
        return True
    return privacy_allows(world, target, key, viewer)


def blocked_between(a, b) -> bool:
    return b.get('id') in (a.get('blocked') or []) or a.get('id') in (b.get('blocked') or [])


def can_post(world, c, uid: str, u=None) -> str | None:
    """دلیل نمی‌توانستن ارسال را برمی‌گرداند (None = مجاز)."""
    if not c or uid not in c.get('members', []):
        return 'member'
    u = u or world.user(uid)
    if not u:
        return 'member'
    if c.get('banned'):
        return 'chatbanned'
    if c.get('type') == 'private':
        other = next((m for m in c['members'] if m != uid), None)
        o = world.user(other) if other else None
        if o and is_official(o):
            return 'official'
        if o and blocked_between(u, o):
            return 'blocked'
        if not world.is_admin(uid) and (u.get('restrict', {}).get('msg') or 0) > now():
            return 'restricted'
        if o and not privacy_allows(world, o, 'msg', uid):
            return 'privacy'
        return None
    if is_muted(c, uid) and c.get('owner') != uid and not world.is_admin(uid):
        return 'muted'
    if c.get('locked') and not can_manage(world, c, uid):
        return 'locked'
    if c.get('type') == 'channel' and role(c, uid) == '' and not world.is_admin(uid):
        return 'channel'
    if not world.is_admin(uid) and (u.get('restrict', {}).get('msg') or 0) > now():
        return 'restricted'
    return None


def _protected_target(world, c, uid: str, m) -> bool:
    """پیام مالک/مدیران فقط توسط مالک یا مدیر سایت قابل ویرایش/حذف است."""
    s = m.get('senderId')
    if s in (SYSTEM_ID, AI_ID):
        return True
    if c.get('owner') == uid or world.is_admin(uid):
        return False
    return c.get('owner') == s or s in c.get('admins', [])


def can_delete_msg(world, c, uid: str, m) -> bool:
    if m.get('senderId') == uid and not m.get('svc'):
        return True
    if c.get('type') == 'private':
        return bool(m.get('notif') and m.get('senderId') == OFFICIAL_ID and uid in c.get('members', []))
    if _protected_target(world, c, uid, m):
        return False
    return has_perm(world, c, uid, 'deleteMsgs')


def can_edit_msg(world, c, uid: str, m) -> bool:
    if m.get('svc') or m.get('fwd') or m.get('poll') or m.get('notif'):
        return False
    if m.get('senderId') == uid:
        return True
    if c.get('type') == 'private':
        return False
    if _protected_target(world, c, uid, m):
        return False
    return has_perm(world, c, uid, 'editMsgs')


def can_pin(world, c, uid: str) -> bool:
    return bool(c) and c.get('type') != 'private' and uid in c.get('members', []) and (c.get('owner') == uid or uid in c.get('admins', []) or world.is_admin(uid))


def is_banned_user(u) -> bool:
    b = u.get('banned')
    if not b:
        return False
    until = u.get('bannedUntil') or FOREVER
    return until >= FOREVER or until > now()


def active_restrict(u, key: str) -> bool:
    v = (u.get('restrict') or {}).get(key) or 0
    return v > now()


def is_protected_chat(world, c) -> bool:
    """گفتگوهای بدون دکمهٔ گزارش و غیرقابل حمله."""
    if not c:
        return False
    if is_system_chat(c):
        return True
    if c.get('type') == 'private' and (OFFICIAL_ID in c.get('members', []) or world.cfg.admin_id in c.get('members', [])):
        return True
    return False


def account_slots(world, u, kind: str) -> int:
    return int((u.get('slots') or {}).get(kind) or 2)
