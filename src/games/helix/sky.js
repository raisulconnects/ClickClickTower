import * as THREE from 'three';
import { skyShader, matte } from '../tower/world.js';
import { FLOOR_GAP } from './core.js';

// The journey down. `at` is the depth in floors.
export const CHAPTERS = [
  { at: 0, name: 'Starlight', top: '#1b1a5c', bottom: '#7a5fd6', stars: 1, sun: '#f1eeff', ambient: '#b9b2ff' },
  { at: 20, name: 'First light', top: '#5a4cc4', bottom: '#ff9db0', stars: 0.35, sun: '#ffe9e0', ambient: '#e0ccff' },
  { at: 40, name: 'Morning sky', top: '#4f9bf0', bottom: '#a5dcf7', stars: 0, sun: '#fffaf0', ambient: '#d6ecff', via: '#ffb8e4' },
  { at: 65, name: 'Lagoon', top: '#2fb9cc', bottom: '#2273c4', stars: 0, sun: '#f2fffb', ambient: '#b8f1ff' },
  { at: 90, name: 'Deep glow', top: '#15498f', bottom: '#1c1f6e', stars: 0.25, aurora: 1, sun: '#e4f6ff', ambient: '#9cc4ff' },
  { at: 125, name: 'Crystal cave', top: '#41197a', bottom: '#c9468f', stars: 0.8, sun: '#ffeafa', ambient: '#e2b5ff' },
].map((c) => ({
  aurora: 0, ...c, topC: new THREE.Color(c.top), bottomC: new THREE.Color(c.bottom),
  sunC: new THREE.Color(c.sun), ambientC: new THREE.Color(c.ambient),
}));
const PINK = new THREE.Color('#ffb3dc');

export const chapterAt = (depth) => {
  let i = 0;
  while (i + 1 < CHAPTERS.length && depth >= CHAPTERS[i + 1].at) i++;
  return i;
};

