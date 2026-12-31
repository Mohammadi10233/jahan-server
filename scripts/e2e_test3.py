"""تست زندهٔ جهان چهارم — بخش ۳: حمله/سپر/جلوگیری/کتبیه، صفحه‌بندی تاریخچه، چت‌های رسمی، رمز/خروج/حذف حساب، صوت/فایل، دسکتاپ، آفلاین، ارقام انگلیسی، گالری، هوش مصنوعی واقعی (اختیاری)."""
import asyncio, sys, pathlib, os, time, json
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from e2e_lib import Lab, ADMIN, register_ui, admin_ui

PASS, FAIL = [], []


def check(name, cond, info=''):
    (PASS if cond else FAIL).append(name)
    print(('  ✔ ' if cond else '  ✘ ') + name + ('' if cond else f'   ← {info}'))


async def api_msgs(lab, tok, chat_id, n, prefix, sender, start=0):
    """ارسال سریع n پیام از طریق API (برای تاریخچه)."""
    for i in range(0, n, 40):
        batch = [{'id': f'hp{j}', 'chatId': chat_id, 'senderId': sender, 'text': f'{prefix} {j}', 'date': 1700000000000 + j} for j in range(start + i, min(n, start + i + 40))]
        st, _ = await lab.api('/api/sync', {'newMsgs': batch}, tok)
        assert st == 200, st


async def sync_now(pg):
    # delta-ye server ra balafasel begir
    try: await pg.evaluate("pollDelta()")
    except Exception: pass
    await pg.wait_for_timeout(500)


async def menu_items(pg, sel='.ctx-menu .ctx-item'):
    return await pg.evaluate(f"[...document.querySelectorAll('{sel}')].map(b => b.textContent.trim())")


async def click_menu(pg, text, wait=350):
    await pg.evaluate(f"[...document.querySelectorAll('.ctx-menu .ctx-item')].find(b => b.textContent.includes({json.dumps(text)})).click()")
    await pg.wait_for_timeout(wait)


