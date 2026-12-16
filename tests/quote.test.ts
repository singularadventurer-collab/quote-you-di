import { describe, expect, it } from 'vitest';
import {
  ceilDiv,
  computeQuoteMetrics,
  computeQuoteStats,
  fmtCny,
  halfUp,
  halfUpSigned,
  LIMITS,
  validateQuoteInput,
  validateWaitlistInput,
} from '../shared/quote.js';
import { TEMPLATES } from '../shared/templates.js';
import type {
  Quote,
  QuoteInput,
  QuoteItemInput,
  QuoteMetrics,
  QuoteStatus,
} from '../shared/types.js';

// ---------------------------------------------------------------------------
// 验收夹具（contracts/api.md §5）；期望值逐字复制，禁止从实现反推。
// ---------------------------------------------------------------------------

const A4_INPUT: QuoteInput = {
  title: 'A4 夹具',
  items: [
    { name: '条目一', quantity: 1, unitPriceCents: 800_000 },
    { name: '条目二', quantity: 2, unitPriceCents: 150_000 },
  ],
  discountCents: 50_000,
  estimatedHours: 50,
  directCostCents: 80_000,
  taxRateBps: 600,
  platformFeeRateBps: 500,
  targetHourlyCents: 20_000,
};

const A4_METRICS: QuoteMetrics = {
  subtotalCents: 1_100_000,
  totalCents: 1_050_000,
  taxCents: 63_000,
  platformFeeCents: 52_500,
  takeHomeCents: 934_500,
  profitCents: 854_500,
  trueHourlyCents: 17_090,
  profitMarginBps: 8_138,
  targetProfitCents: 1_000_000,
  profitCushionCents: -145_500,
  requiredTotalCents: 1_213_484,
  gapToTargetCents: 163_484,
  meetsTarget: false,
  healthScore: 85,
  healthLevel: 'tight',
  advice: [
    { code: 'tight', text: '离目标还差一点：小幅提价或缩短工时即可达标。' },
    { code: 'required_total', text: '达标总价至少 ¥12,134.84；当前还差 ¥1,634.84。' },
    { code: 'fees', text: '税费与平台费合计 ¥1,155.00，需从总价中预留。' },
    { code: 'discount', text: '优惠 ¥500.00 会直接减少利润，请确认它换来了成交。' },
    { code: 'direct_cost', text: '直接成本 ¥800.00 已从可落袋金额中扣除。' },
  ],
};

const LANDING_PAGE_INPUT: QuoteInput = {
  title: '活动落地页报价',
  items: [{ name: '活动落地页设计与开发', quantity: 1, unitPriceCents: 120_000 }],
  discountCents: 10_000,
  estimatedHours: 10,
  directCostCents: 100_000,
  taxRateBps: 600,
  platformFeeRateBps: 500,
  targetHourlyCents: 20_000,
};

/**
 * 边界夹具：总价固定 1,000,000 分；税率/平台费为 0；工时 10h；目标时薪 ¥200（20,000 分）。
 * 目标利润 = 20,000 × 10h = 200,000 分；通过 directCostCents 精确控制 profitCents。
 */
function profitBoundaryInput(profitCents: number, overrides: Partial<QuoteInput> = {}): QuoteInput {
  return {
    title: '四档边界',
    items: [{ name: '边界项目', quantity: 1, unitPriceCents: 1_000_000 }],
    discountCents: 0,
    estimatedHours: 10,
    directCostCents: 1_000_000 - profitCents,
    taxRateBps: 0,
    platformFeeRateBps: 0,
    targetHourlyCents: 20_000,
    ...overrides,
  };
}

function fieldsOf(input: unknown): Record<string, string> {
  const result = validateQuoteInput(input);
  if (result.ok) throw new Error('预期校验失败，但实际通过');
  return result.fields;
}

function expectInvalid(input: unknown, ...keys: string[]): void {
  const fields = fieldsOf(input);
  for (const key of keys) {
    expect(Object.prototype.hasOwnProperty.call(fields, key), `缺少字段错误 ${key}`).toBe(true);
    expect(typeof fields[key]).toBe('string');
    expect((fields[key] ?? '').length).toBeGreaterThan(0);
  }
}

// ---------------------------------------------------------------------------
// 1. A4 夹具：全部 metrics 精确相等
// ---------------------------------------------------------------------------

