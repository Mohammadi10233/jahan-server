"""عمل‌های دامنهٔ برنامه: پیام، اعلان، عضویت، مدیریت گروه، کیف پول، حمله، کارهای مدیر سایت.
   همهٔ این‌ها فقط سمت سرور اجرا می‌شوند و اثراتشان (پیام سیستمی/اعلان) را خود سرور می‌سازد."""
from __future__ import annotations

import json
import logging

from .rules import (can_manage, has_perm, is_ai, is_banned_in, is_banned_user, is_official, is_protected_chat, is_system_chat, role)
from .util import (ADMIN_ID, AI_ID, ATTACKS, DAY, FOREVER, MINUTE, OFFICIAL_ID, PREMIUM_DAYS, PREMIUM_PRICE_RANGE, RANKS, SYSTEM_ID, UN_CHANNEL, UN_GROUP,
                   fmt_dur, fmt_money, is_premium, mention, money, norm_text, now, plain, rand, strip_md, v_name, v_text, word_count)
from .world import shape_chat

log = logging.getLogger('jc.actions')
POST_REASONS = {
    'member': 'عضو این گفتگو نیستید', 'official': 'حساب جهان چهارم پیام دریافت نمی‌کند', 'blocked': 'به دلیل مسدودی، ارسال پیام ممکن نیست',
    'restricted': 'ارسال پیام شما توسط مدیریت سایت محدود شده است', 'privacy': 'این کاربر اجازهٔ دریافت پیام از شما را ندارد',
    'muted': 'شما در این گروه سکوت شده‌اید', 'locked': 'ارسال پیام در این گروه قفل است', 'channel': 'فقط مالک و مدیران می‌توانند در کانال پست بگذارند',
    'chatbanned': 'این گفتگو توسط مدیریت سایت مسدود شده است',
}


# ================= پیام =================
def add_msg(world, chat_id: str, sender: str, text: str, extra: dict | None = None) -> dict:
    m = {'id': 'm%d' % world.next_seq(), 'chatId': chat_id, 'senderId': sender, 'text': str(text or ''), 'date': now()}
    if extra:
        m.update(extra)
    world.msgs[m['id']] = m
    lst = world.chat_msgs[chat_id]
    lst.append(m['id'])
    if extra and extra.get('commentTo'):
        cc = world.comment_counts[chat_id]
        cc[extra['commentTo']] = cc.get(extra['commentTo'], 0) + 1
        world.log_only('msg', extra['commentTo'])
    world.touch('msg', m['id'])
    return m


def service(world, chat_id: str, text: str) -> dict | None:
    if chat_id not in world.chats:
        return None
    return add_msg(world, chat_id, SYSTEM_ID, text, {'svc': True})


def private_chat_id(world, a: str, b: str) -> str:
    for c in world.chats.values():
        if c['type'] == 'private' and len(c['members']) == 2 and a in c['members'] and b in c['members']:
            return c['id']
    cid = 'c' + rand(10)
    while cid in world.chats:
        cid = 'c' + rand(10)
    c = shape_chat({'id': cid, 'type': 'private', 'title': '', 'members': [a, b], 'owner': None, 'created': now()})
    world.chats[cid] = c
    world.chat_msgs[cid] = []
    world.touch('chat', cid)
    return cid


def notify(world, uid: str, ntype: str, text: str, force: bool = False, broadcast: bool = False) -> bool:
    """اعلان در حساب «جهان چهارم» (گفتگوی خصوصی حساب رسمی با کاربر)."""
    u = world.user(uid)
    if not u or is_ai(u) or uid == OFFICIAL_ID:
        return False
    if not force and (u.get('notif') or {}).get(ntype) is False:
        return False
    cid = private_chat_id(world, OFFICIAL_ID, uid)
    extra = {'notif': ntype}
    if broadcast:
        extra['broadcast'] = True
    add_msg(world, cid, OFFICIAL_ID, text, extra)
    st = world.uc.setdefault(uid, {}).setdefault(cid, {})
    st['clearedAt'] = 0
    world.touch('ud', uid)
    return True


def notify_admin(world, text: str) -> None:
    cid = private_chat_id(world, OFFICIAL_ID, ADMIN_ID)
    add_msg(world, cid, OFFICIAL_ID, text, {'notif': 'report'})
    st = world.uc.setdefault(ADMIN_ID, {}).setdefault(cid, {})
    st['clearedAt'] = 0
    world.touch('ud', ADMIN_ID)


