import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { countRows } from '../server/repo.js';
import type { Quote, QuoteInput, QuoteMetrics, ShareInfo, Template } from '../shared/types.js';

// ---------------------------------------------------------------------------
// 夹具（contracts/api.md §5；不要从实现反推期望值）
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

const A4_QUOTE_KEYS = [
  'createdAt',
  'directCostCents',
  'discountCents',
  'estimatedHours',
  'id',
  'items',
  'metrics',
  'platformFeeRateBps',
  'share',
  'status',
  'targetHourlyCents',
  'taxRateBps',
  'title',
  'updatedAt',
];

const FORBIDDEN_PUBLIC_KEYS = [
  'estimatedHours',
  'directCostCents',
  'taxRateBps',
  'platformFeeRateBps',
  'targetHourlyCents',
  'profitCents',
  'takeHomeCents',
  'trueHourlyCents',
  'profitMarginBps',
  'targetProfitCents',
  'requiredTotalCents',
  'gapToTargetCents',
  'healthLevel',
  'healthScore',
  'advice',
  'viewCount',
  'metrics',
  'share',
  'createdAt',
  'updatedAt',
  'subtotalCents',
  'taxCents',
  'platformFeeCents',
  'profitCushionCents',
  'meetsTarget',
  'id',
];

/** 与 A4 相同金额/工时、但标题与条目不同（用于 PUT/shared 更新测试的合法新输入）。 */
const UPDATED_INPUT: QuoteInput = {
  title: '更新后的报价',
  items: [{ name: '新条目', quantity: 1, unitPriceCents: 500_000 }],
  discountCents: 0,
  estimatedHours: 10,
  directCostCents: 0,
  taxRateBps: 0,
  platformFeeRateBps: 0,
  targetHourlyCents: 20_000,
};

const UPDATED_METRICS: QuoteMetrics = {
  subtotalCents: 500_000,
  totalCents: 500_000,
  taxCents: 0,
  platformFeeCents: 0,
  takeHomeCents: 500_000,
  profitCents: 500_000,
  trueHourlyCents: 50_000,
  profitMarginBps: 10_000,
  targetProfitCents: 200_000,
  profitCushionCents: 300_000,
  requiredTotalCents: 200_000,
  gapToTargetCents: 0,
  meetsTarget: true,
  healthScore: 100,
  healthLevel: 'healthy',
  advice: [{ code: 'healthy', text: '已达成目标时薪，这份报价可以发给客户。' }],
};

// ---------------------------------------------------------------------------
// 每测试独立临时 DB（/tmp），不碰 data/quote-you-di.sqlite
// ---------------------------------------------------------------------------

let db: DatabaseSync;
let app: Express;
let tempDir: string;
let dbPath: string;
let dbClosed: boolean;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'quote-you-di-api-'));
  dbPath = join(tempDir, 'test.sqlite');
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

/** 模拟重启：关闭 DB → 同一文件重开 → 重新 createApp。 */
function restart(): void {
  closeDb();
  db = openDb(dbPath);
  dbClosed = false;
  app = createApp(db);
}

async function postQuote(input: QuoteInput = A4_INPUT, target: Express = app): Promise<Quote> {
  const res = await request(target).post('/api/quotes').send(input);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Quote;
}

async function shareQuote(id: number, target: Express = app): Promise<ShareInfo> {
  const res = await request(target).post(`/api/quotes/${id}/share`);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as ShareInfo;
}

function expectPublicWhitelist(body: Record<string, unknown>): void {
  expect(Object.keys(body).sort()).toEqual([
    'acceptedAt',
    'discountCents',
    'items',
    'status',
    'title',
    'totalCents',
  ]);
  const items = body.items as Array<Record<string, unknown>>;
  expect(Array.isArray(items)).toBe(true);
  for (const item of items) {
    expect(Object.keys(item).sort()).toEqual([
      'lineTotalCents',
      'name',
      'quantity',
      'unitPriceCents',
    ]);
  }
  const serialized = JSON.stringify(body);
  for (const key of FORBIDDEN_PUBLIC_KEYS) {
    expect(serialized, `公开响应不应包含 ${key}`).not.toContain(`"${key}"`);
  }
}

function expectError(
  res: request.Response,
  status: number,
  code: string,
): { code: string; message: string; fields?: Record<string, string> } {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(res.headers['content-type']).toContain('application/json');
  expect(res.body).toHaveProperty('error');
  expect(res.body.error.code).toBe(code);
  expect(typeof res.body.error.message).toBe('string');
  expect(res.body.error.message.length).toBeGreaterThan(0);
  expect(res.body).not.toHaveProperty('data');
  return res.body.error as { code: string; message: string; fields?: Record<string, string> };
}

// ---------------------------------------------------------------------------
// Health / 未知 API / 500
// ---------------------------------------------------------------------------

