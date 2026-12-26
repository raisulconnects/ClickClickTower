import * as THREE from 'three';
import { BASE, BLOCK_H, FEVER_SECONDS, FEVER_STREAK, axisFor, pingPong, resolveDrop, speedFor } from './core.js';
import { STYLES, blockColor, makeBlock, makeMaterial, setReflections, styleById } from './blocks.js';
import { CHAPTERS, World } from './world.js';
import { Effects } from '../../shared/effects.js';
import { plural, resultMessage } from '../../shared/save.js';

export default function createTower(app) {
  const { audio, hud, calm } = app;
  const save = app.save.game('tower', { best: 0, bestHeight: 0, style: 'satin' });
  const scene = new THREE.Scene();
  scene.environment = app.environment;
  scene.environmentIntensity = 0.45;
  setReflections(app.environment);
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 900);
  const world = new World(scene);
  const fx = new Effects(scene);

  const TRAVEL = 4.6;
  let playDistance = 24;
  function resize(aspect) {
    // Keep the block's whole path in view, even on a narrow phone.
    const halfWidth = TRAVEL * Math.SQRT1_2 + 3;
    playDistance = Math.max(25, halfWidth / (Math.tan(THREE.MathUtils.degToRad(14)) * aspect));
  }

  // ---------- record line ----------
  const recordLine = new THREE.Group();
  {
    const mat = new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.85, toneMapped: false });
    const s = 3.7;
    for (const [x, z, w, d] of [[0, s / 2, s, 0.05], [0, -s / 2, s, 0.05], [s / 2, 0, 0.05, s], [-s / 2, 0, 0.05, s]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.05, d), mat);
      bar.position.set(x, 0, z);
      recordLine.add(bar);
    }
    scene.add(recordLine);
  }

  // ---------- state ----------
  let state = 'ready'; // ready | play | over
  let tower = []; // {b, mesh, age}
  let moving = null; // {b, mesh, axis, travelled, centre}
  let score = 0, streak = 0, bestStreak = 0, chapter = 0, overAt = 0;
  let feverUntil = 0, clock = 0, passedRecord = false, startBest = 0, startBestHeight = 0;
  const focus = new THREE.Vector3(0, 0.6, 0);
  let distance = playDistance, orbit = 0, dip = 0;
  const height = () => tower.length - 1;
  const inFever = () => state === 'play' && clock < feverUntil;

  function clearTower() {
    tower.forEach((t) => fx.remove(t.mesh));
    if (moving) fx.remove(moving.mesh);
    tower = [];
    moving = null;
    fx.clear();
  }

  function push(b) {
    const level = tower.length;
    const mesh = makeBlock(b, level, save.style);
    scene.add(mesh);
    const t = { b, mesh, age: 0, glow: 0 };
    tower.push(t);
    return t;
  }

  function spawn() {
    const level = tower.length;
    const axis = axisFor(level);
    const top = tower[level - 1].b;
    const b = { ...top };
    const mesh = makeBlock({ ...b }, level, save.style);
    scene.add(mesh);
    moving = { b, mesh, axis, travelled: 0, centre: top[axis] };
    moveTo(0);
  }

  function moveTo(dt) {
    moving.travelled += dt * speedFor(tower.length);
    moving.b[moving.axis] = moving.centre + pingPong(moving.travelled, TRAVEL);
    moving.mesh.position[moving.axis] = moving.b[moving.axis];
  }

  function reset() {
    clearTower();
    score = streak = bestStreak = chapter = 0;
    feverUntil = 0;
    passedRecord = false;
    startBest = save.best;
    startBestHeight = save.bestHeight;
    recordLine.visible = startBestHeight >= 5;
    recordLine.position.y = (startBestHeight + 0.5) * BLOCK_H;
    push({ x: 0, z: 0, w: BASE, d: BASE });
  }

  function start() {
    reset();
    spawn();
    state = 'play';
    audio.mood('play');
    audio.start();
    hud.goal(save.best);
    hud.score(0);
    hud.streak(0);
    hud.state('play');
  }

  function drop() {
    const { axis, mesh } = moving;
    const level = tower.length;
    const wasFever = inFever();
    const r = resolveDrop(moving.b, tower[level - 1].b, axis, streak);

    if (r.type === 'miss') {
      fx.drop(mesh, axis, Math.sign(moving.b[axis] - moving.centre));
      moving = null;
      gameOver();
      return;
    }
    fx.remove(mesh);
    moving = null;
    const placed = push(r.block);
    const color = blockColor(level);
    const topY = (level + 0.5) * BLOCK_H;
    const seamY = (level - 0.5) * BLOCK_H + 0.02;
    streak = r.streak;
    bestStreak = Math.max(bestStreak, streak);
    dip = r.type === 'perfect' ? 0.05 : 0.12;

    if (r.type === 'perfect') {
      placed.glow = 1;
      fx.ring(r.block, seamY, color, 1);
      if (streak >= 3) fx.ring(r.block, topY, color, 1.8);
      fx.burst(r.block, seamY, color, Math.min(10 + streak * 3, 40));
      audio.perfect(streak);
      navigator.vibrate?.(12);
      hud.pop(r.grew ? 'Perfect! Bigger!' : streak > 1 ? `Perfect ×${streak}` : 'Perfect');
      if (streak >= FEVER_STREAK) {
        if (!wasFever) {
          audio.fever();
          audio.mood('fever');
          fx.burst(r.block, topY, color, 90, 1.7);
          hud.toast('Fever', 'Double points');
        }
        feverUntil = clock + FEVER_SECONDS;
      }
    } else {
      const cutMesh = makeBlock(r.cut, level, save.style, makeMaterial(level, save.style));
      fx.drop(cutMesh, axis, r.dir);
      const lost = axis === 'x' ? r.cut.w / BASE : r.cut.d / BASE;
      fx.burst(r.block, seamY, color, 4, 0.6);
      audio.slice(lost);
    }
    score += inFever() ? 2 : 1;
    app.save.record('tower', score);

    if (!passedRecord && startBestHeight >= 5 && height() > startBestHeight) {
      passedRecord = true;
      recordLine.visible = false;
      fx.burst(r.block, topY, color, 80, 1.6);
      audio.record();
      hud.toast('New record', 'Highest tower yet');
    }
    const c = world.chapterIndex(height());
    if (c > chapter) {
      chapter = c;
      audio.chapter();
      hud.toast(CHAPTERS[c].name, `${CHAPTERS[c].at} blocks high`);
    }
    spawn();
    if (hud.score(score, true)) audio.record();
    hud.streak(streak);
  }

  function gameOver() {
    state = 'over';
    overAt = performance.now();
    recordLine.visible = false;
    const h = height();
    const unlocked = STYLES.filter((s) => s.unlock > save.bestHeight && s.unlock <= h);
    save.bestHeight = Math.max(save.bestHeight, h);
    app.save.persist();
    audio.over();
    audio.mood('over');
    navigator.vibrate?.([20, 40, 30]);

    const next = STYLES.find((s) => s.unlock > save.bestHeight);
    hud.over({
      message: resultMessage(score, startBest),
      stats: `${plural(h, 'block')} high · best streak ${bestStreak}`,
      note: unlocked.length
        ? `Unlocked: ${unlocked.map((s) => s.name).join(', ')}`
        : next ? `Reach ${next.unlock} blocks to unlock ${next.name}` : 'Every style unlocked',
      won: unlocked.length > 0,
      hint: `${app.press} to play again`,
    });
    paintStyles();
  }

  // ---------- interface ----------
  function paintStyles() {
    hud.styles(STYLES.map((s) => {
      const locked = s.unlock > save.bestHeight;
      return { id: s.id, swatch: s.id, locked, selected: s.id === save.style, label: locked ? `${s.unlock} high` : s.name };
    }), pickStyle);
  }
  function pickStyle(id) {
    const s = styleById(id);
    if (s.unlock > save.bestHeight) return hud.toast(s.name, `Build ${s.unlock} blocks high to unlock`);
    save.style = id;
    app.save.persist();
    tower.forEach((t, i) => {
      t.mesh.material.dispose();
      t.mesh.material = makeMaterial(i, id);
    });
    paintStyles();
  }

  function act() {
    if (state === 'play') drop();
    else if (state === 'ready' || performance.now() - overAt > 450) start();
  }
  // ---------- loop ----------
  const look = new THREE.Vector3();
  let feverWas = false;
  function step(dt) {
    clock += dt;
    if (moving) moveTo(dt);
    const fever = inFever();
    if (feverWas && !fever && state === 'play') audio.mood('play');
    feverWas = fever;
    hud.fever(fever ? (feverUntil - clock) / FEVER_SECONDS : null);

    // A landing sends a small soft wave down the top of the tower.
    const n = tower.length;
    for (let i = 0; i < n; i++) {
      const t = tower[i];
      t.age += dt;
      t.glow = Math.max(0, t.glow - dt * 1.8);
      t.mesh.visible = state === 'over' || n - i < 45;
      if (n - i > 8) { t.mesh.position.y = i * BLOCK_H; continue; }
      const s = t.age < 0.5 ? Math.exp(-t.age * 9) * Math.cos(t.age * 26) : 0;
      t.mesh.scale.set(1 + s * 0.035, 1 - s * 0.14, 1 + s * 0.035);
      const wave = tower[n - 1].age - (n - 1 - i) * 0.035;
      t.mesh.position.y = i * BLOCK_H - (wave > 0 && n > 1 ? Math.exp(-wave * 10) * Math.sin(wave * 22) * 0.05 : 0);
      t.mesh.material.emissiveIntensity = 0.06 + t.glow * 0.55 + (fever ? 0.12 : 0);
    }

    const topY = height() * BLOCK_H;
    const over = state === 'over';
    const target = over ? topY * 0.5 : topY + 0.5;
    const k = 1 - Math.exp(-dt * (over ? 2.2 : 5));
    const top = tower[n - 1].b;
    focus.x += (top.x - focus.x) * k;
    focus.z += (top.z - focus.z) * k;
    focus.y += (target - focus.y) * k;
    const wide = over ? Math.min(320, Math.max(playDistance * 1.3, 21 + topY * 3.9)) : playDistance;
    distance += (wide - distance) * k;
    const spin = state === 'play' || calm ? 0 : orbit + dt * 0.12;
    orbit = spin || orbit * Math.exp(-dt * 7);
    dip *= Math.exp(-dt * 9);

    const angle = Math.PI / 4 + orbit;
    camera.position.set(
      focus.x + Math.sin(angle) * distance * 0.82,
      focus.y - dip + distance * 0.57,
      focus.z + Math.cos(angle) * distance * 0.82,
    );
    camera.lookAt(look.set(focus.x, focus.y - dip + distance * (over ? 0.022 : 0.012), focus.z));
    world.update(dt, clock, over ? height() : n - 1, fever, camera.aspect, look.set(focus.x, over ? topY : focus.y, focus.z));
    fx.update(dt);
  }

  // Compile the effect shaders up front, so the first perfect drop never stutters.
  reset();
  fx.ring(tower[0].b, 0, blockColor(0));
  app.renderer.compile(scene, camera);
  fx.clear();

  return {
    scene, camera, resize, step,
    enter() {
      reset();
      recordLine.visible = false; // it would cross the title
      state = 'ready';
      orbit = 0;
      hud.setup({ title: 'Click Click\nTower', pips: FEVER_STREAK });
      hud.ready({ best: save.best, hint: `${app.press} to start` });
      paintStyles();
      audio.mood('play');
    },
    exit() { clearTower(); reset(); state = 'ready'; },
    press: act,
    key(code, down) { if (down && (code === 'Space' || code === 'Enter')) act(); },
    debug: {
      act, save, renderer: app.renderer, audio,
      get state() { return state; }, get height() { return height(); }, get score() { return score; },
      get streak() { return streak; }, get fever() { return inFever(); },
      get top() { return tower.at(-1).b; }, get moving() { return moving; },
      place(offset) { moving.b[moving.axis] = moving.centre + offset; moving.mesh.position[moving.axis] = moving.b[moving.axis]; drop(); },
    },
  };
}