def delete_msg(world, m: dict) -> None:
    cid = m['chatId']
    world.msgs.pop(m['id'], None)
    if m.get('commentTo'):
        cc = world.comment_counts.get(cid)
        if cc and cc.get(m['commentTo']):
            cc[m['commentTo']] -= 1
            world.log_only('msg', m['commentTo'])
    lst = world.chat_msgs.get(cid)
    if lst and m['id'] in lst:
        lst.remove(m['id'])
    world.pending.append(('DELETE FROM msgs WHERE id=?', (m['id'],)))
    world.log_only('msg', m['id'])
    c = world.chats.get(cid)
    if c and c.get('pinned') == m['id']:
        c['pinned'] = None
        world.touch('chat', cid)
    changed = False
    for r in world.reports.values():
        if r.get('msgId') == m['id'] and r.get('status') == 'open':
            r['status'] = 'resolved'
            world.touch('report', r['id'])
            changed = True
    if changed:
        world.log_only('site', 'reports')


# ================= کیف پول =================
def credit(world, uid: str, amount: int, type_: str, note: str = '') -> bool:
    u = world.user(uid)
    if not u or is_ai(u):
        return False
    w = u.setdefault('wallet', {'balance': 0, 'tx': []})
    w['balance'] = money(w.get('balance')) + money(amount)
    w.setdefault('tx', []).insert(0, {'id': 't' + rand(8), 'type': type_, 'amount': money(amount), 'note': note or '', 'date': now()})
    del w['tx'][300:]  # فقط 300 گردش آخر نگه داشته می‌شود (قبلاً اشتباهاً 300 تای اول حذف می‌شد)
    world.touch('user', uid)
    return True


def debit(world, uid: str, amount: int, type_: str, note: str = '') -> bool:
    u = world.user(uid)
    if not u:
        return False
    w = u.setdefault('wallet', {'balance': 0, 'tx': []})
    if money(w.get('balance')) < money(amount):
        return False
    w['balance'] = money(w.get('balance')) - money(amount)
    w.setdefault('tx', []).insert(0, {'id': 't' + rand(8), 'type': type_, 'amount': -money(amount), 'note': note or '', 'date': now()})
    del w['tx'][300:]
    world.touch('user', uid)
    return True


def earn_cap(world, u) -> int:
    v = u.get('earnCap')
    return int(v if v is not None else world.site.get('earnCap', 4))


def try_earn(world, uid: str, chat_id: str, m: dict) -> None:
    """هر پیام در گروه: 1 تومان (سقف در هر 10 ثانیه در سرور اعمال می‌شود)."""
    u = world.user(uid)
    if not u or is_ai(u) or world.is_admin(uid):
        return
    r = u.get('restrict') or {}
    if (r.get('earn') or 0) > now():
        return
    cap = earn_cap(world, u)
    if cap <= 0:
        return
    t = now()
    recent = 0
    for mid in reversed(world.chat_msgs.get(chat_id, [])):
        mm = world.msgs.get(mid)
        if not mm or mm.get('date', 0) < t - 10_000:
            break
        if mm.get('senderId') == uid and mm.get('earned'):
            recent += 1
    if recent >= cap:
        return
    m['earned'] = True
    world.dirty.add(('msg', m['id']))
    # پریمیوم: هر پیام گروه 2 تومان به‌جای 1
    credit(world, uid, 2 if is_premium(u) else 1, 'earn', 'ارسال پیام در گروه' + (' (پریمیوم ×2)' if is_premium(u) else ''))


# ================= عضویت و مدیریت گروه =================
def name_of(world, uid: str) -> str:
    u = world.user(uid)
    return strip_md(u.get('name') or '') if u else 'کاربر حذف‌شده'


def add_member(world, c: dict, uid: str, actor: str | None, by_link: bool = False) -> None:
    c['members'].append(uid)
    if uid == AI_ID:
        c['admins'].append(AI_ID)
        c['perms'][AI_ID] = {k: True for k in ('editChat', 'addMembers', 'removeMembers', 'editMsgs', 'deleteMsgs', 'pin', 'mute', 'ban', 'shield', 'titles', 'link')}
    world.touch('chat', c['id'])
    if c['type'] == 'group':
        if uid == AI_ID:
            service(world, c['id'], '🤖 دستیار هوشمند به گروه اضافه شد و مدیر شد')
        elif by_link:
            service(world, c['id'], f'{name_of(world, uid)} با لینک به گروه پیوست')
        elif actor:
            service(world, c['id'], f'{name_of(world, actor)} {name_of(world, uid)} را اضافه کرد')
    st = world.uc.setdefault(uid, {}).setdefault(c['id'], {})
    st.setdefault('readAt', now())
    world.touch('ud', uid)


