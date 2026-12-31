"""بازتولید باگ «دکمه‌های پروفایل کاربر در گروه کار نمی‌کنند» روی نسخهٔ فعلی (پیش از اصلاح)."""
import asyncio, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from e2e_lib import Lab


async def main():
    async with Lab() as lab:
        b = await lab.user('بتا')
        a = await lab.user('آلفا')
        await lab.api('/api/sync', {'newMsgs': [{'id': 'tt1', 'chatId': 'c_un_group', 'senderId': b['num'], 'text': 'سلام از بتا به گروه'}]}, b['token'])
        pg = await lab.page()
        await lab.login(pg, a)
        await pg.evaluate("nav.reset([{page:'chat', id:'c_un_group'}])")
        await pg.wait_for_timeout(1200)
        av = await pg.query_selector('.msg-row.in .msg-avatar, .msg-row.in .sender')
        print('avatar/sender element:', bool(av))
        if av:
            await av.click()
            await pg.wait_for_timeout(500)
            print('modal open:', await pg.evaluate("!!document.querySelector('#overlay .modal')"))
            btns = await pg.query_selector_all('#overlay .modal [data-act]')
            for btn in btns:
                act = await btn.get_attribute('data-act')
                box = await btn.bounding_box()
                top = await pg.evaluate("([x,y]) => { const e = document.elementFromPoint(x,y); return e ? (e.tagName + '.' + e.className + ' act=' + (e.dataset.act||'')) : null }", [box['x'] + box['width'] / 2, box['y'] + box['height'] / 2])
                print('  button', act, '→ element on top:', top)
            await pg.screenshot(path='/tmp/jc_e2e/profile_popup.png')
            # کلیک روی «پیام»
            pm = await pg.query_selector('#overlay .modal [data-act="msg-user"]')
            if pm:
                await pm.click()
                await pg.wait_for_timeout(1200)
                print('after click پیام → chat page:', await pg.evaluate("!!document.querySelector('.chat-page')"), 'overlay empty:', await pg.evaluate("!document.querySelector('#overlay .modal')"))
                print('toasts:', await lab.toasts(pg))
        print('page errors:', pg.errors[:6])
        print('server errors:', lab.server_errors()[-3:])
        await pg.screenshot(path='/tmp/jc_e2e/after.png')

asyncio.run(main())
