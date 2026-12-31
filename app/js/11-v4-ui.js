'use strict';
/* ================= نسخهٔ ۴ — امکانات جدید و اصلاح رابط‌ها =================
   هر تابع فقط در حالت آنلاین رفتار تازه دارد؛ حالت آفلاین (local.html) دست‌نخورده می‌ماند. */

/* ---------- حضور: آنلاین بودن از سرور ---------- */
const __isOnline = isOnline;
isOnline = u => !!u && (V4.online() ? !!u.online : !!u.online && Date.now() - (u.lastSeen || 0) < 90000);

/* ---------- پیام سیستمی/اعلان: در حالت آنلاین فقط سرور می‌سازد ---------- */
const __addService = addService;
addService = function (db, chatId, text) { return V4.online() ? null : __addService(db, chatId, text); };
const __notifyUser = notifyUser;
notifyUser = function (db, userId, type, text) { return V4.online() ? false : __notifyUser(db, userId, type, text); };
const __notifyAdmin = notifyAdmin;
notifyAdmin = function (db, text) { if (V4.online()) return; __notifyAdmin(db, text); };
tryCommand = function () { return false; };               // دستورات گروهی در حالت آنلاین سمت سرور اجرا می‌شوند
onAttackMessage = function () { };                        // شمارش کلمات حمله سمت سرور است
scheduleAIReply = function () { };                        // پاسخ دستیار با /api/ai/ask
const __registerDevice = registerDevice, __touchDevice = touchDevice;
registerDevice = function (id) { if (!V4.online()) __registerDevice(id); };
touchDevice = function () { if (!V4.online()) __touchDevice(); };

/* ---------- دستگاه‌ها: نشست‌های واقعی از سرور ---------- */
const __killDevice = killDevice, __killOther = killOtherDevices;
killDevice = async function (sid) {
  if (!V4.online()) return __killDevice(sid);
  if (!canKillOthers(CUR)) { toast('برای امنیت، تا 24 ساعت پس از ورود نمی‌توانید نشست‌های دیگر را پایان دهید'); return; }
  if (!await confirmDialog('پایان نشست', 'این نشست از حساب شما خارج می‌شود.', 'پایان دادن', true)) return;
  try { const d = await api('/api/devices/kill', { sid }); DB.devices = { ...DB.devices, ...d.devices }; nav.render(); toast('نشست پایان یافت'); } catch (e) { toast(e.message); }
};
killOtherDevices = async function () {
  if (!V4.online()) return __killOther();
  if (!canKillOthers(CUR)) { toast('برای امنیت، تا 24 ساعت پس از ورود نمی‌توانید نشست‌های دیگر را پایان دهید'); return; }
  if (!await confirmDialog('خروج از سایر دستگاه‌ها', 'همهٔ نشست‌های دیگر این حساب پایان می‌یابند و باید دوباره وارد شوند.', 'خروج از همه', true)) return;
  try { const d = await api('/api/devices/kill-all', {}); DB.devices = { ...DB.devices, ...d.devices }; nav.render(); toast('از سایر دستگاه‌ها خارج شد ✓'); } catch (e) { toast(e.message); }
};