def remove_member(world, c: dict, uid: str, actor: str, kind: str = 'kick', until: int | None = None) -> None:
    """kind: leave | kick | ban"""
    c['members'] = [m for m in c['members'] if m != uid]
    c['admins'] = [a for a in c.get('admins', []) if a != uid]
    c['perms'].pop(uid, None)
    if kind == 'ban':
        c['bans'] = [b for b in c.get('bans', []) if b.get('id') != uid]
        c['bans'].append({'id': uid, 'until': until if until is not None else FOREVER, 'by': actor})
    if c.get('pinned'):
        pm = world.msg(c['pinned'])
        if pm and pm.get('senderId') == uid and kind == 'ban':
            c['pinned'] = None
    world.touch('chat', c['id'])
    if c['type'] == 'group':
        if kind == 'leave':
            service(world, c['id'], f'{name_of(world, uid)} گروه را ترک کرد')
        elif kind == 'ban':
            service(world, c['id'], f'{name_of(world, uid)} توسط مدیریت از گروه حذف شد')
        else:
            service(world, c['id'], f'{name_of(world, actor)} {name_of(world, uid)} را حذف کرد')
    cn = 'گروه' if c['type'] == 'group' else 'کانال'
    if kind == 'ban':
        notify(world, uid, 'group', f'🔨 **شما در {cn} «{plain(c["title"])}» بن و اخراج شدید**{" (دائمی)." if not until or until >= FOREVER else "."}\nتوسط: {plain(name_of(world, actor))}')
    elif kind == 'kick':
        notify(world, uid, 'group', f'🚪 **شما از {cn} «{plain(c["title"])}» حذف شدید.**\nتوسط: {plain(name_of(world, actor))}')
    if not c['members'] and not is_system_chat(c):
        delete_chat(world, c['id'])


def mute_member(world, c: dict, uid: str, actor: str, until: int) -> None:
    c.setdefault('mutes', {})[uid] = until
    world.touch('chat', c['id'])
    cn = 'گروه' if c['type'] == 'group' else 'کانال'
    notify(world, uid, 'group', f'🤐 **شما در {cn} «{plain(c["title"])}» سکوت شدید**{" (دائمی)." if until >= FOREVER else " به مدت **" + fmt_dur(until - now()) + "**."}\nتوسط: {plain(name_of(world, actor))}')


def unmute_member(world, c: dict, uid: str) -> None:
    if c.get('mutes', {}).pop(uid, None) is not None:
        world.touch('chat', c['id'])


def delete_chat(world, cid: str) -> None:
    """حذف گفتگو با همهٔ پیام‌هایش (ردیف‌ها حذف می‌شوند)."""
    c = world.chats.pop(cid, None)
    if not c:
        return
    ids = list(world.chat_msgs.get(cid, []))
    for mid in ids:
        world.msgs.pop(mid, None)
        world.log_only('msg', mid)
    world.chat_msgs.pop(cid, None)
    world.pending.append(('DELETE FROM msgs WHERE chat=?', (cid,)))
    world.pending.append(('DELETE FROM chats WHERE id=?', (cid,)))
    world.pending.append(('DELETE FROM attacks WHERE chat=?', (cid,)))
    for aid in [a for a, x in world.attacks.items() if x.get('chatId') == cid]:
        world.attacks.pop(aid, None)
        world.attack_order = [x for x in world.attack_order if x != aid]
        world.log_only('attack', aid)
    for uid, uc in world.uc.items():
        if cid in uc:
            uc.pop(cid, None)
            world.dirty.add(('ud', uid))
    for uid, fl in world.folders.items():
        for f in fl:
            if cid in (f.get('chats') or []):
                f['chats'] = [x for x in f['chats'] if x != cid]
                world.dirty.add(('ud', uid))
    world.log_only('chat', cid)


