"""تست زندهٔ سایت واقعی (worldiiii.github.io + سرور Render): ثبت‌نام کاربر موقت، دستیار واقعی، ورود مدیر، پاک‌کردن کاربر موقت."""
import asyncio, random, sys, json, time, urllib.request

from playwright.async_api import async_playwright

SITE = 'https://worldiiii.github.io'
API = 'https://jahan-server.onrender.com'
PHRASE = 'دنیا دیگر جای زندگی نیست؛'
OK, BAD = [], []


def check(name, cond, info=''):
    (OK if cond else BAD).append(name)
    print(('  ✔ ' if cond else '  ✘ ') + name + ('' if cond else f'   ← {info}'))


def adm_token():
    """ورود مدیر از طریق API با جملهٔ امنیتی (برای پاک‌کردن کاربران موقت)."""
    def post(path, body, tok=None):
        h = {'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + tok} if tok else {})}
        with urllib.request.urlopen(urllib.request.Request(API + path, data=json.dumps(body).encode(), headers=h), timeout=60) as r:
            return json.loads(r.read())
    d = post('/api/login', {'num': '25802580', 'pass': '08522580', 'device': 'پاک‌سازی تست'})
    t = d['token']
    if d.get('needPhrase'):
        post('/api/verify-phrase', {'phrase': PHRASE}, t)
    return t


def api_get(path, tok):
    with urllib.request.urlopen(urllib.request.Request(API + path, headers={'Authorization': 'Bearer ' + tok}), timeout=60) as r:
        return r.status, json.loads(r.read())


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        ctx = await browser.new_context(viewport={'width': 390, 'height': 800})
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(SITE, wait_until='domcontentloaded', timeout=60000)
        await pg.wait_for_selector('#auth-form', timeout=30000)
        num = str(random.randint(10_000_000, 99_999_999))
        await pg.click('[data-mode="register"]')
        await pg.fill('[name=name]', 'تست موقت')
        await pg.fill('[name=num]', num)
        await pg.fill('[name=pass]', '1234')
        await pg.click('button[type=submit]')
        await pg.wait_for_selector('#chat-list', timeout=30000)
        await pg.wait_for_timeout(1500)
        check('ثبت‌نام کاربر موقت در سایت زنده', await pg.evaluate("!!DB.chats.find(c => c.id === 'c_un_group')"))
        check('کانال سازمان ملل در فهرست', await pg.evaluate("!!DB.chats.find(c => c.id === 'c_un_channel')"))
        check('اعلان خوش‌آمد در حساب جهان چهارم', await pg.evaluate("DB.messages.some(m => m.notif === 'system' && (m.text||'').includes('خوش آمدی'))"))
        check('بدون خطای جاوااسکریپت در بارگذاری اولیه', not errs, str(errs[:2]))
        tok = await pg.evaluate("syncToken(SYNC.curNum)")
        # دستیار واقعی
        await pg.evaluate("nav.reset([{page:'chat', id: ensurePrivateChat(CUR, 'ai')}])")
        await pg.wait_for_timeout(600)
        await pg.fill('#composer-input', 'یک جملهٔ کوتاه: جهان چهارم چیست؟')
        await pg.click('#send-btn')
        try:
            await pg.wait_for_function("DB.messages.some(m => m.chatId === ensurePrivateChat(CUR, 'ai') && m.senderId === 'ai')", timeout=45000)
        except Exception:
            pass
        reply = await pg.evaluate("(() => { const m = DB.messages.filter(x => x.chatId === ensurePrivateChat(CUR, 'ai') && x.senderId === 'ai').pop(); return m ? m.text : '' })()")
        check('دستیار هوشمند (Agnes واقعی) پاسخ داد', len(reply) > 20, reply[:100])
        check('پاسخ دستیار در صفحه نمایش داده شد', 'دستیار' not in reply[:0] and len(reply) > 0 and await pg.evaluate("!!document.querySelector('.msg-row.in .text')"))
        # پیام در گروه سازمان ملل
        await pg.evaluate("nav.reset([{page:'chat', id:'c_un_group'}])")
        await pg.wait_for_timeout(800)
        await pg.fill('#composer-input', 'سلام از تست زنده')
        await pg.click('#send-btn')
        await pg.wait_for_timeout(2500)
        check('پیام در گروه سازمان ملل ارسال شد', await pg.evaluate("DB.messages.some(m => m.chatId === 'c_un_group' && m.senderId === CUR && (m.text||'').includes('تست زنده'))"))
        await pg.screenshot(path='/tmp/jc_live_1.png')
        # تم کامل + فونت (۴.۱)
        await pg.evaluate("nav.reset([{page:'settings', sub:'appearance'}])"); await pg.wait_for_timeout(1500)
        check('پنج تم کامل در صفحهٔ ظاهر', await pg.evaluate("document.querySelectorAll('.theme-full').length === 5"))
        await pg.click('[data-set-opt="theme"][data-val="sdarkblue"]'); await pg.wait_for_timeout(400)
        check('تم سرمه‌ای اعمال شد', await pg.evaluate("document.documentElement.dataset.themeFull === 'sdarkblue' && document.documentElement.dataset.theme === 'dark'"))
        await pg.click('[data-set-opt="font"][data-val="vazirmatn"]'); await pg.wait_for_timeout(2500)
        check('فونت وزیرمتن از سایت بارگیری شد', await pg.evaluate("(async () => { await document.fonts.ready; return document.fonts.check('16px Vazirmatn') && document.documentElement.dataset.font === 'vazirmatn'; })()"))
        await pg.evaluate("runSync()"); await pg.wait_for_timeout(1200)
        _, st = api_get('/api/state', tok)
        me = next(u for u in st['users'] if u['id'] == num)
        check('تم و فونت در سرور زنده ذخیره شد', me['settings'].get('theme') == 'sdarkblue' and me['settings'].get('font') == 'vazirmatn', str(me['settings']))
        await pg.evaluate("setSetting('theme','light'); setSetting('font','')")
        # پریمیوم: مدیر واریز → خرید با کیف پول
        atok = adm_token()
        r = urllib.request.Request(API + '/api/admin/deposit', data=json.dumps({'id': num, 'amount': 50000}).encode(), method='POST', headers={'Authorization': 'Bearer ' + atok, 'Content-Type': 'application/json'})
        with urllib.request.urlopen(r, timeout=60) as rr:
            check('مدیر به کاربر موقت 50000 واریز کرد', rr.status == 200)
        await pg.evaluate("pollDelta()"); await pg.wait_for_timeout(800)
        await pg.evaluate("nav.reset([{page:'wallet'}])"); await pg.wait_for_timeout(600)
        check('کارت پریمیوم با قیمت سایت زنده', await pg.evaluate("!!document.getElementById('buy-premium-btn') && document.querySelector('.premium-card').textContent.includes(fmtMoney(DB.site.premiumPrice))"))
        _, st0 = api_get('/api/state', tok)
        before = next(u for u in st0['users'] if u['id'] == num)['wallet']['balance']
        await pg.click('#buy-premium-btn'); await pg.wait_for_timeout(2500)
        _, st = api_get('/api/state', tok)
        me = next(u for u in st['users'] if u['id'] == num)
        check('خرید پریمیوم با کیف پول در سرور زنده', (me.get('premiumUntil') or 0) > time.time() * 1000 + 29 * 86400000 and me['wallet']['balance'] == before - st['site']['premiumPrice'], str((me.get('premiumUntil'), me['wallet']['balance'], before)))
        check('گردش حساب بعد از خرید پر شده (نه خالی)', len(me['wallet']['tx']) >= 2)
        await pg.evaluate("pollDelta()"); await pg.wait_for_timeout(600)
        check('نشان 💎 پریمیوم در رابط', await pg.evaluate("isPremium(userById(CUR)) && !!document.querySelector('.premium-card .status-pill.prem')"))
        await pg.screenshot(path='/tmp/jc_live_3.png')
        # ورود مدیر
        actx = await browser.new_context(viewport={'width': 390, 'height': 800})  # نشست جدا برای مدیر
        adm = await actx.new_page()
        await adm.goto(SITE, wait_until='domcontentloaded', timeout=60000)
        await adm.wait_for_selector('#auth-form', timeout=30000)
        await adm.fill('[name=num]', '25802580'); await adm.fill('[name=pass]', '08522580'); await adm.click('button[type=submit]')
        await adm.wait_for_selector('#phrase-form', timeout=20000)
        await adm.fill('#phrase-input', PHRASE); await adm.click('#phrase-form button[type=submit]')
        await adm.wait_for_selector('#chat-list', timeout=20000)
        await adm.wait_for_timeout(2500)
        check('ورود مدیر با جملهٔ امنیتی', await adm.evaluate("CUR === '25802580' && !document.querySelector('#auth').classList.contains('hidden') === false"))
        check('داده‌های قبلی سر جاست (≥۲۰ کاربر، ≥۳۰ گفتگو)', await adm.evaluate("DB.users.length >= 20 && DB.chats.length >= 30"), await adm.evaluate("JSON.stringify([DB.users.length, DB.chats.length])"))
        await adm.evaluate("nav.push({page:'admin', tab:'users'})"); await adm.wait_for_timeout(600)
        check('پنل مدیریت باز می‌شود و کاربر موقت را می‌بیند', await adm.evaluate("!!userById('%s')" % num))
        await adm.screenshot(path='/tmp/jc_live_2.png')
        await adm.evaluate("nav.reset([{page:'admin', tab:'ai'}])"); await adm.wait_for_timeout(2000)
        check('پنل مدیر: وضعیت Agnes با کلیدهای فعال', await adm.evaluate("(document.getElementById('ai-status')||{}).textContent.includes('Agnes') && /کلیدهای فعال/.test(document.getElementById('ai-status').textContent) && !document.getElementById('ai-status').textContent.includes('sk-')"))
        ai_txt = await adm.evaluate("(document.getElementById('ai-status')||{}).textContent")
        print('  ai-status:', ai_txt[:160])
        # پاک‌کردن پیام‌های همین کاربر موقت در گروه سازمان ملل (فقط با شناسهٔ دقیق؛ هرگز با الگوی نام)
        try:
            atok2 = adm_token()
            req = urllib.request.Request(API + '/api/state?since=0', headers={'Authorization': 'Bearer ' + atok2})
            with urllib.request.urlopen(req, timeout=90) as r:
                st_a = json.loads(r.read())
            own = [m['id'] for m in st_a['messages'] if m.get('chatId') == 'c_un_group' and (m.get('senderId') == num or (m.get('svc') and 'تست موقت' in (m.get('text') or '')))]
            if own:
                req = urllib.request.Request(API + '/api/sync', data=json.dumps({'delMsgs': own}).encode(), method='POST', headers={'Authorization': 'Bearer ' + atok2, 'Content-Type': 'application/json'})
                with urllib.request.urlopen(req, timeout=90) as r:
                    check('پیام‌های تست کاربر موقت پاک شد', r.status == 200, str(len(own)))
        except Exception as e:
            check('پیام‌های تست کاربر موقت پاک شد', False, str(e))
        # پاک‌کردن کاربر موقت
        req = urllib.request.Request(API + '/api/delete-account', data=b'{}', method='POST', headers={'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                check('کاربر موقت حذف شد', r.status == 200)
        except Exception as e:
            check('کاربر موقت حذف شد', False, str(e))
        with urllib.request.urlopen(API + '/api/health', timeout=60) as r:
            h = json.loads(r.read())
        check('سلامت سرور پس از تست', h.get('ok') and h.get('engine') == 'd1', str(h)[:120])
        print('health:', {k: h.get(k) for k in ('engine', 'users', 'chats', 'messages', 'ai')})
        await browser.close()
    print('\nPASS', len(OK), 'FAIL', len(BAD))
    for f in BAD: print('  FAILED:', f)


asyncio.run(main())
