// "Baking": merges the static meshes under an object into one mesh per material.
// The picture is unchanged, but the GPU gets a handful of draw calls instead of hundreds,
// which is what keeps a TV's graphics chip at a steady frame rate.
import * as THREE from 'three';

const tmp = new THREE.Matrix4(), inv = new THREE.Matrix4();

/**
 * Merge static meshes below `root`. Objects in `keep` (and everything below them), objects with
 * userData.dynamic, instanced meshes, points, sprites and multi-material meshes are left alone.
 * Returns the number of meshes removed.
 */
export function bake(root, keep = [], { unify = true } = {}) {
  const skip = new Set(keep);
  root.updateMatrixWorld(true);
  const gone = new Set();
  if (unify) unifyMaterials(root, skip, gone);
  inv.copy(root.matrixWorld).invert();
  const groups = new Map();
  const visit = (o) => {
    if (skip.has(o) || o.userData.dynamic) return;
    if (o !== root && o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && o.visible
      && !o.material.isShaderMaterial && !o.morphTargetInfluences && o.geometry.attributes.position) {
      const g = o.geometry, names = Object.keys(g.attributes).sort().join(',');
      const key = `${o.material.uuid}|${names}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}|${o.frustumCulled}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  let removed = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      tmp.multiplyMatrices(inv, m.matrixWorld);
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(tmp);
      if (tmp.determinant() < 0) flipWinding(g);
      return g;
    });
    const merged = concat(geos);
    for (const g of geos) g.dispose();
    const first = list[0];
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.renderOrder = first.renderOrder; mesh.frustumCulled = first.frustumCulled;
    mesh.name = 'baked';
    for (const m of list) { m.parent.remove(m); gone.add(m.geometry); removed++; }
    root.add(mesh);
  }
  if (gone.size) { // free the originals unless something kept still uses them
    root.traverse((o) => { if (o.geometry) gone.delete(o.geometry); });
    for (const g of gone) g.dispose();
  }
  return removed;
}

// Plain coloured materials (no texture, no glow, not see-through) become one shared material per
// "kind of surface" (roughness, metalness, shading, sides), with the colour moved into the vertices.
// Roughness and metalness are rounded a little; the difference is not visible, but many small parts
// with their own materials can then be drawn together.
const UNIFIED = new Map();
function unifyMaterials(root, skip, gone) {
  const c = new THREE.Color();
  const visit = (o) => {
    if (skip.has(o) || o.userData.dynamic) return;
    const m = o.material;
    if (o.isMesh && !o.isInstancedMesh && m && !Array.isArray(m) && m.type === 'MeshStandardMaterial' && !m.map && !m.emissiveMap && !m.transparent
      && !m.alphaTest && (m.emissiveIntensity === 0 || m.emissive.getHex() === 0) && !m.userData.keep && o.geometry.attributes.position) {
      const r = Math.round(m.roughness * 5) / 5, mt = Math.round(m.metalness * 2) / 2;
      const key = `${r}|${mt}|${m.flatShading}|${m.side}|${m.envMapIntensity}`;
      let u = UNIFIED.get(key);
      if (!u) { u = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: r, metalness: mt, flatShading: m.flatShading, side: m.side, envMapIntensity: m.envMapIntensity }); u.userData.unified = true; UNIFIED.set(key, u); }
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      const n = g.attributes.position.count, col = new Float32Array(n * 3), old = g.attributes.color;
      c.copy(m.color);
      for (let i = 0; i < n; i++) {
        const k = old && m.vertexColors ? [old.getX(i), old.getY(i), old.getZ(i)] : [1, 1, 1];
        col[i * 3] = c.r * k[0]; col[i * 3 + 1] = c.g * k[1]; col[i * 3 + 2] = c.b * k[2];
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      gone.add(o.geometry); o.geometry = g; o.material = u;
    }
    for (const ch of o.children) visit(ch);
  };
  visit(root);
}

function flipWinding(g) {
  for (const a of Object.values(g.attributes)) {
    const s = a.itemSize, arr = a.array;
    for (let i = 0; i < a.count; i += 3) for (let k = 0; k < s; k++) { const t = arr[(i + 1) * s + k]; arr[(i + 1) * s + k] = arr[(i + 2) * s + k]; arr[(i + 2) * s + k] = t; }
  }
}

export function concat(list) { // joins non-indexed geometries with the same attributes
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(list[0].attributes)) {
    const a0 = list[0].attributes[name];
    const arr = new (a0.array.constructor)(n * a0.itemSize);
    let o = 0;
    for (const g of list) { const a = g.attributes[name]; arr.set(a.array.subarray ? a.array.subarray(0, a.count * a.itemSize) : a.array, o); o += a.count * a.itemSize; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, a0.itemSize, a0.normalized));
  }
  out.computeBoundingSphere();
  return out;
}