/* ---------- پیوستن با لینک (فقط از سمت سرور) ---------- */
joinByLink = async function (code) {
  if (!V4.online()) return __joinByLink(code);
  try {
    const d = await api('/api/join', { code });
    const c = d.chat;
    const i = DB.chats.findIndex(x => x.id === c.id); if (i >= 0) DB.chats[i] = c; else DB.chats.push(c); if (SYNC.mirror) SYNC.mirror.chats[c.id] = j(c);
    (d.messages || []).forEach(m => { if (!msgById(m.id)) { DB.messages.push(m); if (SYNC.mirror) SYNC.mirror.msgs[m.id] = j(m); knownMsgIds.add(m.id); } });
    DB.more = DB.more || {}; DB.more[c.id] = chatMsgs(c.id).length < ((d.messages || []).length);
    DB.unread = DB.unread || {}; DB.unread[c.id] = (d.messages || []).filter(m => m.senderId !== CUR && !m.svc).length;
    toast('به ' + (c.type === 'group' ? 'گروه' : 'کانال') + ' «' + stripMd(chatDisplayTitle(c)) + '» پیوستید ✓');
    nav.reset([{ page: 'chat', id: c.id }]);
    renderChatList();
  } catch (e) { toast(e.message || 'لینک معتبر نیست'); }
}
const __joinByLink = joinByLink;
function openLinkJoin() {
  promptDialog('پیوستن با لینک', 'لینک گروه یا کانال را وارد کنید (مثل https://w.s/xxxxx.xxxxx.xxxxx):', { placeholder: 'https://w.s/xxxxx.xxxxx.xxxxx', okLabel: 'پیوستن' }).then(v => {
    if (!v) return;
    const code = parseLinkCode(v);
    if (!code) { toast('لینک معتبر نیست'); return; }
    joinByLink(code);
  });
}

/* ---------- هوش مصنوعی واقعی ---------- */
function aiPrivateChatId() { const c = DB.chats.find(x => x.type === 'private' && x.members.length === 2 && x.members.includes(CUR) && x.members.includes(AI_ID)); return c ? c.id : null; }
async function aiAsk(text) {
  const chatId = aiPrivateChatId(); if (!chatId) return;
  const tmp = { id: 'tl' + rand(12), chatId, senderId: CUR, text, date: now(), _local: true };
  DB.messages.push(tmp);
  if (SYNC.mirror) SYNC.mirror.msgs[tmp.id] = j(tmp);
  DB.typing[chatId] = { userId: AI_ID, until: now() + 30000 };
  V4.fastUntil = now() + 15000;
  refreshChat(chatId); renderChatList();
  let d = null;
  try {
    d = await api('/api/ai/ask', { text });
    DB.messages = DB.messages.filter(m => m.id !== tmp.id); if (SYNC.mirror) delete SYNC.mirror.msgs[tmp.id];
    // اگر گفتگو با دستیار هنوز روی سرور ساخته نشده بود، شناسهٔ واقعی آن از پاسخ گرفته و جای شناسهٔ موقتی می‌نشیند
    const realId = adoptServerChat(chatId, d.chat);
    (d.messages || []).forEach(m => { if (realId !== chatId && m.chatId === chatId) m.chatId = realId; if (!msgById(m.id)) DB.messages.push(m); if (SYNC.mirror) SYNC.mirror.msgs[m.id] = j(m); knownMsgIds.add(m.id); });
    if (d.epoch) SYNC.epoch = d.epoch; if (SYNC.on && CUR) setTimeout(pollDelta, 0);
    if (d.ai === false) {
      toast(d.reason || 'دستیار هوشمند فعلاً در دسترس نیست');
      // پاسخ آفلاینِ راهنما (فقط روی همین دستگاه نمایش داده می‌شود)
      const fb = Object.assign(addMsg(DB, chatId, AI_ID, aiAnswer(text)), { _local: true });
      if (SYNC.mirror) SYNC.mirror.msgs[fb.id] = j(fb);
    }
  } catch (e) {
    DB.messages = DB.messages.filter(m => m.id !== tmp.id); if (SYNC.mirror) delete SYNC.mirror.msgs[tmp.id];
    delete tmp._local; DB.messages.push(tmp);
    toast(e.message || 'دستیار در دسترس نیست');
    if (e.status === 429 || e.status === 503) { const fb = Object.assign(addMsg(DB, chatId, AI_ID, aiAnswer(text)), { _local: true }); if (SYNC.mirror) SYNC.mirror.msgs[fb.id] = j(fb); }
    else scheduleSync();
  } finally { const rid = (d && d.chat && d.chat.id) || chatId; delete DB.typing[rid]; delete DB.typing[chatId]; refreshChat(rid); renderChatList(); }
}
function adoptServerChat(tempId, serverChat) {
  if (!serverChat || !serverChat.id || serverChat.id === tempId) return tempId;
  const i = DB.chats.findIndex(c => c.id === tempId);
  if (i >= 0) DB.chats.splice(i, 1);
  const ex = chatById(serverChat.id);
  if (ex) Object.assign(ex, serverChat); else DB.chats.push(serverChat);
  DB.messages.forEach(m => { if (m.chatId === tempId) m.chatId = serverChat.id; });
  if (DB.uc && DB.uc[tempId]) { DB.uc[serverChat.id] = DB.uc[tempId]; delete DB.uc[tempId]; }
  if (nav.top() && nav.top().page === 'chat' && nav.top().id === tempId) nav.top().id = serverChat.id;
  const page = $('.chat-page'); if (page && page.dataset.chat === tempId) page.dataset.chat = serverChat.id;
  if (SYNC.mirror) { delete SYNC.mirror.chats[tempId]; SYNC.mirror.chats[serverChat.id] = j(chatById(serverChat.id)); }
  return serverChat.id;
}
const __doSend = doSend;
doSend = function (extra) {
  if (!V4.online()) return __doSend(extra);
  const inp = $('#composer-input');
  const text = inp ? inp.value.trim() : '';
  const c = chatById(($('.chat-page') || {}).dataset ? $('.chat-page').dataset.chat : null);
  if (c && c.type === 'private' && c.members.includes(AI_ID)) {
    if (!text) return;
    if (inp) { inp.value = ''; delete drafts[c.id]; inp.style.height = 'auto'; $('#send-btn').disabled = true; }
    aiAsk(text);
    return;
  }
  return __doSend(extra);
};
async function translateMsg(m) {
  if (!V4.online()) { toast('ترجمه فقط در حالت آنلاین ممکن است'); return; }
  const md = modal({ title: 'ترجمه به انگلیسی', body: '<div class="muted-text" id="tr-box">در حال ترجمه…</div>', buttons: [{ label: 'بستن', onClick: () => { } }] });
  try {
    const d = await api('/api/ai/translate', { text: m.text });
    const box = $('#tr-box', md.wrap); if (box) { box.classList.remove('muted-text'); box.innerHTML = mdToHtml(d.text); }
  } catch (e) { const box = $('#tr-box', md.wrap); if (box) box.textContent = e.message || 'ترجمه ممکن نشد'; }
}

