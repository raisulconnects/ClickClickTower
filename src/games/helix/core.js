// Pure Helix Drop rules: no rendering, no audio. Angles are radians, floors count downward from 0.
export const SLOTS = 12;
export const STEP = (Math.PI * 2) / SLOTS;
export const FLOOR_GAP = 3;
export const BALL_R = 0.3;
export const SMASH_COMBO = 3;
export const FEVER_STREAK = 7;
export const FEVER_SECONDS = 8;
/** Landing this many times on one floor breaks the fever streak. */
export const LAZY_BOUNCES = 3;
const GRAVITY = 36;
const BOUNCE = 10.6;
const MAX_FALL = 19;
const MAX_COMBO_POINTS = 10;
const SUBSTEP = 1 / 120;
const DANGER_FORGIVENESS = 0.09; // clipping a spike's very edge is not fatal

const TAU = Math.PI * 2;
export const mod = (a, n = TAU) => ((a % n) + n) % n;
export const angleBetween = (a, b) => Math.abs(mod(a - b + Math.PI) - Math.PI);
export const floorTop = (i) => -i * FLOOR_GAP;
export const paceFor = (depth) => 1 + 0.28 * (1 - Math.exp(-depth / 60));
const slotCentre = (offset, i) => mod(offset + (i + 0.5) * STEP);

/** Runs of equal slots as {type, start, length}, wrapping round the ring. Gaps are included. */
export function runs(slots) {
  const first = slots.findIndex((s, i) => s !== slots[mod(i - 1, SLOTS)]);
  if (first < 0) return [{ type: slots[0], start: 0, length: SLOTS }];
  const out = [];
  for (let k = 0; k < SLOTS; k++) {
    const i = (first + k) % SLOTS;
    const last = out[out.length - 1];
    if (last?.type === slots[i]) last.length++;
    else out.push({ type: slots[i], start: i, length: 1 });
  }
  return out;
}

/**
 * One floor: {offset, slots, gaps}. `gaps` holds the centre angle of each opening.
 * Every floor has an opening of at least two slots, and never puts danger straight
 * below an opening of the floor above, so a clean fall always has a fair landing.
 */
export function makeFloor(depth, prev, rnd = Math.random) {
  const size = depth < 10 ? 4 : depth < 35 ? 3 : rnd() < Math.max(0.15, 0.6 - depth / 250) ? 3 : 2;
  const half = (size * STEP) / 2;
  let centre;
  if (!prev) centre = 2.85; // beside the ball (which starts at PI/2), in plain sight
  else {
    const above = prev.gaps[0];
    const lined = depth > 1 && rnd() < 0.36;
    const turn = lined ? rnd() * 0.3 : 1.15 + rnd() * (Math.PI - 1.15);
    centre = mod(above + (rnd() < 0.5 ? -1 : 1) * turn);
  }
  const offset = mod(centre - half);
  const slots = Array(SLOTS).fill('safe');
  slots.fill('gap', 0, size);
  const gaps = [centre];
  if (depth >= 6 && rnd() < 0.32) {
    const at = size + 2 + Math.floor(rnd() * (SLOTS - size - 5));
    slots.fill('gap', at, at + 2);
    gaps.push(mod(offset + (at + 1) * STEP));
  }

  const wanted = depth < 4 ? 0 : depth < 12 ? 1 : Math.min(5, 1 + Math.floor(rnd() * (1.5 + depth / 22)));
  const free = slots.map((_, i) => i).filter((i) => slots[i] === 'safe'
    && !(prev?.gaps ?? [Math.PI / 2]).some((g) => angleBetween(slotCentre(offset, i), g) < 0.75));
  let safe = slots.filter((s) => s === 'safe').length;
  for (let n = 0; n < wanted && free.length && safe > 3;) {
    const [i] = free.splice(Math.floor(rnd() * free.length), 1);
    slots[i] = 'danger';
    // Two spiked slots in a row is the widest a single bounce should have to clear.
    if (runs(slots).some((r) => r.type === 'danger' && r.length > 2)) { slots[i] = 'safe'; continue; }
    n++;
    safe--;
  }
  return { depth, offset, slots, gaps };
}

/** What is under a ball at this angle in the tower's own frame. */
export function sample(floor, angle) {
  const p = mod(angle - floor.offset) / STEP;
  const i = Math.floor(p) % SLOTS;
  if (floor.slots[i] !== 'danger') return floor.slots[i];
  const f = (p - Math.floor(p)) * STEP;
  if (f < DANGER_FORGIVENESS && floor.slots[mod(i - 1, SLOTS)] !== 'danger') return 'safe';
  if (STEP - f < DANGER_FORGIVENESS && floor.slots[(i + 1) % SLOTS] !== 'danger') return 'safe';
  return 'danger';
}

export class HelixSim {
  constructor(rnd = Math.random) {
    this.rnd = rnd;
    this.floors = [];
    this.y = BALL_R + 1.5;
    this.v = 0;
    this.next = 0; // the floor the ball will meet next; also the number passed
    this.combo = this.bestCombo = this.streak = this.landings = this.score = this.fever = 0;
    this.dead = false;
  }

  floor(i) {
    while (this.floors.length <= i) this.floors.push(makeFloor(this.floors.length, this.floors.at(-1), this.rnd));
    return this.floors[i];
  }

  /**
   * Advance by dt with the ball at `angle` in the tower's frame. Returns what happened, in order.
   * The next floor's surface is a hard line that must be resolved before the ball
   * can go below it, so no speed or frame time can carry it through a platform.
   */
  step(dt, angle) {
    const events = [];
    if (this.fever > 0 && !this.dead) {
      this.fever = Math.max(0, this.fever - dt);
      if (!this.fever) { this.streak = 0; events.push({ type: 'feverEnd' }); }
    }
    let left = dt * paceFor(this.next);
    while (left > 1e-9 && !this.dead) {
      const h = Math.min(SUBSTEP, left);
      left -= h;
      this.v = Math.max(-MAX_FALL, this.v - GRAVITY * h);
      this.y += this.v * h;
      while (!this.dead && this.v < 0 && this.y - BALL_R <= floorTop(this.next)) {
        if (this.meet(angle, events)) break;
      }
    }
    return events;
  }

  /** Resolve touching floor `next`. Returns true if the ball stopped or turned round there. */
  meet(angle, events) {
    const index = this.next;
    const kind = sample(this.floor(index), angle);
    if (kind === 'gap') {
      this.pass(index, 'pass', events);
      return false;
    }
    this.y = floorTop(index) + BALL_R;
    if (this.combo >= SMASH_COMBO) {
      this.pass(index, 'smash', events);
      this.combo = 0;
      this.v = BOUNCE;
      return true;
    }
    this.combo = 0;
    if (kind === 'danger') {
      this.dead = true;
      this.v = 0;
      events.push({ type: 'death', index });
      return true;
    }
    this.v = BOUNCE;
    this.landings++;
    if (this.landings >= LAZY_BOUNCES && !this.fever) this.streak = 0;
    events.push({ type: 'bounce', index });
    return true;
  }

  pass(index, type, events) {
    this.combo++;
    this.next++;
    this.landings = 0;
    this.streak++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (this.streak >= FEVER_STREAK && !this.fever) {
      this.fever = FEVER_SECONDS;
      events.push({ type: 'fever' });
    }
    const points = Math.min(this.combo, MAX_COMBO_POINTS) * (this.fever ? 2 : 1);
    this.score += points;
    events.push({ type, index, combo: this.combo, points });
  }
}
