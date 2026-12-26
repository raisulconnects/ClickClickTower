// Procedural planets. They only ever roll about the axis facing the camera, so each one is a
// painted disc wrapped straight onto the front of a ball: crisp at any size, no pole pinching.
import * as THREE from 'three';
import { PLANETS } from './config.js';

const SIZE = 512;
const TAU = Math.PI * 2;

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// ---------- brushes (the planet spans -1..1, y down) ----------
const oval = (g, x, y, rx, ry = rx, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fill(); };

/** A spot that flattens towards the edge, as it would on a real ball. */
function spot(g, x, y, r, color) {
  const d = Math.min(0.96, Math.hypot(x, y));
  g.fillStyle = color;
  oval(g, x, y, r * Math.sqrt(1 - d * d), r, Math.atan2(y, x));
}

function crater(g, x, y, r, dark, light) {
  spot(g, x + r * 0.1, y + r * 0.14, r * 1.12, light);
  spot(g, x, y, r, dark);
}

/** A band between two heights, curved as if seen from slightly above. */
function band(g, y1, y2, color, wave = 0, phase = 0) {
  const edge = (y, x) => y + 0.13 * Math.sqrt(Math.max(0, 1 - x * x)) + wave * Math.sin(x * 9 + phase + y * 7);
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i <= 40; i++) { const x = -1.05 + i * 0.0525; g.lineTo(x, edge(y1, x)); }
  for (let i = 40; i >= 0; i--) { const x = -1.05 + i * 0.0525; g.lineTo(x, edge(y2, x)); }
  g.fill();
}

function blob(g, points, color) {
  g.fillStyle = color;
  g.beginPath();
  const n = points.length;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  g.moveTo(...mid(points[n - 1], points[0]));
  points.forEach((p, i) => g.quadraticCurveTo(...p, ...mid(p, points[(i + 1) % n])));
  g.fill();
}

function stroke(g, color, width, draw) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  draw(g);
  g.stroke();
}

