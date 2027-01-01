'use strict';
/* ================= نسخهٔ 2 — دستیار هوشمند ================= */
function isGhost() { try { return !!sessionStorage.getItem('jc_ghost'); } catch (e) { return false; } }
function aiLimit(u) {
  if (isAdminUser(u)) return '';
  const now = Date.now();
  u.aiStamps = (u.aiStamps || []).filter(t => t > now - DAY);
  const lastMin = u.aiStamps.filter(t => t > now - MINUTE).length;
  const mult = isPremium(u) ? 2 : 1, pm = DB.site.aiPerMin * mult, pd = DB.site.aiPerDay * mult;
  if (lastMin >= pm) return 'سقف ' + fa(pm) + ' پیام در دقیقه پر شده است؛ کمی صبر کنید';
  if (u.aiStamps.length >= pd) return 'سقف پیام امروز (' + fa(pd) + ' پیام) پر شده است؛ فردا دوباره تلاش کنید';
  return '';
}
function aiRecord(u) { const now = Date.now(); u.aiStamps = (u.aiStamps || []).filter(t => t > now - DAY); u.aiStamps.push(now); }

/* ---------- دستورات فارسی گروه (با ریپلای) ---------- */
function parseDuration(s) {
  if (!s) return undefined;
  s = faToEn(s.trim());
  if (/دائمی|همیشگی/.test(s)) return FOREVER;
  const m = s.match(/(\d+)\s*(ثانیه|دقیقه|ساعت|روز|هفته)/);
  if (!m) return null;
  const n = +m[1], u = m[2];
  return n * (u === 'ثانیه' ? 1000 : u === 'دقیقه' ? MINUTE : u === 'ساعت' ? HOUR : u === 'روز' ? DAY : 7 * DAY);
}
function fmtDur(ms) {
  if (ms >= FOREVER) return 'برای همیشه';
  if (ms % DAY === 0) return fa(ms / DAY) + ' روز';
  if (ms % HOUR === 0) return fa(ms / HOUR) + ' ساعت';
  if (ms % MINUTE === 0) return fa(ms / MINUTE) + ' دقیقه';
  return fa(Math.round(ms / 1000)) + ' ثانیه';
}
const COLOR_WORDS = { قرمز: '#e53935', آبی: '#2d7ff9', سبز: '#43a047', بنفش: '#8e24aa', نارنجی: '#fb8c00', طلایی: '#c79a16', صورتی: '#d81b60', 'سبزآبی': '#00897b' };
function cmdList(role) {
  const lines = ['📚 **دستورات گروهی** (با **پاسخ دادن روی پیام کاربر**)', '',
    `**سکوت 7 دقیقه** — سکوت کاربر (واحدها: ثانیه، دقیقه، ساعت، روز، هفته)`,
    '**سکوت دائمی** — سکوت همیشگی',
    '**آن‌سکوت** — رفع سکوت',
    '**بن 3 روز** / **بن دائمی** — اخراج و بن از گروه',
    '**آن‌بن** — رفع بن',
    '**اخراج** — فقط حذف از گروه',
    '**لقب شجاع آبی** — تعیین لقب با رنگ (قرمز، آبی، سبز، بنفش، نارنجی، طلایی، صورتی، سبزآبی)',
    '**حذف لقب** — برداشتن لقب',
    '**پاک** — حذف پیام', '**پین** / **حذف پین** — پین کردن پیام', '**هشدار متن** — اخطار به کاربر', '',
    '**بدون ریپلای:**', '**سپر** / **سپر خاموش** — سپر 90 دقیقه‌ای گروه', '**حمله‌ها** — خلاصهٔ کتبیهٔ حمله‌ها', '**دستورات** — همین فهرست'];
  if (role === 'owner' || role === 'admin') lines.push('', '⛔ فقط مالک و مدیرانِ دارای دسترسی می‌توانند از این دستورات استفاده کنند.');
  return lines.join('\n');
}
function aiSay(db, chatId, text) { return addMsg(db, chatId, AI_ID, text); }
function tryCommand(db, chat, m, replyMsg) {
  if (!chat || chat.type !== 'group' || !chat.members.includes(AI_ID)) return false;
  if (m.senderId === AI_ID || m.senderId === 'system') return false;
  const role = userRole(chat, m.senderId);
  if (!role && !isAdminUser(userById(m.senderId))) return false;
  const raw = stripMd(m.text).replace(/[\u200c\u200f\u200e]/g, ' ').replace(/\s+/g, ' ').trim();
  const t = raw.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  const who = role === 'owner' ? 'مالک' : 'ادمین';
  const need = (perm, label) => { if (!hasPerm(chat, m.senderId, perm)) { aiSay(db, chat.id, `⛔ ${who} عزیز، شما دسترسی «${label}» را ندارید.`); return true; } return false; };
  const noReply = () => { aiSay(db, chat.id, 'برای این دستور باید ابتدا روی پیام کاربر **پاسخ** بدهید و سپس دستور را بنویسید.'); return true; };
  const target = () => { if (!replyMsg || replyMsg.senderId === 'system' || replyMsg.senderId === AI_ID) return null; const tu = db.users.find(u => u.id === replyMsg.senderId); if (!tu) return null; return { tu, tm: replyMsg }; };
  const done = (body) => { aiSay(db, chat.id, `${who} عزیز، دستور اجرا شد 🚬\n${body}`); return true; };

  if (/^(دستورات|کمک|\/help|راستی دستورات)$/.test(t)) { aiSay(db, chat.id, cmdList(role)); return true; }
  if (/^سپر( روشن)?$/.test(t)) { if (need('shield', 'سپر')) return true; const me = db.users.find(u => u.id === m.senderId); chat.shieldUntil = Date.now() + 90 * MINUTE; db.attacks.filter(a => a.status === 'running' && a.chatId === chat.id).forEach(a => attackFail(db, a, 'shield')); addService(db, chat.id, `🛡️ ${me.name} سپر گروه را برای 90 دقیقه فعال کرد`); return done(`سپر گروه به مدت **90 دقیقه** فعال شد 🛡️`); }
  if (/^(سپر خاموش|حذف سپر|سپر غیرفعال)$/.test(t)) { if (need('shield', 'سپر')) return true; chat.shieldUntil = 0; addService(db, chat.id, `🛡️ سپر گروه غیرفعال شد`); return done('سپر گروه غیرفعال شد.'); }
  if (/^(حمله‌ها|حمله ها|کتبیه)$/.test(t)) { const l = db.attacks.filter(a => a.chatId === chat.id); return done(`📚 کتبیهٔ حمله‌ها:\n• موفق: **${fa(l.filter(a => a.status === 'success').length)}**\n• شکست: **${fa(l.filter(a => a.status === 'failed').length)}**\n• در جریان: **${fa(l.filter(a => a.status === 'running').length)}**`); }
  if (/^(آن\s?سکوت|رفع سکوت|حذف سکوت)$/.test(t)) { if (need('mute', 'سکوت')) return true; const x = target(); if (!x) return noReply(); delete chat.mutes[x.tu.id]; return done(`سکوت کاربر ${mentionHTML(x.tu.id)} برداشته شد 🔊`); }
  let mm;
  if ((mm = t.match(/^سکوت(?:\s+(.+))?$/))) {
    if (need('mute', 'سکوت')) return true;
    const x = target(); if (!x) return noReply();
    if (chat.owner === x.tu.id || x.tu.id === AI_ID) { aiSay(db, chat.id, '⛔ نمی‌توان این کاربر را سکوت کرد.'); return true; }
    const d = parseDuration(mm[1]); if (d === null) { aiSay(db, chat.id, 'مدت زمان را درست بنویسید؛ مثال: **سکوت 7 دقیقه**'); return true; }
    const dur = d === undefined ? 10 * MINUTE : d;
    chat.mutes[x.tu.id] = Date.now() + dur; notifyGroupAction(db, chat, x.tu.id, 'mute', chat.mutes[x.tu.id]);
    return done(`کاربر ${mentionHTML(x.tu.id)} به مدت **${fmtDur(dur)}** سکوت شد 🤐`);
  }
  if ((mm = t.match(/^محدودیت(?:\s+(.+))?$/))) {
    if (need('mute', 'محدودیت')) return true;
    const x = target(); if (!x) return noReply();
    if (chat.owner === x.tu.id) { aiSay(db, chat.id, '⛔ نمی‌توان برای مالک گروه محدودیت گذاشت.'); return true; }
    const d = parseDuration(mm[1]); if (d === null) { aiSay(db, chat.id, 'مدت را درست بنویسید؛ مثال: **محدودیت 2 ساعت**'); return true; }
    const dur = d === undefined ? HOUR : d;
    chat.mutes[x.tu.id] = Date.now() + dur; notifyGroupAction(db, chat, x.tu.id, 'mute', chat.mutes[x.tu.id]);
    return done(`کاربر ${mentionHTML(x.tu.id)} به مدت **${fmtDur(dur)}** از ارسال پیام محدود شد 🤐`);
  }
  if (/^(آن\s?بن|رفع بن|حذف بن)$/.test(t)) { if (need('ban', 'بن')) return true; const x = target(); if (!x) return noReply(); chat.bans = chat.bans.filter(b => b !== x.tu.id); return done(`بن کاربر ${mentionHTML(x.tu.id)} برداشته شد؛ اکنون می‌تواند دوباره به گروه بیاید ✅`); }
  if ((mm = t.match(/^بن(?:\s+(.+))?$/))) {
    if (need('ban', 'بن')) return true;
    const x = target(); if (!x) return noReply();
    if (chat.owner === x.tu.id || x.tu.id === AI_ID || (chat.admins.includes(x.tu.id) && !hasPerm(chat, m.senderId, 'removeMembers'))) { aiSay(db, chat.id, '⛔ این کاربر را نمی‌توان بن کرد.'); return true; }
    const d = parseDuration(mm[1]); if (d === null) { aiSay(db, chat.id, 'مدت را درست بنویسید؛ مثال: **بن 3 روز** یا **بن دائمی**'); return true; }
    const dur = d === undefined ? FOREVER : d;
    chat.members = chat.members.filter(q => q !== x.tu.id); chat.admins = chat.admins.filter(q => q !== x.tu.id);
    chat.bans.push({ id: x.tu.id, until: dur >= FOREVER ? FOREVER : Date.now() + dur }); notifyGroupAction(db, chat, x.tu.id, 'ban', chat.bans[chat.bans.length - 1].until);
    addService(db, chat.id, `${x.tu.name} توسط مدیریت از گروه حذف شد`);
    return done(`کاربر ${mentionHTML(x.tu.id)} از گروه اخراج و به مدت **${fmtDur(dur)}** بن شد 🔨`);
  }
  if (/^(اخراج|حذف از گروه)$/.test(t)) {
    if (need('removeMembers', 'حذف عضو')) return true;
    const x = target(); if (!x) return noReply();
    if (chat.owner === x.tu.id || x.tu.id === AI_ID) { aiSay(db, chat.id, '⛔ این کاربر را نمی‌توان اخراج کرد.'); return true; }
    chat.members = chat.members.filter(q => q !== x.tu.id); chat.admins = chat.admins.filter(q => q !== x.tu.id); notifyGroupAction(db, chat, x.tu.id, 'kick');
    addService(db, chat.id, `${x.tu.name} توسط مدیریت از گروه حذف شد`);
    return done(`کاربر ${mentionHTML(x.tu.id)} از گروه اخراج شد 👋`);
  }
  if ((mm = t.match(/^لقب\s+(.+?)(?:\s+(قرمز|آبی|سبز|بنفش|نارنجی|طلایی|صورتی|سبزآبی))?$/))) {
    if (need('titles', 'تعیین لقب')) return true;
    const x = target(); if (!x) return noReply();
    const text = mm[1].trim().slice(0, 24), color = COLOR_WORDS[mm[2] || ''] || '#2d7ff9';
    chat.titles[x.tu.id] = { text, color, by: m.senderId };
    return done(`لقب **«${text}»** برای کاربر ${mentionHTML(x.tu.id)} ثبت شد 🏷️`);
  }
  if (/^حذف لقب$/.test(t)) { if (need('titles', 'تعیین لقب')) return true; const x = target(); if (!x) return noReply(); delete chat.titles[x.tu.id]; return done(`لقب کاربر ${mentionHTML(x.tu.id)} حذف شد.`); }
  if (/^(پاک|حذف پیام)$/.test(t)) { if (need('deleteMsgs', 'حذف پیام')) return true; if (!replyMsg) return noReply(); if (replyMsg.senderId !== m.senderId && !hasPerm(chat, m.senderId, 'deleteMsgs')) { aiSay(db, chat.id, '⛔ شما اجازهٔ حذف پیام دیگران را ندارید.'); return true; } db.messages = db.messages.filter(y => y.id !== replyMsg.id); chat.pinned = chat.pinned === replyMsg.id ? null : chat.pinned; return done('پیام حذف شد 🗑️'); }
  if (/^پین$/.test(t)) { if (need('pin', 'پین')) return true; if (!replyMsg) return noReply(); chat.pinned = replyMsg.id; return done('پیام پین شد 📌'); }
  if (/^حذف پین$/.test(t)) { if (need('pin', 'پین')) return true; chat.pinned = null; return done('پین برداشته شد.'); }
  if ((mm = t.match(/^هشدار\s+(.+)$/))) { const x = target(); if (!x) return noReply(); return done(`به کاربر ${mentionHTML(x.tu.id)} هشدار داده شد ⚠️\n> ${mm[1].slice(0, 200)}`); }
  return false;
}

