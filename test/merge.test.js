import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAIN_WINDOW, MergeSim, SUPERNOVA_POINTS, pointsFor } from '../src/games/merge/core.js';
import { FEVER_CHAIN, FEVER_SECONDS, JAR_W, LINE_Y, PLANETS } from '../src/games/merge/config.js';

const seeded = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const run = (sim, seconds, dt = 1 / 60) => {
  const events = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) events.push(...sim.step(dt));
  return events;
};
const ofType = (events, type) => events.filter((e) => e.type === type);
const speed = (b) => Math.hypot(b.vx, b.vy);
const LAST = PLANETS.length - 1;
const inside = (sim) => sim.balls.every((b) => b.y >= b.r - 0.01 && Math.abs(b.x) <= JAR_W / 2 - b.r + 0.01 && Number.isFinite(b.x + b.y));
/** A pile that never merges or ends, for testing the physics alone. */
function pile(n, seed = 1) {
  const sim = new MergeSim(seeded(seed));
  sim.merge = sim.judge = () => {};
  const rnd = seeded(seed + 50);
  for (let i = 0; i < n; i++) sim.add(Math.floor(rnd() * 6), (rnd() - 0.5) * 4, 1.5 + i * 0.7);
  return sim;
}

test('nothing leaves the jar, even when overfull at the slowest frame rate', () => {
  const sim = pile(60);
  for (let i = 0; i < 200; i++) {
    sim.step(0.05);
    assert.ok(inside(sim), `escaped at step ${i}`);
  }
});
test('a pile comes to a complete rest and stays there', () => {
  for (const seed of [1, 2, 3]) {
    const sim = pile(35, seed);
    run(sim, 9);
    const before = sim.balls.map((b) => [b.x, b.y]);
    run(sim, 3);
    assert.ok(Math.max(...sim.balls.map(speed)) < 0.02);
    sim.balls.forEach((b, i) => assert.ok(Math.hypot(b.x - before[i][0], b.y - before[i][1]) < 0.01));
    for (const a of sim.balls) for (const b of sim.balls) if (a !== b) assert.ok(a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y) < 0.02);
  }
});
test('piles keep their height, and the Sun does not crush Moons', () => {
  const sim = new MergeSim(seeded(1));
  sim.merge = sim.judge = () => {};
  // A column held up by the walls: two Suns cannot sit side by side.
  sim.add(LAST, -1, 1.8);
  sim.add(LAST, 1, 6);
  run(sim, 5);
  const expected = PLANETS[LAST].r + Math.sqrt((2 * PLANETS[LAST].r) ** 2 - (JAR_W - 2 * PLANETS[LAST].r) ** 2);
  assert.ok(Math.abs(Math.max(...sim.balls.map((b) => b.y)) - expected) < 0.05);

  const moons = new MergeSim(seeded(1));
  moons.merge = moons.judge = () => {};
  for (let i = 0; i < 11; i++) moons.add(0, -2.7 + i * 0.54, 0.3);
  const sun = moons.add(LAST, 0, 5);
  run(moons, 5);
  assert.ok(inside(moons) && sun.y > PLANETS[LAST].r + PLANETS[0].r * 1.8);
});
test('an off-centre planet rolls off the one below', () => {
  const sim = new MergeSim(seeded(1));
  sim.merge = sim.judge = () => {};
  sim.add(5, 0, 0.95);
  const small = sim.add(1, 0.12, 2.27);
  run(sim, 4);
  assert.ok(small.y < 0.4 && small.x > 1 && Math.abs(small.angle) > 0.5);
});
test('equal planets merge at their midpoint and score; different ones do not', () => {
  const sim = new MergeSim(seeded(1));
  sim.add(3, -0.6, 0.63);
  sim.add(3, 0.6, 0.63);
  const [e, ...more] = ofType(sim.step(1 / 60), 'merge');
  assert.equal(more.length, 0);
  assert.deepEqual([e.level, e.chain, e.points, e.ids], [4, 1, pointsFor(4), [1, 2]]);
  assert.ok(Math.abs(e.x) < 0.01 && e.ball === sim.balls[0] && sim.balls.length === 1);
  assert.ok(e.ball.r < PLANETS[4].r * 0.75);
  run(sim, 0.3);
  assert.equal(e.ball.r, PLANETS[4].r);
  assert.equal(sim.maxLevel, 4);
  sim.add(2, 2, 0.5);
  assert.equal(ofType(run(sim, 2), 'merge').length, 0);
});
test('a chain grows while merges keep coming and then resets', () => {
  const sim = new MergeSim(seeded(1));
  sim.add(0, 0, 0.27); sim.add(0, 0.5, 0.27);
  sim.add(1, 0.25, 1.6); // falls onto the new Mercury
  const chains = ofType(run(sim, 0.8), 'merge').map((e) => [e.chain, e.points]);
  assert.deepEqual(chains, [[1, 1], [2, 6]]);
  run(sim, CHAIN_WINDOW + 0.3);
  assert.equal(sim.chain, 0);
  assert.equal(sim.bestChain, 2);
});
test('a long chain starts fever, which doubles points, refills and ends', () => {
  const sim = new MergeSim(seeded(1));
  const pair = (level) => { sim.balls = []; sim.add(level, 0, 1); sim.add(level, 0.1, 1); return sim.step(1 / 60); };
  for (let i = 1; i < FEVER_CHAIN; i++) assert.equal(ofType(pair(0), 'fever').length, 0);
  const events = pair(1);
  assert.equal(ofType(events, 'fever').length, 1);
  assert.equal(ofType(events, 'merge')[0].points, pointsFor(2) * FEVER_CHAIN * 2);
  run(sim, 0.5);
  assert.equal(ofType(pair(0), 'fever').length, 0);
  assert.ok(sim.fever > FEVER_SECONDS - 0.1);
  assert.equal(ofType(run(sim, FEVER_SECONDS + 0.2), 'feverEnd').length, 1);
  assert.equal(sim.fever, 0);
});
test('two Suns vanish in a supernova that pushes neighbours away', () => {
  const sim = new MergeSim(seeded(1));
  sim.add(LAST, -1.1, 1.8); sim.add(LAST, 1.1, 1.8);
  const near = sim.add(0, 1, 3.9);
  const e = ofType(sim.step(1 / 60), 'supernova')[0];
  assert.equal(e.points, SUPERNOVA_POINTS);
  assert.deepEqual(sim.balls, [near]);
  assert.ok(near.vy > 1);
});
test('dropping: aim is clamped, there is a cooldown, and the queue advances', () => {
  const sim = new MergeSim(seeded(4));
  const [next, ...later] = sim.queue;
  assert.equal(later.length, 3);
  const r = PLANETS[sim.current].r;
  const ball = sim.drop(99);
  assert.ok(ball.x + r <= JAR_W / 2);
  assert.equal(sim.current, next);
  assert.deepEqual(sim.queue.slice(0, 3), later);
  assert.equal(sim.queue.length, 4);
  assert.equal(sim.ready, false);
  assert.equal(sim.drop(0), null);
  assert.equal(ofType(run(sim, 1.5), 'land')[0].ball, ball);
  assert.equal(sim.ready, true);
});
test('only planets resting above the line end the run', () => {
  const falling = new MergeSim(seeded(1));
  falling.drop(0);
  assert.equal(ofType(run(falling, 4), 'over').length, 0);

  const sim = new MergeSim(seeded(1));
  // Suns cannot sit side by side, so three stay stacked well over the line.
  sim.merge = () => {};
  sim.add(LAST, -1, 1.8); sim.add(LAST, 1, 4.6); sim.add(LAST, -1, 7.4);
  run(sim, 2.2);
  const top = Math.max(...sim.balls.map((b) => b.y + b.r));
  assert.ok(top > LINE_Y);
  assert.ok(!sim.dead && sim.danger > 0.5);
  assert.equal(ofType(run(sim, 1.5), 'over').length, 1);
  assert.ok(sim.dead && sim.danger === 1);
  assert.deepEqual(sim.step(1), []);
  assert.equal(sim.drop(0), null);
});
test('getting back under the line in time resets the countdown', () => {
  const sim = new MergeSim(seeded(1));
  sim.merge = () => {};
  sim.add(LAST, -1, 1.8); sim.add(LAST, 1, 4.6); sim.add(LAST, -1, 7.4);
  run(sim, 2.4);
  sim.balls.pop();
  run(sim, 1);
  assert.ok(!sim.dead && sim.balls.every((b) => b.over === 0));
});
test('the same seed and drops play out identically', () => {
  const play = () => {
    const sim = new MergeSim(seeded(9));
    const rnd = seeded(77);
    for (let i = 0; i < 25; i++) { sim.drop((rnd() - 0.5) * 6); run(sim, 1); }
    return [sim.score, sim.maxLevel, sim.balls.map((b) => [b.id, b.level])];
  };
  assert.deepEqual(play(), play());
});
