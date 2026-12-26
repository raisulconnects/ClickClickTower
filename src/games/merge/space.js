// Everything around the planets: lights, deep space, the glass jar, guides and light effects.
import * as THREE from 'three';
import { matte, skyShader } from '../tower/world.js';
import { DROP_Y, JAR_H, JAR_W, LINE_Y } from './config.js';

// [top, bottom] of the sky for each highest planet reached.
const SKIES = [
  ['#14153f', '#5146a8'], ['#1a1648', '#6a4ab4'], ['#28154d', '#93489f'], ['#301650', '#a94f92'], ['#10204f', '#2f72b4'],
  ['#12184f', '#4353c4'], ['#0d2850', '#25909d'], ['#291a52', '#9a5f9c'], ['#34164e', '#bb5680'], ['#3b1450', '#dd6b62'],
].map((pair) => pair.map((c) => new THREE.Color(c).convertLinearToSRGB()));
const RADIUS = JAR_W / 2;
const RINGS = 10;

const flat = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }';
const overlay = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial({
  uniforms, vertexShader: flat, fragmentShader, transparent: true, depthWrite: false, ...extra });

export class SpaceView {
  constructor(scene, calm = false) {
    this.scene = scene;
    this.calm = calm;
    this.level = this.fever = this.danger = this.beat = 0;
    this.aspect = 0;
    this.buildSky();
    this.buildJar();
    this.buildGuides();
    this.buildFlashes();
    this.buildRocks();
    this.update(0, 0, { aspect: 1, fever: false, danger: 0, level: 0 });
  }

