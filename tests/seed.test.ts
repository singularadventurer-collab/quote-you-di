import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { openDb, SEED_TIMESTAMP, seedIfNeeded } from '../server/db.js';
import { countRows } from '../server/repo.js';
import { TEMPLATES } from '../shared/templates.js';
import type { Quote, QuoteInput } from '../shared/types.js';

let db: DatabaseSync;
let app: Express;
let tempDir: string;
let dbPath: string;
let dbClosed: boolean;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'quote-you-di-seed-'));
  dbPath = join(tempDir, 'seed.sqlite');
  db = openDb(dbPath);
  dbClosed = false;
  app = createApp(db);
});

afterEach(() => {
  if (!dbClosed) {
    try {
      db.close();
    } catch {
      // ignore
    }
  }
  rmSync(tempDir, { recursive: true, force: true });
});

function closeDb(): void {
  if (!dbClosed) {
    db.close();
    dbClosed = true;
  }
}

function restart(): void {
  closeDb();
  db = openDb(dbPath);
  dbClosed = false;
  app = createApp(db);
}

function inputOf(quote: Quote): QuoteInput {
  return {
    title: quote.title,
    items: quote.items,
    discountCents: quote.discountCents,
    estimatedHours: quote.estimatedHours,
    directCostCents: quote.directCostCents,
    taxRateBps: quote.taxRateBps,
    platformFeeRateBps: quote.platformFeeRateBps,
    targetHourlyCents: quote.targetHourlyCents,
  };
}

async function fetchQuotes(target: Express = app): Promise<{ quotes: Quote[]; stats: unknown }> {
  const res = await request(target).get('/api/quotes');
  expect(res.status).toBe(200);
  return res.body as { quotes: Quote[]; stats: unknown };
}

describe('seedIfNeeded：首次种子与幂等', () => {
  it('空库首次种子：插入 4 条、5 个条目、2 条分享；app_meta.seed_version=1', () => {
    expect(countRows(db, 'quotes')).toBe(0);
    const result = seedIfNeeded(db, { enabled: true });
    expect(result).toEqual({ seeded: true, inserted: 4, reason: 'seeded' });
    expect(countRows(db, 'quotes')).toBe(4);
    expect(countRows(db, 'quote_items')).toBe(5);
    expect(countRows(db, 'shares')).toBe(2);
    expect(countRows(db, 'waitlist')).toBe(0);

    const marker = db.prepare("SELECT value FROM app_meta WHERE key = 'seed_version'").get() as
      | { value: string }
      | undefined;
    expect(marker?.value).toBe('1');
  });

  it('再次 seedIfNeeded 不重复插入（already_seeded），计数不变', () => {
    seedIfNeeded(db, { enabled: true });
    const again = seedIfNeeded(db, { enabled: true });
    expect(again).toEqual({ seeded: false, inserted: 0, reason: 'already_seeded' });
    expect(countRows(db, 'quotes')).toBe(4);
    expect(countRows(db, 'quote_items')).toBe(5);
    expect(countRows(db, 'shares')).toBe(2);
    // 连续调用多次仍然只有 4 条
    seedIfNeeded(db, { enabled: true });
    seedIfNeeded(db, { enabled: true });
    expect(countRows(db, 'quotes')).toBe(4);
  });

  it('重启（同一文件重开）不重复种子：数据、slug、metrics、统计完全一致', async () => {
    seedIfNeeded(db, { enabled: true });
    const before = await fetchQuotes();

    restart();
    const afterSeed = seedIfNeeded(db, { enabled: true });
    expect(afterSeed).toEqual({ seeded: false, inserted: 0, reason: 'already_seeded' });
    expect(countRows(db, 'quotes')).toBe(4);

    const after = await fetchQuotes();
    expect(after).toEqual(before);
    expect(after.quotes).toHaveLength(4);
  });

  it('种子 1–3 的 input 与模板同一份数据；seed 4 为活动落地页 loss 夹具', async () => {
    seedIfNeeded(db, { enabled: true });
    const { quotes } = await fetchQuotes();
    const byId = new Map(quotes.map((q) => [q.id, q]));
    expect(byId.get(1)).toBeDefined();
    expect(byId.get(2)).toBeDefined();
    expect(byId.get(3)).toBeDefined();
    expect(byId.get(4)).toBeDefined();

    expect(inputOf(byId.get(1)!)).toEqual(TEMPLATES[0]!.input);
    expect(inputOf(byId.get(2)!)).toEqual(TEMPLATES[1]!.input);
    expect(inputOf(byId.get(3)!)).toEqual(TEMPLATES[2]!.input);
    expect(inputOf(byId.get(4)!)).toEqual({
      title: '活动落地页报价',
      items: [{ name: '活动落地页设计与开发', quantity: 1, unitPriceCents: 120_000 }],
      discountCents: 10_000,
      estimatedHours: 10,
      directCostCents: 100_000,
      taxRateBps: 600,
      platformFeeRateBps: 500,
      targetHourlyCents: 20_000,
    } satisfies QuoteInput);
  });
});

