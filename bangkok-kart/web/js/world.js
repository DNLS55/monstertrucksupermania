// Builds the 3D Bangkok scene for one course from its OpenStreetMap-derived JSON.
import * as THREE from 'three';
import * as T from './tex.js';
import { skyLook, SKY_VERT, SKY_FRAG } from './sky.js';
import { bake } from './bake.js';

const PASTEL = ['#f6d6a8', '#f2b5a0', '#b8e0d2', '#f7e3af', '#d6e2f0', '#f4c2c2', '#ececec', '#c9e4ca', '#ffd6a5', '#e2ece9', '#fde2e4', '#cddafd'];
const CONDO = ['#f1ede4', '#e9eef2', '#f3e9dc', '#dfe7ec', '#f5f0e6'];
const GLASS = ['#9fc4d8', '#8fb3c9', '#a9d2e0', '#93b8c4', '#b3cde0'];

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Concatenate non-indexed geometries (position, normal, uv, color) into one.
function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3);
    else col.fill(1, o * 3, (o + c) * 3);
    o += c;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  m.computeBoundingSphere();
  return m;
}
function tint(g, color) {
  g = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function place(g, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m); return g;
}
function shapeOf(poly) { // course (x,z) -> Shape in (x,-z) so rotateX(-PI/2) puts it back
  const s = new THREE.Shape(); poly.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); return s;
}
function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length]; a += x1 * z2 - x2 * z1; } return a / 2; }