def delete_account(world, uid: str) -> None:
    if uid not in world.users:
        return
    world.users.pop(uid, None)
    world.auth.pop(uid, None)
    world.pending.append(('DELETE FROM users WHERE id=?', (uid,)))
    for h in [h for h, t in world.tokens.items() if t['uid'] == uid]:
        world.tokens.pop(h, None)
    world.pending.append(('DELETE FROM tokens WHERE uid=?', (uid,)))
    for c in list(world.chats.values()):
        if uid not in c['members']:
            continue
        if c['type'] == 'private':
            delete_chat(world, c['id'])
            continue
        c['members'] = [m for m in c['members'] if m != uid]
        c['admins'] = [a for a in c.get('admins', []) if a != uid]
        c['perms'].pop(uid, None)
        c.get('mutes', {}).pop(uid, None)
        if c.get('owner') == uid:
            c['owner'] = next((a for a in c.get('admins', []) if a in c['members']), None) or (c['members'][0] if c['members'] else None)
        if not c['members'] and not is_system_chat(c):
            delete_chat(world, c['id'])
        else:
            world.touch('chat', c['id'])
    world.uc.pop(uid, None)
    world.folders.pop(uid, None)
    world.pending.append(('DELETE FROM userdata WHERE uid=?', (uid,)))
    for r in world.reports.values():
        if r.get('reporterId') == uid:
            r['reporterId'] = None
            world.touch('report', r['id'])
    world.log_only('user', uid)


# ================= حمله و سپر =================
def running_attacks(world, chat_id: str | None = None) -> list[dict]:
    return [a for a in world.attacks.values() if a.get('status') == 'running' and (chat_id is None or a.get('chatId') == chat_id)]


def start_attack(world, me: str, cid: str, type_: str) -> tuple[dict | None, str | None]:
    t = ATTACKS.get(type_)
    if not t:
        return None, 'نوع حمله نامعتبر است'
    c = world.chat(cid)
    u = world.user(me)
    if not c or c['type'] != 'group':
        return None, 'حمله فقط برای گروه‌ها امکان‌پذیر است'
    if me not in c['members']:
        return None, 'شما عضو این گروه نیستید'
    if is_system_chat(c) or c.get('noAttack'):
        return None, 'حمله به این گروه ممکن نیست'
    at = c.get('attacked')
    if at and at.get('type') == 'full':
        return None, 'این گروه قبلاً فتح شده است'
    if (c.get('shieldUntil') or 0) > now():
        return None, 'این گروه تا پایان سپر قابل حمله نیست'
    if running_attacks(world, cid):
        return None, 'این گروه هم‌اکنون زیر حمله است'
    if running_attacks(world) and any(a['by'] == me for a in running_attacks(world)):
        return None, 'شما هم‌اکنون یک حملهٔ در جریان دارید'
    if not world.is_admin(me):
        r = u.get('restrict') or {}
        if (r.get('attack') or 0) > now():
            return None, 'شما موقتاً از حمله محروم شده‌اید'
        if (u.get('attackBanUntil') or 0) > now():
            return None, 'شما از حمله محروم هستید'
    if money(u['wallet'].get('balance')) < t['cost']:
        return None, 'موجودی کافی نیست'
    debit(world, me, t['cost'], 'attack', 'هزینهٔ حملهٔ ' + t['name'])
    minutes = t['minutes']
    words = t['words']
    if world.cfg.test_fast:  # فقط تست محلی
        minutes, words = 1, 5
    a = {'id': 'a' + rand(8), 'chatId': cid, 'by': me, 'type': type_, 'started': now(), 'deadline': now() + minutes * MINUTE, 'words': 0, 'needed': words, 'status': 'running'}
    world.attacks[a['id']] = a
    world.attack_order.append(a['id'])
    world.touch('attack', a['id'])
    service(world, cid, f"{t['emoji']} {name_of(world, me)} «حملهٔ {t['name']}» را آغاز کرد — مهلت {minutes} دقیقه")
    for x in {c.get('owner'), *c.get('admins', [])} - {me, AI_ID, None}:
        notify(world, x, 'attack', f"{t['emoji']} **حمله به گروه «{plain(c['title'])}»**\n{plain(name_of(world, me))} حملهٔ «{t['name']}» را آغاز کرد. مهلت: {minutes} دقیقه — برای جلوگیری وارد گروه شوید و دکمهٔ «جلوگیری» را بزنید.")
    return a, None


