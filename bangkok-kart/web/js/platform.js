// Platform layer: Android TV app (window.TV bridge + local server) or a plain browser.
export const isTV = typeof window.TV !== 'undefined';

export function exitApp() {
  if (isTV && window.TV.exit) window.TV.exit();
}

export async function tvInfo() {
  if (!isTV) return null;
  try { return JSON.parse(window.TV.info()); } catch { return null; }
}

export const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem('bk.' + key); return v == null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('bk.' + key, JSON.stringify(value)); } catch (e) { console.warn('store', e); }
  },
};
