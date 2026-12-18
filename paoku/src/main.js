import './style.css';
import { Game } from './game/Game.js';
import { AudioEngine } from './game/audio.js';
import { loadSave, writeSave } from './game/storage.js';
import { POWERUP_KEYS, POWERUPS, UPGRADES, MAX_LEVEL, upgradeCost, powerDuration } from './game/config.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const canvas = $('game-canvas');
const DEBUG = new URLSearchParams(location.search).has('debug');

const save = loadSave();
const audio = new AudioEngine(save.sound);

const ui = {
  screenLoading: $('screen-loading'),
  loaderError: $('loader-error'),
  btnSoundHome: $('btn-sound-home'),
  btnHapticHome: $('btn-haptic-home'),
  btnStart: $('btn-start'),
  btnUpgrades: $('btn-upgrades'),
  btnHelp: $('btn-help'),
  upgradeDot: $('upgrade-dot'),
  homeBest: $('home-best'),
  homeDistance: $('home-distance'),
  homeCoins: $('home-coins'),

  hud: $('hud'),
  btnPause: $('btn-pause'),
  hudScore: $('hud-score'),
  hudMult: $('hud-mult'),
  hudDistance: $('hud-distance'),
  hudCoins: $('hud-coins'),
  powerupStack: $('powerup-stack'),
  hudHint: $('hud-hint'),
  milestone: $('milestone-layer'),
  msNum: $('ms-num'),
  msLabel: $('ms-label'),
  fxFlash: $('fx-flash'),
  toastLayer: $('toast-layer'),

  modalPause: $('modal-pause'),
  pauseScore: $('pause-score'),
  pauseDistance: $('pause-distance'),
  pauseNote: $('pause-note'),
  btnResume: $('btn-resume'),
  btnRestart: $('btn-restart'),
  btnPauseHome: $('btn-pause-home'),
  btnSoundPause: $('btn-sound-pause'),
  btnHapticPause: $('btn-haptic-pause'),

  modalGameOver: $('modal-gameover'),
  overRecord: $('over-record'),
  overKicker: $('over-kicker'),
  overTitle: $('over-title'),
  overQuote: $('over-quote'),
  overScore: $('over-score'),
  overDistance: $('over-distance'),
  overCoins: $('over-coins'),
  overBest: $('over-best'),
  btnAgain: $('btn-again'),
  btnHome: $('btn-home'),

  sheetUpgrades: $('sheet-upgrades'),
  upgradeBank: $('upgrade-bank'),
  upgradeList: $('upgrade-list'),
  sheetHelp: $('sheet-help'),
};

const fmt = (n) => String(Math.max(0, Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------- 状态与工具 ----------------

let game = null;
let currentSheet = null;
let hintTimer = 0;
let countAnim = 0;
let msTimer = 0;

function setAppState(state) {
  app.dataset.state = state;
}

function haptic(pattern) {
  if (!save.haptics) return;
  if (typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      /* 某些浏览器可能禁用震动 */
    }
  }
}

function ensureAudio() {
  if (!save.sound) return;
  if (!audio.ctx) {
    const ok = audio.init();
    if (!ok) return;
    const st = app.dataset.state;
    audio.setScene(st === 'paused' ? 'paused' : st === 'playing' || st === 'dying' || st === 'gameover' ? 'game' : 'menu');
  } else if (audio.ctx.state === 'suspended') {
    audio.ctx.resume().catch(() => {});
  }
}

// ---------------- 轻提示 / 闪光 / 里程碑 ----------------

function showToast(text, icon = 'spark', color = '#f4c56f', duration = 1900) {
  while (ui.toastLayer.children.length >= 2) ui.toastLayer.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.style.setProperty('--c', color);
  el.innerHTML = `<svg class="ico" aria-hidden="true"><use href="#i-${icon}" /></svg><span>${escapeHtml(text)}</span>`;
  ui.toastLayer.appendChild(el);
  setTimeout(() => {
    if (!el.isConnected) return;
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 320);
  }, duration);
}

function triggerFlash(kind) {
  const map = { hit: 'flash-hit', gold: 'flash-gold', shield: 'flash-gold', magnet: 'flash-cyan', double: 'flash-orange' };
  ui.fxFlash.className = 'fx-flash';
  void ui.fxFlash.offsetWidth;
  ui.fxFlash.classList.add(map[kind] || 'flash-gold');
}

