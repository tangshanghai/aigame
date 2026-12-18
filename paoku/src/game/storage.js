const STORAGE_KEY = 'lingxu-run-save-v1';

export function defaultSave() {
  return {
    bestScore: 0,
    bestDistance: 0,
    coins: 0,
    totalCoins: 0,
    runs: 0,
    sound: true,
    haptics: true,
    tutorialSeen: false,
    upgrades: { magnet: 0, shield: 0, double: 0 },
  };
}

function sanitize(raw) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : fallback);
  const upgrades = base.upgrades;
  for (const key of Object.keys(upgrades)) {
    upgrades[key] = Math.min(5, num(raw.upgrades?.[key], 0));
  }
  return {
    bestScore: num(raw.bestScore),
    bestDistance: num(raw.bestDistance),
    coins: num(raw.coins),
    totalCoins: num(raw.totalCoins),
    runs: num(raw.runs),
    sound: raw.sound !== false,
    haptics: raw.haptics !== false,
    tutorialSeen: Boolean(raw.tutorialSeen),
    upgrades,
  };
}

export function loadSave() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return defaultSave();
    return sanitize(JSON.parse(text));
  } catch {
    return defaultSave();
  }
}

export function writeSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}
