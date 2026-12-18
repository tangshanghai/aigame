/*
 * Merge Planet · sound effects
 * Synthesized live with the Web Audio API—no audio files to download.
 * Browsers require a first interaction before audio can start, so every entry
 * point calls unlock().
 */
(function () {
  'use strict';

  var PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  var MASTER_VOLUME = 0.52;

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function Sfx(muted) {
    this.muted = !!muted;
    this.ctx = null;
    this.master = null;
    this._noiseBuffer = null;
    this._ready = false;
  }

  Sfx.prototype.unlock = function () {
    if (this._ready) {
      if (this.ctx && this.ctx.state === 'suspended') {
        try {
          this.ctx.resume();
        } catch (e) {}
      }
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      this.master.connect(this.ctx.destination);
      this._makeNoiseBuffer();
      this._ready = true;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
    } catch (e) {
      this.ctx = null;
      this.master = null;
      this._ready = false;
    }
  };

  Sfx.prototype._makeNoiseBuffer = function () {
    var length = Math.floor(this.ctx.sampleRate * 2);
    var buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buffer;
  };

  Sfx.prototype.setMuted = function (muted) {
    this.muted = !!muted;
    if (this._ready && this.master) {
      var now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_VOLUME, now, 0.025);
    }
  };

  Sfx.prototype._canPlay = function () {
    return this._ready && this.ctx && this.master && !this.muted && this.ctx.state !== 'closed';
  };

  Sfx.prototype._tone = function (freq, opts) {
    if (!this._canPlay()) return;
    opts = opts || {};
    var ctx = this.ctx;
    var start = ctx.currentTime + (opts.delay || 0);
    var dur = opts.duration || 0.25;
    var gainValue = opts.gain === undefined ? 0.08 : opts.gain;
    var attack = opts.attack === undefined ? 0.008 : opts.attack;

    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (opts.toFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.toFreq), start + dur);
    }
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    var node = gain;
    if (opts.pan !== undefined && ctx.createStereoPanner) {
      var panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(opts.pan, start);
      gain.connect(panner);
      node = panner;
    }
    osc.connect(gain);
    node.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.06);
  };

  Sfx.prototype._noise = function (opts) {
    if (!this._canPlay() || !this._noiseBuffer) return;
    opts = opts || {};
    var ctx = this.ctx;
    var start = ctx.currentTime + (opts.delay || 0);
    var dur = opts.duration || 0.3;
    var gainValue = opts.gain === undefined ? 0.05 : opts.gain;

    var src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;

    var filter = ctx.createBiquadFilter();
    filter.type = opts.filter || 'bandpass';
    filter.frequency.setValueAtTime(opts.from || 800, start);
    if (opts.to) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.to), start + dur);
    }
    filter.Q.value = opts.q === undefined ? 0.8 : opts.q;

    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), start + (opts.attack || 0.015));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(start);
    src.stop(start + dur + 0.08);
  };

  Sfx.prototype._midi = function (midi, opts) {
    this._tone(midiToFreq(midi), opts);
  };

  /* ------------------------------------------------------------------ */
  /* Game events                                                         */
  /* ------------------------------------------------------------------ */

  Sfx.prototype.click = function () {
    this._tone(720, { type: 'sine', duration: 0.075, gain: 0.035, toFreq: 900 });
  };

  Sfx.prototype.start = function () {
    if (!this._canPlay()) return;
    var self = this;
    [60, 64, 67, 72].forEach(function (m, i) {
      self._midi(m, { type: 'sine', delay: i * 0.07, duration: 0.42, gain: 0.07, attack: 0.012 });
      self._midi(m + 12, { type: 'triangle', delay: i * 0.07, duration: 0.3, gain: 0.018, attack: 0.01 });
    });
    this._noise({ filter: 'highpass', from: 2600, duration: 0.35, gain: 0.012, q: 0.5 });
  };

  Sfx.prototype.drop = function (tier) {
    if (!this._canPlay()) return;
    var base = 320 - Math.min(6, tier || 0) * 22;
    this._tone(base, { type: 'sine', duration: 0.17, gain: 0.055, toFreq: base * 0.45, attack: 0.005 });
    this._tone(base * 2, { type: 'triangle', duration: 0.08, gain: 0.017, toFreq: base * 1.2 });
    this._noise({ filter: 'bandpass', from: 1200, to: 480, duration: 0.12, gain: 0.018, q: 1.2 });
  };

  Sfx.prototype.merge = function (tier, combo) {
    if (!this._canPlay()) return;
    var idx = Math.max(0, Math.min(PENTATONIC.length - 1, tier | 0));
    var midi = 60 + PENTATONIC[idx];
    var self = this;
    var comboBoost = Math.min(3, Math.max(0, (combo || 1) - 1));

    // Soft bass pad
    this._midi(midi - 12, { type: 'sine', duration: 0.3, gain: 0.055, attack: 0.008 });
    // Lead tone
    this._midi(midi, { type: 'sine', duration: 0.42, gain: 0.085, attack: 0.008 });
    this._midi(midi + 7, { type: 'triangle', delay: 0.055, duration: 0.38, gain: 0.04, attack: 0.008 });

    // Bigger planets sound airier
    if (tier >= 6) {
      this._midi(midi + 12, { type: 'sine', delay: 0.09, duration: 0.55, gain: 0.032, attack: 0.02 });
    }
    if (tier >= 9) {
      this._midi(midi + 19, { type: 'sine', delay: 0.14, duration: 0.7, gain: 0.022, attack: 0.03 });
    }

    // Higher combos add more high sparkle notes
    var sparkles = Math.min(4, comboBoost + Math.floor(tier / 5));
    for (var i = 0; i < sparkles; i++) {
      var m = midi + 12 + [0, 2, 4, 7, 9][(i + comboBoost) % 5] + Math.floor((i + comboBoost) / 5) * 12;
      self._midi(m, {
        type: 'sine',
        delay: 0.11 + i * 0.055,
        duration: 0.34,
        gain: 0.023,
        attack: 0.01,
        pan: i % 2 === 0 ? -0.28 : 0.28
      });
    }
    this._noise({ filter: 'highpass', from: 3600, duration: 0.24, gain: 0.012 + comboBoost * 0.003, q: 0.4, delay: 0.02 });
  };

  Sfx.prototype.discovery = function (tier) {
    if (!this._canPlay()) return;
    var idx = Math.max(0, Math.min(PENTATONIC.length - 1, tier | 0));
    var midi = 60 + PENTATONIC[idx] + 12;
    var self = this;
    [0, 4, 7, 12].forEach(function (offset, i) {
      self._midi(midi + offset, {
        type: 'sine',
        delay: 0.05 + i * 0.11,
        duration: 1.0,
        gain: 0.06,
        attack: 0.012
      });
      self._midi(midi + offset + 12, {
        type: 'triangle',
        delay: 0.05 + i * 0.11,
        duration: 0.65,
        gain: 0.018,
        attack: 0.01
      });
    });
    this._noise({ filter: 'highpass', from: 4200, duration: 0.7, gain: 0.014, q: 0.5 });
  };

  Sfx.prototype.supernova = function () {
    if (!this._canPlay()) return;
    var self = this;
    // Low-frequency impact
    this._tone(120, { type: 'sine', duration: 1.15, gain: 0.16, toFreq: 38, attack: 0.012 });
    this._tone(240, { type: 'triangle', duration: 0.55, gain: 0.05, toFreq: 70 });
    this._noise({ filter: 'lowpass', from: 2600, to: 180, duration: 1.3, gain: 0.11, q: 0.7, attack: 0.02 });
    this._noise({ filter: 'highpass', from: 4800, duration: 1.0, gain: 0.035, q: 0.5 });
    // Rising sparkles
    var notes = [72, 76, 79, 84, 88, 91, 96];
    notes.forEach(function (m, i) {
      self._midi(m, {
        type: 'sine',
        delay: 0.16 + i * 0.07,
        duration: 0.9,
        gain: 0.04,
        attack: 0.015,
        pan: i % 2 === 0 ? -0.4 + i * 0.06 : 0.4 - i * 0.06
      });
    });
  };

  Sfx.prototype.gameOver = function () {
    if (!this._canPlay()) return;
    var self = this;
    [67, 64, 60, 57].forEach(function (m, i) {
      self._midi(m, {
        type: 'sine',
        delay: i * 0.15,
        duration: 0.55,
        gain: 0.065,
        attack: 0.015
      });
      self._midi(m - 12, {
        type: 'triangle',
        delay: i * 0.15,
        duration: 0.45,
        gain: 0.025,
        attack: 0.02
      });
    });
    this._tone(110, { type: 'sine', duration: 0.7, gain: 0.08, toFreq: 65, delay: 0.48, attack: 0.02 });
    this._noise({ filter: 'lowpass', from: 900, to: 160, duration: 0.8, gain: 0.03, q: 0.7, delay: 0.2 });
  };

  Sfx.prototype.revive = function () {
    if (!this._canPlay()) return;
    var self = this;
    [60, 64, 67, 72, 76].forEach(function (m, i) {
      self._midi(m, {
        type: 'sine',
        delay: i * 0.08,
        duration: 0.65,
        gain: 0.06,
        attack: 0.01
      });
      self._midi(m + 12, {
        type: 'triangle',
        delay: i * 0.08,
        duration: 0.35,
        gain: 0.014,
        attack: 0.01
      });
    });
    this._noise({ filter: 'highpass', from: 2800, duration: 0.52, gain: 0.016, q: 0.5 });
  };

  Sfx.prototype.warn = function () {
    if (!this._canPlay()) return;
    this._tone(330, { type: 'sine', duration: 0.13, gain: 0.045 });
    this._tone(294, { type: 'sine', duration: 0.18, gain: 0.045, delay: 0.15 });
  };

  Sfx.prototype.error = function () {
    if (!this._canPlay()) return;
    this._tone(210, { type: 'triangle', duration: 0.13, gain: 0.04, toFreq: 150 });
  };

  window.Sfx = Sfx;
})();