const MILESTONE_LABELS = {
  500: '御风而行',
  1000: '云海踏浪',
  1500: '古殿惊鸿',
  2000: '灵墟无双',
  2500: '一骑绝尘',
  3000: '踏碎星河',
  4000: '万古流芳',
  5000: '灵墟传说',
};

function showMilestone(m) {
  ui.msNum.textContent = fmt(m);
  ui.msLabel.textContent = MILESTONE_LABELS[m] || '疾行不止';
  ui.milestone.classList.remove('show');
  void ui.milestone.offsetWidth;
  ui.milestone.classList.add('show');
  clearTimeout(msTimer);
  msTimer = setTimeout(() => ui.milestone.classList.remove('show'), 2050);
  haptic(14);
}

function clearMilestone() {
  clearTimeout(msTimer);
  ui.milestone.classList.remove('show');
}

// ---------------- HUD ----------------

const powerChips = {};
POWERUP_KEYS.forEach((key) => {
  const def = UPGRADES[key];
  const el = document.createElement('div');
  el.className = 'power-chip';
  el.dataset.key = key;
  el.style.setProperty('--c', def.color);
  el.hidden = true;
  el.innerHTML = `
    <span class="power-ico"><svg class="ico" aria-hidden="true"><use href="#i-${def.icon}" /></svg></span>
    <div class="power-info">
      <div class="power-name"><span>${def.name}</span><span class="power-time"></span></div>
      <div class="power-bar"><i></i></div>
    </div>`;
  ui.powerupStack.appendChild(el);
  powerChips[key] = { el, time: el.querySelector('.power-time'), bar: el.querySelector('.power-bar i') };
});

const hudCache = { score: -1, distance: -1, coins: -1, mult: -1 };

function resetHudCache() {
  hudCache.score = -1;
  hudCache.distance = -1;
  hudCache.coins = -1;
  hudCache.mult = -1;
  for (const key of POWERUP_KEYS) {
    powerChips[key].el.hidden = true;
    powerChips[key].time.textContent = '';
    powerChips[key].bar.style.width = '100%';
  }
}

function updateHud(h) {
  if (!h) return;
  if (h.score !== hudCache.score) {
    ui.hudScore.textContent = fmt(h.score);
    hudCache.score = h.score;
  }
  if (h.distance !== hudCache.distance) {
    ui.hudDistance.textContent = fmt(h.distance);
    hudCache.distance = h.distance;
  }
  if (h.coins !== hudCache.coins) {
    ui.hudCoins.textContent = fmt(h.coins);
    hudCache.coins = h.coins;
  }
  if (h.mult !== hudCache.mult) {
    ui.hudMult.hidden = h.mult <= 1;
    hudCache.mult = h.mult;
  }
  for (const key of POWERUP_KEYS) {
    const t = h.powerups[key];
    const total = h.totals[key] || 1;
    const chip = powerChips[key];
    if (t > 0) {
      if (chip.el.hidden) chip.el.hidden = false;
      const txt = `${t < 3 ? t.toFixed(1) : Math.ceil(t)}s`;
      if (chip.time.textContent !== txt) chip.time.textContent = txt;
      chip.bar.style.width = `${Math.max(0, Math.min(100, (t / total) * 100))}%`;
    } else if (!chip.el.hidden) {
      chip.el.hidden = true;
    }
  }
}

function showHudHint() {
  if (save.runs >= 3) return;
  ui.hudHint.classList.add('is-visible');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(hideHudHint, 8000);
}

function hideHudHint() {
  clearTimeout(hintTimer);
  ui.hudHint.classList.remove('is-visible');
}

// ---------------- 设置与首页 ----------------

function refreshHome() {
  ui.homeBest.textContent = fmt(save.bestScore);
  ui.homeDistance.textContent = fmt(save.bestDistance);
  ui.homeCoins.textContent = fmt(save.coins);
  const canUpgrade = POWERUP_KEYS.some((key) => {
    const cost = upgradeCost(key, save.upgrades[key]);
    return cost != null && save.coins >= cost;
  });
  ui.upgradeDot.hidden = !canUpgrade;
}

