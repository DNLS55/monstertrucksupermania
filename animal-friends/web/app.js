(() => {
"use strict";
/* ---------- basics ---------- */
const $ = (s, r = document) => r.querySelector(s);
const h = (tag, attrs, ...kids) => {
  const n = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") n.className = v; else if (k === "text") n.textContent = v;
    else if (k === "on") for (const e in v) n.addEventListener(e, v[e]);
    else if (k === "style") n.style.cssText = v; else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null) n.append(c);
  return n;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const today = () => Math.floor((Date.now() + 7 * 3600e3) / 86400e3);   // day number, Bangkok time

const TV = window.TVBridge || null;
const friendId = (TV && TV.friend && TV.friend()) || location.hash.replace("#", "") || window.FRIEND_DEFAULT || "adler";
const F = window.FRIENDS[friendId] || window.FRIENDS.adler;
const ART = window.FRIEND_ART[F.id];
const L = F.lang, TT = F.games ? Object.assign({}, window.TEACH[L], { hi: window.KRAKE.hi, who: window.KRAKE.who, noBrain: window.KRAKE.noBrain }) : window.TEACH[L];
const FNAME = F.name;
const K = F.games ? window.KRAKE : null;                      // Krake: games instead of lessons
const SOLO = F.solo ? window.PROFILES.find((p) => p.id === F.solo) : null;

/* ---------- storage ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* works without it */ } }
};
const KEY = "friends.v1." + F.id;
let saved = store.get(KEY, {});
if (!saved || typeof saved !== "object") saved = {};
saved.p = saved.p || {};
/* On the Claude page the progress is also kept in the artifact's own database, so the Mac app and the phone agree. */
let remote = null, pushT = 0;
function push() { if (!remote) return; clearTimeout(pushT); pushT = setTimeout(() => { try { remote.set({ json: JSON.stringify(saved), ts: saved.ts || Date.now() }).catch(() => {}); } catch (e) { /* stays local */ } }, 1500); }
const save = () => { saved.ts = Date.now(); store.set(KEY, saved); push(); };
async function bootSync(use) {
  const db = await use("db"); if (!db) return;
  try {
    const doc = db.doc("friends/" + F.id), snap = await doc.get();
    if (snap.metadata && snap.metadata.fromCache) return;          // not a firm answer: stay local this time
    if (snap.exists) {
      let r = null; try { r = JSON.parse(snap.data().json || "null"); } catch (e) { r = null; }
      if (r && r.p && (r.ts || 0) > (saved.ts || 0)) {
        for (const k of Object.keys(saved)) delete saved[k];
        Object.assign(saved, r); saved.p = saved.p || {}; store.set(KEY, saved);
        if (me && screen === "home") screenHome();
      }
    }
    remote = doc;
    if (saved.ts && (!snap.exists || saved.ts > (snap.data().ts || 0))) push();
  } catch (e) { /* stays local */ }
}
function rec(p) {
  const r = saved.p[p.id] = saved.p[p.id] || {};
  r.items = r.items || {}; r.stars = r.stars || 0; r.sessions = r.sessions || 0;
  if (!r.level) r.level = p.level[L];
  if (r.minutes == null) r.minutes = p.minutes;
  return r;
}
const supportOf = (p) => !p.support ? L : (p.id === "daniel" && L === "en") ? "en" : p.support;

/* ---------- state ---------- */
let me = null;                // current profile
let screen = "who";
let phase = "idle";           // idle | listening | thinking | speaking
let runTok = 0;
let ui = window.UI[L];
let sessionStart = 0, warned = false, tickT = 0;
class Stop extends Error {}
const live = (t) => { if (t !== runTok) throw new Stop(); };
const go = async (t, p) => { const v = await p; live(t); return v; };

/* ---------- platform: speaking, listening, asking ---------- */
const P = { kind: TV ? "tv" : "web", canAsk: false, canListen: false, autoListen: false, brain: "" };
let cl = { sample: null, tts: null, dict: null, perms: null };
let ttsOff = false, askCtl = null;

let mouthRaf = 0;
function mouth(on) {
  const fig = $("#figure");
  if (!fig) return;
  if (!on) { cancelAnimationFrame(mouthRaf); mouthRaf = 0; fig.style.removeProperty("--m"); return; }
  if (mouthRaf) return;
  let last = 0, target = .5, cur = .5;
  const step = (ts) => {
    if (ts - last > 110) { last = ts; target = .1 + Math.random(); }
    cur += (target - cur) * .4; fig.style.setProperty("--m", cur.toFixed(3));
    mouthRaf = requestAnimationFrame(step);
  };
  mouthRaf = requestAnimationFrame(step);
}
function setPhase(p) { phase = p; document.body.dataset.phase = p; document.body.style.setProperty("--lvl", 0); }

let tvSpeak = null, tvListen = null;
window.__tv = {
  speakDone() { if (tvSpeak) { const r = tvSpeak; tvSpeak = null; r(); } },
  partial(t) { if (tvListen && tvListen.onPartial) tvListen.onPartial(String(t || "")); },
  final(t) { if (tvListen) { const l = tvListen; tvListen = null; l.done(String(t || "")); } },
  level(v) { document.body.style.setProperty("--lvl", Math.max(0, Math.min(1, v)).toFixed(2)); },
  guide() { openGuide(); return true; },
  listenError() { if (tvListen) { const l = tvListen; tvListen = null; l.done(""); } },
  talkKey() { const b = $("#talk"); if (b && !b.disabled) b.click(); return !!b; },
  back() { return goBack(); }
};

function rateFor() { const lv = me ? rec(me).level : "toddler"; return lv === "fluent" ? 1 : lv === "intermediate" ? .95 : .85; }

