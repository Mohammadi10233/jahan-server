"""همگام‌سازی نوشتن‌های کاربر (POST /api/sync) — هر آیتم جداگانه بررسی می‌شود؛
   آیتم نامعتبر رد می‌شود و نسخهٔ درست سرور برای جایگزینی برگردانده می‌شود؛ بقیهٔ آیتم‌ها اعمال می‌شوند."""
from __future__ import annotations

import json
import re

from . import actions
from .rules import (blocked_between, can_delete_msg, can_edit_msg, can_manage, can_pin, can_post, has_perm, is_ai, is_banned_in, is_banned_user,
                    is_official, is_protected_chat, is_system_chat, privacy_allows, role)
from .state import chat_view, msg_view, read_at, user_view
from .util import (ADMIN_ID, AI_ID, DAY, EMBLEM_PRICES, FONT_KEYS, FREE_EMBLEMS, MINUTE, OFFICIAL_ID, SYSTEM_ID, THEME_KEYS, UN_CHANNEL, UN_GROUP, clean_data_url, digits, file_name_safe,
                   is_data_url, is_premium, now, plain, rand, v_link, v_name, v_text)
from .world import shape_chat, shape_user

CHAT_EDIT_KEYS = ('title', 'about', 'avatar', 'emblem', 'sign', 'link')
CHAT_LOCAL_KEYS = ('drafts', 'bgOnly')
EMOJI_RX = re.compile(r'^[\W\d_]{1,10}$', re.U)


def same(a, b) -> bool:
    return json.dumps(a, sort_keys=True, ensure_ascii=False, default=str) == json.dumps(b, sort_keys=True, ensure_ascii=False, default=str)


