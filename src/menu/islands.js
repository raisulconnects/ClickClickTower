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

// Small painted maps for the planets in the jar: [x, y] run across a 256 x 128 canvas.
function planetMap(paint) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  const blob = (color, x, y, rx, ry = rx, turn = 0) => {
    g.fillStyle = color;
    for (const wrap of [-256, 0, 256]) { // meets itself at the seam
      g.beginPath();
      g.ellipse(x + wrap, y, rx, ry, turn, 0, Math.PI * 2);
      g.fill();
    }
  };
  const band = (color, y, h) => { g.fillStyle = color; g.fillRect(0, y, 256, h); };
  paint(blob, band);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
const PLANETS = {
  sun: (blob, band) => {
    band('#ffc23d', 0, 128);
    [[30, 40, 26, 9], [95, 78, 32, 10], [160, 42, 30, 9], [222, 84, 28, 11], [70, 108, 24, 6], [190, 16, 26, 6]].forEach(([x, y, a, b]) => blob('#ffdc6e', x, y, a, b, 0.2));
    [[60, 58, 12, 5], [130, 62, 14, 5], [205, 56, 12, 5]].forEach(([x, y, a, b]) => blob('#ff9f2e', x, y, a, b, -0.2));
  },
  jupiter: (blob, band) => {
    band('#f6d9b4', 0, 128);
    [['#d99a6c', 14, 10], ['#e9b98b', 30, 8], ['#c67f58', 44, 13], ['#fbe8cc', 58, 9], ['#d6946a', 74, 12], ['#eec39a', 92, 7], ['#c98a64', 106, 9]].forEach(([c, y, h]) => band(c, y, h));
    for (const x of [70, 198]) { blob('#fbe3c6', x, 78, 21, 11); blob('#d8553f', x, 78, 16, 8); }
  },
  saturn: (blob, band) => {
    band('#f5d896', 0, 128);
    [['#e6bf75', 20, 12], ['#fbe7b5', 42, 10], ['#dfb168', 62, 9], ['#f0cd86', 82, 12], ['#dcae68', 104, 8]].forEach(([c, y, h]) => band(c, y, h));
  },
  earth: (blob, band) => {
    band('#2f8fe6', 0, 128);
    [[38, 40, 24, 14, 0.4], [54, 74, 11, 20, -0.3], [118, 44, 15, 10, 0], [128, 70, 14, 20, 0.15], [178, 38, 34, 15, 0.1], [214, 80, 14, 9, 0]].forEach((a) => blob('#57c96b', ...a));
    [[128, 48, 12, 5, 0], [186, 48, 14, 5, 0]].forEach((a) => blob('#e4d27a', ...a));
    band('#f4fbff', 0, 11);
    band('#f4fbff', 118, 10);
    [[80, 30, 20, 3], [150, 58, 22, 3], [30, 92, 24, 3], [226, 60, 20, 3], [100, 96, 20, 3]].forEach((a) => blob('#ffffff', ...a));
  },
  mars: (blob, band) => {
    band('#e8694a', 0, 128);
    [[40, 60, 30, 10, 0.2], [120, 76, 34, 9, -0.2], [200, 50, 30, 12, 0.1]].forEach((a) => blob('#b9452f', ...a));
    [[80, 36, 16, 6, 0], [168, 92, 20, 6, 0]].forEach((a) => blob('#f79a72', ...a));
    band('#fff3ea', 0, 9);
  },
  moon: (blob, band) => {
    band('#e3e2ee', 0, 128);
    [[30, 50, 14], [74, 84, 10], [110, 38, 12], [150, 74, 16], [196, 44, 10], [226, 90, 13], [92, 58, 6], [180, 100, 7]].forEach(([x, y, r]) => { blob('#f6f5fc', x + 1.5, y + 1.5, r + 1.5); blob('#b9b7cc', x, y, r); });
  },
};

