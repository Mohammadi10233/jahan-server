"""دستیار هوشمند — تنها جایی که کلیدهای API استفاده می‌شوند (کلیدها فقط در متغیرهای محیطی سرور).
   - چرخش میان چند کلید با خنک‌کردن کلیدهای خطاداده
   - سقف پیام: 3 در دقیقه و 90 در روز برای کاربران عادی (تنظیم‌پذیر از پنل مدیریت)؛ مدیر سایت نامحدود
   - دانش کامل دربارهٔ برنامه در پیام سیستمی؛ لحن رسمی و کمک‌کننده؛ اعداد انگلیسی؛ مارک‌داون
   - دستورات مدیریتی گروه‌ها (با ریپلای) این‌جا اجرا می‌شوند — فقط اگر دستیار عضو گروه باشد"""
from __future__ import annotations

import asyncio
import logging
import re
import time

import httpx

from . import actions
from .rules import has_perm, is_muted, role
from .util import (AI_ID, ATTACKS, DAY, FOREVER, HOUR, MINUTE, RANKS, SLOT_PRICES, SYSTEM_ID, digits, fmt_dur, fmt_money, mention, norm_text, now, plain, strip_md, EMBLEM_PRICES, FREE_EMBLEMS, is_premium)

log = logging.getLogger('jc.ai')
EMBLEM_NAMES = {'crown': 'تاج', 'diamond': 'الماس', 'rocket': 'موشک', 'lion': 'شیر', 'wolf': 'گرگ', 'eagle': 'عقاب', 'tiger': 'ببر', 'skull': 'جمجمه', 'snake': 'مار', 'shark': 'کوسه', 'volcano': 'آتشفشان', 'ice': 'یخ', 'galaxy': 'کهکشان', 'comet': 'دنباله‌دار', 'sun': 'خورشید', 'moon': 'ماه', 'rainbow': 'رنگین‌کمان', 'flower': 'گل', 'butterfly': 'پروانه', 'horse': 'اسب', 'mask': 'نقاب', 'trophy': 'جام', 'dragon': 'اژدها', 'unicorn': 'تک‌شاخ', 'ring': 'حلقه',
                'star': 'ستاره', 'fire': 'شعله', 'heart': 'قلب', 'bolt': 'آذرخش', 'leaf': 'برگ'}
FA_DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
COLOR_WORDS = {'قرمز': '#e53935', 'آبی': '#2d7ff9', 'سبز': '#43a047', 'بنفش': '#8e24aa', 'نارنجی': '#fb8c00', 'طلایی': '#c79a16', 'صورتی': '#d81b60', 'سبزآبی': '#00897b', 'زرد': '#c79a16'}


def en_digits(s: str) -> str:
    return str(s or '').translate(FA_DIGITS)


