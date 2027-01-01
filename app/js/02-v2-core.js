'use strict';
/* ================= نسخهٔ 2 — هسته ================= */
const HOUR = 3600000, MINUTE = 60000;
const AI_ID = 'ai';
const FOREVER = 4102444800000; // سال 2100 — به‌جای بی‌نهایت (چون در حافظه ذخیره می‌شود)
const ALL_PERMS = () => ({ editChat: true, addMembers: true, removeMembers: true, editMsgs: true, deleteMsgs: true, pin: true, mute: true, ban: true, shield: true, titles: true, link: true });
const PERM_KEYS = [['editChat', 'ویرایش گروه/کانال'], ['addMembers', 'افزودن عضو/مشترک'], ['removeMembers', 'حذف عضو/مشترک'], ['editMsgs', 'ویرایش پیام‌های دیگران'], ['deleteMsgs', 'حذف پیام‌های دیگران'], ['pin', 'پین کردن پیام'], ['mute', 'سکوت و محدودیت'], ['ban', 'بن و حذف از گروه'], ['shield', 'سپر و جلوگیری از حمله'], ['titles', 'تعیین لقب'], ['link', 'مدیریت لینک']];
const PRIVACY_KEYS = [['id', 'hash', 'چه کسی شناسهٔ عددی مرا ببیند؟'], ['add', 'userplus', 'چه کسی می‌تواند مرا در کانال/گروه عضو کند؟'], ['msg', 'msg', 'چه کسی می‌تواند به من پیام دهد؟'], ['photo', 'image', 'چه کسی می‌تواند عکس پروفایل مرا ببیند؟'], ['bio', 'file', 'چه کسی می‌تواند بیوگرافی مرا ببیند؟']];
const RANKS = [[3, '🎗️', 1000], [5, '🥉', 2000], [10, '🥈', 3000], [25, '🥇', 5000], [50, '🏅', 7000], [125, '🎖️', 10000], [250, '🏆', 15000], [1000, '🪄', 35000], [5000, '🎩', 75000], [10000, '⚔️', 100000], [25000, '🔱', 200000]];
const SLOT_PRICES = { 3: 5000, 4: 12000, 5: 25000, 6: 75000 };
const TITLE_COLORS = ['#2d7ff9', '#e53935', '#43a047', '#8e24aa', '#fb8c00', '#c79a16', '#00897b', '#d81b60'];
const rand = n => { let out = ''; while (out.length < (n || 6)) out += Math.random().toString(36).slice(2).replace(/[0-9]/g, c => 'abcdefghij'[+c]); return out.slice(0, n || 6); };

function shapeUser(u) {
  if (!u || u.isAI) return u;
  u.privacy = Object.assign({ id: 'all', idX: [], add: 'all', addX: [], msg: 'all', msgX: [], photo: 'all', photoX: [], bio: 'all', bioX: [] }, u.privacy || {});
  u.wallet = u.wallet || { balance: 0, tx: [] };
  u.slots = Object.assign({ groups: 2, channels: 2 }, u.slots || {});
  u.fullWins = u.fullWins || 0; u.attackBanUntil = u.attackBanUntil || 0; u.shameUntil = u.shameUntil || 0; u.ranksClaimed = u.ranksClaimed || [];
  u.restrict = Object.assign({ msg: 0, attack: 0, create: 0, earn: 0 }, u.restrict || {});
  if (u.earnCap === undefined) u.earnCap = null;
  u.aiStamps = u.aiStamps || [];
  u.blocked = Array.isArray(u.blocked) ? u.blocked : [];
  if (!u.notif) u.notif = {};
  if (!Array.isArray(u.emblems)) u.emblems = FREE_EMBLEMS.slice();
  if (u.emblem === undefined) u.emblem = null;
  return u;
}
function aiUser() { return { id: AI_ID, num: '', name: 'دستیار هوشمند', bio: 'دستیار رسمی جهان چهارم؛ پاسخگوی سؤالات شما و مجری دستورات گروه‌ها', avatar: null, emoji: '🤖', isAI: true, created: 0, online: true, lastSeen: Date.now(), settings: {} }; }

