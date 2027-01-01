'use strict';
/* ================= نسخهٔ ۴ — لایهٔ دادهٔ حالت آنلاین =================
   در حالت آنلاین: حافظهٔ مرورگر دیگر انبار داده نیست (سرور منبع حقیقت است)؛
   تغییرات محلی خوش‌بینانه اعمال و با sync فرستاده می‌شوند؛ ردشدنِ هر آیتم جداگانه برمی‌گردد؛
   پیام‌ها پنجره‌ای‌اند (آخرین 50 پیام) و پیام‌های قدیمی‌تر با اسکرول به بالا بارگذاری می‌شوند. */

const V4 = { online: () => !!(window.JC_SYNC && SYNC.on), loadingOlder: {}, fastUntil: 0, lastReason: '' };

/* ---------- ابزار ---------- */
function memberCountOf(c) { return c ? (c.memberCount != null ? c.memberCount : (c.members || []).length) : 0; }
function viewCountOf(m) { return m.viewCount != null ? m.viewCount : (m.views || []).length; }
function commentCountOf(m, c) { if (m.cc != null) return m.cc; return chatMsgs(c.id).filter(x => x.commentTo === m.id).length; }
function oldestLoadedId(chatId) {
  let best = null;
  for (const m of DB.messages) if (m.chatId === chatId && !m._local && (!best || m.id < best)) best = m.id;
  return best;
}
function hasOlder(chatId) { return !!(DB.more && DB.more[chatId]); }
function syncMarkMsg(m) { if (SYNC.mirror && m && !m._local) SYNC.mirror.msgs[m.id] = j(m); }
function isDirty(kind, id) {
  const m = SYNC.mirror; if (!m) return false;
  if (kind === 'msg') { const x = msgById(id); return !!x && m.msgs[id] !== j(x); }
  if (kind === 'chat') { const x = chatById(id); return !!x && m.chats[id] !== j(x); }
  if (kind === 'user') { const x = userById(id); return !!x && m.users[id] !== j(x); }
  return false;
}

/* ---------- جایگزین mutateImpl: بدون خواندن/نوشتن localStorage ---------- */
const __mutateImplLocal = mutateImpl;
mutateImpl = function (fn) {
  if (!V4.online()) return __mutateImplLocal(fn);
  return fn(DB);
};
function persistDB() { if (!V4.online()) { try { localStorage.setItem(DB_KEY, j(DB)); } catch (e) { } } }
function writeDB() { if (!V4.online()) { try { localStorage.setItem(DB_KEY, j(DB)); return true; } catch (e) { return false; } } return true; }
function readDB() { if (V4.online()) return DB; try { const raw = localStorage.getItem(DB_KEY); if (!raw) return null; const d = JSON.parse(raw); return d && (d.v === 1 || d.v === 2 || d.v === 3) ? d : null; } catch (e) { return null; } }