async function speakRaw(text) {
  text = String(text || "").trim();
  if (!text) return;
  const guardMs = 4000 + text.length * 140;
  if (P.kind === "tv") {
    await new Promise((res) => { tvSpeak = res; try { TV.speak(text, F.locale, rateFor()); } catch (e) { tvSpeak = null; res(); } setTimeout(() => { if (tvSpeak === res) { tvSpeak = null; res(); } }, guardMs); });
    return;
  }
  if (cl.tts && !ttsOff) {
    try { await cl.tts.speak(text.slice(0, 1900), { rate: rateFor(), language: F.locale, voice: F.voice }); }
    catch (e) { const c = e && e.code; if (c === "not_granted" || c === "unavailable") ttsOff = true; if (c === "no_gesture") await sleep(600 + text.length * 45); }
    return;
  }
  if (window.speechSynthesis && !cl.tts) {
    await new Promise((res) => {
      const u = new SpeechSynthesisUtterance(text); u.lang = F.locale; u.rate = rateFor();
      const v = speechSynthesis.getVoices().find((x) => x.lang && x.lang.toLowerCase().startsWith(L)); if (v) u.voice = v;
      let done = false; const fin = () => { if (!done) { done = true; res(); } };
      u.onend = fin; u.onerror = fin; setTimeout(fin, guardMs);
      try { speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { fin(); }
    });
    return;
  }
  await sleep(700 + text.length * 50);
}
function stopSpeaking() {
  try { if (P.kind === "tv") TV.stopSpeaking(); else if (cl.tts) cl.tts.stop().catch(() => {}); else if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* nothing playing */ }
  if (tvSpeak) { const r = tvSpeak; tvSpeak = null; r(); }
}

let webRec = null;
function stopListening() {
  try { if (P.kind === "tv") TV.stopListening(); else if (webRec) webRec.abort(); else if (cl.dict) cl.dict.stop().catch(() => {}); } catch (e) { /* not listening */ }
  if (tvListen) { const l = tvListen; tvListen = null; l.done(""); }
}
/* Listen once; resolves with what was heard, or "" */
function listenOnce(ms, onPartial) {
  ms = ms || 7000;
  if (!P.canListen) return Promise.resolve("");
  if (P.kind === "tv") {
    return new Promise((res) => {
      let fin = false; const done = (t) => { if (!fin) { fin = true; res(t); } };
      tvListen = { done, onPartial };
      try { TV.listen(F.locale); } catch (e) { tvListen = null; done(""); }
      setTimeout(() => { if (!fin) { try { TV.stopListening(); } catch (e) { /* gone */ } tvListen = null; done(""); } }, ms + 6000);
    });
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR && P.mic === "browser") {
    return new Promise((res) => {
      let r; try { r = new SR(); } catch (e) { res(""); return; }
      let text = "", soft = "", fin = false;
      const done = () => { if (!fin) { fin = true; webRec = null; res((text || soft).trim()); } };
      r.lang = F.locale; r.interimResults = true; r.continuous = false;
      r.onresult = (ev) => { text = ""; soft = ""; for (const x of ev.results) { if (x.isFinal) text += x[0].transcript; else soft += x[0].transcript; } if (onPartial) onPartial(text || soft); };
      r.onerror = (ev) => { if (ev.error === "not-allowed" || ev.error === "service-not-allowed") P.autoListen = false; };
      r.onend = done; webRec = r;
      try { r.start(); } catch (e) { done(); }
      setTimeout(() => { try { r.stop(); } catch (e) { /* ended */ } }, ms);
    });
  }
  if (cl.dict) {
    return new Promise((res) => {
      let text = "", soft = "", fin = false, quiet = 0;
      const done = () => { if (!fin) { fin = true; cl.dict.stop().catch(() => {}); res((text || soft).trim()); } };
      dictSink = { partial(t) { soft = t; if (onPartial) onPartial(text + soft); }, final(t) { text += t; soft = ""; clearTimeout(quiet); quiet = setTimeout(done, 1800); }, idle: done };
      cl.dict.start({ language: L }).catch(() => { P.autoListen = false; done(); });
      setTimeout(done, ms + 3000);
    });
  }
  return Promise.resolve("");
}
let dictSink = null;

async function askBrain(system, turns, onText) {
  if (cl.sample) {
    askCtl = new AbortController();
    const res = await cl.sample([{ role: "user", content: system }, ...turns], { cache: false, signal: askCtl.signal, effort: "low", onText: (u) => onText && onText(u.text) });
    return res.text;
  }
  if (P.brain) {
    askCtl = new AbortController();
    const t = setTimeout(() => askCtl.abort(), 45000);
    try {
      const r = await fetch(P.brain.replace(/\/+$/, "") + "/ask", { method: "POST", headers: { "Content-Type": "application/json" }, signal: askCtl.signal,
        body: JSON.stringify({ friend: F.id, profile: me ? me.id : "", system, messages: turns }) });
      if (!r.ok) throw new Error("brain " + r.status);
      const j = await r.json(); return String(j.text || "");
    } finally { clearTimeout(t); }
  }
  throw new Error("no brain");
}
async function checkBrain() {
  if (cl.sample) { P.canAsk = true; return true; }
  P.canAsk = false;
  if (!P.brain) return false;
  try {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 2500);
    const r = await fetch(P.brain.replace(/\/+$/, "") + "/health", { signal: c.signal }); clearTimeout(t);
    P.canAsk = r.ok;
  } catch (e) { P.canAsk = false; }
  return P.canAsk;
}

