/*
 * Merge Planet · UI and app flows
 * Handles: start / pause / results / star map / sound toggle / ad frequency / ambient background
 */
(function () {
  'use strict';

  var CONFIG = window.GAME_CONFIG;
  var INFO = window.PLANET_INFO;
  var RADII = window.PLANET_RADII;
  if (!CONFIG || !INFO || !RADII) return;

  var WORLD = CONFIG.world;
  var GAMEPLAY = CONFIG.gameplay;
  var AD_CFG = CONFIG.ad;
  var MAX_TIER = RADII.length - 1;
  var TAU = Math.PI * 2;
  var OVERLAY_NAMES = ['start', 'help', 'pause', 'gameOver', 'discovery'];

  function byId(id) {
    return document.getElementById(id);
  }

  function formatNumber(value) {
    var n = Number(value) || 0;
    try {
      return n.toLocaleString('en-US');
    } catch (e) {
      return String(n);
    }
  }

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  var dom = {};
  var overlays = {};
  var inertNodes = [];
  var art = null;
  var audio = null;
  var ads = null;
  var game = null;
  var profile = null;
  var reducedMotion = false;

  var activeOverlay = null;
  var helpReturn = 'start';
  var waiting = false;
  var runTransitionBusy = false;
  var exitBusy = false;
  var adBusy = false;
  var hasDroppedOnce = false;
  var completedRuns = 0;
  var lastInterstitialAt = 0;
  var lastInterstitialRunMark = -1;
  var lastRunDuration = 0;
  var lastSummary = null;

  var coachTimer = null;
  var discoverTimer = null;
  var toastTimer = null;

  var heroRunning = false;
  var spaceStarted = false;
  var spaceState = null;

  /* ------------------------------------------------------------------ */
  /* Local storage                                                       */
  /* ------------------------------------------------------------------ */

  function readStore(key, fallback) {
    try {
      var raw = window.localStorage.getItem(CONFIG.storagePrefix + key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      window.localStorage.setItem(CONFIG.storagePrefix + key, JSON.stringify(value));
    } catch (e) {}
  }

  function loadProfile() {
    var best = Number(readStore('best', 0));
    if (!isFinite(best) || best < 0) best = 0;
    best = Math.floor(best);

    var muted = readStore('muted', false) === true;
    var discovered = new Set();
    // Starting drop tiers are unlocked by default.
    for (var i = 0; i < GAMEPLAY.dropTiers.length; i++) {
      discovered.add(GAMEPLAY.dropTiers[i]);
    }
    var stored = readStore('discovered', null);
    var storedChanged = false;
    if (Array.isArray(stored)) {
      for (var j = 0; j < stored.length; j++) {
        var tier = Number(stored[j]);
        if (isFinite(tier) && tier >= 0 && tier <= MAX_TIER && !discovered.has(tier)) {
          discovered.add(tier);
          storedChanged = true;
        }
      }
    }
    if (storedChanged) writeStore('discovered', Array.from(discovered).sort(function (a, b) { return a - b; }));

    return { best: best, muted: muted, discovered: discovered };
  }

  function saveDiscovered() {
    writeStore('discovered', Array.from(profile.discovered).sort(function (a, b) { return a - b; }));
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */

  function boot() {
    cacheDom();
    if (!cacheSupport()) {
      showFatalMessage();
      return;
    }

    reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    profile = loadProfile();
    art = new window.PlanetArt();
    audio = new window.Sfx(profile.muted);
    ads = new window.AdManager(AD_CFG);

    buildDex();
    buildRoute();
    initSpace();
    fitBoard();

    game = new window.PlanetGame(dom.gameCanvas, {
      art: art,
      sfx: audio,
      best: profile.best,
      reducedMotion: reducedMotion,
      hooks: createGameHooks()
    });

    bindUi();
    updateSoundButton();
    setBestDisplays();
    updateNextPreview(GAMEPLAY.dropTiers[0]);
    hideWaiting();
    showOverlay('start', false);
    syncChrome();

    window.addEventListener('resize', function () {
      resizeSpace();
      fitBoard();
      positionToast();
    });
    window.addEventListener('orientationchange', function () {
      window.setTimeout(function () {
        resizeSpace();
        fitBoard();
      }, 260);
    });
    if (window.ResizeObserver) {
      var ro = new window.ResizeObserver(function () {
        fitBoard();
      });
      ro.observe(dom.boardWrap);
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Notify the native shell that the H5 assets are ready (reserved by huhu.js).
    try {
      if (typeof window.HUHU_gameLoadingCompleted === 'function') {
        window.HUHU_gameLoadingCompleted();
      }
    } catch (e) {}

    if (/[?&]debug=1(?:&|$)/.test(window.location.search)) {
      window.MergePlanetApp = {
        game: game,
        ads: ads,
        profile: profile,
        hooks: createGameHooks(),
        launchNewGame: launchNewGame,
        beginNewRun: beginNewRun
      };
    }
  }

  function cacheDom() {
    dom.app = byId('app');
    dom.shell = byId('shell');
    dom.spaceCanvas = byId('spaceCanvas');
    dom.topbar = document.querySelector('.topbar');
    dom.hud = document.querySelector('.hud');
    dom.dex = document.querySelector('.dex');
    dom.soundBtn = byId('soundBtn');
    dom.pauseBtn = byId('pauseBtn');
    dom.scoreValue = byId('scoreValue');
    dom.bestValue = byId('bestValue');
    dom.nextCanvas = byId('nextCanvas');
    dom.nextName = byId('nextName');
    dom.boardWrap = byId('boardWrap');
    dom.boardStage = byId('boardStage');
    dom.gameCanvas = byId('gameCanvas');
    dom.dangerBanner = byId('dangerBanner');
    dom.dangerFill = byId('dangerFill');
    dom.comboBadge = byId('comboBadge');
    dom.comboValue = byId('comboValue');
    dom.comboFill = byId('comboFill');
    dom.coach = byId('coach');
    dom.coachText = byId('coachText');
    dom.discoverToast = byId('discoverToast');
    dom.toastCanvas = byId('toastCanvas');
    dom.toastName = byId('toastName');
    dom.dexCount = byId('dexCount');
    dom.dexNextLabel = byId('dexNextLabel');
    dom.targetName = byId('targetName');
    dom.dexList = byId('dexList');

    dom.startOverlay = byId('startOverlay');
    dom.startSoundBtn = byId('startSoundBtn');
    dom.startBtn = byId('startBtn');
    dom.startHelpBtn = byId('startHelpBtn');
    dom.startBest = byId('startBest');
    dom.startNote = dom.startOverlay.querySelector('.start-note');
    dom.heroCanvas = byId('heroCanvas');

    dom.helpOverlay = byId('helpOverlay');
    dom.helpCloseBtn = byId('helpCloseBtn');
    dom.helpGotItBtn = byId('helpGotItBtn');
    dom.routeList = byId('routeList');

    dom.pauseOverlay = byId('pauseOverlay');
    dom.resumeBtn = byId('resumeBtn');
    dom.pauseHelpBtn = byId('pauseHelpBtn');
    dom.pauseRestartBtn = byId('pauseRestartBtn');
    dom.pauseHomeBtn = byId('pauseHomeBtn');

    dom.gameOverOverlay = byId('gameOverOverlay');
    dom.resultCanvas = byId('resultCanvas');
    dom.finalScore = byId('finalScore');
    dom.finalMax = byId('finalMax');
    dom.finalMerges = byId('finalMerges');
    dom.newRecord = byId('newRecord');
    dom.reviveBtn = byId('reviveBtn');
    dom.reviveLabel = byId('reviveLabel');
    dom.reviveNote = byId('reviveNote');
    dom.restartBtn = byId('restartBtn');
    dom.homeBtn = byId('homeBtn');

    dom.discoveryOverlay = byId('discoveryOverlay');
    dom.discoveryCanvas = byId('discoveryCanvas');
    dom.discoveryBtn = byId('discoveryBtn');

    dom.waitOverlay = byId('waitOverlay');
    dom.waitText = byId('waitText');
    dom.toast = byId('toast');

    overlays = {
      start: dom.startOverlay,
      help: dom.helpOverlay,
      pause: dom.pauseOverlay,
      gameOver: dom.gameOverOverlay,
      discovery: dom.discoveryOverlay
    };
    inertNodes = [dom.topbar, dom.hud, dom.boardWrap, dom.dex];
  }

  function cacheSupport() {
    if (!window.Matter || !window.PlanetArt || !window.PlanetGame || !window.Sfx || !window.AdManager) {
      return false;
    }
    if (!dom.gameCanvas || !dom.gameCanvas.getContext || !dom.gameCanvas.getContext('2d')) return false;
    return true;
  }

  function showFatalMessage() {
    if (dom.startBtn) {
      dom.startBtn.disabled = true;
    }
    if (dom.startNote) {
      dom.startNote.textContent = 'Game assets failed to load. Please refresh and try again.';
      dom.startNote.style.color = 'rgba(255, 176, 170, 0.95)';
    }
    if (dom.startOverlay) dom.startOverlay.hidden = false;
    var others = document.querySelectorAll('.overlay[role="dialog"]');
    for (var i = 0; i < others.length; i++) {
      if (others[i] !== dom.startOverlay) others[i].hidden = true;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Game hooks                                                          */
  /* ------------------------------------------------------------------ */

  function createGameHooks() {
    return {
      onScore: handleScore,
      onBest: handleBest,
      onNext: updateNextPreview,
      onDanger: updateDanger,
      onCombo: updateCombo,
      onDiscover: handleDiscover,
      onGameOver: handleGameOver,
      onGrandDiscovery: handleGrandDiscovery,
      onDrop: handleDrop,
      onSupernova: handleSupernova,
      onRevive: handleReviveDone
    };
  }

  function handleScore(score, best) {
    dom.scoreValue.textContent = formatNumber(score);
    dom.bestValue.textContent = formatNumber(best);
  }

  function handleBest(best) {
    if (best > profile.best) {
      profile.best = best;
      writeStore('best', best);
      setBestDisplays();
    }
  }

  function setBestDisplays() {
    var text = formatNumber(profile.best);
    dom.bestValue.textContent = text;
    dom.startBest.textContent = text;
  }

  function handleDrop() {
    hasDroppedOnce = true;
    hideCoach();
  }

  function handleSupernova() {
    // The supernova burst and score are handled on canvas; no extra overlay here.
  }

  function handleReviveDone() {
    // UI cleanup is handled by the ad success callback.
  }

  function updateDanger(progress) {
    var visible = progress > 0.015;
    dom.dangerBanner.classList.toggle('is-visible', visible);
    dom.dangerFill.style.width = visible ? Math.round(progress * 100) + '%' : '0%';
  }

  function updateCombo(combo, ratio) {
    var visible = combo >= 2;
    dom.comboBadge.classList.toggle('is-visible', visible);
    if (visible) {
      dom.comboValue.textContent = '×' + combo;
      dom.comboFill.style.transform = 'scaleX(' + clamp(ratio, 0, 1).toFixed(3) + ')';
    }
  }

  function updateNextPreview(tier) {
    if (!INFO[tier]) return;
    dom.nextName.textContent = INFO[tier].name;
    var rotation = tier === 7 ? 0.14 : tier === 10 ? -0.22 : 0;
    art.paintPortrait(dom.nextCanvas, tier, 0.86, rotation);
  }

  function handleDiscover(tier) {
    if (profile.discovered.has(tier)) return false;
    profile.discovered.add(tier);
    saveDiscovered();
    refreshDex(tier);
    if (tier < MAX_TIER) showDiscoverToast(tier);
    if (audio) audio.discovery(tier);
    return true;
  }

  function handleGameOver(summary) {
    lastSummary = summary;
    dom.finalScore.textContent = formatNumber(summary.score);
    dom.finalMax.textContent = INFO[summary.maxTier] ? INFO[summary.maxTier].name : 'Stardust';
    dom.finalMerges.textContent = formatNumber(summary.merges);
    dom.newRecord.hidden = !summary.newRecord;
    art.paintPortrait(
      dom.resultCanvas,
      summary.maxTier,
      0.82,
      summary.maxTier === 7 ? 0.14 : summary.maxTier === 10 ? -0.25 : 0
    );
    configureRevive(summary);
    showOverlay('gameOver');
  }

  function configureRevive(summary) {
    var allowed = !!AD_CFG.rewardedRevive && summary.canRevive;
    dom.reviveBtn.disabled = false;
    if (!allowed) {
      dom.reviveBtn.hidden = true;
      if (summary.revived && AD_CFG.rewardedRevive) {
        dom.reviveNote.hidden = false;
        dom.reviveNote.textContent = 'You have already used your revive this run. Better luck next time!';
        dom.reviveNote.classList.remove('is-warn');
      } else {
        dom.reviveNote.hidden = true;
      }
      return;
    }
    dom.reviveBtn.hidden = false;
    dom.reviveNote.hidden = false;
    dom.reviveNote.classList.remove('is-warn');
    if (ads.hasRewardBridge()) {
      dom.reviveLabel.textContent = 'Watch Video to Revive';
      dom.reviveNote.textContent = 'Watch a rewarded video to clear the top planets and keep playing.';
    } else {
      dom.reviveLabel.textContent = 'Free Revive';
      dom.reviveNote.textContent = 'Revive once for free and clear the top planets to keep playing.';
    }
  }

  function handleGrandDiscovery(tier) {
    art.paintPortrait(dom.discoveryCanvas, tier, 0.82, -0.28);
    showOverlay('discovery');
  }

  /* ------------------------------------------------------------------ */
  /* Star map and evolution path                                         */
  /* ------------------------------------------------------------------ */

  function buildDex() {
    var frag = document.createDocumentFragment();
    for (var tier = 0; tier <= MAX_TIER; tier++) {
      var item = document.createElement('div');
      item.className = 'dex-item';
      item.dataset.tier = String(tier);
      item.setAttribute('role', 'img');
      item.title = INFO[tier].name;

      var canvas = document.createElement('canvas');
      canvas.width = 72;
      canvas.height = 72;
      canvas.setAttribute('aria-hidden', 'true');
      art.paintPortrait(canvas, tier, 0.84, tier === 7 ? 0.16 : tier === 10 ? -0.25 : 0);

      var name = document.createElement('span');
      name.className = 'dex-name';
      name.textContent = INFO[tier].name;

      item.appendChild(canvas);
      item.appendChild(name);
      frag.appendChild(item);
    }
    dom.dexList.appendChild(frag);
    refreshDex(null);
  }

  function nextTargetTier() {
    for (var tier = 0; tier <= MAX_TIER; tier++) {
      if (!profile.discovered.has(tier)) return tier;
    }
    return null;
  }

  function refreshDex(newTier) {
    var items = dom.dexList.children;
    var target = nextTargetTier();
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var tier = Number(item.dataset.tier);
      var unlocked = profile.discovered.has(tier);
      item.classList.toggle('is-unlocked', unlocked);
      item.classList.toggle('is-target', tier === target);
      item.setAttribute('aria-label', INFO[tier].name + (unlocked ? ', unlocked' : ', locked'));
      if (newTier !== null && newTier === tier && unlocked) {
        item.classList.remove('is-new');
        // Retrigger the pop-in animation
        void item.offsetWidth;
        item.classList.add('is-new');
        (function (node) {
          window.setTimeout(function () {
            node.classList.remove('is-new');
          }, 900);
        })(item);
      }
    }
    dom.dexCount.textContent = profile.discovered.size + '/' + (MAX_TIER + 1);
    dom.dexNextLabel.textContent = target === null ? 'All collected' : 'Next';
    dom.targetName.textContent = target === null ? '' : INFO[target].name;
  }

  function buildRoute() {
    // Split into rows so arrows never land at the start of a line.
    var ranges = [[0, 3], [4, 7], [8, MAX_TIER]];
    var frag = document.createDocumentFragment();
    for (var r = 0; r < ranges.length; r++) {
      var row = document.createElement('div');
      row.className = 'route-row';
      var from = ranges[r][0];
      var to = ranges[r][1];
      for (var tier = from; tier <= to; tier++) {
        var item = document.createElement('span');
        item.className = 'route-item';
        var canvas = document.createElement('canvas');
        canvas.width = 48;
        canvas.height = 48;
        canvas.setAttribute('aria-hidden', 'true');
        art.paintPortrait(canvas, tier, 0.88, tier === 7 ? 0.14 : 0);
        var label = document.createElement('span');
        label.textContent = INFO[tier].name;
        item.appendChild(canvas);
        item.appendChild(label);
        row.appendChild(item);
        if (tier < to) {
          var arrow = document.createElement('span');
          arrow.className = 'route-arrow';
          arrow.textContent = '→';
          arrow.setAttribute('aria-hidden', 'true');
          row.appendChild(arrow);
        }
      }
      frag.appendChild(row);
    }
    dom.routeList.appendChild(frag);
  }

  function showDiscoverToast(tier) {
    if (tier === MAX_TIER) return;
    art.paintPortrait(dom.toastCanvas, tier, 0.84, tier === 7 ? 0.14 : 0);
    dom.toastName.textContent = INFO[tier].name;
    dom.discoverToast.classList.add('is-visible');
    if (discoverTimer) window.clearTimeout(discoverTimer);
    discoverTimer = window.setTimeout(function () {
      dom.discoverToast.classList.remove('is-visible');
    }, 2100);
  }

  function hideDiscoverToast() {
    if (discoverTimer) {
      window.clearTimeout(discoverTimer);
      discoverTimer = null;
    }
    dom.discoverToast.classList.remove('is-visible');
  }

  /* ------------------------------------------------------------------ */
  /* Overlays and focus                                                  */
  /* ------------------------------------------------------------------ */

  function showOverlay(name, shouldFocus) {
    for (var i = 0; i < OVERLAY_NAMES.length; i++) {
      var key = OVERLAY_NAMES[i];
      overlays[key].hidden = key !== name;
    }
    activeOverlay = name;
    syncChrome();
    if (name === 'start') startHero();
    if (shouldFocus !== false) focusOverlay(name);
  }

  function hideOverlay(name) {
    if (overlays[name]) overlays[name].hidden = true;
    if (activeOverlay === name) activeOverlay = null;
    syncChrome();
  }

  function hideAllOverlays() {
    for (var i = 0; i < OVERLAY_NAMES.length; i++) {
      overlays[OVERLAY_NAMES[i]].hidden = true;
    }
    activeOverlay = null;
    syncChrome();
  }

  function focusOverlay(name) {
    window.requestAnimationFrame(function () {
      if (activeOverlay !== name || waiting) return;
      var el = null;
      if (name === 'start') el = dom.startBtn;
      else if (name === 'help') el = dom.helpGotItBtn;
      else if (name === 'pause') el = dom.resumeBtn;
      else if (name === 'gameOver') el = dom.reviveBtn.hidden ? dom.restartBtn : dom.reviveBtn;
      else if (name === 'discovery') el = dom.discoveryBtn;
      if (el) {
        try {
          el.focus({ preventScroll: true });
        } catch (e) {
          el.focus();
        }
      }
    });
  }

  function focusGameCanvas() {
    try {
      dom.gameCanvas.focus({ preventScroll: true });
    } catch (e) {
      try {
        dom.gameCanvas.focus();
      } catch (err) {}
    }
  }

  function syncChrome() {
    if (!dom.pauseBtn) return;
    dom.pauseBtn.disabled = !(game && game.state === 'playing' && !activeOverlay && !waiting);
    var block = !!activeOverlay || waiting;
    if (dom.shell) dom.shell.classList.toggle('has-overlay', block);
    for (var i = 0; i < inertNodes.length; i++) {
      var node = inertNodes[i];
      if (!node) continue;
      if (block) node.setAttribute('inert', '');
      else node.removeAttribute('inert');
    }
  }

  function trapFocus(event) {
    var container = activeOverlay ? overlays[activeOverlay] : null;
    if (!container) {
      event.preventDefault();
      return;
    }
    var nodes = container.querySelectorAll(
      'button:not([disabled]):not([hidden]), [href], [tabindex]:not([tabindex="-1"])'
    );
    var focusable = [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].offsetWidth > 0 || nodes[i].offsetHeight > 0 || nodes[i].getClientRects().length > 0) {
        focusable.push(nodes[i]);
      }
    }
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    var current = document.activeElement;
    if (!container.contains(current)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && current === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Waiting overlay and toasts                                          */
  /* ------------------------------------------------------------------ */

  function showWaiting(text) {
    waiting = true;
    dom.waitText.textContent = text || 'Loading ad…';
    dom.waitOverlay.hidden = false;
    syncChrome();
  }

  function hideWaiting() {
    if (!waiting && dom.waitOverlay.hidden) return;
    waiting = false;
    dom.waitOverlay.hidden = true;
    syncChrome();
  }

  function showToast(text, warn, duration) {
    if (toastTimer) window.clearTimeout(toastTimer);
    positionToast();
    dom.toast.textContent = text;
    dom.toast.classList.toggle('is-warn', !!warn);
    dom.toast.classList.add('is-visible');
    toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('is-visible');
      toastTimer = null;
    }, duration || 2200);
  }

  function positionToast() {
    if (!dom.toast || !dom.hud || !dom.shell) return;
    var shellRect = dom.shell.getBoundingClientRect();
    var hudRect = dom.hud.getBoundingClientRect();
    if (!shellRect.height) return;
    var top = hudRect.bottom - shellRect.top + 8;
    if (top < 90) top = 90;
    dom.toast.style.top = Math.round(top) + 'px';
  }

  function showCoach() {
    if (hasDroppedOnce) return;
    dom.coach.classList.add('is-visible');
    if (coachTimer) window.clearTimeout(coachTimer);
    coachTimer = window.setTimeout(function () {
      dom.coach.classList.remove('is-visible');
      coachTimer = null;
    }, 5200);
  }

  function hideCoach() {
    if (coachTimer) {
      window.clearTimeout(coachTimer);
      coachTimer = null;
    }
    dom.coach.classList.remove('is-visible');
  }

  /* ------------------------------------------------------------------ */
  /* Starting a run                                                      */
  /* ------------------------------------------------------------------ */

  function beginNewRun(onSettled) {
    if (runTransitionBusy) {
      if (onSettled) onSettled();
      return;
    }
    runTransitionBusy = true;

    function settle() {
      runTransitionBusy = false;
      if (onSettled) onSettled();
    }

    if (!shouldShowInterstitial()) {
      launchNewGame();
      settle();
      return;
    }

    showWaiting('Loading interstitial ad…');
    ads.showInterstitial().then(
      function () {
        finishInterstitial(settle);
      },
      function () {
        finishInterstitial(settle);
      }
    );
  }

  function finishInterstitial(settle) {
    lastInterstitialAt = Date.now();
    lastInterstitialRunMark = completedRuns;
    hideWaiting();
    launchNewGame();
    settle();
  }

  function shouldShowInterstitial() {
    if (!AD_CFG.enabled) return false;
    if (!ads.hasInterstitialBridge()) return false;
    var every = Number(AD_CFG.interstitialEveryRuns);
    if (!isFinite(every) || every <= 0) return false; // Set to 0 to disable interstitial frequency logic
    if (completedRuns <= 0 || completedRuns % every !== 0) return false;
    if (lastInterstitialRunMark === completedRuns) return false;
    var minInterval = Number(AD_CFG.interstitialMinIntervalMs) || 0;
    if (lastInterstitialAt && Date.now() - lastInterstitialAt < minInterval) return false;
    var minRunSeconds = Number(AD_CFG.interstitialMinRunSeconds) || 0;
    if (lastRunDuration < minRunSeconds) return false;
    return true;
  }

  function launchNewGame() {
    if (!game) return;
    hideWaiting();
    hideAllOverlays();
    hideDiscoverToast();
    hideCoach();
    try {
      audio.unlock();
      audio.start();
    } catch (e) {}
    game.start();
    if (!hasDroppedOnce) showCoach();
    syncChrome();
    focusGameCanvas();
  }

  function resetMenuUi() {
    hideCoach();
    hideDiscoverToast();
    dom.dangerBanner.classList.remove('is-visible');
    dom.comboBadge.classList.remove('is-visible');
    dom.dangerFill.style.width = '0%';
    dom.scoreValue.textContent = '0';
    dom.bestValue.textContent = formatNumber(profile.best);
    updateNextPreview(GAMEPLAY.dropTiers[0]);
  }

  /* ------------------------------------------------------------------ */
  /* Pause / help / discovery                                            */
  /* ------------------------------------------------------------------ */

  function openPause() {
    if (!game || game.state !== 'playing') return;
    if (game.pause()) {
      showOverlay('pause');
    }
  }

  function resumeFromPause() {
    if (!game || game.state !== 'paused' || activeOverlay !== 'pause') return;
    if (game.resume()) {
      hideAllOverlays();
      syncChrome();
      focusGameCanvas();
    }
  }

  function openHelp(from) {
    if (from === 'pause') {
      if (activeOverlay !== 'pause') return;
      helpReturn = 'pause';
    } else {
      helpReturn = 'start';
    }
    showOverlay('help');
  }

  function closeHelp() {
    if (activeOverlay !== 'help') return;
    if (helpReturn === 'pause') {
      helpReturn = 'start';
      showOverlay('pause');
    } else {
      helpReturn = 'start';
      showOverlay('start');
    }
  }

  function continueFromDiscovery() {
    if (!game || game.state !== 'paused' || activeOverlay !== 'discovery') return;
    if (game.resume()) {
      hideAllOverlays();
      syncChrome();
      focusGameCanvas();
    }
  }

  function pauseRestart() {
    if (!game || game.state !== 'paused' || activeOverlay !== 'pause') return;
    launchNewGame();
  }

  function pauseHome() {
    if (!game || game.state !== 'paused' || activeOverlay !== 'pause') return;
    game.goToMenu();
    resetMenuUi();
    showOverlay('start');
  }

  /* ------------------------------------------------------------------ */
  /* Leaving the result screen                                           */
  /* ------------------------------------------------------------------ */

  function handleStartClick() {
    tap();
    beginNewRun();
  }

  function handleRestartClick() {
    if (exitBusy || activeOverlay !== 'gameOver') return;
    exitBusy = true;
    tap();
    completedRuns += 1;
    lastRunDuration = lastSummary ? lastSummary.duration : 0;
    beginNewRun(function () {
      exitBusy = false;
    });
  }

  function handleHomeClick() {
    if (exitBusy || activeOverlay !== 'gameOver') return;
    exitBusy = true;
    tap();
    completedRuns += 1;
    lastRunDuration = lastSummary ? lastSummary.duration : 0;
    game.goToMenu();
    resetMenuUi();
    showOverlay('start');
    exitBusy = false;
  }

  function handleReviveClick() {
    if (adBusy || waiting || !game || game.state !== 'gameover' || activeOverlay !== 'gameOver') return;
    var summary = lastSummary;
    if (!summary || !summary.canRevive || !AD_CFG.rewardedRevive) return;
    tap();

    var finishSuccess = function () {
      if (game.revive()) {
        hideWaiting();
        hideOverlay('gameOver');
        syncChrome();
        focusGameCanvas();
        showToast('Revived! Top planets cleared—keep going!');
      } else {
        hideWaiting();
        dom.reviveBtn.disabled = false;
        showToast('Could not revive. Please start a new run.', true);
      }
    };

    if (!ads.hasRewardBridge()) {
      finishSuccess();
      return;
    }

    adBusy = true;
    dom.reviveBtn.disabled = true;
    showWaiting('Loading rewarded video…');
    ads.showRewarded().then(
      function () {
        adBusy = false;
        dom.reviveBtn.disabled = false;
        finishSuccess();
      },
      function (err) {
        adBusy = false;
        dom.reviveBtn.disabled = false;
        hideWaiting();
        if (err && err.code === 'unavailable') {
          // The bridge vanished while loading: treat it as a browser preview and allow a free revive.
          finishSuccess();
          return;
        }
        if (audio) audio.error();
        showToast(
          err && err.code === 'timeout' ? 'The ad timed out. Please try again.' : 'The ad is not available right now. Please try again.',
          true,
          2600
        );
      }
    );
  }

  /* ------------------------------------------------------------------ */
  /* Event binding                                                       */
  /* ------------------------------------------------------------------ */

  function tap() {
    if (!audio) return;
    audio.unlock();
    audio.click();
  }

  function bindUi() {
    dom.startBtn.addEventListener('click', handleStartClick);
    dom.startHelpBtn.addEventListener('click', function () {
      tap();
      openHelp('start');
    });
    dom.soundBtn.addEventListener('click', handleSoundToggle);
    dom.startSoundBtn.addEventListener('click', handleSoundToggle);
    dom.pauseBtn.addEventListener('click', function () {
      if (!game || game.state !== 'playing') return;
      tap();
      openPause();
    });

    dom.helpCloseBtn.addEventListener('click', function () {
      tap();
      closeHelp();
    });
    dom.helpGotItBtn.addEventListener('click', function () {
      tap();
      closeHelp();
    });

    dom.resumeBtn.addEventListener('click', function () {
      tap();
      resumeFromPause();
    });
    dom.pauseHelpBtn.addEventListener('click', function () {
      tap();
      openHelp('pause');
    });
    dom.pauseRestartBtn.addEventListener('click', function () {
      tap();
      pauseRestart();
    });
    dom.pauseHomeBtn.addEventListener('click', function () {
      tap();
      pauseHome();
    });

    dom.reviveBtn.addEventListener('click', handleReviveClick);
    dom.restartBtn.addEventListener('click', handleRestartClick);
    dom.homeBtn.addEventListener('click', handleHomeClick);
    dom.discoveryBtn.addEventListener('click', function () {
      tap();
      continueFromDiscovery();
    });

    document.addEventListener('keydown', handleKeydown);
  }

  function handleSoundToggle() {
    audio.unlock();
    audio.setMuted(!audio.muted);
    profile.muted = audio.muted;
    writeStore('muted', profile.muted);
    updateSoundButton();
    if (!profile.muted) audio.click();
  }

  function updateSoundButton() {
    if (!dom.soundBtn) return;
    var muted = !!(audio && audio.muted);
    [dom.soundBtn, dom.startSoundBtn].forEach(function (btn) {
      if (!btn) return;
      btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      btn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
      btn.title = muted ? 'Unmute sound' : 'Mute sound';
    });
  }

  function isInteractiveTarget(target) {
    if (!target || !target.closest) return false;
    return !!target.closest('button, a, input, textarea, select, [role="button"]');
  }

  function handleKeydown(event) {
    if (event.key === 'Tab') {
      if (waiting) {
        event.preventDefault();
        return;
      }
      if (activeOverlay) {
        trapFocus(event);
        return;
      }
    }

    if (waiting) return;

    if (event.key === 'Escape') {
      if (activeOverlay === 'help') {
        event.preventDefault();
        closeHelp();
        return;
      }
      if (activeOverlay === 'pause') {
        event.preventDefault();
        resumeFromPause();
        return;
      }
      if (activeOverlay === 'discovery') {
        event.preventDefault();
        continueFromDiscovery();
        return;
      }
      if (!activeOverlay && game && game.state === 'playing') {
        event.preventDefault();
        openPause();
      }
      return;
    }

    if (activeOverlay || !game || game.state !== 'playing') return;

    if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
      game.nudgeAim(event.shiftKey ? -38 : -14);
      event.preventDefault();
    } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
      game.nudgeAim(event.shiftKey ? 38 : 14);
      event.preventDefault();
    } else if (event.key === ' ' || event.code === 'Space' || event.key === 'Enter') {
      if (isInteractiveTarget(event.target)) return;
      if (game.dropCurrent()) event.preventDefault();
    } else if (event.key === 'p' || event.key === 'P') {
      event.preventDefault();
      openPause();
    }
  }

  function handleVisibilityChange() {
    if (document.hidden && game && game.state === 'playing') {
      if (game.pause()) {
        showOverlay('pause');
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Canvas sizing                                                       */
  /* ------------------------------------------------------------------ */

  var lastBoardW = 0;
  var lastBoardH = 0;
  var lastBoardDpr = 0;

  function fitBoard() {
    if (!dom.boardWrap || !dom.boardStage || !dom.gameCanvas) return;
    var rect = dom.boardWrap.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    var scale = Math.min(rect.width / WORLD.width, rect.height / WORLD.height);
    var w = Math.floor(WORLD.width * scale);
    var h = Math.floor(WORLD.height * scale);
    if (w < 120 || h < 180) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === lastBoardW && h === lastBoardH && dpr === lastBoardDpr) return;
    lastBoardW = w;
    lastBoardH = h;
    lastBoardDpr = dpr;

    dom.boardStage.style.width = w + 'px';
    dom.boardStage.style.height = h + 'px';
    var pw = Math.max(1, Math.round(w * dpr));
    var ph = Math.max(1, Math.round(h * dpr));
    if (dom.gameCanvas.width !== pw || dom.gameCanvas.height !== ph) {
      dom.gameCanvas.width = pw;
      dom.gameCanvas.height = ph;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Starfield background                                                */
  /* ------------------------------------------------------------------ */

  function initSpace() {
    if (spaceStarted) {
      resizeSpace();
      return;
    }
    var canvas = dom.spaceCanvas;
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    spaceState = {
      canvas: canvas,
      ctx: ctx,
      w: 0,
      h: 0,
      dpr: 1,
      stars: [],
      shooting: [],
      nextShootAt: 0,
      lastDraw: 0
    };
    spaceStarted = true;
    resizeSpace();
    window.requestAnimationFrame(spaceFrame);
  }

  function resizeSpace() {
    if (!spaceState) return;
    var width = dom.app ? dom.app.clientWidth : window.innerWidth;
    var height = dom.app ? dom.app.clientHeight : window.innerHeight;
    if (!width || !height) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.65);
    var canvas = spaceState.canvas;
    var pw = Math.round(width * dpr);
    var ph = Math.round(height * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    spaceState.w = width;
    spaceState.h = height;
    spaceState.dpr = dpr;

    var count = clamp(Math.round((width * height) / 8000), 52, 190);
    var stars = [];
    var colors = ['#f4f7ff', '#c8e4ff', '#ffe8b8', '#d7c7ff', '#b8ceff'];
    for (var i = 0; i < count; i++) {
      var radius = 0.4 + Math.random() * 1.35;
      if (Math.random() > 0.94) radius += 0.8;
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: radius,
        color: colors[Math.floor(Math.random() * colors.length)],
        base: 0.3 + Math.random() * 0.62,
        phase: Math.random() * TAU,
        speed: 0.45 + Math.random() * 1.7,
        cross: radius > 1.8
      });
    }
    spaceState.stars = stars;
    spaceState.shooting = [];
    spaceState.nextShootAt = 0;
  }

  function spaceFrame(now) {
    if (!spaceState) return;
    window.requestAnimationFrame(spaceFrame);
    if (now - spaceState.lastDraw < 32) return;
    spaceState.lastDraw = now;
    drawSpace(now / 1000);
  }

  function drawSpace(t) {
    var s = spaceState;
    if (!s) return;
    var ctx = s.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, s.canvas.width, s.canvas.height);
    ctx.save();
    ctx.scale(s.dpr, s.dpr);

    var i;
    for (i = 0; i < s.stars.length; i++) {
      var star = s.stars[i];
      var twinkle = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(t * star.speed + star.phase);
      ctx.globalAlpha = star.base * twinkle;
      ctx.fillStyle = star.color;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, TAU);
      ctx.fill();
      if (star.cross) {
        ctx.globalAlpha = star.base * twinkle * 0.42;
        ctx.strokeStyle = star.color;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(star.x - star.r * 3.4, star.y);
        ctx.lineTo(star.x + star.r * 3.4, star.y);
        ctx.moveTo(star.x, star.y - star.r * 3.4);
        ctx.lineTo(star.x, star.y + star.r * 3.4);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    if (!reducedMotion) {
      if (t > s.nextShootAt) {
        var startX = s.w * (0.05 + Math.random() * 0.72);
        var startY = s.h * (0.02 + Math.random() * 0.36);
        var speed = 480 + Math.random() * 260;
        var angle = 0.32 + Math.random() * 0.34;
        s.shooting.push({
          start: t,
          life: 0.7 + Math.random() * 0.35,
          x: startX,
          y: startY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          len: 85 + Math.random() * 90,
          color: Math.random() > 0.45 ? '#eaf6ff' : '#ffe8bd'
        });
        s.nextShootAt = t + 4.5 + Math.random() * 6.5;
      }

      for (i = s.shooting.length - 1; i >= 0; i--) {
        var sh = s.shooting[i];
        var age = t - sh.start;
        if (age > sh.life) {
          s.shooting.splice(i, 1);
          continue;
        }
        var k = age / sh.life;
        var alpha = Math.sin(Math.PI * k);
        var hx = sh.x + sh.vx * age;
        var hy = sh.y + sh.vy * age;
        var mag = Math.sqrt(sh.vx * sh.vx + sh.vy * sh.vy) || 1;
        var tx = hx - (sh.vx / mag) * sh.len;
        var ty = hy - (sh.vy / mag) * sh.len;
        var grad = ctx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.72, sh.color);
        grad.addColorStop(1, '#ffffff');
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(hx, hy, 1.5, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Start-screen planet animation                                       */
  /* ------------------------------------------------------------------ */

  var HERO_STARS = [
    [22, 34, 1.0, 0.7], [56, 18, 0.8, 1.6], [128, 26, 1.1, 2.4], [176, 18, 0.8, 0.3],
    [268, 34, 1.0, 1.2], [286, 74, 0.7, 2.8], [196, 108, 0.8, 3.1], [132, 88, 0.7, 1.8],
    [64, 106, 0.9, 0.9], [22, 84, 0.7, 2.2], [116, 122, 0.6, 3.6], [282, 112, 0.6, 1.4],
    [154, 18, 1.4, 0.4], [238, 118, 0.9, 2.0]
  ];

  function startHero() {
    if (heroRunning) return;
    if (!dom.heroCanvas) return;
    if (reducedMotion) {
      drawHero(0);
      return;
    }
    heroRunning = true;
    window.requestAnimationFrame(heroFrame);
  }

  function heroFrame(now) {
    if (!heroRunning) return;
    if (!dom.startOverlay || dom.startOverlay.hidden) {
      heroRunning = false;
      return;
    }
    drawHero(now / 1000);
    window.requestAnimationFrame(heroFrame);
  }

  function drawHero(t) {
    var canvas = dom.heroCanvas;
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(canvas.width / 300, canvas.height / 130);

    // Central nebula glow
    var glow = ctx.createRadialGradient(150, 66, 0, 150, 66, 125);
    glow.addColorStop(0, 'rgba(105, 92, 255, 0.23)');
    glow.addColorStop(0.5, 'rgba(72, 93, 228, 0.08)');
    glow.addColorStop(1, 'rgba(40, 50, 160, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 300, 130);

    // Orbits
    ctx.save();
    ctx.strokeStyle = 'rgba(162, 186, 255, 0.14)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(150, 67, 118, 42, -0.2, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(162, 186, 255, 0.08)';
    ctx.beginPath();
    ctx.ellipse(150, 67, 75, 26, 0.32, 0, TAU);
    ctx.stroke();
    ctx.restore();

    // Twinkling stars
    for (var i = 0; i < HERO_STARS.length; i++) {
      var s = HERO_STARS[i];
      var alpha = 0.28 + 0.34 * (0.5 + 0.5 * Math.sin(t * s[3] + i * 1.7));
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 231, 179, ' + alpha + ')' : 'rgba(189, 222, 255, ' + alpha + ')';
      ctx.beginPath();
      ctx.arc(s[0], s[1], s[2], 0, TAU);
      ctx.fill();
      if (s[2] > 1.2) {
        ctx.strokeStyle = 'rgba(220, 240, 255, ' + alpha * 0.5 + ')';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(s[0] - 4, s[1]);
        ctx.lineTo(s[0] + 4, s[1]);
        ctx.moveTo(s[0], s[1] - 4);
        ctx.lineTo(s[0], s[1] + 4);
        ctx.stroke();
      }
    }

    var planets = [
      { tier: 0, x: 40, y: 41, r: 8.6, bx: 3, sx: 0.55, px: 0.4, by: 2.4, sy: 0.75, py: 1.1, rot: -0.1, rs: 0.16, rp: 0.2 },
      { tier: 2, x: 160, y: 106, r: 12, bx: 4, sx: 0.45, px: 2.1, by: 2.2, sy: 0.65, py: 1.2, rot: 0.1, rs: 0.09, rp: 1.4 },
      { tier: 5, x: 218, y: 42, r: 23, bx: 4, sx: 0.42, px: 4.0, by: 3, sy: 0.62, py: 0.7, rot: 0.1, rs: 0.12, rp: 0.5 },
      { tier: 8, x: 244, y: 91, r: 18, bx: 3, sx: 0.4, px: 3.0, by: 2.2, sy: 0.6, py: 2.4, rot: 0.08, rs: 0.1, rp: 1.9 },
      { tier: 7, x: 91, y: 67, r: 33, bx: 5, sx: 0.37, px: 5.0, by: 3, sy: 0.5, py: 1.3, rot: 0.16, rs: 0.08, rp: 0.2 }
    ];

    for (var p = 0; p < planets.length; p++) {
      var planet = planets[p];
      var px = planet.x + Math.sin(t * planet.sx + planet.px) * planet.bx;
      var py = planet.y + Math.cos(t * planet.sy + planet.py) * planet.by;
      var rot = planet.rot + Math.sin(t * planet.rs + planet.rp) * 0.07;
      art.draw(ctx, planet.tier, px, py, planet.r, rot, 1, 1);
    }

    // A couple of bright stars for depth
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    var tw = 0.75 + 0.25 * Math.sin(t * 2.1);
    ctx.globalAlpha = tw;
    ctx.beginPath();
    ctx.arc(274, 28, 1.3, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(113, 32, 0.9, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