describe('A4 夹具（contracts/api.md §5）', () => {
  it('computeQuoteMetrics 返回的每个字段与契约逐项精确相等', () => {
    const metrics = computeQuoteMetrics(A4_INPUT);
    expect(metrics).toEqual(A4_METRICS);
  });

  it('A4 全部金额/分数字段都是整数（无浮点污染）', () => {
    const metrics = computeQuoteMetrics(A4_INPUT);
    const integerFields: Array<keyof QuoteMetrics> = [
      'subtotalCents',
      'totalCents',
      'taxCents',
      'platformFeeCents',
      'takeHomeCents',
      'profitCents',
      'trueHourlyCents',
      'profitMarginBps',
      'targetProfitCents',
      'profitCushionCents',
      'requiredTotalCents',
      'gapToTargetCents',
      'healthScore',
    ];
    for (const field of integerFields) {
      expect(Number.isSafeInteger(metrics[field]), `${field} 应为安全整数`).toBe(true);
    }
    expect(Object.is(metrics.trueHourlyCents, -0)).toBe(false);
  });

  it('A4 的中文口径：¥10,500 / ¥9,345 / ¥8,545 / ¥170.90/时 / 81.38% / ¥12,134.84', () => {
    const m = computeQuoteMetrics(A4_INPUT);
    expect(fmtCny(m.totalCents)).toBe('¥10,500.00');
    expect(fmtCny(m.takeHomeCents)).toBe('¥9,345.00');
    expect(fmtCny(m.profitCents)).toBe('¥8,545.00');
    expect(fmtCny(m.trueHourlyCents)).toBe('¥170.90');
    expect(m.profitMarginBps).toBe(8138);
    expect(fmtCny(m.requiredTotalCents)).toBe('¥12,134.84');
    expect(fmtCny(m.gapToTargetCents)).toBe('¥1,634.84');
    expect(m.healthLevel).toBe('tight');
  });

  it('validateQuoteInput 接受 A4 输入并返回干净的 8 字段对象', () => {
    const result = validateQuoteInput(A4_INPUT);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(A4_INPUT);
      expect(Object.keys(result.value).sort()).toEqual(
        [
          'directCostCents',
          'discountCents',
          'estimatedHours',
          'items',
          'platformFeeRateBps',
          'targetHourlyCents',
          'taxRateBps',
          'title',
        ].sort(),
      );
    }
  });

  it('A4 模板 website-redesign.input 即 A4 夹具，且三个模板都通过校验', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual([
      'website-redesign',
      'mini-program-mvp',
      'brand-identity',
    ]);
    // 金额/工时/比例与 A4 完全一致；title/items 名称按模板定义（官网改版报价）
    expect({ ...TEMPLATES[0]!.input, title: A4_INPUT.title, items: A4_INPUT.items }).toEqual(A4_INPUT);
    expect(TEMPLATES[0]!.input.title).toBe('官网改版报价');
    for (const template of TEMPLATES) {
      const result = validateQuoteInput(template.input);
      expect(result.ok, `${template.id} 应通过校验`).toBe(true);
      expect(typeof template.name).toBe('string');
      expect(template.name.length).toBeGreaterThan(0);
      expect(typeof template.description).toBe('string');
      expect(template.description.length).toBeGreaterThan(0);
    }
  });

  it('三个模板的 metrics 与契约/种子表一致', () => {
    const m1 = computeQuoteMetrics(TEMPLATES[0]!.input);
    const m2 = computeQuoteMetrics(TEMPLATES[1]!.input);
    const m3 = computeQuoteMetrics(TEMPLATES[2]!.input);

    expect(m1).toEqual(A4_METRICS);

    expect(m2).toMatchObject({
      totalCents: 6_000_000,
      takeHomeCents: 5_340_000,
      profitCents: 5_140_000,
      trueHourlyCents: 25_700,
      profitMarginBps: 8_567,
      requiredTotalCents: 4_719_102,
      gapToTargetCents: 0,
      meetsTarget: true,
      healthLevel: 'healthy',
      healthScore: 100,
    });

    expect(m3).toMatchObject({
      totalCents: 500_000,
      takeHomeCents: 445_000,
      profitCents: 395_000,
      trueHourlyCents: 9_875,
      profitMarginBps: 7_900,
      requiredTotalCents: 955_057,
      gapToTargetCents: 455_057,
      meetsTarget: false,
      healthLevel: 'danger',
      healthScore: 49,
    });
  });
});

// ---------------------------------------------------------------------------
// 2. 四档边界（±1 分）与 healthScore floor
// ---------------------------------------------------------------------------