describe('种子通过 API 可见：4 条、四档齐全、统计 7660000 / 13114 / 3 / 1', () => {
  beforeEach(() => {
    seedIfNeeded(db, { enabled: true });
  });

  it('列表按 id DESC：活动落地页 / 品牌视觉 / 小程序 MVP / 官网改版', async () => {
    const { quotes } = await fetchQuotes();
    expect(quotes).toHaveLength(4);
    expect(quotes.map((q) => q.id)).toEqual([4, 3, 2, 1]);
    expect(quotes.map((q) => q.title)).toEqual([
      '活动落地页报价',
      '品牌视觉报价',
      '小程序 MVP 报价',
      '官网改版报价',
    ]);
    expect(quotes.map((q) => q.metrics.healthLevel)).toEqual(['loss', 'danger', 'healthy', 'tight']);
    expect(quotes.map((q) => q.metrics.healthScore)).toEqual([0, 49, 100, 85]);
  });

  it('统计精确等于 totalQuoteCents=7660000、averageTrueHourlyCents=13114、riskyCount=3、acceptedCount=1', async () => {
    const { quotes, stats } = await fetchQuotes();
    expect(stats).toEqual({
      totalQuoteCents: 7_660_000,
      averageTrueHourlyCents: 13_114,
      riskyCount: 3,
      acceptedCount: 1,
    });
    const hourly = quotes.map((q) => q.metrics.trueHourlyCents);
    expect(hourly).toEqual([-210, 9_875, 25_700, 17_090]);
    expect(hourly.reduce((a, b) => a + b, 0)).toBe(52_455);
    expect(quotes.reduce((sum, q) => sum + q.metrics.totalCents, 0)).toBe(7_660_000);
  });

  it('每条种子的 metrics 与 architecture.md §8.2 表一致', async () => {
    const { quotes } = await fetchQuotes();
    const byId = new Map(quotes.map((q) => [q.id, q]));

    expect(byId.get(1)!.metrics).toMatchObject({
      subtotalCents: 1_100_000,
      totalCents: 1_050_000,
      takeHomeCents: 934_500,
      profitCents: 854_500,
      trueHourlyCents: 17_090,
      profitMarginBps: 8_138,
      requiredTotalCents: 1_213_484,
      gapToTargetCents: 163_484,
      profitCushionCents: -145_500,
      healthLevel: 'tight',
      healthScore: 85,
    });
    expect(byId.get(2)!.metrics).toMatchObject({
      subtotalCents: 6_000_000,
      totalCents: 6_000_000,
      takeHomeCents: 5_340_000,
      profitCents: 5_140_000,
      trueHourlyCents: 25_700,
      profitMarginBps: 8_567,
      requiredTotalCents: 4_719_102,
      gapToTargetCents: 0,
      profitCushionCents: 1_140_000,
      healthLevel: 'healthy',
      healthScore: 100,
    });
    expect(byId.get(3)!.metrics).toMatchObject({
      subtotalCents: 500_000,
      totalCents: 500_000,
      takeHomeCents: 445_000,
      profitCents: 395_000,
      trueHourlyCents: 9_875,
      profitMarginBps: 7_900,
      requiredTotalCents: 955_057,
      gapToTargetCents: 455_057,
      profitCushionCents: -405_000,
      healthLevel: 'danger',
      healthScore: 49,
    });
    expect(byId.get(4)!.metrics).toMatchObject({
      subtotalCents: 120_000,
      totalCents: 110_000,
      takeHomeCents: 97_900,
      profitCents: -2_100,
      trueHourlyCents: -210,
      profitMarginBps: -191,
      requiredTotalCents: 337_079,
      gapToTargetCents: 227_079,
      profitCushionCents: -202_100,
      healthLevel: 'loss',
      healthScore: 0,
    });
  });

  it('分享状态：1 条 active(view 12)、1 条 accepted(view 3, 固定 acceptedAt)、2 条 draft', async () => {
    const { quotes } = await fetchQuotes();
    const byId = new Map(quotes.map((q) => [q.id, q]));

    const q1 = byId.get(1)!;
    expect(q1.status).toBe('shared');
    expect(q1.share).not.toBeNull();
    expect(q1.share!.status).toBe('active');
    expect(q1.share!.viewCount).toBe(12);
    expect(q1.share!.acceptedAt).toBeNull();
    expect(q1.share!.urlPath).toBe(`/q/${q1.share!.slug}`);
    expect(q1.share!.slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(q1.createdAt).toBe(SEED_TIMESTAMP);
    expect(q1.updatedAt).toBe(SEED_TIMESTAMP);

    const q2 = byId.get(2)!;
    expect(q2.status).toBe('accepted');
    expect(q2.share).not.toBeNull();
    expect(q2.share!.status).toBe('accepted');
    expect(q2.share!.viewCount).toBe(3);
    expect(q2.share!.acceptedAt).toBe(SEED_TIMESTAMP);
    expect(q2.share!.slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(q2.share!.slug).not.toBe(q1.share!.slug);

    const q3 = byId.get(3)!;
    expect(q3.status).toBe('draft');
    expect(q3.share).toBeNull();
    const q4 = byId.get(4)!;
    expect(q4.status).toBe('draft');
    expect(q4.share).toBeNull();
  });

  it('种子条目顺序与内容正确（quote_items position ASC）', async () => {
    const { quotes } = await fetchQuotes();
    const byId = new Map(quotes.map((q) => [q.id, q]));
    expect(byId.get(1)!.items).toEqual([
      { name: '品牌官网设计与开发', quantity: 1, unitPriceCents: 800_000 },
      { name: '内容录入与上线培训', quantity: 2, unitPriceCents: 150_000 },
    ]);
    expect(byId.get(2)!.items).toEqual([
      { name: '小程序 MVP 开发', quantity: 1, unitPriceCents: 6_000_000 },
    ]);
    expect(byId.get(3)!.items).toEqual([
      { name: '品牌视觉设计', quantity: 1, unitPriceCents: 500_000 },
    ]);
  });

  it('种子 share 可公开读取：白名单、viewCount 12→13；accepted 的公开 status=accepted', async () => {
    const { quotes } = await fetchQuotes();
    const q1 = quotes.find((q) => q.id === 1)!;
    const q2 = quotes.find((q) => q.id === 2)!;

    const pub1 = await request(app).get(`/api/share/${q1.share!.slug}`);
    expect(pub1.status).toBe(200);
    expect(pub1.body).toEqual({
      status: 'active',
      title: '官网改版报价',
      items: [
        { name: '品牌官网设计与开发', quantity: 1, unitPriceCents: 800_000, lineTotalCents: 800_000 },
        { name: '内容录入与上线培训', quantity: 2, unitPriceCents: 150_000, lineTotalCents: 300_000 },
      ],
      discountCents: 50_000,
      totalCents: 1_050_000,
      acceptedAt: null,
    });
    expect(Object.keys(pub1.body).sort()).toEqual([
      'acceptedAt',
      'discountCents',
      'items',
      'status',
      'title',
      'totalCents',
    ]);

    const pub2 = await request(app).get(`/api/share/${q2.share!.slug}`);
    expect(pub2.status).toBe(200);
    expect(pub2.body.status).toBe('accepted');
    expect(pub2.body.acceptedAt).toBe(SEED_TIMESTAMP);

    const after = (await fetchQuotes()).quotes;
    expect(after.find((q) => q.id === 1)!.share!.viewCount).toBe(13);
    expect(after.find((q) => q.id === 2)!.share!.viewCount).toBe(4);
  });
});

describe('种子不覆盖用户数据、可关闭、随机 slug', () => {
  it('种子后用户编辑/删除，再次 seedIfNeeded 不重插、不覆盖、不复活', async () => {
    seedIfNeeded(db, { enabled: true });
    const { quotes } = await fetchQuotes();
    const q1 = quotes.find((q) => q.id === 1)!;

    // 用户编辑（shared 可改）并删除 seed 3
    const editInput: QuoteInput = {
      title: '我改过的官网报价',
      items: [{ name: '我的条目', quantity: 1, unitPriceCents: 300_000 }],
      discountCents: 0,
      estimatedHours: 10,
      directCostCents: 0,
      taxRateBps: 0,
      platformFeeRateBps: 0,
      targetHourlyCents: 20_000,
    };
    const putRes = await request(app).put('/api/quotes/1').send(editInput);
    expect(putRes.status).toBe(200);
    expect(putRes.body.title).toBe('我改过的官网报价');
    expect(putRes.body.share.slug).toBe(q1.share!.slug);

    const delRes = await request(app).delete('/api/quotes/3');
    expect(delRes.status).toBe(204);

    expect(seedIfNeeded(db, { enabled: true })).toEqual({
      seeded: false,
      inserted: 0,
      reason: 'already_seeded',
    });
    expect(countRows(db, 'quotes')).toBe(3);
    const after = await fetchQuotes();
    expect(after.quotes).toHaveLength(3);
    expect(after.quotes.map((q) => q.id)).toEqual([4, 2, 1]);
    expect(after.quotes.find((q) => q.id === 1)!.title).toBe('我改过的官网报价');
    expect(after.quotes.find((q) => q.id === 1)!.share!.slug).toBe(q1.share!.slug);
    expect((await request(app).get('/api/quotes/3')).status).toBe(404);

    // 重启后仍不重插
    restart();
    expect(seedIfNeeded(db, { enabled: true }).inserted).toBe(0);
    expect((await fetchQuotes()).quotes).toHaveLength(3);
  });

  it('已有用户数据但无 seed 标记：不插种子，写标记；之后也不插', async () => {
    // 先写入一条用户报价（无 seed 标记）
    const res = await request(app).post('/api/quotes').send({
      title: '用户自己的报价',
      items: [{ name: '用户条目', quantity: 1, unitPriceCents: 100_000 }],
      discountCents: 0,
      estimatedHours: 5,
      directCostCents: 0,
      taxRateBps: 0,
      platformFeeRateBps: 0,
      targetHourlyCents: 20_000,
    });
    expect(res.status).toBe(201);
    expect(countRows(db, 'quotes')).toBe(1);

    const result = seedIfNeeded(db, { enabled: true });
    expect(result).toEqual({ seeded: false, inserted: 0, reason: 'existing_data' });
    expect(countRows(db, 'quotes')).toBe(1);
    const marker = db.prepare("SELECT value FROM app_meta WHERE key = 'seed_version'").get() as
      | { value: string }
      | undefined;
    expect(marker?.value).toBe('1');

    expect(seedIfNeeded(db, { enabled: true })).toEqual({
      seeded: false,
      inserted: 0,
      reason: 'already_seeded',
    });
    const list = await fetchQuotes();
    expect(list.quotes).toHaveLength(1);
    expect(list.quotes[0].title).toBe('用户自己的报价');
  });

  it('enabled=false 完全跳过（不写数据也不写标记）；之后 enabled=true 仍可正常种子', () => {
    expect(seedIfNeeded(db, { enabled: false })).toEqual({
      seeded: false,
      inserted: 0,
      reason: 'disabled',
    });
    expect(countRows(db, 'quotes')).toBe(0);
    expect(db.prepare("SELECT value FROM app_meta WHERE key = 'seed_version'").get()).toBeUndefined();

    expect(seedIfNeeded(db, { enabled: true })).toEqual({
      seeded: true,
      inserted: 4,
      reason: 'seeded',
    });
    expect(countRows(db, 'quotes')).toBe(4);
  });

  it('SEED_DEMO 环境变量默认行为：SEED_DEMO=0 跳过，未设置时种子', () => {
    const previous = process.env.SEED_DEMO;
    try {
      process.env.SEED_DEMO = '0';
      expect(seedIfNeeded(db)).toEqual({ seeded: false, inserted: 0, reason: 'disabled' });
      expect(countRows(db, 'quotes')).toBe(0);

      delete process.env.SEED_DEMO;
      expect(seedIfNeeded(db)).toEqual({ seeded: true, inserted: 4, reason: 'seeded' });
      expect(countRows(db, 'quotes')).toBe(4);
    } finally {
      if (previous === undefined) delete process.env.SEED_DEMO;
      else process.env.SEED_DEMO = previous;
    }
  });

  it('种子 slug 使用随机生成器：不同 DB 的种子 slug 不同且均为 22 位 base64url', async () => {
    seedIfNeeded(db, { enabled: true });
    const first = (await fetchQuotes()).quotes;
    const firstSlugs = first.map((q) => q.share?.slug).filter((s): s is string => typeof s === 'string');

    const secondPath = join(tempDir, 'second.sqlite');
    const secondDb = openDb(secondPath);
    try {
      seedIfNeeded(secondDb, { enabled: true });
      const secondApp = createApp(secondDb);
      const second = await fetchQuotes(secondApp);
      const secondSlugs = second.quotes
        .map((q) => q.share?.slug)
        .filter((s): s is string => typeof s === 'string');

      expect(firstSlugs).toHaveLength(2);
      expect(secondSlugs).toHaveLength(2);
      for (const slug of [...firstSlugs, ...secondSlugs]) {
        expect(slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
      }
      expect(new Set([...firstSlugs, ...secondSlugs]).size).toBe(4);
      // 不是可猜的固定串
      for (const slug of firstSlugs) {
        expect(['seed-1', 'seed-2', 'share-1', 'share-2']).not.toContain(slug);
      }
    } finally {
      secondDb.close();
    }
  });
});
