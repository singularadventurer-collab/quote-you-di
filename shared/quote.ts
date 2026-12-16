/**
 * 「报价有底」计算与校验引擎 —— 唯一实现（shared 层，纯 TS、无 I/O、无 node:* 依赖）。
 *
 * 口径以 `.team/tasks/20261216-quote-you-di/contracts/api.md` §1、§3 为准：
 * - 金额一律整数「分」；比例整数 bps；工时转整数 centi-hour；
 * - 所有除法显式使用 halfUp / halfUpSigned / ceilDiv，绝不用浮点做金额比较；
 * - 前端实时预览、服务端权威重算、读取回算都调用这里的同一个函数。
 */

import type {
  Advice,
  AdviceCode,
  FieldErrors,
  HealthLevel,
  Quote,
  QuoteInput,
  QuoteItemInput,
  QuoteMetrics,
  QuoteStats,
  QuoteValidationResult,
  WaitlistValidationResult,
} from './types.js';

/** 契约 §1.2 的全部硬上限 / 下限（前端表单与测试共用同一组常量）。 */
export const LIMITS = {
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
  rateSumMaxExclusiveBps: 10_000,
  targetHourlyMinCents: 100,
  targetHourlyMaxCents: 1_000_000,
  estimatedHoursMin: 0.01,
  estimatedHoursMax: 1000,
  estimatedHoursMaxDecimals: 2,
  waitlistEmailMaxLength: 254,
} as const;

/** 请求体上限：100 KB（express.json({ limit: '100kb' }) 使用同一数值）。 */
export const JSON_BODY_LIMIT_BYTES = 100 * 1024;

// ---------------------------------------------------------------------------
// 舍入（contracts/api.md §3.1）
// ---------------------------------------------------------------------------

/** 非负整数除法四舍五入（.5 向上）。要求 den > 0。 */
export function halfUp(num: number, den: number): number {
  return Math.floor((2 * num + den) / (2 * den));
}

/** 有符号四舍五入：负数按绝对值四舍五入再取负（结果为 0 时不返回 -0）。 */
export function halfUpSigned(num: number, den: number): number {
  if (num < 0) {
    const rounded = halfUp(-num, den);
    return rounded === 0 ? 0 : -rounded;
  }
  return halfUp(num, den);
}

/** 非负整数向上取整除法。要求 den > 0。 */
export function ceilDiv(num: number, den: number): number {
  return Math.floor((num + den - 1) / den);
}

// ---------------------------------------------------------------------------
// 文案（contracts/api.md §3.4）—— 必须逐字一致
// ---------------------------------------------------------------------------

