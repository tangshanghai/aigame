import * as THREE from 'three';
import { getGlowTexture } from './textures.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_OCTA = new THREE.OctahedronGeometry(1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();

function std(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.05, flatShading: true, ...extra });
}

const M = {
  skin: std(0xf0c099, { roughness: 0.85 }),
  hair: std(0x191a2e, { roughness: 0.62 }),
  tunic: std(0x1f6670, { roughness: 0.72 }),
  tunicLight: std(0x2f8b90, { roughness: 0.7 }),
  cream: std(0xeedcc1, { roughness: 0.86 }),
  sash: std(0xdd4a3c, { roughness: 0.66, emissive: 0x4a0f0a, emissiveIntensity: 0.45 }),
  pants: std(0x242a46, { roughness: 0.86 }),
  boots: std(0x2e1e2d, { roughness: 0.72 }),
  gold: std(0xe7b55f, { roughness: 0.32, metalness: 0.6, emissive: 0x4a2b0b, emissiveIntensity: 0.5 }),
  jade: std(0x7df2ea, { roughness: 0.25, metalness: 0.2, emissive: 0x2aa69e, emissiveIntensity: 1.5 }),
  scarfA: std(0xef4d3c, { roughness: 0.72, emissive: 0x5b120c, emissiveIntensity: 0.5 }),
  scarfB: std(0xc3332f, { roughness: 0.74, emissive: 0x3d0c09, emissiveIntensity: 0.4 }),
  scarfTip: std(0xf3b35a, { roughness: 0.55, emissive: 0x5a320b, emissiveIntensity: 0.4 }),
};

