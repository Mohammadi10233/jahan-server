package ir.jahanchaharom.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentUris;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * جهان چهارم — پوستهٔ اندروید (WebView).
 * فقط یک نشانی را باز می‌کند و چند قابلیت گوشی (گالری، میکروفون، انتخاب فایل، دکمهٔ بازگشت) را در اختیار برنامه می‌گذارد.
 * هیچ کلید یا دادهٔ مخفیی در این‌جا نیست.
 */
public class MainActivity extends Activity {
    private static final String PRIMARY_URL = "https://fourthworld901.github.io/";
    private static final String FALLBACK_URL = "https://worldiiii.github.io/";
    private static final String PREFS = "jc";
    private static final String PREF_BASE = "base_url";

    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;
    private String base_url;
    private String tried_url = "";
    private boolean page_loaded = false;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
        base_url = p.getString(PREF_BASE, PRIMARY_URL);
        tried_url = "";
        page_loaded = false;

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(15, 23, 42));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(true);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setWebChromeClient(new Chrome());
        web.setWebViewClient(new Client());
        web.addJavascriptInterface(new Bridge(), "JCAndroid");
        setContentView(web);
        web.loadUrl(base_url);
    }

    /* ---------- رنگ نوار وضعیت ---------- */
    private void applyStatusBar(boolean dark) {
        try {
            Window w = getWindow();
            if (Build.VERSION.SDK_INT >= 21) {
                w.setStatusBarColor(dark ? Color.rgb(31, 42, 54) : Color.WHITE);
                w.setNavigationBarColor(dark ? Color.rgb(31, 42, 54) : Color.WHITE);
            }
            if (Build.VERSION.SDK_INT >= 23) {
                View v = w.getDecorView();
                int f = v.getSystemUiVisibility();
                if (dark) f &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                else f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                v.setSystemUiVisibility(f);
            }
        } catch (Exception ignored) { }
    }

    /* ---------- پل جاوااسکریپت ---------- */
    private final class Bridge {
        @android.webkit.JavascriptInterface
        public void setStatusBar(String dark) {
            final boolean d = "true".equals(dark) || "1".equals(dark);
            main.post(new Runnable() { @Override public void run() { applyStatusBar(d); } });
        }

        @android.webkit.JavascriptInterface
        public boolean hasPermission() {
            String perm = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_IMAGES : Manifest.permission.READ_EXTERNAL_STORAGE;
            return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
        }

        @android.webkit.JavascriptInterface
        public void requestPermissions() {
            main.post(new Runnable() { @Override public void run() {
                List<String> need = new ArrayList<>();
                if (Build.VERSION.SDK_INT >= 33) need.add(Manifest.permission.READ_MEDIA_IMAGES);
                else need.add(Manifest.permission.READ_EXTERNAL_STORAGE);
                try { MainActivity.this.requestPermissions(need.toArray(new String[0]), 10); } catch (Exception ignored) { }
            } });
        }

        @android.webkit.JavascriptInterface
        public String deviceName() {
            return Build.MANUFACTURER + " " + Build.MODEL;
        }

        @android.webkit.JavascriptInterface
        public void reload() {
            main.post(new Runnable() { @Override public void run() { page_loaded = false; web.loadUrl(base_url); } });
        }

        /** فهرست عکس‌های گالری (جدیدترین اول) — فقط شناسه‌ها؛ بندانگشتی‌ها جداگانه و تدریجی خواسته می‌شوند. */
        @android.webkit.JavascriptInterface
        public String listGallery() {
            String perm = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_IMAGES : Manifest.permission.READ_EXTERNAL_STORAGE;
            if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) return "[]";
            JSONArray arr = new JSONArray();
            Cursor c = null;
            try {
                Uri uri = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                String[] proj = {MediaStore.Images.Media._ID};
                c = getContentResolver().query(uri, proj, null, null, MediaStore.Images.Media.DATE_ADDED + " DESC");
                if (c != null) {
                    int col = c.getColumnIndex(MediaStore.Images.Media._ID);
                    int n = 0;
                    while (c.moveToNext() && n < 3000) {
                        arr.put(String.valueOf(c.getLong(col)));
                        n++;
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (c != null) c.close();
            }
            return arr.toString();
        }

        @android.webkit.JavascriptInterface
        public void loadThumb(final String id) {
            io.execute(() -> {
                String data = imageToDataUrl(id, 240, 72);
                final String payload = data == null ? "" : data;
                main.post(new Runnable() { @Override public void run() { eval("__jcThumb&&__jcThumb(" + quote(id) + "," + quote(payload) + ")"); } });
            });
        }

        @android.webkit.JavascriptInterface
        public void loadImage(final String id) {
            io.execute(() -> {
                String data = imageToDataUrl(id, 1600, 82);
                final String payload = data == null ? "" : data;
                main.post(new Runnable() { @Override public void run() { eval("__jcImage&&__jcImage(" + quote(id) + "," + quote(payload) + ")"); } });
            });
        }
    }

    private static String quote(String s) {
        return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n") + "\"";
    }

    private void eval(String js) {
        try { web.evaluateJavascript(js, null); } catch (Exception ignored) { }
    }

    /** خواندن یک عکس از MediaStore و کوچک‌کردن آن به data-url JPEG. */
    private String imageToDataUrl(String id, int maxSize, int quality) {
        try {
            long lid = Long.parseLong(id);
            Uri uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, lid);
            Bitmap bmp = null;
            if (Build.VERSION.SDK_INT >= 29) {
                try {
                    bmp = getContentResolver().loadThumbnail(uri, new android.util.Size(maxSize, maxSize), null);
                } catch (Exception e) { bmp = null; }
            }
            if (bmp == null) {
                bmp = MediaStore.Images.Thumbnails.getThumbnail(getContentResolver(), lid, MediaStore.Images.Thumbnails.MINI_KIND, null);
                if (bmp != null && maxSize > 512) bmp = null; // نسخهٔ بزرگ‌تر لازم است
            }
            if (bmp == null) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inJustDecodeBounds = true;
                try (InputStream in = getContentResolver().openInputStream(uri)) { BitmapFactory.decodeStream(in, null, o); }
                int sample = 1;
                while (o.outWidth / sample > maxSize * 2 || o.outHeight / sample > maxSize * 2) sample *= 2;
                BitmapFactory.Options o2 = new BitmapFactory.Options();
                o2.inSampleSize = sample;
                try (InputStream in = getContentResolver().openInputStream(uri)) { bmp = BitmapFactory.decodeStream(in, null, o2); }
                if (bmp != null && (bmp.getWidth() > maxSize || bmp.getHeight() > maxSize)) {
                    double sc = Math.min((double) maxSize / bmp.getWidth(), (double) maxSize / bmp.getHeight());
                    bmp = Bitmap.createScaledBitmap(bmp, Math.max(1, (int) (bmp.getWidth() * sc)), Math.max(1, (int) (bmp.getHeight() * sc)), true);
                }
            }
            if (bmp == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, quality, out);
            return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }

    /* ---------- کلاینت صفحه ---------- */
    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            String host = u.getHost() == null ? "" : u.getHost();
            boolean ours = host.endsWith("github.io") || host.endsWith("githubusercontent.com");
            if (!ours) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
            return false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            page_loaded = true;
            SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
            p.edit().putString(PREF_BASE, base_url).apply();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) fallbackOrError();
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame() && (response.getStatusCode() >= 500 || response.getStatusCode() == 404)) fallbackOrError();
        }
    }

    /** اگر دامنهٔ اصلی در دسترس نبود، یک بار دامنهٔ جایگزین امتحان می‌شود؛ اگر آن هم نبود صفحهٔ «اتصال نیست» با دکمهٔ تلاش دوباره. */
    private void fallbackOrError() {
        if (page_loaded) return;
        String other = PRIMARY_URL.equals(base_url) ? FALLBACK_URL : PRIMARY_URL;
        if (!tried_url.equals(other)) {
            tried_url = other;
            base_url = other;
            web.loadUrl(other);
            return;
        }
        String html = "<!doctype html><html dir='rtl' lang='fa'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{margin:0;background:#0f172a;color:#e2e8f0;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;padding:24px;box-sizing:border-box}"
                + "h1{font-size:22px;margin:0 0 10px}p{opacity:.75;margin:0 0 22px;line-height:1.8}button{background:#38bdf8;color:#0f172a;border:0;border-radius:12px;padding:12px 28px;font-size:16px;font-weight:700}</style></head>"
                + "<body><div><h1>اتصال برقرار نشد</h1><p>به نظر می‌رسد اینترنت گوشی وصل نیست یا سرور موقتاً در دسترس نیست.</p><button onclick='JCAndroid.reload()'>تلاش دوباره</button></div></body></html>";
        web.loadDataWithBaseURL(base_url, html, "text/html", "utf-8", base_url);
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (filePathCallback != null) { filePathCallback.onReceiveValue(null); }
            filePathCallback = callback;
            Intent content = new Intent(Intent.ACTION_GET_CONTENT);
            content.addCategory(Intent.CATEGORY_OPENABLE);
            content.setType(params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE ? "*/*" : (params.getAcceptTypes().length > 0 ? params.getAcceptTypes()[0] : "*/*"));
            content.putExtra(Intent.EXTRA_MIME_TYPES, params.getAcceptTypes());
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) content.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            Intent chooser = Intent.createChooser(content, "انتخاب فایل");
            try { startActivityForResult(chooser, 20); } catch (Exception e) { callback.onReceiveValue(null); filePathCallback = null; }
            return true;
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            if (request.getResources().length == 0) { request.deny(); return; }
            boolean audio = false;
            for (String r : request.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) audio = true;
            if (audio && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                main.post(new Runnable() { @Override public void run() { request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); } });
            } else if (audio) {
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 11);
                pending_request = request;
            } else {
                request.deny();
            }
        }
    }

    private PermissionRequest pending_request;

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (requestCode == 11 && pending_request != null) {
            if (ok) pending_request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else { pending_request.deny(); Toast.makeText(this, "برای ضبط صدا، دسترسی میکروفون را فعال کنید", Toast.LENGTH_SHORT).show(); }
            pending_request = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != 20 || filePathCallback == null) return;
        Uri[] out = null;
        if (resultCode == RESULT_OK) {
            if (data != null && data.getData() != null) out = new Uri[]{data.getData()};
            else if (data != null && data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                out = new Uri[n];
                for (int i = 0; i < n; i++) out[i] = data.getClipData().getItemAt(i).getUri();
            }
        }
        filePathCallback.onReceiveValue(out);
        filePathCallback = null;
    }

    /* ---------- دکمهٔ بازگشت: ابتدا خود برنامه، بعد خروج ---------- */
    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        if (!page_loaded) { super.onBackPressed(); return; }
        // نتیجه (true یعنی خود برنامه بازگشت را مدیریت کرد) از طریق callback خوانده می‌شود
        web.evaluateJavascript("(function(){try{return window.jcBack?!!window.jcBack():false}catch(e){return false}})()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String value) {
                if (!"true".equals(value)) moveTaskToBack(true);
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.removeJavascriptInterface("JCAndroid"); web.destroy(); }
        io.shutdown();
        super.onDestroy();
    }
}
