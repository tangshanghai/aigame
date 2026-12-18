// 关卡图案生成器（纯逻辑，无渲染依赖，可独立做公平性验证）。
// 约定：lane 为 0/1/2（左/中/右），dz 为距当前生成边界向前的距离（越大越远）。
import { AIR_TIME, COIN_SCORE } from './config.js';

const LANES = [0, 1, 2];

function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function line(lane, startDz, count, step = 2.0, y = 1.05) {
  const out = [];
  for (let i = 0; i < count; i++) out.push({ lane, dz: startDz + i * step, y });
  return out;
}

// 跳跃弧线：最高点位于障碍物正上方，与跳跃抛物线匹配
export function arcCoins(lane, centerDz, { count = 7, step = 2.1, base = 1.05, height = 1.85, halfSpan = 6.6, maxDz = Infinity } = {}) {
  const out = [];
  const half = (count - 1) / 2;
  for (let i = 0; i < count; i++) {
    const off = (i - half) * step;
    const y = base + height * Math.max(0, 1 - (off / halfSpan) ** 2);
    const dz = centerDz + off;
    if (dz > 1.2 && dz < maxDz) out.push({ lane, dz, y });
  }
  return out;
}

const PATTERN_DEFS = {
  single_low: {
    minD: 0,
    weight: (d) => 1.0 - d * 0.45,
    build(E, { rand }) {
      const [L] = shuffle(LANES, rand);
      return {
        obstacles: [{ kind: 'low', lane: L, dz: E }],
        coins: [...arcCoins(L, E), ...line(L, E + 8.2, 2, 2, 1.05)],
        category: 'single',
      };
    },
  },
  single_gate: {
    minD: 0,
    weight: (d) => 1.0 - d * 0.45,
    build(E, { rand }) {
      const [L] = shuffle(LANES, rand);
      return {
        obstacles: [{ kind: 'gate', lane: L, dz: E }],
        coins: [
          ...line(L, E - 3.6, 5, 1.8, 0.9),
          ...line(L, E + 6.4, 2, 2, 1.05),
        ],
        category: 'single',
      };
    },
  },
  single_pillar: {
    minD: 0,
    weight: (d) => 0.95 - d * 0.4,
    build(E, { rand }) {
      const [L, S] = shuffle(LANES, rand);
      return {
        obstacles: [{ kind: 'pillar', lane: L, dz: E }],
        coins: line(S, E - 5, 7, 2, 1.05),
        category: 'single',
      };
    },
  },
  all_low_jump: {
    minD: 0.02,
    weight: () => 0.55,
    build(E) {
      return {
        obstacles: LANES.map((lane) => ({ kind: 'low', lane, dz: E })),
        coins: arcCoins(1, E),
        category: 'row',
      };
    },
  },
  all_gate_slide: {
    minD: 0.08,
    weight: () => 0.42,
    build(E) {
      const coins = [];
      for (const lane of LANES) coins.push(...line(lane, E - 2.7, 4, 1.8, 0.9));
      return {
        obstacles: [{ kind: 'gate', lane: -1, all: true, dz: E }],
        coins,
        category: 'row',
      };
    },
  },
  twin_pillars: {
    minD: 0.1,
    weight: (d) => 0.5 + d * 0.25,
    build(E, { rand }) {
      const [A, B, C] = shuffle(LANES, rand);
      return {
        obstacles: [
          { kind: 'pillar', lane: A, dz: E },
          { kind: 'pillar', lane: B, dz: E },
        ],
        coins: line(C, E - 5, 7, 2, 1.05),
        category: 'row',
      };
    },
  },
  split_low_pillar: {
    minD: 0.1,
    weight: (d) => 0.62 + d * 0.2,
    build(E, { rand }) {
      const [A, B, C] = shuffle(LANES, rand);
      return {
        obstacles: [
          { kind: 'low', lane: A, dz: E },
          { kind: 'pillar', lane: B, dz: E },
        ],
        coins: [...arcCoins(A, E, { count: 5, step: 2.1, maxDz: E + 6.4 }), ...line(C, E - 5, 7, 2, 1.05)],
        category: 'row',
      };
    },
  },
  split_gate_pillar: {
    minD: 0.18,
    weight: (d) => 0.6 + d * 0.2,
    build(E, { rand }) {
      const [A, B, C] = shuffle(LANES, rand);
      return {
        obstacles: [
          { kind: 'gate', lane: A, dz: E },
          { kind: 'pillar', lane: B, dz: E },
        ],
        coins: [...line(A, E - 1.8, 3, 1.8, 0.9), ...line(C, E - 5, 7, 2, 1.05)],
        category: 'row',
      };
    },
  },
  jump_then_dodge: {
    minD: 0.22,
    weight: (d) => 0.42 + d * 0.35,
    build(E, { rand, speed }) {
      const [A, B, C] = shuffle(LANES, rand);
      // 第二排留出完整跳跃落地时间，避免“空中撞柱”的不公平情况
      const gap2 = Math.max(13, Math.ceil(speed * AIR_TIME + 3.4));
      const E2 = E + gap2;
      return {
        obstacles: [
          { kind: 'low', lane: A, dz: E },
          { kind: 'gate', lane: B, dz: E },
          { kind: 'pillar', lane: C, dz: E2 },
        ],
        coins: [...arcCoins(A, E, { count: 7 }), ...line(A, E2 - 5, 6, 2, 1.05)],
        category: 'combo',
      };
    },
  },
  slide_then_dodge: {
    minD: 0.24,
    weight: (d) => 0.45 + d * 0.3,
    build(E, { rand }) {
      const [A, B, C] = shuffle(LANES, rand);
      const E2 = E + 11.5;
      return {
        obstacles: [
          { kind: 'gate', lane: A, dz: E },
          { kind: 'pillar', lane: B, dz: E },
          { kind: 'pillar', lane: C, dz: E2 },
        ],
        coins: [...line(A, E - 1.8, 3, 1.8, 0.9), ...line(A, E2 - 4, 5, 2, 1.05)],
        category: 'combo',
      };
    },
  },
  gate_pair_then_pillar: {
    minD: 0.34,
    weight: (d) => 0.32 + d * 0.38,
    build(E, { rand }) {
      const [A, B, C] = shuffle(LANES, rand);
      const E2 = E + 11.5;
      return {
        obstacles: [
          { kind: 'gate', lane: A, dz: E },
          { kind: 'gate', lane: B, dz: E },
          { kind: 'pillar', lane: C, dz: E2 },
        ],
        coins: [...line(A, E - 1.8, 3, 1.8, 0.9), ...line(A, E2 - 4, 5, 2, 1.05)],
        category: 'combo',
      };
    },
  },
  pillar_pair_then_gates: {
    minD: 0.4,
    weight: (d) => 0.3 + d * 0.4,
    build(E, { rand }) {
      const [A, B, C] = shuffle(LANES, rand);
      const E2 = E + 11.5;
      return {
        obstacles: [
          { kind: 'pillar', lane: A, dz: E },
          { kind: 'pillar', lane: B, dz: E },
          { kind: 'gate', lane: A, dz: E2 },
          { kind: 'gate', lane: C, dz: E2 },
        ],
        coins: [...line(C, E - 4, 5, 2, 1.05), ...line(C, E2 - 1.8, 3, 1.8, 0.9)],
        category: 'combo',
      };
    },
  },
  triple_zigzag: {
    minD: 0.5,
    weight: (d) => 0.2 + d * 0.42,
    build(E, { rand, speed }) {
      const [A, B, C] = shuffle(LANES, rand);
      const rowGap = Math.max(11, Math.ceil(speed * 0.46));
      const E2 = E + rowGap;
      const E3 = E2 + rowGap;
      return {
        obstacles: [
          { kind: 'pillar', lane: A, dz: E },
          { kind: 'pillar', lane: B, dz: E2 },
          { kind: 'pillar', lane: C, dz: E3 },
        ],
        // 指引路线：C → A → A
        coins: [
          ...line(C, E - 4, 4, 2, 1.05),
          ...line(A, E + 4.5, 5, 2, 1.05),
          ...line(A, E3 - 4, 5, 2, 1.05),
        ],
        category: 'combo',
      };
    },
  },
  coin_rush: {
    minD: 0.04,
    weight: () => 0.24,
    build(E) {
      const pattern = [0, 0, 1, 1, 2, 2, 1, 1, 0, 0, 1, 1, 2, 2];
      const coins = pattern.map((lane, i) => ({ lane, dz: E - 2 + i * 1.5, y: 1.05 + (i % 2) * 0.12 }));
      return { obstacles: [], coins, category: 'breather' };
    },
  },
};

