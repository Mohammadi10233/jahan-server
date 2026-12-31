"""جهان چهارم — تنظیمات سرور (همه‌چیز از متغیرهای محیطی خوانده می‌شود؛ هیچ رازی در کد نیست)."""
import os
import pathlib


def _list(v: str) -> list[str]:
    return [x.strip() for x in (v or '').replace(',', '\n').split('\n') if x.strip() and not x.strip().startswith('#')]


def env(name: str, default: str = '') -> str:
    return os.environ.get(name, default)


class Config:
    def __init__(self) -> None:
        self.db_mode = env('JC_DB', 'sqlite').strip().lower()           # sqlite | d1
        self.sqlite_path = env('JC_SQLITE_PATH', str(pathlib.Path(__file__).resolve().parent.parent / 'data' / 'jahan.db'))
        # D1 (Cloudflare) — فقط وقتی JC_DB=d1 لازم است
        self.cf_account_id = env('CF_ACCOUNT_ID')
        self.cf_d1_database_id = env('CF_D1_DATABASE_ID')
        self.cf_api_token = env('CF_API_TOKEN')
        self.cf_api_base = os.environ.get('CF_API_BASE', 'https://api.cloudflare.com/client/v4').rstrip('/')  # فقط برای تست/پروکسی
        # هوش مصنوعی — کلیدها فقط این‌جا (هرگز داخل مخزن یا کد برنامه)
        self.ai_keys = _list(env('AI_KEYS'))
        self.ai_base_url = env('AI_BASE_URL', 'https://apihub.agnes-ai.com/v1').rstrip('/')
        self.ai_model = env('AI_MODEL', 'agnes-3.0-flash')
        self.ai_fallback_model = env('AI_FALLBACK_MODEL', 'agnes-2.5-flash')
        self.ai_timeout = float(env('AI_TIMEOUT', '40'))
        # CORS — فقط دامنه‌های خودتان
        self.origins = _list(env('CORS_ORIGINS', '')) or []
        self.admin_id = env('ADMIN_ID', '25802580')
        self.test_fast = env('JC_TEST_FAST', '') == '1'                   # فقط برای تست محلی: کوتاه‌کردن زمان حمله
        self.log_level = env('LOG_LEVEL', 'INFO')
        self.max_body = int(env('MAX_BODY_BYTES', str(3 * 1024 * 1024)))

    @property
    def ai_enabled(self) -> bool:
        return bool(self.ai_keys)


CFG = Config()
