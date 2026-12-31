'use strict';
/* ================= نسخهٔ ۳ — هستهٔ امکانات جدید ================= */

/* ---------- پیدا کردن کاربر فقط با آیدی عددی (هیچ فهرستی از کاربران نمایش داده نمی‌شود) ---------- */
function findUserByQuery(q) {
  const id = faToEn(String(q || '')).replace(/\D/g, '');
  if (!id) return { status: 'empty' };
  if (id.length < 6) return { status: 'short' };
  const u = DB.users.find(x => x.id === id && !x.isAI && !isOfficial(x));
  if (!u) return { status: 'none', id };
  if (!privacyAllows(u, 'id', CUR)) return { status: 'none', id };
  return { status: 'ok', user: u };
}
function userResultHTML(r, mode, selected) {
  const empty = `<div class="empty id-hint">${icon('hash', 'sm')}<div>آیدی عددی کاربر را بنویسید تا پیدا شود</div></div>`;
  if (r.status === 'empty') return empty;
  if (r.status === 'short') return `<div class="empty id-hint">${icon('hash', 'sm')}<div>آیدی حداقل 6 رقم است</div></div>`;
  if (r.status === 'none') return `<div class="empty">${icon('search')}<div>کاربری با این آیدی پیدا نشد</div></div>`;
  if (r.status === 'dup') return `<div class="empty">${icon('checkc')}<div>این کاربر قبلاً اضافه شده است</div></div>`;
  const u = r.user;
  const allowed = mode === 'x' ? true : privacyAllows(u, mode, CUR);
  const reason = mode === 'add' ? 'این کاربر اجازهٔ افزودن به گروه/کانال را به شما نداده است' : mode === 'msg' ? 'این کاربر اجازهٔ دریافت پیام از شما را ندارد' : '';
  return `<div class="user-pick ${allowed ? '' : 'disabled'}" ${allowed ? `data-pick="${u.id}"` : ''}>${userAvatarVisible(u, CUR)}<div class="up-main"><b>${esc(u.name)}</b><span>ID ${fa(u.id)}</span>${allowed ? '' : `<span class="up-reason">${reason}</span>`}</div>${selected === undefined ? '' : `<span class="check ${selected ? 'on' : ''}">${icon('check')}</span>`}${mode === 'msg' && allowed ? `<span class="ibtn">${icon('msg', 'sm')}</span>` : ''}</div>`;
}
function wireIdSearch(input, cb) {
  if (!input) return;
  let t = null;
  const run = () => cb(input.value.trim());
  input.oninput = () => { clearTimeout(t); t = setTimeout(run, 300); };
  input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); run(); } };
}
function addExceptionDialog(X, onDone) {
  const md2 = modal({ stack: true, title: 'افزودن استثنا', body: `<div class="search-wrap">${icon('hash', 'sm')}<input id="x-search" inputmode="numeric" placeholder="آیدی عددی کاربر" autocomplete="off"></div><div id="x-list" style="margin-top:8px"></div>`, buttons: [{ label: 'بازگشت', onClick: () => { } }] });
  const xl = $('#x-list', md2.wrap), inp = $('#x-search', md2.wrap);
  const drawX = q => { const r = findUserByQuery(q); const r2 = r.status === 'ok' && X.includes(r.user.id) ? Object.assign({}, r, { status: 'dup' }) : r; xl.innerHTML = userResultHTML(r2, 'x'); };
  wireIdSearch(inp, q => drawX(q));
  xl.onclick = e => { const el = e.target.closest('[data-pick]'); if (!el) return; X.push(el.dataset.pick); md2.close(); onDone(); };
  drawX('');
  inp.focus();
}
function addAIToChat(chatId) {
  mutate(db => { const ch = db.chats.find(y => y.id === chatId); if (!ch || ch.members.includes(AI_ID)) return false; ch.members.push(AI_ID); ch.admins.push(AI_ID); ch.perms[AI_ID] = ALL_PERMS(); addService(db, ch.id, '🤖 دستیار هوشمند به گروه اضافه شد و مدیر شد'); });
  closeOverlay(); nav.render(); renderChatList(); toast('دستیار هوشمند اضافه شد 🤖');
}

