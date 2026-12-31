'use strict';
/* ================= نسخهٔ آنلاین — لایهٔ همگام‌سازی با سرور ================= */
/* وقتی window.JC_SYNC فعال باشد، همهٔ داده‌ها با سرور همگام می‌شوند؛ منطق برنامه بدون تغییر کار می‌کند. */
const SYNC = {
  debug: !!window.JC_DEBUG,
  on: !!window.JC_SYNC,
  server: window.JC_SERVER || '',
  tokens: JSON.parse(localStorage.getItem('jc_tokens') || '{}'),
  curNum: null,
  version: 0,
  mirror: null,
  queue: 0,
  pumping: false,
  timer: null,
  pollTimer: null,
  online: true,
};
function syncSave() { try { localStorage.setItem('jc_tokens', j(SYNC.tokens)); } catch (e) { } }
function syncToken(num) { const t = SYNC.tokens[num]; return t ? t.token : null; }
function syncSetToken(num, tok) { SYNC.tokens[num] = { token: tok }; SYNC.curNum = num; syncSave(); try { localStorage.setItem('jc_cur_num', num); } catch (e) { } }
function syncHeaders() { return { 'content-type': 'application/json', authorization: 'Bearer ' + (syncToken(SYNC.curNum) || '') }; }
async function api(path, body) {
  const r = await fetch(SYNC.server + path, { method: body === undefined ? 'GET' : 'POST', headers: syncHeaders(), body: body === undefined ? undefined : j(body) });
  let d = {}; try { d = await r.json(); } catch (e) { }
  if (!r.ok) throw Object.assign(new Error(d.error || 'خطای ارتباط با سرور'), { status: r.status, data: d });
  return d;
}

/* ---------- ساخت پایگاه دادهٔ محلی از حالت سرور ---------- */
function applyServerState(st) {
  if (SYNC.debug) console.log('APPLYSTATE', (new Error().stack || '').split('\n')[2] || '?');
  DB = { users: st.users || [], chats: st.chats || [], messages: st.messages || [], reports: st.reports || [], attacks: st.attacks || [], site: st.site || {}, devices: st.devices || {}, folders: st.folders || {}, uc: st.uc || {}, typing: {}, sessions: [], seq: st.seq || 1, v: 3 };
  DB.sessions = Object.keys(SYNC.tokens).map(id => ({ id, exp: now() + 30 * DAY }));
  DB.users.forEach(u => { if (!u.isAI && !u.privacy) shapeUser(u); });
  SYNC.version = st.version || 0;
  SYNC.mirror = takeSnapshot();
  try { localStorage.setItem(DB_KEY, j(DB)); } catch (e) { }
}
function takeSnapshot() {
  const s = { users: {}, chats: {}, msgs: {}, attacks: j(DB.attacks || []), folders: j(DB.folders && DB.folders[CUR] || []), uc: j(DB.uc && DB.uc[CUR] || {}), site: j(DB.site || {}), reports: j(DB.reports || []) };
  DB.users.forEach(u => { s.users[u.id] = j(u); });
  DB.chats.forEach(c => { s.chats[c.id] = j(c); });
  DB.messages.forEach(m => { s.msgs[m.id] = j(m); });
  return s;
}