describe('GET /api/health 与未知 API', () => {
  it('200：{ok:true, db:"ok", version:"0.1.0"}，JSON + charset', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(res.body).toEqual({ ok: true, db: 'ok', version: '0.1.0' });
  });

  it('DB ping 失败 → 503 DB_UNAVAILABLE（标准错误形状，无堆栈）', async () => {
    closeDb();
    const res = await request(app).get('/api/health');
    const error = expectError(res, 503, 'DB_UNAVAILABLE');
    expect(error.fields).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });

  it('未知 /api 路径与方法 → 404 NOT_FOUND（JSON），不被 SPA fallback 吞掉', async () => {
    for (const [method, path] of [
      ['get', '/api/nope'],
      ['get', '/api'],
      ['post', '/api/quotes/1/share/extra'],
      ['patch', '/api/quotes/1'],
      ['put', '/api/templates'],
      ['delete', '/api/templates'],
      ['get', '/api/share'],
      ['get', '/api/pricing'],
    ] as const) {
      const res = await request(app)[method](path);
      expectError(res, 404, 'NOT_FOUND');
    }
  });

  it('未预期异常 → 500 INTERNAL_ERROR，响应不泄露内部细节/堆栈', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    closeDb();
    const res = await request(app).get('/api/quotes');
    spy.mockRestore();
    const error = expectError(res, 500, 'INTERNAL_ERROR');
    expect(error.message).not.toContain('SQLITE');
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });
});

// ---------------------------------------------------------------------------
// A4：POST / GET / 列表 / 统计 / 重启
// ---------------------------------------------------------------------------

