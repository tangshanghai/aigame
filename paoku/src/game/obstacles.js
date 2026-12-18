import * as THREE from 'three';
import { getGlowTexture } from './textures.js';
import { mergeStaticMeshes } from './merge.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_OCTA = new THREE.OctahedronGeometry(1, 0);

function std(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.82,
    metalness: 0.08,
    flatShading: true,
    ...extra,
  });
}

const M = {
  stone: std(0x6f5268),
  stoneDark: std(0x3b3555),
  stoneLight: std(0x9b7a78),
  roof: std(0x1f5d66, { roughness: 0.6, metalness: 0.18 }),
  red: std(0x9b2c32, { roughness: 0.62, metalness: 0.14 }),
  redDark: std(0x651d27),
  gold: std(0xe3b05e, { roughness: 0.32, metalness: 0.62, emissive: 0x53300c, emissiveIntensity: 0.55 }),
  amber: new THREE.MeshBasicMaterial({ color: 0xffc56b }),
  amberSoft: new THREE.MeshBasicMaterial({ color: 0xffdf9d }),
  cyan: new THREE.MeshBasicMaterial({ color: 0x8af5ff }),
  white: new THREE.MeshBasicMaterial({ color: 0xfff6dd }),
  coin: std(0xffd27a, { roughness: 0.22, metalness: 0.55, emissive: 0xff9d2e, emissiveIntensity: 1.15 }),
  coinCore: new THREE.MeshBasicMaterial({ color: 0xfff2c0 }),
  magnet: std(0x62eadb, { roughness: 0.28, metalness: 0.5, emissive: 0x1c9e96, emissiveIntensity: 1.2 }),
  magnetTip: std(0xf2f4ff, { roughness: 0.3, metalness: 0.4, emissive: 0x8899aa, emissiveIntensity: 0.5 }),
  shieldMat: std(0xffd27a, { roughness: 0.25, metalness: 0.68, emissive: 0xb06816, emissiveIntensity: 0.85 }),
  shieldGem: std(0xe24a3c, { roughness: 0.3, metalness: 0.3, emissive: 0x7e1a12, emissiveIntensity: 0.9 }),
  doubleMat: std(0xff9f6e, { roughness: 0.26, metalness: 0.46, emissive: 0xd7551e, emissiveIntensity: 1.1 }),
};

function makeSprite(color, scale, opacity = 0.5) {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(scale, scale, 1);
  return s;
}