/* ---------- ساخت پایگاه محلی از حالت سرور ---------- */
function applyServerState(st) {
  DB = { users: st.users || [], chats: st.chats || [], messages: (st.messages || []).filter(m => !m._local), reports: st.reports || [], attacks: st.attacks || [], site: st.site || {}, devices: st.devices || {}, folders: st.folders || {}, uc: st.uc || {}, typing: DB && DB.typing || {}, sessions: [], seq: st.seq || 1, v: 3,
    unread: st.unread || {}, counts: st.counts || {}, more: {} };
  (st.more || []).forEach(id => { DB.more[id] = true; });
  if (window.JC_DEBUG) console.log('APPLYSTATE v=' + st.version + ' msgs=' + DB.messages.length);
  DB.sessions = Object.keys(SYNC.tokens).map(id => ({ id, exp: now() + 30 * DAY }));
  DB.users.forEach(u => { if (!u.isAI && !u.privacy && u.id === CUR) shapeUser(u); });
  SYNC.version = st.version || 0;
  SYNC.epoch = st.epoch || SYNC.epoch || '';
  SYNC.mirror = takeSnapshot();
  knownMsgIds = new Set(DB.messages.map(m => m.id));
}
function takeSnapshot() {
  const s = { users: {}, chats: {}, msgs: {}, attacks: j(DB.attacks || []), folders: j(DB.folders && DB.folders[CUR] || []), uc: j(DB.uc && DB.uc[CUR] || {}), site: j(DB.site || {}), reports: j(DB.reports || []) };
  DB.users.forEach(u => { s.users[u.id] = j(u); });
  DB.chats.forEach(c => { s.chats[c.id] = j(c); });
  DB.messages.forEach(m => { if (!m._local) s.msgs[m.id] = j(m); });
  return s;
}
function diffPayload() {
  const m = SYNC.mirror; if (!m) return null;
  const out = {};
  const users = [], chats = [], newMsgs = [], chgMsgs = [], delMsgs = [], delChats = [];
  DB.users.forEach(u => { if (u.id !== CUR) return; if (m.users[u.id] !== j(u)) users.push(stripUserSync(u)); });
  DB.chats.forEach(c => { if (m.chats[c.id] !== j(c)) chats.push(c); });
  const chatIds = new Set(DB.chats.map(c => c.id));
  Object.keys(m.chats).forEach(id => { if (!chatIds.has(id)) delChats.push(id); });
  const msgIds = new Set(DB.messages.filter(x => !x._local).map(x => x.id));
  DB.messages.forEach(msg => { if (msg._local) return; if (!(msg.id in m.msgs)) newMsgs.push(msg); else if (m.msgs[msg.id] !== j(msg)) chgMsgs.push(msg); });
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

/* ---------- اعمال پاسخ سرور ---------- */
function applyApply(apply) {
  if (!apply) return;
  (apply.messages || []).forEach(m => { if (m._local) return; const i = DB.messages.findIndex(x => x.id === m.id); if (i >= 0) DB.messages[i] = m; else DB.messages.push(m); if (SYNC.mirror) SYNC.mirror.msgs[m.id] = j(m); });
  (apply.chats || []).forEach(c => { const i = DB.chats.findIndex(x => x.id === c.id); if (i >= 0) DB.chats[i] = c; else DB.chats.push(c); if (SYNC.mirror) SYNC.mirror.chats[c.id] = j(c); });
  (apply.users || []).forEach(u => {
    const i = DB.users.findIndex(x => x.id === u.id);
    const sent = SYNC.inflight && SYNC.inflight['user:' + u.id];
    // اگر خودِ کاربر حین ارسالِ در جریان تغییر کرده باشد، نسخهٔ محلی تازه‌تر است: نسخهٔ سرور فقط در آینه می‌نشیند تا تغییر محلی دوباره ارسال شود
    if (u.id === CUR && i >= 0 && sent !== undefined && sent !== null && sent !== j(DB.users[i])) { if (SYNC.mirror) SYNC.mirror.users[u.id] = j(u); return; }
    if (i >= 0) DB.users[i] = u; else DB.users.push(u); if (SYNC.mirror) SYNC.mirror.users[u.id] = j(u);
  });
  if (apply.wallet && CUR) { const me = userById(CUR); if (me) me.wallet = apply.wallet; }
}
function handleRejected(list) {
  if (!list || !list.length) return false;
  let changed = false, reason = '';
  (list || []).forEach(r => {
    if (r.reason && !reason) reason = r.reason;
    if (r.drop) {
      if (r.kind === 'msg') { if (DB.messages.some(x => x.id === r.id)) { DB.messages = DB.messages.filter(x => x.id !== r.id); changed = true; } if (SYNC.mirror) delete SYNC.mirror.msgs[r.id]; }
      else if (r.kind === 'chat') { if (DB.messages.some(x => x.chatId === r.id)) { DB.messages = DB.messages.filter(x => x.chatId !== r.id); changed = true; } if (DB.chats.some(x => x.id === r.id)) { DB.chats = DB.chats.filter(x => x.id !== r.id); changed = true; } if (SYNC.mirror) delete SYNC.mirror.chats[r.id]; }
      else if (r.kind === 'user') { const u = userById(r.id); if (u && r.id !== CUR) { DB.users = DB.users.filter(x => x.id !== r.id); changed = true; } }
      else if (r.kind === 'report') { if (DB.reports.some(x => x.id === r.id)) { DB.reports = DB.reports.filter(x => x.id !== r.id); changed = true; } }
    }
    const e = r.entity;
    if (e) {
      if (r.kind === 'user') { const i = DB.users.findIndex(x => x.id === e.id); if (i >= 0) DB.users[i] = e; else DB.users.push(e); if (SYNC.mirror) SYNC.mirror.users[e.id] = j(e); changed = true; }
      if (r.kind === 'chat') { const i = DB.chats.findIndex(x => x.id === e.id); if (i >= 0) DB.chats[i] = e; else DB.chats.push(e); if (SYNC.mirror) SYNC.mirror.chats[e.id] = j(e); changed = true; }
      if (r.kind === 'msg') { const i = DB.messages.findIndex(x => x.id === e.id); if (i >= 0) DB.messages[i] = e; else DB.messages.push(e); if (SYNC.mirror) SYNC.mirror.msgs[e.id] = j(e); changed = true; }
    }
  });
  if (reason && reason !== V4.lastReason) { V4.lastReason = reason; toast(reason, 3200); setTimeout(() => { if (V4.lastReason === reason) V4.lastReason = ''; }, 3500); }
  return changed;
}
function markSynced(pl, maps, snapshot) {
  // موجودیتی که سرور نسخهٔ نهایی‌اش را داده (apply) از قبل در آینه است؛ برای بقیه:
  // اگر حین ارسال تغییر نکرده → آینه = نسخهٔ فعلی؛ اگر تغییر کرده → کثیف می‌ماند و دوباره ارسال می‌شود
  const m = SYNC.mirror; if (!m) return;
  const id2 = id => maps[id] || id;
  const same = (kind, id) => { const cur = kind === 'user' ? userById(id) : kind === 'chat' ? chatById(id2(id)) : msgById(id2(id)); return !!cur && j(cur) === snapshot[kind + ':' + id2(id)]; };
  // کاربر: فقط اگر حین ارسال تغییر نکرده باشد «همگام‌شده» حساب می‌شود؛ وگرنه تغییر جدید (مثلاً تنظیماتی که وسط ارسال عوض شد) دوباره فرستاده می‌شود
  (pl.users || []).forEach(u => { if (same('user', u.id)) { m.users[u.id] = j(userById(u.id)); } });
  (pl.chats || []).forEach(c => { if (same('chat', c.id)) { m.chats[id2(c.id)] = j(chatById(id2(c.id))); } });
  (pl.newMsgs || []).concat(pl.chgMsgs || []).forEach(m2 => { if (same('msg', m2.id)) m.msgs[id2(m2.id)] = j(msgById(id2(m2.id))); });
  (pl.delMsgs || []).forEach(id => { if (!msgById(id2(id))) delete m.msgs[id2(id)]; });
  (pl.delChats || []).forEach(id => { if (!chatById(id2(id))) delete m.chats[id2(id)]; });
  if (pl.folders) m.folders = j(DB.folders && DB.folders[CUR] || []);
  if (pl.uc) m.uc = j(DB.uc && DB.uc[CUR] || {});
  if (pl.site) m.site = j(DB.site || {});
  if (pl.reports) m.reports = j(DB.reports || []);
}

/* ---------- چرخهٔ همگام‌سازی ---------- */
function scheduleSync() { if (!SYNC.on) return; clearTimeout(syncTimer); syncTimer = setTimeout(runSync, 350); }
async function runSync() {
  if (!SYNC.on || SYNC.pumping || !CUR || !SYNC.mirror) return;
  SYNC.pumping = true;
  try {
    const payload = diffPayload();
    if (payload) {
      const snapshot = {};
      SYNC.inflight = snapshot;
      (payload.users || []).forEach(u => { snapshot['user:' + u.id] = j(u); });
      (payload.chats || []).forEach(c => { snapshot['chat:' + c.id] = j(c); });
      (payload.newMsgs || []).concat(payload.chgMsgs || []).forEach(mm => { snapshot['msg:' + mm.id] = j(mm); });
      const d = await api('/api/sync', payload);
      SYNC.epoch = d.epoch || SYNC.epoch;
      applyMaps(d.maps || {});
      applyApply(d.apply);
      const changed = handleRejected(d.rejected);
      markSynced(payload, d.maps || {}, snapshot);
      if (changed || (d.apply && (d.apply.messages || []).length)) { syncRefresh(true); }
    }
    SYNC.online = true; if (SYNC.netToast) { SYNC.netToast = false; toast('اتصال برقرار شد ✓'); }
  } catch (e) {
    if (e.status === 401) forceSyncLogout('نشست شما پایان یافت؛ دوباره وارد شوید');
    else if (e.status === 403) { toast(e.message || 'اجازهٔ این کار را ندارید'); await reloadAll(); }
    else { SYNC.online = false; if (!SYNC.netToast) { SYNC.netToast = true; toast('ارتباط با سرور برقرار نشد؛ تا وصل‌شدن تلاش می‌شود'); } }
  } finally {
    SYNC.inflight = null;
    SYNC.pumping = false;
    // تغییراتی که حین ارسال انجام شدند دوباره بررسی و ارسال شوند
    if (SYNC.on && CUR && SYNC.mirror && diffPayload()) scheduleSync();
    if (SYNC.on && CUR && SYNC.mirror) pollDelta(); // تغییرات هم‌زمان سرور بلافاصله گرفته شود
  }
}
async function reloadAll() {
  const d = await api('/api/state?since=0');
  const keep = CUR;
  applyServerState(d);
  CUR = keep || d.me;
  if (nav.stack.length) nav.render(); else renderChatList();
  renderDrawer();
}
async function pollDelta() {
  if (!SYNC.on || !CUR || SYNC.pumping) return;
  try {
    const d = await api('/api/state?since=' + SYNC.version + (SYNC.epoch ? '&ep=' + SYNC.epoch : ''));
    if ((d.epoch && d.epoch !== SYNC.epoch) || ('serverTime' in d)) { // پاسخ کامل (نه دلتا)
      const keep = CUR; applyServerState(d); CUR = keep || d.me;
      if (nav.stack.length) nav.render(); else renderChatList();
      renderDrawer();
      return;
    }
    if (d.version <= SYNC.version) return;
    let changed = false;
    const put = (list, arr, kind, key) => list.forEach(x => {
      const i = arr.findIndex(y => y.id === x.id);
      if (i >= 0) {
        if (isDirty(kind, x.id)) return; // تغییر محلیِ در انتظار ارسال؛ رونوشت سرور بعد از sync می‌آید
        if (j(arr[i]) !== j(x)) { arr[i] = x; if (SYNC.mirror) SYNC.mirror[key][x.id] = j(x); changed = true; }
      } else { arr.push(x); if (SYNC.mirror) SYNC.mirror[key][x.id] = j(x); changed = true; }
    });
    put(d.users || [], DB.users, 'user', 'users');
    put(d.chats || [], DB.chats, 'chat', 'chats');
    // پیام‌های قدیمی‌تر از پنجرهٔ بارگذاری‌شده (مثلاً به‌خاطر رسید ✓✓) نادیده گرفته می‌شوند؛ با «پیام‌های قدیمی‌تر» می‌آیند
    const inWindow = m => {
      if (!DB.more[m.chatId]) return true;
      const seq = id => { const n = +String(id).slice(1); return isNaN(n) ? null : n; };
      const s = seq(m.id); if (s === null) return true;
      let min = Infinity;
      DB.messages.forEach(x => { if (x.chatId === m.chatId && !x._local) { const n = seq(x.id); if (n !== null && n < min) min = n; } });
      return !(min !== Infinity && s < min);
    };
    const inMsgs = (d.messages || []).filter(inWindow);
    const fresh = inMsgs.filter(m => !knownMsgIds.has(m.id));
    put(inMsgs, DB.messages, 'msg', 'msgs');
    inMsgs.forEach(m => knownMsgIds.add(m.id));
    const top = nav.top();
    const openTouched = !!(top && top.page === 'chat' && (inMsgs.some(m => m.chatId === top.id) || (d.chats || []).some(c => c.id === top.id) ||
      ((d.users || []).length && chatById(top.id) && chatById(top.id).type === 'private' && (d.users || []).some(u => chatById(top.id).members.includes(u.id)))));
    ((d.del || {}).messages || []).forEach(id => { if (DB.messages.some(x => x.id === id) && !isDirty('msg', id)) { DB.messages = DB.messages.filter(x => x.id !== id); if (SYNC.mirror) delete SYNC.mirror.msgs[id]; changed = true; } });
    ((d.del || {}).chats || []).forEach(id => { if (DB.chats.some(x => x.id === id) && !isDirty('chat', id)) { DB.chats = DB.chats.filter(x => x.id !== id); DB.messages = DB.messages.filter(x => x.chatId !== id); if (SYNC.mirror) { delete SYNC.mirror.chats[id]; } changed = true; } });
    ((d.del || {}).users || []).forEach(id => { if (DB.users.some(x => x.id === id)) { DB.users = DB.users.filter(x => x.id !== id); changed = true; } });
    ((d.del || {}).reports || []).forEach(id => { if (DB.reports.some(x => x.id === id)) { DB.reports = DB.reports.filter(x => x.id !== id); changed = true; } });
    if (d.site) { DB.site = d.site; if (SYNC.mirror) SYNC.mirror.site = j(DB.site); changed = true; }
    if (d.attacks) { DB.attacks = d.attacks; if (SYNC.mirror) SYNC.mirror.attacks = j(DB.attacks); changed = true; }
    if (d.reports) { DB.reports = d.reports; if (SYNC.mirror) SYNC.mirror.reports = j(DB.reports); changed = true; }
    if (d.folders) { DB.folders = { ...DB.folders, ...d.folders }; if (SYNC.mirror) SYNC.mirror.folders = j(DB.folders && DB.folders[CUR] || []); changed = true; }
    if (d.uc) { DB.uc = { ...DB.uc, ...d.uc }; if (SYNC.mirror) SYNC.mirror.uc = j(DB.uc && DB.uc[CUR] || {}); changed = true; }
    if (d.devices) { DB.devices = { ...DB.devices, ...d.devices }; changed = true; }
    if (d.unread) { DB.unread = Object.assign({}, DB.unread || {}, d.unread); changed = true; }
    SYNC.version = d.version;
    if (changed || fresh.length) {
      syncRefresh(openTouched);
      if (fresh.length) afterIncoming([...new Set(fresh.map(m => m.chatId))]);
    }
  } catch (e) {
    if (e.status === 401) forceSyncLogout('نشست شما پایان یافت؛ دوباره وارد شوید');
  }
}
function syncRefresh(openChatChanged) {
  renderChatList();
  renderDrawer();
  const top = nav.top();
  if (openChatChanged && top && top.page === 'chat') { renderOpenChat(); renderAttackBar(); }
  const me = userById(CUR);
  if (me && me.wallet) renderDrawerWallet();
}
let pollTimerV4 = null;
function startSyncPolling() {
  if (SYNC.pollTimer) clearInterval(SYNC.pollTimer);
  if (pollTimerV4) clearTimeout(pollTimerV4);
  const tick = () => {
    if (!document.hidden && CUR && !document.hidden) pollDelta();
    const fast = Date.now() < V4.fastUntil || !!$('.chat-page');
    pollTimerV4 = setTimeout(tick, fast ? 1200 : 3000);
  };
  pollTimerV4 = setTimeout(tick, 800);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollDelta(); });
  window.addEventListener('online', pollDelta);
}
async function syncTyped(path, body) {
  const d = await api(path, body);
  if (d.user) { const i = DB.users.findIndex(x => x.id === d.user.id); if (i >= 0) DB.users[i] = d.user; else DB.users.push(d.user); if (SYNC.mirror) SYNC.mirror.users[d.user.id] = j(d.user); }
  if (d.chat) { const i = DB.chats.findIndex(x => x.id === d.chat.id); if (i >= 0) DB.chats[i] = d.chat; else DB.chats.push(d.chat); if (SYNC.mirror) SYNC.mirror.chats[d.chat.id] = j(d.chat); }
  if (d.attacks) { DB.attacks = d.attacks; if (SYNC.mirror) SYNC.mirror.attacks = j(DB.attacks); }
  if (d.messages) (d.messages || []).forEach(m => { const i = DB.messages.findIndex(x => x.id === m.id); if (i >= 0) DB.messages[i] = m; else DB.messages.push(m); if (SYNC.mirror) SYNC.mirror.msgs[m.id] = j(m); });
  if (d.unread) DB.unread = Object.assign({}, DB.unread || {}, d.unread);
  if (d.epoch) SYNC.epoch = d.epoch;
  // نسخهٔ سرور فقط از طریق دلتا جلو می‌رود؛ وگرنه تغییراتی که هم‌زمان در سرور رخ داده‌اند از دست می‌روند
  if (SYNC.on && CUR) setTimeout(pollDelta, 0);
  return d;
}