/* ---------- ارسال به...: بدون فهرست همهٔ کاربران ---------- */
const __openForward = openForward;
openForward = function (m) {
  if (!V4.online()) return __openForward(m);
  const srcChat = chatById(m.chatId);
  const label = m.fwd || ((m.senderId === CUR ? 'شما' : senderName(m, srcChat)) + (srcChat && srcChat.type !== 'private' ? ' — ' + srcChat.title : ''));
  const chats = DB.chats.filter(c => c.id !== m.chatId && (c.type !== 'private' ? canPost(c, CUR) : !(c.members || []).some(x => isOfficial(userById(x)))));
  const send = chatId => { sendMsg(chatId, CUR, m.text, { fwd: label, photo: m.photo }); closeOverlay(); toast('ارسال شد ✓'); renderChatList(); if (nav.top() && nav.top().page === 'chat' && nav.top().id === chatId) renderOpenChat(); };
  const body = `<div class="search-wrap" style="margin:0 0 8px">${icon('hash', 'sm')}<input id="fw-search" inputmode="numeric" placeholder="آیدی عددی کاربر" autocomplete="off"></div><div id="fw-list" style="min-height:44px"></div>
    <div class="section-title">گفتگوهای من</div><div style="max-height:40vh;overflow-y:auto;margin:0 -8px">${chats.map((c, i) => `<button class="user-pick" data-f="${i}">${chatAvatar(c)}<div class="up-main"><b>${esc(chatDisplayTitle(c))}</b><span>${c.type === 'group' ? 'گروه' : c.type === 'channel' ? 'کانال' : 'خصوصی'}</span></div>${icon('fwd', 'sm flip')}</button>`).join('') || '<div class="muted-text" style="padding:8px">گفتگوی دیگری نیست</div>'}</div>`;
  const md = modal({ title: 'ارسال به...', body, buttons: [{ label: 'لغو', onClick: () => { } }] });
  $$('[data-f]', md.wrap).forEach(b => b.onclick = () => send(chats[+b.dataset.f].id));
  const list = $('#fw-list', md.wrap);
  const draw = q => { const r = findUserByQuery(q); list.innerHTML = r.status === 'ok' ? userResultHTML(Object.assign({}, r, { user: Object.assign({}, r.user, { blocked: [] }) }), 'msg') : userResultHTML(r, 'msg'); };
  wireIdSearch($('#fw-search', md.wrap), q => draw(q));
  list.onclick = e => { const el = e.target.closest('[data-pick]'); if (!el) return; const id = el.dataset.pick; if (privacyAllows(userById(id), 'msg', CUR)) send(ensurePrivateChat(CUR, id)); else toast('این کاربر اجازهٔ دریافت پیام از شما را ندارد'); };
  draw('');
};

