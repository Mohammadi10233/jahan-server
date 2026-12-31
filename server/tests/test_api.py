"""تست‌های API سرور — با پایگاه دادهٔ SQLite موقت و بدون هوش مصنوعی واقعی."""
import importlib
import os
import tempfile

import pytest
from fastapi.testclient import TestClient

os.environ['JC_DB'] = 'sqlite'
os.environ['AI_KEYS'] = ''

from jc import api  # noqa: E402
from jc.util import now  # noqa: E402

N = [0]


@pytest.fixture
def client():
    """هر تست یک پایگاه دادهٔ موقت تازه دارد."""
    tmp = tempfile.mkdtemp(prefix='jc_test_')
    os.environ['JC_SQLITE_PATH'] = os.path.join(tmp, 'test.db')
    mod = importlib.reload(api)
    mod.CFG.sqlite_path = os.path.join(tmp, 'test.db')
    mod.CFG.cf_account_id = mod.CFG.cf_d1_database_id = mod.CFG.cf_api_token = ''
    with TestClient(mod.app) as c:
        yield c


def reg(c, num, name='کاربر تست', pw='1234'):
    r = c.post('/api/register', json={'num': num, 'pass': pw, 'name': name, 'device': 'pytest'})
    assert r.status_code == 200, r.text
    d = r.json()
    return {'authorization': 'Bearer ' + d['token']}


def bad(d):
    """ردشدگی‌های واقعی (بدون پیام‌های سیستمیِ محلی که سرور عمداً نادیده می‌گیرد)"""
    return [r for r in d.get('rejected', []) if r.get('reason')]