def fail_attack(world, a: dict, reason: str) -> None:
    t = ATTACKS[a['type']]
    c = world.chat(a['chatId'])
    u = world.user(a['by'])
    a['status'] = 'failed'
    a['ended'] = now()
    a['reason'] = reason
    world.touch('attack', a['id'])
    if u and not world.is_admin(u['id']):
        u['attackBanUntil'] = now() + t['banHours'] * 3_600_000
        u['shameUntil'] = now() + t['shameHours'] * 3_600_000
        world.touch('user', u['id'])
    if c:
        service(world, c['id'], f"💔 «حملهٔ {t['name']}» {name_of(world, a['by'])} شکست خورد")
    if u:
        why = ' (با دکمهٔ جلوگیری متوقف شد).' if reason == 'stopped' else ' (مهلت تمام شد).'
        notify(world, u['id'], 'attack', f"💔 **حملهٔ «{t['name']}» شما شکست خورد**{why}\nجریمه: محرومیت {t['banHours']} ساعته از حمله و لقب «شکست خورده» تا {t['shameHours']} ساعت.")


def success_attack(world, a: dict) -> None:
    t = ATTACKS[a['type']]
    c = world.chat(a['chatId'])
    u = world.user(a['by'])
    n = now()
    a['status'] = 'success'
    a['ended'] = n
    world.touch('attack', a['id'])
    if c:
        c['attacked'] = {'type': a['type'], 'by': a['by'], 'at': n, 'until': FOREVER if t['labelHours'] is None else n + t['labelHours'] * 3_600_000}
        if a['type'] == 'full':
            c['noAttack'] = True
        world.touch('chat', c['id'])
        service(world, c['id'], f"🏆 این گروه توسط {name_of(world, a['by'])} حملهٔ کامل شده و فتح شد!" if a['type'] == 'full' else f"{t['emoji']} این گروه توسط {name_of(world, a['by'])} «حملهٔ {t['name']}» شد")
    if u:
        if a['type'] == 'full':
            u['fullWins'] = int(u.get('fullWins') or 0) + 1
            for wn, icon, reward in RANKS:
                if u['fullWins'] >= wn and wn not in (u.get('ranksClaimed') or []):
                    u.setdefault('ranksClaimed', []).append(wn)
                    credit(world, u['id'], reward, 'reward', f'جایزهٔ نشان {icon} برای {wn} حملهٔ کامل موفق')
                    notify(world, u['id'], 'wallet', f'🎗️ **نشان {icon}** برای {wn} حملهٔ کامل موفق گرفتی و **{fmt_money(reward)} تومان** جایزه گرفتی!')
        world.touch('user', u['id'])
        notify(world, u['id'], 'attack', f"🏆 **حملهٔ «{t['name']}» شما موفق شد**{' و گروه فتح شد!' if a['type'] == 'full' else '.'}\nگروه: «{plain(c['title']) if c else ''}»")
        if c and c.get('owner') != a['by']:
            notify(world, c['owner'], 'attack', f"💔 **گروه «{plain(c['title'])}» هدف حملهٔ موفق قرار گرفت**{' و فتح شد.' if a['type'] == 'full' else '.'}\nحمله‌کننده: {plain(name_of(world, a['by']))}")


def on_message_for_attack(world, c: dict, m: dict) -> None:
    if c['type'] != 'group' or m.get('svc'):
        return
    for a in running_attacks(world, c['id']):
        if a['by'] != m.get('senderId'):
            continue
        a['words'] += word_count(m.get('text'))
        if a['words'] >= a['needed']:
            success_attack(world, a)
        else:
            # پیشرفت حمله حداکثر هر 3 ثانیه یک بار نوشته می‌شود (صرفه‌جویی در نوشتن پایگاه داده)
            last = world.attack_dirty_at.get(a['id'], 0)
            world.log_only('attack', a['id'])
            if now() - last >= 3000:
                world.attack_dirty_at[a['id']] = now()
                world.touch('attack', a['id'])
            else:
                world.dirty.add(('attack', a['id']))


def settle_attacks(world) -> bool:
    changed = False
    for a in running_attacks(world):
        if now() > a['deadline']:
            fail_attack(world, a, 'time')
            changed = True
    # برچسب حمله‌های موقتی که زمانشان گذشته
    for c in world.chats.values():
        at = c.get('attacked')
        if at and at.get('until', FOREVER) < FOREVER and at['until'] <= now():
            c['attacked'] = None
            world.touch('chat', c['id'])
            changed = True
    return changed