function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function spriteMaterial(color, opacity) {
  return new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export class Runner {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.phase = 0;
    this.slideAmt = 0;
    this.airAmt = 0;
    this.dieAmt = 0;
    this.auraAmt = 0;
    this.lastMode = 'menu';
    this.scarfNodes = [];

    this.group = new THREE.Group();
    this.group.name = 'runner';
    scene.add(this.group);

    // 脚底投影
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x05060f, transparent: true, opacity: 0.5, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.64, 28), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.035;
    this.shadow.renderOrder = 3;
    scene.add(this.shadow);

    this._buildBody();
    this._buildAura();
    this._buildScarf();
    this.reset(0, 0.86);
  }

  _buildBody() {
    const rig = new THREE.Group();
    rig.position.y = 0.86;
    this.group.add(rig);
    this.rig = rig;

    // 双腿
    this.legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.165, -0.02, 0);
      rig.add(pivot);
      box(pivot, 0.23, 0.42, 0.25, M.pants, 0, -0.2, 0);
      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      pivot.add(knee);
      box(knee, 0.185, 0.36, 0.2, M.cream, 0, -0.18, 0);
      box(knee, 0.21, 0.15, 0.34, M.boots, 0, -0.39, -0.06);
      box(knee, 0.225, 0.045, 0.3, M.gold, 0, -0.315, -0.07);
      this.legs.push({ pivot, knee, side });
    }

    // 躯干
    const torso = new THREE.Group();
    rig.add(torso);
    this.torso = torso;

    box(torso, 0.56, 0.6, 0.34, M.tunic, 0, 0.33, 0);
    box(torso, 0.57, 0.14, 0.35, M.tunicLight, 0, 0.52, 0.002);
    box(torso, 0.6, 0.11, 0.38, M.sash, 0, 0.045, 0);
    box(torso, 0.615, 0.032, 0.39, M.gold, 0, 0.095, 0);

    // 背部灵玉印记
    const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.028, 6, 18), M.gold);
    emblem.position.set(0, 0.35, 0.185);
    torso.add(emblem);
    const gem = new THREE.Mesh(UNIT_OCTA, M.jade);
    gem.scale.set(0.085, 0.125, 0.06);
    gem.position.set(0, 0.35, 0.19);
    torso.add(gem);
    this.emblemGlow = new THREE.Sprite(spriteMaterial(0x78f4ea, 0.42));
    this.emblemGlow.scale.set(0.68, 0.68, 1);
    this.emblemGlow.position.set(0, 0.35, 0.25);
    torso.add(this.emblemGlow);

    // 肩甲
    box(torso, 0.23, 0.13, 0.33, M.tunicLight, -0.375, 0.575, 0);
    box(torso, 0.23, 0.13, 0.33, M.tunicLight, 0.375, 0.575, 0);
    box(torso, 0.235, 0.04, 0.335, M.gold, -0.375, 0.52, 0);
    box(torso, 0.235, 0.04, 0.335, M.gold, 0.375, 0.52, 0);

    // 后摆
    this.backFlap = new THREE.Group();
    this.backFlap.position.set(0, 0.02, 0.185);
    torso.add(this.backFlap);
    box(this.backFlap, 0.34, 0.36, 0.045, M.tunic, 0, -0.18, 0);
    box(this.backFlap, 0.36, 0.05, 0.052, M.gold, 0, -0.355, 0);
    box(this.backFlap, 0.07, 0.34, 0.052, M.sash, 0, -0.17, 0.003);

    // 腰带飘带
    this.sashTails = [];
    for (const [idx, x] of [[-0.14, -0.1], [1, 0.02]]) {
      const tail = new THREE.Group();
      tail.position.set(x, 0.04, 0.2);
      torso.add(tail);
      box(tail, 0.085, 0.4, 0.032, idx === 0 ? M.sash : M.scarfB, 0, -0.2, 0);
      box(tail, 0.09, 0.045, 0.036, M.gold, 0, -0.41, 0);
      this.sashTails.push(tail);
    }

    // 手臂
    this.arms = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.385, 0.55, 0);
      torso.add(pivot);
      box(pivot, 0.17, 0.34, 0.2, M.tunic, 0, -0.16, 0);
      box(pivot, 0.185, 0.05, 0.215, M.gold, 0, -0.3, 0);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.32, 0);
      pivot.add(elbow);
      box(elbow, 0.145, 0.3, 0.17, M.cream, 0, -0.14, 0);
      box(elbow, 0.155, 0.045, 0.18, M.sash, 0, -0.245, 0);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), M.skin);
      hand.position.set(0, -0.325, 0);
      elbow.add(hand);
      this.arms.push({ pivot, elbow, side });
    }

    // 头部
    const head = new THREE.Group();
    head.position.set(0, 0.72, 0);
    torso.add(head);
    this.head = head;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.16, 8), M.skin);
    neck.position.y = -0.03;
    head.add(neck);
    const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.265, 1), M.skin);
    skull.position.set(0, 0.15, 0);
    skull.scale.set(0.95, 1.04, 0.95);
    head.add(skull);
    const hair = new THREE.Mesh(new THREE.IcosahedronGeometry(0.285, 1), M.hair);
    hair.position.set(0, 0.19, 0.035);
    hair.scale.set(1.0, 0.94, 1.0);
    head.add(hair);
    // 发髻
    const bun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.135, 1), M.hair);
    bun.position.set(0, 0.42, 0.05);
    head.add(bun);
    const bunRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 6, 16), M.gold);
    bunRing.rotation.x = Math.PI / 2;
    bunRing.position.set(0, 0.37, 0.05);
    head.add(bunRing);
    // 马尾
    this.hairTail = new THREE.Group();
    this.hairTail.position.set(0, 0.37, 0.14);
    head.add(this.hairTail);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.55, 6), M.hair);
    tail.rotation.x = Math.PI;
    tail.position.set(0, -0.26, 0);
    this.hairTail.add(tail);
    // 抹额
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.036, 6, 18), M.sash);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.21, 0.0);
    head.add(band);
    const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), M.sash);
    knot.position.set(0, 0.21, 0.29);
    head.add(knot);
    this.bandTails = [];
    for (const [i, off] of [[-1, -0.04], [1, 0.045]]) {
      const t = new THREE.Group();
      t.position.set(off, 0.2, 0.3);
      t.rotation.z = i * 0.2;
      head.add(t);
      box(t, 0.052, 0.32, 0.028, i < 0 ? M.sash : M.scarfA, 0, -0.16, 0);
      this.bandTails.push(t);
    }
  }

  _buildAura() {
    // 护盾
    const shield = new THREE.Group();
    shield.position.y = 0.95;
    const inner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.02, 2),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.075, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.05, 1),
      new THREE.MeshBasicMaterial({ color: 0xffe0a2, wireframe: true, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.032, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.52, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    ring.rotation.x = Math.PI / 2.2;
    shield.add(inner, wire, ring);
    shield.visible = false;
    this.group.add(shield);
    this.shield = shield;
    this.shieldWire = wire;
    this.shieldRing = ring;

    // 聚灵环
    const magnetRing = new THREE.Group();
    const m1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.024, 6, 44),
      new THREE.MeshBasicMaterial({ color: 0x70f2e6, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    m1.rotation.x = Math.PI / 2.4;
    const m2 = m1.clone();
    m2.material = m1.material.clone();
    m2.scale.setScalar(0.8);
    m2.rotation.set(Math.PI / 1.9, 0.4, 0.5);
    magnetRing.add(m1, m2);
    magnetRing.position.y = 0.95;
    magnetRing.visible = false;
    this.group.add(magnetRing);
    this.magnetRing = magnetRing;

    // 光晕
    this.aura = new THREE.Sprite(spriteMaterial(0xffd27a, 0));
    this.aura.scale.set(3.4, 3.4, 1);
    this.aura.position.set(0, 1.0, 0.32);
    this.group.add(this.aura);
    this.auraTarget = 0;
    this.auraColor = new THREE.Color(0xffd27a);
  }

  _buildScarf() {
    this.scarfGroup = new THREE.Group();
    this.scene.add(this.scarfGroup);
    const count = 9;
    this.segLen = 0.118;
    for (let i = 0; i < count; i++) {
      this.scarfNodes.push({ pos: new THREE.Vector3(0, 1.42, 0.1 + i * this.segLen), desired: new THREE.Vector3() });
    }
    this.scarfSegs = [];
    for (let i = 0; i < count - 1; i++) {
      const mat = i >= count - 2 ? M.scarfTip : i % 2 === 0 ? M.scarfA : M.scarfB;
      const mesh = new THREE.Mesh(UNIT_BOX, mat);
      const t = i / (count - 1);
      const width = lerp(0.2, 0.07, t);
      mesh.userData.width = width;
      mesh.userData.thickness = lerp(0.042, 0.028, t);
      this.scarfGroup.add(mesh);
      this.scarfSegs.push(mesh);
    }
  }

  reset(x = 0, y = 0) {
    this.time = 0;
    this.phase = 0;
    this.slideAmt = 0;
    this.airAmt = 0;
    this.dieAmt = 0;
    this.auraAmt = 0;
    this.lastMode = 'menu';
    this.group.visible = true;
    this.group.position.set(x, y, 0);
    this.shadow.position.set(x, 0.035, 0.06);
    this.shadow.scale.set(1, 1, 1);
    this.shadow.material.opacity = 0.5;
    this.rig.visible = true;
    this.rig.position.set(0, 0.86, 0);
    this.rig.rotation.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.shield.visible = false;
    this.magnetRing.visible = false;
    this.aura.material.opacity = 0;
    this.auraTarget = 0;
    this.scarfNodes.forEach((n, i) => {
      n.pos.set(x, y + 1.42, 0.12 + i * this.segLen);
    });
    this._updateScarfMeshes();
  }

  setMode(mode) {
    if (mode === 'run' && this.lastMode !== 'run' && this.lastMode !== 'menu') {
      this.dieAmt = 0;
      this.rig.rotation.set(0, 0, 0);
    }
    this.lastMode = mode;
  }

  _updateScarfMeshes() {
    const nodes = this.scarfNodes;
    for (let i = 0; i < this.scarfSegs.length; i++) {
      const a = nodes[i].pos;
      const b = nodes[i + 1].pos;
      const mesh = this.scarfSegs[i];
      _v1.subVectors(b, a);
      const len = Math.max(0.02, _v1.length());
      _v1.divideScalar(len);
      _q.setFromUnitVectors(Z_AXIS, _v1);
      mesh.quaternion.copy(_q);
      mesh.position.copy(a).addScaledVector(_v1, len * 0.5);
      mesh.scale.set(mesh.userData.width, mesh.userData.thickness, len + 0.045);
    }
  }

  _updateScarf(dt, s) {
    const nodes = this.scarfNodes;
    const sliding = clamp(this.slideAmt, 0, 1);
    const anchor = _v3.set(
      s.x,
      s.y + lerp(1.43, 0.6, sliding),
      (s.z || 0) + 0.12 + sliding * 0.5 + (s.mode === 'dying' || s.mode === 'dead' ? 0.25 : 0),
    );
    nodes[0].pos.copy(anchor);

    const stiffness = 21;
    for (let i = 1; i < nodes.length; i++) {
      const t = i / (nodes.length - 1);
      // 风从左侧吹来：围巾向右后方飘扬，在背后视角下也能看清 S 形摆动
      const wave = Math.sin(this.time * 8.4 - i * 0.95) * (0.2 + 0.4 * t);
      const waveY = Math.sin(this.time * 5.8 - i * 0.68) * (0.06 + 0.12 * t);
      const dragX = clamp(-s.vx * 0.075, -0.6, 0.6) * t;
      const dirY = -0.1 + waveY + (s.vy ? clamp(-s.vy * 0.02, -0.28, 0.24) * t : 0);
      _v1.set(0.62 + wave + dragX, dirY, 1).normalize();
      const prev = nodes[i - 1].pos;
      nodes[i].desired.copy(prev).addScaledVector(_v1, this.segLen);
      const k = 1 - Math.exp(-(stiffness - i * 0.35) * dt);
      nodes[i].pos.lerp(nodes[i].desired, k);
    }
    this._updateScarfMeshes();
  }

  // 每帧调用：更新姿态与特效（位置由 Game 设置）
  update(dt, s) {
    this.time += dt;
    const mode = s.mode;
    const active = mode === 'menu' || mode === 'run';
    const slideTarget = mode === 'run' && s.sliding ? 1 : 0;
    const airTarget = mode === 'run' && !s.grounded && !s.sliding ? 1 : 0;
    const dieTarget = mode === 'dying' || mode === 'dead' ? 1 : 0;
    const kFast = 1 - Math.exp(-20 * dt);
    const kSlow = 1 - Math.exp(-11 * dt);
    this.slideAmt += (slideTarget - this.slideAmt) * (1 - Math.exp(-24 * dt));
    this.airAmt += (airTarget - this.airAmt) * kSlow;
    this.dieAmt += (dieTarget - this.dieAmt) * (1 - Math.exp(-(mode === 'dying' ? 9 : 16) * dt));

    // 位置与影子
    this.group.position.set(s.x, s.y, s.z || 0);
    const jumpH = Math.max(0, s.y);
    const shScale = clamp(1 - jumpH * 0.16, 0.5, 1);
    this.shadow.position.x = s.x;
    this.shadow.scale.setScalar(shScale * (1 + this.slideAmt * 0.12));
    this.shadow.material.opacity = 0.5 * clamp(1 - jumpH * 0.16, 0.35, 1);

    if (!active && mode !== 'dying' && mode !== 'dead') return;

    const speed = s.speed || 0;
    const sliding = this.slideAmt;
    const air = this.airAmt;
    const die = clamp(this.dieAmt, 0, 1);

    // 跑步相位
    const phaseSpeed = mode === 'menu' ? 9.5 : 6.2 + speed * 0.3;
    this.phase += dt * phaseSpeed * clamp(1 - air * 0.65 - sliding, 0.12, 1);
    const p = this.phase;
    const sp = Math.sin(p);
    const cp = Math.cos(p);

    // 运行姿态
    let legLx = sp * 0.92;
    let legRx = -sp * 0.92;
    let kneeLx = -(0.2 + 0.85 * (0.5 - 0.5 * sp));
    let kneeRx = -(0.2 + 0.85 * (0.5 + 0.5 * sp));
    let armLx = -sp * 0.95 - 0.12;
    let armRx = sp * 0.95 - 0.12;
    let armLz = -0.16 - 0.05 * Math.abs(sp);
    let armRz = 0.16 + 0.05 * Math.abs(sp);
    let elbL = 1.12 - sp * 0.18;
    let elbR = 1.12 + sp * 0.18;
    let rigY = 0.86 + Math.abs(cp) * 0.055;
    let rigX = -0.14 + sp * 0.025;
    let rigZ = clamp(-(s.vx || 0) * 0.013, -0.24, 0.24);
    let torsoY = sp * 0.11;
    let torsoX = -0.03;
    let headX = 0.06;
    let headY = -sp * 0.06;

    // 空中姿态
    if (air > 0.001) {
      const a = air;
      legLx = lerp(legLx, 0.9, a);
      legRx = lerp(legRx, -0.42, a);
      kneeLx = lerp(kneeLx, -1.18, a);
      kneeRx = lerp(kneeRx, -0.45, a);
      armLx = lerp(armLx, -0.55, a);
      armRx = lerp(armRx, -0.55, a);
      armLz = lerp(armLz, -0.68, a);
      armRz = lerp(armRz, 0.68, a);
      elbL = lerp(elbL, 0.78, a);
      elbR = lerp(elbR, 0.78, a);
      rigY = lerp(rigY, 0.9, a);
      rigX = lerp(rigX, s.vy > 1 ? -0.26 : 0.04, a);
      torsoY = lerp(torsoY, 0, a);
      torsoX = lerp(torsoX, 0.02, a);
    }

    // 翻滚姿态
    if (sliding > 0.001) {
      const sl = sliding;
      legLx = lerp(legLx, -0.06, sl);
      legRx = lerp(legRx, -0.22, sl);
      kneeLx = lerp(kneeLx, -0.16, sl);
      kneeRx = lerp(kneeRx, -0.62, sl);
      armLx = lerp(armLx, -0.62, sl);
      armRx = lerp(armRx, -0.62, sl);
      armLz = lerp(armLz, -0.68, sl);
      armRz = lerp(armRz, 0.68, sl);
      elbL = lerp(elbL, 0.95, sl);
      elbR = lerp(elbR, 0.95, sl);
      rigY = lerp(rigY, 0.4, sl);
      rigX = lerp(rigX, 1.17, sl);
      rigZ = lerp(rigZ, clamp(-(s.vx || 0) * 0.006, -0.12, 0.12), sl);
      torsoY = lerp(torsoY, 0, sl);
      torsoX = lerp(torsoX, 0.1, sl);
      headX = lerp(headX, 0.48, sl);
      headY = lerp(headY, 0, sl);
    }

    // 摔倒姿态
    if (die > 0.001) {
      const d = 1 - Math.pow(1 - die, 2);
      rigY = lerp(rigY, 0.48, d);
      rigX = lerp(rigX, 1.42, d);
      rigZ = lerp(rigZ, -0.55, d);
      legLx = lerp(legLx, 0.55, d);
      legRx = lerp(legRx, 0.1, d);
      kneeLx = lerp(kneeLx, -0.75, d);
      kneeRx = lerp(kneeRx, -0.35, d);
      armLx = lerp(armLx, -0.9, d);
      armRx = lerp(armRx, 0.35, d);
      armLz = lerp(armLz, -0.95, d);
      armRz = lerp(armRz, 0.85, d);
      elbL = lerp(elbL, 0.5, d);
      elbR = lerp(elbR, 0.7, d);
      torsoY = lerp(torsoY, 0.08, d);
      headX = lerp(headX, -0.25, d);
    }

    this.rig.position.y = rigY;
    this.rig.rotation.set(rigX, 0, rigZ);
    this.torso.rotation.set(torsoX, torsoY, -sp * 0.025 * (1 - sliding) * (1 - air));
    this.head.rotation.set(headX, headY, 0);

    const [L, R] = this.legs;
    const splay = 0.035 + air * 0.27 + sliding * 0.04;
    L.pivot.rotation.set(legLx, 0, -splay);
    R.pivot.rotation.set(legRx, 0, splay);
    L.knee.rotation.x = kneeLx;
    R.knee.rotation.x = kneeRx;

    const [AL, AR] = this.arms;
    AL.pivot.rotation.set(armLx, 0, armLz);
    AR.pivot.rotation.set(armRx, 0, armRz);
    AL.elbow.rotation.x = elbL;
    AR.elbow.rotation.x = elbR;

    // 头发、飘带、衣摆的随动
    const airLift = air * 0.45 - clamp((s.vy || 0) * 0.025, -0.3, 0.4) * air;
    const flow = 0.3 + clamp(speed * 0.018, 0, 0.55) + sliding * 0.15;
    this.hairTail.rotation.x = -(flow + airLift + Math.sin(p - 0.6) * 0.12 * (1 - sliding) + Math.sin(this.time * 6.3) * 0.06);
    this.bandTails[0].rotation.x = -(flow * 0.95 + airLift + Math.sin(p * 2 + 0.4) * 0.16);
    this.bandTails[1].rotation.x = -(flow * 1.05 + airLift + Math.sin(p * 2 + 1.2) * 0.16);
    this.backFlap.rotation.x = -(0.2 + flow * 0.55 + airLift * 0.8 + Math.sin(p * 2) * 0.08 * (1 - sliding) + sliding * 0.35);
    this.sashTails[0].rotation.x = -(flow * 0.8 + airLift + Math.sin(p * 2 + 0.8) * 0.18 + sliding * 0.4);
    this.sashTails[1].rotation.x = -(flow * 0.9 + airLift + Math.sin(p * 2 + 1.7) * 0.18 + sliding * 0.4);
    this.sashTails[0].rotation.z = 0.12 + Math.sin(p) * 0.12 + sliding * 0.3;
    this.sashTails[1].rotation.z = -0.1 + Math.sin(p + 0.5) * 0.12 + sliding * 0.25;

    // 被撞后的闪烁无敌
    if (mode === 'run' && s.invuln > 0 && !(s.shieldTime > 0)) {
      this.rig.visible = Math.sin(this.time * 46) > -0.35;
    } else {
      this.rig.visible = true;
    }

    // 护盾与灵器光环
    const shieldOn = mode === 'run' && s.shieldTime > 0;
    this.shield.visible = shieldOn;
    if (shieldOn) {
      const pulse = 1 + Math.sin(this.time * 6.5) * 0.035;
      this.shield.scale.setScalar(pulse * 0.95);
      this.shield.rotation.y += dt * 0.7;
      this.shieldRing.rotation.z += dt * 0.8;
      this.shieldWire.material.opacity = 0.21 + Math.sin(this.time * 8) * 0.055;
    }
    const magnetOn = mode === 'run' && s.magnetTime > 0;
    this.magnetRing.visible = magnetOn;
    if (magnetOn) {
      this.magnetRing.rotation.y += dt * 2.2;
      this.magnetRing.children[0].rotation.z += dt * 1.4;
      this.magnetRing.children[1].rotation.z -= dt * 1.8;
    }

    // 光晕优先级：护盾 > 聚灵 > 双倍
    if (mode === 'run' && (shieldOn || magnetOn || s.doubleTime > 0)) {
      this.auraTarget = 1;
      if (shieldOn) this.auraColor.set(0xffcf78);
      else if (magnetOn) this.auraColor.set(0x63eee4);
      else this.auraColor.set(0xff9a63);
    } else {
      this.auraTarget = 0;
    }
    this.auraAmt += (this.auraTarget - this.auraAmt) * kFast;
    this.aura.material.opacity = this.auraAmt * (0.2 + Math.sin(this.time * 5) * 0.04);
    this.aura.material.color.copy(this.auraColor);

    this.emblemGlow.material.opacity = 0.34 + Math.sin(this.time * 4.2) * 0.12;

    this._updateScarf(dt, s);
  }
}