function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function octa(parent, sx, sy, sz, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(UNIT_OCTA, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// ---------------- 障碍物 ----------------

function buildLowObstacle() {
  const g = new THREE.Group();
  g.name = 'obstacle-low';
  box(g, 1.82, 0.14, 1.2, M.stoneDark, 0, 0.07, 0);
  box(g, 1.56, 0.76, 1.0, M.stone, 0, 0.52, 0);
  box(g, 1.7, 0.18, 1.1, M.stoneLight, 0, 0.9, 0);
  box(g, 1.42, 0.1, 0.86, M.redDark, 0, 1.02, 0); // 顶面 y≈1.07
  box(g, 0.1, 0.56, 1.04, M.gold, -0.7, 0.52, 0);
  box(g, 0.1, 0.56, 1.04, M.gold, 0.7, 0.52, 0);
  // 正面警示符
  const gem = octa(g, 0.27, 0.27, 0.09, M.amber, 0, 0.56, 0.55);
  gem.rotation.z = Math.PI / 4;
  octa(g, 0.13, 0.13, 0.06, M.white, 0, 0.56, 0.6).rotation.z = Math.PI / 4;
  const glow = makeSprite(0xffb45e, 1.45, 0.38);
  glow.position.set(0, 0.56, 0.62);
  g.add(glow);
  // 顶端小灯
  box(g, 0.08, 0.08, 0.08, M.amber, -0.62, 1.11, 0.32);
  box(g, 0.08, 0.08, 0.08, M.amber, 0.62, 1.11, 0.32);
  mergeStaticMeshes(g);
  return g;
}

const chevronBox = UNIT_BOX;

function buildGateObstacle(all = false) {
  const g = new THREE.Group();
  g.name = all ? 'obstacle-gate-all' : 'obstacle-gate';
  const width = all ? 7.0 : 1.86;
  const half = width / 2;
  const laneOffsets = all ? [-2.25, 0, 2.25] : [0];

  // 横梁：底缘 y=1.28，顶缘 y=1.94
  box(g, width, 0.62, 0.8, M.red, 0, 1.62, 0);
  box(g, width + 0.06, 0.085, 0.9, M.gold, 0, 1.35, 0);
  box(g, width + 0.06, 0.085, 0.9, M.gold, 0, 1.89, 0);
  box(g, width - 0.24, 0.22, 0.04, M.redDark, 0, 1.62, 0.42);
  box(g, width - 0.24, 0.05, 0.06, M.gold, 0, 1.48, 0.43);
  box(g, width - 0.24, 0.05, 0.06, M.gold, 0, 1.76, 0.43);

  for (const off of laneOffsets) {
    // 警示菱形
    const gem = octa(g, 0.2, 0.2, 0.08, M.amber, off, 1.63, 0.45);
    gem.rotation.z = Math.PI / 4;
    octa(g, 0.09, 0.09, 0.05, M.white, off, 1.63, 0.49).rotation.z = Math.PI / 4;
    // 向下的 V 形箭头：提示下滑
    for (const s of [-1, 1]) {
      const c = new THREE.Mesh(chevronBox, M.amber);
      c.scale.set(0.27, 0.065, 0.07);
      c.position.set(off + s * 0.12, 1.19, 0.44);
      c.rotation.z = s * -0.72;
      g.add(c);
    }
    const glow = makeSprite(0xffaa55, 1.5, 0.4);
    glow.position.set(off, 1.6, 0.68);
    g.add(glow);
  }

  // 两侧门柱
  const postX = half + 0.12;
  for (const s of [-1, 1]) {
    const x = s * postX;
    box(g, 0.38, 0.26, 0.72, M.stoneDark, x, 0.13, 0);
    box(g, 0.24, 3.25, 0.56, M.redDark, x, 1.8, 0);
    box(g, 0.3, 0.1, 0.62, M.gold, x, 2.62, 0);
    box(g, 0.3, 0.1, 0.62, M.gold, x, 3.32, 0);
    box(g, 0.4, 0.2, 0.66, M.gold, x, 3.48, 0);
    // 挂穗
    box(g, 0.12, 0.5, 0.1, M.red, x, 2.2, 0.34);
    box(g, 0.16, 0.08, 0.14, M.gold, x, 2.48, 0.34);
  }

  // 向上延伸的吊柱，避免“从上方跳过横梁”的歧义
  const rodOffsets = all ? [-2.25, 0, 2.25] : [0];
  for (const off of rodOffsets) {
    box(g, 0.46, 2.75, 0.42, M.stoneDark, off, 3.3, 0);
    box(g, 0.56, 0.14, 0.52, M.gold, off, 2.2, 0);
    box(g, 0.56, 0.12, 0.52, M.gold, off, 3.1, 0);
    box(g, 0.6, 0.24, 0.56, M.red, off, 4.0, 0);
    box(g, 0.34, 0.3, 0.34, M.gold, off, 4.22, 0);
  }
  if (all) {
    // 全幅横梁的顶部连接件
    box(g, 7.0, 0.2, 0.5, M.redDark, 0, 4.4, 0);
    box(g, 6.4, 0.08, 0.56, M.gold, 0, 4.5, 0);
  }
  mergeStaticMeshes(g);
  return g;
}

function buildPillarObstacle() {
  const g = new THREE.Group();
  g.name = 'obstacle-pillar';
  box(g, 1.62, 0.3, 1.18, M.stoneDark, 0, 0.15, 0);
  box(g, 1.48, 0.14, 1.08, M.gold, 0, 0.34, 0);
  box(g, 1.2, 1.05, 1.0, M.stone, 0, 0.93, 0);
  box(g, 1.3, 0.12, 1.08, M.gold, 0, 1.5, 0);
  box(g, 1.1, 0.98, 0.92, M.stoneLight, 0, 2.05, 0);
  // 侧臂
  box(g, 0.18, 0.62, 0.76, M.stone, -0.68, 1.82, 0.02);
  box(g, 0.18, 0.62, 0.76, M.stone, 0.68, 1.82, 0.02);
  box(g, 1.46, 0.22, 1.1, M.red, 0, 2.63, 0);
  box(g, 1.5, 0.09, 1.14, M.gold, 0, 2.76, 0);

  // 四角攒尖顶
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.06, 0.64, 4, 1), M.roof);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 3.12;
  g.add(roof);
  const roofTrim = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.12, 4, 1), M.gold);
  roofTrim.rotation.y = Math.PI / 4;
  roofTrim.position.y = 2.86;
  g.add(roofTrim);
  const finial = new THREE.Mesh(UNIT_OCTA, M.gold);
  finial.scale.set(0.2, 0.3, 0.2);
  finial.position.y = 3.56;
  g.add(finial);

  // 守护灵面
  box(g, 0.72, 0.14, 0.08, M.stoneDark, 0, 2.36, 0.48);
  for (const s of [-1, 1]) {
    const eye = box(g, 0.24, 0.075, 0.08, M.cyan, s * 0.24, 2.08, 0.49);
    eye.rotation.z = s * -0.2;
    box(g, 0.3, 0.055, 0.08, M.stoneDark, s * 0.24, 2.2, 0.49).rotation.z = s * -0.4;
  }
  box(g, 0.16, 0.26, 0.1, M.stoneDark, 0, 1.9, 0.48);
  box(g, 0.44, 0.08, 0.1, M.stoneDark, 0, 1.72, 0.48);
  // 下部警示符
  const gem = octa(g, 0.21, 0.21, 0.08, M.amber, 0, 0.96, 0.53);
  gem.rotation.z = Math.PI / 4;
  const glowEye = makeSprite(0x7df2ff, 1.5, 0.34);
  glowEye.position.set(0, 2.08, 0.66);
  g.add(glowEye);
  const glowGem = makeSprite(0xffb45e, 1.25, 0.32);
  glowGem.position.set(0, 0.96, 0.64);
  g.add(glowGem);
  mergeStaticMeshes(g);
  return g;
}

