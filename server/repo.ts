/**
 * SQLite 数据访问层：全部 SQL 都集中在这里，使用参数绑定，不拼字符串。
 * 派生值（metrics / status）不落库：读取时用 `shared/quote.ts` 即时计算。
 */

import type { DatabaseSync } from 'node:sqlite';
import { computeQuoteMetrics } from '../shared/quote.js';
import type {
  PublicShare,
  Quote,
  QuoteInput,
  QuoteItemInput,
  QuoteStatus,
  ShareInfo,
  ShareStatus,
} from '../shared/types.js';
import { ApiError, quoteAccepted, quoteNotFound } from './errors.js';
import { generateUniqueSlug } from './slug.js';

type QuoteRow = {
  id: number;
  title: string;
  discount_cents: number;
  estimated_hours_centi: number;
  direct_cost_cents: number;
  tax_rate_bps: number;
  platform_fee_rate_bps: number;
  target_hourly_cents: number;
  created_at: string;
  updated_at: string;
};

type ShareRow = {
  id: number;
  quote_id: number;
  slug: string;
  view_count: number;
  created_at: string;
  accepted_at: string | null;
};

type ItemRow = {
  quote_id: number;
  position: number;
  name: string;
  quantity: number;
  unit_price_cents: number;
};

const QUOTE_COLUMNS =
  'id, title, discount_cents, estimated_hours_centi, direct_cost_cents, tax_rate_bps, platform_fee_rate_bps, target_hourly_cents, created_at, updated_at';

const SHARE_COLUMNS = 'id, quote_id, slug, view_count, created_at, accepted_at';

function withTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // 事务可能已被 SQLite 自动回滚；保留原始错误。
    }
    throw err;
  }
}

/** 单调递增的更新时间：即使同一毫秒内连续写，updatedAt 也严格变大。 */
function nextTimestamp(previousIso: string): string {
  const nowMs = Date.now();
  const previousMs = Date.parse(previousIso);
  const nextMs = Number.isFinite(previousMs) && nowMs <= previousMs ? previousMs + 1 : nowMs;
  return new Date(nextMs).toISOString();
}

// ---------------------------------------------------------------------------
// Row → DTO
// ---------------------------------------------------------------------------

function toNumber(value: number | bigint): number {
  return typeof value === 'bigint' ? Number(value) : Number(value);
}

function rowToInput(row: QuoteRow, itemRows: readonly ItemRow[]): QuoteInput {
  return {
    title: row.title,
    items: itemRows.map((item) => ({
      name: item.name,
      quantity: toNumber(item.quantity),
      unitPriceCents: toNumber(item.unit_price_cents),
    })),
    discountCents: toNumber(row.discount_cents),
    estimatedHours: toNumber(row.estimated_hours_centi) / 100,
    directCostCents: toNumber(row.direct_cost_cents),
    taxRateBps: toNumber(row.tax_rate_bps),
    platformFeeRateBps: toNumber(row.platform_fee_rate_bps),
    targetHourlyCents: toNumber(row.target_hourly_cents),
  };
}

function toShareInfo(row: ShareRow): ShareInfo {
  const status: ShareStatus = row.accepted_at === null ? 'active' : 'accepted';
  return {
    slug: row.slug,
    urlPath: `/q/${row.slug}`,
    status,
    viewCount: toNumber(row.view_count),
    createdAt: row.created_at,
    acceptedAt: row.accepted_at ?? null,
  };
}

function deriveQuoteStatus(shareRow: ShareRow | null): QuoteStatus {
  if (shareRow === null) return 'draft';
  return shareRow.accepted_at === null ? 'shared' : 'accepted';
}

function rowToQuote(row: QuoteRow, itemRows: readonly ItemRow[], shareRow: ShareRow | null): Quote {
  const input = rowToInput(row, itemRows);
  const metrics = computeQuoteMetrics(input);
  const share = shareRow === null ? null : toShareInfo(shareRow);
  return {
    ...input,
    id: toNumber(row.id),
    status: deriveQuoteStatus(shareRow),
    share,
    metrics,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** `toPublicShare` 的输入：只包含允许公开的字段，从源头上避免 `...quote` 泄漏内部数据。 */
export type PublicShareSource = {
  status: ShareStatus;
  title: string;
  items: readonly QuoteItemInput[];
  discountCents: number;
  totalCents: number;
  acceptedAt: string | null;
};

/**
 * 公开分享投影（contracts/api.md §4.8 白名单）：
 * 顶层恰好 status / title / items / discountCents / totalCents / acceptedAt；
 * 每个 item 恰好 name / quantity / unitPriceCents / lineTotalCents。
 */
export function toPublicShare(source: PublicShareSource): PublicShare {
  return {
    status: source.status,
    title: source.title,
    items: source.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.quantity * item.unitPriceCents,
    })),
    discountCents: source.discountCents,
    totalCents: source.totalCents,
    acceptedAt: source.acceptedAt,
  };
}