// Ribbon along the track between lateral offsets a..b (right positive), at height y.
function ribbon(track, a, b, y, vScale, uFrom = 0, uTo = 1, yb = y) {
  const n = track.closed ? track.n + 1 : track.n;
  const pos = [], uv = [], idx = [];
  for (let k = 0; k < n; k++) {
    const i = k % track.n, rx = -track.tz[i], rz = track.tx[i];
    // average normal with previous for smooth joins
    const p = track.idx(i - 1); const prx = -track.tz[p], prz = track.tx[p];
    let nx = (rx + prx), nz = (rz + prz); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const sc = 1 / Math.max(0.5, nx * rx + nz * rz);
    const x = track.x[i], z = track.z[i], v = (k < track.n ? track.s[i] : track.length) / vScale;
    pos.push(x + nx * a * sc, y, z + nz * a * sc, x + nx * b * sc, yb, z + nz * b * sc);
    uv.push(uFrom, v, uTo, v);
    if (k > 0) { const q = (k - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // flip if facing down
  if (g.attributes.normal.array[1] < 0 && y === yb) { idx.reverse(); g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}

export function buildWorld(course, track, opts) {
  const scene = new THREE.Scene();
  const R = rng(course.id.length * 131 + 7);
  const theme = course.theme;
  const half = course.half;
  const shadowsOn = opts.shadows;

  // ---- bounds
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const [x, z] of course.path) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, ext = Math.max(maxX - minX, maxZ - minZ) / 2 + 700;

  // ---- sky (colours, sun, moon and stars follow the time of day: see setTime)
  const skyGeo = new THREE.SphereGeometry(3000, 32, 16);
  const skyUniforms = () => ({ top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, moon: { value: new THREE.Vector3(0, 1, 0) }, stars: { value: 0 }, night: { value: 0 }, sunVis: { value: 1 } });
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms(), vertexShader: SKY_VERT, fragmentShader: SKY_FRAG });
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);
  scene.fog = new THREE.Fog('#d9e6ee', 180, 1300);

  // environment map from the sky (gives cars and glass real reflections); rebuilt when the time changes
  const envMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms(), vertexShader: SKY_VERT, fragmentShader: SKY_FRAG });
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(skyGeo, envMat));
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(2500, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#9b9383' })); envGround.position.y = -40; envScene.add(envGround);
  // one generator for the life of the world: making a new one compiles its shaders again, which
  // caused a visible stutter every few minutes as the Bangkok sky changed
  let envRT = null; const pmrem = new THREE.PMREMGenerator(opts.renderer);
  const rebuildEnv = () => {
    const old = envRT; envRT = pmrem.fromScene(envScene, 0.02); scene.environment = envRT.texture;
    if (old) old.dispose();
  };

  // clouds
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    const m = new THREE.SpriteMaterial({ map: T.cloudTexture(i + 3), transparent: true, depthWrite: false, fog: false, opacity: 0.95 });
    const s = new THREE.Sprite(m); const a = R() * Math.PI * 2, d = 900 + R() * 900;
    s.position.set(cx + Math.cos(a) * d, 180 + R() * 260, cz + Math.sin(a) * d); s.scale.set(380 + R() * 300, 150 + R() * 90, 1);
    scene.add(s); clouds.push(m);
  }

  // ---- lights
  const hemi = new THREE.HemisphereLight('#cfe8ff', '#b7a588', 1.35); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 3.2);
  const lightDir = new THREE.Vector3(-0.45, 0.62, 0.64).normalize();
  sun.position.copy(lightDir).multiplyScalar(300);
  if (shadowsOn) {
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 10; sc.far = 800;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  }
  scene.add(sun); scene.add(sun.target);

  // ---- ground
  const gTex = T.pavingTexture(2); gTex.repeat.set(ext / 3, ext / 3);
  const baseCol = theme === 'park' ? '#d1cbbd' : '#c8c1b4';
  const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(ext * 2, ext * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: gTex, color: baseCol, roughness: 0.95 }));
  groundMesh.position.set(cx, -0.04, cz); groundMesh.receiveShadow = shadowsOn; scene.add(groundMesh);
  // far ground (beyond the city) fades into the haze
  const far = new THREE.Mesh(new THREE.RingGeometry(ext * 0.98, 3000, 32, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b9b5a8', roughness: 1 }));
  far.position.set(cx, -0.08, cz); scene.add(far);

  const grassTex = T.grassTexture(); grassTex.repeat.set(1 / 8, 1 / 8);
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, color: '#ffffff' });
  const greens = [];
  for (const poly of course.green) { if (poly.length >= 3) greens.push(new THREE.ShapeGeometry(shapeOf(poly)).rotateX(-Math.PI / 2).toNonIndexed()); }
  if (theme === 'park') { // the park lawn itself: a big offset around the circuit interior
    const outer = []; for (let i = 0; i < track.n; i += 2) outer.push([track.x[i], track.z[i]]);
    greens.push(new THREE.ShapeGeometry(shapeOf(outer)).rotateX(-Math.PI / 2).toNonIndexed());
  }
  if (greens.length) {
    const gm = new THREE.Mesh(merge(greens.map((g) => { g.deleteAttribute('color'); return g; })), grassMat);
    gm.position.y = 0.03; gm.receiveShadow = shadowsOn; scene.add(gm);
  }
  const waterTex = T.waterTexture(); waterTex.repeat.set(1 / 14, 1 / 14);
  const waterMat = new THREE.MeshStandardMaterial({ map: waterTex, color: '#7cc7e0', roughness: 0.08, metalness: 0.2, envMapIntensity: 1.4 });
  const waters = course.water.filter((p) => p.length >= 3).map((p) => new THREE.ShapeGeometry(shapeOf(p)).rotateX(-Math.PI / 2).toNonIndexed());
  if (waters.length) { const wm = new THREE.Mesh(merge(waters), waterMat); wm.position.y = 0.06; scene.add(wm); }

  // ---- road
  const roadKind = theme === 'park' ? 'park' : theme === 'market' ? 'market' : 'city';
  const roadMat = new THREE.MeshStandardMaterial({ map: T.roadTexture(roadKind), roughness: 0.82, metalness: 0.0 });
  const road = new THREE.Mesh(ribbon(track, -half, half, 0.08, half * 2 * 2), roadMat);
  road.receiveShadow = shadowsOn; scene.add(road);
  const kerbMat = new THREE.MeshStandardMaterial({ map: T.kerbTexture(), roughness: 0.6 });
  for (const sgn of [-1, 1]) {
    const k = new THREE.Mesh(ribbon(track, sgn * half, sgn * (half + 0.9), 0.16, 4, 0, 1), kerbMat); k.receiveShadow = shadowsOn; scene.add(k);
  }
  const sideMat = theme === 'park' ? grassMat : new THREE.MeshStandardMaterial({ map: T.pavingTexture(7), color: '#e9e2d4', roughness: 0.9 });
  if (theme !== 'park') sideMat.map.repeat.set(1, 1);
  for (const sgn of [-1, 1]) {
    const sw = new THREE.Mesh(ribbon(track, sgn * (half + 0.9), sgn * (half + 5.5), 0.2, 4, 0, 1.2), sideMat); sw.receiveShadow = shadowsOn; scene.add(sw);
  }

  // start / finish markings and gantries
  const startS = course.type === 'circuit' ? 0 : 60;
  const finishS = course.type === 'circuit' ? 0 : track.length - 40;
  const checker = T.checkerTexture(10);
  const addLine = (s) => {
    const p = track.at(s); const g = new THREE.PlaneGeometry(half * 2, 3).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7 }));
    m.position.set(p.x, 0.12, p.z); m.rotation.y = Math.atan2(p.tx, p.tz); m.receiveShadow = shadowsOn; scene.add(m);
    scene.add(gantry(p, half, course.type === 'circuit' || s > 100 ? 'FINISH' : 'START'));
  };
  addLine(finishS); if (course.type !== 'circuit') addLine(startS);

  // ---- buildings
  const groups = { shop: [], condo: [], tower: [], roofs: [] };
  const signSpots = [];
  for (const b of course.buildings) {
    const poly = polyArea(b.p) < 0 ? b.p : [...b.p].reverse();
    const h = b.h;
    let cls = h >= 48 ? 'tower' : h >= 20 || b.k === 'mall' ? 'condo' : 'shop';
    const shape = shapeOf(poly);
    let g;
    try { g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }); } catch { continue; }
    g.rotateX(-Math.PI / 2);
    g = g.toNonIndexed();
    const color = cls === 'tower' ? GLASS[(R() * GLASS.length) | 0] : cls === 'condo' ? CONDO[(R() * CONDO.length) | 0] : (b.k === 'temple' ? '#fff3c4' : PASTEL[(R() * PASTEL.length) | 0]);
    // split caps (normal.y != 0) from walls; rescale UVs into texture space
    const pos = g.attributes.position.array, nor = g.attributes.normal.array, uv = g.attributes.uv.array;
    const wall = [], roofP = [], wallN = [], roofN = [], wallUV = [], roofUV = [];
    const us = cls === 'tower' ? 1 / 26 : cls === 'condo' ? 1 / 13 : 1 / 7.5, vs = cls === 'tower' ? 1 / 30 : cls === 'condo' ? 1 / 13 : 1 / 7.5;
    for (let i = 0; i < pos.length / 3; i++) {
      const ny = nor[i * 3 + 1];
      if (Math.abs(ny) > 0.5) { if (ny > 0) { roofP.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); roofN.push(0, 1, 0); roofUV.push(pos[i * 3] / 20, pos[i * 3 + 2] / 20); } }
      else {
        wall.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); wallN.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
        wallUV.push(uv[i * 2] * us, pos[i * 3 + 1] * vs);
      }
    }
    const mk = (p, n, u) => { const x = new THREE.BufferGeometry(); x.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); x.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); x.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return x; };
    // UV u for walls from ExtrudeGeometry runs along x or z; make it continuous by using edge length instead
    const wg = mk(wall, wallN, wallUV);
    fixWallU(wg, us);
    groups[cls].push(tint(wg, color));
    const roofColor = cls === 'shop' ? ['#b4553d', '#9c9a93', '#c56a3f', '#8c8a84'][(R() * 4) | 0] : '#b7b4ad';
    groups.roofs.push(tint(mk(roofP, roofN, roofUV), roofColor));
    // remember façades facing the road for shop signs
    if (cls !== 'tower' && h < 40) signSpots.push({ poly, h });
  }
  const mats = {
    shop: new THREE.MeshStandardMaterial({ map: T.facadeSet('shop').map, emissive: '#ffffff', emissiveMap: T.facadeSet('shop').emissiveMap, emissiveIntensity: 0, vertexColors: true, roughness: 0.85 }),
    condo: new THREE.MeshStandardMaterial({ map: T.facadeSet('condo').map, emissive: '#ffffff', emissiveMap: T.facadeSet('condo').emissiveMap, emissiveIntensity: 0, vertexColors: true, roughness: 0.7 }),
    tower: new THREE.MeshStandardMaterial({ map: T.facadeSet('tower').map, emissive: '#ffffff', emissiveMap: T.facadeSet('tower').emissiveMap, emissiveIntensity: 0, vertexColors: true, roughness: 0.12, metalness: 0.65, envMapIntensity: 1.6 }),
    roofs: new THREE.MeshStandardMaterial({ map: T.roofTexture(), vertexColors: true, roughness: 0.95 }),
  };
  const windowMats = [mats.shop, mats.condo, mats.tower];
  for (const k of Object.keys(groups)) {
    if (!groups[k].length) continue;
    const m = new THREE.Mesh(merge(groups[k]), mats[k]); m.castShadow = shadowsOn && k !== 'roofs'; m.receiveShadow = shadowsOn; scene.add(m);
  }

  // ---- distant skyline ring for depth
  {
    const geo = []; const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    for (let i = 0; i < 160; i++) {
      const a = R() * Math.PI * 2, d = ext * (0.85 + R() * 0.4), h = 30 + R() * R() * 220, w = 20 + R() * 40;
      const g = box.clone(); place(g, cx + Math.cos(a) * d, h / 2, cz + Math.sin(a) * d, R() * 3, w, h, w * (0.6 + R() * 0.8));
      geo.push(tint(g, ['#c9d6df', '#d8dfe4', '#bfcdd6', '#e0e3e3'][(R() * 4) | 0]));
    }
    const ft = T.facadeSet('tower'); const fm = ft.map.clone(), fe = ft.emissiveMap.clone(); fm.repeat.set(0.05, 0.05); fe.repeat.set(0.05, 0.05);
    const distMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2, map: fm, emissive: '#ffffff', emissiveMap: fe, emissiveIntensity: 0 });
    // box UVs are 0..1 per face: scale them to roughly one texture tile per 26 m
    const mg = merge(geo); const pa = mg.attributes.position.array, na = mg.attributes.normal.array, ua = mg.attributes.uv.array;
    for (let i = 0; i < ua.length / 2; i++) { const nx = Math.abs(na[i * 3]), ny = Math.abs(na[i * 3 + 1]); ua[i * 2] = (nx > 0.5 ? pa[i * 3 + 2] : pa[i * 3]) / 26 * 20; ua[i * 2 + 1] = ny > 0.5 ? 0 : pa[i * 3 + 1] / 30 * 20; }
    scene.add(new THREE.Mesh(mg, distMat)); windowMats.push(distMat);
  }

  // ---- shop signs on façades near the road (the Bangkok look)
  addSigns(scene, course, track, signSpots, R, theme);

  // ---- street furniture: lamps and trees
  const lampsNight = addStreetLife(scene, course, track, R, theme, shadowsOn);

  // ---- elevated skytrain
  const anim = [];
  addSkytrain(scene, course, track, anim, shadowsOn);

  // ---- landmarks
  addLandmarks(scene, course, track, anim, R);

  // barriers at the ends of a point-to-point course
  if (course.type !== 'circuit') {
    for (const s of [2, track.length - 2]) {
      const p = track.at(s); const g = new THREE.Group();
      for (let i = -half - 3; i <= half + 3; i += 2.2) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(2, 1.1, 0.9), new THREE.MeshStandardMaterial({ color: (Math.round(i / 2.2) % 2) ? '#e63946' : '#ffffff', roughness: 0.4 }));
        b.position.set(i, 0.55, 0); g.add(b);
      }
      g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(p.tx, p.tz); scene.add(g);
    }
  }

  // everything that glows (signs, billboards, lanterns, gantry banners) glows brighter after dark
  const glowMats = [];
  scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) if (m.emissiveIntensity > 0 && !windowMats.includes(m)) glowMats.push([m, m.emissiveIntensity]); });

  // merge the static scenery into one mesh per material (same picture, far fewer draw calls)
  bake(scene, [sky]);

  const world = {
    scene, sun, anim, startS, finishS, night: 0, exposure: 1.05, look: null,
    dispose() { pmrem.dispose(); if (envRT) envRT.dispose(); envScene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); },
    setTime(hour, doy) {
      const L = skyLook(hour, doy);
      const prev = world.look; world.look = L; world.night = L.night; world.exposure = L.exp;
      for (const u of [skyMat.uniforms, envMat.uniforms]) {
        u.top.value.copy(L.top); u.mid.value.copy(L.mid); u.bottom.value.copy(L.bottom);
        u.sun.value.copy(L.sunDir); u.moon.value.copy(L.moonDir); u.stars.value = L.stars; u.night.value = L.night;
        u.sunVis.value = THREE.MathUtils.smoothstep(L.elevDeg, -3, 1);
      }
      envGround.material.color.set('#9b9383').multiplyScalar(0.15 + 0.85 * (1 - L.night));
      scene.fog.color.copy(L.fog);
      hemi.color.copy(L.hs); hemi.groundColor.copy(L.hg); hemi.intensity = L.hi;
      sun.color.copy(L.sc); sun.intensity = L.si; lightDir.copy(L.lightDir);
      for (const m of clouds) { m.color.copy(L.cloud); m.opacity = 0.95 - 0.45 * L.night; }
      for (const m of windowMats) m.emissiveIntensity = 1.25 * L.night;
      for (const [m, base] of glowMats) m.emissiveIntensity = base * (1 + 2.4 * L.night);
      lampsNight(L.night);
      roadMat.roughness = 0.82 - 0.3 * L.night; // a little wet-looking sheen at night
      if (!prev || Math.abs(prev.elevDeg - L.elevDeg) > 0.75 || Math.abs(prev.night - L.night) > 0.02) rebuildEnv();
    },
    update(t, focus) {
      waterTex.offset.set(t * 0.01, t * 0.006);
      if (focus) { sun.position.set(focus.x + lightDir.x * 300, lightDir.y * 300, focus.z + lightDir.z * 300); sun.target.position.set(focus.x, 0, focus.z); }
      for (const a of anim) a(t);
      sky.position.set(focus ? focus.x : 0, 0, focus ? focus.z : 0);
    },
  };
  world.setTime(opts.hour ?? 12.5, opts.doy ?? 172);
  return world;
}

