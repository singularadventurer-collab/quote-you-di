/**
 * SQLite 打开、PRAGMA、幂等 DDL 与首次种子（`node:sqlite` 的同步 DatabaseSync）。
 *
 * 启动顺序：openDb →（PRAGMA / DDL）→ seedIfNeeded → createApp → listen。
 * 种子只写一次：app_meta.seed_version 标记 + 仅当 quotes 为空；不覆盖/不重复。
 */

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { cloneQuoteInput, TEMPLATES } from '../shared/templates.js';
import type { QuoteInput } from '../shared/types.js';
import { insertQuoteRows, insertShareRow } from './repo.js';
import { generateUniqueSlug } from './slug.js';

export const DEFAULT_DB_PATH = 'data/quote-you-di.sqlite';
export const DEFAULT_SEED_VERSION = '1';
/** 种子夹具使用的固定时间（ISO-8601 UTC 毫秒）。 */
export const SEED_TIMESTAMP = '2026-12-16T15:00:00.000Z';

/** 权威 schema（contracts/architecture.md §6.2）；全部 `IF NOT EXISTS`，可重复执行。 */
export const DDL = `
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  discount_cents INTEGER NOT NULL CHECK (discount_cents >= 0),
  estimated_hours_centi INTEGER NOT NULL
    CHECK (estimated_hours_centi BETWEEN 1 AND 100000),
  direct_cost_cents INTEGER NOT NULL CHECK (direct_cost_cents >= 0),
  tax_rate_bps INTEGER NOT NULL CHECK (tax_rate_bps BETWEEN 0 AND 10000),
  platform_fee_rate_bps INTEGER NOT NULL CHECK (platform_fee_rate_bps BETWEEN 0 AND 10000),
  target_hourly_cents INTEGER NOT NULL CHECK (target_hourly_cents > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (tax_rate_bps + platform_fee_rate_bps < 10000)
);

CREATE TABLE IF NOT EXISTS quote_items (
  quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 999),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
  PRIMARY KEY (quote_id, position)
);

CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL UNIQUE REFERENCES quotes(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  created_at TEXT NOT NULL,
  accepted_at TEXT
);

CREATE TABLE IF NOT EXISTS waitlist (
  email TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
`;

/** 幂等 PRAGMA + DDL。文件 DB 请直接使用 `openDb`（它会额外开启 WAL）。 */
export function migrate(db: DatabaseSync): void {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(DDL);
}

/**
 * 打开数据库并初始化 schema。
 * - `:memory:` 跳过建目录与 WAL；
 * - 文件 DB 自动创建父目录并设置 `journal_mode = WAL`；
 * - 始终开启 `foreign_keys = ON` 并执行幂等 DDL。
 */
export function openDb(dbPath: string = DEFAULT_DB_PATH): DatabaseSync {
  const target = dbPath.trim() === '' ? DEFAULT_DB_PATH : dbPath;
  const isMemory = target === ':memory:';
  if (!isMemory) {
    mkdirSync(dirname(resolve(target)), { recursive: true });
  }
  const db = new DatabaseSync(target);
  db.exec('PRAGMA foreign_keys = ON;');
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(DDL);
  return db;
}

export type SeedOptions = { enabled?: boolean };

export type SeedResult = {
  /** 本次调用是否真正写入了种子报价 */
  seeded: boolean;
  inserted: number;
  reason: 'disabled' | 'already_seeded' | 'existing_data' | 'seeded';
};

/** 种子第 4 条：活动落地页报价（loss 夹具）。 */
export const LANDING_PAGE_SEED_INPUT: QuoteInput = {
  title: '活动落地页报价',
  items: [{ name: '活动落地页设计与开发', quantity: 1, unitPriceCents: 120_000 }],
  discountCents: 10_000,
  estimatedHours: 10,
  directCostCents: 100_000,
  taxRateBps: 600,
  platformFeeRateBps: 500,
  targetHourlyCents: 20_000,
};

type SeedSpec = {
  input: QuoteInput;
  share: { viewCount: number; acceptedAt: string | null } | null;
};

/** 四条种子（contracts/architecture.md §8.2）：1–3 复用模板同一份数据，4 为 loss 夹具。 */
export function buildSeedSpecs(): SeedSpec[] {
  return [
    {
      input: cloneQuoteInput(TEMPLATES[0].input),
      share: { viewCount: 12, acceptedAt: null },
    },
    {
      input: cloneQuoteInput(TEMPLATES[1].input),
      share: { viewCount: 3, acceptedAt: SEED_TIMESTAMP },
    },
    {
      input: cloneQuoteInput(TEMPLATES[2].input),
      share: null,
    },
    {
      input: cloneQuoteInput(LANDING_PAGE_SEED_INPUT),
      share: null,
    },
  ];
}

/**
 * 首次种子：仅当 `SEED_DEMO !== '0'`、app_meta 无 seed_version、且 quotes 为空时插入 4 条。
 * 整个过程在一个 `BEGIN IMMEDIATE` 事务中；重复调用 / 重启不重复插、不覆盖用户编辑或删除。
 * `enabled` 显式传入优先于 `SEED_DEMO` 环境变量（测试用）。
 */
export function seedIfNeeded(db: DatabaseSync, options: SeedOptions = {}): SeedResult {
  const enabled = options.enabled ?? process.env.SEED_DEMO !== '0';
  if (!enabled) return { seeded: false, inserted: 0, reason: 'disabled' };

  const markerStatement = db.prepare("SELECT value FROM app_meta WHERE key = 'seed_version'");
  if (markerStatement.get() !== undefined) {
    return { seeded: false, inserted: 0, reason: 'already_seeded' };
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    // 事务内重读，避免并发首次启动重复插
    if (markerStatement.get() !== undefined) {
      db.exec('COMMIT');
      return { seeded: false, inserted: 0, reason: 'already_seeded' };
    }

    const countRow = db.prepare('SELECT COUNT(*) AS count FROM quotes').get() as unknown as
      | { count: number | bigint }
      | undefined;
    const existingCount = countRow ? Number(countRow.count) : 0;

    let inserted = 0;
    if (existingCount === 0) {
      for (const spec of buildSeedSpecs()) {
        const quoteId = insertQuoteRows(db, spec.input, SEED_TIMESTAMP, SEED_TIMESTAMP);
        inserted += 1;
        if (spec.share !== null) {
          const slug = generateUniqueSlug(db);
          insertShareRow(db, quoteId, slug, SEED_TIMESTAMP, spec.share.acceptedAt, spec.share.viewCount);
        }
      }
    }

    db.prepare("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('seed_version', ?)").run(
      DEFAULT_SEED_VERSION,
    );
    db.exec('COMMIT');
    return {
      seeded: inserted > 0,
      inserted,
      reason: inserted > 0 ? 'seeded' : 'existing_data',
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // 保留原始错误
    }
    throw err;
  }
}
