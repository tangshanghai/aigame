// 全程序化音频：Web Audio 合成国风背景乐与全部音效，不加载任何音频资源。

const BPM = 100;
const STEP_DUR = 60 / BPM / 4; // 十六分音符
const STEPS_PER_BAR = 16;
const BARS = 4;
const TOTAL_STEPS = STEPS_PER_BAR * BARS;

// D 羽调式五声：D F G A C
const SCALE_HIGH = [86, 89, 91, 93, 96, 98, 101, 103]; // D6 F6 G6 A6 C7 D7 F7 G7

// 旋律（每小节十六个十六分音符，null 为休止）
const LEAD = [
  [69, null, 72, 69, 67, null, 65, null, 69, null, 67, 65, 62, null, null, null],
  [67, null, 69, 72, 74, null, 72, null, 69, null, 67, 69, 72, null, null, null],
  [77, null, 74, 72, 69, null, 67, null, 65, null, 67, 69, 72, null, 74, null],
  [69, null, 67, 65, 62, null, 65, 67, 69, null, 72, 74, 69, null, null, null],
];

// 和声铺底：每小节 [根音, 五度, 八度]
const PAD_CHORDS = [
  [38, 45, 50], // D2 A2 D3
  [41, 48, 53], // F2 C3 F3
  [36, 43, 48], // C2 G2 C3
  [38, 45, 50], // D2 A2 D3
];

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class AudioEngine {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
    this.scene = 'menu';
    this.timer = null;
    this.nextTime = 0;
    this.step = 0;
    this.coinCombo = 0;
    this.lastCoinAt = 0;
    this.noiseBuffer = null;
    this.unlocked = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
    } catch {
      return false;
    }
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.7 : 0;
    const softClip = ctx.createDynamicsCompressor();
    softClip.threshold.value = -14;
    softClip.knee.value = 18;
    softClip.ratio.value = 5;
    softClip.attack.value = 0.004;
    softClip.release.value = 0.2;
    this.master.connect(softClip);
    softClip.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.55;
    this.musicBus.connect(this.master);

    this.leadBus = ctx.createGain();
    this.leadBus.gain.value = 0.9;
    const leadLp = ctx.createBiquadFilter();
    leadLp.type = 'lowpass';
    leadLp.frequency.value = 3800;
    this.leadBus.connect(leadLp);
    leadLp.connect(this.musicBus);

    this.padBus = ctx.createGain();
    this.padBus.gain.value = 0.5;
    const padLp = ctx.createBiquadFilter();
    padLp.type = 'lowpass';
    padLp.frequency.value = 640;
    this.padBus.connect(padLp);
    padLp.connect(this.musicBus);

    this.percBus = ctx.createGain();
    this.percBus.gain.value = 0.0;
    this.percBus.connect(this.musicBus);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.85;
    this.sfxBus.connect(this.master);

    // 简易混响：反馈延迟让古筝音色更空灵
    this.delay = ctx.createDelay(0.6);
    this.delay.delayTime.value = 0.29;
    const delayFb = ctx.createGain();
    delayFb.gain.value = 0.28;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2200;
    this.delay.connect(delayFilter);
    delayFilter.connect(delayFb);
    delayFb.connect(this.delay);
    delayFilter.connect(this.leadBus);

    // 噪声缓冲
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;

    this.unlocked = true;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this._setSceneGains(true);
    this.nextTime = ctx.currentTime + 0.08;
    this.step = 0;
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this._schedule(), 55);
    return true;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master && this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(enabled ? 0.7 : 0, t, 0.05);
    }
  }

  setScene(scene) {
    this.scene = scene;
    if (!this.ctx) return;
    this._setSceneGains(false);
  }

  _setSceneGains(immediate) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const musicTarget = this.scene === 'paused' ? 0.18 : this.scene === 'game' ? 0.62 : 0.45;
    const percTarget = this.scene === 'game' ? 0.85 : 0;
    const set = (param, value, tc) => {
      if (immediate) param.value = value;
      else {
        param.cancelScheduledValues(t);
        param.setTargetAtTime(value, t, tc);
      }
    };
    set(this.musicBus.gain, musicTarget, 0.25);
    set(this.percBus.gain, percTarget, 0.2);
  }

  _schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.nextTime < ctx.currentTime - 0.25) this.nextTime = ctx.currentTime + 0.05;
    let guard = 0;
    while (this.nextTime < ctx.currentTime + 0.16 && guard++ < 16) {
      this._scheduleStep(this.step, this.nextTime);
      this.step = (this.step + 1) % TOTAL_STEPS;
      this.nextTime += STEP_DUR;
    }
  }

  _scheduleStep(step, time) {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const beat = step % STEPS_PER_BAR;
    const inGame = this.scene === 'game';

    // 每小节开头铺和声与低音
    if (beat === 0) {
      const chord = PAD_CHORDS[bar];
      this._pad(chord, time, STEP_DUR * STEPS_PER_BAR - 0.15);
      this._bass(midiToFreq(chord[0]), time, 0.22);
      this._bass(midiToFreq(chord[0]), time + STEP_DUR * 8, 0.14);
    }

    // 古筝旋律
    const note = LEAD[bar][beat];
    if (note !== null) {
      const accent = beat === 0 ? 1.15 : beat % 4 === 0 ? 1 : 0.82;
      this._pluck(midiToFreq(note), time, 0.19 * accent, 0.95);
      if (inGame && beat % 8 === 0) this._pluck(midiToFreq(note + 12), time + 0.02, 0.055, 0.75);
    }

    // 游戏时加入节奏脉冲
    if (inGame) {
      if (beat === 0 || beat === 6 || beat === 8 || beat === 11) this._kick(time, beat === 0 ? 0.62 : 0.4);
      if (beat === 4 || beat === 12) this._wood(time, 0.16, 760);
      if (beat === 2 || beat === 10 || beat === 14) this._wood(time, 0.07, 1180);
      if (beat % 2 === 0) this._shaker(time, beat % 4 === 2 ? 0.05 : 0.028);
      if (bar === 3 && beat >= 12) this._tom(time, 0.1 + (beat - 12) * 0.035, 120 - (beat - 12) * 10);
    } else if (beat === 4 || beat === 12) {
      this._wood(time, 0.045, 880);
    }
  }

  // ---------- 乐器 ----------
  _env(gainNode, time, attack, peak, decay, sustain = 0.0001) {
    const g = gainNode.gain;
    g.cancelScheduledValues(time);
    g.setValueAtTime(0.0001, time);
    g.exponentialRampToValueAtTime(Math.max(peak, 0.0002), time + attack);
    g.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), time + attack + decay);
  }

  _pluck(freq, time, vol = 0.2, bright = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    this._env(out, time, 0.006, vol, 0.65, 0.0001);
    out.connect(this.leadBus);
    out.connect(this.delay);

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(freq * 0.982, time);
    o1.frequency.exponentialRampToValueAtTime(freq, time + 0.055);
    o1.connect(out);

    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2, time);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.3 * bright, time);
    g2.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);
    o2.connect(g2);
    g2.connect(out);

    const end = time + 0.8;
    o1.start(time);
    o2.start(time);
    o1.stop(end);
    o2.stop(end);
  }

  _pad(chord, time, dur) {
    const ctx = this.ctx;
    if (!ctx) return;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, time);
    bus.gain.exponentialRampToValueAtTime(0.085, time + 0.9);
    bus.gain.setValueAtTime(0.085, time + Math.max(dur - 0.7, 0.95));
    bus.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.35);
    bus.connect(this.padBus);
    chord.forEach((midi, idx) => {
      const freq = midiToFreq(midi + 12);
      for (const detune of idx === 2 ? [-5, 5] : [-8, 7]) {
        const o = ctx.createOscillator();
        o.type = idx === 0 ? 'triangle' : 'sawtooth';
        o.frequency.value = freq;
        o.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = idx === 0 ? 0.5 : idx === 1 ? 0.24 : 0.13;
        o.connect(g);
        g.connect(bus);
        o.start(time);
        o.stop(time + dur + 0.45);
      }
    });
  }

  _bass(freq, time, vol = 0.2) {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, time);
    const g = ctx.createGain();
    this._env(g, time, 0.04, vol, 1.15, 0.0001);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    o.connect(g);
    g.connect(lp);
    lp.connect(this.musicBus);
    o.start(time);
    o.stop(time + 1.35);
  }

  _kick(time, vol = 0.5) {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(135, time);
    o.frequency.exponentialRampToValueAtTime(42, time + 0.13);
    const g = ctx.createGain();
    this._env(g, time, 0.004, vol, 0.24, 0.0001);
    o.connect(g);
    g.connect(this.percBus);
    o.start(time);
    o.stop(time + 0.3);
  }

  _tom(time, vol, startFreq) {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(startFreq * 1.5, time);
    o.frequency.exponentialRampToValueAtTime(startFreq * 0.7, time + 0.12);
    const g = ctx.createGain();
    this._env(g, time, 0.003, vol, 0.16, 0.0001);
    o.connect(g);
    g.connect(this.percBus);
    o.start(time);
    o.stop(time + 0.2);
  }

  _wood(time, vol = 0.12, freq = 800) {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(freq, time);
    o.frequency.exponentialRampToValueAtTime(freq * 0.72, time + 0.035);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 2.5;
    const g = ctx.createGain();
    this._env(g, time, 0.002, vol, 0.075, 0.0001);
    o.connect(bp);
    bp.connect(g);
    g.connect(this.percBus);
    o.start(time);
    o.stop(time + 0.1);
  }

  _shaker(time, vol = 0.04) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = ctx.createGain();
    this._env(g, time, 0.003, vol, 0.055, 0.0001);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.percBus);
    src.start(time, Math.random() * 0.3, 0.09);
  }

  // ---------- 音效 ----------
  _tone({ type = 'sine', f0, f1 = f0, dur = 0.15, vol = 0.15, attack = 0.008, dest = null, delay = 0 }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = ctx.createGain();
    this._env(g, t, attack, vol, dur, 0.0001);
    o.connect(g);
    g.connect(dest || this.sfxBus);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  _noise({ dur = 0.2, vol = 0.12, f0 = 1200, f1 = f0, q = 1.2, type = 'bandpass', delay = 0, attack = 0.005 }) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    const g = ctx.createGain();
    this._env(g, t, attack, vol, dur, 0.0001);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + attack + dur + 0.05);
  }

  sfx(name, opt = {}) {
    if (!this.ctx || !this.enabled) return;
    switch (name) {
      case 'button':
        this._tone({ type: 'triangle', f0: 720, f1: 560, dur: 0.06, vol: 0.11 });
        break;
      case 'start':
        this._noise({ dur: 0.38, vol: 0.1, f0: 300, f1: 2400, q: 0.7 });
        [62, 69, 74, 77, 81].forEach((m, i) =>
          this._tone({ type: 'triangle', f0: midiToFreq(m), dur: 0.28, vol: 0.12, delay: 0.05 + i * 0.055 }),
        );
        break;
      case 'lane':
        this._tone({ type: 'sine', f0: opt.dir < 0 ? 520 : 640, f1: opt.dir < 0 ? 440 : 760, dur: 0.09, vol: 0.075 });
        this._noise({ dur: 0.12, vol: 0.045, f0: 1800, f1: 900, q: 1 });
        break;
      case 'jump':
        this._tone({ type: 'sine', f0: 250, f1: 690, dur: 0.16, vol: 0.12 });
        this._noise({ dur: 0.18, vol: 0.055, f0: 800, f1: 2200, q: 0.9 });
        break;
      case 'land':
        this._tone({ type: 'sine', f0: 140, f1: 60, dur: 0.11, vol: 0.12 });
        break;
      case 'slide':
        this._noise({ dur: 0.34, vol: 0.13, f0: 1600, f1: 260, q: 0.8 });
        this._tone({ type: 'triangle', f0: 220, f1: 110, dur: 0.22, vol: 0.06 });
        break;
      case 'coin': {
        const now = this.ctx.currentTime;
        if (now - this.lastCoinAt > 1.1) this.coinCombo = 0;
        this.lastCoinAt = now;
        const midi = SCALE_HIGH[this.coinCombo % SCALE_HIGH.length];
        this.coinCombo++;
        const f = midiToFreq(midi);
        this._tone({ type: 'triangle', f0: f, dur: 0.09, vol: 0.085 });
        this._tone({ type: 'sine', f0: f * 2, dur: 0.12, vol: 0.045, delay: 0.012 });
        break;
      }
      case 'powerup': {
        const notes = [74, 77, 79, 81, 84, 86];
        notes.forEach((m, i) => {
          this._tone({ type: 'triangle', f0: midiToFreq(m), dur: 0.25, vol: 0.11, delay: i * 0.055 });
          this._tone({ type: 'sine', f0: midiToFreq(m + 12), dur: 0.2, vol: 0.04, delay: i * 0.055 + 0.01 });
        });
        this._noise({ dur: 0.5, vol: 0.05, f0: 3500, f1: 7000, q: 0.8, delay: 0.05 });
        break;
      }
      case 'shield-break':
        this._noise({ dur: 0.36, vol: 0.2, f0: 3800, f1: 500, q: 0.8 });
        this._tone({ type: 'sawtooth', f0: 820, f1: 170, dur: 0.3, vol: 0.11 });
        this._tone({ type: 'sine', f0: 1400, f1: 700, dur: 0.2, vol: 0.08, delay: 0.03 });
        break;
      case 'hit':
        this._tone({ type: 'sine', f0: 130, f1: 34, dur: 0.42, vol: 0.42 });
        this._noise({ dur: 0.34, vol: 0.3, f0: 700, f1: 140, q: 0.6, type: 'lowpass' });
        this._tone({ type: 'sawtooth', f0: 180, f1: 55, dur: 0.3, vol: 0.13 });
        break;
      case 'gameover':
        [74, 69, 67, 62].forEach((m, i) =>
          this._tone({ type: 'triangle', f0: midiToFreq(m), dur: 0.55, vol: 0.11, delay: 0.12 + i * 0.16 }),
        );
        break;
      case 'milestone':
        [74, 81].forEach((m, i) =>
          this._tone({ type: 'triangle', f0: midiToFreq(m), dur: 0.4, vol: 0.1, delay: i * 0.09 }),
        );
        this._tone({ type: 'sine', f0: midiToFreq(86), dur: 0.5, vol: 0.06, delay: 0.18 });
        break;
      case 'upgrade':
        [62, 67, 69, 74, 79].forEach((m, i) =>
          this._tone({ type: 'triangle', f0: midiToFreq(m), dur: 0.3, vol: 0.12, delay: i * 0.06 }),
        );
        this._noise({ dur: 0.45, vol: 0.045, f0: 5000, f1: 8000, q: 0.8, delay: 0.08 });
        break;
      case 'deny':
        this._tone({ type: 'square', f0: 190, f1: 150, dur: 0.12, vol: 0.055 });
        this._tone({ type: 'square', f0: 150, f1: 120, dur: 0.14, vol: 0.055, delay: 0.1 });
        break;
      default:
        break;
    }
  }
}