// ---------- the ten planets ----------
const PAINT = [
  function moon(g) {
    spot(g, 0.42, -0.42, 0.42, '#c3c6de');
    spot(g, -0.62, 0.42, 0.34, '#c9cce2');
    crater(g, -0.3, -0.28, 0.33, '#a3a7c6', '#ffffff');
    crater(g, 0.36, 0.34, 0.26, '#a3a7c6', '#ffffff');
    crater(g, -0.26, 0.56, 0.16, '#aaaecb', '#ffffff');
    crater(g, 0.5, -0.5, 0.15, '#a8acca', '#ffffff');
    crater(g, 0.08, 0.06, 0.09, '#aeb2ce', '#ffffff');
  },
  function mercury(g) {
    spot(g, -0.5, -0.45, 0.5, '#7d5a55');
    spot(g, 0.5, 0.55, 0.45, '#7a5652');
    // One bright young crater with long rays
    g.save();
    g.translate(0.18, -0.12);
    g.fillStyle = '#ffe3cb';
    for (let i = 0; i < 9; i++) {
      g.rotate(TAU / 9);
      const l = 0.62 + (i % 3) * 0.24;
      g.beginPath();
      g.moveTo(-0.075, 0.1);
      g.lineTo(0, l);
      g.lineTo(0.075, 0.1);
      g.fill();
    }
    oval(g, 0, 0, 0.21);
    g.fillStyle = '#b98873';
    oval(g, 0, 0, 0.1);
    g.restore();
    crater(g, -0.55, 0.36, 0.14, '#664642', '#b88f7f');
    crater(g, -0.42, -0.58, 0.11, '#664642', '#b88f7f');
  },
  function mars(g) {
    blob(g, [[-1.1, -0.05], [-0.5, -0.24], [0, 0.02], [0.5, -0.2], [1.1, -0.02], [1.05, 0.3], [0.4, 0.2], [0.1, 0.4], [-0.35, 0.24], [-1.1, 0.36]], '#c9432f');
    blob(g, [[-0.3, 0.52], [0.25, 0.46], [0.62, 0.62], [0.2, 0.78], [-0.35, 0.72]], '#d9523b');
    spot(g, 0.42, -0.42, 0.13, '#ffb394');
    spot(g, -0.46, -0.42, 0.09, '#ffb394');
    blob(g, [[-0.62, -1.1], [-0.6, -0.74], [-0.28, -0.7], [-0.05, -0.6], [0.24, -0.71], [0.55, -0.72], [0.62, -1.1]], '#ffffff');
    spot(g, 0, 0.99, 0.2, '#fff0ea');
  },
  function venus(g) {
    // Thick cloud swirls
    const swirl = (y, color, w) => stroke(g, color, w, () => {
      g.moveTo(-1.1, y + 0.16);
      g.bezierCurveTo(-0.55, y - 0.34, -0.25, y + 0.36, 0.2, y + 0.02);
      g.bezierCurveTo(0.5, y - 0.22, 0.7, y + 0.12, 1.1, y - 0.12);
    });
    [[-0.78, '#fff3cd', 0.15], [-0.48, '#f29b4c', 0.12], [-0.2, '#fff6da', 0.17], [0.13, '#f0924a', 0.13], [0.42, '#fff0c4', 0.15], [0.7, '#f29b4c', 0.12]]
      .forEach(([y, c, w]) => swirl(y, c, w));
  },
  function earth(g) {
    const land = '#5fd08a';
    blob(g, [[-0.72, -0.62], [-0.2, -0.78], [0.02, -0.5], [-0.2, -0.28], [-0.3, -0.02], [-0.52, -0.16], [-0.78, -0.3]], land);
    blob(g, [[-0.32, 0.06], [0.02, 0.12], [0.06, 0.36], [-0.14, 0.62], [-0.22, 0.86], [-0.38, 0.5], [-0.46, 0.22]], land);
    blob(g, [[0.38, -0.62], [0.72, -0.6], [1.05, -0.3], [1, 0.1], [0.78, 0.5], [0.58, 0.42], [0.5, 0.06], [0.28, -0.16], [0.24, -0.44]], land);
    blob(g, [[0.5, -0.36], [0.8, -0.38], [0.86, -0.1], [0.62, -0.08]], '#f4dc9a');
    spot(g, 0, -1, 0.22, '#ffffff');
    spot(g, 0.1, 0.99, 0.26, '#ffffff');
    const cloud = (x, y, s) => { g.fillStyle = 'rgba(255,255,255,.94)'; oval(g, x, y, 0.3 * s, 0.075 * s); oval(g, x + 0.12 * s, y - 0.07 * s, 0.17 * s, 0.075 * s); oval(g, x - 0.16 * s, y + 0.065 * s, 0.2 * s, 0.055 * s); };
    cloud(-0.52, 0.02, 1);
    cloud(0.36, 0.2, 1.05);
    cloud(0.16, -0.62, 0.8);
    cloud(-0.02, 0.72, 0.85);
  },
  function neptune(g) {
    band(g, -1.2, -0.66, '#2f33b0');
    band(g, -0.4, -0.12, '#3d47da', 0.014);
    band(g, 0.34, 0.62, '#333ac2', 0.014);
    band(g, 0.8, 1.2, '#2a2d9e');
    // Long bright streaks riding the bands, and one storm off to the side
    const streak = (y, from, to, w) => stroke(g, '#dfe6ff', w, () => { g.moveTo(from, y); g.quadraticCurveTo((from + to) / 2, y + 0.09, to, y); });
    streak(-0.5, -0.5, 0.62, 0.06);
    streak(-0.02, -0.86, 0.1, 0.05);
    streak(0.7, -0.3, 0.44, 0.045);
    g.fillStyle = '#8fa2ff';
    oval(g, 0.46, 0.2, 0.3, 0.17, -0.12);
    g.fillStyle = '#23268f';
    oval(g, 0.47, 0.19, 0.24, 0.12, -0.12);
  },
  function uranus(g) {
    // It spins on its side, so its bands stand upright
    g.rotate(-Math.PI / 2 + 0.24);
    band(g, -1.2, -0.7, '#f4fffd');
    band(g, -0.7, -0.46, '#b9f1ea');
    band(g, -0.12, 0.1, '#93e6de');
    band(g, 0.36, 0.56, '#5fcfcb');
    band(g, 0.56, 1.2, '#4dbdc0');
  },
  function saturn(g) {
    band(g, -1.2, -0.72, '#d29a5c');
    band(g, -0.52, -0.34, '#fff0cc', 0.006);
    band(g, -0.2, 0, '#e2ae6c', 0.006);
    band(g, 0.14, 0.32, '#fff0cc', 0.006);
    band(g, 0.46, 0.62, '#dba564', 0.006);
    band(g, 0.76, 1.2, '#c78c52');
  },
  function jupiter(g) {
    band(g, -1.2, -0.82, '#b96f5c');
    band(g, -0.66, -0.5, '#d58f6d', 0.012);
    band(g, -0.4, -0.12, '#b65f4a', 0.024, 1);
    band(g, -0.31, -0.22, '#d98a68', 0.02, 3);
    band(g, 0.16, 0.42, '#c0674e', 0.024, 2);
    band(g, 0.27, 0.33, '#e39a74', 0.018);
    band(g, 0.56, 0.68, '#d58f6d', 0.012);
    band(g, 0.82, 1.2, '#b06a5a');
    stroke(g, '#ffffff', 0.03, () => { g.moveTo(-0.85, 0.12); g.quadraticCurveTo(-0.5, 0.2, -0.1, 0.13); });
    g.fillStyle = '#fff3e2';
    oval(g, 0.36, 0.4, 0.33, 0.215, -0.06);
    g.fillStyle = '#e8412f';
    oval(g, 0.36, 0.4, 0.27, 0.16, -0.06);
    g.fillStyle = '#ff7a5e';
    oval(g, 0.34, 0.385, 0.15, 0.075, -0.06);
  },
  function sun(g) {
    const glow = g.createRadialGradient(0, 0, 0.1, 0, 0, 1.02);
    glow.addColorStop(0, '#fff7c2');
    glow.addColorStop(0.55, '#ffdd55');
    glow.addColorStop(1, '#ff9a1f');
    g.fillStyle = glow;
    g.fillRect(-1.1, -1.1, 2.2, 2.2);
    // Slow licks of plasma
    const rnd = seeded(5);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, d = Math.sqrt((i + 0.6) / 26) * 0.93, l = 0.12 + rnd() * 0.12, t = a + 1.2 + rnd();
      const x = Math.cos(a) * d, y = Math.sin(a) * d, dx = Math.cos(t) * l, dy = Math.sin(t) * l;
      stroke(g, i % 3 ? 'rgba(255,150,30,.5)' : 'rgba(255,255,235,.85)', 0.05 + rnd() * 0.04, () => {
        g.moveTo(x - dx, y - dy);
        g.quadraticCurveTo(x - dy * 0.9, y + dx * 0.9, x + dx, y + dy);
      });
    }
  },
];