function fixWallU(g, us) {
  // ExtrudeGeometry side UVs use x or z depending on wall direction; use wall length so windows don't stretch.
  const p = g.attributes.position.array, uv = g.attributes.uv.array;
  for (let tri = 0; tri < p.length / 9; tri++) {
    // each quad side = 2 triangles sharing the wall direction; compute horizontal direction from the triangle
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let k = 0; k < 3; k++) { const i = tri * 9 + k * 3; minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]); minz = Math.min(minz, p[i + 2]); maxz = Math.max(maxz, p[i + 2]); }
    const dx = maxx - minx, dz = maxz - minz, l = Math.hypot(dx, dz) || 1;
    for (let k = 0; k < 3; k++) {
      const i = tri * 9 + k * 3;
      const along = ((p[i] - minx) * dx + (p[i + 2] - minz) * dz) / l;
      uv[(tri * 3 + k) * 2] = along * us;
    }
  }
}

function gantry(p, half, label) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.3, metalness: 0.4 });
  for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 9, 12), postMat); post.position.set(s * (half + 2), 4.5, 0); post.castShadow = true; g.add(post); }
  const bannerTex = T.signTexture(label === 'START' ? 'BANGKOK GRAND PRIX  •  START' : 'BANGKOK GRAND PRIX  •  FINISH', { bg: '#14213d', fg: '#ffd23f', border: '#e63946', w: 1024, h: 128 });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 5, 1.8, 0.4), [postMat, postMat, postMat, postMat, new THREE.MeshStandardMaterial({ map: bannerTex, emissive: '#ffffff', emissiveMap: bannerTex, emissiveIntensity: 0.35 }), new THREE.MeshStandardMaterial({ map: bannerTex, emissive: '#ffffff', emissiveMap: bannerTex, emissiveIntensity: 0.35 })]);
  banner.position.y = 8.6; g.add(banner);
  const chk = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 5, 0.6, 0.42), new THREE.MeshStandardMaterial({ map: T.checkerTexture(16) })); chk.position.y = 7.4; g.add(chk);
  // little flags
  const cols = ['#e63946', '#ffd23f', '#2bb673', '#1d7bf2', '#ff6fb5'];
  for (let i = 0; i < 14; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 3), new THREE.MeshStandardMaterial({ color: cols[i % 5] }));
    f.position.set(-half - 2 + (i / 13) * (half * 2 + 4), 6.8, 0); f.rotation.x = Math.PI; g.add(f);
  }
  g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(p.tx, p.tz) + Math.PI;
  return g;
}

