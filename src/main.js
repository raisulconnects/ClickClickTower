// The arcade shell: owns the renderer, sound, input, saves and switching between screens.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import '@fontsource-variable/fredoka';
import './style.css';
import { GameAudio } from './shared/audio.js';
import { createHud } from './shared/hud.js';
import { loadSave } from './shared/save.js';

// Each module default-exports create(app) => screen. See README for the screen contract.
const SCREENS = {
  menu: () => import('./menu/menu.js'),
  tower: () => import('./games/tower/tower.js'),
  helix: () => import('./games/helix/helix.js'),
  merge: () => import('./games/merge/merge.js'),
};

const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

const save = loadSave();
const audio = new GameAudio(save.data);
const app = {
  renderer, environment, save, audio,
  hud: createHud(),
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  press: matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click',
  open(id) { location.hash = id === 'menu' ? '' : id; },
};

// ---------- screens ----------
const loaded = {};
const failed = new Set();
let pointer = null;
const held = new Set(); // keys currently down
let current = null, currentId = null, request = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function show(id) {
  if (!SCREENS[id]) id = 'menu';
  const mine = ++request; // also cancels a switch that is still loading
  if (id === currentId) return document.body.classList.remove('veiled');
  document.body.classList.add('veiled');
  // Browsers remember a failed import, so only a fresh page can try it again.
  if (failed.has(id)) return location.reload();
  try {
    const [module] = await Promise.all([SCREENS[id](), current && wait(220)]);
    if (mine !== request) return;
    const next = (loaded[id] ??= module.default(app));
    await next.ready; // some games compile their shaders in the background
    if (mine !== request) return;
    current?.exit?.();
    [current, currentId] = [next, id];
    document.body.dataset.screen = id;
    pointer = null;
    held.clear();
    app.hud.clear();
    app.hud.state('ready');
    audio.mood('play');
    resize();
    current.enter();
  } catch (error) {
    console.error(error);
    failed.add(id);
    if (mine !== request) return;
    // Put the address back, so choosing the same game again retries it.
    history.replaceState(null, '', currentId && currentId !== 'menu' ? `#${currentId}` : location.pathname + location.search);
    if (!current && id !== 'menu') await show('menu');
    else if (currentId === 'menu') current.enter(); // it was already flying into the game
    app.hud.toast('Could not load', 'Check your connection and try again');
  }
  if (mine === request) document.body.classList.remove('veiled');
}
const route = () => show(location.hash.slice(1) || 'menu');
addEventListener('hashchange', route);

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  if (!current) return;
  current.camera.aspect = innerWidth / innerHeight;
  current.resize?.(current.camera.aspect);
  current.camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- buttons ----------
function paint() {
  $('music').setAttribute('aria-pressed', save.data.music);
  $('sound').setAttribute('aria-pressed', save.data.sound);
}
$('home').addEventListener('click', () => app.open('menu'));
$('music').addEventListener('click', () => { audio.unlock(); audio.setMusic(!save.data.music); save.persist(); paint(); });
$('sound').addEventListener('click', () => { audio.unlock(); audio.setSound(!save.data.sound); save.persist(); paint(); });
$('next').addEventListener('click', () => { save.data.music = true; audio.nextTrack(); save.persist(); paint(); });
audio.onTrack = (name) => {
  $('track').textContent = `♪ ${name}`;
  $('track').classList.remove('show');
  void $('track').offsetWidth;
  $('track').classList.add('show');
};
paint();

// ---------- input ----------
// pointerdown rather than click, so an action lands on the frame the player saw.
const ready = () => current && !document.body.classList.contains('veiled');
addEventListener('pointerdown', (e) => {
  if (e.button || !e.isPrimary || e.target.closest('button')) return;
  audio.unlock();
  if (!ready()) return;
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
  current.press?.(e);
});
addEventListener('pointermove', (e) => {
  // A mouse can aim without a button held down.
  if (!pointer && e.pointerType === 'mouse' && !e.buttons && ready() && !e.target.closest?.('button')) current.hover?.(e);
  if (!pointer || e.pointerId !== pointer.id) return;
  const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  if (ready()) current.drag?.(dx, dy, e);
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => {
  // Touch browsers only allow audio once the finger lifts.
  if (type === 'pointerup' && audio.started) audio.unlock();
  if (!pointer || e.pointerId !== pointer.id) return;
  pointer = null;
  if (ready()) current.release?.(e);
});
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape' && currentId !== 'menu') return app.open('menu');
  const onButton = e.target.closest?.('button') && document.body.dataset.state !== 'play';
  if (e.repeat || !ready() || (onButton && (e.code === 'Space' || e.code === 'Enter'))) return;
  if (['Space', 'Enter', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {
    e.preventDefault();
    audio.unlock();
    held.add(e.code);
    current.key?.(e.code, true);
  }
});
addEventListener('keyup', (e) => { if (held.delete(e.code) && ready()) current.key?.(e.code, false); });
// Losing focus swallows the key-up and pointer-up, so let go of everything.
function letGo() {
  if (pointer) current?.release?.();
  pointer = null;
  held.forEach((code) => current?.key?.(code, false));
  held.clear();
}
addEventListener('blur', letGo);
// A clicked button must not keep focus, or Space would press it again instead of playing.
addEventListener('click', (e) => { if (e.detail) e.target.closest('button')?.blur(); });
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) letGo();
  audio.setHidden(document.hidden);
});

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (current) {
    current.step(dt);
    renderer.render(current.scene, current.camera);
  }
  requestAnimationFrame(frame);
}
audio.prepare();
route();
requestAnimationFrame(frame);

// Test handle, stripped from the production build.
if (import.meta.env.DEV) {
  window.__arcade = { app, loaded, get id() { return currentId; }, get screen() { return current; }, get debug() { return current?.debug; } };
}
