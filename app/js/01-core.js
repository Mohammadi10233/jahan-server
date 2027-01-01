'use strict';
/* ================= ابزارها ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FA = '۰۱۲۳۴۵۶۷۸۹';
const j = x => JSON.stringify(x);
const now = () => Date.now();
const fa = n => String(n); // همهٔ اعداد برنامه انگلیسی هستند
const enDigits = s => String(s).replace(/[۰-۹]/g, d => String(FA.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const pad2 = n => String(n).padStart(2, '0');
const faToEn = s => String(s).replace(/[۰-۹]/g, d => String(FA.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const DAY = 86400000;
function fmtTime(ts) { const d = new Date(ts); return fa(pad2(d.getHours()) + ':' + pad2(d.getMinutes())); }
function startOfDay(x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); }
function fmtDay(ts) {
  const d = new Date(ts), now = new Date();
  const diff = Math.round((startOfDay(now) - startOfDay(d)) / DAY);
  if (diff === 0) return 'امروز';
  if (diff === 1) return 'دیروز';
  try {
    const f = d.getFullYear() === now.getFullYear() ? { month: 'long', day: 'numeric' } : { year: 'numeric', month: 'long', day: 'numeric' };
    return enDigits(new Intl.DateTimeFormat('fa-IR', f).format(d));
  } catch (e) { return d.toLocaleDateString(); }
}
function fmtFull(ts) { try { return enDigits(new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(ts))) + '، ' + fmtTime(ts); } catch (e) { return fmtDay(ts) + ' ' + fmtTime(ts); } }
function fmtSeen(ts) {
  if (!ts) return 'آخرین بازدید نامشخص';
  const diff = Date.now() - ts;
  if (diff < 60 * 1000) return 'آخرین بازدید همین حالا';
  if (diff < 60 * 60 * 1000) return 'آخرین بازدید ' + fa(Math.floor(diff / 60000)) + ' دقیقه پیش';
  const d = new Date(ts), now = new Date();
  if (startOfDay(d) === startOfDay(now)) return 'آخرین بازدید امروز ساعت ' + fmtTime(ts);
  if (startOfDay(now) - startOfDay(d) === DAY) return 'آخرین بازدید دیروز ساعت ' + fmtTime(ts);
  return 'آخرین بازدید ' + fmtDay(ts);
}
const uid = p => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
function sha256(str) {
  if (!crypto.subtle) { // محیط بدون رمزنگاری داخلی
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return Promise.resolve('x' + (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16));
  }
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(b => Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join(''));
}
function linkify(text) {
  const t = esc(text);
  return t.replace(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/g, m => `<a href="${m.startsWith('www.') ? 'https://' + m : m}" target="_blank" rel="noopener">${m}</a>`);
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function download(name, content, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ================= آیکون‌ها ================= */
const PATHS = {
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  back: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  dcheck: '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
  mute: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
  pin: '<line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  reply: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  edit: '<path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  fwd: '<polyline points="15 14 20 9 15 4"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
  smartphone: '<rect x="6" y="2" width="12" height="20" rx="3"/><line x1="10" y1="18" x2="14" y2="18"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
  chev: '<polyline points="15 18 9 12 15 6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  mega: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  more: '<circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="19" r="1.6"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  checkc: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  belloff: '<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  hash: '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  dash: '<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="14" y="16" width="3" height="3"/>',
  db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
  ban: '<circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>',
  userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
  userminus: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="23" y1="11" x2="17" y2="11"/>',
  crown: '<path d="M2 20h20l-2-9-5 4-3-8-3 8-5-4-2 9z"/>',
  key: '<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
  vol: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>',
  vibrate: '<rect x="8" y="2" width="8" height="20" rx="1"/><line x1="2" y1="8" x2="2" y2="16"/><line x1="5" y1="6" x2="5" y2="18"/><line x1="22" y1="8" x2="22" y2="16"/><line x1="19" y1="6" x2="19" y2="18"/>',
  type: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  battery: '<rect x="1" y="6" width="18" height="12" rx="2" ry="2"/><line x1="23" y1="13" x2="23" y2="11"/><line x1="5" y1="13" x2="9" y2="13"/>',
  ghost: '<path d="M9 10h.01"/><path d="M15 10h.01"/><path d="M12 2a8 8 0 0 0-8 8v12l3-3 2.5 2.5L12 19l2.5 2.5L17 19l3 3V10a8 8 0 0 0-8-8z"/>',
  swords: '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" y1="14" x2="9" y2="18"/><line x1="7" y1="17" x2="4" y2="20"/><line x1="3" y1="19" x2="5" y2="21"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  poll: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  stop: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  eyeoff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  imageoff: '<line x1="1" y1="1" x2="23" y2="23"/><path d="M21 21H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3m3-3h6l2 3h4a2 2 0 0 1 2 2v9.34"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n] || ''}</svg>`;

/* ================= ذخیره‌سازی ================= */
const DB_KEY = 'jc_db_v1', LAST_KEY = 'jc_last_user', CUR_KEY = 'jc_current_user';
const ADMIN_ID = '25802580', OFFICIAL_ID = '400000', UN_CHANNEL = 'c_un_channel', UN_GROUP = 'c_un_group';
// فقط هش رمز و جملهٔ امنیتی مدیر در کد هست؛ متن آن‌ها در هیچ جایی ذخیره نمی‌شود
const ADMIN_PASS_HASH = '4e41bca0588b255df5d1e3bcd2abe4e10933fbaec9f604bb6365f21107b422d8';
const ADMIN_PHRASE_HASH = '3c21f8bf6487cc3483f7665ca6f59917f0a2e7c078d31eb8eb33f0b24367f227';
const APP_VERSION = '4.1.0';
let DB = null;
let CUR = null;          // شناسه کاربر فعال در این تب
let knownMsgIds = new Set();

function readDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return d && (d.v === 1 || d.v === 2 || d.v === 3) ? d : null;
  } catch (e) { console.error('readDB', e); return null; }
}
function writeDB() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(DB)); return true; }
  catch (e) { console.error('writeDB', e); setTimeout(() => toast('حافظهٔ دستگاه پر شده است؛ داده‌های جدید ذخیره نشد. عکس‌ها را کمتر ارسال کنید یا از نسخهٔ پشتیبان استفاده کنید.', 5000), 0); return false; }
}
function mutateImpl(fn) {
  const latest = readDB();
  if (latest) DB = latest;
  const r = fn(DB);
  if (r !== false) writeDB();
  return r;
}
function defaultSettings() {
  return { theme: 'light', bg: 'dots', fontSize: 'medium', anim: true, notifPrivate: true, notifGroup: true, notifChannel: true, notifOfficial: true, notifPreview: true, sound: true, vibrate: false, readReceipts: true, lastSeen: true, powerSave: false, palette: 'ocean', bgImage: null, font: '' };
}
function getSettings(u) { return Object.assign(defaultSettings(), (u && u.settings) || {}); }
const isAdminUser = u => !!u && u.id === ADMIN_ID;
const isOfficial = u => !!u && u.id === OFFICIAL_ID;
const userById = id => { const u = DB.users.find(x => x.id === id) || null; if (!u || u.isAI || u.privacy) return u; if (typeof V4 !== 'undefined' && V4.online() && u.id !== CUR) return u; return shapeUser(u); };
const chatById = id => DB.chats.find(c => c.id === id) || null;
const msgById = id => DB.messages.find(m => m.id === id) || null;
function chatState(chatId, userId, create) {
  DB.uc[userId] = DB.uc[userId] || {};
  if (create && !DB.uc[userId][chatId]) DB.uc[userId][chatId] = {};
  return DB.uc[userId][chatId] || {};
}
function uc(chatId, userId) { return (DB.uc[userId] && DB.uc[userId][chatId]) || {}; }
function chatMsgs(chatId) { return DB.messages.filter(m => m.chatId === chatId); }
function visibleMsgs(chatId, userId) {
  const c = uc(chatId, userId).clearedAt || 0;
  return chatMsgs(chatId).filter(m => m.date > c);
}
function isMember(chat, userId) { return !!chat && chat.members.includes(userId); }
function canPost(chat, userId) {
  if (!chat || !chat.members.includes(userId)) return false;
  if (chat.type === 'channel') return chat.owner === userId || chat.admins.includes(userId) || isAdminUser(userById(userId));
  if (chat.mutes && chat.mutes[userId] > Date.now() && chat.owner !== userId && !isAdminUser(userById(userId))) return false;
  if (chat.locked && chat.owner !== userId && !chat.admins.includes(userId) && !isAdminUser(userById(userId))) return false;
  return true;
}
function canDeleteMsg(chat, userId, m) {
  if (m.senderId === userId) return true;
  if (chat.type === 'private') return false;
  return hasPerm(chat, userId, 'deleteMsgs');
}
function canEditMsg(chat, userId, m) {
  if (m.svc || m.fwd || m.poll) return false;
  if (m.senderId === userId) return true;
  if (chat.type === 'private') return false;
  return hasPerm(chat, userId, 'editMsgs');
}
function unreadCount(chatId, userId) {
  const st = uc(chatId, userId), since = st.readAt || 0, c = st.clearedAt || 0;
  return chatMsgs(chatId).filter(m => m.date > since && m.date > c && m.senderId !== userId && !m.svc).length;
}
function isOnline(u) { return !!u && !!u.online && Date.now() - (u.lastSeen || 0) < 90000; }

/* ---------- خواندن/بازدید ---------- */
function markRead(chatId, userId) {
  return mutate(db => {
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
      if (chat.type === 'channel') {
        if (!m.views) m.views = [];
        if (!m.views.includes(userId)) { m.views.push(userId); changed = true; }
      } else {
        if (!m.readBy) m.readBy = [];
        if (!m.readBy.includes(userId)) { m.readBy.push(userId); changed = true; }
      }
    }
    return changed;
  });
}

/* ---------- پیام ---------- */
function addMsg(db, chatId, senderId, text, extra = {}) {
  const m = Object.assign({ id: 'm' + (++db.seq), chatId, senderId, text, date: Date.now() }, extra);
  db.messages.push(m);
  return m;
}
function sendMsg(chatId, senderId, text, extra = {}) {
  return mutate(db => addMsg(db, chatId, senderId, text, extra));
}
function addService(db, chatId, text) { return addMsg(db, chatId, 'system', text, { svc: true }); }
function senderName(m, chat) {
  if (m.senderId === 'system') return '';
  const u = userById(m.senderId);
  return u ? u.name : 'کاربر حذف‌شده';
}
function ensurePrivateChat(a, b) {
  return mutate(db => {
    let c = db.chats.find(x => x.type === 'private' && x.members.length === 2 && x.members.includes(a) && x.members.includes(b));
    if (!c) {
      c = { id: window.JC_SYNC ? 'tc' + Math.random().toString(36).slice(2, 12) : 'c' + (++db.seq), type: 'private', title: '', members: [a, b], admins: [], owner: null, created: Date.now() };
      db.chats.push(c);
    }
    return c.id;
  });
}
function privateWith(u) { return DB.chats.find(c => c.type === 'private' && c.members.length === 2 && c.members.includes(CUR) && c.members.includes(u)) || null; }
function isSystemChat(c) { return c && (c.id === UN_CHANNEL || c.id === UN_GROUP); }

/* ---------- آواتار ---------- */
const AV_COLORS = ['#e53935', '#8e24aa', '#3949ab', '#1e88e5', '#00897b', '#43a047', '#fb8c00', '#6d4c41', '#546e7a', '#d81b60', '#7cb342', '#039be5'];
function avatarHTML(ent, size = '', attrs = '') {
  // ent: {name, avatar(dataURL), emoji} — attrs: ویژگی‌های اضافی مثل data-act
  const cls = ('avatar ' + size).trim();
  if (ent && ent.avatar) return `<div class="${cls}" ${attrs}><img src="${ent.avatar}" alt=""></div>`;
  const label = ent && ent.emoji ? `<span class="emoji">${ent.emoji}</span>` : esc(((ent && ent.name) || '؟').trim().charAt(0) || '؟');
  const hash = Array.from((ent && ent.name) || '').reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const extraStyle = (attrs.match(/style="([^"]*)"/) || [])[1] || '';
  const other = attrs.replace(/style="[^"]*"/, '').trim();
  return `<div class="${cls}" ${other} style="background:${AV_COLORS[hash % AV_COLORS.length]};${extraStyle}">${label}</div>`;
}
function userAvatar(u, size = '', attrs = '') { return u ? avatarHTML({ name: u.name, avatar: u.avatar, emoji: u.emoji }, size, attrs) : avatarHTML({ name: '؟' }, size, attrs); }
function chatAvatar(c, size = '', attrs = '') {
  if (c.type === 'private') { const o = c.members.find(m => m !== CUR) || c.members[0]; return userAvatar(userById(o), size, attrs); }
  return avatarHTML({ name: c.title, avatar: c.avatar, emoji: c.emoji }, size, attrs);
}
function chatDisplayTitle(c) {
  if (c.type !== 'private') return c.title;
  const o = c.members.find(m => m !== CUR) || c.members[0];
  const u = userById(o);
  return u ? u.name : 'کاربر حذف‌شده';
}
function pickImage(maxSize = 256) {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const s = Math.min(1, maxSize / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * s); canvas.height = Math.round(img.height * s);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          try { resolve(canvas.toDataURL('image/jpeg', 0.86)); } catch (e) { resolve(null); }
        };
        img.onerror = () => resolve(null);
        img.src = reader.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

/* ================= داده‌های اولیه ================= */
const DEFAULT_WELCOME = 'به جهان چهارم خوش آمدی، {name}! 🌍\nشناسه عددی تو: {id}\n\n• برای ساخت گروه یا کانال، منوی ☰ را باز کن.\n• با نگه‌داشتن انگشت روی هر پیام (یا کلیک راست) می‌توانی پاسخ بدهی، ویرایش کنی، حذف کنی یا گزارش بدهی.\n• سوالی داری؟ همین‌جا کلمهٔ «راهنما» را بنویس.';
function seedDB(adminHash, officialHash) {
  const now = Date.now();
  const admin = { id: ADMIN_ID, num: ADMIN_ID, name: 'مدیر جهان چهارم', bio: 'مدیریت برنامهٔ جهان چهارم', avatar: null, emoji: '🛡️', pass: adminHash, created: now - 30 * DAY, banned: false, online: false, lastSeen: 0, settings: {} };
  const official = { id: OFFICIAL_ID, num: '', isOfficial: true, name: 'جهان چهارم', bio: 'حساب رسمی جهان چهارم — راهنما و اعلان‌های برنامه', avatar: null, emoji: '🌍', pass: officialHash, created: now - 30 * DAY, banned: false, online: true, lastSeen: now, settings: {} };
  const channel = { id: UN_CHANNEL, type: 'channel', title: 'سازمان ملل', emoji: '🏛️', avatar: null, about: 'کانال رسمی سازمان ملل؛ اخبار، اطلاعیه‌ها و قوانین جهان چهارم از اینجا اعلام می‌شود.', members: [ADMIN_ID], owner: ADMIN_ID, admins: [], created: now - 29 * DAY };
  const group = { id: UN_GROUP, type: 'group', title: 'سازمان ملل', emoji: '🌐', avatar: null, about: 'گروه رسمی سازمان ملل؛ محل گفت‌وگوی آزاد اعضای جهان چهارم. قوانین کانال سازمان ملل اینجا نیز برقرار است.', members: [ADMIN_ID], owner: ADMIN_ID, admins: [], created: now - 29 * DAY };
  const db = { v: 1, seq: 100, users: [admin, official], chats: [channel, group], messages: [], reports: [], uc: {}, site: { welcome: DEFAULT_WELCOME }, typing: {} };
  const posts = [
    ['به جهان چهارم خوش آمدید! 🌍\nاین کانال رسمی «سازمان ملل» است؛ اخبار، اطلاعیه‌ها و قوانین جهان چهارم از همین‌جا اعلام می‌شود.\n\nبرای گفت‌وگو با سایر اعضا به گروه «سازمان ملل» بروید. 👇', now - 3 * DAY],
    ['📜 قوانین جهان چهارم\n1. به دیگران احترام بگذارید؛ توهین و آزار ممنوع است.\n2. هرزنامه و تبلیغ غیرمرتبط نفرستید.\n3. برای گزارش پیامِ متخلف، انگشت را روی پیام نگه دارید (یا کلیک راست) و «گزارش» را بزنید؛ گزارش‌ها مستقیماً به مدیریت می‌رسد.\n4. نقض قوانین باعث مسدود شدن حساب می‌شود.', now - 2 * DAY],
    ['🗿 خبر مهم\nقابلیت «فتح گروه» به‌زودی در نسخهٔ بعدی اضافه می‌شود.\nجزئیات و قوانین آن از همین کانال اعلام خواهد شد؛ منتظر باشید!', now - 1 * DAY],
  ];
  posts.forEach(([t, d]) => { db.seq++; db.messages.push({ id: 'm' + db.seq, chatId: UN_CHANNEL, senderId: ADMIN_ID, text: t, date: d, views: [ADMIN_ID] }); });
  db.seq++; db.messages.push({ id: 'm' + db.seq, chatId: UN_GROUP, senderId: ADMIN_ID, text: 'به گروه «سازمان ملل» خوش آمدید 👋\nاین گروه جای گفت‌وگوی آزاد اعضای جهان چهارم است. قوانین کانال سازمان ملل اینجا هم برقرار است.', date: now - 2 * DAY, readBy: [ADMIN_ID] });
  return db;
}
function joinUN(db, userId, withService) {
  for (const id of [UN_CHANNEL, UN_GROUP]) {
    const c = db.chats.find(x => x.id === id);
    if (c && !c.members.includes(userId)) {
      c.members.push(userId);
      if (id === UN_GROUP && withService) {
        const u = db.users.find(x => x.id === userId);
        addService(db, UN_GROUP, `${u ? u.name : 'کاربر'} به گروه پیوست`);
      }
    }
  }
}
async function ensureDB() {
  if (DB) return DB;
  let db = readDB();
  if (!db) {
    db = seedDB(ADMIN_PASS_HASH, await sha256('pw:' + OFFICIAL_ID + ':' + uid('x')));
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }
  db.users.forEach(u => { if (!u.isAI) { u.banned = !!u.banned; u.online = false; } });
  db.chats.forEach(c => { c.members = c.members.filter(Boolean); });
  const before = db.v;
  migrate(db);
  let changed = before !== 3;
  if (db.site.adminPhrase) { db.site.adminPhraseHash = await sha256('phrase:' + String(db.site.adminPhrase).trim()); delete db.site.adminPhrase; changed = true; }
  if (changed || !localStorage.getItem(DB_KEY)) localStorage.setItem(DB_KEY, JSON.stringify(db));
  DB = db;
  return db;
}

/* ================= حساب رسمی (راهنما) ================= */
function officialAnswer(text) {
  const t = (text || '').toLowerCase();
  const has = (...ws) => ws.some(w => t.includes(w));
  if (has('فتح', 'conquer')) return '🗿 قابلیت «فتح گروه» در نسخهٔ بعدی جهان چهارم اضافه می‌شود.\nجزئیات و قوانین آن به‌زودی از سوی سازمان ملل در کانال رسمی اعلام می‌شود. منتظر باشید!';
  if (has('راهنما', 'کمک', 'help', '؟', '?', 'دستور')) return '📖 راهنمای جهان چهارم\n• پیام جدید: منوی ☰ ← «پیام جدید»\n• ساخت گروه یا کانال: منوی ☰ ← «گروه جدید» یا «کانال جدید»\n• پاسخ/ویرایش/حذف/گزارش: انگشت را روی پیام نگه دارید (کلیک راست در کامپیوتر)\n• ارسال پیام به گفتگوی دیگر: نگه‌داشتن روی پیام ← «ارسال به...»\n• تنظیمات: منوی ☰ ← «تنظیمات»\n\nدربارهٔ چه چیزی می‌خواهی بیشتر بدانی؟ گروه، کانال، تنظیمات یا گزارش؟';
  if (has('گروه')) return '👥 برای ساخت گروه: منوی ☰ ← «گروه جدید»؛ نام گروه را بنویس، عکس بگذار (اختیاری) و اعضا را اضافه کن.\nدر گروه‌ها همهٔ اعضا می‌توانند پیام بدهند؛ سازندهٔ گروه مالک است و می‌تواند عضو اضافه یا حذف کند و گروه را پاک کند.';
  if (has('کانال')) return '📣 برای ساخت کانال: منوی ☰ ← «کانال جدید».\nدر کانال فقط مالک و مدیران می‌توانند پست بگذارند و بقیه فقط مطالعه می‌کنند. تعداد بازدید هر پست نمایش داده می‌شود.';
  if (has('تنظیمات', 'تم', 'تیره', 'روشن')) return '⚙️ از منوی ☰ ← «تنظیمات» می‌توانی تم روشن/تیره، پس‌زمینهٔ گفتگو، اندازهٔ متن، اعلان‌ها، حریم خصوصی و پروفایلت را تغییر بدهی.';
  if (has('گزارش', 'مدیر', 'مسدود', 'شکایت')) return '🛡️ برای گزارش یک پیام، انگشت را روی آن نگه دارید (کلیک راست در کامپیوتر) و «گزارش» را بزنید. گزارش‌ها مستقیماً به مدیریت جهان چهارم می‌رسند و در سریع‌ترین زمان بررسی می‌شوند.';
  if (has('سلام', 'درود', 'hi', 'hello', 'hey')) return 'سلام! 👋 چطور می‌توانم کمکت کنم؟ برای دیدن امکانات، کلمهٔ «راهنما» را بنویس.';
  if (has('شناسه', 'ای دی', 'آیدی', 'id')) return '🆔 شناسهٔ عددی هر کاربر در صفحهٔ پروفایلش دیده می‌شود. شناسهٔ خودت را از منوی ☰ بالای نامت می‌بینی. برای پیام دادن به کسی، شناسهٔ عددی‌اش را در «پیام جدید» جست‌وجو کن.';
  if (has('ممنون', 'مرسی', 'تشکر', 'thanks')) return 'خواهش می‌کنم! 😌 اگر باز سوالی داشتی همین‌جا بنویس.';
  if (has('خداحافظ', 'بای', 'bye')) return 'به امید دیدار! 👋';
  return 'پیامت رسید 🙂 من راهنمای جهان چهارم هستم. کلمهٔ «راهنما» را بنویس تا امکانات برنامه را برایت بگویم.';
}
let replyTimer = null;
function scheduleOfficialReply(chatId, userText) {
  const other = chatById(chatId);
  if (!other || other.type !== 'private' || !other.members.includes(OFFICIAL_ID)) return;
  const userId = CUR;
  mutate(db => { db.typing[chatId] = { userId: OFFICIAL_ID, until: Date.now() + 1400 }; });
  renderOpenChat();
  clearTimeout(replyTimer);
  replyTimer = setTimeout(() => {
    mutate(db => {
      delete db.typing[chatId];
      if (db.users.find(u => u.id === userId && !u.banned)) addMsg(db, chatId, OFFICIAL_ID, officialAnswer(userText));
    });
    afterIncoming([chatId]);
  }, 1400);
}

/* ================= صددا/اعلان ================= */
let audioCtx = null;
function playSound() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(880, audioCtx.currentTime);
    o.frequency.exponentialRampToValueAtTime(1320, audioCtx.currentTime + 0.08);
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, audioCtx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + 0.26);
  } catch (e) { /* بدون صدا */ }
}
function notifAllowedFor(chat) {
  const s = getSettings(userById(CUR));
  if (uc(chat.id, CUR).muted) return false;
  if (chat.type === 'private') return isOfficial(userById(chat.members.find(m => m !== CUR))) ? s.notifOfficial : s.notifPrivate;
  return chat.type === 'channel' ? s.notifChannel : s.notifGroup;
}
function previewText(m, chat) {
  const s = getSettings(userById(CUR));
  if (!s.notifPreview) return 'پیام جدید';
  let t = m.svc ? m.text : (chat.type !== 'private' && !m.svc ? senderName(m, chat) + ': ' : '') + (m.text || '');
  return t.replace(/\s+/g, ' ').trim();
}
function afterIncoming(chatIds) {
  // پیام‌های جدید رسیده؛ اگر گفتگو باز نیست، اعلان داخل برنامه نمایش بده
  const open = nav.top();
  const s = getSettings(userById(CUR));
  chatIds.forEach(id => {
    if (open && open.page === 'chat' && open.id === id && (window.innerWidth >= 900 || $('#app').dataset.view === 'main')) return;
    const chat = chatById(id);
    if (!chat || !chat.members.includes(CUR) || !notifAllowedFor(chat)) return;
    const msgs = visibleMsgs(id, CUR).filter(m => m.senderId !== CUR && !knownMsgIds.has(m.id));
    if (!msgs.length) return;
    const last = msgs[msgs.length - 1];
    knownMsgIds.add(last.id);
    showNotif(chat, last);
    if (s.sound) playSound();
    if (s.vibrate && navigator.vibrate) navigator.vibrate(120);
  });
  knownMsgIds = new Set(DB.messages.map(m => m.id));
  renderChatList();
  renderDrawerAccounts();
  if (open && open.page === 'chat') renderOpenChat();
}
function showNotif(chat, m) {
  const stack = $('#notif-stack');
  if (!stack) return;
  const title = chatDisplayTitle(chat);
  const el = document.createElement('div');
  el.className = 'notif';
  el.dataset.chat = chat.id;
  el.innerHTML = `${chatAvatar(chat)}<div class="n-main"><b>${esc(title)}</b><span>${esc(previewText(m, chat))}<span class="time">${m.svc ? '' : fmtTime(m.date)}</span></span></div><button class="ibtn n-close" aria-label="بستن">${icon('close', 'sm')}</button>`;
  stack.appendChild(el);
  const remove = () => { el.classList.add('hide'); setTimeout(() => el.remove(), 260); };
  el.querySelector('.n-close').onclick = e => { e.stopPropagation(); remove(); };
  el.onclick = () => { remove(); nav.push({ page: 'chat', id: chat.id }); };
  setTimeout(remove, 5000);
}

/* ================= UI عمومی ================= */
function toast(text, ms = 2200) {
  const wrap = $('#toasts');
  while (wrap.children.length >= 2) wrap.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = text;
  wrap.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms);
}
let outsideCloser = null;
function closeOverlay() { $('#overlay').innerHTML = ''; if (outsideCloser) { document.removeEventListener('pointerdown', outsideCloser, true); outsideCloser = null; } }
function modal({ title, body, buttons = [], onClose, noBackdropClose, stack }) {
  if (!stack) closeOverlay();
  const ov = $('#overlay');
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="backdrop"></div><div class="modal" role="dialog"><div class="modal-head">${esc(title)}</div><div class="modal-body">${body}</div>${buttons.length ? '<div class="modal-foot"></div>' : ''}</div>`;
  ov.appendChild(wrap);
  const foot = wrap.querySelector('.modal-foot');
  const close = () => { wrap.remove(); if (onClose) onClose(); };
  buttons.forEach(b => {
    const btn = document.createElement('button');
    btn.className = 'btn ' + (b.cls || 'ghost');
    btn.textContent = b.label;
    btn.onclick = async () => { const keep = await b.onClick && b.onClick(wrap); if (!keep) close(); };
    foot.appendChild(btn);
  });
  wrap.querySelector('.backdrop').onclick = noBackdropClose ? null : close;
  if (typeof observeEmblems === 'function') observeEmblems(wrap);
  return { wrap, close };
}
function confirmDialog(title, text, okLabel = 'تأیید', danger = false) {
  return new Promise(res => {
    modal({
      title, body: `<p>${esc(text)}</p>`, noBackdropClose: true,
      buttons: [{ label: 'لغو', onClick: () => res(false) }, { label: okLabel, cls: danger ? 'danger' : 'primary', onClick: () => { res(true); } }],
      onClose: () => res(false),
    });
  });
}
function promptDialog(title, text, { value = '', placeholder = '', okLabel = 'تأیید', multiline = false, danger = false, maxLength = 2000 } = {}) {
  return new Promise(res => {
    let done = false;
    const finish = v => { if (!done) { done = true; res(v); } };
    const m = modal({
      title, body: `<p>${esc(text)}</p>${multiline ? `<textarea class="input" rows="4" maxlength="${maxLength}"></textarea>` : `<input class="input" maxlength="${maxLength}">`}`, noBackdropClose: true,
      buttons: [{ label: 'لغو', onClick: () => finish(null) }, { label: okLabel, cls: danger ? 'danger' : 'primary', onClick: w => { const v = w.querySelector('.input').value.trim(); if (!v) { w.querySelector('.input').focus(); return true; } finish(v); } }],
      onClose: () => finish(null),
    });
    const inp = m.wrap.querySelector('.input');
    inp.value = value; inp.placeholder = placeholder;
    inp.onkeydown = e => { if (e.key === 'Enter' && !multiline && !e.isComposing) { e.preventDefault(); const v = inp.value.trim(); if (v) { finish(v); m.close(); } } };
    setTimeout(() => inp.focus(), 50);
  });
}
function showMenu(items, x, y, header) {
  closeOverlay();
  const ov = $('#overlay');
  const menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.innerHTML = (header || '') + items.map((it, i) => it === '-' ? '<div class="ctx-sep"></div>' : `<button class="ctx-item ${it.danger ? 'danger' : ''}" data-i="${i}">${icon(it.icon)}<span>${esc(it.label)}</span></button>`).join('');
  ov.appendChild(menu);
  items.forEach((it, i) => { if (it === '-') return; menu.querySelector(`[data-i="${i}"]`).onclick = e => { e.stopPropagation(); closeOverlay(); it.onClick && it.onClick(); }; });
  const r = menu.getBoundingClientRect();
  let left = x, top = y;
  if (left + r.width > window.innerWidth - 8) left = window.innerWidth - r.width - 8;
  if (left < 8) left = 8;
  if (top + r.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - r.height - 8);
  menu.style.left = left + 'px'; menu.style.top = top + 'px';
  const close = ev => { if (!menu.contains(ev.target)) closeOverlay(); };
  outsideCloser = close;
  setTimeout(() => { if (outsideCloser === close) document.addEventListener('pointerdown', close, true); }, 0);
}
function applyAppearance() {
  const s = getSettings(userById(CUR)) || defaultSettings();
  const html = document.documentElement;
  const dark = s.theme === 'dark' || (s.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  html.dataset.theme = dark ? 'dark' : 'light';
  html.dataset.fontsize = s.fontSize;
  html.dataset.anim = (s.anim && !s.powerSave) ? 'on' : 'off';
  html.dataset.palette = s.palette || 'ocean';
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#1f2a36' : '#ffffff';
  try { if (window.JCAndroid && JCAndroid.setStatusBar) JCAndroid.setStatusBar(dark); } catch (e) { }
}
function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(() => toast('کپی شد ✓')).catch(() => fallbackCopy(t));
  return Promise.resolve(fallbackCopy(t));
}
function fallbackCopy(t) {
  const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); toast('کپی شد ✓'); } catch (e) { toast('کپی نشد'); }
  ta.remove();
}

