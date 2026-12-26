// Pure Merge Drop rules and physics: no rendering, no audio. World units, y up, jar floor at y = 0.
import { DROP_Y, FEVER_CHAIN, FEVER_SECONDS, JAR_W, LINE_Y, PLANETS, PREVIEW } from './config.js';

export const COOLDOWN = 0.45;
export const CHAIN_WINDOW = 1; // seconds a chain survives without another merge
export const OVERFLOW_SECONDS = 2;
export const SUPERNOVA_POINTS = 100;
const SETTLE_SECONDS = 1; // time in the jar before a planet can count as overflowing
const GROW_SECONDS = 0.15;
const GROW_FROM = 0.6;
const DROP_WEIGHTS = [0.4, 0.3, 0.17, 0.09, 0.04];

const SUBSTEP = 1 / 240; // small steps keep heavy planets stable on tiny ones
const SPEED_PASSES = 8;
const PUSH_PASSES = 3;
const SLOP = 0.004; // overlap left alone, so resting contacts persist
const GRAVITY = 26;
const MAX_SPEED = 22;
const RESTITUTION = 0.16;
const BOUNCE_SPEED = 1.5; // slower contacts do not bounce at all
const FRICTION = 0.35;
const INERTIA = 0.4; // solid sphere
const TOUCH = 0.01; // planets this close count as touching
const HARD_HIT = 5;
const HALF = JAR_W / 2;
const LAST = PLANETS.length - 1;

/** Points for creating a planet of this level, before chain and fever. */
export const pointsFor = (level) => (level * (level + 1)) / 2;
const massOf = (level) => PLANETS[level].r ** 2;
// Immovable jar sides, shaped like a planet so contacts need no special cases.
const wall = () => ({ jar: true, id: 0, w: 0, r: 0, x: 0, y: 0, vx: 0, vy: 0, spin: 0 });

export class MergeSim {
  constructor(rnd = Math.random) {
    this.rnd = rnd;
    this.balls = [];
    this.nextId = 1;
    this.current = this.pick();
    this.queue = Array.from({ length: PREVIEW }, () => this.pick()); // what comes after it, soonest first
    this.drops = 0;
    this.score = this.chain = this.bestChain = this.maxLevel = this.fever = this.danger = 0;
    this.chainLeft = this.cooldown = this.spare = 0;
    this.dead = false;
    this.contacts = []; // two lists take turns, so nothing is allocated while playing
    this.previous = [];
    this.count = 0;
    this.memory = new Map(); // last step's contact forces, which is what lets piles rest
    this.jar = wall();
  }

  get ready() { return !this.dead && this.cooldown <= 0; }

  pick() {
    let roll = this.rnd() * DROP_WEIGHTS.reduce((a, b) => a + b);
    for (let i = 0; i < DROP_WEIGHTS.length; i++) if ((roll -= DROP_WEIGHTS[i]) < 0) return i;
    return 0;
  }

  clampAim(x) {
    const limit = HALF - PLANETS[this.current].r - 0.02;
    return Math.max(-limit, Math.min(limit, x));
  }

  drop(x) {
    if (!this.ready) return null;
    const ball = this.add(this.current, this.clampAim(x), DROP_Y);
    this.maxLevel = Math.max(this.maxLevel, ball.level);
    this.current = this.queue.shift();
    this.queue.push(this.pick());
    this.drops++;
    this.cooldown = COOLDOWN;
    return ball;
  }

  add(level, x, y, vx = 0, vy = 0) {
    const ball = {
      id: this.nextId++, level, r: PLANETS[level].r, x, y, vx, vy, angle: 0, age: 0,
      spin: 0, w: 1 / massOf(level), grow: 1, over: 0, landed: false, quiet: 0,
    };
    this.balls.push(ball);
    return ball;
  }

  step(dt) {
    const events = [];
    if (this.dead) return events;
    this.cooldown = Math.max(0, this.cooldown - dt);
    // Fixed small steps; the remainder carries over to the next frame.
    this.spare += dt;
    while (this.spare >= SUBSTEP && !this.dead) {
      this.spare -= SUBSTEP;
      this.tick(SUBSTEP, events);
    }
    this.judge(dt, events);
    return events;
  }