async function bootPlatform() {
  if (P.kind === "tv") {
    P.canListen = !!(TV.hasMic && TV.hasMic()); P.autoListen = P.canListen;
    P.brain = saved.brain != null ? saved.brain : "http://192.168.1.124:8787";
    await checkBrain(); return;
  }
  const C = window.claude;
  const use = (n) => (C && typeof C.use === "function") ? Promise.resolve().then(() => C.use(n)).catch(() => null) : Promise.resolve(null);
  bootSync(use);
  const [s, t, d, pm] = await Promise.all([use("sample"), use("tts"), use("dictation"), use("permissions")]);
  cl = { sample: typeof s === "function" ? s : null, tts: t, dict: d, perms: pm };
  if (cl.tts) {
    try { cl.tts.onState((e) => { if (e.state === "speaking") mouth(true); else mouth(false); }); } catch (e) { /* older build */ }
    try { const slot = $("#soundSlot"); if (cl.tts.soundButton && slot) { const own = await cl.tts.soundButton(slot); slot.hidden = !own; } } catch (e) { /* no button */ }
  }
  if (cl.dict) {
    try {
      cl.dict.onPartial((e) => dictSink && dictSink.partial(e.text || ""));
      cl.dict.onFinal((e) => dictSink && dictSink.final(e.text || ""));
      cl.dict.onState((e) => { if (e.state === "idle" && dictSink) dictSink.idle(); });
    } catch (e) { /* older build */ }
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let st = "prompt";
  if (SR && cl.perms) { try { st = await cl.perms.state("speech"); } catch (e) { st = "prompt"; } }
  P.mic = (SR && st !== "unavailable" && st !== "denied") ? "browser" : cl.dict ? "dictation" : "none";
  P.canListen = P.mic !== "none"; P.autoListen = P.mic === "browser";
  P.brain = saved.brain || "";
  await checkBrain();
}

/* ---------- the friend talks ---------- */
function bubble(text, sub) {
  $("#say").textContent = text || "";
  const s = $("#sub"); s.textContent = sub || ""; s.hidden = !sub;
}
async function say(t, text, sub) {
  bubble(text, sub);
  setPhase("speaking"); if (!cl.tts) mouth(true);
  try { await speakRaw(text); } finally { mouth(false); if (phase === "speaking") setPhase("idle"); }
  live(t);
}

/* ---------- words and phrases ---------- */
const LI = { de: 3, en: 4, th: 5 };
function word(w) {      // forms of one word in the friend's language
  const [id, pic, cat] = w, raw = w[LI[L]];
  let bare = raw, a = raw, the = raw;
  if (L === "de") {
    const m = raw.match(/^(der|die|das) (.+)$/);
    if (m) { bare = m[2]; the = raw; a = cat === "mass" ? m[2] : (m[1] === "die" ? "eine " : "ein ") + m[2]; }
    if (cat === "num") { a = "die Zahl " + raw; the = "die Zahl " + raw; }
  } else if (L === "en") {
    const m = raw.match(/^(a|an|the) (.+)$/);
    if (m) { bare = m[2]; a = raw; the = "the " + m[2]; }
    if (cat === "num") { a = "number " + raw; the = "number " + raw; }
  } else if (cat === "num") { a = "เลข" + raw; the = "เลข" + raw; }
  return { id, pic, cat, bare, a, the, roman: L === "th" ? w[6] : "", gloss: (lang) => w[LI[lang]] };
}
function thai(s, g) {
  const m = g !== "f";
  return s.replace(/\{p\}/g, m ? "ครับ" : "ค่ะ").replace(/\{q\}/g, m ? "ครับ" : "คะ").replace(/\{i\}/g, m ? "ผม" : "ฉัน");
}
function thaiRoman(s, g) {
  const m = g !== "f";
  return s.replace(/\{p\}/g, m ? "khráp" : "khâ").replace(/\{q\}/g, m ? "khráp" : "khá").replace(/\{i\}/g, m ? "phǒm" : "chǎn");
}
function phrase(ph, p) {
  const [id, de, en, th, ro] = ph;
  const text = L === "de" ? de : L === "en" ? en : thai(th, p.g);
  const sup = supportOf(p);
  let gloss = sup === "de" ? de : sup === "th" ? thai(th, p.g) : en;
  if (id === "learning") gloss = sup === "de" ? "Ich lerne " + ({ de: "Deutsch", en: "Englisch", th: "Thai" })[L] + "." : "I am learning " + F.langName + ".";
  return { id: "p:" + id, text, roman: L === "th" ? thaiRoman(ro, p.g) : "", gloss };
}
function norm(s) {
  s = String(s || "").toLowerCase().normalize("NFKC");
  if (L === "th") return s.replace(/ครับ|ค่ะ|คะ|นะ|จ้ะ|จ๊ะ/g, "").replace(/[^\u0E00-\u0E7F]/g, "");
  return s.replace(/ß/g, "ss").replace(/[^a-zäöü0-9]/g, "");
}
function closeness(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a.includes(b) || b.includes(a)) return Math.min(1, .7 + .3 * Math.min(a.length, b.length) / Math.max(a.length, b.length));
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
}

function pic(w, cls) {
  if (w.cat === "colour") return h("div", { class: cls + " swatch" }, h("span", { style: "background:" + w.pic }));
  return h("div", { class: cls + (w.cat === "num" ? " num" : ""), text: w.pic });
}
/* spaced repetition: boxes 0..5 */
const GAP = [0, 1, 2, 4, 8, 16];
function grade(p, id, ok) {
  const r = rec(p), it = r.items[id] = r.items[id] || { b: 0, d: 0 };
  it.b = ok ? Math.min(5, it.b + 1) : 1;
  it.d = today() + (ok ? GAP[it.b] : 0);
  save();
}
function choose(p, ids, n) {
  const r = rec(p), t = today();
  const due = ids.filter((id) => r.items[id] && r.items[id].d <= t).sort((a, b) => r.items[a].b - r.items[b].b);
  const fresh = ids.filter((id) => !r.items[id]);
  const out = due.slice(0, Math.max(0, n - Math.min(3, fresh.length)));
  for (const id of fresh) { if (out.length >= n) break; out.push(id); }
  for (const id of due) { if (out.length >= n) break; if (!out.includes(id)) out.push(id); }
  if (out.length < Math.min(n, ids.length)) for (const id of shuffle(ids)) { if (out.length >= n) break; if (!out.includes(id)) out.push(id); }
  return out;
}
const knownCount = (p) => Object.values(rec(p).items).filter((x) => x.b >= 2).length;

/* ---------- screens ---------- */
const panel = () => $("#panel");
function show(name) {
  screen = name; document.body.dataset.screen = name;
  $("#back").hidden = name === "who" || (!!SOLO && name === "home");
  $("#badge").hidden = !me || name === "who";
  if (me) $("#badge").textContent = "⭐ " + rec(me).stars;
  panel().replaceChildren();
}
function focusFirst() { const b = panel().querySelector("button:not([disabled]),input"); if (b) b.focus(); }
function cancelAll() { runTok++; stopSpeaking(); stopListening(); if (askCtl) { try { askCtl.abort(); } catch (e) { /* done */ } } mouth(false); setPhase("idle"); }

function goBack() {
  if ($("#overlay").hidden === false) { closeOverlay(); return true; }
  if (screen === "who" || (SOLO && screen === "home")) return false;
  cancelAll(); delete document.body.dataset.hide;
  if (screen === "home") screenWho(); else if (screen === "play") screenGames(); else screenHome();
  return true;
}

function screenWho(silent) {
  if (SOLO) { me = null; enter(SOLO, silent); return; }
  cancelAll(); me = null; ui = window.UI[L]; clearInterval(tickT);
  show("who"); paintChrome();
  bubble(TT.who);
  const row = h("div", { class: "who" });
  for (const p of window.PROFILES) {
    row.append(h("button", { class: "person", type: "button", on: { click: () => enter(p) } },
      h("span", { class: "avatar", style: "background:" + p.colour, text: p.name[0] }),
      h("span", { class: "pname", text: p.name })));
  }
  panel().append(h("h2", { class: "ask", text: window.UI[L].who }), row);
  focusFirst();
  if (!silent) { const t = runTok; say(t, TT.who).catch(() => {}); }
}

