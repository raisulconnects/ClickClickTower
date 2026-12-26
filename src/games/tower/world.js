import * as THREE from 'three';
import { BLOCK_H } from './core.js';

// `at` is tower height in blocks.
export const CHAPTERS = [
  { at: 0, name: 'Sunrise', top: '#7f86ee', bottom: '#ffc4a3', via: '#ffb0e0', stars: 0, sun: '#fff0dc', ambient: '#dcd2ff' },
  { at: 15, name: 'Above the clouds', top: '#3f94ea', bottom: '#a6e6f2', via: '#ffb4e6', stars: 0, sun: '#fffaf0', ambient: '#cfeaff' },
  { at: 32, name: 'Golden hour', top: '#8a55cf', bottom: '#ffa27c', stars: 0.05, sun: '#ffe0b8', ambient: '#e6c8ff' },
  { at: 50, name: 'Dusk', top: '#2f2c84', bottom: '#d0689f', stars: 0.55, sun: '#ffd6e4', ambient: '#b9b0ff' },
  { at: 70, name: 'Among the stars', top: '#0d0e38', bottom: '#4f3fae', stars: 1, sun: '#eef0ff', ambient: '#a9a6ff' },
  { at: 100, name: 'Aurora', top: '#081030', bottom: '#167f8c', stars: 1, aurora: 1, sun: '#eafff8', ambient: '#9fd8ff' },
].map((c) => ({
  aurora: 0, ...c,
  viaC: c.via && new THREE.Color(c.via), topC: new THREE.Color(c.top), bottomC: new THREE.Color(c.bottom),
  sunC: new THREE.Color(c.sun), ambientC: new THREE.Color(c.ambient),
}));