/* ---------- کارهای مدیر سایت از طریق سرور ---------- */
async function adminApi(path, body) { const d = await api(path, body); if (d.user) { const i = DB.users.findIndex(x => x.id === d.user.id); if (i >= 0) DB.users[i] = d.user; else DB.users.push(d.user); if (SYNC.mirror) SYNC.mirror.users[d.user.id] = j(d.user); } if (d.chat) { const i = DB.chats.findIndex(x => x.id === d.chat.id); if (i >= 0) DB.chats[i] = d.chat; else DB.chats.push(d.chat); if (SYNC.mirror) SYNC.mirror.chats[d.chat.id] = j(d.chat); } if (d.messages) (d.messages || []).forEach(m => { if (!msgById(m.id)) { DB.messages.push(m); if (SYNC.mirror) SYNC.mirror.msgs[m.id] = j(m); } }); if (d.version) SYNC.version = d.version; return d; }
const __setBan = setBan;
setBan = async function (id, until) {
  if (!V4.online()) return __setBan(id, until);
  const u = userById(id); if (!u) return;
  if (until !== null && !await confirmDialog('بن کاربر', `${u.name} تا ${until >= FOREVER ? 'همیشه' : fmtDay(until) + ' ساعت ' + fmtTime(until)} نمی‌تواند وارد حسابش شود.`, 'بن', true)) return;
  try { const d = await adminApi('/api/admin/ban', { id, until: until === null ? null : until }); toast(d.message || 'انجام شد'); nav.render(); renderDrawer(); } catch (e) { toast(e.message); }
};
const __openRestrictDialog = openRestrictDialog;
openRestrictDialog = function (id) {
  if (!V4.online()) return __openRestrictDialog(id);
  const u = userById(id); if (!u) return;
  const keys = [['msg', 'ارسال پیام'], ['attack', 'حمله به گروه‌ها'], ['create', 'ساخت گروه/کانال'], ['earn', 'کسب تومان']];
  const opts = [[0, 'بدون محدودیت'], [HOUR, '1 ساعت'], [DAY, '1 روز'], [7 * DAY, '7 روز'], [30 * DAY, '30 روز'], ['inf', 'دائمی']];
  const md = modal({ title: `محدودیت‌های ${esc(u.name)}`, body: keys.map(([k, l]) => { const cur = u.restrict[k] || 0; const on = cur > Date.now(); const val = on ? (cur >= FOREVER ? 'inf' : 'tmp') : '0'; return `<div class="row"><div class="r-main"><span class="r-title">${l}</span>${on ? `<span class="r-sub">${cur >= FOREVER ? 'دائمی' : 'تا ' + fmtDay(cur) + ' ' + fmtTime(cur)}</span>` : ''}</div><select class="input rs-sel" data-rk="${k}" style="width:150px;padding:6px 10px">${opts.map(([d, l2]) => `<option value="${d}" ${(val === 'inf' && d === 'inf') || (val === 'tmp' && d !== 'inf' && d !== 0) || (val === '0' && d === 0) ? 'selected' : ''}>${l2}</option>`).join('')}</select></div>`; }).join(''), buttons: [{ label: 'لغو', onClick: () => { } }, { label: 'ذخیره', cls: 'primary', onClick: async w => { const r = {}; $$('[data-rk]', w).forEach(sel => { r[sel.dataset.rk] = sel.value; }); try { await adminApi('/api/admin/restrict', { id, restrict: r }); toast('محدودیت‌ها ذخیره شد'); nav.render(); } catch (e) { toast(e.message); return true; } } }] });
};
const __openWalletAdmin = openWalletAdmin;
openWalletAdmin = function (id) {
  if (!V4.online()) return __openWalletAdmin(id);
  const u = userById(id); if (!u) return;
  const md = modal({ title: `کیف پول ${esc(u.name)}`, body: `<div class="muted-text" style="margin-bottom:8px">موجودی فعلی: <b>${fmtMoney(u.wallet.balance)} تومان</b></div><div class="field"><label>واریز تومان</label><div style="display:flex;gap:6px"><input class="input ltr" id="wa-amt" type="number" min="0" placeholder="مبلغ" style="flex:1"><input class="input" id="wa-note" placeholder="توضیح (اختیاری)" style="flex:1"></div></div><div class="field"><label>سقف کسب در هر 10 ثانیه</label><div style="display:flex;gap:6px;align-items:center"><input class="input ltr" id="wa-cap" type="number" min="0" max="50" value="${earnCapOf(u)}" style="width:110px"><button class="btn ghost sm" id="wa-cap-default">پیش‌فرض سایت</button></div></div>`, buttons: [{ label: 'بستن', onClick: () => { } }, { label: 'ذخیرهٔ سقف', cls: 'ghost', onClick: async w => { const v = +w.querySelector('#wa-cap').value; if (!(v >= 0)) { toast('عدد درست وارد کنید'); return true; } try { await adminApi('/api/admin/deposit', { id, amount: 0, cap: v }); toast('سقف ذخیره شد'); } catch (e) { toast(e.message); } } }, { label: 'واریز', cls: 'primary', onClick: async w => { const amt = Math.round(+w.querySelector('#wa-amt').value); const note = w.querySelector('#wa-note').value.trim(); if (!(amt > 0)) { toast('مبلغ را وارد کنید'); return true; } try { const d = await adminApi('/api/admin/deposit', { id, amount: amt, note }); toast(d.message || 'واریز شد'); nav.render(); } catch (e) { toast(e.message); } } }] });
  $('#wa-cap-default', md.wrap).onclick = () => { $('#wa-cap', md.wrap).value = DB.site.earnCap; };
};
const __adminDeleteUser = adminDeleteUser;
adminDeleteUser = async function (id) {
  if (!V4.online()) return __adminDeleteUser(id);
  const u = userById(id); if (!u || id === ADMIN_ID || u.isAI) return;
  if (!await confirmDanger('حذف حساب', `حساب ${esc(u.name)} و تمام پیام‌هایش حذف می‌شود.`, 'ادامه', `حساب ${esc(u.name)} برای همیشه حذف می‌شود و کاربر دیگر نمی‌تواند وارد شود. مطمئن هستید؟`)) return;
  try { await adminApi('/api/admin/delete-user', { id }); toast('حساب حذف شد'); nav.render(); renderChatList(); renderDrawer(); } catch (e) { toast(e.message); }
};
const __deleteChat = deleteChat;
deleteChat = async function (c, fromAdmin) {
  if (!V4.online()) return __deleteChat(c, fromAdmin);
  if (isSystemChat(c)) { toast('گفتگوهای رسمی سازمان ملل قابل حذف نیستند'); return; }
  if (c.attacked && c.attacked.type === 'full' && Date.now() - c.attacked.at < 15 * DAY && CUR !== ADMIN_ID) { toast('این گروه فتح شده است؛ تا 15 روز جز مدیریت سایت هیچ‌کس نمی‌تواند آن را حذف کند'); return; }
  if (!fromAdmin && !await confirmDanger(`حذف ${c.type === 'group' ? 'گروه' : 'کانال'}`, `«${esc(c.title)}» برای همهٔ اعضا حذف می‌شود و قابل بازگشت نیست.`, 'ادامه', `حذف «${esc(c.title)}» برای همیشه انجام می‌شود و هیچ‌کس نمی‌تواند آن را بازگرداند. مطمئن هستید؟`)) return;
  if (fromAdmin) { if (!await confirmDanger('حذف گفتگو توسط مدیریت', `«${esc(c.title)}» برای همه حذف می‌شود.`, 'ادامه', 'این عمل قابل بازگشت نیست. مطمئن هستید؟')) return; try { await adminApi('/api/admin/chat', { id: c.id, action: 'delete' }); toast('حذف شد'); nav.pop(); renderChatList(); } catch (e) { toast(e.message); } return; }
  mutate(db => { db.chats = db.chats.filter(x => x.id !== c.id); db.messages = db.messages.filter(m => m.chatId !== c.id); db.attacks = (db.attacks || []).filter(a => a.chatId !== c.id); });
  toast('حذف شد'); nav.reset([]);
};
const __changePassword = changePassword;
changePassword = async function () {
  const curPass = await promptDialog('تغییر رمز عبور', 'رمز فعلی را وارد کنید:', { placeholder: 'رمز فعلی', okLabel: 'مرحلهٔ بعد' });
  if (curPass === null) return;
  const p1 = await promptDialog('رمز جدید', 'رمز جدید (حداقل 4 عدد) را وارد کنید:', { okLabel: 'ذخیره' });
  if (p1 === null) return;
  const np = toEn(p1);
  if (np.length < 4) { toast('رمز باید حداقل 4 عدد باشد'); return; }
  const p2 = await promptDialog('تکرار رمز', 'رمز جدید را دوباره وارد کنید:', { okLabel: 'ذخیره' });
  if (p2 === null) return;
  if (toEn(p2) !== np) { toast('تکرار رمز مطابقت ندارد'); return; }
  if (V4.online()) {
    try { const d = await api('/api/password', { old: toEn(curPass), nw: np }); if (d.token) { SYNC.tokens[SYNC.curNum] = { token: d.token }; syncSave(); } toast('رمز عبور تغییر کرد ✓'); } catch (e) { toast(e.message); }
    return;
  }
  return __changePassword();
};