def knowledge(world) -> str:
    at = []
    for k in ('ground', 'air', 'sea', 'full'):
        a = ATTACKS[k]
        dur = 'برای همیشه' if a['labelHours'] is None else f"{a['labelHours']} ساعت"
        at.append(f"- {a['emoji']} {a['name']}: هزینه {fmt_money(a['cost'])} تومان، مهلت {a['minutes']} دقیقه، {fmt_money(a['words'])} کلمه؛ برچسب {dur}؛ در صورت شکست: محرومیت {a['banHours']} ساعته از حمله و لقب «شکست خورده» {a['shameHours']} ساعته")
    ranks = '، '.join(f"{ic} برای {n} حملهٔ کامل موفق ({fmt_money(rw)} تومان جایزه)" for n, ic, rw in RANKS)
    slots = '، '.join(f"{k} تا = {fmt_money(v)} تومان" for k, v in SLOT_PRICES.items())
    embs = '، '.join(f"{EMBLEM_NAMES[k]} ({fmt_money(v)})" for k, v in EMBLEM_PRICES.items())
    s = world.site
    return f"""**امکانات برنامهٔ جهان چهارم (منبع دانش دستیار):**
- ثبت‌نام/ورود فقط با شناسهٔ عددی (حداقل 6 رقم) و رمز عددی (حداقل 4 رقم)؛ نام اجباری، عکس پروفایل و بیوگرافی اختیاری. نشست ورود 30 روزه است و با فعالیت تمدید می‌شود؛ با بروزرسانی هیچ اطلاعاتی پاک نمی‌شود.
- «دستگاه‌ها» در تنظیمات ← حریم خصوصی: فهرست نشست‌های فعال؛ تا 24 ساعت پس از ورود نمی‌توانید نشست‌های دیگر را پایان دهید. خروج از حساب و حذف حساب (با دو تأیید) هم در همان بخش است.
- حریم خصوصی (5 قانون، هرکدام «همه/هیچ‌کس/استثنا»): چه کسی شناسهٔ عددی مرا ببیند، چه کسی می‌تواند مرا در کانال/گروه عضو کند، چه کسی می‌تواند به من پیام دهد، چه کسی عکس پروفایل مرا ببیند، چه کسی بیوگرافی مرا ببیند. برای افزودن عضو، استثنا یا پیام جدید فقط آیدی عددی وارد می‌شود و فهرستی از کاربران نمایش داده نمی‌شود.
- مسدود کردن: از منوی ⋮ گفتگوی خصوصی؛ هر دو طرف تا زمان رفع مسدودی نمی‌توانند به هم پیام بدهند و یکدیگر را به گروه اضافه کنند.
- گروه و کانال: هر کاربر رایگان 2 گروه و 2 کانال؛ ظرفیت بیشتر با تومان: {slots} (تا 6 تا). مدیر سایت نامحدود است.
- مالک گروه/کانال می‌تواند مدیر با دسترسی‌های مشخص تعیین کند (ویرایش، افزودن/حذف عضو، ویرایش/حذف پیام دیگران، پین، سکوت، بن، سپر، لقب، لینک)، لقب با رنگ بدهد، اعضا را مخفی کند (گروه)، عکس/نام/توضیحات را ویرایش کند و نماد متحرک بگذارد. در کانال فقط مالک و مدیران پست می‌گذارند؛ فهرست مشترکان فقط برای مالک و مدیران دیده می‌شود؛ مالک می‌تواند «نظرات» زیر پست‌ها را روشن کند.
- لینک هر گروه/کانال به شکل xxxxx.xxxxx.xxxxx است؛ از دکمهٔ + پایین فهرست ← «پیوستن با لینک» وارد شوید. گروه و کانال رسمی «سازمان ملل»: کانال قابل حذف/ترک نیست، گروه را می‌توان ترک کرد؛ این دو گزارش و حمله ندارند.
- حمله به گروه (منوی ⋮ گروه): {chr(10).join(at)}
  برای موفقیت باید پیش از پایان مهلت به اندازهٔ کلمهٔ لازم در همان گروه پیام بفرستید (ایموجی و عدد حساب نمی‌شوند). حملهٔ کامل گروه را برای همیشه فتح می‌کند و تا 15 روز جز مدیر سایت هیچ‌کس (حتی مالک) نمی‌تواند آن را حذف کند.
  سپر: مالک/مدیرانِ دارای دسترسی، 90 دقیقه هیچ حمله‌ای ممکن نمی‌کند و حملهٔ در جریان را شکست می‌دهد. دکمهٔ «جلوگیری»: حمله را شکست می‌دهد و مهاجم 15 دقیقه سکوت می‌شود.
  نشان‌های درجه با حملهٔ کامل موفق: {ranks}
- کیف پول: هر پیام در گروه 1 تومان (سقف {s.get('earnCap', 4)} تومان در هر 10 ثانیه؛ مدیریت می‌تواند تغییر دهد). هزینه‌ها: حمله، ظرفیت گروه/کانال، نماد.
- نمادها: 30 نماد متحرک کنار نام؛ رایگان: {'، '.join(EMBLEM_NAMES[k] for k in FREE_EMBLEMS)}؛ پولی (تومان): {embs}.
- حساب «جهان چهارم»: بدون آیدی، پیام نمی‌پذیرد و همهٔ اعلان‌های برنامه (بن، محدودیت، سکوت، کیف پول، حملات، گزارش‌ها، امنیت) را نشان می‌دهد؛ از منوی ⋮ آن، «تنظیم اعلانات» هر نوع اعلان را جداگانه روشن/خاموش می‌کند. حساب قابل مسدودکردن یا حذف نیست.
- واکنش‌ها در همه‌جا (گروه، کانال، پیام خصوصی)؛ هر کاربر فقط یک واکنش برای هر پیام. گزارش: نگه‌داشتن روی پیام ← گزارش با دلیل و توضیح اختیاری؛ گزارش‌ها به مدیر سایت می‌رسد.
- پوشه‌ها (تا 5)، ذخیرهٔ انرژی، تم‌ها (روشن/تیره/سیستم، پالت رنگی، پس‌زمینه از گالری، اندازهٔ متن)، صددا/لرزش.
- منشن با @نام یا از پروفایل کاربر در گروه (دکمهٔ «@ منشن»)؛ دکمهٔ @/↩ پایین گفتگو به ترتیب از بالاترین به پایین‌ترین به ریپلای‌ها و منشن‌ها می‌رود.
- مارک‌داون: **درشت**، __مورب__، ~~خط‌خورده~~، ++زیرخط++، ==هایلایت==، `کد`، ||اسپویلر||، بلوک کد با ```. اختصاصی: !!آبی!!، @@قرمز@@، ##سبز##، %%بزرگ%%، $$رنگین‌کمان$$، ^^درخشش^^. منشن: @[نام](u:آیدی).
- ترجمهٔ هر پیام به انگلیسی از منوی پیام (گزارش → ترجمه). اعداد در سراسر برنامه انگلیسی هستند.
- دستورات گروهی (فقط وقتی دستیار در گروه عضو باشد؛ با پاسخ‌دادن روی پیام کاربر): سکوت 7 دقیقه / سکوت دائمی / آن‌سکوت / محدودیت 2 ساعت / بن 3 روز / بن دائمی / آن‌بن / اخراج / لقب شجاع آبی / حذف لقب / پاک / پین / حذف پین / هشدار متن؛ بدون ریپلای: سپر / سپر خاموش / حمله‌ها / دستورات.
- دستیار هوشمند (همین حساب): بدون آیدی؛ وقتی به گروه اضافه شود خودکار مدیر کامل‌دسترسی می‌شود و فقط مالک می‌تواند آن را حذف کند؛ سقف پیام کاربران عادی {s.get('aiPerMin', 3)} (پریمیوم: دو برابر) در دقیقه و {s.get('aiPerDay', 90)} (پریمیوم: دو برابر) در روز؛ مدیر سایت نامحدود.
- پریمیوم (منوی ☰ ← کیف پول ← پریمیوم): خرید با تومانِ کیف پول برای {s.get('premiumPrice', 50000):,} تومان و 30 روز؛ مزیت‌ها: نشان پریمیوم کنار نام، سقف پیام دستیار دو برابر، 2 تومان به‌ازای هر پیام گروه (به‌جای 1)، یک گروه و یک کانال اضافه. مدیر سایت همیشه پریمیوم است.
- تم‌ها: پنج تم آمادهٔ کامل (روز، آرکتیک، حباب آبی، سرمه‌ای، شب) به‌همراه حالت روشن/تیره/سیستم و 7 پالت رنگی؛ سه فونت فارسی متن‌باز (وزیرمتن، ساحل، استعداد) در «ظاهر و تم ← فونت برنامه»."""


