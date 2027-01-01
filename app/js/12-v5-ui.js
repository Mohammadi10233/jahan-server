'use strict';
/* ================= نسخهٔ ۴.۱ — تم‌های کامل، فونت‌های فارسی، پریمیوم =================
   پنج تم کامل که رنگ‌هایشان از پالت‌های پیام‌رسان سروش‌پلاس (فایل‌های asptheme) الگوبرداری شده
   و سه فونت فارسی متن‌باز (وزیرمتن، ساحل، استعداد) که به‌صورت جداگانه از سایت بارگیری می‌شوند.
   پریمیوم: خرید با کیف پول (سمت سرور اعتبارسنجی می‌شود)؛ در حالت آفلاین همین منطق روی دادهٔ محلی اعمال می‌شود. */

const FULL_THEMES = [
  { key: 'sday', name: 'روز', dark: false, solid: true, bar: '#ffffff', in: '#f0f0f0', out: '#2d7ed5', wall: '#f7f8fa' },
  { key: 'sarctic', name: 'آرکتیک', dark: false, solid: true, bar: '#ffffff', in: '#ffffff', out: '#3490eb', wall: '#d8e4f3' },
  { key: 'sblue', name: 'حباب آبی', dark: false, solid: false, bar: '#ffffff', in: '#ffffff', out: '#e6f2fc', wall: '#5390d1' },
  { key: 'sdarkblue', name: 'سرمه‌ای', dark: true, solid: true, bar: '#131315', in: '#303136', out: '#4f94f3', wall: '#131315' },
  { key: 'snight', name: 'شب', dark: true, solid: true, bar: '#232326', in: '#1f2123', out: '#366caf', wall: '#0f0f10' },
];
/* [کلید، نام، نام خانوادهٔ فونت] */
const APP_FONTS = [['', 'پیش‌فرض گوشی', ''], ['vazirmatn', 'وزیرمتن', 'Vazirmatn'], ['sahel', 'ساحل', 'Sahel'], ['estedad', 'استعداد', 'Estedad']];
function fullThemeOf(key) { return FULL_THEMES.find(t => t.key === key) || null; }

/* ---------- فونت‌ها: بارگیری تنبل فقط وقتی انتخاب شوند (یا صفحهٔ ظاهر باز شود) ---------- */
function fontBase() { return /^https?:$/.test(location.protocol) ? location.origin + '/fonts/' : ''; }
function ensureFont(key) {
  if (!key || !fontBase() || document.getElementById('font-' + key)) return;
  const f = APP_FONTS.find(x => x[0] === key); if (!f) return;
  const st = document.createElement('style'); st.id = 'font-' + key;
  st.textContent = `@font-face{font-family:"${f[2]}";src:url("${fontBase()}${key}-regular.woff2") format("woff2");font-weight:400;font-style:normal;font-display:swap}`
    + `@font-face{font-family:"${f[2]}";src:url("${fontBase()}${key}-semibold.woff2") format("woff2");font-weight:600 900;font-style:normal;font-display:swap}`;
  document.head.appendChild(st);
}
function ensureAllFonts() { if (fontBase()) APP_FONTS.forEach(f => ensureFont(f[0])); }

/* ---------- اعمال ظاهر: تم کامل یا حالت روشن/تیره + پالت + فونت ---------- */
applyAppearance = function () {
  const me = userById(CUR);
  const s = me ? (getSettings(me) || defaultSettings()) : defaultSettings();
  const html = document.documentElement;
  const tf = fullThemeOf(s.theme);
  const dark = tf ? tf.dark : (s.theme === 'dark' || (s.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches));
  html.dataset.theme = dark ? 'dark' : 'light';
  if (tf) html.dataset.themeFull = tf.key; else delete html.dataset.themeFull;
  if (tf && tf.solid) html.dataset.bubbleSolid = '1'; else delete html.dataset.bubbleSolid;
  html.dataset.fontsize = s.fontSize;
  html.dataset.anim = (s.anim && !s.powerSave) ? 'on' : 'off';
  html.dataset.palette = s.palette || 'ocean';
  const font = APP_FONTS.some(f => f[0] === s.font) ? s.font : '';
  html.dataset.font = font;
  if (font) ensureFont(font);
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = tf ? (tf.dark ? tf.bar : '#ffffff') : (dark ? '#1f2a36' : '#ffffff');
  try { if (window.JCAndroid && JCAndroid.setStatusBar) JCAndroid.setStatusBar(dark); } catch (e) { }
};

/* ---------- صفحهٔ ظاهر: پیش‌نمایش فونت‌ها را هم بارگیری کن ---------- */
const __pageSettings = pageSettings;
pageSettings = function (sub) {
  if (sub === 'appearance') setTimeout(ensureAllFonts, 30);
  return __pageSettings(sub);
};

/* ---------- پنل مدیریت: وضعیت هوش مصنوعی Agnes (بدون نمایش کلیدها) ---------- */
async function loadAiStatus() {
  const el = document.getElementById('ai-status'); if (!el) return;
  if (!V4.online()) { el.textContent = 'در حالت آفلاین، دستیار به اینترنت وصل نیست.'; return; }
  try {
    const d = await adminApi('/api/admin/ai-status');
    el.innerHTML = `ارائه‌دهنده: <b>Agnes</b> · مدل: <b class="ltr">${esc(d.model || '—')}</b>${d.fallback ? ` (جایگزین: <span class="ltr">${esc(d.fallback)}</span>)` : ''} · کلیدهای فعال: <b>${fa(d.keys)}</b>${d.dead ? ` (${fa(d.dead)} غیرفعال)` : ''} · پاسخ‌های موفق: <b>${fa(d.calls)}</b>${d.fails ? ` · ناموفق: ${fa(d.fails)}` : ''}`
      + (d.keys ? ' <span class="status-pill ok">متصل</span>' : ' <span class="status-pill warn">کلیدی روی سرور تنظیم نشده</span>');
  } catch (e) { el.textContent = 'وضعیت در دسترس نیست: ' + (e.message || ''); }
}

const __pageAdmin = pageAdmin;
pageAdmin = function (tab) { const out = __pageAdmin.apply(this, arguments); if ((tab || adminTab) === 'ai') setTimeout(loadAiStatus, 0); return out; };