/* ---------- مهاجرت داده‌ها (بدون حذف هیچ چیزی) ---------- */
function migrate(db) {
  db.users = db.users || []; db.chats = db.chats || []; db.messages = db.messages || [];
  db.uc = db.uc || {}; db.reports = db.reports || []; db.typing = db.typing || {};
  db.site = Object.assign({ welcome: DEFAULT_WELCOME, adminPhraseHash: ADMIN_PHRASE_HASH, earnCap: 4, aiPerMin: 3, aiPerDay: 90, premiumPrice: 50000 }, db.site || {});
  db.attacks = db.attacks || []; db.folders = db.folders || {}; db.devices = db.devices || {};
  if (!db.users.find(u => u.id === AI_ID)) db.users.push(aiUser());
  db.users.forEach(u => shapeUser(u));
  db.users.forEach(u => {
    if (u.isAI) return;
    u.privacy = Object.assign({ id: 'all', idX: [], add: 'all', addX: [], msg: 'all', msgX: [], photo: 'all', photoX: [], bio: 'all', bioX: [] }, u.privacy || {});
    Object.keys(u.privacy).forEach(k => { if (k.endsWith('X') && !Array.isArray(u.privacy[k])) u.privacy[k] = []; });
    u.wallet = u.wallet || { balance: 0, tx: [] };
    u.wallet.balance = Number(u.wallet.balance) || 0; u.wallet.tx = Array.isArray(u.wallet.tx) ? u.wallet.tx : [];
    u.slots = Object.assign({ groups: 2, channels: 2 }, u.slots || {});
    u.fullWins = u.fullWins || 0; u.attackBanUntil = u.attackBanUntil || 0; u.shameUntil = u.shameUntil || 0; u.ranksClaimed = u.ranksClaimed || [];
    u.restrict = Object.assign({ msg: 0, attack: 0, create: 0, earn: 0 }, u.restrict || {});
    u.earnCap = (u.earnCap === undefined ? null : u.earnCap);
    u.aiStamps = u.aiStamps || [];
    u.deleted = !!u.deleted;
    u.blocked = Array.isArray(u.blocked) ? u.blocked : [];
    u.notif = u.notif || {};
    if (!Array.isArray(u.emblems)) u.emblems = FREE_EMBLEMS.slice();
    if (u.emblem === undefined) u.emblem = null;
  });
  db.chats.forEach(c => {
    c.link = c.link || ('jc-' + rand(7));
    c.titles = c.titles || {}; c.perms = c.perms || {}; c.mutes = c.mutes || {}; c.bans = c.bans || [];
    c.admins = (c.admins || []).filter(a => a !== c.owner);
    c.admins.forEach(a => { if (!c.perms[a]) c.perms[a] = ALL_PERMS(); });
    if (c.admins.includes(AI_ID)) c.perms[AI_ID] = ALL_PERMS();
    if (typeof c.hiddenMembers === 'undefined') c.hiddenMembers = false;
    c.shieldUntil = c.shieldUntil || 0; c.attacked = c.attacked || null;
    if (typeof c.comments === 'undefined') c.comments = false;
    c.sign = c.sign || null; c.locked = !!c.locked; c.noAttack = !!c.noAttack; if (c.emblem === undefined) c.emblem = null;
  });
  if (db.sessions && db.sessions.length && typeof db.sessions[0] === 'string') db.sessions = db.sessions.map(id => ({ id, exp: Date.now() + 30 * DAY }));
  db.sessions = (db.sessions || []).filter(s => s && typeof s === 'object');
  db.users.forEach(u => { if (u.banned && u.bannedUntil === null) u.bannedUntil = FOREVER; Object.keys(u.restrict || {}).forEach(k => { if (u.restrict[k] === null) u.restrict[k] = FOREVER; }); });
  db.chats.forEach(c => { Object.keys(c.mutes || {}).forEach(k => { if (c.mutes[k] === null) c.mutes[k] = FOREVER; }); (c.bans || []).forEach(b => { if (b.until === null || b.until === undefined) b.until = FOREVER; }); if (c.attacked && c.attacked.until === null) c.attacked.until = FOREVER; });
  const off = db.users.find(u => u.id === OFFICIAL_ID); if (off) { off.num = ''; off.isOfficial = true; if (!/اعلان/.test(off.bio || '')) off.bio = 'مرکز اعلان‌های جهان چهارم — همهٔ اعلان‌های برنامه اینجا نمایش داده می‌شوند'; }
  db.v = 3;
  return db;
}
function sessionIds() { return (DB.sessions || []).map(s => s.id); }
function addSession(id) { mutate(db => { db.sessions = db.sessions || []; if (!db.sessions.find(s => s.id === id)) db.sessions.push({ id, exp: Date.now() + 30 * DAY }); }); }
function removeSession(id) { mutate(db => { db.sessions = (db.sessions || []).filter(s => s.id !== id); }); }
function touchSession() { mutate(db => { const s = (db.sessions || []).find(x => x.id === CUR); if (s) s.exp = Date.now() + 30 * DAY; else if (CUR) db.sessions.push({ id: CUR, exp: Date.now() + 30 * DAY }); }); }
function dropExpiredSessions() { return mutate(db => { const n = (db.sessions || []).length; db.sessions = db.sessions.filter(s => s.exp > Date.now()); return db.sessions.length !== n; }); }

