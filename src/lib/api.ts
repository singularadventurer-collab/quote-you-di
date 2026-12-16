/**
 * 浏览器端 API 客户端（contracts/api.md）。
 * - 同源 `/api`；10 秒超时（AbortController）；错误统一成 ApiRequestError。
 * - 不猜测字段：请求/响应类型直接来自 shared/types.ts。
 */

import type {
  ApiErrorBody,
  FieldErrors,
  PublicShare,
  Quote,
  QuoteInput,
  QuoteStats,
  ShareInfo,
  Template,
  WaitlistResponse,
} from '../../shared/types.js';

export const REQUEST_TIMEOUT_MS = 10_000;

export type ApiErrorKind = 'http' | 'network' | 'timeout';

export class ApiRequestError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly code: string;
  readonly fields?: FieldErrors;

  constructor(kind: ApiErrorKind, status: number, code: string, message: string, fields?: FieldErrors) {
    super(message);
    this.name = 'ApiRequestError';
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const init: RequestInit = {
      method: options.method ?? 'GET',
      headers,
      signal: controller.signal,
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }

    const response = await fetch(path, init);
    if (response.status === 204) return undefined as T;

    const text = await response.text();
    let payload: unknown = null;
    if (text.length > 0) {
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const errorBody = (payload as ApiErrorBody | null)?.error;
      throw new ApiRequestError(
        'http',
        response.status,
        errorBody?.code ?? 'HTTP_ERROR',
        errorBody?.message ?? '请求失败',
        errorBody?.fields,
      );
    }

    if (payload === null) {
      throw new ApiRequestError('http', response.status, 'BAD_RESPONSE', '响应格式异常');
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    if (controller.signal.aborted) {
      throw new ApiRequestError('timeout', 0, 'TIMEOUT', '请求超时');
    }
    throw new ApiRequestError('network', 0, 'NETWORK_ERROR', '网络异常');
  } finally {
    clearTimeout(timeoutId);
  }
}

export type QuotesPayload = {
  quotes: Quote[];
  stats: QuoteStats;
};

export type TemplatesPayload = {
  templates: Template[];
};

export const api = {
  getQuotes: () => request<QuotesPayload>('/api/quotes'),

  createQuote: (input: QuoteInput) =>
    request<Quote>('/api/quotes', { method: 'POST', body: input }),

  getQuote: (id: string | number) =>
    request<Quote>(`/api/quotes/${encodeURIComponent(String(id))}`),

  updateQuote: (id: string | number, input: QuoteInput) =>
    request<Quote>(`/api/quotes/${encodeURIComponent(String(id))}`, { method: 'PUT', body: input }),

  deleteQuote: (id: string | number) =>
    request<void>(`/api/quotes/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),

  createShare: (id: string | number) =>
    request<ShareInfo>(`/api/quotes/${encodeURIComponent(String(id))}/share`, { method: 'POST' }),

  getShare: (slug: string) => request<PublicShare>(`/api/share/${encodeURIComponent(slug)}`),

  acceptShare: (slug: string) =>
    request<PublicShare>(`/api/share/${encodeURIComponent(slug)}/accept`, { method: 'POST' }),

  getTemplates: () => request<TemplatesPayload>('/api/templates'),

  joinWaitlist: (email: string) =>
    request<WaitlistResponse>('/api/pricing/waitlist', { method: 'POST', body: { email } }),
};

/** 人类可读的错误类别（不把 500 / ECONNREFUSED 原样展示给用户）。 */
export function describeRequestFailure(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.kind === 'timeout') return '请求超时，请检查网络后重试';
    if (error.kind === 'network') return '网络异常，请检查网络后重试';
    return '服务暂时不可用，请稍后重试';
  }
  return '服务暂时不可用，请稍后重试';
}

/** 把服务端 `fields` 的 JSON path 映射成界面错误键（与前端本地校验键一致）。 */
export function normalizeServerFieldKey(key: string): string {
  const itemMatch = /^items\[(\d+)\]\.(name|quantity|unitPriceCents)$/.exec(key);
  if (itemMatch) return `items[${itemMatch[1]}].${itemMatch[2]}`;
  if (key === 'items') return 'items';
  if (key === 'title') return 'title';
  if (key === 'discountCents') return 'discountCents';
  if (key === 'estimatedHours') return 'estimatedHours';
  if (key === 'directCostCents') return 'directCostCents';
  if (key === 'taxRateBps') return 'taxRateBps';
  if (key === 'platformFeeRateBps') return 'platformFeeRateBps';
  if (key === 'targetHourlyCents') return 'targetHourlyCents';
  return key;
}

/** 422 的字段错误 → 界面文案（条目路径补上「第 N 条：」前缀）。 */
export function formatServerFieldError(key: string, message: string): string {
  const normalized = normalizeServerFieldKey(key);
  const itemMatch = /^items\[(\d+)\]\.(name|quantity|unitPriceCents)$/.exec(normalized);
  if (itemMatch) {
    const index = Number(itemMatch[1]);
    return message.startsWith('第 ') ? message : `第 ${index + 1} 条：${message}`;
  }
  return message;
}

/**
 * 把 422 的 fields 映射为本地错误键；无法映射的键（如 `_body`）放进 `unmapped`。
 */
export function mapServerFields(fields: FieldErrors): {
  mapped: FieldErrors;
  unmapped: string[];
} {
  const mapped: FieldErrors = {};
  const unmapped: string[] = [];
  for (const [rawKey, rawMessage] of Object.entries(fields)) {
    const key = normalizeServerFieldKey(rawKey);
    const known =
      key === 'title' ||
      key === 'items' ||
      key === 'discountCents' ||
      key === 'estimatedHours' ||
      key === 'directCostCents' ||
      key === 'taxRateBps' ||
      key === 'platformFeeRateBps' ||
      key === 'targetHourlyCents' ||
      /^items\[\d+\]\.(name|quantity|unitPriceCents)$/.test(key);
    if (!known) {
      unmapped.push(rawMessage);
      continue;
    }
    mapped[key] = formatServerFieldError(rawKey, rawMessage);
  }
  return { mapped, unmapped };
}
