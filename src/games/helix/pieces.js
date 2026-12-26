import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { oklch } from '../tower/blocks.js';
import { SLOTS, STEP, floorTop, mod, runs } from './core.js';

export const POLE_R = 0.72;
export const RING_IN = 0.66;
export const RING_OUT = 2.3;
export const BALL_AT = 1.55; // the ball's distance from the pole
const THICK = 0.44;
const BEVEL = 0.07;

export const floorColor = (depth, target) => target.copy(oklch(0.79, 0.125, 25 + depth * 6.5));
export const ballColor = (depth, target) => target.copy(oklch(0.7, 0.2, 25 + depth * 6.5 + 165));

// Mid-toned, so the white score, the ball and the pale spikes all read clearly against it.
const poleColor = (depth, target) => target.copy(oklch(0.58, 0.115, 300 + 38 * Math.sin(depth * 0.06)));

// Shader compiling dominates the first open, so floors, spikes, pole, ball and shards
// share one glossy vertex-coloured material type (plain parts are painted white).
const glossy = (params) => new THREE.MeshPhysicalMaterial({ vertexColors: true, ...params });

/** A rounded ring segment covering `n` slots from angle 0, with its top at y = 0. */
function arc(n) {
  const a = n * STEP;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, RING_OUT, 0, a, false);
  shape.absarc(0, 0, RING_IN, a, 0, true);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: THICK - BEVEL * 2, bevelSize: BEVEL, bevelThickness: BEVEL, bevelOffset: -BEVEL, bevelSegments: 4, curveSegments: 6 * n });
  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  geo.translate(0, -geo.boundingBox.max.y, 0);
  return geo;
}
function paintGeometry(geo, color) {
  const c = new THREE.Color(color);
  const data = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < data.length; i += 3) c.toArray(data, i);
  geo.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geo;
}
/** Danger reads by shape and brightness, not hue: pale spikes on a near-black base. */
function spikedArc(n) {
  const parts = [paintGeometry(arc(n), '#2a1a45')];
  for (let i = 0; i < n; i++) for (const [f, r] of [[0.27, 1.12], [0.73, 1.12], [0.2, 1.62], [0.5, 1.56], [0.8, 1.62], [0.18, 2.05], [0.4, 2.05], [0.62, 2.05], [0.84, 2.05]]) {
    const a = (i + f) * STEP;
    const cone = new THREE.ConeGeometry(0.105, 0.32, 14).toNonIndexed();
    cone.translate(Math.cos(a) * r, 0.14, Math.sin(a) * r);
    parts.push(paintGeometry(cone, '#fff4ec'));
  }
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}
function splatGeometry() {
  const shape = new THREE.Shape();
  const pts = Array.from({ length: 18 }, (_, i) => {
    const r = i % 2 ? 0.2 : 0.3 + ((i * 7) % 5) * 0.028, t = (i / 18) * Math.PI * 2;
    return new THREE.Vector2(Math.cos(t) * r, Math.sin(t) * r);
  });
  shape.setFromPoints(new THREE.SplineCurve([...pts, pts[0]]).getPoints(90));
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

const VIEWS = 9;
const SPLATS = 5;
const MAX_SHARDS = 150;

/** All tower visuals. Everything is allocated once and recycled. */
export class TowerView {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.arcs = Array.from({ length: SLOTS }, (_, i) => (i ? paintGeometry(arc(i), '#fff') : null));
    this.spikes = [null, spikedArc(1), spikedArc(2)];
    this.dangerMat = glossy({ roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    const splat = splatGeometry();

    this.views = Array.from({ length: VIEWS }, () => {
      const group = new THREE.Group();
      const mat = glossy({ roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.35, emissiveIntensity: 0.07 });
      const segments = Array.from({ length: SLOTS }, () => {
        const m = new THREE.Mesh(this.arcs[1], mat);
        m.castShadow = m.receiveShadow = true;
        group.add(m);
        return m;
      });
      const splats = Array.from({ length: SPLATS }, () => {
        const m = new THREE.Mesh(splat, new THREE.MeshStandardMaterial({ roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        m.receiveShadow = true;
        group.add(m);
        return m;
      });
      this.group.add(group);
      return { group, mat, segments, splats, index: -1, used: 0, dip: 0 };
    });

    // A softly fluted column, so turning it is visible even between floors.
    const lobes = new THREE.Shape();
    for (let i = 0; i <= 144; i++) {
      const t = (i / 144) * Math.PI * 2, r = POLE_R - 0.035 + 0.035 * Math.cos(t * 12);
      lobes[i ? 'lineTo' : 'moveTo'](Math.cos(t) * r, Math.sin(t) * r);
    }
    const poleGeo = new THREE.ExtrudeGeometry(lobes, { depth: 60, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 30, 0);
    this.pole = new THREE.Mesh(paintGeometry(poleGeo, '#fff'), glossy({ roughness: 0.5, clearcoat: 0.2 }));
    poleColor(0, this.pole.material.color);
    this.pole.castShadow = this.pole.receiveShadow = true;
    this.group.add(this.pole);

    // A round shockwave for smashes. Two are plenty: they last under half a second.
    const waveGeo = new THREE.RingGeometry(RING_OUT + 0.02, RING_OUT + 0.13, 80).rotateX(-Math.PI / 2);
    this.waves = [0, 1].map(() => {
      const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
      m.userData.age = 1;
      m.visible = false;
      scene.add(m);
      return m;
    });

    const shard = (geo, mat) => {
      const m = new THREE.InstancedMesh(geo, mat, MAX_SHARDS);
      m.setColorAt(0, new THREE.Color());
      m.count = 0;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    };
    this.shardMesh = {
      safe: shard(this.arcs[1], glossy({ roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.35, emissive: '#fff', emissiveIntensity: 0.04 })),
      danger: shard(this.spikes[1], this.dangerMat),
    };
    this.shards = [];
    this.dummy = new THREE.Object3D();
    this.white = new THREE.Color('#fff');
    this.tint = new THREE.Color();
  }

  reset() {
    this.views.forEach((v) => { v.index = -1; v.group.visible = false; });
    this.waves.forEach((w) => { w.userData.age = 1; w.visible = false; });
    this.shards = [];
  }

  /** Put every geometry and a few shards on show for one frame. Call reset() afterwards. */
  warmUp() {
    const all = [...this.arcs, ...this.spikes].filter(Boolean);
    this.views.slice(0, 2).forEach((v, n) => {
      v.group.visible = true;
      v.segments.forEach((m, i) => {
        const geo = all[n * SLOTS + i];
        m.visible = !!geo;
        if (geo) { m.geometry = geo; m.material = this.spikes.includes(geo) ? this.dangerMat : v.mat; }
      });
    });
    this.views.forEach((v) => v.splats.forEach((s) => { s.visible = true; s.userData = { age: 0, size: 1 }; }));
    const shard = { color: this.white, turn: 0, y: 0, mid: 0, dist: 0, out: 0, v: 0, tilt: 0, spin: 0, life: 0.5 };
    this.shards.push({ ...shard, type: 'safe' }, { ...shard, type: 'danger' });
    this.wave(0, this.white);
    this.update(0.001, 0, 0, 0);
  }

  /** Make sure floors [next, next + VIEWS) are on show. */
  sync(sim) {
    for (let i = sim.next; i < sim.next + VIEWS; i++) {
      const v = this.views[i % VIEWS];
      if (v.index !== i) this.build(v, sim.floor(i), i);
    }
  }

  view(index) {
    const v = this.views[index % VIEWS];
    return v.index === index ? v : null;
  }

  build(v, floor, index) {
    v.index = index;
    v.used = v.dip = 0;
    v.group.visible = true;
    v.group.scale.setScalar(1);
    v.group.position.y = floorTop(index);
    floorColor(index, v.mat.color);
    v.mat.emissive.copy(v.mat.color);
    v.splats.forEach((s) => { s.visible = false; });
    const solid = runs(floor.slots).filter((r) => r.type !== 'gap');
    v.segments.forEach((m, k) => {
      const r = solid[k];
      m.visible = !!r;
      if (!r) return;
      m.geometry = (r.type === 'danger' ? this.spikes : this.arcs)[r.length];
      m.material = r.type === 'danger' ? this.dangerMat : v.mat;
      m.rotation.y = -(floor.offset + r.start * STEP);
    });
  }

  splat(floor, index, angle, color) {
    const v = this.view(index);
    if (!v) return;
    v.dip = 1;
    // Keep the paint on the platform when the ball lands right at an edge.
    const p = mod(angle - floor.offset) / STEP;
    const run = runs(floor.slots).find((r) => mod(Math.floor(p) - r.start, SLOTS) < r.length);
    const edge = 0.23 / STEP;
    const along = THREE.MathUtils.clamp(mod(p - run.start, SLOTS), edge, run.length - edge);
    const a = floor.offset + (run.start + along) * STEP;
    const m = v.splats[v.used++ % SPLATS];
    m.visible = true;
    m.material.color.copy(color);
    m.position.set(Math.cos(a) * BALL_AT, 0.006 + (v.used % SPLATS) * 0.002, Math.sin(a) * BALL_AT);
    m.rotation.y = Math.random() * 6.3;
    m.userData.age = 0;
    m.userData.size = 0.85 + Math.random() * 0.35;
  }

  wave(y, color) {
    const w = this.waves.reduce((a, b) => (a.userData.age > b.userData.age ? a : b));
    w.userData.age = 0;
    w.visible = true;
    w.position.y = y;
    w.material.color.copy(color).lerp(this.white, 0.65);
  }

  /** Break a floor into slot-sized pieces that fly outward. */
  shatter(floor, index, rotation, power) {
    const v = this.view(index);
    if (v) { v.group.visible = false; v.index = -1; }
    const color = floorColor(index, new THREE.Color());
    floor.slots.forEach((type, i) => {
      if (type === 'gap' || this.shards.length >= MAX_SHARDS) return;
      const start = floor.offset + i * STEP - rotation;
      const mid = start + STEP / 2;
      const out = (2.6 + Math.random() * 2.2) * power;
      this.shards.push({
        type, color, turn: -start, y: floorTop(index), mid, dist: 0, out, v: (1 + Math.random() * 2.4) * power,
        tilt: 0, spin: (2 + Math.random() * 4) * (Math.random() < 0.5 ? -1 : 1), life: 0.95,
      });
    });
  }

  /** `clearBelow`: shrink away floors deeper than this, leaving room for the end-screen text. */
  update(dt, rotation, focusY, depth, clearBelow = Infinity) {
    this.group.rotation.y = rotation;
    this.pole.position.y = focusY;
    poleColor(depth, this.tint);
    this.pole.material.color.lerp(this.tint, 1 - Math.exp(-dt * 3));
    for (const v of this.views) {
      v.dip *= Math.exp(-dt * 11);
      if (v.index > clearBelow) v.group.scale.multiplyScalar(Math.max(0.01, 1 - dt * 9));
      if (v.index >= 0) v.group.position.y = floorTop(v.index) - v.dip * 0.07;
      for (const s of v.splats) {
        if (!s.visible) continue;
        s.userData.age += dt;
        s.scale.setScalar(s.userData.size * (1 - 0.65 * Math.exp(-s.userData.age * 22)));
      }
    }
    for (const w of this.waves) {
      const age = (w.userData.age += dt / 0.45);
      w.visible = age < 1;
      const k = 1 + 0.75 * (1 - (1 - Math.min(1, age)) ** 3);
      w.scale.set(k, 1, k);
      w.material.opacity = Math.max(0, 1 - age) ** 1.4;
    }
    const counts = { safe: 0, danger: 0 };
    this.shards = this.shards.filter((s) => (s.life -= dt) > 0);
    const d = this.dummy;
    const centre = (RING_IN + RING_OUT) / 2;
    for (const s of this.shards) {
      s.v -= 17 * dt;
      s.y += s.v * dt;
      s.dist += s.out * dt;
      s.tilt += s.spin * dt;
      const size = Math.min(1, s.life * 2.4);
      // Spin about the piece's own middle instead of the pole.
      const cx = Math.cos(s.mid), cz = Math.sin(s.mid);
      d.scale.setScalar(size);
      d.quaternion.setFromAxisAngle(TowerView.axis.set(-cz, 0, cx), s.tilt).multiply(TowerView.q.setFromAxisAngle(TowerView.up, s.turn));
      TowerView.p.set(Math.cos(STEP / 2) * centre, -THICK / 2, Math.sin(STEP / 2) * centre).multiplyScalar(size).applyQuaternion(d.quaternion);
      d.position.set(cx * (centre + s.dist), s.y - THICK / 2, cz * (centre + s.dist)).sub(TowerView.p);
      d.updateMatrix();
      const mesh = this.shardMesh[s.type];
      mesh.setMatrixAt(counts[s.type], d.matrix);
      mesh.setColorAt(counts[s.type]++, s.type === 'danger' ? this.white : s.color);
    }
    for (const type of ['safe', 'danger']) {
      const m = this.shardMesh[type];
      m.count = counts[type];
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }
}
TowerView.axis = new THREE.Vector3();
TowerView.p = new THREE.Vector3();
TowerView.up = new THREE.Vector3(0, 1, 0);
TowerView.q = new THREE.Quaternion();

const TRAIL = 16;
/** The ball with its squash, trail and landing marker. */
export class BallView {
  constructor(scene, radius) {
    this.radius = radius;
    this.color = new THREE.Color();
    this.hot = new THREE.Color('#fff1c9');
    const geo = paintGeometry(new THREE.SphereGeometry(radius, 36, 26), '#fff');
    this.mesh = new THREE.Mesh(geo, glossy({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }));
    this.mesh.castShadow = true;
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(radius, 16, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false }), TRAIL);
    this.trail.frustumCulled = false;
    this.marker = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.05, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#2a1a45', transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    scene.add(this.mesh, this.trail, this.marker);
    this.points = Array.from({ length: TRAIL }, () => new THREE.Vector3());
    this.m = new THREE.Matrix4();
    this.reset(0);
  }

  reset(y) {
    this.points.forEach((p) => p.set(0, y, BALL_AT));
    this.lastY = y;
    this.squash = 0;
    this.heat = 0;
    this.clock = 0;
    this.mesh.visible = true;
    ballColor(0, this.color);
  }

  update(dt, sim, blazing, markerY) {
    ballColor(sim.next, TowerColor);
    this.color.lerp(TowerColor, 1 - Math.exp(-dt * 5));
    this.heat += ((blazing ? 1 : 0) - this.heat) * (1 - Math.exp(-dt * 14));
    const mat = this.mesh.material;
    mat.color.copy(this.color).lerp(this.hot, this.heat * 0.12);
    mat.emissive.copy(mat.color);
    mat.emissiveIntensity = 0.12 + this.heat * 0.4;

    this.squash *= Math.exp(-dt * 13);
    const stretch = sim.dead ? -0.45 : Math.min(0.3, Math.abs(sim.v) * 0.013) - this.squash * 0.42;
    const sy = 1 + stretch, sx = 1 / Math.sqrt(sy);
    this.mesh.scale.set(sx, sy, sx);
    // Keep the underside where the physics put it.
    this.mesh.position.set(0, sim.y - this.radius + this.radius * sy, BALL_AT);

    // Sample at a fixed rate, filling in between frames, so slow frames leave no holes.
    const from = this.lastY ?? sim.y, to = this.mesh.position.y;
    this.clock += dt;
    while (this.clock > 1 / 110) {
      this.clock -= 1 / 110;
      const p = this.points.pop();
      p.set(0, to + (from - to) * Math.min(1, this.clock / dt), BALL_AT);
      this.points.unshift(p);
    }
    this.lastY = to;
    this.points.forEach((p, i) => {
      const k = sim.v < 0 || blazing ? (1 - (i + 1) / (TRAIL + 1)) * (0.72 + this.heat * 0.35) : 0.0001;
      this.trail.setMatrixAt(i, this.m.makeScale(k, k, k).setPosition(p));
    });
    this.trail.instanceMatrix.needsUpdate = true;
    this.trail.material.color.copy(mat.color).lerp(this.hot, 0.3);
    this.trail.material.opacity = 0.24 + this.heat * 0.2;

    this.marker.visible = markerY !== null && !sim.dead;
    if (markerY !== null) {
      const h = Math.max(0, sim.y - this.radius - markerY);
      this.marker.position.set(0, markerY + 0.02, BALL_AT);
      this.marker.scale.setScalar(Math.max(0.45, 1.05 - h * 0.12));
      this.marker.material.opacity = Math.max(0.08, 0.3 - h * 0.05);
    }
  }
}
const TowerColor = new THREE.Color();
