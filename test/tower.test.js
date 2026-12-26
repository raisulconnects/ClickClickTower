import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDrop, pingPong, BASE, speedFor } from '../src/games/tower/core.js';
const top = { x: 0, z: 0, w: 3, d: 3 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('slice keeps the overlap and conserves material, both directions and axes', () => {
  for (const axis of ['x', 'z']) for (const o of [1, -1]) {
    const r = resolveDrop({ ...top, [axis]: o }, top, axis, 4);
    const s = axis === 'x' ? 'w' : 'd';
    assert.equal(r.type, 'slice'); assert.equal(r.streak, 0);
    near(r.block[s], 2); near(r.cut[s], 1); near(r.block[axis], o / 2); near(r.cut[axis], o * 2);
    // kept outer edge lines up with the block below; cut starts exactly there
    near(r.block[axis] + Math.sign(o) * r.block[s] / 2, Math.sign(o) * 1.5);
    near(r.cut[axis] - Math.sign(o) * r.cut[s] / 2, Math.sign(o) * 1.5);
  }
});
test('small offsets snap perfectly', () => {
  const r = resolveDrop({ ...top, x: 0.1 }, top, 'x', 0);
  assert.equal(r.type, 'perfect'); assert.equal(r.streak, 1); assert.deepEqual(r.block, top);
});
test('no overlap is a miss', () => {
  assert.equal(resolveDrop({ ...top, x: 3 }, top, 'x', 0).type, 'miss');
  assert.equal(resolveDrop({ ...top, z: -4 }, top, 'z', 0).type, 'miss');
});
test('fifth perfect grows the smaller side, never past the base', () => {
  const small = { x: 0, z: 0, w: 1, d: 2 };
  assert.equal(resolveDrop(small, small, 'z', 3).grew, false);
  const r = resolveDrop(small, small, 'z', 4);
  assert.ok(r.grew && r.block.w > 1 && r.block.d === 2);
  assert.equal(resolveDrop(top, top, 'x', 20).block.w, BASE);
});
test('a sliver cannot be landed by tolerance alone', () => {
  const sliver = { x: 0, z: 0, w: 0.1, d: 3 };
  assert.equal(resolveDrop({ ...sliver, x: 0.12 }, sliver, 'x', 0).type, 'miss');
});
test('ping-pong stays in range and turns around; speed rises but is capped', () => {
  near(pingPong(0, 4), -4); near(pingPong(8, 4), 4); near(pingPong(16, 4), -4);
  assert.ok(speedFor(10) > speedFor(1) && speedFor(1000) <= 8.5);
});
