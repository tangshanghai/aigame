import * as THREE from 'three';
import { CHUNK_LEN, CHUNK_COUNT, TRACK_WIDTH } from './config.js';
import { getGlowTexture, getCloudTexture, getTrackTextures, getBannerTexture, getSoftDotTexture } from './textures.js';
import { mergeStaticMeshes } from './merge.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const SUN_DIR = new THREE.Vector3(0.24, 0.15, -1).normalize();

function std(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.08, flatShading: true, ...extra });
}

function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function ridgeProfile(x, base, amp, phase) {
  const env = 0.4 + 0.6 * Math.tanh(Math.abs(x - 6) / 72);
  const p1 = Math.pow(Math.abs(Math.sin(x * 0.0205 + phase)), 1.35);
  const p2 = Math.pow(Math.abs(Math.sin(x * 0.052 + phase * 1.9)), 1.6);
  const p3 = Math.pow(Math.abs(Math.sin(x * 0.011 + phase * 0.7 + 1.3)), 1.2);
  return base + amp * env * (0.22 + 0.48 * p1 + 0.26 * p2 + 0.22 * p3);
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.time = 0;
    this.chunks = [];
    this.islands = [];
    this.clouds = [];
    this.motes = null;

    this._makeMaterials();
    this._buildLights();
    this._buildSky();
    this._buildBackdrop();
    this._buildCloudSea();
    this._buildTrack();
    this._buildIslands();
    this._buildClouds();
    this._buildMotes();
  }

  _makeMaterials() {
    const { map, emissiveMap } = getTrackTextures();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    map.anisotropy = maxAniso;
    emissiveMap.anisotropy = maxAniso;
    this.trackMat = new THREE.MeshStandardMaterial({
      map,
      emissiveMap,
      emissive: new THREE.Color(0x76ecff),
      emissiveIntensity: 1.05,
      roughness: 0.78,
      metalness: 0.16,
    });
    this.baseMat = std(0x232840, { roughness: 0.92 });
    this.stoneMat = std(0x3c3c5e);
    this.stoneDarkMat = std(0x2a2b47);
    this.redMat = std(0x8c2931, { roughness: 0.62, metalness: 0.12 });
    this.redDarkMat = std(0x5c1d28, { roughness: 0.7, metalness: 0.1 });
    this.goldMat = std(0xdba954, { roughness: 0.34, metalness: 0.62, emissive: 0x4a2b0a, emissiveIntensity: 0.5 });
    this.roofMat = std(0x1d515e, { roughness: 0.56, metalness: 0.24 });
    this.lanternMat = new THREE.MeshStandardMaterial({ color: 0xffc675, emissive: 0xff7d2a, emissiveIntensity: 2.1, roughness: 0.55 });
    this.edgeGlowMat = new THREE.MeshBasicMaterial({ color: 0x7df1e7 });
    this.amberGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd28a });

    this.lanternSpriteMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: 0xff9a52,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cyanSpriteMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: 0x7df2e8,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xffd3b4, 0x393466, 1.55);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffc48a, 2.3);
    sun.position.set(14, 20, -26);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0x9aa8ff, 1.15);
    fill.position.set(-6, 9, 14);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xff8c6a, 0.8);
    rim.position.set(2, 4, -20);
    this.scene.add(rim);

    this.scene.add(new THREE.AmbientLight(0x8a7bc0, 0.42));
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(420, 36, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        topColor: { value: new THREE.Color('#111a40') },
        midColor: { value: new THREE.Color('#4b3a80') },
        horizonColor: { value: new THREE.Color('#f2956c') },
        lowColor: { value: new THREE.Color('#3b2a5c') },
        sunColor: { value: new THREE.Color('#ffd79a') },
        sunDir: { value: SUN_DIR.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 lowColor;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.26, h));
          col = mix(col, topColor, smoothstep(0.18, 0.72, h));
          col = mix(lowColor, col, smoothstep(-0.38, -0.015, h));
          float sd = max(dot(dir, sunDir), 0.0);
          float disc = smoothstep(0.99958, 0.99986, sd);
          col += sunColor * (disc * 2.3 + pow(sd, 110.0) * 0.55 + pow(sd, 16.0) * 0.28);
          float band = exp(-abs(h) * 17.0);
          col += vec3(1.0, 0.5, 0.24) * band * (0.1 + 0.32 * pow(sd, 5.0));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = -100;
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.sky = sky;

    // 星星
    const starCount = 90;
    const pos = new Float32Array(starCount * 3);
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < starCount; i++) {
      const a = rand() * Math.PI * 2;
      const e = 0.22 + rand() * 0.75;
      const r = 390;
      pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
      pos[i * 3 + 1] = Math.sin(e) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r - 80;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffe9cf,
      size: 1.7,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.renderOrder = -99;
    stars.frustumCulled = false;
    this.scene.add(stars);
  }

  _buildRidge(z, base, amp, phase, color) {
    const shape = new THREE.Shape();
    shape.moveTo(-360, -60);
    for (let x = -360; x <= 360; x += 4) {
      shape.lineTo(x, ridgeProfile(x, base, amp, phase));
    }
    shape.lineTo(360, -60);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    const mat = new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = z;
    mesh.renderOrder = -30;
    this.scene.add(mesh);
    return mesh;
  }

  _buildBackdrop() {
    // 三层远山剪影
    this._buildRidge(-330, -14, 74, 0.6, '#96587b');
    this._buildRidge(-285, -11, 60, 2.1, '#6c4073');
    const near = this._buildRidge(-240, -9, 48, 3.7, '#442d5c');
    near.renderOrder = -29;

    // 山脊上的远处塔楼剪影
    this._addFarPagoda(-74, ridgeProfile(-74, -9, 48, 3.7) - 2.5, -236, 1.0, 0x3a2652, 0xffb066);
    this._addFarPagoda(83, ridgeProfile(83, -9, 48, 3.7) - 2.5, -238, 1.15, 0x3a2652, 0xffb066);
    this._addFarPagoda(-128, ridgeProfile(-128, -11, 60, 2.1) - 3, -280, 1.5, 0x5a3668, 0xff9c5e);
    this._addFarPagoda(152, ridgeProfile(152, -9, 48, 3.7) - 3, -239, 0.85, 0x3a2652, 0xffb066);
  }

  _addFarPagoda(x, y, z, scale, color, lightColor) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const mat = new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false });
    const roofMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(0.78),
      fog: false,
      toneMapped: false,
    });
    const lightMat = new THREE.MeshBasicMaterial({ color: lightColor, fog: false, toneMapped: false });

    let w = 4.6;
    let h = 2.3;
    let curY = 0;
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      box(g, w, h, w * 0.82, mat, 0, curY + h / 2, 0);
      // 飞檐
      box(g, w * 1.65, 0.34, w * 1.3, roofMat, 0, curY + h + 0.08, 0);
      box(g, w * 1.25, 0.28, w * 1.02, roofMat, 0, curY + h + 0.36, 0);
      // 两点灯火
      const count = Math.max(1, 3 - Math.floor(i / 2));
      for (let k = 0; k < count; k++) {
        const wx = count === 1 ? 0 : (k - (count - 1) / 2) * (w * 0.3);
        box(g, 0.24, 0.46, 0.06, lightMat, wx, curY + h * 0.55, w * 0.41 + 0.04);
      }
      curY += h + 0.4;
      w *= 0.82;
      h *= 0.9;
    }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 2.8, 5), mat);
    spire.position.y = curY + 1.4;
    g.add(spire);
    g.scale.setScalar(scale);
    mergeStaticMeshes(g);
    this.scene.add(g);
  }

  _buildCloudSea() {
    const tex = getCloudTexture().clone();
    tex.needsUpdate = true;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4.5, 4.5);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xffb192,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const geo = new THREE.PlaneGeometry(560, 560);
    const sea = new THREE.Mesh(geo, mat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -7.2, -180);
    sea.renderOrder = -20;
    this.scene.add(sea);

    const tex2 = tex.clone();
    tex2.needsUpdate = true;
    tex2.repeat.set(7, 7);
    const mat2 = mat.clone();
    mat2.map = tex2;
    mat2.color = new THREE.Color(0xf58f84);
    mat2.opacity = 0.55;
    const sea2 = new THREE.Mesh(geo, mat2);
    sea2.rotation.x = -Math.PI / 2;
    sea2.position.set(0, -4.0, -260);
    sea2.renderOrder = -19;
    this.scene.add(sea2);
  }

  _buildTrack() {
    const chunkLen = CHUNK_LEN;
    const deckGeo = new THREE.PlaneGeometry(TRACK_WIDTH, chunkLen);
    deckGeo.rotateX(-Math.PI / 2);
    const total = CHUNK_COUNT * CHUNK_LEN;

    for (let i = 0; i < CHUNK_COUNT; i++) {
      const g = new THREE.Group();
      const hasArch = i === 2 || i === 7;

      // 桥面与桥身
      const deck = new THREE.Mesh(deckGeo, this.trackMat);
      deck.position.y = 0.006;
      g.add(deck);
      box(g, TRACK_WIDTH + 0.04, 0.78, chunkLen, this.baseMat, 0, -0.4, 0);
      box(g, 5.6, 0.62, chunkLen, this.stoneDarkMat, 0, -1.06, 0);
      box(g, 2.2, 0.34, chunkLen, this.baseMat, 0, -1.5, 0);
      // 桥身侧面金色横档
      for (const s of [-1, 1]) {
        box(g, 0.08, 0.16, chunkLen, this.goldMat, s * 3.93, -0.34, 0);
        box(g, 0.06, 0.1, chunkLen, this.goldMat, s * 3.93, -0.76, 0);
      }

      // 两侧护栏与发光边线
      for (const s of [-1, 1]) {
        box(g, 0.34, 0.5, chunkLen, this.stoneMat, s * 4.09, 0.2, 0);
        box(g, 0.4, 0.075, chunkLen, this.goldMat, s * 4.09, 0.47, 0);
        box(g, 0.05, 0.05, chunkLen - 0.5, this.edgeGlowMat, s * 3.8, 0.045, 0);
        // 护栏上的回纹方柱
        for (const z of [-5.33, 0, 5.33]) {
          box(g, 0.46, 0.16, 0.5, this.stoneDarkMat, s * 4.09, 0.56, z);
        }
      }

      if (hasArch) {
        this._addArch(g, i === 2 ? '灵' : '墟');
      } else {
        this._addLanternPost(g, -4.44, 0);
        this._addLanternPost(g, 4.44, 0);
      }

      mergeStaticMeshes(g);
      g.position.z = 8 - i * chunkLen;
      this.scene.add(g);
      this.chunks.push(g);
    }
    this.trackTotal = total;
  }

  _addLanternPost(parent, x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    parent.add(g);
    box(g, 0.52, 0.34, 0.52, this.stoneDarkMat, 0, 0.17, 0);
    box(g, 0.42, 0.08, 0.42, this.goldMat, 0, 0.38, 0);
    box(g, 0.15, 1.95, 0.15, this.redDarkMat, 0, 1.35, 0);
    box(g, 0.22, 0.08, 0.22, this.goldMat, 0, 2.3, 0);
    // 朝赛道内伸出的挑臂
    const inward = x > 0 ? -1 : 1;
    box(g, 0.58, 0.08, 0.08, this.goldMat, inward * 0.27, 2.63, 0);
    const lx = inward * 0.5;
    const ly = 2.3;
    // 灯笼
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.23, 0.5, 6, 1), this.lanternMat);
    lantern.position.set(lx, ly, 0);
    g.add(lantern);
    box(g, 0.3, 0.07, 0.3, this.stoneDarkMat, lx, ly + 0.28, 0);
    box(g, 0.28, 0.06, 0.28, this.goldMat, lx, ly - 0.28, 0);
    box(g, 0.05, 0.28, 0.05, this.redDarkMat, lx, ly - 0.44, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.2, 4, 1), this.roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(lx, ly + 0.42, 0);
    g.add(roof);
    const glow = new THREE.Sprite(this.lanternSpriteMat);
    glow.position.set(lx, ly, 0.06);
    glow.scale.set(2.7, 2.7, 1);
    g.add(glow);
  }

  _addArch(parent, bannerChar = '灵') {
    const g = new THREE.Group();
    parent.add(g);

    // 立柱
    for (const s of [-1, 1]) {
      const x = s * 4.74;
      box(g, 1.0, 0.5, 1.0, this.stoneDarkMat, x, 0.25, 0);
      box(g, 0.74, 0.14, 0.78, this.goldMat, x, 0.54, 0);
      box(g, 0.6, 5.6, 0.62, this.redDarkMat, x, 3.4, 0);
      box(g, 0.66, 0.16, 0.68, this.goldMat, x, 1.25, 0);
      box(g, 0.66, 0.16, 0.68, this.goldMat, x, 4.7, 0);
      box(g, 0.7, 0.16, 0.72, this.goldMat, x, 5.72, 0);
    }

    // 主梁与次梁
    box(g, 11.4, 0.62, 0.72, this.redDarkMat, 0, 6.02, 0);
    box(g, 11.5, 0.1, 0.8, this.goldMat, 0, 5.72, 0);
    box(g, 11.5, 0.1, 0.8, this.goldMat, 0, 6.32, 0);
    box(g, 8.8, 0.44, 0.62, this.redMat, 0, 6.82, 0);
    box(g, 9.6, 0.3, 0.72, this.goldMat, 0, 6.56, 0);

    // 层叠飞檐
    box(g, 13.2, 0.22, 1.5, this.roofMat, 0, 7.18, 0);
    box(g, 10.4, 0.24, 1.2, this.roofMat, 0, 7.5, 0);
    box(g, 7.2, 0.26, 0.9, this.roofMat, 0, 7.82, 0);
    box(g, 4.2, 0.22, 0.56, this.goldMat, 0, 8.06, 0);
    for (const s of [-1, 1]) {
      // 翘角
      const tip = box(g, 1.25, 0.16, 0.9, this.roofMat, s * 6.9, 7.3, 0);
      tip.rotation.z = s * 0.38;
      box(g, 0.34, 0.2, 0.3, this.goldMat, s * 7.46, 7.52, 0);
    }

    // 中央匾额（灵玉）
    box(g, 1.7, 0.92, 0.16, this.stoneDarkMat, 0, 5.12, 0.2);
    box(g, 1.84, 0.08, 0.2, this.goldMat, 0, 5.58, 0.2);
    box(g, 1.84, 0.08, 0.2, this.goldMat, 0, 4.66, 0.2);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), this.amberGlowMat);
    gem.scale.set(0.85, 1.05, 0.35);
    gem.position.set(0, 5.12, 0.32);
    g.add(gem);
    const gemGlow = new THREE.Sprite(this.lanternSpriteMat);
    gemGlow.position.set(0, 5.12, 0.42);
    gemGlow.scale.set(2.4, 2.4, 1);
    g.add(gemGlow);

    // 垂挂旌旗
    const chars = bannerChar === '灵' ? ['灵', '墟'] : ['疾', '行'];
    const bannerMat0 = new THREE.MeshBasicMaterial({ map: getBannerTexture(chars[0]), side: THREE.DoubleSide });
    const bannerMat1 = new THREE.MeshBasicMaterial({ map: getBannerTexture(chars[1]), side: THREE.DoubleSide });
    for (const [i, s] of [[0, -1], [1, 1]]) {
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 1.92), i === 0 ? bannerMat0 : bannerMat1);
      banner.position.set(s * 2.98, 4.62, 0.42);
      g.add(banner);
      box(g, 0.8, 0.06, 0.08, this.goldMat, s * 2.98, 5.6, 0.42);
      box(g, 0.8, 0.06, 0.08, this.goldMat, s * 2.98, 3.64, 0.42);
    }

    // 悬灯
    for (const s of [-1, 1]) {
      const x = s * 1.45;
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 5), this.goldMat);
      chain.position.set(x, 5.56, 0.18);
      g.add(chain);
      const ly = 5.08;
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.28, 0.56, 6, 1), this.lanternMat);
      lantern.position.set(x, ly, 0.18);
      g.add(lantern);
      box(g, 0.36, 0.07, 0.36, this.goldMat, x, ly + 0.31, 0.18);
      box(g, 0.34, 0.06, 0.34, this.goldMat, x, ly - 0.31, 0.18);
      box(g, 0.06, 0.36, 0.06, this.redMat, x, ly - 0.52, 0.18);
      const glow = new THREE.Sprite(this.lanternSpriteMat);
      glow.position.set(x, ly, 0.28);
      glow.scale.set(2.5, 2.5, 1);
      g.add(glow);
    }
    this.archGem = gem;
  }

  _buildIslands() {
    const rockMat = std(0x463566, { roughness: 0.95 });
    const rockDarkMat = std(0x2e274a, { roughness: 0.95 });
    const topMat = std(0x2a6161, { roughness: 0.9 });
    const grassMat = std(0x3d7c6e, { roughness: 0.9 });

    const baseGeo = new THREE.ConeGeometry(3.1, 5.4, 6, 1);
    baseGeo.rotateX(Math.PI);
    const topGeo = new THREE.CylinderGeometry(3.15, 2.7, 0.62, 6, 1);
    const pagodaRoofGeo = new THREE.ConeGeometry(1.9, 0.62, 4, 1);
    const miniRoofGeo = new THREE.ConeGeometry(1.3, 0.46, 4, 1);

    const spots = [
      { x: -12.5, y: 3.0, z: -18, kind: 'pagoda' },
      { x: 13.5, y: 5.0, z: -42, kind: 'lantern' },
      { x: -15.5, y: 7.0, z: -70, kind: 'pagoda' },
      { x: 12.0, y: 2.2, z: -92, kind: 'rocks' },
      { x: 16.5, y: 6.8, z: -118, kind: 'pagoda' },
      { x: -11.0, y: 4.5, z: -134, kind: 'lantern' },
    ];

    for (const spot of spots) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(baseGeo, rockMat);
      base.position.y = -2.7;
      base.rotation.y = 0.4;
      g.add(base);
      const under = new THREE.Mesh(baseGeo, rockDarkMat);
      under.scale.set(0.62, 0.7, 0.62);
      under.position.y = -5.4;
      g.add(under);
      const top = new THREE.Mesh(topGeo, topMat);
      top.rotation.y = Math.PI / 6;
      top.position.y = 0.1;
      g.add(top);
      // 小树
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.8, 5), rockDarkMat);
      trunk.position.set(1.9, 1.2, -0.6);
      g.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), grassMat);
      crown.position.set(1.9, 2.4, -0.6);
      crown.scale.set(1, 0.85, 1);
      g.add(crown);
      const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), grassMat);
      crown2.position.set(1.3, 2.0, -0.3);
      g.add(crown2);

      if (spot.kind === 'pagoda') {
        let y = 0.4;
        let w = 2.2;
        for (let t = 0; t < 3; t++) {
          box(g, w, 1.05, w, this.redDarkMat, -0.25, y + 0.52, -0.25);
          const roof = new THREE.Mesh(t === 0 ? pagodaRoofGeo : miniRoofGeo, this.roofMat);
          roof.rotation.y = Math.PI / 4;
          const s = t === 0 ? 1 : t === 1 ? 0.8 : 0.64;
          roof.scale.set(s, 1, s);
          roof.position.set(-0.25, y + 1.05 + 0.25, -0.25);
          g.add(roof);
          y += 0.92;
          w *= 0.8;
        }
        box(g, 0.1, 0.8, 0.1, this.goldMat, -0.25, y + 0.5, -0.25);
        const warm = box(g, 0.28, 0.38, 0.04, this.amberGlowMat, -0.25, 1.0, 0.86);
        warm.renderOrder = 1;
        const glow = new THREE.Sprite(this.lanternSpriteMat);
        glow.position.set(-0.25, 1.05, 1.1);
        glow.scale.set(2.2, 2.2, 1);
        g.add(glow);
      } else if (spot.kind === 'lantern') {
        // 石灯
        box(g, 0.9, 0.4, 0.9, rockDarkMat, -0.4, 0.6, 0.2);
        box(g, 0.42, 1.15, 0.42, this.stoneMat, -0.4, 1.36, 0.2);
        box(g, 0.72, 0.55, 0.72, this.lanternMat, -0.4, 2.2, 0.2);
        const lr = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.4, 4), this.roofMat);
        lr.rotation.y = Math.PI / 4;
        lr.position.set(-0.4, 2.68, 0.2);
        g.add(lr);
        const glow = new THREE.Sprite(this.lanternSpriteMat);
        glow.position.set(-0.4, 2.2, 0.55);
        glow.scale.set(3.2, 3.2, 1);
        g.add(glow);
      }
      mergeStaticMeshes(g);
      g.userData.baseY = spot.y;
      g.userData.phase = Math.random() * Math.PI * 2;
      g.position.set(spot.x, spot.y, spot.z);
      this.scene.add(g);
      this.islands.push(g);
    }
  }

  _recycleIsland(g) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = side * (10.5 + Math.random() * 8.5);
    const y = 1.2 + Math.random() * 7.2;
    g.position.set(x, y, -146 - Math.random() * 14);
    g.userData.baseY = y;
    g.userData.phase = Math.random() * Math.PI * 2;
    g.rotation.y = Math.random() * Math.PI * 0.5 - 0.25;
  }

  _buildClouds() {
    const tex = getCloudTexture();
    const tints = [0xffc2a4, 0xf7a6a0, 0xffd2b3, 0xdca8c9];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: tints[i % tints.length],
        transparent: true,
        opacity: 0.42 + Math.random() * 0.22,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      const s = new THREE.Sprite(mat);
      const side = i % 2 === 0 ? -1 : 1;
      const w = 26 + Math.random() * 26;
      s.scale.set(w, w * (0.34 + Math.random() * 0.14), 1);
      s.position.set(side * (12 + Math.random() * 34), -1.5 + Math.random() * 9, -22 - Math.random() * 118);
      s.renderOrder = -18;
      this.scene.add(s);
      this.clouds.push({ sprite: s, drift: 0.5 + Math.random() * 0.8, side });
    }
  }

  _buildMotes() {
    const count = 66;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = [];
    const c1 = new THREE.Color(0x83f3ea);
    const c2 = new THREE.Color(0xffcf88);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 26;
      const y = 0.4 + Math.random() * 7.5;
      const z = -130 + Math.random() * 140;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      const c = Math.random() < 0.62 ? c1 : c2;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      seeds.push({ x, y, z, phase: Math.random() * Math.PI * 2, speed: 0.35 + Math.random() * 0.65 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      map: getSoftDotTexture(),
      size: 0.42,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      toneMapped: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
    this.motes = { points, seeds, positions, geo };
  }

  update(dt, move, speed) {
    this.time += dt;

    // 赛道分块循环
    for (const chunk of this.chunks) {
      chunk.position.z += move;
      if (chunk.position.z - CHUNK_LEN / 2 > 12) {
        chunk.position.z -= this.trackTotal;
      }
    }

    // 浮岛
    for (const g of this.islands) {
      g.position.z += move;
      g.position.y = g.userData.baseY + Math.sin(this.time * 0.55 + g.userData.phase) * 0.22;
      if (g.position.z - 5 > 14) this._recycleIsland(g);
    }

    // 云
    for (const c of this.clouds) {
      c.sprite.position.z += move * 0.32 + dt * c.drift;
      c.sprite.position.x += Math.sin(this.time * 0.18 + c.drift * 4) * dt * 0.4;
      if (c.sprite.position.z > 14) {
        c.sprite.position.z = -138 - Math.random() * 16;
        c.sprite.position.x = c.side * (12 + Math.random() * 34);
      }
    }

    // 灵尘
    if (this.motes) {
      const { seeds, positions, geo } = this.motes;
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        s.z += move * 0.42 + dt * s.speed;
        if (s.z > 14) {
          s.z = -136 - Math.random() * 8;
          s.x = (Math.random() - 0.5) * 26;
          s.y = 0.4 + Math.random() * 7.5;
        }
        positions[i * 3] = s.x + Math.sin(this.time * 0.9 + s.phase) * 0.9;
        positions[i * 3 + 1] = s.y + Math.sin(this.time * 1.2 + s.phase * 1.7) * 0.45;
        positions[i * 3 + 2] = s.z;
      }
      geo.attributes.position.needsUpdate = true;
    }
  }
}
