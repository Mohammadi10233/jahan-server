"""ابزارهای مشترک سرور: زمان، شناسه، هش، اعتبارسنجی ورودی."""
from __future__ import annotations

import base64
import hashlib
import html
import re
import secrets
import string
import time
import unicodedata

MINUTE = 60_000
HOUR = 3_600_000
DAY = 86_400_000
FOREVER = 4_102_444_800_000  # سال 2100
ADMIN_ID = '25802580'
OFFICIAL_ID = '400000'
AI_ID = 'ai'
UN_CHANNEL = 'c_un_channel'
UN_GROUP = 'c_un_group'
SYSTEM_ID = 'system'
FREE_EMBLEMS = ['star', 'fire', 'heart', 'bolt', 'leaf']
# قیمت نمادهای پولی (تومان) — 8000 تا 200000؛ منبع حقیقت همین‌جاست
EMBLEM_PRICES = {
    'crown': 8000, 'diamond': 12000, 'rocket': 18000, 'lion': 25000, 'wolf': 32000,
    'eagle': 40000, 'tiger': 50000, 'skull': 60000, 'snake': 70000, 'shark': 80000,
    'volcano': 90000, 'ice': 100000, 'galaxy': 110000, 'comet': 120000, 'sun': 130000,
    'moon': 140000, 'rainbow': 150000, 'flower': 160000, 'butterfly': 170000, 'horse': 180000,
    'mask': 185000, 'trophy': 190000, 'dragon': 195000, 'unicorn': 197000, 'ring': 200000,
}
ALL_EMBLEMS = FREE_EMBLEMS + list(EMBLEM_PRICES.keys())
SLOT_PRICES = {3: 5000, 4: 12000, 5: 25000, 6: 75000}
ATTACKS = {
    'ground': dict(cost=500, minutes=5, words=4000, banHours=1, shameHours=2, labelHours=12, name='زمینی', emoji='🪖'),
    'air': dict(cost=2500, minutes=12, words=12000, banHours=4, shameHours=8, labelHours=30, name='هوایی', emoji='✈️'),
    'sea': dict(cost=6500, minutes=20, words=21000, banHours=24, shameHours=30, labelHours=45, name='دریایی', emoji='🚢'),
    'full': dict(cost=10000, minutes=30, words=33000, banHours=1, shameHours=2, labelHours=None, name='کامل', emoji='⚔️'),
}
RANKS = [[3, '🎗️', 1000], [5, '🥉', 2000], [10, '🥈', 3000], [25, '🥇', 5000], [50, '🏅', 7000], [125, '🎖️', 10000],
         [250, '🏆', 15000], [1000, '🪄', 35000], [5000, '🎩', 75000], [10000, '⚔️', 100000], [25000, '🔱', 200000]]
PERM_KEYS = ['editChat', 'addMembers', 'removeMembers', 'editMsgs', 'deleteMsgs', 'pin', 'mute', 'ban', 'shield', 'titles', 'link']
NOTIF_TYPES = ['restrict', 'group', 'wallet', 'attack', 'report', 'system']
RESTRICT_KEYS = ['msg', 'attack', 'create', 'earn']
PRIVACY_KEYS = ['id', 'add', 'msg', 'photo', 'bio']
SITE_DEFAULTS = {'welcome': 'به جهان چهارم خوش آمدی، {name}! 🌍\nشناسه عددی تو: {id}\n\n• برای ساخت گروه یا کانال، منوی ☰ را باز کن.\n• با نگه‌داشتن انگشت روی هر پیام (یا کلیک راست) می‌توانی پاسخ بدهی، ویرایش کنی، حذف کنی یا گزارش بدهی.\n• سوالی داری؟ از منوی ☰ «دستیار هوشمند» را بپرس.',
                 'earnCap': 4, 'aiPerMin': 3, 'aiPerDay': 90, 'premiumPrice': 50000}
# پریمیوم: خرید با کیف پول برای 30 روز (قیمت از تنظیمات سایت؛ مدیر سایت همیشه پریمیوم است)
PREMIUM_DAYS = 30
PREMIUM_PRICE_RANGE = (0, 10_000_000)
THEME_KEYS = ('light', 'dark', 'auto', 'sday', 'sarctic', 'sblue', 'sdarkblue', 'snight')
FONT_KEYS = ('vazirmatn', 'sahel', 'estedad')

_ID_CHARS = string.ascii_lowercase + string.digits
_IMG_RE = re.compile(r'^data:image/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$')
_AUDIO_RE = re.compile(r'^data:audio/(mp4|aac|mpeg|webm|ogg|wav)(?:;codecs=[A-Za-z0-9.,\-]+)?;base64,([A-Za-z0-9+/=]+)$')
_FILE_RE = re.compile(r'^data:(?:application/(?:pdf|zip|xml|json|octet-stream|msword|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.[a-z.]+)|text/(?:plain|csv|markdown));base64,([A-Za-z0-9+/=]+)$')
_LINK_RE = re.compile(r'^[a-z]{15}$')
_NUM_RE = re.compile(r'^\d{6,12}$')


def now() -> int:
    return int(time.time() * 1000)