/* ---------- خواندن/نخوانده (سمت سرور) ---------- */
function unreadCount(chatId, userId) {
  if (!V4.online()) {
    const st = uc(chatId, userId), since = st.readAt || 0, c = st.clearedAt || 0;
    return chatMsgs(chatId).filter(m => m.date > since && m.date > c && m.senderId !== userId && !m.svc).length;
  }
  return (DB.unread && DB.unread[chatId]) || 0;
}
function markRead(chatId, userId) {
  if (!V4.online()) {
    const r = mutate(db => {
      const chat = db.chats.find(c => c.id === chatId);
      if (!chat || !chat.members.includes(userId)) return false;
      db.uc[userId] = db.uc[userId] || {};
      const st = db.uc[userId][chatId] || (db.uc[userId][chatId] = {});
      const u = db.users.find(x => x.id === userId);
      const receipts = getSettings(u).readReceipts;
      let changed = false;
      const msgs = db.messages.filter(m => m.chatId === chatId);
      const maxDate = msgs.reduce((a, m) => Math.max(a, m.date), 0);
      if (maxDate > (st.readAt || 0)) { st.readAt = maxDate; changed = true; }
      if (receipts) for (const m of msgs) {
        if (m.senderId === userId || m.svc) continue;
        if (chat.type === 'channel') { if (!m.views) m.views = []; if (!m.views.includes(userId)) { m.views.push(userId); changed = true; } }
        else { if (!m.readBy) m.readBy = []; if (!m.readBy.includes(userId)) { m.readBy.push(userId); changed = true; } }
      }
      return changed;
    });
    return r;
  }
  const chat = chatById(chatId); if (!chat || !chat.members.includes(userId)) return false;
  DB.uc[userId] = DB.uc[userId] || {};
  const st = DB.uc[userId][chatId] || (DB.uc[userId][chatId] = {});
  const maxDate = chatMsgs(chatId).reduce((a, m) => Math.max(a, m.date), 0);
  let changed = false;
  if (maxDate > (st.readAt || 0)) { st.readAt = maxDate; changed = true; }
  if (getSettings(userById(userId)).readReceipts) chatMsgs(chatId).forEach(m => { if (m.senderId === userId || m.svc || m._local) return; if (chat.type === 'channel') { m.views = m.views || []; if (!m.views.includes(userId)) { m.views.push(userId); syncMarkMsg(m); } } else { m.readBy = m.readBy || []; if (!m.readBy.includes(userId)) { m.readBy.push(userId); syncMarkMsg(m); } } });
  if (DB.unread) DB.unread[chatId] = 0;
  if (changed) { mutate(() => true); renderChatList(); }
  return changed;
}

