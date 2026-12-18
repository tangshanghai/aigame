/*
 * Merge Planet · core gameplay
 * Physics: Matter.js (local vendor/matter.min.js)
 * Loop: aim & drop → merge equal planets → combo scoring → cross the overload line to lose
 */
(function () {
  'use strict';

  if (!window.Matter || !window.PLANET_RADII || !window.GAME_CONFIG) {
    window.PlanetGame = null;
    return;
  }

  var Engine = window.Matter.Engine;
  var Composite = window.Matter.Composite;
  var Bodies = window.Matter.Bodies;
  var Body = window.Matter.Body;
  var Events = window.Matter.Events;
  var Sleeping = window.Matter.Sleeping;
  var RADII = window.PLANET_RADII;
  var INFO = window.PLANET_INFO;
  var CONFIG = window.GAME_CONFIG;
  var WORLD = CONFIG.world;
  var INNER = WORLD.inner;
  var GAMEPLAY = CONFIG.gameplay;
  var PHYSICS = CONFIG.physics;
  var TAU = Math.PI * 2;
  var MAX_TIER = RADII.length - 1;
  var FONT = '"Lilita One", "Arial Black", Impact, sans-serif';

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function framePath(ctx) {
    var rc = WORLD.cornerRadius;
    var fr = rc + 6;
    ctx.beginPath();
    ctx.moveTo(38, 24);
    ctx.lineTo(38, INNER.floor - rc);
    ctx.arc(INNER.left + rc, INNER.floor - rc, fr, Math.PI, Math.PI / 2, true);
    ctx.lineTo(INNER.right - rc, INNER.floor + 6);
    ctx.arc(INNER.right - rc, INNER.floor - rc, fr, Math.PI / 2, 0, true);
    ctx.lineTo(442, 24);
  }

  function interiorPath(ctx) {
    var rc = WORLD.cornerRadius;
    ctx.beginPath();
    ctx.moveTo(44, 24);
    ctx.lineTo(44, INNER.floor - rc);
    ctx.arc(INNER.left + rc, INNER.floor - rc, rc, Math.PI, Math.PI / 2, true);
    ctx.lineTo(INNER.right - rc, INNER.floor);
    ctx.arc(INNER.right - rc, INNER.floor - rc, rc, Math.PI / 2, 0, true);
    ctx.lineTo(436, 24);
    ctx.closePath();
  }

  function rgba(hex, alpha) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  function drawSpark4(ctx, x, y, size, color, alpha, rotation) {
    ctx.save();
    ctx.translate(x, y);
    if (rotation) ctx.rotate(rotation);
    ctx.globalAlpha *= alpha === undefined ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var rr = i % 2 === 0 ? size : size * 0.28;
      var a = -Math.PI / 2 + (i * Math.PI) / 4;
      var px = Math.cos(a) * rr;
      var py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function PlanetGame(canvas, options) {
    options = options || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.art = options.art;
    this.sfx = options.sfx;
    this.hooks = options.hooks || {};
    this.reducedMotion = !!options.reducedMotion;
    this.best = Number(options.best) || 0;

    this.state = 'menu';
    this.time = 0;
    this.score = 0;
    this.startBest = this.best;
    this.combo = 0;
    this.comboExpires = 0;
    this.maxTier = 0;
    this.merges = 0;
    this.drops = 0;
    this.revived = false;
    this.dangerTime = 0;
    this.graceRemaining = 0;

    this.currentTier = null;
    this.nextTier = null;
    this.canDrop = false;
    this.cooldownRemaining = 0;
    this.aimX = WORLD.width / 2;
    this.aiming = false;
    this.pointerId = null;

    this.engine = null;
    this.mergeQueue = [];
    this.acc = 0;
    this._pendingDiscovery = null;
    this._lastSummary = null;

    this.particles = [];
    this.rings = [];
    this.floaters = [];
    this.shake = 0;
    this.flash = 0;
    this.flashX = WORLD.width / 2;
    this.flashY = WORLD.height / 2;
    this.flashSize = 300;

    this._hudDanger = 0;
    this._hudCombo = 0;
    this._hudComboRatio = 0;
    this._chamberStars = this._buildChamberStars();

    this._onCollision = this._onCollisionStart.bind(this);
    this._frame = this._frame.bind(this);
    this._lastFrameTime = 0;
    this._loopRunning = false;

    this._bindInput();
    this._resetEngine();
    // Warm up sprites to avoid a hitch on the first merge
    if (this.art && typeof this.art.warmup === 'function') this.art.warmup();
    this._startLoop();
  }

  /* ------------------------------------------------------------------ */
  /* Lifecycle                                                           */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._resetEngine = function () {
    if (this.engine) {
      try {
        Events.off(this.engine);
        Engine.clear(this.engine);
      } catch (e) {}
    }

    var engine = Engine.create({
      enableSleeping: true,
      positionIterations: PHYSICS.positionIterations,
      velocityIterations: PHYSICS.velocityIterations,
      constraintIterations: PHYSICS.constraintIterations
    });
    engine.gravity.x = 0;
    engine.gravity.y = PHYSICS.gravityY;

    var t = 80;
    var wallOpts = {
      isStatic: true,
      friction: PHYSICS.wallFriction,
      restitution: PHYSICS.wallRestitution,
      label: 'wall'
    };
    var top = -420;
    var floorTop = INNER.floor;
    var wallCenterY = (top + floorTop) / 2;
    var wallHeight = floorTop - top;
    var midX = (INNER.left + INNER.right) / 2;
    var innerWidth = INNER.right - INNER.left;

    Composite.add(engine.world, [
      Bodies.rectangle(INNER.left - t / 2, wallCenterY, t, wallHeight, wallOpts),
      Bodies.rectangle(INNER.right + t / 2, wallCenterY, t, wallHeight, wallOpts),
      Bodies.rectangle(midX, floorTop + t / 2, innerWidth + t * 2, t, wallOpts),
      Bodies.rectangle(midX, top - t / 2, innerWidth + t * 2, t, wallOpts)
    ]);

    Events.on(engine, 'collisionStart', this._onCollision);

    this.engine = engine;
    this.world = engine.world;
    this.mergeQueue = [];
    this.acc = 0;
  };

  PlanetGame.prototype.start = function () {
    this._resetEngine();
    this.state = 'playing';
    this.time = 0;
    this.score = 0;
    this.startBest = this.best;
    this.combo = 0;
    this.comboExpires = 0;
    this.maxTier = 0;
    this.merges = 0;
    this.drops = 0;
    this.revived = false;
    this.dangerTime = 0;
    this.graceRemaining = 0;
    this.currentTier = this._randomDropTier();
    this.nextTier = this._randomDropTier();
    this.canDrop = true;
    this.cooldownRemaining = 0;
    this.aimX = WORLD.width / 2;
    this.aiming = false;
    this.pointerId = null;
    this.acc = 0;
    this._pendingDiscovery = null;
    this._lastSummary = null;

    this.particles.length = 0;
    this.rings.length = 0;
    this.floaters.length = 0;
    this.shake = 0;
    this.flash = 0;

    if (this.hooks.onScore) this.hooks.onScore(0, this.best, false);
    if (this.hooks.onNext) this.hooks.onNext(this.nextTier);
    this._emitHud(true);
  };

  PlanetGame.prototype.goToMenu = function () {
    this._cancelAim();
    this._resetEngine();
    this.state = 'menu';
    this.currentTier = null;
    this.nextTier = null;
    this.canDrop = false;
    this.cooldownRemaining = 0;
    this.combo = 0;
    this.dangerTime = 0;
    this.graceRemaining = 0;
    this.particles.length = 0;
    this.rings.length = 0;
    this.floaters.length = 0;
    this.shake = 0;
    this.flash = 0;
    this._lastSummary = null;
    this._pendingDiscovery = null;
    this._emitHud(true);
  };

  PlanetGame.prototype.pause = function () {
    if (this.state !== 'playing') return false;
    this.state = 'paused';
    this._cancelAim();
    this.acc = 0;
    return true;
  };

  PlanetGame.prototype.resume = function () {
    if (this.state !== 'paused') return false;
    this.state = 'playing';
    this.acc = 0;
    this._emitHud(true);
    return true;
  };

  PlanetGame.prototype.revive = function () {
    if (this.state !== 'gameover' || this.revived) return false;
    this.revived = true;
    this.state = 'playing';
    this.aiming = false;
    this.pointerId = null;

    var threshold = WORLD.dangerY + GAMEPLAY.reviveClearMargin;
    var bodies = this._planets();
    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i];
      if (body.position.y - body.circleRadius < threshold) {
        this._vaporizePlanet(body);
      }
    }

    this.dangerTime = 0;
    this.graceRemaining = GAMEPLAY.reviveGrace;
    this.combo = 0;
    this.comboExpires = 0;
    this.acc = 0;

    if (this.currentTier == null) {
      if (this.nextTier == null) this.nextTier = this._randomDropTier();
      this.currentTier = this.nextTier;
      this.nextTier = this._randomDropTier();
      if (this.hooks.onNext) this.hooks.onNext(this.nextTier);
    }
    this.aimX = this._clampAim(this.aimX, this.currentTier);
    this.cooldownRemaining = Math.max(this.cooldownRemaining, 0.45);
    this.canDrop = false;
    this._pendingDiscovery = null;

    this.rings.push({
      x: WORLD.width / 2,
      y: WORLD.height / 2,
      r0: 30,
      r1: 360,
      life: 0.65,
      maxLife: 0.65,
      color: '#9cc8ff',
      width: 5
    });
    this.flash = Math.max(this.flash, 0.28);
    this.flashX = WORLD.width / 2;
    this.flashY = WORLD.height / 2;
    this.flashSize = 340;
    if (this.sfx) this.sfx.revive();
    this._wakeAllPlanets();
    this._emitHud(true);
    if (this.hooks.onRevive) this.hooks.onRevive();
    return true;
  };

  PlanetGame.prototype.getSummary = function () {
    return {
      score: this.score,
      best: this.best,
      newRecord: this.score > this.startBest,
      maxTier: this.maxTier,
      merges: this.merges,
      drops: this.drops,
      duration: this.time,
      canRevive: !this.revived,
      revived: this.revived
    };
  };

  /* ------------------------------------------------------------------ */
  /* Input                                                               */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._bindInput = function () {
    var self = this;
    var canvas = this.canvas;

    canvas.addEventListener('pointerdown', function (e) {
      if (self.state !== 'playing' || !self.canDrop || self.aiming) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.isPrimary === false) return;
      if (self.sfx) self.sfx.unlock();
      self.aiming = true;
      self.pointerId = e.pointerId;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {}
      self._setAimFromPointer(e);
      if (e.cancelable) e.preventDefault();
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!self.aiming || e.pointerId !== self.pointerId) return;
      self._setAimFromPointer(e);
      if (e.cancelable) e.preventDefault();
    });

    function finishPointer(e, shouldDrop) {
      if (!self.aiming || e.pointerId !== self.pointerId) return;
      if (shouldDrop) self._setAimFromPointer(e);
      self.aiming = false;
      self.pointerId = null;
      try {
        if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch (err) {}
      if (shouldDrop) self.dropCurrent();
      if (e.cancelable) e.preventDefault();
    }

    canvas.addEventListener('pointerup', function (e) {
      finishPointer(e, true);
    });
    canvas.addEventListener('pointercancel', function (e) {
      finishPointer(e, false);
    });
    canvas.addEventListener('lostpointercapture', function (e) {
      if (self.pointerId === e.pointerId) {
        self.aiming = false;
        self.pointerId = null;
      }
    });
    canvas.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });
    window.addEventListener('blur', function () {
      self._cancelAim();
    });
  };

  PlanetGame.prototype._cancelAim = function () {
    if (this.aiming && this.pointerId != null) {
      try {
        if (this.canvas.hasPointerCapture && this.canvas.hasPointerCapture(this.pointerId)) {
          this.canvas.releasePointerCapture(this.pointerId);
        }
      } catch (e) {}
    }
    this.aiming = false;
    this.pointerId = null;
  };

  PlanetGame.prototype._setAimFromPointer = function (e) {
    if (this.currentTier == null) return;
    var rect = this.canvas.getBoundingClientRect();
    if (!rect.width) return;
    var worldX = ((e.clientX - rect.left) / rect.width) * WORLD.width;
    this.aimX = this._clampAim(worldX, this.currentTier);
  };

  PlanetGame.prototype.nudgeAim = function (dx) {
    if (this.state !== 'playing' || !this.canDrop || this.currentTier == null) return;
    this.aimX = this._clampAim(this.aimX + dx, this.currentTier);
  };

  PlanetGame.prototype.setAimCenter = function () {
    if (this.currentTier == null) return;
    this.aimX = WORLD.width / 2;
  };

  PlanetGame.prototype._clampAim = function (x, tier) {
    var r = RADII[tier] || 0;
    return clamp(x, INNER.left + r + 2, INNER.right - r - 2);
  };

  /* ------------------------------------------------------------------ */
  /* Drops and randomness                                                */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._randomDropTier = function () {
    var tiers = GAMEPLAY.dropTiers;
    var weights = GAMEPLAY.dropWeights;
    var total = 0;
    var i;
    for (i = 0; i < weights.length; i++) total += weights[i];
    var roll = Math.random() * total;
    for (i = 0; i < tiers.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return tiers[i];
    }
    return tiers[tiers.length - 1];
  };

  PlanetGame.prototype.dropCurrent = function () {
    if (this.state !== 'playing' || !this.canDrop || this.cooldownRemaining > 0) return false;
    if (this.currentTier == null) return false;

    var tier = this.currentTier;
    var r = RADII[tier];
    var x = this._clampAim(this.aimX, tier);
    this.aimX = x;

    var body = this._createPlanetBody(tier, x, WORLD.dropY, { vy: 0.45 });
    Composite.add(this.engine.world, body);
    this.maxTier = Math.max(this.maxTier, tier);
    this.drops++;
    this._cancelAim();

    this.currentTier = this.nextTier == null ? this._randomDropTier() : this.nextTier;
    this.nextTier = this._randomDropTier();
    this.aimX = this._clampAim(this.aimX, this.currentTier);
    this.cooldownRemaining = GAMEPLAY.spawnCooldown;
    this.canDrop = false;

    if (this.sfx) this.sfx.drop(tier);
    if (this.hooks.onNext) this.hooks.onNext(this.nextTier);
    if (this.hooks.onDrop) this.hooks.onDrop(tier);
    return true;
  };

  PlanetGame.prototype._createPlanetBody = function (tier, x, y, opts) {
    opts = opts || {};
    var body = Bodies.circle(x, y, RADII[tier], {
      restitution: PHYSICS.bodyRestitution,
      friction: PHYSICS.bodyFriction,
      frictionStatic: PHYSICS.bodyFrictionStatic,
      frictionAir: PHYSICS.bodyFrictionAir,
      density: 0.001,
      slop: 0.02,
      label: 'planet-' + tier,
      plugin: {
        isPlanet: true,
        tier: tier,
        dead: false,
        bornAt: this.time,
        merged: !!opts.merged
      }
    });
    if (opts.vx || opts.vy) Body.setVelocity(body, { x: opts.vx || 0, y: opts.vy || 0 });
    if (opts.angularVelocity) Body.setAngularVelocity(body, opts.angularVelocity);
    return body;
  };

  /* ------------------------------------------------------------------ */
  /* Physics and merging                                                 */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._onCollisionStart = function (event) {
    var pairs = event.pairs;
    for (var i = 0; i < pairs.length; i++) {
      var a = pairs[i].bodyA;
      var b = pairs[i].bodyB;
      if (!a.plugin || !a.plugin.isPlanet || a.plugin.dead) continue;
      if (!b.plugin || !b.plugin.isPlanet || b.plugin.dead) continue;
      if (a.plugin.tier === b.plugin.tier) {
        this.mergeQueue.push([a, b]);
      }
    }
  };

  PlanetGame.prototype._isLivePlanet = function (body) {
    return !!(body && body.plugin && body.plugin.isPlanet && !body.plugin.dead);
  };

  PlanetGame.prototype._planets = function () {
    if (!this.engine) return [];
    var all = Composite.allBodies(this.engine.world);
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (this._isLivePlanet(all[i])) out.push(all[i]);
    }
    return out;
  };

  PlanetGame.prototype._removePlanet = function (body) {
    if (!this._isLivePlanet(body)) return;
    body.plugin.dead = true;
    Composite.remove(this.engine.world, body);
  };

  PlanetGame.prototype._processMergeQueue = function () {
    if (!this.mergeQueue.length) return;
    var queue = this.mergeQueue;
    this.mergeQueue = [];
    var merged = false;
    for (var i = 0; i < queue.length; i++) {
      var a = queue[i][0];
      var b = queue[i][1];
      if (!this._isLivePlanet(a) || !this._isLivePlanet(b)) continue;
      if (a.plugin.tier !== b.plugin.tier) continue;
      this._mergePair(a, b);
      merged = true;
    }
    // Removing a support can leave sleeping planets floating, so wake them all.
    if (merged) this._wakeAllPlanets();
  };

  PlanetGame.prototype._wakeAllPlanets = function () {
    if (!this.engine) return;
    var bodies = Composite.allBodies(this.engine.world);
    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i];
      if (this._isLivePlanet(body) && body.isSleeping) {
        Sleeping.set(body, false);
      }
    }
  };

  PlanetGame.prototype._nextCombo = function () {
    if (this.combo > 0 && this.time <= this.comboExpires) {
      this.combo = Math.min(GAMEPLAY.comboMax, this.combo + 1);
    } else {
      this.combo = 1;
    }
    this.comboExpires = this.time + GAMEPLAY.comboWindow;
    return this.combo;
  };

  PlanetGame.prototype._addScore = function (base) {
    var multiplier = 1 + (this.combo - 1) * GAMEPLAY.comboStep;
    var points = Math.max(1, Math.round(base * multiplier));
    this.score += points;
    var isRecord = this.score > this.startBest;
    if (this.score > this.best) {
      this.best = this.score;
      if (this.hooks.onBest) this.hooks.onBest(this.best);
    }
    if (this.hooks.onScore) this.hooks.onScore(this.score, this.best, isRecord);
    return points;
  };

  PlanetGame.prototype._mergePair = function (a, b) {
    var tier = a.plugin.tier;
    var totalMass = a.mass + b.mass;
    var x = (a.position.x * a.mass + b.position.x * b.mass) / totalMass;
    var y = (a.position.y * a.mass + b.position.y * b.mass) / totalMass;
    var vx = ((a.velocity.x * a.mass + b.velocity.x * b.mass) / totalMass) * 0.38;
    var vy = ((a.velocity.y * a.mass + b.velocity.y * b.mass) / totalMass) * 0.38;
    var spin = (a.angularVelocity * a.mass + b.angularVelocity * b.mass) / totalMass;
    if (!isFinite(x) || !isFinite(y)) {
      x = (a.position.x + b.position.x) / 2;
      y = (a.position.y + b.position.y) / 2;
    }
    x = clamp(x, INNER.left + 8, INNER.right - 8);
    y = clamp(y, -200, INNER.floor);

    this._removePlanet(a);
    this._removePlanet(b);
    this.merges++;

    this._nextCombo();

    if (tier >= MAX_TIER) {
      this._supernova(x, y);
      return;
    }

    var nextTier = tier + 1;
    var r = RADII[nextTier];
    // The new planet is larger, so clamp its spawn point inside the chamber to avoid wall overlap.
    var nx = clamp(x, INNER.left + r + 1, INNER.right - r - 1);
    var ny = Math.min(y, INNER.floor - r - 1);
    var body = this._createPlanetBody(nextTier, nx, ny, {
      vx: vx,
      vy: vy,
      angularVelocity: spin * 0.45,
      merged: true
    });
    Composite.add(this.engine.world, body);
    this.maxTier = Math.max(this.maxTier, nextTier);

    var points = this._addScore(GAMEPLAY.mergeScores[nextTier] || 1);
    this._spawnMergeEffects(nextTier, x, y, r);
    this._addFloater(x, y - r * 0.2, '+' + points, 15 + Math.min(8, this.combo) * 0.7, '#fff4cf');
    if (this.sfx) this.sfx.merge(nextTier, this.combo);
    this._vibrate(Math.min(28, 8 + nextTier * 2));

    var isNew = false;
    if (this.hooks.onDiscover) isNew = !!this.hooks.onDiscover(nextTier);
    if (nextTier === MAX_TIER && isNew) this._pendingDiscovery = nextTier;
    this._emitHud(true);
  };

  PlanetGame.prototype._supernova = function (x, y) {
    var points = this._addScore(GAMEPLAY.supernovaScore);
    var colors = INFO[MAX_TIER].sparks.concat(['#ffffff', '#ffe4a8', '#b8edff', '#ff9edb']);
    this._burst(x, y, colors, 150, 110, 560, 2.2, 6.4, 0.7, 1.5);
    this.rings.push({ x: x, y: y, r0: 12, r1: 420, life: 1.0, maxLife: 1.0, color: '#ffffff', width: 8 });
    this.rings.push({ x: x, y: y, r0: 8, r1: 290, life: 0.8, maxLife: 0.8, color: '#c6b4ff', width: 5 });
    this.rings.push({ x: x, y: y, r0: 4, r1: 190, life: 0.65, maxLife: 0.65, color: '#ffd37a', width: 4 });
    this.flash = Math.max(this.flash, 0.95);
    this.flashX = x;
    this.flashY = y;
    this.flashSize = 430;
    this.shake = Math.max(this.shake, 22);
    this._addFloater(x, y - 18, 'SUPERNOVA!', 23, '#fff8da');
    this._addFloater(x, y + 22, '+' + points, 20, '#ffe8a4');
    if (this.sfx) this.sfx.supernova();
    this._vibrate(70);
    if (this.hooks.onSupernova) this.hooks.onSupernova(points, this.combo);
    this._emitHud(true);
  };

  PlanetGame.prototype._vaporizePlanet = function (body) {
    if (!this._isLivePlanet(body)) return;
    var tier = body.plugin.tier;
    var x = body.position.x;
    var y = body.position.y;
    var colors = INFO[tier].sparks.concat(['#ffffff']);
    this._removePlanet(body);
    this._burst(x, y, colors, 12 + Math.min(16, tier * 2), 30, 160, 1.6, 4.2, 0.35, 0.8);
    this.rings.push({
      x: x,
      y: y,
      r0: body.circleRadius * 0.5,
      r1: body.circleRadius * 1.8,
      life: 0.45,
      maxLife: 0.45,
      color: INFO[tier].glow,
      width: 2.4
    });
  };

  PlanetGame.prototype._postStep = function (dt) {
    if (this.state !== 'playing') return;
    this._constrainCorners();
    var bodies = this._planets();
    var dangerous = false;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      var top = b.position.y - b.circleRadius;
      if (top < WORLD.dangerY) {
        var age = this.time - b.plugin.bornAt;
        if (age > GAMEPLAY.dangerSettleAge && b.speed < GAMEPLAY.dangerSpeedLimit) {
          dangerous = true;
          break;
        }
      }
    }

    if (dangerous && this.graceRemaining <= 0) {
      this.dangerTime += dt;
    } else {
      this.dangerTime = Math.max(0, this.dangerTime - dt * 2.2);
    }

    if (this.dangerTime >= GAMEPLAY.overloadTime) {
      this.dangerTime = GAMEPLAY.overloadTime;
      this._triggerGameOver();
      return;
    }
    this._emitHud(false);
  };

  /**
   * Make small planets hug the rounded bottom corners of the chamber.
   * Matter's walls and floor form a square box; for planets smaller than the
   * corner radius, constrain the center to the inset rounded corner
   * (radius = cornerRadius - r) so physics matches the visuals.
   */
  PlanetGame.prototype._constrainCorners = function () {
    var rc = WORLD.cornerRadius;
    var bodies = this._planets();
    var leftCenterX = INNER.left + rc;
    var rightCenterX = INNER.right - rc;
    var centerY = INNER.floor - rc;

    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i];
      var r = body.circleRadius;
      if (r >= rc) continue;
      var allowed = rc - r;
      var px = body.position.x;
      var py = body.position.y;

      var cx = -1;
      if (px < leftCenterX && py > centerY) cx = leftCenterX;
      else if (px > rightCenterX && py > centerY) cx = rightCenterX;
      if (cx < 0) continue;

      var dx = px - cx;
      var dy = py - centerY;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= allowed || dist < 0.0001) continue;

      var nx = dx / dist;
      var ny = dy / dist;
      Body.setPosition(body, { x: cx + nx * allowed, y: centerY + ny * allowed });
      var v = body.velocity;
      var vn = v.x * nx + v.y * ny;
      if (vn > 0) {
        Body.setVelocity(body, { x: v.x - nx * vn, y: v.y - ny * vn });
      }
      if (body.isSleeping) Sleeping.set(body, false);
    }
  };

  PlanetGame.prototype._triggerGameOver = function () {
    if (this.state !== 'playing') return;
    this.state = 'gameover';
    this._cancelAim();
    this.canDrop = false;
    this.combo = 0;
    this.comboExpires = 0;
    this.acc = 0;
    this._pendingDiscovery = null;
    this.shake = Math.max(this.shake, 4);
    if (this.sfx) this.sfx.gameOver();
    this._vibrate(90);
    this._emitHud(true);
    this._lastSummary = this.getSummary();
    if (this.hooks.onGameOver) this.hooks.onGameOver(this._lastSummary);
  };

  PlanetGame.prototype._emitHud = function (force) {
    var overload = GAMEPLAY.overloadTime || 1;
    var danger = clamp(this.dangerTime / overload, 0, 1);
    var dangerActive = danger > 0;
    if (force || Math.abs(danger - this._hudDanger) > 0.012 || (dangerActive !== (this._hudDanger > 0))) {
      this._hudDanger = danger;
      if (this.hooks.onDanger) this.hooks.onDanger(danger);
    }

    var comboVisible = this.combo >= 2 ? this.combo : 0;
    var ratio = this.combo > 0 ? clamp((this.comboExpires - this.time) / GAMEPLAY.comboWindow, 0, 1) : 0;
    if (force || this._hudCombo !== comboVisible || Math.abs(ratio - this._hudComboRatio) > 0.025) {
      this._hudCombo = comboVisible;
      this._hudComboRatio = ratio;
      if (this.hooks.onCombo) this.hooks.onCombo(comboVisible, ratio);
    }
  };

  /* ------------------------------------------------------------------ */
  /* Main loop                                                           */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._startLoop = function () {
    if (this._loopRunning) return;
    this._loopRunning = true;
    this._lastFrameTime = 0;
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(this._frame);
    }
  };

  PlanetGame.prototype._frame = function (nowMs) {
    if (!this._loopRunning) return;
    if (!this._lastFrameTime) this._lastFrameTime = nowMs;
    var dt = (nowMs - this._lastFrameTime) / 1000;
    this._lastFrameTime = nowMs;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;

    this._update(dt);
    this._render();
    window.requestAnimationFrame(this._frame);
  };

  PlanetGame.prototype._update = function (dt) {
    if (this.state === 'playing') {
      this.time += dt;

      if (this.graceRemaining > 0) {
        this.graceRemaining = Math.max(0, this.graceRemaining - dt);
      }

      if (this.cooldownRemaining > 0) {
        this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
        if (this.cooldownRemaining === 0 && this.currentTier != null) {
          this.canDrop = true;
        }
      }

      if (this.combo > 0 && this.time > this.comboExpires) {
        this.combo = 0;
        this.comboExpires = 0;
        this._emitHud(true);
      }

      this.acc += dt * 1000;
      var step = PHYSICS.stepMs;
      var maxSteps = 5;
      var steps = 0;
      while (this.acc >= step && steps < maxSteps && this.state === 'playing') {
        Engine.update(this.engine, step);
        this._processMergeQueue();
        if (this.state === 'playing') this._postStep(step / 1000);
        this.acc -= step;
        steps++;
      }
      if (this.acc > step * maxSteps) this.acc = 0;

      if (this.state === 'playing' && this._pendingDiscovery !== null) {
        if (this.hooks.onGrandDiscovery) {
          var tier = this._pendingDiscovery;
          this._pendingDiscovery = null;
          this.state = 'paused';
          this._cancelAim();
          this.acc = 0;
          this.hooks.onGrandDiscovery(tier);
        }
      }
    }

    if (this.state !== 'paused') this._updateEffects(dt);
  };

  /* ------------------------------------------------------------------ */
  /* Effect data                                                         */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._buildChamberStars = function () {
    var seed = 20251218;
    function rnd() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    var stars = [];
    for (var i = 0; i < 48; i++) {
      stars.push({
        x: INNER.left + 10 + rnd() * (INNER.right - INNER.left - 20),
        y: 148 + rnd() * 520,
        r: 0.45 + rnd() * 1.25,
        phase: rnd() * TAU,
        speed: 0.55 + rnd() * 1.8,
        warm: rnd() > 0.72
      });
    }
    return stars;
  };

  PlanetGame.prototype._burst = function (x, y, colors, count, speedMin, speedMax, sizeMin, sizeMax, lifeMin, lifeMax) {
    for (var i = 0; i < count; i++) {
      var angle = Math.random() * TAU;
      var speed = speedMin + Math.random() * (speedMax - speedMin);
      var life = lifeMin + Math.random() * (lifeMax - lifeMin);
      this.particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        life: life,
        maxLife: life,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color: colors[Math.floor(Math.random() * colors.length)] || '#ffffff',
        gravity: 180 + Math.random() * 120,
        drag: 1.4 + Math.random() * 0.9,
        star: Math.random() > 0.78,
        spin: Math.random() * TAU,
        spinV: (Math.random() - 0.5) * 8
      });
    }
    if (this.particles.length > 520) {
      this.particles.splice(0, this.particles.length - 520);
    }
  };

  PlanetGame.prototype._spawnMergeEffects = function (tier, x, y, r) {
    var colors = INFO[tier].sparks.concat(['#ffffff']);
    var comboBonus = Math.min(5, Math.max(0, this.combo - 1));
    var count = Math.round(12 + r * 0.22 + comboBonus * 3);
    this._burst(x, y, colors, count, 60, 180 + r * 1.8, 1.4, 4.6, 0.5, 1.0);
    this.rings.push({
      x: x,
      y: y,
      r0: r * 0.5,
      r1: r * (1.65 + comboBonus * 0.07),
      life: 0.48,
      maxLife: 0.48,
      color: INFO[tier].glow,
      width: 2.2 + Math.min(3.2, this.combo * 0.35)
    });
    this.rings.push({
      x: x,
      y: y,
      r0: r * 0.7,
      r1: r * 1.22,
      life: 0.3,
      maxLife: 0.3,
      color: '#ffffff',
      width: 1.4
    });
    if (!this.reducedMotion) {
      this.shake = Math.max(this.shake, Math.min(10, 1.4 + r * 0.055 + comboBonus * 0.4));
    }
    if (r >= 66) {
      this.flash = Math.max(this.flash, 0.14 + Math.min(0.12, r * 0.001));
      this.flashX = x;
      this.flashY = y;
      this.flashSize = r * 2.6;
    }
  };

  PlanetGame.prototype._addFloater = function (x, y, text, size, color) {
    this.floaters.push({
      x: x,
      y: y,
      text: text,
      size: size || 15,
      color: color || '#fff4cf',
      life: 0.95,
      maxLife: 0.95,
      vy: 46
    });
  };

  PlanetGame.prototype._updateEffects = function (dt) {
    var i;
    var p;
    for (i = this.particles.length - 1; i >= 0; i--) {
      p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      var drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spin += p.spinV * dt;
    }
    for (i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life -= dt;
      if (this.rings[i].life <= 0) this.rings.splice(i, 1);
    }
    for (i = this.floaters.length - 1; i >= 0; i--) {
      var f = this.floaters[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.floaters.splice(i, 1);
        continue;
      }
      f.y -= f.vy * dt;
      f.vy *= Math.max(0, 1 - dt * 1.6);
    }
    if (this.shake > 0) {
      this.shake *= Math.exp(-dt * 8.5);
      if (this.shake < 0.06) this.shake = 0;
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 2.2);
    }
  };

  PlanetGame.prototype._vibrate = function (ms) {
    if (this.reducedMotion) return;
    try {
      if (navigator.vibrate) navigator.vibrate(ms);
    } catch (e) {}
  };

  /* ------------------------------------------------------------------ */
  /* Rendering: static chamber                                           */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._radial = function (ctx, x, y, r, innerColor, outerColor) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, innerColor);
    g.addColorStop(1, outerColor);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  };

  PlanetGame.prototype._drawChamber = function (ctx) {
    var progress = clamp(this.dangerTime / GAMEPLAY.overloadTime, 0, 1);

    // Chamber base fill
    ctx.save();
    interiorPath(ctx);
    ctx.clip();
    var bg = ctx.createLinearGradient(0, 24, 0, 700);
    bg.addColorStop(0, 'rgba(14,22,66,0.68)');
    bg.addColorStop(0.52, 'rgba(8,13,43,0.55)');
    bg.addColorStop(1, 'rgba(3,6,23,0.82)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    this._radial(ctx, 118, 248, 205, 'rgba(113,78,255,0.21)', 'rgba(113,78,255,0)');
    this._radial(ctx, 388, 462, 205, 'rgba(42,134,255,0.17)', 'rgba(42,134,255,0)');
    this._radial(ctx, 236, 640, 230, 'rgba(255,100,180,0.09)', 'rgba(255,100,180,0)');

    var stars = this._chamberStars;
    for (var i = 0; i < stars.length; i++) {
      var star = stars[i];
      var tw = 0.5 + 0.5 * Math.sin(this.time * star.speed + star.phase);
      var a = 0.13 + tw * 0.38;
      ctx.fillStyle = star.warm ? 'rgba(255,236,198,' + a + ')' : 'rgba(173,213,255,' + a + ')';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, TAU);
      ctx.fill();
    }

    // Holographic gravity rings near the floor
    ctx.save();
    ctx.strokeStyle = 'rgba(126, 169, 255, 0.075)';
    ctx.lineWidth = 1.2;
    for (var ring = 1; ring <= 3; ring++) {
      ctx.beginPath();
      ctx.ellipse(240, 716, 120 * ring, 26 * ring, 0, Math.PI, TAU);
      ctx.stroke();
    }
    ctx.restore();

    // Gauge ticks along both inner walls
    ctx.save();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(126, 205, 255, 0.14)';
    for (var ty = 164; ty < 644; ty += 32) {
      var longTick = ((ty - 164) / 32) % 3 === 0;
      ctx.beginPath();
      ctx.moveTo(50, ty);
      ctx.lineTo(longTick ? 60 : 56, ty);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(430, ty);
      ctx.lineTo(longTick ? 420 : 424, ty);
      ctx.stroke();
    }
    ctx.restore();

    // Soft light falling from the top
    var topGlow = ctx.createLinearGradient(0, 24, 0, 220);
    topGlow.addColorStop(0, 'rgba(151,195,255,0.11)');
    topGlow.addColorStop(1, 'rgba(151,195,255,0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(44, 24, 392, 200);

    // Diagonal glass sheen
    var sheen = ctx.createLinearGradient(44, 24, 380, 660);
    sheen.addColorStop(0, 'rgba(255,255,255,0.065)');
    sheen.addColorStop(0.28, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(0.6, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.035)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    ctx.restore();

    // Arcade gravity tube frame
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    framePath(ctx);
    ctx.strokeStyle = 'rgba(94,122,255,0.085)';
    ctx.lineWidth = 46;
    ctx.stroke();
    framePath(ctx);
    ctx.strokeStyle = 'rgba(116,102,255,0.17)';
    ctx.lineWidth = 28;
    ctx.stroke();

    var tube = ctx.createLinearGradient(0, 20, 0, 700);
    tube.addColorStop(0, '#a9f4ff');
    tube.addColorStop(0.24, '#598dff');
    tube.addColorStop(0.58, '#8065ff');
    tube.addColorStop(0.84, '#ff75cb');
    tube.addColorStop(1, '#ffd36e');
    framePath(ctx);
    ctx.strokeStyle = tube;
    ctx.lineWidth = 12;
    ctx.stroke();

    // Inner-wall highlight
    ctx.strokeStyle = 'rgba(220,244,255,0.25)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(47.5, 40);
    ctx.lineTo(47.5, 624);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(432.5, 40);
    ctx.lineTo(432.5, 624);
    ctx.stroke();

    // Inner edge rail
    ctx.strokeStyle = 'rgba(255, 220, 150, 0.2)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(44, 40);
    ctx.lineTo(44, 646);
    ctx.arc(84, 646, 40, Math.PI, Math.PI / 2, true);
    ctx.lineTo(396, 686);
    ctx.arc(396, 646, 40, Math.PI / 2, 0, true);
    ctx.lineTo(436, 40);
    ctx.stroke();

    // Top emitter caps
    [38, 442].forEach(function (x) {
      var glow = ctx.createRadialGradient(x, 24, 0, x, 24, 32);
      glow.addColorStop(0, 'rgba(143,243,255,0.52)');
      glow.addColorStop(0.42, 'rgba(121,112,255,0.2)');
      glow.addColorStop(1, 'rgba(105,100,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, 24, 32, 0, TAU);
      ctx.fill();

      roundRectPath(ctx, x - 13, 8, 27, 30, 9);
      var cap = ctx.createLinearGradient(0, 8, 0, 38);
      cap.addColorStop(0, '#2a3a91');
      cap.addColorStop(0.55, '#121b51');
      cap.addColorStop(1, '#070b29');
      ctx.fillStyle = cap;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 211, 92, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      var light = ctx.createRadialGradient(x - 1.2, 22.4, 0, x, 24, 7);
      light.addColorStop(0, '#ffffff');
      light.addColorStop(0.32, '#9af4ff');
      light.addColorStop(1, 'rgba(94,205,255,0)');
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.arc(x, 24, 7, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e9fdff';
      ctx.beginPath();
      ctx.arc(x, 24, 2.8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(111, 231, 255, 0.55)';
      ctx.fillRect(x - 4, 33, 8, 2);
    });
    ctx.restore();

    // Overload line
    this._drawDangerLine(ctx, progress);
  };

  PlanetGame.prototype._drawDangerLine = function (ctx, progress) {
    var left = INNER.left + 10;
    var right = INNER.right - 10;
    var y = WORLD.dangerY;
    var active = progress > 0.015;
    var bandH = 9;
    var pulse = 0.82 + 0.18 * Math.sin(this.time * 9);

    ctx.save();

    // Hazard-tape stripes
    ctx.fillStyle = 'rgba(5, 8, 28, 0.58)';
    ctx.fillRect(left, y - bandH / 2, right - left, bandH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, y - bandH / 2, right - left, bandH);
    ctx.clip();
    ctx.fillStyle = active
      ? 'rgba(255, 89, 111,' + (0.72 + progress * 0.25) + ')'
      : 'rgba(255, 207, 95, 0.62)';
    for (var sx = left - 16; sx < right + 16; sx += 16) {
      ctx.beginPath();
      ctx.moveTo(sx, y + bandH / 2);
      ctx.lineTo(sx + 7, y - bandH / 2);
      ctx.lineTo(sx + 14, y - bandH / 2);
      ctx.lineTo(sx + 7, y + bandH / 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = active
      ? 'rgba(255, 143, 160,' + (0.75 + progress * 0.2) + ')'
      : 'rgba(255, 222, 144, 0.62)';
    ctx.lineWidth = active ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.moveTo(left, y - bandH / 2 - 0.5);
    ctx.lineTo(right, y - bandH / 2 - 0.5);
    ctx.moveTo(left, y + bandH / 2 + 0.5);
    ctx.lineTo(right, y + bandH / 2 + 0.5);
    ctx.stroke();

    var label = 'OVERLOAD';
    ctx.font = '400 11px ' + FONT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    var tw = ctx.measureText(label).width;
    var pillW = tw + 17;
    var pillH = 18;
    var labelOnRight = true;
    if (this._canShowHeld()) {
      var heldX = this._clampAim(this.aimX, this.currentTier);
      if (heldX > WORLD.width * 0.52) labelOnRight = false;
    }
    var pillX = labelOnRight ? right - pillW : left;
    var pillY = y - 7 - pillH;
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 4);
    ctx.fillStyle = active ? 'rgba(48, 9, 27, 0.94)' : 'rgba(10, 14, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = active ? 'rgba(255, 110, 130,' + pulse + ')' : 'rgba(255, 211, 92, 0.62)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = active ? 'rgba(255, 208, 216, 0.95)' : 'rgba(255, 225, 156, 0.92)';
    ctx.textAlign = labelOnRight ? 'right' : 'left';
    ctx.fillText(label, labelOnRight ? right - 8 : left + 8, pillY + pillH / 2 + 0.7);
    ctx.restore();
  };

  /* ------------------------------------------------------------------ */
  /* Rendering: aiming and planets                                       */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._canShowHeld = function () {
    return (
      this.currentTier != null &&
      this.cooldownRemaining <= 0 &&
      (this.state === 'playing' || this.state === 'paused')
    );
  };

  PlanetGame.prototype._guideTarget = function (x, r) {
    var target = INNER.floor - r;
    var bodies = this._planets();
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      var dx = x - b.position.x;
      var rr = r + b.circleRadius;
      if (Math.abs(dx) < rr - 1) {
        var contactY = b.position.y - Math.sqrt(rr * rr - dx * dx);
        if (contactY < target) target = contactY;
      }
    }
    return target;
  };

  PlanetGame.prototype._drawGuide = function (ctx) {
    if (this.state !== 'playing' || !this._canShowHeld()) return;
    var tier = this.currentTier;
    var r = RADII[tier];
    var x = this._clampAim(this.aimX, tier);
    var startY = WORLD.dropY + r + 5;
    var target = this._guideTarget(x, r);
    target = Math.max(target, startY + 2);
    var alpha = this.aiming ? 0.82 : 0.36;

    ctx.save();
    ctx.lineCap = 'round';

    // Glowing laser guide line
    ctx.strokeStyle = 'rgba(111, 231, 255,' + (alpha * 0.42) + ')';
    ctx.lineWidth = 4.2;
    ctx.setLineDash([2, 9]);
    ctx.lineDashOffset = -this.time * 32;
    ctx.beginPath();
    ctx.moveTo(x, startY);
    ctx.lineTo(x, target);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(207, 249, 255,' + alpha + ')';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(x, startY);
    ctx.lineTo(x, target);
    ctx.stroke();
    ctx.setLineDash([]);

    // Landing reticle
    ctx.strokeStyle = 'rgba(111, 231, 255,' + (alpha * 0.92) + ')';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(x, target, r + 1.5, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    var tickIn = r + 5;
    var tickOut = r + 13;
    ctx.beginPath();
    ctx.moveTo(x - tickOut, target);
    ctx.lineTo(x - tickIn, target);
    ctx.moveTo(x + tickIn, target);
    ctx.lineTo(x + tickOut, target);
    ctx.moveTo(x, target - tickOut);
    ctx.lineTo(x, target - tickIn);
    ctx.moveTo(x, target + tickIn);
    ctx.lineTo(x, target + tickOut);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 220, 145,' + alpha + ')';
    ctx.beginPath();
    ctx.arc(x, target, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  };

  PlanetGame.prototype._drawPlanets = function (ctx) {
    if (!this.engine) return;
    var all = Composite.allBodies(this.engine.world);
    var i;
    var body;
    for (i = 0; i < all.length; i++) {
      body = all[i];
      if (!this._isLivePlanet(body)) continue;
      var r = body.circleRadius;
      var scale = 1;
      if (body.plugin.merged) {
        var age = this.time - body.plugin.bornAt;
        if (age >= 0 && age < 0.5) {
          scale = 1 + 0.14 * Math.exp(-age * 10) * Math.sin(age * 24 + 0.7);
        }
      }
      this.art.draw(ctx, body.plugin.tier, body.position.x, body.position.y, r, body.angle, 1, scale);
    }

    var progress = clamp(this.dangerTime / GAMEPLAY.overloadTime, 0, 1);
    if (this.state === 'playing' && progress > 0.02) {
      ctx.save();
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 7]);
      ctx.lineDashOffset = -this.time * 34;
      ctx.strokeStyle = 'rgba(255,103,122,' + (0.28 + progress * 0.55) + ')';
      for (i = 0; i < all.length; i++) {
        body = all[i];
        if (!this._isLivePlanet(body)) continue;
        if (body.position.y - body.circleRadius >= WORLD.dangerY) continue;
        if (this.time - body.plugin.bornAt <= GAMEPLAY.dangerSettleAge) continue;
        if (body.speed >= GAMEPLAY.dangerSpeedLimit) continue;
        ctx.beginPath();
        ctx.arc(body.position.x, body.position.y, body.circleRadius + 7, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  PlanetGame.prototype._drawHeld = function (ctx) {
    if (!this._canShowHeld()) return;
    var tier = this.currentTier;
    var r = RADII[tier];
    var x = this._clampAim(this.aimX, tier);
    var bob = this.reducedMotion ? 0 : Math.sin(this.time * 2.3) * 2.1;
    var y = WORLD.dropY + bob;
    var pulse = 0.5 + 0.5 * Math.sin(this.time * 3.1);

    // Targeting brackets around the held planet
    ctx.save();
    var half = r + 12;
    var arm = Math.max(8, r * 0.28);
    var reticleAlpha = this.aiming ? 0.95 : 0.46 + pulse * 0.16;
    ctx.strokeStyle = 'rgba(119, 234, 255,' + reticleAlpha + ')';
    ctx.lineWidth = 2;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sy) {
        var cx = x + sx * half;
        var cy = WORLD.dropY + sy * half;
        ctx.moveTo(cx - sx * arm, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy - sy * arm);
      });
    });
    ctx.stroke();
    ctx.restore();

    var rotation;
    if (tier === 9 || tier === 10) rotation = this.time * 0.15;
    else if (tier === 7) rotation = 0.13 + Math.sin(this.time * 1.2) * 0.04;
    else rotation = Math.sin(this.time * 1.15) * 0.045;

    this.art.draw(ctx, tier, x, y, r, rotation, 1, this.aiming ? 1.025 : 1);
  };

  /* ------------------------------------------------------------------ */
  /* Rendering: effects                                                  */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._drawEffects = function (ctx) {
    var i;

    if (this.flash > 0.008) {
      ctx.save();
      interiorPath(ctx);
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      var fg = ctx.createRadialGradient(
        this.flashX, this.flashY, 0,
        this.flashX, this.flashY, this.flashSize
      );
      fg.addColorStop(0, 'rgba(255,243,219,' + 0.72 * this.flash + ')');
      fg.addColorStop(0.32, 'rgba(171,148,255,' + 0.36 * this.flash + ')');
      fg.addColorStop(1, 'rgba(95,75,255,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < this.rings.length; i++) {
      var ring = this.rings[i];
      var rt = 1 - ring.life / ring.maxLife;
      var ease = 1 - Math.pow(1 - rt, 2.2);
      var rad = ring.r0 + (ring.r1 - ring.r0) * ease;
      var alpha = Math.max(0, ring.life / ring.maxLife);
      ctx.globalAlpha = alpha * alpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.width * (0.35 + 0.65 * alpha);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, rad, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      var k = clamp(p.life / p.maxLife, 0, 1);
      var pa = Math.min(1, k * 1.65);
      if (p.star) {
        drawSpark4(ctx, p.x, p.y, p.size * (0.6 + k * 0.8), p.color, pa, p.spin);
      } else {
        ctx.globalAlpha = pa;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.45 + k * 0.55), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    for (i = 0; i < this.floaters.length; i++) {
      var f = this.floaters[i];
      var ft = clamp(f.life / f.maxLife, 0, 1);
      var appear = Math.min(1, (1 - ft) * 9);
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft * 1.8) * appear;
      ctx.font = '400 ' + f.size + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(5, 7, 26, 0.92)';
      ctx.lineWidth = Math.max(3, f.size * 0.18);
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  };

  /* ------------------------------------------------------------------ */
  /* Render entry                                                        */
  /* ------------------------------------------------------------------ */

  PlanetGame.prototype._render = function () {
    var ctx = this.ctx;
    var canvas = this.canvas;
    if (!ctx || canvas.width < 2 || canvas.height < 2) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(canvas.width / WORLD.width, canvas.height / WORLD.height);

    this._drawChamber(ctx);

    ctx.save();
    if (this.shake > 0.06 && !this.reducedMotion && this.state !== 'paused') {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }
    this._drawGuide(ctx);
    this._drawPlanets(ctx);
    this._drawHeld(ctx);
    this._drawEffects(ctx);
    ctx.restore();

    ctx.restore();
  };

  window.PlanetGame = PlanetGame;
})();