export const PATTERN_TYPES = Object.keys(PATTERN_DEFS);

export class PatternGenerator {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.reset();
  }

  reset() {
    this.lastType = null;
    this.lastPowerup = null;
    this.sincePowerup = 0;
    this.count = 0;
    this.lastCategory = null;
  }

  pickType(d, rand) {
    const candidateTypes = PATTERN_TYPES.filter((t) => {
      const def = PATTERN_DEFS[t];
      if (def.minD > d) return false;
      if (t === this.lastType) return false;
      if (t === 'coin_rush' && this.lastCategory === 'breather') return false;
      return true;
    });
    const weights = candidateTypes.map((t) => {
      const def = PATTERN_DEFS[t];
      let w = def.weight(d);
      if (t === 'coin_rush' && this.lastCategory === 'combo') w += 0.35;
      if (t === 'coin_rush' && this.lastType === null) w = 0;
      return w;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = rand() * total;
    for (let i = 0; i < candidateTypes.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return candidateTypes[i];
    }
    return candidateTypes[candidateTypes.length - 1];
  }

  next({ distance = 0, speed = 15.5, difficulty = 0 } = {}) {
    const rand = this.rng;
    const d = difficulty;
    const E = 11.5 + rand() * 1.5;
    const type = this.pickType(d, rand);
    const def = PATTERN_DEFS[type];
    const built = def.build(E, { rand, speed, distance, difficulty: d });

    const obstacles = built.obstacles.map((o) => ({ ...o }));
    const coins = built.coins
      .filter((c) => c.dz > 0.8)
      .map((c) => ({ lane: c.lane, dz: Number(c.dz.toFixed(2)), y: Number(c.y.toFixed(2)) }));

    // 道具投放：至少间隔 5 个图案，或在满足条件时按概率提前出现
    this.sincePowerup++;
    const allow = distance > 70 || this.count === 0;
    let withPowerup = false;
    if (allow) {
      if (this.sincePowerup >= 5) withPowerup = true;
      else if (this.sincePowerup >= 2 && rand() < 0.16) withPowerup = true;
    }
    let powerup = null;
    if (withPowerup) {
      const firstRowDz = obstacles.length ? Math.min(...obstacles.map((o) => o.dz)) : Infinity;
      const blocked = new Set();
      let allLanesRow = false;
      for (const o of obstacles) {
        if (Math.abs(o.dz - firstRowDz) < 0.01 && o.kind !== 'low') {
          if (o.all) allLanesRow = true;
          else blocked.add(o.lane);
        } else if (Math.abs(o.dz - firstRowDz) < 0.01 && o.kind === 'low') {
          blocked.add(o.lane);
        }
      }
      let lanes = LANES.filter((l) => !blocked.has(l));
      if (allLanesRow || lanes.length === 0) lanes = [1];
      // 优先选择不在第一排障碍上的车道，保证吃到道具后仍有反应时间
      const lane = lanes[Math.floor(rand() * lanes.length)];
      const types = ['magnet', 'shield', 'double'].filter((t) => t !== this.lastPowerup);
      const ptype = types[Math.floor(rand() * types.length)];
      powerup = { type: ptype, lane, dz: 3.8 };
      this.lastPowerup = ptype;
      this.sincePowerup = 0;
    }

    const allDz = [...obstacles.map((o) => o.dz), ...coins.map((c) => c.dz), powerup ? powerup.dz : 0];
    const length = Math.max(12, Math.max(...allDz) + 6.5);
    const gap = Number((10 - 6 * d + rand() * 2.5).toFixed(2)); // d: 10~12.5 → 4~6.5

    this.lastType = type;
    this.lastCategory = built.category;
    this.count++;

    return {
      type,
      category: built.category,
      entry: Number(E.toFixed(2)),
      length: Number(length.toFixed(2)),
      gap,
      obstacles,
      coins,
      powerup,
    };
  }
}

// ---------------- 公平性验证辅助（同时用于浏览器调试与 Node 测试） ----------------

export function groupRows(obstacles, eps = 0.05) {
  const rows = [];
  for (const o of obstacles) {
    let row = rows.find((r) => Math.abs(r.dz - o.dz) < eps);
    if (!row) {
      row = { dz: o.dz, items: [] };
      rows.push(row);
    }
    row.items.push(o);
  }
  rows.sort((a, b) => a.dz - b.dz);
  return rows;
}

// 单排可通过方式：返回 { stand: 可站立通过的车道, jump: 可跳过的车道, slide: 可滑过的车道, open: 不减速直接通过的车道 }
export function rowPassability(row) {
  const stand = new Set([0, 1, 2]);
  const jump = new Set();
  const slide = new Set();
  for (const o of row.items) {
    if (o.kind === 'pillar') {
      for (const l of [...stand]) {
        if (o.all || l === o.lane) stand.delete(l);
      }
    } else if (o.kind === 'low') {
      for (const l of LANES) if (o.all || l === o.lane) jump.add(l);
    } else if (o.kind === 'gate') {
      if (o.all) LANES.forEach((l) => slide.add(l));
      else slide.add(o.lane);
    }
  }
  const open = new Set([...stand].filter((l) => !jump.has(l) && !slide.has(l)));
  return { stand, jump, slide, open };
}

// 返回每个图案的一份可行解（用于验证）：[{lane, action:'run'|'jump'|'slide'}]
export function solvePattern(pattern) {
  const rows = groupRows(pattern.obstacles);
  if (!rows.length) return [];
  const pass = rows.map(rowPassability);
  const prevRow = (i) => rows[i - 1];
  // 动态规划：从第一排到最后一排，每排选择 (lane, action)
  const optionsFor = (i) => {
    const p = pass[i];
    const opts = [];
    for (const lane of LANES) {
      let action = null;
      let blockedJump = false;
      let blockedGate = false;
      let hasPillar = false;
      for (const o of rows[i].items) {
        const hit = o.all || o.lane === lane;
        if (!hit) continue;
        if (o.kind === 'pillar') hasPillar = true;
        if (o.kind === 'low') blockedJump = true;
        if (o.kind === 'gate') blockedGate = true;
      }
      if (hasPillar) continue;
      if (!blockedJump) opts.push({ lane, action: 'run' });
      else if (p.jump.has(lane)) opts.push({ lane, action: 'jump' });
      if (blockedGate && p.slide.has(lane)) opts.push({ lane, action: 'slide' });
    }
    return opts;
  };
  let solutions = optionsFor(0).map((o) => [o]);
  for (let i = 1; i < rows.length; i++) {
    const opts = optionsFor(i);
    const gap = rows[i].dz - rows[i - 1].dz;
    const next = [];
    for (const sol of solutions) {
      const prev = sol[sol.length - 1];
      for (const opt of opts) {
        // 换道所需的最小距离（保守值），以及跳跃后着陆所需的时间/距离
        let ok = true;
        if (prev.action === 'jump') {
          // 跳跃后落地位置与速度相关，由上层用实际速度验证；这里要求间隔大于等于 AIR_TIME 对应距离由调用方检查
          if (gap < 4) ok = false;
        }
        if (prev.lane !== opt.lane && gap < 4) ok = false;
        if (prev.action === 'slide' && opt.lane !== prev.lane && gap < 4) ok = false;
        if (ok) next.push([...sol, opt]);
      }
    }
    solutions = next.slice(0, 40);
    if (!solutions.length) return null;
  }
  return solutions[0];
}

// 计算指定速度下的整段验证：跳跃后的下一排必须在落地之后
export function validatePattern(pattern, speed) {
  const rows = groupRows(pattern.obstacles);
  const errors = [];
  // 基础字段
  for (const o of pattern.obstacles) {
    if (!['low', 'gate', 'pillar'].includes(o.kind)) errors.push(`未知障碍类型 ${o.kind}`);
    if (!(o.dz > 0)) errors.push(`障碍 dz 必须为正: ${o.dz}`);
    if (!o.all && ![0, 1, 2].includes(o.lane)) errors.push(`非法 lane: ${o.lane}`);
  }
  for (const c of pattern.coins) {
    if (![0, 1, 2].includes(c.lane)) errors.push(`灵珠 lane 非法: ${c.lane}`);
    if (!(c.dz > 0)) errors.push(`灵珠 dz 非法: ${c.dz}`);
    if (c.y < 0.5) errors.push(`灵珠高度过低: ${c.y}`);
    for (const o of pattern.obstacles) {
      if (o.kind === 'pillar' && (o.all || o.lane === c.lane) && Math.abs(o.dz - c.dz) < 1.2) {
        errors.push(`灵珠嵌入灵柱: lane=${c.lane} dz=${c.dz}`);
      }
      if (o.kind === 'low' && (o.all || o.lane === c.lane) && Math.abs(o.dz - c.dz) < 0.9 && c.y < 1.95) {
        errors.push(`灵珠嵌入镇石: lane=${c.lane} dz=${c.dz} y=${c.y}`);
      }
    }
  }
  if (pattern.powerup) {
    const p = pattern.powerup;
    if (!(p.dz > 1)) errors.push('道具位置过近');
    for (const o of pattern.obstacles) {
      if (o.kind === 'pillar' && (o.all || o.lane === p.lane) && Math.abs(o.dz - p.dz) < 9) {
        errors.push(`道具放在灵柱前导致无法躲避: lane=${p.lane}`);
      }
    }
  }
  // 动态规划求解（考虑跳跃落地距离）
  const sols = solvePatternWithSpeed(pattern, speed);
  if (!sols) errors.push('无可行解（不公平图案）');
  return errors;
}

function solvePatternWithSpeed(pattern, speed) {
  const rows = groupRows(pattern.obstacles);
  if (!rows.length) return [];
  const jumpDist = speed * AIR_TIME;
  const slideDist = speed * 0.7;
  const optionsFor = (i) => {
    const row = rows[i];
    const opts = [];
    for (const lane of LANES) {
      let hasPillar = false;
      let hasLow = false;
      let hasGate = false;
      for (const o of row.items) {
        if (!(o.all || o.lane === lane)) continue;
        if (o.kind === 'pillar') hasPillar = true;
        if (o.kind === 'low') hasLow = true;
        if (o.kind === 'gate') hasGate = true;
      }
      if (hasPillar) continue;
      if (!hasLow && !hasGate) opts.push({ lane, action: 'run' });
      if (hasLow && !hasGate) opts.push({ lane, action: 'jump' });
      if (hasGate) opts.push({ lane, action: 'slide' });
    }
    return opts;
  };
  let solutions = optionsFor(0).map((o) => [o]);
  if (!solutions.length) return null;
  for (let i = 1; i < rows.length; i++) {
    const opts = optionsFor(i);
    const gap = rows[i].dz - rows[i - 1].dz;
    const next = [];
    for (const sol of solutions) {
      const prev = sol[sol.length - 1];
      for (const opt of opts) {
        const laneChangeNeeded = prev.lane !== opt.lane;
        // 保守换道距离：约 0.28s 内最多约 2.25m 车道；至少需 0.35s 反应+动作
        if (laneChangeNeeded && gap < speed * 0.35) continue;
        // 若当前排在跳跃，必须在落到地面前完成下一排？不：必须在到达下一排时已经落地
        if (prev.action === 'jump' && gap < jumpDist + 1.0) continue;
        // 若当前排在滑行，只要滑行结束时下一排还没到即可；若需换道且还在滑行中，仍可在滑行后半段完成
        if (prev.action === 'slide' && laneChangeNeeded && gap < speed * 0.24 + 0.4) continue;
        next.push([...sol, opt]);
      }
    }
    solutions = next.slice(0, 60);
    if (!solutions.length) return null;
  }
  return solutions[0];
}

export { COIN_SCORE };
