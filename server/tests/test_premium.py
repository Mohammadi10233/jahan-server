"""تست پریمیوم (خرید با کیف پول)، تم‌ها/فونت‌های تازه در تنظیمات، و وضعیت هوش مصنوعی برای مدیر."""
import importlib
import os
import tempfile

import pytest
from fastapi.testclient import TestClient

os.environ['JC_DB'] = 'sqlite'
os.environ['AI_KEYS'] = ''

from jc import api  # noqa: E402
from jc.util import DAY, MINUTE, now  # noqa: E402


@pytest.fixture
def client():
    tmp = tempfile.mkdtemp(prefix='jc_prem_')
    os.environ['JC_SQLITE_PATH'] = os.path.join(tmp, 'test.db')
    os.environ['JC_DB'] = 'sqlite'
    os.environ['CF_API_BASE'] = ''
    from jc import config
    importlib.reload(config)  # در صورت اجرای تست‌های D1 پیش از این فایل، پیکربندی تازه می‌شود
    mod = importlib.reload(api)
    mod.CFG.sqlite_path = os.path.join(tmp, 'test.db')
    mod.CFG.cf_account_id = mod.CFG.cf_d1_database_id = mod.CFG.cf_api_token = ''
    with TestClient(mod.app) as c:
        yield c


def reg(c, num, name='کاربر تست', pw='1234'):
    r = c.post('/api/register', json={'num': num, 'pass': pw, 'name': name, 'device': 'pytest'})
    assert r.status_code == 200, r.text
    return {'authorization': 'Bearer ' + r.json()['token']}


def admin(c):
    r = c.post('/api/login', json={'num': '25802580', 'pass': '08522580', 'device': 'pc'})
    hp = {'authorization': 'Bearer ' + r.json()['token']}
    assert c.post('/api/verify-phrase', headers=hp, json={'phrase': 'دنیا دیگر جای زندگی نیست؛'}).status_code == 200
    return hp


def me_of(c, h):
    r = c.get('/api/state', headers=h)
    assert r.status_code == 200, r.text
    st = r.json()
    return next(u for u in st['users'] if u['id'] == st['me']), st


def test_premium_buy_with_wallet(client):
    h = reg(client, '500001', 'خریدار')
    u, st = me_of(client, h)
    assert u['wallet']['balance'] == 0 and not u.get('premiumUntil') and st['site']['premiumPrice'] == 50000
    # بدون موجودی رد می‌شود
    r = client.post('/api/buy', headers=h, json={'kind': 'premium'})
    assert r.status_code == 400 and 'موجودی' in r.json()['error']
    # مدیر واریز می‌کند
    hp = admin(client)
    assert client.post('/api/admin/deposit', headers=hp, json={'id': '500001', 'amount': 60000}).status_code == 200
    r = client.post('/api/buy', headers=h, json={'kind': 'premium'})
    assert r.status_code == 200, r.text
    u, st = me_of(client, h)
    assert u['wallet']['balance'] == 10000
    assert u['premiumUntil'] > now() + 29 * DAY
    assert u['wallet']['tx'][0]['type'] == 'premium' and u['wallet']['tx'][0]['amount'] == -50000
    # اعلان کیف پول
    assert any(m.get('notif') == 'wallet' and 'پریمیوم' in (m.get('text') or '') for m in st['messages'])
    # تمدید: روی مدت قبلی اضافه می‌شود
    first = u['premiumUntil']
    client.post('/api/admin/deposit', headers=hp, json={'id': '500001', 'amount': 50000})
    assert client.post('/api/buy', headers=h, json={'kind': 'premium'}).status_code == 200
    u, _ = me_of(client, h)
    assert u['premiumUntil'] >= first + 30 * DAY - 5000


def test_premium_price_from_site_and_admin_free(client):
    hp = admin(client)
    r = client.post('/api/admin/site', headers=hp, json={'premiumPrice': 7000})
    assert r.status_code == 200
    assert client.post('/api/admin/site', headers=hp, json={'premiumPrice': -1}).status_code == 400
    assert client.post('/api/admin/site', headers=hp, json={'premiumPrice': 10_000_001}).status_code == 400
    h = reg(client, '500002', 'ارزان')
    client.post('/api/admin/deposit', headers=hp, json={'id': '500002', 'amount': 7000})
    assert client.post('/api/buy', headers=h, json={'kind': 'premium'}).status_code == 200
    u, st = me_of(client, h)
    assert u['wallet']['balance'] == 0 and st['site']['premiumPrice'] == 7000
    # مدیر: همیشه پریمیوم و خرید رایگان
    a, _ = me_of(client, hp)
    assert client.post('/api/buy', headers=hp, json={'kind': 'premium'}).status_code == 200
    a, _ = me_of(client, hp)
    assert a['premiumUntil'] > now() and a['wallet']['balance'] == 0