/* ---------- صفحهٔ گفتگو: بارگذاری پیام‌های قدیمی‌تر ---------- */
const __renderMsgs = renderMsgs;
renderMsgs = function () {
  __renderMsgs();
  if (!V4.online()) return;
  const el = $('#msgs'); if (!el) return;
  const page = el.closest('.chat-page'); if (!page) return;
  const cid = page.dataset.chat;
  let pill = $('.load-older', page);
  if (hasOlder(cid)) {
    if (!pill) { pill = document.createElement('button'); pill.className = 'load-older'; pill.innerHTML = icon('refresh', 'sm') + ' پیام‌های قدیمی‌تر'; pill.onclick = () => { loadOlder(cid); }; page.insertBefore(pill, el); }
  } else if (pill) pill.remove();
  if (!el.dataset.olderHooked) {
    el.dataset.olderHooked = '1';
    // فقط وقتی کاربر واقعاً از پایین به بالا اسکرول کرده باشد؛ رویداد اسکرولِ لحظهٔ باز شدن، پیام قدیمی نمی‌خواهد
    let armed = false;
    el.addEventListener('scroll', () => {
      if (el.scrollTop > 80) { armed = true; return; }
      if (el.scrollTop < 60 && armed && hasOlder(cid) && !V4.loadingOlder[cid]) { armed = false; loadOlder(cid); }
    }, { passive: true });
  }
};
const __msgsHTML = msgsHTML;
msgsHTML = function (c, q, commentsOf) {
  const html = __msgsHTML(c, q, commentsOf);
  return html;
};

