// 全局玩法参数 —— 所有数值集中在这里，便于调优与验收。
export const LANES = [-2.25, 0, 2.25];
export const LANE_WIDTH = 2.25;
export const TRACK_WIDTH = 7.8;
export const CHUNK_LEN = 16;
export const CHUNK_COUNT = 10;
export const SPAWN_Z = -142;

export const GRAVITY = 34;
export const JUMP_V = 12.2;
export const AIR_TIME = (2 * JUMP_V) / GRAVITY; // ≈ 0.718s
export const SLIDE_TIME = 0.7;
export const LOW_CLEAR = 0.93; // 跳过石墩所需的最低脚底高度
export const PLAYER_HALF_WIDTH = 0.28;
export const HIT_Z = 0.35;

export const BASE_SPEED = 15.5;
export const MAX_SPEED = 26;
export const SPEED_CURVE = 900;

export const COIN_SCORE = 10;
export const MAX_LEVEL = 5;

export const UPGRADES = {
  magnet: {
    id: 'magnet',
    name: '聚灵珠',
    title: '聚灵珠',
    tagline: '吸星揽月',
    desc: '自动吸取附近灵珠',
    base: 8,
    perLevel: 1.2,
    costs: [60, 120, 220, 360, 540],
    color: '#62eadb',
    icon: 'magnet',
  },
  shield: {
    id: 'shield',
    name: '金钟罩',
    title: '金钟罩',
    tagline: '不动如山',
    desc: '持续期间抵挡一次撞击',
    base: 9,
    perLevel: 1.5,
    costs: [80, 150, 260, 420, 620],
    color: '#ffd27a',
    icon: 'shield',
  },
  double: {
    id: 'double',
    name: '双倍符',
    title: '双倍符',
    tagline: '一念两仪',
    desc: '疾行与灵珠得分翻倍',
    base: 8,
    perLevel: 1.5,
    costs: [70, 140, 240, 380, 560],
    color: '#ff9f6e',
    icon: 'double',
  },
};

export const POWERUPS = {
  magnet: {
    id: 'magnet',
    name: '聚灵珠',
    toast: '聚灵珠 · 万珠来朝',
    color: '#62eadb',
    icon: 'magnet',
  },
  shield: {
    id: 'shield',
    name: '金钟罩',
    toast: '金钟罩 · 护体金光',
    color: '#ffd27a',
    icon: 'shield',
  },
  double: {
    id: 'double',
    name: '双倍符',
    toast: '双倍符 · 灵蕴翻倍',
    color: '#ff9f6e',
    icon: 'double',
  },
};

export const POWERUP_KEYS = ['magnet', 'shield', 'double'];

export const OBSTACLE_INFO = {
  low: { name: '镇石', hint: '上滑跃过', height: 1.0, width: 1.6, depth: 1.0 },
  gate: { name: '横梁', hint: '下滑翻滚穿过', beamBottom: 1.28, width: 1.86, depth: 0.8 },
  pillar: { name: '灵柱', hint: '左右滑换道避开', height: 3.3, width: 1.5, depth: 1.05 },
};

export function speedAt(distance) {
  return BASE_SPEED + (MAX_SPEED - BASE_SPEED) * (1 - Math.exp(-Math.max(0, distance) / SPEED_CURVE));
}

export function upgradeCost(key, level) {
  const def = UPGRADES[key];
  if (!def) return null;
  return level >= MAX_LEVEL ? null : def.costs[level] ?? null;
}

export function powerDuration(key, level = 0) {
  const def = UPGRADES[key];
  return def.base + def.perLevel * level;
}

export function difficultyAt(distance) {
  return Math.min(1, Math.max(0, (distance - 70) / 1350));
}
