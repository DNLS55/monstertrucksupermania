// The opening: a fall from deep space onto the Earth, the Philippines, Manila Bay and the Manila Hotel.
// The planet is ray-traced in a single full-screen shader, in a frame centred on the hotel (east, north, up),
// so it stays precise from 40,000 km out to the last kilometre. Imagery is nested: a global day/night map,
// a NASA Blue/Black Marble tile of the Philippines, one of Manila Bay, and a street-light map of Manila
// rendered from OpenStreetMap data. On top: atmosphere, a typhoon, lightning inside the clouds, and a dive
// through the storm that ends at the hotel's driveway.
import * as THREE from '../vendor/three.module.js';
import * as A from './audio.js';

const D2R = Math.PI / 180;
const LAT0 = 14.5838 * D2R, LON0 = 120.9744 * D2R; // the Manila Hotel
const KM = 1 / 6371; // one kilometre in Earth radii
const SUN = new THREE.Vector3(-Math.cos(25 * D2R), 0.12, -Math.sin(25 * D2R)).normalize(); // set in the west, 25° below the horizon
const MOON = new THREE.Vector3(0.35, -0.25, 0.9).normalize();
const DUR = 37;

// keyframes of the fall: time (s), log10 altitude (Earth radii), ground offset east and north from the hotel (degrees)
const KEYS = [
  [0, Math.log10(6.2), 63.5, -7],
  [6, Math.log10(4.6), 50, 6],
  [12, Math.log10(1.7), 16, 2],
  [17, Math.log10(0.24), 2.4, -1.2],
  [22, Math.log10(0.03), 0.25, -0.22],
  [27, Math.log10(18 * KM), -0.045, -0.06],
  [30.5, Math.log10(6.5 * KM), -0.022, -0.03],
  [33, Math.log10(2.4 * KM), -0.008, -0.010],
  [37, Math.log10(1.6 * KM), -0.0048, -0.0060],
];
function catmull(p0, p1, p2, p3, t) { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }
function track(t) {
  t = Math.max(0, Math.min(DUR, t));
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const k0 = KEYS[Math.max(0, i - 1)], k1 = KEYS[i], k2 = KEYS[i + 1], k3 = KEYS[Math.min(KEYS.length - 1, i + 2)];
  const u = (t - k1[0]) / (k2[0] - k1[0]);
  const out = [];
  for (let j = 1; j < 4; j++) out.push(catmull(k0[j], k1[j], k2[j], k3[j], u));
  return { h: Math.pow(10, out[0]), e: out[1] * D2R, n: out[2] * D2R };
}
// a direction from the Earth's centre, given an angular offset east and north of the hotel
function dirFrom(e, n) {
  const a = Math.hypot(e, n); if (a < 1e-12) return new THREE.Vector3(0, 0, 1);
  const s = Math.sin(a) / a; return new THREE.Vector3(e * s, n * s, Math.cos(a));
}
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FS = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tDay, tLights, tClouds, tRegDay, tRegNight, tBayDay, tBayNight, tCity;
uniform vec3 uCam, uFwd, uRight, uUp; uniform float uTanX, uTanY, uCamC, uH, uTime, uLat0, uLon0;
uniform vec3 uSun, uMoon; uniform vec4 uBolt[3]; uniform float uDive, uRain, uBeacon, uPix, uFlash;
const float PI = 3.14159265;
const float KM = 1.0 / 6371.0;
const float CLOUD_TOP = 9.0 * KM, CLOUD_BASE = 3.2 * KM;

float hash2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
// fractal noise that stops adding octaves once they are finer than a pixel
float fbm(vec2 p, float foot){ float a = 0.5, s = 0.0, w = 1.0, n = 0.0;
  for (int i = 0; i < 11; i++){ float fade = clamp(1.5 - foot * w * 2.0, 0.0, 1.0); if (fade <= 0.0) break;
    s += a * vnoise(p * w) * fade; n += a * fade; a *= 0.52; w *= 2.03; p += vec2(17.1, 9.7); }
  return n > 0.0 ? s / n : 0.5; }