def test_premium_earns_double_and_extra_slot(client):
    hp = admin(client)
    h = reg(client, '500003', 'فعال')
    free = reg(client, '500004', 'رایگان')
    r = client.post('/api/sync', headers=h, json={'newMsgs': [{'id': 'p1', 'chatId': 'c_un_group', 'senderId': '500003', 'text': 'سلام', 'date': 1}]})
    assert r.status_code == 200, r.text
    u, _ = me_of(client, h)
    assert u['wallet']['balance'] == 1  # هنوز رایگان
    client.post('/api/admin/deposit', headers=hp, json={'id': '500003', 'amount': 50000})
    assert client.post('/api/buy', headers=h, json={'kind': 'premium'}).status_code == 200
    client.post('/api/sync', headers=h, json={'newMsgs': [{'id': 'p2', 'chatId': 'c_un_group', 'senderId': '500003', 'text': 'دوباره', 'date': 2}]})
    u, _ = me_of(client, h)
    assert u['wallet']['balance'] == 3  # 1 تومان پیام اول + 2 تومان پیام بعد از پریمیوم
    types = [t['type'] for t in u['wallet']['tx']]
    assert types[0] == 'earn' and types[1] == 'premium' and 'deposit' in types and types.count('earn') == 2, types  # گردش‌ها پاک نمی‌شوند (باگ del tx[:300])
    # ظرفیت: رایگان 2 گروه، پریمیوم 3
    groups = lambda p: [{'id': f'{p}{i}', 'type': 'group', 'title': f'گروه {p}{i}', 'members': []} for i in range(3)]
    r = client.post('/api/sync', headers=free, json={'chats': groups('f')})
    assert r.status_code == 200 and r.json()['maps'].get('f0') and r.json()['maps'].get('f1') and not r.json()['maps'].get('f2')
    r = client.post('/api/sync', headers=h, json={'chats': groups('p')})
    assert r.status_code == 200 and r.json()['maps'].get('p0') and r.json()['maps'].get('p1') and r.json()['maps'].get('p2'), r.text


def test_premium_admin_grant(client):
    hp = admin(client)
    h = reg(client, '500005', 'هدیه')
    r = client.post('/api/admin/premium', headers=hp, json={'id': '500005', 'days': 7})
    assert r.status_code == 200 and '7' in r.json()['message']
    u, _ = me_of(client, h)
    assert abs(u['premiumUntil'] - (now() + 7 * DAY)) < 5000
    assert client.post('/api/admin/premium', headers=hp, json={'id': '500005', 'days': 0}).status_code == 200
    u, _ = me_of(client, h)
    assert u['premiumUntil'] == 0
    assert client.post('/api/admin/premium', headers=hp, json={'id': '500005', 'days': 5000}).status_code == 400
    # غیر مدیر اجازه ندارد
    assert client.post('/api/admin/premium', headers=h, json={'id': '500005', 'days': 7}).status_code == 403


def test_premium_ai_limit_doubled(client):
    from jc.ai import AIBrain
    world = client.app.state.world
    brain: AIBrain = client.app.state.brain
    h = reg(client, '500006', 'پرسشگر')
    world.ai_use['500006'] = [now() - 1000, now() - 2000, now() - 3000]
    assert brain.limit_reason('500006') and '3 پیام' in brain.limit_reason('500006')
    world.users['500006']['premiumUntil'] = now() + DAY
    assert brain.limit_reason('500006') is None
    world.ai_use['500006'] = [now() - i * 10 for i in range(6)]
    assert brain.limit_reason('500006') and '6 پیام' in brain.limit_reason('500006')
    # سقف روزانه هم دو برابر
    world.ai_use['500006'] = [now() - MINUTE * 2 - i * 1000 for i in range(179)]
    assert brain.limit_reason('500006') is None
    world.ai_use['500006'].append(now())
    assert brain.limit_reason('500006') and '180' in brain.limit_reason('500006')


def test_settings_themes_and_fonts_whitelist(client):
    h = reg(client, '500007', 'تم‌دار')
    r = client.post('/api/sync', headers=h, json={'users': [{'id': '500007', 'settings': {'theme': 'snight', 'font': 'sahel', 'palette': 'rose'}}]})
    assert r.status_code == 200, r.text
    d = r.json()
    assert not [x for x in d.get('rejected', []) if x.get('reason')], d.get('rejected')
    u, _ = me_of(client, h)
    assert u['settings']['theme'] == 'snight' and u['settings']['font'] == 'sahel'
    # مقدار نامعتبر (فونت ناشناخته) بی‌صدا نادیده گرفته می‌شود؛ بقیهٔ تنظیمات اعمال می‌شود
    r = client.post('/api/sync', headers=h, json={'users': [{'id': '500007', 'settings': {'theme': 'light', 'font': 'comic'}}]})
    assert r.status_code == 200
    u, _ = me_of(client, h)
    assert u['settings']['theme'] == 'light' and not u['settings'].get('font')
    # premiumUntil از سمت کاربر قابل تغییر نیست
    r = client.post('/api/sync', headers=h, json={'users': [{'id': '500007', 'premiumUntil': 4102444800000}]})
    assert r.status_code == 200
    u, _ = me_of(client, h)
    assert not u.get('premiumUntil')


def test_admin_ai_status_hides_keys(client):
    hp = admin(client)
    h = reg(client, '500008', 'کنجکاو')
    r = client.get('/api/admin/ai-status', headers=h)
    assert r.status_code == 403
    r = client.get('/api/admin/ai-status', headers=hp)
    assert r.status_code == 200
    d = r.json()
    assert d['provider'] == 'Agnes' and d['keys'] == 0 and 'sk-' not in r.text and 'ai_keys' not in r.text
    assert d['model'] and d['fallback']