describe('四档健康度边界（整数不等式，不按舍入后的时薪反推）', () => {
  it('恰好达到目标（100%）：healthy，score 100，meetsTarget true，gap 0', () => {
    const m = computeQuoteMetrics(profitBoundaryInput(200_000));
    expect(m.profitCents).toBe(200_000);
    expect(m.trueHourlyCents).toBe(20_000);
    expect(m.meetsTarget).toBe(true);
    expect(m.healthLevel).toBe('healthy');
    expect(m.healthScore).toBe(100);
    expect(m.gapToTargetCents).toBe(0);
    expect(m.profitCushionCents).toBe(0);
  });

  it('比目标少 1 分：tight（即使 trueHourly 四舍五入后等于目标时薪）', () => {
    const m = computeQuoteMetrics(profitBoundaryInput(199_999));
    expect(m.profitCents).toBe(199_999);
    // 199,999 分 / 10h = 19,999.9 分/时 → 展示舍入为 20,000 分/时，但未舍入比较不达标
    expect(m.trueHourlyCents).toBe(20_000);
    expect(m.meetsTarget).toBe(false);
    expect(m.healthLevel).toBe('tight');
    expect(m.healthScore).toBe(99);
    expect(m.gapToTargetCents).toBe(1);
  });

  it('比目标多 1 分：healthy，score 100，安全垫 +1 分', () => {
    const m = computeQuoteMetrics(profitBoundaryInput(200_001));
    expect(m.meetsTarget).toBe(true);
    expect(m.healthLevel).toBe('healthy');
    expect(m.healthScore).toBe(100);
    expect(m.profitCushionCents).toBe(1);
    expect(m.gapToTargetCents).toBe(0);
  });

  it('恰好 50% 目标时薪：归 tight，score 50（不是 danger）', () => {
    const m = computeQuoteMetrics(profitBoundaryInput(100_000));
    expect(m.profitCents * 200).toBe(m.targetProfitCents * 100);
    expect(m.meetsTarget).toBe(false);
    expect(m.healthLevel).toBe('tight');
    expect(m.healthScore).toBe(50);
    expect(m.gapToTargetCents).toBe(100_000);
  });

  it('比 50% 少 1 分：danger，score 49', () => {
    const m = computeQuoteMetrics(profitBoundaryInput(99_999));
    expect(m.healthLevel).toBe('danger');
    expect(m.healthScore).toBe(49);
    expect(m.gapToTargetCents).toBe(100_001);
  });

  it('利润为 0：danger，score 0（不是 loss）', () => {
    const m = computeQuoteMetrics(profitBoundaryInput(0));
    expect(m.profitCents).toBe(0);
    expect(m.meetsTarget).toBe(false);
    expect(m.healthLevel).toBe('danger');
    expect(m.healthScore).toBe(0);
  });

  it('利润为 -1 分：loss，score 0，安全垫为负', () => {
    const m = computeQuoteMetrics(profitBoundaryInput(-1));
    expect(m.profitCents).toBe(-1);
    expect(m.meetsTarget).toBe(false);
    expect(m.healthLevel).toBe('loss');
    expect(m.healthScore).toBe(0);
    expect(m.profitCushionCents).toBeLessThan(0);
    // -0.1 分/时 四舍五入为 0，但不返回 -0
    expect(Object.is(m.trueHourlyCents, 0)).toBe(true);
  });

  it('A4 的 tight 边界：利润 854,500 / 目标 1,000,000 → tight、score 85', () => {
    const m = computeQuoteMetrics(A4_INPUT);
    expect(m.profitCents).toBe(854_500);
    expect(m.healthLevel).toBe('tight');
    expect(m.healthScore).toBe(85);
  });

  it('亏损夹具（活动落地页）：loss、score 0、trueHourly -210 分', () => {
    const m = computeQuoteMetrics(LANDING_PAGE_INPUT);
    expect(m).toMatchObject({
      subtotalCents: 120_000,
      totalCents: 110_000,
      taxCents: 6_600,
      platformFeeCents: 5_500,
      takeHomeCents: 97_900,
      profitCents: -2_100,
      trueHourlyCents: -210,
      profitMarginBps: -191,
      targetProfitCents: 200_000,
      profitCushionCents: -202_100,
      requiredTotalCents: 337_079,
      gapToTargetCents: 227_079,
      meetsTarget: false,
      healthScore: 0,
      healthLevel: 'loss',
    });
  });

  it('healthScore 是向下取整：profit=150,000 → 75；profit=133,333 → 66', () => {
    expect(computeQuoteMetrics(profitBoundaryInput(150_000)).healthScore).toBe(75);
    expect(computeQuoteMetrics(profitBoundaryInput(133_333)).healthScore).toBe(66);
    const m = computeQuoteMetrics(profitBoundaryInput(133_333));
    expect(m.healthLevel).toBe('tight');
    expect(m.healthScore).toBe(Math.floor((133_333 * 10_000) / (20_000 * 1_000)));
  });
});

// ---------------------------------------------------------------------------
// requiredTotalCents：ceil + 逐分校准
// ---------------------------------------------------------------------------