/* ---------- مسدود کردن ---------- */
function blockedList(u) { return (u && u.blocked) || []; }
async function toggleBlock(userId) {
  const u = userById(userId); if (!u || isOfficial(u) || u.isAI) return;
  const me = userById(CUR);
  const was = blockedList(me).includes(userId);
  if (!was && !await confirmDialog('مسدود کردن کاربر', `تا زمانی که ${esc(u.name)} مسدود است، نه او می‌تواند به شما پیام بدهد و نه شما به او؛ او همچنین نمی‌تواند شما را به گروه و کانال اضافه کند و عکس، اطلاعات و شناسهٔ شما را نمی‌بیند.`, 'مسدود کردن', true)) return;
  mutate(db => { const x = db.users.find(y => y.id === CUR); x.blocked = x.blocked || []; x.blocked = was ? x.blocked.filter(i => i !== userId) : x.blocked.concat([userId]); });
  toast(was ? 'مسدودی برداشته شد ✓' : 'کاربر مسدود شد ⛔');
  nav.render(); renderChatList();
}

/* ---------- منشن و دکمهٔ پرش به منشن/ریپلای ---------- */
const mentionState = {};
function mentionTargets(c) {
  if (!c || c.type === 'private') return [];
  const mine = new Set(DB.messages.filter(m => m.chatId === c.id && m.senderId === CUR).map(m => m.id));
  const re = new RegExp('@\\[[^\\]]*\\]\\(u:' + String(CUR).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\)');
  return DB.messages.filter(m => m.chatId === c.id && m.senderId !== CUR && !m.svc && ((m.text && re.test(m.text)) || (m.replyTo && mine.has(m.replyTo)))).sort((a, b) => a.date - b.date);
}
function updateMentionBtn() {
  const page = $('.chat-page'), btn = $('#mention-btn');
  if (!page || !btn) return;
  const t = mentionTargets(chatById(page.dataset.chat));
  btn.classList.toggle('hidden', !t.length);
  if (t.length) { const mine = new Set(DB.messages.filter(m => m.chatId === page.dataset.chat && m.senderId === CUR).map(m => m.id)); const hasAt = t.some(m => m.text && /@\[[^\]]*\]\(u:/.test(m.text)); $('.mb-ic', btn).textContent = hasAt ? '@' : '↩'; $('.mb-count', btn).textContent = t.length > 1 ? fa(t.length) : ''; }
}
function gotoNextMention() {
  const page = $('.chat-page'); if (!page) return;
  const cid = page.dataset.chat, t = mentionTargets(chatById(cid));
  if (!t.length) return;
  const i = (mentionState[cid] || 0) % t.length; mentionState[cid] = i + 1;
  const el = document.querySelector(`[data-mid="${t[i].id}"]`);
  if (el) {
    $$('.msg-row.mention-flash', page).forEach(x => x.classList.remove('mention-flash'));
    el.scrollIntoView({ block: 'center', behavior: getSettings(userById(CUR)).anim ? 'smooth' : 'auto' });
    void el.offsetWidth; el.classList.add('mention-flash');
  }
}
function insertMention(userId) {
  const u = userById(userId); if (!u) return;
  const ta = $('#composer-input');
  if (!ta) { nav.pop(); setTimeout(() => insertMention(userId), 60); return; }
  const text = `@[${stripMd(u.name).replace(/[\[\]()]/g, '')}](u:${u.id})`;
  const s = ta.selectionStart === undefined ? ta.value.length : ta.selectionStart, e = ta.selectionEnd === undefined ? ta.value.length : ta.selectionEnd;
  ta.value = ta.value.slice(0, s) + text + ' ' + ta.value.slice(e);
  ta.focus(); ta.dispatchEvent(new Event('input'));
  const p = s + text.length + 1; try { ta.setSelectionRange(p, p); } catch (x) { }
}