def stop_attack(world, me: str, aid: str) -> tuple[bool, str]:
    a = world.attacks.get(aid)
    if not a or a.get('status') != 'running':
        return False, 'حمله در جریان نیست'
    c = world.chat(a['chatId'])
    if not c or not (c.get('owner') == me or has_perm(world, c, me, 'shield') or world.is_admin(me)):
        return False, 'دسترسی جلوگیری را ندارید'
    t = ATTACKS[a['type']]
    fail_attack(world, a, 'stopped')
    c.setdefault('mutes', {})[a['by']] = now() + 15 * MINUTE
    world.touch('chat', c['id'])
    body = f"حملهٔ {t['emoji']} «{t['name']}» کاربر {mention(a['by'], name_of(world, a['by']))} متوقف شد و این کاربر به مدت **15 دقیقه** سکوت شد 🤐"
    if AI_ID in c['members']:
        add_msg(world, c['id'], AI_ID, f"🛡️ **{plain(name_of(world, me))}** عزیز، دستور اجرا شد 🚬\n{body}")
    else:
        service(world, c['id'], f"🛡️ {name_of(world, me)} حملهٔ «{t['name']}» {name_of(world, a['by'])} را متوقف کرد؛ 15 دقیقه سکوت شد 🤐")
    notify(world, a['by'], 'group', f"🤐 **شما در گروه «{plain(c['title'])}» سکوت شدید** به مدت **15 دقیقه** (به دلیل حملهٔ متوقف‌شده).")
    return True, ''


def set_shield(world, me: str, cid: str, on: bool) -> tuple[bool, str]:
    c = world.chat(cid)
    if not c or c['type'] == 'private':
        return False, 'گروه پیدا نشد'
    if not (c.get('owner') == me or has_perm(world, c, me, 'shield') or world.is_admin(me)):
        return False, 'دسترسی سپر را ندارید'
    for a in running_attacks(world, cid):
        fail_attack(world, a, 'shield')
    c['shieldUntil'] = now() + 90 * MINUTE if on else 0
    world.touch('chat', cid)
    service(world, cid, f"🛡️ {name_of(world, me)} سپر گروه را {'برای 90 دقیقه فعال کرد' if on else 'غیرفعال کرد'}")
    return True, ''


# ================= کارهای مدیر سایت =================
def admin_log(world, actor: str, action: str, target: str, info=None) -> None:
    rec = {'actor': actor, 'action': action, 'target': target, 'info': info, 'created': now()}
    world.admin_log.appendleft(rec)
    world.pending.append(('INSERT INTO admin_log(actor,action,target,info,created) VALUES(?,?,?,?,?)', (actor, action, target, json.dumps(info, ensure_ascii=False), rec['created'])))


def admin_ban(world, actor: str, target: str, until: int | None) -> tuple[bool, str]:
    u = world.user(target)
    if not u or is_ai(u) or is_official(u) or target == ADMIN_ID:
        return False, 'این حساب قابل مسدودکردن نیست'
    if until is None:
        u['banned'] = False
        u.pop('bannedUntil', None)
        world.touch('user', target)
        notify(world, target, 'restrict', '✅ **مسدودی حساب شما برداشته شد.** اکنون می‌توانید وارد حساب شوید.', force=True)
        admin_log(world, actor, 'unban', target)
        return True, 'بن برداشته شد'
    u['banned'] = True
    u['bannedUntil'] = until
    world.touch('user', target)
    for h in [h for h, t in world.tokens.items() if t['uid'] == target and not t['ghost']]:
        world.tokens.pop(h, None)
    world.pending.append(('DELETE FROM tokens WHERE uid=? AND ghost=0', (target,)))
    notify(world, target, 'restrict', f"⛔ **حساب شما توسط مدیریت سایت مسدود شد**{' (دائمی).' if until >= FOREVER else '.'}\nبرای پیگیری، از همین گفتگو با مدیریت هماهنگ کنید.", force=True)
    admin_log(world, actor, 'ban', target, {'until': until})
    return True, 'کاربر بن شد'


def admin_restrict(world, actor: str, target: str, restrict: dict) -> tuple[bool, str]:
    u = world.user(target)
    if not u or target == ADMIN_ID:
        return False, 'کاربر پیدا نشد'
    L = {'msg': 'ارسال پیام', 'attack': 'حمله به گروه‌ها', 'create': 'ساخت گروه/کانال', 'earn': 'کسب تومان'}
    new = {}
    for k in L:
        v = restrict.get(k, 0)
        if v in (None, 0, '0'):
            new[k] = 0
        elif v == FOREVER or v == 'inf':
            new[k] = FOREVER
        else:
            try:
                v = int(v)
            except Exception:
                return False, 'مقدار محدودیت نامعتبر است'
            new[k] = v if v > 1_000_000_000_000 else now() + v
    u['restrict'] = new
    world.touch('user', target)
    parts = [f"• **{L[k]}** — {'دائمی' if new[k] >= FOREVER else 'به مدت ' + fmt_dur(new[k] - now())}" for k in L if new[k] > now()]
    notify(world, target, 'restrict', ('🚫 **محدودیت‌های جدید حساب شما توسط مدیریت سایت:**\n' + '\n'.join(parts)) if parts else '✅ **همهٔ محدودیت‌های حساب شما برداشته شد.**', force=True)
    admin_log(world, actor, 'restrict', target, new)
    return True, 'محدودیت‌ها ذخیره شد'