function syncSettingsUI() {
  const soundIcon = save.sound ? '#i-sound' : '#i-mute';
  for (const btn of [ui.btnSoundHome, ui.btnSoundPause]) {
    btn.setAttribute('aria-pressed', String(save.sound));
    btn.classList.toggle('is-off', !save.sound);
    const use = btn.querySelector('use');
    if (use) use.setAttribute('href', soundIcon);
  }
  ui.btnSoundHome.setAttribute('aria-label', save.sound ? '关闭音效' : '开启音效');
  for (const btn of [ui.btnHapticHome, ui.btnHapticPause]) {
    btn.setAttribute('aria-pressed', String(save.haptics));
    btn.classList.toggle('is-off', !save.haptics);
  }
  ui.btnHapticHome.setAttribute('aria-label', save.haptics ? '关闭震动' : '开启震动');
}

function toggleSound() {
  save.sound = !save.sound;
  if (save.sound) {
    writeSave(save);
    ensureAudio();
    audio.setEnabled(true);
    audio.sfx('button');
  } else {
    audio.setEnabled(false);
    writeSave(save);
  }
  syncSettingsUI();
}

function toggleHaptic() {
  save.haptics = !save.haptics;
  writeSave(save);
  syncSettingsUI();
  if (save.haptics) haptic(12);
}

// ---------------- 灵器阁 ----------------

function renderUpgrades() {
  ui.upgradeBank.textContent = fmt(save.coins);
  ui.upgradeList.innerHTML = '';
  for (const key of POWERUP_KEYS) {
    const def = UPGRADES[key];
    const level = save.upgrades[key];
    const cost = upgradeCost(key, level);
    const cur = powerDuration(key, level);
    const next = level < MAX_LEVEL ? powerDuration(key, level + 1) : null;
    let pips = '';
    for (let i = 0; i < MAX_LEVEL; i++) pips += `<span class="pip${i < level ? ' on' : ''}"></span>`;
    const effect = next != null ? `持续 ${cur.toFixed(1)} → ${next.toFixed(1)}s` : `持续 ${cur.toFixed(1)}s`;
    let btnHtml;
    if (cost == null) {
      btnHtml = `<button class="buy-btn is-max" type="button" disabled aria-label="${def.name}已满阶">已满阶</button>`;
    } else {
      const poor = save.coins < cost;
      btnHtml = `<button class="buy-btn${poor ? ' is-poor' : ''}" type="button" data-key="${key}" aria-label="淬炼${def.name}，消耗${cost}灵珠${poor ? '，灵珠不足' : ''}">
        <span class="cost"><svg class="ico" aria-hidden="true"><use href="#i-orb" /></svg>${cost}</span><small>淬炼</small>
      </button>`;
    }
    const card = document.createElement('div');
    card.className = 'upgrade-card';
    card.dataset.upgrade = key;
    card.style.setProperty('--c', def.color);
    card.innerHTML = `
      <div class="upgrade-ico"><svg class="ico" aria-hidden="true"><use href="#i-${def.icon}" /></svg></div>
      <div class="upgrade-body">
        <div class="upgrade-name-row">
          <span class="upgrade-name">${def.name}</span>
          <span class="upgrade-tag">${def.tagline}</span>
        </div>
        <div class="upgrade-desc">${def.desc}</div>
        <div class="upgrade-meta">
          <span class="pips" aria-label="当前等级 ${level} / ${MAX_LEVEL}">${pips}</span>
          <span class="upgrade-effect">${effect}</span>
        </div>
      </div>
      ${btnHtml}`;
    ui.upgradeList.appendChild(card);
  }
}

function handleBuy(key, btn) {
  const level = save.upgrades[key];
  const cost = upgradeCost(key, level);
  if (cost == null) return;
  ensureAudio();
  if (save.coins < cost) {
    audio.sfx('deny');
    haptic(20);
    showToast('灵珠不足，再跑一局吧', 'orb', '#ff9f7a', 1600);
    btn.classList.remove('shake');
    void btn.offsetWidth;
    btn.classList.add('shake');
    return;
  }
  const def = UPGRADES[key];
  save.coins -= cost;
  save.upgrades[key] = level + 1;
  writeSave(save);
  game.setUpgrades(save.upgrades);
  audio.sfx('upgrade');
  haptic([10, 20, 30]);
  showToast(`${def.name} 淬炼至 Lv.${level + 1}`, def.icon, def.color, 1900);
  refreshHome();
  renderUpgrades();
  const card = ui.upgradeList.querySelector(`[data-upgrade="${key}"]`);
  if (card) card.classList.add('just-bought');
}

ui.upgradeList.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-key]');
  if (btn) handleBuy(btn.dataset.key, btn);
});

// ---------------- 抽屉开关 ----------------