// sphere of radius 1 + r around (0,0,-1); the camera term c = |cam - centre|^2 - (1+r)^2 is passed in precise
float hitSphere(vec3 o, vec3 d, float c){
  vec3 oc = o + vec3(0.0, 0.0, 1.0); float b = dot(oc, d); float disc = b * b - c;
  if (disc < 0.0) return -1.0;
  float s = sqrt(disc);
  if (c > 0.0) { if (b > 0.0) return -1.0; return c / (-b + s); } // outside: the near hit, in a stable form
  return -b + s; // inside: the far hit
}
// latitude and longitude (radians) of a unit normal given in the hotel frame
vec2 latlon(vec3 n){
  float cl = cos(uLat0), sl = sin(uLat0);
  float y = n.y * cl + n.z * sl; float xr = -n.y * sl + n.z * cl;
  return vec2(atan(y, length(vec2(n.x, xr))), uLon0 + atan(n.x, xr));
}
vec3 texEq(sampler2D t, vec2 ll){
  float u1 = ll.y / (2.0 * PI) + 0.5; float u = fract(u1); float v = ll.x / PI + 0.5;
  float u2 = fract(u1 + 0.5) - 0.5; // a copy without the seam, for the mip level
  vec2 dx = vec2(dFdx(u2), dFdx(v)), dy = vec2(dFdy(u2), dFdy(v));
  return textureGrad(t, vec2(u, v), dx, dy).rgb;
}
// a tile covering lat a.x..a.y, lon a.z..a.w (degrees); w = weight with soft edges
vec3 tile(sampler2D t, vec2 ll, vec4 a, out float w){
  vec2 deg = ll * 57.29578;
  vec2 uv = vec2((deg.y - a.z) / (a.w - a.z), (deg.x - a.x) / (a.y - a.x));
  vec2 e = min(uv, 1.0 - uv); w = smoothstep(0.0, 0.12, min(e.x, e.y));
  return w > 0.0 ? texture(t, uv).rgb : vec3(0.0);
}

// city light as seen diffused through cloud: the night tiles at a coarse mip level
vec3 lightsBlur(vec2 ll){
  vec2 deg = ll * 57.29578; vec3 c = vec3(0.0);
  vec2 uv = vec2((deg.y - 114.0) / 18.0, (deg.x - 4.0) / 18.0);
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) c = texture(tRegNight, uv, 3.0).rgb;
  uv = vec2((deg.y - 120.3) / 1.2, (deg.x - 13.9) / 1.2);
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) c = mix(c, texture(tBayNight, uv, 4.0).rgb, 0.8);
  return c;
}
// the ground: day colour, night lights, moonlight
vec3 ground(vec3 n, vec2 ll, vec3 p, float dist){
  float sunL = dot(n, uSun);
  float day = smoothstep(-0.12, 0.18, sunL);
  vec3 dayC = texEq(tDay, ll); vec3 lights = texEq(tLights, ll);
  float w;
  vec3 rd = tile(tRegDay, ll, vec4(4.0, 22.0, 114.0, 132.0), w); dayC = mix(dayC, rd, w * 0.85);
  vec3 rn = tile(tRegNight, ll, vec4(4.0, 22.0, 114.0, 132.0), w); lights = mix(lights, rn * 1.2, w);
  vec3 bd = tile(tBayDay, ll, vec4(13.9, 15.1, 120.3, 121.5), w); dayC = mix(dayC, bd, w);
  vec3 bn = tile(tBayNight, ll, vec4(13.9, 15.1, 120.3, 121.5), w); lights = mix(lights, bn, w * smoothstep(0.12, 0.02, uH));
  // the street map: scaled so its local average matches the satellite's, so no seam shows where it begins
  vec2 deg = ll * 57.29578;
  vec2 cuv = vec2((deg.y - 120.955) / 0.05, (deg.x - 14.555) / 0.05);
  vec2 ce = min(cuv, 1.0 - cuv); float cw = smoothstep(0.0, 0.3, min(ce.x, ce.y)) * smoothstep(0.006, 0.0012, uH);
  if (cw > 0.0) {
    vec3 cn = texture(tCity, cuv).rgb; float cAvg = dot(texture(tCity, cuv, 7.0).rgb, vec3(0.33));
    float sAvg = dot(lights, vec3(0.33));
    lights = mix(lights, cn * clamp(sAvg / max(cAvg, 0.03), 0.3, 1.4) * 0.6, cw);
  }
  // oceans glint under the moon
  float water = smoothstep(0.08, 0.02, dayC.r + dayC.g * 0.3 - dayC.b * 0.4);
  vec3 c = dayC * max(sunL, 0.0) * 2.6 * day;
  float moon = max(dot(n, uMoon), 0.0);
  c += dayC * moon * 0.05 * vec3(0.6, 0.75, 1.0) * (1.0 - day);
  vec3 lc = lights * vec3(1.1, 0.88, 0.62);
  c += lc * 1.25 * (1.0 - day);
  return c;
}

