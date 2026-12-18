import * as THREE from 'three';

const VERT = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (330.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    float a = smoothstep(0.5, 0.02, d);
    a = pow(a, 1.5);
    gl_FragColor = vec4(vColor * (0.85 + a * 0.9), a * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const colorCache = new Map();
function toLinear(hex) {
  if (!colorCache.has(hex)) colorCache.set(hex, new THREE.Color(hex));
  return colorCache.get(hex);
}

export class Particles {
  constructor(scene, max = 240) {
    this.max = max;
    this.cursor = 0;
    this.activeCount = 0;
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    this.data = Array.from({ length: max }, () => ({
      active: false,
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
      life: 0, maxLife: 1,
      size0: 0.5, size1: 0,
      gravity: 0, drag: 0,
      r: 1, g: 1, b: 1,
    }));

    for (let i = 0; i < max; i++) this.positions[i * 3 + 1] = 9999;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -60), 400);

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    scene.add(this.points);
    this.geo = geo;
  }

  emit({ x = 0, y = 0, z = 0, count = 8, color = '#ffd27a', speed = 3, spread = 1, up = 1.5, size = 0.55, sizeEnd = 0.05, life = 0.5, lifeVar = 0.35, gravity = -6, drag = 1.6, dirX = 0, dirY = 0, dirZ = 0 }) {
    const c = toLinear(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const p = this.data[i];
      p.active = true;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      const horizontal = Math.sqrt(Math.random()) * spread;
      p.x = x + (Math.random() - 0.5) * 0.25;
      p.y = y + (Math.random() - 0.5) * 0.25;
      p.z = z + (Math.random() - 0.5) * 0.25;
      p.vx = dirX + Math.cos(a) * horizontal * s;
      p.vy = dirY + (up + Math.random() * up * 0.6) * s * 0.6;
      p.vz = dirZ + Math.sin(a) * horizontal * s + Math.abs(dirZ) * Math.random() * 0.4;
      p.maxLife = life * (1 - lifeVar * 0.5 + Math.random() * lifeVar);
      p.life = p.maxLife;
      p.size0 = size * (0.65 + Math.random() * 0.7);
      p.size1 = sizeEnd;
      p.gravity = gravity;
      p.drag = drag;
      p.r = c.r;
      p.g = c.g;
      p.b = c.b;
      this.colors[i * 3] = c.r;
      this.colors[i * 3 + 1] = c.g;
      this.colors[i * 3 + 2] = c.b;
    }
  }

  burst({ x, y, z, color, count = 14, power = 1, life = 0.5, size = 0.6, up = 1.8, gravity = -6, spread = 1, dirZ = 0 }) {
    this.emit({ x, y, z, color, count, speed: 3.2 * power, spread, up, life, size, gravity, dirZ });
  }

  coinBurst(x, y, z) {
    this.emit({ x, y, z, count: 7, color: '#ffe6a1', speed: 2.6, spread: 1, up: 1.2, life: 0.36, size: 0.42, gravity: -3, dirZ: 1.2 });
    this.emit({ x, y, z, count: 3, color: '#8af4e6', speed: 1.8, spread: 1, up: 0.8, life: 0.3, size: 0.32, gravity: 0, dirZ: 1.4 });
  }

  dust(x, y, z, color = '#b39aa8', count = 7, power = 1) {
    this.emit({ x, y: y + 0.08, z, count, color, speed: 1.6 * power, spread: 1.2, up: 0.55, life: 0.52, size: 0.55, sizeEnd: 0.15, gravity: -0.8, drag: 2.4, dirZ: 1.8 });
  }

  slideSparks(x, z) {
    this.emit({ x, y: 0.12, z: z + 0.3, count: 4, color: '#ffd58a', speed: 2.2, spread: 0.8, up: 1.1, life: 0.32, size: 0.36, gravity: -8, drag: 1.2, dirZ: 2.4 });
  }

  shieldBreak(x, y, z) {
    this.emit({ x, y, z, count: 26, color: '#ffd27a', speed: 5.2, spread: 1.3, up: 1.4, life: 0.55, size: 0.62, gravity: -4, drag: 1.4 });
    this.emit({ x, y, z, count: 12, color: '#ffffff', speed: 3.6, spread: 1.2, up: 1.2, life: 0.35, size: 0.5, gravity: -2, drag: 1.2 });
  }

  crash(x, y, z) {
    this.emit({ x, y, z, count: 22, color: '#ffb16e', speed: 4.6, spread: 1.3, up: 1.8, life: 0.6, size: 0.62, gravity: -9 });
    this.emit({ x, y: y - 0.4, z, count: 16, color: '#c7b5d9', speed: 3.4, spread: 1.4, up: 0.8, life: 0.8, size: 0.9, sizeEnd: 0.2, gravity: -1.2, drag: 2.2, dirZ: 1.2 });
  }

  powerupBurst(x, y, z, color) {
    this.emit({ x, y, z, count: 20, color, speed: 3.8, spread: 1.3, up: 1.6, life: 0.55, size: 0.58, gravity: -2.5 });
    this.emit({ x, y, z, count: 8, color: '#ffffff', speed: 2.6, spread: 1.2, up: 1.2, life: 0.38, size: 0.42, gravity: -1 });
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      const p = this.data[i];
      if (!p.active) continue;
      any = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        this.positions[i * 3 + 1] = 9999;
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * dt;
      p.vz *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = 1 - p.life / p.maxLife;
      const fade = Math.min(1, (p.life / p.maxLife) * 2.4);
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.sizes[i] = p.size0 + (p.size1 - p.size0) * k;
      this.alphas[i] = fade;
    }
    this.activeCount = any ? 1 : 0;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = any;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }

  clear() {
    for (let i = 0; i < this.max; i++) {
      this.data[i].active = false;
      this.alphas[i] = 0;
      this.sizes[i] = 0;
      this.positions[i * 3 + 1] = 9999;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }
}
