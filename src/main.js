import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import '@fontsource-variable/fredoka';
import './style.css';
import { BASE, BLOCK_H, FEVER_SECONDS, FEVER_STREAK, axisFor, pingPong, resolveDrop, speedFor } from './core.js';
import { STYLES, blockColor, makeBlock, setReflections, makeMaterial, styleById } from './blocks.js';
import { CHAPTERS, World } from './world.js';
import { Effects } from './effects.js';
import { GameAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const KEY = 'click-click-tower';
const save = { best: 0, bestHeight: 0, style: 'satin', music: true, sound: true };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY))); } catch { /* first visit or storage blocked */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode */ } };
const press = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
setReflections(scene.environment);
pmrem.dispose();
const camera = new THREE.PerspectiveCamera(28, 1, 1, 900);
const world = new World(scene);
const fx = new Effects(scene);
const audio = new GameAudio(save);

const TRAVEL = 4.6;
let playDistance = 24;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  // Keep the block's whole path in view, even on a narrow phone.
  const halfWidth = TRAVEL * Math.SQRT1_2 + 2.2;
  playDistance = Math.max(25, halfWidth / (Math.tan(THREE.MathUtils.degToRad(14)) * camera.aspect));
}
addEventListener('resize', resize);
resize();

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
let state = 'menu'; // menu | play | over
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
  paint();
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
    pop(r.grew ? 'Perfect! Bigger!' : streak > 1 ? `Perfect ×${streak}` : 'Perfect');
    if (streak >= FEVER_STREAK) {
      if (!wasFever) {
        audio.fever();
        audio.mood('fever');
        fx.burst(r.block, topY, color, 90, 1.7);
        toast('Fever', 'Double points');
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

  if (!passedRecord && startBestHeight >= 5 && height() > startBestHeight) {
    passedRecord = true;
    recordLine.visible = false;
    fx.burst(r.block, topY, color, 80, 1.6);
    audio.record();
    toast('New record', 'Highest tower yet');
  }
  const c = world.chapterIndex(height());
  if (c > chapter) {
    chapter = c;
    audio.chapter();
    toast(CHAPTERS[c].name, `${CHAPTERS[c].at} blocks high`);
  }
  spawn();
  paint();
  bump($('score'));
}

function gameOver() {
  state = 'over';
  overAt = performance.now();
  recordLine.visible = false;
  const h = height();
  const unlocked = STYLES.filter((s) => s.unlock > save.bestHeight && s.unlock <= h);
  save.best = Math.max(save.best, score);
  save.bestHeight = Math.max(save.bestHeight, h);
  persist();
  audio.over();
  audio.mood('over');
  navigator.vibrate?.([20, 40, 30]);

  const gap = startBest - score;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  $('message').textContent =
    gap < 0 ? (startBest ? 'New best score!' : 'Great first tower!')
      : gap === 0 ? 'You matched your best!'
        : gap <= Math.max(5, startBest * 0.25) ? `Just ${plural(gap, 'point')} from your best!`
          : `Your best is ${startBest}`;
  $('stats').textContent = `${plural(h, 'block')} high · best streak ${bestStreak}`;
  const next = STYLES.find((s) => s.unlock > save.bestHeight);
  $('unlock').textContent = unlocked.length
    ? `Unlocked: ${unlocked.map((s) => s.name).join(', ')}`
    : next ? `Reach ${next.unlock} blocks to unlock ${next.name}` : 'Every style unlocked';
  $('unlock').classList.toggle('won', unlocked.length > 0);
  paint();
}

// ---------- interface ----------
const pips = Array.from({ length: FEVER_STREAK }, () => $('pips').appendChild(document.createElement('i')));
function paint() {
  document.body.dataset.state = state;
  $('score').textContent = score;
  pips.forEach((p, i) => p.classList.toggle('on', i < streak));
  $('best').textContent = save.best ? `Best ${save.best}` : '';
  $('hint').textContent = state === 'over' ? `${press} to play again` : `${press} to start`;
  $('music').setAttribute('aria-pressed', save.music);
  $('sound').setAttribute('aria-pressed', save.sound);
  for (const el of $('styles').children) {
    const s = styleById(el.dataset.id);
    const locked = s.unlock > save.bestHeight;
    el.classList.toggle('locked', locked);
    el.setAttribute('aria-pressed', s.id === save.style);
    el.setAttribute('aria-disabled', locked);
    el.lastChild.textContent = locked ? `${s.unlock} high` : s.name;
  }
}
const replay = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
const bump = (el) => replay(el, 'bump');
function pop(text) { $('pop').textContent = text; replay($('pop'), 'show'); }
function toast(title, sub) {
  $('toast').firstElementChild.textContent = title;
  $('toast').lastElementChild.textContent = sub;
  replay($('toast'), 'show');
}

for (const s of STYLES) {
  const el = document.createElement('button');
  el.type = 'button';
  el.dataset.id = s.id;
  el.innerHTML = `<span class="swatch ${s.id}"></span><span></span>`;
  el.addEventListener('click', () => {
    if (s.unlock > save.bestHeight) return toast(s.name, `Build ${s.unlock} blocks high to unlock`);
    save.style = s.id;
    persist();
    tower.forEach((t, i) => {
      t.mesh.material.dispose();
      t.mesh.material = makeMaterial(i, s.id);
    });
    paint();
  });
  $('styles').append(el);
}
$('music').addEventListener('click', () => { audio.unlock(); audio.setMusic(!save.music); persist(); paint(); });
$('sound').addEventListener('click', () => { audio.unlock(); audio.setSound(!save.sound); persist(); paint(); });
$('next').addEventListener('click', () => { save.music = true; audio.nextTrack(); persist(); paint(); });
audio.onTrack = (name) => { $('track').textContent = `♪ ${name}`; replay($('track'), 'show'); };

function act() {
  audio.unlock();
  if (state === 'play') drop();
  else if (state === 'menu' || performance.now() - overAt > 450) start();
}
// pointerdown rather than click, so the drop lands on the frame the player saw.
addEventListener('pointerdown', (e) => {
  if (e.button || !e.isPrimary || e.target.closest('button')) return;
  act();
});
addEventListener('keydown', (e) => {
  if (e.repeat || (e.code !== 'Space' && e.code !== 'Enter')) return;
  if (e.target.closest?.('button') && state !== 'play') return;
  e.preventDefault();
  act();
});
// A clicked button must not keep focus, or Space would press it again instead of playing.
addEventListener('click', (e) => { if (e.detail) e.target.closest('button')?.blur(); });
// Some mobile browsers only allow audio on the finished tap.
addEventListener('pointerup', () => { if (audio.ctx) audio.unlock(); });
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => audio.setHidden(document.hidden));

