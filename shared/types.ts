/**
 * 「报价有底」API DTO 类型 —— 与 `contracts/api.md` §2 一一对应。
 *
 * 该文件被前端（Vite）与服务端（NodeNext）共同引用，必须是纯类型、无运行时依赖。
 * 金额一律为整数「分」（*Cents）；比例一律为整数 basis point（*Bps，1 bps = 0.01%）。
 */

export type QuoteStatus = 'draft' | 'shared' | 'accepted';
export type ShareStatus = 'active' | 'accepted';
/** 健康 / 偏紧 / 危险 / 亏损 */
export type HealthLevel = 'healthy' | 'tight' | 'danger' | 'loss';

export type QuoteItemInput = {
  name: string;
  /** 整数 1–999 */
  quantity: number;
  /** 整数 1–999,999,999（分） */
  unitPriceCents: number;
};

export type QuoteItem = QuoteItemInput & {
  /** quantity * unitPriceCents */
  lineTotalCents: number;
};

export type QuoteInput = {
  title: string;
  /** 1–50 条 */
  items: QuoteItemInput[];
  /** 0 ≤ discountCents < subtotalCents */
  discountCents: number;
  /** 0.01–1000.00，最多两位小数 */
  estimatedHours: number;
  /** 0–999,999,999 */
  directCostCents: number;
  /** 0–10000 bps */
  taxRateBps: number;
  /** 0–10000 bps，且 taxRateBps + platformFeeRateBps < 10000 */
  platformFeeRateBps: number;
  /** 100–1,000,000（分/小时） */
  targetHourlyCents: number;
};

export type AdviceCode =
  | 'healthy'
  | 'tight'
  | 'danger'
  | 'loss'
  | 'required_total'
  | 'fees'
  | 'discount'
  | 'direct_cost';

export type Advice = {
  code: AdviceCode;
  text: string;
};

export type QuoteMetrics = {
  subtotalCents: number;
  totalCents: number;
  taxCents: number;
  platformFeeCents: number;
  takeHomeCents: number;
  profitCents: number;
  trueHourlyCents: number;
  profitMarginBps: number;
  targetProfitCents: number;
  profitCushionCents: number;
  requiredTotalCents: number;
  gapToTargetCents: number;
  meetsTarget: boolean;
  /** 0–100 */
  healthScore: number;
  healthLevel: HealthLevel;
  advice: Advice[];
};

export type ShareInfo = {
  slug: string;
  /** "/q/<slug>" */
  urlPath: string;
  status: ShareStatus;
  viewCount: number;
  createdAt: string;
  acceptedAt: string | null;
};

export type Quote = QuoteInput & {
  id: number;
  /** 由 share 派生，见 api.md §2.1 */
  status: QuoteStatus;
  share: ShareInfo | null;
  metrics: QuoteMetrics;
  createdAt: string;
  updatedAt: string;
};

/** 公开分享页的响应：只允许这 6 个顶层字段（显式白名单，见 api.md §4.8）。 */
export type PublicShare = {
  status: ShareStatus;
  title: string;
  items: QuoteItem[];
  discountCents: number;
  totalCents: number;
  acceptedAt: string | null;
};

export type QuoteStats = {
  /** 所有 Quote.metrics.totalCents 之和 */
  totalQuoteCents: number;
  /** 各 Quote.metrics.trueHourlyCents 的算术平均，四舍五入到分 */
  averageTrueHourlyCents: number;
  /** healthLevel !== 'healthy' 的数量（tight + danger + loss） */
  riskyCount: number;
  /** status === 'accepted' 的数量 */
  acceptedCount: number;
};

export type Template = {
  id: string;
  name: string;
  description: string;
  input: QuoteInput;
};

/** 字段校验错误：key 为 JSON path（如 title / items[0].quantity），value 为中文说明。 */
export type FieldErrors = Record<string, string>;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; fields: FieldErrors };

export type QuoteValidationResult = ValidationResult<QuoteInput>;

export type WaitlistInput = {
  /** 已 trim + 小写 */
  email: string;
};

export type WaitlistValidationResult = ValidationResult<WaitlistInput>;

export type WaitlistResponse = {
  status: 'joined' | 'already_joined';
  email: string;
  message: string;
};

export type HealthResponse = {
  ok: true;
  db: 'ok';
  version: string;
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    fields?: FieldErrors;
  };
};
