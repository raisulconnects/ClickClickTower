import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BALL_R, FEVER_STREAK, HelixSim, SLOTS, STEP, angleBetween, floorTop, makeFloor, runs, sample,
} from '../src/games/helix/core.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const ring = (type, over = {}) => ({ offset: 0, gaps: [0], slots: Array.from({ length: SLOTS }, (_, i) => over[i] ?? type) });
const simOf = (...floors) => { const s = new HelixSim(seeded(1)); s.floors = floors; return s; };
const run = (s, angle, seconds, dt = 1 / 60) => { const e = []; for (let t = 0; t < seconds && !s.dead; t += dt) e.push(...s.step(dt, angle)); return e; };

test('every generated floor is passable and lands fairly', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = seeded(seed);
    let prev;
    for (let d = 0; d < 250; d++) {
      const f = makeFloor(d, prev, rnd);
      const r = runs(f.slots);
      assert.equal(r.reduce((n, x) => n + x.length, 0), SLOTS);
      assert.ok(r.some((x) => x.type === 'gap' && x.length >= 2), 'has an opening');
      assert.ok(r.every((x) => x.type !== 'danger' || x.length <= 2), 'danger can be cleared in one bounce');
      assert.ok(f.slots.filter((s) => s === 'safe').length >= 3);
      for (const g of f.gaps) assert.equal(sample(f, g), 'gap');
      for (const g of prev?.gaps ?? []) for (const o of [-0.4, 0, 0.4]) assert.notEqual(sample(f, g + o), 'danger');
      if (d < 4) assert.ok(!f.slots.includes('danger'), 'gentle start');
      prev = f;
    }
  }
});
test('the ball starts above solid ground', () => {
  assert.equal(sample(makeFloor(0), Math.PI / 2), 'safe');
});
test('a solid floor is never tunnelled, whatever the frame time', () => {
  for (const dt of [0.05, 0.033, 1 / 60, 1 / 144, 0.5]) {
    const s = simOf(ring('gap'), ring('gap'), ring('safe'), ring('safe'));
    s.combo = -50; // keep smashing out of this test
    for (let t = 0; t < 12; t += dt) { s.step(dt, 1); assert.ok(s.y - BALL_R >= floorTop(2) - 1e-9); }
    assert.equal(s.next, 2);
  }
});
test('bounces never reach the floor above', () => {
  const s = simOf(ring('gap'), ring('safe'));
  run(s, 1, 1);
  for (let i = 0; i < 400; i++) { s.step(1 / 60, 1); assert.ok(s.y + BALL_R < floorTop(0) - 0.45); }
});
test('points build within one fall, and landing resets the combo', () => {
  const s = simOf(ring('gap'), ring('gap'), ring('safe'), ring('safe'));
  run(s, 1, 1.5);
  assert.equal(s.score, 3); assert.equal(s.combo, 0); assert.equal(s.bestCombo, 2); assert.equal(s.next, 2);
});
test('three floors in one fall smashes danger once, then danger kills', () => {
  const s = simOf(ring('gap'), ring('gap'), ring('gap'), ring('danger'), ring('danger'));
  const e = run(s, 1, 4).map((x) => x.type);
  assert.deepEqual(e, ['pass', 'pass', 'pass', 'smash', 'death']);
  assert.equal(s.score, 1 + 2 + 3 + 4); assert.ok(s.dead);
});
test('fever starts at the streak, doubles points, ends, and lazy bouncing loses the streak', () => {
  const s = simOf(...Array(FEVER_STREAK + 1).fill(ring('gap')), ring('safe'), ring('safe'));
  s.streak = 0;
  const e = run(s, 1, 14);
  assert.equal(e.filter((x) => x.type === 'fever').length, 1);
  assert.equal(e.filter((x) => x.type === 'pass')[FEVER_STREAK - 1].points, FEVER_STREAK * 2);
  assert.ok(e.some((x) => x.type === 'feverEnd')); assert.equal(s.streak, 0);
  const lazy = simOf(ring('safe')); lazy.streak = 4;
  run(lazy, 1, 3); assert.equal(lazy.streak, 0);
});
test('danger forgives its very edge but not its middle', () => {
  const f = ring('safe', { 3: 'danger' });
  assert.equal(sample(f, 3 * STEP + 0.03), 'safe');
  assert.equal(sample(f, 3.5 * STEP), 'danger');
  assert.equal(sample(ring('safe', { 3: 'danger', 4: 'danger' }), 4 * STEP + 0.01), 'danger');
});
test('a simple bot moving at human speed gets deep on nearly every tower', () => {
  const depths = [];
  for (let seed = 1; seed <= 25; seed++) {
    const s = new HelixSim(seeded(seed));
    let a = Math.PI / 2;
    for (let i = 0; i < 60 * 400 && !s.dead && s.next < 150; i++) {
      // Turn toward the opening only while rising or high, at a human speed; steer off spikes otherwise.
      const f = s.floor(s.next);
      const target = f.gaps.reduce((p, g) => (angleBetween(g, a) < angleBetween(p, a) ? g : p));
      const d = Math.atan2(Math.sin(target - a), Math.cos(target - a));
      const next = a + Math.sign(d) * Math.min(Math.abs(d), 6 / 60);
      const low = s.v < 0 && s.y - BALL_R - floorTop(s.next) < 2.8;
      if (!(low && sample(f, next) === 'danger' && sample(f, a) !== 'danger')) a = next;
      s.step(1 / 60, a);
    }
    depths.push(s.next);
  }
  assert.ok(Math.min(...depths) >= 40 && depths.filter((d) => d >= 150).length >= 22, `depths ${depths}`);
});