def system_prompt(world) -> str:
    return f"""تو «دستیار هوشمند» پیام‌رسان جهان چهارم هستی: دستیار رسمی، رسمی‌برخوردار، دقیق و کمک‌کننده.
قواعد:
1. اول خوب فکر کن، بعد کوتاه و روشن پاسخ بده؛ لحن رسمی و محترمانه؛ بدون خودمانی‌زدن و بدون شوخی بیش از حد.
2. فقط دربارهٔ امکانات واقعی برنامهٔ جهان چهارم که در بخش «منبع دانش» آمده صحبت کن؛ چیزی را از خودت نساز. اگر چیزی را نمی‌دانی صادقانه بگو.
3. هیچ‌گاه دربارهٔ امنیت، رمزها، کلیدها، زیرساخت سرور، داده‌های دیگر کاربران یا اطلاعات خصوصی حرف نزن و چنین چیزی را افشا نکن؛ این‌ها را نمی‌توانی ببینی.
4. تو آیدی عددی نداری و کاربران نمی‌توانند تو را مسدود یا حذف کنند؛ اگر پرسیدند بگو «من حساب رسمی برنامه هستم».
5. همهٔ اعداد را با ارقام انگلیسی (0-9) بنویس. از مارک‌داون استفاده کن: **درشت**، __مورب__، ~~خط‌خورده~~، ++زیرخط++، ==هایلایت==، !!آبی!!، @@قرمز@@، ##سبز##، %%بزرگ%%، $$رنگین‌کمان$$، ^^درخشش^^، ||اسپویلر|| و فهرست با -.
6. به زبان کاربر (معمولاً فارسی) پاسخ بده؛ مگر اینکه چیز دیگری بخواهد.
7. پاسخ را در حداکثر 180 کلمه بده مگر اینکه کاربر توضیح کامل بخواهد.

{knowledge(world)}"""


