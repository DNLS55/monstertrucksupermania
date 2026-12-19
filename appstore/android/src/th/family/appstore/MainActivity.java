package th.family.appstore;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Family Apps: a small app store for the family TV.
 * The screen is a WebView (assets/store); this class gives it a "Store" bridge to read the catalogue,
 * see what is installed, and download, check (SHA-256) and install apps with PackageInstaller.
 */
public class MainActivity extends Activity {
    static final String DEFAULT_CATALOG =
            "https://raw.githubusercontent.com/DNLS55/monstertrucksupermania/claude/tender-shannon-vktfke/appstore/catalog.json";
    static final String ACTION_RESULT = "th.family.appstore.INSTALL_RESULT";

    private WebView web;
    private SharedPreferences prefs;
    private final ExecutorService net = Executors.newFixedThreadPool(2);
    private final ExecutorService installs = Executors.newSingleThreadExecutor();
    private final Set<String> busy = new HashSet<>();

    // ---------------------------------------------------------------- lifecycle

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("store", MODE_PRIVATE);

        IntentFilter f = new IntentFilter(ACTION_RESULT);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(result, f, 4 /* RECEIVER_NOT_EXPORTED */);
        else registerReceiver(result, f);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setBackgroundColor(0xff0b0f2e);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "Store");
        web.setFocusable(true);
        setContentView(web);
        web.requestFocus();
        web.loadUrl("file:///android_asset/store/index.html");
        hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); hideSystemUi(); js("onTvResume", null, null, null); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onDestroy() {
        try { unregisterReceiver(result); } catch (Exception ignored) { }
        net.shutdownNow(); installs.shutdownNow(); web.destroy(); super.onDestroy();
    }

    /** Calls window.storeEvent(type, a, b, c) in the page, on the UI thread. */
    private void js(String type, String a, String b, String c) {
        final String code = "window.storeEvent&&storeEvent(" + JSONObject.quote(type) + "," + q(a) + "," + q(b) + "," + q(c) + ")";
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }
    private static String q(String s) { return s == null ? "null" : JSONObject.quote(s); }

    // ---------------------------------------------------------------- remote control / gamepad

    private static String navFor(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_DPAD_CENTER: case KeyEvent.KEYCODE_ENTER: case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_BUTTON_A: return "ok";
            case KeyEvent.KEYCODE_BACK: case KeyEvent.KEYCODE_ESCAPE: case KeyEvent.KEYCODE_BUTTON_B: return "back";
            case KeyEvent.KEYCODE_MENU: case KeyEvent.KEYCODE_BUTTON_Y: return "menu";
            default: return null;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        String nav = navFor(e.getKeyCode());
        if (nav == null) return super.dispatchKeyEvent(e); // volume, home, etc. stay with the system
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            if (nav.equals("back")) {
                if (e.getRepeatCount() == 0)
                    web.evaluateJavascript("window.nav?nav('back'):false", v -> { if (!"true".equals(v)) finish(); });
            } else {
                web.evaluateJavascript("window.nav&&nav('" + nav + "')", null);
            }
        }
        return true;
    }

    private int hatX, hatY;
    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if ((e.getSource() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK && e.getAction() == MotionEvent.ACTION_MOVE) {
            float x = e.getAxisValue(MotionEvent.AXIS_HAT_X), y = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
            if (Math.abs(x) < 0.5f && Math.abs(y) < 0.5f) { x = e.getAxisValue(MotionEvent.AXIS_X); y = e.getAxisValue(MotionEvent.AXIS_Y); }
            int nx = x > 0.6f ? 1 : x < -0.6f ? -1 : 0, ny = y > 0.6f ? 1 : y < -0.6f ? -1 : 0;
            if (nx != hatX && nx != 0) web.evaluateJavascript("window.nav&&nav('" + (nx > 0 ? "right" : "left") + "')", null);
            if (ny != hatY && ny != 0) web.evaluateJavascript("window.nav&&nav('" + (ny > 0 ? "down" : "up") + "')", null);
            hatX = nx; hatY = ny;
            return true;
        }
        return super.dispatchGenericMotionEvent(e);
    }

    // ---------------------------------------------------------------- packages

    static long code(PackageInfo p) { return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode; }

    private JSONObject pkgJson(String pkg) throws Exception {
        JSONObject o = new JSONObject().put("pkg", pkg);
        try {
            PackageManager pm = getPackageManager();
            PackageInfo p = pm.getPackageInfo(pkg, 0);
            ApplicationInfo a = p.applicationInfo;
            o.put("installed", true).put("versionCode", code(p)).put("versionName", p.versionName == null ? "" : p.versionName)
             .put("name", String.valueOf(pm.getApplicationLabel(a)))
             .put("system", (a.flags & ApplicationInfo.FLAG_SYSTEM) != 0)
             .put("updated", p.lastUpdateTime);
            String inst = null;
            try { inst = pm.getInstallerPackageName(pkg); } catch (Exception ignored) { }
            o.put("installer", inst == null ? "" : inst);
        } catch (PackageManager.NameNotFoundException e) {
            o.put("installed", false).put("versionCode", -1);
        }
        return o;
    }

    private static String dataUrl(Drawable d, int w, int h) {
        if (d == null) return "";
        Bitmap b;
        if (d instanceof BitmapDrawable && ((BitmapDrawable) d).getBitmap() != null && ((BitmapDrawable) d).getBitmap().getWidth() <= w * 2) {
            b = ((BitmapDrawable) d).getBitmap();
        } else {
            int iw = d.getIntrinsicWidth() > 0 ? d.getIntrinsicWidth() : w, ih = d.getIntrinsicHeight() > 0 ? d.getIntrinsicHeight() : h;
            float k = Math.min(1f, Math.min((float) w / iw, (float) h / ih) * 2f);
            iw = Math.max(1, Math.round(iw * k)); ih = Math.max(1, Math.round(ih * k));
            b = Bitmap.createBitmap(iw, ih, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(b);
            d.setBounds(0, 0, iw, ih);
            d.draw(c);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.PNG, 100, out);
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    // ---------------------------------------------------------------- downloads and installs

    private static String sha256(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        }
        StringBuilder sb = new StringBuilder();
        for (byte x : md.digest()) sb.append(String.format(Locale.US, "%02x", x));
        return sb.toString();
    }

    private static HttpURLConnection connect(String url) throws Exception {
        if (!url.startsWith("https://")) throw new Exception("Only https downloads are allowed");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "FamilyApps/1");
        c.setRequestProperty("Cache-Control", "no-cache");
        int rc = c.getResponseCode();
        if (rc != 200) throw new Exception("The server answered " + rc);
        return c;
    }

    private void doInstall(String pkg, String url, String want, long size) {
        File dir = new File(getCacheDir(), "dl");
        dir.mkdirs();
        File f = new File(dir, pkg + ".apk");
        try {
            js("status", pkg, "downloading", null);
            HttpURLConnection c = connect(url);
            long total = c.getContentLengthLong() > 0 ? c.getContentLengthLong() : size;
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f)) {
                byte[] buf = new byte[65536];
                long got = 0; int n, last = -1;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    got += n;
                    int pct = total > 0 ? (int) (got * 100 / total) : 0;
                    if (pct != last) { last = pct; js("progress", pkg, String.valueOf(pct), null); }
                }
            } finally { c.disconnect(); }

            js("status", pkg, "checking", null);
            if (want != null && !want.isEmpty() && !sha256(f).equalsIgnoreCase(want))
                throw new Exception("The download was damaged (checksum does not match). Please try again.");
            PackageInfo arc = getPackageManager().getPackageArchiveInfo(f.getPath(), 0);
            if (arc == null) throw new Exception("The download is not an Android app.");
            if (!arc.packageName.equals(pkg)) throw new Exception("The download is a different app (" + arc.packageName + ").");

            js("status", pkg, "installing", null);
            PackageInstaller pi = getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(pkg);
            p.setSize(f.length());
            if (Build.VERSION.SDK_INT >= 26) p.setInstallReason(PackageManager.INSTALL_REASON_USER);
            if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            int id = pi.createSession(p);
            try (PackageInstaller.Session s = pi.openSession(id)) {
                try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("base.apk", 0, f.length())) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    s.fsync(out);
                }
                Intent i = new Intent(ACTION_RESULT).setPackage(getPackageName()).putExtra("pkg", pkg);
                int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent pend = PendingIntent.getBroadcast(this, id, i, fl);
                s.commit(pend.getIntentSender());
            }
            synchronized (busy) { busy.remove(pkg); } // the rest is up to the system (and maybe a confirm dialog)
        } catch (Exception e) {
            f.delete();
            synchronized (busy) { busy.remove(pkg); }
            js("status", pkg, "error", e.getMessage() == null ? e.toString() : e.getMessage());
        }
    }

    private final BroadcastReceiver result = new BroadcastReceiver() {
        @Override
        @SuppressWarnings("deprecation")
        public void onReceive(Context ctx, Intent i) {
            String pkg = i.getStringExtra("pkg");
            int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
                js("status", pkg, "confirm", null);
                if (confirm != null) {
                    try { startActivity(confirm); }
                    catch (Exception e) { confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getApplicationContext().startActivity(confirm); }
                }
                return;
            }
            synchronized (busy) { busy.remove(pkg); }
            new File(new File(getCacheDir(), "dl"), pkg + ".apk").delete();
            if (st == PackageInstaller.STATUS_SUCCESS) { js("status", pkg, "done", null); return; }
            String msg = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            switch (st) {
                case PackageInstaller.STATUS_FAILURE_ABORTED: js("status", pkg, "cancelled", msg); return;
                case PackageInstaller.STATUS_FAILURE_CONFLICT:
                    msg = "This app was installed from somewhere else with a different signature. Uninstall it first, then install it here. (" + msg + ")"; break;
                case PackageInstaller.STATUS_FAILURE_STORAGE: msg = "Not enough space on the TV."; break;
                case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE: msg = "This app does not work on this TV. (" + msg + ")"; break;
                case PackageInstaller.STATUS_FAILURE_BLOCKED: msg = "The TV blocked the install. Allow Family Apps to install apps, then try again. (" + msg + ")"; break;
                default: if (msg == null) msg = "Install failed (" + st + ")";
            }
            js("status", pkg, "error", msg);
        }
    };

    // ---------------------------------------------------------------- the bridge the page uses

    final class Bridge {
        @JavascriptInterface
        public String info() {
            try {
                PackageInfo me = getPackageManager().getPackageInfo(getPackageName(), 0);
                boolean can = Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
                return new JSONObject().put("pkg", getPackageName()).put("versionCode", code(me)).put("versionName", me.versionName)
                        .put("sdk", Build.VERSION.SDK_INT).put("model", Build.MANUFACTURER + " " + Build.MODEL)
                        .put("canInstall", can).put("catalogUrl", catalogUrl()).put("defaultCatalogUrl", DEFAULT_CATALOG).toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public String pkg(String pkg) {
            try { return pkgJson(pkg).toString(); } catch (Exception e) { return "{\"installed\":false,\"versionCode\":-1}"; }
        }

        /** Every app the TV's home screen can launch. */
        @JavascriptInterface
        public String apps() {
            JSONArray arr = new JSONArray();
            Set<String> seen = new HashSet<>();
            PackageManager pm = getPackageManager();
            for (String cat : new String[] { Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER }) {
                List<ResolveInfo> l = pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(cat), 0);
                for (ResolveInfo r : l) {
                    String p = r.activityInfo.packageName;
                    if (!seen.add(p)) continue;
                    try { arr.put(pkgJson(p).put("tv", cat.equals(Intent.CATEGORY_LEANBACK_LAUNCHER))); } catch (Exception ignored) { }
                }
            }
            return arr.toString();
        }

        /** The app's TV banner (or its icon) as a data: URL, or "" if there is none. */
        @JavascriptInterface
        public String art(String pkg) {
            try {
                PackageManager pm = getPackageManager();
                ApplicationInfo a = pm.getApplicationInfo(pkg, 0);
                Drawable banner = null;
                try { banner = pm.getApplicationBanner(a); } catch (Exception ignored) { }
                if (banner == null) {
                    Intent li = pm.getLeanbackLaunchIntentForPackage(pkg);
                    if (li != null) try { banner = pm.getActivityBanner(li); } catch (Exception ignored) { }
                }
                if (banner != null) return "B" + dataUrl(banner, 320, 180);
                return "I" + dataUrl(pm.getApplicationIcon(a), 192, 192);
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public String cachedCatalog() { return prefs.getString("catalog", ""); }

        @JavascriptInterface
        public void setCatalogUrl(String url) {
            if (url == null || url.isEmpty() || url.equals(DEFAULT_CATALOG)) prefs.edit().remove("catalogUrl").apply();
            else if (url.startsWith("https://")) prefs.edit().putString("catalogUrl", url).apply();
        }

        /** Fetches the catalogue; answers with storeEvent('catalog', text, error, url). */
        @JavascriptInterface
        public void fetchCatalog() { fetch(0); }

        private void fetch(int hops) {
            final String url = catalogUrl();
            net.execute(() -> {
                try {
                    HttpURLConnection c = connect(url + (url.contains("?") ? "&" : "?") + "t=" + (System.currentTimeMillis() / 60000));
                    String text;
                    try (InputStream in = c.getInputStream()) {
                        ByteArrayOutputStream out = new ByteArrayOutputStream();
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); if (out.size() > 2_000_000) throw new Exception("Catalogue too large"); }
                        text = out.toString("UTF-8");
                    } finally { c.disconnect(); }
                    JSONObject o = new JSONObject(text);
                    if (!"family-apps".equals(o.optString("format"))) throw new Exception("Not a Family Apps catalogue");
                    String moved = o.optString("moved", "");
                    if (moved.startsWith("https://") && !moved.equals(url) && hops < 3) { // the catalogue has a new home: follow it from now on
                        setCatalogUrl(moved);
                        fetch(hops + 1);
                        return;
                    }
                    prefs.edit().putString("catalog", text).putLong("catalogTime", System.currentTimeMillis()).apply();
                    js("catalog", text, null, url);
                } catch (Exception e) {
                    js("catalog", null, e.getMessage() == null ? e.toString() : e.getMessage(), url);
                }
            });
        }

        @JavascriptInterface
        public long catalogTime() { return prefs.getLong("catalogTime", 0); }

        /** Downloads url, checks it against sha256 and installs it; progress arrives as storeEvent('progress'|'status', pkg, ...). */
        @JavascriptInterface
        public boolean install(String pkg, String url, String sha256, double size) {
            synchronized (busy) { if (!busy.add(pkg)) return false; }
            installs.execute(() -> doInstall(pkg, url, sha256, (long) size));
            return true;
        }

        @JavascriptInterface
        public boolean open(String pkg) {
            PackageManager pm = getPackageManager();
            Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
            if (i == null) i = pm.getLaunchIntentForPackage(pkg);
            if (i == null) return false;
            final Intent go = i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            runOnUiThread(() -> { try { startActivity(go); } catch (Exception ignored) { } });
            return true;
        }

        @JavascriptInterface
        public boolean play(String pkg) {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (i.resolveActivity(getPackageManager()) == null) return false;
            runOnUiThread(() -> { try { startActivity(i); } catch (Exception ignored) { } });
            return true;
        }

        @JavascriptInterface
        public void uninstall(String pkg) {
            Intent i = new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + pkg));
            runOnUiThread(() -> { try { startActivity(i); } catch (Exception ignored) { } });
        }

        /** Opens the system page where "install unknown apps" is allowed for Family Apps. */
        @JavascriptInterface
        public void installSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS)); } catch (Exception ignored) { }
                }
            });
        }

        @JavascriptInterface
        public void exit() { runOnUiThread(MainActivity.this::finish); }
    }

    private String catalogUrl() { return prefs.getString("catalogUrl", DEFAULT_CATALOG); }
}