const SIGN_WORDS = {
  city: ['ร้านอาหาร', 'NOODLES', 'ก๋วยเตี๋ยว', 'MASSAGE', 'ส้มตำ', 'COFFEE', 'PHARMACY', 'ข้าวมันไก่', 'MANGO', 'โรตี', '7 DAYS', 'TAILOR', 'ผัดไทย', 'JUICE', 'ICE CREAM', 'SOI'],
  chinatown: ['金行', 'ทอง', '飯店', '燕窩', 'ร้านทอง', '海鮮', '粥', '茶', '福', '鴻發', '金', '酒家', 'เยาวราช', '魚翅', 'ห้างทอง', '大'],
  market: ['ตลาด', 'VINTAGE', 'ART', 'มะพร้าว', 'PLANTS', 'ของเล่น', 'T-SHIRTS', 'COCONUT', 'ผ้าไทย', 'LAMPS', 'ของฝาก', 'CERAMICS', 'ชา', 'BAGS', 'ICE', 'POTS'],
  park: ['สวนลุมพินี', 'น้ำ', 'JOG', 'ICE', 'COCONUT', 'TEA', 'ร้านค้า', 'KIOSK', 'ชา', 'น้ำผลไม้', 'PARK', 'CAFÉ', 'ไอศกรีม', 'BIKE', 'MAP', 'INFO'],
};
const SIGN_COLORS = [['#d4202b', '#ffe680'], ['#ffd23f', '#a4161a'], ['#1d3557', '#f1faee'], ['#2a9d8f', '#ffffff'], ['#ef476f', '#fff3b0'], ['#06d6a0', '#073b4c'], ['#f77f00', '#ffffff'], ['#3a0ca3', '#fcbf49']];

function signAtlas(theme) {
  const [c, g] = T.canvas(1024, 1024);
  const words = SIGN_WORDS[theme] || SIGN_WORDS.city;
  for (let i = 0; i < 16; i++) {
    const vertical = theme === 'chinatown' && i % 2 === 0;
    const [bg, fg] = SIGN_COLORS[i % SIGN_COLORS.length];
    const t = T.signTexture(words[i], { bg, fg, border: fg, vertical, w: 256, h: 256 }).image;
    g.drawImage(t, (i % 4) * 256, (i / 4 | 0) * 256);
  }
  return T.toTexture(c);
}