class Sync:
    def __init__(self, world, brain, me: str, admin: bool, ghost: bool):
        self.world, self.brain, self.me, self.admin, self.ghost = world, brain, me, admin, ghost
        self.me_u = world.user(me)
        self.maps: dict[str, str] = {}
        self.apply = {'users': [], 'chats': [], 'messages': []}
        self.rejected: list[dict] = []
        self._seen = set()

    # ---------- ابزار ----------
    def reject(self, kind: str, ident, reason: str, drop: bool = False, entity=None) -> None:
        r = {'kind': kind, 'id': ident, 'reason': reason, 'drop': drop}
        if entity is not None:
            r['entity'] = entity
        self.rejected.append(r)

    def push_user(self, uid: str) -> None:
        key = ('u', uid)
        v = user_view(self.world, self.me, uid, self.admin)
        if v is None or key in self._seen:
            return
        self._seen.add(key)
        self.apply['users'].append(v)

    def push_chat(self, cid: str) -> None:
        key = ('c', cid)
        c = self.world.chats.get(cid)
        if not c or key in self._seen:
            return
        self._seen.add(key)
        self.apply['chats'].append(chat_view(self.world, self.me, c, self.admin))

    def push_msg(self, mid: str) -> None:
        key = ('m', mid)
        m = self.world.msgs.get(mid)
        c = self.world.chats.get(m['chatId']) if m else None
        if not m or not c or key in self._seen:
            return
        self._seen.add(key)
        self.apply['messages'].append(msg_view(self.world, m, c))

    def touch_receipts(self, cid: str, old_read: int, new_read: int) -> None:
        """وقتی کسی پیام‌ها را می‌خواند، رسید ✓✓ برای بقیه به‌روز شود."""
        if new_read <= old_read:
            return
        from .state import WINDOW
        for mid in reversed(self.world.chat_msgs.get(cid, [])[-WINDOW:]):  # فقط پنجرهٔ پیام‌های بارگذاری‌شده؛ تاریخچهٔ قدیمی‌تر با رسید دوباره ارسال نمی‌شود
            m = self.world.msgs.get(mid)
            if not m or m['date'] <= old_read:
                break
            if m['date'] <= new_read and m.get('senderId') != self.me:
                self.world.log_only('msg', mid)

    # ================= گفتگوها =================
    def chats(self, items) -> None:
        world = self.world
        for c in items or []:
            if not isinstance(c, dict):
                continue
            cid = str(c.get('id') or '')
            old = world.chats.get(cid)
            if old is None:
                self._new_chat(c)
                continue
            self._edit_chat(old, c)

    def _new_chat(self, c: dict) -> None:
        world, me = self.world, self.me
        typ = c.get('type')
        members = [str(x) for x in (c.get('members') or []) if x]
        if typ == 'private':
            others = [m for m in members if m != me]
            if len(others) != 1 or not world.user(others[0]):
                self.reject('chat', c.get('id'), 'کاربر پیدا نشد', drop=True)
                return
            other = others[0]
            cid = actions.private_chat_id(world, me, other)
            self.maps[str(c['id'])] = cid
            self.push_chat(cid)
            return
        if typ not in ('group', 'channel'):
            self.reject('chat', c.get('id'), 'نوع گفتگو نامعتبر است', drop=True)
            return
        title = v_name(c.get('title'), 64)
        if not title:
            self.reject('chat', c.get('id'), 'نام گفتگو نامعتبر است', drop=True)
            return
        if not self.admin and self.me_u and ((self.me_u.get('restrict') or {}).get('create') or 0) > now():
            self.reject('chat', c.get('id'), 'ساخت گروه/کانال برای شما توسط مدیریت محدود شده است', drop=True)
            return
        kind = 'groups' if typ == 'group' else 'channels'
        owned = sum(1 for x in world.chats.values() if x['type'] == typ and x.get('owner') == me)
        if not self.admin and owned >= int((self.me_u.get('slots') or {}).get(kind) or 2) + (1 if is_premium(self.me_u) else 0):
            self.reject('chat', c.get('id'), 'سقف ساخت گفتگو پر شده است', drop=True)
            return
        cid = 'c' + rand(10)
        while cid in world.chats:
            cid = 'c' + rand(10)
        nc = shape_chat({'id': cid, 'type': typ, 'title': title, 'about': v_text(c.get('about') or '', 300), 'avatar': clean_data_url(c.get('avatar'), 'image', 900_000),
                         'members': [me], 'admins': [], 'owner': me, 'created': now(), 'link': v_link(c.get('link')) or rand(15),
                         'comments': bool(c.get('comments')), 'hiddenMembers': bool(c.get('hiddenMembers'))})
        world.chats[cid] = nc
        world.chat_msgs[cid] = []
        self.maps[str(c['id'])] = cid
        world.touch('chat', cid)
        for uid in members:
            if uid == me or uid not in world.users:
                continue
            if self._can_add(nc, uid, quiet=True):
                actions.add_member(world, nc, uid, me)
        if typ == 'group':
            actions.service(world, cid, f'{actions.name_of(world, me)} گروه «{title}» را ساخت')
        self.push_chat(cid)

    def _can_add(self, c: dict, uid: str, quiet: bool = False) -> bool:
        world, me = self.world, self.me
        tu = world.user(uid)
        if not tu:
            if not quiet:
                self.reject('chat', c['id'], 'کاربر پیدا نشد')
            return False
        if c['type'] != 'private':
            if is_banned_in(c, uid):
                if not quiet:
                    self.reject('chat', c['id'], 'این کاربر در گروه بن است')
                return False
            if not self.admin and not privacy_allows(world, tu, 'add', me):
                if not quiet:
                    self.reject('chat', c['id'], 'این کاربر اجازهٔ افزودن به گروه/کانال را به شما نداده است')
                return False
            mu = world.user(me)
            if mu and blocked_between(mu, tu):
                if not quiet:
                    self.reject('chat', c['id'], 'به دلیل مسدودی، افزودن ممکن نیست')
                return False
        return True

    def _edit_chat(self, old: dict, c: dict) -> None:
        world, me = self.world, self.me
        cid = old['id']
        if me not in old['members'] and not self.admin:
            self.reject('chat', cid, 'شما عضو این گفتگو نیستید', entity=chat_view(world, me, old, self.admin))
            return
        for k, v in c.items():
            if k in ('members', 'admins', 'perms', 'mutes', 'bans', 'titles', 'attacked', 'id', 'type', 'owner', 'created', 'memberCount', 'onlineCount', 'membersHidden', 'banned', 'bannedBy', 'pinned', 'shieldUntil'):
                continue
            if same(old.get(k), v):
                continue
            if k in CHAT_LOCAL_KEYS:
                old[k] = v
                continue
            if k in CHAT_EDIT_KEYS:
                if old['type'] == 'private' or not has_perm(world, old, me, 'editChat'):
                    self.reject('chat', cid, 'اجازهٔ ویرایش این گفتگو را ندارید', entity=chat_view(world, me, old, self.admin))
                    return
                if is_system_chat(old) and not self.admin:
                    self.reject('chat', cid, 'گفتگوهای رسمی فقط توسط مدیریت سایت قابل ویرایش هستند', entity=chat_view(world, me, old, self.admin))
                    return
                if k == 'title':
                    t = v_name(v, 64)
                    if not t:
                        self.reject('chat', cid, 'نام گفتگو نمی‌تواند خالی باشد', entity=chat_view(world, me, old, self.admin))
                        return
                    old['title'] = t
                elif k == 'about':
                    old['about'] = v_text(v or '', 300)
                elif k == 'avatar':
                    old['avatar'] = clean_data_url(v, 'image', 900_000)
                elif k == 'emblem':
                    old['emblem'] = v if v in FREE_EMBLEMS else (v if self._owns(v) else None)
                elif k == 'sign':
                    old['sign'] = v_text(v or '', 12) or None
                elif k == 'link':
                    if not has_perm(world, old, me, 'link') and old.get('owner') != me and not self.admin:
                        self.reject('chat', cid, 'اجازهٔ مدیریت لینک را ندارید', entity=chat_view(world, me, old, self.admin))
                        return
                    nl = v_link(v)
                    if not nl or any(x.get('link') == nl for x in world.chats.values() if x['id'] != cid):
                        self.reject('chat', cid, 'لینک نامعتبر است یا قبلاً گرفته شده است', entity=chat_view(world, me, old, self.admin))
                        return
                    old['link'] = nl
                world.touch('chat', cid)
            elif k in ('hiddenMembers', 'comments'):
                if old['type'] == 'private' or not (old.get('owner') == me or has_perm(world, old, me, 'editChat') or self.admin):
                    self.reject('chat', cid, 'اجازهٔ این تغییر را ندارید', entity=chat_view(world, me, old, self.admin))
                    return
                if k == 'hiddenMembers' and old['type'] == 'group':
                    old['hiddenMembers'] = bool(v)
                if k == 'comments' and old['type'] == 'channel' and (old.get('owner') == me or self.admin):
                    old['comments'] = bool(v)
                world.touch('chat', cid)
            elif k == 'pinned':
                if v is None:
                    if old.get('pinned') is not None:
                        old['pinned'] = None
                        world.touch('chat', cid)
                    continue
                pm = world.msg(str(v))
                if not pm or pm['chatId'] != cid or pm.get('svc'):
                    continue
                if not can_pin(world, old, me) and not self.admin:
                    self.reject('chat', cid, 'اجازهٔ پین کردن را ندارید', entity=chat_view(world, me, old, self.admin))
                    return
                old['pinned'] = pm['id']
                world.touch('chat', cid)
                if old['type'] == 'group':
                    actions.service(world, cid, f"{actions.name_of(world, me)} یک پیام را پین کرد 📌")
            elif k in ('locked',):
                if not self.admin:
                    self.reject('chat', cid, 'فقط مدیریت سایت می‌تواند ارسال را قفل کند', entity=chat_view(world, me, old, self.admin))
                    return
                ok, _ = actions.admin_chat_action(world, me, cid, 'lock' if v else 'unlock')
            elif k == 'noAttack':
                if not self.admin:
                    self.reject('chat', cid, 'فقط مدیریت سایت', entity=chat_view(world, me, old, self.admin))
                    return
                actions.admin_chat_action(world, me, cid, 'noattack' if v else 'attackable')
            elif k == 'shieldUntil':
                if not (old.get('owner') == me or has_perm(world, old, me, 'shield') or self.admin):
                    self.reject('chat', cid, 'دسترسی سپر را ندارید', entity=chat_view(world, me, old, self.admin))
                    return
                actions.set_shield(world, me, cid, (v or 0) > now())
            else:
                self.reject('chat', cid, 'تغییر این فیلد مجاز نیست', entity=chat_view(world, me, old, self.admin))
                return
        # ---- اعضا
        if isinstance(c.get('members'), list):
            new = [str(x) for x in c['members'] if x]
            added = [x for x in new if x not in old['members']]
            removed = [x for x in old['members'] if x not in new]
            if added and old['type'] != 'private' and not (has_perm(world, old, me, 'addMembers') or self.admin):
                self.reject('chat', cid, 'اجازهٔ افزودن عضو را ندارید', entity=chat_view(world, me, old, self.admin))
                added = []
            for uid in added:
                if self._can_add(old, uid):
                    actions.add_member(world, old, uid, me)
            for uid in removed:
                self._remove(old, uid)
        # ---- مدیران و دسترسی‌ها
        if isinstance(c.get('admins'), list) or isinstance(c.get('perms'), dict):
            new_admins = [str(x) for x in (c.get('admins') or []) if x and x != old.get('owner')]
            new_perms = c.get('perms') if isinstance(c.get('perms'), dict) else old['perms']
            if old['type'] == 'private' or (old.get('owner') != me and not self.admin):
                if not same(new_admins, old['admins']) or not same(new_perms, old['perms']):
                    self.reject('chat', cid, 'فقط مالک دسترسی مدیران را تغییر می‌دهد', entity=chat_view(world, me, old, self.admin))
            else:
                if AI_ID in old['admins'] and AI_ID not in new_admins:
                    self.reject('chat', cid, 'دستیار هوشمند را نمی‌توان از مدیریتی خارج کرد', entity=chat_view(world, me, old, self.admin))
                    new_admins.append(AI_ID)
                if AI_ID in old['members'] and AI_ID not in new_admins:
                    new_admins.append(AI_ID)
                for uid in new_admins:
                    if uid != AI_ID and uid not in old['members']:
                        self.reject('chat', cid, 'مدیر باید عضو باشد', entity=chat_view(world, me, old, self.admin))
                        new_admins = [x for x in new_admins if x != uid]
                old['admins'] = new_admins
                perms = {}
                for uid, p in new_perms.items():
                    if uid == AI_ID or uid in new_admins:
                        perms[uid] = {k: bool((p or {}).get(k)) for k in ('editChat', 'addMembers', 'removeMembers', 'editMsgs', 'deleteMsgs', 'pin', 'mute', 'ban', 'shield', 'titles', 'link')} if uid != AI_ID else {k: True for k in ('editChat', 'addMembers', 'removeMembers', 'editMsgs', 'deleteMsgs', 'pin', 'mute', 'ban', 'shield', 'titles', 'link')}
                old['perms'] = perms
                world.touch('chat', cid)
        # ---- سکوت
        if isinstance(c.get('mutes'), dict):
            new = {str(k): v for k, v in c['mutes'].items() if v}
            for uid, until in new.items():
                o = old['mutes'].get(uid) or 0
                if until != o:
                    self._mute(old, uid, int(until))
            for uid in list(old['mutes'].keys()):
                if uid not in new and uid != AI_ID:
                    self._mute(old, uid, 0)
        # ---- بن
        if isinstance(c.get('bans'), list):
            new = [b for b in c['bans'] if isinstance(b, dict) and b.get('id')]
            for b in new:
                if not any(x.get('id') == b['id'] for x in old['bans']):
                    if not (has_perm(world, old, me, 'ban') or self.admin):
                        self.reject('chat', cid, 'اجازهٔ بن را ندارید', entity=chat_view(world, me, old, self.admin))
                        continue
                    uid = b['id']
                    if old.get('owner') == uid or world.is_admin(uid) or uid == AI_ID or (uid in old['admins'] and old.get('owner') != me and not self.admin):
                        self.reject('chat', cid, 'این کاربر را نمی‌توان بن کرد', entity=chat_view(world, me, old, self.admin))
                        continue
                    until = int(b.get('until') or 4102444800000)
                    if uid in old['members']:
                        actions.remove_member(world, old, uid, me, 'ban', until)
                    else:
                        old['bans'].append({'id': uid, 'until': until, 'by': me})
                        world.touch('chat', cid)
            for b in list(old['bans']):
                if not any(x.get('id') == b['id'] for x in new):
                    if has_perm(world, old, me, 'ban') or self.admin:
                        old['bans'].remove(b)
                        world.touch('chat', cid)
                    else:
                        self.reject('chat', cid, 'اجازهٔ رفع بن را ندارید', entity=chat_view(world, me, old, self.admin))
        # ---- لقب
        if isinstance(c.get('titles'), dict):
            new = {str(k): v for k, v in c['titles'].items() if isinstance(v, dict) and v.get('text')}
            for uid, t in new.items():
                o = old['titles'].get(uid)
                if not o or o.get('text') != t.get('text') or o.get('color') != t.get('color'):
                    if not (has_perm(world, old, me, 'titles') or self.admin) or old.get('owner') == uid and old.get('owner') != me:
                        self.reject('chat', cid, 'اجازهٔ تعیین لقب را ندارید', entity=chat_view(world, me, old, self.admin))
                        continue
                    if uid in old['members']:
                        old['titles'][uid] = {'text': v_text(t.get('text'), 24), 'color': t.get('color') if re.fullmatch(r'#[0-9a-fA-F]{6}', str(t.get('color') or '')) else '#2d7ff9', 'by': me}
                        world.touch('chat', cid)
            for uid in list(old['titles'].keys()):
                if uid not in new and (has_perm(world, old, me, 'titles') or self.admin):
                    del old['titles'][uid]
                    world.touch('chat', cid)
        self.push_chat(cid)

    def _owns(self, emblem) -> bool:
        u = self.me_u or {}
        return self.admin or emblem in (u.get('emblems') or [])

    def _remove(self, old: dict, uid: str) -> None:
        world, me = self.world, self.me
        if uid == me:
            if is_system_chat(old) and old.get('owner') == me and not self.admin:
                self.reject('chat', old['id'], 'مدیر سایت نمی‌تواند گفتگوی رسمی سازمان ملل را ترک کند', entity=chat_view(world, me, old, self.admin))
                return
            actions.remove_member(world, old, uid, me, 'leave')
            return
        if old.get('owner') == uid:
            self.reject('chat', old['id'], 'مالک را نمی‌توان حذف کرد', entity=chat_view(world, me, old, self.admin))
            return
        if uid == AI_ID and old.get('owner') != me and not self.admin:
            self.reject('chat', old['id'], 'فقط مالک می‌تواند دستیار را حذف کند', entity=chat_view(world, me, old, self.admin))
            return
        if world.is_admin(uid):
            self.reject('chat', old['id'], 'این کاربر را نمی‌توان حذف کرد', entity=chat_view(world, me, old, self.admin))
            return
        if not (has_perm(world, old, me, 'removeMembers') or self.admin):
            self.reject('chat', old['id'], 'اجازهٔ حذف عضو را ندارید', entity=chat_view(world, me, old, self.admin))
            return
        if uid in old['admins'] and old.get('owner') != me and not self.admin:
            self.reject('chat', old['id'], 'فقط مالک می‌تواند مدیر را حذف کند', entity=chat_view(world, me, old, self.admin))
            return
        actions.remove_member(world, old, uid, me, 'kick')

    def _mute(self, old: dict, uid: str, until: int) -> None:
        world, me = self.world, self.me
        if uid == AI_ID or world.is_admin(uid):
            self.reject('chat', old['id'], 'این کاربر را نمی‌توان سکوت کرد', entity=chat_view(world, me, old, self.admin))
            return
        if uid != me and not (has_perm(world, old, me, 'mute') or self.admin):
            self.reject('chat', old['id'], 'اجازهٔ سکوت را ندارید', entity=chat_view(world, me, old, self.admin))
            return
        if uid != me and old.get('owner') == uid:
            self.reject('chat', old['id'], 'مالک را نمی‌توان سکوت کرد', entity=chat_view(world, me, old, self.admin))
            return
        if uid != me and uid in old['admins'] and old.get('owner') != me and not self.admin:
            self.reject('chat', old['id'], 'فقط مالک می‌تواند مدیر را سکوت کند', entity=chat_view(world, me, old, self.admin))
            return
        if until == 0:
            actions.unmute_member(world, old, uid)
        elif until > (old['mutes'].get(uid) or 0):
            if uid != me:
                actions.mute_member(world, old, uid, me, until)
            else:
                old['mutes'][uid] = until
                world.touch('chat', old['id'])
        else:
            old['mutes'][uid] = until
            world.touch('chat', old['id'])

    def del_chats(self, ids) -> None:
        world = self.world
        for cid in ids or []:
            c = world.chats.get(str(cid))
            if not c or c['type'] == 'private':
                if c is None:
                    continue
                self.reject('chat', cid, 'گفتگوهای خصوصی قابل حذف نیستند')
                continue
            self._delete_chat(c)

    def _delete_chat(self, c: dict) -> None:
        world, me = self.world, self.me
        if is_system_chat(c):
            self.reject('chat', c['id'], 'گفتگوهای رسمی سازمان ملل قابل حذف نیستند')
            return
        at = c.get('attacked')
        if at and at.get('type') == 'full' and now() - (at.get('at') or 0) < 15 * DAY and me != ADMIN_ID:
            self.reject('chat', c['id'], 'این گروه فتح شده است؛ تا 15 روز جز مدیریت سایت هیچ‌کس نمی‌تواند آن را حذف کند')
            return
        if c.get('owner') != me and not self.admin:
            self.reject('chat', c['id'], 'فقط مالک می‌تواند این گفتگو را حذف کند')
            return
        actions.delete_chat(world, c['id'])

    # ================= پیام‌ها =================
    def new_msgs(self, items) -> None:
        world = self.world
        for m in items or []:
            if not isinstance(m, dict):
                continue
            self._new_msg(m)

    def _new_msg(self, m: dict) -> None:
        world, me = self.world, self.me
        temp_id = str(m.get('id') or '')
        m['chatId'] = self.maps.get(str(m.get('chatId'))) or str(m.get('chatId') or '')
        c = world.chats.get(m['chatId'])
        if not c:
            self.reject('msg', temp_id, 'گفتگو پیدا نشد', drop=True)
            return
        if m.get('senderId') != me or m.get('svc'):
            # پیام سیستمی/هوش مصنوعی/رسمی فقط از سوی سرور ساخته می‌شود
            self.reject('msg', temp_id, '', drop=True)
            return
        cid = m.get('cid')
        if cid:
            for x in world.chat_msgs.get(m['chatId'], []):
                mm = world.msgs.get(x)
                if mm and mm.get('cid') == cid and mm.get('senderId') == me:
                    self.maps[temp_id] = mm['id']
                    self.push_msg(mm['id'])
                    return
        # نظر روی پست کانال: مشترک عادی هم (وقتی نظرات روشن است) می‌تواند نظر بدهد
        is_comment = False
        if m.get('commentTo') and c['type'] == 'channel' and c.get('comments') and me in c['members']:
            pm = world.msg(str(m['commentTo']))
            is_comment = bool(pm and pm['chatId'] == m['chatId'] and not pm.get('commentTo') and not pm.get('svc'))
        why = can_post(world, c, me, self.me_u)
        if why == 'channel' and is_comment:
            why = None
        if why:
            self.reject('msg', temp_id, actions.POST_REASONS.get(why, 'ارسال ممکن نیست'), drop=True)
            self.push_chat(c['id'])
            return
        text = v_text(m.get('text') or '', 4000)
        if not text.strip() and not (m.get('photo') or m.get('poll') or m.get('voice') or m.get('file')):
            self.reject('msg', temp_id, 'پیام خالی است', drop=True)
            return
        extra = {'cid': str(cid)[:40]} if cid else {}
        if m.get('photo'):
            if not is_data_url(m['photo'], 'image', 700_000):
                self.reject('msg', temp_id, 'عکس بزرگ‌تر از حد مجاز است یا فرمت آن نامعتبر است', drop=True)
                return
            extra['photo'] = m['photo']
        if m.get('poll'):
            p = m['poll']
            if not isinstance(p, dict):
                self.reject('msg', temp_id, 'نظرسنجی نامعتبر است', drop=True)
                return
            q = v_text(p.get('q') or '', 200)
            opts = [v_text((o or {}).get('text') or '', 80) for o in (p.get('options') or []) if isinstance(o, dict)]
            opts = [o for o in opts if o.strip()]
            if not q.strip() or not 2 <= len(opts) <= 6:
                self.reject('msg', temp_id, 'نظرسنجی باید سؤال و 2 تا 6 گزینه داشته باشد', drop=True)
                return
            extra['poll'] = {'q': q, 'options': [{'text': o, 'votes': []} for o in opts]}
        if m.get('voice'):
            v = m['voice']
            if not isinstance(v, dict) or not is_data_url(v.get('data'), 'audio', 1_200_000):
                self.reject('msg', temp_id, 'پیام صوتی بزرگ‌تر از حد مجاز است یا فرمت آن نامعتبر است', drop=True)
                return
            extra['voice'] = {'data': v['data'], 'dur': max(0, min(300, int(v.get('dur') or 0)))}
            if v.get('text'):
                extra['voice']['text'] = v_text(v['text'], 1000)
        if m.get('file'):
            f = m['file']
            if not isinstance(f, dict) or not is_data_url(f.get('data'), 'file', 1_200_000) or len(f.get('data', '')) > 1_700_000:
                self.reject('msg', temp_id, 'فایل بزرگ‌تر از حد مجاز است یا نوع آن مجاز نیست', drop=True)
                return
            extra['file'] = {'name': file_name_safe(f.get('name')), 'size': int(f.get('size') or 0), 'data': f['data']}
        if m.get('replyTo'):
            rm = world.msg(str(m['replyTo']))
            if rm and rm['chatId'] == m['chatId'] and not rm.get('commentTo'):
                extra['replyTo'] = rm['id']
        if m.get('commentTo'):
            pm = world.msg(str(m['commentTo']))
            if c['type'] == 'channel' and c.get('comments') and pm and pm['chatId'] == m['chatId'] and not pm.get('commentTo') and me in c['members']:
                extra['commentTo'] = pm['id']
            else:
                self.reject('msg', temp_id, 'نظردادن روی این پست ممکن نیست', drop=True)
                return
        if m.get('fwd'):
            extra['fwd'] = v_text(m['fwd'], 80)
        nm = actions.add_msg(world, m['chatId'], me, text, extra)
        if temp_id:
            self.maps[temp_id] = nm['id']
        # دستور گروهی دستیار (فقط با ریپلای و وقتی دستیار عضو است)
        if c['type'] == 'group' and AI_ID in c['members'] and extra.get('replyTo') and text.strip() and (role(c, me) or self.admin):
            reply_msg = world.msg(extra['replyTo'])
            reply_text = self.brain.group_command(c, nm, reply_msg) if self.brain else None
            if reply_text:
                am = actions.add_msg(world, c['id'], AI_ID, reply_text)
                self.push_msg(am['id'])
        elif c['type'] == 'group' and AI_ID in c['members'] and not extra.get('replyTo') and text.strip() and (role(c, me) or self.admin):
            reply_text = self.brain.group_command(c, nm, None) if self.brain else None
            if reply_text:
                am = actions.add_msg(world, c['id'], AI_ID, reply_text)
                self.push_msg(am['id'])
        actions.on_message_for_attack(world, c, nm)
        if c['type'] == 'group' and not extra.get('commentTo'):
            actions.try_earn(world, me, m['chatId'], nm)
        self.push_msg(nm['id'])
        self.push_user(me)

    def chg_msgs(self, items) -> None:
        world, me = self.world, self.me
        for m in items or []:
            if not isinstance(m, dict):
                continue
            mid = str(m.get('id') or '')
            old = world.msgs.get(mid)
            if not old:
                self.reject('msg', mid, 'پیام پیدا نشد', drop=True)
                continue
            c = world.chats.get(old['chatId'])
            if not c or me not in c['members']:
                self.reject('msg', mid, 'اجازهٔ این کار را ندارید')
                continue
            changed = False
            if m.get('text') is not None and m['text'] != old.get('text'):
                if not can_edit_msg(world, c, me, old):
                    self.reject('msg', mid, 'اجازهٔ ویرایش این پیام را ندارید', entity=msg_view(world, old, c))
                    continue
                nt = v_text(m['text'], 4000)
                if not nt.strip() and not old.get('photo'):
                    self.reject('msg', mid, 'متن پیام نمی‌تواند خالی باشد', entity=msg_view(world, old, c))
                    continue
                old['text'] = nt
                old['editDate'] = now()
                changed = True
            if isinstance(m.get('reactions'), dict):
                cur = old.get('reactions') or {}
                mine_new = {k for k, v in m['reactions'].items() if isinstance(v, list) and me in v and isinstance(k, str) and len(k) <= 10}
                mine_old = {k for k, v in cur.items() if isinstance(v, list) and me in v}
                if mine_new != mine_old:
                    newr = {}
                    for k, v in cur.items():
                        lst = [x for x in (v or []) if x != me]
                        if lst:
                            newr[k] = lst
                    for k in mine_new:
                        newr.setdefault(k, []).append(me)
                    if len(newr) > 12:
                        self.reject('msg', mid, 'واکنش‌های زیاد')
                        continue
                    old['reactions'] = newr
                    changed = True
            if isinstance(m.get('readBy'), list) and me in m['readBy'] and not (old.get('readBy') or []).count(me):
                st = world.uc.setdefault(me, {}).setdefault(c['id'], {})
                st['readAt'] = max(int(st.get('readAt') or 0), old['date'])
                world.touch('ud', me)
                self.touch_receipts(c['id'], 0, old['date'])
            if isinstance(m.get('views'), list) and me in m['views'] and c['type'] == 'channel':
                st = world.uc.setdefault(me, {}).setdefault(c['id'], {})
                st['readAt'] = max(int(st.get('readAt') or 0), old['date'])
                world.touch('ud', me)
            if isinstance(m.get('poll'), dict) and isinstance(old.get('poll'), dict):
                votes = m['poll'].get('votes') or {}
                cur = old['poll'].get('votes') or {}
                if not same(votes, cur):
                    # رأی من: حداکثر یک گزینه
                    idx = [int(k) for k, v in votes.items() if me in (v or []) and str(k).isdigit()]
                    for o in old['poll']['options']:
                        o['votes'] = [x for x in (o.get('votes') or []) if x != me]
                    if idx and 0 <= idx[0] < len(old['poll']['options']):
                        old['poll']['options'][idx[0]]['votes'].append(me)
                    changed = True
            if changed:
                world.touch('msg', mid)
            self.push_msg(mid)

    def del_msgs(self, ids) -> None:
        world = self.world
        for mid in ids or []:
            mid = str(mid)
            old = world.msgs.get(mid)
            if not old:
                continue
            c = world.chats.get(old['chatId'])
            if not can_delete_msg(world, c, self.me, old) and not self.admin:
                self.reject('msg', mid, 'اجازهٔ حذف این پیام را ندارید')
                continue
            actions.delete_msg(world, old)

    # ================= کاربران =================
    def users(self, items) -> None:
        world, me = self.world, self.me
        for u in items or []:
            if not isinstance(u, dict):
                continue
            uid = str(u.get('id') or '')
            old = world.user(uid)
            if not old or is_ai(old):
                self.reject('user', uid, 'کاربر پیدا نشد', drop=True)
                continue
            if uid != me:
                # اطلاعات دیگران فقط با کارهای اختصاصی مدیریت تغییر می‌کند
                self.reject('user', uid, 'فقط اطلاعات خودتان قابل تغییر است', entity=user_view(world, me, uid, self.admin))
                continue
            bad = self._edit_self(old, u)
            if bad:
                self.reject('user', uid, bad, entity=user_view(world, me, uid, self.admin))
                continue
            self.push_user(uid)

    def _edit_self(self, old: dict, u: dict) -> str | None:
        world = self.world
        for k, v in u.items():
            if k in ('id', 'num', 'online', 'lastSeen', 'devicesSeen', 'deleted', 'created', 'isAI', 'isOfficial', 'pass', 'auth', 'aiStamps', 'devices', 'sessions', 'allow', 'premiumUntil'):
                continue
            if same(old.get(k), v):
                continue
            if k == 'name':
                n = v_name(v, 40)
                if not n:
                    return 'نام نمی‌تواند خالی باشد'
                old['name'] = n
            elif k == 'bio':
                old['bio'] = v_text(v or '', 120)
            elif k == 'avatar':
                old['avatar'] = clean_data_url(v, 'image', 400_000)
            elif k == 'emoji':
                old['emoji'] = v if isinstance(v, str) and len(v) <= 8 else None
            elif k == 'emblem':
                if v and not self._owns(v):
                    return 'این نماد را ندارید'
                old['emblem'] = v or None
            elif k == 'settings':
                s = self._settings(v)
                if s is None:
                    return 'تنظیمات نامعتبر است'
                old['settings'] = s
            elif k == 'privacy':
                p = self._privacy(v)
                if p is None:
                    return 'تنظیمات حریم خصوصی نامعتبر است'
                old['privacy'] = p
            elif k == 'notif':
                n = self._notif(v)
                if n is None:
                    return 'تنظیمات اعلان نامعتبر است'
                old['notif'] = n
            elif k == 'blocked':
                b = [str(x) for x in (v or []) if isinstance(x, str) and world.user(str(x)) and not is_ai(world.user(str(x))) and not is_official(world.user(str(x)))]
                old['blocked'] = list(dict.fromkeys(b))[:500]
            else:
                return 'تغییر این فیلد مجاز نیست'
            world.touch('user', old['id'])
        return None

    def _settings(self, v) -> dict | None:
        if not isinstance(v, dict):
            return None
        base = {'theme': THEME_KEYS, 'bg': ('dots', 'grid', 'waves', 'plain'), 'fontSize': ('small', 'medium', 'large'), 'palette': ('ocean', 'violet', 'forest', 'sunset', 'rose', 'gold', 'ink'), 'font': FONT_KEYS}
        bools = ('anim', 'notifPrivate', 'notifGroup', 'notifChannel', 'notifOfficial', 'notifPreview', 'sound', 'vibrate', 'readReceipts', 'lastSeen', 'powerSave')
        out = {}
        for k, val in v.items():
            if k in base:
                if val in base[k]:
                    out[k] = val
            elif k in bools:
                if isinstance(val, bool):
                    out[k] = val
            elif k == 'bgImage':
                out[k] = clean_data_url(val, 'image', 900_000)
        return out

    def _privacy(self, v) -> dict | None:
        if not isinstance(v, dict):
            return None
        out = {}
        for k in ('id', 'add', 'msg', 'photo', 'bio'):
            rule = v.get(k, 'all')
            if rule not in ('all', 'nobody'):
                return None
            out[k] = rule
            x = v.get(k + 'X', [])
            if not isinstance(x, list) or len(x) > 300:
                return None
            out[k + 'X'] = [str(i) for i in x if isinstance(i, str) and i in self.world.users][:300]
        return out

    def _notif(self, v) -> dict | None:
        if not isinstance(v, dict):
            return None
        out = {}
        for k, val in v.items():
            if k in ('restrict', 'group', 'wallet', 'attack', 'report', 'system') and isinstance(val, bool):
                out[k] = val
        return out

    # ================= پوشه‌ها، وضعیت گفتگوها، گزارش‌ها =================
    def folders(self, data) -> None:
        world, me = self.world, self.me
        fl = (data or {}).get(me)
        if not isinstance(fl, list):
            return
        out = []
        for f in fl[:5]:
            if not isinstance(f, dict):
                continue
            out.append({'id': str(f.get('id') or rand(6))[:20], 'name': v_name(f.get('name'), 24) or 'پوشه', 'color': f.get('color') if re.fullmatch(r'#[0-9a-fA-F]{6}', str(f.get('color') or '')) else '#2d7ff9',
                         'chats': [str(x) for x in (f.get('chats') or []) if str(x) in world.chats][:200]})
        world.folders[me] = out
        world.touch('ud', me)

    def uc(self, data) -> None:
        world, me = self.world, self.me
        d = (data or {}).get(me)
        if not isinstance(d, dict):
            return
        mine = world.uc.setdefault(me, {})
        changed = False
        for cid, st in d.items():
            c = world.chats.get(str(cid))
            if not c or (me not in c['members'] and not self.admin) or not isinstance(st, dict):
                continue
            cur = mine.setdefault(str(cid), {})
            if 'readAt' in st:
                nr = int(st['readAt'] or 0)
                if nr > int(cur.get('readAt') or 0):
                    self.touch_receipts(str(cid), int(cur.get('readAt') or 0), nr)
                    cur['readAt'] = nr
                    changed = True
            for k in ('clearedAt', 'pinnedAt'):
                if k in st:
                    v = int(st[k] or 0)
                    if v != cur.get(k, 0):
                        cur[k] = v or None
                        changed = True
            if 'muted' in st and isinstance(st['muted'], bool):
                if bool(cur.get('muted')) != st['muted']:
                    cur['muted'] = st['muted']
                    changed = True
        if changed:
            world.touch('ud', me)

    def reports(self, items) -> None:
        world, me = self.world, self.me
        for r in items or []:
            if not isinstance(r, dict) or r.get('reporterId') != me:
                self.reject('report', (r or {}).get('id') if isinstance(r, dict) else '', 'گزارش فقط از طرف خودتان')
                continue
            rid = str(r.get('id') or '')[:40]
            if not rid or rid in world.reports:
                continue
            typ = r.get('type')
            rep = {'id': rid, 'type': typ, 'reporterId': me, 'reason': v_text(r.get('reason') or '', 60), 'desc': v_text(r.get('desc') or '', 500), 'date': now(), 'status': 'open'}
            if typ == 'feedback':
                rep['msgText'] = v_text(r.get('msgText') or r.get('text') or '', 1000)
                if not rep['msgText'].strip():
                    continue
                actions.notify_admin(world, f"💬 **بازخورد جدید**\nاز: {plain(world.user(me).get('name'))} ({me})\n{rep['msgText'][:300]}")
            elif typ == 'message':
                m = world.msg(str(r.get('msgId') or ''))
                c = world.chats.get(m['chatId']) if m else None
                if not m or not c or me not in c.get('members', []) or m.get('senderId') == me or m.get('senderId') in (SYSTEM_ID, OFFICIAL_ID) or is_protected_chat(world, c):
                    self.reject('report', rid, 'این پیام قابل گزارش نیست')
                    continue
                rep.update({'chatId': c['id'], 'msgId': m['id'], 'msgText': m.get('text', '')[:1000], 'targetId': m.get('senderId')})
                actions.notify_admin(world, f"🚩 **گزارش جدید**\nدلیل: {rep['reason'] or '—'}\nاز: {plain(world.user(me).get('name'))} ({me})\nگفتگو: {'خصوصی' if c['type'] == 'private' else plain(c['title'])}\nپیام: {plain(m.get('text'), 120)}{chr(10) + 'توضیح: ' + rep['desc'][:200] if rep['desc'] else ''}")
            else:
                self.reject('report', rid, 'نوع گزارش نامعتبر است')
                continue
            world.reports[rid] = rep
            world.report_order.append(rid)
            world.touch('report', rid)
            self.world.log_only('site', 'reports')

    def site(self, patch) -> None:
        if not self.admin:
            self.reject('site', 'site', 'فقط مدیر سایت')
            return
        if isinstance(patch, dict):
            actions.admin_set_site(self.world, self.me, patch)