/* ---------- تفاوت محلی → سرور ---------- */
function diffPayload() {
  const m = SYNC.mirror; if (!m) return null;
  const out = {};
  const users = [], chats = [], newMsgs = [], chgMsgs = [], delMsgs = [], delChats = [];
  DB.users.forEach(u => { if (m.users[u.id] !== j(u)) users.push(stripUserSync(u)); });
  DB.chats.forEach(c => { if (m.chats[c.id] !== j(c)) chats.push(c); });
  const chatIds = new Set(DB.chats.map(c => c.id));
  Object.keys(m.chats).forEach(id => { if (!chatIds.has(id)) delChats.push(id); });
  const msgIds = new Set(DB.messages.map(x => x.id));
  DB.messages.forEach(msg => { if (!(msg.id in m.msgs)) newMsgs.push(msg); else if (m.msgs[msg.id] !== j(msg)) chgMsgs.push(msg); });
  Object.keys(m.msgs).forEach(id => { if (!msgIds.has(id)) delMsgs.push(id); });
  if (users.length) out.users = users;
  if (chats.length) out.chats = chats;
  if (newMsgs.length) out.newMsgs = newMsgs;
  if (chgMsgs.length) out.chgMsgs = chgMsgs;
  if (delMsgs.length) out.delMsgs = delMsgs;
  if (delChats.length) out.delChats = delChats;
  if (m.folders !== j(DB.folders && DB.folders[CUR] || [])) out.folders = { [CUR]: DB.folders[CUR] || [] };
  if (m.uc !== j(DB.uc && DB.uc[CUR] || {})) out.uc = { [CUR]: DB.uc[CUR] || {} };
  if (m.reports !== j(DB.reports || [])) out.reports = DB.reports;
  if (m.site !== j(DB.site || {})) out.site = DB.site;
  return Object.keys(out).length ? out : null;
}
function stripUserSync(u) { const o = { ...u }; delete o.pass; delete o.auth; return o; }
function applyMaps(maps) {
  if (!maps) return;
  const ids = Object.keys(maps); if (!ids.length) return;
  const chatIds = new Set(ids.filter(k => maps[k] && String(maps[k]).charAt(0) === 'c'));
  DB.messages.forEach(m => { if (maps[m.id]) m.id = maps[m.id]; if (m.chatId && chatIds.has(m.chatId)) m.chatId = maps[m.chatId]; if (m.replyTo && maps[m.replyTo]) m.replyTo = maps[m.replyTo]; if (m.commentTo && maps[m.commentTo]) m.commentTo = maps[m.commentTo]; });
  DB.chats.forEach(c => { if (c.id && chatIds.has(c.id)) c.id = maps[c.id]; if (c.pinned && maps[c.pinned]) c.pinned = maps[c.pinned]; });
  Object.keys(DB.uc).forEach(uid => { const st = DB.uc[uid] || {}; Object.keys(st).forEach(cid => { if (maps[cid]) { st[maps[cid]] = st[cid]; delete st[cid]; } }); });
  (DB.folders[CUR] || []).forEach(f => { f.chats = (f.chats || []).map(c => maps[c] || c); });
  nav.stack.forEach(it => { if (it.id && maps[it.id]) it.id = maps[it.id]; });
  if (typeof replyTo !== 'undefined' && replyTo && maps[replyTo]) replyTo = maps[replyTo];
  Object.keys(drafts || {}).forEach(cid => { if (maps[cid]) { drafts[maps[cid]] = drafts[cid]; delete drafts[cid]; } });
  const page = $('.chat-page');
  if (page && page.dataset.chat && maps[page.dataset.chat]) {
    const oldId = page.dataset.chat;
    page.dataset.chat = maps[oldId];
    page.querySelectorAll('[data-id="' + oldId + '"]').forEach(el => { el.dataset.id = maps[oldId]; });
    if (nav.top() && nav.top().page === 'chat' && nav.top().id === oldId) nav.top().id = maps[oldId];
  }
}
function applyApply(apply) {
  if (!apply) return;
  (apply.messages || []).forEach(m => { const i = DB.messages.findIndex(x => x.id === m.id); if (i >= 0) DB.messages[i] = m; else DB.messages.push(m); });
  (apply.chats || []).forEach(c => { const i = DB.chats.findIndex(x => x.id === c.id); if (i >= 0) DB.chats[i] = c; else DB.chats.push(c); });
  (apply.users || []).forEach(u => { const i = DB.users.findIndex(x => x.id === u.id); if (i >= 0) DB.users[i] = u; else DB.users.push(u); });
  if (apply.wallet && CUR) { const me = userById(CUR); if (me) me.wallet = apply.wallet; }
}