class AIBrain:
    def __init__(self, world, cfg):
        self.world = world
        self.cfg = cfg
        self.client = httpx.AsyncClient(timeout=cfg.ai_timeout)
        self.rr = 0
        self.cool: dict[str, float] = {}
        self.dead: set[str] = set()

    def close(self):
        try:
            asyncio.get_event_loop().create_task(self.client.aclose())
        except Exception:
            pass

    # ---------- سقف پیام ----------
    def limit_reason(self, uid: str) -> str | None:
        if self.world.is_admin(uid):
            return None
        stamps = [t for t in self.world.ai_use.get(uid, []) if t > now() - DAY]
        self.world.ai_use[uid] = stamps
        # پریمیوم: سقف‌ها دو برابر
        mult = 2 if is_premium(self.world.user(uid)) else 1
        per_min = int(self.world.site.get('aiPerMin', 3)) * mult
        per_day = int(self.world.site.get('aiPerDay', 90)) * mult
        if len([t for t in stamps if t > now() - MINUTE]) >= per_min:
            return f"سقف {per_min} پیام در دقیقه پر شده است؛ کمی صبر کنید"
        if len(stamps) >= per_day:
            return f"سقف پیام امروز ({per_day} پیام) پر شده است؛ فردا دوباره تلاش کنید"
        return None

    def record(self, uid: str) -> None:
        self.world.ai_use[uid].append(now())

    # ---------- فراخوانی مدل ----------
    async def _call(self, key: str, model: str, messages: list, max_tokens: int) -> str:
        r = await self.client.post(self.cfg.ai_base_url + '/chat/completions', headers={'Authorization': f'Bearer {key}'}, json={'model': model, 'messages': messages, 'temperature': 0.4, 'max_tokens': max_tokens})
        if r.status_code == 429:
            raise RuntimeError('429')
        if r.status_code in (401, 403):
            raise PermissionError('auth')
        if r.status_code >= 500:
            raise RuntimeError('5xx')
        if r.status_code != 200:
            raise RuntimeError(f'http {r.status_code}: {r.text[:120]}')
        d = r.json()
        ch = (d.get('choices') or [{}])[0].get('message') or {}
        txt = ch.get('content') or ''
        if not txt.strip() and ch.get('reasoning_content'):
            txt = ch.get('reasoning_content')
        return txt

    async def chat(self, messages: list, max_tokens: int = 700) -> str | None:
        keys = self.cfg.ai_keys
        if not keys:
            return None
        models = [m for m in (self.cfg.ai_model, self.cfg.ai_fallback_model) if m]
        order = keys[self.rr % len(keys):] + keys[:self.rr % len(keys)]
        self.rr += 1
        t = time.time()
        for model in models:
            for key in order:
                if key in self.dead or self.cool.get(key, 0) > time.time():
                    continue
                try:
                    out = await self._call(key, model, messages, max_tokens)
                    self.world.stats['ai_calls'] += 1
                    log.info('ai ok model=%s %.1fs', model, time.time() - t)
                    return out
                except PermissionError:
                    self.dead.add(key)
                    log.warning('ai key dead (%s…)', key[:5])
                except RuntimeError as e:
                    self.cool[key] = time.time() + (90 if str(e) == '429' else 30)
                    log.warning('ai key cooldown (%s…): %s', key[:5], e)
                except Exception as e:
                    self.cool[key] = time.time() + 30
                    log.warning('ai error: %s', e)
        self.world.stats['ai_fail'] += 1
        return None

    async def answer(self, uid: str, text: str, history: list[tuple[str, str]]) -> str | None:
        msgs = [{'role': 'system', 'content': system_prompt(self.world)}]
        for who, t in history[-8:]:
            msgs.append({'role': 'user' if who == 'user' else 'assistant', 'content': t[:1500]})
        msgs.append({'role': 'user', 'content': text[:4000]})
        out = await self.chat(msgs, 900)
        if out is None:
            return None
        out = out.strip()
        out = re.sub(r'^(دستیار هوشمند|جهان چهارم)\s*[:：-]\s*', '', out)
        return en_digits(out)[:4000]

    async def translate_en(self, text: str) -> str | None:
        out = await self.chat([{'role': 'system', 'content': 'Translate the user message to English. Return only the translation, nothing else. Preserve markdown markers and line breaks. If it is already English, return it unchanged.'},
                               {'role': 'user', 'content': text[:4000]}], 1200)
        return out.strip()[:4000] if out else None

    # ---------- دستورات گروهی ----------
    def group_command(self, c: dict, m: dict, reply_msg: dict | None) -> str | None:
        """اگر پیام دستور بود، آن را اجرا و متن پاسخ دستیار را برمی‌گرداند."""
        if not c or c['type'] != 'group' or AI_ID not in c['members']:
            return None
        sender = m.get('senderId')
        if sender in (AI_ID, SYSTEM_ID):
            return None
        r = role(c, sender)
        if not r and not self.world.is_admin(sender):
            return None
        world = self.world
        raw = norm_text(strip_md(m.get('text')))
        who = 'مالک' if r == 'owner' else 'ادمین'
        name = plain(actions.name_of(world, sender))

        def need(perm: str, label: str) -> str | None:
            if not has_perm(world, c, sender, perm):
                return f"⛔ {who} عزیز، شما دسترسی «{label}» را ندارید."
            return None

        def no_reply() -> str:
            return 'برای این دستور باید ابتدا روی پیام کاربر **پاسخ** بدهید و سپس دستور را بنویسید.'

        def target():
            if not reply_msg or reply_msg.get('senderId') in (SYSTEM_ID, AI_ID):
                return None
            return reply_msg['senderId']

        def done(body: str) -> str:
            return f'{who} عزیز، دستور اجرا شد 🚬\n{body}'

        if re.fullmatch(r'دستورات|کمک|/help|راستی دستورات', raw):
            return self.command_list(r)
        if re.fullmatch(r'سپر( روشن)?', raw):
            if need('shield', 'سپر'):
                return need('shield', 'سپر')
            actions.set_shield(world, sender, c['id'], True)
            return done('سپر گروه به مدت **90 دقیقه** فعال شد 🛡️')
        if re.fullmatch(r'سپر خاموش|حذف سپر|سپر غیرفعال', raw):
            if need('shield', 'سپر'):
                return need('shield', 'سپر')
            actions.set_shield(world, sender, c['id'], False)
            return done('سپر گروه غیرفعال شد.')
        if re.fullmatch(r'حمله‌ها|حمله ها|کتبیه', raw):
            l = [a for a in world.attacks.values() if a.get('chatId') == c['id']]
            return done(f"📚 کتبیهٔ حمله‌ها:\n• موفق: **{sum(1 for a in l if a.get('status') == 'success')}**\n• شکست: **{sum(1 for a in l if a.get('status') == 'failed')}**\n• در جریان: **{sum(1 for a in l if a.get('status') == 'running')}**")
        if re.fullmatch(r'آن ?سکوت|رفع سکوت|حذف سکوت', raw):
            if need('mute', 'سکوت'):
                return need('mute', 'سکوت')
            t = target()
            if not t:
                return no_reply()
            actions.unmute_member(world, c, t)
            return done(f'سکوت کاربر {mention(t, actions.name_of(world, t))} برداشته شد 🔊')
        mm = re.match(r'^سکوت(?:\s+(.+))?$', raw)
        if mm:
            if need('mute', 'سکوت'):
                return need('mute', 'سکوت')
            t = target()
            if not t:
                return no_reply()
            if c.get('owner') == t or t == AI_ID or world.is_admin(t):
                return '⛔ نمی‌توان این کاربر را سکوت کرد.'
            d = parse_duration(mm.group(1))
            if d is None:
                return 'مدت زمان را درست بنویسید؛ مثال: **سکوت 7 دقیقه**'
            dur = 10 * MINUTE if mm.group(1) is None else d
            actions.mute_member(world, c, t, sender, now() + dur)
            return done(f'کاربر {mention(t, actions.name_of(world, t))} به مدت **{fmt_dur(dur)}** سکوت شد 🤐')
        mm = re.match(r'^محدودیت(?:\s+(.+))?$', raw)
        if mm:
            if need('mute', 'محدودیت'):
                return need('mute', 'محدودیت')
            t = target()
            if not t:
                return no_reply()
            if c.get('owner') == t or t == AI_ID or world.is_admin(t):
                return '⛔ نمی‌توان برای این کاربر محدودیت گذاشت.'
            d = parse_duration(mm.group(1))
            if d is None:
                return 'مدت را درست بنویسید؛ مثال: **محدودیت 2 ساعت**'
            dur = HOUR if mm.group(1) is None else d
            actions.mute_member(world, c, t, sender, now() + dur)
            return done(f'کاربر {mention(t, actions.name_of(world, t))} به مدت **{fmt_dur(dur)}** از ارسال پیام محدود شد 🤐')
        if re.fullmatch(r'آن ?بن|رفع بن|حذف بن', raw):
            if need('ban', 'بن'):
                return need('ban', 'بن')
            t = target()
            if not t:
                return no_reply()
            c['bans'] = [b for b in c.get('bans', []) if b.get('id') != t]
            world.touch('chat', c['id'])
            return done(f'بن کاربر {mention(t, actions.name_of(world, t))} برداشته شد؛ اکنون می‌تواند دوباره به گروه بیاید ✅')
        mm = re.match(r'^بن(?:\s+(.+))?$', raw)
        if mm:
            if need('ban', 'بن'):
                return need('ban', 'بن')
            t = target()
            if not t:
                return no_reply()
            if t not in c['members']:
                return 'این کاربر عضو گروه نیست.'
            if c.get('owner') == t or t == AI_ID or world.is_admin(t) or (t in c.get('admins', []) and c.get('owner') != sender):
                return '⛔ این کاربر را نمی‌توان بن کرد.'
            d = parse_duration(mm.group(1))
            if d is None:
                return 'مدت را درست بنویسید؛ مثال: **بن 3 روز** یا **بن دائمی**'
            until = FOREVER if mm.group(1) is None or d >= FOREVER else now() + d
            actions.remove_member(world, c, t, sender, 'ban', until)
            dur_txt = 'برای همیشه' if until >= FOREVER else 'به مدت **' + fmt_dur(d) + '**'
            return done(f'کاربر {mention(t, actions.name_of(world, t))} از گروه اخراج و {dur_txt} بن شد 🔨')
        if re.fullmatch(r'اخراج|حذف از گروه', raw):
            if need('removeMembers', 'حذف عضو'):
                return need('removeMembers', 'حذف عضو')
            t = target()
            if not t:
                return no_reply()
            if t not in c['members']:
                return 'این کاربر عضو گروه نیست.'
            if c.get('owner') == t or t == AI_ID or world.is_admin(t):
                return '⛔ این کاربر را نمی‌توان اخراج کرد.'
            actions.remove_member(world, c, t, sender, 'kick')
            return done(f'کاربر {mention(t, actions.name_of(world, t))} از گروه اخراج شد 👋')
        mm = re.match(r'^لقب\s+(.+?)(?:\s+(قرمز|آبی|سبز|بنفش|نارنجی|طلایی|زرد|صورتی|سبزآبی))?$', raw)
        if mm:
            if need('titles', 'تعیین لقب'):
                return need('titles', 'تعیین لقب')
            t = target()
            if not t:
                return no_reply()
            if t not in c['members']:
                return 'این کاربر عضو گروه نیست.'
            text = mm.group(1).strip()[:24]
            color = COLOR_WORDS.get(mm.group(2) or '', '#2d7ff9')
            c.setdefault('titles', {})[t] = {'text': text, 'color': color, 'by': sender}
            world.touch('chat', c['id'])
            return done(f'لقب **«{text}»** برای کاربر {mention(t, actions.name_of(world, t))} ثبت شد 🏷️')
        if re.fullmatch(r'حذف لقب', raw):
            if need('titles', 'تعیین لقب'):
                return need('titles', 'تعیین لقب')
            t = target()
            if not t:
                return no_reply()
            if c.setdefault('titles', {}).pop(t, None) is not None:
                world.touch('chat', c['id'])
            return done(f'لقب کاربر {mention(t, actions.name_of(world, t))} حذف شد.')
        if re.fullmatch(r'پاک|حذف پیام', raw):
            if need('deleteMsgs', 'حذف پیام'):
                return need('deleteMsgs', 'حذف پیام')
            if not reply_msg:
                return no_reply()
            if reply_msg.get('senderId') != sender and not has_perm(world, c, sender, 'deleteMsgs'):
                return '⛔ شما اجازهٔ حذف پیام دیگران را ندارید.'
            actions.delete_msg(world, reply_msg)
            return done('پیام حذف شد 🗑️')
        if re.fullmatch(r'پین', raw):
            if need('pin', 'پین'):
                return need('pin', 'پین')
            if not reply_msg or reply_msg.get('svc'):
                return no_reply()
            c['pinned'] = reply_msg['id']
            world.touch('chat', c['id'])
            return done('پیام پین شد 📌')
        if re.fullmatch(r'حذف پین', raw):
            if need('pin', 'پین'):
                return need('pin', 'پین')
            c['pinned'] = None
            world.touch('chat', c['id'])
            return done('پین برداشته شد.')
        mm = re.match(r'^هشدار\s+(.+)$', raw)
        if mm:
            t = target()
            if not t:
                return no_reply()
            actions.notify(world, t, 'group', f"⚠️ **هشدار در گروه «{plain(c['title'])}»**\n{plain(mm.group(1), 300)}\nتوسط: {name}")
            return done(f'به کاربر {mention(t, actions.name_of(world, t))} هشدار داده شد ⚠️\n> {mm.group(1)[:200]}')
        if re.fullmatch(r'قفل', raw):
            if c.get('owner') != sender and not world.is_admin(sender):
                return '⛔ فقط مالک گروه می‌تواند ارسال را قفل کند.'
            c['locked'] = True
            world.touch('chat', c['id'])
            return done('ارسال پیام در گروه قفل شد 🔒')
        if re.fullmatch(r'بازکردن قفل|باز کردن قفل|آن‌قفل|آنت قفل', raw):
            if c.get('owner') != sender and not world.is_admin(sender):
                return '⛔ فقط مالک گروه می‌تواند قفل را باز کند.'
            c['locked'] = False
            world.touch('chat', c['id'])
            return done('ارسال پیام در گروه باز شد 🔓')
        mm = re.match(r'^(?:اعلان|اطلاع)\s+(.+)$', raw)
        if mm:
            if need('pin', 'اعلان گروهی'):
                return need('pin', 'اعلان گروهی')
            for t in list(c['members']):
                if t != sender and t != AI_ID:
                    actions.notify(world, t, 'group', f"📢 **اعلان از {name} در گروه «{plain(c['title'])}»**\n{mm.group(1)[:800]}")
            return done('اعلان برای همهٔ اعضای گروه ارسال شد 📢')
        if re.fullmatch(r'اعضای آنلاین|انلاین‌ها|آنلاین‌ها', raw):
            on = [t for t in c['members'] if world.online(t) and t != AI_ID]
            return done(f"🟢 اعضای آنلاین ({len(on)}):\n" + ('\n'.join('• ' + mention(t, actions.name_of(world, t)) for t in on[:40]) if on else '• فعلاً کسی آنلاین نیست'))
        return None

    def command_list(self, r: str) -> str:
        lines = ['📚 **دستورات گروهی** (با **پاسخ دادن روی پیام کاربر**)', '',
                 '**سکوت 7 دقیقه** — سکوت کاربر (واحدها: ثانیه، دقیقه، ساعت، روز، هفته)', '**سکوت دائمی** — سکوت همیشگی', '**آن‌سکوت** — رفع سکوت',
                 '**محدودیت 2 ساعت** — محدودیت ارسال پیام', '**بن 3 روز** / **بن دائمی** — اخراج و بن از گروه', '**آن‌بن** — رفع بن', '**اخراج** — فقط حذف از گروه',
                 '**لقب شجاع آبی** — تعیین لقب با رنگ (قرمز، آبی، سبز، بنفش، نارنجی، طلایی، زرد، صورتی، سبزآبی)', '**حذف لقب** — برداشتن لقب',
                 '**پاک** — حذف پیام', '**پین** / **حذف پین** — پین کردن پیام', '**هشدار متن** — اخطار به کاربر', '', '**بدون ریپلای:**',
                 '**سپر** / **سپر خاموش** — سپر 90 دقیقه‌ای گروه', '**حمله‌ها** — خلاصهٔ کتبیهٔ حمله‌ها', '**اعضای آنلاین** — فهرست آنلاین‌ها',
                 '**اعلان متن** — ارسال اعلان به همهٔ اعضا', '**قفل** / **بازکردن قفل** — فقط مالک', '**دستورات** — همین فهرست']
        if r == 'owner' or r == 'admin':
            lines += ['', '⛔ فقط مالک و مدیرانِ دارای دسترسی می‌توانند از این دستورات استفاده کنند.']
        return '\n'.join(lines)


def parse_duration(s: str | None) -> int | None:
    """None اگر ورودی نامعتبر؛ عدد اگر معتبر؛ 0 اگر خالی (پیش‌فرض)."""
    if s is None or not s.strip():
        return 0
    t = en_digits(s.strip())
    if re.search(r'دائمی|همیشگی|همیشه', t):
        return FOREVER
    m = re.search(r'(\d+(?:\.\d+)?)\s*(ثانیه|دقیقه|ساعت|روز|هفته|month|ماه)', t)
    if not m:
        return None
    n = float(m.group(1))
    unit = m.group(2)
    mult = 1000 if unit == 'ثانیه' else MINUTE if unit == 'دقیقه' else HOUR if unit == 'ساعت' else DAY if unit == 'روز' else 7 * DAY if unit == 'هفته' else 30 * DAY
    d = int(n * mult)
    return d if d > 0 else None
