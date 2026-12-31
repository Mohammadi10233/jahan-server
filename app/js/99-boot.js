'use strict';
/* ================= شروع برنامه ================= */
(async function boot() {
  const overlay = document.createElement('div'); overlay.id = 'overlay'; document.body.appendChild(overlay);
  const toasts = document.createElement('div'); toasts.id = 'toasts'; toasts.className = 'toasts'; document.body.appendChild(toasts);
  const ns = document.createElement('div'); ns.id = 'notif-stack'; ns.className = 'notif-stack'; document.body.appendChild(ns);
  if (!window.isSecureContext && location.protocol !== 'file:') { document.body.innerHTML = '<div style="padding:40px;text-align:center;font-family:sans-serif">جهان چهارم برای ذخیره‌سازی امن به مرورگر مدرن نیاز دارد. لطفاً از طریق http یا https باز کنید.</div>'; return; }
  bindGlobal();
  if (window.JC_SYNC && window.JC_SERVER) {
    await ensureDB();
    applyAppearance();
    await syncBoot();
    const mq1 = window.matchMedia('(prefers-color-scheme: dark)');
    mq1.addEventListener && mq1.addEventListener('change', () => { if (CUR && getSettings(userById(CUR)).theme === 'auto') applyAppearance(); });
    return;
  }
  await ensureDB();
  dropExpiredSessions();
  applyAppearance();
  requestPermissions();
  let cur = sessionStorage.getItem(CUR_KEY) || localStorage.getItem(LAST_KEY);
  if (cur && !sessionIds().includes(cur)) { cur = null; sessionStorage.removeItem(CUR_KEY); localStorage.removeItem(LAST_KEY); }
  if (cur && userById(cur) && isBanned(userById(cur))) { cur = null; sessionStorage.removeItem(CUR_KEY); localStorage.removeItem(LAST_KEY); }
  if (cur) { CUR = cur; touchDevice(); await startApp(); } else renderAuth();
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener && mq.addEventListener('change', () => { if (getSettings(userById(CUR)).theme === 'auto') applyAppearance(); });
})();

