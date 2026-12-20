// Shared materials, built once from the procedural textures.
import * as THREE from '../vendor/three.module.js';
import * as T from './tex.js';

const cache = new Map();
function std(key, make) { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); }
function rep(t, x, y) { if (!t) return t; const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; }

// m(name, repeatX, repeatY) – repeat applies to the texture tiling per metre-ish unit
export function m(name, rx = 1, ry = 1) {
  return std(`${name}|${rx}|${ry}`, () => {
    const S = (opts) => new THREE.MeshStandardMaterial(opts);
    const tx = (t, extra = {}) => { const o = { map: rep(t.map, rx, ry), ...extra }; if (t.normalMap) o.normalMap = rep(t.normalMap, rx, ry); if (t.roughnessMap) o.roughnessMap = rep(t.roughnessMap, rx, ry); return S(o); };
    switch (name) {
      case 'marbleFloor': return tx(T.marbleFloor(), { roughness: 0.55, metalness: 0, envMapIntensity: 0.9, normalScale: new THREE.Vector2(0.5, 0.5) });
      case 'marbleWhite': return tx(T.marble('white'), { roughness: 0.25, envMapIntensity: 0.6, normalScale: new THREE.Vector2(0.3, 0.3) });
      case 'marbleCream': return tx(T.marble('cream'), { roughness: 0.25, envMapIntensity: 0.6 });
      case 'marbleBlack': return tx(T.marble('black'), { roughness: 0.18, envMapIntensity: 0.9 });
      case 'marbleGreen': return tx(T.marble('green'), { roughness: 0.2, envMapIntensity: 0.8 });
      case 'mahogany': return tx(T.wood('mahogany'), { roughness: 0.42, envMapIntensity: 0.5, normalScale: new THREE.Vector2(0.4, 0.4) });
      case 'darkwood': return tx(T.wood('dark'), { roughness: 0.5, envMapIntensity: 0.4 });
      case 'oak': return tx(T.wood('oak'), { roughness: 0.6 });
      case 'teak': return tx(T.wood('teak'), { roughness: 0.55 });
      case 'panelWall': return tx(T.panels('mahogany', 2, 1), { roughness: 0.45, envMapIntensity: 0.4 });
      case 'panelDark': return tx(T.panels('dark', 2, 1), { roughness: 0.5, envMapIntensity: 0.3 });
      case 'coffer': return tx(T.panels('mahogany', 1, 1), { roughness: 0.5, envMapIntensity: 0.3 });
      case 'door': return tx(T.panels('mahogany', 2, 3), { roughness: 0.4, envMapIntensity: 0.5 });
      case 'doorDark': return tx(T.panels('dark', 2, 3), { roughness: 0.45 });
      case 'carpetRed': return tx(T.carpet('burgundy'), { roughness: 0.95, envMapIntensity: 0.1 });
      case 'carpetGreen': return tx(T.carpet('green'), { roughness: 0.95, envMapIntensity: 0.1 });
      case 'carpetBlue': return tx(T.carpet('blue'), { roughness: 0.95, envMapIntensity: 0.1 });
      case 'carpetBall': return tx(T.carpet('red'), { roughness: 0.95, envMapIntensity: 0.1 });
      case 'damask': return tx(T.wallpaper('damask'), { roughness: 0.85, envMapIntensity: 0.2 });
      case 'wallGreen': return tx(T.wallpaper('green'), { roughness: 0.85, envMapIntensity: 0.2 });
      case 'wallRed': return tx(T.wallpaper('red'), { roughness: 0.85, envMapIntensity: 0.2 });
      case 'wallCream': return tx(T.wallpaper('cream'), { roughness: 0.85, envMapIntensity: 0.2 });
      case 'wallBlue': return tx(T.wallpaper('blue'), { roughness: 0.85, envMapIntensity: 0.2 });
      case 'plaster': return tx(T.plaster('white'), { roughness: 0.9, envMapIntensity: 0.2 });
      case 'plasterDirty': return tx(T.plaster('dirty'), { roughness: 0.95, envMapIntensity: 0.1 });
      case 'plasterGrey': return tx(T.plaster('grey'), { roughness: 0.95, envMapIntensity: 0.1 });
      case 'plasterTeal': return tx(T.plaster('teal'), { roughness: 0.9, envMapIntensity: 0.1 });
      case 'tileWhite': return tx(T.tiles('white'), { roughness: 0.3, envMapIntensity: 0.6, normalScale: new THREE.Vector2(0.6, 0.6) });
      case 'tileGreen': return tx(T.tiles('green'), { roughness: 0.3, envMapIntensity: 0.6 });
      case 'tileTerracotta': return tx(T.tiles('terracotta'), { roughness: 0.7 });
      case 'tilePool': return tx(T.tiles('blue'), { roughness: 0.2, envMapIntensity: 0.8 });
      case 'asphalt': return tx(T.asphalt(), { roughness: 1, envMapIntensity: 1.2 });
      case 'paving': return tx(T.stone('paving'), { roughness: 0.6, envMapIntensity: 0.8, normalScale: new THREE.Vector2(0.8, 0.8) });
      case 'stoneBlock': return tx(T.stone('block'), { roughness: 0.8 });
      case 'grass': return tx(T.grass(), { roughness: 1 });
      case 'stucco': return tx(T.stucco(), { roughness: 0.9, normalScale: new THREE.Vector2(0.6, 0.6) });
      case 'roof': return tx(T.roofTiles(), { roughness: 0.8 });
      case 'brass': return S({ map: rep(T.metal('brass').map, rx, ry), color: 0xffffff, metalness: 0.9, roughness: 0.32, envMapIntensity: 1.2 });
      case 'gold': return S({ color: 0xd4a640, metalness: 1, roughness: 0.25, envMapIntensity: 1.4 });
      case 'steel': return S({ map: rep(T.metal('brushed').map, rx, ry), metalness: 0.85, roughness: 0.35, envMapIntensity: 1 });
      case 'darkMetal': return S({ map: rep(T.metal('dark').map, rx, ry), metalness: 0.7, roughness: 0.5 });
      case 'rust': return S({ map: rep(T.metal('rust').map, rx, ry), metalness: 0.4, roughness: 0.85 });
      case 'chrome': return S({ color: 0xdddddd, metalness: 1, roughness: 0.12, envMapIntensity: 1.5 });
      case 'gunmetal': return S({ color: 0x2a2b2e, metalness: 0.8, roughness: 0.38, envMapIntensity: 1 });
      case 'blackPlastic': return S({ color: 0x141414, roughness: 0.55 });
      case 'crystal': return S({ color: 0xfff4dd, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.55, envMapIntensity: 2, emissive: 0x442a10, emissiveIntensity: 0.3 });
      case 'glass': return S({ color: 0x9fb4c0, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.25, envMapIntensity: 1.5, depthWrite: false });
      case 'bottleGreen': return S({ color: 0x1d4a26, roughness: 0.1, transparent: true, opacity: 0.85, envMapIntensity: 1.5 });
      case 'bottleAmber': return S({ color: 0x8a4a10, roughness: 0.1, transparent: true, opacity: 0.85, envMapIntensity: 1.5 });
      case 'whiteCloth': return S({ color: 0xe8e2d4, roughness: 0.9 });
      case 'redVelvet': return S({ color: 0x5a0d12, roughness: 0.85 });
      case 'greenVelvet': return S({ color: 0x173a26, roughness: 0.85 });
      case 'leather': return S({ color: 0x3a1c10, roughness: 0.55, envMapIntensity: 0.4 });
      case 'leatherGreen': return S({ color: 0x1c3324, roughness: 0.55, envMapIntensity: 0.4 });
      case 'whitePaint': return S({ color: 0xe8e4d8, roughness: 0.6 });
      case 'cream': return S({ color: 0xd8ccb0, roughness: 0.7 });
      case 'darkPaint': return S({ color: 0x23201c, roughness: 0.7 });
      case 'concrete': return tx(T.plaster('grey'), { roughness: 1, color: 0x9a968e });
      case 'black': return S({ color: 0x050505, roughness: 1 });
      case 'paper': return S({ color: 0xe6dcc4, roughness: 1 });
      case 'water': return S({ color: 0x0d2230, metalness: 0.1, roughness: 0.04, envMapIntensity: 2, transparent: true, opacity: 0.88 });
      case 'sea': return S({ color: 0x07121a, metalness: 0.2, roughness: 0.15, envMapIntensity: 1.5 });
      case 'palmTrunk': return S({ color: 0x5a4a38, roughness: 0.95 });
      case 'foliage': return S({ map: T.frond(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, color: 0xaabb99 });
      case 'leaf': return S({ color: 0x24401e, roughness: 0.8, side: THREE.DoubleSide });
      case 'pot': return S({ color: 0x5a3420, roughness: 0.8 });
      case 'tyre': return S({ color: 0x111111, roughness: 0.9 });
      case 'carPaint': return S({ color: 0xe8e8ea, metalness: 0.5, roughness: 0.3, envMapIntensity: 1.3 });
      case 'carBlue': return S({ color: 0x0c1e4a, metalness: 0.5, roughness: 0.3, envMapIntensity: 1.3 });
      case 'jeepRed': return S({ color: 0x9a1a14, metalness: 0.6, roughness: 0.35, envMapIntensity: 1.2 });
      case 'jeepYellow': return S({ color: 0xd8a018, metalness: 0.6, roughness: 0.35, envMapIntensity: 1.2 });
      case 'kitchenSteel': return S({ map: rep(T.metal('brushed').map, rx, ry), metalness: 0.9, roughness: 0.28, envMapIntensity: 1.1 });
      case 'piano': return S({ color: 0x050505, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.6 });
      case 'ivory': return S({ color: 0xece4d0, roughness: 0.3 });
      case 'boat': return S({ color: 0xdde3e6, roughness: 0.4, metalness: 0.2 });
      case 'orange': return S({ color: 0xd8501a, roughness: 0.6 });
      case 'blood': return S({ map: T.bloodSplat(1), transparent: true, depthWrite: false, roughness: 0.2, polygonOffset: true, polygonOffsetFactor: -2 });
      default: return S({ color: 0xff00ff });
    }
  });
}

// emissive lamp material (glows; also feeds the bloom-ish glow sprites)
export function lampMat(color = 0xffd9a0, intensity = 2) {
  return std(`lamp|${color}|${intensity}`, () => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1 }));
}

export function glowMat(rgb = '255,210,150', opacity = 1) {
  return std(`glow|${rgb}|${opacity}`, () => new THREE.SpriteMaterial({ map: T.glow(rgb), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }));
}

export function basic(color, opts = {}) {
  return std(`basic|${color}|${JSON.stringify(opts)}`, () => new THREE.MeshBasicMaterial({ color, ...opts }));
}