function buildPublicShare(input: QuoteInput, shareRow: ShareRow): PublicShare {
  const metrics = computeQuoteMetrics(input);
  return toPublicShare({
    status: shareRow.accepted_at === null ? 'active' : 'accepted',
    title: input.title,
    items: input.items,
    discountCents: input.discountCents,
    totalCents: metrics.totalCents,
    acceptedAt: shareRow.accepted_at,
  });
}

// ---------------------------------------------------------------------------
// Row 读取
// ---------------------------------------------------------------------------

function getQuoteRow(db: DatabaseSync, id: number): QuoteRow | undefined {
  return db.prepare(`SELECT ${QUOTE_COLUMNS} FROM quotes WHERE id = ?`).get(id) as unknown as
    | QuoteRow
    | undefined;
}

function getShareRowByQuoteId(db: DatabaseSync, quoteId: number): ShareRow | undefined {
  return db.prepare(`SELECT ${SHARE_COLUMNS} FROM shares WHERE quote_id = ?`).get(quoteId) as unknown as
    | ShareRow
    | undefined;
}

function getShareRowBySlug(db: DatabaseSync, slug: string): ShareRow | undefined {
  return db.prepare(`SELECT ${SHARE_COLUMNS} FROM shares WHERE slug = ?`).get(slug) as unknown as
    | ShareRow
    | undefined;
}

function getItemRows(db: DatabaseSync, quoteId: number): ItemRow[] {
  return db
    .prepare(
      'SELECT quote_id, position, name, quantity, unit_price_cents FROM quote_items WHERE quote_id = ? ORDER BY position ASC',
    )
    .all(quoteId) as unknown as ItemRow[];
}

// ---------------------------------------------------------------------------
// 低层写入（供事务内的上层函数与 seed 复用；自身不开事务）
// ---------------------------------------------------------------------------

