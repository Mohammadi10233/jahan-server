'use strict';
/* ================= ناوبری ================= */
const state = { folder: null };
const nav = {
  stack: [],
  top() { return this.stack[this.stack.length - 1] || null; },
  push(item) { this.stack.push(item); this.render(); },
  pop() { if (this.stack.length) this.stack.pop(); this.render(); },
  reset(items) { this.stack = items.slice(); this.render(); },
  replace(item) { this.stack = [item]; this.render(); },
  render() {
    const app = $('#app');
    if (!app) return;
    app.dataset.view = this.stack.length ? 'main' : 'list';
    renderMainPane();
    renderChatList();
  },
};

/* ================= ورود / ثبت‌نام ================= */
const toEn = s => String(s).replace(/[۰-۹]/g, d => String(FA.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');
let authMode = 'login', authPhoto = null;
function renderAuth() {
  if (authMode === 'phrase') { renderPhrase(); return; }
  const root = $('#auth');
  root.classList.remove('hidden');
  $('#app').classList.add('hidden');
  const reg = authMode === 'register';
  root.innerHTML = `<div class="auth-card">
    <div class="auth-logo">4</div>
    <div class="auth-title">جهان چهارم</div>
    <div class="auth-sub">${reg ? 'در چند ثانیه عضو جهان چهارم شوید' : 'برای ورود، شناسه و رمز عددی خود را وارد کنید'}</div>
    <div class="tabs"><button type="button" class="${reg ? '' : 'on'}" data-act="auth-tab" data-mode="login">ورود</button><button type="button" class="${reg ? 'on' : ''}" data-act="auth-tab" data-mode="register">ثبت‌نام</button></div>
    <form id="auth-form" novalidate autocomplete="off">
      ${reg ? `
      <div class="field"><label>نام <span class="opt">(اجباری)</span></label><input class="input" name="name" maxlength="40" placeholder="نام شما"><div class="field-err"></div></div>
      <div class="photo-row"><div id="auth-avatar">${avatarHTML({ name: authPhoto ? '' : '؟' }, '', authPhoto ? '' : '')}</div>
        <div class="photo-actions"><button type="button" class="btn ghost sm" data-act="auth-photo">${icon('camera', 'sm')} عکس پروفایل <span class="muted-text">(اختیاری)</span></button><button type="button" class="btn ghost sm hidden" data-act="auth-photo-del">حذف عکس</button></div></div>
      <div class="field"><label>بیوگرافی <span class="opt">(اختیاری)</span></label><textarea class="input" name="bio" rows="2" maxlength="120" placeholder="چند کلمه دربارهٔ خودتان"></textarea><div class="field-err"></div></div>` : ''}
      <div class="field"><label>شناسه عددی <span class="opt">(حداقل 6 عدد)</span></label><input class="input ltr" name="num" inputmode="numeric" maxlength="12" placeholder="مثلاً 123456"><div class="field-err"></div></div>
      <div class="field"><label>رمز عبور <span class="opt">(حداقل 4 عدد)</span></label><input class="input ltr" name="pass" type="password" inputmode="numeric" maxlength="12" placeholder="••••"><div class="field-err"></div></div>
      <button class="btn block" type="submit">${reg ? 'ساخت حساب' : 'ورود'}</button>
    </form>
  </div>`;
  renderAuthAvatar();
  const form = $('#auth-form');
  const setErr = (name, msg) => { const f = form.querySelector(`[name="${name}"]`); f.classList.toggle('err', !!msg); f.parentElement.querySelector('.field-err').textContent = msg || ''; };
  form.onsubmit = async e => {
    e.preventDefault();
    DB = readDB() || DB; // همیشه آخرین وضعیت (مثلاً مسدودی از تب دیگر)
    const num = toEn(form.num.value), pass = toEn(form.pass.value);
    let ok = true;
    if (num.length < 6) { setErr('num', 'شناسه باید حداقل 6 عدد باشد'); ok = false; } else setErr('num', '');
    if (pass.length < 4) { setErr('pass', 'رمز عبور باید حداقل 4 عدد باشد'); ok = false; } else setErr('pass', '');
    if (reg) {
      const others = sessionIds().filter(x => !isAdminUser(userById(x)));
      if (others.length >= 2 && !accountLimitWaived()) { setErr('num', 'حداکثر 2 حساب هم‌زمان مجاز است؛ ابتدا از یکی خارج شوید'); ok = false; }
      const name = form.name.value.trim();
      if (!name) { setErr('name', 'نام را وارد کنید'); ok = false; } else setErr('name', '');
      if (ok && userById(num)) { setErr('num', 'این شناسه قبلاً ثبت شده؛ وارد شوید یا شناسهٔ دیگری انتخاب کنید'); ok = false; }
    }
    if (!ok) return;
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    if (window.JC_SYNC && window.JC_SERVER) {
      try {
        if (reg) {
          if (sessionIds().filter(x => !isAdminUser(userById(x))).length >= 2 && !accountLimitWaived()) { setErr('num', 'حداکثر 2 حساب هم‌زمان مجاز است؛ ابتدا از یکی خارج شوید'); btn.disabled = false; return; }
          await syncRegister({ num, pass, name: form.name.value.trim(), bio: form.bio.value.trim(), avatar: authPhoto });
          authPhoto = null;
          toast('به جهان چهارم خوش آمدی 🌍');
        } else {
          const d = await syncLogin(num, pass);
          if (d.needPhrase) { pendingAdmin = num; authMode = 'phrase'; renderAuth(); return; }
          await syncAfterAuth();
        }
      } catch (e2) { setErr('num', e2.message || 'خطا در ارتباط با سرور'); btn.disabled = false; return; }
      return;
    }
    const hash = await sha256('pw:' + num + ':' + pass);
    if (reg) {
      const id = mutate(db => {
        if (db.users.find(u => u.id === num)) return null;
        const u = shapeUser({ id: num, num, name: form.name.value.trim(), bio: form.bio.value.trim(), avatar: authPhoto, emoji: null, pass: hash, created: Date.now(), banned: false, online: false, lastSeen: 0, settings: {} });
        db.users.push(u);
        joinUN(db, num, true);
        const pc = db.chats.find(x => x.type === 'private' && x.members.length === 2 && x.members.includes(OFFICIAL_ID) && x.members.includes(num));
        if (!pc) { db.chats.push({ id: 'c' + (++db.seq), type: 'private', title: '', members: [OFFICIAL_ID, num], admins: [], owner: null, created: Date.now() }); }
        const pcId = db.chats.find(x => x.type === 'private' && x.members.length === 2 && x.members.includes(OFFICIAL_ID) && x.members.includes(num)).id;
        addMsg(db, pcId, OFFICIAL_ID, db.site.welcome.replace(/\{name\}/g, u.name).replace(/\{id\}/g, fa(num)), { notif: 'system', readBy: [OFFICIAL_ID] });
        return num;
      });
      if (!id) { setErr('num', 'این شناسه قبلاً ثبت شده'); btn.disabled = false; return; }
      authPhoto = null;
      if (await loginAs(id)) toast('به جهان چهارم خوش آمدی 🌍'); else btn.disabled = false;
    } else {
      const u = userById(num);
      if (!u || u.pass !== hash) { setErr('num', 'شناسه یا رمز عبور اشتباه است'); setErr('pass', 'شناسه یا رمز عبور اشتباه است'); btn.disabled = false; return; }
      if (isBanned(u)) { setErr('num', 'این حساب توسط مدیریت مسدود شده است'); btn.disabled = false; return; }
      if (isAdminUser(u)) { pendingAdmin = num; authMode = 'phrase'; renderAuth(); return; }
      if (!(await loginAs(num))) btn.disabled = false;
    }
  };
}
function renderAuthAvatar() {
  const box = $('#auth-avatar'); if (!box) return;
  box.innerHTML = avatarHTML({ name: '؟', avatar: authPhoto });
  $('[data-act="auth-photo-del"]').classList.toggle('hidden', !authPhoto);
}
async function loginAs(id) {
  const u = userById(id);
  if (u && !isAdminUser(u)) {
    const others = sessionIds().filter(x => x !== id && !isAdminUser(userById(x)));
    if (!sessionIds().includes(id) && others.length >= 2 && !accountLimitWaived()) { toast('حداکثر 2 حساب هم‌زمان؛ ابتدا از یکی خارج شوید'); return false; }
  }
  CUR = id;
  sessionStorage.setItem(CUR_KEY, id);
  localStorage.setItem(LAST_KEY, id);
  addSession(id);
  const wasKnown = !!u.devicesSeen; registerDevice(id); if (wasKnown) mutate(db => notifyUser(db, id, 'system', `🔐 **ورود جدید**\nدستگاه: ${deviceName()}\nزمان: ${fmtDay(Date.now())} ساعت ${fmtTime(Date.now())}\nاگر این ورود را انجام نداده‌اید، فوراً رمز عبور را تغییر دهید.`)); mutate(db => { const x = db.users.find(y => y.id === id); if (x) x.devicesSeen = true; });
  await startApp();
  return true;
}
async function logout() {
  const ok = await confirmDialog('خروج از حساب', 'از این حساب خارج می‌شوید. برای برگشتن دوباره وارد شوید.', 'خروج', true);
  if (!ok) return;
  if (window.JC_SYNC) { await syncLogout(); CUR = null; nav.stack = []; authMode = 'login'; renderAuth(); return; }
  mutate(db => { const u = db.users.find(x => x.id === CUR); if (u) u.online = false; });
  removeSession(CUR);
  sessionStorage.removeItem(CUR_KEY); localStorage.removeItem(LAST_KEY);
  CUR = null;
  nav.stack = [];
  authMode = 'login';
  renderAuth();
}
function switchAccount(id) {
  if (id === CUR) { closeDrawer(); return; }
  if (window.JC_SYNC) { closeDrawer(); sessionStorage.removeItem('jc_ghost'); syncSwitchAccount(id); return; }
  sessionStorage.removeItem('jc_ghost');
  mutate(db => { const u = db.users.find(x => x.id === CUR); if (u) u.online = false; const n = db.users.find(x => x.id === id); if (n) { n.online = true; n.lastSeen = Date.now(); } });
  CUR = id; sessionStorage.setItem(CUR_KEY, id); localStorage.setItem(LAST_KEY, id);
  nav.stack = []; authPhoto = null;
  startApp();
}

/* ================= شروع ================= */
let heartbeat = null;
async function startApp() {
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  applyAppearance();
  knownMsgIds = new Set(DB.messages.map(m => m.id));
  mutate(db => { const u = db.users.find(x => x.id === CUR); if (u) { u.online = true; u.lastSeen = Date.now(); } if (!isGhost()) { const ss = db.sessions.find(x => x.id === CUR); if (ss) ss.exp = Date.now() + 30 * DAY; } });
  renderShell();
  nav.stack = [];
  nav.render();
  renderDrawer();
  clearInterval(heartbeat);
  heartbeat = setInterval(heartbeatTick, 30000);
}
function heartbeatTick() {
  if (!CUR) return;
  const iv = getSettings(userById(CUR)).powerSave ? 120000 : 30000;
  mutate(db => { const u = db.users.find(x => x.id === CUR); if (u) { u.online = document.visibilityState === 'visible'; u.lastSeen = Date.now(); } if (!isGhost()) { const ss = db.sessions.find(x => x.id === CUR); if (ss) ss.exp = Date.now() + 30 * DAY; } });
  clearInterval(heartbeat);
  heartbeat = setInterval(heartbeatTick, iv);
}
function renderShell() {
  userById(CUR);
  $('#app').innerHTML = `
    <div class="drawer-backdrop" data-act="close-drawer"></div>
    <nav class="drawer" id="drawer"></nav>
    <aside class="list-pane mobile" id="list-pane">
      <div class="list-header">
        <button class="ibtn" data-act="open-drawer" aria-label="منو">${icon('menu')}</button>
        <div class="app-title">جهان چهارم</div>
        <button class="ibtn search-open" data-act="search-open" aria-label="جست‌وجو">${icon('search')}</button>
        <div class="search-wrap">${icon('search', 'sm')}<input id="list-search" placeholder="جست‌وجو" autocomplete="off"></div>
        <button class="ibtn hidden search-close" data-act="search-close" aria-label="بستن">${icon('close')}</button>
      </div>
      <div id="ghost-banner"></div>
      <div class="folder-tabs hidden" id="folder-tabs"></div>
      <div class="chat-list" id="chat-list"></div>
      <button class="fab" data-act="fab" aria-label="جدید">${icon('plus')}</button>
    </aside>
    <main class="main-pane" id="main-pane"></main>`;
  const pane = $('#list-pane');
  pane.classList.toggle('mobile', window.innerWidth < 900);
  const inp = $('#list-search');
  inp.oninput = () => renderChatList(inp.value.trim());
  inp.onkeydown = e => { if (e.key === 'Escape') { inp.value = ''; pane.classList.remove('searching'); $('.search-close', pane).classList.add('hidden'); renderChatList(); } };
  renderGhostBanner();
  renderFolderTabs();
}

/* ================= منوی کشویی ================= */
function openDrawer() { $('#app').classList.add('drawer-open'); }
function closeDrawer() { $('#app').classList.remove('drawer-open'); }
function renderDrawer() {
  if (!$('#drawer')) return;
  const me = userById(CUR); if (!me) return;
  $('#drawer').innerHTML = `
    <div class="drawer-head" data-act="open-profile">${userAvatar(me, '', `style="${shameGlow(me)}"`)}<div class="ellipsis"><h3>${nameHTML(me)}${isOfficial(me) ? '<span class="badge-inline">رسمی</span>' : ''}${isAdminUser(me) ? '<span class="badge-inline">مدیر</span>' : ''}</h3><p class="ltr" style="text-align:right">ID ${esc(me.id)}</p><p class="wallet-line" id="drawer-wallet">${walletLineHTML(me)}</p></div></div>
    <div class="drawer-body">
      <button class="drawer-item" data-act="new-private">${icon('msg')}<span class="grow">پیام جدید</span></button>
      <button class="drawer-item" data-act="new-chat" data-type="group">${icon('users')}<span class="grow">گروه جدید</span></button>
      <button class="drawer-item" data-act="new-chat" data-type="channel">${icon('mega')}<span class="grow">کانال جدید</span></button>
      <div class="drawer-sep"></div>
      <button class="drawer-item" data-act="open-ai">${icon('spark')}<span class="grow">دستیار</span></button>
      <button class="drawer-item" data-act="open-wallet">${icon('wallet')}<span class="grow">کیف پول</span></button>
      <button class="drawer-item" data-act="open-folders">${icon('folder')}<span class="grow">پوشه‌ها</span></button>
      <div class="drawer-sep"></div>
      <button class="drawer-item" data-act="open-settings">${icon('settings')}<span class="grow">تنظیمات</span></button>
      <button class="drawer-item" data-act="open-un" data-id="${UN_CHANNEL}">${icon('globe')}<span class="grow">سازمان ملل</span></button>
      ${isAdminUser(me) ? `<button class="drawer-item accent" data-act="open-admin">${icon('shield')}<span class="grow">پنل مدیریت</span>${openReportsCount() ? `<span class="badge">${fa(openReportsCount())}</span>` : ''}</button>` : ''}
    </div>
    <div class="accounts"><div class="accounts-row" id="accounts-row"></div></div>`;
  renderDrawerAccounts();
}
function renderDrawerAccounts() {
  const row = $('#accounts-row'); if (!row) return;
  const sessions = sessionIds().filter(id => userById(id) && !isBanned(userById(id)));
  row.innerHTML = sessions.map(id => userAvatar(userById(id), '', `data-act="switch-account" data-id="${id}" title="${esc(userById(id).name)}" ${id === CUR ? 'data-cur="1"' : ''}`)).join('') + `<button class="add-acc" data-act="add-account" title="افزودن حساب">${icon('plus')}</button>`;
  $$('.avatar[data-act="switch-account"]', row).forEach(a => a.classList.toggle('cur', a.dataset.id === CUR));
}

/* ================= فهرست گفتگوها ================= */
function chatListFor(userId) {
  const items = [];
  for (const c of DB.chats) {
    if (!c.members.includes(userId)) continue;
    const msgs = visibleMsgs(c.id, userId);
    if (c.type === 'private' && !msgs.length && !uc(c.id, userId).pinnedAt) continue;
    items.push({ c, last: msgs[msgs.length - 1] || null, unread: unreadCount(c.id, userId), st: uc(c.id, userId) });
  }
  items.sort((a, b) => ((b.st.pinnedAt || 0) - (a.st.pinnedAt || 0)) || (((b.last && b.last.date) || b.c.created) - ((a.last && a.last.date) || a.c.created)));
  return items;
}
function previewOf(m, c) {
  if (!m) return c.type === 'private' ? '' : (c.about || '');
  const plain = t => stripMd(String(t || ''));
  if (m.svc) return plain(m.text);
  const me = m.senderId === CUR;
  const t = (m.fwd ? '↪ ' : '') + plain(m.text);
  if (c.type === 'private') return (me ? 'شما: ' : '') + t;
  return (me ? 'شما' : senderName(m, c)) + ': ' + t;
}
function renderChatList(filter) {
  const list = $('#chat-list'); if (!list) return;
  const q = (filter === undefined ? (($('#list-search') || {}).value || '') : filter).trim().toLowerCase();
  let items = chatListFor(CUR);
  const folder = state.folder ? foldersOf(CUR).find(f => f.id === state.folder) : null;
  if (folder) items = items.filter(it => folder.chats.includes(it.c.id));
  if (q) {
    items = items.filter(it => {
      const title = chatDisplayTitle(it.c).toLowerCase();
      const other = it.c.type === 'private' ? userById(it.c.members.find(m => m !== CUR)) : null;
      const nq = toEn(q);
      return title.includes(q) || !!q && title.replace(/\s+/g, '').includes(q.replace(/\s+/g, '')) || (other && nq && other.id.includes(nq));
    });
  }
  const top = nav.top();
  list.innerHTML = items.length ? items.map(it => {
    const active = top && top.page === 'chat' && top.id === it.c.id;
    const muted = !!it.st.muted;
    const time = it.last ? fmtDay(it.last.date) === 'امروز' ? fmtTime(it.last.date) : fmtDay(it.last.date) : '';
    return `<div class="chat-item ${active ? 'active' : ''}" data-act="open-chat" data-id="${it.c.id}">
      ${chatAvatar(it.c)}
      <div class="ci-main"><div class="ci-top"><span class="ci-name ellipsis">${esc(chatDisplayTitle(it.c))}${it.c.type !== 'private' ? (emblemHTML(null, it.c) || (it.c.sign ? ` <span class="sign">${it.c.sign}</span>` : '')) : (emblemHTML(userById(it.c.members.find(m => m !== CUR)), null))}${it.c.attacked && it.c.attacked.type === 'full' ? ' <span class="conq">🏆 فتح‌شده</span>' : it.c.attacked ? ' <span class="conq">' + ATTACKS[it.c.attacked.type].emoji + '</span>' : ''}</span><span class="ci-time">${time}</span></div>
      <div class="ci-bottom"><span class="ci-preview ellipsis ${it.last && it.last.svc ? 'muted-text' : ''}">${esc(previewOf(it.last, it.c))}</span>${it.st.pinnedAt ? icon('pin', 'pin-ic') : ''}${muted ? icon('mute', 'pin-ic') : ''}${mentionUnreadOf(it.c) ? '<span class="mention-badge" title="ریپلای یا منشن">@</span>' : ''}${it.unread ? `<span class="badge ${muted ? 'muted' : ''}">${fa(it.unread)}</span>` : ''}</div></div>
    </div>`;
  }).join('') : `<div class="empty">${icon(q ? 'search' : 'msg')}<div>${q ? 'نتیجه‌ای پیدا نشد' : 'هنوز گفتگویی نیست؛ از دکمهٔ + شروع کنید'}</div></div>`;
  observeEmblems(list);
}

function mentionUnreadOf(c) { try { return !!c && c.type !== 'private' && uc(c.id, CUR) && mentionTargets(c).some(m => m.date > (uc(c.id, CUR).readAt || 0)); } catch (e) { return false; } }
function chatItemMenu(c, x, y) {
  const me = userById(CUR), st = uc(c.id, CUR);
  const items = [{ icon: st.pinnedAt ? 'pin' : 'pin', label: st.pinnedAt ? 'حذف پین' : 'پین کردن', onClick: () => togglePin(c.id) }];
  items.push({ icon: st.muted ? 'vol' : 'mute', label: st.muted ? 'باصدا کردن' : 'بی‌صدا کردن', onClick: () => toggleMute(c.id) });
  if (unreadCount(c.id, CUR)) items.push({ icon: 'checkc', label: 'خوانده‌شده', onClick: () => { mutate(db => { const msgs = db.messages.filter(m => m.chatId === c.id); const mx = msgs.reduce((a, m) => Math.max(a, m.date), 0); db.uc[CUR][c.id] = db.uc[CUR][c.id] || {}; db.uc[CUR][c.id].readAt = mx; }); renderChatList(); } });
  if (visibleMsgs(c.id, CUR).length) items.push({ icon: 'trash', label: 'پاک کردن تاریخچه', danger: true, onClick: () => clearHistory(c) });
  if (c.type === 'group' && !(isSystemChat(c) && c.owner === CUR)) items.push('-', { icon: 'logout', label: 'ترک گروه', danger: true, onClick: () => leaveChat(c) });
  if (c.type === 'channel' && !isSystemChat(c)) {
    if (c.owner === CUR) items.push('-', { icon: 'trash', label: 'حذف کانال', danger: true, onClick: () => deleteChat(c) });
    else items.push('-', { icon: 'logout', label: 'لغو عضویت', danger: true, onClick: () => leaveChat(c) });
  }
  items.push('-', { icon: 'folder', label: 'پوشه‌ها', onClick: () => openFolderPicker(c.id) });
  if (c.type === 'private') items.push({ icon: 'trash', label: 'حذف گفتگو', danger: true, onClick: () => deletePrivate(c) });
  showMenu(items, x, y, `<div style="padding:6px 16px 8px;font-weight:700;font-size:14px">${esc(chatDisplayTitle(c))}</div>`);
}
function togglePin(chatId) {
  mutate(db => { const st = (db.uc[CUR][chatId] = db.uc[CUR][chatId] || {}); if (st.pinnedAt) delete st.pinnedAt; else st.pinnedAt = Date.now(); });
  renderChatList(); toast(uc(chatId, CUR).pinnedAt ? 'پین شد 📌' : 'پین برداشته شد');
}
function toggleMute(chatId) {
  mutate(db => { const st = (db.uc[CUR][chatId] = db.uc[CUR][chatId] || {}); st.muted = !st.muted; });
  renderChatList();
  const top = nav.top();
  if (top && (top.page === 'info' || top.page === 'settings')) nav.render();
  toast(uc(chatId, CUR).muted ? 'بی‌صدا شد 🔇' : 'باصدا شد 🔊');
}
async function clearHistory(c) {
  if (!await confirmDialog('پاک کردن تاریخچه', 'تاریخچهٔ این گفتگو فقط برای شما پاک می‌شود. ادامه می‌دهید؟', 'پاک کردن', true)) return;
  mutate(db => { db.uc[CUR][c.id] = db.uc[CUR][c.id] || {}; db.uc[CUR][c.id].clearedAt = Date.now(); });
  nav.render(); toast('تاریخچه پاک شد');
}
async function leaveChat(c) {
  if (isSystemChat(c) && c.owner === CUR) { toast('مدیر سایت نمی‌تواند گفتگوی رسمی سازمان ملل را ترک کند'); return; }
  const label = c.type === 'group' ? 'ترک گروه' : 'لغو عضویت';
  if (!await confirmDialog(label, c.type === 'group' && isSystemChat(c) ? 'گروه سازمان ملل را ترک می‌کنید. برای پیوستن دوباره، از اطلاعات کانال سازمان ملل گزینهٔ «پیوستن به گروه» را بزنید.' : `«${chatDisplayTitle(c)}» را ترک می‌کنید.`, label, true)) return;
  mutate(db => {
    const ch = db.chats.find(x => x.id === c.id);
    if (!ch || !ch.members.includes(CUR)) return false;
    const me = db.users.find(u => u.id === CUR);
    ch.members = ch.members.filter(x => x !== CUR); ch.admins = ch.admins.filter(x => x !== CUR);
    if (ch.owner === CUR) { const next = ch.admins[0] || ch.members[0]; if (next) ch.owner = next; }
    if (ch.type === 'group') addService(db, ch.id, `${me.name} گروه را ترک کرد`);
    if (!ch.members.length) { db.chats = db.chats.filter(x => x.id !== ch.id); db.messages = db.messages.filter(m => m.chatId !== ch.id); }
  });
  toast('ترک شد'); nav.reset([]);
}
async function deleteChat(c, fromAdmin) {
  if (isSystemChat(c)) { toast('گفتگوهای رسمی سازمان ملل قابل حذف نیستند'); return; }
  if (c.attacked && c.attacked.type === 'full' && Date.now() - c.attacked.at < 15 * DAY && CUR !== ADMIN_ID) { toast('این گروه فتح شده است؛ تا 15 روز جز مدیریت سایت هیچ‌کس نمی‌تواند آن را حذف کند'); return; }
  if (!await confirmDanger(`حذف ${c.type === 'group' ? 'گروه' : 'کانال'}`, `«${c.title}» برای همهٔ اعضا حذف می‌شود و قابل بازگشت نیست.`, 'ادامه', `حذف «${c.title}» برای همیشه انجام می‌شود و هیچ‌کس نمی‌تواند آن را بازگرداند. مطمئن هستید؟`)) return;
  mutate(db => { db.chats = db.chats.filter(x => x.id !== c.id); db.messages = db.messages.filter(m => m.chatId !== c.id); db.attacks = db.attacks.filter(a => a.chatId !== c.id); });
  toast('حذف شد');
  if (fromAdmin) { nav.render(); renderChatList(); } else nav.reset([]);
}
async function deletePrivate(c) {
  const o = userById(c.members.find(m => m !== CUR)); if (o && isOfficial(o)) { toast('حساب اعلان‌های جهان چهارم قابل حذف نیست'); return; }
  if (!await confirmDialog('حذف گفتگو', 'این گفتگو از فهرست شما حذف و تاریخچهٔ آن برای شما پاک می‌شود.', 'حذف', true)) return;
  mutate(db => { const st = (db.uc[CUR][c.id] = db.uc[CUR][c.id] || {}); st.clearedAt = Date.now(); delete st.pinnedAt; });
  toast('گفتگو حذف شد'); nav.reset([]);
}

/* ================= صفحهٔ گفتگو ================= */
const drafts = {};
function renderMainPane() {
  const pane = $('#main-pane'); if (!pane) return;
  closeOverlay();
  const top = nav.top();
  // حفظ پیش‌نویس پیام هنگام رفرش صفحهٔ گفتگو
  const oldPage = $('.chat-page', pane);
  const oldInput = oldPage && $('#composer-input', oldPage);
  if (oldInput && oldInput.value) drafts[oldPage.dataset.chat] = oldInput.value;
  const hadFocus = oldInput && document.activeElement === oldInput;
  if (!top) { pane.innerHTML = `<div class="page"><div class="empty" style="flex:1">${icon('globe')}<div style="font-size:20px;font-weight:800;color:var(--text)">جهان چهارم</div><div>از فهرست، یک گفتگو را انتخاب کنید یا گفتگوی جدیدی بسازید</div></div></div>`; return; }
  let html = '';
  try {
    switch (top.page) {
      case 'chat': html = pageChat(top.id); break;
      case 'info': html = pageInfo(top.id); break;
      case 'user': html = pageUser(top.id); break;
      case 'new': html = pageNew(top); break;
      case 'settings': html = pageSettings(top.sub); break;
      case 'admin': html = pageAdmin(top.tab); break;
      case 'wallet': html = pageWallet(); break;
      case 'folders': html = pageFolders(); break;
      case 'attacklog': html = pageAttackLog(top.id); break;
      case 'notif': html = notifPage(); break;
      case 'devices': html = devicesPage(); break;
      case 'blocked': html = blockedPage(); break;
      case 'emblems': html = pageEmblems(); break;
      default: html = `<div class="page"><div class="page-header"><button class="ibtn back root" data-act="back">${icon('back')}</button></div><div class="empty">صفحه پیدا نشد</div></div>`;
    }
  } catch (e) { console.error(e); html = `<div class="page"><div class="page-header"><button class="ibtn back root" data-act="back">${icon('back')}</button></div><div class="empty">مشکلی پیش آمد</div></div>`; }
  pane.innerHTML = html;
  afterRender(top);
  observeEmblems(pane);
  const np = $('.chat-page', pane);
  if (!np) replyTo = null;
  else {
    if (replyTo) { const rm = msgById(replyTo); if (!rm || rm.chatId !== np.dataset.chat) replyTo = null; }
    const inp = $('#composer-input', np);
    if (inp) {
      const d = drafts[np.dataset.chat];
      if (d) {
        inp.value = d;
        inp.dispatchEvent(new Event('input'));
        try { inp.setSelectionRange(d.length, d.length); } catch (e) { }
        if (hadFocus) inp.focus();
      }
      if (replyTo) showReplyPreview();
    } else replyTo = null;
  }
}
function backBtn(cls = '') { return `<button class="ibtn back ${cls}" data-act="back" aria-label="بازگشت">${icon('back')}</button>`; }
function pageChat(chatId) {
  const c = chatById(chatId);
  const me = userById(CUR);
  if (!c || (!c.members.includes(CUR) && !isAdminUser(me))) return `<div class="page"><div class="page-header">${backBtn('root')}</div><div class="empty">${icon('msg')}<div>این گفتگو دیگر وجود ندارد</div></div></div>`;
  const member = c.members.includes(CUR), canWrite = canPost(c, CUR);
  const rootCls = nav.stack.length === 1 ? 'root' : '';
  const s = getSettings(me);
  let composer = '';
  if (!member) composer = `<div class="composer-notice">🛡️ نمای مدیریت — شما عضو این گفتگو نیستید (فقط خواندنی)</div>`;
  else if (c.type === 'channel' && !canWrite) composer = `<div class="composer-notice">فقط مالک و مدیران می‌توانند در این کانال پست بگذارند</div>`;
  else if (isMuted(c, CUR)) composer = `<div class="composer-notice">🤐 شما در این گروه سکوت شده‌اید${c.mutes[CUR] < FOREVER ? ' تا ساعت ' + fmtTime(c.mutes[CUR]) : ''}</div>`;
  else if (c.locked && !canManage(c, CUR)) composer = `<div class="composer-notice">🔒 ارسال پیام در این گروه توسط مدیریت قفل شده است</div>`;
  else if (c.type === 'private') {
    const o = userById(c.members.find(m => m !== CUR));
    if (o && isOfficial(o)) composer = `<div class="composer-notice">📢 این حساب، مرکز اعلان‌های جهان چهارم است؛ پیام دریافت نمی‌کند</div>`;
    else if (o && blockedList(me).includes(o.id)) composer = `<div class="composer-notice">⛔ شما این کاربر را مسدود کرده‌اید؛ تا مسدودی را برندارید نمی‌توانید به او پیام بدهید</div>`;
    else if (o && !o.isAI && !privacyAllows(o, 'msg', CUR)) composer = `<div class="composer-notice">⛔ این کاربر اجازهٔ دریافت پیام از شما را ندارد</div>`;
    else if (!isAdminUser(me) && (me.restrict.msg || 0) > Date.now()) composer = `<div class="composer-notice">⛔ ارسال پیام شما توسط مدیریت سایت موقتاً محدود شده است</div>`;
  }
  if (!composer) {
    const aiChat = c.type === 'private' && c.members.includes(AI_ID);
    const limit = aiChat ? aiLimit(me) : '';
    composer = `<div class="reply-preview hidden" id="reply-preview"></div><div class="md-toolbar hidden" id="md-toolbar">${MD_TOOLS.map(([l, b, a, t]) => `<button type="button" class="md-tool" data-md="${b}" data-md-end="${a}" title="${t}">${l}</button>`).join('')}</div>
      <div class="composer"><button class="ibtn" data-act="md-toggle" title="قالب‌بندی (مارک‌داون)">${icon('spark', 'sm')}</button><textarea id="composer-input" rows="1" placeholder="${c.type === 'channel' ? 'پست جدید...' : 'پیام'}" maxlength="4000"></textarea><button class="ibtn" data-act="send-photo" title="ارسال عکس">${icon('image', 'sm')}</button><button class="ibtn" data-act="send-voice" title="پیام صوتی">${icon('vol', 'sm')}</button><button class="ibtn" data-act="send-file" title="ارسال فایل">${icon('file', 'sm')}</button><button class="ibtn" data-act="send-poll" title="نظرسنجی">${icon('poll', 'sm')}</button><button class="send" id="send-btn" data-act="send" disabled aria-label="ارسال">${icon('send', 'flip')}</button></div>${limit ? `<div class="composer-notice" id="ai-limit">${limit}</div>` : ''}`;
  }
  return `<div class="page chat-page" data-chat="${c.id}" data-q="">
    <div class="page-header">${backBtn(rootCls)}
      <div class="htitle" data-act="open-info" data-id="${c.id}">${chatAvatar(c, 'hd')}<div style="min-width:0"><h3 class="ellipsis">${esc(chatDisplayTitle(c))}${c.type !== 'private' ? (emblemHTML(null, c) || (c.sign ? ` <span class="sign">${c.sign}</span>` : '')) : emblemHTML(userById(c.members.find(m => m !== CUR)), null)}</h3><p class="ellipsis" id="chat-sub"></p></div></div>
      <button class="ibtn" data-act="chat-search" aria-label="جست‌وجو">${icon('search')}</button>
      <button class="ibtn" data-act="chat-more" aria-label="بیشتر">${icon('more')}</button>
    </div>
    <div id="attack-head">${attackLabelHTML(c)}</div>
    ${me.shameUntil > Date.now() ? `<div class="shame-banner">💔 شما لقب <b>«شکست خورده»</b> را تا ساعت ${fmtTime(me.shameUntil)} دارید و تا ${fmtTime(me.attackBanUntil)} نمی‌توانید حمله کنید.</div>` : ''}
    <div class="search-bar hidden" id="chat-search-bar"><div class="search-wrap">${icon('search', 'sm')}<input id="chat-search" placeholder="جست‌وجو در گفتگو" autocomplete="off"></div><button class="ibtn" data-act="chat-search-close">${icon('close')}</button></div>
    <div id="pinned-slot"></div>
    <div id="attack-slot"></div>
    <div class="msgs" id="msgs" data-bg="${s.powerSave ? 'plain' : s.bg}" ${s.bgImage && !s.powerSave ? `style="background-image:url('${s.bgImage}');background-size:cover"` : ''}></div>
    <button class="mention-btn hidden" id="mention-btn" data-act="mention-next" aria-label="پرش به منشن‌ها"><span class="mb-ic">@</span><span class="mb-count"></span></button>
    <button class="scroll-bottom hidden" id="scroll-btn" data-act="scroll-bottom">${icon('chev', 'flip')}<span class="badge hidden"></span></button>
    ${composer}
  </div>`;
}
function chatSubtitle(c) {
  if (DB.typing[c.id] && !getSettings(userById(CUR)).powerSave) return 'در حال نوشتن...';
  if (c.shieldUntil > Date.now()) return '🛡️ سپر فعال · ' + fmtTime(c.shieldUntil) + ' تا';
  if (c.type === 'private') {
    const o = userById(c.members.find(m => m !== CUR));
    if (!o) return '';
    if (isOfficial(o) || isOnline(o)) return 'آنلاین';
    return getSettings(o).lastSeen ? fmtSeen(o.lastSeen) : 'آخرین بازدید مخفی شده';
  }
  if (c.type === 'channel') return fa(c.members.length) + ' مشترک';
  const online = c.members.filter(m => isOnline(userById(m))).length;
  return fa(c.members.length) + ' عضو' + (online ? '، ' + fa(online) + ' آنلاین' : '');
}
function statusHTML(m, c) {
  if (m.senderId !== CUR || c.type === 'channel') return '';
  const others = c.members.filter(x => x !== CUR);
  const read = c.type === 'private' ? others.some(o => (m.readBy || []).includes(o)) : (others.length > 0 && others.every(o => (m.readBy || []).includes(o)));
  return `<span class="status ${read ? 'read' : ''}">${icon(read ? 'dcheck' : 'check')}</span>`;
}
function msgsHTML(c, q, commentsOf) {
  const all = visibleMsgs(c.id, CUR).filter(m => commentsOf ? m.commentTo === commentsOf : !m.commentTo);
  const list = q ? all.filter(m => !m.svc && (m.text || '').toLowerCase().includes(q.toLowerCase())) : all;
  if (!list.length) return `<div class="empty" style="margin-top:40px">${icon('msg')}<div>${q ? 'نتیجه‌ای پیدا نشد' : (c.type === 'channel' ? 'هنوز پستی وجود ندارد' : 'هنوز پیامی نیست؛ اولین پیام را بفرستید')}</div></div>`;
  let html = '', lastDay = 0;
  list.forEach((m, idx) => {
    const day = startOfDay(new Date(m.date));
    if (day !== lastDay) { html += `<div class="day-sep"><span>${fmtDay(m.date)}</span></div>`; lastDay = day; }
    if (m.svc) { html += `<div class="svc-msg"><span>${esc(m.text)}</span></div>`; return; }
    const mine = m.senderId === CUR;
    const next = list[idx + 1];
    const tail = !next || next.svc || startOfDay(new Date(next.date)) !== day || (next.senderId === CUR) !== mine;
    const senderU = userById(m.senderId);
    let body;
    if (m.poll) body = pollHTML(m);
    else if (m.photo) body = `<img class="msg-photo" src="${m.photo}" data-act="view-photo" alt="عکس">` + (m.text ? `<span class="text">${mdToHtml(m.text)}</span>` : '');
    else if (m.voice) body = (typeof renderVoice === 'function' ? renderVoice(m) : '🎙️ پیام صوتی') + (m.text ? `<span class="text">${mdToHtml(m.text)}</span>` : '');
    else if (m.file) body = (typeof renderFile === 'function' ? renderFile(m) : '📎 فایل') + (m.text ? `<span class="text">${mdToHtml(m.text)}</span>` : '');
    else if (q) { let t = linkify(m.text); t = t.replace(new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<span class="hl">$1</span>'); body = `<span class="text">${t}</span>`; }
    else body = `<span class="text">${mdToHtml(m.text)}</span>`;
    let reply = '';
    if (m.replyTo) {
      const o = msgById(m.replyTo);
      const atName = o && o.senderId === CUR && userById(CUR) ? stripMd(userById(CUR).name) : '';
      reply = `<div class="reply" data-act="jump-msg" data-id="${m.replyTo}">${atName ? `<span class="rp-at">@${esc(atName)}</span>` : `<b>${esc(o && o.senderId !== 'system' ? (o.senderId === CUR ? 'شما' : senderName(o, c)) : 'پیام')}</b>`}<span>${esc(o ? stripMd(o.photo && !o.text ? 'عکس' : o.voice && !o.text ? 'پیام صوتی' : o.file && !o.text ? 'فایل' : o.text) : 'پیام اصلی حذف شده است')}</span></div>`;
    }
    const commentsOn = c.type === 'channel' && c.comments && !commentsOf;
    const nComments = commentsOn ? (m.cc != null ? m.cc : chatMsgs(c.id).filter(x => x.commentTo === m.id).length) : 0;
    const comments = commentsOn ? `<button class="comments-btn" data-act="open-comments" data-id="${m.id}">${icon('msg', 'sm')} ${nComments ? fa(nComments) + ' نظر' : 'نظر بدهید'}</button>` : '';
    const meta = `<span class="meta">${c.type === 'channel' ? `<span class="views">${icon('eye')}${fa(m.viewCount != null ? m.viewCount : (m.views || []).length)}</span>` : statusHTML(m, c)}${m.editDate ? '<span class="edited">ویرایش‌شده</span>' : ''}<span>${fmtTime(m.date)}</span></span>`;
    const title = chatTitle(c, m.senderId);
    const sender = c.type === 'group' && !mine && senderU ? `<span class="sender" data-act="open-user" data-id="${m.senderId}" style="color:${title ? title.color : AV_COLORS[Array.from(senderName(m, c)).reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_COLORS.length]}">${esc(senderU.name)}${emblemHTML(senderU, null)}${title ? ` <span class="utitle">«${esc(title.text)}»</span>` : ''}${rankBadgeHTML(senderU)}${shameBadgeHTML(senderU)}</span>` : '';
    const fwd = m.fwd ? `<span class="fwd">↪ ارسال‌شده از ${esc(m.fwd)}</span>` : '';
    const avatar = c.type === 'group' && !mine ? `<div class="msg-avatar ${tail ? 'show' : ''}" data-act="open-user" data-id="${m.senderId}">${tail ? userAvatarVisible(senderU, CUR, 'xs', `style="${shameGlow(senderU)}"`) : ''}</div>` : '';
    html += `<div class="msg-row ${mine ? 'out' : 'in'} ${tail ? 'tail' : ''}" data-mid="${m.id}">${avatar}<div class="bubble">${reply}${sender}${fwd}${body}${comments}${meta}${reactionsHTML(m)}</div></div>`;
  });
  return html;
}
function reactionsHTML(m) {
  const r = m.reactions;
  if (!r) return '';
  const keys = Object.keys(r).filter(k => r[k] && r[k].length);
  if (!keys.length) return '';
  return `<div class="reactions">${keys.map(k => `<button class="react-chip ${r[k].includes(CUR) ? 'on' : ''}" data-act="react" data-mid="${m.id}" data-e="${k}"><span>${k}</span><b>${fa(r[k].length)}</b></button>`).join('')}</div>`;
}
function toggleReaction(m, emoji) {
  mutate(db => {
    const x = db.messages.find(y => y.id === m.id); if (!x) return false;
    x.reactions = x.reactions || {};
    Object.keys(x.reactions).forEach(k => { if (k !== emoji) x.reactions[k] = x.reactions[k].filter(u => u !== CUR); });
    const arr = x.reactions[emoji] || (x.reactions[emoji] = []);
    if (arr.includes(CUR)) x.reactions[emoji] = arr.filter(u => u !== CUR); else arr.push(CUR);
    Object.keys(x.reactions).forEach(k => { if (!x.reactions[k].length) delete x.reactions[k]; });
  });
  refreshChat(m.chatId);
}
function openReactionPicker(m) {
  const emojis = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🎉', '👏', '💡', '🙏', '🥰', '🤝', '😡', '🤯', '⭐', '🫡'];
  const md = modal({ title: 'واکنش', body: `<div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;padding:6px 0">${emojis.map(e => `<button class="react-pick" data-e="${e}">${e}</button>`).join('')}</div>`, buttons: [{ label: 'لغو', onClick: () => { } }] });
  $$('[data-e]', md.wrap).forEach(b => b.onclick = () => { md.close(); toggleReaction(m, b.dataset.e); });
}
function pinnedBarHTML(c) {
  if (!c.pinned) return '';
  const m = msgById(c.pinned);
  if (!m || m.svc || !msgIsVisibleFor(m, CUR)) return '';
  return `<div class="pinned-bar" data-act="jump-msg" data-id="${m.id}">${icon('pin', 'sm')}<div class="pb-text"><b>پیام پین‌شده</b><span class="ellipsis">${esc(m.senderId === CUR ? 'شما' : senderName(m, c))}: ${esc(m.text)}</span></div>${canPin(c, CUR) ? `<button class="ibtn" data-act="unpin-msg" data-id="${c.id}" aria-label="برداشتن پین">${icon('close', 'sm')}</button>` : ''}</div>`;
}
function canPin(c, userId) { return c.type !== 'private' && c.members.includes(userId) && (c.owner === userId || c.admins.includes(userId)); }
async function pinMsg(m, c) {
  mutate(db => { const ch = db.chats.find(x => x.id === c.id); if (!ch) return; ch.pinned = ch.pinned === m.id ? null : m.id; if (ch.pinned && ch.type === 'group') { const me = db.users.find(u => u.id === CUR); addService(db, c.id, `${me.name} یک پیام را پین کرد`); } });
  refreshChat(m.chatId); toast(c.pinned === m.id ? 'پین پیام برداشته شد' : 'پیام پین شد 📌');
}
function msgIsVisibleFor(m, userId) { const c = uc(m.chatId, userId).clearedAt || 0; return m.date > c; }
function renderMsgs() {
  const page = $('.chat-page'); if (!page) return;
  const c = chatById(page.dataset.chat); if (!c) return;
  const el = $('#msgs'); if (!el) return;
  const keep = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  const oldH = el.scrollHeight, oldTop = el.scrollTop;
  el.innerHTML = msgsHTML(c, page.dataset.q);
  if (keep) el.scrollTop = el.scrollHeight; else el.scrollTop = oldTop + (el.scrollHeight - oldH);
  updateScrollBtn();
}
function refreshChat(chatId) { const t = nav.top(); if (t && t.page === 'chat' && t.id === chatId) renderOpenChat(); else renderChatList(); }
function renderOpenChat() {
  const page = $('.chat-page'); if (!page) return;
  const c = chatById(page.dataset.chat);
  if (!c) { nav.pop(); return; }
  const sub = $('#chat-sub'); if (sub) sub.textContent = chatSubtitle(c);
  const slot = $('#pinned-slot'); if (slot) slot.innerHTML = pinnedBarHTML(c);
  renderMsgs();
  if ($('#attack-slot')) renderAttackBar();
  const ah = $('#attack-head'); if (ah) ah.innerHTML = attackLabelHTML(c);
  updateMentionBtn();
  onChatVisible();
}
function updateScrollBtn() {
  const el = $('#msgs'), btn = $('#scroll-btn');
  if (!el || !btn) return;
  const far = el.scrollHeight - el.scrollTop - el.clientHeight > 300;
  btn.classList.toggle('hidden', !far);
  updateMentionBtn();
  const b = $('span', btn), n = unreadCount(el.closest('.page').dataset.chat, CUR);
  b.classList.toggle('hidden', !n); b.textContent = fa(n);
}
function onChatVisible() {
  const top = nav.top();
  if (!top || top.page !== 'chat') return;
  if (window.innerWidth < 900 && $('#app').dataset.view !== 'main') return;
  const c = chatById(top.id); if (!c) return;
  if (uc(top.id, CUR).readAt !== undefined || visibleMsgs(top.id, CUR).length) markRead(top.id, CUR);
  renderChatList();
}
function msgMenu(m, c, x, y) {
  const mine = m.senderId === CUR;
  const items = [];
  if (canPost(c, CUR)) items.push({ icon: 'reply', label: 'پاسخ', onClick: () => startReply(m) });
  if (c.members.includes(CUR)) items.push({ icon: 'heart', label: 'واکنش', onClick: () => openReactionPicker(m) });
  items.push({ icon: 'copy', label: 'کپی', onClick: () => copyText(m.text) });
  if (canPin(c, CUR)) items.push({ icon: 'pin', label: c.pinned === m.id ? 'برداشتن پین پیام' : 'پین کردن پیام', onClick: () => pinMsg(m, c) });
  items.push({ icon: 'fwd', label: 'ارسال به...', onClick: () => openForward(m) });
  if (canEditMsg(c, CUR, m)) items.push({ icon: 'edit', label: 'ویرایش', onClick: () => editMsg(m) });
  const canReport = !mine && m.senderId !== 'system' && !isSystemChat(c) && !isProtectedChat(c) && m.senderId !== OFFICIAL_ID;
  if (canDeleteMsg(c, CUR, m) || (c.type === 'private' && m.senderId === OFFICIAL_ID && m.notif)) items.push('-', { icon: 'trash', label: m.notif ? 'حذف اعلان' : 'حذف', danger: true, onClick: () => deleteMsg(m, c) });
  if (canReport) items.push({ icon: 'flag', label: 'گزارش', danger: true, onClick: () => reportMsg(m, c) });
  showMenu(items, x, y);
}
let replyTo = null;
function startReply(m) { replyTo = m.id; showReplyPreview(); const i = $('#composer-input'); if (i) i.focus(); }
function showReplyPreview() {
  const m = msgById(replyTo);
  const pv = $('#reply-preview');
  if (!m || !pv) { replyTo = null; if (pv) pv.classList.add('hidden'); return; }
  const c = chatById(m.chatId);
  pv.classList.remove('hidden');
  pv.innerHTML = `<div class="bar"></div><div class="rp-text"><b>${esc(m.senderId === CUR ? 'شما' : senderName(m, c))}</b><span class="ellipsis">${esc(m.text)}</span></div><button class="ibtn" data-act="cancel-reply">${icon('close', 'sm')}</button>`;
}
function cancelReply() { replyTo = null; const pv = $('#reply-preview'); if (pv) pv.classList.add('hidden'); }
async function editMsg(m) {
  const v = await promptDialog('ویرایش پیام', '', { value: m.text, multiline: true, okLabel: 'ذخیره' });
  if (v === null) return;
  if (!v) { toast('متن پیام خالی است'); return; }
  mutate(db => { const x = db.messages.find(y => y.id === m.id); if (x) { x.text = v; x.editDate = Date.now(); } });
  refreshChat(m.chatId);
  toast('ویرایش شد ✓');
}
async function deleteMsg(m, c) {
  if (!await confirmDialog('حذف پیام', 'این پیام حذف می‌شود.', 'حذف', true)) return;
  mutate(db => { db.messages = db.messages.filter(x => x.id !== m.id); db.reports.forEach(r => { if (r.msgId === m.id) r.status = 'resolved'; }); });
  refreshChat(m.chatId);
  toast('حذف شد');
}
async function reportMsg(m, c) {
  const reasons = ['هرزنامه یا تبلیغ', 'توهین یا آزار', 'محتوای نامناسب', 'جعل هویت یا کلاهبرداری', 'مورد دیگر'];
  let reason = null;
  await new Promise(res => {
    const body = reasons.map((r, i) => `<button class="row" data-r="${i}" style="padding:10px 4px"><span class="r-title">${r}</span></button>`).join('');
    const md = modal({ title: 'دلیل گزارش را انتخاب کنید', body: `<div>${body}</div>`, buttons: [{ label: 'لغو', onClick: () => res() }], onClose: () => res() });
    $$('[data-r]', md.wrap).forEach(b => b.onclick = () => { reason = reasons[+b.dataset.r]; md.close(); res(); });
  });
  if (!reason) return;
  const desc = await new Promise(res => {
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    const md = modal({ title: 'توضیحات (اختیاری)', body: `<p class="muted-text" style="margin:0 0 6px">اگر توضیحی دارید بنویسید؛ مستقیماً به مدیریت می‌رسد.</p><textarea class="input" id="rp-desc" rows="3" maxlength="500" placeholder="توضیحات…"></textarea>`, buttons: [{ label: 'لغو', onClick: () => fin(null) }, { label: 'ارسال گزارش', cls: 'danger', onClick: w => fin(w.querySelector('#rp-desc').value.trim()) }], onClose: () => fin(null) });
    setTimeout(() => $('#rp-desc', md.wrap).focus(), 50);
  });
  if (desc === null) return;
  mutate(db => {
    db.reports.push({ id: uid('r'), type: 'message', reporterId: CUR, chatId: c.id, msgId: m.id, msgText: m.text, targetId: m.senderId, reason, desc, date: Date.now(), status: 'open' });
    notifyAdmin(db, `🚩 **گزارش جدید**\nدلیل: ${reason}\nاز: ${userById(CUR).name} (${fa(CUR)})\nگفتگو: ${c.type === 'private' ? 'خصوصی' : c.title}\nپیام: ${stripMd(m.text).slice(0, 120)}${desc ? '\nتوضیح: ' + desc.slice(0, 200) : ''}`);
  });
  toast('گزارش شما برای مدیریت ارسال شد ✓');
}
function notifyAdmin(db, text) {
  let pc = db.chats.find(x => x.type === 'private' && x.members.length === 2 && x.members.includes(OFFICIAL_ID) && x.members.includes(ADMIN_ID));
  if (!pc) { db.chats.push(pc = { id: 'c' + (++db.seq), type: 'private', title: '', members: [OFFICIAL_ID, ADMIN_ID], admins: [], owner: null, created: Date.now() }); }
  addMsg(db, pc.id, OFFICIAL_ID, text);
}
function openForward(m) {
  const targets = [];
  DB.users.forEach(u => { if (u.id !== CUR) targets.push({ kind: 'user', u }); });
  DB.chats.forEach(c => { if (c.type !== 'private' && canPost(c, CUR)) targets.push({ kind: 'chat', c }); });
  const srcChat = chatById(m.chatId);
  const label = m.fwd || ((m.senderId === CUR ? 'شما' : senderName(m, srcChat)) + (srcChat && srcChat.type !== 'private' ? ' — ' + srcChat.title : ''));
  const body = `<div style="max-height:50vh;overflow-y:auto;margin:0 -8px">${targets.map((t, i) => `<button class="user-pick" data-f="${i}">${t.kind === 'user' ? userAvatar(t.u) : chatAvatar(t.c)}<div class="up-main"><b>${esc(t.kind === 'user' ? t.u.name : t.c.title)}</b><span>${t.kind === 'user' ? (isOfficial(t.u) ? 'حساب رسمی' : 'ID ' + fa(t.u.id)) : (t.c.type === 'group' ? 'گروه' : 'کانال')}</span></div>${icon('fwd', 'sm flip')}</button>`).join('')}</div>`;
  const md = modal({ title: 'ارسال به...', body, buttons: [{ label: 'لغو', onClick: () => { } }] });
  $$('[data-f]', md.wrap).forEach(b => b.onclick = () => {
    const t = targets[+b.dataset.f];
    const chatId = t.kind === 'user' ? ensurePrivateChat(CUR, t.u.id) : t.c.id;
    sendMsg(chatId, CUR, m.text, { fwd: label });
    md.close();
    toast('ارسال شد ✓');
    renderChatList();
    if (nav.top() && nav.top().page === 'chat' && nav.top().id === chatId) renderOpenChat();
    if (t.kind === 'user' && isOfficial(t.u)) scheduleOfficialReply(chatId, m.text);
  });
}
function openChatMenu(c, x, y) {
  const st = uc(c.id, CUR), member = c.members.includes(CUR);
  const items = [{ icon: 'info', label: 'اطلاعات', onClick: () => nav.push({ page: 'info', id: c.id }) }, { icon: 'search', label: 'جست‌وجو', onClick: () => toggleChatSearch(true) }];
  if (member) {
    items.push('-', { icon: 'pin', label: st.pinnedAt ? 'حذف پین' : 'پین کردن', onClick: () => togglePin(c.id) }, { icon: st.muted ? 'vol' : 'mute', label: st.muted ? 'باصدا کردن' : 'بی‌صدا کردن', onClick: () => toggleMute(c.id) });
    if (visibleMsgs(c.id, CUR).length) items.push({ icon: 'trash', label: 'پاک کردن تاریخچه', danger: true, onClick: () => clearHistory(c) });
    if (c.type === 'group' && !(isSystemChat(c) && c.owner === CUR)) items.push('-', { icon: 'logout', label: 'ترک گروه', danger: true, onClick: () => leaveChat(c) });
    if (c.type === 'channel' && !isSystemChat(c)) items.push('-', c.owner === CUR ? { icon: 'trash', label: 'حذف کانال', danger: true, onClick: () => deleteChat(c) } : { icon: 'logout', label: 'لغو عضویت', danger: true, onClick: () => leaveChat(c) });
    if (c.type === 'group' && member && !isSystemChat(c)) items.push('-', { icon: 'swords', label: 'حمله', danger: true, onClick: () => openAttackPicker(c.id) }, { icon: 'shield', label: (c.shieldUntil || 0) > Date.now() ? 'سپر (غیرفعال)' : 'سپر', onClick: () => toggleShield(c.id) }, { icon: 'book', label: 'کتبیهٔ حمله‌ها', onClick: () => nav.push({ page: 'attacklog', id: c.id }) });
    if (c.type === 'private') {
      const o = userById(c.members.find(m => m !== CUR));
      const isNotifChat = o && isOfficial(o);
      if (o && !isNotifChat && !o.isAI) items.push('-', { icon: 'stop', label: blockedList(userById(CUR)).includes(o.id) ? 'رفع مسدودی' : 'مسدود کردن', danger: !blockedList(userById(CUR)).includes(o.id), onClick: () => toggleBlock(o.id) });
      if (!isNotifChat) items.push({ icon: 'trash', label: 'حذف گفتگو', danger: true, onClick: () => deletePrivate(c) });
      if (isNotifChat) items.push({ icon: 'bell', label: 'تنظیم اعلانات', onClick: () => nav.push({ page: 'notif' }) });
    }
  }
  showMenu(items, x, y);
}
function toggleChatSearch(on) {
  const bar = $('#chat-search-bar'); if (!bar) return;
  bar.classList.toggle('hidden', !on);
  const page = $('.chat-page');
  if (!on) { page.dataset.q = ''; $('#chat-search').value = ''; renderMsgs(); return; }
  const inp = $('#chat-search');
  inp.focus();
  inp.oninput = () => { page.dataset.q = inp.value.trim(); renderMsgs(); };
}
function doSend(extra) {
  if (window.JC_DEBUG) console.log('DOSEND', 'val=', ($('#composer-input') || {}).value, 'chat=', ($('.chat-page') || {}).dataset ? $('.chat-page').dataset.chat : null, 'CUR=', CUR);
  const inp = $('#composer-input');
  const text = inp ? inp.value.trim() : '';
  if (!text && !(extra && (extra.photo || extra.poll || extra.voice || extra.file))) return;
  const chatId = $('.chat-page').dataset.chat;
  const c = chatById(chatId);
  if (!canPost(c, CUR)) { toast('ارسال پیام در این گفتگو ممکن نیست'); return; }
  if (c.type === 'private' && c.members.includes(OFFICIAL_ID)) { toast('حساب جهان چهارم پیام دریافت نمی‌کند'); return; }
  if (c.type === 'private') { const o = userById(c.members.find(m => m !== CUR)); if (o && blockedList(userById(CUR)).includes(o.id)) { toast('ابتدا مسدودی این کاربر را بردارید'); return; } }
  const me = userById(CUR);
  if (!isAdminUser(me) && (me.restrict.msg || 0) > Date.now()) { toast('ارسال پیام شما توسط مدیریت محدود شده است'); return; }
  if (c.type === 'private') {
    const o = userById(c.members.find(m => m !== CUR));
    if (o && !o.isAI && !privacyAllows(o, 'msg', CUR)) { toast('این کاربر اجازهٔ پیام دادن به او را نداده است'); return; }
    if (o && o.isAI) { const lim = aiLimit(me); if (lim) { toast(lim); return; } }
  }
  const ex = Object.assign({}, extra || {});
  const wasReply = replyTo ? msgById(replyTo) : null;
  if (wasReply) ex.replyTo = wasReply.id;
  cancelReply();
  if (inp) { inp.value = ''; delete drafts[chatId]; inp.style.height = 'auto'; $('#send-btn').disabled = true; }
  let isCmd = false;
  if (c.type === 'group' && c.members.includes(AI_ID) && text && (userRole(c, CUR) || isAdminUser(me))) {
    isCmd = mutate(db => {
      const ch = db.chats.find(x => x.id === chatId); if (!ch) return false;
      const rm = wasReply ? db.messages.find(y => y.id === wasReply.id) : null;
      const tmp = { id: 'tmp', chatId, senderId: CUR, text, svc: false };
      if (tryCommand(db, ch, tmp, rm)) { addMsg(db, chatId, CUR, text); return true; }
      return false;
    });
  }
  if (!isCmd) {
    sendMsg(chatId, CUR, text || '', ex);
    if (c.type === 'group') { mutate(db => onAttackMessage(db, chatId, CUR, text)); tryEarn(chatId); }
    if (c.type === 'private' && c.members.includes(OFFICIAL_ID)) scheduleOfficialReply(chatId, text);
    if (c.type === 'private' && c.members.includes(AI_ID)) scheduleAIReply(chatId, text);
  }
  refreshChat(chatId); renderChatList(); renderDrawer(); ensureAttackTimer();
  if (inp) inp.focus();
}
/* ================= اطلاعات گفتگو / کاربر ================= */
function pageInfo(chatId) {
  const c = chatById(chatId);
  if (!c) return `<div class="page"><div class="page-header">${backBtn()}</div><div class="empty">پیدا نشد</div></div>`;
  const st = uc(c.id, CUR), msgs = visibleMsgs(c.id, CUR).filter(m => !m.commentTo);
  const me = userById(CUR);
  if (c.type === 'private') {
    const o = userById(c.members.find(m => m !== CUR));
    if (!o) return `<div class="page"><div class="page-header">${backBtn()}</div><div class="empty">کاربر حذف شده است</div></div>`;
    const online = isOnline(o);
    const showId = visibleUser(o, CUR, 'id'), showBio = visibleUser(o, CUR, 'bio');
    return `<div class="page"><div class="page-header">${backBtn()}</div><div class="scroll-page">
      <div class="info-hero">${userAvatarVisible(o, CUR, 'xl', `style="${shameGlow(o)}"`)}<h2>${nameHTML(o, null)}${isOfficial(o) ? ' <span class="badge-inline">رسمی</span>' : ''}${o.isAI ? ' <span class="badge-inline">دستیار</span>' : ''}</h2><p>${online ? 'آنلاین' : (getSettings(o).lastSeen && o.lastSeen ? esc(fmtSeen(o.lastSeen)) : 'آخرین بازدید مخفی شده')}</p>${showBio && o.bio ? `<p style="margin-top:10px;color:var(--text)">${esc(o.bio)}</p>` : ''}${showId && !o.isAI && !isOfficial(o) ? `<button class="id-chip ltr" data-act="copy-id" data-id="${o.id}">${icon('hash', 'sm')} ID ${esc(o.id)} ${icon('copy', 'sm')}</button>` : ''}</div>
      <div class="info-stats"><div><b>${fa(msgs.length)}</b>پیام</div><div><b>${fmtDay(c.created || Date.now())}</b>شروع گفتگو</div></div>
      <div class="section card">
        <div class="row"><span class="ic-wrap">${icon(st.muted ? 'belloff' : 'bell')}</span><div class="r-main"><span class="r-title">اعلان‌ها</span></div><label class="switch"><input type="checkbox" data-set="mute" ${st.muted ? '' : 'checked'}><span class="track"></span><span class="thumb"></span></label></div>
        ${isOfficial(o) ? `<div class="row" data-act="help-official"><span class="ic-wrap">${icon('spark')}</span><div class="r-main"><span class="r-title">راهنمای جهان چهارم</span><span class="r-sub">سؤالت را از دستیار هوشمند بپرس</span></div>${icon('chev', 'sm chev')}</div>` : ''}
        ${o.isAI ? `<div class="row" data-act="help-official"><span class="ic-wrap">${icon('book')}</span><div class="r-main"><span class="r-title">دربارهٔ دستیار</span><span class="r-sub">سقف پیام: ${fa(DB.site.aiPerMin)} در دقیقه، ${fa(DB.site.aiPerDay)} در روز${isAdminUser(me) ? ' (برای شما نامحدود)' : ''}</span></div></div>` : ''}
        ${isAdminUser(me) && !o.isAI && !isOfficial(o) ? `<div class="row" data-act="ghost-user" data-id="${o.id}"><span class="ic-wrap">${icon('ghost')}</span><div class="r-main"><span class="r-title">ورود روح به این حساب</span><span class="r-sub">فقط مدیر سایت</span></div></div>` : ''}
      </div>
      <div class="section card"><button class="row danger" data-act="del-private" data-id="${c.id}"><span class="ic-wrap">${icon('trash')}</span><div class="r-main"><span class="r-title">حذف گفتگو</span></div></button></div>
    </div></div>`;
  }
  const member = c.members.includes(CUR), manage = canManage(c, CUR);
  const isOwner = c.owner === CUR, canEdit = hasPerm(c, CUR, 'editChat');
  const members = c.members.map(userById).filter(Boolean).sort((a, b) => (c.owner === b.id) - (c.owner === a.id) || (c.admins.includes(b.id) - c.admins.includes(a.id)) || a.created - b.created);
  const online = members.filter(isOnline).length;
  const hideList = c.hiddenMembers && !manage;
  const showMembers = c.type === 'channel' ? manage : !hideList;
  const label = c.type === 'channel' ? 'مشترکان' : 'اعضا';
  return `<div class="page"><div class="page-header">${backBtn()}</div><div class="scroll-page">
    <div class="info-hero">${chatAvatar(c, 'xl')}${canEdit ? `<button class="ibtn hero-cam" data-act="edit-photo" data-id="${c.id}" title="تغییر عکس">${icon('camera', 'sm')}</button>` : ''}<h2>${esc(c.title)}${emblemHTML(null, c) || (c.sign ? ` <span class="sign">${esc(c.sign)}</span>` : '')}${isSystemChat(c) ? ' <span class="badge-inline">رسمی</span>' : ''}</h2><p>${esc(c.about || '')}</p>
      <div style="margin-top:8px">${attackLabelHTML(c)}${(c.shieldUntil || 0) > Date.now() ? '<div class="shield-label">🛡️ سپر فعال تا ' + fmtTime(c.shieldUntil) + '</div>' : ''}</div>
      ${member ? `<button class="id-chip ltr" data-act="copy-link" data-id="${c.id}" style="margin-top:8px">${icon('link', 'sm')} <span class="ltr">${esc(linkURL(c.link))}</span> ${icon('copy', 'sm')}</button>` : ''}</div>
    <div class="info-stats"><div><b>${fa(memberCountOf(c))}</b>${c.type === 'channel' ? 'مشترک' : 'عضو'}</div><div><b>${fa(c.onlineCount != null ? c.onlineCount : online)}</b>آنلاین</div<div><b>${fa(msgs.length)}</b>${c.type === 'channel' ? 'پست' : 'پیام'}</div></div>
    ${c.id === UN_CHANNEL && !isMember(chatById(UN_GROUP), CUR) ? `<div class="card" style="margin-top:10px"><button class="row" data-act="join-un-group">${icon('users')}<div class="r-main"><span class="r-title">پیوستن به گروه سازمان ملل</span><span class="r-sub">گفت‌وگوی آزاد اعضای جهان چهارم</span></div>${icon('chev', 'sm chev')}</button></div>` : ''}
    <div class="section card" style="margin-top:10px">
      ${member ? `<div class="row"><span class="ic-wrap">${icon(st.muted ? 'belloff' : 'bell')}</span><div class="r-main"><span class="r-title">اعلان‌ها</span></div><label class="switch"><input type="checkbox" data-set="mute" ${st.muted ? '' : 'checked'}><span class="track"></span><span class="thumb"></span></label></div>` : ''}
      ${msgs.length ? `<button class="row" data-act="clear-history" data-id="${c.id}">${icon('trash')}<div class="r-main"><span class="r-title">پاک کردن تاریخچه</span></div></button>` : ''}
      ${canEdit ? `<button class="row" data-act="edit-chat" data-id="${c.id}">${icon('edit')}<div class="r-main"><span class="r-title">ویرایش نام</span></div></button><button class="row" data-act="edit-about" data-id="${c.id}">${icon('file')}<div class="r-main"><span class="r-title">ویرایش توضیحات</span></div></button>` : ''}
      ${canEdit && c.type === 'channel' ? `<button class="row" data-act="edit-sign" data-id="${c.id}">${icon('spark')}<div class="r-main"><span class="r-title">نماد کانال</span><span class="r-sub">نماد متحرک کنار نام کانال</span></div></button>` : ''}
      ${c.type === 'channel' && isOwner ? `<div class="row"><span class="ic-wrap">${icon('msg')}</span><div class="r-main"><span class="r-title">نظرات روی پست‌ها</span><span class="r-sub">مشترکان بتوانند زیر هر پست نظر بدهند</span></div><label class="switch"><input type="checkbox" data-set="comments" ${c.comments ? 'checked' : ''}><span class="track"></span><span class="thumb"></span></label></div>` : ''}
      ${c.type === 'group' && isOwner ? `<div class="row"><span class="ic-wrap">${icon('eyeoff')}</span><div class="r-main"><span class="r-title">مخفی کردن اعضا</span><span class="r-sub">فهرست اعضا فقط برای مالک و مدیران دیده شود</span></div><label class="switch"><input type="checkbox" data-set="hidden-members" ${c.hiddenMembers ? 'checked' : ''}><span class="track"></span><span class="thumb"></span></label></div>` : ''}
      ${c.type === 'group' ? `<button class="row" data-act="attack-log" data-id="${c.id}">${icon('book')}<div class="r-main"><span class="r-title">کتبیهٔ حمله‌های گروه</span></div>${icon('chev', 'sm chev')}</button>` : ''}
    </div>
    <div class="section">
      <div class="section-title">${label} (${fa(memberCountOf(c))})</div>
      ${!showMembers ? `<div class="card"><div class="row"><span class="ic-wrap">${icon('eyeoff')}</span><div class="r-main"><span class="r-title">${c.type === 'channel' ? 'فهرست مشترکان فقط برای مالک و مدیران قابل مشاهده است' : 'اعضای این گروه توسط مالک مخفی شده‌اند'}</span></div></div></div>` : `
      ${hasPerm(c, CUR, 'addMembers') && member ? `<div class="card" style="margin-bottom:6px"><button class="row" data-act="add-members" data-id="${c.id}">${icon('userplus')}<div class="r-main"><span class="r-title">افزودن ${c.type === 'channel' ? 'مشترک' : 'عضو'}</span></div></button></div>` : ''}
      <div class="card">${members.map(u => `<div class="member-row" data-act="member" data-id="${u.id}" data-chat="${c.id}">${userAvatarVisible(u, CUR, '', `style="${shameGlow(u)}"`)}<div class="m-main"><b>${nameHTML(u, c)}${isOfficial(u) ? ' <span class="badge-inline">رسمی</span>' : ''}${u.isAI ? ' <span class="badge-inline">دستیار</span>' : ''}</b><span>${isOnline(u) ? 'آنلاین' : (c.owner === u.id ? 'مالک' : c.admins.includes(u.id) ? 'مدیر' : '')}</span></div>${c.owner === u.id ? `<span class="role-badge owner">${icon('crown', 'sm')} مالک</span>` : c.admins.includes(u.id) ? '<span class="role-badge">مدیر</span>' : ''}</div>`).join('')}</div>`}
    </div>
    <div class="section card" style="margin-bottom:20px">
      ${member && !(isOwner && c.type === 'channel' && !isSystemChat(c)) && !(isSystemChat(c) && isOwner) ? `<button class="row danger" data-act="leave-chat" data-id="${c.id}">${icon('logout')}<div class="r-main"><span class="r-title">${c.type === 'group' ? 'ترک گروه' : 'لغو عضویت'}</span></div></button>` : ''}
      ${isOwner && !isSystemChat(c) ? `<button class="row danger" data-act="del-chat" data-id="${c.id}">${icon('trash')}<div class="r-main"><span class="r-title">حذف ${c.type === 'group' ? 'گروه' : 'کانال'}</span></div></button>` : ''}
    </div>
  </div></div>`;
}
function pageUser(userId) {
  const o = userById(userId);
  if (!o) return `<div class="page"><div class="page-header">${backBtn()}</div><div class="empty">پیدا نشد</div></div>`;
  const online = isOnline(o);
  return `<div class="page"><div class="page-header">${backBtn()}</div><div class="scroll-page">
    <div class="info-hero">${userAvatarVisible(o, CUR, 'xl', `style="${shameGlow(o)}"`)}<h2>${nameHTML(o, null)}${isOfficial(o) ? ' <span class="badge-inline">رسمی</span>' : ''}${o.isAI ? ' <span class="badge-inline">دستیار</span>' : ''}</h2><p>${online ? 'آنلاین' : (getSettings(o).lastSeen && o.lastSeen ? esc(fmtSeen(o.lastSeen)) : 'آخرین بازدید مخفی شده')}</p>${visibleUser(o, CUR, 'bio') && o.bio ? `<p style="margin-top:10px;color:var(--text)">${esc(o.bio)}</p>` : ''}${visibleUser(o, CUR, 'id') && !o.isAI ? `<button class="id-chip ltr" data-act="copy-id" data-id="${o.id}">${icon('hash', 'sm')} ID ${esc(o.id)} ${icon('copy', 'sm')}</button>` : ''}</div>
    ${o.id !== CUR ? `<div class="card"><button class="row" data-act="msg-user" data-id="${o.id}">${icon('msg')}<div class="r-main"><span class="r-title">ارسال پیام</span></div></button></div>` : `<div class="card"><button class="row" data-act="open-profile">${icon('edit')}<div class="r-main"><span class="r-title">ویرایش پروفایل</span></div></button></div>`}
  </div></div>`;
}
function memberMenu(u, c, x, y) { memberManageMenu(u, c, x, y); }
function openAddMembers(c) {
  // هیچ فهرستی از کاربران نشان داده نمی‌شود؛ فقط با آیدی عددی پیدا می‌شوند
  const sel = new Set();
  const md = modal({ title: `افزودن ${c.type === 'group' ? 'عضو' : 'مشترک'}`, body: `${c.type === 'group' && !c.members.includes(AI_ID) ? `<button class="row" data-act="add-ai" data-chat="${c.id}">${icon('spark')}<div class="r-main"><span class="r-title">افزودن دستیار هوشمند</span><span class="r-sub">مدیر خودکار با دسترسی کامل؛ دستورات گروه فعال می‌شود</span></div>${icon('plus', 'sm')}</button>` : ''}
    <div class="search-wrap" style="margin:0 0 8px">${icon('hash', 'sm')}<input id="add-search" inputmode="numeric" placeholder="آیدی عددی کاربر" autocomplete="off"></div><div class="chips" id="add-chips"></div><div id="add-list" style="max-height:40vh;overflow-y:auto;margin:0 -8px"></div>`, buttons: [{ label: 'لغو', onClick: () => { } }, { label: 'افزودن', cls: 'primary', onClick: () => { if (!sel.size) { toast('کسی انتخاب نشده'); return true; } } }] });
  const list = $('#add-list', md.wrap), chips = $('#add-chips', md.wrap);
  const drawChips = () => { chips.innerHTML = [...sel].map(id => { const u = userById(id); return u ? `<span class="chip">${esc(u.name)}<button type="button" data-x="${id}">${icon('close', 'sm')}</button></span>` : ''; }).join(''); $$('[data-x]', chips).forEach(b => b.onclick = () => { sel.delete(b.dataset.x); drawChips(); draw($('#add-search', md.wrap).value); }); };
  const draw = q => { const r = findUserByQuery(q); list.innerHTML = r.status === 'ok' ? userResultHTML(r, 'add', sel.has(r.user.id)) : userResultHTML(r, 'add'); };
  wireIdSearch($('#add-search', md.wrap), q => draw(q));
  list.onclick = e => { const el = e.target.closest('[data-pick]'); if (!el) return; const id = el.dataset.pick; if (sel.has(id)) sel.delete(id); else sel.add(id); drawChips(); draw($('#add-search', md.wrap).value); };
  draw(''); drawChips();
  const okBtn = $('.modal-foot .btn:last-child', md.wrap);
  okBtn.onclick = () => {
    if (!sel.size) { toast('کسی انتخاب نشده'); return; }
    mutate(db => {
      const ch = db.chats.find(y => y.id === c.id), me = db.users.find(u => u.id === CUR);
      sel.forEach(id => {
        if (ch.members.includes(id)) return;
        ch.members.push(id);
        if (id === AI_ID) { ch.admins.push(AI_ID); ch.perms[AI_ID] = ALL_PERMS(); }
        if (c.type === 'group') { const u = db.users.find(x => x.id === id); addService(db, c.id, u.isAI ? `🤖 دستیار هوشمند به گروه اضافه شد و مدیر شد` : `${me.name} ${u.name} را اضافه کرد`); }
      });
    });
    md.close(); nav.render(); renderChatList(); toast(`${fa(sel.size)} نفر اضافه شد ✓`);
  };
}
/* ================= پیام جدید / ساخت گروه و کانال ================= */
function pageNew(top) {
  const type = top.type || 'private';
  if (type === 'private') return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>پیام جدید</h3></div><button class="ibtn" data-act="join-link" title="پیوستن با لینک">${icon('link')}</button></div><div class="scroll-page">
    <div class="card" style="margin-top:4px"><button class="row" data-act="open-ai">${icon('spark')}<div class="r-main"><span class="r-title">دستیار</span><span class="r-sub">پاسخ سؤالات و راهنمای برنامه (هوش مصنوعی Agnes)</span></div>${icon('chev', 'sm chev')}</button></div>
    <div style="padding:0 12px 8px"><div class="search-wrap">${icon('hash', 'sm')}<input id="new-search" inputmode="numeric" placeholder="آیدی عددی کاربر" autocomplete="off"></div></div>
    <div class="card flat" id="new-list"></div><div style="height:20px"></div></div></div>`;
  const isGroup = type === 'group';
  const allowed = canCreate(type), nx = nextSlotPrice(type), me = userById(CUR);
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>${isGroup ? 'گروه جدید' : 'کانال جدید'}</h3></div><button class="btn sm" id="create-btn" style="margin-inline-end:8px" ${allowed ? '' : 'disabled'}>${isGroup ? 'ساخت گروه' : 'ساخت کانال'}</button></div><div class="scroll-page"><div class="form-page">
    ${!isAdminUser(me) ? `<div class="card limit-card ${allowed ? '' : 'full'}"><div class="r-main"><b>${isGroup ? 'گروه' : 'کانال'}های شما: ${fa(ownedCount(type))} از ${fa(slotCap(me, type))}</b><span>${(me.restrict.create || 0) > Date.now() ? 'ساخت گفتگو برای شما توسط مدیریت محدود شده است' : nx ? `ظرفیت ${fa(nx.next)} = ${fmtMoney(nx.price)} تومان` : 'به حداکثر ظرفیت رسیده‌اید'}</span></div>${!allowed && nx ? `<button class="btn sm" data-act="open-wallet">خرید ظرفیت</button>` : ''}</div>` : ''}
    <div class="photo-row"><div id="new-avatar">${avatarHTML({ name: '؟' })}</div><div class="photo-actions"><button class="btn ghost sm" data-act="new-photo">${icon('camera', 'sm')} عکس <span class="muted-text">(اختیاری)</span></button></div></div>
    <div class="field"><label>نام ${isGroup ? 'گروه' : 'کانال'} <span class="opt">(اجباری)</span></label><input class="input" id="new-title" maxlength="64" placeholder="${isGroup ? 'مثلاً دوستان محل' : 'مثلاً اخبار فناوری'}"><div class="field-err" id="new-title-err"></div></div>
    <div class="field"><label>توضیحات <span class="opt">(اختیاری)</span></label><textarea class="input" id="new-about" rows="2" maxlength="300" placeholder="چند کلمه دربارهٔ این ${isGroup ? 'گروه' : 'کانال'}"></textarea></div>
    <div class="section-title">افزودن ${isGroup ? 'اعضا' : 'مشترک'} <span class="opt">(اختیاری)</span></div>
    ${isGroup ? `<button class="row card flat" id="new-ai" style="width:100%;text-align:start">${icon('spark')}<div class="r-main"><span class="r-title">افزودن دستیار هوشمند</span><span class="r-sub">مدیر خودکار با دسترسی کامل</span></div>${icon('plus', 'sm')}</button>` : ''}
    <div class="search-wrap" style="margin:8px 0"><div class="chips" id="new-chips"></div></div>
    <div class="search-wrap" style="margin-bottom:8px">${icon('hash', 'sm')}<input id="new-search" inputmode="numeric" placeholder="آیدی عددی کاربر" autocomplete="off"></div>
    <div class="card flat" id="new-list"></div>
    <div style="height:30px"></div>
  </div></div></div>`;
}
function renderNewList(list, q, sel) {
  const r = findUserByQuery(q);
  const isSel = sel !== null && sel !== undefined;
  list.innerHTML = r.status === 'ok' ? userResultHTML(r, isSel ? 'add' : 'msg', isSel ? sel.has(r.user.id) : undefined) : userResultHTML(r, isSel ? 'add' : 'msg');
}
let newChatPhoto = null, newChatSel = new Set();
function createNewChat(type) {
  const title = $('#new-title').value.trim();
  if (!title) { $('#new-title').classList.add('err'); $('#new-title-err').textContent = 'نام را وارد کنید'; $('#new-title').focus(); return; }
  if (!canCreate(type)) { toast('سقف ساخت ' + (type === 'group' ? 'گروه' : 'کانال') + ' پر شده است'); nav.push({ page: 'wallet' }); return; }
  const about = $('#new-about').value.trim();
  const id = mutate(db => {
    const c = { id: window.JC_SYNC ? 'tc' + rand(10) : 'c' + (++db.seq), type, title, about, avatar: newChatPhoto, emoji: null, members: [CUR], owner: CUR, admins: [], created: Date.now(), link: makeLinkCode(), emblem: null, titles: {}, perms: {}, mutes: {}, bans: [] };
    newChatSel.forEach(uid2 => { const u = db.users.find(x => x.id === uid2); if (u) { c.members.push(uid2); if (uid2 === AI_ID) { c.admins.push(AI_ID); c.perms[AI_ID] = ALL_PERMS(); } if (type === 'group') addService(db, c.id, u.isAI ? '🤖 دستیار هوشمند به گروه اضافه شد و مدیر شد' : `${u.name} به گروه پیوست`); } });
    db.chats.push(c);
    return c.id;
  });
  newChatPhoto = null; newChatSel = new Set();
  toast(type === 'group' ? 'گروه ساخته شد ✓' : 'کانال ساخته شد ✓');
  nav.reset([{ page: 'chat', id }]);
}
async function editChat(c) {
  const v = await promptDialog(`ویرایش ${c.type === 'group' ? 'گروه' : 'کانال'}`, 'نام جدید را وارد کنید:', { value: c.title, okLabel: 'ذخیره' });
  if (v === null) return;
  if (!v) { toast('نام نمی‌تواند خالی باشد'); return; }
  mutate(db => { const x = db.chats.find(y => y.id === c.id); if (x) x.title = v; });
  nav.render(); renderChatList(); toast('ذخیره شد ✓');
}

/* ================= تنظیمات ================= */
function pageSettings(sub) {
  const me = userById(CUR), s = getSettings(me);
  if (!sub) return `<div class="page"><div class="page-header">${backBtn('root')}<div class="htitle"><h3>تنظیمات</h3></div></div><div class="scroll-page">
    <div class="section card flat" style="margin-top:4px"><button class="row" data-act="settings-sub" data-sub="profile"><span class="ic-wrap">${userAvatar(me, 'sm', `style="${shameGlow(me)}"`)}</span><div class="r-main"><span class="r-title" style="font-weight:700">${nameHTML(me)}${isAdminUser(me) ? ' <span class="badge-inline">مدیر</span>' : ''}</span><span class="r-sub ltr" style="text-align:right">ID ${esc(me.id)}</span></div>${icon('chev', 'sm chev')}</button></div>
    <div class="section card">
      <button class="row" data-act="open-wallet"><span class="ic-wrap">${icon('wallet')}</span><div class="r-main"><span class="r-title">کیف پول</span><span class="r-sub">${walletLineHTML(me)}</span></div>${icon('chev', 'sm chev')}</button>
      <button class="row" data-act="emblems"><span class="ic-wrap">${emblemHTML(me, null) || icon('crown')}</span><div class="r-main"><span class="r-title">نمادها</span><span class="r-sub">${me.emblem && emblemDef(me.emblem) ? 'نماد شما: ' + emblemDef(me.emblem)[1] : '30 نماد متحرک · 5 رایگان'}</span></div>${icon('chev', 'sm chev')}</button>
      <button class="row" data-act="open-folders"><span class="ic-wrap">${icon('folder')}</span><div class="r-main"><span class="r-title">پوشه‌ها</span><span class="r-sub">${fa(foldersOf(CUR).length)} از 5 پوشه</span></div>${icon('chev', 'sm chev')}</button>
    </div>
    <div class="section card">${[['notifications', 'bell', 'اعلان‌ها و صداها', 'پیام‌ها، گروه‌ها، کانال‌ها و صدا'], ['appearance', 'palette', 'ظاهر و تم', 'تم‌ها، پس‌زمینهٔ گفتگو، اندازهٔ متن'], ['privacy', 'lock', 'حریم خصوصی و امنیت', 'چه کسی چه چیزی از شما ببیند یا انجام دهد']].map(([k, ic, t, d]) => `<button class="row" data-act="settings-sub" data-sub="${k}"><span class="ic-wrap">${icon(ic)}</span><div class="r-main"><span class="r-title">${t}</span><span class="r-sub">${d}</span></div>${icon('chev', 'sm chev')}</button>`).join('')}
      <div class="row"><span class="ic-wrap">${icon('battery')}</span><div class="r-main"><span class="r-title">ذخیرهٔ انرژی</span><span class="r-sub">کمتر شدن انیمیشن‌ها و فعالیت پس‌زمینه برای مصرف باتری کمتر</span></div><label class="switch"><input type="checkbox" data-set-setting="powerSave" ${s.powerSave ? 'checked' : ''}><span class="track"></span><span class="thumb"></span></label></div>
    </div>
    <div class="section card"><button class="row" data-act="settings-sub" data-sub="about">${icon('file')}<div class="r-main"><span class="r-title">دربارهٔ جهان چهارم</span><span class="r-sub">نسخه ${APP_VERSION}</span></div>${icon('chev', 'sm chev')}</button>
      <button class="row" data-act="feedback">${icon('flag')}<div class="r-main"><span class="r-title">گزارش مشکل یا پیشنهاد</span><span class="r-sub">مستقیماً به مدیریت می‌رسد</span></div>${icon('chev', 'sm chev')}</button></div>
    ${isAdminUser(me) ? `<div class="section card"><button class="row" data-act="open-admin" style="color:var(--accent)">${icon('shield')}<div class="r-main"><span class="r-title">پنل مدیریت</span><span class="r-sub">کاربران، گفتگوها، گزارش‌ها، مالی، حمله‌ها و تنظیمات سایت</span></div>${icon('chev', 'sm chev')}</button></div>` : ''}
    <div class="section card"><button class="row danger" data-act="logout">${icon('logout')}<div class="r-main"><span class="r-title">خروج از حساب</span></div></button></div>
    <div style="text-align:center;color:var(--text3);font-size:12px;padding:6px 0 20px">جهان چهارم نسخهٔ ${APP_VERSION}</div>
  </div></div>`;
  if (sub === 'profile') return pageProfile(me);
  if (sub === 'notifications') return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>اعلان‌ها و صداها</h3></div></div><div class="scroll-page">
    <div class="section-title">اعلان پیام‌های جدید</div><div class="section card">
      ${toggleRow('notifPrivate', 'msg', 'پیام‌های خصوصی', 'اعلان پیام از کاربران', s.notifPrivate)}
      ${toggleRow('notifGroup', 'users', 'گروه‌ها', 'اعلان پیام‌های گروه‌ها', s.notifGroup)}
      ${toggleRow('notifChannel', 'mega', 'کانال‌ها', 'اعلان پست‌های جدید کانال‌ها', s.notifChannel)}
      ${toggleRow('notifOfficial', 'shield', 'حساب رسمی جهان چهارم', 'راهنما و اعلان‌های برنامه', s.notifOfficial)}
      ${toggleRow('notifPreview', 'eye', 'نمایش متن پیام در اعلان', 'اگر خاموش باشد فقط «پیام جدید» نمایش داده می‌شود', s.notifPreview)}
    </div>
    <div class="section-title">صدا و لرزش</div><div class="section card">
      ${toggleRow('sound', 'vol', 'صدا', 'پخش صدا هنگام دریافت پیام', s.sound, true)}
      ${toggleRow('vibrate', 'vibrate', 'لرزش', 'لرزش گوشی هنگام دریافت پیام (در گوشی)', s.vibrate)}
    </div></div></div>`;
  if (sub === 'appearance') return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>ظاهر و تم</h3></div></div><div class="scroll-page">
    <div class="section-title">تم‌های کامل</div><div class="opt-grid themes-full">${FULL_THEMES.map(t => `<button class="opt-card theme-full ${s.theme === t.key ? 'on' : ''}" data-set-opt="theme" data-val="${t.key}" title="${t.name}"><span class="theme-prev" style="--tp-wall:${t.wall};--tp-in:${t.in};--tp-out:${t.out};--tp-bar:${t.bar}"><i class="tp-bar"></i><i class="tp-out ${t.solid ? '' : 'tone'}"></i><i class="tp-in"></i><i class="tp-dot"></i></span>${t.name}${t.dark ? ' 🌙' : ''}</button>`).join('')}</div>
    <div class="section-title">یا حالت روشن/تیره با پالت رنگی</div><div class="opt-grid">${[['light', 'روشن', 'light'], ['dark', 'تیره', 'dark'], ['auto', 'سیستم', 'auto']].map(([k, l, sw]) => `<button class="opt-card ${s.theme === k ? 'on' : ''}" data-set-opt="theme" data-val="${k}"><span class="swatch ${sw}"></span>${l}</button>`).join('')}</div>
    ${fullThemeOf(s.theme) ? '<div class="hint" style="padding:0 16px 8px">یک تم کامل انتخاب شده است؛ رنگ‌ها را همان تعیین می‌کند. برای پالت رنگی، یکی از حالت‌های بالا را انتخاب کنید.</div>' : ''}
    <div class="section-title">پالت رنگی</div><div class="opt-grid themes">${PALETTES.map(p => `<button class="opt-card theme-card ${s.palette === p.key ? 'on' : ''} ${fullThemeOf(s.theme) ? 'dim' : ''}" data-set-opt="palette" data-val="${p.key}"><span class="theme-swatch"><i style="background:${p.a}"></i><i style="background:${p.b}"></i><i style="background:${p.c}"></i></span>${p.name}</button>`).join('')}</div>
    <div class="section-title">فونت برنامه</div><div class="opt-grid">${APP_FONTS.map(([k, l, fam]) => `<button class="opt-card font-card ${s.font === k ? 'on' : ''}" data-set-opt="font" data-val="${k}"><span class="f-prev" data-f="${k}">${l === 'پیش‌فرض گوشی' ? 'سلام 👋' : 'سلام، جهان چهارم'}</span>${l}</button>`).join('')}</div>
    <div class="hint" style="padding:0 16px 8px">${fontBase() ? 'فونت‌ها متن‌باز هستند (وزیرمتن، ساحل، استعداد) و فقط در نسخهٔ آنلاین بارگیری می‌شوند.' : 'فونت‌های فارسی فقط در نسخهٔ آنلاین سایت در دسترس‌اند؛ در حالت آفلاین فونت گوشی استفاده می‌شود.'}</div>
    <div class="section-title">پس‌زمینهٔ گفتگو</div>
    <div class="card" style="margin-bottom:8px"><button class="row" data-act="bg-from-gallery">${icon('image')}<div class="r-main"><span class="r-title">انتخاب از گالری</span><span class="r-sub">عکس دلخواه شما به‌عنوان پس‌زمینهٔ گفتگوها</span></div>${icon('chev', 'sm chev')}</button>${s.bgImage ? `<button class="row" data-act="bg-remove">${icon('trash')}<div class="r-main"><span class="r-title">حذف تصویر پس‌زمینه</span></div></button>` : ''}</div>
    <div class="opt-grid">${[['dots', 'نقطه‌ای'], ['grid', 'شبکه‌ای'], ['waves', 'موجی'], ['plain', 'ساده']].map(([k, l]) => `<button class="opt-card ${s.bg === k && !s.bgImage ? 'on' : ''}" data-set-opt="bg" data-val="${k}"><span class="swatch ${k}"></span>${l}</button>`).join('')}</div>
    <div class="section-title">اندازهٔ متن پیام</div><div class="seg">${[['small', 'کوچک'], ['medium', 'متوسط'], ['large', 'بزرگ']].map(([k, l]) => `<button class="${s.fontSize === k ? 'on' : ''}" data-set-opt="fontSize" data-val="${k}">${l}</button>`).join('')}</div>
    <div class="section card">${toggleRow('anim', 'zap', 'انیمیشن‌ها', 'حرکت‌های نرم هنگام باز شدن صفحات و پیام‌ها', s.anim)}</div>
    <div style="height:20px"></div></div></div>`;
  if (sub === 'privacy') {
    const sess = (DB.sessions || []).find(x => x.id === CUR);
    return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>حریم خصوصی و امنیت</h3></div></div><div class="scroll-page">
    <div class="section-title">چه کسی؟</div><div class="section card">${PRIVACY_KEYS.map(([k, ic, t]) => { const r = me.privacy[k], n = (me.privacy[k + 'X'] || []).length; return `<button class="row" data-act="privacy-rule" data-key="${k}"><span class="ic-wrap">${icon(ic)}</span><div class="r-main"><span class="r-title">${t}</span><span class="r-sub">${r === 'all' ? 'همه' : 'هیچ‌کس'}${n ? ' · ' + fa(n) + ' استثنا' : ''}</span></div>${icon('chev', 'sm chev')}</button>`; }).join('')}</div>
    <div class="section-title">آخرین بازدید</div><div class="section card">${toggleRow('lastSeen', 'clock', 'نمایش آخرین بازدید به دیگران', 'اگر خاموش شود، دیگران «آخرین بازدید مخفی شده» می‌بینند', s.lastSeen)}</div>
    <div class="section-title">تأیید خواندن</div><div class="section card">${toggleRow('readReceipts', 'dcheck', 'ارسال تأیید خواندن', 'اگر خاموش شود، برای دیگران مشخص نمی‌شود پیامشان را خوانده‌اید', s.readReceipts)}</div>
    <div class="section-title">دستگاه‌ها</div><div class="section card"><button class="row" data-act="devices"><span class="ic-wrap">${icon('monitor')}</span><div class="r-main"><span class="r-title">دستگاه‌های فعال</span><span class="r-sub">${fa(devicesOf(CUR).length)} نشست فعال · تا 24 ساعت پس از ورود، نشست‌های دیگر قابل پایان دادن نیستند</span></div>${icon('chev', 'sm chev')}</button></div>
    <div class="section-title">مسدود کردن</div><div class="section card"><button class="row" data-act="block-list"><span class="ic-wrap">${icon('stop')}</span><div class="r-main"><span class="r-title">کاربران مسدودشده</span><span class="r-sub">${fa(blockedList(me).length)} کاربر</span></div>${icon('chev', 'sm chev')}</button></div>
    <div class="section-title">نشست ورود</div><div class="section card"><div class="row"><span class="ic-wrap">${icon('clock')}</span><div class="r-main"><span class="r-title">ورود شما تا ${sess ? fmtDay(sess.exp) : ''} معتبر است</span><span class="r-sub">نشست‌ها 30 روزه‌اند و با فعالیت شما تمدید می‌شوند؛ اطلاعات حساب شما هرگز پاک نمی‌شود مگر خودتان حساب را حذف کنید.</span></div></div></div>
    <div class="section-title">حساب</div><div class="section card"><button class="row" data-act="logout"><span class="ic-wrap">${icon('logout')}</span><div class="r-main"><span class="r-title">خروج از حساب</span></div>${icon('chev', 'sm chev')}</button><button class="row" data-act="change-pass">${icon('key')}<div class="r-main"><span class="r-title">تغییر رمز عبور</span></div>${icon('chev', 'sm chev')}</button>
      ${!isAdminUser(me) ? `<button class="row danger" data-act="delete-account">${icon('trash')}<div class="r-main"><span class="r-title">حذف حساب</span><span class="r-sub">با دو مرحله تأیید؛ تمام داده‌های شما حذف می‌شود</span></div></button>` : ''}</div>
    <div style="height:20px"></div></div></div>`;
  }
  if (sub === 'about') return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>دربارهٔ جهان چهارم</h3></div></div><div class="scroll-page">
    <div class="info-hero" style="padding-top:40px"><div class="auth-logo" style="cursor:default">4</div><h2>جهان چهارم</h2><p>پیام‌رسان ساده و سریع جهان چهارم؛ گفتگو، گروه، کانال، کیف پول و حمله به گروه‌ها در یک‌جا.</p><span class="id-chip">نسخهٔ ${APP_VERSION}</span></div>
    <div class="card" style="margin-top:10px"><div class="row" style="align-items:flex-start">${icon('swords', 'sm')}<div class="r-main"><span class="r-title">⚔️ فتح گروه</span><span class="r-sub" style="white-space:normal">با «حملهٔ کامل» می‌توانید گروه‌ها را فتح کنید. جزئیات را از دستیار هوشمند یا منوی ⋮ گروه ببینید.</span></div></div></div>
    <div class="card"><button class="row" data-act="open-un" data-id="${UN_CHANNEL}">${icon('globe')}<div class="r-main"><span class="r-title">قوانین و اطلاعیه‌ها</span><span class="r-sub">کانال رسمی سازمان ملل</span></div>${icon('chev', 'sm chev')}</button>
    <button class="row" data-act="feedback">${icon('flag')}<div class="r-main"><span class="r-title">گزارش مشکل یا پیشنهاد</span><span class="r-sub">مستقیماً به مدیریت می‌رسد</span></div></button></div>
    <div style="height:20px"></div></div></div>`;
  return pageSettings('');
}
const PALETTES = [
  { key: 'ocean', name: 'اقیانوس', a: '#2d7ff9', b: '#16b8a6', c: '#e3f1ff' },
  { key: 'violet', name: 'شبِ بنفش', a: '#7c4dff', b: '#e040fb', c: '#efe7ff' },
  { key: 'forest', name: 'جنگل', a: '#2e7d32', b: '#66bb6a', c: '#e6f4e8' },
  { key: 'sunset', name: 'غروب', a: '#ef6c00', b: '#f4511e', c: '#fff0e0' },
  { key: 'rose', name: 'گل‌سرخ', a: '#d81b60', b: '#ec407a', c: '#ffe6ef' },
  { key: 'gold', name: 'طلایی', a: '#b58a1a', b: '#e0a800', c: '#fff7dd' },
  { key: 'ink', name: 'جوهر', a: '#37474f', b: '#607d8b', c: '#eceff1' },
];
function openPrivacyRule(key) {
  const me = userById(CUR);
  const title = PRIVACY_KEYS.find(x => x[0] === key)[2];
  const p = me.privacy;
  let rule = p[key], X = (p[key + 'X'] || []).slice();
  const render = () => `<div class="field"><div class="seg" style="margin:0 0 10px"><button type="button" class="pr-all ${rule === 'all' ? 'on' : ''}">همه</button><button type="button" class="pr-nobody ${rule === 'nobody' ? 'on' : ''}">هیچ‌کس</button></div><div class="hint" style="margin-bottom:8px">${rule === 'all' ? 'این افراد مستثنا هستند و نمی‌توانند:' : 'فقط این افراد می‌توانند:'}</div><div class="chips">${X.map(id => { const u = userById(id); return u ? `<span class="chip">${esc(u.name)}<button type="button" data-x="${id}">${icon('close', 'sm')}</button></span>` : ''; }).join('')}</div><button type="button" class="btn ghost sm block" id="pr-add" style="margin-top:8px">${icon('plus', 'sm')} افزودن استثنا</button></div>`;
  const md = modal({ title, body: '<div id="pr-body"></div>', buttons: [{ label: 'لغو', onClick: () => { } }, { label: 'ذخیره', cls: 'primary', onClick: () => { mutate(db => { const u = db.users.find(x => x.id === CUR); u.privacy[key] = rule; u.privacy[key + 'X'] = X; }); nav.render(); toast('ذخیره شد ✓'); } }] });
  const body = $('#pr-body', md.wrap);
  const draw = () => { body.innerHTML = render(); $('.pr-all', body).onclick = () => { rule = 'all'; draw(); }; $('.pr-nobody', body).onclick = () => { rule = 'nobody'; draw(); }; $$('[data-x]', body).forEach(b => b.onclick = () => { X = X.filter(x => x !== b.dataset.x); draw(); }); $('#pr-add', body).onclick = () => { addExceptionDialog(X, draw); }; };
  draw();
}
async function deleteAccount() {
  const me = userById(CUR);
  if (window.JC_SYNC) {
    if (!await confirmDanger('حذف حساب', `${me.name}، حساب شما و تمام داده‌های آن (پیام‌ها، گروه‌ها و کانال‌های ساخته‌شده، کیف پول) حذف می‌شود.`, 'ادامه', 'این عمل قابل بازگشت نیست و هیچ‌کس نمی‌تواند حساب شما را بازگرداند. آیا واقعاً می‌خواهید حساب را حذف کنید؟')) return;
    try { await api('/api/delete-account', {}); } catch (e) { toast(e.message); return; }
    await syncLogout(); CUR = null; nav.stack = []; authMode = 'login'; renderAuth(); toast('حساب شما حذف شد'); return;
  }
  if (!await confirmDanger('حذف حساب', `${me.name}، حساب شما و تمام داده‌های آن (پیام‌ها، گروه‌ها و کانال‌های ساخته‌شده، کیف پول) حذف می‌شود.`, 'ادامه', 'این عمل قابل بازگشت نیست و هیچ‌کس نمی‌تواند حساب شما را بازگرداند. آیا واقعاً می‌خواهید حساب را حذف کنید؟')) return;
  mutate(db => {
    db.users = db.users.filter(x => x.id !== CUR);
    db.sessions = db.sessions.filter(s => s.id !== CUR);
    db.chats.forEach(c => { c.members = c.members.filter(m => m !== CUR); c.admins = c.admins.filter(m => m !== CUR); if (c.owner === CUR) c.owner = c.admins[0] || c.members[0] || null; });
    db.chats = db.chats.filter(c => c.type === 'private' ? c.members.length === 2 : c.members.length > 0 && !isSystemChat(c) || isSystemChat(c));
    const keep = new Set(db.chats.map(c => c.id));
    db.messages = db.messages.filter(m => keep.has(m.chatId));
    delete db.uc[CUR]; delete db.folders[CUR];
  });
  sessionStorage.removeItem(CUR_KEY); localStorage.removeItem(LAST_KEY); CUR = null; nav.stack = []; authMode = 'login';
  renderAuth(); toast('حساب شما حذف شد');
}
function toggleRow(key, ic, title, sub, on, testSound) {
  return `<div class="row"><span class="ic-wrap">${icon(ic)}</span><div class="r-main"><span class="r-title">${title}</span><span class="r-sub">${sub}</span></div><label class="switch"><input type="checkbox" data-set-setting="${key}" ${on ? 'checked' : ''} ${testSound ? 'data-sound="1"' : ''}><span class="track"></span><span class="thumb"></span></label></div>`;
}
function pageProfile(me) {
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>ویرایش پروفایل</h3></div><button class="btn sm" id="profile-save" style="margin-inline-end:8px">ذخیره</button></div><div class="scroll-page"><div class="form-page">
    <div class="photo-row"><div id="profile-avatar">${userAvatar(me)}</div><div class="photo-actions"><button class="btn ghost sm" data-act="profile-photo">${icon('camera', 'sm')} ${me.avatar ? 'تغییر عکس' : 'افزودن عکس'}</button>${me.avatar ? `<button class="btn ghost sm" data-act="profile-photo-del">حذف عکس</button>` : ''}</div></div>
    <div class="field"><label>نام</label><input class="input" id="profile-name" maxlength="40" value="${esc(me.name)}"><div class="field-err" id="profile-name-err"></div></div>
    <div class="field"><label>بیوگرافی <span class="opt">(اختیاری)</span></label><textarea class="input" id="profile-bio" rows="3" maxlength="120" placeholder="چند کلمه دربارهٔ خودتان">${esc(me.bio || '')}</textarea></div>
    <div class="field"><label>شناسهٔ عددی</label><div class="input ltr" style="display:flex;align-items:center;gap:8px;color:var(--text2)"><span style="flex:1;text-align:left">${esc(me.id)}</span><button class="ibtn" data-act="copy-id" data-id="${me.id}" title="کپی">${icon('copy', 'sm')}</button></div><div class="hint">شناسهٔ عددی قابل تغییر نیست</div></div>
    <div class="card"><button class="row" data-act="open-wallet">${icon('crown')}<div class="r-main"><span class="r-title">پریمیوم</span><span class="r-sub">${isPremium(me) ? 'فعال — ' + premiumUntilText(me) : 'غیرفعال — خرید با کیف پول (30 روز)'}</span></div>${premiumBadgeHTML(me)}${icon('chev', 'sm chev')}</button></div>
    <div class="card"><button class="row" data-act="change-pass">${icon('key')}<div class="r-main"><span class="r-title">تغییر رمز عبور</span></div>${icon('chev', 'sm chev')}</button></div>
  </div></div></div>`;
}
function saveProfile() {
  const name = $('#profile-name').value.trim();
  if (!name) { $('#profile-name').classList.add('err'); $('#profile-name-err').textContent = 'نام نمی‌تواند خالی باشد'; return; }
  const bio = $('#profile-bio').value.trim();
  mutate(db => { const u = db.users.find(x => x.id === CUR); u.name = name; u.bio = bio; });
  renderDrawer(); renderChatList(); nav.render(); toast('ذخیره شد ✓');
}
async function changePassword() {
  const curPass = await promptDialog('تغییر رمز عبور', 'رمز فعلی را وارد کنید:', { placeholder: 'رمز فعلی', okLabel: 'مرحلهٔ بعد' });
  if (curPass === null) return;
  const h = await sha256('pw:' + CUR + ':' + toEn(curPass));
  if (userById(CUR).pass !== h) { toast('رمز فعلی اشتباه است'); return; }
  const p1 = await promptDialog('رمز جدید', 'رمز جدید (حداقل 4 عدد) را وارد کنید:', { okLabel: 'ذخیره' });
  if (p1 === null) return;
  const np = toEn(p1);
  if (np.length < 4) { toast('رمز باید حداقل 4 عدد باشد'); return; }
  const p2 = await promptDialog('تکرار رمز', 'رمز جدید را دوباره وارد کنید:', { okLabel: 'ذخیره' });
  if (p2 === null) return;
  if (toEn(p2) !== np) { toast('تکرار رمز مطابقت ندارد'); return; }
  if (window.JC_SYNC) {
    try { await api('/api/password', { old: toEn(curPass), nw: np }); } catch (e) { toast(e.message); return; }
    toast('رمز عبور تغییر کرد ✓');
    mutate(db => notifyUser(db, CUR, 'system', '🔐 **رمز عبور شما تغییر کرد.**\nاگر این کار را انجام نداده‌اید، فوراً رمز را تغییر دهید و نشست‌های دیگر را از بخش «دستگاه‌ها» پایان دهید.'));
    return;
  }
  const nh = await sha256('pw:' + CUR + ':' + np);
  mutate(db => { db.users.find(x => x.id === CUR).pass = nh; notifyUser(db, CUR, 'system', '🔐 **رمز عبور شما تغییر کرد.**\nزمان: ' + fmtDay(Date.now()) + ' ساعت ' + fmtTime(Date.now()) + '\nاگر این کار را انجام نداده‌اید، فوراً رمز را تغییر دهید و نشست‌های دیگر را از بخش «دستگاه‌ها» پایان دهید.'); });
  toast('رمز عبور تغییر کرد ✓');
}
async function feedback() {
  const v = await promptDialog('گزارش مشکل یا پیشنهاد', 'مشکل یا پیشنهاد خود را بنویسید؛ مستقیماً به مدیریت می‌رسد.', { multiline: true, okLabel: 'ارسال', placeholder: 'متن...' });
  if (!v) return;
  mutate(db => { db.reports.push({ id: uid('r'), type: 'feedback', reporterId: CUR, reason: 'بازخورد', msgText: v, date: Date.now(), status: 'open' }); notifyAdmin(db, `💬 بازخورد جدید از ${userById(CUR).name} (${fa(CUR)}):\n${v.slice(0, 300)}`); });
  toast('ارسال شد؛ ممنون! 🙏');
}
function setSetting(key, val) {
  mutate(db => { const u = db.users.find(x => x.id === CUR); u.settings = Object.assign(getSettings(u), { [key]: val }); });
  applyAppearance();
}

/* ================= پنل مدیریت ================= */
let adminTab = 'overview', adminQ = '';
function isBanned(u) { return !!(u && u.banned && (!u.bannedUntil || u.bannedUntil >= FOREVER || u.bannedUntil > Date.now())); }
function openReportsCount() { return DB.reports.filter(r => r.status === 'open'); }
let adminQTab = '';
function pageAdmin(tab) {
  const t = tab || adminTab || 'overview';
  if (adminQTab !== t) { adminQ = ''; adminQTab = t; } // جست‌وجو مخصوص همان زبانه است
  const tabs = [['overview', 'dash', 'نمای کلی'], ['users', 'user', 'کاربران'], ['chats', 'msg', 'گفتگوها'], ['reports', 'flag', 'گزارش‌ها'], ['broadcast', 'mega', 'پیام گروهی'], ['finance', 'wallet', 'مالی'], ['attacks', 'swords', 'حمله‌ها'], ['ai', 'spark', 'دستیار'], ['site', 'settings', 'سایت']];
  return `<div class="page admin"><div class="page-header">${backBtn('root')}<div class="htitle"><h3>پنل مدیریت</h3><p>${esc(userById(CUR).name)}</p></div><button class="ibtn" data-act="admin-bell" title="اعلان‌های رسمی">${icon('bell')}</button></div>
    <div class="admin-body"><nav class="admin-nav">${tabs.map(([k, ic, l]) => `<button class="${t === k ? 'on' : ''}" data-act="admin-tab" data-tab="${k}">${icon(ic, 'sm')}${l}${k === 'reports' && openReportsCount().length ? `<span class="nav-badge">${fa(openReportsCount().length)}</span>` : ''}${k === 'ai' && DB.attacks.some(a => a.status === 'running') ? '' : ''}</button>`).join('')}</nav>
    <div class="admin-content" id="admin-content">${adminContent(t)}</div></div></div>`;
}
function adminContent(t) {
  const allUsers = () => DB.users.filter(u => !u.isAI && !isOfficial(u)).map(shapeUser);
  if (t === 'overview') {
    const users = allUsers(), groups = DB.chats.filter(c => c.type === 'group'), channels = DB.chats.filter(c => c.type === 'channel');
    const recent = users.slice().sort((a, b) => b.created - a.created).slice(0, 6);
    const reports = openReportsCount();
    const running = DB.attacks.filter(a => a.status === 'running');
    const totalBal = users.reduce((a, u) => a + (u.wallet ? u.wallet.balance : 0), 0);
    return `<h2 class="admin-h1">نمای کلی <small>وضعیت جهان چهارم در یک نگاه</small></h2>
      <div class="stats">${[['users', fa(users.length), 'کاربر'], ['msg', fa(groups.length), 'گروه'], ['mega', fa(channels.length), 'کانال'], ['inbox', fa(DB.messages.length), 'پیام'], ['wallet', fmtMoney(totalBal), 'تومان در گردش'], ['flag', fa(reports.length), 'گزارش باز'], ['swords', fa(running.length), 'حملهٔ در جریان']].map(([ic, n, l]) => `<div class="stat">${icon(ic)}<div><b>${n}</b><span>${l}</span></div></div>`).join('')}</div>
      <div class="panel-card"><h4>گزارش‌های باز</h4>${reports.length ? reports.slice(-5).reverse().map(r => `<div class="row" style="padding:8px 0" data-act="admin-tab-go" data-tab="reports">${icon('flag', 'sm')}<div class="r-main"><span class="r-title">${esc(r.type === 'feedback' ? 'بازخورد' : r.reason)}</span><span class="r-sub">${esc(userById(r.reporterId) ? userById(r.reporterId).name : '؟')} · ${fmtDay(r.date)} ${fmtTime(r.date)}</span></div></div>`).join('') : '<p class="muted-text">گزارش باز وجود ندارد 🎉</p>'}</div>
      ${running.length ? `<div class="panel-card"><h4>حمله‌های در جریان</h4>${running.map(a => { const c = chatById(a.chatId), u = userById(a.by), at = ATTACKS[a.type]; return `<div class="row" style="padding:8px 0"><span class="ac-emoji-sm">${at.emoji}</span><div class="r-main"><span class="r-title">${at.name} روی «${esc(c ? c.title : '؟')}»</span><span class="r-sub">${esc(u ? u.name : '؟')} · ${fa(Math.min(a.words, a.needed))}/${fa(a.needed)} کلمه</span></div></div>`; }).join('')}</div>` : ''}
      <div class="panel-card"><h4>آخرین کاربران ثبت‌نام‌شده</h4>${recent.map(u => `<div class="row" style="padding:8px 0" data-act="admin-user" data-id="${u.id}">${userAvatar(u, 'sm')}<div class="r-main"><span class="r-title">${nameHTML(u)}${isAdminUser(u) ? ' <span class="badge-inline">مدیر</span>' : ''}</span><span class="r-sub ltr" style="text-align:right">ID ${esc(u.id)}</span></div><span class="muted-text" style="font-size:12px">${fmtDay(u.created)}</span></div>`).join('')}</div>`;
  }
  if (t === 'users') {
    const q = adminQ.toLowerCase(), nq = toEn(adminQ);
    let users = allUsers();
    if (q) users = users.filter(u => u.name.toLowerCase().includes(q) || (nq && u.id.includes(nq)));
    users.sort((a, b) => b.created - a.created);
    const restricted = u => Object.keys(u.restrict || {}).filter(k => u.restrict[k] > Date.now());
    const row = u => { const chats = DB.chats.filter(c => c.members.includes(u.id)).length; const r = restricted(u); return `<tr><td><div class="cell-user">${userAvatar(u)}<div><b>${esc(u.name)}${isAdminUser(u) ? ' <span class="badge-inline">مدیر</span>' : ''}${u.shameUntil > Date.now() ? ' <span class="shame-badge">شکست خورده</span>' : ''}</b><span>${isOnline(u) ? 'آنلاین' : 'آفلاین'}</span></div></div></td><td class="ltr">${esc(u.id)}</td><td>${fmtMoney(u.wallet.balance)}</td><td>${isBanned(u) ? `<span class="status-pill bad">بن ${u.bannedUntil >= FOREVER ? 'دائمی' : 'تا ' + fmtDay(u.bannedUntil)}</span>` : '<span class="status-pill ok">فعال</span>'}${r.length ? ` <span class="status-pill warn">${fa(r.length)} محدودیت</span>` : ''}${isPremium(u) && u.id !== ADMIN_ID ? ` <span class="status-pill prem">پریمیوم</span>` : ''}</td>
        <td><div class="actions">${u.id !== ADMIN_ID ? `<button class="ibtn" data-act="admin-ghost" data-id="${u.id}" title="ورود روح">${icon('ghost')}</button><button class="ibtn" data-act="admin-msg" data-id="${u.id}" title="ارسال پیام">${icon('msg')}</button><button class="ibtn" data-act="admin-wallet" data-id="${u.id}" title="کیف پول">${icon('wallet')}</button>${u.id !== ADMIN_ID ? `<button class="ibtn ${isPremium(u) ? 'gold' : ''}" data-act="admin-premium" data-id="${u.id}" title="${isPremium(u) ? 'پریمیوم تا ' + fmtDay(u.premiumUntil) + ' — تغییر' : 'دادن پریمیوم'}">${icon('crown')}</button>` : ''}<button class="ibtn" data-act="admin-restrict" data-id="${u.id}" title="محدودیت‌ها">${icon('lock')}</button><button class="ibtn ${isBanned(u) ? '' : 'danger'}" data-act="admin-ban" data-id="${u.id}" title="${isBanned(u) ? 'رفع بن' : 'بن'}">${icon(isBanned(u) ? 'checkc' : 'ban')}</button><button class="ibtn danger" data-act="admin-del-user" data-id="${u.id}" title="حذف حساب">${icon('trash')}</button>` : '<span class="muted-text" style="font-size:12px">مدیر اصلی</span>'}</div></td></tr>`; };
    const card = u => { const chats = DB.chats.filter(c => c.members.includes(u.id)).length; const r = restricted(u); return `<div class="m-card"><div class="top">${userAvatar(u)}<div style="flex:1;min-width:0"><b>${esc(u.name)}${isAdminUser(u) ? ' <span class="badge-inline">مدیر</span>' : ''}</b><div class="muted-text ltr" style="text-align:right;font-size:12.5px">ID ${esc(u.id)}</div></div>${isBanned(u) ? '<span class="status-pill bad">بن</span>' : '<span class="status-pill ok">فعال</span>'}</div><div class="meta"><span>${isOnline(u) ? 'آنلاین' : 'آفلاین'}</span><span>عضویت: ${fmtDay(u.created)}</span><span>${fa(chats)} گفتگو</span><span>${fmtMoney(u.wallet.balance)} تومان</span>${r.length ? `<span class="status-pill warn">${fa(r.length)} محدودیت</span>` : ''}</div>${u.id !== ADMIN_ID ? `<div class="acts"><button class="btn ghost sm" data-act="admin-ghost" data-id="${u.id}">ورود روح</button><button class="btn ghost sm" data-act="admin-msg" data-id="${u.id}">پیام</button><button class="btn ghost sm" data-act="admin-wallet" data-id="${u.id}">کیف پول</button><button class="btn ghost sm" data-act="admin-premium" data-id="${u.id}">${isPremium(u) ? 'پریمیوم ✓' : 'پریمیوم'}</button><button class="btn ghost sm" data-act="admin-restrict" data-id="${u.id}">محدودیت‌ها</button><button class="btn ghost sm" data-act="admin-ban" data-id="${u.id}">${isBanned(u) ? 'رفع بن' : 'بن'}</button><button class="btn danger sm" data-act="admin-del-user" data-id="${u.id}">حذف</button></div>` : ''}</div>`; };
    return `<h2 class="admin-h1">کاربران <small>${fa(allUsers().length)} حساب ثبت‌شده</small></h2>
      <div class="admin-toolbar"><div class="search-wrap">${icon('search', 'sm')}<input id="admin-search" placeholder="جست‌وجو با نام یا شناسه" value="${esc(adminQ)}"></div></div>
      <div class="tbl-wrap hide-sm"><table class="tbl"><thead><tr><th>کاربر</th><th>شناسه</th><th>کیف پول</th><th>وضعیت</th><th></th></tr></thead><tbody>${users.map(row).join('')}</tbody></table></div>
      <div class="show-sm">${users.map(card).join('') || '<div class="empty">کاربری پیدا نشد</div>'}</div>`;
  }
  if (t === 'chats') {
    const q = adminQ.toLowerCase();
    let chats = DB.chats.filter(c => c.type !== 'private');
    if (q) chats = chats.filter(c => c.title.toLowerCase().includes(q));
    chats.sort((a, b) => b.created - a.created);
    const flags = c => `${c.locked ? '<span class="status-pill warn">قفل ارسال</span> ' : ''}${c.noAttack ? '<span class="status-pill warn">بدون حمله</span> ' : ''}${c.attacked && c.attacked.type === 'full' ? '<span class="status-pill ok">فتح‌شده</span> ' : ''}`;
    return `<h2 class="admin-h1">گفتگوها <small>گروه‌ها و کانال‌ها</small></h2>
      <div class="admin-toolbar"><div class="search-wrap">${icon('search', 'sm')}<input id="admin-search" placeholder="جست‌وجو با نام گفتگو" value="${esc(adminQ)}"></div></div>
      <div class="tbl-wrap hide-sm"><table class="tbl"><thead><tr><th>گفتگو</th><th>نوع</th><th>مالک</th><th>اعضا</th><th>پیام</th><th></th></tr></thead><tbody>${chats.map(c => `<tr><td><div class="cell-user">${chatAvatar(c)}<div><b>${esc(c.title)}</b><span>${isSystemChat(c) ? 'رسمی' : fmtDay(c.created)} ${flags(c)}</span></div></div></td><td>${c.type === 'group' ? 'گروه' : 'کانال'}</td><td>${esc(userById(c.owner) ? userById(c.owner).name : '—')}</td><td>${fa(c.members.length)}</td><td>${fa(chatMsgs(c.id).length)}</td><td><div class="actions"><button class="ibtn" data-act="admin-view-chat" data-id="${c.id}" title="مشاهده">${icon('eye')}</button>${c.type !== 'private' ? `<button class="ibtn" data-act="admin-lock" data-id="${c.id}" title="${c.locked ? 'باز کردن ارسال' : 'قفل ارسال'}">${icon(c.locked ? 'lock' : 'eyeoff')}</button><button class="ibtn" data-act="admin-noattack" data-id="${c.id}" title="ممنوعیت حمله">${icon('swords')}</button>` : ''}${!isSystemChat(c) ? `<button class="ibtn danger" data-act="admin-del-chat" data-id="${c.id}" title="حذف">${icon('trash')}</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>
      <div class="show-sm">${chats.map(c => `<div class="m-card"><div class="top">${chatAvatar(c)}<div style="flex:1;min-width:0"><b>${esc(c.title)}</b><div class="muted-text" style="font-size:12.5px">${c.type === 'group' ? 'گروه' : 'کانال'} · مالک: ${esc(userById(c.owner) ? userById(c.owner).name : '—')}${isSystemChat(c) ? ' · رسمی' : ''}</div></div></div><div class="meta"><span>${fa(c.members.length)} عضو</span><span>${fa(chatMsgs(c.id).length)} پیام</span><span>${flags(c)}</span></div><div class="acts"><button class="btn ghost sm" data-act="admin-view-chat" data-id="${c.id}">${icon('eye', 'sm')} مشاهده</button>${c.type !== 'private' ? `<button class="btn ghost sm" data-act="admin-lock" data-id="${c.id}">${c.locked ? 'باز کردن ارسال' : 'قفل ارسال'}</button><button class="btn ghost sm" data-act="admin-noattack" data-id="${c.id}">${c.noAttack ? 'اجازهٔ حمله' : 'ممنوعیت حمله'}</button>` : ''}${!isSystemChat(c) ? `<button class="btn danger sm" data-act="admin-del-chat" data-id="${c.id}">حذف</button>` : ''}</div></div>`).join('') || '<div class="empty">گفتگویی پیدا نشد</div>'}</div>`;
  }
  if (t === 'reports') {
    const q = adminQ.toLowerCase();
    let reports = DB.reports.slice().reverse();
    if (q) reports = reports.filter(r => (r.reason + ' ' + (r.msgText || '') + ' ' + (r.desc || '')).toLowerCase().includes(q));
    return `<h2 class="admin-h1">گزارش‌ها <small>${fa(openReportsCount().length)} گزارش باز</small></h2>
      <div class="admin-toolbar"><div class="search-wrap">${icon('search', 'sm')}<input id="admin-search" placeholder="جست‌وجو در گزارش‌ها" value="${esc(adminQ)}"></div></div>
      ${reports.length ? reports.map(r => { const rep = userById(r.reporterId); const tgt = r.targetId ? userById(r.targetId) : null; const ch = r.chatId ? chatById(r.chatId) : null; const m = r.msgId ? msgById(r.msgId) : null; return `<div class="panel-card">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px"><span class="status-pill ${r.status === 'open' ? 'warn' : 'ok'}">${r.status === 'open' ? 'باز' : 'بررسی‌شده'}</span><b>${r.type === 'feedback' ? 'بازخورد' : 'گزارش: ' + esc(r.reason)}</b><span class="muted-text" style="margin-inline-start:auto;font-size:12.5px">${fmtDay(r.date)} ${fmtTime(r.date)}</span></div>
        ${r.type === 'feedback' ? `<p style="white-space:pre-wrap;margin:4px 0 8px">${esc(r.msgText)}</p><div class="muted-text" style="font-size:13px">از: ${esc(rep ? rep.name : '؟')} <span class="ltr">${esc(r.reporterId || '')}</span></div>` : `<p style="white-space:pre-wrap;margin:4px 0 8px;background:var(--bg);border-radius:8px;padding:8px 10px">${esc(m ? m.text : '(پیام حذف شده)')}</p>${r.desc ? `<p style="white-space:pre-wrap;margin:0 0 8px;font-size:13.5px">💬 توضیح کاربر: ${esc(r.desc)}</p>` : ''}
          <div class="muted-text" style="font-size:13px">گزارش‌دهنده: ${esc(rep ? rep.name : '؟')} <span class="ltr">${esc(r.reporterId || '')}</span><br>موضوع: ${esc(tgt ? tgt.name : 'کاربر حذف‌شده')} ${tgt ? `<span class="ltr">${esc(tgt.id)}</span>` : ''}${ch ? `<br>گفتگو: ${esc(ch.type === 'private' ? 'خصوصی' : ch.title)}` : ''}</div>`}
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
          ${r.type !== 'feedback' && m ? `<button class="btn ghost sm" data-act="admin-del-msg" data-id="${m.id}">حذف پیام</button>` : ''}
          ${r.type !== 'feedback' && tgt && tgt.id !== ADMIN_ID ? `<button class="btn ghost sm" data-act="admin-ban" data-id="${tgt.id}">${isBanned(tgt) ? 'رفع بن' : 'بن کاربر'}</button>` : ''}
          ${r.type !== 'feedback' && ch ? `<button class="btn ghost sm" data-act="admin-view-chat" data-id="${ch.id}">مشاهدهٔ گفتگو</button>` : ''}
          ${r.type !== 'feedback' && tgt ? `<button class="btn ghost sm" data-act="admin-ghost" data-id="${tgt.id}">ورود روح</button>` : ''}
          ${r.status === 'open' ? `<button class="btn sm" data-act="admin-resolve" data-id="${r.id}">${icon('check', 'sm')} بررسی‌شده</button>` : `<button class="btn ghost sm" data-act="admin-del-report" data-id="${r.id}">حذف گزارش</button>`}
        </div></div>`; }).join('') : '<div class="empty">گزارشی وجود ندارد 🎉</div>'}`;
  }
  if (t === 'broadcast') {
    return `<h2 class="admin-h1">پیام گروهی <small>ارسال پیام رسمی به همهٔ کاربران از سوی حساب رسمی</small></h2>
      <div class="panel-card"><h4>متن پیام</h4><textarea class="input" id="bc-text" rows="5" maxlength="2000" placeholder="متن اعلان را بنویسید... (مارک‌داون پشتیبانی می‌شود)"></textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" data-act="broadcast">${icon('send', 'sm flip')} ارسال به همه (${fa(allUsers().filter(u => u.id !== ADMIN_ID).length)} کاربر)</button><button class="btn ghost" data-act="broadcast-channel">${icon('mega', 'sm')} ارسال به کانال سازمان ملل</button></div></div>
      <div class="panel-card"><h4>آخرین پیام‌های گروهی</h4><div id="bc-history"></div></div>`;
  }
  if (t === 'finance') {
    const users = allUsers(); const total = users.reduce((a, u) => a + (u.wallet ? u.wallet.balance : 0), 0);
    const tx = []; users.forEach(u => (u.wallet && u.wallet.tx || []).forEach(x => tx.push(Object.assign({ user: u }, x))));
    tx.sort((a, b) => b.date - a.date);
    const sum = k => tx.filter(x => x.type === k).reduce((a, x) => a + Math.abs(x.amount), 0);
    const txName = { earn: 'کسب از پیام', reward: 'جایزهٔ نشان', attack: 'حمله', slot: 'ظرفیت', deposit: 'واریز مدیریت' };
    return `<h2 class="admin-h1">مالی <small>کیف پول کاربران و گردش تومان</small></h2>
      <div class="stats">${[['wallet', fmtMoney(total), 'موجودی کل'], ['download', fmtMoney(sum('deposit')), 'واریز مدیریت'], ['earn', fmtMoney(sum('earn')), 'کسب از پیام'], ['swords', fmtMoney(sum('attack')), 'هزینهٔ حمله'], ['bolt', fmtMoney(sum('reward')), 'جایزه‌ها'], ['crown', fmtMoney(sum('premium')), 'فروش پریمیوم']].map(([ic, n, l]) => `<div class="stat">${icon(ic)}<div><b>${n}</b><span>${l}</span></div></div>`).join('')}</div>
      <div class="panel-card"><h4>واریز به کاربر</h4><div style="display:flex;gap:8px;flex-wrap:wrap"><select class="input" id="dep-user" style="flex:1;min-width:160px">${users.filter(u => u.id !== ADMIN_ID).map(u => `<option value="${u.id}">${esc(u.name)} (${esc(u.id)})</option>`).join('')}</select><input class="input ltr" id="dep-amount" type="number" min="1" placeholder="مبلغ (تومان)" style="width:140px"><input class="input" id="dep-note" placeholder="توضیح (اختیاری)" style="flex:1;min-width:140px"><button class="btn" data-act="admin-deposit">واریز</button></div></div>
      <div class="panel-card"><h4>قیمت پریمیوم</h4><p class="muted-text">کاربران پریمیوم را با تومانِ کیف پول می‌خرند (30 روز). 0 یعنی رایگان.</p><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input class="input ltr" id="site-premium" type="number" min="0" max="10000000" value="${DB.site.premiumPrice ?? 50000}" style="width:150px"><span>تومان</span><button class="btn sm" data-act="site-save-premium">ذخیره</button></div></div>
      <div class="panel-card"><h4>آخرین گردش‌ها</h4>${tx.length ? tx.slice(0, 40).map(x => `<div class="row" style="padding:6px 0"><div class="r-main"><span class="r-title">${esc(x.user.name)} — ${txName[x.type] || x.type}</span><span class="r-sub">${esc(x.note || '')} · ${fmtDay(x.date)} ${fmtTime(x.date)}</span></div><b class="tx-amt ${x.amount > 0 ? 'pos' : 'neg'}">${x.amount > 0 ? '+' : ''}${fmtMoney(x.amount)}</b></div>`).join('') : '<p class="muted-text">گردشی ثبت نشده</p>'}</div>`;
  }
  if (t === 'attacks') {
    const list = DB.attacks.slice().reverse();
    return `<h2 class="admin-h1">حمله‌ها <small>همهٔ حمله‌های ثبت‌شده</small></h2>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>حمله</th><th>گروه</th><th>مهاجم</th><th>پیشرفت</th><th>وضعیت</th><th>زمان</th></tr></thead><tbody>${list.map(a => { const c = chatById(a.chatId), u = userById(a.by), at = ATTACKS[a.type]; return `<tr><td>${at.emoji} ${at.name}</td><td>${esc(c ? c.title : '—')}</td><td>${esc(u ? u.name : '—')}</td><td>${fa(Math.min(a.words, a.needed))}/${fa(a.needed)}</td><td><span class="status-pill ${a.status === 'success' ? 'ok' : a.status === 'running' ? 'warn' : 'bad'}">${a.status === 'success' ? 'موفق' : a.status === 'running' ? 'در جریان' : 'شکست'}</span></td><td>${fmtDay(a.started)} ${fmtTime(a.started)}</td></tr>`; }).join('')}</tbody></table></div>${!list.length ? '<div class="empty">هنوز حمله‌ای ثبت نشده</div>' : ''}`;
  }
  if (t === 'ai') {
    return `<h2 class="admin-h1">دستیار هوشمند <small>مدیریت حساب دستیار و سقف پیام‌ها</small></h2>
      <div class="panel-card"><div style="display:flex;align-items:center;gap:12px">${userAvatar(userById(AI_ID), 'lg')}<div><b style="font-size:16px">دستیار هوشمند</b><div class="muted-text" style="font-size:13px">حساب رسمی بدون شناسه؛ در گروه‌ها مدیر خودکار و مجری دستورات</div></div></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn ghost" data-act="admin-ghost" data-id="ai">${icon('ghost', 'sm')} ورود روح به حساب دستیار</button><button class="btn ghost" data-act="open-ai">${icon('msg', 'sm')} گفتگو با دستیار</button></div></div>
      <div class="panel-card"><h4>سقف پیام برای کاربران عادی</h4><p class="muted-text">مدیر سایت نامحدود است.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input ltr" id="ai-permin" type="number" min="1" value="${DB.site.aiPerMin}" style="width:130px" title="پیام در دقیقه"><span style="align-self:center">پیام در دقیقه</span><input class="input ltr" id="ai-perday" type="number" min="1" value="${DB.site.aiPerDay}" style="width:130px"><span style="align-self:center">پیام در روز</span><button class="btn sm" data-act="ai-limits-save">ذخیره</button></div></div>
      <div class="panel-card"><h4>مغز دستیار (Agnes)</h4><p class="muted-text" style="margin:0 0 8px">دستیار با کلیدهای هوش مصنوعی Agnes که فقط در تنظیمات محرمانهٔ سرور نگهداری می‌شوند پاسخ می‌دهد؛ کلیدها هرگز داخل کد برنامه قرار نمی‌گیرند.</p><div id="ai-status" class="muted-text" style="font-size:13px">در حال دریافت وضعیت…</div></div>`;
  }
  return `<h2 class="admin-h1">تنظیمات سایت <small>تنظیمات کلی جهان چهارم</small></h2>
    <div class="panel-card"><h4>امنیت ورود مدیر</h4><p class="muted-text">جملهٔ امنیتی که پس از رمز عبور از شما پرسیده می‌شود.</p><div class="input" style="display:flex;align-items:center;gap:8px;color:var(--text2)"><span style="flex:1" class="muted-text">•••••••••••• (برای امنیت نمایش داده نمی‌شود)</span><button class="btn ghost sm" data-act="admin-phrase">تغییر</button></div></div>
    <div class="panel-card"><h4>پیام خوش‌آمد</h4><p class="muted-text">این پیام پس از ثبت‌نام از سوی حساب رسمی ارسال می‌شود. {name} و {id} جایگزین می‌شوند.</p><textarea class="input" id="site-welcome" rows="5" maxlength="1500">${esc(DB.site.welcome)}</textarea><div style="margin-top:10px"><button class="btn sm" data-act="site-save-welcome">ذخیرهٔ پیام خوش‌آمد</button></div></div>
    <div class="panel-card"><h4>سقف کسب تومان</h4><p class="muted-text">حداکثر تومانی که هر کاربر در هر 10 ثانیه با پیام در گروه به دست می‌آورد (پیش‌فرض 4).</p><div style="display:flex;gap:8px;align-items:center"><input class="input ltr" id="site-earncap" type="number" min="0" max="50" value="${DB.site.earnCap}" style="width:120px"><button class="btn sm" data-act="site-save-earncap">ذخیره</button></div></div>
    <div class="panel-card"><h4>پشتیبان‌گیری</h4><p class="muted-text">نسخهٔ پشتیبان از تمام داده‌ها (کاربران، گفتگوها، پیام‌ها، کیف پول‌ها). با بروزرسانی برنامه هیچ داده‌ای پاک نمی‌شود.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" data-act="site-export">${icon('download')} دانلود نسخهٔ پشتیبان</button><button class="btn ghost" data-act="site-import">${icon('refresh')} بازیابی از فایل</button></div></div>
    <div class="panel-card"><h4>درباره</h4><p class="muted-text" style="margin:0">جهان چهارم نسخهٔ ${APP_VERSION} · داده‌ها به‌صورت محلی روی این دستگاه ذخیره می‌شوند.</p></div>`;
}
function adminBanMenu(id) {
  const u = userById(id); if (!u || id === ADMIN_ID) return;
  const opts = [['بن دائمی', FOREVER], ['بن 1 ساعت', HOUR], ['بن 1 روز', DAY], ['بن 7 روز', 7 * DAY], ['بن 30 روز', 30 * DAY]];
  const items = isBanned(u) ? [{ icon: 'checkc', label: 'رفع بن', onClick: () => setBan(id, null) }] : opts.map(([l, d]) => ({ icon: 'ban', label: l, danger: true, onClick: () => setBan(id, d >= FOREVER ? FOREVER : Date.now() + d) })).concat([{ icon: 'clock', label: 'بن زمان دلخواه…', danger: true, onClick: async () => { const v = await promptDialog('بن زمان‌دار', 'مدت را به ساعت وارد کنید:', { okLabel: 'بن', placeholder: 'مثلاً 12' }); if (!v) return; const h = +toEn(v); if (!h || h <= 0) { toast('عدد درست وارد کنید'); return; } setBan(id, Date.now() + h * HOUR); } }]);
  showMenu(items, window.innerWidth - 20, 120, `<div style="padding:6px 16px 8px;font-weight:700;font-size:14px">${esc(u.name)}</div>`);
}
async function setBan(id, until) {
  const u = userById(id); if (!u) return;
  if (until !== null && !await confirmDialog('بن کاربر', `${u.name} تا ${until >= FOREVER ? 'همیشه' : fmtDay(until) + ' ساعت ' + fmtTime(until)} نمی‌تواند وارد حسابش شود.`, 'بن', true)) return;
  mutate(db => {
    const x = db.users.find(y => y.id === id); if (!x) return;
    if (until === null) { x.banned = false; delete x.bannedUntil; notifyUser(db, id, 'restrict', '✅ **مسدودی حساب شما برداشته شد.** اکنون می‌توانید وارد حساب شوید.'); }
    else {
      x.banned = true; x.bannedUntil = until; db.sessions = db.sessions.filter(s => s.id !== id); x.online = false;
      notifyUser(db, id, 'restrict', `⛔ **حساب شما توسط مدیریت سایت مسدود شد**${until >= FOREVER ? ' (دائمی).' : ' تا ' + fmtDay(until) + ' ساعت ' + fmtTime(until) + '.'}\nبرای پیگیری، از این گفتگو با مدیریت هماهنگ کنید.`);
    }
  });
  toast(until === null ? 'بن برداشته شد' : 'کاربر بن شد'); nav.render(); renderDrawer();
}
function openRestrictDialog(id) {
  const u = userById(id); if (!u) return;
  const keys = [['msg', 'ارسال پیام'], ['attack', 'حمله به گروه‌ها'], ['create', 'ساخت گروه/کانال'], ['earn', 'کسب تومان']];
  const opts = [[0, 'بدون محدودیت'], [HOUR, '1 ساعت'], [DAY, '1 روز'], [7 * DAY, '7 روز'], [30 * DAY, '30 روز'], [FOREVER, 'دائمی']];
  const md = modal({ title: `محدودیت‌های ${u.name}`, body: keys.map(([k, l]) => { const cur = (u.restrict[k] || 0); const on = cur > Date.now(); const val = on ? (cur >= FOREVER ? 'inf' : 'tmp') : '0'; return `<div class="row"><div class="r-main"><span class="r-title">${l}</span>${on ? `<span class="r-sub">${cur >= FOREVER ? 'دائمی' : 'تا ' + fmtDay(cur) + ' ' + fmtTime(cur)}</span>` : ''}</div><select class="input rs-sel" data-rk="${k}" style="width:150px;padding:6px 10px">${opts.map(([d, l2]) => `<option value="${d >= FOREVER ? 'inf' : d}" ${val === 'inf' && d >= FOREVER || val === 'tmp' && d > 0 && d < FOREVER || val === '0' && d === 0 ? 'selected' : ''}>${l2}</option>`).join('')}</select></div>`; }).join(''), buttons: [{ label: 'لغو', onClick: () => { } }, { label: 'ذخیره', cls: 'primary', onClick: w => { const r = {}; $$('[data-rk]', w).forEach(sel => { const v = sel.value; r[sel.dataset.rk] = v === '0' ? 0 : v === 'inf' ? FOREVER : Date.now() + (+v); }); mutate(db => { const x = db.users.find(x => x.id === id); x.restrict = r; const L = { msg: 'ارسال پیام', attack: 'حمله به گروه‌ها', create: 'ساخت گروه/کانال', earn: 'کسب تومان' }; const parts = Object.keys(r).filter(k => r[k] > Date.now()).map(k => `• **${L[k]}** — ${r[k] >= FOREVER ? 'دائمی' : 'تا ' + fmtDay(r[k]) + ' ساعت ' + fmtTime(r[k])}`); notifyUser(db, id, 'restrict', parts.length ? `🚫 **محدودیت‌های جدید حساب شما توسط مدیریت سایت:**\n${parts.join('\n')}` : '✅ **همهٔ محدودیت‌های حساب شما برداشته شد.**'); }); toast('محدودیت‌ها ذخیره شد'); nav.render(); } }] });
}
function openWalletAdmin(id) {
  const u = userById(id); if (!u) return;
  const md = modal({ title: `کیف پول ${u.name}`, body: `<div class="muted-text" style="margin-bottom:8px">موجودی فعلی: <b>${fmtMoney(u.wallet.balance)} تومان</b></div><div class="field"><label>واریز تومان</label><div style="display:flex;gap:6px"><input class="input ltr" id="wa-amt" type="number" min="0" placeholder="مبلغ" style="flex:1"><input class="input" id="wa-note" placeholder="توضیح (اختیاری)" style="flex:1"></div></div><div class="field"><label>سقف کسب در هر 10 ثانیه</label><div style="display:flex;gap:6px;align-items:center"><input class="input ltr" id="wa-cap" type="number" min="0" max="50" value="${earnCapOf(u)}" style="width:110px"><button class="btn ghost sm" id="wa-cap-default">پیش‌فرض سایت</button></div></div>`, buttons: [{ label: 'بستن', onClick: () => { } }, { label: 'ذخیرهٔ سقف', cls: 'ghost', onClick: w => { const v = +w.querySelector('#wa-cap').value; if (!(v >= 0)) { toast('عدد درست وارد کنید'); return true; } mutate(db => { db.users.find(x => x.id === id).earnCap = v; notifyUser(db, id, 'wallet', `⚙️ سقف کسب تومان شما توسط مدیریت سایت به **${fa(v)} تومان در هر 10 ثانیه** تغییر کرد.`); }); toast('سقف ذخیره شد'); } }, { label: 'واریز', cls: 'primary', onClick: w => { const amt = Math.round(+w.querySelector('#wa-amt').value); const note = w.querySelector('#wa-note').value.trim(); if (!(amt > 0)) { toast('مبلغ را وارد کنید'); return true; } mutate(db => { credit(db, id, amt, 'deposit', note || 'واریز مدیریت'); notifyUser(db, id, 'wallet', `💰 **${fmtMoney(amt)} تومان** توسط مدیریت سایت به کیف پول شما واریز شد${note ? ' — «' + stripMd(note) + '»' : ''}.\nموجودی فعلی: **${fmtMoney(db.users.find(x => x.id === id).wallet.balance)} تومان**`); }); toast(`${fmtMoney(amt)} تومان واریز شد ✓`); nav.render(); } }] });
  $('#wa-cap-default', md.wrap).onclick = () => { $('#wa-cap', md.wrap).value = DB.site.earnCap; };
}
function adminUserModal(id) {
  const u = userById(id); if (!u) return;
  const chats = DB.chats.filter(c => c.members.includes(u.id));
  const msgs = DB.messages.filter(m => m.senderId === u.id);
  const md = modal({ title: 'جزئیات کاربر', body: `<div style="display:flex;gap:14px;align-items:center;margin-bottom:10px">${userAvatar(u, 'lg', `style="${shameGlow(u)}"`)}<div><b style="font-size:16px">${nameHTML(u)}</b><div class="muted-text ltr" style="text-align:right">ID ${esc(u.id)}</div></div></div>
    <p class="muted-text" style="margin:0 0 8px">${esc(u.bio || 'بدون بیوگرافی')}</p>
    <div class="info-stats" style="margin:0"><div><b>${fa(chats.length)}</b>گفتگو</div><div><b>${fa(msgs.length)}</b>پیام</div><div><b>${fmtMoney(u.wallet.balance)}</b>تومان</div><div><b>${fa(u.fullWins || 0)}</b>فتح</div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px"><button class="btn sm" data-m="ghost">ورود روح</button><button class="btn ghost sm" data-m="msg">ارسال پیام</button><button class="btn ghost sm" data-m="wallet">کیف پول</button>${u.id !== ADMIN_ID ? `<button class="btn ghost sm" data-m="restrict">محدودیت‌ها</button><button class="btn ghost sm" data-m="ban">${isBanned(u) ? 'رفع بن' : 'بن'}</button><button class="btn danger sm" data-m="del">حذف حساب</button>` : ''}</div>`, buttons: [{ label: 'بستن', onClick: () => { } }] });
  $$('[data-m]', md.wrap).forEach(b => b.onclick = async () => {
    const k = b.dataset.m; md.close();
    if (k === 'ghost') ghostLogin(u.id);
    if (k === 'msg') nav.push({ page: 'chat', id: ensurePrivateChat(ADMIN_ID, u.id) });
    if (k === 'wallet') openWalletAdmin(u.id);
    if (k === 'restrict') openRestrictDialog(u.id);
    if (k === 'ban') adminBanMenu(u.id);
    if (k === 'del') await adminDeleteUser(u.id);
  });
}

async function adminDeleteUser(id) {
  const u = userById(id); if (!u || id === ADMIN_ID || u.isAI) return;
  if (!await confirmDanger('حذف حساب', `حساب ${u.name} و تمام پیام‌هایش حذف می‌شود.`, 'ادامه', `حساب ${u.name} برای همیشه حذف می‌شود و کاربر دیگر نمی‌تواند وارد شود. مطمئن هستید؟`)) return;
  mutate(db => {
    db.users = db.users.filter(x => x.id !== id);
    db.sessions = (db.sessions || []).filter(s => s.id !== id);
    db.chats.forEach(c => { c.members = c.members.filter(m => m !== id); c.admins = c.admins.filter(m => m !== id); if (c.owner === id) c.owner = c.admins[0] || c.members[0] || null; });
    db.chats = db.chats.filter(c => c.type === 'private' ? c.members.length === 2 : c.members.length > 0);
    const keep = new Set(db.chats.map(c => c.id));
    db.messages = db.messages.filter(m => keep.has(m.chatId));
    db.reports.forEach(r => { if (r.reporterId === id) r.reporterId = null; });
    delete db.uc[id];
  });
  toast('حساب حذف شد'); nav.render(); renderChatList(); renderDrawer();
}

/* ================= پس از رندر ================= */
function afterRender(top) {
  if (!top) return;
  if (top.page === 'chat') {
    const el = $('#msgs');
    if (el) { el.scrollTop = el.scrollHeight; el.onscroll = updateScrollBtn; }
    renderOpenChat();
    renderAttackBar(); ensureAttackTimer();
    $$('.md-tool').forEach(b => b.onclick = () => wrapSelection(b.dataset.md, b.dataset.mdEnd));
    const ta = $('#composer-input');
    if (ta) {
      const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; $('#send-btn').disabled = !ta.value.trim(); };
      ta.oninput = grow;
      ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); doSend(); } };
      grow();
      if (window.innerWidth >= 900) ta.focus();
    }
    if (top.q !== undefined && top.q) toggleChatSearch(true);
  }
  if (top.page === 'new') {
    const list = $('#new-list');
    if (top.type === 'private') {
      renderNewList(list, '', null);
      wireIdSearch($('#new-search'), q => renderNewList(list, q, null));
      list.onclick = e => { const el = e.target.closest('[data-pick]'); if (el) nav.reset([{ page: 'chat', id: ensurePrivateChat(CUR, el.dataset.pick) }]); };
    } else {
      newChatPhoto = null; newChatSel = new Set();
      const chips = $('#new-chips');
      const drawChips = () => { chips.innerHTML = [...newChatSel].map(id => { const u = userById(id); return u ? `<span class="chip">${esc(u.name)}<button type="button" data-x="${id}">${icon('close', 'sm')}</button></span>` : ''; }).join(''); $$('[data-x]', chips).forEach(b => b.onclick = () => { newChatSel.delete(b.dataset.x); drawChips(); draw($('#new-search').value.trim()); }); };
      const draw = q => renderNewList(list, q, newChatSel);
      list.onclick = e => { const el = e.target.closest('[data-pick]'); if (!el) return; const id = el.dataset.pick; if (newChatSel.has(id)) newChatSel.delete(id); else newChatSel.add(id); drawChips(); draw($('#new-search').value.trim()); };
      draw(''); drawChips();
      wireIdSearch($('#new-search'), q => draw(q));
      const aiBtn = $('#new-ai'); if (aiBtn) aiBtn.onclick = () => { if (!newChatSel.has(AI_ID)) { newChatSel.add(AI_ID); drawChips(); toast('دستیار هوشمند به فهرست اضافه شد 🤖'); } };
      $('#new-title').oninput = () => { $('#new-title').classList.remove('err'); $('#new-title-err').textContent = ''; };
      $('#create-btn').onclick = () => createNewChat(top.type);
    }
  }
  if (top.page === 'admin') {
    const s = $('#admin-search');
    if (s) s.oninput = e => { adminQ = e.target.value.trim(); adminQTab = top.tab || adminTab; $('#admin-content').innerHTML = adminContent(top.tab || adminTab); afterRender(top); const s2 = $('#admin-search'); if (s2) { s2.focus(); try { s2.setSelectionRange(s2.value.length, s2.value.length); } catch (x) { } } };
    const bc = $('#bc-history'); if (bc) bc.innerHTML = DB.messages.filter(m => m.senderId === OFFICIAL_ID && m.broadcast && m.chatId !== UN_CHANNEL).slice(-5).reverse().map(m => `<div class="row" style="padding:6px 0"><div class="r-main"><span class="r-title ellipsis">${esc(m.text)}</span><span class="r-sub">${fmtDay(m.date)} ${fmtTime(m.date)}</span></div></div>`).join('') || '<p class="muted-text">هنوز پیام گروهی ارسال نشده</p>';
  }
  if (top.page === 'settings' && top.sub === 'profile') {
    $('#profile-name').oninput = () => { $('#profile-name').classList.remove('err'); $('#profile-name-err').textContent = ''; };
    $('#profile-save').onclick = saveProfile;
  }
}

/* ================= رویدادهای سراسری ================= */
let suppressClick = false;
function bindGlobal() {
  const app = $('#app'), auth = $('#auth');
  const handler = async e => {
    if (suppressClick) { suppressClick = false; return; }
    const bub = !e.target.closest('[data-act], a') ? e.target.closest('.bubble') : null;
    if (bub) {
      const row = bub.closest('.msg-row');
      const m = row && msgById(row.dataset.mid);
      const cc = row && chatById(m.chatId);
      if (m && cc && !m.svc) { const r = bub.getBoundingClientRect(); msgMenu(m, cc, e.clientX || r.left + 30, e.clientY || r.bottom + 6); }
      return;
    }
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, id = el.dataset.id;
    switch (act) {
      case 'admin-bell': nav.push({ page: 'chat', id: ensurePrivateChat(ADMIN_ID, OFFICIAL_ID) }); return;
      case 'open-ai': closeDrawer(); nav.reset([{ page: 'chat', id: ensurePrivateChat(CUR, AI_ID) }]); return;
      case 'open-wallet': closeDrawer(); nav.push({ page: 'wallet' }); return;
      case 'open-folders': closeDrawer(); nav.push({ page: 'folders' }); return;
      case 'folder': state.folder = id || null; renderFolderTabs(); renderChatList(); return;
      case 'folder-new': openFolderDialog(); return;
      case 'folder-edit': openFolderDialog(foldersOf(CUR).find(f => f.id === id)); return;
      case 'folder-del': { const f = foldersOf(CUR).find(x => x.id === id); if (f && await confirmDialog('حذف پوشه', `پوشهٔ «${f.name}» حذف می‌شود (گفتگوها باقی می‌مانند).`, 'حذف', true)) { mutate(db => { db.folders[CUR] = db.folders[CUR].filter(x => x.id !== id); }); if (state.folder === id) state.folder = null; renderFolderTabs(); renderChatList(); nav.render(); } return; }
      case 'exit-ghost': exitGhost(); return;
      case 'buy-premium': buyPremium(); return;
      case 'admin-premium': { const uid2 = el.dataset.id; const v = await promptDialog('پریمیوم', 'چند روز پریمیوم داده شود؟ (0 = پایان پریمیوم)', { placeholder: 'مثلاً 30', okLabel: 'ثبت' }); if (v === null || v === '') return; const days = Math.round(+toEn(v)); if (!(days >= 0 && days <= 3650)) { toast('عدد درست وارد کنید (0 تا 3650)'); return; } if (window.JC_SYNC) { adminApi('/api/admin/premium', { id: uid2, days }).then(d => { toast(d.message); nav.render(); }).catch(e => toast(e.message)); return; } mutate(db => { const x = db.users.find(y => y.id === uid2); if (!x) return; x.premiumUntil = days ? Math.max(Date.now(), x.premiumUntil || 0) + days * DAY : 0; notifyUser(db, uid2, 'wallet', days ? '💎 **' + fa(days) + ' روز پریمیوم** توسط مدیریت سایت به حساب شما اضافه شد.' : '💎 اشتراک پریمیوم شما توسط مدیریت سایت پایان یافت.'); }); nav.render(); toast(days ? fa(days) + ' روز پریمیوم داده شد' : 'پریمیوم پایان یافت'); return; }
      case 'site-save-premium': { const v = Math.round(+$('#site-premium').value); if (!(v >= 0 && v <= 10000000)) { toast('عدد درست وارد کنید'); return; } if (window.JC_SYNC) { adminApi('/api/admin/site', { premiumPrice: v }).then(() => { DB.site.premiumPrice = v; if (SYNC.mirror) SYNC.mirror.site = j(DB.site); toast('ذخیره شد ✓'); }).catch(e => toast(e.message)); return; } mutate(db => { db.site.premiumPrice = v; }); toast('ذخیره شد ✓'); return; }
      case 'md-toggle': { const tb = $('#md-toolbar'); if (tb) tb.classList.toggle('hidden'); return; }
      case 'send-photo': { const url = await pickFromGallery(1280); if (url) doSend({ photo: url }); return; }
      case 'send-poll': openPollComposer(); return;
      case 'vote': { const m = msgById(id); if (!m || !m.poll) return; const i = +el.dataset.i; mutate(db => { const x = db.messages.find(y => y.id === id); if (!x) return; x.poll.options.forEach((o, k) => { o.votes = o.votes.filter(v => v !== CUR); }); x.poll.options[i].votes.push(CUR); }); refreshChat(m.chatId); return; }
      case 'open-comments': openComments(id); return;
      case 'view-photo': viewPhoto(el.getAttribute('src')); return;
      case 'open-user': openProfilePopup(id, el.dataset.chat || (nav.top() && nav.top().page === 'chat' ? nav.top().id : null)); return;
      case 'set-title': openTitleDialog(id, el.dataset.chat); return;
      case 'member-menu': memberManageMenu(userById(id), chatById(el.dataset.chat), window.innerWidth / 2, 100); return;
      case 'copy-link': { const c = chatById(id); if (c) copyText(linkURL(c.link)); toast('لینک کپی شد'); return; }
      case 'send-voice': toggleVoiceRecorder(); return;
      case 'send-file': { const f = await pickFile(); if (f) doSend({ file: f }); return; }
      case 'play-voice': playVoice(msgById(id)); return;
      case 'open-file': openFile(msgById(id)); return;
      case 'join-link': if (el.dataset.code) joinByLink(el.dataset.code); else openLinkJoin(); return;
      case 'edit-photo': { const url = await pickFromGallery(512); if (url) { mutate(db => { const ch = db.chats.find(x => x.id === id); if (ch) ch.avatar = url; }); nav.render(); renderChatList(); } return; }
      case 'edit-about': { const c = chatById(id); const v = await promptDialog('توضیحات', '', { value: c ? c.about || '' : '', multiline: true, okLabel: 'ذخیره' }); if (v === null) return; mutate(db => { const ch = db.chats.find(x => x.id === id); if (ch) ch.about = v; }); nav.render(); toast('ذخیره شد ✓'); return; }
      case 'edit-sign': openEmblemPicker(id); return;
      case 'attack-log': nav.push({ page: 'attacklog', id }); return;
      case 'attack-stop': { if (window.JC_SYNC) { syncTyped('/api/attack-stop', { id }).then(d => { toast('حمله متوقف شد و مهاجم 15 دقیقه سکوت شد'); renderOpenChat(); renderChatList(); renderDrawer(); }).catch(e => toast(e.message)); return; } mutate(db => { const a = db.attacks.find(x => x.id === id); if (a && a.status === 'running') attackStop(db, a, CUR); }); toast('حمله متوقف شد'); renderOpenChat(); renderChatList(); renderDrawer(); return; }
      case 'ghost-user': ghostLogin(id); return;
      case 'delete-account': await deleteAccount(); return;
      case 'privacy-rule': openPrivacyRule(el.dataset.key); return;
      case 'bg-from-gallery': { const url = await pickFromGallery(1600); if (url) { setSetting('bgImage', url); nav.render(); toast('پس‌زمینه تنظیم شد ✓'); } return; }
      case 'bg-remove': setSetting('bgImage', null); nav.render(); toast('تصویر پس‌زمینه حذف شد'); return;
      case 'admin-ghost': ghostLogin(id); return;
      case 'admin-wallet': openWalletAdmin(id); return;
      case 'admin-restrict': openRestrictDialog(id); return;
      case 'admin-lock': { const c = chatById(id); if (window.JC_SYNC && c) { adminApi('/api/admin/chat', { id, action: c.locked ? 'unlock' : 'lock' }).then(d => { toast(d.message); nav.render(); }).catch(e => toast(e.message)); return; } if (c) { mutate(db => { const ch = db.chats.find(x => x.id === id); ch.locked = !ch.locked; addService(db, id, ch.locked ? '🔒 ارسال پیام توسط مدیریت سایت قفل شد' : '🔓 ارسال پیام باز شد'); }); toast(c.locked ? 'قفل ارسال برداشته شد' : 'ارسال پیام قفل شد 🔒'); nav.render(); } return; }
      case 'admin-noattack': { const c = chatById(id); if (window.JC_SYNC && c) { adminApi('/api/admin/chat', { id, action: c.noAttack ? 'attackable' : 'noattack' }).then(d => { toast(d.message); nav.render(); }).catch(e => toast(e.message)); return; } if (c) { mutate(db => { const ch = db.chats.find(x => x.id === id); ch.noAttack = !ch.noAttack; }); toast(c.noAttack ? 'حمله به این گروه مجاز شد' : 'حمله به این گروه ممنوع شد'); nav.render(); } return; }
      case 'admin-deposit': { const uid2 = $('#dep-user').value, amt = Math.round(+$('#dep-amount').value), note = $('#dep-note').value.trim(); if (!(amt > 0)) { toast('مبلغ را وارد کنید'); return; } if (window.JC_SYNC) { adminApi('/api/admin/deposit', { id: uid2, amount: amt, note }).then(d => { toast(d.message); $('#dep-amount').value = ''; nav.render(); }).catch(e => toast(e.message)); return; } mutate(db => credit(db, uid2, amt, 'deposit', note || 'واریز مدیریت')); toast(`${fmtMoney(amt)} تومان واریز شد ✓`); nav.render(); return; }
      case 'ai-limits-save': { const a = +$('#ai-permin').value, b = +$('#ai-perday').value; if (!(a >= 1 && b >= 1)) { toast('اعداد درست وارد کنید'); return; } if (window.JC_SYNC) { adminApi('/api/admin/site', { aiPerMin: a, aiPerDay: b }).then(d => { DB.site.aiPerMin = a; DB.site.aiPerDay = b; if (SYNC.mirror) SYNC.mirror.site = j(DB.site); toast('ذخیره شد ✓'); }).catch(e => toast(e.message)); return; } mutate(db => { db.site.aiPerMin = a; db.site.aiPerDay = b; }); toast('ذخیره شد ✓'); return; }
      case 'admin-phrase': { const v = await promptDialog('جملهٔ امنیتی جدید', 'این جمله پس از رمز عبور از مدیر پرسیده می‌شود:', { placeholder: 'جملهٔ جدید را بنویسید', okLabel: 'ادامه' }); if (!v || !v.trim()) return; const t = v.trim(); if (await confirmDanger('تغییر جملهٔ امنیتی', 'جملهٔ جدید: «' + t + '»', 'ذخیره', 'اگر این جمله را فراموش کنید، ورود به پنل مدیریت ممکن نیست. مطمئن هستید؟')) { if (window.JC_SYNC) { adminApi('/api/admin/phrase', { phrase: t }).then(d => { toast(d.message || 'جملهٔ امنیتی تغییر کرد ✓'); nav.render(); }).catch(e => toast(e.message)); return; } const hh = await sha256('phrase:' + t); mutate(db => { db.site.adminPhraseHash = hh; delete db.site.adminPhrase; }); toast('جملهٔ امنیتی تغییر کرد ✓'); nav.render(); } return; }
      case 'site-save-earncap': { const v = +$('#site-earncap').value; if (!(v >= 0)) { toast('عدد درست وارد کنید'); return; } if (window.JC_SYNC) { adminApi('/api/admin/site', { earnCap: v }).then(() => { DB.site.earnCap = v; if (SYNC.mirror) SYNC.mirror.site = j(DB.site); toast('ذخیره شد ✓'); }).catch(e => toast(e.message)); return; } mutate(db => { db.site.earnCap = v; }); toast('ذخیره شد ✓'); return; }
      case 'site-import': if (window.JC_SYNC) { toast('بازیابی نسخهٔ پشتیبان فقط از سمت سرور انجام می‌شود'); return; } { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json'; inp.onchange = async () => { try { const f = inp.files[0]; if (!f) return; const data = JSON.parse(await f.text()); if (!data || !Array.isArray(data.users) || !Array.isArray(data.chats)) throw new Error('bad'); if (!await confirmDanger('بازیابی نسخهٔ پشتیبان', 'تمام داده‌های فعلی با فایل پشتیبان جایگزین می‌شود.', 'ادامه', 'داده‌های فعلی از بین می‌روند و داده‌های نسخهٔ پشتیبان جایگزین می‌شوند. مطمئن هستید؟')) return; migrate(data); localStorage.setItem(DB_KEY, JSON.stringify(data)); location.reload(); } catch (e) { toast('فایل پشتیبان معتبر نیست'); } }; inp.click(); return; }
      case 'auth-tab': authMode = el.dataset.mode; renderAuth(); return;
      case 'auth-photo': authPhoto = await pickFromGallery(256); renderAuthAvatar(); return;
      case 'auth-photo-del': authPhoto = null; renderAuthAvatar(); return;
      case 'open-drawer': openDrawer(); return;
      case 'close-drawer': closeDrawer(); return;
      case 'search-open': { const p = $('#list-pane'); p.classList.add('searching'); $('.search-close', p).classList.remove('hidden'); $('#list-search').focus(); renderChatList(); return; }
      case 'search-close': { const p = $('#list-pane'); p.classList.remove('searching'); $('.search-close', p).classList.add('hidden'); $('#list-search').value = ''; renderChatList(); return; }
      case 'fab': { const b = $('.fab'); const r = b.getBoundingClientRect(); showMenu([{ icon: 'msg', label: 'پیام جدید', onClick: () => nav.push({ page: 'new', type: 'private' }) }, { icon: 'users', label: 'گروه جدید', onClick: () => nav.push({ page: 'new', type: 'group' }) }, { icon: 'mega', label: 'کانال جدید', onClick: () => nav.push({ page: 'new', type: 'channel' }) }, '-', { icon: 'link', label: 'پیوستن با لینک', onClick: () => openLinkJoin() }], r.left, r.top - 170); return; }
      case 'open-chat': closeDrawer(); mentionState[id] = 0; nav.reset([{ page: 'chat', id }]); return;
      case 'mention-next': gotoNextMention(); return;
      case 'toggle-notif': toggleNotifType(el.dataset.type); return;
      case 'block-list': nav.push({ page: 'blocked' }); return;
      case 'devices': nav.push({ page: 'devices' }); return;
      case 'device-kill': killDevice(el.dataset.sid); return;
      case 'device-kill-all': killOtherDevices(); return;
      case 'emblems': nav.push({ page: 'emblems' }); return;
      case 'emblem-buy': buyEmblem(el.dataset.e); return;
      case 'emblem-pick': closeOverlay(); pickEmblem(el.dataset.e, el.dataset.chat); return;
      case 'emblem-none': closeOverlay(); mutate(db => { const ch = db.chats.find(x => x.id === el.dataset.chat); if (ch) { ch.emblem = null; ch.sign = null; } }); nav.render(); renderChatList(); toast('نماد برداشته شد'); return;
      case 'unblock': toggleBlock(id); return;
      case 'edit-emblem': openEmblemPicker(el.dataset.id); return;
      case 'open-info': nav.push({ page: 'info', id }); return;
      case 'back': nav.pop(); return;
      case 'open-profile': closeDrawer(); nav.reset([{ page: 'settings' }, { page: 'settings', sub: 'profile' }]); return;
      case 'open-settings': closeDrawer(); nav.push({ page: 'settings' }); return;
      case 'open-un': closeDrawer(); if (!isMember(chatById(id), CUR)) { toast('شما عضو این گفتگو نیستید'); return; } nav.reset([{ page: 'chat', id: UN_CHANNEL }]); return;
      case 'open-admin': closeDrawer(); adminTab = 'overview'; adminQ = ''; nav.push({ page: 'admin', tab: 'overview' }); return;
      case 'admin-tab': adminTab = el.dataset.tab; adminQ = ''; nav.replace({ page: 'admin', tab: adminTab }); if (adminTab === 'ai') setTimeout(loadAiStatus, 0); return;
      case 'admin-tab-go': adminTab = el.dataset.tab; adminQ = ''; nav.replace({ page: 'admin', tab: adminTab }); return;
      case 'admin-user': adminUserModal(id); return;
      case 'admin-msg': nav.push({ page: 'chat', id: ensurePrivateChat(ADMIN_ID, id) }); return;
      case 'admin-ban': adminBanMenu(id); return;
      case 'admin-del-user': await adminDeleteUser(id); return;
      case 'admin-view-chat': nav.push({ page: 'chat', id }); return;
      case 'admin-del-chat': { const c = chatById(id); if (c) await deleteChat(c, true); return; }
      case 'admin-del-msg': { const m = msgById(id); if (m) { mutate(db => { db.messages = db.messages.filter(x => x.id !== id); }); toast('پیام حذف شد'); nav.render(); } return; }
      case 'admin-resolve': if (window.JC_SYNC) { adminApi('/api/admin/report', { id, action: 'resolve' }).then(() => { toast('بررسی‌شده علامت خورد'); nav.render(); renderDrawer(); }).catch(e => toast(e.message)); return; } mutate(db => { const r = db.reports.find(x => x.id === id); if (r) { r.status = 'resolved'; notifyUser(db, r.reporterId, 'report', '✅ **گزارش شما بررسی شد.** از اطلاع‌رسانی شما سپاسگزاریم؛ در صورت نیاز، مدیریت سایت با شما هماهنگ می‌کند.'); } }); toast('بررسی‌شده علامت خورد'); nav.render(); renderDrawer(); return;
      case 'admin-del-report': if (window.JC_SYNC) { adminApi('/api/admin/report', { id, action: 'delete' }).then(() => { toast('گزارش حذف شد'); nav.render(); }).catch(e => toast(e.message)); return; } mutate(db => { db.reports = db.reports.filter(x => x.id !== id); }); toast('گزارش حذف شد'); nav.render(); return;
      case 'broadcast': {
        const t = $('#bc-text').value.trim(); if (!t) { toast('متن پیام را بنویسید'); return; }
        if (!await confirmDialog('ارسال پیام گروهی', 'این پیام برای همهٔ کاربران ارسال می‌شود.', 'ارسال')) return;
        if (window.JC_SYNC) { try { const d = await adminApi('/api/admin/broadcast', { text: t }); $('#bc-text').value = ''; toast(`برای ${fa(d.count)} کاربر ارسال شد ✓`); nav.render(); } catch (e) { toast(e.message); } return; }
        const n = mutate(db => { let n = 0; db.users.forEach(u => { if (u.id === ADMIN_ID || u.id === OFFICIAL_ID) return; let pc = db.chats.find(x => x.type === 'private' && x.members.length === 2 && x.members.includes(OFFICIAL_ID) && x.members.includes(u.id)); if (!pc) db.chats.push(pc = { id: 'c' + (++db.seq), type: 'private', title: '', members: [OFFICIAL_ID, u.id], admins: [], owner: null, created: Date.now() }); addMsg(db, pc.id, OFFICIAL_ID, t, { broadcast: true }); n++; }); return n; });
        $('#bc-text').value = ''; toast(`برای ${fa(n)} کاربر ارسال شد ✓`); nav.render(); return;
      }
      case 'broadcast-channel': {
        const t = $('#bc-text').value.trim(); if (!t) { toast('متن پیام را بنویسید'); return; }
        if (window.JC_SYNC) { try { await adminApi('/api/admin/broadcast', { text: t, channel: true }); $('#bc-text').value = ''; toast('در کانال سازمان ملل منتشر شد ✓'); nav.render(); } catch (e) { toast(e.message); } return; }
        sendMsg(UN_CHANNEL, ADMIN_ID, t, { views: [ADMIN_ID] }); $('#bc-text').value = ''; toast('در کانال سازمان ملل منتشر شد ✓'); nav.render(); return;
      }
      case 'site-save-welcome': { const t = $('#site-welcome').value.trim(); if (!t) { toast('متن خالی است'); return; } if (window.JC_SYNC) { adminApi('/api/admin/site', { welcome: t }).then(() => { DB.site.welcome = t; if (SYNC.mirror) SYNC.mirror.site = j(DB.site); toast('ذخیره شد ✓'); }).catch(e => toast(e.message)); return; } mutate(db => { db.site.welcome = t; }); toast('ذخیره شد ✓'); return; }
      case 'site-export': if (window.JC_SYNC) { fetch(SYNC.server + '/api/admin/export', { headers: syncHeaders() }).then(r => r.blob()).then(bl => { const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = 'jahanchaharom-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); toast('نسخهٔ پشتیبان دانلود شد'); }).catch(() => toast('دانلود ممکن نشد')); return; } download('jahanchaharom-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(DB, null, 2)); toast('نسخهٔ پشتیبان دانلود شد'); return;
      case 'new-chat': closeDrawer(); nav.push({ page: 'new', type: el.dataset.type }); return;
      case 'new-private': closeDrawer(); nav.push({ page: 'new', type: 'private' }); return;
      case 'new-photo': { const p = await pickFromGallery(256); if (p) { newChatPhoto = p; $('#new-avatar').innerHTML = avatarHTML({ name: '؟', avatar: p }); } return; }
      case 'send': doSend(); return;
      case 'spoiler': el.classList.toggle('show'); return;
      case 'react': { const m = msgById(el.dataset.mid); if (m && canPost(chatById(m.chatId), CUR) || (m && chatById(m.chatId).members.includes(CUR))) toggleReaction(m, el.dataset.e); return; }
      case 'unpin-msg': { const c = chatById(id); if (c && canPin(c, CUR)) { mutate(db => { const ch = db.chats.find(x => x.id === id); if (ch) ch.pinned = null; }); refreshChat(id); toast('پین پیام برداشته شد'); } return; }
      case 'cancel-reply': cancelReply(); return;
      case 'scroll-bottom': { const el = $('#msgs'); el.scrollTop = el.scrollHeight; updateScrollBtn(); return; }
      case 'chat-search': toggleChatSearch($('#chat-search-bar').classList.contains('hidden')); return;
      case 'chat-search-close': toggleChatSearch(false); return;
      case 'jump-msg': { const el = $(`[data-mid="${id}"]`); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.querySelector('.bubble').style.outline = '2px solid var(--accent)'; setTimeout(() => { el.querySelector('.bubble').style.outline = ''; }, 1200); } else toast('پیام در این گفتگو پیدا نشد'); return; }
      case 'chat-more': { const r = el.getBoundingClientRect(); openChatMenu(chatById($('.chat-page').dataset.chat), r.right, r.bottom + 4); return; }
      case 'copy-id': copyText(el.dataset.id); return;
      case 'del-private': await deletePrivate(chatById(id)); return;
      case 'del-chat': await deleteChat(chatById(id)); return;
      case 'leave-chat': await leaveChat(chatById(id)); return;
      case 'clear-history': await clearHistory(chatById(id)); return;
      case 'edit-chat': await editChat(chatById(id)); return;
      case 'add-members': openAddMembers(chatById(id)); return;
      case 'join-un-group': mutate(db => { joinUN(db, CUR, true); }); toast('به گروه سازمان ملل پیوستید ✓'); nav.render(); renderChatList(); return;
      case 'member': { const r = el.getBoundingClientRect(); memberManageMenu(userById(id), chatById(el.dataset.chat), r.left, r.bottom + 4); return; }
      case 'msg-user': closeOverlay(); nav.reset([{ page: 'chat', id: ensurePrivateChat(CUR, id) }]); return;
      case 'add-ai': addAIToChat(el.dataset.chat); return;
      case 'mention-user': closeOverlay(); insertMention(id); return;
      case 'open-user-page': closeOverlay(); nav.push({ page: 'user', id }); return;
      case 'help-official': closeOverlay(); nav.reset([{ page: 'chat', id: ensurePrivateChat(CUR, AI_ID) }]); return;
      case 'settings-sub': nav.push({ page: 'settings', sub: el.dataset.sub }); return;
      case 'logout': closeDrawer(); await logout(); return;
      case 'switch-account': closeDrawer(); switchAccount(id); return;
      case 'add-account': { closeDrawer(); CUR = null; nav.stack = []; authMode = 'register'; authPhoto = null; renderAuth(); return; }
      case 'change-pass': await changePassword(); return;
      case 'feedback': await feedback(); return;
      case 'profile-photo': { const p = await pickFromGallery(256); if (p) { mutate(db => { db.users.find(x => x.id === CUR).avatar = p; }); nav.render(); renderDrawer(); renderChatList(); } return; }
      case 'profile-photo-del': mutate(db => { db.users.find(x => x.id === CUR).avatar = null; }); nav.render(); renderDrawer(); renderChatList(); return;
    }
  };
  app.addEventListener('click', handler);
  auth.addEventListener('click', handler);
  const ov = $('#overlay'); if (ov) ov.addEventListener('click', handler);
  // تغییر سوییچ‌ها و گزینه‌ها
  app.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-set-setting]')) { setSetting(t.dataset.setSetting, t.checked); if (t.dataset.sound && t.checked) playSound(); if (t.dataset.setSetting === 'lastSeen') toast(t.checked ? 'آخرین بازدید نمایش داده می‌شود' : 'آخرین بازدید مخفی شد'); if (t.dataset.setSetting === 'powerSave') { toast(t.checked ? 'ذخیرهٔ انرژی روشن شد 🔋' : 'ذخیرهٔ انرژی خاموش شد'); nav.render(); } return; }
    if (t.matches('[data-set="mute"]')) { toggleMute($('.chat-page') ? $('.chat-page').dataset.chat : nav.top().id); return; }
    if (t.matches('[data-set="comments"]')) { mutate(db => { const ch = db.chats.find(x => x.id === nav.top().id); if (ch) ch.comments = t.checked; }); toast(t.checked ? 'نظرات روشن شد' : 'نظرات خاموش شد'); return; }
    if (t.matches('[data-set="hidden-members"]')) { mutate(db => { const ch = db.chats.find(x => x.id === nav.top().id); if (ch) ch.hiddenMembers = t.checked; }); toast(t.checked ? 'اعضا مخفی شدند' : 'اعضا دیده می‌شوند'); nav.render(); return; }
  });
  app.addEventListener('click', e => {
    const o = e.target.closest('[data-set-opt]');
    if (!o) return;
    setSetting(o.dataset.setOpt, o.dataset.val);
    if (o.dataset.setOpt === 'bg') setSetting('bgImage', null);
    nav.render();
    const el = $('#msgs'); if (el) el.dataset.bg = getSettings(userById(CUR)).bg;
  });
  // منوی راست‌کلیک / نگه‌داشتن
  let timer = null, startX = 0, startY = 0, longPressed = false;
  const start = e => {
    const row = e.target.closest('.msg-row[data-mid], .chat-item, .member-row');
    if (!row) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startX = e.clientX; startY = e.clientY; longPressed = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      longPressed = true; suppressClick = true;
      if (row.classList.contains('msg-row')) { const m = msgById(row.dataset.mid); if (m) msgMenu(m, chatById(m.chatId), e.clientX, e.clientY); }
      else if (row.classList.contains('chat-item')) chatItemMenu(chatById(row.dataset.id), e.clientX, e.clientY);
      else memberMenu(userById(row.dataset.id), chatById(row.dataset.chat), e.clientX, e.clientY);
      if (navigator.vibrate) navigator.vibrate(30);
    }, 450);
  };
  const cancel = e => { if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) clearTimeout(timer); };
  const end = () => { clearTimeout(timer); if (longPressed) { setTimeout(() => { suppressClick = false; }, 400); longPressed = false; } };
  app.addEventListener('pointerdown', start);
  app.addEventListener('pointermove', cancel);
  app.addEventListener('pointerup', end);
  app.addEventListener('pointercancel', end);
  app.addEventListener('contextmenu', e => {
    const row = e.target.closest('.msg-row[data-mid], .chat-item, .member-row');
    if (!row) return;
    e.preventDefault();
    if (row.classList.contains('msg-row')) { const m = msgById(row.dataset.mid); if (m) msgMenu(m, chatById(m.chatId), e.clientX, e.clientY); }
    else if (row.classList.contains('chat-item')) chatItemMenu(chatById(row.dataset.id), e.clientX, e.clientY);
    else memberMenu(userById(row.dataset.id), chatById(row.dataset.chat), e.clientX, e.clientY);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeOverlay(); closeDrawer(); } });
  window.addEventListener('resize', debounce(() => { const p = $('#list-pane'); if (p) p.classList.toggle('mobile', window.innerWidth < 900); onChatVisible(); }, 150));
  window.addEventListener('storage', ev => {
    if (ev.key !== DB_KEY || !CUR) return;
    const fresh = readDB();
    if (!fresh) return;
    DB = fresh;
    const me = userById(CUR);
    if (!me || isBanned(me)) { CUR = null; sessionStorage.removeItem(CUR_KEY); localStorage.removeItem(LAST_KEY); nav.stack = []; authMode = 'login'; renderAuth(); if (me) toast('این حساب توسط مدیریت مسدود شده است'); return; }
    applyAppearance(); renderDrawer(); renderChatList();
    const newChats = DB.messages.filter(m => !knownMsgIds.has(m.id)).map(m => m.chatId).filter((v, i, a) => a.indexOf(v) === i);
    const top = nav.top();
    if (top && top.page === 'chat') renderOpenChat();
    afterIncoming(newChats);
  });
  document.addEventListener('visibilitychange', () => {
    if (!CUR) return;
    mutate(db => { const u = db.users.find(x => x.id === CUR); if (u) { u.online = document.visibilityState === 'visible'; u.lastSeen = Date.now(); } });
    if (document.visibilityState === 'visible') onChatVisible();
  });
  window.addEventListener('pagehide', () => { if (!CUR) return; try { const d = readDB() || DB; const u = d.users.find(x => x.id === CUR); if (u) { u.online = false; u.lastSeen = Date.now(); } localStorage.setItem(DB_KEY, JSON.stringify(d)); } catch (e) { } });
}

/* ================= بازگشت اندروید ================= */
window.jcBack = () => {
  if ($('#overlay') && $('#overlay').innerHTML) { closeOverlay(); return true; }
  const app = $('#app');
  if (app && app.classList.contains('drawer-open')) { closeDrawer(); return true; }
  const lp = $('#list-pane');
  if (lp && lp.classList.contains('searching')) { lp.classList.remove('searching'); const c = $('.search-close', lp); if (c) c.classList.add('hidden'); const i = $('#list-search'); if (i) { i.value = ''; renderChatList(); } return true; }
  const sb = $('#chat-search-bar');
  if (sb && !sb.classList.contains('hidden')) { toggleChatSearch(false); return true; }
  if (nav.stack.length) { nav.pop(); return true; }
  return false;
};