// [base paint, tilt, light round the edge, how much it glows by itself, roughness]
const LOOK = [
  ['#e9ebf7', 0, '#ffffff', 0.12, 0.6],
  ['#94695f', 0, '#ffc9a8', 0.05, 0.6],
  ['#f8694c', 0.18, '#ffb59a', 0.1, 0.5],
  ['#ffc766', -0.2, '#fff0b8', 0.12, 0.4],
  ['#3a9ff5', 0.22, '#b5e8ff', 0.12, 0.34],
  ['#525fee', -0.2, '#a5b4ff', 0.14, 0.32],
  ['#6cd8d2', 0, '#d8fffa', 0.03, 0.32],
  ['#f3cd8d', -0.3, '#fff0c8', 0.08, 0.4],
  ['#fbdcb8', 0.12, '#ffe0c0', 0.06, 0.4],
  ['#ffc93c', 0, '#ffe98a', 0.62, 0.7],
];

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
function toTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function paint(level) {
  const c = canvas(SIZE, SIZE);
  const g = c.getContext('2d');
  g.fillStyle = LOOK[level][0];
  g.fillRect(0, 0, SIZE, SIZE);
  g.translate(SIZE / 2, SIZE / 2);
  g.scale(SIZE / 2, SIZE / 2);
  g.rotate(LOOK[level][1]);
  PAINT[level](g);
  return toTexture(c);
}