export const skyShader = {
  vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 1., 1.); }',
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform vec3 top, bottom;
    uniform float time, stars, aurora, fever, climb, aspect;
    float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
    float starLayer(vec2 p, float scale, float size){
      p *= scale; vec2 id = floor(p); vec2 f = fract(p)-.5;
      float h = hash(id);
      vec2 o = (vec2(hash(id+7.1), hash(id+3.7))-.5)*.6;
      float twinkle = .65+.35*sin(time*(1.+h*2.)+h*40.);
      return step(.72,h)*smoothstep(size,0.,length(f-o))*twinkle;
    }
    void main(){
      vec2 p = vec2((vUv.x-.5)*aspect, vUv.y-.5);
      vec3 c = mix(bottom, top, smoothstep(-.05, 1.05, vUv.y));
      c += .13*exp(-dot(p,p)*5.)*mix(bottom, vec3(1.), .4);
      if (stars > .01) {
        float s = starLayer(p+vec2(0.,climb*.010), 9., .055) + .7*starLayer(p+vec2(3.,climb*.006), 17., .07);
        c += stars*s;
      }
      if (aurora > .01) {
        float w = sin(p.x*3.+time*.22)*.09 + sin(p.x*7.-time*.31)*.035;
        float band = exp(-pow((p.y-.2-w)*6.,2.));
        float rays = .65+.35*sin(p.x*34.+sin(p.x*9.+time*.4)*3.);
        c += aurora*band*rays*mix(vec3(.1,.75,.5), vec3(.5,.25,.85), smoothstep(-.6,.6,p.x+w))*.6;
      }
      if (fever > .01) {
        float a = atan(p.y+.02, p.x);
        float r = smoothstep(.1,.9,.5+.5*sin(a*14.+time*.9));
        c += fever*(.05+.12*r)*vec3(1.,.82,.92)*smoothstep(0.,.5,length(p));
      }
      c += (hash(gl_FragCoord.xy+fract(time))-.5)/255.;
      gl_FragColor = vec4(c,1.);
    }`,
};

export const matte = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });

export class World {
  constructor(scene) {
    this.scene = scene;
    const raw = () => ({ value: new THREE.Vector3() });
    this.uniforms = {
      top: raw(), bottom: raw(), time: { value: 0 }, stars: { value: 0 }, aurora: { value: 0 },
      fever: { value: 0 }, climb: { value: 0 }, aspect: { value: 1 },
    };
    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ ...skyShader, uniforms: this.uniforms, depthTest: false, depthWrite: false }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);

    this.hemi = new THREE.HemisphereLight('#ffffff', '#c99fc0', 1.5);
    this.sun = new THREE.DirectionalLight('#ffffff', 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 });
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.hemi, this.sun, this.sun.target);

    this.drifters = [];
    this.buildIsland();
    this.buildClouds();
    this.buildBalloons();
    this.buildPlanets();
    this.level = 0;
    this.feverAmount = 0;
    this.color = new THREE.Color();
    this.update(0, 0, 0, false, 1);
  }

  add(geo, mat, x, y, z, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  buildIsland() {
    const g = new THREE.Group();
    const profile = [[0, 0], [4.9, 0], [5.25, -0.08], [5.4, -0.3], [5.3, -0.55], [4.7, -0.95], [3.4, -2.1], [2.3, -3], [1, -3.9], [0, -4.2]];
    const grass = profile.slice(0, 5).map(([x, y]) => new THREE.Vector2(x, y)).reverse();
    const rock = profile.slice(4).map(([x, y]) => new THREE.Vector2(x, y)).reverse();
    this.add(new THREE.LatheGeometry(grass, 72), matte('#7ed6a5'), 0, 0, 0, g);
    this.add(new THREE.LatheGeometry(rock, 72), matte('#c58fb4'), 0, 0, 0, g);
    this.add(new THREE.CylinderGeometry(2.75, 2.85, 0.14, 72), matte('#fff1e6'), 0, 0.05, 0, g);

    const crown = new THREE.SphereGeometry(1, 28, 20);
    const trunk = new THREE.CylinderGeometry(0.06, 0.09, 0.6, 12);
    const bark = matte('#a5698a');
    const leaves = ['#4fc596', '#ff9fb2', '#6fd3ab', '#ffc58a'].map((c) => matte(c));
    [[-3.5, 1.9, 0.62], [-3, 2.9, 0.42], [3.6, -1.9, 0.6], [2.7, -3.3, 0.46], [-3.7, -1.6, 0.5], [-2.4, -3.5, 0.58], [4.2, 0.6, 0.34], [0.8, 4.2, 0.34]]
      .forEach(([x, z, s], i) => {
        this.add(trunk, bark, x, 0.3, z, g);
        this.add(crown, leaves[i % 4], x, 0.5 + s, z, g).scale.set(s, s * 1.15, s);
      });
    const stone = matte('#e9dcee');
    [[3.1, 2.6, 0.24], [3.5, 2.35, 0.15], [-1.3, 4, 0.18]].forEach(([x, z, s]) =>
      this.add(crown, stone, x, 0.05, z, g).scale.set(s, s * 0.7, s));
    g.position.y = -BLOCK_H / 2 - 0.12;
    this.scene.add(g);
  }

  buildClouds() {
    const puff = new THREE.SphereGeometry(1, 24, 18);
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#cfd6ff', emissiveIntensity: 0.28 });
    // [angle around the tower, distance, height in blocks, size]
    // The camera sits at 0.8 rad, so angles near 3.9 are kept clear: that is behind the score.
    [[2.5, 13, -5, 1.5], [5.4, 12, -7, 1.3], [2.75, 15, 4, 1.3], [1.9, 11, 11, 1.1], [5.7, 11, 15, 1.2], [2.6, 14, 18, 1.6],
      [5.2, 14, 23, 1.4], [2.1, 12, 26, 1.3], [5.5, 13, 30, 1.6], [2.65, 14, 37, 1.3], [5.25, 14, 44, 1.2]]
      .forEach(([a, r, h, s], i) => {
        const c = new THREE.Group();
        [[0, 0, 0, 1], [1.05, -0.18, 0.1, 0.72], [-1.05, -0.2, 0, 0.68], [0.45, 0.28, -0.35, 0.7], [-1.75, -0.38, 0.1, 0.42], [1.8, -0.4, 0, 0.44]]
          .forEach(([x, y, z, k]) => {
            const m = this.add(puff, mat, x, y, z, c);
            m.scale.set(k, k * 0.82, k * 0.9);
            m.castShadow = m.receiveShadow = false;
          });
        c.scale.setScalar(s);
        c.rotation.y = Math.PI / 4;
        this.drift(c, a, r, h, 0.35, i);
      });
  }

  buildBalloons() {
    const pts = [[0.02, 1.2], [0.5, 1.08], [0.9, 0.7], [1.02, 0.2], [0.85, -0.35], [0.5, -0.85], [0.26, -1.15]];
    const curve = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)).reverse());
    const geo = new THREE.LatheGeometry(curve.getPoints(32), 48);
    const basket = matte('#b97a6a');
    [[2.75, 11, 12, '#ff8fa0', '#fff3e4'], [5.35, 10, 24, '#ffc163', '#ff7f8e'], [2.35, 11, 35, '#7ee0d0', '#fff3e4']]
      .forEach(([a, r, h, c1, c2], i) => {
        const colors = [new THREE.Color(c1), new THREE.Color(c2)];
        const g2 = geo.toNonIndexed();
        const p = g2.attributes.position;
        const col = new Float32Array(p.count * 3);
        for (let t = 0; t < p.count; t += 3) {
          const cx = p.getX(t) + p.getX(t + 1) + p.getX(t + 2), cz = p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2);
          const k = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 12) % 2;
          for (let v = 0; v < 3; v++) colors[k].toArray(col, (t + v) * 3);
        }
        g2.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const b = new THREE.Group();
        this.add(g2, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), 0, 0, 0, b);
        this.add(new THREE.CylinderGeometry(0.2, 0.15, 0.28, 20), basket, 0, -1.6, 0, b);
        for (const [x, z] of [[0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]])
          this.add(new THREE.CylinderGeometry(0.01, 0.01, 0.4, 5), basket, x, -1.3, z, b);
        this.drift(b, a, r, h, 0.6, i + 20);
      });
  }

  buildPlanets() {
    const ball = new THREE.SphereGeometry(1, 48, 32);
    const planet = (color, a, r, h, s, ring) => {
      const g = new THREE.Group();
      this.add(ball, matte(color, { emissive: color, emissiveIntensity: 0.18 }), 0, 0, 0, g).castShadow = false;
      if (ring) {
        const m = this.add(new THREE.RingGeometry(1.4, 2.05, 80), new THREE.MeshStandardMaterial({
          color: ring, side: THREE.DoubleSide, transparent: true, opacity: 0.8, emissive: ring, emissiveIntensity: 0.3 }), 0, 0, 0, g);
        m.rotation.x = 0.68; // nearly edge-on to the camera
        m.castShadow = false;
      }
      g.rotation.set(0, Math.PI / 4, 0.3);
      g.scale.setScalar(s);
      this.drift(g, a, r, h, 0.15, h);
    };
    planet('#ffb27d', 2.8, 14, 70, 1.9, '#ffe0c0');
    planet('#8fb6ff', 5.35, 13, 82, 1.1);
    planet('#ff8fb8', 2.3, 13, 95, 1.3);
    planet('#7fe3cf', 5.5, 15, 110, 1.9, '#d9fff4');
    planet('#c6a2ff', 2.7, 14, 128, 1.6);
    planet('#ffd27d', 5.3, 14, 148, 1.5, '#fff0c8');
  }

  drift(obj, angle, radius, blocks, amount, phase) {
    obj.userData = { x: Math.cos(angle) * radius, y: blocks * BLOCK_H, z: Math.sin(angle) * radius, amount, phase };
    this.drifters.push(obj);
    this.scene.add(obj);
  }

  chapterIndex(level) {
    let i = 0;
    while (i + 1 < CHAPTERS.length && level >= CHAPTERS[i + 1].at) i++;
    return i;
  }

  update(dt, time, level, fever, aspect, focus) {
    this.level += (level - this.level) * (1 - Math.exp(-dt * 2));
    this.feverAmount += ((fever ? 1 : 0) - this.feverAmount) * (1 - Math.exp(-dt * 4));
    const i = this.chapterIndex(this.level);
    const a = CHAPTERS[i];
    const b = CHAPTERS[Math.min(i + 1, CHAPTERS.length - 1)];
    // Hold each chapter for a while, then blend into the next one.
    const t = a === b ? 0 : THREE.MathUtils.smoothstep((this.level - a.at) / (b.at - a.at), 0.45, 1);
    const u = this.uniforms;
    const mix = (key) => this.color.copy(a[key]).lerp(b[key], t);
    for (const [name, key] of [['top', 'topC'], ['bottom', 'bottomC']]) {
      mix(key);
      // Peach to cyan would pass through grey, so bend the blend through pink.
      if (key === 'bottomC' && a.viaC) this.color.lerp(a.viaC, 2 * t * (1 - t) * 1.5);
      this.color.convertLinearToSRGB();
      u[name].value.set(this.color.r, this.color.g, this.color.b);
    }
    this.sun.color.copy(mix('sunC'));
    this.hemi.color.copy(mix('ambientC'));
    u.stars.value = THREE.MathUtils.lerp(a.stars, b.stars, t);
    u.aurora.value = THREE.MathUtils.lerp(a.aurora, b.aurora, t);
    u.fever.value = this.feverAmount;
    u.time.value = time;
    u.climb.value = this.level;
    u.aspect.value = aspect;
    if (focus) {
      this.sun.target.position.copy(focus);
      this.sun.position.set(focus.x + 5, focus.y + 17, focus.z - 7 + 14);
    }
    for (const o of this.drifters) {
      const d = o.userData;
      const s = Math.sin(time * 0.25 + d.phase * 1.7);
      o.position.set(d.x + s * d.amount * 2, d.y + Math.sin(time * 0.6 + d.phase) * d.amount * 0.4, d.z - s * d.amount * 2);
    }
  }
}
