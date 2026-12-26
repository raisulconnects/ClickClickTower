import * as THREE from 'three';

const MAX = 220;
const ringMaterial = (color) => new THREE.MeshBasicMaterial({
  color, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.falling = [];
    this.rings = [];
    this.sparks = [];
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
    this.m = new THREE.Matrix4();
    // Never shown or removed: keeps the ring shader compiled between rings.
    const spare = new THREE.Mesh(new THREE.PlaneGeometry(), ringMaterial('#fff'));
    spare.visible = false;
    scene.add(spare);
  }

  /** The sliced-off piece topples away from the tower. */
  drop(mesh, axis, dir) {
    const v = new THREE.Vector3(0, 0.6, 0);
    v[axis] = dir * 1.7;
    const spin = new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8);
    if (axis === 'x') spin.z -= dir * 2.6; else spin.x += dir * 2.6;
    this.falling.push({ mesh, v, spin, life: 2.4 });
    this.scene.add(mesh);
  }

  ring(b, y, color, strength = 1) {
    const w = b.w / 2 + 0.03, d = b.d / 2 + 0.03, t = 0.09;
    const shape = new THREE.Shape().moveTo(-w - t, -d - t).lineTo(w + t, -d - t).lineTo(w + t, d + t).lineTo(-w - t, d + t);
    shape.holes.push(new THREE.Path().moveTo(-w, -d).lineTo(-w, d).lineTo(w, d).lineTo(w, -d));
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), ringMaterial(color.clone().lerp(new THREE.Color('#fff'), 0.65)));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(b.x, y, b.z);
    this.scene.add(mesh);
    this.rings.push({ mesh, age: 0, strength });
  }

  burst(b, y, color, count, power = 1) {
    for (let i = 0; i < count && this.sparks.length < MAX; i++) {
      const onX = Math.random() < 0.5, s = Math.random() < 0.5 ? -1 : 1, r = Math.random() - 0.5;
      const ox = onX ? (s * b.w) / 2 : r * b.w, oz = onX ? r * b.d : (s * b.d) / 2;
      const out = (0.8 + Math.random() * 1.8) * power;
      this.sparks.push({
        p: new THREE.Vector3(b.x + ox, y, b.z + oz),
        v: new THREE.Vector3(onX ? s * out : r * 1.5, 1.2 + Math.random() * 2.4 * power, onX ? r * 1.5 : s * out),
        size: 0.035 + Math.random() * 0.055, life: 1, rate: 1 / (0.6 + Math.random() * 0.6),
        color: color.clone().offsetHSL((Math.random() - 0.5) * 0.12, 0.1, 0.12 + Math.random() * 0.15),
      });
    }
  }

  update(dt) {
    this.falling = this.falling.filter((f) => {
      f.life -= dt;
      f.v.y -= 15 * dt;
      f.mesh.position.addScaledVector(f.v, dt);
      f.mesh.rotation.x += f.spin.x * dt;
      f.mesh.rotation.y += f.spin.y * dt;
      f.mesh.rotation.z += f.spin.z * dt;
      if (f.life < 0.5) f.mesh.scale.setScalar(Math.max(0.001, f.life / 0.5));
      if (f.life > 0) return true;
      this.remove(f.mesh);
      return false;
    });
    this.rings = this.rings.filter((r) => {
      r.age += dt / 0.65;
      const e = 1 - (1 - Math.min(1, r.age)) ** 3;
      r.mesh.scale.setScalar(1 + e * 0.35 * r.strength);
      r.mesh.material.opacity = Math.max(0, 1 - r.age) ** 1.5;
      if (r.age < 1) return true;
      this.remove(r.mesh);
      return false;
    });
    this.sparks = this.sparks.filter((s) => (s.life -= dt * s.rate) > 0);
    this.sparks.forEach((s, i) => {
      s.v.y -= 5 * dt;
      s.p.addScaledVector(s.v, dt);
      const k = s.size * Math.min(1, s.life * 2);
      this.m.makeScale(k, k, k).setPosition(s.p);
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, s.color);
    });
    this.mesh.count = this.sparks.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }

  remove(mesh) {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }

  clear() {
    this.falling.forEach((f) => this.remove(f.mesh));
    this.rings.forEach((r) => this.remove(r.mesh));
    this.falling = [];
    this.rings = [];
    this.sparks = [];
  }
}