/* ---------- گفتگوهای حفاظت‌شده (گزارش ندارند / قابل حمله نیستند) ---------- */
function isProtectedChat(c) {
  if (!c) return false;
  if (isSystemChat(c)) return true;
  if (c.type === 'private' && (c.members.includes(OFFICIAL_ID) || c.members.includes(ADMIN_ID))) return true;
  return false;
}

/* ---------- حساب «جهان چهارم»: مرکز اعلان‌ها ---------- */
const NOTIF_TYPES = [['restrict', 'بن و محدودیت‌ها', 'بن، رفع بن و محدودیت‌های حساب توسط مدیریت سایت'], ['group', 'سکوت، بن و اخراج در گروه‌ها', 'هر زمان که در یک گروه سکوت، بن یا اخراج شوید'], ['wallet', 'کیف پول', 'واریز مدیریت، خریدها و جایزه‌های تومان'], ['attack', 'حملات و سپر', 'حمله به گروه‌های شما و نتیجهٔ حملات شما'], ['report', 'گزارش‌ها', 'نتیجهٔ بررسی گزارش‌های شما'], ['system', 'امنیت و سیستم', 'ورود جدید، تغییر رمز و پیام‌های سیستمی']];
function privateChatIdIn(db, a, b) {
  let c = db.chats.find(x => x.type === 'private' && x.members.length === 2 && x.members.includes(a) && x.members.includes(b));
  if (!c) { c = { id: window.JC_SYNC ? 'tc' + Math.random().toString(36).slice(2, 12) : 'c' + (++db.seq), type: 'private', title: '', members: [a, b], admins: [], owner: null, created: Date.now() }; db.chats.push(c); }
  return c.id;
}
function notifyUser(db, userId, type, text) {
  const u = db.users.find(x => x.id === userId); if (!u || u.isAI) return false;
  if (u.notif && u.notif[type] === false) return false;
  const cid = privateChatIdIn(db, OFFICIAL_ID, userId);
  const m = addMsg(db, cid, OFFICIAL_ID, text, { notif: type, readBy: [OFFICIAL_ID] });
  const st = db.uc[userId] = db.uc[userId] || {}; st[cid] = st[cid] || {}; st[cid].clearedAt = 0;
  return true;
}
function toggleNotifType(type) {
  mutate(db => { const u = db.users.find(x => x.id === CUR); u.notif = u.notif || {}; u.notif[type] = u.notif[type] === false; });
  nav.render();
}
function notifPage() {
  const me = userById(CUR);
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>تنظیم اعلانات</h3></div></div><div class="scroll-page">
    <div class="card" style="margin-top:4px;padding:12px 16px" ><div class="r-main"><span class="r-title">حساب جهان چهارم</span><span class="r-sub">همهٔ اعلان‌های برنامه (مثل بن، محدودیت، کیف پول و حملات) در گفتگو با این حساب نمایش داده می‌شوند. هر نوع اعلان را می‌توانید جداگانه روشن یا خاموش کنید.</span></div></div>
    <div class="section-title">انواع اعلان</div>
    <div class="section card">${NOTIF_TYPES.map(([k, l, d]) => `<div class="row"><span class="ic-wrap">${icon(k === 'restrict' ? 'ban' : k === 'group' ? 'mute' : k === 'wallet' ? 'wallet' : k === 'attack' ? 'swords' : k === 'report' ? 'flag' : 'lock')}</span><div class="r-main"><span class="r-title">${l}</span><span class="r-sub">${d}</span></div><span class="switch"><input type="checkbox" data-act="toggle-notif" data-type="${k}" ${!(me.notif && me.notif[k] === false) ? 'checked' : ''}><span class="track"></span><span class="thumb"></span></span></div>`).join('')}</div>
    <div style="height:30px"></div></div></div>`;
}

/* ---------- دستگاه‌ها (نشست‌ها) ---------- */
function deviceName() {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? 'اندروید' : /iPhone|iPad|iPod/i.test(ua) ? 'آیفون' : /Windows/i.test(ua) ? 'ویندوز' : /Mac OS/i.test(ua) ? 'مک' : /Linux/i.test(ua) ? 'لینوکس' : 'دستگاه';
  const br = /Edg\//i.test(ua) ? 'Edge' : /Chrome/i.test(ua) ? 'Chrome' : /Firefox/i.test(ua) ? 'Firefox' : /Safari/i.test(ua) ? 'Safari' : 'مرورگر';
  return (onAndroid() ? 'اپ جهان چهارم' : br) + ' · ' + os;
}
function registerDevice(userId) {
  const sid = 's' + Date.now().toString(36) + rand(4), now = Date.now(), name = deviceName();
  mutate(db => {
    db.devices = db.devices || {};
    const list = db.devices[userId] = (db.devices[userId] || []).filter(d => now - d.last < 30 * DAY && d.name !== name);
    list.forEach(d => { d.current = false; });
    list.push({ sid, name, created: now, last: now, current: true });
  });
  try { sessionStorage.setItem('jc_sid', sid); } catch (e) { }
}
function touchDevice() {
  const sid = sessionStorage.getItem('jc_sid'); if (!sid || !CUR) return;
  mutate(db => { const l = (db.devices || {})[CUR]; const d = l && l.find(x => x.sid === sid); if (!d) return false; d.last = Date.now(); d.current = true; });
}
function devicesOf(userId) { return ((DB.devices || {})[userId] || []).filter(d => Date.now() - d.last < 30 * DAY); }
function canKillOthers(userId) { const cur = devicesOf(userId).find(d => d.current); return !!cur && Date.now() - cur.created >= 24 * HOUR; }
function killDevice(sid) {
  if (!canKillOthers(CUR)) { toast('برای امنیت، تا 24 ساعت پس از ورود نمی‌توانید نشست‌های دیگر را پایان دهید'); return; }
  confirmDialog('پایان نشست', 'این نشست از حساب شما خارج می‌شود.', 'پایان دادن', true).then(ok => { if (!ok) return; mutate(db => { db.devices[CUR] = (db.devices[CUR] || []).filter(d => d.sid !== sid); }); nav.render(); toast('نشست پایان یافت'); });
}
function killOtherDevices() {
  if (!canKillOthers(CUR)) { toast('برای امنیت، تا 24 ساعت پس از ورود نمی‌توانید نشست‌های دیگر را پایان دهید'); return; }
  confirmDialog('خروج از سایر دستگاه‌ها', 'همهٔ نشست‌های دیگر این حساب پایان می‌یابند و باید دوباره وارد شوند.', 'خروج از همه', true).then(ok => { if (!ok) return; mutate(db => { db.devices[CUR] = (db.devices[CUR] || []).filter(d => d.current); }); nav.render(); toast('از سایر دستگاه‌ها خارج شد ✓'); });
}
function devicesPage() {
  const list = devicesOf(CUR), can = canKillOthers(CUR), cur = list.find(d => d.current);
  const others = list.filter(d => !d.current);
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>دستگاه‌ها</h3><p>${fa(list.length)} نشست فعال</p></div></div><div class="scroll-page">
    <div class="card" style="margin-top:4px">${list.map(d => `<div class="row device-row"><span class="ic-wrap">${icon(/اندروید|آیفون/.test(d.name) ? 'smartphone' : 'monitor')}</span><div class="r-main"><span class="r-title">${esc(d.name)}${d.current ? ' <span class="badge-inline">این دستگاه</span>' : ''}</span><span class="r-sub">${d.current ? 'فعال · ورود: ' + fmtDay(d.created) + ' ' + fmtTime(d.created) : 'آخرین فعالیت: ' + fmtDay(d.last) + ' ' + fmtTime(d.last)}</span></div>${d.current ? '' : `<button class="btn sm danger" data-act="device-kill" data-sid="${d.sid}" ${can ? '' : 'disabled'}>پایان دادن</button>`}</div>`).join('')}</div>
    <div class="hint" style="padding:0 4px">${can ? 'می‌توانید نشست‌های دیگر را پایان دهید.' : 'برای امنیت شما، تا 24 ساعت پس از ورود نمی‌توانید نشست‌های قبلی را پایان دهید.'}</div>
    ${others.length ? `<div style="padding:12px 16px"><button class="btn danger block" data-act="device-kill-all" ${can ? '' : 'disabled'}>خروج از همهٔ دستگاه‌های دیگر</button></div>` : ''}
    <div style="height:30px"></div></div></div>`;
}