/* ---------- دسترسی‌ها ---------- */
function hasPerm(c, userId, key) {
  if (!c || c.type === 'private' || !c.members.includes(userId)) return false;
  if (c.owner === userId || isAdminUser(userById(userId))) return true;
  if (userId === AI_ID) return true;
  if (!c.admins.includes(userId)) return false;
  const p = c.perms[userId] || {};
  return !!p[key];
}
function canManage(c, userId) { return c && c.type !== 'private' && c.members.includes(userId) && (c.owner === userId || c.admins.includes(userId) || isAdminUser(userById(userId))); }
function isMuted(c, userId) { return !!(c.mutes && c.mutes[userId] && c.mutes[userId] > Date.now()); }
function chatTitle(c, userId) { const t = c && c.titles && c.titles[userId]; return t && t.text ? t : null; }
function userRole(c, userId) { if (!c || c.type === 'private') return ''; if (c.owner === userId) return 'owner'; if (c.admins.includes(userId)) return 'admin'; return ''; }

/* ---------- حریم خصوصی ---------- */
function privacyAllows(target, key, actorId) {
  if (!target || target.isAI || isOfficial(target)) return true;
  if (isAdminUser(userById(actorId))) return true;
  if ((target.blocked || []).includes(actorId)) return false;
  const p = target.privacy[key] || { id: 'all' }; const rule = target.privacy[key], X = target.privacy[key + 'X'] || [];
  if (actorId === target.id) return true;
  return rule === 'nobody' ? X.includes(actorId) : !X.includes(actorId);
}
function visibleUser(u, viewerId, key) { return u && privacyAllows(u, key, viewerId); }
function userAvatarVisible(u, viewerId, size, attrs) { return visibleUser(u, viewerId, 'photo') ? userAvatar(u, size, attrs) : avatarHTML({ name: u ? u.name : '؟' }, size, attrs); }