function enter(p, silent) {
  me = p; const r = rec(p); r.sessions++; r.last = today(); save();
  ui = window.UI[supportOf(p)];
  sessionStart = Date.now(); warned = false; clearInterval(tickT);
  if (r.minutes > 0) tickT = setInterval(watchClock, 5000);
  screenHome(!silent);
}
function watchClock() {
  if (!me) return;
  const lim = rec(me).minutes; if (!lim) return;
  const min = (Date.now() - sessionStart) / 60000;
  if (min >= lim) { clearInterval(tickT); goodbye(); }
  else if (min >= lim - 2 && !warned && phase === "idle") { warned = true; }
}
async function goodbye() {
  const name = me ? me.name : "";
  cancelAll(); show("bye"); const t = runTok;
  panel().append(h("div", { class: "big-pic", text: "👋" }));
  try { await say(t, TT.bye(name)); await go(t, sleep(2500)); } catch (e) { return; }
  screenWho(true);
}

function screenHome(greet) {
  cancelAll(); show("home"); paintChrome();
  const r = rec(me), t = runTok;
  const canLearn = r.level !== "fluent";
  bubble(TT.hi(me.name));
  const row = h("div", { class: "modes" });
  row.append(h("button", { class: "mode", type: "button", on: { click: () => screenChat() } }, h("span", { class: "mpic", text: "💬" }), h("span", { text: ui.chat })));
  if (K) row.append(h("button", { class: "mode", type: "button", on: { click: () => screenGames(true) } }, h("span", { class: "mpic", text: "🎲" }), h("span", { text: ui.games })));
  else if (canLearn) row.append(h("button", { class: "mode", type: "button", on: { click: () => (r.level === "toddler" ? lessonChild() : lessonAdult()) } }, h("span", { class: "mpic", text: "📚" }), h("span", { text: ui.learn })));
  panel().append(row);
  panel().append(h("p", { class: "stat", text: canLearn ? K ? `⭐ ${r.stars} ${ui.stars}` : `⭐ ${r.stars} ${ui.stars}  ·  ${knownCount(me)} ${ui.known}` : ui.fluentNote }));
  if (!P.canAsk && P.kind === "tv" && !K) panel().append(h("p", { class: "stat soft", text: ui.brainNo }));
  focusFirst();
  if (greet) say(t, TT.hi(me.name)).catch(() => {});
}