function markSynced(pl, maps) {
  const m = SYNC.mirror; if (!m) return;
  const id2 = id => maps[id] || id;
  (pl.users || []).forEach(u => { const cur = DB.users.find(x => x.id === u.id); if (cur) m.users[u.id] = j(cur); else delete m.users[u.id]; });
  (pl.chats || []).forEach(c => { const cur = DB.chats.find(x => x.id === id2(c.id)); if (cur) m.chats[id2(c.id)] = j(cur); else delete m.chats[id2(c.id)]; });
  (pl.newMsgs || []).concat(pl.chgMsgs || []).forEach(m2 => { const cur = DB.messages.find(x => x.id === id2(m2.id)); if (cur) m.msgs[id2(m2.id)] = j(cur); else delete m.msgs[id2(m2.id)]; });
  (pl.delMsgs || []).forEach(id => { delete m.msgs[id2(id)]; });
  (pl.delChats || []).forEach(id => { delete m.chats[id2(id)]; });
  if (pl.folders) m.folders = j(DB.folders && DB.folders[CUR] || []);
  if (pl.uc) m.uc = j(DB.uc && DB.uc[CUR] || {});
  if (pl.site) m.site = j(DB.site || {});
  if (pl.reports) m.reports = j(DB.reports || []);
}

/* ---------- چرخهٔ همگام‌سازی ---------- */
let syncTimer = null;
function scheduleSync() { if (!SYNC.on) return; clearTimeout(syncTimer); syncTimer = setTimeout(runSync, 400); }
async function runSync() {
  if (!SYNC.on || SYNC.pumping || !CUR || !SYNC.mirror) { if (SYNC.debug) console.log('RUNSYNC SKIP', SYNC.on, SYNC.pumping, !!CUR, !!SYNC.mirror); return; }
  if (SYNC.debug) console.log('RUNSYNC GO');
  SYNC.pumping = true;
  try {
    const payload = diffPayload();
    if (payload) {
      if (SYNC.debug) console.log('SYNCPOST', j(payload).slice(0, 150));
      const d = await api('/api/sync', payload);
      applyMaps(d.maps); applyApply(d.apply);
      SYNC.version = d.version; markSynced(payload, d.maps || {});
      persistDB(); syncRefresh();
    }
    SYNC.online = true; if (SYNC.netToast) { SYNC.netToast = false; toast('اتصال برقرار شد ✓'); }
  } catch (e) {
    if (e.status === 403) { toast(e.message || 'اجازهٔ این کار را ندارید'); await reloadAll(); }
    else if (e.status === 401) { forceSyncLogout('نشست شما پایان یافت؛ دوباره وارد شوید'); }
    else { SYNC.online = false; if (!SYNC.netToast) { SYNC.netToast = true; toast('ارتباط با سرور برقرار نشد؛ پیام‌ها بعد از وصل‌شدن ارسال می‌شوند'); } }
  } finally { SYNC.pumping = false; }
}
async function reloadAll() {
  if (SYNC.debug) console.log('RELOADALL from', (new Error().stack || '').split('\n')[2] || '?');
  const d = await api('/api/state?since=0');
  const keep = CUR;
  applyServerState(d);
  CUR = keep || d.me;
  persistDB();
  if (nav.stack.length) nav.render(); else renderChatList();
  renderDrawer();
}
async function pollDelta() {
  if (!SYNC.on || !CUR || SYNC.pumping) { if (SYNC.debug) console.log('POLL SKIP', SYNC.on, !!CUR, SYNC.pumping); return; }
  if (SYNC.debug) console.log('POLL GO v=' + SYNC.version);
  try {
    const d = await api('/api/state?since=' + SYNC.version);
    if (d.version <= SYNC.version) return;
    let changed = false;
    (d.users || []).forEach(u => { const i = DB.users.findIndex(x => x.id === u.id); if (i >= 0) { if (j(DB.users[i]) !== j(u)) { DB.users[i] = u; if (SYNC.mirror) SYNC.mirror.users[u.id] = j(u); changed = true; } } else { DB.users.push(u); if (SYNC.mirror) SYNC.mirror.users[u.id] = j(u); changed = true; } });
    (d.chats || []).forEach(c => { const i = DB.chats.findIndex(x => x.id === c.id); if (i >= 0) { if (j(DB.chats[i]) !== j(c)) { DB.chats[i] = c; if (SYNC.mirror) SYNC.mirror.chats[c.id] = j(c); changed = true; } } else { DB.chats.push(c); if (SYNC.mirror) SYNC.mirror.chats[c.id] = j(c); changed = true; } });
    let newForOpenChat = false;
    (d.messages || []).forEach(m => { const i = DB.messages.findIndex(x => x.id === m.id); if (i >= 0) { if (j(DB.messages[i]) !== j(m)) { DB.messages[i] = m; if (SYNC.mirror) SYNC.mirror.msgs[m.id] = j(m); changed = true; } } else { DB.messages.push(m); if (SYNC.mirror) SYNC.mirror.msgs[m.id] = j(m); changed = true; if (nav.top() && nav.top().page === 'chat' && nav.top().id === m.chatId) newForOpenChat = true; } });
    ((d.del || {}).messages || []).forEach(id => { if (DB.messages.some(x => x.id === id)) { DB.messages = DB.messages.filter(x => x.id !== id); if (SYNC.mirror) delete SYNC.mirror.msgs[id]; changed = true; newForOpenChat = true; } });
    ((d.del || {}).chats || []).forEach(id => { if (DB.chats.some(x => x.id === id)) { DB.chats = DB.chats.filter(x => x.id !== id); if (SYNC.mirror) delete SYNC.mirror.chats[id]; changed = true; } });
    ((d.del || {}).users || []).forEach(id => { if (DB.users.some(x => x.id === id)) { DB.users = DB.users.filter(x => x.id !== id); changed = true; } });
    if (d.site) { DB.site = d.site; if (SYNC.mirror) SYNC.mirror.site = j(DB.site); changed = true; }
    if (d.attacks) { DB.attacks = d.attacks; if (SYNC.mirror) SYNC.mirror.attacks = j(DB.attacks); changed = true; }
    if (d.reports) { DB.reports = d.reports; if (SYNC.mirror) SYNC.mirror.reports = j(DB.reports); changed = true; }
    if (d.folders) { DB.folders = { ...DB.folders, ...d.folders }; if (SYNC.mirror) SYNC.mirror.folders = j(DB.folders && DB.folders[CUR] || []); changed = true; }
    if (d.uc) { DB.uc = { ...DB.uc, ...d.uc }; if (SYNC.mirror) SYNC.mirror.uc = j(DB.uc && DB.uc[CUR] || {}); changed = true; }
    SYNC.version = d.version;
    if (changed) {
      persistDB(); syncRefresh(newForOpenChat);
    }
  } catch (e) {
    if (e.status === 401) forceSyncLogout('نشست شما پایان یافت؛ دوباره وارد شوید');
  }
}
function persistDB() { try { localStorage.setItem(DB_KEY, j(DB)); } catch (e) { } }
function syncRefresh(openChatChanged) {
  renderChatList();
  renderDrawer();
  const top = nav.top();
  if (openChatChanged && top && top.page === 'chat') { renderOpenChat(); renderAttackBar(); }
  else if (openChatChanged) renderChatList();
  const me = userById(CUR);
  if (me && me.wallet) renderDrawerWallet();
}
function startSyncPolling() {
  if (SYNC.pollTimer) clearInterval(SYNC.pollTimer);
  SYNC.pollTimer = setInterval(() => { if (!document.hidden) pollDelta(); }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollDelta(); });
  window.addEventListener('online', pollDelta);
}
function forceSyncLogout(msg) {
  if (SYNC.curNum) { delete SYNC.tokens[SYNC.curNum]; syncSave(); }
  try { localStorage.removeItem('jc_cur_num'); } catch (e) { }
  CUR = null; nav.stack = []; authMode = 'login';
  sessionStorage.removeItem(CUR_KEY); localStorage.removeItem(LAST_KEY);
  renderAuth();
  if (msg) toast(msg);
}

