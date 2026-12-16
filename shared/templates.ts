/**
 * 3 个内置报价模板（contracts/api.md §4.10）—— 代码内常量，不写 SQLite。
 * 顺序固定：官网改版 → 小程序 MVP → 品牌视觉。
 * `website-redesign.input` 即 A4 验收夹具；seed 1–3 直接复用这里的同一份数据。
 */

import type { QuoteInput, Template } from './types.js';

export const TEMPLATE_IDS = ['website-redesign', 'mini-program-mvp', 'brand-identity'] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const TEMPLATES: readonly Template[] = [
  {
    id: 'website-redesign',
    name: '官网改版',
    description: '企业官网、品牌站改版：设计、开发、内容录入与上线培训一价打包。',
    input: {
      title: '官网改版报价',
      items: [
        { name: '品牌官网设计与开发', quantity: 1, unitPriceCents: 800_000 },
        { name: '内容录入与上线培训', quantity: 2, unitPriceCents: 150_000 },
      ],
      discountCents: 50_000,
      estimatedHours: 50,
      directCostCents: 80_000,
      taxRateBps: 600,
      platformFeeRateBps: 500,
      targetHourlyCents: 20_000,
    },
  },
  {
    id: 'mini-program-mvp',
    name: '小程序 MVP',
    description: '小程序、轻量应用首版：从需求梳理到上线的主流程开发。',
    input: {
      title: '小程序 MVP 报价',
      items: [{ name: '小程序 MVP 开发', quantity: 1, unitPriceCents: 6_000_000 }],
      discountCents: 0,
      estimatedHours: 200,
      directCostCents: 200_000,
      taxRateBps: 600,
      platformFeeRateBps: 500,
      targetHourlyCents: 20_000,
    },
  },
  {
    id: 'brand-identity',
    name: '品牌视觉',
    description: 'Logo、VI 与基础应用：品牌视觉识别项目的一站式报价。',
    input: {
      title: '品牌视觉报价',
      items: [{ name: '品牌视觉设计', quantity: 1, unitPriceCents: 500_000 }],
      discountCents: 0,
      estimatedHours: 40,
      directCostCents: 50_000,
      taxRateBps: 600,
      platformFeeRateBps: 500,
      targetHourlyCents: 20_000,
    },
  },
];

/** 返回模板的深拷贝（带独立 items 数组与对象），避免调用方误改常量。 */
export function cloneQuoteInput(input: QuoteInput): QuoteInput {
  return {
    ...input,
    items: input.items.map((item) => ({ ...item })),
  };
}

export function getTemplateById(id: string): Template | undefined {
  return TEMPLATES.find((template) => template.id === id);
}

/** 按契约固定顺序返回深拷贝，可直接作为 `GET /api/templates` 的响应体。 */
export function listTemplates(): Template[] {
  return TEMPLATES.map((template) => ({ ...template, input: cloneQuoteInput(template.input) }));
}
