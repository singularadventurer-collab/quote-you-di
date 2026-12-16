/**
 * 表单草稿 ↔ QuoteInput 的换算与校验。
 * - 金额输入：元（最多 2 位小数）→ 整数分；比例输入：百分数（最多 2 位小数）→ 整数 bps。
 * - 权威校验复用 shared/quote.ts 的 validateQuoteInput；这里只负责把「字符串草稿」转成
 *   数字候选，并按 ux.md §8.2 生成用户可读的中文字段错误。
 * - 计算永远复用 computeQuoteMetrics，前端不另写一套公式。
 */

import { LIMITS, fmtCny, validateQuoteInput } from '../../shared/quote.js';
import type { FieldErrors, QuoteInput } from '../../shared/types.js';

export type ItemDraft = {
  /** 稳定的 React key / DOM id 片段，不提交给服务端。 */
  key: string;
  name: string;
  quantity: string;
  unitPriceCents: string;
};

export type QuoteDraft = {
  title: string;
  items: ItemDraft[];
  discountCents: string;
  estimatedHours: string;
  directCostCents: string;
  taxRateBps: string;
  platformFeeRateBps: string;
  targetHourlyCents: string;
};

export type DraftValidation = {
  /** 全部可见/可映射的错误，按视觉顺序插入；key 为 JSON path。 */
  errors: FieldErrors;
  /** 全量合法（标题也合法）时可提交的 QuoteInput。 */
  value: QuoteInput | null;
  /** 计算相关字段合法（标题错误不影响计算）时，可用于实时体检的 QuoteInput。 */
  computeValue: QuoteInput | null;
  /** 视觉顺序上的第一个错误键。 */
  firstErrorKey: string | null;
};

let itemSeq = 0;

export function nextItemKey(): string {
  itemSeq += 1;
  return `it${itemSeq}`;
}

export const DEFAULT_TITLE = '未命名报价';

export function createEmptyItem(): ItemDraft {
  return { key: nextItemKey(), name: '', quantity: '1', unitPriceCents: '' };
}

/** 新建页默认值（ux §5.2）：标题「未命名报价」、1 条空条目、优惠 0、工时 40、成本 0、税 6%、平台 5%、目标时薪 200。 */
export function createDefaultDraft(): QuoteDraft {
  return {
    title: DEFAULT_TITLE,
    items: [createEmptyItem()],
    discountCents: '0',
    estimatedHours: '40',
    directCostCents: '0',
    taxRateBps: '6',
    platformFeeRateBps: '5',
    targetHourlyCents: '200',
  };
}

