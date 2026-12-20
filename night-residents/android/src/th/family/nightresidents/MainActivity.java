package th.family.nightresidents;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.InputStream;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Full-screen WebView running Night Residents from the app's own assets.
 * Files are served at https://appassets.androidplatform.net/ so that ES modules load with the right types.
 * Controller and remote input is collected per device and polled by the game every frame (window.TV.poll()).
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    static final class Dev {
        final int id; String name; boolean pad; boolean altAxes;
        int held, latch;
        final float[] ax = new float[8]; // lx, ly, rx, ry, lt, rt, hatX, hatY
        Dev(int id) { this.id = id; }
    }
    private final Map<Integer, Dev> devs = new LinkedHashMap<>();
    private int lastPad = -1;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        web.setBackgroundColor(0xff000000);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                if (!HOST.equals(req.getUrl().getHost())) return null;
                String path = req.getUrl().getPath();
                if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
                try {
                    InputStream in = getAssets().open("web" + path);
                    Map<String, String> h = new HashMap<>();
                    h.put("Access-Control-Allow-Origin", "*");
                    h.put("Cache-Control", "no-cache");
                    return new WebResourceResponse(mime(path), mime(path).startsWith("text") || path.endsWith(".js") ? "utf-8" : null, 200, "OK", h, in);
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), null);
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "TV");
        web.setFocusable(true);
        setContentView(web);
        web.requestFocus();
        web.loadUrl("https://" + HOST + "/index.html");
        hideSystemUi();
    }

    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); web.resumeTimers(); hideSystemUi(); }
    @Override protected void onPause() { web.evaluateJavascript("window.dispatchEvent(new Event('tvpause'))", null); web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private static int bitFor(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_BUTTON_A: case KeyEvent.KEYCODE_DPAD_CENTER: case KeyEvent.KEYCODE_ENTER: case KeyEvent.KEYCODE_NUMPAD_ENTER: return 1;
            case KeyEvent.KEYCODE_BUTTON_B: return 1 << 1;
            case KeyEvent.KEYCODE_BUTTON_X: return 1 << 2;
            case KeyEvent.KEYCODE_BUTTON_Y: return 1 << 3;
            case KeyEvent.KEYCODE_BUTTON_L1: return 1 << 4;
            case KeyEvent.KEYCODE_BUTTON_R1: return 1 << 5;
            case KeyEvent.KEYCODE_BUTTON_L2: return 1 << 6;
            case KeyEvent.KEYCODE_BUTTON_R2: return 1 << 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT: return 1 << 8;
            case KeyEvent.KEYCODE_BUTTON_START: return 1 << 9;
            case KeyEvent.KEYCODE_BACK: case KeyEvent.KEYCODE_ESCAPE: return 1 << 10;
            case KeyEvent.KEYCODE_DPAD_UP: return 1 << 11;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 1 << 12;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 1 << 13;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 1 << 14;
            case KeyEvent.KEYCODE_MENU: case KeyEvent.KEYCODE_BUTTON_MODE: return 1 << 15;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return 1 << 9;
            default: return 0;
        }
    }

    private static boolean isPad(InputDevice d) {
        if (d == null) return false;
        int s = d.getSources();
        return (s & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD || (s & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private Dev dev(int id) {
        Dev d = devs.get(id);
        if (d == null) {
            d = new Dev(id);
            InputDevice in = InputDevice.getDevice(id);
            d.name = in != null ? in.getName() : "Controller";
            d.pad = isPad(in);
            // Most pads (the DualSense included, on Android 12+) report the right stick on Z/RZ and the triggers on
            // LTRIGGER/RTRIGGER. Some report the right stick on RX/RY and the triggers on Z/RZ instead.
            if (in != null) d.altAxes = in.getMotionRange(MotionEvent.AXIS_RX) != null && in.getMotionRange(MotionEvent.AXIS_LTRIGGER) == null;
            devs.put(id, d);
        }
        return d;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int bit = bitFor(e.getKeyCode());
        if (bit == 0) return super.dispatchKeyEvent(e); // volume, home, etc. stay with the system
        synchronized (devs) {
            Dev d = dev(e.getDeviceId());
            if (d.pad) lastPad = d.id;
            if (e.getAction() == KeyEvent.ACTION_DOWN) { d.held |= bit; d.latch |= bit; }
            else if (e.getAction() == KeyEvent.ACTION_UP) d.held &= ~bit;
        }
        return true;
    }

    private static float trig(float v) { return v < 0 ? (v + 1) / 2 : v; } // -1..1 triggers to 0..1

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if ((e.getSource() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK && e.getAction() == MotionEvent.ACTION_MOVE) {
            synchronized (devs) {
                Dev d = dev(e.getDeviceId());
                d.pad = true; lastPad = d.id;
                d.ax[0] = e.getAxisValue(MotionEvent.AXIS_X);
                d.ax[1] = e.getAxisValue(MotionEvent.AXIS_Y);
                if (d.altAxes) {
                    d.ax[2] = e.getAxisValue(MotionEvent.AXIS_RX);
                    d.ax[3] = e.getAxisValue(MotionEvent.AXIS_RY);
                    d.ax[4] = trig(e.getAxisValue(MotionEvent.AXIS_Z));
                    d.ax[5] = trig(e.getAxisValue(MotionEvent.AXIS_RZ));
                } else {
                    d.ax[2] = e.getAxisValue(MotionEvent.AXIS_Z);
                    d.ax[3] = e.getAxisValue(MotionEvent.AXIS_RZ);
                    d.ax[4] = Math.max(e.getAxisValue(MotionEvent.AXIS_LTRIGGER), e.getAxisValue(MotionEvent.AXIS_BRAKE));
                    d.ax[5] = Math.max(e.getAxisValue(MotionEvent.AXIS_RTRIGGER), e.getAxisValue(MotionEvent.AXIS_GAS));
                }
                d.ax[6] = e.getAxisValue(MotionEvent.AXIS_HAT_X);
                d.ax[7] = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
            }
            return true;
        }
        return super.dispatchGenericMotionEvent(e);
    }

    private static String esc(String s) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) { if (c == '"' || c == '\\') b.append('\\'); if (c >= 32) b.append(c); }
        return b.toString();
    }

    final class Bridge {
        @JavascriptInterface
        public String poll() {
            StringBuilder sb = new StringBuilder("{\"devices\":[");
            synchronized (devs) {
                boolean first = true;
                for (Dev d : devs.values()) {
                    if (!first) sb.append(',');
                    first = false;
                    sb.append("{\"id\":").append(d.id).append(",\"pad\":").append(d.pad)
                      .append(",\"name\":\"").append(esc(d.name)).append('"')
                      .append(",\"b\":").append(d.held).append(",\"l\":").append(d.latch).append(",\"ax\":[");
                    for (int i = 0; i < 8; i++) { if (i > 0) sb.append(','); sb.append(Float.isNaN(d.ax[i]) ? 0 : d.ax[i]); }
                    sb.append("]}");
                    d.latch = 0;
                }
            }
            return sb.append("]}").toString();
        }

        /** Controller rumble, best effort: strong and weak motors 0..255, duration in ms. */
        @JavascriptInterface
        public void rumble(int strong, int weak, int ms) {
            try {
                InputDevice d = lastPad >= 0 ? InputDevice.getDevice(lastPad) : null;
                if (d == null) return;
                int amp = Math.max(1, Math.min(255, Math.max(strong, weak)));
                if (Build.VERSION.SDK_INT >= 31) {
                    VibratorManager vm = d.getVibratorManager();
                    int[] ids = vm.getVibratorIds();
                    for (int i = 0; i < ids.length; i++) {
                        int a = ids.length > 1 ? Math.max(1, Math.min(255, i == 0 ? strong : weak)) : amp;
                        if (a > 1) vm.getVibrator(ids[i]).vibrate(VibrationEffect.createOneShot(Math.max(10, ms), a));
                    }
                } else if (Build.VERSION.SDK_INT >= 26) {
                    Vibrator v = d.getVibrator();
                    if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createOneShot(Math.max(10, ms), amp));
                }
            } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void exit() { runOnUiThread(MainActivity.this::finish); }
    }
}