function ringTexture() {
  const c = canvas(128, 4);
  const g = c.getContext('2d');
  [[0, 128, '#e0b27c'], [20, 24, '#fff2d4'], [52, 8, '#a97a58'], [66, 34, '#ffe8bd'], [106, 6, '#b98a62'], [112, 16, '#f0c890']]
    .forEach(([x, w, color]) => { g.fillStyle = color; g.fillRect(x, 0, w, 4); });
  return toTexture(c);
}

/** One shader for everything solid: a lit surface, a soft edge light and some glow of its own. */
function surface(map, edge, glow, roughness) {
  const m = new THREE.MeshStandardMaterial({ map, roughness });
  const uniforms = { edge: { value: new THREE.Color(edge) }, glow: { value: glow } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 edge; uniform float glow;\nvoid main() {')
      .replace('#include <opaque_fragment>', `
        float facing = saturate(dot(normal, normalize(vViewPosition)));
        outgoingLight += diffuseColor.rgb * glow + edge * pow(1. - facing, 3.) * .5;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'planet';
  return m;
}

const RING_IN = 1.06, RING_OUT = 1.23; // tight, so it stays tidy among neighbours
const cache = [];
let ball, ringGeo, haloGeo, haloMat;

function build(level) {
  if (cache[level]) return cache[level];
  if (!ball) {
    ball = new THREE.SphereGeometry(1, 48, 32);
    const { position, uv } = ball.attributes;
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) * 0.5 + 0.5, position.getY(i) * 0.5 + 0.5);
  }
  const [, , edge, glow, roughness] = LOOK[level];
  return (cache[level] = { mat: surface(paint(level), edge, glow, roughness) });
}

function saturnRing() {
  const own = build(7);
  if (!own.ring) {
    ringGeo = new THREE.RingGeometry(RING_IN, RING_OUT, 72, 1);
    const { position, uv } = ringGeo.attributes;
    for (let i = 0; i < position.count; i++) uv.setXY(i, (Math.hypot(position.getX(i), position.getY(i)) - RING_IN) / (RING_OUT - RING_IN), 0.5);
    own.ring = surface(ringTexture(), '#000000', 0.2, 0.6);
  }
  const ring = new THREE.Mesh(ringGeo, own.ring);
  ring.rotation.set(-1.12, 0, 0);
  const tilt = new THREE.Group();
  tilt.rotation.z = 0.3;
  tilt.add(ring);
  return tilt;
}

function sunHalo() {
  haloMat ??= new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 p; void main(){ float d = length(p); float a = smoothstep(1.55,.95,d); gl_FragColor = vec4(1.,.62,.2,a*a*.75); }',
  });
  haloGeo ??= new THREE.PlaneGeometry(3.2, 3.2);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.z = -0.6; // neighbours sit in front of the glow
  return halo;
}

/** A planet whose body has radius 1. Geometry, materials and textures are shared: never dispose them. */
export function makePlanet(level) {
  const group = new THREE.Group();
  const body = new THREE.Mesh((build(level), ball), cache[level].mat);
  body.castShadow = level !== 9;
  body.receiveShadow = level !== 9;
  group.add(body);
  if (level === 7) group.add(saturnRing());
  if (level === 9) group.add(sunHalo());
  return group;
}

const colors = PLANETS.map((p) => new THREE.Color(p.color));
export const planetColor = (level) => colors[level];

/** Paint everything up front. With a renderer, textures are sent to the GPU as well. */
export function preparePlanets(renderer) {
  PLANETS.forEach((_, i) => build(i));
  saturnRing();
  if (renderer) cache.forEach(({ mat, ring }) => { renderer.initTexture(mat.map); if (ring) renderer.initTexture(ring.map); });
}