/* ---------- بارگذاری پیام‌های قدیمی‌تر ---------- */
async function loadOlder(chatId) {
  if (!V4.online() || V4.loadingOlder[chatId] || !hasOlder(chatId)) return false;
  V4.loadingOlder[chatId] = true;
  const el = $('#msgs'), page = $('.chat-page');
  const prevH = el ? el.scrollHeight : 0, prevTop = el ? el.scrollTop : 0;
  try {
    const oldest = oldestLoadedId(chatId);
    const d = await api('/api/chats/' + encodeURIComponent(chatId) + '/history?before=' + encodeURIComponent(oldest || ''));
    const got = d.messages || [];
    if (got.length) {
      got.forEach(m => { if (!msgById(m.id) && !m._local) { DB.messages.push(m); if (SYNC.mirror) SYNC.mirror.msgs[m.id] = j(m); knownMsgIds.add(m.id); } });
      DB.messages.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    }
    if (!d.more) DB.more[chatId] = false;
    if (page && page.dataset.chat === chatId) {
      renderMsgs();
      const el2 = $('#msgs');
      if (el2) el2.scrollTop = prevTop + (el2.scrollHeight - prevH);
    }
    return got.length > 0;
  } catch (e) { return false; }
  finally { V4.loadingOlder[chatId] = false; }
}

