// Pure game rules: no rendering, no audio. Sizes are in world units.
export const BASE = 3;
export const BLOCK_H = 0.6;
export const PERFECT_TOLERANCE = 0.15;
export const GROW_STREAK = 5;
export const FEVER_STREAK = 7;
export const FEVER_SECONDS = 8;
const GROW_AMOUNT = 0.22;

export const axisFor = (level) => (level % 2 ? 'x' : 'z');
export const speedFor = (level) => 4.1 + 4.4 * (1 - Math.exp(-level / 45));

/** Ping-pong position in [-range, range], starting at -range. */
export function pingPong(travelled, range) {
  const t = travelled % (4 * range);
  return t < 2 * range ? t - range : 3 * range - t;
}

/**
 * Drop `moving` on `top`. Blocks are {x, z, w, d}; w spans x and d spans z.
 * Returns {type: 'miss'} | {type: 'perfect'|'slice', block, cut, streak, grew}.
 */
export function resolveDrop(moving, top, axis, streak) {
  const size = axis === 'x' ? 'w' : 'd';
  const offset = moving[axis] - top[axis];
  const overlap = top[size] - Math.abs(offset);
  if (Math.abs(offset) <= Math.min(PERFECT_TOLERANCE, top[size] * 0.4)) {
    const next = streak + 1;
    const block = { x: top.x, z: top.z, w: top.w, d: top.d };
    let grew = false;
    if (next >= GROW_STREAK) {
      // Grow whichever side has been cut the most, so recovery always helps.
      const side = block.w <= block.d ? 'w' : 'd';
      const grown = Math.min(BASE, block[side] + GROW_AMOUNT);
      grew = grown > block[side];
      block[side] = grown;
    }
    return { type: 'perfect', block, cut: null, streak: next, grew };
  }
  if (overlap <= 0) return { type: 'miss' };
  const dir = Math.sign(offset);
  const block = { ...moving, [size]: overlap, [axis]: top[axis] + offset / 2 };
  const cutSize = moving[size] - overlap;
  const cut = {
    ...moving,
    [size]: cutSize,
    [axis]: block[axis] + dir * (overlap + cutSize) / 2,
  };
  return { type: 'slice', block, cut, dir, streak: 0, grew: false };
}
