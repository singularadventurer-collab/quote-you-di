#!/usr/bin/env node
/**
 * 报价有底 — 商业化口径只读复算脚本（Node 24+，无第三方依赖）
 *
 * 用途：
 *   1) 回本线 ~¥100 下，不同 Pro 价格 / 手续费假设所需付费单数
 *   2) 访客→付费 直接换算与三步漏斗情景（全部是假设，不是实测）
 *   3) 小样本 7 天实验的 Wilson 95% 区间
 *   4) 种子数据口径 sanity check（演示夹具，不能当作需求证据）
 *   5) 可选：只读本机 SQLite / GET /api/quotes，复算真实统计
 *
 * 用法（只读，不修改任何数据）：
 *   node scripts/business-economics.mjs
 *   node scripts/business-economics.mjs --db data/quote-you-di.sqlite
 *   node scripts/business-economics.mjs --api http://127.0.0.1:8787
 *   node scripts/business-economics.mjs --db /tmp/qy-seed.sqlite --api http://127.0.0.1:8899
 *
 * 注意：--db 只执行 SELECT；只输出 waitlist 行数，不打印邮箱。请先停掉写入服务再读 DB。
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const COST_YUAN = 100; // 回本线（规划假设，不是审计成本）
const PRICES = [
  { label: 'Pro 月付', price: 29, unit: '月' },
  { label: 'Pro 年付', price: 199, unit: '年' },
  { label: '测试月付', price: 19, unit: '月' },
];
const FEES = [0, 0.01, 0.03]; // 支付/渠道手续费假设
const DIRECT_CONVERSIONS = [0.005, 0.01, 0.02, 0.05];
const FUNNEL = [
  { name: '保守', c1: 0.1, c2: 0.1, c3: 0.05 },
  { name: '基准', c1: 0.2, c2: 0.2, c3: 0.1 },
  { name: '乐观', c1: 0.3, c2: 0.25, c3: 0.2 },
];
// 契约中的种子夹具（contracts/ux.md §4.6 / api.md §4.9；4 条均为演示数据）
const SEED = {
  quotes: 4,
  totalQuoteCents: 7660000,
  averageTrueHourlyCents: 13114,
  trueHourlyCents: [17090, 25700, 9875, -210], // 官网改版 / 小程序 / 品牌视觉 / 活动落地页
  healthy: 1, // 仅 小程序 MVP 为 healthy
  riskyCount: 3,
  acceptedCount: 1,
  shareViewCount: 15, // 12 + 3
  waitlist: 0,
};

function parseArgs(argv) {
  const out = { db: null, api: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--db') out.db = argv[++i];
    else if (argv[i] === '--api') out.api = argv[++i];
    else if (argv[i] === '--help' || argv[i] === '-h') out.help = true;
  }
  return out;
}

function wilson(k, n, z = 1.959963984540054) {
  if (n <= 0) return null;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

function pct(x, digits = 1) {
  return `${(x * 100).toFixed(digits)}%`;
}

function section(title) {
  console.log(`\n=== ${title} ===`);
}

function printAssumptions() {
  section('0) 口径与假设（全部是规划假设，不是实测）');
  console.log(`- 回本线：¥${COST_YUAN}（用户口径；DSH 余额快照 ¥83.05@23:22 / ¥85.04 更早，余额≠成本流水）`);
  console.log('- 价格：Free ¥0；Pro ¥29/月 或 ¥199/年（年付约 5.7 折，折合 ¥16.58/月）；测试档 ¥19/月');
  console.log('- 手续费 f：0% / 1% / 3%；未计服务器、域名、设计、开发时间与获客成本');
  console.log('- 访客→付费所有转化率均为假设，尚无真实埋点；种子 4 条报价为演示夹具');
}

function printPayback() {
  section('1) 回本线 ¥100：需要多少付费单（n = ceil(100 / (P × (1 − f)))）');
  for (const p of PRICES) {
    const cells = FEES.map((f) => {
      const n = Math.ceil(COST_YUAN / (p.price * (1 - f)));
      const net = n * p.price * (1 - f);
      return `f=${(f * 100).toFixed(0)}% → ${n} 单（净 ¥${net.toFixed(2)}）`;
    });
    console.log(`- ${p.label} ¥${p.price}/${p.unit}（毛收入 ¥${p.price}）: ${cells.join(' | ')}`);
  }
  console.log('  读法：年付档 1 单即可覆盖 ¥100；月付档需 4 单（¥116 毛收入）。');
}

function printVisitors() {
  const monthlyPayers = Math.ceil(COST_YUAN / 29);
  const annualPayers = Math.ceil(COST_YUAN / 199);
  section('2) 访客 → 付费直接换算（V = ceil(N / c)，N：月付 4 单 / 年付 1 单）');
  console.log('访客→付费 c | 4 单月付所需访客 | 1 单年付所需访客');
  for (const c of DIRECT_CONVERSIONS) {
    console.log(`${pct(c)} | ${Math.ceil(monthlyPayers / c)} | ${Math.ceil(annualPayers / c)}`);
  }
  section('3) 三步漏斗假设：V×c1(体检)×c2(候补)×c3(付费)（尚无实测）');
  console.log('情景 | c1 | c2 | c3 | 访客→付费 | 4 单月付访客 | 1 单年付访客');
  for (const s of FUNNEL) {
    const c = s.c1 * s.c2 * s.c3;
    console.log(
      `${s.name} | ${pct(s.c1, 0)} | ${pct(s.c2, 0)} | ${pct(s.c3, 0)} | ${pct(c, 2)} | ` +
        `${Math.ceil(monthlyPayers / c)} | ${Math.ceil(annualPayers / c)}`,
    );
  }
}

function printWilson() {
  section('4) 7 天实验的 95% Wilson 区间（观察值 → 可以/不可以宣称什么）');
  for (const [k, n] of [[0, 200], [1, 100], [4, 100], [1, 200], [4, 200], [8, 200], [40, 200]]) {
    const ci = wilson(k, n);
    console.log(`${k}/${n} = ${pct(k / n)} → 95% CI ${pct(ci[0])}–${pct(ci[1])}`);
  }
  console.log('  读法：n=200 的 2% 观察值区间很宽，只能作为方向性信号，不能宣称转化率已稳定。');
}

function printSeedSanity() {
  section('5) 种子口径 sanity check（演示夹具，非真实需求证据）');
  const sumHourly = SEED.trueHourlyCents.reduce((a, b) => a + b, 0);
  const avg = Math.round(sumHourly / SEED.quotes); // 正数 half-up
  const risky = SEED.quotes - SEED.healthy;
  const checks = [
    [`quotes = ${SEED.quotes}`, SEED.quotes === 4],
    [`totalQuoteCents = ${SEED.totalQuoteCents}`, SEED.totalQuoteCents === 7660000],
    [`averageTrueHourlyCents = round_half_up(${sumHourly}/${SEED.quotes}) = ${avg}`, avg === SEED.averageTrueHourlyCents],
    [`riskyCount = quotes − healthy = ${risky}`, risky === SEED.riskyCount],
    [`acceptedCount = ${SEED.acceptedCount}`, SEED.acceptedCount === 1],
    [`share view_count 合计 = ${SEED.shareViewCount} (12 + 3)`, SEED.shareViewCount === 15],
    [`waitlist 种子行数 = ${SEED.waitlist}`, SEED.waitlist === 0],
  ];
  for (const [label, ok] of checks) console.log(`${ok ? '[OK]' : '[FAIL]'} ${label}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  console.log('  注意：4 条种子是演示夹具，不能当作访客、成交、留存或收入；真实项目当前 waitlist=0。');
}

async function printDb(dbArg) {
  section('6) 只读数据库体检（--db）');
  const abs = resolve(process.cwd(), dbArg);
  if (!existsSync(abs)) {
    console.error(`[FAIL] 找不到数据库：${abs}`);
    process.exitCode = 1;
    return;
  }
  console.log(`path: ${abs}`);
  let db;
  try {
    db = new DatabaseSync(abs, { readOnly: true });
  } catch (err) {
    console.error(`[FAIL] 只读打开失败（请先停掉正在写的服务）：${err.message}`);
    process.exitCode = 1;
    return;
  }
  try {
    const count = (table) => Number(db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c);
    const counts = { quotes: count('quotes'), quote_items: count('quote_items'), shares: count('shares'), waitlist: count('waitlist') };
    console.log(`行数：${JSON.stringify(counts)}`);
    const shareAgg = db
      .prepare('SELECT COALESCE(SUM(view_count), 0) AS views, COALESCE(SUM(CASE WHEN accepted_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS accepted FROM shares')
      .get();
    console.log(`share view_count 合计：${Number(shareAgg.views)}；accepted shares：${Number(shareAgg.accepted)}`);
    console.log(`waitlist 行数：${counts.waitlist}（仅计数，不输出邮箱）`);

    // 用构建产物 dist/shared/quote.js 从原始表复算指标（若已 pnpm build）
    const distQuote = resolve(process.cwd(), 'dist/shared/quote.js');
    if (!existsSync(distQuote)) {
      console.log('dist/shared/quote.js 不存在，跳过指标复算（先 pnpm build）。');
      return;
    }
    const { computeQuoteMetrics, computeQuoteStats } = await import(pathToFileURL(distQuote).href);
    const qrows = db
      .prepare(
        'SELECT id, title, discount_cents, estimated_hours_centi, direct_cost_cents, tax_rate_bps, platform_fee_rate_bps, target_hourly_cents FROM quotes ORDER BY id',
      )
      .all();
    const itemStmt = db.prepare('SELECT name, quantity, unit_price_cents FROM quote_items WHERE quote_id = ? ORDER BY position');
    const shareStmt = db.prepare('SELECT accepted_at FROM shares WHERE quote_id = ?');
    const quotes = qrows.map((r) => {
      const input = {
        title: r.title,
        items: itemStmt.all(r.id).map((it) => ({
          name: it.name,
          quantity: Number(it.quantity),
          unitPriceCents: Number(it.unit_price_cents),
        })),
        discountCents: Number(r.discount_cents),
        estimatedHours: Number(r.estimated_hours_centi) / 100,
        directCostCents: Number(r.direct_cost_cents),
        taxRateBps: Number(r.tax_rate_bps),
        platformFeeRateBps: Number(r.platform_fee_rate_bps),
        targetHourlyCents: Number(r.target_hourly_cents),
      };
      const metrics = computeQuoteMetrics(input);
      const share = shareStmt.get(r.id);
      const status = share === undefined ? 'draft' : share.accepted_at === null ? 'shared' : 'accepted';
      return { metrics, status };
    });
    const stats = computeQuoteStats(quotes);
    console.log(`DB 复算 stats：${JSON.stringify(stats)}`);
    console.log(
      `DB 复算逐条：${quotes.map((q, i) => `#${i + 1} ${q.metrics.healthLevel}/${q.metrics.trueHourlyCents}/${q.status}`).join(' | ')}`,
    );
    console.log('注意：以上若为种子数据，只是口径校验，不是真实需求。');
  } finally {
    db.close();
  }
}

async function printApi(apiArg) {
  section('7) 只读 API 体检（--api）');
  const base = apiArg.replace(/\/$/, '');
  try {
    const res = await fetch(`${base}/api/quotes`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    console.log(`GET ${base}/api/quotes → quotes=${body.quotes.length}`);
    console.log(`stats=${JSON.stringify(body.stats)}`);
    const viewSum = body.quotes.reduce((a, q) => a + (q.share?.viewCount ?? 0), 0);
    const statuses = body.quotes.reduce((acc, q) => ((acc[q.status] = (acc[q.status] ?? 0) + 1), acc), {});
    console.log(`share viewCount 合计=${viewSum}；status 分布=${JSON.stringify(statuses)}`);
  } catch (err) {
    console.error(`[FAIL] 读取 API 失败：${err.message}`);
    process.exitCode = 1;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('用法: node scripts/business-economics.mjs [--db <sqlite>] [--api <baseUrl>]');
    return;
  }
  printAssumptions();
  printPayback();
  printVisitors();
  printWilson();
  printSeedSanity();
  if (args.db) await printDb(args.db);
  else if (existsSync(resolve(process.cwd(), 'data/quote-you-di.sqlite'))) {
    console.log('\n发现 data/quote-you-di.sqlite；加 --db data/quote-you-di.sqlite 可做只读体检。');
  } else {
    console.log('\n未发现 data/quote-you-di.sqlite（当前没有真实运行数据；种子演示库请用 --db 指定）。');
  }
  if (args.api) await printApi(args.api);
}

await main();
