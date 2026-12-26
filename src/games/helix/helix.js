import * as THREE from 'three';
import { BALL_R, FEVER_SECONDS, FEVER_STREAK, FLOOR_GAP, HelixSim, SMASH_COMBO, floorTop, sample } from './core.js';
import { BALL_AT, BallView, TowerView, floorColor } from './pieces.js';
import { CHAPTERS, HelixSky, chapterAt } from './sky.js';
import { Effects } from '../../shared/effects.js';
import { note } from '../../shared/audio.js';
import { plural, resultMessage } from '../../shared/save.js';

const RAD_PER_PX = 0.0078;
const KEY_SPEED = 4.4;
const BALL_ANGLE = Math.PI / 2; // the ball always sits at the front, facing the camera
const KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

export default function createHelix(app) {
  const { audio, hud } = app;
  const save = app.save.game('helix', { best: 0, bestDepth: 0 });
  const scene = new THREE.Scene();
  scene.environment = app.environment;
  scene.environmentIntensity = 0.45;
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 200);
  const sky = new HelixSky(scene);
  const tower = new TowerView(scene);
  const ball = new BallView(scene, BALL_R);
  const fx = new Effects(scene);
  const color = new THREE.Color();

  let state = 'ready'; // ready | play | over
  let sim, rotation = 0, turnSpeed = 0, clock = 0, focusY = 0, distance = 25, playDistance = 25;
  let chapter = 0, startBest = 0, startDepth = 0, passedRecord = false, overAt = 0, kick = 0, freeze = 0;
  const held = new Set();
  const ballAngle = () => BALL_ANGLE + rotation;
  const spot = { x: 0, z: BALL_AT, w: 0.4, d: 0.4 };
  const restY = () => floorTop(sim.next) - (state === 'ready' ? 0.75 : 1.7); // sit lower under the title

  function reset() {
    sim = new HelixSim();
    rotation = turnSpeed = chapter = kick = freeze = 0;
    passedRecord = false;
    startBest = save.best;
    startDepth = save.bestDepth;
    tower.reset();
    tower.sync(sim);
    ball.reset(sim.y);
    fx.clear();
    focusY = restY();
    held.clear();
  }

  function start() {
    if (state === 'over') { reset(); focusY += 2.5; }
    state = 'play';
    audio.mood('play');
    audio.start();
    hud.goal(save.best);
    hud.score(0);
    hud.streak(0);
    hud.state('play');
  }

  function press() {
    if (state === 'ready' || (state === 'over' && performance.now() - overAt > 450)) start();
  }

  const bell = (i, at, vol) => { if (audio.ctx) audio.bell(note(i), at, vol); };

  function handle(e) {
    const floor = e.index === undefined ? null : sim.floors[e.index];
    const top = floor && floorTop(e.index);
    if (e.type === 'bounce') {
      ball.squash = 1;
      tower.splat(floor, e.index, ballAngle(), ball.color);
      fx.burst(spot, top + 0.05, ball.color, 4, 0.45);
      if (state === 'play' && audio.ctx) audio.tone(note(0) / 2, { dur: 0.13, vol: 0.13, type: 'triangle', slide: 0.75, wet: false });
      hud.streak(sim.streak);
    } else if (e.type === 'pass' || e.type === 'smash') {
      const smash = e.type === 'smash';
      floorColor(e.index, color);
      tower.shatter(floor, e.index, rotation, smash ? 1.7 : 1);
      bell(Math.min(e.combo - 1, 12), 0, 0.17);
      if (smash) {
        ball.squash = 1;
        kick = 1;
        freeze = app.calm ? 0 : 0.05;
        tower.wave(top, color);
        fx.burst({ x: 0, z: 0, w: 3.4, d: 3.4 }, top, color, 55, 1.7);
        if (audio.ctx) { audio.slice(1); audio.thump(0.5); }
        bell(Math.min(e.combo + 1, 14), 0.06, 0.13);
        navigator.vibrate?.(22);
        hud.pop('Smash!');
      } else {
        fx.burst(spot, top, color, 6, 0.8);
        if (e.combo >= 2) hud.pop(`Combo ×${e.combo}`);
      }
      if (hud.score(sim.score, true)) audio.record();
      app.save.record('helix', sim.score);
      hud.streak(sim.streak);
      milestones(top);
    } else if (e.type === 'fever') {
      audio.fever();
      audio.mood('fever');
      fx.burst(spot, sim.y, ball.color, 60, 1.7);
      hud.toast('Fever', 'Double points');
    } else if (e.type === 'feverEnd') {
      audio.mood('play');
      hud.streak(0);
    } else if (e.type === 'death') gameOver(top);
  }

  function milestones(top) {
    if (!passedRecord && startDepth >= 5 && sim.next > startDepth) {
      passedRecord = true;
      fx.burst(spot, top, ball.color, 70, 1.6);
      audio.record();
      hud.toast('New record', 'Deepest drop yet');
    }
    const c = chapterAt(sim.next);
    if (c > chapter) {
      chapter = c;
      audio.chapter();
      hud.toast(CHAPTERS[c].name, `${CHAPTERS[c].at} floors down`);
    }
  }

  function gameOver(top) {
    state = 'over';
    overAt = performance.now();
    kick = 1;
    fx.burst(spot, top + 0.15, ball.color, 45, 1.3);
    save.bestDepth = Math.max(save.bestDepth, sim.next);
    app.save.persist();
    audio.over();
    audio.mood('over');
    navigator.vibrate?.([20, 40, 30]);
    hud.fever(null);
    const next = CHAPTERS.find((c) => c.at > save.bestDepth);
    hud.over({
      message: resultMessage(sim.score, startBest),
      stats: `${plural(sim.next, 'floor')} down · best combo ${sim.bestCombo}`,
      note: next ? `Drop ${next.at} floors to reach ${next.name}` : 'You have seen every world',
      hint: `${app.press} to play again`,
    });
  }

  function step(dt) {
    clock += dt;
    let turn = 0;
    held.forEach((k) => { turn += KEYS[k]; });
    turnSpeed += (Math.sign(turn) * KEY_SPEED - turnSpeed) * (1 - Math.exp(-dt * 16));
    if (state !== 'over') rotation += turnSpeed * dt;

    // A blink of stillness gives a smash its weight.
    if (freeze > 0) freeze -= dt;
    else sim.step(dt, ballAngle()).forEach(handle);
    tower.sync(sim);
    const fever = state === 'play' && sim.fever > 0;
    hud.fever(fever ? sim.fever / FEVER_SECONDS : null);

    const below = sample(sim.floor(sim.next), ballAngle());
    ball.update(dt, sim, sim.combo >= SMASH_COMBO || (fever && sim.combo > 0), below === 'gap' ? null : floorTop(sim.next));

    // Follow downward: ease to the next floor, but never let a fast fall outrun the view.
    const over = state === 'over';
    const target = over ? floorTop(sim.next) + 0.9 : restY();
    focusY += (target - focusY) * (1 - Math.exp(-dt * (over ? 3 : 7)));
    if (!over) focusY = Math.min(focusY, sim.y + 0.6);
    distance += ((over ? playDistance * 1.12 : playDistance) - distance) * (1 - Math.exp(-dt * 4));
    kick *= Math.exp(-dt * 12);
    const lift = 0.45; // camera elevation in radians
    const y = focusY - kick * (app.calm ? 0 : 0.16);
    camera.position.set(0, y + Math.sin(lift) * distance, Math.cos(lift) * distance);
    camera.lookAt(0, y, 0);

    const halfWidth = Math.tan(THREE.MathUtils.degToRad(14)) * distance * camera.aspect;
    sky.update(dt, clock, sim.next, fever, camera.aspect, focusY, halfWidth);
    tower.update(dt, rotation, focusY, sim.next, over ? sim.next + 1 : Infinity);
    fx.update(dt);
  }

  // Compile shaders without blocking, then draw one hidden frame holding every kind of
  // object so the first smash never stutters. The shell keeps its veil up until `ready`.
  let entered = false;
  reset();
  const ready = app.renderer.compileAsync(scene, camera).then(() => {
    if (entered) return;
    camera.position.set(0, focusY + 10, 23);
    camera.lookAt(0, focusY, 0);
    tower.warmUp();
    sky.warmUp(focusY);
    fx.burst(spot, 0, color, 4);
    fx.update(0.001);
    app.renderer.render(scene, camera);
    reset();
  });

  return {
    scene, camera, step, press, ready,
    resize(aspect) {
      // The whole ring stays in view on a narrow phone.
      playDistance = Math.max(25, 2.95 / (Math.tan(THREE.MathUtils.degToRad(14)) * aspect));
      distance = playDistance;
    },
    enter() {
      entered = true;
      state = 'ready';
      reset();
      sky.snap();
      hud.setup({ title: 'Helix\nDrop', pips: FEVER_STREAK });
      hud.ready({ best: save.best, hint: 'Drag to turn the tower' });
      audio.mood('play');
    },
    exit() { reset(); state = 'ready'; },
    drag(dx) { if (state !== 'over') rotation += dx * RAD_PER_PX; },
    release() {},
    key(code, down) {
      if (down) press(); // first, because a restart clears the held keys
      if (KEYS[code]) held[down ? 'add' : 'delete'](code);
    },
    debug: {
      save, renderer: app.renderer, audio, BALL_ANGLE, RAD_PER_PX, FLOOR_GAP, sample,
      get state() { return state; }, get sim() { return sim; }, get score() { return sim.score; },
      get depth() { return sim.next; }, get fever() { return sim.fever; },
      get rotation() { return rotation; }, set rotation(r) { rotation = r; },
    },
  };
}