/* ---------- ورود و ثبت‌نام آنلاین ---------- */
async function syncRegister({ num, pass, name, bio, avatar }) {
  const d = await api('/api/register', { num, pass, name, bio, avatar, device: (typeof deviceName === 'function' ? deviceName() : 'دستگاه') });
  syncSetToken(num, d.token);
  await reloadAll();
  CUR = d.user.id;
  DB.sessions = Object.keys(SYNC.tokens).map(id => ({ id, exp: now() + 30 * DAY }));
  await startApp();
  startSyncPolling();
  return d;
}
async function syncLogin(num, pass) {
  const d = await api('/api/login', { num, pass, device: (typeof deviceName === 'function' ? deviceName() : 'دستگاه') });
  syncSetToken(num, d.token);
  return d;
}
async function syncAfterAuth() {
  await reloadAll();
  CUR = SYNC.curNum;
  DB.sessions = Object.keys(SYNC.tokens).map(id => ({ id, exp: now() + 30 * DAY }));
  await startApp();
  startSyncPolling();
}
async function syncVerifyPhrase(phrase) {
  await api('/api/verify-phrase', { phrase });
}
async function syncSwitchAccount(id) {
  if (!syncToken(id)) { toast('برای این حساب دوباره وارد شوید'); return false; }
  SYNC.curNum = id; try { localStorage.setItem('jc_cur_num', id); } catch (e) { }
  await reloadAll();
  CUR = id;
  await startApp();
  startSyncPolling();
  return true;
}
async function syncLogout() {
  try { await api('/api/logout', {}); } catch (e) { }
  if (SYNC.curNum) { delete SYNC.tokens[SYNC.curNum]; syncSave(); }
  try { localStorage.removeItem('jc_cur_num'); } catch (e) { }
}