def admin_deposit(world, actor: str, target: str, amount: int, note: str, cap=None) -> tuple[bool, str]:
    u = world.user(target)
    if not u or is_ai(u):
        return False, 'کاربر پیدا نشد'
    if amount:
        credit(world, target, amount, 'deposit', note or 'واریز مدیریت')
        notify(world, target, 'wallet', f"💰 **{fmt_money(amount)} تومان** توسط مدیریت سایت به کیف پول شما واریز شد{(' — «' + plain(note) + '»') if note else ''}.\nموجودی فعلی: **{fmt_money(u['wallet']['balance'])} تومان**", force=True)
    if cap is not None:
        u['earnCap'] = max(0, min(50, int(cap)))
        world.touch('user', target)
        notify(world, target, 'wallet', f"⚙️ سقف کسب تومان شما توسط مدیریت سایت به **{u['earnCap']} تومان در هر 10 ثانیه** تغییر کرد.", force=True)
    admin_log(world, actor, 'deposit', target, {'amount': amount, 'note': note})
    return True, f'{fmt_money(amount)} تومان واریز شد'


def admin_message(world, actor: str, target: str, text: str) -> tuple[bool, str]:
    u = world.user(target)
    if not u or is_ai(u) or is_official(u):
        return False, 'کاربر پیدا نشد'
    cid = private_chat_id(world, actor, target)
    add_msg(world, cid, actor, text)
    world.uc.setdefault(actor, {}).setdefault(cid, {})['readAt'] = now()
    world.touch('ud', actor)
    return True, cid


def admin_broadcast(world, actor: str, text: str, to_channel: bool = False) -> int:
    if to_channel:
        c = world.chat(UN_CHANNEL)
        if c:
            add_msg(world, UN_CHANNEL, actor, text, {'views': []})
        return 1
    n = 0
    for uid, u in world.users.items():
        if uid in (ADMIN_ID, OFFICIAL_ID, AI_ID) or u.get('deleted'):
            continue
        if notify(world, uid, 'system', text, force=True, broadcast=True):
            n += 1
    admin_log(world, actor, 'broadcast', '', {'n': n, 'text': plain(text, 100)})
    return n


def admin_chat_action(world, actor: str, cid: str, action: str) -> tuple[bool, str]:
    c = world.chat(cid)
    if not c or c['type'] == 'private':
        return False, 'گفتگو پیدا نشد'
    label = 'گروه' if c['type'] == 'group' else 'کانال'
    if action in ('lock', 'unlock'):
        if is_system_chat(c):
            return False, 'گفتگوهای رسمی قابل قفل نیستند'
        c['locked'] = action == 'lock'
        world.touch('chat', cid)
        service(world, cid, '🔒 ارسال پیام توسط مدیریت سایت قفل شد' if c['locked'] else '🔓 ارسال پیام باز شد')
        admin_log(world, actor, action, cid)
        return True, 'انجام شد'
    if action in ('noattack', 'attackable'):
        if c['type'] != 'group':
            return False, 'فقط برای گروه'
        c['noAttack'] = action == 'noattack'
        world.touch('chat', cid)
        admin_log(world, actor, action, cid)
        return True, 'انجام شد'
    if action in ('ban', 'unban'):
        if is_system_chat(c):
            return False, 'گفتگوهای رسمی قابل مسدودکردن نیستند'
        c['banned'] = action == 'ban'
        c['bannedBy'] = actor if c['banned'] else None
        for a in running_attacks(world, cid):
            fail_attack(world, a, 'shield')
        world.touch('chat', cid)
        if c.get('owner') and c['owner'] != actor:
            notify(world, c['owner'], 'restrict', f"⛔ **{label} «{plain(c['title'])}» توسط مدیریت سایت {'مسدود شد' if c['banned'] else 'از مسدودی خارج شد'}.**", force=True)
        admin_log(world, actor, action, cid)
        return True, 'انجام شد'
    if action == 'delete':
        if is_system_chat(c):
            return False, 'گفتگوهای رسمی قابل حذف نیستند'
        delete_chat(world, cid)
        admin_log(world, actor, 'delete-chat', cid)
        return True, 'حذف شد'
    return False, 'عمل نامشخص'