// ---------- loop ----------
const look = new THREE.Vector3();
let last = performance.now();
let feverWas = false;
function frame(now) {
  step(Math.min(0.05, Math.max(0, (now - last) / 1000)));
  last = now;
  requestAnimationFrame(frame);
}
function step(dt) {
  clock += dt;
  if (moving) moveTo(dt);
  const fever = inFever();
  if (feverWas && !fever && state === 'play') audio.mood('play');
  feverWas = fever;
  document.body.classList.toggle('fever', fever);
  if (fever) $('pips').style.setProperty('--left', (feverUntil - clock) / FEVER_SECONDS);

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
  const wide = over ? Math.min(320, Math.max(playDistance * 1.2, 21 + topY * 3.9)) : playDistance;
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
  renderer.render(scene, camera);
}

reset();
paint();
// Compile the effect shaders up front, so the first perfect drop never stutters.
fx.ring(tower[0].b, 0, blockColor(0));
renderer.compile(scene, camera);
fx.clear();
audio.prepare();
requestAnimationFrame(frame);

// Test handle, stripped from the production build.
if (import.meta.env.DEV) {
  window.__game = {
    act, save, paint, renderer,
    get state() { return state; }, get height() { return height(); }, get score() { return score; },
    get streak() { return streak; }, get fever() { return inFever(); }, get audio() { return audio; },
    get top() { return tower.at(-1).b; }, get moving() { return moving; },
    place(offset) { moving.b[moving.axis] = moving.centre + offset; moving.mesh.position[moving.axis] = moving.b[moving.axis]; drop(); },
  };
}