/* ---------- کیف پول ---------- */
function credit(db, userId, amount, type, note) {
  const u = db.users.find(x => x.id === userId); if (!u || u.isAI) return false;
  u.wallet = u.wallet || { balance: 0, tx: [] };
  u.wallet.balance = Math.round((Number(u.wallet.balance) + amount) * 100) / 100;
  u.wallet.tx.unshift({ id: uid('t'), type, amount, note: note || '', date: Date.now() });
  if (u.wallet.tx.length > 300) u.wallet.tx.length = 300;
  return true;
}
function debit(db, userId, amount, type, note) {
  const u = db.users.find(x => x.id === userId); if (!u) return false;
  u.wallet = u.wallet || { balance: 0, tx: [] };
  if (u.wallet.balance < amount) return false;
  u.wallet.balance -= amount;
  u.wallet.tx.unshift({ id: uid('t'), type, amount: -amount, note: note || '', date: Date.now() });
  return true;
}
function fmtMoney(n) { return Number(n || 0).toLocaleString('en-US'); }
function accountLimitWaived() { return sessionIds().some(x => isAdminUser(userById(x))) || isAdminUser(userById(CUR)); }
function earnCapOf(u, db) { return u && u.earnCap !== null && u.earnCap !== undefined ? u.earnCap : (db || DB).site.earnCap; }
function tryEarn(chatId) {
  if (window.JC_SYNC) return;
  const u = userById(CUR); if (!u || u.isAI) return;
  const db = DB, now = Date.now();
  if (u.restrict.earn > now) return;
  const cap = earnCapOf(u, db);
  const recent = db.messages.filter(m => m.senderId === CUR && m.earned && m.date > now - 10000).length;
  if (recent >= cap) return;
  mutate(d => { const x = d.users.find(y => y.id === CUR); if (!x) return false; const cap2 = earnCapOf(x, d); const r = d.messages.filter(m => m.senderId === CUR && m.earned && m.date > now - 10000).length; if (r >= cap2) return false; const last = d.messages.filter(m => m.senderId === CUR && m.chatId === chatId && !m.svc).pop(); if (last) last.earned = true; credit(d, CUR, isPremium(x) ? 2 : 1, 'earn', 'ارسال پیام در گروه' + (isPremium(x) ? ' (پریمیوم ×2)' : '')); });
  renderDrawerAccounts(); renderDrawerWallet();
}
function rankOf(u) { let r = null; for (const x of RANKS) if ((u.fullWins || 0) >= x[0]) r = x; return r; }
function rankBadgeHTML(u, extra) { const r = u && !u.isAI && rankOf(u); return r ? `<span class="rank-badge ${extra || ''}" title="${fa(r[0])} حملهٔ کامل موفق">${r[1]}</span>` : ''; }
function shameBadgeHTML(u) { return u && u.shameUntil > Date.now() ? '<span class="shame-badge">شکست خورده</span>' : ''; }
/* ---------- پریمیوم (خرید با کیف پول؛ مدیر سایت همیشه پریمیوم) ---------- */
function isPremium(u) { return !!u && (u.id === ADMIN_ID || (u.premiumUntil || 0) > Date.now()); }
function premiumUntilText(u) { return isPremium(u) ? (u.id === ADMIN_ID ? 'همیشه (مدیر سایت)' : 'تا ' + fmtDay(u.premiumUntil)) : ''; }
function premiumBadgeHTML(u, compact) { if (!isPremium(u)) return ''; return compact ? '<span class="p-mini" title="پریمیوم">💎</span>' : '<span class="badge-inline premium">💎 پریمیوم</span>'; }
/* ظرفیت ساخت گفتگو: ظرفیت خریداری‌شده + یک مورد اضافه برای پریمیوم */
function slotCap(u, type) { const base = +((u.slots || {})[type === 'group' ? 'groups' : 'channels'] || 2); return base + (isPremium(u) && u.id !== ADMIN_ID ? 1 : 0); }
function nameHTML(u, chat) {
  if (!u) return 'کاربر حذف‌شده';
  const t = chat ? chatTitle(chat, u.id) : null;
  return `<span class="uname">${esc(u.name)}</span>${emblemHTML(u, null)}${premiumBadgeHTML(u, true)}${t ? ` <span class="utitle" style="color:${t.color || 'var(--accent)'}">«${esc(t.text)}»</span>` : ''}${rankBadgeHTML(u)}${shameBadgeHTML(u)}`;
}
function ownedCount(type) { return DB.chats.filter(c => c.type === type && c.owner === CUR).length; }
function canCreate(type) { if (isAdminUser(userById(CUR))) return true; if ((userById(CUR).restrict.create || 0) > Date.now()) return false; return ownedCount(type) < slotCap(userById(CUR), type); }
function nextSlotPrice(type) { const s = userById(CUR).slots[type === 'group' ? 'groups' : 'channels']; return SLOT_PRICES[s + 1] === undefined ? null : { next: s + 1, price: SLOT_PRICES[s + 1] }; }