function openSheet(name) {
  ensureAudio();
  audio.sfx('button');
  closeSheets();
  if (name === 'upgrades') {
    renderUpgrades();
    ui.sheetUpgrades.hidden = false;
  } else if (name === 'help') {
    ui.sheetHelp.hidden = false;
  }
  currentSheet = name;
}

function closeSheets() {
  ui.sheetUpgrades.hidden = true;
  ui.sheetHelp.hidden = true;
  currentSheet = null;
}

document.querySelectorAll('[data-close]').forEach((el) => {
  el.addEventListener('click', () => {
    closeSheets();
    if (audio.ctx) audio.sfx('button');
  });
});

// ---------------- 跑局流程 ----------------

function cancelCountAnim() {
  if (countAnim) {
    cancelAnimationFrame(countAnim);
    countAnim = 0;
  }
}

function animateCount(el, target) {
  cancelCountAnim();
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || target <= 0) {
    el.textContent = fmt(target);
    return;
  }
  const dur = 760;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(target * eased);
    if (t < 1) {
      countAnim = requestAnimationFrame(step);
    } else {
      el.textContent = fmt(target);
      countAnim = 0;
    }
  };
  countAnim = requestAnimationFrame(step);
}

function prepareRunUI() {
  cancelCountAnim();
  clearTimeout(msTimer);
  ui.msNum.textContent = '';
  ui.msLabel.textContent = '';
  ui.milestone.classList.remove('show');
  ui.modalPause.hidden = true;
  ui.modalGameOver.hidden = true;
  closeSheets();
  hideHudHint();
  resetHudCache();
  ui.fxFlash.className = 'fx-flash';
  if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  setAppState('playing');
}

function startRun() {
  if (!game) return;
  ensureAudio();
  audio.setEnabled(save.sound);
  audio.sfx('start');
  haptic(14);
  prepareRunUI();
  game.setUpgrades(save.upgrades);
  game.startRun();
  showHudHint();
}

function openPause() {
  if (!game || game.mode !== 'playing') return;
  if (!game.pause()) return;
  cancelCountAnim();
  hideHudHint();
  ui.pauseScore.textContent = fmt(game.score);
  ui.pauseDistance.textContent = fmt(game.distance);
  ui.pauseNote.textContent = game.runCoins > 0 ? `返回古殿将保留本局 ${fmt(game.runCoins)} 枚灵珠` : '云海之上，暂歇片刻';
  syncSettingsUI();
  setAppState('paused');
  ui.modalPause.hidden = false;
  try {
    ui.btnResume.focus({ preventScroll: true });
  } catch {
    /* ignore */
  }
}

function resumeGame() {
  if (!game) return;
  ensureAudio();
  if (!game.resume()) return;
  ui.modalPause.hidden = true;
  setAppState('playing');
  if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  if (audio.ctx) audio.sfx('button');
  cancelCountAnim();
  if (save.runs < 3) showHudHint();
}

function bankCoins(summary, countRun = true) {
  if (!summary) return;
  save.coins += summary.coins;
  save.totalCoins += summary.coins;
  if (countRun) save.runs += 1;
  save.tutorialSeen = true;
  writeSave(save);
  refreshHome();
}

function restartFromPause() {
  if (!game) return;
  const summary = game.getRunSummary();
  bankCoins(summary, true);
  hideHudHint();
  startRun();
}

function quitToHome() {
  if (!game) return;
  const summary = game.mode === 'playing' || game.mode === 'paused' ? game.quitToMenu() : null;
  if (summary) bankCoins(summary, true);
  ui.modalPause.hidden = true;
  ui.modalGameOver.hidden = true;
  hideHudHint();
  resetHudCache();
  cancelCountAnim();
  setAppState('home');
  if (audio.ctx) audio.sfx('button');
  if (summary && summary.coins > 0) showToast(`已带回 ${fmt(summary.coins)} 枚灵珠`, 'orb', '#ffd27a', 2100);
}

function goHomeFromGameOver() {
  if (!game) return;
  ui.modalGameOver.hidden = true;
  cancelCountAnim();
  game.enterMenu();
  hideHudHint();
  resetHudCache();
  setAppState('home');
  if (audio.ctx) audio.sfx('button');
}

