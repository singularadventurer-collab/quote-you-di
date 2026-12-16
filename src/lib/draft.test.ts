import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { computeQuoteMetrics } from '../../shared/quote.js';
import { TEMPLATES } from '../../shared/templates.js';
import {
  createDefaultDraft,
  draftFingerprint,
  draftFromInput,
  normalizeAmountInput,
  normalizeHoursInput,
  normalizePercentInput,
  parseScaled,
  validateDraft,
} from './draft.js';

const A4 = TEMPLATES.find((template) => template.id === 'website-redesign')!.input;

describe('parseScaled：元/百分数 ↔ 分/bps 的整数换算', () => {
  it('金额清洗 ¥、千分位与空格，返回整数分', () => {
    expect(parseScaled('8000', 2, 'money')).toEqual({ ok: true, value: 800000 });
    expect(parseScaled('¥8,000.50', 2, 'money')).toEqual({ ok: true, value: 800050 });
    expect(parseScaled(' 0.01 ', 2, 'money')).toEqual({ ok: true, value: 1 });
    expect(parseScaled('.5', 2, 'money')).toEqual({ ok: true, value: 50 });
    expect(parseScaled('8000.', 2, 'money')).toEqual({ ok: true, value: 800000 });
  });

  it('百分数输入 6.5 → 650 bps；50 → 5000 bps', () => {
    expect(parseScaled('6', 2, 'percent')).toEqual({ ok: true, value: 600 });
    expect(parseScaled('6.5%', 2, 'percent')).toEqual({ ok: true, value: 650 });
    expect(parseScaled('50', 2, 'percent')).toEqual({ ok: true, value: 5000 });
  });

  it('区分 empty / invalid / negative / tooManyDecimals', () => {
    expect(parseScaled('', 2, 'money')).toEqual({ ok: false, reason: 'empty' });
    expect(parseScaled('12abc', 2, 'money')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseScaled('-1', 2, 'money')).toEqual({ ok: false, reason: 'negative' });
    expect(parseScaled('1.234', 2, 'money')).toEqual({ ok: false, reason: 'tooManyDecimals' });
    expect(parseScaled('1.5', 0, 'plain')).toEqual({ ok: false, reason: 'tooManyDecimals' });
    expect(parseScaled('1.50', 0, 'plain')).toEqual({ ok: false, reason: 'tooManyDecimals' });
  });
});