/* ---------- کاربران مسدودشده ---------- */
function blockedPage() {
  const list = blockedList(userById(CUR)).map(userById).filter(Boolean);
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>کاربران مسدودشده</h3></div></div><div class="scroll-page">
    <div class="card" style="margin-top:4px">${list.length ? list.map(u => `<div class="row"><span class="ic-wrap">${userAvatarVisible(u, CUR, 'sm')}</span><div class="r-main"><span class="r-title">${esc(u.name)}</span></div><button class="btn sm" data-act="unblock" data-id="${u.id}">رفع مسدودی</button></div>`).join('') : '<div class="empty">' + icon('checkc') + '<div>هیچ کاربری مسدود نشده است</div></div>'}</div>
    <div style="height:30px"></div></div></div>`;
}

/* ---------- لینک گروه/کانال: https://w.s/xxxxx.xxxxx.xxxxx ---------- */
function makeLinkCode() { return rand(15); }
function linkURL(code) { const c = String(code || ''); return c.startsWith('jc-') ? 'https://w.s/' + c.slice(3).padEnd(15, 'x').match(/.{1,5}/g).join('.') : 'https://w.s/' + c.match(/.{1,5}/g).join('.'); }
function parseLinkCode(v) {
  const t = faToEn(String(v || '')).trim().toLowerCase();
  const m = t.match(/(?:https?:\/\/)?w\.s\/([a-z.]+?)(?:\s|$)/) || t.match(/^(?:https?:\/\/)?w\.s\/(.+)$/);
  let raw = m ? m[1].replace(/\./g, '') : t.replace(/^.*jc-/, '').replace(/\s/g, '');
  if (!raw) return null;
  if (/^jc-?[a-z]{6,8}$/.test(raw)) return 'jc-' + raw.replace(/^jc-?/, '');
  if (/^[a-z]{15}$/.test(raw)) return raw;
  return null;
}
function joinByLink(code) {
  const c = DB.chats.find(x => x.link === code) || DB.chats.find(x => x.link && 'jc-' + String(x.link).replace(/^jc-/, '') === code);
  if (!c || c.type === 'private') { toast('لینک معتبر نیست'); return; }
  if (c.members.includes(CUR)) { nav.reset([{ page: 'chat', id: c.id }]); return; }
  if ((c.bans || []).find(b => b.id === CUR && b.until > Date.now())) { toast('شما از این ' + (c.type === 'group' ? 'گروه' : 'کانال') + ' بن شده‌اید'); return; }
  mutate(db => { const ch = db.chats.find(x => x.id === c.id); if (!ch.members.includes(CUR)) { ch.members.push(CUR); const u = db.users.find(x => x.id === CUR); if (ch.type === 'group') addService(db, c.id, `${u.name} با لینک به گروه پیوست`); } });
  toast('به ' + (c.type === 'group' ? 'گروه' : 'کانال') + ' «' + stripMd(chatDisplayTitle(c)) + '» پیوستید ✓');
  nav.reset([{ page: 'chat', id: c.id }]);
}
function openLinkJoin(kind) {
  promptDialog('پیوستن به ' + (kind === 'channel' ? 'کانال' : 'گروه') + ' با لینک', 'لینک ' + (kind === 'channel' ? 'کانال' : 'گروه') + ' را وارد کنید:', { placeholder: 'https://w.s/xxxxx.xxxxx.xxxxx', okLabel: 'پیوستن' }).then(v => {
    if (!v) return;
    const code = parseLinkCode(v);
    if (!code) { toast('لینک معتبر نیست'); return; }
    joinByLink(code);
  });
}

/* ---------- نمادها: 30 نماد متحرک (5 رایگان، 25 پولی) ---------- */
const EMBLEM_PRICE = 8000;
// [id, نام, گلیف, انیمیشن, رنگ هاله, رایگان]
// [id, نام, گلیف, انیمیشن، رنگ هاله، رایگان, قیمت (تومان) — قیمت‌ها در سرور هم همان است
const EMBLEMS = [
  ['star', 'ستاره', '⭐', 'pulse', '#ffd54f', 1], ['fire', 'شعله', '🔥', 'flicker', '#ff7043', 1], ['heart', 'قلب', '❤️', 'beat', '#ef5350', 1], ['bolt', 'آذرخش', '⚡', 'flash', '#ffee58', 1], ['leaf', 'برگ', '🍃', 'swing', '#66bb6a', 1],
  ['crown', 'تاج', '👑', 'float', '#ffca28', 0, 8000], ['diamond', 'الماس', '💎', 'shimmer', '#4dd0e1', 0, 12000], ['rocket', 'موشک', '🚀', 'float', '#ab47bc', 0, 18000], ['dragon', 'اژدها', '🐉', 'wobble', '#ef5350', 0, 195000], ['skull', 'جمجمه', '💀', 'shake', '#b0bec5', 0, 60000],
  ['unicorn', 'تک‌شاخ', '🦄', 'rainbow', '#f48fb1', 0, 197000], ['lion', 'شیر', '🦁', 'pulse', '#ffa726', 0, 25000], ['wolf', 'گرگ', '🐺', 'swing', '#64b5f6', 0, 32000], ['eagle', 'عقاب', '🦅', 'float', '#4fc3f7', 0, 40000], ['snake', 'مار', '🐍', 'wobble', '#9ccc65', 0, 70000],
  ['tiger', 'ببر', '🐯', 'beat', '#ff9800', 0, 50000], ['shark', 'کوسه', '🦈', 'float', '#29b6f6', 0, 80000], ['volcano', 'آتشفشان', '🌋', 'flicker', '#ff5722', 0, 90000], ['ice', 'یخ', '🧊', 'shimmer', '#80deea', 0, 100000], ['galaxy', 'کهکشان', '🌌', 'spin', '#ce93d8', 0, 110000],
  ['comet', 'دنباله‌دار', '☄️', 'orbit', '#90caf9', 0, 120000], ['sun', 'خورشید', '☀️', 'spin', '#ffb300', 0, 130000], ['moon', 'ماه', '🌙', 'swing', '#e0e0e0', 0, 140000], ['rainbow', 'رنگین‌کمان', '🌈', 'rainbow', '#f06292', 0, 150000], ['flower', 'گل', '🌸', 'bounce', '#f8bbd0', 0, 160000],
  ['butterfly', 'پروانه', '🦋', 'flutter', '#ba68c8', 0, 170000], ['horse', 'اسب', '🐎', 'gallop', '#a1887f', 0, 180000], ['mask', 'نقاب', '🎭', 'flip', '#ffb74d', 0, 185000], ['trophy', 'جام', '🏆', 'bounce', '#ffd740', 0, 190000], ['ring', 'حلقه', '💍', 'orbit', '#e6ee9c', 0, 200000],
];
const FREE_EMBLEMS = EMBLEMS.filter(e => e[5]).map(e => e[0]);
function emblemDef(id) { return EMBLEMS.find(e => e[0] === id) || null; }
function emblemPrice(id) { const d = emblemDef(id); return !d || d[5] ? 0 : (d[6] || 8000); }
function emblemPrice(id) { const d = emblemDef(id); return !d || d[5] ? 0 : (d[6] || 8000); }
function emblemPrice(id) { const d = emblemDef(id); return !d || d[5] ? 0 : (d[6] || 8000); }
function emblemHTML(u, chat, size) {
  let id = null;
  if (chat) id = chat.emblem || null; else if (u) id = u.emblem || null;
  const d = emblemDef(id); if (!d) return '';
  return `<span class="emblem em-${d[3]} ${size || ''}" data-em="${d[0]}" title="${esc(d[1])}" style="--aura:${d[4]}"><span class="em-aura"></span><span class="em-ring"></span>${d[5] ? '' : '<span class="em-orbit"><i>✦</i><i>✧</i></span>'}<span class="em-glyph">${d[2]}</span><span class="em-shine"></span></span>`;
}
function ownsEmblem(u, id) { return !!u && (isAdminUser(u) || (u.emblems || []).includes(id)); }
function pageEmblems() {
  const me = userById(CUR);
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>نمادها</h3><p>${fa(EMBLEMS.length)} نماد · ${fa((me.emblems || []).length)} در اختیار شما</p></div></div><div class="scroll-page">
    <div class="card" style="margin-top:4px;padding:12px 16px"><div class="r-main"><span class="r-title">نماد، نشان متحرک کنار نام شماست</span><span class="r-sub">نماد انتخاب‌شده کنار نام شما در همه‌جا نمایش داده می‌شود. 5 نماد رایگان هستند و نمادهای ویژه از 8,000 تا 200,000 تومان هستند.</span></div></div>
    <div class="em-grid">${EMBLEMS.map(d => { const owned = ownsEmblem(me, d[0]), on = me.emblem === d[0]; return `<div class="em-card ${on ? 'on' : ''}"><div class="em-preview">${emblemHTML(null, { emblem: d[0] }, 'lg')}</div><div class="em-name">${d[1]}</div>${on ? '<span class="em-state">انتخاب‌شده ✓</span>' : owned ? `<button class="btn sm" data-act="emblem-pick" data-e="${d[0]}">انتخاب</button>` : d[5] ? `<button class="btn sm" data-act="emblem-pick" data-e="${d[0]}">رایگان — انتخاب</button>` : `<button class="btn sm primary" data-act="emblem-buy" data-e="${d[0]}">خرید · ${fmtMoney(emblemPrice(d[0]))} تومان</button>`}</div>`; }).join('')}</div>
    <div style="height:30px"></div></div></div>`;
}
function buyEmblem(id) {
  if (window.JC_SYNC) {
    const d0 = emblemDef(id); if (!d0) return;
    confirmDialog('خرید نماد', `نماد «${d0[1]}» با ${fmtMoney(emblemPrice(id))} تومان از کیف پول شما خریداری می‌شود.`, 'خرید', false).then(async ok0 => {
      if (!ok0) return;
      try { await syncTyped('/api/buy', { kind: 'emblem', target: id }); nav.render(); renderDrawer(); toast('نماد «' + d0[1] + '» خریداری شد ✨'); } catch (e) { toast(e.message); }
    });
    return;
  }
  const d = emblemDef(id); const me = userById(CUR); if (!d) return;
  if (ownsEmblem(me, id)) { pickEmblem(id); return; }
  if ((me.wallet.balance || 0) < emblemPrice(id)) { toast('موجودی کافی نیست؛ موجودی: ' + fmtMoney(me.wallet.balance) + ' تومان'); nav.push({ page: 'wallet' }); return; }
  confirmDialog('خرید نماد', `نماد «${d[1]}» با ${fmtMoney(emblemPrice(id))} تومان از کیف پول شما خریداری می‌شود و برای همیشه در اختیار شما خواهد بود.`, 'خرید', false).then(ok => {
    if (!ok) return;
    const r = mutate(db => { const u = db.users.find(x => x.id === CUR); if (ownsEmblem(u, id)) return false; if (!debit(db, CUR, emblemPrice(id), 'emblem', 'خرید نماد ' + d[1])) return false; u.emblems = u.emblems || []; u.emblems.push(id); u.emblem = id; notifyUser(db, CUR, 'wallet', `💠 **نماد «${d[1]}»** خریداری شد و کنار نام شما نمایش داده می‌شود.\n− ${fmtMoney(emblemPrice(id))} تومان`); });
    if (r === false) { toast('موجودی کافی نیست'); return; }
    nav.render(); renderDrawer(); toast('نماد «' + d[1] + '» خریداری شد ✨');
  });
}
function pickEmblem(id, chatId) {
  const d = emblemDef(id); if (!d) return;
  if (chatId) {
    const c = chatById(chatId); if (!c || c.owner !== CUR && !hasPerm(c, CUR, 'editChat')) { toast('دسترسی ندارید'); return; }
    mutate(db => { const ch = db.chats.find(x => x.id === chatId); ch.emblem = id; ch.sign = null; });
    nav.render(); renderChatList(); toast('نماد ' + (c.type === 'channel' ? 'کانال' : 'گروه') + ' تنظیم شد ✨'); return;
  }
  if (!ownsEmblem(userById(CUR), id)) { toast('این نماد را ندارید'); return; }
  mutate(db => { db.users.find(x => x.id === CUR).emblem = id; });
  nav.render(); renderDrawer(); toast('نماد «' + d[1] + '» انتخاب شد ✨');
}
function openEmblemPicker(chatId) {
  const me = userById(CUR), c = chatById(chatId);
  const md = modal({ title: 'نماد ' + (c.type === 'channel' ? 'کانال' : 'گروه'), body: `<div class="em-grid picker">${EMBLEMS.filter(d => ownsEmblem(me, d[0])).map(d => `<button class="em-card ${c.emblem === d[0] ? 'on' : ''}" data-act="emblem-pick" data-e="${d[0]}" data-chat="${chatId}"><div class="em-preview">${emblemHTML(null, { emblem: d[0] }, 'lg')}</div><div class="em-name">${d[1]}</div></button>`).join('')}<button class="em-card ${!c.emblem ? 'on' : ''}" data-act="emblem-none" data-chat="${chatId}"><div class="em-preview muted">—</div><div class="em-name">بدون نماد</div></button></div><div class="hint">فقط نمادهایی که دارید (یا خریده‌اید) نمایش داده می‌شوند. نمادهای بیشتر از بخش «نمادها» در تنظیمات.</div>`, buttons: [{ label: 'بستن', onClick: () => { } }] });
}

