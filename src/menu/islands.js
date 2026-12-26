// The three miniature game worlds shown in the menu.
import * as THREE from 'three';
import { matte } from '../games/tower/world.js';
import { makeBlock, makeMaterial, oklch } from '../games/tower/blocks.js';
import { BLOCK_H } from '../games/tower/core.js';

const ball = new THREE.SphereGeometry(1, 32, 22);

function add(parent, geo, mat, x = 0, y = 0, z = 0, scale) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (scale) m.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Shared floating base: soft disc on top, tapering rock below. Its surface is y = 0. */
function base({ ground, rock, plaza, leaves, trees }) {
  const g = new THREE.Group();
  const lathe = (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 72);
  add(g, lathe([[5.3, -0.62], [5.42, -0.34], [5.25, -0.08], [4.9, 0], [0, 0]]), matte(ground));
  add(g, lathe([[0, -4], [0.7, -3.85], [1.5, -3.2], [2.3, -2.75], [3.3, -2], [4.3, -1.15], [5.3, -0.6]]), matte(rock));
  add(g, new THREE.CylinderGeometry(2.75, 2.85, 0.14, 72), matte(plaza), 0, 0.05);
  const trunk = new THREE.CylinderGeometry(0.06, 0.09, 0.6, 12);
  const bark = matte('#a5698a');
  const mats = leaves.map((c) => matte(c));
  trees.forEach(([x, z, s], i) => {
    add(g, trunk, bark, x, 0.3, z);
    add(g, ball, mats[i % mats.length], x, 0.5 + s, z, [s, s * 1.15, s]);
  });
  const stone = matte('#efe4f2');
  [[3.2, 2.5, 0.24], [3.6, 2.2, 0.15], [-1.4, 3.9, 0.18]].forEach(([x, z, s]) => add(g, ball, stone, x, 0.05, z, [s, s * 0.7, s]));
  return g;
}

function towerIsland() {
  const group = base({
    ground: '#7ed6a5', rock: '#c58fb4', plaza: '#fff1e6', leaves: ['#4fc596', '#ff9fb2', '#6fd3ab', '#ffc58a'],
    trees: [[-3.6, 1.7, 0.6], [-3, 2.8, 0.42], [3.7, -1.7, 0.62], [2.6, -3.3, 0.46], [-3.7, -1.5, 0.5], [-2.3, -3.4, 0.58], [4.1, 0.7, 0.34]],
  });
  const stack = new THREE.Group();
  stack.position.y = BLOCK_H / 2 + 0.12;
  stack.rotation.y = Math.PI / 4;
  group.add(stack);
  const sizes = [[0, 0, 2.9, 2.9], [0, 0, 2.9, 2.9], [0.1, 0, 2.7, 2.9], [0.1, -0.12, 2.7, 2.66], [0.1, -0.12, 2.7, 2.66], [-0.02, -0.12, 2.46, 2.66], [-0.02, -0.02, 2.46, 2.46], [-0.02, -0.02, 2.46, 2.46]];
  const shade = (i) => i * 3; // bigger hue steps, so a short tower shows the whole gradient
  let style = 'satin';
  const blocks = sizes.map(([x, z, w, d], i) => {
    const m = makeBlock({ x, z, w, d }, i, style, makeMaterial(shade(i), style));
    stack.add(m);
    return m;
  });
  const mover = blocks.at(-1);
  return {
    group,
    /** Shows the block style the player is using in the real game. */
    refresh(app) {
      const next = app.save.data.games.tower?.style ?? 'satin';
      if (next === style) return;
      style = next;
      blocks.forEach((m, i) => { m.material.dispose(); m.material = makeMaterial(shade(i), style); });
    },
    step(t) { mover.position.x = -0.02 + Math.sin(t * 1.25) * 1.9; },
  };
}

/** A flat ring with a slice missing, standing on y = 0. */
function ringGeometry(inner, outer, from, to, thick) {
  const s = new THREE.Shape();
  s.absarc(0, 0, outer, from, to, false);
  s.absarc(0, 0, inner, to, from, true);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thick - 0.12, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3, curveSegments: 40 });
  return geo.rotateX(-Math.PI / 2).translate(0, 0.06, 0);
}