describe('requiredTotalCents 的 ceil 与逐分校准', () => {
  it('A4：1213484，gap 163484', () => {
    const m = computeQuoteMetrics(A4_INPUT);
    expect(m.requiredTotalCents).toBe(1_213_484);
    expect(m.gapToTargetCents).toBe(163_484);
  });

  it('逐分校准：ceil 候选差 1 分时向上 +1，直到用同一套 halfUp 公式达标', () => {
    // tax 600 + fee 500；total 10,000；target 33,333 分/时；7.25h；directCost 5,000
    const input: QuoteInput = {
      title: '校准边界',
      items: [{ name: '校准项目', quantity: 1, unitPriceCents: 10_000 }],
      discountCents: 0,
      estimatedHours: 7.25,
      directCostCents: 5_000,
      taxRateBps: 600,
      platformFeeRateBps: 500,
      targetHourlyCents: 33_333,
    };
    const hoursCenti = 725;
    const targetScaled = 33_333 * hoursCenti;
    const rawCandidate = ceilDiv(
      (33_333 * hoursCenti + 100 * 5_000) * 10_000,
      100 * (10_000 - 600 - 500),
    );
    expect(rawCandidate).toBe(277_151);

    const profitAtTotal = (total: number): number =>
      total -
      halfUp(total * 600, 10_000) -
      halfUp(total * 500, 10_000) -
      5_000;
    // 候选 277,151 用 halfUp 公式计算仍差 25 个 centi-cent，不达标
    expect(profitAtTotal(rawCandidate) * 100).toBeLessThan(targetScaled);
    // 校准 +1 后达标
    expect(profitAtTotal(rawCandidate + 1) * 100).toBeGreaterThanOrEqual(targetScaled);

    const m = computeQuoteMetrics(input);
    expect(m.requiredTotalCents).toBe(277_152);
    expect(m.meetsTarget).toBe(false);
    expect(m.gapToTargetCents).toBe(277_152 - 10_000);
  });

  it('已达标时 gapToTargetCents 恒为 0', () => {
    const m = computeQuoteMetrics(profitBoundaryInput(250_000));
    expect(m.meetsTarget).toBe(true);
    expect(m.gapToTargetCents).toBe(0);
    // directCost=750,000 → required = ceil((20,000,000 + 75,000,000) / 100) = 950,000
    expect(m.requiredTotalCents).toBe(950_000);
  });

  it('requiredTotalCents 与利润安全垫在不同档位按定义计算', () => {
    const m = computeQuoteMetrics(TEMPLATES[2]!.input);
    expect(m.requiredTotalCents).toBe(955_057);
    expect(m.gapToTargetCents).toBe(455_057);
    expect(m.profitCushionCents).toBe(-405_000);
  });
});

// ---------------------------------------------------------------------------
// fmtCny / 舍入辅助函数
// ---------------------------------------------------------------------------

