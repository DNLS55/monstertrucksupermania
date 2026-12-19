// Time of day for Bangkok: the sun's real position for a date and hour in Bangkok,
// and a matching look (sky colours, light, fog, exposure, how "night" it is).
import * as THREE from 'three';

const LAT = 13.75 * Math.PI / 180; // Bangkok
const LON = 100.5; // degrees east; clocks run on UTC+7 (105° east)

/** Current hour in Bangkok (0–24, with fractions) and day of the year. */
export function bangkokNow(date = new Date()) {
  const ms = date.getTime() + 7 * 3600e3;
  const d = new Date(ms);
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  const start = Date.UTC(d.getUTCFullYear(), 0, 0);
  const doy = Math.floor((ms - start) / 86400e3);
  return { hour, doy };
}

/** Sun elevation and azimuth (radians; azimuth clockwise from north) for a Bangkok clock hour. */
export function sunPosition(hour, doy = 172) {
  const decl = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI / 365 * (doy + 10));
  const B = 2 * Math.PI / 365 * (doy - 81);
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // minutes
  const solar = hour + (4 * (LON - 105) + eot) / 60;
  const ha = (solar - 12) * 15 * Math.PI / 180;
  const sinE = Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(ha);
  const elev = Math.asin(sinE);
  let az = Math.atan2(-Math.sin(ha), Math.tan(decl) * Math.cos(LAT) - Math.sin(LAT) * Math.cos(ha));
  if (az < 0) az += 2 * Math.PI;
  return { elev, az };
}

// Looks keyed by sun elevation in degrees.
const KEYS = [
  { e: -16, top: '#02040e', mid: '#0b1232', bottom: '#33203f', fog: '#15162b', hs: '#5a6fae', hg: '#2c2030', hi: 0.62, sc: '#aebfff', si: 0.6, exp: 1.18, cloud: '#2a2b47', stars: 1 },
  { e: -7, top: '#0b1745', mid: '#353a78', bottom: '#b55a78', fog: '#3a3458', hs: '#6c7cbc', hg: '#3a2a3a', hi: 0.72, sc: '#aebfff', si: 0.45, exp: 1.12, cloud: '#6a5a8a', stars: 0.45 },
  { e: -1.5, top: '#2f4790', mid: '#ee8a62', bottom: '#ffb46a', fog: '#dc9a80', hs: '#9aa8d8', hg: '#6a4a40', hi: 0.9, sc: '#ff8a4a', si: 1.3, exp: 1.06, cloud: '#ff9a82', stars: 0 },
  { e: 6, top: '#4170c0', mid: '#f7b27a', bottom: '#ffd59a', fog: '#f0c8a0', hs: '#b8cbe8', hg: '#8a6e58', hi: 1.05, sc: '#ffae6a', si: 2.5, exp: 1.0, cloud: '#ffd0aa', stars: 0 },
  { e: 18, top: '#2d7ddf', mid: '#a6d0f2', bottom: '#efe2cc', fog: '#d6e1e8', hs: '#cfe0f5', hg: '#b09a80', hi: 1.25, sc: '#ffe6c4', si: 3.0, exp: 1.02, cloud: '#ffffff', stars: 0 },
  { e: 50, top: '#2f86e8', mid: '#8cc8f5', bottom: '#f3e6d0', fog: '#d9e6ee', hs: '#cfe8ff', hg: '#b7a588', hi: 1.35, sc: '#fff1d6', si: 3.2, exp: 1.05, cloud: '#ffffff', stars: 0 },
];
const COLS = ['top', 'mid', 'bottom', 'fog', 'hs', 'hg', 'sc', 'cloud'];
const NUMS = ['hi', 'si', 'exp', 'stars'];

/**
 * Full look for a Bangkok clock hour.
 * Returns sun and moon directions in world space (x east, y up, z south), colours,
 * intensities and `night` (0 by day … 1 at night) and `golden` (low warm sun).
 */