/* ---------- رندر شمارنده‌ها با دادهٔ سرور ---------- */
const __chatSubtitle = chatSubtitle;
chatSubtitle = function (c) {
  if (!V4.online() || c.type === 'private') return __chatSubtitle(c);
  if (c.shieldUntil > Date.now()) return '🛡️ سپر فعال · ' + fmtTime(c.shieldUntil) + ' تا';
  if (c.type === 'channel') return fa(memberCountOf(c)) + ' مشترک';
  return fa(memberCountOf(c)) + ' عضو' + (c.onlineCount ? '، ' + fa(c.onlineCount) + ' آنلاین' : '');
};

/* ---------- منوی پیام: ترجمه و نشان @ ---------- */
const __msgMenu = msgMenu;
msgMenu = function (m, c, x, y) {
  __msgMenu(m, c, x, y);
  if (!V4.online()) return;
  const menu = $('.ctx-menu'); if (!menu) return;
  const sep = document.createElement('div'); sep.className = 'ctx-sep';
  const b = document.createElement('button'); b.className = 'ctx-item'; b.innerHTML = icon('globe') + '<span>ترجمه به انگلیسی</span>';
  b.onclick = e => { e.stopPropagation(); closeOverlay(); translateMsg(m); };
  const foot = menu.lastElementChild;
  menu.insertBefore(sep, foot); menu.insertBefore(b, foot);
};