/* ---------- قواعد حریم خصوصی با پرچم‌های سرور ---------- */
function privacyAllows(target, key, actorId) {
  if (!target || target.isAI || isOfficial(target)) return true;
  if (isAdminUser(userById(actorId))) return true;
  if (actorId === target.id) return true;
  if (V4.online() && target.allow) return !!target.allow[key];
  if ((target.blocked || []).includes(actorId)) return false;
  const rule = target.privacy[key] || 'all', X = target.privacy[key + 'X'] || [];
  return rule === 'nobody' ? X.includes(actorId) : !X.includes(actorId);
}

/* ---------- پیدا کردن کاربر با آیدی: اول حافظه، بعد سرور ---------- */
const __wireIdSearch = wireIdSearch;
wireIdSearch = function (input, cb) {
  if (!V4.online()) return __wireIdSearch(input, cb);
  if (!input) return;
  let t = null, seq = 0;
  const run = async () => {
    const my = ++seq, q = input.value.trim();
    cb(q);
    const r = findUserByQuery(q);
    if (r.status !== 'none') return;
    try {
      const d = await api('/api/users/find?q=' + encodeURIComponent(r.id));
      if (my !== seq || !d.user) return;
      const i = DB.users.findIndex(x => x.id === d.user.id);
      if (i >= 0) DB.users[i] = d.user; else DB.users.push(d.user);
      if (SYNC.mirror) SYNC.mirror.users[d.user.id] = j(d.user);
      cb(q);
    } catch (e) { }
  };
  input.oninput = () => { clearTimeout(t); t = setTimeout(run, 300); };
  input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); run(); } };
};
