// Renders the scene into an HDR target, then a single full-screen pass does the film look:
// ACES tone mapping, a cheap bloom from a downsampled copy, colour grade, vignette, grain,
// slight chromatic aberration at the edges, and the red/grey tint when hurt.
import * as THREE from '../vendor/three.module.js';

export class Post {
  constructor(renderer) {
    this.r = renderer;
    const gl = renderer.getContext();
    const half = renderer.capabilities.isWebGL2 && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: this.type, samples: 0, depthBuffer: true });
    this.bloomA = new THREE.WebGLRenderTarget(16, 16, { type: this.type });
    this.bloomB = new THREE.WebGLRenderTarget(16, 16, { type: this.type });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.PlaneGeometry(2, 2);
    const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    this.bright = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uThresh: { value: 1.0 } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tSrc; uniform float uThresh; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uThresh, uThresh * 2.5, l), 1.0); }`,
    });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
          c += (texture2D(tSrc, vUv + uDir * 1.38).rgb + texture2D(tSrc, vUv - uDir * 1.38).rgb) * 0.316;
          c += (texture2D(tSrc, vUv + uDir * 3.23).rgb + texture2D(tSrc, vUv - uDir * 3.23).rgb) * 0.07;
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.comp = new THREE.ShaderMaterial({
      uniforms: {
        tSrc: { value: null }, tBloom: { value: null }, uTime: { value: 0 }, uExposure: { value: 1.0 }, uHurt: { value: 0 }, uFlash: { value: 0 },
        uGrain: { value: 0.06 }, uVig: { value: 1.0 }, uSat: { value: 0.9 }, uBloom: { value: 0.6 }, uRes: { value: new THREE.Vector2(1, 1) }, uFade: { value: 0 }, uGrade: { value: new THREE.Vector3(1.0, 0.98, 0.93) },
      },
      vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tSrc; uniform sampler2D tBloom; uniform float uTime, uExposure, uHurt, uFlash, uGrain, uVig, uSat, uBloom, uFade; uniform vec2 uRes; uniform vec3 uGrade; varying vec2 vUv;
        vec3 aces(vec3 x){ x *= 0.6; return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 37.0) * 43758.5453); }
        vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
        void main(){
          vec2 d = vUv - 0.5; float r2 = dot(d, d);
          float ca = 0.0025 * r2 * 4.0 + uHurt * 0.004;
          vec3 c;
          c.r = texture2D(tSrc, vUv + d * ca).r; c.g = texture2D(tSrc, vUv).g; c.b = texture2D(tSrc, vUv - d * ca).b;
          c += texture2D(tBloom, vUv).rgb * uBloom;
          c *= uExposure * (1.0 + uFlash * 3.0);
          c = aces(c);
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          c = mix(vec3(l), c, uSat * (1.0 - uHurt * 0.6));
          c *= uGrade;
          // shadows lean teal, highlights warm
          c = mix(c, c * vec3(0.86, 1.0, 1.08), (1.0 - smoothstep(0.0, 0.35, l)) * 0.5);
          c = mix(c, vec3(l * 1.2, l * 0.15, l * 0.12), uHurt * 0.35 * (0.6 + 0.4 * sin(uTime * 5.0)) * smoothstep(0.1, 0.5, r2 * 3.0));
          c *= mix(1.0, smoothstep(0.85, 0.15, r2 * 2.2), uVig);
          c = toSRGB(c);
          c += (hash(vUv * uRes) - 0.5) * uGrain;
          c = mix(c, vec3(0.0), uFade);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.scene = new THREE.Scene();
    this.mesh = new THREE.Mesh(quad, this.comp); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
    this.scale = 1; this.w = 0; this.h = 0;
    this.bloomOn = true;
  }
  setSize(w, h, scale) {
    this.scale = scale;
    const W = Math.max(16, Math.round(w * scale)), H = Math.max(16, Math.round(h * scale));
    if (W === this.w && H === this.h) return;
    this.w = W; this.h = H;
    this.rt.setSize(W, H);
    this.bloomA.setSize(Math.max(8, W >> 2), Math.max(8, H >> 2)); this.bloomB.setSize(Math.max(8, W >> 2), Math.max(8, H >> 2));
    this.comp.uniforms.uRes.value.set(W, H);
  }
  pass(mat, target) { this.mesh.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera, t) {
    const r = this.r;
    r.setRenderTarget(this.rt); r.render(scene, camera);
    if (this.bloomOn) {
      this.bright.uniforms.tSrc.value = this.rt.texture; this.pass(this.bright, this.bloomA);
      const bw = this.bloomA.width, bh = this.bloomA.height;
      for (let i = 0; i < 2; i++) {
        this.blur.uniforms.tSrc.value = this.bloomA.texture; this.blur.uniforms.uDir.value.set((1 + i) / bw, 0); this.pass(this.blur, this.bloomB);
        this.blur.uniforms.tSrc.value = this.bloomB.texture; this.blur.uniforms.uDir.value.set(0, (1 + i) / bh); this.pass(this.blur, this.bloomA);
      }
    }
    const u = this.comp.uniforms;
    u.tSrc.value = this.rt.texture; u.tBloom.value = this.bloomA.texture; u.uTime.value = t; u.uBloom.value = this.bloomOn ? (u.uBloom.userBase ?? 0.6) : 0;
    this.mesh.material = this.comp; r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