def is_premium(u: dict | None) -> bool:
    """مدیر سایت همیشه پریمیوم است؛ بقیه تا پایان `premiumUntil`."""
    if not u:
        return False
    return u.get('id') == ADMIN_ID or int(u.get('premiumUntil') or 0) > now()


def rand(n: int = 8) -> str:
    return ''.join(secrets.choice(_ID_CHARS) for _ in range(n))


def token_new() -> str:
    return secrets.token_urlsafe(48)


def sha256_hex(s: str) -> str:
    return hashlib.sha256(s.encode('utf-8')).hexdigest()


def phrase_hash(phrase: str) -> str:
    return sha256_hex('phrase:' + phrase.strip())


def pbkdf2(pass_: str, salt: str, iterations: int = 100_000) -> str:
    return hashlib.pbkdf2_hmac('sha-256', pass_.encode('utf-8'), salt.encode('utf-8'), iterations).hex()


def digits(s, maxlen: int = 12) -> str:
    """فقط ارقام (حتی فارسی/عربی) را به انگلیسی برمی‌گرداند."""
    if s is None:
        return ''
    t = unicodedata.normalize('NFKC', str(s))
    return ''.join(ch for ch in t if ch.isdigit())[:maxlen]


def norm_text(s) -> str:
    """یکسان‌سازی ی/ک عربی، حذف نویسه‌های جهت و فشرده‌کردن فاصله‌ها."""
    s = str(s or '').replace('ي', 'ی').replace('ك', 'ک').replace('\u200c', ' ').replace('\u200f', ' ').replace('\u200e', ' ')
    return ' '.join(s.split()).strip()


def is_data_url(v, kind: str = 'image', max_bytes: int = 900_000) -> bool:
    if not isinstance(v, str) or len(v) > int(max_bytes * 4 / 3) + 64:
        return False
    rx = {'image': _IMG_RE, 'audio': _AUDIO_RE, 'file': _FILE_RE}[kind]
    m = rx.match(v)
    if not m:
        return False
    try:
        return len(base64.b64decode(m.group(m.lastindex), validate=True)) <= max_bytes  # آخرین گروه = دادهٔ base64
    except Exception:
        return False


def clean_data_url(v, kind: str = 'image', max_bytes: int = 900_000):
    return v if is_data_url(v, kind, max_bytes) else None


def file_name_safe(name: str, maxlen: int = 60) -> str:
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', '_', str(name or 'file'))
    name = name.strip().strip('.')
    return (name or 'file')[:maxlen]


def v_text(s, maxlen: int) -> str:
    s = str(s if s is not None else '')
    s = ''.join(ch for ch in s if ch == '\n' or ch == '\t' or ord(ch) >= 32 and ord(ch) != 0x7f)
    return s[:maxlen]


def v_name(s, maxlen: int = 40) -> str:
    return v_text(str(s or '').strip(), maxlen)


def v_link(code) -> str | None:
    """لینک گفتگو: فقط 15 حرف لاتین کوچک."""
    if not isinstance(code, str):
        return None
    c = code.strip().lower().replace('-', '').replace('.', '')
    return c if _LINK_RE.match(c) else None


def word_count(text: str) -> int:
    """کلمه = توکنی که حداقل یک حرف دارد و فقط از عدد/نماد تشکیل نشده است."""
    n = 0
    for tok in str(text or '').split():
        if not tok:
            continue
        has_letter = any(ch.isalpha() for ch in tok)
        only_sym = all(not ch.isalpha() for ch in tok)
        if has_letter and not only_sym:
            n += 1
    return n


_MD_RE = re.compile(r'```[\s\S]*?```|`[^`\n]*`')


def strip_md(s: str) -> str:
    s = _MD_RE.sub(lambda m: m.group(0).replace('`', ''), str(s or ''))
    s = re.sub(r'(\*\*|__|~~|==|\|\||\+\+|!!|@@|##|%%|\$\$|\^\^)', '', s)
    s = re.sub(r'@\[([^\]]+)\]\([^)]*\)', r'\1', s)
    return s


def plain(s: str, maxlen: int = 120) -> str:
    return strip_md(s).replace('\n', ' ')[:maxlen]


def money(n) -> int:
    try:
        return int(round(float(n or 0)))
    except Exception:
        return 0


def fmt_money(n) -> str:
    return f'{money(n):,}'


def fmt_dur(ms: int) -> str:
    """مدت زمان با اعداد انگلیسی برای متن‌های سرور."""
    if ms >= FOREVER:
        return 'برای همیشه'
    if ms % DAY == 0:
        return f'{ms // DAY} روز'
    if ms % HOUR == 0:
        return f'{ms // HOUR} ساعت'
    if ms % MINUTE == 0:
        return f'{ms // MINUTE} دقیقه'
    return f'{max(1, ms // 1000)} ثانیه'


def mention(uid: str, name: str) -> str:
    nm = re.sub(r'[\[\]()]', '', str(name or 'کاربر'))
    return f'@[{nm}](u:{uid})'


def h(s) -> str:
    return html.escape(str(s or ''), quote=True)