function helixIsland() {
  const group = base({
    ground: '#b7a4f5', rock: '#7f7fd0', plaza: '#f4efff', leaves: ['#ff9fc6', '#7fd6f0', '#ffb7a0', '#9be3cf'],
    trees: [[-3.7, 1.5, 0.5], [3.8, 1.2, 0.42], [3.4, -2.1, 0.62], [-3.4, -2.1, 0.6], [0.6, -4.1, 0.5], [-2.8, 3, 0.34]],
  });
  const helix = new THREE.Group();
  helix.position.y = 0.12;
  group.add(helix);
  const satin = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  add(helix, new THREE.CylinderGeometry(0.5, 0.5, 5.5, 40), satin('#fff6ee'), 0, 2.75);
  add(helix, ball, satin('#fff6ee'), 0, 5.5, 0, [0.5, 0.26, 0.5]);
  const gap = 1.15;
  const floor = ringGeometry(0.46, 2.35, gap / 2, Math.PI * 2 - gap / 2, 0.32);
  const floors = [0, 1, 2, 3].map((i) => {
    const m = add(helix, floor, satin(oklch(0.74, 0.15, 215 + i * 42)), 0, 0.35 + i * 1.22);
    m.rotation.y = 0.25 - i * 0.95;
    return m;
  });
  const top = floors.at(-1).position.y + 0.32;
  const r = 0.36;
  const hopper = add(group, ball, satin('#ff6f7d'), 0, 0, 1.5, r);
  return {
    group,
    step(t) {
      helix.rotation.y = Math.sin(t * 0.55) * 0.55;
      const p = (t * 1.35) % 1; // one bounce
      const h = 4 * p * (1 - p);
      const squash = Math.max(0, 1 - h * 7) * 0.24;
      hopper.scale.set(r * (1 + squash * 0.6), r * (1 - squash), r * (1 + squash * 0.6));
      hopper.position.y = helix.position.y + top + hopper.scale.y + h * 1.25;
    },
  };
}

function mergeIsland() {
  const group = base({
    ground: '#ffd08f', rock: '#d98aa6', plaza: '#fff4e2', leaves: ['#ff9aa8', '#ffb978', '#c9a0f2', '#8edcc0'],
    trees: [[-3.8, 1.2, 0.46], [3.7, 1.5, 0.5], [3.5, -2, 0.6], [-3.3, -2.3, 0.62], [-0.6, -4.1, 0.46], [3, 2.9, 0.32]],
  });
  const jar = new THREE.Group();
  jar.position.y = 0.12;
  group.add(jar);
  const gloss = (hue) => new THREE.MeshPhysicalMaterial({ color: oklch(0.75, 0.15, hue), roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  // [x, y, z, radius, hue]
  const balls = [[-0.72, 1.05, 0.15, 0.95, 20], [0.95, 0.78, 0.35, 0.68, 250], [0.45, 0.66, -0.95, 0.56, 90], [0.25, 0.42, 1.35, 0.34, 160],
    [0.55, 2.0, -0.05, 0.72, 320], [-0.75, 2.42, -0.35, 0.5, 195], [-0.45, 2.3, 0.85, 0.42, 65], [1.3, 1.75, 0.95, 0.36, 130], [0.35, 3.05, 0.35, 0.4, 280], [-0.3, 3.1, -0.25, 0.32, 10]]
    .map(([x, y, z, s, hue]) => {
      const m = add(jar, ball, gloss(hue), x, y, z, s);
      m.userData.y = y;
      return m;
    });
  const ink = matte('#4a2a5a', { roughness: 0.35 });
  for (const i of [0, 1, 4]) for (const side of [-1, 1]) add(balls[i], ball, ink, side * 0.27, 0.16, 0.93, [0.075, 0.11, 0.06]).castShadow = false;
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#eaf6ff', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide,
  });
  const wall = new THREE.SplineCurve([[1.7, 0.02], [2.02, 0.22], [2.1, 0.7], [2.1, 3], [1.98, 3.55], [1.72, 3.85], [1.74, 4.05]].map(([x, y]) => new THREE.Vector2(x, y)));
  const shell = add(jar, new THREE.LatheGeometry(wall.getPoints(40), 72), glass);
  shell.castShadow = shell.receiveShadow = false;
  shell.renderOrder = 2;
  const rim = add(jar, new THREE.TorusGeometry(1.76, 0.1, 16, 72), matte('#ffffff', { roughness: 0.25, transparent: true, opacity: 0.8 }), 0, 4.08);
  rim.rotation.x = Math.PI / 2;
  rim.castShadow = false;
  let hop = 9;
  return {
    group,
    nudge() { hop = 0; },
    step(t, dt) {
      hop += dt;
      balls.forEach((m, i) => {
        const p = hop * 2.1 - i * 0.06;
        m.position.y = m.userData.y + (p > 0 && p < 1 ? Math.sin(p * Math.PI) * 0.45 * (m.userData.y / 3) : 0);
        m.rotation.z = Math.sin(t * 0.8 + i) * 0.1;
      });
    },
  };
}

export const GAMES = [
  { id: 'tower', name: 'Click Click Tower', line: 'Drop each block right on the one below.', sky: ['#7f86ee', '#ffc4a3'], tint: '#e0527a', build: towerIsland },
  { id: 'helix', name: 'Helix Drop', line: 'Turn the tower so the ball falls through the gaps.', sky: ['#3f8fea', '#b5dcff'], tint: '#2b6fd6', build: helixIsland },
  { id: 'merge', name: 'Merge Drop', line: 'Drop matching balls together to grow bigger ones.', sky: ['#a266dd', '#ffadc4'], tint: '#b0429f', soon: true, build: mergeIsland },
];
