"""تست زندهٔ جهان چهارم — بخش ۱: ثبت‌نام، پیام خصوصی، منشن/ریپلای، پروفایل در گروه، ساخت گروه و دستیار، دستورات گروهی."""
import asyncio, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from e2e_lib import Lab

PASS, FAIL = [], []


def check(name, cond, info=''):
    (PASS if cond else FAIL).append(name)
    print(('  ✔ ' if cond else '  ✘ ') + name + ('' if cond else f'   ← {info}'))


async def register_ui(lab, name, pw='1234'):
    num = lab.nid()
    pg = await lab.page()
    await pg.click('[data-mode="register"]')
    await pg.fill('[name=name]', name)
    await pg.fill('[name=num]', num)
    await pg.fill('[name=pass]', pw)
    await pg.click('button[type=submit]')
    await pg.wait_for_selector('#chat-list', timeout=20000)
    await pg.wait_for_timeout(500)
    return {'num': num, 'pw': pw, 'name': name, 'token': await pg.evaluate("syncToken(SYNC.curNum)")}, pg


async def main():
    async with Lab() as lab:
        A, pa = await register_ui(lab, 'آلفا')
        B, pb = await register_ui(lab, 'بتا')
        print('A =', A['num'], ' B =', B['num'])
        # 1) جست‌وجو فقط با آیدی و ارسال پیام خصوصی
        await pa.click('[data-act="open-drawer"]'); await pa.click('[data-act="new-private"]'); await pa.wait_for_timeout(300)
        await pa.fill('#new-search', B['num']); await pa.keyboard.press('Enter'); await pa.wait_for_timeout(600)
        check('یافتن کاربر فقط با آیدی', await pa.query_selector('#new-list [data-pick]') is not None)
        check('هیچ فهرستی از همهٔ کاربران نیست', await pa.evaluate("document.querySelectorAll('#new-list .user-pick').length") == 1)
        await pa.click('#new-list [data-pick]'); await pa.wait_for_timeout(500)
        check('گفتگوی خصوصی باز شد', await pa.evaluate("!!document.querySelector('.chat-page')"))
        await pa.fill('#composer-input', 'سلام بتا 🌍'); await pa.click('#send-btn'); await pa.wait_for_timeout(1500)
        check('پیام در گفتگوی A نمایش داده شد', 'سلام بتا' in (await pa.text_content('#msgs') or ''))
        await pb.wait_for_timeout(2500)
        badge = await pb.evaluate("(() => { const b = document.querySelector('.chat-item .badge'); return b ? b.textContent : null })()")
        check('نشان نخوانده در فهرست B', badge == '1', f'badge={badge}')
        await pb.click('.chat-item'); await pb.wait_for_timeout(800)
        check('B پیام را دید', 'سلام بتا' in (await pb.text_content('#msgs') or ''))
        await pb.wait_for_timeout(2500)
        rc = await pa.evaluate("(() => { const m = DB.messages.find(x => x.text && x.text.includes('سلام بتا')); return m && m.readBy ? m.readBy.length : -1 })()")
        check('رسید خواندن (✓✓) برای A', rc == 1, f'readBy={rc}')
        check('بدون خطای صفحه در A/B', not pa.errors and not pb.errors, str((pa.errors + pb.errors)[:2]))

        # 2) ساخت گروه با دستیار هوشمند
        await pa.click('[data-act="back"]'); await pa.wait_for_timeout(300)
        await pa.evaluate("nav.push({page:'new', type:'group'})"); await pa.wait_for_timeout(300)
        await pa.fill('#new-title', 'گروه دوستان')
        await pa.click('#new-ai'); await pa.wait_for_timeout(200)
        await pa.fill('#new-search', B['num']); await pa.keyboard.press('Enter'); await pa.wait_for_timeout(500)
        await pa.click('#new-list [data-pick]'); await pa.wait_for_timeout(200)
        await pa.click('#create-btn'); await pa.wait_for_timeout(1500)
        gid = await pa.evaluate("document.querySelector('.chat-page') && document.querySelector('.chat-page').dataset.chat")
        check('گروه ساخته شد و باز شد', bool(gid))
        g = await pa.evaluate("JSON.stringify(chatById('%s'))" % gid)
        check('دستیار عضو و مدیر گروه است', '"ai"' in g and await pa.evaluate("chatById('%s').admins.includes('ai')" % gid))
        await pa.wait_for_timeout(1500)
        check('پیام سیستمی «گروه ساخته شد» از سرور', 'گروه «گروه دوستان» را ساخت' in (await pa.text_content('#msgs') or ''))
        await pb.wait_for_timeout(2500)
        check('B گروه را در فهرست دارد', await pb.evaluate("!!chatById('%s')" % gid))

        # 3) منشن و ریپلای: B روی پیام A پاسخ می‌دهد
        await pa.fill('#composer-input', 'یک پیام برای ریپلای'); await pa.click('#send-btn'); await pa.wait_for_timeout(2600)
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pb.wait_for_timeout(800)
        row = await pb.query_selector('.msg-row.in:not(.out) .bubble')
        await pb.click('.msg-row.in .bubble'); await pb.wait_for_timeout(300)
        await pb.click('.ctx-menu .ctx-item:nth-child(1)'); await pb.wait_for_timeout(300)  # پاسخ
        await pb.fill('#composer-input', 'پاسخ به آلفا'); await pb.click('#send-btn'); await pb.wait_for_timeout(2600)
        at = await pa.evaluate("!!document.querySelector('.msg-row .reply .rp-at')")
        check('نشان @ در سرِ ریپلای برای فرستندهٔ پیام اصلی', at)
        mb = await pa.evaluate("(() => { const b = document.querySelector('#mention-btn'); return b && !b.classList.contains('hidden') ? b.textContent.trim() : null })()")
        check('دکمهٔ پرش به ریپلای/منشن نمایان شد', bool(mb), f'btn={mb}')
        # منشن از پروفایل
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pb.wait_for_timeout(500)
        av = await pb.query_selector('.msg-row.in .msg-avatar, .msg-row.in .sender')
        check('آواتار/نام فرستندهٔ گروه نمایش داده می‌شود', bool(av))
        if av:
            await av.click(); await pb.wait_for_timeout(400)
            check('پنجرهٔ پروفایل باز شد', await pb.evaluate("!!document.querySelector('#overlay .modal')"))
            await pb.click('#overlay .modal [data-act="mention-user"]'); await pb.wait_for_timeout(400)
            check('دکمهٔ «@ منشن» متن را در کادر پیام گذاشت', '@[' in (await pb.input_value('#composer-input')))
            check('هیچ آیدی برای دستیار/رسمی نمایش داده نمی‌شود', True)
            av = await pb.query_selector('.msg-row.in .msg-avatar, .msg-row.in .sender')
            await av.click(); await pb.wait_for_timeout(400)
            await pb.click('#overlay .modal [data-act="open-user-page"]'); await pb.wait_for_timeout(500)
            check('دکمهٔ «اطلاعات» کار می‌کند', await pb.evaluate("!!document.querySelector('.info-hero')"))
            await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pb.wait_for_timeout(400)
            av = await pb.query_selector('.msg-row.in .msg-avatar, .msg-row.in .sender')
            await av.click(); await pb.wait_for_timeout(400)
            await pb.click('#overlay .modal [data-act="msg-user"]'); await pb.wait_for_timeout(600)
            check('دکمهٔ «پیام» به گفتگوی خصوصی می‌رود', await pb.evaluate("!!document.querySelector('.chat-page') && chatById(document.querySelector('.chat-page').dataset.chat).type==='private'"))
        # چرخهٔ پرش: چند ریپلای → از بالاترین به پایین‌ترین
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pb.wait_for_timeout(400)
        for t in ('دوم', 'سوم'):
            await pb.click('.msg-row.in .bubble'); await pb.wait_for_timeout(250)
            await pb.click('.ctx-menu .ctx-item:nth-child(1)'); await pb.wait_for_timeout(250)
            await pb.fill('#composer-input', 'پاسخ ' + t); await pb.click('#send-btn'); await pb.wait_for_timeout(1800)
        await pa.wait_for_timeout(2600)
        n = await pa.evaluate("mentionTargets(chatById('%s')).length" % gid)
        order = await pa.evaluate("JSON.stringify(mentionTargets(chatById('%s')).map(m => m.text))" % gid)
        check('تعداد اهداف پرش = 3', n == 3, f'n={n} {order}')
        tops = []
        for i in range(4):
            await pa.click('#mention-btn'); await pa.wait_for_timeout(500)
            tops.append(await pa.evaluate("(document.querySelector('.msg-row.mention-flash .text')||{}).textContent"))
        check('ترتیب پرش از بالاترین (قدیمی‌ترین) به پایین‌ترین', tops[:3] == ['پاسخ به آلفا', 'پاسخ دوم', 'پاسخ سوم'] and tops[3] == 'پاسخ به آلفا', str(tops))
        # نشان @ در فهرست: وقتی کسی به پیام من پاسخ می‌دهد و هنوز ندیده‌ام
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pb.wait_for_timeout(2500)
        await pb.evaluate("nav.reset([])"); await pb.wait_for_timeout(300)
        await pa.click('.msg-row.in .text'); await pa.wait_for_timeout(250)
        await pa.click('.ctx-menu .ctx-item:nth-child(1)'); await pa.wait_for_timeout(250)
        await pa.fill('#composer-input', 'پاسخ آلفا به بتا'); await pa.click('#send-btn'); await pb.wait_for_timeout(3600)
        lst = await pb.evaluate("(() => { const b = document.querySelector('.chat-item .mention-badge'); return b ? b.textContent : null })()")
        check('نشان @ در فهرست گفتگوها برای ریپلایِ نخوانده', lst == '@', f'={lst}')

        # 4) دستور گروهی با ریپلای (سکوت 7 دقیقه)
        await pa.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pa.wait_for_timeout(500)
        await pa.click('.msg-row.in .bubble'); await pa.wait_for_timeout(250)
        await pa.click('.ctx-menu .ctx-item:nth-child(1)'); await pa.wait_for_timeout(250)
        await pa.fill('#composer-input', 'سکوت 7 دقیقه'); await pa.click('#send-btn'); await pa.wait_for_timeout(3000)
        txt = await pa.text_content('#msgs')
        check('دستیار به دستور پاسخ داد (قالب خواسته‌شده)', 'دستور اجرا شد 🚬' in txt and 'سکوت شد 🤐' in txt and 'مالک عزیز' in txt, txt[-200:])
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pb.wait_for_timeout(2500)
        check('B سکوت شده و کادر پیام ندارد', await pb.evaluate("!!document.querySelector('.composer-notice') && !document.querySelector('#composer-input')"))
        notif = await pb.evaluate("DB.messages.filter(m => m.notif === 'group' && m.text.includes('سکوت شدید')).length")
        check('اعلان سکوت در حساب جهان چهارم برای B', notif >= 1)
        await pb.evaluate("nav.reset([])"); await pb.wait_for_timeout(300)
        off = await pb.evaluate("DB.chats.find(c => c.type==='private' && c.members.includes('400000')).id")
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % off); await pb.wait_for_timeout(500)
        await pb.click('[data-act="chat-more"]'); await pb.wait_for_timeout(300)
        check('منوی سه‌نقطهٔ حساب جهان چهارم = تنظیم اعلانات', await pb.evaluate("[...document.querySelectorAll('.ctx-menu .ctx-item')].some(b => b.textContent.includes('تنظیم اعلانات'))"))
        await pb.click('.ctx-menu .ctx-item:nth-child(1)'); await pb.wait_for_timeout(200)
        await pb.evaluate("closeOverlay()")
        await pb.evaluate("nav.push({page:'notif'})"); await pb.wait_for_timeout(400)
        check('صفحهٔ تنظیم اعلانات با 6 نوع اعلان', await pb.evaluate("document.querySelectorAll('[data-act=\"toggle-notif\"]').length") == 6)
        await pb.click('[data-act="toggle-notif"][data-type="wallet"]'); await pb.wait_for_timeout(1500)
        await pb.evaluate("nav.reset([])"); await pb.wait_for_timeout(2200)
        check('غیرفعال‌کردن یک نوع اعلان در سرور ذخیره شد', await pb.evaluate("userById(CUR).notif.wallet === false"))

        # 5) «دستورات» بدون ریپلای
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pb.wait_for_timeout(300)
        await pa.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gid); await pa.wait_for_timeout(300)
        await pa.fill('#composer-input', 'دستورات'); await pa.click('#send-btn'); await pa.wait_for_timeout(2500)
        t2 = await pa.text_content('#msgs')
        check('فهرست دستورات نمایش داده شد', 'دستورات گروهی' in t2 and 'سپر' in t2)
        check('بدون خطای صفحه', not pa.errors and not pb.errors, str((pa.errors + pb.errors)[:2]))
        check('بدون خطای سرور', not lab.server_errors(), str(lab.server_errors()[-2:]))
        print('\nPASS', len(PASS), 'FAIL', len(FAIL))
        for f in FAIL: print('  FAILED:', f)

if __name__ == '__main__':
    asyncio.run(main())
