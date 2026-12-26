// The arcade menu: a row of floating islands, one per game.
import * as THREE from 'three';
import './menu.css';
import { matte, skyShader } from '../games/tower/world.js';
import { setReflections } from '../games/tower/blocks.js';
import { GAMES } from './islands.js';

const ELEVATION = 0.4; // camera tilt, radians
const TAN = Math.tan(THREE.MathUtils.degToRad(14));
const LAST = GAMES.length - 1;
const clamp = THREE.MathUtils.clamp;
const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

export default function createMenu(app) {
  setReflections(app.environment);
  const scene = new THREE.Scene();
  scene.environment = app.environment;
  scene.environmentIntensity = 0.45;
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 300);

  // ---------- sky and light ----------
  const uniforms = {
    top: { value: new THREE.Vector3() }, bottom: { value: new THREE.Vector3() }, time: { value: 0 }, stars: { value: 0 },
    aurora: { value: 0 }, fever: { value: 0 }, climb: { value: 0 }, aspect: { value: 1 },
  };
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...skyShader, uniforms, depthTest: false, depthWrite: false }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  const sun = new THREE.DirectionalLight('#fff3e2', 2.5);
  sun.position.set(3, 17, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 13, bottom: -13, near: 1, far: 45 });
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sky, sun, new THREE.HemisphereLight('#e4dcff', '#c99fc0', 1.5));
  // The sky deepens towards the bottom in each island's colour, which keeps white text readable.
  const tint = { value: new THREE.Vector3() };
  const horizon = new THREE.Mesh(sky.geometry, new THREE.ShaderMaterial({
    uniforms: { tint }, transparent: true, depthWrite: false, // sits at the far plane, behind every island
    vertexShader: skyShader.vertexShader,
    fragmentShader: 'varying vec2 vUv; uniform vec3 tint; void main(){ gl_FragColor = vec4(tint, .8*pow(1.-smoothstep(0., .62, vUv.y), .75)); }',
  }));
  horizon.frustumCulled = false;
  horizon.renderOrder = -9;
  scene.add(horizon);
  // Kept as display-space colours, because the sky shader writes them straight to the screen.
  const skies = GAMES.map((g) => [...g.sky, g.tint].map((c) => new THREE.Color(c).convertLinearToSRGB()));

  // ---------- islands and clouds ----------
  const islands = GAMES.map((g) => {
    const island = g.build();
    scene.add(island.group);
    return { ...island, wobble: 9 };
  });
  const puff = new THREE.SphereGeometry(1, 24, 18);
  const cloudMat = matte('#ffffff', { roughness: 1, emissive: '#cfd6ff', emissiveIntensity: 0.28 });
  // [x, y, z, size, how strongly it follows the swipe]
  const clouds = [[-15, 3.5, -17, 1.7, 5], [13, 6.5, -22, 1.6, 4], [27, 1, -15, 1.9, 6], [41, 6, -20, 1.6, 4.5], [-10, -6.5, -9, 1.3, 8], [11, -6, -7, 1.2, 8.5], [30, -6, -9, 1.4, 8], [4, 10, -30, 1.7, 3], [-24, 9, -26, 1.8, 3.5]]
    .map(([x, y, z, s, follow], i) => {
      const c = new THREE.Group();
      for (const [px, py, pz, k] of [[0, 0, 0, 1], [1.05, -0.18, 0.1, 0.72], [-1.05, -0.2, 0, 0.68], [0.45, 0.28, -0.35, 0.7], [-1.75, -0.38, 0.1, 0.42], [1.8, -0.4, 0, 0.44]]) {
        const m = new THREE.Mesh(puff, cloudMat);
        m.position.set(px, py, pz);
        m.scale.set(k, k * 0.82, k * 0.9);
        c.add(m);
      }
      c.scale.setScalar(s);
      scene.add(c);
      return { c, x, y, z, follow, phase: i * 1.7 };
    });

  // ---------- interface ----------
  const root = document.getElementById('menu');
  root.innerHTML = `
    <h1>Click Click Arcade</h1>
    <button type="button" class="arrow prev" aria-label="Previous game">${icon('M15 5l-7 7 7 7')}</button>
    <button type="button" class="arrow next" aria-label="Next game">${icon('M9 5l7 7-7 7')}</button>
    <div class="info">
      <div class="card" aria-live="polite"><h2></h2><p class="line"></p><p class="best"></p></div>
      <button type="button" class="play"></button>
      <div class="dots" role="group" aria-label="Games">${GAMES.map((g) => `<button type="button" aria-label="${g.name}"><i></i></button>`).join('')}</div>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const [title, info, card, play, prev, next] = ['h1', '.info', '.card', '.play', '.prev', '.next'].map($);
  const dots = [...root.querySelectorAll('.dots button')];

  // ---------- state ----------
  const stored = GAMES.findIndex((g) => g.id === app.save.data.menuFocus);
  let focus = Math.max(0, stored);
  let pos = focus, velocity = 0; // position along the row, in islands
  let leftGap = 1; // extra room on the left when the text sits there
  let gap = 12, distance = 40, pxPerIsland = 400;
  let drag = null; // {moved, from}
  let clock = 0, zoom = 1, openedAt = -1, shown = -1;

  function paint() {
    const g = GAMES[focus];
    const best = app.save.best(g.id);
    $('h2').textContent = g.name;
    $('.line').textContent = g.line;
    $('.best').textContent = g.soon ? 'Not playable yet' : best ? `Best ${best}` : 'No score yet';
    play.textContent = g.soon ? 'Coming soon' : 'Play';
    play.setAttribute('aria-disabled', !!g.soon);
    prev.setAttribute('aria-disabled', focus === 0);
    next.setAttribute('aria-disabled', focus === LAST);
    dots.forEach((d, i) => d.setAttribute('aria-pressed', i === focus));
    if (shown !== focus) {
      card.classList.remove('swap');
      void card.offsetWidth;
      card.classList.add('swap');
    }
    shown = focus;
  }

  function select(i) {
    i = clamp(i, 0, LAST);
    if (i === focus) return;
    focus = i;
    app.save.data.menuFocus = GAMES[i].id;
    app.save.persist();
    paint();
  }

  function wobble(i) {
    islands[i].wobble = 0;
    islands[i].nudge?.();
    if (app.audio.ctx) [0, 2, 1].forEach((n, k) => app.audio.tone(330 * (1 + n * 0.25), { at: k * 0.08, dur: 0.16, vol: 0.1, type: 'triangle' }));
  }

  function open() {
    if (openedAt >= 0) return;
    const g = GAMES[focus];
    if (g.soon) return wobble(focus);
    openedAt = clock;
    app.audio.start();
    app.open(g.id);
  }

  prev.addEventListener('click', () => select(focus - 1));
  next.addEventListener('click', () => select(focus + 1));
  dots.forEach((d, i) => d.addEventListener('click', () => select(i)));
  play.addEventListener('click', () => { app.audio.unlock(); open(); });

  // ---------- layout ----------
  /** Fit the focused island into whatever space the text leaves free. */
  function layout() {
    const w = innerWidth, h = innerHeight;
    const t = title.getBoundingClientRect(), i = info.getBoundingClientRect();
    if (!i.width) return;
    const beside = w > h && h <= 520;
    const area = beside ? { l: i.right, r: w, t: 8, b: h - 8 } : { l: 0, r: w, t: t.bottom, b: i.top };
    const px = Math.max(80, area.r - area.l), py = Math.max(80, area.b - area.t);
    const cx = (area.l + area.r) / 2, cy = (area.t + area.b) / 2;
    const perPx = Math.max(12.6 / py, 12.2 / px); // world units per pixel at the focused island
    distance = (perPx * h) / (2 * TAN);
    gap = Math.min(17, (perPx * px) / 2 + 3.6);
    leftGap = beside ? 2.4 : 1;
    clouds.forEach(({ c, x, y }) => { c.visible = beside ? x > 0 && y > 0 && y < 9 : w > h || y < 5; }); // clear of text and buttons
    pxPerIsland = gap / perPx;
    camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    uniforms.aspect.value = w / h;
    root.style.setProperty('--mid', `${cy}px`);
    root.style.setProperty('--left', `${area.l}px`);
  }
  document.fonts?.ready.then(layout);

  // ---------- picking ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), sphere = new THREE.Sphere(), hit = new THREE.Vector3();
  function pick(e) {
    ray.setFromCamera(ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
    let found = -1, near = Infinity;
    islands.forEach(({ group }, i) => {
      sphere.center.copy(group.position).y += 0.6;
      sphere.radius = 5.2;
      if (!ray.ray.intersectSphere(sphere, hit)) return;
      const d = hit.distanceTo(ray.ray.origin);
      if (d < near) [found, near] = [i, d];
    });
    return found;
  }

  const mixed = new THREE.Color();
  function step(dt) {
    clock += dt;
    if (drag) {
      drag.idle += dt;
      if (drag.idle > 0.08) velocity = 0;
    } else {
      // A critically damped spring carries the swipe's speed into the snap.
      for (let i = 0; i < 2; i++) {
        velocity += (-110 * (pos - focus) - 21 * velocity) * (dt / 2);
        pos += velocity * (dt / 2);
      }
    }
    // Opening rushes in; coming back eases out.
    if (openedAt >= 0) {
      zoom = Math.min(1, zoom + dt / 0.28);
      if (clock - openedAt > 2.5) openedAt = -1; // the game failed to load
    } else zoom *= Math.exp(-dt * 6);
    const push = zoom * zoom * (3 - 2 * zoom);

    const life = app.calm ? 0 : 1;
    islands.forEach((o, i) => {
      const off = i - pos;
      const far = Math.min(1.5, Math.abs(off));
      const g = o.group;
      g.visible = far < 1.5;
      o.wobble += dt;
      const w = Math.exp(-o.wobble * 4) * Math.sin(o.wobble * 19);
      g.position.set(off * gap * (off < 0 ? leftGap : 1), Math.sin(clock * 0.9 + i * 2) * 0.22 * life - far * 0.8, -far * 6);
      g.rotation.set(0, Math.sin(clock * 0.3 + i) * 0.1 * life - off * 0.35, w * 0.12 + Math.sin(clock * 0.7 + i) * 0.012 * life);
      if (g.visible) o.step(clock, dt);
    });
    clouds.forEach(({ c, x, y, z, follow, phase }) => c.position.set(x - pos * follow + Math.sin(clock * 0.12 + phase) * 0.9 * life, y + Math.sin(clock * 0.5 + phase) * 0.2 * life, z));

    const p = clamp(pos, 0, LAST), a = Math.min(LAST - 1, Math.floor(p)), t = THREE.MathUtils.smoothstep(p - a, 0, 1);
    uniforms.time.value = clock;
    // A small lift halfway keeps peach-to-blue from turning grey.
    const lift = 4 * t * (1 - t) * 0.05;
    [uniforms.top, uniforms.bottom, tint].forEach((u, k) => {
      const c1 = mixed.copy(skies[a][k]).lerp(skies[a + 1][k], t);
      u.value.set(c1.r + lift, c1.g - lift * 0.6, c1.b + lift);
    });

    const d = distance * (1 - push * 0.55);
    camera.position.set(0, 0.9 + Math.sin(ELEVATION) * d, Math.cos(ELEVATION) * d);
    camera.lookAt(0, 0.9 + push * 1.2, 0);
  }

  step(0);
  app.renderer.compile(scene, camera);

  return {
    scene, camera, step,
    resize: layout,
    enter() {
      app.hud.state('ready');
      app.hud.fever(null);
      app.audio.mood('play');
      openedAt = -1;
      zoom = 0.6;
      drag = null;
      velocity = 0;
      pos = focus;
      islands.forEach((o) => o.refresh?.(app));
      shown = -1;
      paint();
      // Fetch the games in the background, so opening one never waits for the network.
      setTimeout(() => { import('../games/tower/tower.js').catch(() => {}); import('../games/helix/helix.js').catch(() => {}); }, 600);
    },
    exit() { drag = null; },
    press() {
      if (openedAt < 0) drag = { moved: 0, travel: 0, from: focus, idle: 0, at: performance.now() };
    },
    drag(dx, dy) {
      if (!drag) return;
      drag.moved += Math.hypot(dx, dy);
      if (drag.moved < 8) return;
      const now = performance.now();
      const seconds = Math.max(0.004, (now - drag.at) / 1000);
      drag.at = now;
      drag.idle = 0;
      const edge = (pos < 0 && dx > 0) || (pos > LAST && dx < 0) ? 0.3 : 1; // rubber band
      const move = (-dx / pxPerIsland) * edge;
      pos = clamp(pos + move, -0.35, LAST + 0.35);
      velocity = velocity * 0.6 + clamp(move / seconds, -9, 9) * 0.4;
    },
    release(e) {
      if (!drag) return;
      const { moved, from } = drag;
      drag = null;
      if (moved >= 8) {
        // Any deliberate swipe moves on by one; a small nudge springs back.
        const swing = pos - from + velocity * 0.16;
        if (Math.abs(swing) > 0.17) select(from + Math.sign(swing));
        return;
      }
      velocity = 0;
      if (e.type === 'pointercancel') return;
      const i = pick(e);
      if (i === focus) open();
      else if (i >= 0) select(i);
    },
    key(code, down) {
      if (!down || openedAt >= 0) return;
      if (code === 'ArrowLeft' || code === 'KeyA') select(focus - 1);
      else if (code === 'ArrowRight' || code === 'KeyD') select(focus + 1);
      else open();
    },
    debug: { get focus() { return focus; }, get pos() { return pos; }, get opening() { return openedAt >= 0; }, get wobble() { return islands[focus].wobble; }, renderer: app.renderer },
  };
}