/* ---------- اعلانِ کارهای مدیریتی در گروه‌ها ---------- */
function notifyGroupAction(db, chat, userId, kind, until) {
  if (!chat || !userId) return;
  const cn = chat.type === 'group' ? 'گروه' : 'کانال';
  const dur = !until ? '' : until >= FOREVER ? ' (دائمی)' : ' تا ' + fmtDay(until) + ' ساعت ' + fmtTime(until);
  const what = kind === 'ban' ? 'بن و اخراج' : kind === 'kick' ? 'اخراج' : 'سکوت';
  const ic = kind === 'ban' ? '🔨' : kind === 'kick' ? '🚪' : '🤐';
  const by = db.users.find(x => x.id === CUR);
  notifyUser(db, userId, 'group', `${ic} **شما در ${cn} «${stripMd(chat.title)}» ${what} شدید**${dur}.${by ? '\nتوسط: ' + stripMd(by.name) : ''}`);
}

/* توقف انیمیشن نمادهای خارج از صفحه → بدون لگ حتی با ده‌ها نماد */
const emblemObserver = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(list => list.forEach(e => e.target.classList.toggle('em-off', !e.isIntersecting)), { rootMargin: '60px' }) : null;
function observeEmblems(root) {
  if (!emblemObserver) return;
  (root || document).querySelectorAll('.emblem:not([data-obs])').forEach(el => { el.dataset.obs = '1'; emblemObserver.observe(el); });
}
document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('em-hidden', document.hidden));