// the storm: a typhoon east of Luzon whose outer bands sweep over Manila, scattered thunderstorms,
// and a towering cell right above the hotel. The noise is twisted around the eye, so the cloud streams
// along curved arms instead of sitting in blobs.
float stormDensity(vec2 km, float foot){
  vec2 eye = vec2(520.0, 190.0);
  vec2 q = km - eye; float r = length(q);
  float twist = 2.6 * log(1.0 + r / 60.0) - uTime * 0.03;
  float cs = cos(twist), sn = sin(twist);
  vec2 rq = mat2(cs, -sn, sn, cs) * q;
  // stretch along the direction of flow, so the arms streak
  vec2 tq = vec2(rq.x, rq.y * 2.2) * 0.008;
  float n = fbm(tq + 4.0, foot * 0.008 * 2.2);
  float body = smoothstep(1300.0, 350.0, r);
  float arms = smoothstep(0.38, 0.72, n + body * 0.32 - 0.08) * smoothstep(1500.0, 200.0, r);
  float eyewall = smoothstep(35.0, 70.0, r) * smoothstep(160.0, 80.0, r);
  float eyeHole = smoothstep(20.0, 40.0, r);
  // scattered convection over the islands and sea
  vec2 wp = km * 0.012; wp += (vec2(fbm(wp * 0.5 + 1.0, foot * 0.006), fbm(wp * 0.5 + 6.0, foot * 0.006)) - 0.5) * 2.2;
  float conv = smoothstep(0.56, 0.8, fbm(wp, foot * 0.012));
  // the cell above Manila, with crisp edges at close range
  vec2 cp = km + vec2(3.0, -2.0);
  float cell = smoothstep(26.0, 6.0, length(cp) * (0.8 + 0.4 * fbm(cp * 0.08, foot * 0.08)));
  float d = max(max(arms, eyewall), max(conv * 0.8, cell));
  d *= 0.75 + 0.5 * fbm(km * 0.05 + 20.0, foot * 0.05);
  return clamp(d * eyeHole * 1.25, 0.0, 1.0);
}
vec3 boltLight(vec2 km){
  vec3 l = vec3(0.0);
  for (int i = 0; i < 3; i++){ vec4 b = uBolt[i]; if (b.z <= 0.0) continue;
    vec2 d = km - b.xy; l += vec3(0.65, 0.78, 1.0) * b.z * exp(-dot(d, d) / (b.w * b.w)); }
  return l;
}

vec3 stars(vec3 d){
  vec3 c = vec3(0.0);
  for (int L = 0; L < 2; L++){
    float sc = L == 0 ? 160.0 : 380.0; vec3 p = d * sc; vec3 id = floor(p);
    float h = hash3(id); if (h > 0.82) {
      vec3 sp = id + 0.5 + (vec3(hash3(id + 3.1), hash3(id + 7.7), hash3(id + 1.3)) - 0.5) * 0.7;
      float r = length(p - sp); float b = pow(hash3(id + 9.2), 6.0) * (L == 0 ? 6.0 : 2.5);
      vec3 tint = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash3(id + 4.4));
      c += tint * b * exp(-r * r * 30.0) * (0.8 + 0.2 * sin(uTime * 3.0 + h * 50.0)); }
  }
  // a faint band of the galaxy
  vec3 gp = normalize(vec3(0.3, 0.9, -0.3)); float g = 1.0 - abs(dot(d, gp));
  c += vec3(0.5, 0.45, 0.6) * pow(g, 8.0) * 0.06 * (0.4 + fbm(d.xy * 6.0 + d.z * 3.0, 0.0));
  return c;
}