  buildSky() {
    const u = (this.sky = Object.fromEntries(['time', 'aurora', 'fever', 'climb'].map((k) => [k, { value: 0 }])));
    u.stars = { value: 1 };
    u.aspect = { value: 1 };
    u.top = { value: new THREE.Vector3() };
    u.bottom = { value: new THREE.Vector3() };
    const quad = new THREE.PlaneGeometry(2, 2);
    const back = new THREE.Mesh(quad, new THREE.ShaderMaterial({ ...skyShader, uniforms: u, depthTest: false, depthWrite: false }));
    // Two slow veils of coloured gas
    const nebula = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      uniforms: { time: u.time, aspect: u.aspect, tint: u.bottom }, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, vertexShader: skyShader.vertexShader,
      fragmentShader: `
        varying vec2 vUv; uniform float time, aspect; uniform vec3 tint;
        void main(){
          vec2 p = vec2((vUv.x-.5)*aspect, vUv.y-.5)*2.6;
          vec2 q = p + vec2(sin(p.y*1.9+time*.05)+.5*sin(p.y*4.3-1.), cos(p.x*1.6-time*.04)+.5*cos(p.x*3.7+2.))*.42;
          float a = pow(.5+.5*sin(q.x*1.5+q.y*2.1+.6), 3.);
          float b = pow(.5+.5*sin(q.x*-1.9+q.y*1.4+2.8), 4.);
          float wisps = .75+.25*sin(q.x*7.+q.y*5.+sin(q.y*6.)*1.3);
          gl_FragColor = vec4((a*mix(tint, vec3(.95,.35,.75), .45) + b*vec3(.2,.5,.95))*wisps*.26, 1.);
        }`,
    }));
    back.frustumCulled = nebula.frustumCulled = false;
    back.renderOrder = -10;
    nebula.renderOrder = -9;

    const sun = new THREE.DirectionalLight('#fff4e6', 2.25);
    sun.position.set(-4.5, 14, 13);
    sun.target.position.set(0, 3.8, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -5.5, right: 5.5, top: 6.5, bottom: -6.5, near: 1, far: 34 });
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(back, nebula, sun, sun.target, new THREE.HemisphereLight('#dfdcff', '#a878c4', 1.25));
  }

  buildJar() {
    // Wall and rounded foot, just outside the space the planets use
    const R = RADIUS + 0.12, C = 0.5, B = -0.16;
    const wall = [new THREE.Vector2(0.01, B)];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * (Math.PI / 2);
      wall.push(new THREE.Vector2(R - C + Math.sin(a) * C, B + C * 0.62 - Math.cos(a) * C * 0.62));
    }
    wall.push(new THREE.Vector2(R, JAR_H * 0.5), new THREE.Vector2(R, JAR_H));
    const geo = new THREE.LatheGeometry(wall, 96);
    this.glass = { danger: { value: 0 }, pulse: { value: 0 } };
    const glass = (side, base, edge, shine) => new THREE.ShaderMaterial({
      uniforms: { ...this.glass, base: { value: base }, edge: { value: edge }, shine: { value: shine } },
      transparent: true, depthWrite: false, side,
      vertexShader: 'varying vec3 n, v, w; void main(){ w = position; vec4 p = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
      fragmentShader: `
        varying vec3 n, v, w; uniform float base, edge, shine, danger, pulse;
        void main(){
          float rim = pow(1.-abs(dot(normalize(n), normalize(v))), 2.6);
          float tall = smoothstep(.5,1.6,w.y)*smoothstep(${JAR_H.toFixed(2)},${(JAR_H - 1.6).toFixed(2)},w.y);
          float a = atan(w.x, w.z);
          float streak = (smoothstep(.1,.03,abs(a+.98)) + .55*smoothstep(.035,.01,abs(a+.79)) + .5*smoothstep(.05,.015,abs(a-1.02)))*tall*shine;
          float warn = danger*(.4+.6*pulse)*smoothstep(${(LINE_Y - 3.5).toFixed(2)},${JAR_H.toFixed(2)},w.y);
          vec3 c = mix(vec3(.80,.84,1.), vec3(1.), max(rim, streak));
          gl_FragColor = vec4(mix(c, vec3(1.,.72,.62), warn), base + edge*rim + streak*.42 + warn*.2);
        }`,
    });
    this.back = new THREE.Mesh(geo, glass(THREE.BackSide, 0.1, 0.4, 0));
    const front = new THREE.Mesh(geo, glass(THREE.FrontSide, 0.015, 0.75, 1));
    const rimGeo = new THREE.TorusGeometry(R + 0.02, 0.1, 18, 110);
    const rim = new THREE.Mesh(rimGeo, new THREE.ShaderMaterial({
      uniforms: this.glass, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 n, v; void main(){ vec4 p = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
      fragmentShader: `varying vec3 n, v; uniform float danger, pulse; void main(){
        float f = pow(1.-max(dot(n,v),0.), 1.6);
        float s = smoothstep(.86,.97,dot(n, normalize(vec3(-.25,.8,.55))));
        gl_FragColor = vec4(mix(vec3(.88,.9,1.), vec3(1.,.8,.7), danger*pulse)+s*.3, .34+.4*f+.5*s); }`,
    }));
    rim.position.y = JAR_H;
    rim.rotation.x = Math.PI / 2;
    this.back.renderOrder = 1;
    front.renderOrder = 6;
    rim.renderOrder = 7;

    // Frosted floor, and a stand that anchors the jar in space
    const floor = new THREE.Mesh(new THREE.CircleGeometry(RADIUS + 0.02, 72), matte('#b9aef0', { emissive: '#8f82dd', emissiveIntensity: 0.25 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.015;
    floor.receiveShadow = true;
    const profile = [[0.01, -0.95], [2.1, -0.95], [2.5, -0.9], [3.3, -0.62], [3.46, -0.48], [3.46, -0.36], [3.36, -0.25], [3.2, -0.22], [0.01, -0.22]];
    const stand = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48), 80), matte('#9d8cf0', { roughness: 0.45 }));
    stand.receiveShadow = true;
    this.jar = new THREE.Group();
    this.jar.add(this.back, front, rim, floor, stand);
    this.scene.add(this.jar);
  }

  buildGuides() {
    this.line = { time: this.sky.time, danger: this.glass.danger, pulse: this.glass.pulse };
    const line = new THREE.Mesh(new THREE.PlaneGeometry(JAR_W - 0.16, 0.9), overlay(this.line, `
      varying vec2 vUv; uniform float time, danger, pulse;
      void main(){
        float y = abs(vUv.y-.5)*.9;
        float size = .026 + danger*(.022+.022*pulse);
        float dash = abs(fract(vUv.x*17. - time*danger*.9)-.5);
        float d = smoothstep(size+.012, size, y)*smoothstep(.31,.27,dash);
        float glow = exp(-y*y*26.)*danger*(.28+.5*pulse);
        float ends = smoothstep(0.,.04,vUv.x)*smoothstep(1.,.96,vUv.x);
        gl_FragColor = vec4(mix(vec3(1.), vec3(1.,.8,.55), danger*.8), (d*(.42+.58*danger)+glow)*ends);
      }`, { depthTest: false }));
    line.position.set(0, LINE_Y, 0);
    line.renderOrder = 8;

    this.guide = { time: this.sky.time, span: { value: 1 }, width: { value: 1 } };
    this.aim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), overlay(this.guide, `
      varying vec2 vUv; uniform float time, span, width;
      void main(){
        float x = (vUv.x-.5)*width, down = (1.-vUv.y)*span;
        vec2 cell = vec2(x, (fract(down*2.4 - time*.8)-.5)/2.4);
        float dots = smoothstep(.062,.042,length(cell));
        float beam = smoothstep(.5,.38,abs(vUv.x-.5));
        float fade = smoothstep(0.,.05,vUv.y)*(.35+.65*vUv.y);
        gl_FragColor = vec4(1.,1.,1., (dots*.75 + beam*.085)*fade);
      }`));
    this.aim.visible = false;
    this.aim.renderOrder = 2;
    this.scene.add(line, this.aim);
  }

  buildFlashes() {
    const geo = new THREE.PlaneGeometry(2, 2);
    const fragment = `
      varying vec2 vUv; uniform float age, nova; uniform vec3 color;
      void main(){
        vec2 p = (vUv-.5)*2.; float d = length(p), out1 = 1.-pow(1.-age,3.), left = 1.-age;
        float r = mix(.42,.9,out1), w = mix(.12,.03,out1);
        float ring = smoothstep(w,0.,abs(d-r))*left*1.25;
        float core = exp(-d*d*(5.+age*8.))*pow(left,3.)*.75;
        float a = atan(p.y,p.x);
        float r2 = mix(.05,.62,out1);
        float rays = pow(.5+.5*sin(a*12.+age*1.2),3.)*smoothstep(r,.0,d)*left*left*.75 + smoothstep(w,0.,abs(d-r2))*left*.55;
        float k = ring + core + nova*(rays + exp(-d*d*9.)*pow(left,1.5)*1.4);
        gl_FragColor = vec4(mix(color, vec3(1.), clamp(core+ring*.6+nova*exp(-d*d*7.)*left,0.,1.)), clamp(k,0.,1.)*smoothstep(1.,.9,d));
      }`;
    this.flashes = Array.from({ length: RINGS + 1 }, (_, i) => {
      const u = { age: { value: 1 }, nova: { value: i === RINGS ? 1 : 0 }, color: { value: new THREE.Vector3(1, 1, 1) } };
      const mesh = new THREE.Mesh(geo, overlay(u, fragment, { depthTest: false }));
      mesh.renderOrder = i === RINGS ? 10 : 9;
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, u, time: i === RINGS ? 1.5 : 0.5 };
    });
    this.turn = 0;
    this.shown = new THREE.Color();
  }

  buildRocks() {
    const geo = new THREE.SphereGeometry(1, 28, 20);
    const p = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 1 + 0.13 * Math.sin(v.x * 3.1 + 1) + 0.11 * Math.sin(v.y * 4.2 + v.z * 2) - 0.08 * Math.cos(v.z * 5.3 + v.x);
      p.setXYZ(i, v.x * k, v.y * k * 0.82, v.z * k);
    }
    geo.computeVertexNormals();
    const mats = ['#8a78c9', '#a884c2', '#6f79cf'].map((c) => matte(c, { emissive: c, emissiveIntensity: 0.12 }));
    // [side or 0 for above and below, across 0..1, height, size]
    this.rocks = [[-1, 0.3, 8.4, 0.42], [-1, 0.72, 5.6, 0.75], [-1, 0.42, 1.7, 0.34], [-1, 0.86, -0.4, 0.5], [1, 0.34, 7.2, 0.36], [1, 0.8, 8.9, 0.6],
      [1, 0.55, 3.6, 0.5], [1, 0.3, 0.2, 0.3], [0, -0.7, -3.4, 0.4], [0, 0.66, -4.1, 0.55], [0, 0.1, -5.2, 0.3]].map(([side, across, y, s], i) => {
      const mesh = new THREE.Mesh(geo, mats[i % 3]);
      mesh.scale.setScalar(s);
      mesh.rotation.set(i, i * 2.1, i * 0.7);
      this.scene.add(mesh);
      return { mesh, side, across, y, s, x: 0, phase: i * 1.9 };
    });
  }

  /** Rocks keep to whatever space the jar leaves free on this screen shape. */
  layout(aspect) {
    this.aspect = aspect;
    const halfH = Math.max(6.2, 3.6 / aspect), halfW = halfH * aspect;
    this.rocks.forEach((o) => {
      if (o.side) {
        const start = o.side > 0 ? 6.2 : 4.9; // the upcoming planets sit right of the jar
        const room = halfW - start + 0.2;
        o.mesh.visible = room > 0.9;
        o.x = o.side * (start + o.across * Math.min(room, 9));
      } else {
        o.mesh.visible = halfH > 7;
        o.x = o.across * halfW;
      }
    });
  }

  setAim(x, r, visible) {
    this.aim.visible = visible;
    if (!visible) return;
    const top = DROP_Y - r;
    this.aim.position.set(x, top / 2, 0);
    this.aim.scale.set(r * 2, top, 1);
    this.guide.span.value = top;
    this.guide.width.value = r * 2;
  }

  /** `color` is a THREE.Color. The ring starts at the planet's edge, radius r. */
  flash(x, y, r, color) {
    const f = this.flashes[this.turn];
    this.turn = (this.turn + 1) % RINGS;
    this.shown.copy(color).convertLinearToSRGB();
    f.u.color.value.set(this.shown.r, this.shown.g, this.shown.b);
    this.fire(f, x, y, r * 2.2 + 0.25);
  }

  supernova(x, y) {
    const f = this.flashes[RINGS];
    f.u.color.value.set(1, 0.78, 0.42);
    this.fire(f, x, y, this.calm ? 5 : 8.5);
  }

  fire(f, x, y, size) {
    f.u.age.value = 0;
    f.mesh.position.set(x, y, 0);
    f.mesh.scale.setScalar(size);
    f.mesh.visible = true;
  }

  /** Jump straight to the current state and drop any effects still playing. */
  snap() {
    this.snapping = true;
    this.fever = this.danger = 0;
    this.flashes.forEach((f) => { f.mesh.visible = false; });
    this.aim.visible = false;
  }

  /** Shows one of everything, so its shaders are ready before play. Follow with snap(). */
  warmUp() {
    this.setAim(0, 0.5, true);
    this.flash(0, 4, 1, this.shown);
    this.supernova(0, 4);
    this.rocks.forEach((o) => { o.mesh.visible = true; });
    this.aspect = 0; // lay the rocks out again on the next update
  }

  update(dt, time, { aspect, fever, danger, level }) {
    if (aspect !== this.aspect) this.layout(aspect);
    const ease = (rate) => (this.snapping ? 1 : 1 - Math.exp(-dt * rate));
    this.level += (level - this.level) * ease(1.2);
    this.fever += ((fever ? 1 : 0) - this.fever) * ease(4);
    this.danger += (danger - this.danger) * ease(6);
    this.snapping = false;
    const motion = this.calm ? 0 : time;

    const i = Math.min(SKIES.length - 2, Math.floor(this.level)), t = this.level - i;
    const u = this.sky;
    for (let k = 0; k < 2; k++) {
      const c = this.shown.copy(SKIES[i][k]).lerp(SKIES[i + 1][k], t);
      (k ? u.bottom : u.top).value.set(c.r, c.g, c.b);
    }
    u.time.value = motion;
    u.climb.value = motion * 0.35;
    u.fever.value = this.fever * (this.calm ? 0.5 : 1);
    u.aspect.value = aspect;
    this.beat += dt * (4 + 5 * this.danger); // quickens with danger
    this.glass.danger.value = this.danger;
    this.glass.pulse.value = this.calm ? 0.6 : 0.5 + 0.5 * Math.sin(this.beat);

    for (const f of this.flashes) {
      if (!f.mesh.visible) continue;
      f.u.age.value += dt / f.time;
      if (f.u.age.value >= 1) f.mesh.visible = false;
    }
    for (const o of this.rocks) {
      if (!o.mesh.visible) continue;
      o.mesh.position.set(o.x + Math.sin(motion * 0.3 + o.phase) * 0.18, o.y + Math.sin(motion * 0.5 + o.phase) * 0.25, -2);
      if (!this.calm) { o.mesh.rotation.y += dt * 0.12; o.mesh.rotation.x += dt * 0.07; }
    }
  }
}