describe('fmtCny 与舍入辅助函数', () => {
  it('fmtCny 千分位、两位小数、负号在 ¥ 前', () => {
    expect(fmtCny(0)).toBe('¥0.00');
    expect(fmtCny(1)).toBe('¥0.01');
    expect(fmtCny(99)).toBe('¥0.99');
    expect(fmtCny(100)).toBe('¥1.00');
    expect(fmtCny(1_050_000)).toBe('¥10,500.00');
    expect(fmtCny(1_213_484)).toBe('¥12,134.84');
    expect(fmtCny(999_999_999)).toBe('¥9,999,999.99');
    expect(fmtCny(-2_100)).toBe('-¥21.00');
    expect(fmtCny(-1)).toBe('-¥0.01');
    expect(fmtCny(-1_213_484)).toBe('-¥12,134.84');
    expect(fmtCny(100_000_000_000)).toBe('¥1,000,000,000.00');
  });

  it('halfUp：四舍五入，.5 向上', () => {
    expect(halfUp(0, 10)).toBe(0);
    expect(halfUp(4, 10)).toBe(0);
    expect(halfUp(5, 10)).toBe(1);
    expect(halfUp(14, 10)).toBe(1);
    expect(halfUp(15, 10)).toBe(2);
    expect(halfUp(1_050_000 * 600, 10_000)).toBe(63_000);
    expect(halfUp(1_050_000 * 500, 10_000)).toBe(52_500);
  });

  it('halfUpSigned：负数按绝对值四舍五入再取负，且不产生 -0', () => {
    expect(halfUpSigned(5, 10)).toBe(1);
    expect(halfUpSigned(0, 10)).toBe(0);
    expect(halfUpSigned(-5, 10)).toBe(-1);
    expect(halfUpSigned(-14, 10)).toBe(-1);
    expect(halfUpSigned(-15, 10)).toBe(-2);
    expect(halfUpSigned(-4, 10)).toBe(0);
    expect(Object.is(halfUpSigned(-4, 10), 0)).toBe(true);
    expect(halfUpSigned(8_545_000, 500)).toBe(17_090);
    expect(halfUpSigned(-2_100 * 1_000, 1_000)).toBe(-2_100);
    expect(halfUpSigned(-2_100 * 10_000, 110_000)).toBe(-191);
  });

  it('ceilDiv：非负整数向上取整', () => {
    expect(ceilDiv(0, 5)).toBe(0);
    expect(ceilDiv(4, 2)).toBe(2);
    expect(ceilDiv(5, 2)).toBe(3);
    expect(ceilDiv(1, 1)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// advice 顺序与条件
// ---------------------------------------------------------------------------

describe('advice 文案与顺序', () => {
  it('A4 完整 advice（5 条，顺序固定）', () => {
    const advice = computeQuoteMetrics(A4_INPUT).advice;
    expect(advice).toEqual(A4_METRICS.advice);
    expect(advice.map((a) => a.code)).toEqual(['tight', 'required_total', 'fees', 'discount', 'direct_cost']);
  });

  it('healthy 且无费用/优惠/成本：只有一条等级句', () => {
    const input: QuoteInput = {
      title: '纯健康',
      items: [{ name: '项目', quantity: 1, unitPriceCents: 200_000 }],
      discountCents: 0,
      estimatedHours: 10,
      directCostCents: 0,
      taxRateBps: 0,
      platformFeeRateBps: 0,
      targetHourlyCents: 20_000,
    };
    const m = computeQuoteMetrics(input);
    expect(m.healthLevel).toBe('healthy');
    expect(m.advice).toEqual([
      { code: 'healthy', text: '已达成目标时薪，这份报价可以发给客户。' },
    ]);
  });

  it('loss 永远第一条；未达标时有 required_total；费用/优惠/成本各自按条件出现', () => {
    const m = computeQuoteMetrics(LANDING_PAGE_INPUT);
    expect(m.advice.map((a) => a.code)).toEqual([
      'loss',
      'required_total',
      'fees',
      'discount',
      'direct_cost',
    ]);
    expect(m.advice[0]).toEqual({ code: 'loss', text: '这单会亏损：必须先提价或压成本。' });
    expect(m.advice[1]?.text).toBe('达标总价至少 ¥3,370.79；当前还差 ¥2,270.79。');
  });

  it('只有税率没有平台费时也会出现 fees 句；只有平台费同理', () => {
    const base = profitBoundaryInput(150_000, {
      taxRateBps: 600,
      platformFeeRateBps: 0,
      directCostCents: 850_000,
    });
    const m = computeQuoteMetrics(base);
    expect(m.advice.some((a) => a.code === 'fees')).toBe(true);
    const fees = m.advice.find((a) => a.code === 'fees');
    expect(fees?.text).toContain('税费与平台费合计');
  });

  it('fees 句的金额 = taxCents + platformFeeCents（A4 为 ¥1,155.00）', () => {
    const m = computeQuoteMetrics(A4_INPUT);
    expect(m.advice.find((a) => a.code === 'fees')?.text).toBe(
      '税费与平台费合计 ¥1,155.00，需从总价中预留。',
    );
  });
});

// ---------------------------------------------------------------------------
// 3. 校验边界（共享校验器）
// ---------------------------------------------------------------------------

describe('validateQuoteInput 校验边界（contracts/api.md §1.2）', () => {
  it('非对象请求体 → 422 级字段错误（_body）', () => {
    for (const bad of [null, undefined, [], 'x', 42, true]) {
      expect(fieldsOf(bad)).toHaveProperty('_body');
    }
  });

  it('缺失全部字段：逐字段报错（8 个输入字段全部命中）', () => {
    expectInvalid(
      {},
      'title',
      'items',
      'discountCents',
      'estimatedHours',
      'directCostCents',
      'taxRateBps',
      'platformFeeRateBps',
      'targetHourlyCents',
    );
  });

  it('trim title 与 items[].name；未知字段被忽略；不带出计算/只读字段', () => {
    const result = validateQuoteInput({
      ...A4_INPUT,
      title: '  A4 夹具  ',
      items: [
        { name: '  条目一  ', quantity: 1, unitPriceCents: 800_000, lineTotalCents: 1, extra: 'x' },
        { name: '\t条目二\n', quantity: 2, unitPriceCents: 150_000 },
      ],
      metrics: { totalCents: 1 },
      id: 999,
      status: 'accepted',
      share: { slug: 'fake' },
      unknownField: 'ignored',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.title).toBe('A4 夹具');
      expect(result.value.items[0]?.name).toBe('条目一');
      expect(result.value.items[1]?.name).toBe('条目二');
      expect(Object.keys(result.value.items[0]!).sort()).toEqual([
        'name',
        'quantity',
        'unitPriceCents',
      ]);
      expect(Object.keys(result.value).sort()).toEqual(
        [
          'directCostCents',
          'discountCents',
          'estimatedHours',
          'items',
          'platformFeeRateBps',
          'targetHourlyCents',
          'taxRateBps',
          'title',
        ].sort(),
      );
      // 未知字段不影响指标
      expect(computeQuoteMetrics(result.value)).toEqual(A4_METRICS);
    }
  });

  it('title：空、纯空白、超 60 字、非字符串 → fields.title；1 与 60 字边界合法', () => {
    expectInvalid({ ...A4_INPUT, title: '' }, 'title');
    expectInvalid({ ...A4_INPUT, title: '   ' }, 'title');
    expectInvalid({ ...A4_INPUT, title: 123 }, 'title');
    expectInvalid({ ...A4_INPUT, title: null }, 'title');
    expectInvalid({ ...A4_INPUT, title: '标'.repeat(61) }, 'title');
    expect(validateQuoteInput({ ...A4_INPUT, title: '标' }).ok).toBe(true);
    expect(validateQuoteInput({ ...A4_INPUT, title: '标'.repeat(60) }).ok).toBe(true);
  });

  it('items：空数组、非数组 → fields.items', () => {
    expectInvalid({ ...A4_INPUT, items: [] }, 'items');
    expectInvalid({ ...A4_INPUT, items: 'not-array' }, 'items');
    expectInvalid({ ...A4_INPUT, items: null }, 'items');
    expectInvalid({ ...A4_INPUT, items: {} }, 'items');
  });
});

describe('validateQuoteInput 条目与金额字段边界', () => {
  const item = (overrides: Partial<QuoteItemInput> = {}): QuoteItemInput => ({
    name: '条目',
    quantity: 1,
    unitPriceCents: 100,
    ...overrides,
  });

  it('items 数量边界：1 与 50 合法；0 与 51 非法', () => {
    expect(validateQuoteInput({ ...A4_INPUT, items: [item()], discountCents: 0 }).ok).toBe(true);
    const fifty = Array.from({ length: 50 }, () => item({ unitPriceCents: 1 }));
    expect(validateQuoteInput({ ...A4_INPUT, items: fifty, discountCents: 0 }).ok).toBe(true);
    const fiftyOne = Array.from({ length: 51 }, () => item({ unitPriceCents: 1 }));
    expectInvalid({ ...A4_INPUT, items: fiftyOne, discountCents: 0 }, 'items');
  });

  it('item 不是对象 → items[i]；name 空/超 40/非字符串 → items[i].name', () => {
    expectInvalid({ ...A4_INPUT, items: [null], discountCents: 0 }, 'items[0]');
    expectInvalid({ ...A4_INPUT, items: [{ ...item(), name: '' }], discountCents: 0 }, 'items[0].name');
    expectInvalid({ ...A4_INPUT, items: [{ ...item(), name: '   ' }], discountCents: 0 }, 'items[0].name');
    expectInvalid({ ...A4_INPUT, items: [{ ...item(), name: 123 }], discountCents: 0 }, 'items[0].name');
    expectInvalid(
      { ...A4_INPUT, items: [{ ...item(), name: '名'.repeat(41) }], discountCents: 0 },
      'items[0].name',
    );
    expect(validateQuoteInput({ ...A4_INPUT, items: [{ ...item(), name: '名'.repeat(40) }], discountCents: 0 }).ok).toBe(true);
  });

  it('quantity：0、1000、1.5、字符串、null、超出安全整数 → items[i].quantity；1 与 999 合法', () => {
    for (const quantity of [0, 1000, 1.5, '2', null, 1e20, Number.MAX_SAFE_INTEGER + 1]) {
      expectInvalid({ ...A4_INPUT, items: [{ ...item(), quantity }], discountCents: 0 }, 'items[0].quantity');
    }
    expect(validateQuoteInput({ ...A4_INPUT, items: [{ ...item(), quantity: 1, unitPriceCents: 10 }], discountCents: 0 }).ok).toBe(true);
    expect(validateQuoteInput({ ...A4_INPUT, items: [{ ...item(), quantity: 999, unitPriceCents: 10 }], discountCents: 0 }).ok).toBe(true);
  });

  it('unitPriceCents：0、负数、1e9、1.5、字符串 → items[i].unitPriceCents；1 与 999,999,999 合法', () => {
    for (const unitPriceCents of [0, -1, 1_000_000_000, 1.5, '100', null]) {
      expectInvalid({ ...A4_INPUT, items: [{ ...item(), unitPriceCents }], discountCents: 0 }, 'items[0].unitPriceCents');
    }
    expect(validateQuoteInput({ ...A4_INPUT, items: [{ ...item(), unitPriceCents: 1 }], discountCents: 0 }).ok).toBe(true);
    expect(
      validateQuoteInput({ ...A4_INPUT, items: [{ ...item(), unitPriceCents: 999_999_999 }], discountCents: 0 }).ok,
    ).toBe(true);
  });

  it('条目合计超过 999,999,999 → fields.items', () => {
    expectInvalid(
      { ...A4_INPUT, items: [{ ...item(), quantity: 2, unitPriceCents: 500_000_000 }], discountCents: 0 },
      'items',
    );
    // 恰好 999,999,999 合法
    expect(
      validateQuoteInput({
        ...A4_INPUT,
        items: [{ ...item(), quantity: 1, unitPriceCents: 999_999_999 }],
        discountCents: 0,
      }).ok,
    ).toBe(true);
  });

  it('discountCents：负数、非整数、字符串、= subtotal、> subtotal → fields.discountCents', () => {
    for (const discountCents of [-1, 1.5, '0', null, 1_100_000, 1_100_001, 2_000_000]) {
      expectInvalid({ ...A4_INPUT, discountCents }, 'discountCents');
    }
    // 最大合法优惠 = subtotal - 1
    expect(validateQuoteInput({ ...A4_INPUT, discountCents: 1_099_999 }).ok).toBe(true);
    expect(validateQuoteInput({ ...A4_INPUT, discountCents: 0 }).ok).toBe(true);
  });

  it('estimatedHours：0、负数、超 1000、3 位小数、字符串、NaN/Infinity → fields.estimatedHours', () => {
    for (const estimatedHours of [0, -1, 0.001, 1000.01, 1.234, '50', null, Number.NaN, Number.POSITIVE_INFINITY]) {
      expectInvalid({ ...A4_INPUT, estimatedHours }, 'estimatedHours');
    }
    for (const estimatedHours of [0.01, 0.29, 1.5, 50.01, 999.99, 1000]) {
      expect(validateQuoteInput({ ...A4_INPUT, estimatedHours }).ok).toBe(true);
    }
  });

  it('directCostCents：负数、超上限、非整数、字符串 → fields.directCostCents；0 与 999,999,999 合法', () => {
    for (const directCostCents of [-1, 1_000_000_000, 1.5, '0', null]) {
      expectInvalid({ ...A4_INPUT, directCostCents }, 'directCostCents');
    }
    expect(validateQuoteInput({ ...A4_INPUT, directCostCents: 0 }).ok).toBe(true);
    expect(validateQuoteInput({ ...A4_INPUT, directCostCents: 999_999_999 }).ok).toBe(true);
  });

  it('taxRateBps：负数、>10000、非整数、字符串 → fields.taxRateBps', () => {
    for (const taxRateBps of [-1, 10_001, 1.5, '600', null]) {
      expectInvalid({ ...A4_INPUT, taxRateBps }, 'taxRateBps');
    }
    expect(validateQuoteInput({ ...A4_INPUT, taxRateBps: 0, platformFeeRateBps: 0 }).ok).toBe(true);
    expect(validateQuoteInput({ ...A4_INPUT, taxRateBps: 9_999, platformFeeRateBps: 0 }).ok).toBe(true);
  });

  it('platformFeeRateBps：负数、>10000、非整数、字符串 → fields.platformFeeRateBps', () => {
    for (const platformFeeRateBps of [-1, 10_001, 2.5, '500', null]) {
      expectInvalid({ ...A4_INPUT, platformFeeRateBps }, 'platformFeeRateBps');
    }
    expect(validateQuoteInput({ ...A4_INPUT, taxRateBps: 0, platformFeeRateBps: 9_999 }).ok).toBe(true);
  });

  it('taxRateBps + platformFeeRateBps ≥ 10000 → 合计错误挂在比例字段；恰好 9999 合法', () => {
    for (const [taxRateBps, platformFeeRateBps] of [
      [5000, 5000],
      [6000, 4000],
      [10000, 0],
      [0, 10000],
      [9999, 1],
      [9999, 9999],
    ] as const) {
      const fields = fieldsOf({ ...A4_INPUT, taxRateBps, platformFeeRateBps });
      expect(fields.taxRateBps ?? fields.platformFeeRateBps, `${taxRateBps}+${platformFeeRateBps}`).toBeTruthy();
    }
    expect(validateQuoteInput({ ...A4_INPUT, taxRateBps: 9999, platformFeeRateBps: 0 }).ok).toBe(true);
    expect(validateQuoteInput({ ...A4_INPUT, taxRateBps: 0, platformFeeRateBps: 9999 }).ok).toBe(true);
  });

  it('targetHourlyCents：99、>1,000,000、非整数、字符串 → fields.targetHourlyCents；100 与 1,000,000 合法', () => {
    for (const targetHourlyCents of [99, 1_000_001, 100.5, '20000', null, 0, -100]) {
      expectInvalid({ ...A4_INPUT, targetHourlyCents }, 'targetHourlyCents');
    }
    expect(validateQuoteInput({ ...A4_INPUT, targetHourlyCents: 100 }).ok).toBe(true);
    expect(validateQuoteInput({ ...A4_INPUT, targetHourlyCents: 1_000_000 }).ok).toBe(true);
  });

  it('一次请求可返回多个字段错误，路径可映射回表单', () => {
    const fields = fieldsOf({
      ...A4_INPUT,
      title: '',
      items: [{ name: '', quantity: 0, unitPriceCents: 0 }],
      estimatedHours: 0,
      taxRateBps: 10_001,
      platformFeeRateBps: -1,
      targetHourlyCents: 50,
      discountCents: -5,
    });
    expect(fields).toMatchObject({
      title: expect.any(String),
      'items[0].name': expect.any(String),
      'items[0].quantity': expect.any(String),
      'items[0].unitPriceCents': expect.any(String),
      estimatedHours: expect.any(String),
      taxRateBps: expect.any(String),
      platformFeeRateBps: expect.any(String),
      targetHourlyCents: expect.any(String),
      discountCents: expect.any(String),
    });
  });
});

// ---------------------------------------------------------------------------
// 统计 / 候补邮箱校验
// ---------------------------------------------------------------------------

describe('computeQuoteStats', () => {
  it('空列表全 0', () => {
    expect(computeQuoteStats([])).toEqual({
      totalQuoteCents: 0,
      averageTrueHourlyCents: 0,
      riskyCount: 0,
      acceptedCount: 0,
    });
  });

  it('四条种子输入：7660000 / 13114 / 3 / 1（平均 13113.75 四舍五入到 13114）', () => {
    function asQuote(input: QuoteInput, id: number, status: QuoteStatus): Quote {
      return {
        ...input,
        id,
        status,
        share: null,
        metrics: computeQuoteMetrics(input),
        createdAt: '2026-12-16T15:00:00.000Z',
        updatedAt: '2026-12-16T15:00:00.000Z',
      };
    }
    const quotes: Quote[] = [
      asQuote(TEMPLATES[0]!.input, 1, 'shared'),
      asQuote(TEMPLATES[1]!.input, 2, 'accepted'),
      asQuote(TEMPLATES[2]!.input, 3, 'draft'),
      asQuote(LANDING_PAGE_INPUT, 4, 'draft'),
    ];
    // 17090 + 25700 + 9875 - 210 = 52455；52455 / 4 = 13113.75 → 13114
    expect(quotes.reduce((sum, q) => sum + q.metrics.trueHourlyCents, 0)).toBe(52_455);
    expect(computeQuoteStats(quotes)).toEqual({
      totalQuoteCents: 7_660_000,
      averageTrueHourlyCents: 13_114,
      riskyCount: 3,
      acceptedCount: 1,
    });
  });
});

describe('validateWaitlistInput', () => {
  it('trim + 小写规范化', () => {
    const result = validateWaitlistInput({ email: '  User@Example.COM  ' });
    expect(result).toEqual({ ok: true, value: { email: 'user@example.com' } });
  });

  it('最小邮箱格式校验：合法/非法与 254 字符边界', () => {
    expect(validateWaitlistInput({ email: 'user@example.com' }).ok).toBe(true);
    expect(validateWaitlistInput({ email: 'a@b.co' }).ok).toBe(true);
    expect(validateWaitlistInput({ email: 'a'.repeat(248) + '@b.com' }).ok).toBe(true); // 254
    expect(validateWaitlistInput({ email: 'a'.repeat(249) + '@b.com' }).ok).toBe(false); // 255

    for (const email of [
      '',
      '   ',
      'plainaddress',
      'a@b',
      'a b@c.com',
      'a@@b.com',
      '@b.com',
      'a@.com',
      'a@b.',
      123,
      null,
      undefined,
    ]) {
      const result = validateWaitlistInput({ email });
      expect(result.ok, `应拒绝 ${String(email)}`).toBe(false);
      if (!result.ok) expect(result.fields).toHaveProperty('email');
    }
  });

  it('非对象请求体 → _body 字段错误', () => {
    for (const bad of [null, [], 'x', 1]) {
      const result = validateWaitlistInput(bad);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.fields).toHaveProperty('_body');
    }
  });
});

describe('LIMITS 与契约边界常量一致', () => {
  it('上下限常量与 api.md §1.2 一致', () => {
    expect(LIMITS).toMatchObject({
      titleMinLength: 1,
      titleMaxLength: 60,
      itemsMin: 1,
      itemsMax: 50,
      itemNameMinLength: 1,
      itemNameMaxLength: 40,
      quantityMin: 1,
      quantityMax: 999,
      unitPriceMinCents: 1,
      unitPriceMaxCents: 999_999_999,
      subtotalMaxCents: 999_999_999,
      discountMinCents: 0,
      directCostMinCents: 0,
      directCostMaxCents: 999_999_999,
      taxRateMinBps: 0,
      taxRateMaxBps: 10_000,
      platformFeeRateMinBps: 0,
      platformFeeRateMaxBps: 10_000,
      targetHourlyMinCents: 100,
      targetHourlyMaxCents: 1_000_000,
      estimatedHoursMin: 0.01,
      estimatedHoursMax: 1000,
      waitlistEmailMaxLength: 254,
    });
  });
});
