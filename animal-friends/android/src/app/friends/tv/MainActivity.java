package app.friends.tv;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Locale;

/** A full-screen page with a small bridge: the page asks the TV to speak and to listen. */
public class MainActivity extends Activity {
    private WebView web;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private SpeechRecognizer recognizer;
    private final Handler ui = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFFE8F5FF);
        setContentView(web);
        hideBars();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowUniversalAccessFromFileURLs(true);   // the page is our own bundled file; it calls the home helper over the local network
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "TVBridge");
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);

        tts = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) {
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) { }
                    @Override public void onDone(String id) { js("window.__tv&&__tv.speakDone()"); }
                    @Override public void onError(String id) { js("window.__tv&&__tv.speakDone()"); }
                });
            }
        });

        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
        }
        web.loadUrl("file:///android_asset/www/index.html");
        web.requestFocus();
    }

    private void hideBars() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) hideBars(); }

    private void js(final String code) { ui.post(() -> { if (web != null) web.evaluateJavascript(code, null); }); }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_BACK) {
            if (e.getAction() == KeyEvent.ACTION_UP) {
                web.evaluateJavascript("(window.__tv&&__tv.back())?1:0", v -> { if (!"1".equals(v)) finish(); });
            }
            return true;
        }
        if (k == KeyEvent.KEYCODE_INFO || k == KeyEvent.KEYCODE_MENU || k == KeyEvent.KEYCODE_HELP || k == KeyEvent.KEYCODE_GUIDE) {
            if (e.getAction() == KeyEvent.ACTION_UP) js("window.__tv&&__tv.guide()");
            return true;
        }
        if (k == KeyEvent.KEYCODE_SEARCH || k == KeyEvent.KEYCODE_VOICE_ASSIST || k == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                || k == KeyEvent.KEYCODE_MEDIA_PLAY || k == KeyEvent.KEYCODE_MEDIA_RECORD) {
            if (e.getAction() == KeyEvent.ACTION_UP) js("window.__tv&&__tv.talkKey()");
            return true;
        }
        if (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER) {
            // some TV WebViews do not turn the OK key into a press on the focused button
            return super.dispatchKeyEvent(new KeyEvent(e.getDownTime(), e.getEventTime(), e.getAction(), KeyEvent.KEYCODE_ENTER, e.getRepeatCount(), e.getMetaState(), e.getDeviceId(), e.getScanCode(), e.getFlags(), e.getSource()));
        }
        return super.dispatchKeyEvent(e);
    }

    private void stopRecognizer() {
        if (recognizer != null) { try { recognizer.cancel(); recognizer.destroy(); } catch (Exception ignored) { } recognizer = null; }
    }

    private void startRecognizer(String locale) {
        stopRecognizer();
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
            js("window.__tv&&__tv.listenError('permission')");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { js("window.__tv&&__tv.listenError('unavailable')"); return; }
        recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { js("window.__tv&&__tv.level(" + Math.max(0f, Math.min(1f, (v + 2f) / 12f)) + ")"); }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int i, Bundle b) { }
            @Override public void onError(int code) { js("window.__tv&&__tv.listenError(" + code + ")"); }
            @Override public void onResults(Bundle b) { js("window.__tv&&__tv.final(" + JSONObject.quote(first(b)) + ")"); }
            @Override public void onPartialResults(Bundle b) { String t = first(b); if (!t.isEmpty()) js("window.__tv&&__tv.partial(" + JSONObject.quote(t) + ")"); }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        try { recognizer.startListening(i); } catch (Exception ex) { js("window.__tv&&__tv.listenError('start')"); }
    }

    /** Teddy: a British man's voice when the TV has one on board, otherwise the TV's normal British voice. */
    private void britishGentleman() {
        try {
            for (String want : new String[]{"en-gb-x-rjs-local", "en-gb-x-gbd-local", "en-gb-x-gbb-local"})
                for (android.speech.tts.Voice v : tts.getVoices())
                    if (v.getName().equalsIgnoreCase(want) && !v.isNetworkConnectionRequired() && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) { tts.setVoice(v); return; }
        } catch (Exception ignored) { }
    }

    private static String first(Bundle b) {
        if (b == null) return "";
        ArrayList<String> l = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return (l == null || l.isEmpty() || l.get(0) == null) ? "" : l.get(0);
    }

    public class Bridge {
        @JavascriptInterface public String friend() { String p = getPackageName(); return p.substring(p.lastIndexOf('.') + 1); }

        /** Private family details (birth dates). They are never part of the app: a parent copies the file to the TV. */
        @JavascriptInterface public String family() {
            try {
                java.io.File dir = getExternalFilesDir(null); if (dir == null) return "";
                java.io.File f = new java.io.File(dir, "family.json"); if (!f.isFile() || f.length() > 20000) return "";
                byte[] b = new byte[(int) f.length()];
                try (java.io.DataInputStream in = new java.io.DataInputStream(new java.io.FileInputStream(f))) { in.readFully(b); }
                return new String(b, java.nio.charset.StandardCharsets.UTF_8);
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface public boolean hasMic() { return SpeechRecognizer.isRecognitionAvailable(MainActivity.this); }

        @JavascriptInterface public void speak(final String text, final String locale, final double rate) {
            ui.post(() -> {
                if (!ttsReady || tts == null) { ui.postDelayed(() -> js("window.__tv&&__tv.speakDone()"), 600 + text.length() * 60L); return; }
                try {
                    tts.setLanguage(Locale.forLanguageTag(locale));
                    if ("en-GB".equals(locale)) britishGentleman();
                    tts.setSpeechRate((float) rate);
                    tts.setPitch(1.12f);
                    int r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "u" + System.nanoTime());
                    if (r != TextToSpeech.SUCCESS) js("window.__tv&&__tv.speakDone()");
                } catch (Exception ex) { js("window.__tv&&__tv.speakDone()"); }
            });
        }

        @JavascriptInterface public void stopSpeaking() { ui.post(() -> { try { if (tts != null) tts.stop(); } catch (Exception ignored) { } }); }

        @JavascriptInterface public void listen(final String locale) { ui.post(() -> startRecognizer(locale)); }

        @JavascriptInterface public void stopListening() { ui.post(MainActivity.this::stopRecognizer); }
    }

    @Override protected void onPause() { super.onPause(); stopRecognizer(); try { if (tts != null) tts.stop(); } catch (Exception ignored) { } }

    @Override protected void onDestroy() {
        stopRecognizer();
        if (tts != null) { try { tts.shutdown(); } catch (Exception ignored) { } }
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
