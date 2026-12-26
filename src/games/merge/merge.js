import * as THREE from 'three';
import { DROP_Y, FEVER_CHAIN, FEVER_SECONDS, JAR_W, PLANETS } from './config.js';
import { MergeSim } from './core.js';
import { makePlanet, planetColor, preparePlanets } from './planets.js';
import { SpaceView } from './space.js';
import { Effects } from '../../shared/effects.js';
import { note } from '../../shared/audio.js';
import { resultMessage } from '../../shared/save.js';

const TAN = Math.tan(THREE.MathUtils.degToRad(14));
const TILT = 0.12;
const KEY_SPEED = 6;
const DRAG_START = 8; // pixels before the press that starts a run also counts as aiming
const KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

export default function createMerge(app) {
  const { audio, hud, calm } = app;
  const save = app.save.game('merge', { best: 0, bestLevel: 0 });
  const scene = new THREE.Scene();
  scene.environment = app.environment;
  scene.environmentIntensity = 0.45;
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 200);
  preparePlanets(app.renderer);
  const space = new SpaceView(scene, calm);
  const fx = new Effects(scene);

  // ---------- planets on screen ----------
  // Each view is an outer group (position and squash) around a planet that rolls inside it.
  const spare = PLANETS.map(() => []);
  const views = new Map(); // ball id -> view
  function takeView(level) {
    let v = spare[level].pop();
    if (!v) {
      v = { level, outer: new THREE.Group(), planet: makePlanet(level), squash: 0 };
      v.outer.add(v.planet);
    }
    v.squash = 0;
    v.planet.rotation.z = 0;
    v.outer.scale.setScalar(1);
    scene.add(v.outer);
    return v;
  }
  function giveBack(v) {
    scene.remove(v.outer);
    spare[v.level].push(v);
  }
  function place(v, x, y, r) {
    v.outer.position.set(x, y, 0);
    const s = v.squash * 0.16;
    v.outer.scale.set(r * (1 + s), r * (1 - s), r);
  }

  // ---------- upcoming planets ----------
  // A column beside the jar on wide screens, a row under the score on narrow ones.
  const panel = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.13, depthWrite: false, toneMapped: false });
  const column = new THREE.Mesh(pill(1.35, 4.85), panel), row = new THREE.Mesh(pill(4.7, 0.92), panel);
  column.position.set(JAR_W / 2 + 1.25, 5.3, -0.5);
  row.position.set(0, 10.02, -0.5);
  column.renderOrder = row.renderOrder = -5;
  scene.add(column, row);
  const COLUMN_Y = [6.35, 5.3, 4.4, 3.55], ROW_X = [-0.5, 0.42, 1.22, 1.92];
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture('Next'), transparent: true, depthWrite: false, toneMapped: false }));
  label.scale.set(1.3, 0.65, 1);
  scene.add(label);

  // ---------- state ----------
  let state = 'ready'; // ready | play | over
  let sim, held = null; // held is a view
  let queue = [], shownDrops = 0; // views of the upcoming planets, each with its own x, y and size
  let wide = true, scoreBottom = 0.22;
  let aim = 0, shownAim = 0, heldGrow = 0, pending = false;
  let press = null; // {moved, starts} while a finger or button is down
  let clock = 0, demoWait = 0, kick = 0, landedAt = 0, shownChain = 0;
  let topLevel = 0, startBest = 0, overAt = 0;
  let aspect = 1, height = 14, centre = 5.5;
  const keys = new Set();

  function clearViews() {
    views.forEach(giveBack);
    views.clear();
    if (held) giveBack(held);
    queue.forEach(giveBack);
    held = null;
    queue = [];
  }

  function reset() {
    clearViews();
    fx.clear();
    sim = new MergeSim();
    shownDrops = 0;
    aim = shownAim = heldGrow = demoWait = kick = topLevel = shownChain = 0;
    pending = false;
    startBest = save.best;
  }

  function start() {
    reset();
    space.snap();
    state = 'play';
    audio.mood('play');
    audio.start();
    hud.goal(save.best);
    hud.score(0);
    hud.streak(0);
    hud.state('play');
    scoreBottom = hud.scoreBottom();
  }

  function dropNow() {
    pending = false;
    shownAim = sim.clampAim(aim);
    if (!sim.drop(shownAim)) return;
    heldGrow = 0;
    if (audio.ctx) audio.tone(note(2), { dur: 0.12, vol: 0.07, slide: 0.6, wet: false });
  }
  /** A drop asked for during the short cooldown happens as soon as it ends. */
  function requestDrop() {
    if (state === 'play') pending = true;
  }

  // ---------- events from the rules ----------
  const area = { x: 0, z: 0, w: 1, d: 0.5 };
  function burst(e, r, color, count, power) {
    area.x = e.x;
    area.w = r * 1.4;
    fx.burst(area, e.y, color, count, power);
  }

  function handle(e) {
    const live = state === 'play';
    if (e.type === 'land') {
      const v = views.get(e.ball.id);
      if (v) v.squash = Math.max(v.squash, Math.min(1, e.speed / 9));
      if (live && audio.ctx && clock - landedAt > 0.05) {
        landedAt = clock;
        audio.tone(150 - e.ball.level * 7, { dur: 0.12, vol: Math.min(0.22, 0.03 + e.speed * 0.018), slide: 0.55, wet: false });
      }
    } else if (e.type === 'merge') {
      const { r } = PLANETS[e.level];
      const color = planetColor(e.level);
      space.flash(e.x, e.y, r, color);
      burst(e, r, color, Math.min(10 + e.level * 3 + e.chain * 3, 45), 0.8 + e.level * 0.07);
      if (!live) return;
      kick = Math.max(kick, 0.15 + e.level * 0.07);
      if (audio.ctx) {
        audio.bell(note(Math.min(e.chain - 1, 11)), 0, 0.2);
        if (e.chain >= 3) audio.bell(note(Math.min(e.chain + 1, 13)), 0.07, 0.09);
        audio.thump(0.16 + e.level * 0.03);
      }
      navigator.vibrate?.(8 + e.level * 2);
      if (hud.score(sim.score, true)) audio.record();
      app.save.record('merge', sim.score);
      if (e.chain >= 2) hud.pop(`Chain ×${e.chain}`);
      if (e.level > topLevel) {
        topLevel = e.level;
        if (e.level > save.bestLevel) {
          save.bestLevel = e.level;
          app.save.persist();
          if (e.level >= 5) audio.record();
          if (e.level >= 5) hud.toast(`${PLANETS[e.level].name}!`, 'Your biggest planet yet');
        }
      }
    } else if (e.type === 'supernova') {
      const color = planetColor(PLANETS.length - 1);
      space.supernova(e.x, e.y);
      burst(e, 2, color, 120, 2);
      if (!live) return;
      kick = 1;
      audio.fever();
      navigator.vibrate?.([30, 30, 60]);
      if (hud.score(sim.score, true)) audio.record();
      app.save.record('merge', sim.score);
      hud.toast('Supernova!', `${e.points} points`);
    } else if (!live) {
      return;
    } else if (e.type === 'fever') {
      audio.fever();
      audio.mood('fever');
      hud.toast('Fever', 'Double points');
    } else if (e.type === 'feverEnd') {
      audio.mood('play');
    } else if (e.type === 'over') gameOver();
  }

  function gameOver() {
    state = 'over';
    overAt = performance.now();
    press = null;
    pending = false;
    audio.over();
    audio.mood('over');
    navigator.vibrate?.([20, 40, 30]);
    const goal = PLANETS[save.bestLevel + 1];
    hud.over({
      message: resultMessage(sim.score, startBest),
      stats: `Biggest planet ${PLANETS[sim.maxLevel].name} · best chain ${sim.bestChain}`,
      note: goal ? `Next to discover: ${goal.name}` : 'You have discovered every planet',
      hint: `${app.press} to play again`,
    });
  }

  // ---------- aiming ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  function aimAt(e) {
    ray.setFromCamera(ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
    if (ray.ray.intersectPlane(plane, hit)) aim = THREE.MathUtils.clamp(hit.x, -JAR_W / 2, JAR_W / 2);
  }

  // ---------- frame ----------
  function syncViews() {
    for (const [id, v] of views) if (!v.seen) { giveBack(v); views.delete(id); } else v.seen = false;
  }

  function step(dt) {
    clock += dt;
    const live = state === 'play';

    if (live) {
      let turn = 0;
      keys.forEach((k) => { turn += KEYS[k]; });
      if (turn) aim = sim.clampAim(aim + Math.sign(turn) * KEY_SPEED * dt);
      if (pending && sim.ready) dropNow();
    } else if (state === 'ready' && sim.balls.length < 13 && (demoWait -= dt) < 0) {
      // Behind the title, a few planets fall in to show how it works.
      demoWait = 0.75;
      sim.drop(sim.clampAim((Math.random() - 0.5) * JAR_W));
    }

    for (const e of sim.step(dt)) handle(e);

    for (const b of sim.balls) {
      let v = views.get(b.id);
      if (!v) views.set(b.id, (v = takeView(b.level)));
      v.seen = true;
      v.squash *= Math.exp(-dt * 11);
      v.planet.rotation.z = b.angle;
      place(v, b.x, b.y, b.r);
    }
    syncViews();

    // The planet in hand, and the one after it.
    const showing = state === 'play';
    if (held && (!showing || held.level !== sim.current || !sim.ready)) { giveBack(held); held = null; }
    if (showing && sim.ready && !held) held = takeView(sim.current);
    const target = sim.clampAim(aim);
    shownAim += (target - shownAim) * (1 - Math.exp(-dt * 38));
    if (held) {
      heldGrow = Math.min(1, heldGrow + dt * 7);
      place(held, shownAim, DROP_Y, PLANETS[sim.current].r * (0.4 + 0.6 * heldGrow * (2 - heldGrow)));
    }
    showQueue(dt, showing);
    space.setAim(shownAim, PLANETS[sim.current].r, !!held);

    if (live && sim.chain !== shownChain) hud.streak((shownChain = sim.chain));
    const fever = live && sim.fever > 0;
    hud.fever(fever ? sim.fever / FEVER_SECONDS : null);

    const [h, c] = framing();
    const k = 1 - Math.exp(-dt * 5);
    height += (h - height) * k;
    centre += (c - centre) * k;
    kick *= Math.exp(-dt * 11);
    aimCamera();
    space.update(dt, clock, { aspect, fever, danger: sim.danger, level: live || state === 'over' ? sim.maxLevel : 0 });
    fx.update(dt);
  }

  /** Each drop moves the line up by one, and a new planet slides in at the end. */
  function showQueue(dt, showing) {
    label.visible = showing;
    column.visible = showing && wide;
    row.visible = showing && !wide;
    if (!showing) {
      queue.forEach(giveBack);
      queue = [];
      return;
    }
    for (; shownDrops < sim.drops; shownDrops++) if (queue.length) giveBack(queue.shift());
    if (wide) label.position.set(column.position.x, 7.22, 0);
    else label.position.set(-1.62, row.position.y, 0);
    const k = 1 - Math.exp(-dt * 13);
    sim.queue.forEach((level, i) => {
      const x = wide ? column.position.x : ROW_X[i], y = wide ? COLUMN_Y[i] : row.position.y;
      // The next one is the biggest; sizes still hint at which planet is which.
      const size = (0.17 + PLANETS[level].r * 0.25) * (i ? 0.92 - i * 0.06 : 1.12);
      let v = queue[i];
      if (!v) {
        v = queue[i] = takeView(level);
        Object.assign(v, { x: wide ? x : x + 0.5, y: wide ? y - 0.5 : y, size: 0.01 });
      }
      v.x += (x - v.x) * k;
      v.y += (y - v.y) * k;
      v.size += (size - v.size) * k;
      place(v, v.x, v.y, v.size);
    });
  }

  /** Visible height in world units and its centre: room for the score in play, for the titles otherwise. */
  function framing() {
    if (state === 'play') {
      // From the jar's foot to the top planet has to fit below the score.
      const need = ((wide ? 9.5 : 10.55) + 1.2) / (1 - scoreBottom);
      const h = Math.max(need, (JAR_W + 1.1) / aspect);
      return [h, h / 2 - 1.2 - (h - need) * 0.5];
    }
    // A lost run is piled past the rim, so it needs more room under the text.
    const h = Math.max(state === 'over' ? 19.5 : 17.5, ((JAR_W + 1.1) / aspect) * 1.12);
    return [h, h * 0.35 - 0.6];
  }
  function aimCamera() {
    const distance = height / (2 * TAN);
    const y = centre - (calm ? 0 : kick * 0.1);
    camera.position.set(0, y + Math.sin(TILT) * distance, Math.cos(TILT) * distance);
    camera.lookAt(0, y, 0);
  }

  // ---------- warm up ----------
  // Compile off the main thread, then draw one hidden frame with every planet in it.
  let entered = false;
  reset();
  const everyPlanet = PLANETS.map((p, i) => takeView(i));
  const ready = app.renderer.compileAsync(scene, camera).then(() => {
    if (!entered) {
      [height, centre] = framing();
      aimCamera();
      everyPlanet.forEach((v, i) => place(v, (i % 4) - 1.5, 1 + Math.floor(i / 4) * 2, 0.4));
      space.warmUp();
      burst({ x: 0, y: 3 }, 1, planetColor(0), 4, 1);
      fx.update(0.001);
      app.renderer.render(scene, camera);
      space.snap();
    }
    everyPlanet.forEach(giveBack);
    fx.clear();
  });

  return {
    scene, camera, step, ready,
    resize(a) {
      aspect = a;
      wide = a > 0.85;
      if (state === 'play') scoreBottom = hud.scoreBottom();
      [height, centre] = framing();
    },
    enter() {
      entered = true;
      state = 'ready';
      press = null;
      keys.clear();
      reset();
      space.snap();
      [height, centre] = framing();
      hud.setup({ title: 'Merge\nDrop', pips: FEVER_CHAIN });
      hud.ready({ best: save.best, hint: `${app.press} to start` });
      audio.mood('play');
    },
    exit() {
      reset();
      state = 'ready';
    },
    hover(e) { if (state === 'play') aimAt(e); },
    press(e) {
      if (state === 'play') {
        press = { moved: DRAG_START, starts: false };
        aimAt(e);
      } else if (state === 'ready' || performance.now() - overAt > 600) {
        start();
        press = { moved: 0, starts: true };
      }
    },
    drag(dx, dy, e) {
      if (!press || state !== 'play') return;
      press.moved += Math.hypot(dx, dy);
      if (press.moved >= DRAG_START) aimAt(e);
    },
    release(e) {
      // The tap that starts a run does not also drop; a cancelled touch never does.
      if (press && press.moved >= DRAG_START && e?.type === 'pointerup') requestDrop();
      press = null;
    },
    key(code, down) {
      if (KEYS[code]) {
        keys[down ? 'add' : 'delete'](code);
        return;
      }
      if (!down) return;
      if (state === 'play') requestDrop();
      else if (state === 'ready' || performance.now() - overAt > 600) start();
    },
    debug: {
      save, renderer: app.renderer, audio, start,
      get state() { return state; }, get sim() { return sim; }, get score() { return sim.score; },
      get aim() { return aim; }, get views() { return views.size; }, get shown() { return queue.map((v) => v.level); },
    },
  };
}

function pill(w, h) {
  const r = Math.min(w, h) / 2, x = w / 2, y = h / 2;
  const s = new THREE.Shape().moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0).lineTo(x, y - r)
    .absarc(x - r, y - r, r, 0, Math.PI / 2).lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI).lineTo(-x, -y + r)
    .absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return new THREE.ShapeGeometry(s, 16);
}

function labelTexture(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 128);
    g.font = "600 62px 'Fredoka Variable', system-ui, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText(text, 128, 68);
    t.needsUpdate = true;
  };
  draw();
  document.fonts?.ready.then(draw);
  return t;
}