export class HelixSky {
  constructor(scene) {
    this.uniforms = Object.fromEntries(['time', 'stars', 'aurora', 'fever', 'climb', 'aspect'].map((k) => [k, { value: 0 }]));
    this.uniforms.top = { value: new THREE.Vector3() };
    this.uniforms.bottom = { value: new THREE.Vector3() };
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ ...skyShader, uniforms: this.uniforms, depthTest: false, depthWrite: false }));
    sky.frustumCulled = false;
    sky.renderOrder = -10;

    this.hemi = new THREE.HemisphereLight('#fff', '#c3a2cf', 1.6);
    this.sun = new THREE.DirectionalLight('#fff', 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -6, right: 6, top: 9, bottom: -9, near: 1, far: 40 });
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    scene.add(sky, this.hemi, this.sun, this.sun.target);

    this.scene = scene;
    this.color = new THREE.Color();
    this.floaters = [];
    this.buildScenery();
    this.depth = 0;
    this.feverAmount = 0;
  }

  /** Scenery hangs at a fixed depth and drifts gently. x is in half-screen-widths. */
  float(obj, depth, x, z, sway) {
    obj.userData = { y: -depth * FLOOR_GAP, x, z, sway, phase: depth * 1.7 };
    obj.traverse((o) => { o.castShadow = false; });
    this.floaters.push(obj);
    this.scene.add(obj);
  }

  buildScenery() {
    const ball = new THREE.SphereGeometry(1, 36, 24);
    const add = (geo, mat, parent, x = 0, y = 0, z = 0, s = 1) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.setScalar(s);
      parent.add(m);
      return m;
    };
    const glow = (c, k = 0.25) => matte(c, { emissive: c, emissiveIntensity: k });
    // Planets under the stars
    [[3, 0.72, '#ffb48a', 1.5, '#ffe3c8'], [8, -0.8, '#8fc0ff', 1], [14, 0.8, '#ff9cc4', 1.2], [19, -0.72, '#a9e8d6', 1.35, '#e6fff7']].forEach(([d, x, c, s, ring]) => {
      const g = new THREE.Group();
      add(ball, glow(c), g, 0, 0, 0, s);
      if (ring) {
        const r = add(new THREE.RingGeometry(1.4, 2, 72), new THREE.MeshStandardMaterial({
          color: ring, emissive: ring, emissiveIntensity: 0.25 }), g, 0, 0, 0, s);
        r.rotation.x = 1.35 - Math.PI; // front face toward the camera, nearly edge-on
        g.rotation.z = 0.35;
      }
      this.float(g, d, x, -9, 0.2);
    });
    // Clouds from dawn to morning
    const cloud = glow('#ffffff', 0.12);
    for (let i = 0; i < 11; i++) {
      const g = new THREE.Group();
      [[0, 0, 0, 1], [1.05, -0.2, 0.1, 0.7], [-1.05, -0.2, 0, 0.68], [0.45, 0.3, -0.3, 0.68], [-1.75, -0.4, 0.1, 0.4], [1.8, -0.4, 0, 0.42]]
        .forEach(([x, y, z, s]) => { add(ball, cloud, g, x, y, z).scale.set(s, s * 0.8, s * 0.9); });
      g.scale.setScalar(0.75 + (i % 3) * 0.22);
      this.float(g, 27 + i * 3.4, (i % 2 ? -1 : 1) * (0.68 + (i % 4) * 0.1), -8 - (i % 3) * 2, 0.5);
    }
    // Bubbles in the lagoon and the deep
    const bubble = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 n, v; void main(){ vec4 p = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
      fragmentShader: `varying vec3 n, v; void main(){
        float rim = pow(1.-max(dot(n,v),0.), 2.2);
        float shine = smoothstep(.93,.97,dot(n, normalize(vec3(-.45,.6,.65))));
        gl_FragColor = vec4(mix(vec3(.72,.95,1.), vec3(1.), shine), .07+.6*rim+.75*shine); }`,
    });
    for (let i = 0; i < 40; i++) {
      const g = new THREE.Group();
      add(ball, bubble, g, 0, 0, 0, 0.16 + ((i * 7) % 5) * 0.11);
      this.float(g, 66 + i * 1.45, (i % 2 ? -1 : 1) * (0.45 + ((i * 3) % 7) * 0.09), -7 + ((i * 5) % 6), 0.7);
    }
    // Crystals in the cave
    const gem = new THREE.ConeGeometry(0.5, 1.8, 6).translate(0, 0.9, 0).toNonIndexed();
    gem.computeVertexNormals(); // faceted without a flat-shading shader
    const tones = ['#ff9ad5', '#b79bff', '#8fe6ff'].map((c) => new THREE.MeshStandardMaterial({
      color: c, emissive: c, emissiveIntensity: 0.4, roughness: 0.2 }));
    for (let i = 0; i < 26; i++) {
      const g = new THREE.Group();
      [[0, 1], [0.6, 0.7], [-0.65, 0.6]].forEach(([tilt, s], k) => { add(gem, tones[(i + k) % 3], g, 0, 0, 0, s).rotation.z = tilt; });
      const side = i % 2 ? -1 : 1;
      g.rotation.z = side * 1.1;
      this.float(g, 122 + i * 3.2, side * (0.95 + (i % 3) * 0.06), -6 - (i % 3), 0);
    }
  }

  warmUp(y) { this.floaters.forEach((o) => { o.visible = true; o.position.set(0, y, 3); }); }

  snap() { this.depth = 0; }

  update(dt, time, depth, fever, aspect, focusY, halfWidth) {
    this.depth += (depth - this.depth) * (1 - Math.exp(-dt * 1.8));
    this.feverAmount += ((fever ? 1 : 0) - this.feverAmount) * (1 - Math.exp(-dt * 4));
    const i = chapterAt(this.depth);
    const a = CHAPTERS[i], b = CHAPTERS[Math.min(i + 1, CHAPTERS.length - 1)];
    const t = a === b ? 0 : THREE.MathUtils.smoothstep((this.depth - a.at) / (b.at - a.at), 0.5, 1);
    const mix = (key) => this.color.copy(a[key]).lerp(b[key], t);
    const u = this.uniforms;
    for (const [name, key] of [['top', 'topC'], ['bottom', 'bottomC']]) {
      mix(key);
      if (key === 'bottomC' && i === 1) this.color.lerp(PINK, 3 * t * (1 - t)); // keep peach-to-blue from going grey
      this.color.convertLinearToSRGB();
      u[name].value.set(this.color.r, this.color.g, this.color.b);
    }
    this.sun.color.copy(mix('sunC'));
    this.hemi.color.copy(mix('ambientC'));
    u.stars.value = THREE.MathUtils.lerp(a.stars, b.stars, t);
    u.aurora.value = THREE.MathUtils.lerp(a.aurora, b.aurora, t);
    u.fever.value = this.feverAmount;
    u.time.value = time;
    u.climb.value = focusY * 0.6;
    u.aspect.value = aspect;
    this.sun.target.position.set(0, focusY, 0);
    this.sun.position.set(4, focusY + 13, 14);
    for (const o of this.floaters) {
      const d = o.userData;
      o.visible = Math.abs(d.y - focusY) < 26;
      if (!o.visible) continue;
      // Deeper objects need a wider spread to reach the same place on screen.
      o.position.set(d.x * halfWidth * (1 - d.z / 25) + Math.sin(time * 0.4 + d.phase) * d.sway, d.y + Math.sin(time * 0.7 + d.phase) * 0.25, d.z);
    }
  }
}