export function skyLook(hour, doy) {
  const { elev, az } = sunPosition(hour, doy);
  const ed = elev * 180 / Math.PI;
  let i = 0; while (i < KEYS.length - 2 && ed > KEYS[i + 1].e) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = THREE.MathUtils.clamp((ed - a.e) / (b.e - a.e), 0, 1);
  const out = { hour, elevDeg: ed };
  for (const k of COLS) out[k] = new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t);
  for (const k of NUMS) out[k] = a[k] + (b[k] - a[k]) * t;
  out.sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev)).normalize();
  // the moon: high in the opposite part of the sky (a pleasant, not astronomical, choice)
  out.moonDir = new THREE.Vector3(-out.sunDir.x * 0.6 + 0.2, 0.75, -out.sunDir.z * 0.6 + 0.35).normalize();
  out.night = THREE.MathUtils.smoothstep(-ed, -3, 8); // 0 above +3°, 1 below −8°
  out.golden = ed > -2 && ed < 14 ? 1 - Math.abs(ed - 4) / 10 : 0;
  // the light that casts shadows: the sun by day, the moon by night
  out.lightDir = ed > -3 ? out.sunDir.clone().setY(Math.max(out.sunDir.y, 0.12)).normalize() : out.moonDir.clone();
  return out;
}

/** Presets for the settings menu, by where the sun is (so "Sunset" is at sunset whatever the date). */
export const TIME_PRESETS = ['now', 'morning', 'midday', 'sunset', 'night'];
function hourForElevation(deg, doy, from, to) { // first hour in [from, to] where the sun crosses `deg`
  let prev = sunPosition(from, doy).elev * 180 / Math.PI;
  for (let h = from + 0.05; h <= to; h += 0.05) { const e = sunPosition(h, doy).elev * 180 / Math.PI; if ((prev - deg) * (e - deg) <= 0) return h; prev = e; }
  return (from + to) / 2;
}
export function resolveHour(setting) {
  const { hour, doy } = bangkokNow();
  if (setting === 'morning') return { hour: hourForElevation(24, doy, 5, 11), doy };
  if (setting === 'midday') return { hour: 12.4, doy };
  if (setting === 'sunset') return { hour: hourForElevation(2.5, doy, 15, 20), doy };
  if (setting === 'night') return { hour: 21.5, doy };
  return { hour, doy };
}

export const SKY_VERT = 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
export const SKY_FRAG = `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sun; uniform vec3 moon; uniform float stars; uniform float night; uniform float sunVis; varying vec3 vD;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
  void main(){
    vec3 d = normalize(vD); float h = d.y;
    vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h*1.6,0.0,1.0),0.7)) : bottom;
    c = mix(bottom, c, smoothstep(-0.02, 0.14, h));
    float s = max(dot(d, sun), 0.0);
    c += sunVis * (vec3(1.0,0.86,0.6)*pow(s,400.0)*4.0 + vec3(1.0,0.72,0.45)*pow(s,10.0)*0.35 + vec3(1.0,0.6,0.35)*pow(s,3.0)*0.12);
    float m = max(dot(d, moon), 0.0);
    c += night * (vec3(0.95,0.97,1.0)*smoothstep(0.99955,0.9997,m)*1.6 + vec3(0.5,0.6,0.9)*pow(m,60.0)*0.25);
    if (stars > 0.0 && h > 0.0) {
      vec2 g = vec2(atan(d.z, d.x), asin(h)) * 120.0; vec2 cell = floor(g); vec2 f = fract(g) - 0.5;
      float r = hash(cell); float tw = 0.6 + 0.4*sin(r*80.0);
      c += stars * step(0.985, r) * smoothstep(0.22, 0.0, length(f)) * tw * smoothstep(0.02, 0.3, h) * vec3(0.9,0.95,1.0) * 1.4;
    }
    gl_FragColor = vec4(c, 1.0);
  }`;