def state(c, h):
    r = c.get('/api/state', headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_register_login_state(client):
    h = reg(client, '100001')
    st = state(client, h)
    assert st['me'] == '100001'
    ids = {u['id'] for u in st['users']}
    assert {'100001', '25802580', '400000', 'ai'} <= ids
    chats = {c['id']: c for c in st['chats']}
    assert 'c_un_channel' in chats and 'c_un_group' in chats
    assert '100001' in chats['c_un_group']['members']
    # خوش‌آمد در حساب جهان چهارم
    off_chat = next(c for c in st['chats'] if c['type'] == 'private' and '400000' in c['members'])
    assert any(m['chatId'] == off_chat['id'] and m.get('notif') == 'system' for m in st['messages'])
    # ورود دوم
    r = client.post('/api/login', json={'num': '100001', 'pass': '1234', 'device': 'pytest2'})
    assert r.status_code == 200 and r.json()['token']
    # رمز اشتباه
    r = client.post('/api/login', json={'num': '100001', 'pass': '9999'})
    assert r.status_code == 401


def test_private_message_and_privacy(client):
    a = reg(client, '100001', 'آلفا')
    b = reg(client, '100002', 'بتا')
    # آلفا چت خصوصی می‌سازد و پیام می‌فرستد
    r = client.post('/api/sync', headers=a, json={'chats': [{'id': 'tc1', 'type': 'private', 'members': ['100001', '100002']}], 'newMsgs': [{'id': 't1', 'chatId': 'tc1', 'senderId': '100001', 'text': 'سلام بتا'}]})
    assert r.status_code == 200, r.text
    d = r.json()
    assert not bad(d), d['rejected']
    cid = d['maps']['tc1']
    mid = d['maps']['t1']
    assert cid.startswith('c') and mid.startswith('m')
    # بتا پیام را می‌بیند
    st = state(client, b)
    assert any(m['id'] == mid and m['text'] == 'سلام بتا' for m in st['messages'])
    assert st['unread'][cid] == 1
    # بتا پیام نمی‌تواند جعل کند (فرستندهٔ دیگر)
    r = client.post('/api/sync', headers=b, json={'newMsgs': [{'id': 't2', 'chatId': cid, 'senderId': '100001', 'text': 'جعل'}]})
    assert r.json()['rejected'] and r.json()['rejected'][0]['drop']
    # حریم خصوصی: بتا پیام را می‌بندد
    u = next(x for x in state(client, b)['users'] if x['id'] == '100002')
    u['privacy'] = dict(u['privacy'], msg='nobody')
    r = client.post('/api/sync', headers=b, json={'users': [u]})
    assert not bad(r.json())
    st = state(client, a)
    ub = next(x for x in st['users'] if x['id'] == '100002')
    assert ub['allow']['msg'] is False
    r = client.post('/api/sync', headers=a, json={'newMsgs': [{'id': 't3', 'chatId': cid, 'senderId': '100001', 'text': 'دوباره'}]})
    assert r.json()['rejected'][0]['reason']


def test_group_permissions_and_service_messages(client):
    a = reg(client, '100001', 'آلفا')
    b = reg(client, '100002', 'بتا')
    r = client.post('/api/sync', headers=a, json={'chats': [{'id': 'tcg', 'type': 'group', 'title': 'گروه تست', 'members': ['100001', '100002'], 'link': 'abcdefghijklmno'}],
                                                 'newMsgs': [{'id': 'ts', 'chatId': 'tcg', 'senderId': 'system', 'text': 'آلفا گروه را ساخت', 'svc': True}]})
    d = r.json()
    assert not bad(d), d['rejected']
    gid = d['maps']['tcg']
    st = state(client, a)
    g = next(c for c in st['chats'] if c['id'] == gid)
    assert g['owner'] == '100001' and '100002' in g['members']
    svc = [m for m in st['messages'] if m['chatId'] == gid and m.get('svc')]
    assert len(svc) == 2 and any('گروه «گروه تست» را ساخت' in m['text'] for m in svc)  # پیام سیستمیِ ساخته‌شده با کلاینت حذف شد؛ فقط پیام سرور
    # عضو عادی نمی‌تواند عضو اضافه کند
    c = reg(client, '100003', 'جی')
    g2 = dict(g, members=['100001', '100002', '100003'])
    r = client.post('/api/sync', headers=b, json={'chats': [g2]})
    assert r.json()['rejected'][0]['reason'] == 'اجازهٔ افزودن عضو را ندارید'
    # مالک اضافه می‌کند
    r = client.post('/api/sync', headers=a, json={'chats': [g2]})
    assert not bad(r.json())
    st = state(client, c)
    assert any(m['chatId'] == gid and 'را اضافه کرد' in m['text'] for m in st['messages'])
    # پیوستن با لینک
    d = reg(client, '100004', 'دالی')
    r = client.post('/api/join', headers=d, json={'code': 'abcde.fghij.klmno'})
    assert r.status_code == 200, r.text
    assert '100004' in r.json()['chat']['members']
    # پیام گروه → 1 تومان
    bal0 = next(u for u in state(client, a)['users'] if u['id'] == '100001')['wallet']['balance']
    r = client.post('/api/sync', headers=a, json={'newMsgs': [{'id': 'tm', 'chatId': gid, 'senderId': '100001', 'text': 'یک دو سه چهار پنج'}]})
    assert not bad(r.json())
    bal1 = next(u for u in state(client, a)['users'] if u['id'] == '100001')['wallet']['balance']
    assert bal1 == bal0 + 1
    # لینک گروه
    st = state(client, c)
    assert next(x for x in st['chats'] if x['id'] == gid)['link'] == 'abcdefghijklmno'


def test_mute_by_owner_and_admin_protection(client):
    a = reg(client, '100001', 'آلفا')
    b = reg(client, '100002', 'بتا')
    r = client.post('/api/sync', headers=a, json={'chats': [{'id': 'tg', 'type': 'group', 'title': 'گ', 'members': ['100001', '100002']}]})
    gid = r.json()['maps']['tg']
    g = next(c for c in state(client, a)['chats'] if c['id'] == gid)
    until = now() + 600000
    g2 = dict(g, mutes={'100002': until})
    r = client.post('/api/sync', headers=a, json={'chats': [g2]})
    assert not bad(r.json())
    st = state(client, b)
    assert any(m.get('notif') == 'group' and 'سکوت شدید' in m['text'] for m in st['messages'])
    r = client.post('/api/sync', headers=b, json={'newMsgs': [{'id': 'tx', 'chatId': gid, 'senderId': '100002', 'text': 'سلام'}]})
    assert 'سکوت' in r.json()['rejected'][0]['reason']
    # کاربر عادی نمی‌تواند مدیر سایت را بن کند یا پیام رسمی بسازد
    r = client.post('/api/admin/ban', headers=b, json={'id': '100001'})
    assert r.status_code == 403
    r = client.post('/api/sync', headers=b, json={'newMsgs': [{'id': 'tf', 'chatId': gid, 'senderId': '400000', 'text': 'رسمی جعلی'}]})
    assert r.json()['rejected'][0]['drop']


def test_admin_phrase_ban_and_devices(client):
    # ورود مدیر → نیاز به جمله
    r = client.post('/api/login', json={'num': '25802580', 'pass': '08522580', 'device': 'pc'})
    assert r.status_code == 200 and r.json()['needPhrase'] is True
    hp = {'authorization': 'Bearer ' + r.json()['token']}
    r = client.get('/api/state', headers=hp)
    assert r.status_code == 401
    r = client.post('/api/verify-phrase', headers=hp, json={'phrase': 'غلط'})
    assert r.status_code == 403
    r = client.post('/api/verify-phrase', headers=hp, json={'phrase': 'دنیا دیگر جای زندگی نیست؛'})
    assert r.status_code == 200
    st = state(client, hp)
    assert st['site']['hasPhrase'] is True and 'adminPhraseHash' not in st['site']
    u = reg(client, '100001', 'قربانی')
    # بن
    r = client.post('/api/admin/ban', headers=hp, json={'id': '100001', 'until': 4102444800000})
    assert r.status_code == 200, r.text
    assert client.get('/api/state', headers=u).status_code == 401  # نشست‌ها پایان یافت
    assert client.post('/api/login', json={'num': '100001', 'pass': '1234'}).status_code == 403  # پیام بن
    r = client.post('/api/admin/ban', headers=hp, json={'id': '100001', 'until': None})
    assert r.status_code == 200
    r = client.post('/api/login', json={'num': '100001', 'pass': '1234', 'device': 'pytest'})
    assert r.status_code == 200
    u = {'authorization': 'Bearer ' + r.json()['token']}
    assert client.get('/api/state', headers=u).status_code == 200
    # جملهٔ امنیتی عوض می‌شود
    r = client.post('/api/admin/phrase', headers=hp, json={'phrase': 'جملهٔ تازه'})
    assert r.status_code == 200
    r = client.post('/api/login', json={'num': '25802580', 'pass': '08522580', 'device': 'pc2'})
    hp2 = {'authorization': 'Bearer ' + r.json()['token']}
    assert client.post('/api/verify-phrase', headers=hp2, json={'phrase': 'دنیا دیگر جای زندگی نیست؛'}).status_code == 403
    assert client.post('/api/verify-phrase', headers=hp2, json={'phrase': 'جملهٔ تازه'}).status_code == 200
    # دستگاه‌ها
    st = state(client, u)
    devs = st['devices']['100001']
    assert len(devs) == 1 and devs[0]['current'] and devs[0]['name'] == 'pytest'
    r = client.post('/api/devices/kill-all', headers=u)
    assert r.status_code == 403  # قانون 24 ساعت


def test_slots_emblems_and_attack_flow(client):
    a = reg(client, '100001', 'آلفا')
    # سقف ساخت: 2 گروه
    for i in range(2):
        r = client.post('/api/sync', headers=a, json={'chats': [{'id': f'tg{i}', 'type': 'group', 'title': f'گ{i}', 'members': ['100001']}]})
        assert not bad(r.json())
    r = client.post('/api/sync', headers=a, json={'chats': [{'id': 'tg9', 'type': 'group', 'title': 'گ3', 'members': ['100001']}]})
    assert 'سقف' in r.json()['rejected'][0]['reason']
    # واریز مدیر و خرید ظرفیت و نماد
    r = client.post('/api/login', json={'num': '25802580', 'pass': '08522580', 'device': 'pc'})
    hp = {'authorization': 'Bearer ' + r.json()['token']}
    client.post('/api/verify-phrase', headers=hp, json={'phrase': 'دنیا دیگر جای زندگی نیست؛'})
    assert client.post('/api/admin/deposit', headers=hp, json={'id': '100001', 'amount': 250000}).status_code == 200
    r = client.post('/api/buy', headers=a, json={'kind': 'slot', 'target': 'group'})
    assert r.status_code == 200 and r.json()['user']['slots']['groups'] == 3
    r = client.post('/api/buy', headers=a, json={'kind': 'emblem', 'target': 'ring'})
    assert r.status_code == 200 and 'ring' in r.json()['user']['emblems']
    u = r.json()['user']
    assert u['wallet']['balance'] == 250000 - 5000 - 200000
    r = client.post('/api/buy', headers=a, json={'kind': 'emblem', 'target': 'crown'})
    assert r.status_code == 200
    # حمله: هزینه و مهلت
    gid = r'x'
    st = state(client, a)
    gid = next(c['id'] for c in st['chats'] if c['title'] == 'گ0')
    r = client.post('/api/attack', headers=a, json={'chatId': gid, 'type': 'ground'})
    assert r.status_code == 200, r.text
    atk = r.json()['attacks'][-1]
    assert atk['status'] == 'running'
    # جلوگیری توسط مالک
    r = client.post('/api/attack-stop', headers=a, json={'id': atk['id']})
    assert r.status_code == 200
    st = state(client, a)
    assert st['attacks'][-1]['status'] == 'failed'
    me = next(x for x in st['users'] if x['id'] == '100001')
    assert me['attackBanUntil'] > now() and me['shameUntil'] > now()
    # سپر
    assert client.post('/api/shield', headers=a, json={'chatId': gid, 'on': True}).status_code == 200
    r = client.post('/api/attack', headers=a, json={'chatId': gid, 'type': 'ground'})
    assert r.status_code == 403 and 'سپر' in r.json()['error']


def test_message_history_window_and_reports(client):
    a = reg(client, '100001', 'آلفا')
    r = client.post('/api/sync', headers=a, json={'chats': [{'id': 'tg', 'type': 'group', 'title': 'گ', 'members': ['100001']}]})
    gid = r.json()['maps']['tg']
    msgs = [{'id': f't{i}', 'chatId': gid, 'senderId': '100001', 'text': f'پیام شماره {i} تست'} for i in range(70)]
    r = client.post('/api/sync', headers=a, json={'newMsgs': msgs})
    assert not bad(r.json())
    st = state(client, a)
    loaded = [m for m in st['messages'] if m['chatId'] == gid]
    assert len(loaded) == 50 and st['counts'][gid] == 71 and gid in st['more']  # 70 پیام + 1 پیام سیستمی
    oldest = min(loaded, key=lambda m: m['id'])['id']
    r = client.get(f'/api/chats/{gid}/history?before={oldest}', headers=a)
    assert r.status_code == 200 and len(r.json()['messages']) == 21 and r.json()['more'] is False
    # گزارش به مدیر می‌رسد
    b = reg(client, '100002', 'بتا')
    client.post('/api/sync', headers=a, json={'chats': [dict(next(c for c in state(client, a)['chats'] if c['id'] == gid), members=['100001', '100002'])]})
    r = client.post('/api/sync', headers=b, json={'reports': [{'id': 'r1', 'type': 'message', 'reporterId': '100002', 'msgId': loaded[-1]['id'], 'reason': 'هرزنامه', 'desc': ''}]})
    assert not bad(r.json()), r.text
    r = client.post('/api/login', json={'num': '25802580', 'pass': '08522580', 'device': 'pc'})
    hp = {'authorization': 'Bearer ' + r.json()['token']}
    client.post('/api/verify-phrase', headers=hp, json={'phrase': 'دنیا دیگر جای زندگی نیست؛'})
    st = state(client, hp)
    assert any(r_['id'] == 'r1' for r_ in st['reports'])
    assert any('گزارش جدید' in m['text'] for m in st['messages'])
    assert client.post('/api/admin/report', headers=hp, json={'id': 'r1', 'action': 'resolve'}).status_code == 200
    st = state(client, b)
    assert any(m.get('notif') == 'report' for m in st['messages'])
    assert all(r_['reporterId'] == '100002' for r_ in st['reports'])  # کاربر عادی فقط گزارش‌های خودش
