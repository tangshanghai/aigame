// 关卡图案公平性自动验证：以不同随机种子模拟大量生成，检查可解性、灵珠/道具位置与间距。
import { PatternGenerator, validatePattern, groupRows, PATTERN_TYPES } from '../src/game/patterns.js';
import { speedAt, difficultyAt } from '../src/game/config.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let total = 0;
let failures = 0;
const seen = new Map();
let powerups = 0;

for (let seed = 1; seed <= 60; seed++) {
  const gen = new PatternGenerator(mulberry32(seed * 7919));
  let distance = 0;
  for (let i = 0; i < 120; i++) {
    const speed = speedAt(distance);
    const d = difficultyAt(distance);
    const p = gen.next({ distance, speed, difficulty: d });
    total++;
    seen.set(p.type, (seen.get(p.type) || 0) + 1);
    if (p.powerup) powerups++;
    const errors = validatePattern(p, speed);
    // 间距检查：图案长度 + gap 必须足够
    if (!(p.gap >= 3)) errors.push(`gap 过小: ${p.gap}`);
    if (!(p.length > 10)) errors.push(`length 异常: ${p.length}`);
    // 首排必须离边界足够远
    const rows = groupRows(p.obstacles);
    if (rows.length && rows[0].dz < 9) errors.push(`首排过近: ${rows[0].dz}`);
    // 连续图案之间：上一图案末尾到下一图案首排应至少留出 18 单位
    if (p.powerup && p.powerup.dz > 7) errors.push(`道具位置过远: ${p.powerup.dz}`);
    if (errors.length) {
      failures++;
      if (failures <= 8) {
        console.error(`[FAIL] seed=${seed} i=${i} type=${p.type} d=${d.toFixed(2)} speed=${speed.toFixed(1)}`);
        errors.forEach((e) => console.error('   - ' + e));
      }
    }
    distance += p.length + p.gap;
  }
}

console.log(`生成图案总数: ${total}`);
console.log(`覆盖图案类型: ${seen.size}/${PATTERN_TYPES.length}`);
for (const t of PATTERN_TYPES) console.log(`  ${t.padEnd(24)} ${seen.get(t) || 0}`);
console.log(`包含道具图案: ${powerups}`);
if (seen.size !== PATTERN_TYPES.length) {
  console.error('有图案类型未覆盖:', PATTERN_TYPES.filter((t) => !seen.has(t)));
  failures++;
}
if (failures) {
  console.error(`\n验证失败: ${failures} 个问题`);
  process.exit(1);
} else {
  console.log('\n全部图案通过公平性验证 ✓');
}