/* ---------- مارک‌داون ---------- */
function stripMd(s) { return String(s || '').replace(/```[\s\S]*?```|`[^`\n]*`/g, m => m.replace(/`/g, '')).replace(/(\*\*|__|~~|==|\|\||\+\+|!!|@@|##|%%|\$\$|\^\^)/g, '').replace(/@\[([^\]]+)\]\([^)]*\)/g, '$1'); }
function mdInline(t) {
  return t
    .replace(/@\[([^\]]+)\]\(u:([^)]+)\)/g, (m, n, id) => `<span class="mention" data-act="open-user" data-id="${esc(id)}">${esc(n)}</span>`)
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/__([^_\n]+)__/g, '<i>$1</i>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    .replace(/\+\+([^+\n]+)\+\+/g, '<u>$1</u>')
    .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
    .replace(/\|\|([^|\n]+)\|\|/g, '<span class="spoiler" data-act="spoiler">$1</span>')
    .replace(/!!([^!\n]+)!!/g, '<span class="md-blue">$1</span>')
    .replace(/@@([^@\n]+)@@/g, '<span class="md-red">$1</span>')
    .replace(/##([^#\n]+)##/g, '<span class="md-green">$1</span>')
    .replace(/%%([^%\n]+)%%/g, '<span class="md-big">$1</span>')
    .replace(/\$\$([^$\n]+)\$\$/g, '<span class="md-rainbow">$1</span>')
    .replace(/\^\^([^\^\n]+)\^\^/g, '<span class="md-glow">$1</span>');
}
function mdToHtml(text) {
  const lines = esc(String(text ?? '')).split('\n');
  let inPre = false, out = [];
  for (const line of lines) {
    if (/^\s*```\s*$/.test(line) || /^```/.test(line)) { // شروع/پایان بلوک کد
      if (!inPre) { inPre = true; out.push('<pre class="md-pre">'); const rest = line.replace(/^```\w*\s?/, ''); if (rest) out.push(rest); }
      else { inPre = false; out.push('</pre>'); }
      continue;
    }
    if (inPre) { out.push(line); continue; }
    let l = line.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    const jl = [];
    l = l.replace(/(?:https?:\/\/)?w\.s\/[a-zA-Z]{5}(?:\.[a-zA-Z]{5}){2}(?![a-zA-Z.])|(?:https?:\/\/)?w\.s\/[a-zA-Z]{15}(?![a-zA-Z.])/g, m => { const code = m.toLowerCase().replace(/^.*w\.s\//, '').replace(/\./g, ''); jl.push(`<a class="join-link" data-act="join-link" data-code="${code}">${m}</a>`); return '\u0001' + (jl.length - 1) + '\u0001'; });
    l = l.replace(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/g, m => { if (/[">]$/.test(m)) return m; return `<a href="${m.startsWith('www.') ? 'https://' + m : m}" target="_blank" rel="noopener">${m}</a>`; });
    // تبدیل‌ها را فقط روی بخش‌های متنی (بیرون از تگ‌ها) اعمال می‌کنیم
    l = l.replace(/\u0001(\d+)\u0001/g, (m, i) => jl[+i]);
    l = l.split(/(<[^>]+>)/).map(seg => seg.startsWith('<') ? seg : mdInline(seg)).join('');
    out.push(l);
  }
  if (inPre) out.push('</pre>');
  return out.join('\n');
}
function wordCount(text) {
  let n = 0;
  for (const tok of String(text || '').split(/\s+/)) {
    if (!tok) continue;
    if (/[\p{L}]/u.test(tok) && !/^[\d\p{P}\p{S}\s]+$/u.test(tok)) n++;
  }
  return n;
}
const MD_TOOLS = [['B', '**', '**', 'درشت'], ['I', '__', '__', 'مورب'], ['S', '~~', '~~', 'خط‌خورده'], ['U', '++', '++', 'زیرخط'], ['=', '==', '==', 'هایلایت'], ['`', '`', '`', 'کد'], ['❕', '!!', '!!', 'آبی'], ['❗', '@@', '@@', 'قرمز'], ['✓', '##', '##', 'سبز'], ['大', '%%', '%%', 'بزرگ'], ['≋', '$$', '$$', 'رنگین‌کمان'], ['✦', '^^', '^^', 'درخشش'], ['◐', '||', '||', 'اسپویلر']];

/* ---------- پوشه‌ها ---------- */
function foldersOf(userId) { return DB.folders[userId] || []; }
function folderOfChat(userId, chatId) { return foldersOf(userId).find(f => f.chats.includes(chatId)) || null; }

/* ---------- تأییدهای خطر ---------- */
async function confirmDanger(title, text, okLabel, finalText) {
  const t1 = await confirmDialog(title, text, okLabel, true);
  if (!t1) return false;
  const t2 = await confirmDialog('تأیید نهایی', finalText || 'این کار بسیار مهم است و قابل بازگشت نیست. آیا واقعاً مطمئن هستید؟', 'بله، انجام بده', true);
  return t2;
}

/* ---------- گالری داخل برنامه + دسترسی اولین اجرا (اندروید) ---------- */
const onAndroid = () => !!(window.JCAndroid && JCAndroid.listGallery);
async function requestPermissions() {
  try { if (window.JCAndroid && JCAndroid.requestPermissions) { await JCAndroid.requestPermissions(); } } catch (e) { }
}
const appThumbCache = new Map();
function appThumb(src) {
  return new Promise(res => {
    if (appThumbCache.has(src)) return res(appThumbCache.get(src));
    const img = new Image();
    img.onload = () => { let out = null; try { const s = Math.min(1, 120 / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.width * s)); cv.height = Math.max(1, Math.round(img.height * s)); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); out = cv.toDataURL('image/jpeg', 0.7); } catch (e) { } if (out) appThumbCache.set(src, out); res(out); };
    img.onerror = () => res(null);
    img.src = src;
  });
}
function inAppGallery() {
  // تصاویر موجود در خود برنامه: عکس‌های ارسالی من، آواتارها و پس‌زمینه‌ام (بدون خروج از برنامه)
  const map = new Map();
  const add = (src, when) => { if (typeof src === 'string' && src.indexOf('data:image') === 0 && !map.has(src)) map.set(src, when || 0); };
  const me = userById(CUR);
  if (me) { add(me.avatar, 1); add(getSettings(me).bgImage, 1); }
  (DB.messages || []).forEach(m => { if (m.senderId === CUR && m.photo) add(m.photo, m.date); });
  (DB.chats || []).forEach(c => { if (c.owner === CUR) add(c.avatar, 1); });
  return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([src]) => ({ src, native: false }));
}
function loadResized(url, maxSize) {
  return new Promise(res => { const img = new Image(); img.onload = () => { const s = Math.min(1, maxSize / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.width * s)); cv.height = Math.max(1, Math.round(img.height * s)); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); try { res(cv.toDataURL('image/jpeg', 0.86)); } catch (e) { res(null); } }; img.onerror = () => res(null); img.src = url; });
}
/* کش بندانگشتی‌ها: گالری بار دوم آنی باز می‌شود */
const galCache = { thumb: new Map(), full: new Map(), pending: new Map() };
window.__jcThumb = (id, src) => { if (src) galCache.thumb.set(id, src); const el = document.querySelector(`.gallery [data-gid="${id}"]`); if (el && src) el.innerHTML = `<img src="${src}" alt="" loading="lazy">`; };
window.__jcImage = (id, src) => { if (src) galCache.full.set(id, src); const p = galCache.pending.get(id); if (p) { galCache.pending.delete(id); p(src); } };
function loadFullImage(id) {
  if (galCache.full.has(id)) return Promise.resolve(galCache.full.get(id));
  return new Promise(res => {
    const t = setTimeout(() => { galCache.pending.delete(id); res(''); }, 10000);
    galCache.pending.set(id, src => { clearTimeout(t); res(src); });
    try { JCAndroid.loadImage(id); } catch (e) { clearTimeout(t); galCache.pending.delete(id); res(''); }
  });
}
async function pickFromGallery(maxSize) {
  // گالری داخل برنامه فوراً باز می‌شود؛ بندانگشتی‌های گوشی در پس‌زمینه و تدریجی پر می‌شوند (بدون هنگ)
  let native = [];
  try {
    if (onAndroid()) {
      if (JCAndroid.hasPermission && !JCAndroid.hasPermission()) requestPermissions();
      native = JSON.parse(JCAndroid.listGallery() || '[]').map(x => { const id = String(typeof x === 'object' ? x.id : x); return { id, src: galCache.thumb.get(id) || null, native: true }; });
    }
  } catch (e) { native = []; }
  const items = native.concat(inAppGallery());
  const picked = await galleryPicker(items, maxSize);
  if (!picked) return null;
  let url = picked.src;
  if (picked.native) {
    if (!galCache.full.has(picked.id)) toast('در حال باز کردن عکس…');
    const full = await loadFullImage(picked.id);
    if (full) url = full; else if (!url) { toast('باز کردن عکس ممکن نشد'); return null; }
  }
  return picked.native ? loadResized(url, maxSize) : url;
}
function galleryPicker(items, pickSize) {
  return new Promise(res => {
    let done = false, closed = false;
    const finish = v => { if (done) return; done = true; res(v); };
    // رندر تدریجی: فقط 120 خانهٔ نخست ساخته می‌شود و بقیه هنگام اسکرول اضافه می‌شوند (گالری بزرگ هم فوراً باز می‌شود)
    const PAGE = 120;
    let rendered = 0;
    const itemHTML = (it, i) => { const src = it.native ? (galCache.thumb.get(it.id) || null) : it.src; return `<div class="g-item${it.native ? '' : ' app-item'}" data-g="${i}"${it.native ? ` data-gid="${it.id}"` : ''}>${src ? `<img src="${src}" alt="" loading="lazy" decoding="async">` : '<div class="g-skel"></div>'}</div>`; };
    const md = modal({ title: 'گالری', body: `<div class="gallery" id="gal-grid">${items.length ? '' : '<div class="empty" style="padding:20px;white-space:nowrap">' + (onAndroid() ? 'به گالری دسترسی پیدا نشد' : 'هنوز تصویری در گالری برنامه نیست') + '</div>'}</div><div style="margin-top:8px"><button class="btn ${items.length ? 'ghost' : 'primary'} sm block" data-act="gallery-file">📷 انتخاب عکس از دستگاه</button></div>`, buttons: [{ label: 'لغو', onClick: () => finish(null) }], onClose: () => { closed = true; if (!busy) finish(null); } });
    const wrap = md.wrap, gridEl = $('#gal-grid', wrap);
    let busy = false;
    $('[data-act="gallery-file"]', wrap).onclick = async () => { busy = true; md.close(); const p = await pickImage(pickSize); busy = false; finish(p ? { src: p, native: false } : null); };
    const renderMore = () => {
      if (closed || rendered >= items.length) return;
      const frag = document.createElement('div');
      frag.innerHTML = items.slice(rendered, rendered + PAGE).map(itemHTML).join('');
      while (frag.firstChild) gridEl.appendChild(frag.firstChild);
      rendered = Math.min(items.length, rendered + PAGE);
    };
    renderMore();
    // بندانگشتی‌های گوشی: فقط موارد نزدیک به نمایان درخواست می‌شوند (دسته‌های 60 تایی)
    const requested = new Set();
    const requestVisible = () => {
      if (closed || !onAndroid()) return;
      const ids = items.filter(it => it.native && !it.src && !requested.has(it.id)).slice(0, 60).map(it => it.id);
      ids.forEach(id => { requested.add(id); try { JCAndroid.loadThumb(id); } catch (e) { } });
    };
    requestVisible();
    let rafPending = false;
    gridEl.onscroll = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        if (closed) return;
        if (gridEl.scrollTop + gridEl.clientHeight > gridEl.scrollHeight - 600) { renderMore(); requestVisible(); }
      });
    };
    // تصاویر داخل برنامه که حجیم‌اند: بندانگشتی کوچک در پس‌زمینه ساخته می‌شود
    const bigs = items.map((it, i) => it.native || !it.src || it.src.length < 40000 ? -1 : i).filter(i => i >= 0);
    const step = async () => { if (closed) return; const i = bigs.shift(); if (i === undefined) return; const th = await appThumb(items[i].src); if (th && !closed) { const el = $(`[data-g="${i}"]`, wrap); if (el) el.innerHTML = `<img src="${th}" alt="" loading="lazy" decoding="async">`; } if (bigs.length) setTimeout(step, 80); };
    if (bigs.length) setTimeout(step, 80);
    gridEl.onclick = e => {
      const el = e.target.closest('[data-g]'); if (!el) return;
      const it = items[+el.dataset.g]; let src = it.src;
      if (it.native && !src) src = galCache.thumb.get(it.id) || '';
      if (!src) { toast('عکس هنوز بارگذاری نشده؛ یک لحظه صبر کنید'); return; }
      finish({ id: it.id, src, native: !!it.native }); md.close();
    };
  });
}