/** 人民币金额格式化：负数 -¥…；整数部分千分位；两位小数。例：1213484 → ¥12,134.84。 */
export function fmtCny(cents: number): string {
  const rounded = Math.round(cents);
  const negative = rounded < 0;
  const abs = Math.abs(rounded);
  const yuan = Math.floor(abs / 100);
  const fen = abs % 100;
  const yuanText = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}¥${yuanText}.${String(fen).padStart(2, '0')}`;
}

const LEVEL_ADVICE_TEXT: Record<HealthLevel, string> = {
  healthy: '已达成目标时薪，这份报价可以发给客户。',
  tight: '离目标还差一点：小幅提价或缩短工时即可达标。',
  danger: '真实时薪不足目标的一半：建议按达标总价重新报价或缩减范围。',
  loss: '这单会亏损：必须先提价或压成本。',
};

// ---------------------------------------------------------------------------
// 计算（contracts/api.md §3.2、§3.3、§3.4）
// ---------------------------------------------------------------------------

/**
 * 由原始输入计算全部 metrics。调用方必须先通过 `validateQuoteInput`（或保证输入满足契约边界）。
 * 返回值全部为整数；`advice` 顺序固定：[等级句, required_total?, fees?, discount?, direct_cost?]。
 */
export function computeQuoteMetrics(input: QuoteInput): QuoteMetrics {
  const hoursCenti = Math.round(input.estimatedHours * 100);

  let subtotalCents = 0;
  for (const item of input.items) {
    subtotalCents += item.quantity * item.unitPriceCents;
  }

  const totalCents = subtotalCents - input.discountCents;
  const taxCents = halfUp(totalCents * input.taxRateBps, 10_000);
  const platformFeeCents = halfUp(totalCents * input.platformFeeRateBps, 10_000);
  const takeHomeCents = totalCents - taxCents - platformFeeCents;
  const profitCents = takeHomeCents - input.directCostCents;
  const trueHourlyCents = halfUpSigned(profitCents * 100, hoursCenti);
  const profitMarginBps = halfUpSigned(profitCents * 10_000, totalCents);
  const targetProfitCents = halfUp(input.targetHourlyCents * hoursCenti, 100);

  // 达标判定只用未舍入的整数不等式（不拿 trueHourlyCents 反推）。
  const targetScaled = input.targetHourlyCents * hoursCenti; // 目标利润 × 100（centi-cents）
  const profitScaled = profitCents * 100;
  const meetsTarget = profitScaled >= targetScaled;

  let healthLevel: HealthLevel;
  let healthScore: number;
  if (profitCents < 0) {
    healthLevel = 'loss';
    healthScore = 0;
  } else if (meetsTarget) {
    healthLevel = 'healthy';
    healthScore = 100;
  } else if (profitScaled * 2 < targetScaled) {
    // 等价于 profitCents * 200 < targetHourlyCents * hoursCenti：真实时薪 < 50% 目标时薪
    healthLevel = 'danger';
    healthScore = Math.floor((profitCents * 10_000) / targetScaled);
  } else {
    // 恰好 50% 归 tight
    healthLevel = 'tight';
    healthScore = Math.floor((profitCents * 10_000) / targetScaled);
  }

  const profitCushionCents = profitCents - targetProfitCents;

  // 理论达标总价：按比例换算后向上取整到分；因税费各自 halfUp 到分可能差 1 分，
  // 从候选值起逐分向上校准（只增不减，不搜索全局最小值）。
  const rateBandBps = 10_000 - input.taxRateBps - input.platformFeeRateBps;
  let requiredTotalCents: number;
  if (rateBandBps <= 0 || hoursCenti <= 0) {
    // 仅作防御：合法输入不会走到这里（校验保证 rateBandBps ≥ 1 且 hoursCenti ≥ 1）。
    requiredTotalCents = totalCents;
  } else {
    requiredTotalCents = ceilDiv(
      (input.targetHourlyCents * hoursCenti + 100 * input.directCostCents) * 10_000,
      100 * rateBandBps,
    );
    const profitAtTotal = (candidateTotalCents: number): number => {
      const taxAt = halfUp(candidateTotalCents * input.taxRateBps, 10_000);
      const feeAt = halfUp(candidateTotalCents * input.platformFeeRateBps, 10_000);
      return candidateTotalCents - taxAt - feeAt - input.directCostCents;
    };
    // 合法输入下最多需要约 10000 次（费率合计 9999 bps 的极端情况），不会死循环。
    let guard = 0;
    while (profitAtTotal(requiredTotalCents) * 100 < targetScaled && guard < 200_000) {
      requiredTotalCents += 1;
      guard += 1;
    }
  }

  const gapToTargetCents = meetsTarget ? 0 : Math.max(0, requiredTotalCents - totalCents);

  const advice: Advice[] = [];
  advice.push({ code: healthLevel, text: LEVEL_ADVICE_TEXT[healthLevel] });
  if (!meetsTarget) {
    advice.push({
      code: 'required_total' satisfies AdviceCode,
      text: `达标总价至少 ${fmtCny(requiredTotalCents)}；当前还差 ${fmtCny(gapToTargetCents)}。`,
    });
  }
  if (taxCents > 0 || platformFeeCents > 0) {
    advice.push({
      code: 'fees',
      text: `税费与平台费合计 ${fmtCny(taxCents + platformFeeCents)}，需从总价中预留。`,
    });
  }
  if (input.discountCents > 0) {
    advice.push({
      code: 'discount',
      text: `优惠 ${fmtCny(input.discountCents)} 会直接减少利润，请确认它换来了成交。`,
    });
  }
  if (input.directCostCents > 0) {
    advice.push({
      code: 'direct_cost',
      text: `直接成本 ${fmtCny(input.directCostCents)} 已从可落袋金额中扣除。`,
    });
  }

  return {
    subtotalCents,
    totalCents,
    taxCents,
    platformFeeCents,
    takeHomeCents,
    profitCents,
    trueHourlyCents,
    profitMarginBps,
    targetProfitCents,
    profitCushionCents,
    requiredTotalCents,
    gapToTargetCents,
    meetsTarget,
    healthScore,
    healthLevel,
    advice,
  };
}

/** 工作台统计（contracts/api.md §4.2）；空列表返回全 0。 */
export function computeQuoteStats(quotes: readonly Quote[]): QuoteStats {
  if (quotes.length === 0) {
    return {
      totalQuoteCents: 0,
      averageTrueHourlyCents: 0,
      riskyCount: 0,
      acceptedCount: 0,
    };
  }
  let totalQuoteCents = 0;
  let hourlySum = 0;
  let riskyCount = 0;
  let acceptedCount = 0;
  for (const quote of quotes) {
    totalQuoteCents += quote.metrics.totalCents;
    hourlySum += quote.metrics.trueHourlyCents;
    if (quote.metrics.healthLevel !== 'healthy') riskyCount += 1;
    if (quote.status === 'accepted') acceptedCount += 1;
  }
  return {
    totalQuoteCents,
    averageTrueHourlyCents: halfUpSigned(hourlySum, quotes.length),
    riskyCount,
    acceptedCount,
  };
}

// ---------------------------------------------------------------------------
// 校验（contracts/api.md §1.2、§4.11）
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function validateTitle(raw: unknown, fields: FieldErrors): string {
  if (typeof raw !== 'string') {
    fields.title = '标题必填，且必须是文本';
    return '';
  }
  const title = raw.trim();
  if (title.length < LIMITS.titleMinLength) fields.title = '标题不能为空';
  else if (title.length > LIMITS.titleMaxLength) {
    fields.title = `标题不能超过 ${LIMITS.titleMaxLength} 个字符`;
  }
  return title;
}

function validateItems(raw: unknown, fields: FieldErrors): { items: QuoteItemInput[]; valid: boolean } {
  if (!Array.isArray(raw)) {
    fields.items = '条目必须是数组，且至少 1 条';
    return { items: [], valid: false };
  }
  let inRange = true;
  if (raw.length < LIMITS.itemsMin) {
    fields.items = '至少需要 1 个条目';
    inRange = false;
  } else if (raw.length > LIMITS.itemsMax) {
    fields.items = `最多 ${LIMITS.itemsMax} 个条目`;
    inRange = false;
  }

  const items: QuoteItemInput[] = [];
  let allValid = inRange;
  raw.forEach((rawItem, index) => {
    const path = `items[${index}]`;
    if (!isRecord(rawItem)) {
      fields[path] = '条目必须是对象';
      allValid = false;
      return;
    }

    let name: string | null = null;
    if (typeof rawItem.name !== 'string') {
      fields[`${path}.name`] = '条目名称必填，且必须是文本';
      allValid = false;
    } else {
      const trimmed = rawItem.name.trim();
      if (trimmed.length < LIMITS.itemNameMinLength) {
        fields[`${path}.name`] = '条目名称不能为空';
        allValid = false;
      } else if (trimmed.length > LIMITS.itemNameMaxLength) {
        fields[`${path}.name`] = `条目名称不能超过 ${LIMITS.itemNameMaxLength} 个字符`;
        allValid = false;
      } else {
        name = trimmed;
      }
    }

    let quantity: number | null = null;
    const rawQuantity = rawItem.quantity;
    if (
      !isSafeInteger(rawQuantity) ||
      rawQuantity < LIMITS.quantityMin ||
      rawQuantity > LIMITS.quantityMax
    ) {
      fields[`${path}.quantity`] = '必须是 1–999 的整数';
      allValid = false;
    } else {
      quantity = rawQuantity;
    }

    let unitPriceCents: number | null = null;
    const rawUnitPrice = rawItem.unitPriceCents;
    if (
      !isSafeInteger(rawUnitPrice) ||
      rawUnitPrice < LIMITS.unitPriceMinCents ||
      rawUnitPrice > LIMITS.unitPriceMaxCents
    ) {
      fields[`${path}.unitPriceCents`] = '必须是 1–999,999,999 的整数';
      allValid = false;
    } else {
      unitPriceCents = rawUnitPrice;
    }

    if (name !== null && quantity !== null && unitPriceCents !== null) {
      items.push({ name, quantity, unitPriceCents });
    }
  });

  return { items, valid: allValid && items.length === raw.length && inRange };
}

function validateEstimatedHours(raw: unknown, fields: FieldErrors): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    fields.estimatedHours = '预估工时必须是数字';
    return null;
  }
  if (raw < LIMITS.estimatedHoursMin || raw > LIMITS.estimatedHoursMax) {
    fields.estimatedHours = '预估工时必须在 0.01–1000 小时之间';
    return null;
  }
  const centi = Math.round(raw * 100);
  if (Math.abs(raw * 100 - centi) > 1e-6) {
    fields.estimatedHours = '预估工时最多两位小数';
    return null;
  }
  if (centi < 1 || centi > 100_000) {
    fields.estimatedHours = '预估工时必须在 0.01–1000 小时之间';
    return null;
  }
  return raw;
}

/**
 * 校验并规范化 `QuoteInput`：未知字段忽略；`title`、`items[].name` 先 trim。
 * 成功返回 `{ ok: true, value }`（value 为干净的新对象，只含 8 个输入字段），
 * 失败返回 `{ ok: false, fields }`（key 为 JSON path，可映射回表单项）。
 */
export function validateQuoteInput(input: unknown): QuoteValidationResult {
  if (!isRecord(input)) {
    return { ok: false, fields: { _body: '请求体必须是 JSON 对象' } };
  }

  const fields: FieldErrors = {};
  const title = validateTitle(input.title, fields);
  const { items, valid: itemsValid } = validateItems(input.items, fields);

  // 条目合计（只有条目全部合法时才有意义）
  let subtotalCents: number | null = null;
  if (itemsValid) {
    let sum = 0;
    for (const item of items) sum += item.quantity * item.unitPriceCents;
    if (sum > LIMITS.subtotalMaxCents) {
      fields.items = '条目合计不能超过 ¥9,999,999.99';
    } else {
      subtotalCents = sum;
    }
  }

  // 优惠
  let discountCents: number | null = null;
  const rawDiscount = input.discountCents;
  if (!isSafeInteger(rawDiscount) || rawDiscount < LIMITS.discountMinCents) {
    fields.discountCents = '优惠必须是不小于 0 的整数（分）';
  } else if (rawDiscount > LIMITS.subtotalMaxCents) {
    fields.discountCents = '优惠必须小于条目合计';
  } else if (subtotalCents !== null && rawDiscount >= subtotalCents) {
    fields.discountCents = '优惠必须小于条目合计';
  } else {
    discountCents = rawDiscount;
  }

  // 预估工时
  const estimatedHours = validateEstimatedHours(input.estimatedHours, fields);

  // 直接成本
  let directCostCents: number | null = null;
  const rawDirectCost = input.directCostCents;
  if (
    !isSafeInteger(rawDirectCost) ||
    rawDirectCost < LIMITS.directCostMinCents ||
    rawDirectCost > LIMITS.directCostMaxCents
  ) {
    fields.directCostCents = '必须是 0–999,999,999 的整数';
  } else {
    directCostCents = rawDirectCost;
  }

  // 税率
  let taxRateBps: number | null = null;
  const rawTaxRate = input.taxRateBps;
  if (
    !isSafeInteger(rawTaxRate) ||
    rawTaxRate < LIMITS.taxRateMinBps ||
    rawTaxRate > LIMITS.taxRateMaxBps
  ) {
    fields.taxRateBps = '必须是 0–10000 的整数（bps）';
  } else {
    taxRateBps = rawTaxRate;
  }

  // 平台抽成
  let platformFeeRateBps: number | null = null;
  const rawPlatformFeeRate = input.platformFeeRateBps;
  if (
    !isSafeInteger(rawPlatformFeeRate) ||
    rawPlatformFeeRate < LIMITS.platformFeeRateMinBps ||
    rawPlatformFeeRate > LIMITS.platformFeeRateMaxBps
  ) {
    fields.platformFeeRateBps = '必须是 0–10000 的整数（bps）';
  } else {
    platformFeeRateBps = rawPlatformFeeRate;
  }

  // 合计必须 < 100%：错误同时挂到两个相关字段上（契约允许任一方承载）。
  if (
    taxRateBps !== null &&
    platformFeeRateBps !== null &&
    taxRateBps + platformFeeRateBps >= LIMITS.rateSumMaxExclusiveBps
  ) {
    const message = '税率与平台抽成合计必须小于 100%';
    fields.taxRateBps = message;
    fields.platformFeeRateBps = message;
  }

  // 目标时薪
  let targetHourlyCents: number | null = null;
  const rawTargetHourly = input.targetHourlyCents;
  if (
    !isSafeInteger(rawTargetHourly) ||
    rawTargetHourly < LIMITS.targetHourlyMinCents ||
    rawTargetHourly > LIMITS.targetHourlyMaxCents
  ) {
    fields.targetHourlyCents = '必须是 100–1,000,000 的整数（分/小时）';
  } else {
    targetHourlyCents = rawTargetHourly;
  }

  if (
    Object.keys(fields).length > 0 ||
    title.length === 0 ||
    !itemsValid ||
    subtotalCents === null ||
    discountCents === null ||
    estimatedHours === null ||
    directCostCents === null ||
    taxRateBps === null ||
    platformFeeRateBps === null ||
    targetHourlyCents === null
  ) {
    return { ok: false, fields };
  }

  return {
    ok: true,
    value: {
      title,
      items,
      discountCents,
      estimatedHours,
      directCostCents,
      taxRateBps,
      platformFeeRateBps,
      targetHourlyCents,
    },
  };
}

/** 候补邮箱的最小校验（contracts/api.md §4.11）：trim + 小写；≤254 字符；极简邮箱正则。 */
export const WAITLIST_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateWaitlistInput(input: unknown): WaitlistValidationResult {
  if (!isRecord(input)) {
    return { ok: false, fields: { _body: '请求体必须是 JSON 对象' } };
  }
  const rawEmail = input.email;
  if (typeof rawEmail !== 'string') {
    return { ok: false, fields: { email: '请输入正确的邮箱地址' } };
  }
  const email = rawEmail.trim().toLowerCase();
  if (email.length === 0) {
    return { ok: false, fields: { email: '请输入正确的邮箱地址' } };
  }
  if (email.length > LIMITS.waitlistEmailMaxLength) {
    return { ok: false, fields: { email: '邮箱地址不能超过 254 个字符' } };
  }
  if (!WAITLIST_EMAIL_PATTERN.test(email)) {
    return { ok: false, fields: { email: '请输入正确的邮箱地址' } };
  }
  return { ok: true, value: { email } };
}