/* ---------- chat ---------- */
let turns = [], handsFree = false, silent = 0;
function rules() {
  const r = rec(me), lv = r.level, sup = supportOf(me), supName = ({ de: "German", en: "English", th: "Thai" })[sup];
  const who = F.latin || F.name;
  const out = [
    `You are ${who}, ${F.what}. You laugh a lot and you are kind and patient.`,
    "You are a drawn character on a screen with a computer voice, powered by Claude, an AI. If anyone asks whether you are real or a person, say so simply and kindly.",
    "Your words are read aloud, so write plain sentences only: no emoji, no lists, no headings, no asterisks, no stage directions.",
    "The messages come from speech recognition and may be garbled or cut short. Guess kindly what was meant, or ask simply to hear it again."
  ];
  if (F.more) out.push(F.more);
  if (lv === "toddler") out.push(
    `You are having a spoken conversation with a small child called ${me.name}, of kindergarten age. Sometimes a parent joins in.`,
    `Reply only in ${F.langName}, whatever language the message is in.`,
    "Keep every reply very short: one or two short, simple sentences a small child understands. Be warm and playful.",
    "Often end with one easy question so the chat keeps going. Talk about things small children like: animals, colours, counting, family, food, games, stories.",
    "Now and then, gently teach one simple word: name a thing, a colour or a number, and invite the child to say it. Praise every try.",
    "Keep everything gentle and suitable for a small child: nothing frightening. Never ask for addresses, phone numbers or other private details. If the child seems hurt, scared or in danger, tell them to go to their mum or dad straight away.",
    "If a grown-up asks you something, answer them briefly and plainly too.");
  else if (lv === "fluent") out.push(
    `You are chatting with ${me.name}, an adult who speaks ${F.langName} fluently.`,
    `Reply only in ${F.langName}. Keep replies to one to three sentences, natural and playful, and often end with a question.`);
  else {
    out.push(
      `You are a friendly language teacher talking with ${me.name}, an adult who is learning ${F.langName} at ${lv} level. Their stronger language is ${supName}.`,
      lv === "beginner"
        ? `Speak ${F.langName} in very short, simple sentences (level A1): one or two per reply, using everyday words. Reuse words the learner already used.`
        : `Speak clear, natural ${F.langName} at level B1: two or three sentences per reply.`,
      "End most replies with one easy question so that the learner speaks. If they answer in another language, show them how to say it and invite them to repeat it.",
      "If the learner makes a mistake, do not lecture: say the correct version naturally in your reply.",
      `Format every reply as: first what you say aloud in ${F.langName}` + (L === "th" ? "; then a new line beginning with \"~ \" that gives the romanised pronunciation with tone marks" : "") + `; then a new line beginning with "= " that gives the meaning in ${supName}, with a brief friendly correction if one is needed. Only the first part is spoken.`);
    if (L === "th") out.push(me.g === "f" ? "The learner is a woman: when you model sentences for her, use ฉัน and ค่ะ / คะ." : "The learner is a man: when you model sentences for him, use ผม and ครับ.");
  }
  return out.join("\n");
}
function splitReply(text) {
  const lines = String(text || "").replace(/[*_#`>]/g, "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const spoken = [], roman = [], gloss = [];
  for (const l of lines) { if (l.startsWith("~")) roman.push(l.slice(1).trim()); else if (l.startsWith("=")) gloss.push(l.slice(1).trim()); else spoken.push(l); }
  return { spoken: spoken.join(" "), sub: [roman.join(" "), gloss.join(" ")].filter(Boolean).join("\n") };
}

function screenChat() {
  cancelAll(); show("chat"); turns = []; handsFree = false; silent = 0;
  const t = runTok;
  if (!P.canAsk) {
    (async () => { try { await say(t, TT.noBrain); if (K) screenGames(); else if (rec(me).level === "fluent") screenHome(); else if (rec(me).level === "toddler") lessonChild(); else lessonAdult(); } catch (e) { /* left */ } })();
    return;
  }
  const heard = h("p", { class: "heard", id: "heard" });
  const talk = h("button", { class: "talk", id: "talk", type: "button", on: { click: talkPressed } },
    h("span", { class: "tpic", id: "tpic", text: "🎤" }));
  const label = h("p", { class: "talk-label", id: "talkLabel", text: ui.tapTalk });
  const form = h("form", { class: "type", on: { submit: (e) => { e.preventDefault(); const i = $("#typed"); const v = i.value.trim(); if (!v || phase !== "idle") return; i.value = ""; handsFree = false; turn(v); } } },
    h("input", { id: "typed", type: "text", maxlength: "300", placeholder: ui.type, autocomplete: "off", enterkeyhint: "send" }),
    h("button", { type: "submit", text: ui.send }));
  panel().append(heard, talk, label, form);
  if (!P.canListen) { talk.hidden = true; label.textContent = ui.noMic; }
  bubble(TT.hi(me.name));
  focusFirst();
}
function paintTalk() {
  const pic = $("#tpic"), lab = $("#talkLabel"); if (!pic) return;
  pic.textContent = phase === "idle" ? "🎤" : phase === "listening" ? "👂" : "⏹";
  lab.textContent = phase === "idle" ? ui.tapTalk : phase === "listening" ? ui.listening : phase === "thinking" ? ui.thinking : ui.stop;
}
function talkPressed() {
  if (phase === "idle") { handsFree = P.autoListen; silent = 0; hear(); }
  else { handsFree = false; runTok++; stopSpeaking(); stopListening(); if (askCtl) { try { askCtl.abort(); } catch (e) { /* done */ } } mouth(false); setPhase("idle"); paintTalk(); }
}
async function hear() {
  const t = runTok;
  setPhase("listening"); paintTalk(); $("#heard").textContent = "";
  let text = "";
  try { text = await go(t, listenOnce(9000, (p) => { const e = $("#heard"); if (e) e.textContent = "„" + p + " …"; })); } catch (e) { return; }
  if (phase !== "listening") return;
  if (!text) { setPhase("idle"); paintTalk(); if (handsFree && ++silent < 2) hear(); else handsFree = false; return; }
  silent = 0; turn(text);
}
async function turn(text) {
  const t = runTok;
  $("#heard").textContent = "„" + text + "“";
  turns.push({ role: "user", content: text }); if (turns.length > 24) turns = turns.slice(-24);
  setPhase("thinking"); paintTalk(); bubble("…");
  let answer = "";
  try { answer = await go(t, askBrain(rules(), turns, (u) => { const s = splitReply(u); bubble(s.spoken, s.sub); })); }
  catch (e) { if (e instanceof Stop) return; turns.pop(); handsFree = false; if (t === runTok) { setPhase("idle"); paintTalk(); bubble(TT.noBrain); } return; }
  turns.push({ role: "assistant", content: answer });
  const s = splitReply(answer);
  try { setPhase("speaking"); paintTalk(); await say(t, s.spoken, s.sub); } catch (e) { return; }
  setPhase("idle"); paintTalk();
  if (handsFree && screen === "chat") hear();
}

/* ---------- Krake's games ---------- */
const fish = (colour) => { const d = h("div", { class: "fish" }); d.innerHTML = `<svg viewBox="0 0 160 110" aria-hidden="true"><path d="M112 55 l42 -34 v68z" fill="${colour}"/><ellipse cx="66" cy="55" rx="60" ry="42" fill="${colour}"/><path d="M56 40 q22 15 0 34" fill="none" stroke="#fff" stroke-width="5" opacity=".6"/><circle cx="34" cy="45" r="10" fill="#fff"/><circle cx="32" cy="46" r="5" fill="#0f3340"/></svg>`; return d; };
function screenGames(greet) {
  cancelAll(); delete document.body.dataset.hide; show("games"); const t = runTok;
  const row = h("div", { class: "modes" });
  for (const [id, icon] of [["hide", "🐚"], ["count", "🐟"], ["colour", "🎨"]])
    row.append(h("button", { class: "mode small", type: "button", on: { click: () => play(id) } }, h("span", { class: "mpic", text: icon }), h("span", { text: K.names[id] })));
  panel().append(row); bubble(K.menu); focusFirst();
  if (greet) say(t, K.menu).catch(() => {});
}
/* one question: cards to choose from; wrong cards fade, nothing is ever punished */
async function askCards(t, question, cards, rightIndex, onWrong) {
  panel().querySelector(".cards")?.remove();
  panel().append(h("div", { class: "cards" }, cards)); cards[0].focus();
  let clicked = waitClick(cards);
  await say(t, question);
  for (;;) {
    const b = await go(t, clicked), i = cards.indexOf(b);
    if (i === rightIndex) { b.classList.add("yes"); return b; }
    b.classList.add("no"); b.disabled = true;
    const left = cards.filter((c) => !c.disabled); left[0].focus(); clicked = waitClick(left);
    await say(t, onWrong(i));
  }
}
async function play(id) {
  cancelAll(); show("play"); const t = runTok; let got = 0;
  const card = (inner, cls) => h("button", { class: "card " + (cls || ""), type: "button" }, inner);
  const rounds = 5; let last = -1;
  try {
    for (let n = 0; n < rounds; n++) {
      panel().replaceChildren();
      if (id === "hide") {
        const at = Math.floor(Math.random() * 3), other = shuffle(["🐟", "🦀", "🐢"]);
        const cards = [0, 1, 2].map(() => card(h("div", { class: "cpic", text: "🐚" })));
        document.body.dataset.hide = "1";
        const b = await askCards(t, K.hide[Math.min(n, 2)], cards, at, (i) => { cards[i].firstChild.textContent = other[i]; return pick(K.notHere); });
        b.firstChild.textContent = "🐙"; delete document.body.dataset.hide;
        got++; stars(1); await say(t, pick(K.found));
      } else if (id === "count") {
        let num; do { num = 1 + Math.floor(Math.random() * 5); } while (num === last); last = num;
        const [e, one, many] = pick(K.sea), opts = shuffle([num, ...shuffle([1, 2, 3, 4, 5].filter((x) => x !== num)).slice(0, 2)]).sort();
        panel().append(h("div", { class: "sea" }, Array.from({ length: num }, () => h("span", { text: e }))));
        await askCards(t, K.count(many), opts.map((o) => card(String(o), "numc")), opts.indexOf(num), () => K.again);
        const art = one === "Krabbe" || one === "Schildkröte" ? "eine" : "ein";
        got++; stars(1); await say(t, pick(K.praise) + " " + (num === 1 ? art + " " + one : K.num[num] + " " + many) + "!");
      } else {
        const opts = shuffle(K.colours).slice(0, 3); let at; do { at = Math.floor(Math.random() * 3); } while (opts[at][0] === last); last = opts[at][0];
        await askCards(t, K.colour(opts[at][0]), opts.map((o) => card(fish(o[1]))), at, (i) => K.that(opts[i][0]));
        got++; stars(1); await say(t, pick(K.praise) + " " + K.that(opts[at][0]));
      }
      await go(t, sleep(500));
    }
    panel().replaceChildren(h("div", { class: "big-pic", text: "💙" }), h("p", { class: "caption", text: "⭐ × " + got }));
    await say(t, K.done(got)); await go(t, sleep(1000)); screenGames();
  } catch (e) { delete document.body.dataset.hide; if (!(e instanceof Stop)) throw e; }
}

/* ---------- lesson for a small child ---------- */
function stars(n) { const r = rec(me); r.stars += n; save(); $("#badge").textContent = "⭐ " + r.stars; $("#badge").classList.remove("pop"); void $("#badge").offsetWidth; $("#badge").classList.add("pop"); }
function waitClick(buttons) { return new Promise((res) => buttons.forEach((b) => b.addEventListener("click", () => { stopSpeaking(); stopListening(); res(b); }, { once: true }))); }

async function lessonChild() {
  cancelAll(); show("lesson"); const t = runTok;
  const all = window.WORDS.map(word), byId = Object.fromEntries(all.map((w) => [w.id, w]));
  const items = choose(me, all.map((w) => w.id), 5).map((id) => byId[id]);
  let got = 0;
  try {
    await say(t, TT.start);
    for (const w of items) {
      panel().replaceChildren(pic(w, "big-pic"), h("p", { class: "caption", text: w.bare + (w.roman ? "  ·  " + w.roman : "") }));
      await say(t, TT.look(w.a));
      await say(t, TT.repeat(w.bare));
      let ok = false;
      if (P.canListen && P.autoListen) {
        setPhase("listening");
        const heard = await go(t, listenOnce(4500));
        setPhase("idle");
        ok = !!heard && (closeness(heard, w.bare) > .45 || heard.length > 1);
      } else {
        const b = h("button", { class: "pill", type: "button", text: "👍 " + ui.said });
        panel().append(b); b.focus(); await go(t, waitClick([b])); ok = true;
      }
      await say(t, ok ? pick(TT.praise) + " " + w.bare + "!" : TT.again(w.bare));
      grade(me, w.id, true);
    }
    // find it
    for (const w of shuffle(items)) {
      const other = pick(all.filter((x) => x.id !== w.id && x.cat === w.cat)) || pick(all.filter((x) => x.id !== w.id));
      let tries = 0, done = false;
      const opts = shuffle([w, other]);
      while (!done) {
        const btns = opts.map((o) => { const b = h("button", { class: "card", type: "button", "data-id": o.id }, pic(o, "cpic")); return b; });
        panel().replaceChildren(h("div", { class: "cards" }, btns)); btns[0].focus();
        const clicked = waitClick(btns);
        await say(t, TT.where(w.the));
        const b = await go(t, clicked);
        if (b.dataset.id === w.id) {
          b.classList.add("yes"); got++; stars(1); grade(me, w.id, true);
          await say(t, pick(TT.praise) + " " + TT.here(w.the)); done = true;
        } else {
          b.classList.add("no"); tries++;
          await say(t, TT.thatIs(byId[b.dataset.id].the));
          if (tries >= 2) { const r = btns.find((x) => x.dataset.id === w.id); r.classList.add("yes"); await say(t, TT.here(w.the)); grade(me, w.id, false); done = true; }
        }
      }
    }
    panel().replaceChildren(h("div", { class: "big-pic", text: "🌟" }), h("p", { class: "caption", text: "⭐ × " + got }));
    await say(t, TT.done(got));
    await go(t, sleep(1200));
    screenHome();
  } catch (e) { if (!(e instanceof Stop)) throw e; }
}

/* ---------- lesson for a grown-up ---------- */
async function lessonAdult() {
  cancelAll(); show("lesson"); const t = runTok;
  const r = rec(me);
  const bank = window.PHRASES.map((p) => phrase(p, me)).concat(window.WORDS.map(word).filter((w) => w.cat !== "family").map((w) => ({ id: w.id, text: L === "th" || w.cat === "colour" || w.cat === "num" ? w.bare : w.the, roman: w.roman, gloss: w.gloss(supportOf(me)), pic: w.pic, cat: w.cat })));
  const byId = Object.fromEntries(bank.map((x) => [x.id, x]));
  // phrases first, then words, so that the first sessions are useful straight away
  const ids = choose(me, bank.map((x) => x.id), 6);
  let right = 0, asked = 0;
  const btn = (text, cls) => h("button", { class: cls || "pill", type: "button", text });
  try {
    const present = async (id) => {
      const it = byId[id];
      {
        const again = btn("🔊 " + ui.hear), next = btn(ui.next + " →", "pill main");
        const fb = h("p", { class: "fb" });
        panel().replaceChildren(h("div", { class: "lcard" }, h("span", { class: "tag", text: ui.newCard }), it.pic ? pic(it, "lpic") : null,
          h("p", { class: "target", text: it.text }), it.roman ? h("p", { class: "roman", text: it.roman }) : null, h("p", { class: "gloss", text: it.gloss })), fb, h("div", { class: "row" }, again, next));
        next.focus();
        let skipped = false; const nextP = waitClick([next]).then((b) => { skipped = true; return b; });
        again.addEventListener("click", () => { if (phase === "idle") speakLine(it.text); });
        await say(t, it.text);
        if (!skipped && P.canListen && P.autoListen) {
          fb.textContent = "🎤 " + ui.sayIt; setPhase("listening");
          const heard = await go(t, listenOnce(6000, (p) => { fb.textContent = "🎤 " + p; }));
          setPhase("idle");
          if (heard) { const c = closeness(heard, it.text); fb.textContent = (c >= .6 ? "✅ " + TTsup("good") : "🔁 " + TTsup("almost")) + "  „" + heard + "“"; if (c < .6 && !skipped) await say(t, it.text); }
          else if (!skipped) fb.textContent = "🔇 " + ui.silence;
        }
        await go(t, nextP);
      }
    };
    const quiz = async (id) => {
      const it = byId[id];
      {
        asked++;
        const wrongs = shuffle(bank.filter((x) => x.id !== id && (!!x.pic === !!it.pic))).slice(0, 2);
        const opts = shuffle([it, ...wrongs]);
        const btns = opts.map((o) => h("button", { class: "opt", type: "button", "data-id": o.id }, h("span", { class: "otext", text: o.text }), o.roman ? h("span", { class: "oroman", text: o.roman }) : null));
        const fb = h("p", { class: "fb", text: ui.choose });
        panel().replaceChildren(h("div", { class: "lcard q" }, h("span", { class: "tag", text: ui.which }), it.pic ? pic(it, "lpic") : null, h("p", { class: "gloss big", text: it.gloss })), h("div", { class: "opts" }, btns), fb);
        btns[0].focus(); bubble(pick(["?", "…"]));
        const b = await go(t, waitClick(btns));
        btns.forEach((x) => { x.disabled = true; if (x.dataset.id === id) x.classList.add("yes"); });
        const ok = b.dataset.id === id;
        if (!ok) b.classList.add("no"); else { right++; stars(1); }
        fb.textContent = ok ? "✅ " + ui.right : "❌ " + ui.wrong + " " + it.text;
        grade(me, id, ok);
        const next = btn(ui.next + " →", "pill main"); panel().append(h("div", { class: "row" }, next)); next.focus();
        const nextP = waitClick([next]);
        await say(t, it.text, it.roman);
        await go(t, nextP);
      }
    };
    const fresh = ids.filter((x) => !r.items[x]);
    for (const id of fresh) await present(id);
    for (const id of shuffle(ids)) await quiz(id);
    panel().replaceChildren(h("div", { class: "big-pic", text: "🌟" }), h("p", { class: "caption", text: ui.finished + (asked ? `  ${right} / ${asked}` : "") }), h("p", { class: "stat", text: `${knownCount(me)} ${ui.known}` }));
    const more = btn(ui.learn + " →", "pill main"), home = btn(ui.back);
    panel().append(h("div", { class: "row" }, home, more)); more.focus();
    bubble(pick(TT.praise));
    more.addEventListener("click", () => lessonAdult()); home.addEventListener("click", () => screenHome());
    say(t, pick(TT.praise)).catch(() => {});
  } catch (e) { if (!(e instanceof Stop)) throw e; }
}
const TTsup = (k) => window.TEACH[supportOf(me)][k];
async function speakLine(text) { setPhase("speaking"); if (!cl.tts) mouth(true); try { await speakRaw(text); } finally { mouth(false); setPhase("idle"); } }

/* ---------- how to use the remote ---------- */
const REMOTE = `<svg viewBox="0 0 200 480" aria-hidden="true"><defs><linearGradient id="r-f" x1="0" y1="0" x2="0" y2="1"><stop offset=".9" stop-color="#1d1f23"/><stop offset="1" stop-color="#1d1f23" stop-opacity="0"/></linearGradient></defs>
  <path d="M2 28 q0 -26 26 -26 h144 q26 0 26 26 v452 h-196z" fill="url(#r-f)"/>
  <g fill="#34373d" stroke="#0c0d0f" stroke-width="2"><circle cx="158" cy="32" r="17"/><circle cx="43" cy="90" r="16"/><circle cx="157" cy="90" r="16"/><circle cx="43" cy="138" r="16"/><circle cx="157" cy="138" r="16"/><circle cx="157" cy="292" r="16"/><circle cx="100" cy="392" r="16"/><circle cx="43" cy="440" r="16"/><circle cx="100" cy="440" r="16"/><circle cx="157" cy="440" r="16"/><rect x="141" y="322" width="32" height="86" rx="16"/></g>
  <circle cx="100" cy="90" r="19" fill="#26282d"/><rect x="96" y="127" width="8" height="4" rx="2" fill="#000"/>
  <g fill="none" stroke="#c9ced6" stroke-width="2.5" stroke-linecap="round"><path d="M153 26 a8 8 0 1 0 10 0 M158 22 v9" stroke="#39c0b0"/><path d="M149 292 l8 -8 l8 8 v7 h-16z" fill="#c9ced6"/><path d="M34 138 h12 M42 134 l4 4 l-4 4 M38 131 h14 v14 h-14"/><path d="M92 392 h5 l6 -6 v12 l-6 -6 M107 387 l-14 12"/><path d="M95 434 l8 6 l-8 6z M107 434 v12" /><path d="M149 434 h16 v12 h-16z M149 440 h16"/><circle cx="43" cy="440" r="5"/><path d="M152 336 h10 M157 331 v10 M152 394 h10"/></g>
  <g font-family="sans-serif" font-weight="700" fill="#c9ced6" text-anchor="middle"><text x="43" y="95" font-size="13">TV</text><text x="157" y="142" font-size="9">MENU</text><text x="157" y="370" font-size="11">CH</text></g><path d="M151 97 l8 -8 M157 84 l6 6" stroke="#c9ced6" stroke-width="4" stroke-linecap="round"/>
  <circle cx="100" cy="214" r="61" fill="#7fe3ff"/><g fill="none" stroke="#0f3340" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M91 172 l9 -9 l9 9"/><path d="M91 256 l9 9 l9 -9"/><path d="M58 205 l-9 9 l9 9"/><path d="M142 205 l9 9 l-9 9"/></g>
  <circle cx="100" cy="214" r="29" fill="#ffcc3d" stroke="#1d1f23" stroke-width="4"/><path d="M100 204 v5 M100 219 v5 M90 214 h5 M105 214 h5" stroke="#3a2a00" stroke-width="3" stroke-linecap="round"/><circle cx="100" cy="214" r="2.5" fill="#3a2a00"/>
  <circle cx="43" cy="292" r="18" fill="#7ee08a"/><path d="M36 298 h9 q8 0 8 -7 q0 -7 -8 -7 h-10 M40 279 l-6 5 l6 5" fill="none" stroke="#0f3340" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="26" y="320" width="34" height="90" rx="17" fill="#ffa8d0"/><path d="M37 337 h12 M43 331 v12 M37 394 h12" stroke="#0f3340" stroke-width="4" stroke-linecap="round"/>
  <circle cx="100" cy="340" r="17" fill="#fff"/><rect x="96" y="329" width="8" height="13" rx="4" fill="#4285f4"/><path d="M91 339 a9 9 0 0 0 18 0 M100 348 v4" fill="none" stroke="#ea4335" stroke-width="2.5"/><path d="M84 324 l32 32" stroke="#e5484d" stroke-width="7" stroke-linecap="round"/></svg>`;
function openGuide() {
  if ($("#overlay").hidden === false) return;
  const u = me ? ui : window.UI[L], g = u.guide, ov = $("#overlay");
  const li = (icon, text, colour, cls) => h("li", { class: cls }, h("b", { text: icon, style: colour ? "background:" + colour + ";color:#123" : "" }), h("span", { text }));
  const art = h("div"); art.innerHTML = REMOTE;
  const ok = h("button", { class: "pill main", type: "button", text: g[7], on: { click: () => { saved.guide = 1; save(); closeOverlay(); } } });
  ov.hidden = false;
  ov.replaceChildren(h("div", { class: "sheet wide" }, h("h2", { text: g[0] }), h("div", { class: "guide" }, art,
    h("ol", {}, li("✥", g[1], "#7fe3ff"), li("OK", g[2], "#ffcc3d"), li("↩", g[3], "#7ee08a"), li("±", g[5], "#ffa8d0"), li("👂", g[4], "#fff"), li("✕", g[6], "", "no"))), h("div", { class: "row" }, ok)));
  ok.focus();
}

/* ---------- parents ---------- */
function closeOverlay() { $("#overlay").hidden = true; $("#overlay").replaceChildren(); const b = panel().querySelector("button:not([disabled])") || $("#parents"); if (b) b.focus(); }
function openParents() {
  const u = window.UI[me ? supportOf(me) : (L === "th" ? "en" : L)];
  const a = 2 + Math.floor(Math.random() * 6), b = 2 + Math.floor(Math.random() * 6);
  const ov = $("#overlay"); ov.hidden = false;
  const answers = shuffle([a + b, a + b + 1, a + b - 1, a + b + 3]);
  const box = h("div", { class: "sheet" }, h("h2", { text: `${u.gate} ${a} + ${b} ?` }),
    h("div", { class: "row" }, answers.map((n) => h("button", { class: "pill", type: "button", text: String(n), on: { click: () => (n === a + b ? parentsSheet(u) : closeOverlay()) } }))),
    h("div", { class: "row" }, h("button", { class: "pill", type: "button", text: u.close, on: { click: closeOverlay } })));
  ov.replaceChildren(box); box.querySelector("button").focus();
}
function parentsSheet(u) {
  const ov = $("#overlay"); const LV = ["toddler", "beginner", "intermediate", "fluent"], MIN = [0, 10, 15, 20, 30];
  const rows = (SOLO ? [SOLO] : window.PROFILES).map((p) => {
    const r = rec(p);
    const lv = h("button", { class: "pill", type: "button", text: u.lv[r.level], on: { click: () => { r.level = LV[(LV.indexOf(r.level) + 1) % LV.length]; lv.textContent = u.lv[r.level]; save(); } } });
    const mn = h("button", { class: "pill", type: "button", text: r.minutes ? r.minutes + " min" : u.off, on: { click: () => { r.minutes = MIN[(MIN.indexOf(r.minutes) + 1) % MIN.length]; mn.textContent = r.minutes ? r.minutes + " min" : u.off; save(); } } });
    const rs = h("button", { class: "pill", type: "button", text: "🗑", "aria-label": u.reset, on: { click: () => { r.items = {}; r.stars = 0; save(); st.textContent = "⭐ 0 · 0"; } } });
    const st = h("span", { class: "pstat", text: `⭐ ${r.stars} · ${knownCount(p)}` });
    return h("div", { class: "prow" }, h("strong", { text: p.name }), st, lv, mn, rs);
  });
  const sheet = h("div", { class: "sheet wide" }, h("h2", { text: `${u.parents} · ${F.latin || F.name}` }),
    h("p", { class: "soft", text: `${u.level} · ${u.minutes} · ${u.reset}` }), rows);
  if (!cl.sample) {
    const inp = h("input", { type: "text", value: P.brain || "", placeholder: "http://192.168.1.124:8787", autocomplete: "off" });
    const stat = h("span", { class: "pstat", text: P.canAsk ? "✅ " + u.brainOk : "⚠️ " + u.brainNo });
    const sv = h("button", { class: "pill", type: "button", text: u.save, on: { click: async () => { P.brain = inp.value.trim(); saved.brain = P.brain; save(); stat.textContent = "…"; await checkBrain(); stat.textContent = P.canAsk ? "✅ " + u.brainOk : "⚠️ " + u.brainNo; } } });
    sheet.append(h("label", { class: "brain" }, h("span", { text: u.brain }), inp), h("div", { class: "row" }, sv, stat));
  }
  sheet.append(h("div", { class: "row" }, h("button", { class: "pill main", type: "button", text: u.close, on: { click: () => { closeOverlay(); if (me && screen === "home") screenHome(); } } })));
  ov.replaceChildren(sheet); sheet.querySelector("button").focus();
}

/* ---------- chrome, keys, start ---------- */
function paintChrome() {
  const u = me ? ui : window.UI[L];
  $("#title").textContent = F.title;
  $("#help").textContent = "? " + u.help; $("#hint").textContent = u.hint; $("#hint").hidden = P.kind !== "tv";
  $("#back").textContent = "← " + u.back; $("#parents").textContent = "⚙ " + u.parents;
  document.documentElement.lang = L;
}
/* remote control: arrows move between buttons, OK presses */
function moveFocus(dx, dy) {
  const scope = $("#overlay").hidden === false ? $("#overlay") : document;
  const els = [...scope.querySelectorAll("button:not([disabled]):not([hidden]),input:not([disabled])")].filter((e) => e.offsetParent !== null);
  if (!els.length) return;
  const cur = document.activeElement; if (!els.includes(cur)) { els[0].focus(); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestScore = 1e9;
  for (const e of els) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const along = dx ? (bx - ax) * dx : (by - ay) * dy, across = dx ? Math.abs(by - ay) : Math.abs(bx - ax);
    if (along <= 4) continue;
    const score = along + across * 2.2;
    if (score < bestScore) { bestScore = score; best = e; }
  }
  if (best) best.focus();
}
document.addEventListener("keydown", (ev) => {
  const k = ev.key, inInput = document.activeElement && document.activeElement.tagName === "INPUT";
  if (k === "ArrowLeft" || k === "ArrowRight") { if (inInput && document.activeElement.value) return; moveFocus(k === "ArrowLeft" ? -1 : 1, 0); ev.preventDefault(); }
  else if (k === "ArrowUp" || k === "ArrowDown") { moveFocus(0, k === "ArrowUp" ? -1 : 1); ev.preventDefault(); }
  else if (k === "Escape" || k === "GoBack" || k === "BrowserBack") { if (goBack()) ev.preventDefault(); }
});

function start() {
  const r = document.documentElement.style;
  r.setProperty("--accent", F.accent); r.setProperty("--on-accent", F.accentInk); r.setProperty("--ink", F.ink);
  r.setProperty("--card", F.card); r.setProperty("--line", F.line); r.setProperty("--tint", F.tint);
  document.body.dataset.friend = F.id; document.title = F.title;
  $("#scene").innerHTML = ART.scene; $("#figure").innerHTML = ART.figure;
  $("#back").addEventListener("click", () => goBack());
  $("#parents").addEventListener("click", openParents); $("#help").addEventListener("click", openGuide);
  document.body.dataset.tv = P.kind === "tv" ? "1" : "0";
  screenWho(true);
  if (P.kind === "tv" && !saved.guide) openGuide();
  bootPlatform().then(() => {
    if (SOLO && screen === "home" && P.kind === "tv") { const t = runTok; say(t, TT.hi(me.name)).catch(() => {}); return; } if (screen === "who" && P.kind === "tv") { const t = runTok; say(t, TT.who).catch(() => {}); } });
}
start();
})();
