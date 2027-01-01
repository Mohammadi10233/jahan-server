#!/usr/bin/env python3
"""جهان چهارم — ساخت نسخهٔ تک‌فایلی از ماژول‌ها.
usage: build.py [--server URL] [--debug] [--out DIR]
  index.html  → نسخهٔ آنلاین (متصل به سرور URL)
  local.html  → نسخهٔ محلی/آفلاین (همهٔ داده‌ها روی همان دستگاه)
"""
import argparse, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent
APP = ROOT / 'app'
def build(server=None, debug=False):
    css = '\n'.join(p.read_text(encoding='utf-8').rstrip('\n') for p in sorted((APP/'css').glob('*.css')))
    js_files = sorted((APP/'js').glob('*.js'))
    js = '\n'.join(p.read_text(encoding='utf-8').rstrip('\n') for p in js_files)
    html = (APP/'template.html').read_text(encoding='utf-8')
    cfg = ''
    if server:
        cfg = f'<script>window.JC_SYNC = true; window.JC_SERVER = {server!r}; window.JC_DEBUG = {"true" if debug else "false"};</script>'
    html = html.replace('<style>\n/*__CSS__*/\n</style>', '<style>\n' + css + '\n</style>')
    html = html.replace('<!--__CONFIG__-->\n', cfg + '\n')
    html = html.replace('<script>\n/*__JS__*/\n</script>', '<script>\n' + js + '\n</script>')
    html = re.sub(r'\n{3,}', '\n\n', html)
    return html
if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--server', default=None, help='آدرس سرور پایتون (مثلاً https://xxxx.onrender.com)')
    ap.add_argument('--debug', action='store_true')
    ap.add_argument('--out', default=str(ROOT/'dist'))
    a = ap.parse_args()
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    # فونت‌های فارسی متن‌باز (وزیرمتن، ساحل، استعداد) — جدا از index.html و بارگیری تنبل
    fsrc, fdst = APP/'fonts', out/'fonts'
    if fsrc.is_dir():
        fdst.mkdir(parents=True, exist_ok=True)
        for f in fsrc.glob('*.woff2'):
            (fdst/f.name).write_bytes(f.read_bytes())
    (out/'index.html').write_text(build(a.server, a.debug), encoding='utf-8')
    (out/'local.html').write_text(build(None, a.debug), encoding='utf-8')
    print('ساخته شد:', out/'index.html', out/'local.html')