/* ---------- عمل‌های اختصاصی ---------- */
async function syncTyped(path, body) {
  const d = await api(path, body);
  if (d.user) { const i = DB.users.findIndex(x => x.id === d.user.id); if (i >= 0) DB.users[i] = d.user; }
  if (d.chat) { const i = DB.chats.findIndex(x => x.id === d.chat.id); if (i >= 0) DB.chats[i] = d.chat; else DB.chats.push(d.chat); }
  if (d.attacks) DB.attacks = d.attacks;
  if (d.version) { SYNC.version = d.version; SYNC.mirror = takeSnapshot(); persistDB(); }
  return d;
}

/* ---------- جایگزین‌ها ---------- */
function mutate(fn) { const r = mutateImpl(fn); if (SYNC.on && CUR) { if (SYNC.debug) console.log('MUTATE scheduled'); scheduleSync(); } return r; }
function addMsg(db, chatId, senderId, text, extra = {}) {
  const id = window.JC_SYNC ? 't' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6) : 'm' + (++db.seq);
  const m = Object.assign({ id, chatId, senderId, text, date: now() }, extra);
  if (window.JC_SYNC && !m.cid) m.cid = id;
  db.messages.push(m);
  return m;
}
function settleAttacks() { if (window.JC_SYNC) return false; return settleAttacksImpl(); }
async function syncBoot() {
  if (!SYNC.on || !SYNC.server) return false;
  let num = null;
  try { num = localStorage.getItem('jc_cur_num'); } catch (e) { }
  if (num && syncToken(num)) {
    SYNC.curNum = num;
    try {
      await reloadAll();
      CUR = num;
      await startApp();
      startSyncPolling();
      return true;
    } catch (e) {
      if (e.status === 401) { delete SYNC.tokens[num]; syncSave(); } else { toast('سرور در دسترس نیست؛ دوباره تلاش کنید'); }
    }
  }
  renderAuth();
  return true;
}

