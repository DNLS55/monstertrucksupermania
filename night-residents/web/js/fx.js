// Particles and effects: blood spray, sparks and dust, floor decals, rain, lightning, shell casings.
import * as THREE from '../vendor/three.module.js';
import * as T from './tex.js';
import { glowMat } from './mats.js';

const tmp = new THREE.Vector3();

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group(); scene.add(this.root);
    // pooled point particles (blood droplets, sparks)
    this.N = 600;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.N * 3); this.col = new Float32Array(this.N * 3); this.size = new Float32Array(this.N);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.vel = new Float32Array(this.N * 3); this.life = new Float32Array(this.N); this.kind = new Uint8Array(this.N);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false, vertexColors: true,
      vertexShader: 'attribute float size; varying vec3 vC; uniform float uScale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.2, length(d)); if (a < 0.02) discard; gl_FragColor = vec4(vC, a); }',
    });
    this.points = new THREE.Points(geo, mat); this.points.frustumCulled = false; this.root.add(this.points);
    this.pmat = mat;
    this.next = 0;
    this.decals = []; this.maxDecals = 40;
    this.flashes = [];
    // muzzle light, shared
    this.muzzle = new THREE.PointLight(0xffc070, 0, 8, 2); this.root.add(this.muzzle);
    this.muzzleT = 0;
    this.rain = null; this.lightningT = 6 + Math.random() * 8; this.flash = 0;
    this.dust = null;
  }

  setRoom(room, outdoor) {
    // decals belong to rooms; clear when the room changes
    for (const d of this.decals) this.root.remove(d);
    this.decals = [];
    this.life.fill(0);
    if (this.rain) { this.root.remove(this.rain); this.rain = null; }
    if (this.dust) { this.root.remove(this.dust); this.dust = null; }
    if (outdoor) this.makeRain(room.bounds);
    else this.makeDust(room.bounds);
  }

  emit(x, y, z, vx, vy, vz, life, size, r, g, b, kind = 0) {
    const i = this.next; this.next = (this.next + 1) % this.N;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.col.set([r, g, b], i * 3);
    this.size[i] = size; this.life[i] = life; this.kind[i] = kind;
  }

  blood(p, dir, amount = 1) {
    for (let i = 0; i < 26 * amount; i++) {
      const s = 1.5 + Math.random() * 2.5;
      this.emit(p.x, p.y, p.z, dir.x * s + (Math.random() - 0.5) * 2, 1 + Math.random() * 2.2, dir.z * s + (Math.random() - 0.5) * 2, 0.6 + Math.random() * 0.5, 0.03 + Math.random() * 0.05, 0.32, 0.01, 0.02, 1);
    }
    // mist puff
    for (let i = 0; i < 8 * amount; i++) this.emit(p.x, p.y, p.z, dir.x * 0.6 + (Math.random() - 0.5), Math.random() * 0.6, dir.z * 0.6 + (Math.random() - 0.5), 0.35, 0.2 + Math.random() * 0.15, 0.25, 0.02, 0.02, 2);
  }
  sparks(p, n = 14) {
    for (let i = 0; i < n; i++) this.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5, 0.3 + Math.random() * 0.3, 0.025, 1.4, 1.0, 0.5, 0);
    for (let i = 0; i < 6; i++) this.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 0.6, Math.random() * 0.5, (Math.random() - 0.5) * 0.6, 0.7, 0.25, 0.35, 0.33, 0.3, 2);
  }
  shell(p, side) {
    this.emit(p.x, p.y, p.z, side.x * 2 + (Math.random() - 0.5), 2 + Math.random(), side.z * 2 + (Math.random() - 0.5), 0.8, 0.03, 0.9, 0.7, 0.3, 1);
  }
  decal(x, z, size = 1, seed = 1, y = 0.02) {
    const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2);
    const d = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: T.bloodSplat((seed % 6) + 1), transparent: true, depthWrite: false, roughness: 0.15, envMapIntensity: 1.2, polygonOffset: true, polygonOffsetFactor: -4 }));
    d.position.set(x, y + Math.random() * 0.003, z); d.rotation.y = Math.random() * 6; d.receiveShadow = true;
    this.root.add(d); this.decals.push(d);
    if (this.decals.length > this.maxDecals) { const o = this.decals.shift(); this.root.remove(o); o.geometry.dispose(); o.material.dispose(); }
  }
  muzzleFlash(p) { this.muzzle.position.copy(p); this.muzzle.intensity = 40; this.muzzleT = 0.06; }

  makeRain(b) {
    const n = 2400, geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 6);
    const w = b.x1 - b.x0 + 16, d = b.z1 - b.z0 + 16;
    for (let i = 0; i < n; i++) {
      const x = b.x0 - 8 + Math.random() * w, y = Math.random() * 14, z = b.z0 - 8 + Math.random() * d;
      pos.set([x, y, z, x + 0.05, y - 0.5, z + 0.02], i * 6);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x8090a8, transparent: true, opacity: 0.35, depthWrite: false }));
    this.rain.frustumCulled = false; this.rain.userData = { b, w, d };
    this.root.add(this.rain);
  }
  makeDust(b) {
    const n = 140, geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([b.x0 + Math.random() * (b.x1 - b.x0), Math.random() * 3.5, b.z0 + Math.random() * (b.z1 - b.z0)], i * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfc4a8, size: 0.012, transparent: true, opacity: 0.22, depthWrite: false, sizeAttenuation: true }));
    this.dust.frustumCulled = false;
    this.root.add(this.dust);
  }

  update(dt, t, colliders) {
    // particles
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { if (this.size[i]) { this.size[i] = 0; } continue; }
      this.life[i] -= dt;
      const k = this.kind[i];
      if (k === 2) { this.size[i] += dt * 0.6; this.col[i * 3] *= 0.98; }
      this.vel[i * 3 + 1] -= (k === 2 ? 0.5 : 9.8) * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.01) {
        this.pos[i * 3 + 1] = 0.01; this.vel[i * 3] *= 0.3; this.vel[i * 3 + 1] = 0; this.vel[i * 3 + 2] *= 0.3;
        if (k === 1 && Math.random() < 0.08 && this.decals.length < this.maxDecals) this.decal(this.pos[i * 3], this.pos[i * 3 + 2], 0.15 + Math.random() * 0.2, i);
      }
      if (this.life[i] <= 0) this.size[i] = 0;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.color.needsUpdate = true;
    // muzzle
    if (this.muzzleT > 0) { this.muzzleT -= dt; if (this.muzzleT <= 0) this.muzzle.intensity = 0; }
    // rain
    if (this.rain) {
      const p = this.rain.geometry.attributes.position, a = p.array, { b, d } = this.rain.userData;
      for (let i = 0; i < a.length; i += 6) {
        a[i + 1] -= 16 * dt; a[i + 4] -= 16 * dt; a[i] += 0.6 * dt; a[i + 3] += 0.6 * dt;
        if (a[i + 4] < 0) { const y = 12 + Math.random() * 2; a[i + 1] = y; a[i + 4] = y - 0.5; }
      }
      p.needsUpdate = true;
    }
    if (this.dust) {
      const p = this.dust.geometry.attributes.position, a = p.array;
      for (let i = 0; i < a.length; i += 3) { a[i] += Math.sin(t * 0.3 + i) * 0.002; a[i + 1] += Math.sin(t * 0.2 + i * 0.7) * 0.0015; }
      p.needsUpdate = true;
    }
  }
}