/** 插入 quotes + quote_items（调用方负责事务）。返回新 quote id。 */
export function insertQuoteRows(
  db: DatabaseSync,
  input: QuoteInput,
  createdAt: string,
  updatedAt: string,
): number {
  const result = db
    .prepare(
      `INSERT INTO quotes
        (title, discount_cents, estimated_hours_centi, direct_cost_cents, tax_rate_bps, platform_fee_rate_bps, target_hourly_cents, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.title,
      input.discountCents,
      Math.round(input.estimatedHours * 100),
      input.directCostCents,
      input.taxRateBps,
      input.platformFeeRateBps,
      input.targetHourlyCents,
      createdAt,
      updatedAt,
    );
  const quoteId = Number(result.lastInsertRowid);
  const insertItem = db.prepare(
    'INSERT INTO quote_items (quote_id, position, name, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)',
  );
  input.items.forEach((item, position) => {
    insertItem.run(quoteId, position, item.name, item.quantity, item.unitPriceCents);
  });
  return quoteId;
}

/** 插入 shares 行（调用方负责事务）。 */
export function insertShareRow(
  db: DatabaseSync,
  quoteId: number,
  slug: string,
  createdAt: string,
  acceptedAt: string | null,
  viewCount: number,
): void {
  db.prepare(
    'INSERT INTO shares (quote_id, slug, view_count, created_at, accepted_at) VALUES (?, ?, ?, ?, ?)',
  ).run(quoteId, slug, viewCount, createdAt, acceptedAt);
}

// ---------------------------------------------------------------------------
// 查询
// ---------------------------------------------------------------------------

/** 健康检查用 DB ping；失败时抛错，由 health 路由转成 503 DB_UNAVAILABLE。 */
export function pingDb(db: DatabaseSync): void {
  db.prepare('SELECT 1 AS ok').get();
}

/** 全部报价，按 id DESC（新建在前）；每条带 items / share / metrics。 */
export function listQuotes(db: DatabaseSync): Quote[] {
  const quoteRows = db
    .prepare(`SELECT ${QUOTE_COLUMNS} FROM quotes ORDER BY id DESC`)
    .all() as unknown as QuoteRow[];
  const itemRows = db
    .prepare(
      'SELECT quote_id, position, name, quantity, unit_price_cents FROM quote_items ORDER BY quote_id ASC, position ASC',
    )
    .all() as unknown as ItemRow[];
  const shareRows = db.prepare(`SELECT ${SHARE_COLUMNS} FROM shares`).all() as unknown as ShareRow[];

  const itemsByQuote = new Map<number, ItemRow[]>();
  for (const item of itemRows) {
    const list = itemsByQuote.get(item.quote_id);
    if (list) list.push(item);
    else itemsByQuote.set(item.quote_id, [item]);
  }
  const shareByQuote = new Map<number, ShareRow>();
  for (const share of shareRows) shareByQuote.set(share.quote_id, share);

  return quoteRows.map((row) =>
    rowToQuote(row, itemsByQuote.get(row.id) ?? [], shareByQuote.get(row.id) ?? null),
  );
}

export function getQuote(db: DatabaseSync, id: number): Quote | null {
  const row = getQuoteRow(db, id);
  if (!row) return null;
  return rowToQuote(row, getItemRows(db, id), getShareRowByQuoteId(db, id) ?? null);
}

/** 轻量查状态：不存在返回 null；否则 draft / shared / accepted。 */
export function getQuoteStatus(db: DatabaseSync, id: number): QuoteStatus | null {
  const row = db.prepare('SELECT id FROM quotes WHERE id = ?').get(id);
  if (!row) return null;
  return deriveQuoteStatus(getShareRowByQuoteId(db, id) ?? null);
}

// ---------------------------------------------------------------------------
// 写入（公开操作，事务边界在这里）
// ---------------------------------------------------------------------------

/** 新建报价：quotes + quote_items；无 share → draft。返回完整 Quote。 */
export function createQuote(db: DatabaseSync, input: QuoteInput): Quote {
  const now = new Date().toISOString();
  const id = withTransaction(db, () => insertQuoteRows(db, input, now, now));
  const quote = getQuote(db, id);
  if (!quote) throw new Error('创建报价后读取失败');
  return quote;
}

/**
 * 整份替换报价（PUT）：accepted → 409 QUOTE_ACCEPTED；不存在 → 404 QUOTE_NOT_FOUND。
 * 保留原 share 行（slug / viewCount / acceptedAt / createdAt 不变），仅更新 quotes.updated_at。
 */
export function replaceQuote(db: DatabaseSync, id: number, input: QuoteInput): Quote {
  withTransaction(db, () => {
    const row = getQuoteRow(db, id);
    if (!row) throw quoteNotFound();
    const share = getShareRowByQuoteId(db, id);
    if (share && share.accepted_at !== null) throw quoteAccepted();

    const updatedAt = nextTimestamp(row.updated_at);
    db.prepare(
      `UPDATE quotes SET
         title = ?, discount_cents = ?, estimated_hours_centi = ?, direct_cost_cents = ?,
         tax_rate_bps = ?, platform_fee_rate_bps = ?, target_hourly_cents = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.title,
      input.discountCents,
      Math.round(input.estimatedHours * 100),
      input.directCostCents,
      input.taxRateBps,
      input.platformFeeRateBps,
      input.targetHourlyCents,
      updatedAt,
      id,
    );
    db.prepare('DELETE FROM quote_items WHERE quote_id = ?').run(id);
    const insertItem = db.prepare(
      'INSERT INTO quote_items (quote_id, position, name, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)',
    );
    input.items.forEach((item, position) => {
      insertItem.run(id, position, item.name, item.quantity, item.unitPriceCents);
    });
  });

  const quote = getQuote(db, id);
  if (!quote) throw new Error('更新报价后读取失败');
  return quote;
}

/** 删除报价（任意 status）；显式删除 items/share 并依赖外键 CASCADE 双保险。不存在返回 false。 */
export function deleteQuote(db: DatabaseSync, id: number): boolean {
  return withTransaction(db, () => {
    const row = db.prepare('SELECT id FROM quotes WHERE id = ?').get(id);
    if (!row) return false;
    db.prepare('DELETE FROM quote_items WHERE quote_id = ?').run(id);
    db.prepare('DELETE FROM shares WHERE quote_id = ?').run(id);
    db.prepare('DELETE FROM quotes WHERE id = ?').run(id);
    return true;
  });
}

