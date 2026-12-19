// GPU particle pools (one draw call each): sparks/flames (additive) and dust/confetti (normal).
import * as THREE from 'three';

export class Particles {
  constructor(scene, max, additive) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3); this.size = new Float32Array(max); this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale;
        void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*scale/max(-mv.z,0.1); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 d=gl_PointCoord-0.5; float r=dot(d,d); if(r>0.25) discard; gl_FragColor=vec4(vC, vA*(1.0-r*4.0)); }`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.geo = g;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, color, size, life, grav = 0) {
    let i = this.n < this.max ? this.n++ : (Math.random() * this.max) | 0;
    const P = this.pos, V = this.vel, i3 = i * 3;
    P[i3] = x; P[i3 + 1] = y; P[i3 + 2] = z; V[i3] = vx; V[i3 + 1] = vy; V[i3 + 2] = vz;
    const c = color.isColor ? color : colorOf(color);
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.size[i] = size; this.life[i] = life; this.age[i] = 0; this.grav[i] = grav;
  }
  update(dt) {
    const a = this.geo.attributes.alpha.array;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { // swap-remove
        const j = --this.n;
        if (i !== j) {
          const P = this.pos, V = this.vel, C = this.col, i3 = i * 3, j3 = j * 3;
          P[i3] = P[j3]; P[i3 + 1] = P[j3 + 1]; P[i3 + 2] = P[j3 + 2]; V[i3] = V[j3]; V[i3 + 1] = V[j3 + 1]; V[i3 + 2] = V[j3 + 2]; C[i3] = C[j3]; C[i3 + 1] = C[j3 + 1]; C[i3 + 2] = C[j3 + 2];
          this.size[i] = this.size[j]; this.life[i] = this.life[j]; this.age[i] = this.age[j]; this.grav[i] = this.grav[j];
        }
        i--; continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      a[i] = 1 - this.age[i] / this.life[i];
    }
    this.geo.setDrawRange(0, this.n);
    // upload only the live particles
    for (const k of UPLOAD) { const at = this.geo.attributes[k]; at.clearUpdateRanges(); at.addUpdateRange(0, Math.max(1, this.n) * at.itemSize); at.needsUpdate = true; }
  }
  setScale(h) { this.mat.uniforms.scale.value = h * 0.6; }
  dispose() { this.points.parent && this.points.parent.remove(this.points); this.geo.dispose(); this.mat.dispose(); }
}
const UPLOAD = ['position', 'color', 'size', 'alpha'];
const COLORS = new Map();
function colorOf(s) { let c = COLORS.get(s); if (!c) { c = new THREE.Color(s); COLORS.set(s, c); } return c; }