  tick(h, events) {
    if (this.chainLeft > 0 && (this.chainLeft -= h) <= 0) this.chain = 0;
    if (this.fever > 0 && (this.fever -= h) <= 0) {
      this.fever = 0;
      events.push({ type: 'feverEnd' });
    }
    const { balls } = this;
    for (const b of balls) {
      b.age += h;
      b.quiet -= h;
      if (b.grow < 1) {
        b.grow = Math.min(1, b.grow + h / GROW_SECONDS);
        b.r = PLANETS[b.level].r * (GROW_FROM + (1 - GROW_FROM) * b.grow);
      }
      b.vy -= GRAVITY * h;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > MAX_SPEED) { b.vx *= MAX_SPEED / speed; b.vy *= MAX_SPEED / speed; }
    }
    this.findContacts();
    this.solveSpeeds(events);
    for (const b of balls) {
      b.x += b.vx * h;
      b.y += b.vy * h;
    }
    this.separate();
    for (const b of balls) {
      b.angle += b.spin * h;
      if (!b.touching) continue;
      b.spin *= 1 - 1.5 * h; // rolling resistance
      if (b.vx * b.vx + b.vy * b.vy < 0.004) { b.vx *= 0.97; b.vy *= 0.97; b.spin *= 0.97; }
    }
    this.merge(events);
  }

  contact(a, b, nx, ny, side = 0) {
    const c = (this.contacts[this.count] ??= {});
    this.count++;
    c.a = a; c.b = b; c.nx = nx; c.ny = ny; c.side = side;
    c.key = a.id * 65536 + (b.jar ? side : b.id + 4);
    a.touching = true;
    if (!b.jar) b.touching = true;
  }

  findContacts() {
    const { balls, jar } = this;
    [this.contacts, this.previous] = [this.previous, this.contacts];
    this.count = 0;
    for (const b of balls) b.touching = false;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.y < a.r) this.contact(a, jar, 0, 1, 1);
      if (a.x < a.r - HALF) this.contact(a, jar, 1, 0, 2);
      else if (a.x > HALF - a.r) this.contact(a, jar, -1, 0, 3);
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        const dx = a.x - b.x, dy = a.y - b.y, reach = a.r + b.r;
        if (dx > reach || dx < -reach || dy > reach || dy < -reach) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= reach * reach) continue;
        const d = Math.sqrt(d2);
        // Exactly stacked centres have no direction, so pick one.
        if (d > 1e-6) this.contact(a, b, dx / d, dy / d);
        else this.contact(a, b, 0, 1);
      }
    }
  }

  /** Sequential impulses: contacts only ever push, and friction is limited by that push. */
  solveSpeeds(events) {
    const { contacts, count, memory } = this;
    for (let i = 0; i < count; i++) {
      const c = contacts[i];
      const { a, b } = c;
      const before = (a.vx - b.vx) * c.nx + (a.vy - b.vy) * c.ny;
      c.bounce = before < -BOUNCE_SPEED ? -before * RESTITUTION : 0;
      this.land(a, b, -before, events);
    }
    for (let i = 0; i < count; i++) {
      const c = contacts[i];
      const old = memory.get(c.key);
      c.push = old ? old.push : 0;
      c.rub = old ? old.rub : 0;
      this.impulse(c, c.push, c.rub);
    }
    for (let pass = 0; pass < SPEED_PASSES; pass++) {
      for (let i = 0; i < count; i++) {
        const c = contacts[i];
        const { a, b, nx, ny } = c;
        const w = a.w + b.w;
        const dvx = a.vx - b.vx, dvy = a.vy - b.vy;
        const push = Math.max(0, c.push + (c.bounce - (dvx * nx + dvy * ny)) / w);
        // Slip at the contact point is also what makes planets roll.
        const slip = dvy * nx - dvx * ny - a.spin * a.r - b.spin * b.r;
        const most = FRICTION * push;
        const rub = Math.max(-most, Math.min(most, c.rub - slip / (w * (1 + 1 / INERTIA))));
        this.impulse(c, push - c.push, rub - c.rub);
        c.push = push;
        c.rub = rub;
      }
    }
    memory.clear();
    for (let i = 0; i < count; i++) memory.set(contacts[i].key, contacts[i]);
  }

  impulse({ a, b, nx, ny }, push, rub) {
    const x = nx * push - ny * rub, y = ny * push + nx * rub;
    a.vx += x * a.w; a.vy += y * a.w;
    a.spin -= (rub * a.w) / (INERTIA * a.r);
    if (b.jar) return;
    b.vx -= x * b.w; b.vy -= y * b.w;
    b.spin -= (rub * b.w) / (INERTIA * b.r);
  }

  /** Undo overlap by moving planets directly. Speeds are untouched, so this can never add energy. */
  separate() {
    for (let pass = 0; pass < PUSH_PASSES; pass++) {
      for (let i = 0; i < this.count; i++) {
        const { a, b, nx, ny, side } = this.contacts[i];
        let x = nx, y = ny, depth;
        if (side) depth = side === 1 ? a.r - a.y : a.r - (HALF + a.x * nx);
        else {
          const dx = a.x - b.x, dy = a.y - b.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d > 1e-6) { x = dx / d; y = dy / d; }
          depth = a.r + b.r - d;
        }
        if (depth <= SLOP) continue;
        const p = ((depth - SLOP) * 0.4) / (a.w + b.w);
        a.x += x * p * a.w;
        a.y += y * p * a.w;
        if (!side) { b.x -= x * p * b.w; b.y -= y * p * b.w; }
      }
    }
    // The jar always has the last word, so nothing can be squeezed through it.
    for (const b of this.balls) {
      const limit = HALF - b.r + SLOP;
      b.y = Math.max(b.r - SLOP, b.y);
      b.x = Math.max(-limit, Math.min(limit, b.x));
    }
  }

  land(a, b, speed, events) {
    const ball = b.jar || a.vx ** 2 + a.vy ** 2 >= b.vx ** 2 + b.vy ** 2 ? a : b;
    if (!ball.landed || (speed > HARD_HIT && ball.quiet <= 0)) {
      events.push({ type: 'land', ball, speed: Math.max(0, speed) });
      ball.quiet = 0.25;
    }
    a.landed = true;
    if (!b.jar) b.landed = true;
  }

  merge(events) {
    const { balls } = this;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.grow < 1) continue; // finish growing first, so chains arrive as separate beats
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.level !== a.level || b.grow < 1) continue;
        const reach = a.r + b.r + TOUCH;
        if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > reach * reach) continue;
        balls.splice(j, 1);
        balls.splice(i, 1);
        this.fuse(a, b, events);
        i--;
        break;
      }
    }
  }

  fuse(a, b, events) {
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, ids = [a.id, b.id];
    this.chain++;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this.chainLeft = CHAIN_WINDOW;
    const started = this.chain >= FEVER_CHAIN && this.fever <= 0;
    if (this.chain >= FEVER_CHAIN) this.fever = FEVER_SECONDS;
    if (started) events.push({ type: 'fever' });

    const nova = a.level === LAST;
    const level = a.level + 1;
    const points = (nova ? SUPERNOVA_POINTS : pointsFor(level)) * this.chain * (this.fever > 0 ? 2 : 1);
    this.score += points;
    this.nudge(x, y, nova ? 3.2 : 0.5 + PLANETS[level].r, nova ? 7 : 1.1);
    if (nova) {
      events.push({ type: 'supernova', x, y, chain: this.chain, points, ids });
      return;
    }
    const m = massOf(a.level) / massOf(level);
    const ball = this.add(level, x, y, (a.vx + b.vx) * m, (a.vy + b.vy) * m);
    ball.grow = 0;
    ball.r *= GROW_FROM;
    ball.spin = (a.spin + b.spin) / 2;
    ball.landed = true;
    this.maxLevel = Math.max(this.maxLevel, level);
    events.push({ type: 'merge', x, y, level, chain: this.chain, points, ball, ids });
  }

  /** Push everything whose surface is within `reach` of a point outwards. */
  nudge(x, y, reach, speed) {
    for (const b of this.balls) {
      const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) || 1;
      const k = 1 - (d - b.r) / reach;
      if (k <= 0) continue;
      const v = speed * Math.min(1, k * 1.5);
      b.vx += (dx / d) * v;
      b.vy += (dy / d) * v;
    }
  }

  /** Overflow: a planet has to have settled and then stay above the line without a break. */
  judge(dt, events) {
    let top = 0, longest = 0;
    for (const b of this.balls) {
      if (b.age < SETTLE_SECONDS) continue;
      const height = b.y + b.r;
      b.over = height > LINE_Y ? b.over + dt : 0;
      longest = Math.max(longest, b.over);
      top = Math.max(top, height);
    }
    const near = Math.max(0, Math.min(1, (top - LINE_Y + 1.6) / 1.6)) * 0.5;
    const target = longest > 0 ? 0.5 + 0.5 * Math.min(1, longest / OVERFLOW_SECONDS) : near;
    this.danger += (target - this.danger) * (1 - Math.exp(-dt * 8));
    if (longest < OVERFLOW_SECONDS) return;
    this.dead = true;
    this.danger = 1;
    events.push({ type: 'over' });
  }
}
