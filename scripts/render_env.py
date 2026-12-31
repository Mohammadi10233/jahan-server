#!/usr/bin/env python3
"""تنظیم متغیرهای محیطی سرویس Render از روی متغیرهای محیطی همین فرایند (در GitHub Actions از Secrets خوانده می‌شوند).
استفاده: RENDER_API_KEY=... RENDER_SERVICE_ID=... python3 scripts/render_env.py
هیچ مقداری چاپ نمی‌شود؛ فقط نام متغیرها و نتیجه."""
import json
import os
import sys
import urllib.request

NAMES = ['JC_DB', 'CF_ACCOUNT_ID', 'CF_D1_DATABASE_ID', 'CF_API_TOKEN', 'AI_KEYS', 'AI_BASE_URL', 'AI_MODEL', 'AI_FALLBACK_MODEL', 'AI_TIMEOUT', 'CORS_ORIGINS', 'ADMIN_ID', 'LOG_LEVEL']
DEFAULTS = {'JC_DB': 'd1', 'AI_BASE_URL': 'https://apihub.agnes-ai.com/v1', 'AI_MODEL': 'agnes-3.0-flash', 'AI_FALLBACK_MODEL': 'agnes-2.5-flash', 'AI_TIMEOUT': '40', 'ADMIN_ID': '25802580', 'LOG_LEVEL': 'INFO'}


def main() -> int:
    key, sid = os.environ.get('RENDER_API_KEY'), os.environ.get('RENDER_SERVICE_ID')
    if not key or not sid:
        print('RENDER_API_KEY یا RENDER_SERVICE_ID تنظیم نشده است'); return 2
    body = []
    for n in NAMES:
        v = os.environ.get(n) or DEFAULTS.get(n)
        if v:
            body.append({'key': n, 'value': v})
    req = urllib.request.Request(f'https://api.render.com/v1/services/{sid}/env-vars', data=json.dumps(body).encode(), method='PUT',
                                 headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json', 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            d = json.loads(r.read())
    except urllib.error.HTTPError as e:
        print('Render خطا داد:', e.code, e.read()[:200].decode('utf8', 'replace')); return 1
    names = sorted(x['envVar']['key'] for x in d)
    print('متغیرهای تنظیم‌شده روی Render:', ', '.join(names))
    return 0


if __name__ == '__main__':
    sys.exit(main())