/**
 * 发布分享：无 share → 生成随机 slug 并插入（201）；已有 share → 原样返回（200，幂等）。
 * 首次发布同时更新 quotes.updated_at。
 */
export function shareQuote(db: DatabaseSync, id: number): { share: ShareInfo; created: boolean } {
  return withTransaction(db, () => {
    const quote = getQuoteRow(db, id);
    if (!quote) throw quoteNotFound();

    const existing = getShareRowByQuoteId(db, id);
    if (existing) return { share: toShareInfo(existing), created: false };

    const now = new Date().toISOString();
    const slug = generateUniqueSlug(db);
    insertShareRow(db, id, slug, now, null, 0);
    db.prepare('UPDATE quotes SET updated_at = ? WHERE id = ?').run(nextTimestamp(quote.updated_at), id);

    const inserted = getShareRowByQuoteId(db, id);
    if (!inserted) throw new Error('创建分享后读取失败');
    return { share: toShareInfo(inserted), created: true };
  });
}

/**
 * 公开读取分享：成功时在事务里原子 `view_count = view_count + 1`（含已 accepted 的分享），
 * 返回 `toPublicShare()` 白名单投影；未知 slug 返回 null 且无副作用。
 */
export function readPublicShare(db: DatabaseSync, slug: string): PublicShare | null {
  return withTransaction(db, () => {
    const share = getShareRowBySlug(db, slug);
    if (!share) return null;
    const quoteRow = getQuoteRow(db, share.quote_id);
    if (!quoteRow) return null;
    const input = rowToInput(quoteRow, getItemRows(db, quoteRow.id));
    db.prepare('UPDATE shares SET view_count = view_count + 1 WHERE id = ?').run(share.id);
    return buildPublicShare(input, share);
  });
}

/**
 * 客户确认报价：首次把 accepted_at 设为 now 并更新 quote.updatedAt；重复调用幂等（200，acceptedAt 不变）。
 * 不改变 viewCount。未知 slug 返回 null。
 */
export function acceptShare(db: DatabaseSync, slug: string): PublicShare | null {
  return withTransaction(db, () => {
    let share = getShareRowBySlug(db, slug);
    if (!share) return null;

    if (share.accepted_at === null) {
      const now = new Date().toISOString();
      db.prepare('UPDATE shares SET accepted_at = ? WHERE id = ? AND accepted_at IS NULL').run(now, share.id);
      const quoteRow = getQuoteRow(db, share.quote_id);
      if (quoteRow) {
        db.prepare('UPDATE quotes SET updated_at = ? WHERE id = ?').run(
          nextTimestamp(quoteRow.updated_at),
          quoteRow.id,
        );
      }
      share = getShareRowBySlug(db, slug);
      if (!share) return null;
    }

    const quoteRow = getQuoteRow(db, share.quote_id);
    if (!quoteRow) return null;
    const input = rowToInput(quoteRow, getItemRows(db, quoteRow.id));
    return buildPublicShare(input, share);
  });
}

/**
 * 候补邮箱留资：email 已 trim + 小写；SQLite PRIMARY KEY + INSERT OR IGNORE 兜底判重。
 * 返回 true = 新建（201 joined），false = 已存在（200 already_joined）。
 */
export function addWaitlist(db: DatabaseSync, email: string): boolean {
  const result = db
    .prepare('INSERT OR IGNORE INTO waitlist (email, created_at) VALUES (?, ?)')
    .run(email, new Date().toISOString());
  return Number(result.changes) > 0;
}

/** 供 seed / 测试核对用的简易计数。 */
export function countRows(db: DatabaseSync, table: 'quotes' | 'quote_items' | 'shares' | 'waitlist'): number {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as unknown as
    | { count: number | bigint }
    | undefined;
  return row ? toNumber(row.count) : 0;
}

/** 供测试/诊断：读取 waitlist 全部邮箱。 */
export function listWaitlistEmails(db: DatabaseSync): string[] {
  const rows = db.prepare('SELECT email FROM waitlist ORDER BY email ASC').all() as unknown as Array<{
    email: string;
  }>;
  return rows.map((row) => row.email);
}

/** 内部 ApiError 再导出，避免调用方重复 import。 */
export { ApiError };