function addSigns(scene, course, track, spots, R, theme) {
  const atlas = signAtlas(theme);
  const geos = [];
  const proj = {};
  const maxSigns = theme === 'chinatown' ? 260 : theme === 'royal' ? 40 : 160;
  for (const sp of spots) {
    if (geos.length >= maxSigns) break;
    // façade edge nearest to the track
    let best = null;
    for (let i = 0; i < sp.poly.length; i++) {
      const [x1, z1] = sp.poly[i], [x2, z2] = sp.poly[(i + 1) % sp.poly.length];
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 3) continue;
      track.project(mx, mz, -1, proj);
      const d = Math.abs(proj.lat);
      if (d < course.half + 16 && (!best || d < best.d)) best = { d, mx, mz, x1, z1, x2, z2, len, side: Math.sign(proj.lat), tx: proj.tx, tz: proj.tz };
    }
    if (!best || R() < 0.25) continue;
    const cell = (R() * 16) | 0, u0 = (cell % 4) / 4, v0 = 1 - ((cell / 4 | 0) + 1) / 4;
    const vertical = theme === 'chinatown' && cell % 2 === 0;
    const w = vertical ? 1.6 : Math.min(best.len * 0.8, 5), h = vertical ? 5 : 1.6;
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv.array; for (let i = 0; i < uv.length; i += 2) { uv[i] = u0 + uv[i] * 0.25; uv[i + 1] = v0 + uv[i + 1] * 0.25; }
    // face toward the road (away from building)
    const ex = best.x2 - best.x1, ez = best.z2 - best.z1; let nx = ez, nz = -ex; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
    const toRoadX = -best.side * -best.tz, toRoadZ = -best.side * best.tx;
    if (nx * toRoadX + nz * toRoadZ < 0) { nx = -nx; nz = -nz; }
    let gg;
    if (vertical) { // perpendicular blade sign sticking out over the pavement (Yaowarat style)
      gg = g.clone(); const ry = Math.atan2(ex, ez) + Math.PI / 2;
      place(gg, best.mx + nx * 1.2, 5.5 + R() * Math.min(6, sp.h - 6), best.mz + nz * 1.2, Math.atan2(ex, ez) - Math.PI / 2 + Math.PI / 2, 1, 1, 1);
      gg.rotateY(0); geos.push(tintSign(gg));
      const back = g.clone(); place(back, best.mx + nx * 1.2, 0, best.mz + nz * 1.2, 0); // (backside covered by double-sided material)
    } else {
      gg = g; place(gg, best.mx + nx * 0.15, 3.6 + R() * 1.2, best.mz + nz * 0.15, Math.atan2(nx, nz));
      geos.push(tintSign(gg));
    }
  }
  if (!geos.length) return;
  const m = new THREE.Mesh(merge(geos), new THREE.MeshStandardMaterial({ map: atlas, emissive: '#ffffff', emissiveMap: atlas, emissiveIntensity: theme === 'chinatown' ? 0.55 : 0.25, side: THREE.DoubleSide, roughness: 0.5 }));
  scene.add(m);
}
function tintSign(g) { return tint(g, '#ffffff'); }

function addStreetLife(scene, course, track, R, theme, shadowsOn) {
  const half = course.half;
  // lamp posts
  const lamps = [];
  const poleG = new THREE.CylinderGeometry(0.12, 0.16, 8, 6).translate(0, 4, 0);
  const armG = new THREE.BoxGeometry(0.15, 0.15, 2.4).translate(0, 7.9, -1.1);
  const headG = new THREE.BoxGeometry(0.5, 0.25, 0.9).translate(0, 7.8, -2.2);
  const lampG = merge([tint(poleG.toNonIndexed(), '#6c757d'), tint(armG.toNonIndexed(), '#6c757d'), tint(headG.toNonIndexed(), '#f8f9fa')]);
  const spacing = theme === 'park' ? 45 : 32;
  const p = {};
  for (let s = 10; s < track.length - 5; s += spacing) for (const side of [-1, 1]) {
    track.at(s + (side > 0 ? spacing / 2 : 0), side * (half + 2.2), p);
    lamps.push([p.x, p.z, Math.atan2(p.tx, p.tz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2)]);
  }
  const lampMesh = new THREE.InstancedMesh(lampG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 }), lamps.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  lamps.forEach(([x, z, ry], i) => { lampMesh.setMatrixAt(i, m4.compose(v.set(x, 0, z), q.setFromEuler(e.set(0, ry, 0)), one)); });
  lampMesh.castShadow = shadowsOn; scene.add(lampMesh);
  // after dark: glowing lamp heads (camera-facing glow) and warm pools of light on the road
  const glowPos = new Float32Array(lamps.length * 3), poolG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolG, new THREE.MeshBasicMaterial({ map: T.radialTexture('rgba(255,214,150,1)', 'rgba(255,170,80,0)'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4 }), lamps.length);
  lamps.forEach(([x, z, ry], i) => {
    const hx = x - Math.sin(ry) * 2.2, hz = z - Math.cos(ry) * 2.2;
    glowPos.set([hx, 7.55, hz], i * 3);
    pools.setMatrixAt(i, m4.compose(v.set(hx, 0.24, hz), q.identity(), new THREE.Vector3(17, 1, 17)));
  });
  const glowGeo = new THREE.BufferGeometry(); glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  const glow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ map: T.radialTexture('rgba(255,236,200,1)', 'rgba(255,190,110,0)'), size: 5.5, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.frustumCulled = false; pools.frustumCulled = false; pools.renderOrder = 2;
  scene.add(glow, pools);
  // trees: rain trees (round crowns) in parks and on pavements, palms in the city
  const trees = [];
  const addTree = (x, z, s) => trees.push([x, z, s]);
  const treeSpacing = theme === 'park' ? 14 : theme === 'chatuchak' ? 30 : 24;
  for (let s = 5; s < track.length - 5; s += treeSpacing) for (const side of [-1, 1]) {
    if (R() < (theme === 'chinatown' ? 0.85 : 0.35)) continue;
    track.at(s + R() * 6, side * (half + 4 + R() * (theme === 'park' ? 18 : 1.2)), p); addTree(p.x, p.z, 0.8 + R() * 0.6);
  }
  // trees inside green areas
  const greenPolys = course.green.slice(0, 400);
  for (const poly of greenPolys) {
    let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
    for (const [x, z] of poly) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
    const area = Math.abs(polyArea(poly)); const count = Math.min(theme === 'park' ? 160 : 30, area / 260 | 0);
    for (let k = 0; k < count; k++) {
      const x = minx + R() * (maxx - minx), z = minz + R() * (maxz - minz);
      if (!inPoly(x, z, poly)) continue;
      track.project(x, z, -1, p); if (Math.abs(p.lat) < half + 3) continue;
      if (course.water.some((w) => inPoly(x, z, w))) continue;
      addTree(x, z, 0.9 + R() * 0.9);
    }
  }
  const trunkG = new THREE.CylinderGeometry(0.25, 0.4, 4, 6).translate(0, 2, 0);
  const crownG = new THREE.IcosahedronGeometry(3.2, 1).scale(1.25, 0.8, 1.25).translate(0, 5.6, 0);
  // jitter crown vertices for a natural look
  const cp = crownG.attributes.position; for (let i = 0; i < cp.count; i++) cp.setXYZ(i, cp.getX(i) * (0.9 + R() * 0.2), cp.getY(i) + (R() - 0.5) * 0.5, cp.getZ(i) * (0.9 + R() * 0.2));
  crownG.computeVertexNormals();
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 1 }), trees.length);
  const crowns = new THREE.InstancedMesh(crownG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), trees.length);
  const col = new THREE.Color();
  trees.forEach(([x, z, s], i) => {
    m4.compose(v.set(x, 0, z), q.setFromEuler(e.set(0, R() * 6, 0)), new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(i, m4); crowns.setMatrixAt(i, m4);
    crowns.setColorAt(i, col.setHSL(0.25 + R() * 0.08, 0.55 + R() * 0.2, 0.32 + R() * 0.12));
  });
  trunks.castShadow = crowns.castShadow = shadowsOn; crowns.receiveShadow = shadowsOn;
  scene.add(trunks, crowns);

  // parked tuk-tuks and food carts along the pavement
  const tuk = tukTukGeometry();
  const carts = [];
  for (let s = 40; s < track.length - 40; s += theme === 'chinatown' ? 26 : 55) {
    const side = R() < 0.5 ? -1 : 1; track.at(s, side * (half + 3.6), p);
    carts.push([p.x, p.z, Math.atan2(p.tx, p.tz), R()]);
  }
  const tm = new THREE.InstancedMesh(tuk, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2 }), carts.length);
  carts.forEach(([x, z, ry], i) => tm.setMatrixAt(i, m4.compose(v.set(x, 0, z), q.setFromEuler(e.set(0, ry, 0)), one)));
  tm.castShadow = shadowsOn; scene.add(tm);

  // umbrellas for the market and Chinatown street food
  if (theme === 'market' || theme === 'chinatown' || theme === 'park') {
    const um = []; const cols = ['#e63946', '#ffd23f', '#2bb673', '#1d7bf2', '#ff6fb5', '#f77f00'];
    for (let s = 15; s < track.length - 10; s += theme === 'market' ? 9 : 22) {
      const side = R() < 0.5 ? -1 : 1; track.at(s, side * (half + 5 + R() * 3), p);
      const cone = new THREE.ConeGeometry(1.8, 0.8, 8).translate(0, 2.6, 0).toNonIndexed();
      const pole = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 4).translate(0, 1.3, 0).toNonIndexed();
      const table = new THREE.BoxGeometry(1.4, 0.8, 0.8).translate(0, 0.4, 0).toNonIndexed();
      for (const [g, c] of [[cone, cols[(R() * cols.length) | 0]], [pole, '#dddddd'], [table, '#8d6e63']]) { place(g, p.x, 0, p.z, R() * 3); um.push(tint(g, c)); }
    }
    if (um.length) { const mm = new THREE.Mesh(merge(um), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })); mm.castShadow = shadowsOn; scene.add(mm); }
  }
  return (n) => { glow.material.opacity = n; glow.visible = pools.visible = n > 0.01; pools.material.opacity = 0.6 * n; };
}