describe('validateDraft：shared/quote 同口径 + ux 文案', () => {
  it('官网改版模板（A4 夹具）通过校验并算出精确指标', () => {
    const draft = draftFromInput(A4);
    const result = validateDraft(draft);
    expect(result.errors).toEqual({});
    expect(result.firstErrorKey).toBeNull();
    expect(result.value).not.toBeNull();

    const metrics = computeQuoteMetrics(result.value!);
    expect(metrics.subtotalCents).toBe(1100000);
    expect(metrics.totalCents).toBe(1050000);
    expect(metrics.takeHomeCents).toBe(934500);
    expect(metrics.profitCents).toBe(854500);
    expect(metrics.trueHourlyCents).toBe(17090);
    expect(metrics.profitMarginBps).toBe(8138);
    expect(metrics.profitCushionCents).toBe(-145500);
    expect(metrics.requiredTotalCents).toBe(1213484);
    expect(metrics.gapToTargetCents).toBe(163484);
    expect(metrics.healthLevel).toBe('tight');
    expect(metrics.healthScore).toBe(85);
    expect(metrics.advice.map((item) => item.text)).toEqual([
      '离目标还差一点：小幅提价或缩短工时即可达标。',
      '达标总价至少 ¥12,134.84；当前还差 ¥1,634.84。',
      '税费与平台费合计 ¥1,155.00，需从总价中预留。',
      '优惠 ¥500.00 会直接减少利润，请确认它换来了成交。',
      '直接成本 ¥800.00 已从可落袋金额中扣除。',
    ]);
  });

  it('新建默认空白草稿：待完善，列出条目名称与单价错误，不给伪健康度', () => {
    const result = validateDraft(createDefaultDraft());
    expect(result.value).toBeNull();
    expect(result.computeValue).toBeNull();
    expect(result.errors['items[0].name']).toBe('第 1 条：请填写条目名称。');
    expect(result.errors['items[0].unitPriceCents']).toBe('第 1 条：请填写单价。');
    expect(result.errors.title).toBeUndefined();
    expect(result.firstErrorKey).toBe('items[0].name');
  });

  it('标题错误不影响体检预览（computeValue 仍可计算）', () => {
    const result = validateDraft({ ...draftFromInput(A4), title: '   ' });
    expect(result.value).toBeNull();
    expect(result.errors.title).toBe('请填写报价名称。');
    expect(result.computeValue).not.toBeNull();
    expect(computeQuoteMetrics(result.computeValue!).trueHourlyCents).toBe(17090);
  });

  it('工时 0、比例合计 ≥100%、优惠 = 条目合计、删光条目：给出可读错误并停止计算', () => {
    const base = draftFromInput(A4);

    const hoursZero = validateDraft({ ...base, estimatedHours: '0' });
    expect(hoursZero.errors.estimatedHours).toBe('预估工时需在 0.01–1,000 小时之间。');
    expect(hoursZero.computeValue).toBeNull();

    const rateSum = validateDraft({ ...base, taxRateBps: '60', platformFeeRateBps: '50' });
    expect(rateSum.errors.platformFeeRateBps).toBe('税费比例与平台抽成合计必须小于 100%（当前 110%）。');
    expect(rateSum.computeValue).toBeNull();

    const discountTooBig = validateDraft({ ...base, discountCents: '11000' });
    expect(discountTooBig.errors.discountCents).toBe(
      '优惠必须小于条目合计（¥11,000.00），客户端总价要大于 ¥0。',
    );
    expect(discountTooBig.computeValue).toBeNull();

    const noItems = validateDraft({ ...base, items: [] });
    expect(noItems.errors.items).toBe('至少添加 1 条报价条目。');
    expect(noItems.computeValue).toBeNull();
  });

  it('负值、超两位小数、非法字符、超上限分别报错', () => {
    const base = draftFromInput(A4);

    const negativeCost = validateDraft({ ...base, directCostCents: '-1' });
    expect(negativeCost.errors.directCostCents).toBe('直接成本不能为负数。');

    const decimals = validateDraft({ ...base, targetHourlyCents: '200.123' });
    expect(decimals.errors.targetHourlyCents).toBe('目标时薪最多保留 2 位小数。');

    const badPrice = validateDraft({
      ...base,
      items: base.items.map((item, index) =>
        index === 0 ? { ...item, unitPriceCents: '12abc' } : item,
      ),
    });
    expect(badPrice.errors['items[0].unitPriceCents']).toContain('第 1 条：');
    expect(badPrice.errors['items[0].unitPriceCents']).toContain('单价');

    const tooLarge = validateDraft({ ...base, targetHourlyCents: '10001' });
    expect(tooLarge.errors.targetHourlyCents).toBe('目标时薪需在 ¥1–¥10,000/时 之间。');

    const badCount = validateDraft({
      ...base,
      items: base.items.map((item, index) => (index === 0 ? { ...item, quantity: '0' } : item)),
    });
    expect(badCount.errors['items[0].quantity']).toBe('第 1 条：数量需为 1–999 的整数。');
  });

  it('可选金额留空按 0 处理；标题仅空白视为空', () => {
    const draft = draftFromInput(A4);
    const result = validateDraft({
      ...draft,
      discountCents: '',
      directCostCents: '',
      title: '',
    });
    expect(result.errors.discountCents).toBeUndefined();
    expect(result.errors.directCostCents).toBeUndefined();
    expect(result.errors.title).toBe('请填写报价名称。');
    expect(result.value).toBeNull();
    expect(result.computeValue).not.toBeNull();
    expect(result.computeValue!.discountCents).toBe(0);
    expect(result.computeValue!.directCostCents).toBe(0);
  });
});

describe('draftFingerprint 与失焦规范化', () => {
  it('语义相同的输入指纹一致；语义变更会变脏', () => {
    const base = draftFromInput(A4);
    expect(draftFingerprint({ ...base, targetHourlyCents: '200.00' })).toBe(draftFingerprint(base));
    expect(draftFingerprint({ ...base, discountCents: '' })).toBe(
      draftFingerprint({ ...base, discountCents: '0' }),
    );
    expect(draftFingerprint({ ...base, estimatedHours: '51' })).not.toBe(draftFingerprint(base));
    expect(
      draftFingerprint({ ...base, items: base.items.map((item, i) => (i === 0 ? { ...item, name: `${item.name}x` } : item)) }),
    ).not.toBe(draftFingerprint(base));
  });

  it('失焦规范化：金额两位小数、空可选金额归 0、比例去尾零、非法原样保留', () => {
    expect(normalizeAmountInput('¥8,000', false)).toBe('8000.00');
    expect(normalizeAmountInput('', true)).toBe('0');
    expect(normalizeAmountInput('', false)).toBe('');
    expect(normalizeAmountInput('12abc', false)).toBe('12abc');
    expect(normalizePercentInput('6.50%')).toBe('6.5');
    expect(normalizePercentInput('6%')).toBe('6');
    expect(normalizeHoursInput('50.0')).toBe('50');
    expect(normalizeHoursInput('0.01')).toBe('0.01');
  });
});