def admin_set_site(world, actor: str, patch: dict) -> tuple[bool, str]:
    s = dict(world.site)
    if 'welcome' in patch:
        w = v_text(str(patch['welcome'] or ''), 1500).strip()
        if not w:
            return False, 'متن خوش‌آمد خالی است'
        s['welcome'] = w
    for k, lo, hi in (('earnCap', 0, 50), ('aiPerMin', 1, 60), ('aiPerDay', 1, 2000), ('premiumPrice',) + PREMIUM_PRICE_RANGE):
        if k in patch:
            try:
                v = int(patch[k])
            except Exception:
                return False, 'عدد نامعتبر'
            if not lo <= v <= hi:
                return False, 'عدد خارج از محدوده'
            s[k] = v
    world.site = s
    world.kv['site'] = s
    world.touch('kv', 'site')
    admin_log(world, actor, 'site', '', {k: s[k] for k in patch if k in s})
    return True, 'ذخیره شد'


def admin_set_premium(world, actor: str, target: str, days: int) -> tuple[bool, str]:
    """دادن/گرفتن پریمیوم توسط مدیر سایت (روز؛ 0 یعنی پایان فوری)."""
    u = world.user(target)
    if not u or is_ai(u):
        return False, 'کاربر پیدا نشد'
    if days < 0 or days > 3650:
        return False, 'تعداد روز نامعتبر است'
    if days == 0:
        u['premiumUntil'] = 0
        msg = 'پریمیوم کاربر پایان یافت'
        notify(world, target, 'wallet', '💎 اشتراک پریمیوم شما توسط مدیریت سایت پایان یافت.', force=True)
    else:
        base = max(now(), int(u.get('premiumUntil') or 0))
        u['premiumUntil'] = base + days * DAY
        msg = f'{days} روز پریمیوم داده شد (تا {fmt_dur(days * DAY)} دیگر)'
        notify(world, target, 'wallet', f'💎 **{days} روز پریمیوم** توسط مدیریت سایت به حساب شما اضافه شد.\nمزیت‌ها: نشان پریمیوم، سقف دستیار دو برابر، 2 تومان به‌ازای هر پیام گروه، یک گروه و یک کانال اضافه.', force=True)
    world.touch('user', target)
    admin_log(world, actor, 'premium', target, {'days': days, 'until': u['premiumUntil']})
    return True, msg


def admin_phrase(world, actor: str, phrase: str) -> tuple[bool, str]:
    p = norm_text(phrase)
    if len(p) < 3:
        return False, 'جملهٔ امنیتی خیلی کوتاه است'
    from .util import phrase_hash
    s = dict(world.site)
    s['adminPhraseHash'] = phrase_hash(p)
    world.site = s
    world.kv['site'] = s
    world.touch('kv', 'site')
    admin_log(world, actor, 'phrase', '')
    return True, 'جملهٔ امنیتی تغییر کرد'


def resolve_report(world, actor: str, rid: str, notify_reporter: bool = True) -> tuple[bool, str]:
    r = world.reports.get(rid)
    if not r:
        return False, 'گزارش پیدا نشد'
    r['status'] = 'resolved'
    world.touch('report', rid)
    if notify_reporter and r.get('reporterId'):
        notify(world, r['reporterId'], 'report', '✅ **گزارش شما بررسی شد.** از اطلاع‌رسانی شما سپاسگزاریم؛ در صورت نیاز، مدیریت سایت با شما هماهنگ می‌کند.')
    admin_log(world, actor, 'resolve-report', rid)
    return True, 'بررسی‌شده علامت خورد'


def delete_report(world, actor: str, rid: str) -> tuple[bool, str]:
    if world.reports.pop(rid, None) is None:
        return False, 'گزارش پیدا نشد'
    world.report_order = [x for x in world.report_order if x != rid]
    world.pending.append(('DELETE FROM reports WHERE id=?', (rid,)))
    world.log_only('report', rid)
    admin_log(world, actor, 'delete-report', rid)
    return True, 'حذف شد'
