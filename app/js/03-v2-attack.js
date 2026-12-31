'use strict';
/* ================= نسخهٔ 2 — حمله، سپر، کتبیه ================= */
const ATTACKS = {
  ground: { key: 'ground', name: 'حملهٔ زمینی', emoji: '🪖', cost: 500, minutes: 5, words: 4000, banHours: 1, shameHours: 2, labelHours: 12 },
  air: { key: 'air', name: 'حملهٔ هوایی', emoji: '✈️', cost: 2500, minutes: 12, words: 12000, banHours: 4, shameHours: 8, labelHours: 30 },
  sea: { key: 'sea', name: 'حملهٔ دریایی', emoji: '🚢', cost: 6500, minutes: 20, words: 21000, banHours: 24, shameHours: 30, labelHours: 45 },
  full: { key: 'full', name: 'حملهٔ کامل', emoji: '⚔️', cost: 10000, minutes: 30, words: 33000, banHours: 1, shameHours: 2, labelHours: Infinity },
};
const ATTACK_ORDER = ['ground', 'air', 'sea', 'full'];

function runningAttacks(chatId) { return (DB.attacks || []).filter(a => a.status === 'running' && (!chatId || a.chatId === chatId)); }
function attackEligibility(chatId, type) {
  const c = chatById(chatId), u = userById(CUR), t = ATTACKS[type], now = Date.now();
  if (!c || c.type !== 'group') return 'حمله فقط برای گروه‌ها امکان‌پذیر است';
  if (!t) return 'نوع حمله نامعتبر است';
  if (!c.members.includes(CUR) || !canPost(c, CUR)) return 'شما عضو این گروه نیستید یا سکوت شده‌اید';
  if (!isAdminUser(u) && u.restrict.attack > now) return 'شما موقتاً از حمله محروم شده‌اید';
  if (!isAdminUser(u) && u.attackBanUntil > now) return 'شما تا ' + fmtTime(u.attackBanUntil) + ' روز ' + fmtDay(u.attackBanUntil) + ' از حمله محروم هستید';
  if (c.noAttack || isSystemChat(c)) return 'حمله به این گروه ممکن نیست';
  if (c.attacked && c.attacked.type === 'full') return 'این گروه قبلاً فتح شده و دیگر قابل حمله نیست';
  if ((c.shieldUntil || 0) > now) return 'این گروه سپر دارد؛ تا ' + fmtTime(c.shieldUntil) + ' قابل حمله نیست';
  if (runningAttacks().find(a => a.by === CUR)) return 'شما هم‌اکنون یک حملهٔ در جریان دارید';
  if ((u.wallet.balance || 0) < t.cost) return 'موجودی کیف پول کافی نیست (' + fmtMoney(t.cost) + ' تومان لازم است)';
  return '';
}
async function startAttack(chatId, type) {
  if (window.JC_SYNC) {
    const t0 = ATTACKS[type];
    try { await syncTyped('/api/attack', { chatId, type }); renderDrawerWallet(); renderOpenChat(); renderAttackBar(); ensureAttackTimer(); renderChatList(); toast(t0.emoji + ' ' + t0.name + ' آغاز شد؛ ' + fa(t0.words) + ' کلمه در ' + fa(t0.minutes) + ' دقیقه!'); } catch (e) { toast(e.message); }
    return true;
  }
  const reason = attackEligibility(chatId, type);
  if (reason) { toast(reason); return false; }
  const t = ATTACKS[type];
  mutate(db => {
    if (!debit(db, CUR, t.cost, 'attack', 'هزینهٔ ' + t.name)) return false;
    const a = { id: uid('a'), chatId, by: CUR, type, started: Date.now(), deadline: Date.now() + t.minutes * MINUTE, words: 0, needed: t.words, status: 'running' };
    db.attacks.push(a);
    const c = db.chats.find(x => x.id === chatId), u = db.users.find(x => x.id === CUR);
    addService(db, chatId, `${t.emoji} ${u.name} «${t.name}» را آغاز کرد — مهلت ${fa(t.minutes)} دقیقه`);
    if (c) [c.owner].concat(c.admins || []).filter(x => x && x !== CUR && x !== AI_ID).forEach(x => notifyUser(db, x, 'attack', `${t.emoji} **حمله به ${c.type === 'group' ? 'گروه' : 'کانال'} «${stripMd(c.title)}»**\n${u ? u.name : 'یک کاربر'} حملهٔ «${t.name}» را آغاز کرد. مهلت: ${fa(t.minutes)} دقیقه — برای جلوگیری، وارد ${c.type === 'group' ? 'گروه' : 'کانال'} شوید و دکمهٔ «جلوگیری» را بزنید.`));
  });
  renderDrawerWallet(); renderOpenChat(); renderAttackBar(); ensureAttackTimer(); renderChatList();
  toast(t.emoji + ' ' + t.name + ' آغاز شد؛ ' + fa(t.words) + ' کلمه در ' + fa(t.minutes) + ' دقیقه!');
  return true;
}
function onAttackMessage(db, chatId, senderId, text) {
  const a = (db.attacks || []).find(x => x.status === 'running' && x.chatId === chatId && x.by === senderId);
  if (!a) return;
  a.words += wordCount(text);
  if (a.words >= a.needed) attackSuccess(db, a);
}
function claimRanks(db, u) {
  RANKS.forEach(([n, icon, reward]) => {
    if (u.fullWins >= n && !u.ranksClaimed.includes(n)) { u.ranksClaimed.push(n); credit(db, u.id, reward, 'reward', 'جایزهٔ نشان ' + icon + ' برای ' + fa(n) + ' حملهٔ کامل موفق'); }
  });
}
function attackSuccess(db, a) {
  const t = ATTACKS[a.type], c = db.chats.find(x => x.id === a.chatId), u = db.users.find(x => x.id === a.by), now = Date.now();
  a.status = 'success'; a.ended = now;
  c.attacked = { type: a.type, by: a.by, at: now, until: t.labelHours === Infinity ? FOREVER : now + t.labelHours * HOUR };
  if (a.type === 'full') { c.noAttack = true; u.fullWins = (u.fullWins || 0) + 1; claimRanks(db, u); }
  addService(db, c.id, a.type === 'full' ? `🏆 این گروه توسط ${u.name} حملهٔ کامل شده و فتح شد!` : `${t.emoji} این گروه توسط ${u.name} «${t.name}» شد`);
  if (u) notifyUser(db, u.id, 'attack', `🏆 **حملهٔ «${t.name}» شما موفق شد**${a.type === 'full' ? ' و گروه فتح شد!' : '.'}\n${c ? 'گروه: «' + stripMd(c.title) + '»' : ''}`);
  if (c && c.owner !== a.by) notifyUser(db, c.owner, 'attack', `💔 **${c.type === 'group' ? 'گروه' : 'کانال'} «${stripMd(c.title)}» هدف حملهٔ موفق قرار گرفت**${a.type === 'full' ? ' و فتح شد.' : '.'}\nحمله‌کننده: ${u ? u.name : 'نامشخص'}`);
}
function attackFail(db, a, reason) {
  const t = ATTACKS[a.type], c = db.chats.find(x => x.id === a.chatId), u = db.users.find(x => x.id === a.by), now = Date.now();
  a.status = 'failed'; a.ended = now; a.reason = reason || '';
  if (u && !isAdminUser(u)) { u.attackBanUntil = now + t.banHours * HOUR; u.shameUntil = now + t.shameHours * HOUR; }
  if (c) addService(db, c.id, `💔 «${t.name}» ${u ? u.name : ''} شکست خورد`);
  if (u) notifyUser(db, u.id, 'attack', `💔 **حملهٔ «${t.name}» شما شکست خورد**${reason === 'stopped' ? ' (با دکمهٔ جلوگیری متوقف شد).' : reason === 'time' ? ' (مهلت تمام شد).' : '.'}\nجریمه: محرومیت ${fa(t.banHours)} ساعته از حمله و لقب «شکست خورده» به مدت ${fa(t.shameHours)} ساعت.`);
}
function attackStop(db, a, byId) {
  const c = db.chats.find(x => x.id === a.chatId), t = ATTACKS[a.type];
  attackFail(db, a, 'stopped');
  if (c) {
    c.mutes[a.by] = Date.now() + 15 * MINUTE; notifyGroupAction(db, c, a.by, 'mute', c.mutes[a.by]);
    if (c.members.includes(AI_ID)) {
      const by = db.users.find(x => x.id === byId);
      addMsg(db, c.id, AI_ID, `🛡️ **${by ? by.name : 'مدیر'}** عزیز، دستور اجرا شد 🚬\nحملهٔ ${t.emoji} «${t.name}» کاربر ${mentionHTML(a.by)} متوقف شد و این کاربر به مدت **15 دقیقه** سکوت شد 🤐`);
    }
  }
}
function mentionHTML(userId) { const u = userById(userId); return `@[${u ? u.name.replace(/[\[\]()]/g, '') : 'کاربر'}](u:${userId})`; }
function settleAttacksImpl() {
  const now = Date.now();
  return mutate(db => { const list = (db.attacks || []).filter(a => a.status === 'running' && a.deadline <= now); if (!list.length) return false; list.forEach(a => attackFail(db, a, 'timeout')); return true; });
}
function expireLabels(db) {
  const now = Date.now(); let changed = false;
  db.chats.forEach(c => { if (c.attacked && c.attacked.until < FOREVER && c.attacked.until <= now) { c.attacked = null; changed = true; } });
  return changed;
}
function attackLabelHTML(c) {
  if (!c.attacked) return '';
  if (c.attacked.until < FOREVER && c.attacked.until <= Date.now()) return '';
  const t = ATTACKS[c.attacked.type], u = userById(c.attacked.by);
  return `<div class="attack-label">${t.emoji} این گروه توسط <b>${esc(u ? u.name : 'کاربر')}</b> ${c.attacked.type === 'full' ? 'حملهٔ کامل شده و این گروه فتح شده' : '«' + t.name + '» شده'}</div>`;
}
function toggleShield(chatId) {
  if (window.JC_SYNC) {
    const c0 = chatById(chatId), active0 = (c0.shieldUntil || 0) > now();
    syncTyped('/api/shield', { chatId, on: !active0 }).then(() => { refreshChat(chatId); renderChatList(); toast(active0 ? 'سپر غیرفعال شد' : 'سپر 90 دقیقه‌ای فعال شد 🛡️'); }).catch(e => toast(e.message));
    return;
  }
  const c = chatById(chatId); if (!c) return;
  if (!hasPerm(c, CUR, 'shield')) { toast('شما اجازهٔ مدیریت سپر را ندارید'); return; }
  const active = (c.shieldUntil || 0) > Date.now();
  mutate(db => {
    const ch = db.chats.find(x => x.id === chatId); const me = db.users.find(x => x.id === CUR);
    if (active) { ch.shieldUntil = 0; addService(db, chatId, `🛡️ ${me.name} سپر گروه را غیرفعال کرد`); }
    else {
      ch.shieldUntil = Date.now() + 90 * MINUTE;
      addService(db, chatId, `🛡️ ${me.name} سپر گروه را برای 90 دقیقه فعال کرد`);
      db.attacks.filter(a => a.status === 'running' && a.chatId === chatId).forEach(a => attackFail(db, a, 'shield'));
    }
  });
  refreshChat(chatId); renderChatList(); toast(active ? 'سپر غیرفعال شد' : 'سپر 90 دقیقه‌ای فعال شد 🛡️');
}
function openAttackPicker(chatId) {
  const c = chatById(chatId);
  const body = `<div class="attack-cards">${ATTACK_ORDER.map(k => { const t = ATTACKS[k]; return `<button class="attack-card" data-attack="${k}"><div class="ac-emoji">${t.emoji}</div><div class="ac-main"><b>${t.name}</b><span>${fmtMoney(t.cost)} تومان · مهلت ${fa(t.minutes)} دقیقه · ${fa(t.words)} کلمه</span></div></button>`; }).join('')}</div>
    <div class="hint" style="padding:0 4px 6px">برای موفقیت، پیش از پایان مهلت باید به اندازهٔ کلمهٔ لازم در این گروه پیام بفرستید (اموجی و عدد حساب نمی‌شوند). در صورت شکست، لقب «شکست خورده» و محرومیت موقت از حمله دریافت می‌کنید.</div>`;
  const md = modal({ title: 'انتخاب نوع حمله', body, buttons: [{ label: 'لغو', onClick: () => { } }] });
  $$('[data-attack]', md.wrap).forEach(b => b.onclick = () => { const k = b.dataset.attack; const r = attackEligibility(chatId, k); if (r) { toast(r); return; } md.close(); startAttack(chatId, k); });
}
function renderAttackBar() {
  const slot = $('#attack-slot'); if (!slot) return;
  if (settleAttacks()) { renderDrawer(); renderMainPane(); return; }
  const chatId = $('.chat-page').dataset.chat;
  const list = runningAttacks(chatId);
  if (!list.length) { slot.innerHTML = ''; return; }
  list.forEach(a => {
    const t = ATTACKS[a.type];
    let bar = slot.querySelector(`[data-attack="${a.id}"]`);
    if (!bar) {
      bar = document.createElement('div'); bar.className = 'attack-bar'; bar.dataset.attack = a.id;
      bar.innerHTML = `<div class="ab-info">⏳ ${t.emoji} ${t.name} — <b class="ltr" data-ab="time"></b><span class="ab-words" data-ab="words"></span></div>${hasPerm(chatById(chatId), CUR, 'shield') ? `<button class="ab-stop" data-act="attack-stop" data-id="${a.id}">جلوگیری</button>` : ''}<div class="ab-progress" data-ab="prog"></div>`;
      slot.appendChild(bar);
    }
    const left = Math.max(0, a.deadline - Date.now()), pct = Math.max(0, Math.min(100, left / (t.minutes * MINUTE) * 100));
    bar.querySelector('[data-ab="time"]').textContent = fa(pad2(Math.floor(left / MINUTE))) + ':' + fa(pad2(Math.floor((left % MINUTE) / 1000)));
    bar.querySelector('[data-ab="words"]').textContent = fa(Math.min(a.words, a.needed)) + ' / ' + fa(a.needed) + ' کلمه';
    bar.querySelector('[data-ab="prog"]').style.width = pct + '%';
  });
  Array.from(slot.children).forEach(el => { if (!list.find(a => a.id === el.dataset.attack)) el.remove(); });
}
let attackTimer = null;
function ensureAttackTimer() {
  clearInterval(attackTimer); attackTimer = null;
  if ($('.chat-page') && runningAttacks($('.chat-page').dataset.chat).length) attackTimer = setInterval(() => { if (!$('.chat-page')) { clearInterval(attackTimer); return; } renderAttackBar(); }, 1000);
}
function pageAttackLog(chatId) {
  const c = chatById(chatId);
  if (!c) return `<div class="page"><div class="page-header">${backBtn()}</div><div class="empty">پیدا نشد</div></div>`;
  const list = (DB.attacks || []).filter(a => a.chatId === chatId).slice().reverse();
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>کتبیهٔ حمله‌ها</h3><p>${esc(c.title)}</p></div></div><div class="scroll-page">
    ${c.attacked ? `<div style="padding:10px 14px 0">${attackLabelHTML(c)}</div>` : ''}
    <div class="section-title">همهٔ حمله‌ها (${fa(list.length)})</div>
    <div class="card">${list.length ? list.map(a => { const t = ATTACKS[a.type], u = userById(a.by); return `<div class="row" style="align-items:flex-start"><span class="ac-emoji-sm">${t.emoji}</span><div class="r-main"><span class="r-title">${t.name} — ${esc(u ? u.name : 'کاربر')}</span><span class="r-sub">${fmtDay(a.started)} ${fmtTime(a.started)} · ${fa(Math.min(a.words, a.needed))}/${fa(a.needed)} کلمه</span></div><span class="status-pill ${a.status === 'success' ? 'ok' : a.status === 'running' ? 'warn' : 'bad'}">${a.status === 'success' ? 'موفق' : a.status === 'running' ? 'در جریان' : 'شکست'}</span></div>`; }).join('') : '<div class="empty">هنوز حمله‌ای ثبت نشده</div>'}</div>
    <div style="height:20px"></div></div></div>`;
}