function populateOverModal(summary, meta) {
  ui.overRecord.hidden = !meta.newRecord;
  ui.overDistance.textContent = fmt(summary.distance);
  ui.overCoins.textContent = fmt(summary.coins);
  ui.overBest.textContent = fmt(save.bestScore);
  const causeName = { low: '镇石', gate: '横梁', pillar: '灵柱' }[summary.cause] || '古殿守卫';
  if (meta.newRecord) {
    ui.overKicker.textContent = '灵碑留名';
    ui.overTitle.textContent = '疾行如风';
    ui.overQuote.textContent =
      meta.newDistance && summary.distance > 0
        ? `疾行 ${fmt(summary.distance)} 米，灵蕴与距离纪录同时刻下。`
        : '古殿的尘埃落定，你的名字被刻上灵碑。';
  } else if (meta.prevBest > 0 && summary.score === meta.prevBest) {
    ui.overKicker.textContent = '并驾齐驱';
    ui.overTitle.textContent = '棋逢对手';
    ui.overQuote.textContent = '与历史最佳并肩，再进一步便是新的灵碑。';
  } else if (save.bestScore > 0 && summary.score >= save.bestScore * 0.8) {
    ui.overKicker.textContent = '虽败犹荣';
    ui.overTitle.textContent = '只差一步';
    ui.overQuote.textContent = `被${causeName}拦下了去路，距最高灵蕴仅差 ${fmt(save.bestScore - summary.score)}。`;
  } else {
    ui.overKicker.textContent = '旅程终章';
    ui.overTitle.textContent = '惜败古墟';
    ui.overQuote.textContent = `被${causeName}拦下了去路，下一程再破纪录。`;
  }
  ui.overScore.textContent = '0';
  animateCount(ui.overScore, summary.score);
}

function handleGameOver(summary) {
  const prevBest = save.bestScore;
  const prevDistance = save.bestDistance;
  const newRecord = summary.score > prevBest && summary.score > 0;
  const newDistance = summary.distance > prevDistance && summary.distance > 0;
  save.bestScore = Math.max(prevBest, summary.score);
  save.bestDistance = Math.max(prevDistance, summary.distance);
  save.coins += summary.coins;
  save.totalCoins += summary.coins;
  save.runs += 1;
  save.tutorialSeen = true;
  writeSave(save);
  refreshHome();
  renderUpgrades();
  populateOverModal(summary, { newRecord, newDistance, prevBest });
  hideHudHint();
  setAppState('gameover');
  ui.modalGameOver.hidden = false;
  audio.setScene('menu');
  haptic([20, 30, 60]);
  try {
    ui.btnAgain.focus({ preventScroll: true });
  } catch {
    /* ignore */
  }
}

// ---------------- Game 钩子 ----------------

const hooks = {
  audio,
  haptic,
  onHud: updateHud,
  onPowerup: (type, info) => {
    showToast(info.toast, info.icon, info.color, 2000);
  },
  onShieldBreak: () => {
    showToast('金钟护体 · 化险为夷', 'shield', '#ffd27a', 1800);
  },
  onMilestone: (m) => showMilestone(m),
  onCrash: () => {
    hideHudHint();
    setAppState('dying');
  },
  onGameOver: (summary) => handleGameOver(summary),
  flash: triggerFlash,
};

// ---------------- 按钮与输入绑定 ----------------

ui.btnStart.addEventListener('click', startRun);
ui.btnAgain.addEventListener('click', startRun);
ui.btnUpgrades.addEventListener('click', () => openSheet('upgrades'));
ui.btnHelp.addEventListener('click', () => openSheet('help'));
ui.btnSoundHome.addEventListener('click', toggleSound);
ui.btnHapticHome.addEventListener('click', toggleHaptic);
ui.btnSoundPause.addEventListener('click', toggleSound);
ui.btnHapticPause.addEventListener('click', toggleHaptic);
ui.btnPause.addEventListener('click', openPause);
ui.btnResume.addEventListener('click', resumeGame);
ui.btnRestart.addEventListener('click', restartFromPause);
ui.btnPauseHome.addEventListener('click', quitToHome);
ui.btnHome.addEventListener('click', goHomeFromGameOver);
ui.modalPause.querySelector('[data-action="resume"]').addEventListener('click', resumeGame);

// 键盘
const KEY_ACTION = {
  ArrowLeft: 'left',
  a: 'left',
  A: 'left',
  ArrowRight: 'right',
  d: 'right',
  D: 'right',
  ArrowUp: 'up',
  w: 'up',
  W: 'up',
  ' ': 'up',
  Spacebar: 'up',
  ArrowDown: 'down',
  s: 'down',
  S: 'down',
};