function tukTukGeometry() {
  const parts = [];
  const body = new THREE.BoxGeometry(1.4, 0.9, 2.6).translate(0, 0.75, 0).toNonIndexed(); parts.push(tint(body, '#1d7bf2'));
  const roof = new THREE.BoxGeometry(1.5, 0.12, 2.4).translate(0, 2.05, -0.15).toNonIndexed(); parts.push(tint(roof, '#ffd23f'));
  for (const [x, z] of [[-0.68, -1.1], [0.68, -1.1], [-0.68, 0.4], [0.68, 0.4]]) { const post = new THREE.CylinderGeometry(0.04, 0.04, 0.9, 4).translate(x, 1.6, z).toNonIndexed(); parts.push(tint(post, '#c0c0c0')); }
  const nose = new THREE.BoxGeometry(0.7, 0.7, 0.6).translate(0, 0.9, 1.5).toNonIndexed(); parts.push(tint(nose, '#1d7bf2'));
  const seat = new THREE.BoxGeometry(1.2, 0.3, 0.8).translate(0, 1.3, -0.7).toNonIndexed(); parts.push(tint(seat, '#e63946'));
  for (const [x, z] of [[-0.62, -0.9], [0.62, -0.9], [0, 1.5]]) { const w = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10).rotateZ(Math.PI / 2).translate(x, 0.32, z).toNonIndexed(); parts.push(tint(w, '#1b1b1b')); }
  return merge(parts);
}

