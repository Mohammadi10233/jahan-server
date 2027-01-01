"""تست زندهٔ جهان چهارم — بخش ۴ (نسخهٔ ۴.۱): تم‌های کامل، فونت‌ها، دکمهٔ «دستیار»، پریمیوم (خرید با کیف پول)،
پنل مدیریت (پریمیوم/قیمت/وضعیت Agnes)، تغییر رمز آنلاین."""
import asyncio, sys, pathlib, os, json, time
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from e2e_lib import Lab, ADMIN, register_ui, admin_ui

PASS, FAIL = [], []


def check(name, cond, info=''):
    (PASS if cond else FAIL).append(name)
    print(('  ✔ ' if cond else '  ✘ ') + name + ('' if cond else f'   ← {info}'))


async def sync_now(pg):
    try: await pg.evaluate("pollDelta()")
    except Exception: pass
    await pg.wait_for_timeout(600)


async def css_var(pg, name):
    return (await pg.evaluate(f"getComputedStyle(document.documentElement).getPropertyValue({json.dumps(name)}).trim()"))


async def main():
    async with Lab() as lab:
        U, pg = await register_ui(lab, 'تم‌دار')
        print('— تم‌های کامل')
        await pg.click('[data-act="open-drawer"]'); await pg.click('[data-act="open-settings"]'); await pg.wait_for_timeout(300)
        check('دکمهٔ منو «دستیار» نام دارد (نه هوش‌واره)', (await pg.text_content('.drawer-item[data-act="open-ai"]') or '').strip() == 'دستیار')
        await pg.click('[data-sub="appearance"]'); await pg.wait_for_timeout(300)
        cards = await pg.eval_on_selector_all('.theme-full', 'els => els.map(e => e.dataset.val)')
        check('پنج کارت تم کامل: روز، آرکتیک، حباب آبی، سرمه‌ای، شب', cards == ['sday', 'sarctic', 'sblue', 'sdarkblue', 'snight'], str(cards))
        for key, theme, accent, solid in (('sday', 'light', '#298acf', '1'), ('sarctic', 'light', '#2fa2f7', '1'), ('sblue', 'light', '#2294d9', None), ('sdarkblue', 'dark', '#4c8eff', '1'), ('snight', 'dark', '#43b7ff', '1')):
            await pg.click(f'[data-set-opt="theme"][data-val="{key}"]'); await pg.wait_for_timeout(250)
            ds = await pg.evaluate("({...document.documentElement.dataset})")
            check(f'تم {key}: اعمال شد (حالت {theme})', ds.get('themeFull') == key and ds.get('theme') == theme and ds.get('bubbleSolid') == solid, json.dumps(ds))
            check(f'تم {key}: رنگ اصلی از پالت', (await css_var(pg, '--accent')) == accent, await css_var(pg, '--accent'))
            on = await pg.eval_on_selector_all('.theme-full.on', 'els => els.map(e => e.dataset.val)')
            check(f'تم {key}: کارت انتخاب‌شده', on == [key], str(on))
        # تمش‌نما و رنگ حباب در گفتگو (شب)
        await lab.open_chat(pg, 'c_un_group')
        await pg.fill('#composer-input', 'پیام در تم شب'); await pg.click('#send-btn'); await pg.wait_for_timeout(700)
        sty = await pg.evaluate("(() => { const b = [...document.querySelectorAll('.msg-row.out .bubble')].pop(); if (!b) return null; const cs = getComputedStyle(b); return [cs.backgroundColor, cs.color]; })()")
        check('تم شب: حباب خروجی آبی با متن روشن', sty == ['rgb(54, 108, 175)', 'rgb(250, 250, 250)'], str(sty))
        meta = await pg.evaluate("(() => { const m = [...document.querySelectorAll('.msg-row.out .bubble .meta')].pop(); return m ? getComputedStyle(m).color : null; })()")
        check('تم شب: زمان پیام خروجی خوانا', meta == 'rgb(148, 211, 246)', str(meta))
        await sync_now(pg)
        st, d = await lab.api('/api/state', None, U['token'])
        me = next(u for u in d['users'] if u['id'] == d['me'])
        check('تم کامل در سرور ذخیره شد', me['settings'].get('theme') == 'snight', json.dumps(me['settings']))
        # بازگشت به حالت روشن
        await pg.evaluate("nav.reset([{page:'settings', sub:'appearance'}])"); await pg.wait_for_timeout(400)
        await pg.click('[data-set-opt="theme"][data-val="light"]'); await pg.wait_for_timeout(250)
        ds = await pg.evaluate("({...document.documentElement.dataset})")
        check('بازگشت به حالت روشن: تم کامل برداشته شد', ds.get('theme') == 'light' and 'themeFull' not in ds, json.dumps(ds))

        print('— فونت‌ها')
        names = await pg.eval_on_selector_all('.font-card', 'els => els.map(e => e.dataset.val)')
        check('چهار گزینهٔ فونت (پیش‌فرض، وزیرمتن، ساحل، استعداد)', names == ['', 'vazirmatn', 'sahel', 'estedad'], str(names))
        await pg.click('[data-set-opt="font"][data-val="sahel"]'); await pg.wait_for_timeout(300)
        loaded = await pg.evaluate("(async () => { await document.fonts.ready; return [document.fonts.check('16px Sahel'), getComputedStyle(document.body).fontFamily, !!document.getElementById('font-sahel'), document.documentElement.dataset.font]; })()")
        check('فونت ساحل: بارگیری و اعمال شد', loaded[0] and 'Sahel' in loaded[1] and loaded[2] and loaded[3] == 'sahel', str(loaded))
        await pg.click('[data-set-opt="font"][data-val="estedad"]'); await pg.wait_for_timeout(300)
        loaded = await pg.evaluate("(async () => { await document.fonts.ready; return [document.fonts.check('700 16px Estedad'), getComputedStyle(document.body).fontFamily]; })()")
        check('فونت استعداد: بارگیری و اعمال شد', loaded[0] and 'Estedad' in loaded[1], str(loaded))
        await sync_now(pg)
        st, d = await lab.api('/api/state', None, U['token'])
        me = next(u for u in d['users'] if u['id'] == d['me'])
        check('فونت در سرور ذخیره شد', me['settings'].get('font') == 'estedad', json.dumps(me['settings']))
        await pg.click('[data-set-opt="font"][data-val=""]'); await pg.wait_for_timeout(200)
        check('بازگشت به فونت پیش‌فرض', (await pg.evaluate("document.documentElement.dataset.font")) == '')

        # تغییر تنظیم در حین ارسالِ در جریان (مسابقهٔ markSynced): هر دو باید در سرور ثبت شوند
        async def slow(route):
            await asyncio.sleep(1.0)  # پاسخ همگام‌سازی را عقب می‌اندازیم تا تغییر دوم وسط ارسال رخ دهد
            await route.continue_()
        await pg.route('**/api/sync', slow)
        await pg.evaluate("setSetting('theme', 'sarctic'); scheduleSync(); setTimeout(() => setSetting('font', 'estedad'), 600);")
        await pg.wait_for_timeout(4000)
        await pg.unroute('**/api/sync', slow)
        st, d = await lab.api('/api/state', None, U['token'])
        me = next(u for u in d['users'] if u['id'] == d['me'])
        check('تغییر تنظیم در حین همگام‌سازی در جریان از دست نمی‌رود', me['settings'].get('theme') == 'sarctic' and me['settings'].get('font') == 'estedad', json.dumps(me['settings']))
        await pg.evaluate("setSetting('theme', 'light'); setSetting('font', '')"); await pg.wait_for_timeout(600)

        print('— پریمیوم')
        await pg.evaluate("nav.reset([{page:'wallet'}])"); await pg.wait_for_timeout(400)
        txt = await pg.text_content('.page') or ''
        check('کارت پریمیوم با قیمت 50000 و هشدار موجودی', 'خرید پریمیوم' in txt and '50,000' in txt and 'کافی نیست' in txt, txt[:200])
        check('فواید پریمیوم فهرست شده', all(x in txt for x in ('نشان', 'دو برابر', '2 تومان', 'یک گروه و یک کانال')))
        await pg.click('#buy-premium-btn'); await pg.wait_for_timeout(900)
        toasts = await lab.toasts(pg)
        check('خرید بدون موجودی رد شد', any('موجودی کافی نیست' in t for t in toasts), str(toasts))
        st, d = await lab.api('/api/state', None, U['token'])
        me = next(u for u in d['users'] if u['id'] == d['me'])
        check('بدون خرید، پریمیوم نیست (فقط 1 تومانِ پیام قبلی)', not me.get('premiumUntil') and me['wallet']['balance'] == 1, str(me['wallet']))
        tok_admin = await lab.admin_token()
        st, d = await lab.api('/api/admin/deposit', {'id': U['num'], 'amount': 60000}, tok_admin)
        check('مدیر 60000 واریز کرد', st == 200, str(d))
        await pg.evaluate("nav.render()"); await sync_now(pg); await pg.evaluate("nav.reset([{page:'wallet'}])"); await pg.wait_for_timeout(400)
        check('موجودی 60001 در کیف پول (60000 واریز + 1 تومان)', '60,001' in (await pg.text_content('.wallet-hero') or ''), await pg.text_content('.wallet-hero'))
        await pg.click('#buy-premium-btn'); await pg.wait_for_timeout(1200)
        toasts = await lab.toasts(pg)
        check('خرید پریمیوم موفق', any('پریمیوم فعال شد' in t for t in toasts), str(toasts))
        st, d = await lab.api('/api/state', None, U['token'])
        me = next(u for u in d['users'] if u['id'] == d['me'])
        check('سرور: premiumUntil تنظیم و 50000 کم شد (10001 باقی)', (me.get('premiumUntil') or 0) > time.time() * 1000 + 29 * 86400000 and me['wallet']['balance'] == 10001, str((me.get('premiumUntil'), me['wallet']['balance'])))
        check('سرور: تراکنش premium ثبت شد', me['wallet']['tx'][0]['type'] == 'premium' and me['wallet']['tx'][0]['amount'] == -50000)
        txt = await pg.text_content('.page') or ''
        check('کارت پریمیوم «فعال» و دکمهٔ تمدید', 'فعال' in txt and 'تمدید پریمیوم' in txt, txt[:300])
        check('ظرفیت پریمیوم: 3 گروه و 3 کانال', await pg.evaluate("slotCap(userById(CUR),'group') === 3 && slotCap(userById(CUR),'channel') === 3"))
        # درآمد دو برابر
        await lab.open_chat(pg, 'c_un_group')
        await pg.fill('#composer-input', 'پیام پریمیومی'); await pg.click('#send-btn'); await pg.wait_for_timeout(900); await sync_now(pg)
        st, d = await lab.api('/api/state', None, U['token'])
        me = next(u for u in d['users'] if u['id'] == d['me'])
        check('پریمیوم: پیام گروه 2 تومان داد (10001 → 10003)', me['wallet']['balance'] == 10003, str(me['wallet']['balance']))
        check('تراکنش درآمد با یادداشت پریمیوم', me['wallet']['tx'][0]['type'] == 'earn' and me['wallet']['tx'][0]['amount'] == 2 and 'پریمیوم' in me['wallet']['tx'][0]['note'], str(me['wallet']['tx'][0]))
        # نشان پریمیوم در منو و پروفایل (از ریشهٔ ناوبری)
        await pg.evaluate("nav.reset([])"); await pg.wait_for_timeout(400)
        await pg.click('[data-act="open-drawer"]'); await pg.wait_for_timeout(300)
        check('نشان 💎 پریمیوم در سرِ منو', await pg.is_visible('.drawer-head .p-mini'))
        await pg.evaluate("closeDrawer(); nav.reset([{page:'settings', sub:'profile'}])"); await pg.wait_for_timeout(400)
        ptxt = await pg.text_content('.page') or ''
        check('صفحهٔ پروفایل: ردیف پریمیوم فعال', 'پریمیوم' in ptxt and 'فعال' in ptxt, ptxt[:200])
        # اعلان کیف پول برای کاربر
        st, d = await lab.api('/api/state', None, U['token'])
        check('اعلان «پریمیوم فعال شد» در حساب جهان چهارم', any(m.get('notif') == 'wallet' and 'پریمیوم فعال شد' in (m.get('text') or '') for m in d['messages']))

        print('— پنل مدیریت')
        pa = await admin_ui(lab)
        await pa.evaluate("nav.reset([{page:'admin', tab:'users'}])"); await pa.wait_for_timeout(500)
        row = pa.locator(f'.m-card:has-text("{U["num"]}")')
        check('کارت کاربر در پنل (موبایل) با نشان پریمیوم', await row.count() == 1 and 'پریمیوم' in (await row.text_content() or ''), await row.text_content())
        await row.locator('[data-act="admin-premium"]').click(); await pa.wait_for_timeout(400)
        await pa.fill('.modal .input', '7'); await pa.click('.modal .btn.primary'); await pa.wait_for_timeout(900)
        st, d = await lab.api('/api/state', None, U['token'])
        me = next(u for u in d['users'] if u['id'] == d['me'])
        check('مدیر 7 روز پریمیوم داد', (me.get('premiumUntil') or 0) > time.time() * 1000 + (30 + 7 - 1) * 86400000, str(me.get('premiumUntil')))
        await pa.evaluate("nav.reset([{page:'admin', tab:'finance'}])"); await pa.wait_for_timeout(500)
        check('تب مالی: آمار فروش پریمیوم', 'فروش پریمیوم' in (await pa.text_content('.admin') or ''))
        await pa.fill('#site-premium', '12345'); await pa.click('[data-act="site-save-premium"]'); await pa.wait_for_timeout(700)
        st, d = await lab.api('/api/state', None, U['token'])
        check('قیمت پریمیوم از پنل تغییر کرد', d['site'].get('premiumPrice') == 12345, str(d['site']))
        await pa.fill('#site-premium', '50000'); await pa.click('[data-act="site-save-premium"]'); await pa.wait_for_timeout(700)
        st, d = await lab.api('/api/state', None, U['token'])
        check('قیمت پریمیوم به 50000 برگشت', d['site'].get('premiumPrice') == 50000)
        await pa.evaluate("nav.reset([{page:'admin', tab:'ai'}])"); await pa.wait_for_timeout(900)
        ai_txt = await pa.text_content('#ai-status') or ''
        check('تب دستیار: وضعیت Agnes (مدل و تعداد کلیدها، بدون کلید)', 'Agnes' in ai_txt and 'کلیدهای فعال' in ai_txt and 'sk-' not in ai_txt and 'agnes' in ai_txt.lower(), ai_txt)
        check('دکمهٔ «دستیار» در منوی مدیر هم هست', (await pa.text_content('.drawer-item[data-act="open-ai"]') or '').strip() == 'دستیار')

        print('— تغییر رمز آنلاین (باگ cp رفع شد)')
        await pg.evaluate("nav.reset([{page:'settings', sub:'privacy'}])"); await pg.wait_for_timeout(400)
        await pg.click('[data-act="change-pass"]'); await pg.wait_for_timeout(400)
        await pg.fill('.modal .input', '1234'); await pg.click('.modal .btn.primary'); await pg.wait_for_timeout(600)
        await pg.fill('.modal .input', '4321'); await pg.click('.modal .btn.primary'); await pg.wait_for_timeout(600)
        await pg.fill('.modal .input', '4321'); await pg.click('.modal .btn.primary'); await pg.wait_for_timeout(900)
        toasts = await lab.toasts(pg)
        check('رمز تغییر کرد (بدون خطای cp is not defined)', any('تغییر کرد' in t for t in toasts) and not any('cp' in t for t in toasts), str(toasts))
        st, d = await lab.api('/api/login', {'num': U['num'], 'pass': '4321', 'device': 'api'})
        check('ورود با رمز جدید', st == 200 and 'token' in d, str(d))
        st, d = await lab.api('/api/login', {'num': U['num'], 'pass': '1234', 'device': 'api'})
        check('رمز قدیمی دیگر کار نمی‌کند', st != 200 or 'token' not in d, str(d))

        # هیچ نشانه‌ای از بخش‌های سروش‌پلاس در برنامه نیست
        body = await pg.evaluate("document.body.innerText")
        check('هیچ «خدمات»/«پست‌چین»/«هوش‌واره» در رابط نیست', not any(w in body for w in ('خدمات سروش', 'پست‌چین', 'هوش‌واره', 'هوشواره')))
        check('بدون خطای صفحه', not pg.errors and not pa.errors, str((pg.errors + pa.errors)[:3]))
        check('بدون خطای سرور', not lab.server_errors(), str(lab.server_errors()[-2:]))
        print('\nPASS', len(PASS), 'FAIL', len(FAIL))
        for f in FAIL: print('  FAILED:', f)


if __name__ == '__main__':
    asyncio.run(main())
