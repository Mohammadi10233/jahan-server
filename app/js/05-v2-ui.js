'use strict';
/* ================= نسخهٔ 2 — رابط‌های جدید ================= */
let pendingAdmin = null;
function renderPhrase() {
  const root = $('#auth');
  root.classList.remove('hidden'); $('#app').classList.add('hidden');
  root.innerHTML = `<div class="auth-card">
    <div class="auth-logo" style="font-size:40px">🛡️</div>
    <div class="auth-title">تأیید مدیریت</div>
    <div class="auth-sub">جملهٔ امنیتی را برای ورود به حساب مدیر وارد کنید</div>
    <form id="phrase-form" novalidate autocomplete="off">
      <div class="field"><label>جملهٔ امنیتی</label><input class="input" id="phrase-input" placeholder="جملهٔ امنیتی"><div class="field-err" id="phrase-err"></div></div>
      <button class="btn block" type="submit">ورود</button>
      <button class="btn ghost block" type="button" id="phrase-back" style="margin-top:8px">بازگشت</button>
    </form></div>`;
  $('#phrase-back').onclick = () => { pendingAdmin = null; authMode = 'login'; renderAuth(); };
  $('#phrase-form').onsubmit = async e => {
    e.preventDefault();
    const v = $('#phrase-input').value.trim();
    DB = readDB() || DB;
    if (window.JC_SYNC) {
      try { await syncVerifyPhrase(v); await syncAfterAuth(); pendingAdmin = null; authMode = 'login'; }
      catch (e2) { $('#phrase-input').classList.add('err'); $('#phrase-err').textContent = e2.message || 'جملهٔ امنیتی اشتباه است'; }
      return;
    }
    const h = await sha256('phrase:' + v);
    if (pendingAdmin && h === DB.site.adminPhraseHash) { const id = pendingAdmin; pendingAdmin = null; authMode = 'login'; await loginAs(id); }
    else { $('#phrase-input').classList.add('err'); $('#phrase-err').textContent = 'جملهٔ امنیتی اشتباه است'; }
  };
  setTimeout(() => $('#phrase-input').focus(), 50);
}
function shameGlow(u) { return u && u.shameUntil > Date.now() ? 'box-shadow:0 0 0 3px #e53935,0 0 14px 4px rgba(229,57,53,.55)' : ''; }
function walletLineHTML(u) { return `💼 ${fmtMoney(u.wallet ? u.wallet.balance : 0)} تومان`; }
function renderDrawerWallet() { const el = $('#drawer-wallet'); if (el) el.innerHTML = walletLineHTML(userById(CUR)); }
function renderGhostBanner() {
  const b = $('#ghost-banner'); if (!b) return;
  if (!isGhost()) { b.innerHTML = ''; return; }
  const u = userById(CUR);
  b.innerHTML = `<div class="ghost-banner">👻 حالت روح — شما در حساب «${esc(u ? u.name : '')}» هستید <button class="btn sm danger" data-act="exit-ghost">خروج از روح</button></div>`;
}
function renderFolderTabs() {
  const el = $('#folder-tabs'); if (!el) return;
  const list = foldersOf(CUR);
  el.innerHTML = `<button class="ftab ${!state.folder ? 'on' : ''}" data-act="folder" data-id="">همه</button>` + list.map(f => `<button class="ftab ${state.folder === f.id ? 'on' : ''}" data-act="folder" data-id="${f.id}"><span class="fdot" style="background:${f.color}"></span>${esc(f.name)}</button>`).join('') + (list.length < 5 ? `<button class="ftab plus" data-act="folder-new" title="پوشهٔ جدید">＋</button>` : '');
  el.classList.toggle('hidden', !list.length);
}
function openFolderDialog(existing) {
  const colors = ['#2d7ff9', '#e53935', '#43a047', '#8e24aa', '#fb8c00', '#00897b', '#d81b60'];
  const md = modal({ title: existing ? 'ویرایش پوشه' : 'پوشهٔ جدید', body: `<div class="field"><label>نام پوشه</label><input class="input" id="fd-name" maxlength="24" value="${existing ? esc(existing.name) : ''}"><div class="field-err" id="fd-err"></div></div><div class="field"><label>رنگ</label><div class="color-row">${colors.map(c => `<button type="button" class="color-dot ${existing && existing.color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div></div>`, buttons: [{ label: 'لغو', onClick: () => { } }, { label: existing ? 'ذخیره' : 'ساخت', cls: 'primary', onClick: w => { const name = $('#fd-name', w).value.trim(); if (!name) { $('#fd-err', w).textContent = 'نام پوشه را بنویسید'; return true; } let color = (w.querySelector('.color-dot.on') || {}).dataset ? w.querySelector('.color-dot.on').dataset.c : colors[0]; const fid = existing ? existing.id : uid('f'); mutate(db => { db.folders[CUR] = db.folders[CUR] || []; let f = db.folders[CUR].find(x => x.id === fid); if (!f) { if (db.folders[CUR].length >= 5) return false; f = { id: fid, chats: [] }; db.folders[CUR].push(f); } f.name = name; f.color = color; }); renderFolderTabs(); renderChatList(); if (nav.top() && nav.top().page === 'folders') nav.render(); toast(existing ? 'ذخیره شد ✓' : 'پوشه ساخته شد 📁'); } }] });
  $$('.color-dot', md.wrap).forEach(d => d.onclick = () => { $$('.color-dot', md.wrap).forEach(x => x.classList.remove('on')); d.classList.add('on'); });
  setTimeout(() => $('#fd-name', md.wrap).focus(), 50);
}
function openFolderPicker(chatId) {
  const list = foldersOf(CUR);
  if (!list.length) { openFolderDialog(); return; }
  const sel = new Set(list.filter(f => f.chats.includes(chatId)).map(f => f.id));
  const md = modal({ title: 'افزودن به پوشه', body: list.map(f => `<button class="row" data-f="${f.id}"><span class="fdot" style="background:${f.color}"></span><div class="r-main"><span class="r-title">${esc(f.name)}</span></div><span class="check ${sel.has(f.id) ? 'on' : ''}">${icon('check')}</span></button>`).join(''), buttons: [{ label: 'انجام شد', cls: 'primary', onClick: () => { mutate(db => { list.forEach(f => { const x = db.folders[CUR].find(y => y.id === f.id); if (!x) return; if (sel.has(f.id)) { if (!x.chats.includes(chatId)) x.chats.push(chatId); } else x.chats = x.chats.filter(c => c !== chatId); }); }); renderFolderTabs(); renderChatList(); } }] });
  $$('[data-f]', md.wrap).forEach(b => b.onclick = () => { const id = b.dataset.f; if (sel.has(id)) sel.delete(id); else sel.add(id); b.querySelector('.check').classList.toggle('on'); });
}
function pageFolders() {
  const list = foldersOf(CUR);
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>پوشه‌ها</h3><p>${fa(list.length)} از 5 پوشه</p></div><button class="ibtn" data-act="folder-new" title="پوشهٔ جدید">${icon('plus')}</button></div><div class="scroll-page">
    <div class="card" style="margin-top:6px">${list.length ? list.map(f => `<div class="row"><span class="fdot" style="background:${f.color}"></span><div class="r-main"><span class="r-title">${esc(f.name)}</span><span class="r-sub">${fa(f.chats.filter(id => chatById(id)).length)} گفتگو</span></div><button class="ibtn" data-act="folder-edit" data-id="${f.id}">${icon('edit', 'sm')}</button><button class="ibtn danger" data-act="folder-del" data-id="${f.id}">${icon('trash', 'sm')}</button></div>`).join('') : '<div class="empty">' + icon('folder') + '<div>هنوز پوشه‌ای نساخته‌اید؛ تا 5 پوشه برای دسته‌بندی گفتگوها</div></div>'}</div>
    <div class="hint" style="padding:0 20px">برای افزودن گفتگو به پوشه، روی گفتگو نگه دارید (کلیک راست) و «پوشه‌ها» را بزنید.</div><div style="height:20px"></div></div></div>`;
}
/* ---------- پریمیوم: خرید با کیف پول ---------- */
function premiumCardHTML(u) {
  const prem = isPremium(u), price = +(DB.site.premiumPrice || 50000), admin = isAdminUser(u);
  return `<div class="section-title">پریمیوم</div>
    <div class="card premium-card">
      <div class="pc-head"><div class="pc-emoji">💎</div><div style="min-width:0"><div class="pc-title">حساب پریمیوم ${prem ? '<span class="status-pill prem">فعال</span>' : ''}</div><div class="pc-sub">${admin ? 'مدیر سایت همیشه پریمیوم است' : prem ? 'فعال تا ' + fmtDay(u.premiumUntil) + ' — با خرید، 30 روز به مدت فعلی اضافه می‌شود' : '30 روزه — خرید با تومانِ کیف پول (بدون پول واقعی)'}</div></div></div>
      <ul><li>نشان 💎 پریمیوم کنار نام شما در همه‌جا</li><li>سقف پیام دستیار دو برابر (${fa(DB.site.aiPerMin * 2)} در دقیقه، ${fa(DB.site.aiPerDay * 2)} در روز)</li><li>2 تومان به‌ازای هر پیام گروه به‌جای 1</li><li>یک گروه و یک کانال اضافه (ظرفیت ${fa(slotCap(u, 'group'))} گروه و ${fa(slotCap(u, 'channel'))} کانال)</li></ul>
      ${admin ? '' : `<div class="pc-cta"><div class="pc-price">${fmtMoney(price)} <small>تومان / 30 روز</small></div><button class="btn gold" data-act="buy-premium" id="buy-premium-btn">${icon('spark', 'sm')} ${prem ? 'تمدید پریمیوم' : 'خرید پریمیوم'}</button></div><div class="hint" style="margin-top:8px" id="premium-hint">موجودی شما: ${fmtMoney(u.wallet.balance)} تومان${u.wallet.balance < price ? ' — برای خرید کافی نیست؛ با پیام‌گذاری در گروه‌ها یا واریز مدیریت بیشتر کنید' : ''}</div>`}
    </div>`;
}
async function buyPremium() {
  const u = userById(CUR), price = +(DB.site.premiumPrice || 50000);
  if (window.JC_SYNC) {
    try { await syncTyped('/api/buy', { kind: 'premium' }); nav.render(); renderDrawerWallet(); toast('پریمیوم فعال شد 💎'); } catch (e) { toast(e.message || 'خرید انجام نشد'); }
    return;
  }
  if ((u.wallet.balance || 0) < price) { toast('موجودی کافی نیست؛ موجودی: ' + fmtMoney(u.wallet.balance) + ' تومان'); return; }
  if (!await confirmDialog('خرید پریمیوم', `30 روز پریمیوم برای ${fmtMoney(price)} تومان از کیف پول شما کم می‌شود.`, 'خرید', true)) return;
  mutate(db => { const x = db.users.find(y => y.id === CUR); if (!debit(db, CUR, price, 'premium', 'خرید پریمیوم 30 روزه')) return false; x.premiumUntil = Math.max(Date.now(), x.premiumUntil || 0) + 30 * DAY; notifyUser(db, CUR, 'wallet', '💎 **پریمیوم فعال شد** (30 روز).\nمزیت‌ها: نشان پریمیوم کنار نام، سقف پیام دستیار دو برابر، 2 تومان به‌ازای هر پیام گروه، یک گروه و یک کانال اضافه.\n− ' + fmtMoney(price) + ' تومان'); });
  nav.render(); toast('پریمیوم فعال شد 💎');
}
function pageWallet() {
  const u = userById(CUR);
  const tx = (u.wallet.tx || []);
  const g = nextSlotPrice('group'), ch = nextSlotPrice('channel');
  const txName = { earn: 'کسب از پیام گروه', reward: 'جایزهٔ نشان', attack: 'هزینهٔ حمله', slot: 'خرید ظرفیت', deposit: 'واریز مدیریت', spend: 'هزینه', premium: 'خرید پریمیوم' };
  const prem = isPremium(u), price = +(DB.site.premiumPrice || 50000);
  return `<div class="page"><div class="page-header">${backBtn()}<div class="htitle"><h3>کیف پول</h3></div></div><div class="scroll-page">
    <div class="wallet-hero ${prem ? 'is-prem' : ''}"><div class="wh-label">موجودی شما</div><div class="wh-balance">${fmtMoney(u.wallet.balance)} <small>تومان</small></div><div class="wh-sub">هر پیام در گروه: ${fa(prem ? 2 : 1)} تومان${prem ? ' (پریمیوم ×2)' : ''} (سقف ${fa(earnCapOf(u) * (prem ? 2 : 1))} تومان در 10 ثانیه)</div></div>
    ${premiumCardHTML(u)}
    <div class="section-title">افزایش ظرفیت</div>
    <div class="card">
      <div class="row"><span class="ic-wrap">${icon('users')}</span><div class="r-main"><span class="r-title">گروه‌ها</span><span class="r-sub">${isAdminUser(u) ? 'مدیر سایت: نامحدود' : 'ساخته‌شده: ' + fa(ownedCount('group')) + ' از ' + fa(slotCap(u, 'group')) + (g ? ' · ظرفیت ' + fa(g.next) + ' = ' + fmtMoney(g.price) + ' تومان' : ' · حداکثر')}</span></div>${!isAdminUser(u) && g ? `<button class="btn sm" data-act="buy-slot" data-type="group">خرید</button>` : ''}</div>
      <div class="row"><span class="ic-wrap">${icon('mega')}</span><div class="r-main"><span class="r-title">کانال‌ها</span><span class="r-sub">${isAdminUser(u) ? 'مدیر سایت: نامحدود' : 'ساخته‌شده: ' + fa(ownedCount('channel')) + ' از ' + fa(slotCap(u, 'channel')) + (ch ? ' · ظرفیت ' + fa(ch.next) + ' = ' + fmtMoney(ch.price) + ' تومان' : ' · حداکثر')}</span></div>${!isAdminUser(u) && ch ? `<button class="btn sm" data-act="buy-slot" data-type="channel">خرید</button>` : ''}</div>
    </div>
    <div class="section-title">حمله‌ها</div>
    <div class="card">${ATTACK_ORDER.map(k => { const a = ATTACKS[k]; return `<div class="row" style="align-items:flex-start"><span class="ac-emoji-sm">${a.emoji}</span><div class="r-main"><span class="r-title">${a.name}</span><span class="r-sub">${fmtMoney(a.cost)} تومان · ${fa(a.minutes)} دقیقه · ${fa(a.words)} کلمه</span></div></div>`; }).join('')}</div>
    ${rankOf(u) ? `<div class="section-title">نشان افتخار</div><div class="card"><div class="row"><span style="font-size:28px">${rankOf(u)[1]}</span><div class="r-main"><span class="r-title">${fa(u.fullWins)} حملهٔ کامل موفق</span><span class="r-sub">نشان‌های بعدی: ${RANKS.filter(r => r[0] > u.fullWins).slice(0, 2).map(r => r[1] + ' ' + fa(r[0]) + ' حمله').join(' · ') || 'بالاترین نشان'}</span></div></div></div>` : ''}
    <div class="section-title">گردش حساب (${fa(tx.length)})</div>
    <div class="card">${tx.length ? tx.slice(0, 100).map(t => `<div class="row"><span class="ic-wrap">${icon(t.amount > 0 ? 'download' : 'send', 'sm ' + (t.amount > 0 ? 'tx-in' : 'tx-out'))}</span><div class="r-main"><span class="r-title">${txName[t.type] || t.type}</span><span class="r-sub">${esc(t.note || '')} · ${fmtDay(t.date)} ${fmtTime(t.date)}</span></div><b class="tx-amt ${t.amount > 0 ? 'pos' : 'neg'}">${t.amount > 0 ? '+' : ''}${fmtMoney(t.amount)}</b></div>`).join('') : '<div class="empty">هنوز گردشی ثبت نشده است</div>'}</div>
    <div style="height:20px"></div></div></div>`;
}
async function buySlot(type) {
  if (window.JC_SYNC) {
    try { await syncTyped('/api/buy', { kind: 'slot', target: type }); nav.render(); toast('ظرفیت خریداری شد ✓'); } catch (e) { toast(e.message); if ((e.message || '').includes('موجودی')) nav.push({ page: 'wallet' }); }
    return;
  }
  const p = nextSlotPrice(type); if (!p) { toast('به حداکثر ظرفیت رسیده‌اید'); return; }
  const u = userById(CUR);
  if ((u.wallet.balance || 0) < p.price) { toast('موجودی کافی نیست؛ موجودی: ' + fmtMoney(u.wallet.balance) + ' تومان'); return; }
  mutate(db => { if (!debit(db, CUR, p.price, 'slot', 'ظرفیت ' + (type === 'group' ? 'گروه' : 'کانال') + ' ' + fa(p.next))) return false; const x = db.users.find(y => y.id === CUR); x.slots[type === 'group' ? 'groups' : 'channels'] = p.next; notifyUser(db, CUR, 'wallet', `🛒 **خرید ظرفیت ${type === 'group' ? 'گروه' : 'کانال'}**\nظرفیت شما به ${fa(p.next)} رسید.\n− ${fmtMoney(p.price)} تومان | موجودی: **${fmtMoney(x.wallet.balance)} تومان**`); });
  nav.render(); toast('ظرفیت ' + (type === 'group' ? 'گروه' : 'کانال') + ' به ' + fa(p.next) + ' رسید ✓');
}

/* ---------- پنجرهٔ پروفایل، لقب، دسترسی‌ها ---------- */
function openProfilePopup(userId, chatId) {
  const u = userById(userId); if (!u) return;
  const c = chatId ? chatById(chatId) : null;
  const role = c ? userRole(c, userId) : '';
  const body = `<div class="pp-hero">${userAvatar(u, 'lg', `style="${shameGlow(u)}"`)}<div><div style="font-size:18px;font-weight:800">${nameHTML(u, c)}</div>${role ? `<div class="muted-text" style="font-size:13px">${role === 'owner' ? 'مالک ' + (c.type === 'group' ? 'گروه' : 'کانال') : 'مدیر'}${isOnline(u) ? ' · آنلاین' : ''}</div>` : isOnline(u) ? '<div class="muted-text" style="font-size:13px">آنلاین</div>' : ''}</div></div>
    ${visibleUser(u, CUR, 'bio') && u.bio ? `<p class="pp-bio">${esc(u.bio)}</p>` : ''}
    ${visibleUser(u, CUR, 'id') && !u.isAI && !isOfficial(u) ? `<button class="id-chip ltr" data-act="copy-id" data-id="${u.id}" style="margin-top:8px">${icon('hash', 'sm')} ID ${esc(u.id)} ${icon('copy', 'sm')}</button>` : ''}
    <div class="pp-actions">
      ${!u.isAI && userId !== CUR ? `<button class="btn sm" data-act="msg-user" data-id="${u.id}">${icon('msg', 'sm')} پیام</button>` : ''}
      ${c && c.type === 'group' && canPost(c, CUR) ? `<button class="btn ghost sm" data-act="mention-user" data-id="${u.id}">@ منشن</button>` : ''}
      <button class="btn ghost sm" data-act="open-user-page" data-id="${u.id}">${icon('info', 'sm')} اطلاعات</button>
      ${c && canManage(c, CUR) && userId !== CUR && !u.isAI ? `<button class="btn ghost sm" data-act="set-title" data-id="${u.id}" data-chat="${c.id}">${icon('pencil', 'sm')} لقب</button>` : ''}
      ${c && canManage(c, CUR) && userId !== CUR && !u.isAI ? `<button class="btn ghost sm" data-act="member-menu" data-id="${u.id}" data-chat="${c.id}">${icon('shield', 'sm')} مدیریت</button>` : ''}
    </div>`;
  modal({ title: 'پروفایل', body, buttons: [{ label: 'بستن', onClick: () => { } }] });
}
function openTitleDialog(userId, chatId) {
  const c = chatById(chatId); if (!c || !hasPerm(c, CUR, 'titles')) { toast('شما دسترسی تعیین لقب را ندارید'); return; }
  const u = userById(userId), cur = chatTitle(c, userId) || { text: '', color: '#2d7ff9' };
  const md = modal({ title: 'تعیین لقب', body: `<div class="field" style="margin-top:8px"><label>لقب برای ${esc(u.name)}</label><input class="input" id="tt-text" maxlength="24" value="${esc(cur.text)}"></div><div class="field"><label>رنگ</label><div class="color-row">${TITLE_COLORS.map(cl => `<button type="button" class="color-dot ${cur.color === cl ? 'on' : ''}" data-c="${cl}" style="background:${cl}"></button>`).join('')}</div></div>`, buttons: [{ label: 'لغو', onClick: () => { } }, { label: 'حذف لقب', onClick: () => { mutate(db => { const ch = db.chats.find(x => x.id === chatId); delete ch.titles[userId]; }); refreshChat(chatId); nav.render(); } }, { label: 'ذخیره', cls: 'primary', onClick: w => { const text = $('#tt-text', w).value.trim(); if (!text) { toast('متن لقب را بنویسید'); return true; } const color = (w.querySelector('.color-dot.on') || {}).dataset ? w.querySelector('.color-dot.on').dataset.c : '#2d7ff9'; mutate(db => { const ch = db.chats.find(x => x.id === chatId); ch.titles[userId] = { text, color, by: CUR }; }); refreshChat(chatId); nav.render(); toast('لقب ثبت شد 🏷️'); } }] });
  $$('.color-dot', md.wrap).forEach(d => d.onclick = () => { $$('.color-dot', md.wrap).forEach(x => x.classList.remove('on')); d.classList.add('on'); });
}
function openPermsSheet(userId, chatId) {
  const c = chatById(chatId);
  if (!c || c.owner !== CUR || userId === AI_ID) { toast('فقط مالک می‌تواند دسترسی مدیران را تغییر دهد'); return; }
  const u = userById(userId);
  const md = modal({ title: `دسترسی‌های ${u.name}`, body: `<p class="muted-text" style="margin:0 0 6px">مدیر فقط کارهایی را می‌تواند انجام دهد که فعال باشند.</p>` + PERM_KEYS.map(([k, l]) => `<label class="row" style="cursor:pointer"><div class="r-main"><span class="r-title">${l}</span></div><span class="switch"><input type="checkbox" data-perm="${k}" ${hasPerm(c, userId, k) ? 'checked' : ''}><span class="track"></span><span class="thumb"></span></span></label>`).join(''), buttons: [{ label: 'انجام شد', cls: 'primary', onClick: () => { const perms = {}; $$('[data-perm]', md.wrap).forEach(i => perms[i.dataset.perm] = i.checked); mutate(db => { const ch = db.chats.find(x => x.id === chatId); ch.perms[userId] = perms; if (!ch.admins.includes(userId)) ch.admins.push(userId); }); nav.render(); toast('دسترسی‌ها ذخیره شد ✓'); } }] });
}
function memberManageMenu(u, c, x, y) {
  const isOwner = c.owner === CUR, targetRole = userRole(c, u.id);
  const items = [{ icon: 'info', label: 'مشاهده اطلاعات', onClick: () => openProfilePopup(u.id, c.id) }];
  if (u.id !== CUR && !u.isAI) {
    if (isOwner) items.push({ icon: 'shield', label: targetRole === 'admin' ? 'ویرایش دسترسی‌ها' : 'ارتقا به مدیر', onClick: () => openPermsSheet(u.id, c.id) });
    if (targetRole === 'admin' && isOwner && c.owner !== u.id && u.id !== AI_ID) items.push({ icon: 'shield', label: 'عزل از مدیریتی', onClick: () => { mutate(db => { const ch = db.chats.find(y => y.id === c.id); ch.admins = ch.admins.filter(a => a !== u.id); delete ch.perms[u.id]; }); nav.render(); toast('از مدیریتی عزل شد'); } });
    if (hasPerm(c, CUR, 'titles') && c.owner !== u.id) items.push({ icon: 'pencil', label: 'تعیین لقب', onClick: () => openTitleDialog(u.id, c.id) });
    if (hasPerm(c, CUR, 'mute') && c.owner !== u.id) {
      items.push('-', { icon: 'mute', label: isMuted(c, u.id) ? 'رفع سکوت' : 'سکوت (10 دقیقه)', onClick: () => { mutate(db => { const ch = db.chats.find(y => y.id === c.id); if (isMuted(ch, u.id)) delete ch.mutes[u.id]; else { ch.mutes[u.id] = Date.now() + 10 * MINUTE; notifyGroupAction(db, ch, u.id, 'mute', ch.mutes[u.id]); addService(db, c.id, `${u.name} به مدت 10 دقیقه سکوت شد 🤐`); } }); nav.render(); toast(isMuted(c, u.id) ? 'سکوت برداشته شد' : 'کاربر سکوت شد 🤐'); } });
      items.push({ icon: 'mute', label: 'سکوت زمانی…', onClick: () => openMuteDialog(u, c) });
    }
    if (hasPerm(c, CUR, 'ban') && c.owner !== u.id) items.push('-', { icon: 'ban', label: 'اخراج و بن', danger: true, onClick: async () => { if (!await confirmDialog('اخراج و بن', `${u.name} از گروه اخراج می‌شود و دیگر نمی‌تواند بیاید.`, 'اخراج', true)) return; mutate(db => { const ch = db.chats.find(y => y.id === c.id); ch.members = ch.members.filter(m => m !== u.id); ch.admins = ch.admins.filter(m => m !== u.id); if (!ch.bans.find(b => b.id === u.id)) ch.bans.push({ id: u.id, until: FOREVER }); notifyGroupAction(db, ch, u.id, 'ban', FOREVER); const me = db.users.find(x => x.id === CUR); addService(db, c.id, `${me.name} ${u.name} را از گروه اخراج کرد`); }); nav.render(); renderChatList(); } });
    if (hasPerm(c, CUR, 'removeMembers') && c.owner !== u.id) items.push({ icon: 'userminus', label: 'حذف از ' + (c.type === 'group' ? 'گروه' : 'کانال'), danger: true, onClick: async () => { if (!await confirmDialog('حذف عضو', `${u.name} حذف می‌شود.`, 'حذف', true)) return; mutate(db => { const ch = db.chats.find(y => y.id === c.id); ch.members = ch.members.filter(m => m !== u.id); ch.admins = ch.admins.filter(m => m !== u.id); if (c.type === 'group') { const me = db.users.find(x => x.id === CUR); addService(db, c.id, `${me.name} ${u.name} را حذف کرد`); } }); nav.render(); renderChatList(); toast('حذف شد'); } });
  }
  showMenu(items, x, y, `<div style="padding:6px 16px 8px;font-weight:700;font-size:14px">${esc(u.name)}</div>`);
}
function openMuteDialog(u, c) {
  const opts = [[5 * MINUTE, '5 دقیقه'], [15 * MINUTE, '15 دقیقه'], [HOUR, '1 ساعت'], [6 * HOUR, '6 ساعت'], [DAY, '1 روز'], [7 * DAY, '7 روز'], [FOREVER, 'دائمی']];
  const md = modal({ title: 'سکوت زمانی', body: opts.map((o, i) => `<button class="row" data-m="${i}"><span class="r-title">${o[1]}</span></button>`).join(''), buttons: [{ label: 'لغو', onClick: () => { } }] });
  $$('[data-m]', md.wrap).forEach(b => b.onclick = () => { const o = opts[+b.dataset.m]; mutate(db => { const ch = db.chats.find(y => y.id === c.id); ch.mutes[u.id] = Date.now() + o[0]; notifyGroupAction(db, ch, u.id, 'mute', ch.mutes[u.id]); addService(db, c.id, `${u.name} به مدت ${o[1]} سکوت شد 🤐`); }); md.close(); nav.render(); toast('کاربر سکوت شد 🤐'); });
}

/* ---------- نظرسنجی، عکس، نظرات کانال ---------- */
function openPollComposer() {
  const md = modal({ title: 'نظرسنجی جدید', body: `<div class="field"><label>سؤال</label><input class="input" id="pl-q" maxlength="200"></div><div id="pl-opts">${[1, 2, 3].map(i => `<div class="field" style="margin-bottom:8px"><input class="input pl-o" maxlength="80" placeholder="گزینه ${fa(i)}"></div>`).join('')}</div><button class="btn ghost sm" id="pl-add">${icon('plus', 'sm')} گزینهٔ بیشتر</button>`, buttons: [{ label: 'لغو', onClick: () => { } }, { label: 'ارسال', cls: 'primary', onClick: w => { const q = $('#pl-q', w).value.trim(); const os = $$('.pl-o', w).map(i => i.value.trim()).filter(Boolean); if (!q) { toast('سؤال را بنویسید'); return true; } if (os.length < 2) { toast('حداقل 2 گزینه لازم است'); return true; } doSend({ poll: { q, options: os.map(t => ({ text: t, votes: [] })) } }); } }] });
  $('#pl-add', md.wrap).onclick = () => { const n = $$('.pl-o', md.wrap).length; if (n >= 6) { toast('حداکثر 6 گزینه'); return; } const d = document.createElement('div'); d.className = 'field'; d.style.marginBottom = '8px'; d.innerHTML = `<input class="input pl-o" maxlength="80" placeholder="گزینه ${fa(n + 1)}">`; $('#pl-opts', md.wrap).appendChild(d); d.querySelector('input').focus(); };
}
function pollHTML(m) {
  const p = m.poll, total = p.options.reduce((a, o) => a + o.votes.length, 0);
  return `<div class="poll"><div class="poll-q">${esc(p.q)}</div>${p.options.map((o, i) => { const pc = total ? Math.round(o.votes.length / total * 100) : 0; const mine = o.votes.includes(CUR); return `<button class="poll-opt ${mine ? 'mine' : ''}" data-act="vote" data-id="${m.id}" data-i="${i}"><span class="po-bar" style="width:${pc}%"></span><span class="po-text">${esc(o.text)}</span><span class="po-pc">${fa(pc)}٪</span></button>`; }).join('')}<div class="poll-total">${fa(total)} رأی</div></div>`;
}
function openComments(postId) {
  const m = msgById(postId); if (!m) return;
  const c = chatById(m.chatId);
  const list = chatMsgs(c.id).filter(x => x.commentTo === postId);
  const md = modal({ title: 'نظرات', body: `<div class="pp-quote"><b>${esc(m.senderId === CUR ? 'شما' : senderName(m, c))}</b><span class="ellipsis">${esc(stripMd(m.text))}</span></div><div id="cm-list">${list.length ? list.map(x => { const u = userById(x.senderId); return `<div class="comment"><div class="c-head">${userAvatarVisible(u, CUR, 'xs')}<b>${esc(u ? u.name : '؟')}</b><span class="muted-text">${fmtTime(x.date)}</span></div><div class="c-text">${mdToHtml(x.text)}</div></div>`; }).join('') : '<div class="muted-text" style="padding:10px 0">هنوز نظری داده نشده</div>'}</div><div style="display:flex;gap:6px;margin-top:8px"><input class="input" id="cm-input" placeholder="نظر شما…" maxlength="1000"><button class="btn sm" id="cm-send">ارسال</button></div>`, buttons: [{ label: 'بستن', onClick: () => { } }] });
  const send = () => { const v = $('#cm-input', md.wrap).value.trim(); if (!v) return; if (c.type === 'channel' && !canPost(c, CUR) && !(c.comments && c.members.includes(CUR))) { toast('برای نظر دادن باید مشترک این کانال باشید'); return; } if (!c.members.includes(CUR)) { toast('برای نظر دادن باید مشترک شوید'); return; } sendMsg(c.id, CUR, v, { commentTo: postId }); md.close(); refreshChat(c.id); toast('نظر ثبت شد ✓'); };
  $('#cm-send', md.wrap).onclick = send;
  $('#cm-input', md.wrap).onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
}
function viewPhoto(src) { modal({ title: 'عکس', body: `<img src="${src}" style="width:100%;border-radius:12px;display:block">`, buttons: [{ label: 'بستن', onClick: () => { } }] }); }
function wrapSelection(before, after) {
  const ta = $('#composer-input'); if (!ta) return;
  const a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
  const mid = a === b ? '' : v.slice(a, b);
  ta.value = v.slice(0, a) + before + mid + after + v.slice(b);
  ta.focus(); ta.setSelectionRange(a + before.length, a + before.length + mid.length);
  ta.dispatchEvent(new Event('input'));
}
function attackMenu(c, x, y) {
  const member = c.members.includes(CUR);
  const items = [];
  if (member) items.push({ icon: 'swords', label: 'حمله', danger: true, onClick: () => openAttackPicker(c.id) });
  if (hasPerm(c, CUR, 'shield')) items.push({ icon: 'shield', label: (c.shieldUntil || 0) > Date.now() ? 'سپر (غیرفعال کردن)' : 'سپر', onClick: () => toggleShield(c.id) });
  items.push({ icon: 'book', label: 'کتبیهٔ حمله‌های گروه', onClick: () => nav.push({ page: 'attacklog', id: c.id }) });
  showMenu(items, x, y, `<div style="padding:6px 16px 8px;font-weight:700;font-size:14px">${esc(c.title)}</div>`);
}