// 每种障碍只构建一次模板，后续通过 clone 复用合并后的几何体与材质
const templateCache = new Map();

function cloneTemplate(key, builder) {
  if (!templateCache.has(key)) templateCache.set(key, builder());
  return templateCache.get(key).clone(true);
}

export function createLowObstacle() {
  return cloneTemplate('low', buildLowObstacle);
}

export function createGateObstacle(all = false) {
  return cloneTemplate(all ? 'gateAll' : 'gate', () => buildGateObstacle(all));
}

export function createPillarObstacle() {
  return cloneTemplate('pillar', buildPillarObstacle);
}

export function createObstacle(kind, opts = {}) {
  if (kind === 'low') return createLowObstacle();
  if (kind === 'gate') return createGateObstacle(Boolean(opts.all));
  return createPillarObstacle();
}

// ---------------- 灵珠 ----------------

let coinGlowMaterial = null;

export function createCoinObject() {
  const g = new THREE.Group();
  const gem = new THREE.Mesh(UNIT_OCTA, M.coin);
  gem.scale.set(0.18, 0.245, 0.18);
  g.add(gem);
  if (!coinGlowMaterial) coinGlowMaterial = makeSprite(0xffbe62, 0.95, 0.58).material;
  const glow = new THREE.Sprite(coinGlowMaterial);
  glow.scale.set(0.95, 0.95, 1);
  g.add(glow);
  return g;
}

// ---------------- 灵器道具 ----------------

function createShieldGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.28, 0.34);
  shape.lineTo(0.28, 0.34);
  shape.lineTo(0.28, 0.02);
  shape.quadraticCurveTo(0.26, -0.26, 0, -0.4);
  shape.quadraticCurveTo(-0.26, -0.26, -0.28, 0.02);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 10,
  });
}
let shieldGeo = null;

export function createPowerupObject(type) {
  const colorMap = { magnet: 0x62eadb, shield: 0xffd27a, double: 0xff9f6e };
  const color = colorMap[type] || 0xffd27a;
  const g = new THREE.Group();
  g.name = `powerup-${type}`;

  const icon = new THREE.Group();
  g.add(icon);

  if (type === 'magnet') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.1, 10, 20, Math.PI), M.magnet);
    arc.rotation.z = Math.PI;
    arc.position.y = 0.02;
    icon.add(arc);
    for (const s of [-1, 1]) {
      box(icon, 0.2, 0.26, 0.2, M.magnet, s * 0.26, 0.2, 0);
      box(icon, 0.2, 0.1, 0.2, M.magnetTip, s * 0.26, 0.37, 0);
    }
  } else if (type === 'shield') {
    if (!shieldGeo) shieldGeo = createShieldGeometry();
    const shield = new THREE.Mesh(shieldGeo, M.shieldMat);
    shield.position.z = -0.06;
    icon.add(shield);
    const gem = new THREE.Mesh(UNIT_OCTA, M.shieldGem);
    gem.scale.set(0.11, 0.15, 0.08);
    gem.position.set(0, 0.04, 0.16);
    icon.add(gem);
    box(icon, 0.42, 0.055, 0.05, M.gold, 0, 0.2, 0.15);
  } else {
    for (const s of [-1, 1]) {
      const gem = new THREE.Mesh(UNIT_OCTA, M.doubleMat);
      gem.scale.set(0.2, 0.3, 0.16);
      gem.position.set(s * 0.17, 0.02, 0);
      gem.rotation.z = s * 0.12;
      icon.add(gem);
      const core = new THREE.Mesh(UNIT_OCTA, M.white);
      core.scale.set(0.08, 0.13, 0.09);
      core.position.set(s * 0.17, 0.02, 0.02);
      icon.add(core);
    }
  }

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.035, 8, 36), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  ring.rotation.x = Math.PI / 2.3;
  g.add(ring);

  const glow = makeSprite(color, 2.1, 0.55);
  g.add(glow);

  // 地面光环
  const haloMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.58, 36), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -1.14;
  g.add(halo);

  g.userData.ring = ring;
  g.userData.icon = icon;
  g.userData.halo = halo;
  g.userData.glow = glow;
  return g;
}

export function disposeObstacleResources() {
  // 共享几何/材质常驻，无需销毁
}