/** 分 → 金额输入文本（固定两位小数，失焦/载入/保存后展示）。 */
export function centsToInput(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** bps → 百分数输入文本（最多两位小数，去掉无意义的尾随 0）：600 → 6；650 → 6.5；605 → 6.05。 */
export function bpsToInput(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  if (frac === 0) return String(whole);
  if (frac % 10 === 0) return `${whole}.${frac / 10}`;
  return `${whole}.${String(frac).padStart(2, '0')}`;
}

/** 工时输入文本：50 → 50；0.5 → 0.5；0.01 → 0.01。 */
export function hoursToInput(hours: number): string {
  return bpsToInput(Math.round(hours * 100));
}

/** 模板 / 服务端 Quote → 草稿（金额规范为两位小数）。 */
export function draftFromInput(input: QuoteInput): QuoteDraft {
  return {
    title: input.title,
    items: input.items.map((item) => ({
      key: nextItemKey(),
      name: item.name,
      quantity: String(item.quantity),
      unitPriceCents: centsToInput(item.unitPriceCents),
    })),
    discountCents: centsToInput(input.discountCents),
    estimatedHours: hoursToInput(input.estimatedHours),
    directCostCents: centsToInput(input.directCostCents),
    taxRateBps: bpsToInput(input.taxRateBps),
    platformFeeRateBps: bpsToInput(input.platformFeeRateBps),
    targetHourlyCents: centsToInput(input.targetHourlyCents),
  };
}

// ---------------------------------------------------------------------------
// 字符串 → 缩放整数
// ---------------------------------------------------------------------------

export type ScaledParse =
  | { ok: true; value: number }
  | { ok: false; reason: 'empty' | 'invalid' | 'negative' | 'tooManyDecimals' };

export type NumberKind = 'plain' | 'money' | 'percent';

/**
 * 解析用户输入为按 10^maxDecimals 缩放的整数：
 * - money：元 → 分（清洗 ¥ / ￥ / 空格 / 千分位逗号）；
 * - percent：百分数 → bps（清洗 % / 空格 / 逗号）；
 * - plain：原样（工时、数量）。
 */
export function parseScaled(raw: string, maxDecimals: number, kind: NumberKind = 'plain'): ScaledParse {
  let text = raw.trim();
  if (kind === 'money') text = text.replace(/[¥￥\s,，]/g, '');
  else if (kind === 'percent') text = text.replace(/[%％\s,，]/g, '');
  else text = text.replace(/[\s,，]/g, '');

  if (text === '') return { ok: false, reason: 'empty' };

  let negative = false;
  if (text.startsWith('-') || text.startsWith('−')) {
    negative = true;
    text = text.slice(1);
  } else if (text.startsWith('+')) {
    text = text.slice(1);
  }

  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return { ok: false, reason: 'invalid' };

  const dot = text.indexOf('.');
  let whole = dot === -1 ? text : text.slice(0, dot);
  let frac = dot === -1 ? '' : text.slice(dot + 1);
  if (whole === '') whole = '0';
  if (frac.length > maxDecimals) return { ok: false, reason: 'tooManyDecimals' };
  frac = frac.padEnd(maxDecimals, '0');

  const digits = (whole + frac).replace(/^0+(?=\d)/, '');
  if (digits.length > 16) return { ok: false, reason: 'invalid' };
  const value = Number(digits);
  if (!Number.isSafeInteger(value)) return { ok: false, reason: 'invalid' };
  if (negative && value !== 0) return { ok: false, reason: 'negative' };
  return { ok: true, value };
}

type ParseFailReason = 'empty' | 'invalid' | 'negative' | 'tooManyDecimals';

/** 可选金额（优惠、直接成本）：空按 0。 */
function parseOptionalMoney(
  raw: string,
): { ok: true; value: number } | { ok: false; value: number; reason: ParseFailReason } {
  const parsed = parseScaled(raw, 2, 'money');
  if (parsed.ok) return { ok: true, value: parsed.value };
  if (parsed.reason === 'empty') return { ok: true, value: 0 };
  return { ok: false, value: Number.NaN, reason: parsed.reason };
}

/** 单条条目小计（只读展示）：数量与单价都有效时返回分，否则 null（展示 —）。 */
export function draftLineTotal(item: ItemDraft): number | null {
  const q = parseScaled(item.quantity, 0);
  const p = parseScaled(item.unitPriceCents, 2, 'money');
  if (!q.ok || q.value < LIMITS.quantityMin || q.value > LIMITS.quantityMax) return null;
  if (!p.ok || p.value < LIMITS.unitPriceMinCents || p.value > LIMITS.unitPriceMaxCents) return null;
  return q.value * p.value;
}

/** 条目合计（只读展示）：条目全部有效且不超上限时返回分，否则 null（展示 —）。 */
export function draftSubtotalCents(draft: QuoteDraft): number | null {
  if (draft.items.length < LIMITS.itemsMin || draft.items.length > LIMITS.itemsMax) return null;
  let sum = 0;
  for (const item of draft.items) {
    if (item.name.trim().length === 0) return null;
    const line = draftLineTotal(item);
    if (line === null) return null;
    sum += line;
  }
  return sum > LIMITS.subtotalMaxCents ? null : sum;
}

/** bps 的百分数文本（用于合计提示等，不带 % 号）。 */
export function bpsAsPercentText(bps: number): string {
  return bpsToInput(bps);
}

/** 按 ux §8.2 生成用户可读的字段错误。 */
function buildFriendlyErrors(draft: QuoteDraft, subtotalCents: number | null, itemsAllValid: boolean): FieldErrors {
  const errors: FieldErrors = {};

  // 1. 报价名称
  const title = draft.title.trim();
  if (title.length === 0) errors.title = '请填写报价名称。';
  else if (title.length > LIMITS.titleMaxLength) {
    errors.title = `报价名称最多 ${LIMITS.titleMaxLength} 个字。`;
  }

  // 2. 条目
  const count = draft.items.length;
  if (count === 0) errors.items = '至少添加 1 条报价条目。';
  else if (count > LIMITS.itemsMax) errors.items = `最多添加 ${LIMITS.itemsMax} 条条目。`;

  draft.items.forEach((item, index) => {
    const prefix = `第 ${index + 1} 条：`;
    const path = `items[${index}]`;

    const name = item.name.trim();
    if (name.length === 0) errors[`${path}.name`] = `${prefix}请填写条目名称。`;
    else if (name.length > LIMITS.itemNameMaxLength) {
      errors[`${path}.name`] = `${prefix}条目名称最多 ${LIMITS.itemNameMaxLength} 个字。`;
    }

    const q = parseScaled(item.quantity, 0);
    if (!q.ok || q.value < LIMITS.quantityMin || q.value > LIMITS.quantityMax) {
      errors[`${path}.quantity`] = `${prefix}数量需为 ${LIMITS.quantityMin}–${LIMITS.quantityMax} 的整数。`;
    }

    const p = parseScaled(item.unitPriceCents, 2, 'money');
    if (!p.ok) {
      let message: string;
      if (p.reason === 'empty') message = '请填写单价。';
      else if (p.reason === 'tooManyDecimals') message = '单价最多 2 位小数。';
      else if (p.reason === 'negative') message = '单价必须大于 0。';
      else message = '请输入有效的单价（最多 2 位小数）。';
      errors[`${path}.unitPriceCents`] = prefix + message;
    } else if (p.value < LIMITS.unitPriceMinCents) {
      errors[`${path}.unitPriceCents`] = `${prefix}单价必须大于 0。`;
    } else if (p.value > LIMITS.unitPriceMaxCents) {
      errors[`${path}.unitPriceCents`] = `${prefix}单价不能超过 ¥9,999,999.99。`;
    }
  });

  if (itemsAllValid && subtotalCents !== null && subtotalCents > LIMITS.subtotalMaxCents) {
    if (!('items' in errors)) errors.items = '条目合计不能超过 ¥9,999,999.99。';
  }

  // 3. 优惠
  const discount = parseOptionalMoney(draft.discountCents);
  if (!discount.ok) {
    if (discount.reason === 'negative') errors.discountCents = '优惠不能为负数。';
    else if (discount.reason === 'tooManyDecimals') errors.discountCents = '优惠最多 2 位小数。';
    else errors.discountCents = '请输入有效的优惠金额（最多 2 位小数）。';
  } else if (discount.value > LIMITS.subtotalMaxCents) {
    errors.discountCents = '优惠必须小于条目合计，客户端总价要大于 ¥0。';
  } else if (
    itemsAllValid &&
    subtotalCents !== null &&
    subtotalCents <= LIMITS.subtotalMaxCents &&
    discount.value >= subtotalCents
  ) {
    errors.discountCents = `优惠必须小于条目合计（${fmtCny(subtotalCents)}），客户端总价要大于 ¥0。`;
  }

  // 4. 预估工时
  const hours = parseScaled(draft.estimatedHours, 2, 'plain');
  if (!hours.ok) {
    if (hours.reason === 'empty') errors.estimatedHours = '请填写预估工时。';
    else if (hours.reason === 'tooManyDecimals') errors.estimatedHours = '预估工时最多保留 2 位小数。';
    else errors.estimatedHours = '预估工时需在 0.01–1,000 小时之间。';
  } else if (
    hours.value < Math.round(LIMITS.estimatedHoursMin * 100) ||
    hours.value > Math.round(LIMITS.estimatedHoursMax * 100)
  ) {
    errors.estimatedHours = '预估工时需在 0.01–1,000 小时之间。';
  }

  // 5. 直接成本
  const cost = parseOptionalMoney(draft.directCostCents);
  if (!cost.ok) {
    if (cost.reason === 'negative') errors.directCostCents = '直接成本不能为负数。';
    else if (cost.reason === 'tooManyDecimals') errors.directCostCents = '直接成本最多 2 位小数。';
    else errors.directCostCents = '请输入有效的直接成本（最多 2 位小数）。';
  } else if (cost.value > LIMITS.directCostMaxCents) {
    errors.directCostCents = '直接成本不能超过 ¥9,999,999.99。';
  }

  // 6/7. 税费比例、平台抽成比例
  const validateRate = (raw: string, key: 'taxRateBps' | 'platformFeeRateBps', label: string): number | null => {
    const parsed = parseScaled(raw, 2, 'percent');
    if (!parsed.ok) {
      if (parsed.reason === 'empty') errors[key] = `请填写${label}。`;
      else if (parsed.reason === 'tooManyDecimals') errors[key] = `${label}最多保留 2 位小数。`;
      else errors[key] = `${label}需在 0–100 之间。`;
      return null;
    }
    if (parsed.value > 10_000) {
      errors[key] = `${label}需在 0–100 之间。`;
      return null;
    }
    return parsed.value;
  };
  const taxBps = validateRate(draft.taxRateBps, 'taxRateBps', '税费比例');
  const platformBps = validateRate(draft.platformFeeRateBps, 'platformFeeRateBps', '平台抽成比例');
  if (taxBps !== null && platformBps !== null && taxBps + platformBps >= LIMITS.rateSumMaxExclusiveBps) {
    if (!('platformFeeRateBps' in errors)) {
      errors.platformFeeRateBps = `税费比例与平台抽成合计必须小于 100%（当前 ${bpsAsPercentText(taxBps + platformBps)}%）。`;
    }
  }

  // 8. 目标时薪
  const target = parseScaled(draft.targetHourlyCents, 2, 'money');
  if (!target.ok) {
    if (target.reason === 'empty') errors.targetHourlyCents = '请填写目标时薪。';
    else if (target.reason === 'tooManyDecimals') errors.targetHourlyCents = '目标时薪最多保留 2 位小数。';
    else errors.targetHourlyCents = '目标时薪需在 ¥1–¥10,000/时 之间。';
  } else if (target.value < LIMITS.targetHourlyMinCents || target.value > LIMITS.targetHourlyMaxCents) {
    errors.targetHourlyCents = '目标时薪需在 ¥1–¥10,000/时 之间。';
  }

  return errors;
}

function fallbackMessageFor(key: string, sharedMessage: string): string {
  if (key === '_body') return '请求内容有误，请检查后重试。';
  const itemMatch = /^items\[(\d+)\]\.(name|quantity|unitPriceCents)$/.exec(key);
  if (itemMatch) {
    return sharedMessage.startsWith('第 ') ? sharedMessage : `第 ${Number(itemMatch[1]) + 1} 条：${sharedMessage}`;
  }
  switch (key) {
    case 'items':
      return '条目合计不能超过 ¥9,999,999.99。';
    case 'discountCents':
      return '优惠必须小于条目合计，客户端总价要大于 ¥0。';
    case 'estimatedHours':
      return '预估工时需在 0.01–1,000 小时之间。';
    case 'directCostCents':
      return '直接成本需在 ¥0–¥9,999,999.99 之间。';
    case 'taxRateBps':
      return '税费比例需在 0–100 之间。';
    case 'platformFeeRateBps':
      return '平台抽成比例需在 0–100 之间。';
    case 'targetHourlyCents':
      return '目标时薪需在 ¥1–¥10,000/时 之间。';
    default:
      return sharedMessage || '请检查该字段。';
  }
}

/**
 * 校验草稿：
 * 1) 用 shared/quote.ts 的 validateQuoteInput 判定候选值是否合法（唯一权威）；
 * 2) 用 ux §8.2 的文案生成可读错误（同 key）；
 * 3) 标题错误不影响体检预览（computeValue 仍可计算）。
 */
export function validateDraft(draft: QuoteDraft): DraftValidation {
  const itemsAllValid =
    draft.items.length >= LIMITS.itemsMin &&
    draft.items.length <= LIMITS.itemsMax &&
    draft.items.every((item) => {
      if (item.name.trim().length === 0 || item.name.trim().length > LIMITS.itemNameMaxLength) return false;
      const q = parseScaled(item.quantity, 0);
      const p = parseScaled(item.unitPriceCents, 2, 'money');
      return (
        q.ok &&
        q.value >= LIMITS.quantityMin &&
        q.value <= LIMITS.quantityMax &&
        p.ok &&
        p.value >= LIMITS.unitPriceMinCents &&
        p.value <= LIMITS.unitPriceMaxCents
      );
    });
  const rawSubtotal =
    itemsAllValid && draft.items.length > 0
      ? draft.items.reduce((sum, item) => {
          const q = parseScaled(item.quantity, 0);
          const p = parseScaled(item.unitPriceCents, 2, 'money');
          return sum + (q.ok && p.ok ? q.value * p.value : 0);
        }, 0)
      : null;
  const errors = buildFriendlyErrors(draft, rawSubtotal, itemsAllValid);

  const discount = parseOptionalMoney(draft.discountCents);
  const hours = parseScaled(draft.estimatedHours, 2, 'plain');
  const cost = parseOptionalMoney(draft.directCostCents);
  const tax = parseScaled(draft.taxRateBps, 2, 'percent');
  const platform = parseScaled(draft.platformFeeRateBps, 2, 'percent');
  const target = parseScaled(draft.targetHourlyCents, 2, 'money');

  const candidate = {
    title: draft.title,
    items: draft.items.map((item) => {
      const q = parseScaled(item.quantity, 0);
      const p = parseScaled(item.unitPriceCents, 2, 'money');
      return {
        name: item.name,
        quantity: q.ok ? q.value : Number.NaN,
        unitPriceCents: p.ok ? p.value : Number.NaN,
      };
    }),
    discountCents: discount.ok ? discount.value : Number.NaN,
    estimatedHours: hours.ok ? hours.value / 100 : Number.NaN,
    directCostCents: cost.ok ? cost.value : Number.NaN,
    taxRateBps: tax.ok ? tax.value : Number.NaN,
    platformFeeRateBps: platform.ok ? platform.value : Number.NaN,
    targetHourlyCents: target.ok ? target.value : Number.NaN,
  };

  const shared = validateQuoteInput(candidate);
  let computeValue: QuoteInput | null = null;

  if (shared.ok) {
    computeValue = shared.value;
  } else {
    const sharedKeys = Object.keys(shared.fields);
    for (const key of sharedKeys) {
      if (key === 'title' || key in errors) continue;
      errors[key] = fallbackMessageFor(key, shared.fields[key] ?? '');
    }
    const onlyTitleInvalid = sharedKeys.length > 0 && sharedKeys.every((key) => key === 'title');
    if (onlyTitleInvalid) {
      const retry = validateQuoteInput({ ...candidate, title: candidate.title.trim() || DEFAULT_TITLE });
      if (retry.ok) computeValue = retry.value;
    }
  }

  const firstErrorKey = Object.keys(errors)[0] ?? null;
  const value = shared.ok && firstErrorKey === null ? shared.value : null;

  return { errors, value, computeValue, firstErrorKey };
}

// ---------------------------------------------------------------------------
// dirty 比较
// ---------------------------------------------------------------------------

function canonNum(raw: string, maxDecimals: number, kind: NumberKind, emptyAs?: number): string {
  const parsed = parseScaled(raw, maxDecimals, kind);
  if (!parsed.ok) {
    if (parsed.reason === 'empty' && emptyAs !== undefined) return `#${emptyAs}`;
    return `raw:${raw}`;
  }
  return `#${parsed.value}`;
}

/**
 * 语义指纹：金额/比例按换算后的整数比较（200 与 200.00 视为相同），
 * 非法输入按原始字符串比较。用于 dirty 判定与「初始空白态」判定。
 */
export function draftFingerprint(draft: QuoteDraft): string {
  const items = draft.items
    .map((item) =>
      [
        item.name.trim(),
        canonNum(item.quantity, 0, 'plain'),
        canonNum(item.unitPriceCents, 2, 'money'),
      ].join('\u0001'),
    )
    .join('\u0002');
  return [
    `title:${draft.title.trim()}`,
    `items:${items}`,
    `discount:${canonNum(draft.discountCents, 2, 'money', 0)}`,
    `hours:${canonNum(draft.estimatedHours, 2, 'plain')}`,
    `cost:${canonNum(draft.directCostCents, 2, 'money', 0)}`,
    `tax:${canonNum(draft.taxRateBps, 2, 'percent')}`,
    `platform:${canonNum(draft.platformFeeRateBps, 2, 'percent')}`,
    `target:${canonNum(draft.targetHourlyCents, 2, 'money')}`,
  ].join('|');
}

/** 失焦后的金额规范：`¥8,000` → `8000.00`；空的可选金额 → `0`；非法原样返回（让错误提示可见）。 */
export function normalizeAmountInput(raw: string, optional = false): string {
  if (raw.trim() === '') return optional ? '0' : '';
  const parsed = parseScaled(raw, 2, 'money');
  if (!parsed.ok) return raw.trim();
  return centsToInput(parsed.value);
}

/** 失焦后的比例规范：`6%` → `6`；非法原样返回。 */
export function normalizePercentInput(raw: string): string {
  if (raw.trim() === '') return raw;
  const parsed = parseScaled(raw, 2, 'percent');
  if (!parsed.ok) return raw.trim();
  return bpsToInput(parsed.value);
}

/** 失焦后的工时规范：`50.0` → `50`；非法原样返回（让错误提示可见）。 */
export function normalizeHoursInput(raw: string): string {
  if (raw.trim() === '') return '';
  const parsed = parseScaled(raw, 2, 'plain');
  if (!parsed.ok) return raw.trim();
  return bpsToInput(parsed.value);
}
