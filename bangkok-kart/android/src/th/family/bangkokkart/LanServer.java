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
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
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
    private final ExecutorService pool = Executors.newCachedThreadPool();

    /** A phone used as a game controller (pad.html over a WebSocket). */
    static final class Phone {
        final int id; volatile String name = "Phone"; volatile int held, latch; volatile float x; volatile long seen;
        Phone(int id) { this.id = id; }
    }
    final Map<Integer, Phone> phones = new ConcurrentHashMap<>();
    private final AtomicInteger phoneIds = new AtomicInteger(1);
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
            if ("websocket".equalsIgnoreCase(headers.get("upgrade")) && path.equals("/ws/pad")) { padSocket(s, in, headers); return; }
            route(s.getOutputStream(), method, path, target, body, local);
        } catch (Exception e) {
            android.util.Log.w("BangkokKart", "request", e);
        }
    }

    private void route(OutputStream out, String method, String path, String target, byte[] body, boolean local) throws Exception {
        if (path.equals("/")) { redirect(out, "/upload.html"); return; }
        if (path.equals("/pad") || path.equals("/p")) { redirect(out, "/pad.html"); return; }
        if (path.equals("/api/family") && method.equals("POST")) { importFamily(out, body, local); return; }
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
                if (list.length() >= 24) { send(out, 400, "application/json", bytes("{\"error\":\"Too many racers (24)\"}")); return; }
                String id = Long.toString(System.currentTimeMillis(), 36);
                try (FileOutputStream fo = new FileOutputStream(new File(dir, id + ".jpg"))) { fo.write(jpg); }
                JSONObject m = new JSONObject();
                m.put("id", id);
                m.put("name", clip(req.optString("name", "Racer"), 16));
                m.put("color", req.optString("color", "#e63946").matches("#[0-9a-fA-F]{6}") ? req.optString("color") : "#e63946");
                if (req.optString("vehicle").matches("[a-z]{2,16}")) m.put("vehicle", req.optString("vehicle"));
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

    /** Adds a whole family file at once: {"racers":[{name,color,vehicle,image}]}. Racers with the same name are replaced. */
    private void importFamily(OutputStream out, byte[] body, boolean local) throws Exception {
        JSONObject req = new JSONObject(new String(body, StandardCharsets.UTF_8));
        if (!local && !pin.equals(req.optString("pin"))) { send(out, 403, "application/json", bytes("{\"error\":\"Wrong PIN\"}")); return; }
        JSONArray racers = req.optJSONArray("racers");
        if (racers == null) { send(out, 400, "application/json", bytes("{\"error\":\"No racers in file\"}")); return; }
        int added = 0;
        synchronized (this) {
            JSONArray list = readList();
            for (int r = 0; r < racers.length(); r++) {
                JSONObject in = racers.getJSONObject(r);
                String name = clip(in.optString("name", "Racer"), 16);
                String img = in.optString("image");
                int comma = img.indexOf(',');
                byte[] jpg = Base64.decode(comma >= 0 ? img.substring(comma + 1) : img, Base64.DEFAULT);
                if (jpg.length < 4 || (jpg[0] & 0xff) != 0xff || (jpg[1] & 0xff) != 0xd8) continue;
                JSONArray keep = new JSONArray();
                for (int i = 0; i < list.length(); i++) {
                    JSONObject m = list.getJSONObject(i);
                    if (m.optString("name").equalsIgnoreCase(name)) { String oid = m.optString("id"); if (oid.matches("[a-z0-9]+")) new File(dir, oid + ".jpg").delete(); }
                    else keep.put(m);
                }
                list = keep;
                if (list.length() >= 24) break;
                String id = Long.toString(System.currentTimeMillis(), 36) + r;
                try (FileOutputStream fo = new FileOutputStream(new File(dir, id + ".jpg"))) { fo.write(jpg); }
                JSONObject m = new JSONObject();
                m.put("id", id); m.put("name", name);
                m.put("color", in.optString("color", "#e63946").matches("#[0-9a-fA-F]{6}") ? in.optString("color") : "#e63946");
                if (in.optString("vehicle").matches("[a-z]{2,16}")) m.put("vehicle", in.optString("vehicle"));
                list.put(m); added++;
            }
            writeList(list);
        }
        send(out, 200, "application/json", bytes("{\"ok\":true,\"added\":" + added + "}"));
    }

    /** WebSocket for pad.html: the phone sends {"b":buttons,"x":steer,"name":"..."} many times a second. */
    private void padSocket(Socket s, InputStream in, Map<String, String> headers) throws Exception {
        String key = headers.get("sec-websocket-key");
        if (key == null) return;
        byte[] sha = MessageDigest.getInstance("SHA-1").digest(bytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"));
        OutputStream out = s.getOutputStream();
        out.write(bytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
                + Base64.encodeToString(sha, Base64.NO_WRAP) + "\r\n\r\n"));
        out.flush();
        s.setSoTimeout(20000);
        s.setTcpNoDelay(true);
        Phone ph = new Phone(phoneIds.getAndIncrement());
        ph.seen = System.currentTimeMillis();
        phones.put(ph.id, ph);
        try {
            wsSend(out, "{\"id\":" + ph.id + "}");
            while (running) {
                int b0 = in.read(); if (b0 < 0) break;
                int b1 = in.read(); if (b1 < 0) break;
                int op = b0 & 0x0f; long len = b1 & 0x7f;
                if (len == 126) len = (in.read() << 8) | in.read();
                else if (len == 127) { len = 0; for (int i = 0; i < 8; i++) len = (len << 8) | in.read(); }
                if (len > 65536) break;
                byte[] mask = new byte[4];
                if ((b1 & 0x80) != 0) for (int i = 0; i < 4; i++) mask[i] = (byte) in.read();
                byte[] data = new byte[(int) len];
                int off = 0; while (off < len) { int r = in.read(data, off, (int) len - off); if (r < 0) throw new IOException("eof"); off += r; }
                for (int i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
                if (op == 8) { try { wsFrame(out, 8, data.length >= 2 ? new byte[] { data[0], data[1] } : new byte[0]); } catch (IOException ignored) { } break; }
                if (op == 9) { wsFrame(out, 0xA, data); continue; }
                if (op != 1) continue;
                JSONObject m;
                try { m = new JSONObject(new String(data, StandardCharsets.UTF_8)); } catch (Exception bad) { continue; }
                int b = m.optInt("b", 0);
                ph.latch |= b & ~ph.held;
                ph.held = b;
                ph.x = (float) Math.max(-1, Math.min(1, m.optDouble("x", 0)));
                if (m.has("name")) ph.name = clip(m.optString("name", "Phone"), 20);
                ph.seen = System.currentTimeMillis();
            }
        } finally {
            phones.remove(ph.id);
        }
    }

    private static void wsSend(OutputStream out, String text) throws IOException { wsFrame(out, 1, bytes(text)); }

    private static synchronized void wsFrame(OutputStream out, int op, byte[] data) throws IOException {
        ByteArrayOutputStream f = new ByteArrayOutputStream();
        f.write(0x80 | op);
        if (data.length < 126) f.write(data.length);
        else { f.write(126); f.write((data.length >> 8) & 0xff); f.write(data.length & 0xff); }
        f.write(data);
        out.write(f.toByteArray());
        out.flush();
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
        if (l.endsWith(".ttf")) return "font/ttf";
        if (l.endsWith(".ogg")) return "audio/ogg";
        if (l.endsWith(".m4a")) return "audio/mp4";
        if (l.endsWith(".txt")) return "text/plain; charset=utf-8";
        if (l.endsWith(".wasm")) return "application/wasm";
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
