package th.family.bangkokkart;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Tiny HTTP server inside the app.
 * - Serves the game (assets/web) to the app's own WebView.
 * - Serves a phone page (upload.html) on the home Wi-Fi so family photos can be added from a phone.
 *   Changes from other devices need the 4-digit PIN shown on the TV.
 */
final class LanServer {
    private final Context ctx;
    private final int port;
    private final File dir;
    private ServerSocket socket;
    private final ExecutorService pool = Executors.newFixedThreadPool(6);
    private volatile boolean running;
    private final String pin;

    LanServer(Context ctx, int port) {
        this.ctx = ctx; this.port = port;
        this.dir = new File(ctx.getFilesDir(), "family");
        dir.mkdirs();
        SharedPreferences p = ctx.getSharedPreferences("kart", Context.MODE_PRIVATE);
        String pp = p.getString("pin", null);
        if (pp == null) { pp = String.format(Locale.US, "%04d", new SecureRandom().nextInt(10000)); p.edit().putString("pin", pp).apply(); }
        pin = pp;
    }

    String pin() { return pin; }

    void start() {
        running = true;
        Thread t = new Thread(() -> {
            try {
                socket = new ServerSocket();
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress(port));
                while (running) {
                    Socket c = socket.accept();
                    pool.execute(() -> handle(c));
                }
            } catch (IOException e) {
                if (running) android.util.Log.e("BangkokKart", "server", e);
            }
        }, "lan-server");
        t.setDaemon(true);
        t.start();
    }

    void stop() {
        running = false;
        try { if (socket != null) socket.close(); } catch (IOException ignored) { }
        pool.shutdownNow();
    }

    private void handle(Socket c) {
        try (Socket s = c) {
            s.setSoTimeout(15000);
            InputStream in = new BufferedInputStream(s.getInputStream());
            String reqLine = readLine(in);
            if (reqLine == null) return;
            String[] parts = reqLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0], target = parts[1];
            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = readLine(in)) != null && !line.isEmpty()) {
                int i = line.indexOf(':');
                if (i > 0) headers.put(line.substring(0, i).trim().toLowerCase(Locale.US), line.substring(i + 1).trim());
            }
            byte[] body = new byte[0];
            if (headers.containsKey("content-length")) {
                int len = Integer.parseInt(headers.get("content-length"));
                if (len > 6 * 1024 * 1024) { send(s.getOutputStream(), 413, "text/plain", bytes("Too large")); return; }
                body = new byte[len];
                int off = 0;
                while (off < len) { int r = in.read(body, off, len - off); if (r < 0) break; off += r; }
            }
            boolean local = s.getInetAddress().isLoopbackAddress();
            String path = target.split("\\?")[0];
            route(s.getOutputStream(), method, path, target, body, local);
        } catch (Exception e) {
            android.util.Log.w("BangkokKart", "request", e);
        }
    }

    private void route(OutputStream out, String method, String path, String target, byte[] body, boolean local) throws Exception {
        if (path.equals("/")) { redirect(out, "/upload.html"); return; }
        if (path.equals("/api/players") && method.equals("GET")) { send(out, 200, "application/json", bytes(playersJson())); return; }
        if (path.equals("/api/check")) {
            String q = target.contains("pin=") ? target.substring(target.indexOf("pin=") + 4) : "";
            send(out, pin.equals(q) ? 200 : 403, "application/json", bytes(pin.equals(q) ? "{\"ok\":true}" : "{\"ok\":false}"));
            return;
        }
        if (path.equals("/api/players") && method.equals("POST")) {
            JSONObject req = new JSONObject(new String(body, StandardCharsets.UTF_8));
            if (!local && !pin.equals(req.optString("pin"))) { send(out, 403, "application/json", bytes("{\"error\":\"Wrong PIN\"}")); return; }
            String img = req.getString("image");
            int comma = img.indexOf(',');
            byte[] jpg = Base64.decode(comma >= 0 ? img.substring(comma + 1) : img, Base64.DEFAULT);
            if (jpg.length < 4 || (jpg[0] & 0xff) != 0xff || (jpg[1] & 0xff) != 0xd8) { send(out, 400, "application/json", bytes("{\"error\":\"JPEG expected\"}")); return; }
            synchronized (this) {
                JSONArray list = readList();
                if (list.length() >= 16) { send(out, 400, "application/json", bytes("{\"error\":\"Too many racers (16)\"}")); return; }
                String id = Long.toString(System.currentTimeMillis(), 36);
                try (FileOutputStream fo = new FileOutputStream(new File(dir, id + ".jpg"))) { fo.write(jpg); }
                JSONObject m = new JSONObject();
                m.put("id", id);
                m.put("name", clip(req.optString("name", "Racer"), 16));
                m.put("color", req.optString("color", "#e63946").matches("#[0-9a-fA-F]{6}") ? req.optString("color") : "#e63946");
                list.put(m);
                writeList(list);
            }
            send(out, 200, "application/json", bytes(playersJson()));
            return;
        }
        if (path.equals("/api/players/delete") && method.equals("POST")) {
            JSONObject req = new JSONObject(new String(body, StandardCharsets.UTF_8));
            if (!local && !pin.equals(req.optString("pin"))) { send(out, 403, "application/json", bytes("{\"error\":\"Wrong PIN\"}")); return; }
            String id = req.optString("id");
            synchronized (this) {
                JSONArray list = readList(), keep = new JSONArray();
                for (int i = 0; i < list.length(); i++) if (!list.getJSONObject(i).optString("id").equals(id)) keep.put(list.getJSONObject(i));
                writeList(keep);
                if (id.matches("[a-z0-9]+")) new File(dir, id + ".jpg").delete();
            }
            send(out, 200, "application/json", bytes(playersJson()));
            return;
        }
        if (path.startsWith("/photos/")) {
            String id = path.substring(8).replace(".jpg", "");
            File f = new File(dir, id + ".jpg");
            if (!id.matches("[a-z0-9]+") || !f.exists()) { send(out, 404, "text/plain", bytes("Not found")); return; }
            send(out, 200, "image/jpeg", readAll(new FileInputStream(f)));
            return;
        }
        // static game files from assets/web
        if (path.contains("..")) { send(out, 400, "text/plain", bytes("Bad path")); return; }
        AssetManager am = ctx.getAssets();
        try {
            byte[] data = readAll(am.open("web" + path));
            send(out, 200, mime(path), data);
        } catch (IOException e) {
            send(out, 404, "text/plain", bytes("Not found"));
        }
    }

    private synchronized String playersJson() throws Exception {
        JSONArray list = readList(), outList = new JSONArray();
        for (int i = 0; i < list.length(); i++) {
            JSONObject m = new JSONObject(list.getJSONObject(i).toString());
            File f = new File(dir, m.optString("id") + ".jpg");
            m.put("photo", "/photos/" + m.optString("id") + ".jpg?v=" + f.lastModified());
            outList.put(m);
        }
        return new JSONObject().put("players", outList).toString();
    }

    private JSONArray readList() {
        try { return new JSONArray(new String(readAll(new FileInputStream(new File(dir, "players.json"))), StandardCharsets.UTF_8)); }
        catch (Exception e) { return new JSONArray(); }
    }

    private void writeList(JSONArray a) throws IOException {
        File tmp = new File(dir, "players.json.tmp");
        try (FileOutputStream fo = new FileOutputStream(tmp)) { fo.write(bytes(a.toString())); }
        tmp.renameTo(new File(dir, "players.json"));
    }

    private static String clip(String s, int n) { s = s.trim(); return s.length() > n ? s.substring(0, n) : (s.isEmpty() ? "Racer" : s); }

    private static String mime(String p) {
        String l = p.toLowerCase(Locale.US);
        if (l.endsWith(".html")) return "text/html; charset=utf-8";
        if (l.endsWith(".js") || l.endsWith(".mjs")) return "text/javascript; charset=utf-8";
        if (l.endsWith(".css")) return "text/css; charset=utf-8";
        if (l.endsWith(".json")) return "application/json";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".jpg")) return "image/jpeg";
        if (l.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    private static void redirect(OutputStream out, String to) throws IOException {
        out.write(bytes("HTTP/1.1 302 Found\r\nLocation: " + to + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"));
        out.flush();
    }

    private static void send(OutputStream out, int code, String type, byte[] data) throws IOException {
        String status = code == 200 ? "OK" : code == 403 ? "Forbidden" : code == 404 ? "Not Found" : code == 413 ? "Payload Too Large" : "Bad Request";
        out.write(bytes("HTTP/1.1 " + code + " " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + data.length
                + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"));
        out.write(data);
        out.flush();
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) >= 0) {
            if (c == '\n') break;
            if (c != '\r') b.write(c);
            if (b.size() > 8192) return null;
        }
        if (c < 0 && b.size() == 0) return null;
        return b.toString("UTF-8");
    }

    private static byte[] readAll(InputStream in) throws IOException {
        try (InputStream i = in) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int r;
            while ((r = i.read(buf)) > 0) b.write(buf, 0, r);
            return b.toByteArray();
        }
    }

    private static byte[] bytes(String s) { return s.getBytes(StandardCharsets.UTF_8); }

    static String jsonEscape(String s) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder();
        for (char ch : s.toCharArray()) {
            if (ch == '"' || ch == '\\') b.append('\\').append(ch);
            else if (ch < 0x20) b.append(' ');
            else b.append(ch);
        }
        return b.toString();
    }

    /** First private IPv4 address of the TV (Wi-Fi or Ethernet). */
    static String localIp() {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        return "127.0.0.1";
    }
}