/* ---------- پیام‌های رسانه‌ای (صوت/فایل) ---------- */
function renderVoice(m) {
  const v = m.voice || {};
  const secs = Math.max(0, Math.round((v.dur || 0)));
  return `<div class="voice" data-act="play-voice" data-id="${m.id}"><button class="vc-btn" aria-label="پخش">${icon('vol')}</button><div class="vc-wave"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><span class="vc-dur ltr">${pad2(Math.floor(secs / 60))}:${pad2(secs % 60)}</span></div>${v.text ? `<span class="text">${mdToHtml(v.text)}</span>` : ''}`;
}
function renderFile(m) {
  const f = m.file || {};
  const kb = Math.max(1, Math.round((f.size || 0) / 1024));
  return `<div class="file-att" data-act="open-file" data-id="${m.id}">${icon('file')}<div class="fa-main"><b>${esc(f.name || 'فایل')}</b><span>${fa(kb)} KB</span></div>${icon('download', 'sm')}</div>`;
}
let voiceRecorder = null, voiceChunks = [], voiceTimer = null, voiceStart = 0;
async function toggleVoiceRecorder() {
  const btn = $('[data-act="send-voice"]');
  if (voiceRecorder) { voiceRecorder.stop(); return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) { toast('ضبط صدا در این مرورگر ممکن نیست'); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    voiceChunks = [];
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(x => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(x)) || '';
    voiceRecorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    voiceRecorder.ondataavailable = e => { if (e.data && e.data.size) voiceChunks.push(e.data); };
    voiceRecorder.onstop = async () => {
      clearInterval(voiceTimer); voiceTimer = null;
      stream.getTracks().forEach(t => t.stop());
      const rec = voiceRecorder; voiceRecorder = null;
      if (btn) { btn.classList.remove('rec'); btn.innerHTML = icon('vol', 'sm'); }
      const dur = Math.round((Date.now() - voiceStart) / 1000);
      if (!voiceCancel && dur >= 1 && voiceChunks.length) {
        const blob = new Blob(voiceChunks, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 1_100_000) toast('پیام صوتی بزرگ‌تر از حد مجاز است (حداکثر 1 مگابایت)');
        else {
          const dataUrl = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
          doSend({ voice: { data: dataUrl, dur } });
        }
      }
      voiceCancel = false;
    };
    voiceCancel = false; voiceStart = Date.now();
    voiceRecorder.start(250);
    if (btn) { btn.classList.add('rec'); btn.innerHTML = icon('stop', 'sm'); }
    toast('در حال ضبط… دوباره بزنید تا بفرستد');
    voiceTimer = setInterval(() => { if (Date.now() - voiceStart > 120000 && voiceRecorder) voiceRecorder.stop(); }, 1000);
  } catch (e) { toast('دسترسی به میکروفون ممکن نشد'); voiceRecorder = null; }
}
let voiceCancel = false;
function cancelVoice() { if (voiceRecorder) { voiceCancel = true; voiceRecorder.stop(); } }
let voiceAudio = null, voicePlayingEl = null;
function playVoice(m) {
  const v = m && m.voice; if (!v || !v.data) return;
  if (voiceAudio) { voiceAudio.pause(); voiceAudio = null; if (voicePlayingEl) { voicePlayingEl.classList.remove('playing'); if (voicePlayingEl.dataset.id === m.id) { voicePlayingEl = null; return; } } }
  try { voiceAudio = new Audio(v.data); } catch (e) { return; }
  const el = document.querySelector(`.voice[data-id="${m.id}"]`); if (el) { el.classList.add('playing'); voicePlayingEl = el; }
  voiceAudio.onended = () => { if (voicePlayingEl) voicePlayingEl.classList.remove('playing'); voicePlayingEl = null; voiceAudio = null; };
  voiceAudio.play().catch(() => { });
}
function openFile(m) {
  const f = m && m.file; if (!f || !f.data) return;
  const a = document.createElement('a'); a.href = f.data; a.download = f.name || 'file'; a.click();
}
function pickFile() {
  return new Promise(res => {
    const inp = document.createElement('input'); inp.type = 'file';
    inp.onchange = () => {
      const file = inp.files && inp.files[0]; if (!file) return res(null);
      if (file.size > 1_100_000) { toast('فایل بزرگ‌تر از حد مجاز است (حداکثر 1 مگابایت)'); return res(null); }
      const okTypes = ['application/pdf', 'application/zip', 'application/json', 'application/xml', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'];
      if (!okTypes.includes(file.type)) { toast('این نوع فایل مجاز نیست (PDF، ZIP، Word، Excel، متن)'); return res(null); }
      const r = new FileReader(); r.onload = () => res({ name: file.name, size: file.size, data: r.result }); r.readAsDataURL(file);
    };
    inp.click();
  });
}

/* ---------- بازسازی کادر پیام وقتی وضعیت آن عوض می‌شود (سکوت/مسدودی/قفل/حریم خصوصی) ---------- */
let __lastComposer = null;
function composerSig(c) {
  const me = userById(CUR), member = c.members.includes(CUR), o = c.type === 'private' ? userById(c.members.find(x => x !== CUR)) : null;
  return j([member, canPost(c, CUR), !!isMuted(c, CUR), !!c.locked, c.type === 'channel', !!o && isOfficial(o), !!o && (blockedList(me) || []).includes(o.id),
    !!o && !o.isAI && !privacyAllows(o, 'msg', CUR), !isAdminUser(me) && (me.restrict.msg || 0) > Date.now(), !!o && o.isAI]);
}
const __renderOpenChatV4 = renderOpenChat;
renderOpenChat = function () {
  const page = $('.chat-page');
  if (page && V4.online()) {
    const c = chatById(page.dataset.chat);
    if (c) {
      const sig = composerSig(c), prev = __lastComposer;
      __lastComposer = { id: c.id, sig };
      if (prev && prev.id === c.id && prev.sig !== sig) {
        // وضعیت کادر پیام (مثلاً سکوت شدن) تغییر کرده؛ صفحه با حفظ پیش‌نویس، ریپلای و محل اسکرول بازسازی می‌شود
        const draft = ($('#composer-input') || {}).value || '', rp = replyTo, st = $('#msgs') ? $('#msgs').scrollTop : 0;
        nav.render();
        const i = $('#composer-input'); if (i && draft) { i.value = draft; i.dispatchEvent(new Event('input')); }
        if (rp) showReplyPreview();
        const mm = $('#msgs'); if (mm) mm.scrollTop = st;
        return;
      }
    }
  }
  return __renderOpenChatV4();
};