function mergeIsland() {
  const group = base({
    ground: '#d9cdf4', rock: '#7d5cb8', plaza: '#f7f0ff', leaves: ['#74ddd0', '#ff9fcf', '#8fb4ff', '#ffc987'],
    trees: [[-3.8, 1.2, 0.46], [3.7, 1.5, 0.5], [3.5, -2, 0.6], [-3.3, -2.3, 0.62], [-0.6, -4.1, 0.46]],
  });
  // A lunar garden: shallow craters around the jar.
  const dip = matte('#b9a8e2'), lip = matte('#e8dffb');
  const lipGeo = new THREE.TorusGeometry(1, 0.16, 12, 40).rotateX(Math.PI / 2), dipGeo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
  for (const [x, z, r] of [[-2.6, 3.3, 0.5], [2.4, 3.6, 0.34], [0.4, 4.25, 0.36], [-4.5, -0.4, 0.3], [4.4, -0.3, 0.36]]) {
    add(group, lipGeo, lip, x, 0, z, [r, r * 0.6, r]);
    add(group, dipGeo, dip, x, 0.012, z, r).castShadow = false;
  }

  const jar = new THREE.Group();
  jar.position.y = 0.12;
  group.add(jar);
  const skins = Object.fromEntries(Object.entries(PLANETS).map(([name, paint]) => {
    const map = planetMap(paint);
    const glow = name === 'sun' ? { color: '#6a6a6a', emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 1, clearcoat: 0 } : {};
    return [name, new THREE.MeshPhysicalMaterial({ map, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.3, ...glow })];
  }));
  const planet = (name, x, y, z, r, tilt = 0.2) => {
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.z = tilt;
    holder.scale.setScalar(r);
    holder.userData.y = y;
    jar.add(holder);
    const globe = add(holder, ball, skins[name]);
    return { holder, globe, r };
  };
  const planets = [
    planet('sun', -0.85, 1.1, -0.1, 0.98), planet('jupiter', 0.95, 0.9, 0.35, 0.8, 0.12), planet('saturn', 0.4, 2.42, -0.2, 0.58, 0),
    planet('earth', 0.02, 0.56, 1.36, 0.52, 0.35), planet('mars', -0.98, 2.5, 0.55, 0.4), planet('moon', 1.4, 2.0, 0.78, 0.29),
  ];
  const halo = document.createElement('canvas');
  halo.width = halo.height = 128;
  const pen = halo.getContext('2d');
  const fade = pen.createRadialGradient(64, 64, 40, 64, 64, 64);
  fade.addColorStop(0, 'rgb(255 196 84 / .75)');
  fade.addColorStop(1, 'rgb(255 160 60 / 0)');
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 128, 128);
  const haloMap = new THREE.CanvasTexture(halo);
  haloMap.colorSpace = THREE.SRGBColorSpace;
  const glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloMap, transparent: true, depthWrite: false, toneMapped: false }));
  glare.scale.setScalar(2.8);
  planets[0].holder.add(glare);
  const saturn = planets[2].holder;
  const ring = add(saturn, new THREE.RingGeometry(1.25, 1.8, 72), matte('#ffe2a8', { side: THREE.DoubleSide, emissive: '#d9a45c', emissiveIntensity: 0.3 }));
  ring.rotation.set(-1.15, 0.32, 0); // tipped towards the viewer
  ring.castShadow = false;

  // Now and then two little moons drift together and pop into a Mars.
  const pair = [planet('moon', 0, 3.5, 0.2, 0.26), planet('moon', 0, 3.5, 0.2, 0.26)];
  const merged = planet('mars', 0, 3.5, 0.2, 0.36);
  const flash = add(jar, new THREE.TorusGeometry(1, 0.05, 10, 48), new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, depthWrite: false, toneMapped: false }), 0, 3.5, 0.2);
  flash.castShadow = flash.receiveShadow = false;

  const glass = new THREE.MeshPhysicalMaterial({
    color: '#eaf6ff', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
  });
  const wall = new THREE.SplineCurve([[1.7, 0.02], [2.02, 0.22], [2.1, 0.7], [2.1, 3], [1.98, 3.55], [1.72, 3.85], [1.74, 4.05]].map(([x, y]) => new THREE.Vector2(x, y)));
  const shell = add(jar, new THREE.LatheGeometry(wall.getPoints(40), 72), glass);
  shell.castShadow = shell.receiveShadow = false;
  shell.renderOrder = 2;
  const rim = add(jar, new THREE.TorusGeometry(1.76, 0.1, 16, 72), matte('#ffffff', { roughness: 0.25, transparent: true, opacity: 0.8 }), 0, 4.08);
  rim.rotation.x = Math.PI / 2;
  rim.castShadow = false;

  const LOOP = 5, POP = 2.4; // seconds
  const size = ({ holder, r }, k) => { holder.visible = k > 0.01; holder.scale.setScalar(r * Math.max(k, 0.01)); };
  return {
    group,
    step(t) {
      planets.forEach(({ holder, globe }, i) => {
        globe.rotation.y = t * (0.35 - i * 0.03) + i;
        holder.position.y = holder.userData.y + Math.sin(t * 1.1 + i * 1.9) * 0.035;
      });
      const p = t % LOOP;
      const near = THREE.MathUtils.smoothstep(p, 0.9, POP) ** 2;
      pair.forEach((m, i) => {
        m.holder.position.x = (i ? 1 : -1) * (0.95 - near * 0.7);
        m.globe.rotation.y = (i ? -1 : 1) * t;
        size(m, p < POP ? THREE.MathUtils.smoothstep(p, 0, 0.5) : 0);
      });
      const since = p - POP;
      merged.globe.rotation.y = t;
      size(merged, since < 0 ? 0 : (1 - Math.exp(-since * 14) * Math.cos(since * 20)) * (1 - THREE.MathUtils.smoothstep(p, LOOP - 0.5, LOOP)));
      const f = since / 0.5;
      flash.visible = f > 0 && f < 1;
      if (flash.visible) {
        flash.scale.setScalar(0.35 + f * 0.75);
        flash.material.opacity = (1 - f) ** 1.5;
      }
    },
  };
}

export const GAMES = [
  { id: 'tower', name: 'Click Click Tower', line: 'Drop each block right on the one below.', sky: ['#7f86ee', '#ffc4a3'], tint: '#e0527a', build: towerIsland },
  { id: 'helix', name: 'Helix Drop', line: 'Turn the tower so the ball falls through the gaps.', sky: ['#3f8fea', '#b5dcff'], tint: '#2b6fd6', build: helixIsland },
  { id: 'merge', name: 'Merge Drop', line: 'Drop matching planets together to grow bigger ones.', sky: ['#5b48c8', '#f29bd6'], tint: '#8b3bb0', stars: 0.9, build: mergeIsland },
];
