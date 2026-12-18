import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let glowTexture = null;
export function getGlowTexture() {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.78)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.26)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowTexture = new THREE.CanvasTexture(c);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

let cloudTexture = null;
export function getCloudTexture() {
  if (cloudTexture) return cloudTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const rand = mulberry32(77);
  ctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    const x = 40 + rand() * 176;
    const y = 96 + rand() * 70 - Math.abs(x - 128) * 0.18;
    const r = 26 + rand() * 40;
    const g = ctx.createRadialGradient(x, y - r * 0.15, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  cloudTexture = new THREE.CanvasTexture(c);
  cloudTexture.colorSpace = THREE.SRGBColorSpace;
  return cloudTexture;
}

let trackTextures = null;
export function getTrackTextures() {
  if (trackTextures) return trackTextures;
  const W = 512;
  const H = 1024;
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = W;
  mapCanvas.height = H;
  const ctx = mapCanvas.getContext('2d');
  const emCanvas = document.createElement('canvas');
  emCanvas.width = W;
  emCanvas.height = H;
  const ectx = emCanvas.getContext('2d');
  const rand = mulberry32(20261214);

  // 底色
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#232942');
  bg.addColorStop(1, '#1c2138');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, W, H);

  const rows = 8;
  const rowH = H / rows;
  const cols = [
    { x0: 0, x1: 34, margin: true },
    { x0: 34, x1: 182, lane: true },
    { x0: 182, x1: 330, lane: true },
    { x0: 330, x1: 478, lane: true },
    { x0: 478, x1: 512, margin: true },
  ];
  const palette = ['#2b324c', '#303853', '#282f48', '#343c58', '#2d344e', '#262c44'];

  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    // 两侧边道：错缝小砖
    for (const col of [cols[0], cols[4]]) {
      const half = rowH / 2;
      for (let k = 0; k < 2; k++) {
        const y = y0 + k * half;
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.fillRect(col.x0 + 2, y + 2, col.x1 - col.x0 - 4, half - 4);
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.fillRect(col.x0 + 2, y + 2, col.x1 - col.x0 - 4, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.fillRect(col.x0 + 2, y + half - 5, col.x1 - col.x0 - 4, 3);
      }
    }
    // 三条主道石板
    cols.forEach((col, ci) => {
      if (!col.lane) return;
      const x0 = col.x0;
      const w = col.x1 - col.x0;
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.fillRect(x0 + 3, y0 + 3, w - 6, rowH - 6);
      // 顶部受光与底部阴影
      const grad = ctx.createLinearGradient(x0, y0, x0, y0 + rowH);
      grad.addColorStop(0, 'rgba(180,200,255,0.085)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.22)');
      ctx.fillStyle = grad;
      ctx.fillRect(x0 + 3, y0 + 3, w - 6, rowH - 6);
      // 细碎纹理
      for (let i = 0; i < 28; i++) {
        const px = x0 + 6 + rand() * (w - 12);
        const py = y0 + 6 + rand() * (rowH - 12);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.12)';
        ctx.fillRect(px, py, 1 + rand() * 3, 1 + rand() * 3);
      }
      // 裂纹
      if (rand() > 0.35) {
        ctx.strokeStyle = 'rgba(8,10,22,0.42)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let cx = x0 + 15 + rand() * (w - 30);
        let cy = y0 + 12 + rand() * (rowH - 40);
        ctx.moveTo(cx, cy);
        for (let k = 0; k < 4; k++) {
          cx += (rand() - 0.5) * 30;
          cy += 8 + rand() * 18;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
      // 石面刻纹：外道菱形
      if (ci !== 2) {
        const cx = x0 + w / 2;
        const cy = y0 + rowH / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = 'rgba(208,163,96,0.34)';
        ctx.lineWidth = 2;
        ctx.strokeRect(-15, -15, 30, 30);
        ctx.strokeStyle = 'rgba(208,163,96,0.16)';
        ctx.strokeRect(-25, -25, 50, 50);
        ctx.restore();
      }
    });
  }

  // 金色镶嵌线
  const goldLines = [34, 182, 330, 478];
  for (const rawX of goldLines) {
    const x = rawX;
    const strong = rawX === 182 || rawX === 330;
    ctx.fillStyle = 'rgba(8,10,20,0.55)';
    ctx.fillRect(x - 4, 0, 8, H);
    ctx.fillStyle = strong ? 'rgba(197,150,86,0.9)' : 'rgba(170,128,76,0.7)';
    ctx.fillRect(x - 2, 0, 4, H);
    ctx.fillStyle = 'rgba(255,226,168,0.48)';
    ctx.fillRect(x - 0.5, 0, 1.2, H);
  }

  // 中道大菱形纹
  for (let r = 0; r < 4; r++) {
    const cx = 256;
    const cy = r * (H / 4) + H / 8;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = 'rgba(210,168,100,0.42)';
    ctx.lineWidth = 3;
    ctx.strokeRect(-36, -36, 72, 72);
    ctx.strokeStyle = 'rgba(210,168,100,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-52, -52, 104, 104);
    ctx.strokeStyle = 'rgba(98,234,219,0.52)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-16, -16, 32, 32);
    ctx.restore();
  }

  // 发光符文层（只画在自发光贴图上）
  ectx.lineCap = 'round';
  ectx.shadowColor = '#66e9ff';
  ectx.shadowBlur = 12;
  const glyphs = ['灵', '墟', '疾', '行', '风', '云', '光', '影'];
  for (let r = 0; r < rows; r++) {
    const cy = r * rowH + rowH / 2;
    ectx.font = 'bold 24px "KaiTi", "STKaiti", "Songti SC", serif';
    ectx.textAlign = 'center';
    ectx.textBaseline = 'middle';
    ectx.fillStyle = 'rgba(120,240,255,0.95)';
    ectx.fillText(glyphs[(r * 2) % glyphs.length], 17, cy);
    ectx.fillText(glyphs[(r * 2 + 3) % glyphs.length], 495, cy);
  }
  // 中道菱形微光
  for (let r = 0; r < 4; r++) {
    const cx = 256;
    const cy = r * (H / 4) + H / 8;
    ectx.save();
    ectx.translate(cx, cy);
    ectx.rotate(Math.PI / 4);
    ectx.strokeStyle = 'rgba(98,234,219,0.72)';
    ectx.lineWidth = 2.5;
    ectx.strokeRect(-16, -16, 32, 32);
    ectx.fillStyle = 'rgba(98,234,219,0.4)';
    ectx.fillRect(-4, -4, 8, 8);
    ectx.restore();
  }
  // 道线上的流光短线
  for (let r = 0; r < rows; r++) {
    for (const x of [182, 330]) {
      for (let k = 0; k < 3; k++) {
        const y = r * rowH + 22 + k * 38;
        ectx.fillStyle = `rgba(98,234,219,${0.2 + k * 0.16})`;
        ectx.fillRect(x - 1.5, y, 3, 16);
      }
    }
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;
  trackTextures = { map, emissiveMap };
  return trackTextures;
}

const bannerCache = new Map();
export function getBannerTexture(char = '灵') {
  if (bannerCache.has(char)) return bannerCache.get(char);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 384;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 128, 384);
  g.addColorStop(0, '#a32b2f');
  g.addColorStop(0.5, '#7d1d25');
  g.addColorStop(1, '#53141d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 384);

  // 织纹
  const rand = mulberry32(char.charCodeAt(0));
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rand() * 128, rand() * 384, 1, 6 + rand() * 14);
  }
  // 金边
  ctx.strokeStyle = '#e8b963';
  ctx.lineWidth = 6;
  ctx.strokeRect(7, 7, 114, 370);
  ctx.strokeStyle = 'rgba(255,228,170,0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(16, 16, 96, 352);
  // 上下云纹方块
  ctx.fillStyle = 'rgba(232,185,99,0.85)';
  for (const y of [36, 348]) {
    ctx.save();
    ctx.translate(64, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-8, -8, 16, 16);
    ctx.restore();
  }
  // 字
  ctx.font = '900 84px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(20,6,10,0.45)';
  ctx.fillText(char, 67, 199);
  const tg = ctx.createLinearGradient(0, 130, 0, 260);
  tg.addColorStop(0, '#fff2c8');
  tg.addColorStop(0.55, '#f0be68');
  tg.addColorStop(1, '#bf7c32');
  ctx.fillStyle = tg;
  ctx.fillText(char, 64, 194);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  bannerCache.set(char, tex);
  return tex;
}

let softDotTexture = null;
export function getSoftDotTexture() {
  if (softDotTexture) return softDotTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  softDotTexture = new THREE.CanvasTexture(c);
  return softDotTexture;
}