window.addEventListener('keydown', (e) => {
  if (!game) return;
  const st = app.dataset.state;
  if (e.key === 'Escape') {
    if (currentSheet) {
      e.preventDefault();
      closeSheets();
      return;
    }
    if (st === 'paused') {
      e.preventDefault();
      resumeGame();
      return;
    }
    if (st === 'playing') {
      e.preventDefault();
      openPause();
      return;
    }
  }
  if (e.key === 'p' || e.key === 'P') {
    if (st === 'playing') {
      e.preventDefault();
      openPause();
      return;
    }
    if (st === 'paused') {
      e.preventDefault();
      resumeGame();
      return;
    }
  }
  if (st !== 'playing' || e.repeat) return;
  const action = KEY_ACTION[e.key];
  if (action) {
    e.preventDefault();
    game.input(action);
  }
});

// 触摸 / 鼠标滑动
let swipe = null;
const swipeThreshold = () => Math.max(16, Math.min(window.innerWidth, window.innerHeight) * 0.032);

canvas.addEventListener('pointerdown', (e) => {
  if (!game || app.dataset.state !== 'playing' || game.mode !== 'playing') return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (swipe) return;
  swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, fired: false };
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  e.preventDefault();
});

canvas.addEventListener('pointermove', (e) => {
  if (!swipe || e.pointerId !== swipe.id || swipe.fired) return;
  if (!game || game.mode !== 'playing') {
    swipe = null;
    return;
  }
  const dx = e.clientX - swipe.x;
  const dy = e.clientY - swipe.y;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < swipeThreshold()) return;
  swipe.fired = true;
  if (ax > ay * 1.08) game.input(dx > 0 ? 'right' : 'left');
  else game.input(dy > 0 ? 'down' : 'up');
});

const endSwipe = (e) => {
  if (swipe && (!e || e.pointerId === swipe.id)) swipe = null;
};
canvas.addEventListener('pointerup', endSwipe);
canvas.addEventListener('pointercancel', endSwipe);
canvas.addEventListener('lostpointercapture', endSwipe);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// 阻止双指缩放 / 页面滚动
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  },
  { passive: false },
);
app.addEventListener('dragstart', (e) => e.preventDefault());

// 切到后台时自动暂停
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && game.mode === 'playing') openPause();
});

// ---------------- 启动 ----------------

try {
  game = new Game(canvas, hooks);
} catch (err) {
  console.error('[灵墟疾行] 初始化失败:', err);
  ui.loaderError.hidden = false;
  ui.loaderError.textContent = '未能启动 3D 画面：请使用支持 WebGL 的新版 Chrome / Edge / Safari，或在浏览器设置中开启硬件加速后重试。';
  ui.screenLoading.classList.remove('is-done');
  throw err;
}

game.setUpgrades(save.upgrades);
refreshHome();
syncSettingsUI();
resetHudCache();
setAppState('home');

// 隐藏加载页
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    ui.screenLoading.classList.add('is-done');
    setTimeout(() => {
      ui.screenLoading.hidden = true;
    }, 620);
  });
});

// PWA：生产构建下注册 Service Worker，支持添加到主屏幕与离线游玩
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[灵墟疾行] 离线缓存注册失败：', err);
    });
  });
}

// 调试接口（仅在 URL 带 ?debug 时暴露，用于自动化验收）
if (DEBUG) {
  window.__LINGXU__ = Object.assign(game.createDebugApi(), {
    game,
    audio,
    getSave: () => JSON.parse(JSON.stringify(save)),
    setBankCoins(n) {
      save.coins = Math.max(0, Math.floor(Number(n) || 0));
      writeSave(save);
      refreshHome();
      renderUpgrades();
      return save.coins;
    },
    startRun,
    openPause,
    resumeGame,
    quitToHome,
    goHomeFromGameOver,
    restartFromPause,
    openSheet,
    closeSheets,
    toggleSound,
    toggleHaptic,
    showToast,
    getAppState: () => app.dataset.state,
    getUi: () => ({
      homeHidden: getComputedStyle($('screen-home')).display === 'none',
      pauseOpen: !ui.modalPause.hidden,
      gameoverOpen: !ui.modalGameOver.hidden,
      upgradesOpen: !ui.sheetUpgrades.hidden,
      helpOpen: !ui.sheetHelp.hidden,
      hintVisible: ui.hudHint.classList.contains('is-visible'),
      loaderHidden: ui.screenLoading.hidden,
    }),
  });
}
