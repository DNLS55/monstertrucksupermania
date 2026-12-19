package th.family.bangkokkart;

import android.app.Activity;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Full-screen WebView running the game from the app's own local server.
 * Remote and gamepad input is collected per device and polled by the game every frame
 * (window.TV.poll()), so up to four controllers can play split-screen.
 */
public class MainActivity extends Activity {
    static final int PORT = 8765;
    private WebView web;
    private LanServer server;

    static final class Dev {
        final int id; String name; boolean pad;
        int held, latch;
        final float[] ax = new float[8]; // lx, ly, rx, ry, lt, rt, hatX, hatY
        Dev(int id) { this.id = id; }
    }
    private final Map<Integer, Dev> devs = new LinkedHashMap<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        server = new LanServer(this, PORT);
        server.start();

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        web.setBackgroundColor(0xff0b1a2e);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "TV");
        web.setFocusable(true);
        setContentView(web);
        web.requestFocus();
        web.loadUrl("http://127.0.0.1:" + PORT + "/index.html");
        hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); hideSystemUi(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { server.stop(); web.destroy(); super.onDestroy(); }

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
            if (e.getAction() == KeyEvent.ACTION_DOWN) { d.held |= bit; d.latch |= bit; }
            else if (e.getAction() == KeyEvent.ACTION_UP) d.held &= ~bit;
        }
        return true;
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if ((e.getSource() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK && e.getAction() == MotionEvent.ACTION_MOVE) {
            synchronized (devs) {
                Dev d = dev(e.getDeviceId());
                d.pad = true;
                d.ax[0] = e.getAxisValue(MotionEvent.AXIS_X);
                d.ax[1] = e.getAxisValue(MotionEvent.AXIS_Y);
                d.ax[2] = e.getAxisValue(MotionEvent.AXIS_Z);
                d.ax[3] = e.getAxisValue(MotionEvent.AXIS_RZ);
                d.ax[4] = Math.max(e.getAxisValue(MotionEvent.AXIS_LTRIGGER), e.getAxisValue(MotionEvent.AXIS_BRAKE));
                d.ax[5] = Math.max(e.getAxisValue(MotionEvent.AXIS_RTRIGGER), e.getAxisValue(MotionEvent.AXIS_GAS));
                d.ax[6] = e.getAxisValue(MotionEvent.AXIS_HAT_X);
                d.ax[7] = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
            }
            return true;
        }
        return super.dispatchGenericMotionEvent(e);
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
                      .append(",\"name\":\"").append(LanServer.jsonEscape(d.name)).append('"')
                      .append(",\"b\":").append(d.held).append(",\"l\":").append(d.latch).append(",\"ax\":[");
                    for (int i = 0; i < 8; i++) { if (i > 0) sb.append(','); sb.append(Float.isNaN(d.ax[i]) ? 0 : d.ax[i]); }
                    sb.append("]}");
                    d.latch = 0;
                }
                for (LanServer.Phone ph : server.phones.values()) { // phones used as controllers
                    if (!first) sb.append(',');
                    first = false;
                    int l = ph.latch; ph.latch = 0;
                    sb.append("{\"id\":").append(100000 + ph.id).append(",\"pad\":true,\"phone\":true")
                      .append(",\"name\":\"").append(LanServer.jsonEscape(ph.name)).append('"')
                      .append(",\"b\":").append(ph.held | l).append(",\"l\":").append(l).append(",\"ax\":[")
                      .append(ph.x).append(",0,0,0,0,0,0,0]}");
                }
            }
            return sb.append("]}").toString();
        }

        @JavascriptInterface
        public String info() {
            String ip = LanServer.localIp();
            return "{\"ip\":\"" + ip + "\",\"port\":" + PORT + ",\"pin\":\"" + server.pin()
                    + "\",\"url\":\"http://" + ip + ":" + PORT + "/\"}";
        }

        /** Every connected input device the game could use, whether or not it has been pressed yet. */
        @JavascriptInterface
        public String devices() {
            StringBuilder sb = new StringBuilder("{\"devices\":[");
            boolean first = true;
            for (int id : InputDevice.getDeviceIds()) {
                InputDevice d = InputDevice.getDevice(id);
                if (d == null || d.isVirtual()) continue;
                int src = d.getSources();
                boolean pad = isPad(d);
                boolean dpad = (src & InputDevice.SOURCE_DPAD) == InputDevice.SOURCE_DPAD;
                boolean keys = (src & InputDevice.SOURCE_KEYBOARD) == InputDevice.SOURCE_KEYBOARD;
                if (!pad && !dpad && !keys) continue;
                String name = d.getName();
                String n = name.toLowerCase(java.util.Locale.US);
                if (!pad && (n.contains("hdmi") || n.contains("cec") || n.contains("gpio") || n.contains("power") || n.contains("sensor") || n.contains("uinput"))) continue;
                String kind = pad ? "gamepad" : n.contains("keyboard") ? "keyboard" : "remote";
                if (!first) sb.append(',');
                first = false;
                sb.append("{\"id\":").append(id).append(",\"name\":\"").append(LanServer.jsonEscape(name))
                  .append("\",\"kind\":\"").append(kind).append("\",\"vendor\":").append(d.getVendorId())
                  .append(",\"product\":").append(d.getProductId()).append('}');
            }
            for (LanServer.Phone ph : server.phones.values()) {
                if (!first) sb.append(',');
                first = false;
                sb.append("{\"id\":").append(100000 + ph.id).append(",\"name\":\"").append(LanServer.jsonEscape(ph.name))
                  .append("\",\"kind\":\"phone\"}");
            }
            return sb.append("]}").toString();
        }

        @JavascriptInterface
        public void exit() { runOnUiThread(MainActivity.this::finish); }
    }
}