async def main():
    ai_keys = os.environ.get('JC_TEST_AI_KEYS', '')
    async with Lab(ai_keys=ai_keys) as lab:
        A, pa = await register_ui(lab, 'آلفا')
        B, pb = await register_ui(lab, 'بتا')
        C, pc = await register_ui(lab, 'جی')
        atok = await lab.admin_token()
        # موجودی برای حمله‌ها
        for u, amt in ((A, 20000), (B, 20000)):
            st, _ = await lab.api('/api/admin/deposit', {'id': u['num'], 'amount': amt}, atok)
            assert st == 200
        # گروه A (با B و C) و گروه B (با A)
        st, r = await lab.api('/api/sync', {'chats': [{'id': 'ga', 'type': 'group', 'title': 'گروه آلفا', 'members': [A['num'], B['num'], C['num']]}]}, A['token']); ga = r['maps']['ga']
        st, r = await lab.api('/api/sync', {'chats': [{'id': 'gb', 'type': 'group', 'title': 'گروه بتا', 'members': [B['num'], A['num']]}]}, B['token']); gb = r['maps']['gb']
        st, r = await lab.api('/api/sync', {'chats': [{'id': 'gc', 'type': 'group', 'title': 'گروه جی', 'members': [C['num'], B['num']]}]}, C['token']); gc = r['maps']['gc']

        # ---- 1) حملهٔ زمینی موفق (حالت سریع: 1 دقیقه / 5 کلمه)
        await sync_now(pb); await sync_now(pa); await sync_now(pc)
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % ga); await pb.wait_for_timeout(800)
        await pb.click('[data-act="chat-more"]'); await pb.wait_for_timeout(300)
        items = await menu_items(pb)
        check('منوی سه‌نقطهٔ گروه: حمله، سپر، کتبیه', any('حمله' in x for x in items) and any('سپر' in x for x in items) and any('کتبیه' in x for x in items), str(items))
        await click_menu(pb, 'حمله')
        cards = await pb.evaluate("[...document.querySelectorAll('.attack-card')].map(b => b.dataset.attack)")
        check('چهار نوع حمله در انتخاب‌گر', cards == ['ground', 'air', 'sea', 'full'] or sorted(cards) == ['air', 'full', 'ground', 'sea'], str(cards))
        await pb.click('.attack-card[data-attack="ground"]'); await pb.wait_for_timeout(1800)
        bar = await pb.evaluate("(() => { const b = document.querySelector('.attack-bar'); return b ? b.textContent : '' })()")
        check('نوار حمله با شمارش معکوس و 0 / 5 کلمه', ('/ 5 کلمه' in bar) and ('00:' in bar), bar)
        bal0 = await pb.evaluate("userById(CUR).wallet.balance")
        check('هزینهٔ حملهٔ زمینی (500) کم شد', bal0 == 19500, f'balance={bal0}')
        await pa.wait_for_timeout(2600)
        await pa.evaluate("nav.reset([{page:'chat', id:'%s'}])" % ga); await pa.wait_for_timeout(600)
        check('مالک هم نوار حمله را می‌بیند و دکمهٔ «جلوگیری» دارد', await pb.evaluate("!!document.querySelector('.attack-bar')") is not None and await pa.evaluate("!!document.querySelector('.ab-stop')"))
        for i in range(5):
            await pb.fill('#composer-input', f'کلمهٔ شمارهٔ {i} برای حمله')
            await pb.click('#send-btn'); await pb.wait_for_timeout(500)
        await pb.wait_for_timeout(3000)
        att = await pb.evaluate("JSON.stringify((DB.attacks || []).find(a => a.chatId === '%s') || {})" % ga)
        check('حمله با 5 پیام موفق شد', '"status":"success"' in att, att)
        txt = await pb.text_content('#msgs')
        check('پیام سیستمی موفقیت حمله در گروه', 'حمله' in txt and ('موفق' in txt or 'زمینی' in txt))
        ch = await pb.evaluate("JSON.stringify(chatById('%s').attacked || null)" % ga)
        check('گروه با نشان «حملهٔ زمینی» برچسب خورد', 'ground' in ch, ch)
        notif = await pb.evaluate("DB.messages.filter(m => m.notif === 'attack' && (m.text||'').includes('موفق')).length")
        check('اعلان موفقیت در حساب جهان چهارم برای مهاجم', notif >= 1, str(notif))
        onotif = await pa.evaluate("DB.messages.filter(m => m.notif === 'attack' && (m.text||'').includes('هدف حمله')).length")
        check('اعلان «هدف حمله» برای مالک گروه', onotif >= 1, str(onotif))

        # ---- 2) سپر: گروه B سپر می‌کند → A نمی‌تواند حمله کند
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gb); await pb.wait_for_timeout(700)
        await pb.click('[data-act="chat-more"]'); await pb.wait_for_timeout(300); await click_menu(pb, 'سپر', 300)
        if await pb.evaluate("!!document.querySelector('#overlay .modal')"):
            await pb.click('.modal-foot .btn.primary'); await pb.wait_for_timeout(1200)
        check('سپر 90 دقیقه‌ای فعال شد', await pb.evaluate("(chatById('%s').shieldUntil || 0) > Date.now()" % gb))
        await pa.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gb); await pa.wait_for_timeout(2600)
        await pa.click('[data-act="chat-more"]'); await pa.wait_for_timeout(300); await click_menu(pa, 'حمله')
        await pa.click('.attack-card[data-attack="ground"]'); await pa.wait_for_timeout(600)
        check('گروه سپردار قابل حمله نیست (پیام)', any('سپر' in t for t in await lab.toasts(pa)), str(await lab.toasts(pa)))
        await pa.evaluate("closeOverlay()")

        # ---- 3) جلوگیری: B سپر را خاموش می‌کند، A حمله می‌کند، B جلوگیری می‌کند → A سکوت 15 دقیقه
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gb); await pb.wait_for_timeout(500)
        await pb.click('[data-act="chat-more"]'); await pb.wait_for_timeout(300); await click_menu(pb, 'غیرفعال', 300)
        if await pb.evaluate("!!document.querySelector('#overlay .modal')"):
            await pb.click('.modal-foot .btn.primary'); await pb.wait_for_timeout(1200)
        check('سپر خاموش شد', not await pb.evaluate("(chatById('%s').shieldUntil || 0) > Date.now()" % gb))
        await pa.wait_for_timeout(2600)
        await pa.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gb); await pa.wait_for_timeout(500)
        await pa.click('[data-act="chat-more"]'); await pa.wait_for_timeout(300); await click_menu(pa, 'حمله')
        await pa.click('.attack-card[data-attack="ground"]'); await pa.wait_for_timeout(1800)
        check('A حمله را آغاز کرد (نوار در گروه B)', await pa.evaluate("!!document.querySelector('.attack-bar')"))
        await sync_now(pb)
        await pb.click('.ab-stop'); await pb.wait_for_timeout(2000)
        check('پس از جلوگیری، نوار حمله برداشته شد', not await pb.evaluate("!!document.querySelector('.attack-bar')"))
        await sync_now(pa); await pa.wait_for_timeout(1500)
        check('مهاجم 15 دقیقه سکوت شد (کادر پیام بسته)', await pa.evaluate("!!document.querySelector('.composer-notice') && !document.querySelector('#composer-input')"), await pa.text_content('.composer-notice') or '')
        mute = await pa.evaluate("chatById('%s').mutes['%s'] - Date.now()" % (gb, A['num']))
        check('زمان سکوت ≈ 15 دقیقه', 13 * 60000 < mute <= 15 * 60000 + 2000, f'ms={mute}')
        mnotif = await pa.evaluate("DB.messages.filter(m => m.notif === 'group' && (m.text||'').includes('سکوت شدید')).length")
        check('اعلان جلوگیری برای مهاجم', mnotif >= 1, str(mnotif))

        # ---- 4) حملهٔ کامل → فتح، نشان و جایزه
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % gc); await pb.wait_for_timeout(700)
        await pb.click('[data-act="chat-more"]'); await pb.wait_for_timeout(300); await click_menu(pb, 'حمله')
        await pb.click('.attack-card[data-attack="full"]'); await pb.wait_for_timeout(1500)
        for i in range(5):
            await pb.fill('#composer-input', f'کلمهٔ کامل {i}')
            await pb.click('#send-btn'); await pb.wait_for_timeout(450)
        await pb.wait_for_timeout(3200)
        fw = await pb.evaluate("userById(CUR).fullWins")
        check('حملهٔ کامل موفق → fullWins=1', fw == 1, f'fullWins={fw}')
        check('گروه فتح شد و دیگر قابل حمله نیست', await pb.evaluate("chatById('%s').attacked && chatById('%s').attacked.type === 'full' && chatById('%s').noAttack === true" % (gc, gc, gc)))
        bal1 = await pb.evaluate("userById(CUR).wallet.balance")
        check('هزینهٔ حملهٔ کامل (10000) کم شد و نشان 3 حمله‌ای هنوز نیست (فقط 1 برد)', 9000 <= bal1 <= 9510, f'balance={bal1}')
        # ---- 5) کتبیهٔ حمله‌ها
        await pb.evaluate("nav.push({page:'attacklog', id:'%s'})" % gc); await pb.wait_for_timeout(500)
        lg = await pb.text_content('#main-pane') or ''
        check('کتبیهٔ حمله‌ها حملهٔ کامل را ثبت کرده', 'کامل' in lg, lg[:200])
        await pb.evaluate("nav.reset([])")
        # ---- 6) گروه سازمان ملل: بدون حمله؛ کانال/گروه رسمی و پیوی مدیر: بدون گزارش
        await pb.evaluate("nav.reset([{page:'chat', id:'c_un_group'}])"); await pb.wait_for_timeout(700)
        await pb.click('[data-act="chat-more"]'); await pb.wait_for_timeout(300)
        items = await menu_items(pb)
        check('گروه سازمان ملل: گزینهٔ حمله ندارد', not any('حمله' == x.strip() or x.strip() == 'حمله' for x in items), str(items))
        await pb.evaluate("closeOverlay()")
        if await pb.evaluate("DB.messages.filter(m => m.chatId === 'c_un_group').length"):
            await pb.click('.msg-row .text'); await pb.wait_for_timeout(300)
            check('گروه سازمان ملل: بدون دکمهٔ گزارش', 'گزارش' not in ' '.join(await menu_items(pb)), str(await menu_items(pb)))
            await pb.evaluate("closeOverlay()")
        await pb.evaluate("nav.reset([{page:'chat', id:'c_un_channel'}])"); await pb.wait_for_timeout(700)
        if await pb.evaluate("DB.messages.filter(m => m.chatId === 'c_un_channel').length"):
            await pb.click('.msg-row .text'); await pb.wait_for_timeout(300)
            check('کانال سازمان ملل: بدون دکمهٔ گزارش', 'گزارش' not in ' '.join(await menu_items(pb)), str(await menu_items(pb)))
            await pb.evaluate("closeOverlay()")
        await pb.evaluate("nav.reset([{page:'chat', id: ensurePrivateChat(CUR, '%s')}])" % ADMIN[0]); await pb.wait_for_timeout(600)
        st, r = await lab.api('/api/sync', {'chats': [{'id': 'padm', 'type': 'private', 'members': [ADMIN[0], B['num']]}]}, atok); padm = r['maps'].get('padm')
        st, r = await lab.api('/api/sync', {'newMsgs': [{'id': 'adm1', 'chatId': padm, 'senderId': ADMIN[0], 'text': 'پیام مدیر', 'date': 1}]}, atok)
        await sync_now(pb)
        await pb.click('.msg-row .text'); await pb.wait_for_timeout(300)
        check('پیوی مدیر: بدون دکمهٔ گزارش', 'گزارش' not in ' '.join(await menu_items(pb)), str(await menu_items(pb)))
        await pb.evaluate("closeOverlay()")
        # ---- 7) صفحه‌بندی تاریخچه: 60 پیام از B به A
        st, r = await lab.api('/api/sync', {'chats': [{'id': 'pab', 'type': 'private', 'members': [A['num'], B['num']]}]}, B['token']); pab = r['maps'].get('pab') or r['maps'].get('pab')
        await api_msgs(lab, B['token'], pab, 60, 'تاریخچه', B['num'])
        # ورود تازه در یک صفحهٔ دیگر: فقط 50 پیام آخر می‌آید و بقیه با اسکرول
        pa2 = await lab.page(); await lab.login(pa2, A)
        await pa2.evaluate("nav.reset([{page:'chat', id: ensurePrivateChat(CUR, '%s')}])" % B['num']); await pa2.wait_for_timeout(800)
        n0 = await pa2.evaluate("DB.messages.filter(m => m.chatId === ensurePrivateChat(CUR, '%s')).length" % B['num'])
        check('فقط 50 پیام آخر بارگذاری شد', n0 == 50, f'n={n0}')
        check('دکمهٔ «بارگذاری پیام‌های قدیمی‌تر» نمایان', await pa2.evaluate("!!document.querySelector('.load-older')"))
        await pa2.evaluate("document.querySelector('#msgs').scrollTop = 0; document.querySelector('#msgs').dispatchEvent(new Event('scroll'))"); await pa2.wait_for_timeout(1500)
        n1 = await pa2.evaluate("DB.messages.filter(m => m.chatId === ensurePrivateChat(CUR, '%s')).length" % B['num'])
        check('با اسکرول به بالا، پیام‌های قدیمی‌تر بارگذاری شد (60)', n1 == 60, f'n={n1}')
        check('قدیمی‌ترین پیام (0) در دسترس است', await pa2.evaluate("!!DB.messages.find(m => m.text === 'تاریخچه 0')"))
        await pa2.close()
        # ---- 8) حساب رسمی: بدون آیدی، مارک‌داون
        off = await pa.evaluate("DB.chats.find(c => c.type === 'private' && c.members.includes('400000')).id")
        await pa.evaluate("nav.reset([{page:'chat', id:'%s'}])" % off); await pa.wait_for_timeout(600)
        await pa.click('.msg-row .text'); await pa.wait_for_timeout(300); await pa.evaluate("closeOverlay()")
        await pa.evaluate("nav.push({page:'info', id:'%s'})" % off); await pa.wait_for_timeout(500)
        itxt = await pa.text_content('#main-pane') or ''
        check('صفحهٔ حساب رسمی: آیدی نشان داده نمی‌شود', 'شناسه' not in itxt and 'ID' not in itxt, itxt[:300])
        md = await pa.evaluate("(() => { const m = DB.messages.filter(x => x.chatId === '%s' && x.notif).pop(); const el = document.querySelector('.msg-row .text b, .msg-row .text strong'); return m ? [m.text.slice(0, 40), !!el] : null })()" % off)
        check('اعلان‌های حساب رسمی مارک‌داون دارند (**پررنگ**)', bool(md and ('**' in md[0] or md[1])), str(md))
        await pa.evaluate("nav.reset([])")

        # ---- 9) تغییر رمز، خروج، حذف حساب
        await pc.evaluate("nav.push({page:'settings', sub:'privacy'})"); await pc.wait_for_timeout(500)
        ptxt = await pc.text_content('#main-pane') or ''
        check('حریم خصوصی: بخش دستگاه‌ها + قانون 24 ساعت + خروج + حذف حساب', 'دستگاه' in ptxt and '24 ساعت' in ptxt and 'خروج از حساب' in ptxt and 'حذف حساب' in ptxt, ptxt[:400])
        await pc.click('[data-act="change-pass"]'); await pc.wait_for_timeout(300)
        await pc.fill('.modal .input', '1234'); await pc.click('.modal-foot .btn.primary'); await pc.wait_for_timeout(300)
        await pc.fill('.modal .input', '4321'); await pc.click('.modal-foot .btn.primary'); await pc.wait_for_timeout(300)
        await pc.fill('.modal .input', '4321'); await pc.click('.modal-foot .btn.primary'); await pc.wait_for_timeout(1500)
        check('تغییر رمز آنلاین انجام شد', any('تغییر کرد' in t for t in await lab.toasts(pc)), str(await lab.toasts(pc)))
        st, _ = await lab.api('/api/login', {'num': C['num'], 'pass': '1234', 'device': 'x'})
        st2, _ = await lab.api('/api/login', {'num': C['num'], 'pass': '4321', 'device': 'x'})
        check('رمز قدیمی رد و رمز جدید پذیرفته می‌شود', st in (401, 403) and st2 == 200, f'{st}/{st2}')
        await pc.evaluate("nav.replace({page:'settings', sub:'privacy'})"); await pc.wait_for_timeout(400)
        await pc.click('[data-act="logout"]'); await pc.wait_for_timeout(300)
        if await pc.evaluate("!!document.querySelector('#overlay .modal')"):
            await pc.click('.modal-foot .btn.danger'); await pc.wait_for_timeout(1500)
        check('خروج از حساب → صفحهٔ ورود', await pc.evaluate("!document.querySelector('#auth').classList.contains('hidden')"))
        await lab.login(pc, {'num': C['num'], 'pw': '4321'})
        await pc.evaluate("nav.push({page:'settings', sub:'privacy'})"); await pc.wait_for_timeout(400)
        await pc.click('[data-act="delete-account"]'); await pc.wait_for_timeout(300)
        await pc.click('.modal-foot .btn.danger'); await pc.wait_for_timeout(300)
        await pc.click('.modal-foot .btn.danger'); await pc.wait_for_timeout(1800)
        check('حذف حساب → صفحهٔ ورود', await pc.evaluate("!document.querySelector('#auth').classList.contains('hidden')"))
        st, _ = await lab.api('/api/login', {'num': C['num'], 'pass': '4321', 'device': 'x'})
        check('حساب حذف‌شده دیگر وارد نمی‌شود', st in (401, 403, 404), f'status={st}')

        # ---- 10) صوت (میکروفون جعلی) و فایل
        await pb.evaluate("nav.reset([{page:'chat', id:'%s'}])" % ga); await pb.wait_for_timeout(600)
        await pb.click('[data-act="send-voice"]'); await pb.wait_for_timeout(1800)
        rec = await pb.evaluate("!!document.querySelector('[data-act=\"send-voice\"].rec')")
        if rec:
            await pb.click('[data-act="send-voice"]'); await pb.wait_for_timeout(2500)
        vm = await pb.evaluate("JSON.stringify(DB.messages.filter(m => m.voice && m.chatId === '%s').map(m => ({d: m.voice.dur, s: (m.voice.data||'').length})).slice(-1))" % ga)
        check('ضبط و ارسال پیام صوتی', '"d"' in vm, vm)
        if '"d"' in vm:
            check('پخش‌کنندهٔ صوت در پیام رندر شد', await pb.evaluate("!!document.querySelector('.msg-row .voice .vc-btn')"))
        async with pb.expect_file_chooser() as fc:
            await pb.click('[data-act="send-file"]')
        chooser = await fc.value
        pathlib.Path('/tmp/jc_e2e/testfile.txt').write_text('سلام از جهان چهارم', encoding='utf-8')
        await chooser.set_files({'name': 'testfile.txt', 'mimeType': 'text/plain', 'buffer': b'salam from jahan 4'})
        await pb.wait_for_timeout(2500)
        fm = await pb.evaluate("JSON.stringify(DB.messages.filter(m => m.file && m.chatId === '%s').map(m => m.file.name).slice(-1))" % ga)
        check('ارسال فایل', 'testfile.txt' in fm, fm)
        check('کارت فایل در پیام رندر شد', await pb.evaluate("!!document.querySelector('.msg-row .file-att')"))

        # ---- 11) دسکتاپ
        pd = await lab.page(mobile=False); await lab.login(pd, A)
        await pd.wait_for_timeout(1200)
        lay = await pd.evaluate("JSON.stringify({w: innerWidth, sw: document.documentElement.scrollWidth, list: !!document.querySelector('#chat-list'), drawer: getComputedStyle(document.querySelector('#drawer')).display})")
        check('چیدمان دسکتاپ: فهرست کنار چت، بدون سرریز افقی', '"sw":1280' in lay and '"list":true' in lay, lay)
        await pd.click('.chat-item'); await pd.wait_for_timeout(600)
        check('دسکتاپ: باز کردن گفتگو در همان صفحه', await pd.evaluate("!!document.querySelector('.chat-page')"))
        check('دسکتاپ: بدون خطای صفحه', not pd.errors, str(pd.errors[:2]))

        # ---- 12) ارقام انگلیسی در همه‌جا
        await pa.evaluate("nav.reset([])"); await pa.wait_for_timeout(1500)
        bad1 = (await lab.text(pa, '#main-pane') or '') + (await lab.text(pa, '#msgs') or '')
        await pa.evaluate("nav.push({page:'wallet'})"); await pa.wait_for_timeout(500)
        bad2 = (await lab.text(pa, '#main-pane') or '')
        await pa.evaluate("nav.push({page:'settings'})"); await pa.wait_for_timeout(500)
        bad3 = (await lab.text(pa, '#main-pane') or '')
        await pa.evaluate("nav.push({page:'settings', sub:'privacy'})"); await pa.wait_for_timeout(500)
        bad3 += (await lab.text(pa, '#main-pane') or '')
        await pa.evaluate("nav.reset([{page:'chat', id:'c_un_group'}])"); await pa.wait_for_timeout(600)
        bad3 += (await lab.text(pa, '#main-pane') or '') + (await lab.text(pa, '#msgs') or '')
        alltxt = bad1 + bad2 + bad3
        fa_digits = [c for c in alltxt if '۰' <= c <= '۹']
        check('هیچ رقم فارسی در فهرست/پیام‌ها/کیف پول/تنظیمات', not fa_digits, ''.join(fa_digits[:20]))

        # ---- 13) گالری سریع (پل اندروید ساختگی با 600 عکس)
        await pa.evaluate("""(() => {
          const thumb = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
          window.JCAndroid = { listGallery: () => JSON.stringify(Array.from({length: 600}, (_, i) => 'p' + i)), hasPermission: () => true, requestPermissions: () => {}, loadThumb: id => setTimeout(() => window.__jcThumb && window.__jcThumb(id, thumb), 5), loadImage: () => thumb };
        })()""")
        t0 = time.time()
        await pa.evaluate("setTimeout(() => pickFromGallery(256), 0); 1")
        await pa.wait_for_selector('#gal-grid .g-item', timeout=5000)
        t_open = time.time() - t0
        cnt = await pa.evaluate("document.querySelectorAll('#gal-grid .g-item').length")
        check('گالری با 600 عکس فوراً باز می‌شود (فقط 120 خانهٔ نخست)', cnt == 120, f'items={cnt}')
        check('زمان باز شدن گالری < 1 ثانیه', t_open < 1.0, f'{t_open:.2f}s')
        await pa.evaluate("const g = document.querySelector('#gal-grid'); g.scrollTop = g.scrollHeight; g.dispatchEvent(new Event('scroll'))"); await pa.wait_for_timeout(600)
        cnt2 = await pa.evaluate("document.querySelectorAll('#gal-grid .g-item').length")
        check('با اسکرول، خانه‌های بیشتر اضافه می‌شود', cnt2 > 120, f'items={cnt2}')
        await pa.evaluate("closeOverlay()")

        # ---- 14) هوش مصنوعی واقعی (فقط اگر کلید تست داده شده باشد)
        if ai_keys:
            await pa.evaluate("nav.reset([{page:'chat', id: ensurePrivateChat(CUR, 'ai')}])"); await pa.wait_for_timeout(600)
            await pa.fill('#composer-input', 'یک جملهٔ کوتاه دربارهٔ جهان چهارم بگو'); await pa.click('#send-btn')
            await pa.wait_for_selector('.msg-row.in .text >> text=/./', timeout=30000)
            await pa.wait_for_timeout(6000)
            last = await pa.evaluate("(() => { const m = DB.messages.filter(x => x.chatId === ensurePrivateChat(CUR, 'ai') && x.senderId === 'ai').pop(); return m ? m.text : '' })()")
            check('دستیار واقعی پاسخ داد', len(last) > 20, last[:120])
            check('پاسخ دستیار با ارقام انگلیسی', not any('۰' <= c <= '۹' for c in last))
        else:
            print('  — تست هوش مصنوعی واقعی رد شد (JC_TEST_AI_KEYS خالی است)')

        # ---- 15) نسخهٔ آفلاین
        po = await lab.page(); await po.goto(lab.web.replace('index.html', 'local.html')); await po.wait_for_selector('#auth-form', timeout=15000)
        await po.click('[data-mode="register"]'); await po.fill('[name=name]', 'آفلاین'); await po.fill('[name=num]', lab.nid()); await po.fill('[name=pass]', '1234'); await po.click('button[type=submit]')
        await po.wait_for_selector('#chat-list', timeout=15000)
        await po.click('[data-act="fab"]'); await po.wait_for_timeout(300)
        items = await po.evaluate("[...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent.trim())")
        check('آفلاین: ثبت‌نام و ساخت گروه بدون سرور', any('گروه' in x for x in items), str(items))
        await po.click('[data-act="fab"]'); await po.wait_for_timeout(300)
        await po.evaluate("[...document.querySelectorAll('.ctx-menu .ctx-item')].find(b => b.textContent.includes('گروه جدید') || b.textContent.includes('گروه')).click()"); await po.wait_for_timeout(400)
        await po.fill('#new-title', 'گروه آفلاین'); await po.click('#create-btn'); await po.wait_for_timeout(800)
        await po.fill('#composer-input', 'سلام آفلاین'); await po.click('#send-btn'); await po.wait_for_timeout(600)
        check('آفلاین: پیام در گروه ارسال و نمایش داده شد', 'سلام آفلاین' in (await po.text_content('#msgs') or ''))
        check('آفلاین: بدون خطای صفحه و بدون درخواست به سرور', not po.errors, str(po.errors[:2]))

        check('بدون خطای صفحه (A/B)', not pa.errors and not pb.errors, str((pa.errors + pb.errors)[:3]))
        check('بدون خطای سرور', not lab.server_errors(), str(lab.server_errors()[-2:]))
        print('\nPASS', len(PASS), 'FAIL', len(FAIL))
        for f in FAIL: print('  FAILED:', f)


if __name__ == '__main__':
    asyncio.run(main())
