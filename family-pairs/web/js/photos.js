/* Family Pairs – real family photos, kept private.
 *
 * The photos are never stored in the repository or the app in readable form. tools/add-photos.mjs
 * packs them into web/photos.enc, encrypted with AES-256-GCM under a family code. The TV asks for
 * the code once, keeps the derived key on the TV, and then shows the photos on the family cards.
 * Without the code the file is unreadable, and the game uses the drawn portraits instead.
 */
(function (JD) {
  'use strict';
  const KEY = 'fp.photokey';
  const P = JD.Photos = { state: 'none', imgs: {}, file: null }; // state: none | locked | on

  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toB64 = (u8) => btoa(String.fromCharCode.apply(null, Array.from(u8)));
  const subtle = () => (window.crypto && window.crypto.subtle) || null;

  P.normalise = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  async function keyFromCode(code) {
    const s = subtle();
    const base = await s.importKey('raw', new TextEncoder().encode(P.normalise(code)), 'PBKDF2', false, ['deriveKey']);
    return s.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(P.file.salt), iterations: P.file.iter },
      base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }

  async function openWith(key) {
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: b64(P.file.iv) }, key, b64(P.file.data));
    const map = JSON.parse(new TextDecoder().decode(plain));
    const ids = Object.keys(map);
    await Promise.all(ids.map((id) => new Promise((res) => {
      const im = new Image();
      im.onload = () => { P.imgs[id] = im; res(); };
      im.onerror = () => res();
      im.src = map[id];
    })));
    P.state = 'on';
    return ids.length;
  }

  /** Loads photos.enc if this version has one, and opens it with the key saved on this TV. */
  P.load = async function () {
    if (!subtle()) return;
    try {
      let r = await fetch('photos.enc', { cache: 'no-store' }).catch(() => null);
      if (!r || !r.ok) r = await fetch('photos.json', { cache: 'no-store' }).catch(() => null); // web copy
      if (!r || !r.ok) return;
      P.file = await r.json();
      P.state = 'locked';
      const saved = localStorage.getItem(KEY);
      if (saved) {
        const key = await subtle().importKey('raw', b64(saved), 'AES-GCM', false, ['decrypt']);
        await openWith(key);
      }
    } catch (e) {
      if (P.file) P.state = 'locked';
    }
  };

  /** Tries a family code; on success the photos switch on and the key is remembered on this TV. */
  P.unlock = async function (code) {
    if (!P.file) return false;
    try {
      const key = await keyFromCode(code);
      await openWith(key);
      const raw = new Uint8Array(await subtle().exportKey('raw', key));
      try { localStorage.setItem(KEY, toB64(raw)); } catch (e) { /* storage unavailable */ }
      return true;
    } catch (e) {
      return false;
    }
  };

  /** Forgets the photos on this TV (they come back with the code). */
  P.lock = function () {
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    P.imgs = {};
    P.state = P.file ? 'locked' : 'none';
  };
})(window.JD = window.JD || {});