function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// Elevated BTS-style skytrain: OSM viaducts plus the known stretches over Sukhumvit and Silom.
function addSkytrain(scene, course, track, anim, shadowsOn) {
  const lines = course.rail.map((l) => l.map(([x, z]) => new THREE.Vector2(x, z)));
  const half = course.half;
  const p = {};
  const over = { sukhumvit: [0, 1], silom: [0, 0.48] }[course.id];
  if (over) {
    const l = [];
    for (let s = over[0] * track.length; s <= over[1] * track.length; s += 8) { track.at(s, 0, p); l.push(new THREE.Vector2(p.x, p.z)); }
    lines.push(l);
  }
  if (!lines.length) return;
  const H = 12.5;
  const deck = [], piers = [];
  const deckMatCol = '#e4e1da';
  for (const l of lines) {
    if (l.length < 2) continue;
    for (let i = 0; i < l.length - 1; i++) {
      const a = l[i], b = l[i + 1], len = a.distanceTo(b); if (len < 0.5) continue;
      const g = new THREE.BoxGeometry(9.5, 1.6, len + 0.3).toNonIndexed();
      place(g, (a.x + b.x) / 2, H, (a.y + b.y) / 2, Math.atan2(b.x - a.x, b.y - a.y)); deck.push(tint(g, deckMatCol));
      const st = new THREE.BoxGeometry(9.6, 0.5, len + 0.3).toNonIndexed(); place(st, (a.x + b.x) / 2, H + 1.05, (a.y + b.y) / 2, Math.atan2(b.x - a.x, b.y - a.y)); deck.push(tint(st, '#2bb673'));
    }
    // piers every ~30 m; a portal frame where a pier would stand in the racing line
    let acc = 0;
    for (let i = 0; i < l.length - 1; i++) {
      const a = l[i], b = l[i + 1]; acc += a.distanceTo(b); if (acc < 30) continue; acc = 0;
      track.project(a.x, a.y, -1, p);
      if (Math.abs(p.lat) < half + 3) {
        for (const sgn of [-1, 1]) { const g = new THREE.CylinderGeometry(0.9, 1.1, H, 10).toNonIndexed(); place(g, p.cx + -p.tz * sgn * (half + 3), H / 2, p.cz + p.tx * sgn * (half + 3)); piers.push(tint(g, '#d9d6cf')); }
        const beam = new THREE.BoxGeometry((half + 3) * 2 + 2, 1.4, 1.8).toNonIndexed(); place(beam, p.cx, H - 1.4, p.cz, Math.atan2(p.tx, p.tz) + Math.PI / 2); piers.push(tint(beam, '#d9d6cf'));
      } else { const g = new THREE.CylinderGeometry(1.1, 1.3, H, 10).toNonIndexed(); place(g, a.x, H / 2, a.y); piers.push(tint(g, '#d9d6cf')); }
    }
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const dm = new THREE.Mesh(merge(deck), mat); dm.castShadow = shadowsOn; dm.receiveShadow = shadowsOn; scene.add(dm);
  if (piers.length) { const pm = new THREE.Mesh(merge(piers), mat); pm.castShadow = shadowsOn; scene.add(pm); }

  // a train running along the longest line
  const line = lines.reduce((a, b) => (pathLen(b) > pathLen(a) ? b : a));
  const L = pathLen(line); if (L < 120) return;
  const cars = [];
  const carGeo = merge([tint(new THREE.BoxGeometry(3.1, 3.2, 20).translate(0, 1.6, 0).toNonIndexed(), '#f4f4f2'), tint(new THREE.BoxGeometry(3.15, 0.5, 20.05).translate(0, 1.0, 0).toNonIndexed(), '#2bb673'), tint(new THREE.BoxGeometry(3.15, 0.9, 19).translate(0, 2.3, 0).toNonIndexed(), '#2b3a55')]);
  const carMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.3 });
  for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(carGeo, carMat); c.castShadow = shadowsOn; c.userData.dynamic = true; scene.add(c); cars.push(c); }
  const pt = (s) => { s = Math.max(0, Math.min(L, s)); let acc = 0; for (let i = 0; i < line.length - 1; i++) { const d = line[i].distanceTo(line[i + 1]); if (acc + d >= s) { const t = (s - acc) / d; return [line[i].x + (line[i + 1].x - line[i].x) * t, line[i].y + (line[i + 1].y - line[i].y) * t, Math.atan2(line[i + 1].x - line[i].x, line[i + 1].y - line[i].y)]; } acc += d; } const e = line[line.length - 1]; return [e.x, e.y, 0]; };
  anim.push((t) => {
    const cyc = (t * 16) % (2 * (L + 200)); const dir = cyc < L + 200 ? 1 : -1; const s0 = dir > 0 ? cyc - 100 : 2 * (L + 200) - cyc - 100;
    cars.forEach((c, i) => { const [x, z, a] = pt(s0 - dir * i * 20.5); c.position.set(x + Math.cos(a) * 2.3 * dir, H + 1.3, z - Math.sin(a) * 2.3 * dir); c.rotation.y = a; });
  });
}
function pathLen(l) { let s = 0; for (let i = 0; i < l.length - 1; i++) s += l[i].distanceTo(l[i + 1]); return s; }

function addLandmarks(scene, course, track, anim, R) {
  const p = {};
  if (course.id === 'yaowarat') { // Chinatown gate near Odeon Circle, at the start
    track.at(35, 0, p); scene.add(chineseGate(p, course.half));
    // red lanterns strung across the road
    const lan = [];
    for (let s = 80; s < track.length - 60; s += 40) {
      for (let k = -3; k <= 3; k++) { track.at(s, k * (course.half / 3.5), p); const g = new THREE.SphereGeometry(0.45, 10, 8).scale(1, 1.25, 1).toNonIndexed(); place(g, p.x, 7.2 - Math.abs(k) * -0.15, p.z); lan.push(tint(g, '#e5383b')); }
    }
    scene.add(new THREE.Mesh(merge(lan), new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ff2a2a', emissiveIntensity: 0.6, roughness: 0.4 })));
  }
  if (course.id === 'chatuchak') { // the market's clock tower at the centre
    let x = 0, z = 0; for (let i = 0; i < track.n; i++) { x += track.x[i]; z += track.z[i]; } x /= track.n; z /= track.n;
    scene.add(clockTower(x, z));
  }
  if (course.id === 'lumpini') { // swan pedal boats on the lake and friendly monitor lizards
    const lakes = [...course.water].sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a))).slice(0, 2);
    for (const lake of lakes) {
      let cx = 0, cz = 0; lake.forEach(([x, z]) => { cx += x; cz += z; }); cx /= lake.length; cz /= lake.length;
      for (let i = 0; i < 7; i++) {
        const boat = swanBoat(['#ffffff', '#ffd23f', '#ff8fab', '#4cc9f0'][i % 4]);
        const r0 = 15 + R() * 40, a0 = R() * 6, sp = 0.03 + R() * 0.03;
        boat.userData.dynamic = true; scene.add(boat);
        anim.push((t) => { const a = a0 + t * sp; const x = cx + Math.cos(a) * r0, z = cz + Math.sin(a) * r0 * 0.7; boat.position.set(x, 0.1 + Math.sin(t * 2 + a0) * 0.05, z); boat.rotation.y = -a; });
      }
    }
    for (let i = 0; i < 10; i++) {
      const liz = lizard(); const s = R() * track.length, side = R() < 0.5 ? -1 : 1, off = course.half + 7 + R() * 14;
      liz.userData.dynamic = true; scene.add(liz);
      anim.push((t) => { const ss = s + Math.sin(t * 0.08 + i) * 6; track.at(ss, side * off, p); liz.position.set(p.x, 0, p.z); liz.rotation.y = Math.atan2(p.tx, p.tz) + (Math.cos(t * 0.08 + i) > 0 ? 0 : Math.PI); });
    }
  }
  if (course.id === 'siam' || course.id === 'sukhumvit' || course.id === 'silom') { // giant video billboards
    for (let k = 0; k < 6; k++) {
      const s = (k + 0.5) / 6 * track.length; const side = k % 2 ? -1 : 1; track.at(s, side * (course.half + 9), p);
      const tex = billboardTexture(k); const b = new THREE.Mesh(new THREE.PlaneGeometry(16, 9), new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.7 }));
      b.position.set(p.x, 18, p.z); b.rotation.y = Math.atan2(p.tx, p.tz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2); scene.add(b);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(16.8, 9.8, 0.6), new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.4 })); frame.position.copy(b.position); frame.rotation.copy(b.rotation); frame.translateZ(-0.35); scene.add(frame);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 14, 8), new THREE.MeshStandardMaterial({ color: '#777' })); pole.position.set(p.x, 7, p.z); pole.translateOnAxis(new THREE.Vector3(Math.sin(b.rotation.y), 0, Math.cos(b.rotation.y)), -0.8); scene.add(pole);
      anim.push((t) => { tex.offset.x = Math.floor(t / 4 + k) % 3 / 3; });
    }
  }
}

