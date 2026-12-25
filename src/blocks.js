import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BLOCK_H } from './core.js';

/** Perceptually even colour, so every hue in the tower feels equally bright. */
export function oklch(L, C, hue) {
  const a = C * Math.cos((hue * Math.PI) / 180);
  const b = C * Math.sin((hue * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const c = (v) => Math.min(1, Math.max(0, v));
  return new THREE.Color().setRGB(
    c(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    c(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    c(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
    THREE.LinearSRGBColorSpace,
  );
}
/** coral -> pink -> violet -> blue -> teal -> green -> gold -> coral */
export const blockColor = (level) => oklch(0.72, 0.155, 32 - level * 5.5);

const SIZE = 512;
function canvasTexture(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// All patterns tile seamlessly, because they are mapped in world space.
const PATTERNS = {
  candy: () => canvasTexture((g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = '#d9cfe0';
    const step = SIZE / 4;
    for (let i = -5; i < 9; i++) {
      g.beginPath();
      g.moveTo(i * step, 0);
      g.lineTo(i * step + step / 2, 0);
      g.lineTo(i * step + step / 2 + SIZE, SIZE);
      g.lineTo(i * step + SIZE, SIZE);
      g.fill();
    }
  }),
  terrazzo: () => canvasTexture((g) => {
    const rnd = seeded(11);
    g.fillStyle = '#f1edf2';
    g.fillRect(0, 0, SIZE, SIZE);
    const tones = ['#ffffff', '#ffffff', '#b9abc4', '#d9c3cb', '#ffe9c9'];
    for (let i = 0; i < 95; i++) {
      const x = rnd() * SIZE, y = rnd() * SIZE, r = 7 + rnd() * 19, rot = rnd() * 6.3;
      const n = 4 + Math.floor(rnd() * 3);
      const pts = Array.from({ length: n }, (_, k) => {
        const a = rot + (k / n) * 6.283, q = r * (0.65 + rnd() * 0.5);
        return [Math.cos(a) * q, Math.sin(a) * q];
      });
      g.fillStyle = tones[Math.floor(rnd() * tones.length)];
      for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) {
        g.beginPath();
        pts.forEach(([px, py]) => g.lineTo(x + ox + px, y + oy + py));
        g.fill();
      }
    }
  }),
  marble: () => canvasTexture((g) => {
    const img = g.createImageData(SIZE, SIZE);
    const T = Math.PI * 2;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE;
      const w1 = Math.sin(T * (2 * u + v) + 1) * 0.16 + Math.sin(T * (3 * v - u) + 2.4) * 0.1;
      const w2 = Math.sin(T * (5 * u + 4 * v) + 0.7) * 0.035 + Math.sin(T * (9 * v - 7 * u)) * 0.016;
      const vein = 1 - Math.abs(Math.sin(Math.PI * (u + 2 * v + w1 + w2)));
      const fine = 1 - Math.abs(Math.sin(Math.PI * (3 * u - 2 * v + w1 * 2.2 - w2 * 3)));
      const s = 1 - 0.42 * vein ** 9 - 0.2 * fine ** 14 - 0.05 * (0.5 + 0.5 * Math.sin(T * (u + v) + w1 * 9));
      const i = (y * SIZE + x) * 4;
      img.data[i] = 255 * s;
      img.data[i + 1] = 250 * s;
      img.data[i + 2] = Math.min(255, 258 * s + 6);
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }),
};
const textureCache = {};
const pattern = (id) => (PATTERNS[id] ? (textureCache[id] ??= PATTERNS[id]()) : null);

export const STYLES = [
  { id: 'satin', name: 'Satin', unlock: 0, params: { roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4 } },
  { id: 'candy', name: 'Candy', unlock: 10, params: { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 } },
  { id: 'terrazzo', name: 'Terrazzo', unlock: 25, params: { roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.25 } },
  { id: 'marble', name: 'Marble', unlock: 40, params: { roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.12 } },
  { id: 'glass', name: 'Glass', unlock: 60, params: { roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.68, envMapIntensity: 1.1 } },
  { id: 'metal', name: 'Metal', unlock: 90, params: { roughness: 0.2, metalness: 0.75, clearcoat: 0.6, clearcoatRoughness: 0.1, envMapIntensity: 1.3 } },
];
export const styleById = (id) => STYLES.find((s) => s.id === id) ?? STYLES[0];

let reflections = null;
export const setReflections = (texture) => { reflections = texture; };

export function makeMaterial(level, styleId) {
  const style = styleById(styleId);
  const color = blockColor(level);
  return new THREE.MeshPhysicalMaterial({
    // Only shiny styles carry their own env map; the rest use the scene's softer one.
    envMap: style.params.envMapIntensity ? reflections : null,
    color, emissive: color, emissiveIntensity: 0.06, map: pattern(style.id), ...style.params,
  });
}

/** Rounded block whose pattern is anchored in world space, so a cut never stretches it. */
export function makeGeometry(b, level) {
  const radius = Math.min(0.07, b.w * 0.3, b.d * 0.3);
  const geo = new RoundedBoxGeometry(b.w, BLOCK_H, b.d, 3, radius);
  const { position: p, uv } = geo.attributes;
  const perSide = p.count / 6;
  const k = 1 / 3;
  for (let i = 0; i < p.count; i++) {
    const side = Math.floor(i / perSide);
    const x = p.getX(i) + b.x, y = p.getY(i) + level * 0.37, z = p.getZ(i) + b.z;
    if (side < 2) uv.setXY(i, z * k, y * k);
    else if (side < 4) uv.setXY(i, x * k + level * 0.21, z * k);
    else uv.setXY(i, x * k, y * k);
  }
  return geo;
}

export function makeBlock(b, level, styleId, material = makeMaterial(level, styleId)) {
  const mesh = new THREE.Mesh(makeGeometry(b, level), material);
  mesh.position.set(b.x, level * BLOCK_H, b.z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