// single scattering through a thin atmosphere shell, eight steps; enough for the limb, the terminator and haze
vec3 atmosphere(vec3 o, vec3 d, float tEnd){
  const float RA = 0.012, HS = 0.0013;
  vec3 oc = o + vec3(0.0, 0.0, 1.0);
  float b = dot(oc, d); float c = dot(oc, oc) - (1.0 + RA) * (1.0 + RA);
  float disc = b * b - c; if (disc < 0.0) return vec3(0.0);
  float s = sqrt(disc); float t0 = max(0.0, -b - s), t1 = -b + s;
  if (tEnd > 0.0) t1 = min(t1, tEnd); if (t1 <= t0) return vec3(0.0);
  vec3 sum = vec3(0.0); float dt = (t1 - t0) / 8.0; float od = 0.0;
  vec3 beta = vec3(0.18, 0.42, 1.0);
  for (int i = 0; i < 8; i++){
    vec3 x = oc + d * (t0 + dt * (float(i) + 0.5)); float r = length(x); float alt = max(r - 1.0, 0.0);
    float rho = exp(-alt / HS); od += rho * dt;
    vec3 nx = x / r; float mu = dot(nx, uSun);
    float lit = smoothstep(-0.18, 0.1, mu);
    vec3 sunCol = mix(vec3(1.0, 0.35, 0.12), vec3(1.0), smoothstep(-0.05, 0.3, mu));
    sum += rho * dt * lit * sunCol * exp(-od * 400.0 * beta);
  }
  float cosT = dot(d, uSun); float phase = 0.75 * (1.0 + cosT * cosT) + 1.2 * pow(max(cosT, 0.0), 40.0);
  return sum * beta * phase * 950.0;
}