describe('A4：POST 创建 → GET → 列表 stats → 重启仍在', () => {
  it('POST A4 返回 201 + Location + 完整 Quote；metrics 逐项等于契约', async () => {
    const res = await request(app).post('/api/quotes').send(A4_INPUT);
    expect(res.status).toBe(201);
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    const quote = res.body as Quote;
    expect(quote.id).toBeGreaterThan(0);
    expect(Number.isInteger(quote.id)).toBe(true);
    expect(res.headers.location).toBe(`/api/quotes/${quote.id}`);
    expect(quote.status).toBe('draft');
    expect(quote.share).toBeNull();
    expect(quote.metrics).toEqual(A4_METRICS);
    expect(quote.title).toBe(A4_INPUT.title);
    expect(quote.items).toEqual(A4_INPUT.items);
    expect(quote.discountCents).toBe(50_000);
    expect(quote.estimatedHours).toBe(50);
    expect(quote.directCostCents).toBe(80_000);
    expect(quote.taxRateBps).toBe(600);
    expect(quote.platformFeeRateBps).toBe(500);
    expect(quote.targetHourlyCents).toBe(20_000);
    expect(Object.keys(quote).sort()).toEqual(A4_QUOTE_KEYS);
    expect(Number.isNaN(Date.parse(quote.createdAt))).toBe(false);
    expect(Number.isNaN(Date.parse(quote.updatedAt))).toBe(false);
    expect(quote.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('GET /api/quotes/:id、GET /api/quotes 与列表中的 metrics 相同', async () => {
    const created = await postQuote();
    const detail = await request(app).get(`/api/quotes/${created.id}`);
    expect(detail.status).toBe(200);
    expect((detail.body as Quote).metrics).toEqual(A4_METRICS);
    expect(detail.body).toEqual(created);

    const list = await request(app).get('/api/quotes');
    expect(list.status).toBe(200);
    expect(list.body.quotes).toHaveLength(1);
    expect(list.body.quotes[0].metrics).toEqual(A4_METRICS);
    expect(list.body.quotes[0].id).toBe(created.id);
    expect(list.body.stats).toEqual({
      totalQuoteCents: 1_050_000,
      averageTrueHourlyCents: 17_090,
      riskyCount: 1,
      acceptedCount: 0,
    });
  });

  it('列表按 id DESC（新建在前）', async () => {
    const first = await postQuote({ ...A4_INPUT, title: '第一条' });
    const second = await postQuote({ ...A4_INPUT, title: '第二条' });
    const third = await postQuote({ ...A4_INPUT, title: '第三条' });
    const list = await request(app).get('/api/quotes');
    expect(list.body.quotes.map((q: Quote) => q.id)).toEqual([third.id, second.id, first.id]);
    expect(list.body.quotes.map((q: Quote) => q.title)).toEqual(['第三条', '第二条', '第一条']);
  });

  it('重启（同一 DB 文件重开）后 GET 与列表 metrics 仍等于 A4', async () => {
    const created = await postQuote();
    restart();
    const detail = await request(app).get(`/api/quotes/${created.id}`);
    expect(detail.status).toBe(200);
    expect((detail.body as Quote).metrics).toEqual(A4_METRICS);
    const list = await request(app).get('/api/quotes');
    expect(list.body.quotes).toHaveLength(1);
    expect(list.body.quotes[0].metrics).toEqual(A4_METRICS);
    expect(list.body.stats.totalQuoteCents).toBe(1_050_000);
  });

  it('服务端不信任客户端传来的计算值/只读字段（忽略并重算）', async () => {
    const res = await request(app)
      .post('/api/quotes')
      .send({
        ...A4_INPUT,
        id: 999,
        status: 'accepted',
        share: { slug: 'fake' },
        metrics: { totalCents: 1, profitCents: 999_999_999 },
        createdAt: '1999-01-01T00:00:00.000Z',
        updatedAt: '1999-01-01T00:00:00.000Z',
        unknownField: 'ignored',
      });
    expect(res.status).toBe(201);
    const quote = res.body as Quote;
    expect(quote.id).not.toBe(999);
    expect(quote.status).toBe('draft');
    expect(quote.share).toBeNull();
    expect(quote.metrics).toEqual(A4_METRICS);
    expect(quote.createdAt).not.toBe('1999-01-01T00:00:00.000Z');
    expect(quote).not.toHaveProperty('unknownField');
    expect(quote.metrics).not.toHaveProperty('unknownField');
  });

  it('title 与 items[].name 在保存前 trim（响应返回 trim 后的值）', async () => {
    const res = await request(app)
      .post('/api/quotes')
      .send({
        ...A4_INPUT,
        title: '  带空格的标题  ',
        items: [
          { name: '  条目一  ', quantity: 1, unitPriceCents: 800_000 },
          { name: '\t条目二\n', quantity: 2, unitPriceCents: 150_000 },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe('带空格的标题');
    expect(res.body.items.map((item: { name: string }) => item.name)).toEqual(['条目一', '条目二']);
    expect(res.body.metrics).toEqual(A4_METRICS);
  });

  it('Content-Type: application/json; charset=utf-8 可正常创建', async () => {
    const res = await request(app)
      .post('/api/quotes')
      .set('Content-Type', 'application/json; charset=utf-8')
      .send(JSON.stringify(A4_INPUT));
    expect(res.status).toBe(201);
    expect(res.body.metrics).toEqual(A4_METRICS);
  });
});

// ---------------------------------------------------------------------------
// 校验（HTTP 层）
// ---------------------------------------------------------------------------

describe('校验错误：422 + fields 路径（HTTP）', () => {
  it('空对象 → 422 VALIDATION_ERROR，8 个输入字段全部有错误路径', async () => {
    const res = await request(app).post('/api/quotes').send({});
    const error = expectError(res, 422, 'VALIDATION_ERROR');
    expect(error.fields).toBeDefined();
    const fields = error.fields ?? {};
    for (const key of [
      'title',
      'items',
      'discountCents',
      'estimatedHours',
      'directCostCents',
      'taxRateBps',
      'platformFeeRateBps',
      'targetHourlyCents',
    ]) {
      expect(fields, `缺少 ${key}`).toHaveProperty(key);
      expect(typeof fields[key]).toBe('string');
    }
  });

  it('空 items / estimatedHours=0 / discount>=subtotal / 比例越界 / title 非法 → 对应 fields', async () => {
    let res = await request(app).post('/api/quotes').send({ ...A4_INPUT, items: [] });
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toHaveProperty('items');

    res = await request(app).post('/api/quotes').send({ ...A4_INPUT, estimatedHours: 0 });
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toHaveProperty('estimatedHours');

    res = await request(app).post('/api/quotes').send({ ...A4_INPUT, estimatedHours: 1.234 });
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toHaveProperty('estimatedHours');

    res = await request(app).post('/api/quotes').send({ ...A4_INPUT, discountCents: 1_100_000 });
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toHaveProperty('discountCents');

    res = await request(app)
      .post('/api/quotes')
      .send({ ...A4_INPUT, taxRateBps: 10_001 });
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toHaveProperty('taxRateBps');

    res = await request(app)
      .post('/api/quotes')
      .send({ ...A4_INPUT, taxRateBps: 5_000, platformFeeRateBps: 5_000 });
    const sumFields = expectError(res, 422, 'VALIDATION_ERROR').fields ?? {};
    expect(sumFields.taxRateBps ?? sumFields.platformFeeRateBps).toBeTruthy();

    res = await request(app).post('/api/quotes').send({ ...A4_INPUT, title: '   ' });
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toHaveProperty('title');

    res = await request(app).post('/api/quotes').send({ ...A4_INPUT, title: '长'.repeat(61) });
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toHaveProperty('title');
  });

  it('嵌套路径 items[i].* 可映射回表单项', async () => {
    const res = await request(app)
      .post('/api/quotes')
      .send({
        ...A4_INPUT,
        title: '长'.repeat(61),
        items: [
          { name: '条目一', quantity: 1, unitPriceCents: 800_000 },
          { name: '', quantity: 1.5, unitPriceCents: '150000' },
        ],
      });
    const fields = expectError(res, 422, 'VALIDATION_ERROR').fields ?? {};
    expect(fields).toHaveProperty('title');
    expect(fields).toHaveProperty('items[1].name');
    expect(fields).toHaveProperty('items[1].quantity');
    expect(fields).toHaveProperty('items[1].unitPriceCents');
  });

  it('校验失败不产生任何写入', async () => {
    await request(app).post('/api/quotes').send({ ...A4_INPUT, items: [] });
    await request(app).post('/api/quotes').send({ ...A4_INPUT, title: '' });
    await request(app).post('/api/quotes').send({});
    expect(countRows(db, 'quotes')).toBe(0);
    expect(countRows(db, 'quote_items')).toBe(0);
    const list = await request(app).get('/api/quotes');
    expect(list.body.quotes).toEqual([]);
    expect(list.body.stats).toEqual({
      totalQuoteCents: 0,
      averageTrueHourlyCents: 0,
      riskyCount: 0,
      acceptedCount: 0,
    });
  });

  it('非法 JSON → 400 BAD_JSON（POST / PUT）', async () => {
    let res = await request(app)
      .post('/api/quotes')
      .set('Content-Type', 'application/json')
      .send('{"title":');
    expectError(res, 400, 'BAD_JSON');

    const created = await postQuote();
    res = await request(app)
      .put(`/api/quotes/${created.id}`)
      .set('Content-Type', 'application/json')
      .send('{"title":');
    expectError(res, 400, 'BAD_JSON');
    expect(countRows(db, 'quotes')).toBe(1);
  });

  it('合法 JSON 但不是对象（[] / null / 标量）→ 422 VALIDATION_ERROR', async () => {
    for (const body of ['[]', 'null', '42', '"text"']) {
      const res = await request(app)
        .post('/api/quotes')
        .set('Content-Type', 'application/json')
        .send(body);
      const error = expectError(res, 422, 'VALIDATION_ERROR');
      expect(error.fields).toBeDefined();
    }
    expect(countRows(db, 'quotes')).toBe(0);
  });

  it('JSON 请求体超过 100 KB → 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await request(app)
      .post('/api/quotes')
      .send({ ...A4_INPUT, padding: 'x'.repeat(110 * 1024) });
    const error = expectError(res, 413, 'PAYLOAD_TOO_LARGE');
    expect(error.fields).toBeUndefined();
    expect(countRows(db, 'quotes')).toBe(0);
  });

  it('非 JSON Content-Type（POST quotes / PUT quotes / waitlist）→ 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    let res = await request(app)
      .post('/api/quotes')
      .set('Content-Type', 'text/plain')
      .send('not json');
    expectError(res, 415, 'UNSUPPORTED_MEDIA_TYPE');

    const created = await postQuote();
    res = await request(app)
      .put(`/api/quotes/${created.id}`)
      .set('Content-Type', 'text/plain')
      .send('not json');
    expectError(res, 415, 'UNSUPPORTED_MEDIA_TYPE');

    res = await request(app)
      .post('/api/pricing/waitlist')
      .set('Content-Type', 'text/plain')
      .send('user@example.com');
    expectError(res, 415, 'UNSUPPORTED_MEDIA_TYPE');

    // 原数据未被修改
    const detail = await request(app).get(`/api/quotes/${created.id}`);
    expect(detail.body.title).toBe('A4 夹具');
    expect(countRows(db, 'waitlist')).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// GET / PUT / DELETE
// ---------------------------------------------------------------------------

describe('GET / PUT / DELETE /api/quotes', () => {
  it('不存在或非法 id → 404 QUOTE_NOT_FOUND（GET/PUT/DELETE/share 都一样）', async () => {
    for (const id of ['999999', 'abc', '0', '-1', '1.5', '01', '1e2']) {
      expectError(await request(app).get(`/api/quotes/${id}`), 404, 'QUOTE_NOT_FOUND');
      expectError(
        await request(app).put(`/api/quotes/${id}`).send(A4_INPUT),
        404,
        'QUOTE_NOT_FOUND',
      );
      expectError(await request(app).delete(`/api/quotes/${id}`), 404, 'QUOTE_NOT_FOUND');
      expectError(await request(app).post(`/api/quotes/${id}/share`), 404, 'QUOTE_NOT_FOUND');
    }
  });

  it('PUT 整份替换：items 全量替换，metrics 重算，id/createdAt 不变，updatedAt 变新', async () => {
    const created = await postQuote();
    const res = await request(app).put(`/api/quotes/${created.id}`).send(UPDATED_INPUT);
    expect(res.status).toBe(200);
    const updated = res.body as Quote;
    expect(updated.id).toBe(created.id);
    expect(updated.createdAt).toBe(created.createdAt);
    expect(updated.updatedAt).not.toBe(created.updatedAt);
    expect(updated.updatedAt > created.updatedAt).toBe(true);
    expect(updated.title).toBe('更新后的报价');
    expect(updated.items).toEqual(UPDATED_INPUT.items);
    expect(updated.items).toHaveLength(1);
    expect(updated.metrics).toEqual(UPDATED_METRICS);
    expect(updated.status).toBe('draft');
    expect(updated.share).toBeNull();

    const detail = await request(app).get(`/api/quotes/${created.id}`);
    expect(detail.body.title).toBe('更新后的报价');
    expect(detail.body.metrics).toEqual(UPDATED_METRICS);
    expect(detail.body.items).toEqual(UPDATED_INPUT.items);
  });

  it('把 GET 到的 Quote 原样 PUT 回去（未知字段忽略）→ 200，metrics 不变', async () => {
    const created = await postQuote();
    const fetched = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    const res = await request(app).put(`/api/quotes/${created.id}`).send(fetched);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.metrics).toEqual(A4_METRICS);
    expect(res.body.title).toBe(fetched.title);
    expect(res.body.items).toEqual(fetched.items);
    expect(res.body.id).toBe(created.id);
  });

  it('PUT 校验失败不写入任何数据（原 title/items/updatedAt 不变）', async () => {
    const created = await postQuote();
    const res = await request(app)
      .put(`/api/quotes/${created.id}`)
      .send({ ...UPDATED_INPUT, items: [], title: '不该生效' });
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toHaveProperty('items');
    const detail = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(detail.title).toBe('A4 夹具');
    expect(detail.items).toEqual(A4_INPUT.items);
    expect(detail.updatedAt).toBe(created.updatedAt);
    expect(detail.metrics).toEqual(A4_METRICS);
  });

  it('shared 状态 PUT：保留原 slug / viewCount / createdAt，公开页读到更新后的值', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    expect((await request(app).get(`/api/share/${share.slug}`)).status).toBe(200);
    expect((await request(app).get(`/api/share/${share.slug}`)).status).toBe(200);

    const before = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(before.status).toBe('shared');
    expect(before.share?.viewCount).toBe(2);

    const res = await request(app).put(`/api/quotes/${created.id}`).send(UPDATED_INPUT);
    expect(res.status).toBe(200);
    const after = res.body as Quote;
    expect(after.status).toBe('shared');
    expect(after.share).not.toBeNull();
    expect(after.share?.slug).toBe(share.slug);
    expect(after.share?.viewCount).toBe(2);
    expect(after.share?.createdAt).toBe(share.createdAt);
    expect(after.share?.acceptedAt).toBeNull();
    expect(after.share?.urlPath).toBe(`/q/${share.slug}`);
    expect(after.metrics).toEqual(UPDATED_METRICS);

    const pub = await request(app).get(`/api/share/${share.slug}`);
    expect(pub.status).toBe(200);
    expect(pub.body.title).toBe('更新后的报价');
    expect(pub.body.totalCents).toBe(500_000);
    expect(pub.body.items).toEqual([
      { name: '新条目', quantity: 1, unitPriceCents: 500_000, lineTotalCents: 500_000 },
    ]);
    expect(pub.body.status).toBe('active');
    expect(pub.body.acceptedAt).toBeNull();

    // PUT 不改变 viewCount；上面那次公开 GET 才让它 2 → 3；再来一次 → 4
    expect((await request(app).get(`/api/quotes/${created.id}`)).body.share.viewCount).toBe(3);
    await request(app).get(`/api/share/${share.slug}`);
    expect((await request(app).get(`/api/quotes/${created.id}`)).body.share.viewCount).toBe(4);
  });

  it('accepted 报价 PUT → 409 QUOTE_ACCEPTED，数据不变', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    const accepted = await request(app).post(`/api/share/${share.slug}/accept`);
    expect(accepted.status).toBe(200);
    const before = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;

    const res = await request(app).put(`/api/quotes/${created.id}`).send(UPDATED_INPUT);
    expectError(res, 409, 'QUOTE_ACCEPTED');

    const after = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(after).toEqual(before);
    expect(after.title).toBe('A4 夹具');
    expect(after.metrics).toEqual(A4_METRICS);
    expect(after.status).toBe('accepted');
  });

  it('DELETE 任意状态：204 空响应体，级联删除 items 与 share，之后 404', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    await request(app).post(`/api/share/${share.slug}/accept`);
    expect(countRows(db, 'quotes')).toBe(1);
    expect(countRows(db, 'quote_items')).toBe(2);
    expect(countRows(db, 'shares')).toBe(1);

    const res = await request(app).delete(`/api/quotes/${created.id}`);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(res.headers['content-type']).toBeUndefined();
    expect(countRows(db, 'quotes')).toBe(0);
    expect(countRows(db, 'quote_items')).toBe(0);
    expect(countRows(db, 'shares')).toBe(0);

    expectError(await request(app).get(`/api/quotes/${created.id}`), 404, 'QUOTE_NOT_FOUND');
    expectError(await request(app).get(`/api/share/${share.slug}`), 404, 'SHARE_NOT_FOUND');
    expectError(await request(app).delete(`/api/quotes/${created.id}`), 404, 'QUOTE_NOT_FOUND');
  });

  it('DELETE draft 也成功，列表与统计归零', async () => {
    const created = await postQuote();
    const res = await request(app).delete(`/api/quotes/${created.id}`);
    expect(res.status).toBe(204);
    const list = await request(app).get('/api/quotes');
    expect(list.body.quotes).toEqual([]);
    expect(list.body.stats).toEqual({
      totalQuoteCents: 0,
      averageTrueHourlyCents: 0,
      riskyCount: 0,
      acceptedCount: 0,
    });
  });
});

// ---------------------------------------------------------------------------
// 分享：幂等、slug、viewCount、公开白名单
// ---------------------------------------------------------------------------

describe('POST /api/quotes/:id/share 与公开读取', () => {
  it('首次发布 201：22 位 base64url slug、urlPath、active、viewCount 0、acceptedAt null', async () => {
    const created = await postQuote();
    const res = await request(app).post(`/api/quotes/${created.id}/share`);
    expect(res.status).toBe(201);
    const share = res.body as ShareInfo;
    expect(Object.keys(share).sort()).toEqual([
      'acceptedAt',
      'createdAt',
      'slug',
      'status',
      'urlPath',
      'viewCount',
    ]);
    expect(share.slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(share.slug).toHaveLength(22);
    expect(share.urlPath).toBe(`/q/${share.slug}`);
    expect(share.status).toBe('active');
    expect(share.viewCount).toBe(0);
    expect(share.acceptedAt).toBeNull();
    expect(Number.isNaN(Date.parse(share.createdAt))).toBe(false);

    const detail = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(detail.status).toBe('shared');
    expect(detail.share).toEqual(share);
    expect(detail.updatedAt > created.updatedAt).toBe(true);
  });

  it('重复发布幂等 200：同一个 slug，不清 viewCount，不改状态，不换 createdAt', async () => {
    const created = await postQuote();
    const first = await shareQuote(created.id);
    const afterFirst = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;

    const res = await request(app).post(`/api/quotes/${created.id}/share`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(first);

    const afterSecond = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(afterSecond.share).toEqual(first);
    expect(afterSecond.updatedAt).toBe(afterFirst.updatedAt);
  });

  it('不同报价得到不同随机 slug；均为 22 位 base64url', async () => {
    const slugs = new Set<string>();
    for (let i = 0; i < 4; i += 1) {
      const created = await postQuote({ ...A4_INPUT, title: `报价 ${i}` });
      const share = await shareQuote(created.id);
      expect(share.slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
      slugs.add(share.slug);
    }
    expect(slugs.size).toBe(4);
  });

  it('无请求体 / 无 Content-Type 也能发布（分享接口不需要 body）', async () => {
    const created = await postQuote();
    const res = await request(app).post(`/api/quotes/${created.id}/share`);
    expect(res.status).toBe(201);
  });

  it('POST share 不存在/非法 id → 404 QUOTE_NOT_FOUND', async () => {
    expectError(await request(app).post('/api/quotes/999999/share'), 404, 'QUOTE_NOT_FOUND');
    expectError(await request(app).post('/api/quotes/abc/share'), 404, 'QUOTE_NOT_FOUND');
  });

  it('GET 公开分享：顶层键与 item 键严格等于白名单，A4 值正确，不含任何内部字段', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    const res = await request(app).get(`/api/share/${share.slug}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expectPublicWhitelist(res.body as Record<string, unknown>);
    expect(res.body).toEqual({
      status: 'active',
      title: 'A4 夹具',
      items: [
        { name: '条目一', quantity: 1, unitPriceCents: 800_000, lineTotalCents: 800_000 },
        { name: '条目二', quantity: 2, unitPriceCents: 150_000, lineTotalCents: 300_000 },
      ],
      discountCents: 50_000,
      totalCents: 1_050_000,
      acceptedAt: null,
    });
  });

  it('每次成功 GET 公开分享 viewCount 原子 +1（0 → 1 → 2），响应体不暴露 viewCount', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    expect((await request(app).get(`/api/quotes/${created.id}`)).body.share.viewCount).toBe(0);

    const first = await request(app).get(`/api/share/${share.slug}`);
    expect(first.status).toBe(200);
    expect(first.body).not.toHaveProperty('viewCount');
    expect((await request(app).get(`/api/quotes/${created.id}`)).body.share.viewCount).toBe(1);

    const second = await request(app).get(`/api/share/${share.slug}`);
    expect(second.status).toBe(200);
    expect((await request(app).get(`/api/quotes/${created.id}`)).body.share.viewCount).toBe(2);
  });

  it('未知/非法 slug 一律 404 SHARE_NOT_FOUND，且不增加任何 viewCount', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    const candidates = [
      'does-not-exist',
      'abc',
      'x'.repeat(22),
      'x'.repeat(300),
      '%21bad%21',
      'UPPER_lower-1234567890',
    ];
    for (const slug of candidates) {
      const res = await request(app).get(`/api/share/${slug}`);
      expectError(res, 404, 'SHARE_NOT_FOUND');
    }
    expect((await request(app).get(`/api/quotes/${created.id}`)).body.share.viewCount).toBe(0);
    expect(countRows(db, 'shares')).toBe(1);
  });

  it('只有 GET 公开分享会增加 viewCount；share 重复发布与 accept 都不增加', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    await request(app).post(`/api/quotes/${created.id}/share`);
    await request(app).post(`/api/share/${share.slug}/accept`);

    let detail = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(detail.share?.viewCount).toBe(0);
    expect(detail.status).toBe('accepted');

    await request(app).get(`/api/share/${share.slug}`);
    await request(app).get(`/api/share/${share.slug}`);
    detail = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(detail.share?.viewCount).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// accept：幂等、accepted 只读、持久化
// ---------------------------------------------------------------------------

describe('POST /api/share/:slug/accept', () => {
  it('首次确认：200，status=accepted，acceptedAt 为 ISO；Quote.status 变 accepted', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    const before = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;

    const res = await request(app).post(`/api/share/${share.slug}/accept`);
    expect(res.status).toBe(200);
    expectPublicWhitelist(res.body as Record<string, unknown>);
    const acceptedAt = res.body.acceptedAt as string;
    expect(res.body.status).toBe('accepted');
    expect(typeof acceptedAt).toBe('string');
    expect(Number.isNaN(Date.parse(acceptedAt))).toBe(false);
    expect(res.body.title).toBe('A4 夹具');
    expect(res.body.totalCents).toBe(1_050_000);
    expect(res.body).not.toHaveProperty('viewCount');

    const after = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(after.status).toBe('accepted');
    expect(after.share?.status).toBe('accepted');
    expect(after.share?.acceptedAt).toBe(acceptedAt);
    expect(after.share?.viewCount).toBe(0);
    expect(after.updatedAt > before.updatedAt).toBe(true);

    const list = await request(app).get('/api/quotes');
    expect(list.body.stats.acceptedCount).toBe(1);
    expect(list.body.quotes[0].status).toBe('accepted');
  });

  it('重复 accept 幂等：200、acceptedAt 不变、Quote.updatedAt 不再变化、无副作用', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    const first = await request(app).post(`/api/share/${share.slug}/accept`);
    expect(first.status).toBe(200);
    const afterFirst = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;

    const second = await request(app).post(`/api/share/${share.slug}/accept`);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    const afterSecond = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(afterSecond.updatedAt).toBe(afterFirst.updatedAt);
    expect(afterSecond.share?.acceptedAt).toBe(first.body.acceptedAt);
    expect(afterSecond.share?.viewCount).toBe(0);

    const third = await request(app).post(`/api/share/${share.slug}/accept`);
    expect(third.status).toBe(200);
    expect(third.body.acceptedAt).toBe(first.body.acceptedAt);
  });

  it('accept 后重启仍在：accepted 状态、acceptedAt、viewCount 持久化；再次 accept 仍幂等', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    const first = await request(app).post(`/api/share/${share.slug}/accept`);
    const acceptedAt = first.body.acceptedAt as string;

    restart();

    const detail = (await request(app).get(`/api/quotes/${created.id}`)).body as Quote;
    expect(detail.status).toBe('accepted');
    expect(detail.share?.status).toBe('accepted');
    expect(detail.share?.acceptedAt).toBe(acceptedAt);
    const list = await request(app).get('/api/quotes');
    expect(list.body.stats.acceptedCount).toBe(1);

    const again = await request(app).post(`/api/share/${share.slug}/accept`);
    expect(again.status).toBe(200);
    expect(again.body.status).toBe('accepted');
    expect(again.body.acceptedAt).toBe(acceptedAt);

    const pub = await request(app).get(`/api/share/${share.slug}`);
    expect(pub.status).toBe(200);
    expect(pub.body.status).toBe('accepted');
    expect(pub.body.acceptedAt).toBe(acceptedAt);
    expectPublicWhitelist(pub.body as Record<string, unknown>);
    expect((await request(app).get(`/api/quotes/${created.id}`)).body.share.viewCount).toBe(1);
  });

  it('accept 之后重复 POST share 仍幂等，返回 accepted 的同一 slug', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    const accepted = await request(app).post(`/api/share/${share.slug}/accept`);
    const acceptedAt = accepted.body.acceptedAt as string;

    const res = await request(app).post(`/api/quotes/${created.id}/share`);
    expect(res.status).toBe(200);
    expect(res.body.slug).toBe(share.slug);
    expect(res.body.status).toBe('accepted');
    expect(res.body.acceptedAt).toBe(acceptedAt);
    expect(res.body.viewCount).toBe(0);
  });

  it('accept 忽略请求体（畸形 JSON / text/plain 也不影响）', async () => {
    const created = await postQuote();
    const share = await shareQuote(created.id);
    const res = await request(app)
      .post(`/api/share/${share.slug}/accept`)
      .set('Content-Type', 'application/json')
      .send('{not valid json');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('accepted');
  });

  it('未知 slug accept → 404 SHARE_NOT_FOUND', async () => {
    for (const slug of ['nope', 'abc', 'x'.repeat(22), 'x'.repeat(300)]) {
      expectError(await request(app).post(`/api/share/${slug}/accept`), 404, 'SHARE_NOT_FOUND');
    }
  });

  it('多条报价：确认一条只让 acceptedCount +1，riskyCount 仍按非健康计', async () => {
    const a = await postQuote({ ...A4_INPUT, title: 'A' });
    await postQuote({ ...A4_INPUT, title: 'B' });
    const sa = await shareQuote(a.id);
    await request(app).post(`/api/share/${sa.slug}/accept`);
    const list = await request(app).get('/api/quotes');
    expect(list.body.stats).toMatchObject({ acceptedCount: 1, riskyCount: 2 });
    expect(list.body.quotes.find((q: Quote) => q.id === a.id).status).toBe('accepted');
    expect(list.body.quotes.find((q: Quote) => q.title === 'B').status).toBe('draft');
  });
});

// ---------------------------------------------------------------------------
// 模板
// ---------------------------------------------------------------------------

describe('GET /api/templates', () => {
  it('恰好 3 个，顺序固定，input 为完整合法 QuoteInput', async () => {
    const res = await request(app).get('/api/templates');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(['templates']);
    const templates = res.body.templates as Template[];
    expect(templates).toHaveLength(3);
    expect(templates.map((t) => t.id)).toEqual([
      'website-redesign',
      'mini-program-mvp',
      'brand-identity',
    ]);
    expect(templates.map((t) => t.name)).toEqual(['官网改版', '小程序 MVP', '品牌视觉']);
    for (const template of templates) {
      expect(Object.keys(template).sort()).toEqual(['description', 'id', 'input', 'name']);
      expect(typeof template.description).toBe('string');
      expect(template.description.length).toBeGreaterThan(0);
      expect(Object.keys(template.input).sort()).toEqual(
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

  it('website-redesign 保存后 metrics 等于 A4 夹具（1213484 / tight / 85）', async () => {
    const templates = (await request(app).get('/api/templates')).body.templates as Template[];
    const website = templates.find((t) => t.id === 'website-redesign')!;
    const res = await request(app).post('/api/quotes').send(website.input);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.title).toBe('官网改版报价');
    expect(res.body.metrics).toEqual(A4_METRICS);
  });

  it('另外两个模板也可直接保存并得到契约中的 metrics/等级', async () => {
    const templates = (await request(app).get('/api/templates')).body.templates as Template[];
    const mini = templates.find((t) => t.id === 'mini-program-mvp')!;
    const brand = templates.find((t) => t.id === 'brand-identity')!;

    const miniRes = await request(app).post('/api/quotes').send(mini.input);
    expect(miniRes.status).toBe(201);
    expect(miniRes.body.metrics).toMatchObject({
      totalCents: 6_000_000,
      takeHomeCents: 5_340_000,
      profitCents: 5_140_000,
      trueHourlyCents: 25_700,
      requiredTotalCents: 4_719_102,
      healthLevel: 'healthy',
      healthScore: 100,
    });

    const brandRes = await request(app).post('/api/quotes').send(brand.input);
    expect(brandRes.status).toBe(201);
    expect(brandRes.body.metrics).toMatchObject({
      totalCents: 500_000,
      takeHomeCents: 445_000,
      profitCents: 395_000,
      trueHourlyCents: 9_875,
      requiredTotalCents: 955_057,
      healthLevel: 'danger',
      healthScore: 49,
    });

    expect(countRows(db, 'quotes')).toBe(2);
    // 模板常量不落库：不随机生成额外 quote
    expect((await request(app).get('/api/quotes')).body.quotes).toHaveLength(2);
  });

  it('模板在代码内常量：多次 GET 内容一致，修改响应不影响下一次读取', async () => {
    const first = (await request(app).get('/api/templates')).body.templates as Template[];
    first[0]!.name = '被篡改';
    first[0]!.input.items[0]!.name = '被篡改';
    const second = (await request(app).get('/api/templates')).body.templates as Template[];
    expect(second[0]!.name).toBe('官网改版');
    expect(second[0]!.input.items[0]!.name).toBe('品牌官网设计与开发');
  });
});

// ---------------------------------------------------------------------------
// waitlist
// ---------------------------------------------------------------------------

describe('POST /api/pricing/waitlist', () => {
  it('新邮箱 201 joined；同邮箱（含大小写/空格差异）200 already_joined；DB 仅 1 行', async () => {
    const first = await request(app)
      .post('/api/pricing/waitlist')
      .send({ email: 'user@example.com' });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      status: 'joined',
      email: 'user@example.com',
      message: '已加入候补名单。',
    });
    expect(countRows(db, 'waitlist')).toBe(1);

    const same = await request(app)
      .post('/api/pricing/waitlist')
      .send({ email: 'user@example.com' });
    expect(same.status).toBe(200);
    expect(same.body).toEqual({
      status: 'already_joined',
      email: 'user@example.com',
      message: '这个邮箱已经在候补名单里了。',
    });
    expect(countRows(db, 'waitlist')).toBe(1);

    const mixed = await request(app)
      .post('/api/pricing/waitlist')
      .send({ email: '  User@Example.COM  ' });
    expect(mixed.status).toBe(200);
    expect(mixed.body).toEqual({
      status: 'already_joined',
      email: 'user@example.com',
      message: '这个邮箱已经在候补名单里了。',
    });
    expect(countRows(db, 'waitlist')).toBe(1);

    const other = await request(app)
      .post('/api/pricing/waitlist')
      .send({ email: 'another@example.org' });
    expect(other.status).toBe(201);
    expect(countRows(db, 'waitlist')).toBe(2);
  });

  it('非法/缺失邮箱 → 422 VALIDATION_ERROR + fields.email，不写入', async () => {
    const badEmails: unknown[] = [
      undefined,
      null,
      123,
      '',
      '   ',
      'not-an-email',
      'a@b',
      'a b@c.com',
      'a@@b.com',
      'a'.repeat(249) + '@b.com',
    ];
    for (const email of badEmails) {
      const body = email === undefined ? {} : { email };
      const res = await request(app).post('/api/pricing/waitlist').send(body as object);
      const error = expectError(res, 422, 'VALIDATION_ERROR');
      expect(error.fields, `email=${String(email)}`).toHaveProperty('email');
    }
    expect(countRows(db, 'waitlist')).toBe(0);
  });

  it('最大长度 254 的邮箱可加入', async () => {
    const email = `${'a'.repeat(248)}@b.com`; // 254
    expect(email).toHaveLength(254);
    const res = await request(app).post('/api/pricing/waitlist').send({ email });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('joined');
  });

  it('非对象 JSON body → 422；非法 JSON → 400 BAD_JSON', async () => {
    let res = await request(app)
      .post('/api/pricing/waitlist')
      .set('Content-Type', 'application/json')
      .send('[]');
    expect(expectError(res, 422, 'VALIDATION_ERROR').fields).toBeDefined();

    res = await request(app)
      .post('/api/pricing/waitlist')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expectError(res, 400, 'BAD_JSON');
  });

  it('重启后重复仍判重（SQLite UNIQUE 持久化）', async () => {
    await request(app).post('/api/pricing/waitlist').send({ email: 'persist@example.com' });
    restart();
    const again = await request(app)
      .post('/api/pricing/waitlist')
      .send({ email: 'PERSIST@Example.com' });
    expect(again.status).toBe(200);
    expect(again.body.status).toBe('already_joined');
    expect(again.body.email).toBe('persist@example.com');
    expect(countRows(db, 'waitlist')).toBe(1);
  });

  it('不暴露候补名单读取接口（GET → 404 NOT_FOUND）', async () => {
    expectError(await request(app).get('/api/pricing/waitlist'), 404, 'NOT_FOUND');
    expectError(await request(app).get('/api/pricing'), 404, 'NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
// 生产静态托管 + SPA fallback（dist/client 存在时）
// ---------------------------------------------------------------------------

describe('生产静态托管与 SPA fallback', () => {
  it('前端路由回退 index.html；静态资源正常；/api 永远 JSON 404 不被吞', async () => {
    const clientDir = join(tempDir, 'dist-client');
    mkdirSync(join(clientDir, 'assets'), { recursive: true });
    writeFileSync(join(clientDir, 'index.html'), '<!doctype html><div id="root">SPA</div>');
    writeFileSync(join(clientDir, 'assets', 'app.js'), 'console.log("app");');

    const prodApp = createApp(db, { clientDir });

    for (const path of ['/', '/app', '/app/new', '/app/quotes/12', '/q/some-slug']) {
      const res = await request(prodApp).get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('SPA');
    }

    const asset = await request(prodApp).get('/assets/app.js');
    expect(asset.status).toBe(200);
    expect(asset.text).toContain('console.log');

    const missingAsset = await request(prodApp).get('/assets/missing.js');
    expect(missingAsset.status).toBe(404);
    expect(missingAsset.text).not.toContain('SPA');

    const apiMissing = await request(prodApp).get('/api/nope');
    expectError(apiMissing, 404, 'NOT_FOUND');
    expect(apiMissing.text).not.toContain('SPA');

    const health = await request(prodApp).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);
  });
});