function billboardTexture(k) {
  const [c, g] = T.canvas(1536, 512);
  const scenes = [['#ff006e', '#ffbe0b', 'MANGO STICKY RICE', '🥭'], ['#3a86ff', '#8338ec', 'BANGKOK GRAND PRIX', '🏁'], ['#06d6a0', '#118ab2', 'SONGKRAN SPLASH', '💦'], ['#fb5607', '#ffbe0b', 'TOM YUM TIME', '🍲'], ['#8338ec', '#ff006e', 'KART PARTY', '🎉'], ['#2bb673', '#ffd23f', 'COCONUT ICE', '🥥']];
  for (let i = 0; i < 3; i++) {
    const [a, b, txt, em] = scenes[(k + i) % scenes.length];
    const gr = g.createLinearGradient(i * 512, 0, i * 512 + 512, 512); gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = gr; g.fillRect(i * 512, 0, 512, 512);
    g.fillStyle = 'rgba(255,255,255,0.15)'; for (let j = 0; j < 8; j++) { g.beginPath(); g.arc(i * 512 + 60 * j, 420 - 30 * j, 40 + j * 8, 0, 7); g.fill(); }
    g.fillStyle = '#fff'; g.font = 'bold 54px Arial'; g.textAlign = 'center'; g.fillText(txt, i * 512 + 256, 140);
    g.font = '180px "Noto Color Emoji", "Apple Color Emoji", sans-serif'; g.fillText(em, i * 512 + 256, 380);
  }
  const t = T.toTexture(c); t.repeat.set(1 / 3, 1); return t;
}

function chineseGate(p, half) {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: '#c1121f', roughness: 0.4 });
  const gold = new THREE.MeshStandardMaterial({ color: '#f2c14e', roughness: 0.25, metalness: 0.8 });
  const green = new THREE.MeshStandardMaterial({ color: '#2a9d8f', roughness: 0.4 });
  const W = half + 4;
  for (const x of [-W, -W * 0.45, W * 0.45, W]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 11, 12), red); c.position.set(x, 5.5, 0); c.castShadow = true; g.add(c); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 3, 1.6, 1.6), red); beam.position.y = 11; g.add(beam);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), new THREE.MeshStandardMaterial({ map: T.signTexture('เยาวราช', { bg: '#c1121f', fg: '#ffd166', border: '#ffd166', w: 512, h: 192 }) }));
  plaque.position.set(0, 9.3, 0.85); g.add(plaque);
  const plaque2 = plaque.clone(); plaque2.rotation.y = Math.PI; plaque2.position.z = -0.85; g.add(plaque2);
  for (const [w, y] of [[W * 2 + 7, 12.6], [W * 1.2, 14.6]]) {
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 3.2, 1.6, 4, 1).scale(w / 4.5, 1, 1), green); roof.rotation.y = Math.PI / 4; roof.scale.set(w / 4.5, 1, 0.8); roof.position.y = y; g.add(roof);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 0.4, 0.5), gold); ridge.position.y = y + 0.9; g.add(ridge);
  }
  g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(p.tx, p.tz) + Math.PI / 2 - Math.PI / 2;
  return g;
}

function clockTower(x, z) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#f5f1e8', roughness: 0.6 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 5), white); base.position.y = 1.5; g.add(base);
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(3, 16, 3), white); shaft.position.y = 11; g.add(shaft);
  const [cv, cg] = T.canvas(256);
  cg.fillStyle = '#fff'; cg.beginPath(); cg.arc(128, 128, 120, 0, 7); cg.fill(); cg.strokeStyle = '#222'; cg.lineWidth = 10; cg.stroke();
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; cg.fillStyle = '#222'; cg.fillRect(128 + Math.cos(a) * 98 - 5, 128 + Math.sin(a) * 98 - 5, 10, 10); }
  cg.lineWidth = 9; cg.beginPath(); cg.moveTo(128, 128); cg.lineTo(128, 50); cg.moveTo(128, 128); cg.lineTo(185, 150); cg.stroke();
  const ct = T.toTexture(cv);
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), new THREE.MeshStandardMaterial({ map: ct })); f.position.set(Math.sin(i * Math.PI / 2) * 1.52, 16.5, Math.cos(i * Math.PI / 2) * 1.52); f.rotation.y = i * Math.PI / 2; g.add(f); }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4, 4), new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.5 })); roof.position.y = 21; roof.rotation.y = Math.PI / 4; g.add(roof);
  g.traverse((o) => { o.castShadow = true; });
  g.position.set(x, 0, z); return g;
}

function swanBoat(color) {
  const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color, roughness: 0.3 });
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8).scale(1, 0.5, 1.6), m); hull.position.y = 0.4; g.add(hull);
  const neck = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.22, 8, 12, Math.PI), m); neck.position.set(0, 1.3, 1.5); neck.rotation.y = Math.PI / 2; g.add(neck);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 6), new THREE.MeshStandardMaterial({ color: '#f77f00' })); beak.position.set(0, 1.4, 2.6); beak.rotation.x = Math.PI / 2; g.add(beak);
  return g;
}

function lizard() {
  const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: '#5a6b3c', roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 4, 8).rotateX(Math.PI / 2), m); body.position.y = 0.3; g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.8, 6).rotateX(-Math.PI / 2), m); tail.position.set(0, 0.25, -1.5); g.add(tail);
  const headM = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6).scale(1, 0.8, 1.6), m); headM.position.set(0, 0.35, 0.95); g.add(headM);
  for (const [x, z] of [[-0.35, 0.4], [0.35, 0.4], [-0.35, -0.4], [0.35, -0.4]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.4), m); l.position.set(x, 0.15, z); l.rotation.z = Math.sign(x) * 0.8; g.add(l); }
  return g;
}