void main(){
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 d = normalize(uFwd + uRight * ndc.x * uTanX + uUp * ndc.y * uTanY);
  vec3 col = vec3(0.0);
  float tG = hitSphere(uCam, d, uCamC);
  float hk = uH / KM; // camera altitude in km
  if (tG > 0.0) {
    vec3 p = uCam + d * tG; vec3 n = normalize(p + vec3(0.0, 0.0, 1.0));
    vec2 ll = latlon(n);
    col = ground(n, ll, p, tG);
    // clouds: the global layer, and the storm near Manila (both on a shell 9 km up)
    float cT = (1.0 + CLOUD_TOP); float cC = dot(uCam + vec3(0,0,1), uCam + vec3(0,0,1)) - cT * cT;
    float tc = uH > CLOUD_TOP ? hitSphere(uCam, d, cC) : -1.0;
    if (tc > 0.0) {
      vec3 pc = uCam + d * tc; vec3 nc = normalize(pc + vec3(0.0, 0.0, 1.0)); vec2 llc = latlon(nc);
      vec2 km = vec2(llc.y - uLon0, llc.x - uLat0) * vec2(cos(uLat0), 1.0) * 6371.0;
      float foot = tc * 6371.0 * uPix; // km per pixel at the cloud
      float region = smoothstep(2600.0, 1800.0, length(km));
      float g = 0.0;
      if (region < 1.0) { vec2 wl = llc + (vec2(fbm(km * 0.004, foot * 0.004), fbm(km * 0.004 + 5.0, foot * 0.004)) - 0.5) * 0.02;
        g = smoothstep(0.2, 0.8, texEq(tClouds, wl).r) * (0.7 + 0.6 * fbm(km * 0.02 + 9.0, foot * 0.02)); }
      float st = region > 0.0 ? stormDensity(km, foot) : 0.0;
      float dens = clamp(mix(g * 0.85, st, region), 0.0, 1.0);
      float sunL = dot(nc, uSun); float day = smoothstep(-0.12, 0.18, sunL);
      vec3 cl = vec3(1.0) * max(sunL, 0.0) * 2.8 * day + vec3(0.09, 0.11, 0.16) * max(dot(nc, uMoon), 0.0) * (1.0 - day) * 0.5;
      // the tops are lumpy: fake relief from the noise slope, and lights glowing through from below
      float relief = fbm(km * 0.09 + 11.0, foot * 0.09);
      cl *= 0.75 + relief * 0.5;
      cl += boltLight(km) * (0.5 + relief) * 2.5;
      cl += min(lightsBlur(llc), vec3(0.6)) * vec3(1.0, 0.62, 0.35) * 0.2 * (1.0 - day) * (0.6 + relief * 0.6); // city light diffusing up through the cloud
      col = mix(col, cl, dens * 0.97);
    }
    // below the cloud deck: haze lit orange by the city, and a beacon over the hotel
    if (uH < CLOUD_BASE * 1.3) {
      float distKm = tG * 6371.0;
      vec3 haze = vec3(0.09, 0.055, 0.035) + uFlash * vec3(0.5, 0.6, 0.8);
      col = mix(col, haze, 1.0 - exp(-distKm / 7.0));
      vec2 pk = p.xy * 6371.0; float r = length(pk);
      float ph = fract(uTime * 0.45); float ring = exp(-pow((r - ph * 0.55 - 0.03) / 0.018, 2.0)) * (1.0 - ph);
      col += vec3(1.0, 0.78, 0.5) * (ring * 1.2 + exp(-r * r / 0.0008) * 3.0) * uBeacon;
    }
  } else {
    col = stars(d);
    float sd = dot(d, uSun);
    col += vec3(1.0, 0.92, 0.8) * (smoothstep(0.99997, 0.99999, sd) * 60.0 + pow(max(sd, 0.0), 6000.0) * 3.0 + pow(max(sd, 0.0), 300.0) * 0.12);
  }
  col += atmosphere(uCam, d, tG);
  // inside the storm cloud: a dark, rushing volume, lit by lightning and, lower down, by the city
  if (uDive > 0.0) {
    float dens = 0.0; vec3 ck = uCam * 6371.0;
    for (int i = 0; i < 5; i++){
      float s = 0.04 * pow(2.4, float(i));
      vec3 q = ck + d * s;
      dens += (vnoise3(q * 2.2) * 0.55 + vnoise3(q * 6.1 + 7.0) * 0.3 + vnoise3(q * 15.0 + 3.0) * 0.15) * s;
    }
    float lit = 1.0 - exp(-dens * 2.0);
    vec3 cc = vec3(0.022, 0.026, 0.034) * (0.6 + lit) + vec3(0.55, 0.65, 0.85) * uFlash * (0.4 + lit * 1.4) + vec3(0.12, 0.06, 0.025) * smoothstep(6.5, 3.2, hk) * (0.3 + lit) * (0.5 - d.z * 0.5);
    col = mix(col, cc, clamp(uDive * (0.75 + lit * 0.3), 0.0, 1.0));
  }
  // rain streaks once below the cloud
  if (uRain > 0.0) {
    vec2 sp = vec2(vUv.x * 90.0 + vUv.y * 9.0, vUv.y * 4.0 + uTime * 7.0);
    float s = vnoise(vec2(sp.x, sp.y * 0.6)) * vnoise(vec2(sp.x * 1.7, sp.y + 3.0));
    col += vec3(0.5, 0.55, 0.65) * smoothstep(0.55, 0.8, s) * 0.08 * uRain;
  }
  col += vec3(0.6, 0.7, 0.9) * uFlash * 0.05;
  gl_FragColor = vec4(col, 1.0);
}`;

const FILES = { tDay: 'day.jpg', tLights: 'lights.jpg', tClouds: 'clouds.jpg', tRegDay: 'reg_day.jpg', tRegNight: 'reg_night.jpg', tBayDay: 'bay_day.jpg', tBayNight: 'bay_night.jpg', tCity: 'city.jpg' };
let texPromise = null;
// start fetching the imagery early (called at boot) so the opening starts without a pause
export function preloadOpening(renderer) {
  if (texPromise) return texPromise;
  const L = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texPromise = Promise.all(Object.entries(FILES).map(([k, f]) => new Promise((res) => {
    L.load('assets/earth/' + f, (t) => {
      t.colorSpace = k === 'tClouds' ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      t.anisotropy = aniso; t.wrapS = k === 'tDay' || k === 'tLights' || k === 'tClouds' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
      res([k, t]);
    }, undefined, () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; res([k, t]); });
  }))).then((list) => Object.fromEntries(list));
  return texPromise;
}

const CAPTIONS = [
  { from: 3.5, to: 10, k: 'THIRD PLANET FROM THE SUN', v: 'EARTH', c: '' },
  { from: 12, to: 17.5, k: 'REPUBLIC OF THE', v: 'PHILIPPINES', c: '' },
  { from: 19, to: 25, k: 'NATIONAL CAPITAL REGION · TYPHOON SIGNAL NO. 3', v: 'MANILA', c: '' },
  { from: 27.5, to: 36, k: 'ONE RIZAL PARK · SINCE 1912', v: 'THE MANILA HOTEL', c: 'Tonight, nobody checks out.' },
];

export class Opening {
  constructor(game, input, glyph) {
    this.g = game; this.input = input; this.glyph = glyph;
    this.t = 0; this.done = false; this.ready = false; this.flash = 0; this.bolts = [];
    this.cues = new Set();
    this.el = document.getElementById('intro');
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.scene = new THREE.Scene();
    const u = {
      uCam: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() },
      uTanX: { value: 1 }, uTanY: { value: 1 }, uCamC: { value: 1 }, uH: { value: 1 }, uTime: { value: 0 }, uLat0: { value: LAT0 }, uLon0: { value: LON0 },
      uSun: { value: SUN }, uMoon: { value: MOON }, uBolt: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      uDive: { value: 0 }, uRain: { value: 0 }, uBeacon: { value: 0 }, uPix: { value: 0.001 }, uFlash: { value: 0 },
    };
    for (const k of Object.keys(FILES)) u[k] = { value: null };
    this.mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); m.frustumCulled = false; this.scene.add(m);
  }

  async start(onDone) {
    this.onDone = onDone;
    const tex = await preloadOpening(this.g.renderer);
    for (const [k, t] of Object.entries(tex)) this.mat.uniforms[k].value = t;
    const P = this.g.post.comp.uniforms;
    this.saved = { exp: P.uExposure.value, vig: P.uVig.value, sat: P.uSat.value, grade: P.uGrade.value.clone(), grain: P.uGrain.value };
    P.uExposure.value = 1.0; P.uSat.value = 1.0; P.uGrade.value.set(1, 1, 1); P.uFlash.value = 0; P.uHurt.value = 0; P.uGrain.value = 0.035; P.uFade.value = 0;
    this.el.innerHTML = `<div class="bars"></div><div class="cap"><div class="k"></div><div class="v"></div><div class="c"></div></div>
      <div class="hud"></div><div class="skip">${this.glyph('a')} Skip</div>
      <div class="cred">Earth imagery: NASA Blue Marble and Black Marble · Manila street map: © OpenStreetMap contributors</div>`;
    this.cap = this.el.querySelector('.cap'); this.hud = this.el.querySelector('.hud');
    this.el.classList.remove('hidden');
    // a ray-traced planet is heavy: render it a little below full resolution (the image is soft anyway)
    this.g.post.setSize(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, Math.min(this.g.post.scale, 0.75));
    this.g.renderer.compile(this.scene, this.cam);
    this.ready = true; this.t = 0;
    A.stopMusic(); A.setRain('off'); A.setDrone('none');
    A.sfx('pad', { dur: 20, vol: 0.2, notes: [55, 82.4, 110, 164.8, 207.7, 246.9] });
    const fade = document.getElementById('fade'); fade.style.transition = 'opacity 2.5s'; fade.style.opacity = '0';
  }

  cue(name, at, fn) { if (this.t >= at && !this.cues.has(name)) { this.cues.add(name); fn(); } }

  update(dt, inp) {
    if (!this.ready || this.done) return;
    this.t += dt;
    const t = this.t;
    if (t > 1.2 && (inp.pressed.a || inp.pressed.start || inp.pressed.b || inp.pressed.back || inp.pressed.cross)) { this.finish(true); return; }
    // sound cues
    this.cue('pad2', 11, () => A.sfx('pad', { dur: 16, vol: 0.18, notes: [49, 73.4, 98, 146.8, 185, 220] }));
    this.cue('whoosh1', 15.5, () => A.sfx('whoosh', { dur: 2.4, vol: 0.4 }));
    this.cue('rain', 19, () => A.setRain('out'));
    this.cue('riser', 22.5, () => A.sfx('riser', { dur: 8, vol: 0.42 }));
    this.cue('whoosh2', 28.6, () => A.sfx('whoosh', { dur: 2.2, vol: 0.7 }));
    this.cue('boom', 31, () => { A.sfx('boom', { vol: 0.9 }); A.sfx('thunder', { vol: 1 }); this.strike(0, 0, 3, 1); this.flash = 1; });
    this.cue('drone', 31.2, () => A.setDrone('dread'));
    this.cue('end', DUR - 1.6, () => { const f = document.getElementById('fade'); f.style.transition = 'opacity 1.5s'; f.style.opacity = '1'; });
    if (t >= DUR) { this.finish(false); return; }

    // lightning: from space it lights patches of cloud; inside the storm it flashes the whole sky
    if (t > 14 && Math.random() < dt * (t > 24 ? 0.9 : 1.2)) {
      const near = t > 24;
      const r = near ? 3 + Math.random() * 25 : 30 + Math.random() * 500, a = Math.random() * Math.PI * 2;
      const x = Math.cos(a) * r + (near ? 0 : 300), y = Math.sin(a) * r + (near ? 0 : 100);
      this.strike(x, y, near ? 3 + Math.random() * 6 : 15 + Math.random() * 40, 0.6 + Math.random());
      if (t > 26) { this.flash = Math.max(this.flash, 0.35 + Math.random() * 0.4); if (Math.random() < 0.6) A.sfx('thunder', { delay: 0.3 + Math.random() * 1.2, vol: 0.7 }); }
    }
    for (const b of this.bolts) { b.age += dt; }
    this.bolts = this.bolts.filter((b) => b.age < 0.5);
    this.flash = Math.max(0, this.flash - dt * 4);

    // the camera
    const k = track(t);
    const h = k.h;
    const ground = dirFrom(k.e, k.n); // unit, from the centre
    const centre = new THREE.Vector3(0, 0, -1);
    const pos = ground.clone().multiplyScalar(1 + h).add(centre);
    // look at the centre of the Earth while far away, then at the hotel, then just ahead of it
    const w = ss(Math.log10(1.2), Math.log10(0.05), Math.log10(h));
    const hotel = new THREE.Vector3(0, 0, 0);
    const target = centre.clone().lerp(hotel, w);
    // a final, gentle push towards the hotel and the bay behind it
    if (h < 0.002) target.add(new THREE.Vector3(0.0, 0.08 * KM, 0).multiplyScalar(ss(0.002, 0.0003, h)));
    // precise forward: the difference of two nearby points, in double precision
    const fwd = target.clone().sub(pos).normalize();
    // early on, aim a little off-centre so the planet sits to one side, as in a film
    if (t < 13) { const off = (1 - ss(6, 13, t)) * 0.1; const side = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize(); fwd.addScaledVector(side, -off).normalize(); }
    const roll = (1 - ss(0, 30, t)) * 0.5 - 0.12;
    let up = new THREE.Vector3(0, 1, 0);
    if (h < 0.5) up = new THREE.Vector3(0, 1, 0).lerp(ground, 0.0);
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    right.applyAxisAngle(fwd, roll); up.applyAxisAngle(fwd, roll);
    // a little shake inside the storm
    if (h < 12 * KM && h > 2.6 * KM) { const s = 0.004 * ss(12 * KM, 7 * KM, h); fwd.addScaledVector(right, (Math.random() - 0.5) * s).addScaledVector(up, (Math.random() - 0.5) * s).normalize(); }

    const fov = (34 + ss(18, 30, t) * 18 - ss(31, 37, t) * 6 + (t > 31 ? Math.max(0, 1 - (t - 31) * 1.5) * 10 : 0)) * D2R;
    const aspect = innerWidth / innerHeight;
    const U = this.mat.uniforms;
    U.uCam.value.copy(pos); U.uFwd.value.copy(fwd); U.uRight.value.copy(right); U.uUp.value.copy(up);
    U.uTanY.value = Math.tan(fov / 2); U.uTanX.value = U.uTanY.value * aspect;
    // |cam - centre|^2 - 1, without cancellation: (1+h)^2 - 1 = 2h + h^2
    U.uCamC.value = 2 * h + h * h;
    U.uH.value = h; U.uTime.value = t;
    U.uPix.value = 2 * U.uTanY.value / (innerHeight * this.g.post.scale);
    const hk = h / KM;
    U.uDive.value = ss(10, 8.2, hk) * ss(2.2, 3.4, hk);
    U.uRain.value = ss(4, 2.6, hk);
    U.uBeacon.value = ss(4, 2.2, hk);
    U.uFlash.value = this.flash;
    for (let i = 0; i < 3; i++) { const b = this.bolts[i]; const v = U.uBolt.value[i]; if (b) { const e = b.age; const f = (e < 0.06 || (e > 0.14 && e < 0.22) || (e > 0.3 && e < 0.34)) ? 1 : 0.15; v.set(b.x, b.y, b.i * f * Math.max(0, 1 - e * 2), b.r); } else v.set(0, 0, 0, 1); }
    const P = this.g.post.comp.uniforms;
    P.uExposure.value = 1.0 + ss(16, 26, t) * 0.25;
    P.uVig.value = 0.75;

    // captions and the instrument readout
    let cur = null; for (const c of CAPTIONS) if (t >= c.from && t < c.to) cur = c;
    if (cur !== this.curCap) {
      this.curCap = cur;
      if (cur) { this.cap.querySelector('.k').textContent = cur.k; this.cap.querySelector('.v').textContent = cur.v; this.cap.querySelector('.c').textContent = cur.c; this.cap.classList.add('on'); }
      else this.cap.classList.remove('on');
    }
    if (cur && cur.v === 'PHILIPPINES') this.cap.querySelector('.c').textContent = '14.58° N  ·  120.97° E';
    if (cur && cur.v === 'MANILA') this.cap.querySelector('.c').textContent = `Local time 01:${String(12 + Math.floor((t - 19) / 3)).padStart(2, '0')}  ·  Winds 150 km/h`;
    this.hudT = (this.hudT || 0) - dt;
    if (this.hudT <= 0) {
      this.hudT = 0.08;
      const lat = (LAT0 + k.n) / D2R, lon = (LON0 + k.e / Math.cos(LAT0)) / D2R;
      const alt = h * 6371;
      const altS = alt >= 100 ? Math.round(alt).toLocaleString('en-GB') + ' km' : alt.toFixed(2) + ' km';
      const fmt = (v, p, n) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? p : n}`;
      this.hud.innerHTML = `ALTITUDE ${altS}<br>${fmt(lat, 'N', 'S')}<br>${fmt(((lon + 540) % 360) - 180, 'E', 'W')}`;
    }
  }

  strike(x, y, r, i) { this.bolts.unshift({ x, y, r, i, age: 0 }); this.bolts.length = Math.min(this.bolts.length, 3); }

  render() {
    if (!this.ready) { this.g.renderer.setRenderTarget(null); this.g.renderer.clear(); return; }
    this.g.post.render(this.scene, this.cam, this.t);
  }

  finish(skipped) {
    if (this.done) return;
    this.done = true;
    this.el.classList.add('hidden'); this.el.innerHTML = '';
    const P = this.g.post.comp.uniforms;
    P.uVig.value = this.saved.vig; P.uSat.value = this.saved.sat; P.uGrade.value.copy(this.saved.grade); P.uGrain.value = this.saved.grain; P.uFlash.value = 0;
    if (skipped) A.sfx('cancel');
    const f = document.getElementById('fade'); f.style.transition = 'none'; f.style.opacity = '1';
    this.onDone && this.onDone(skipped);
  }
}
