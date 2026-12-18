import * as THREE from 'three';
import {
  LANES, BASE_SPEED, MAX_SPEED, GRAVITY, JUMP_V, SLIDE_TIME, LOW_CLEAR, COIN_SCORE, SPAWN_Z, HIT_Z,
  POWERUPS, UPGRADES, speedAt, difficultyAt, powerDuration,
} from './config.js';
import { World } from './world.js';
import { Runner } from './runner.js';
import { Particles } from './particles.js';
import { createObstacle, createGateObstacle, createCoinObject, createPowerupObject } from './obstacles.js';
import { PatternGenerator } from './patterns.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = Math.PI / 180;

const HIT_RADIUS = { low: 1.02, gate: 1.0, pillar: 1.02 };

export class Game {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a1b38);
    this.scene.fog = new THREE.Fog(0xdd8a72, 42, 150);

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
    this.camLook = new THREE.Vector3(0, 1.05, -5);
    this.camRoll = 0;
    this.camShake = 0;
    this.camIntro = 0;
    this.currentFov = 60;
    this.baseFov = 60;
    this.menuFov = 52;

    this.world = new World(this.scene, this.renderer);
    this.runner = new Runner(this.scene);
    this.particles = new Particles(this.scene, 260);

    this.pools = { low: [], gate: [], gateAll: [], pillar: [], coin: [], magnet: [], shield: [], double: [] };
    this.activeObstacles = [];
    this.activeCoins = [];
    this.activePowerups = [];

    this.upgrades = { magnet: 0, shield: 0, double: 0 };
    this.player = this._makePlayer();
    this.mode = 'menu';

    // 跑局数据
    this.score = 0;
    this.distance = 0;
    this.runCoins = 0;
    this.runPowerups = 0;
    this.elapsed = 0;
    this.speed = BASE_SPEED;
    this.nextMilestone = 500;
    this.spawnCursor = -42;
    this.generator = new PatternGenerator(Math.random);
    this.dyingT = 0;
    this.overSent = false;
    this.deathCause = null;
    this.deathKnockX = 0;
    this.deathTargetX = 0;
    this.slideFxTimer = 0;
    this.lastPatternType = null;

    // 菜单数据
    this.menuCursor = -10;
    this.menuTrailIdx = 0;

    // 性能统计与调试
    this.debugAutoSpawn = true;
    this.fps = 60;
    this.frameCount = 0;
    this.fpsTimer = 0;
    this.lastTime = performance.now();

    this._resize();
    window.addEventListener('resize', () => this._resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._resize(), 120));

    this._tick = this._tick.bind(this);
    this.enterMenu();
    requestAnimationFrame(this._tick);
  }

  _makePlayer() {
    return {
      lane: 1,
      x: 0,
      z: 0,
      y: 0,
      vy: 0,
      vx: 0,
      grounded: true,
      sliding: false,
      slideTimer: 0,
      fastFall: false,
      invuln: 0,
      shieldTime: 0,
      magnetTime: 0,
      doubleTime: 0,
      shieldTotal: 0,
      magnetTotal: 0,
      doubleTotal: 0,
    };
  }

  // ---------------- 尺寸与视场 ----------------

  _calcBaseFov(aspect) {
    if (aspect < 0.85) {
      const v = (2 * Math.atan(Math.tan(23 * rad) / aspect)) / rad;
      return clamp(v, 56, 84);
    }
    return clamp(54 - (aspect - 0.85) * 7, 45, 54);
  }

  _calcMenuFov(aspect) {
    if (aspect < 0.85) {
      const v = (2 * Math.atan(Math.tan(19 * rad) / aspect)) / rad;
      return clamp(v, 50, 74);
    }
    return clamp(54 - (aspect - 0.85) * 5, 46, 54);
  }

  _resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.baseFov = this._calcBaseFov(aspect);
    this.menuFov = this._calcMenuFov(aspect);
    this.currentFov = this.mode === 'menu' ? this.menuFov : this.baseFov;
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();
  }

  // ---------------- 状态切换 ----------------

  enterMenu() {
    this.mode = 'menu';
    this._clearObjects();
    this.player = this._makePlayer();
    this.score = 0;
    this.distance = 0;
    this.runCoins = 0;
    this.runPowerups = 0;
    this.elapsed = 0;
    this.deathCause = null;
    this.speed = 8.6;
    this.runner.reset(0, 0);
    this.runner.setMode('menu');
    this.menuCursor = -10;
    this.menuTrailIdx = 0;
    this._fillMenuCoins();
    this.camShake = 0;
    this.camRoll = 0;
    this.camIntro = 0;
    const target = this._cameraTargets();
    this.camera.position.set(target.px, target.py, target.pz);
    this.camLook.set(target.lx, target.ly, target.lz);
    this.currentFov = target.fov;
    this.camera.fov = target.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.camLook);
    this.hooks.audio?.setScene('menu');
    this.hooks.onHud?.(this._hudSnapshot());
  }

  startRun() {
    this.mode = 'playing';
    this._clearObjects();
    this.player = this._makePlayer();
    this.score = 0;
    this.distance = 0;
    this.runCoins = 0;
    this.runPowerups = 0;
    this.elapsed = 0;
    this.speed = speedAt(0);
    this.nextMilestone = 500;
    this.spawnCursor = -42;
    this.generator.reset();
    this.dyingT = 0;
    this.overSent = false;
    this.deathCause = null;
    this.deathKnockX = 0;
    this.deathTargetX = 0;
    this.slideFxTimer = 0;
    this.camShake = 0;
    this.camRoll = 0;
    this.camIntro = 0.85;
    this.runner.reset(0, 0);
    this.runner.setMode('run');
    this.hooks.audio?.setScene('game');

    // 开局引导灵珠
    for (let i = 0; i < 12; i++) this._spawnCoinAt(1, -7 - i * 2.0, 1.05);

    this.debugAutoSpawn = true;
    let guard = 0;
    while (this.spawnCursor > SPAWN_Z && guard++ < 10) this._spawnNextPattern();
    this._emitHud();
  }

  pause() {
    if (this.mode !== 'playing') return false;
    this.mode = 'paused';
    this.hooks.audio?.setScene('paused');
    return true;
  }

  resume() {
    if (this.mode !== 'paused') return false;
    this.mode = 'playing';
    this.lastTime = performance.now();
    this.hooks.audio?.setScene('game');
    return true;
  }

  // 返回主界面；若来自暂停中的一局，返回本局结算数据
  quitToMenu() {
    let summary = null;
    if (this.mode === 'playing' || this.mode === 'paused') summary = this.getRunSummary();
    this.enterMenu();
    return summary;
  }

  setUpgrades(upgrades) {
    this.upgrades = {
      magnet: clamp(Number(upgrades?.magnet) || 0, 0, 5),
      shield: clamp(Number(upgrades?.shield) || 0, 0, 5),
      double: clamp(Number(upgrades?.double) || 0, 0, 5),
    };
  }

  getRunSummary() {
    return {
      score: Math.floor(this.score),
      distance: Math.floor(this.distance),
      coins: this.runCoins,
      powerups: this.runPowerups,
      cause: this.deathCause,
      duration: this.elapsed,
    };
  }

  _hudSnapshot() {
    const p = this.player;
    return {
      score: Math.floor(this.score),
      distance: Math.floor(this.distance),
      coins: this.runCoins,
      mult: p.doubleTime > 0 ? 2 : 1,
      powerups: { magnet: p.magnetTime, shield: p.shieldTime, double: p.doubleTime },
      totals: { magnet: p.magnetTotal, shield: p.shieldTotal, double: p.doubleTotal },
    };
  }

  _emitHud() {
    this.hooks.onHud?.(this._hudSnapshot());
  }

  // ---------------- 对象池 ----------------

  _acquireObstacle(poolKey) {
    let g = this.pools[poolKey].pop();
    if (!g) {
      g = poolKey === 'gateAll' ? createGateObstacle(true) : createObstacle(poolKey);
      this.scene.add(g);
    }
    g.visible = true;
    g.position.y = 0;
    g.rotation.set(0, 0, 0);
    g.scale.set(1, 1, 1);
    return g;
  }

  _releaseObstacle(o) {
    o.group.visible = false;
    this.pools[o.poolKey].push(o.group);
  }

  _acquireCoin() {
    let g = this.pools.coin.pop();
    if (!g) {
      g = createCoinObject();
      this.scene.add(g);
    }
    g.visible = true;
    g.rotation.set(0, 0, 0);
    g.scale.set(1, 1, 1);
    return g;
  }

  _releaseCoin(c) {
    c.group.visible = false;
    this.pools.coin.push(c.group);
  }

  _acquirePowerup(type) {
    let g = this.pools[type].pop();
    if (!g) {
      g = createPowerupObject(type);
      this.scene.add(g);
    }
    g.visible = true;
    g.scale.set(1, 1, 1);
    return g;
  }

  _releasePowerup(u) {
    u.group.visible = false;
    this.pools[u.type].push(u.group);
  }

  _clearObjects() {
    for (const o of this.activeObstacles) this._releaseObstacle(o);
    for (const c of this.activeCoins) this._releaseCoin(c);
    for (const u of this.activePowerups) this._releasePowerup(u);
    this.activeObstacles.length = 0;
    this.activeCoins.length = 0;
    this.activePowerups.length = 0;
    this.particles.clear();
  }

  _spawnObstacleAt(o, baseZ) {
    const poolKey = o.kind === 'gate' && o.all ? 'gateAll' : o.kind;
    const group = this._acquireObstacle(poolKey);
    const x = o.all ? 0 : LANES[o.lane];
    const z = baseZ - o.dz;
    group.position.set(x, 0, z);
    const obs = {
      group,
      poolKey,
      kind: o.kind,
      lane: o.lane,
      all: Boolean(o.all),
      x,
      z,
      prevZ: z,
      broken: false,
      brokenT: 0,
      spin: 0,
      vx: 0,
      vy: 0,
    };
    this.activeObstacles.push(obs);
    return obs;
  }

  _spawnCoinAt(lane, z, y = 1.05) {
    const group = this._acquireCoin();
    const x = LANES[lane];
    group.position.set(x, y, z);
    const c = {
      group,
      lane,
      x,
      y,
      z,
      prevZ: z,
      phase: Math.random() * Math.PI * 2,
      magnetized: false,
      wx: 0,
      wy: 0,
      wz: 0,
    };
    this.activeCoins.push(c);
    return c;
  }

  _spawnPowerupAt(type, lane, z) {
    const group = this._acquirePowerup(type);
    const x = LANES[lane];
    group.position.set(x, 1.28, z);
    const u = { group, type, lane, x, z, prevZ: z, phase: Math.random() * Math.PI * 2 };
    this.activePowerups.push(u);
    return u;
  }

  _spawnNextPattern() {
    const pat = this.generator.next({
      distance: this.distance,
      speed: this.speed,
      difficulty: difficultyAt(this.distance),
    });
    const baseZ = this.spawnCursor;
    for (const o of pat.obstacles) this._spawnObstacleAt(o, baseZ);
    for (const c of pat.coins) this._spawnCoinAt(c.lane, baseZ - c.dz, c.y);
    if (pat.powerup) this._spawnPowerupAt(pat.powerup.type, pat.powerup.lane, baseZ - pat.powerup.dz);
    this.spawnCursor = baseZ - (pat.length + pat.gap);
    this.lastPatternType = pat.type;
    return pat;
  }

  _fillMenuCoins() {
    let guard = 0;
    while (this.menuCursor > -96 && guard++ < 12) {
      const baseZ = this.menuCursor - 4;
      const idx = this.menuTrailIdx++ % 3;
      if (idx === 1) {
        const seq = [0, 1, 1, 0, 1, 1, 2, 2];
        seq.forEach((lane, i) => this._spawnCoinAt(lane, baseZ - i * 2, 1.05 + (i === 3 || i === 4 ? 0.25 : 0)));
      } else {
        for (let i = 0; i < 6; i++) this._spawnCoinAt(1, baseZ - i * 2, 1.05);
      }
      this.menuCursor -= 19;
    }
  }

  // ---------------- 操作输入 ----------------

  input(action) {
    if (this.mode !== 'playing') return false;
    const p = this.player;
    if (action === 'left' || action === 'right') {
      const dir = action === 'left' ? -1 : 1;
      const next = clamp(p.lane + dir, 0, 2);
      if (next === p.lane) return false;
      p.lane = next;
      this.hooks.audio?.sfx('lane', { dir });
      this.hooks.haptic?.(6);
      this.hooks.onInput?.(action);
      return true;
    }
    if (action === 'up') {
      if (!p.grounded) return false;
      p.sliding = false;
      p.slideTimer = 0;
      p.grounded = false;
      p.fastFall = false;
      p.vy = JUMP_V;
      this._sfx('jump');
      this._haptic(10);
      this.particles.dust(p.x, 0, 0.25, '#d9c2d2', 5, 0.8);
      this.hooks.onInput?.(action);
      return true;
    }
    if (action === 'down') {
      if (!p.grounded) {
        p.vy = Math.min(p.vy, -25);
        p.fastFall = true;
        this._haptic(8);
        this.hooks.onInput?.(action);
        return true;
      }
      const wasSliding = p.sliding;
      p.sliding = true;
      p.slideTimer = SLIDE_TIME;
      if (!wasSliding) {
        this._sfx('slide');
        this._haptic(10);
        this.particles.dust(p.x, 0, 0.35, '#d7bfd0', 7, 1.1);
        this.slideFxTimer = 0;
      }
      this.hooks.onInput?.(action);
      return true;
    }
    return false;
  }

  _sfx(name, opt) {
    this.hooks.audio?.sfx(name, opt);
  }

  _haptic(pattern) {
    this.hooks.haptic?.(pattern);
  }

  // ---------------- 帧循环 ----------------

  _tick(now) {
    requestAnimationFrame(this._tick);
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);

    this.frameCount++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.frameCount / this.fpsTimer);
      this.frameCount = 0;
      this.fpsTimer = 0;
    }

    if (dt > 0) {
      switch (this.mode) {
        case 'menu':
          this._updateMenu(dt);
          this._updateCamera(dt);
          break;
        case 'playing':
          this._updatePlaying(dt);
          this._updateCamera(dt);
          break;
        case 'dying':
          this._updateDying(dt);
          this._updateCamera(dt);
          break;
        case 'gameover':
          this._updateGameOverScene(dt);
          this._updateCamera(dt);
          break;
        case 'paused':
        default:
          break;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  _updateMenu(dt) {
    const speed = 8.6;
    const move = speed * dt;
    this.menuCursor += move;
    this._fillMenuCoins();
    this.world.update(dt, move, speed);
    this.runner.setMode('menu');
    this.runner.update(dt, {
      mode: 'menu',
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      speed,
      grounded: true,
      sliding: false,
      invuln: 0,
      shieldTime: 0,
      magnetTime: 0,
      doubleTime: 0,
    });
    this._updateCoins(dt, move, true);
    this.particles.update(dt);
  }

  _updatePlaying(dt) {
    const p = this.player;
    this.elapsed += dt;

    // 计时器
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    for (const key of ['shieldTime', 'magnetTime', 'doubleTime']) {
      if (p[key] > 0) {
        p[key] = Math.max(0, p[key] - dt);
        if (p[key] === 0) p[`${key.replace('Time', 'Total')}`] = 0;
      }
    }

    // 横向换道
    const targetX = LANES[p.lane];
    const prevX = p.x;
    p.x += (targetX - p.x) * (1 - Math.exp(-18 * dt));
    if (Math.abs(targetX - p.x) < 0.002) p.x = targetX;
    const rawVx = (p.x - prevX) / Math.max(dt, 1e-4);
    p.vx += (rawVx - p.vx) * (1 - Math.exp(-16 * dt));

    // 纵向跳跃与翻滚
    if (!p.grounded) {
      p.vy -= GRAVITY * dt;
      p.y += p.vy * dt;
      if (p.y <= 0) {
        p.y = 0;
        p.vy = 0;
        p.grounded = true;
        this._onLand();
      }
    } else if (p.sliding) {
      p.slideTimer -= dt;
      if (p.slideTimer <= 0) {
        p.sliding = false;
        p.slideTimer = 0;
      }
      this.slideFxTimer -= dt;
      if (this.slideFxTimer <= 0) {
        this.particles.slideSparks(p.x, 0.45);
        this.slideFxTimer = 0.06;
      }
    }

    // 位移与得分
    this.speed = speedAt(this.distance);
    const move = this.speed * dt;
    this.distance += move;
    const mult = p.doubleTime > 0 ? 2 : 1;
    this.score += move * mult;

    while (this.distance >= this.nextMilestone) {
      const m = this.nextMilestone;
      this.nextMilestone += 500;
      this.hooks.onMilestone?.(m);
      this._sfx('milestone');
    }

    this.world.update(dt, move, this.speed);

    // 生成前方图案
    this.spawnCursor += move;
    if (this.debugAutoSpawn) {
      let guard = 0;
      while (this.spawnCursor > SPAWN_Z && guard++ < 10) this._spawnNextPattern();
    }

    // 更新障碍并判定碰撞
    this._updateObstacles(dt, move);
    if (this.mode !== 'playing') return;

    // 灵珠与道具
    this._updateCoins(dt, move, false);
    this._updatePowerups(dt, move);
    if (this.mode !== 'playing') return;

    this.runner.setMode('run');
    this.runner.update(dt, {
      mode: 'run',
      x: p.x,
      y: p.y,
      z: p.z,
      vx: p.vx,
      vy: p.vy,
      speed: this.speed,
      grounded: p.grounded,
      sliding: p.sliding,
      invuln: p.invuln,
      shieldTime: p.shieldTime,
      magnetTime: p.magnetTime,
      doubleTime: p.doubleTime,
    });

    this.particles.update(dt);
    this._emitHud();
  }

  _onLand() {
    const p = this.player;
    this.particles.dust(p.x, 0, 0.2, '#d6bfd0', 6, 0.9);
    if (p.fastFall) {
      p.fastFall = false;
      p.sliding = true;
      p.slideTimer = SLIDE_TIME;
      this.slideFxTimer = 0;
      this._sfx('slide');
      this._haptic(10);
    } else {
      this._sfx('land');
    }
  }

  _updateObstacles(dt, move) {
    const arr = this.activeObstacles;
    for (let i = arr.length - 1; i >= 0; i--) {
      const o = arr[i];
      if (o.broken) {
        o.brokenT += dt;
        o.z += move;
        o.vy -= 26 * dt;
        o.group.position.y = Math.max(0, o.group.position.y + o.vy * dt);
        o.group.position.x += o.vx * dt;
        o.group.position.z = o.z;
        o.group.rotation.x += o.spin * dt;
        o.group.rotation.z += o.spin * 0.7 * dt;
        if (o.z > 9 || o.brokenT > 1.3) {
          this._releaseObstacle(o);
          arr.splice(i, 1);
        }
        continue;
      }
      o.prevZ = o.z;
      o.z += move;
      o.group.position.z = o.z;
      if (o.prevZ < HIT_Z && o.z >= HIT_Z) {
        if (this._collides(o)) {
          this._handleObstacleHit(o);
          if (this.mode !== 'playing') return;
        }
      }
      if (o.z > 8) {
        this._releaseObstacle(o);
        arr.splice(i, 1);
      }
    }
  }

  _collides(o) {
    const p = this.player;
    if (p.invuln > 0) return false;
    if (o.kind === 'gate') {
      if (o.all) return !(p.sliding && p.grounded);
      if (Math.abs(p.x - o.x) > HIT_RADIUS.gate) return false;
      return !(p.sliding && p.grounded);
    }
    if (Math.abs(p.x - o.x) > HIT_RADIUS[o.kind]) return false;
    if (o.kind === 'low') return p.y < LOW_CLEAR;
    return true; // pillar
  }

  _handleObstacleHit(o) {
    const p = this.player;
    if (p.shieldTime > 0) {
      // 金钟护体：击碎障碍并进入短暂无敌
      p.shieldTime = 0;
      p.shieldTotal = 0;
      p.invuln = 1.25;
      o.broken = true;
      o.brokenT = 0;
      o.vy = 7.6;
      o.vx = (o.x >= p.x ? 1 : -1) * (1.4 + Math.random() * 1.2) + p.vx * 0.1;
      o.spin = (o.x >= p.x ? 1 : -1) * (3.4 + Math.random() * 2.2);
      this.particles.shieldBreak(p.x, p.y + 1.05, 0.35);
      this.particles.emit({ x: o.x, y: 1.0, z: 0.3, count: 14, color: '#ffd27a', speed: 4.5, spread: 1.2, up: 1.5, life: 0.5, size: 0.58, gravity: -5 });
      this.camShake = Math.max(this.camShake, 0.45);
      this._sfx('shield-break');
      this._haptic([18, 30, 48]);
      this.hooks.flash?.('gold');
      this.hooks.onShieldBreak?.();
      return;
    }
    this._crash(o);
  }

  _crash(o) {
    const p = this.player;
    this.mode = 'dying';
    this.dyingT = 0;
    this.overSent = false;
    this.deathCause = o.kind;
    this.deathKnockX = o.x <= 0.01 ? -1 : 1;
    if (o.x === 0) this.deathKnockX = p.x <= 0 ? -1 : 1;
    this.deathTargetX = clamp(p.x + this.deathKnockX * 0.55, -3.1, 3.1);
    p.sliding = false;
    p.slideTimer = 0;
    p.grounded = true;
    p.vy = 0;
    p.y = 0;
    p.fastFall = false;
    this.camShake = 0.85;
    this.particles.crash(p.x, 1.0, 0.35);
    this._sfx('hit');
    this._haptic([35, 45, 80]);
    this.hooks.flash?.('hit');
    this.hooks.onCrash?.();
  }

  _updateCoins(dt, move, menuMode) {
    const p = this.player;
    const arr = this.activeCoins;
    const magnetOn = !menuMode && p.magnetTime > 0;

    for (let i = arr.length - 1; i >= 0; i--) {
      const c = arr[i];
      c.prevZ = c.z;
      if (!c.magnetized) c.z += move;

      if (magnetOn && !c.magnetized && c.z > -18 && c.z < 1.8) {
        c.magnetized = true;
        c.wx = c.x;
        c.wy = c.y;
        c.wz = c.z;
      }

      if (c.magnetized) {
        const tx = p.x;
        const ty = p.y + 0.95;
        const tz = 0.18;
        const k = 1 - Math.exp(-8.5 * dt);
        c.wx += (tx - c.wx) * k;
        c.wy += (ty - c.wy) * k;
        c.wz += (tz - c.wz) * k;
        c.group.position.set(c.wx, c.wy, c.wz);
        const dx = tx - c.wx;
        const dy = ty - c.wy;
        const dz = tz - c.wz;
        if (dx * dx + dy * dy + dz * dz < 0.72) {
          this._collectCoin(c, i, menuMode);
          continue;
        }
      } else {
        const bob = Math.sin(this.world.time * 3.2 + c.phase) * 0.075;
        c.group.position.set(c.x, c.y + bob, c.z);
        if (c.prevZ < 0.15 && c.z >= 0.15) {
          const pyCenter = (p.y || 0) + (p.sliding ? 0.45 : 0.95);
          if (Math.abs(c.x - p.x) < 0.95 && Math.abs(c.y + bob - pyCenter) < 1.15) {
            this._collectCoin(c, i, menuMode);
            continue;
          }
        }
      }

      c.group.rotation.y += dt * 3.2;
      const pulse = 1 + Math.sin(this.world.time * 5 + c.phase) * 0.08;
      c.group.scale.setScalar(pulse);

      if (c.z > 8) {
        this._releaseCoin(c);
        arr.splice(i, 1);
      }
    }
  }

  _collectCoin(c, i, menuMode) {
    if (menuMode) {
      this.particles.coinBurst(c.group.position.x, c.group.position.y, Math.min(c.group.position.z, 0.4));
    } else {
      const p = this.player;
      const mult = p.doubleTime > 0 ? 2 : 1;
      this.runCoins++;
      this.score += COIN_SCORE * mult;
      this.particles.coinBurst(p.x, (p.y || 0) + (p.sliding ? 0.6 : 1.05), 0.4);
      this._sfx('coin');
      if (this.runCoins % 10 === 0) this._haptic(6);
    }
    this._releaseCoin(c);
    this.activeCoins.splice(i, 1);
  }

  _updatePowerups(dt, move) {
    const p = this.player;
    const arr = this.activePowerups;
    for (let i = arr.length - 1; i >= 0; i--) {
      const u = arr[i];
      u.prevZ = u.z;
      u.z += move;
      const bob = Math.sin(this.world.time * 2.4 + u.phase) * 0.12;
      u.group.position.set(u.x, 1.28 + bob, u.z);
      const ud = u.group.userData;
      if (ud.ring) {
        ud.ring.rotation.z += dt * 1.9;
        ud.ring.rotation.y += dt * 0.9;
      }
      if (ud.icon) {
        ud.icon.rotation.y = Math.sin(this.world.time * 1.7 + u.phase) * 0.55;
        ud.icon.position.y = Math.sin(this.world.time * 3.1 + u.phase) * 0.05;
      }
      if (ud.halo) {
        const hs = 1 + Math.sin(this.world.time * 4 + u.phase) * 0.14;
        ud.halo.scale.set(hs, hs, hs);
        ud.halo.material.opacity = 0.42 + Math.sin(this.world.time * 4 + u.phase) * 0.15;
      }
      if (u.prevZ < 0.2 && u.z >= 0.2) {
        if (Math.abs(p.x - u.x) < 1.08) {
          this._collectPowerup(u, i);
          continue;
        }
      }
      if (u.z > 7) {
        this._releasePowerup(u);
        arr.splice(i, 1);
      }
    }
  }

  _collectPowerup(u, i) {
    const p = this.player;
    const type = u.type;
    const info = POWERUPS[type];
    const dur = powerDuration(type, this.upgrades[type] || 0);
    p[`${type}Time`] = dur;
    p[`${type}Total`] = dur;
    this.runPowerups++;
    this.particles.powerupBurst(p.x, (p.y || 0) + 1.1, 0.3, info.color);
    this._sfx('powerup');
    this._haptic([12, 24, 14]);
    this.hooks.flash?.(type);
    this.hooks.onPowerup?.(type, info);
    this._releasePowerup(u);
    this.activePowerups.splice(i, 1);
    this._emitHud();
  }

  _updateDying(dt) {
    this.dyingT += dt;
    const p = this.player;
    this.speed *= Math.exp(-6.2 * dt);
    if (this.speed < 0.2) this.speed = 0;
    const move = this.speed * dt;

    const k = 1 - Math.exp(-7.5 * dt);
    p.z += (2.2 - p.z) * k;
    p.x += (this.deathTargetX - p.x) * k;

    this.world.update(dt, move, this.speed);

    for (let i = this.activeObstacles.length - 1; i >= 0; i--) {
      const o = this.activeObstacles[i];
      o.z += move;
      o.group.position.z = o.z;
      if (o.broken) {
        o.brokenT += dt;
        o.vy -= 26 * dt;
        o.group.position.y = Math.max(0, o.group.position.y + o.vy * dt);
        o.group.position.x += o.vx * dt;
        o.group.rotation.x += o.spin * dt;
        o.group.rotation.z += o.spin * 0.7 * dt;
      }
      if (o.z > 9) {
        this._releaseObstacle(o);
        this.activeObstacles.splice(i, 1);
      }
    }
    for (let i = this.activeCoins.length - 1; i >= 0; i--) {
      const c = this.activeCoins[i];
      if (c.magnetized) continue;
      c.z += move;
      c.group.position.z = c.z;
      c.group.rotation.y += dt * 3.2;
      if (c.z > 8) {
        this._releaseCoin(c);
        this.activeCoins.splice(i, 1);
      }
    }
    for (let i = this.activePowerups.length - 1; i >= 0; i--) {
      const u = this.activePowerups[i];
      u.z += move;
      u.group.position.z = u.z;
      if (u.z > 7) {
        this._releasePowerup(u);
        this.activePowerups.splice(i, 1);
      }
    }

    this.runner.update(dt, {
      mode: 'dying',
      x: p.x,
      y: p.y,
      z: p.z,
      vx: 0,
      vy: 0,
      speed: 0,
      grounded: true,
      sliding: false,
      invuln: 0,
      shieldTime: 0,
      magnetTime: 0,
      doubleTime: 0,
    });
    this.particles.update(dt);

    if (this.dyingT >= 0.98 && !this.overSent) {
      this.overSent = true;
      this.mode = 'gameover';
      this.runner.setMode('dead');
      this._sfx('gameover');
      this.hooks.onGameOver?.(this.getRunSummary());
    }
  }

  _updateGameOverScene(dt) {
    const p = this.player;
    this.particles.update(dt);
    this.runner.update(dt, {
      mode: 'dead',
      x: p.x,
      y: p.y,
      z: p.z,
      vx: 0,
      vy: 0,
      speed: 0,
      grounded: true,
      sliding: false,
      invuln: 0,
      shieldTime: 0,
      magnetTime: 0,
      doubleTime: 0,
    });
  }

  // ---------------- 相机 ----------------

  _cameraTargets() {
    const aspect = this.camera.aspect;
    const narrow = aspect < 0.85;
    const p = this.player;
    const t = this.world.time;
    if (this.mode === 'menu') {
      if (narrow) {
        return {
          px: 1.3 + Math.sin(t * 0.22) * 0.42,
          py: 2.58 + Math.sin(t * 0.35) * 0.08,
          pz: 8.4,
          lx: 0.1,
          ly: 1.05,
          lz: -5.2,
          fov: this.menuFov,
          roll: Math.sin(t * 0.16) * 0.012,
        };
      }
      return {
        px: 1.8 + Math.sin(t * 0.22) * 0.55,
        py: 2.72,
        pz: 7.9,
        lx: 0.15,
        ly: 1.25,
        lz: -6.0,
        fov: this.menuFov,
        roll: 0,
      };
    }
    const dying = this.mode === 'dying' || this.mode === 'gameover';
    const speedK = clamp((this.speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED), 0, 1.15);
    const dyingT = dying ? Math.min(0.85, this.dyingT * 0.9) : 0;
    if (narrow) {
      return {
        px: p.x * 0.48,
        py: 3.2 + (p.y || 0) * 0.16,
        pz: 6.7 + dyingT,
        lx: p.x * 0.6,
        ly: 1.08 + (p.y || 0) * 0.18,
        lz: -8.0,
        fov: this.baseFov + speedK * 3.5 - (dying ? 3 : 0),
        roll: clamp(-(p.vx || 0) * 0.014, -0.08, 0.08),
      };
    }
    return {
      px: p.x * 0.46,
      py: 3.25 + (p.y || 0) * 0.16,
      pz: 6.7 + dyingT,
      lx: p.x * 0.6,
      ly: 1.05 + (p.y || 0) * 0.18,
      lz: -8.5,
      fov: this.baseFov + speedK * 3.5 - (dying ? 3 : 0),
      roll: clamp(-(p.vx || 0) * 0.014, -0.08, 0.08),
    };
  }

  _updateCamera(dt) {
    const target = this._cameraTargets();
    const intro = this.camIntro > 0;
    if (intro) this.camIntro = Math.max(0, this.camIntro - dt);
    const posSpeed = this.mode === 'menu' ? 2.4 : intro ? 5.5 : 12;
    const lookSpeed = this.mode === 'menu' ? 2.8 : intro ? 6 : 14;
    const pk = 1 - Math.exp(-posSpeed * dt);
    const lk = 1 - Math.exp(-lookSpeed * dt);
    this.camera.position.x += (target.px - this.camera.position.x) * pk;
    this.camera.position.y += (target.py - this.camera.position.y) * pk;
    this.camera.position.z += (target.pz - this.camera.position.z) * pk;
    this.camLook.x += (target.lx - this.camLook.x) * lk;
    this.camLook.y += (target.ly - this.camLook.y) * lk;
    this.camLook.z += (target.lz - this.camLook.z) * lk;
    this.camRoll += (target.roll - this.camRoll) * (1 - Math.exp(-8 * dt));

    this.currentFov += (target.fov - this.currentFov) * (1 - Math.exp(-4.5 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.camLook);
    this.camera.rotateZ(this.camRoll);

    if (this.camShake > 0.002) {
      const s = this.camShake;
      this.camera.position.x += (Math.random() - 0.5) * s * 0.6;
      this.camera.position.y += (Math.random() - 0.5) * s * 0.5;
      this.camera.position.z += (Math.random() - 0.5) * s * 0.3;
      this.camera.rotation.z += (Math.random() - 0.5) * s * 0.07;
      this.camShake *= Math.exp(-5.2 * dt);
    } else {
      this.camShake = 0;
    }
  }

  // ---------------- 调试接口（由 main 仅在 ?debug=1 时暴露） ----------------

  createDebugApi() {
    const game = this;
    return {
      get mode() { return game.mode; },
      get fps() { return game.fps; },
      getState() {
        const p = game.player;
        return {
          mode: game.mode,
          fps: game.fps,
          score: game.score,
          distance: game.distance,
          coins: game.runCoins,
          speed: game.speed,
          lane: p.lane,
          x: p.x,
          y: p.y,
          z: p.z,
          vy: p.vy,
          grounded: p.grounded,
          sliding: p.sliding,
          slideTimer: p.slideTimer,
          invuln: p.invuln,
          shieldTime: p.shieldTime,
          magnetTime: p.magnetTime,
          doubleTime: p.doubleTime,
          spawnCursor: game.spawnCursor,
          activeObstacles: game.activeObstacles.map((o) => ({ kind: o.kind, lane: o.lane, all: o.all, x: o.x, z: o.z, broken: o.broken })),
          activeCoins: game.activeCoins.length,
          activePowerups: game.activePowerups.map((u) => ({ type: u.type, lane: u.lane, x: u.x, z: u.z })),
          lastPatternType: game.lastPatternType,
          cam: { x: game.camera.position.x, y: game.camera.position.y, z: game.camera.position.z, fov: game.camera.fov },
        };
      },
      input(action) { return game.input(action); },
      spawnObstacle({ kind = 'low', lane = 1, all = false, dz = 7 } = {}) {
        return game._spawnObstacleAt({ kind, lane, all, dz }, 0);
      },
      spawnCoin({ lane = 1, dz = 5, y = 1.05 } = {}) {
        return game._spawnCoinAt(lane, -dz, y);
      },
      spawnPowerup({ type = 'shield', lane = 1, dz = 6 } = {}) {
        return game._spawnPowerupAt(type, lane, -dz);
      },
      clearAhead() {
        game._clearObjects();
      },
      setAutoSpawn(v) { game.debugAutoSpawn = Boolean(v); },
      setPlayer(patch = {}) {
        Object.assign(game.player, patch);
      },
      setRun(patch = {}) {
        Object.assign(game, patch);
      },
      clearPowerups() {
        const p = game.player;
        p.shieldTime = p.magnetTime = p.doubleTime = 0;
        p.shieldTotal = p.magnetTotal = p.doubleTotal = 0;
      },
      forceMenu() { game.enterMenu(); },
    };
  }
}