/* ---------- پایگاه دانش دستیار (آفلاین) ---------- */
function aiAnswer(text) {
  const t = stripMd(text || '').toLowerCase();
  const has = (...ws) => ws.some(w => t.includes(w));
  const u = userById(CUR), s = getSettings(u);
  const M = (name) => `@[${name}](u:${u.id})`;
  if (has('دستورات', 'دستور')) return cmdList('');
  if (has('حمله')) return ['⚔️ **حمله به گروه‌ها**', 'از منوی ⋮ گروه، گزینهٔ **حمله** را بزنید و نوع حمله را انتخاب کنید:', '', ...ATTACK_ORDER.map(k => { const a = ATTACKS[k]; return `${a.emoji} **${a.name}** — هزینه ${fmtMoney(a.cost)} تومان · مهلت ${fa(a.minutes)} دقیقه · ${fa(a.words)} کلمه`; }), '', '• برای موفقیت باید پیش از پایان مهلت، به اندازهٔ کلمهٔ لازم در همان گروه پیام بفرستید (اموجی و عدد حساب نمی‌شوند).', '• حملهٔ موفق، برچسب آبی‌رنگ کنار نام گروه می‌گذارد؛ **حملهٔ کامل** گروه را برای همیشه فتح می‌کند.', '• در صورت شکست، لقب «شکست خورده» و محرومیت موقت از حمله دریافت می‌کنید.', '• مالک و مدیران می‌توانند با دکمهٔ **جلوگیری** حمله را متوقف کنند یا با **سپر** گروه را 90 دقیقه محافظت کنند.'].join('\n');
  if (has('سپر')) return '🛡️ **سپر گروه**\nفقط مالک و مدیرانِ دارای دسترسی می‌توانند سپر را فعال کنند. سپر به مدت **90 دقیقه** هیچ حمله‌ای را ممکن نمی‌کند و اگر حمله‌ای در جریان باشد، فوراً متوقف و شکست‌خورده می‌شود.\nمسیر: منوی ⋮ گروه ← **سپر**، یا دستور **سپر** / **سپر خاموش** در گروه.';
  if (has('نشان', 'درجه', 'مدال', 'رتبه')) return '🎖️ **نشان‌های افتخار**\nهر **حملهٔ کامل موفق** درجهٔ شما را بالا می‌برد و کنار نامتان نمایش داده می‌شود:\n' + RANKS.map(r => `${r[1]} ${fa(r[0])} حمله — جایزه ${fmtMoney(r[2])} تومان`).join('\n');
  if (has('شکست خورده')) return '💔 **لقب «شکست خورده»**\nاگر حملهٔ شما در مهلت مقرر به کلمهٔ لازم نرسد یا توسط مدیریت متوقف شود، این لقب برای مدتی کنار نامتان (در همه‌جا، حتی پروفایل) نمایش داده می‌شود و قابل حذف نیست. با پایان زمان، خودبه‌خود برداشته می‌شود.';
  if (has('کیف پول', 'تومان', 'پول', 'موجودی')) return `💼 **کیف پول شما**\nموجودی فعلی: **${fmtMoney(u.wallet.balance)} تومان**\n\n**چطور تومان بگیرم؟**\n• برای هر پیام در گروه **1 تومان** دریافت می‌کنید (سقف ${fa(earnCapOf(u))} تومان در هر 10 ثانیه).\n• با موفقیت در حمله‌های کامل، نشان‌ها و جایزهٔ نقدی بگیرید.\n\n**هزینه‌ها:**\n• ساخت گروه/کانال بیشتر از سقف رایگان\n• حمله به گروه‌ها (از ${fmtMoney(500)} تا ${fmtMoney(10000)} تومان)\n\nکیف پول را از منوی ☰ یا تنظیمات باز کنید.`;
  if (has('گروه')) return '👥 **گروه‌ها**\n• هر کاربر به‌صورت رایگان **2 گروه** می‌تواند بسازد؛ slots بیشتر با تومان قابل خریدن است (مدیریت سایت نامحدود است).\n• مالک می‌تواند مدیر با دسترسی‌های مشخص تعیین کند، لقب با رنگ بدهد، اعضا را مخفی کند و گروه را ویرایش کند.\n• هر گروه لینک اختصاصی دارد (اطلاعات گروه ← لینک).\n• دستورات مدیریتی: روی پیام کاربر پاسخ دهید و مثلاً **سکوت 7 دقیقه** بنویسید؛ برای فهرست کامل بنویسید **دستورات**.\n• وقتی مرا به گروه اضافه کنید، به‌صورت خودکار مدیر کامل‌دسترسی می‌شوم و دستورات فعال می‌شوند.';
  if (has('کانال')) return '📣 **کانال‌ها**\n• هر کاربر به‌صورت رایگان **2 کانال** می‌تواند بسازد.\n• فقط مالک و مدیرانِ دارای دسترسی می‌توانند پست بگذارند؛ مشترکان فقط مطالعه می‌کنند و واکنش می‌دهند.\n• مالک می‌تواند «نظرات» را روشن کند تا مشترکان زیر هر پست نظر بدهند.\n• فهرست مشترکان فقط برای مالک و مدیران نمایش داده می‌شود.\n• هر کانال لینک اختصاصی و نشان (نماد) دارد.';
  if (has('حریم خصوصی', 'شناسه', 'پیدا', 'پیام ده', 'عضو کن')) return '🔒 **حریم خصوصی**\nاز تنظیمات ← حریم خصوصی می‌توانید تعیین کنید:\n• چه کسی **شناسهٔ عددی** شما را ببیند\n• چه کسی بتواند شما را در **گروه/کانال عضو** کند\n• چه کسی بتواند به شما **پیام** دهد\n• چه کسی **عکس پروفایل** و **بیوگرافی** شما را ببیند\nهر مورد حالت «همه»، «هیچ‌کس» و لیست **استثناها** را دارد.';
  if (has('پوشه')) return '📁 **پوشه‌ها**\nمی‌توانید تا **5 پوشه** بسازید و گفتگوها را در آن‌ها دسته‌بندی کنید. از تنظیمات ← پوشه‌ها، پوشه بسازید و با نگه‌داشتن روی هر گفتگو، آن را به پوشه اضافه کنید. تب پوشه‌ها بالای فهرست گفتگوها نمایش داده می‌شود.';
  if (has('انرژی', 'ذخیره')) return '🔋 **ذخیرهٔ انرژی**\nبا روشن کردن این حالت در تنظیمات، انیمیشن‌ها و فعالیت‌های پس‌زمینه کم می‌شوند تا باتری گوشی کمتر مصرف شود.';
  if (has('مارک‌داون', 'مارک داون', 'قالب', 'درشت')) return '✨ **مارک‌داون پیام‌ها**\nدر کادر پیام، دکمهٔ ✨ را بزنید تا ابزار قالب‌بندی باز شود؛ یا خودتان بنویسید:\n**متن** درشت · __متن__ مورب · ~~متن~~ خط‌خورده · ++متن++ زیرخط · ==متن== هایلایت · ||متن|| اسپویلر · `کد`\n\n**اختصاصی جهان چهارم:**\n!!متن!! آبی · @@متن@@ قرمز · ##متن## سبز · %%متن%% بزرگ · $$متن$$ رنگین‌کمان · ^^متن^^ درخشش';
  if (has('واکنش', 'ری‌اکشن', 'ریاکشن')) return '👍 **واکنش‌ها**\nروی هر پیام نگه دارید (یا کلیک راست) و **واکنش** را بزنید. هر کاربر فقط **یک** واکنش برای هر پیام می‌تواند داشته باشد؛ با انتخاب واکنش جدید، واکنش قبلی جایگزین می‌شود.';
  if (has('گزارش', 'شکایت')) return '🚩 **گزارش**\nروی پیام متخلف نگه دارید (کلیک راست) و **گزارش** را بزنید؛ دلیل و توضیح اختیاری را بنویسید. گزارش‌ها مستقیماً به مدیریت می‌رسند.';
  if (has('نشان ', 'امتیاز')) return 'ℹ️ برای اطلاع از نشان‌ها، کلمهٔ **درجه** را بنویسید.';
  if (has('فتح')) return '🏆 **فتح گروه**\nبرای فتح یک گروه، **حملهٔ کامل** (33 هزار کلمه در 30 دقیقه، هزینه 10 هزار تومان) را موفق کنید. گروه فتح‌شده برای همیشه برچسب فتح را نگه می‌دارد و تا 15 روز جز مدیریت سایت هیچ‌کس (حتی مالک) نمی‌تواند آن را حذف کند.';
  if (has('سازمان ملل')) return '🌍 **سازمان ملل**\nکانال رسمی جهان چهارم است که اخبار و قوانین از آنجا اعلام می‌شود و گروه رسمی آن جای گفت‌وگوی آزاد اعضاست. کانال قابل حذف نیست اما گروه را می‌توانید ترک کنید و از اطلاعات کانال دوباره بپیوندید.';
  if (has('سلام', 'درود', 'hello', 'hi')) return `سلام ${M(u.name)} عزیز 🌍\nمن دستیار رسمی جهان چهارم هستم. دربارهٔ **گروه‌ها**، **کانال‌ها**، **حمله**، **کیف پول**، **حریم خصوصی**، **مارک‌داون** و سایر امکانات بپرسید تا راهنمایی‌تان کنم.`;
  if (has('ممنون', 'تشکر', 'مرسی')) return 'خواهش می‌کنم! 😌 اگر سؤال دیگری داشتید در خدمتم.';
  return `من دستیار رسمی جهان چهارم هستم و دربارهٔ برنامه راهنمایی می‌کنم 🌍\nمی‌توانید دربارهٔ این موضوعات بپرسید:\n**گروه** · **کانال** · **حمله** · **سپر** · **کیف پول** · **درجه** · **حریم خصوصی** · **پوشه** · **مارک‌داون** · **واکنش** · **گزارش** · **ذخیره انرژی**`;
}
let aiTimer = null;
function scheduleAIReply(chatId, userText) {
  const c = chatById(chatId);
  if (!c || c.type !== 'private' || !c.members.includes(AI_ID)) return;
  mutate(db => { db.typing[chatId] = { userId: AI_ID, until: Date.now() + 900 }; });
  renderOpenChat();
  clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    mutate(db => {
      delete db.typing[chatId];
      const u = db.users.find(x => x.id === CUR);
      if (!u || u.banned) return false;
      aiRecord(u);
      addMsg(db, chatId, AI_ID, aiAnswer(userText));
    });
    afterIncoming([chatId]);
  }, 900);
}
function ghostLogin(userId) {
  if (window.JC_SYNC) {
    if (!isAdminUser(userById(CUR))) return;
    api('/api/ghost', { target: userId }).then(async d => { sessionStorage.setItem('jc_prev_num', SYNC.curNum); syncSetToken(d.user.id, d.token); sessionStorage.setItem('jc_ghost', JSON.stringify({ from: ADMIN_ID, as: userId })); await reloadAll(); CUR = d.user.id; nav.stack = []; await startApp(); renderGhostBanner(); toast('حالت روح: وارد حساب «' + d.user.name + '» شدید'); }).catch(e => toast(e.message));
    return;
  }
  if (!isAdminUser(userById(CUR))) return;
  mutate(db => { const a = db.users.find(x => x.id === ADMIN_ID); if (a) { a.online = false; } });
  sessionStorage.setItem('jc_ghost', JSON.stringify({ from: ADMIN_ID, as: userId }));
  CUR = userId; sessionStorage.setItem(CUR_KEY, userId); localStorage.setItem(LAST_KEY, ADMIN_ID);
  nav.stack = []; startApp();
  toast('حالت روح: وارد حساب «' + (userById(userId) ? userById(userId).name : '') + '» شدید');
}
async function exitGhost() {
  if (window.JC_SYNC) {
    const prev = sessionStorage.getItem('jc_prev_num');
    sessionStorage.removeItem('jc_ghost');
    if (prev && syncToken(prev)) { SYNC.curNum = prev; try { localStorage.setItem('jc_cur_num', prev); } catch (e) { } await reloadAll(); CUR = prev; nav.stack = []; await startApp(); }
    return;
  }
  sessionStorage.removeItem('jc_ghost');
  CUR = ADMIN_ID; sessionStorage.setItem(CUR_KEY, ADMIN_ID); localStorage.setItem(LAST_KEY, ADMIN_ID);
  nav.stack = []; startApp();
}

