# 「报价有底」架构与运行时契约 v1

> 状态：已冻结 v1（协调者 2026-12-16，task `20261216-quote-you-di`）  
> 配套契约：`contracts/api.md`（HTTP 形状、校验边界、公式与 A4 夹具）；`contracts/ux.md`、`contracts/design.md`（UI 口径）。  
> 相关 ADR：`.team/knowledge/decisions/ADR-001-stack-and-data.md`。

## 1. 一页结论

- **单体、单进程**：一个根 `package.json`；React + TypeScript + Vite 前端；Node 24 + TypeScript ESM + Express 5 后端；SQLite 用 Node 内置 `node:sqlite`（`DatabaseSync`），默认 `data/quote-you-di.sqlite`。
- 生产：`pnpm build` 产出 `dist/client`（Vite）与 `dist/server`（tsc），`pnpm start` 在 **8787** 提供 API + 前端。开发：Vite **5173** 代理 `/api` 到 8787。
- 前后端共用的唯一计算实现是 `shared/quote.ts`：校验、计算、健康度、建议、`fmtCny` 都在这里；后端用它在服务端重算并落库，前端用同一函数做实时预览。
- 金额只存整数「分」；比例只存整数 bps；工时存整数 centi-hour。派生 `metrics` 不落库，每次读取即时计算。
- 数据模型：`quotes` + `quote_items`（全量替换）+ `shares`（`quote_id UNIQUE`，slug 唯一）+ `waitlist` + `app_meta`。`Quote.status` 由 share 派生，不单独存列（见 6.3）。
- 公开分享页是显式白名单投影，绝不返回内部成本、目标时薪、利润、健康度等（见 `api.md` §4.8；实现必须用独立 `toPublicShare()`）。
- 无登录、无真实支付、无邮件、无上传、无多租户。默认只监听 `127.0.0.1`，是本地单用户产品。

## 2. 范围与非目标

**做**：`/`、`/app`、`/app/new`、`/app/quotes/:id`、`/q/:slug` 五个前端路由；报价 CRUD；A4 计算；4 档健康度与建议；3 个模板；分享 / 查看次数 / 客户确认；Pro 候补邮箱；health；SQLite 种子与重启持久化。

**不做**：账号/登录/权限/多租户；真实支付、发票、退款；发送邮件/短信；付费 AI、外部抓取；多语言；USD 自动换汇；分享撤销、slug 轮换、短链服务；分页/全文检索；图片上传。

## 3. 技术栈

| 层 | 选择 | 备注 |
|---|---|---|
| 运行时 | Node.js 24（本机 v24.23）+ pnpm | 全部 ESM（根 `"type":"module"`）；不用 CommonJS |
| 语言 | TypeScript 5.x，`strict: true` | 业务代码不用 `any`；共享代码同时被 Vite 与 Node 加载 |
| 前端 | React 19 + Vite + react-router-dom | Vite 用 `@vitejs/plugin-react`；不引 UI 框架/状态库；设计 token 来自 `design.md` |
| 后端 | Express 5（`express.json({ limit: '100kb' })`） | 不用 ORM；`node:sqlite` 的同步 `DatabaseSync` |
| 持久化 | Node 内置 `node:sqlite` | 不插 `better-sqlite3` / Prisma / Drizzle，零原生编译依赖 |
| 测试 | Vitest + Supertest | 计算单测 + `createApp` 路由测试；不依赖固定端口或外部网络 |
| 开发辅助 | tsx、concurrently | 仅 devDependencies |

少量运行时依赖是有意的：`react`、`react-dom`、`react-router-dom`、`express`。不要为了「架构感」再加 Tailwind/UI kit/状态库/GraphQL。

## 4. 目录与模块边界

```text
/
├── package.json              # 唯一根包；scripts 见 §5
├── pnpm-lock.yaml
├── tsconfig.base.json
├── tsconfig.app.json         # src + 前端类型
├── tsconfig.server.json      # server + shared（会 emit 到 dist）
├── tsconfig.test.json        # tests 的类型检查
├── tsconfig.node.json        # vite/vitest 配置文件的类型检查
├── vite.config.ts
├── vitest.config.ts
├── index.html                # Vite 入口
├── .env.example
├── .gitignore                # node_modules / dist / data/*.sqlite* / .env
├── data/                     # 运行时创建：quote-you-di.sqlite（gitignored）
├── shared/
│   ├── types.ts              # API DTO 类型（api.md §2）
│   ├── quote.ts              # 校验、computeQuoteMetrics、health、advice、fmtCny
│   └── templates.ts          # 3 个模板常量（不写库）
├── server/
│   ├── index.ts              # 唯一进程入口：读 env → openDb → migrate → seed → listen
│   ├── app.ts                # createApp(db) 工厂；路由装配、静态文件、错误中间件
│   ├── db.ts                 # openDb / PRAGMA / DDL / seedIfNeeded
│   ├── errors.ts             # ApiError + error handler
│   ├── repo.ts               # 参数化 SQL：quotes / items / shares / waitlist
│   ├── slug.ts               # randomBytes(16).toString('base64url')
│   └── routes/
│       ├── health.ts
│       ├── quotes.ts
│       ├── share.ts
│       ├── templates.ts
│       └── waitlist.ts
├── src/
│   ├── main.tsx / App.tsx    # BrowserRouter：/、/app、/app/new、/app/quotes/:id、/q/:slug
│   ├── pages/                # HomePage / WorkbenchPage / QuoteEditorPage / SharePage / NotFound
│   ├── components/
│   ├── lib/api.ts            # fetch 封装（相对 /api；解析 error.fields）
│   ├── lib/format.ts
│   ├── styles/               # 按 design.md 的 CSS 变量
│   └── **/*.test.ts(x)       # 前端测试可选
├── tests/
│   ├── quote.test.ts         # shared 纯函数、A4、边界
│   ├── api.test.ts           # Supertest + 临时 DB
│   └── seed.test.ts
└── .team/                    # 任务卡、契约、交付单（不写进产品运行路径）
```

依赖方向（必须单向）：

```text
src/** ──┐
         ├──> shared/**（纯 TS：不 import node:*、不 import React、不碰 DB）
server/** ┘
server/routes/* ──> server/repo.ts ──> server/db.ts（node:sqlite）
```

- `shared/quote.ts` 是公式和校验的**唯一**实现；前端不得复制公式，后端不得另写一套。前端实时预览、后端保存前重算、读取时回算都调它。
- `shared` 不读环境变量、无副作用、无 I/O，可在浏览器与 Node 直接 import。
- `server/routes` 只做 HTTP 解析/状态码；SQL 集中在 `server/repo.ts`；不把 SQL 写进 React 或 `shared`。
- 前端只能经 `src/lib/api.ts` 走 HTTP，不直接访问 SQLite。`api.ts` 负责 JSON、错误码与 `fields`。
- NodeNext 下相对 import 写 `.js` 后缀（如 `../shared/quote.js`，源文件仍是 `.ts`）；不要用 `@/` 之类的路径别名，保持两套加载器一致。

## 5. 根配置、命令、端口

`package.json` 必须有这些 scripts（验收按这些名字跑）：

```json
{
  "name": "quote-you-di",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "concurrently -k -n api,web -c green,cyan \"pnpm dev:server\" \"pnpm dev:web\"",
    "dev:server": "tsx watch server/index.ts",
    "dev:web": "vite --host 127.0.0.1 --port 5173",
    "build": "tsc -p tsconfig.server.json && vite build",
    "start": "node dist/server/index.js",
    "test": "vitest run",
    "typecheck": "tsc -p tsconfig.app.json --noEmit && tsc -p tsconfig.server.json --noEmit && tsc -p tsconfig.test.json --noEmit && tsc -p tsconfig.node.json --noEmit"
  }
}
```

- **dev/API 端口**：`8787`；**Vite dev**：`5173`（`strictPort: true`）。`HOST` 默认 `127.0.0.1`。
- `vite.config.ts`：`plugins: [react()]`，`server.proxy['/api'] = 'http://127.0.0.1:8787'`，`build.outDir = 'dist/client'`。
- `pnpm dev` 同时起 `tsx watch server/index.ts` 与 Vite；只用于开发。验收用 `pnpm build` → `pnpm start`，访问 `http://127.0.0.1:8787`。
- 生产服务器：`dist/server/index.js` 用 Express，先挂 `/api` 路由（JSON 404 也只在 `/api` 下），再 `express.static(dist/client)`，其余 GET 回退 `dist/client/index.html`（SPA fallback）。`/api/*` 不得被 SPA fallback 吃掉。
- `tsconfig.app.json`：`jsx: react-jsx`、DOM lib、`noEmit`；`tsconfig.server.json`：NodeNext、`rootDir: "."`、`outDir: "dist"`、include `server/**` 与 `shared/**`、exclude 测试，这样产物正是 `dist/server/index.js` 与 `dist/shared/*.js`。
- `tsconfig.test.json` 覆盖 `tests/**` 与 `shared/**`/`server/**` 类型；`tsconfig.node.json` 覆盖 `vite.config.ts`/`vitest.config.ts`。
- `.env.example` 与可覆盖 env：

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `8787` | Node 服务端口（`pnpm start` 也用它） |
| `HOST` | `127.0.0.1` | 不要默认 `0.0.0.0` |
| `DB_PATH` | `data/quote-you-di.sqlite` | 相对 `process.cwd()`；测试用临时路径或 `:memory:` |
| `SEED_DEMO` | `1` | `0` 关种子（测试可用）；见 §8 |

不要写死任何家目录或克隆绝对路径；数据路径从 env / cwd 取得。

## 6. SQLite 数据模型

### 6.1 打开方式与 PRAGMA

- `import { DatabaseSync } from 'node:sqlite'`；每进程一个连接。
- 打开后：`PRAGMA foreign_keys = ON;`；文件 DB 可设 `PRAGMA journal_mode = WAL;`。`DB_PATH=':memory:'` 时跳过文件相关步骤。
- 启动时 `mkdir` `DB_PATH` 的父目录（不存在才建）；启动时执行 `CREATE TABLE IF NOT EXISTS` 的 DDL（幂等）。
- 无 ORM、无迁移框架；所有 SQL 用参数绑定（`prepare().run/get/all`），不拼字符串。
- 时间文本由服务端用 `new Date().toISOString()` 写；DDL 不用 `CURRENT_TIMESTAMP` 默认值。

### 6.2 DDL（权威 schema）

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  discount_cents INTEGER NOT NULL CHECK (discount_cents >= 0),
  estimated_hours_centi INTEGER NOT NULL
    CHECK (estimated_hours_centi BETWEEN 1 AND 100000),   -- 0.01–1000.00h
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
  email TEXT PRIMARY KEY,           -- 已 trim + 小写
  created_at TEXT NOT NULL
);
```

补充约束（服务层 + 测试覆盖，DB CHECK 只兜底）：

- `quotes.title` 1–60；`quote_items.name` 1–40；`items` 1–50 条；`unit_price_cents ≤ 999,999,999`；`direct_cost_cents ≤ 999,999,999`；`target_hourly_cents` 100–1,000,000；`discount_cents < subtotalCents` 且 `subtotalCents ≤ 999,999,999`；`estimatedHours` 两位小数。完整表见 `api.md` §1.2。
- `quotes` **不存** derived metrics，也**不存** status：`subtotal`、`total`、税、平台费、可落袋、利润、真实时薪、利润率、健康度、建议等全部按 §3 的 `shared/quote.ts` 即时计算。
- `quote_items` 的数组顺序就是 `position ASC` 的顺序；写入时用 `position = 0..n-1`，无对外 item id。

### 6.3 状态与不变量

`Quote.status` 是派生值（见 `api.md` §2.1）：

```text
无 share 行                         → draft
share 有且 accepted_at IS NULL      → shared  （share.status = active）
share 有且 accepted_at IS NOT NULL  → accepted（share.status = accepted）
```

服务层在事务中维护：

| 操作 | 结果 / 约束 |
|---|---|
| `POST /api/quotes` | 插入 quotes + quote_items；无 share → draft |
| `PUT /api/quotes/:id` | 先读 share 判状态；accepted → 409 `QUOTE_ACCEPTED`；否则删旧 items 后插入新 items，保留 share 行（slug/viewCount/accepted_at 不变），更新 `quotes.updated_at` |
| `POST /api/quotes/:id/share` | 无 share 时插入（slug、view_count=0、accepted_at NULL），返回 201；已有则原样返回 200（幂等，不换 slug） |
| `GET /api/share/:slug` | 读到的同时 `UPDATE shares SET view_count = view_count + 1 WHERE slug = ?`（原子）；未知 slug 无副作用，404 |
| `POST /api/share/:slug/accept` | `accepted_at IS NULL` 时更新为 now；重复调用不改 `accepted_at`；quote.updated_at 可更新；不增加 viewCount |
| `DELETE /api/quotes/:id` | 外键 ON DELETE CASCADE 删 items 与 share；任何 status 都允许；204 |

- `shares.quote_id UNIQUE` 保证一报价最多一条 share；`shares.slug UNIQUE` 冲突时重新生成。
- 所有多语句变更（创建/替换 items、share 写入、accept、delete）用 `BEGIN IMMEDIATE … COMMIT` 包住；失败回滚。
- 两个读路径不得写库（除 `GET /api/share/:slug` 的 view_count 自增）。

## 7. HTTP 与错误处理结构

- `server/app.ts` 导出 `createApp(db)`（或等价工厂）；**所有路由** 挂 `/api`。测试用 Supertest 直接打 app，不监听 8787。
- 统一错误：`server/errors.ts` 的 `ApiError`（`status`, `code`, `message`, `fields?`）；兜底 error middleware 输出 `api.md` §1.3 的 `{ error: { code, message, fields? } }`，绝不把 stack 写给客户端。
- `express.json({ limit: '100kb' })` 的解析错误分别映射 `BAD_JSON`（400）/`PAYLOAD_TOO_LARGE`（413）；带 body 的 JSON 接口检查 `Content-Type`（415）。
- 未知 `/api` 路径 → JSON 404 `NOT_FOUND`，不落入 SPA index.html（SPA fallback 只挂 `/api` 之后）。
- 响应头 `Content-Type: application/json; charset=utf-8`；`204` 不写 body。
- 日志：stdout/stderr 一行式（不打印 waitlist 邮箱/全量请求体）；不引入日志库。
- 请求校验、计算、错误码、DTO 字段以 `api.md` 为准；本文只约定结构。

## 8. 种子、初始化与持久化

### 8.1 启动顺序

1. 读 env（§5）。
2. 建数据目录（非 `:memory:`）。
3. `openDb` → `PRAGMA foreign_keys=ON` / WAL → 幂等 DDL。
4. 若 `SEED_DEMO !== '0'` 且 `app_meta` 无 `seed_version`：在事务里、仅当 `quotes` 为空时插入下方 4 条 seed 并设置 `app_meta('seed_version','1')`；有用户数据则不插（但仍写标记或跳过由实现决定，不能重复插）。
5. `createApp(db)` → `listen(PORT, HOST)`。
6. `SIGINT`/`SIGTERM` 时关闭 server 与 db。

种子记录只在首次初始化出现；重启不重复插，也不覆盖用户编辑/删除。`SEED_DEMO=0` 时完全跳过；测试可 `DB_PATH` 指向临时文件并用同一 DDL/`createApp`。

### 8.2 种子夹具（必须与模板一致）

四条 seed 的 `QuoteInput` 如下；`created_at`/`updated_at` 可用固定 ISO（如 `2026-12-16T15:00:00.000Z`）；`shares.slug` 仍必须走随机 slug 生成器（不得硬编码可猜 slug）。

| # | title | input | 预期等级 |
|---|---|---|---|
| 1 | `官网改版报价` | **= 模板 `website-redesign`.input**（A4 夹具）；share 为 active，`view_count=12` | tight（score 85） |
| 2 | `小程序 MVP 报价` | **= 模板 `mini-program-mvp`.input**；share 为 accepted，`view_count=3`，`accepted_at="2026-12-16T15:00:00.000Z"` | healthy（100） |
| 3 | `品牌视觉报价` | **= 模板 `brand-identity`.input**；无 share | danger（49） |
| 4 | `活动落地页报价` | `items=[{"name":"活动落地页设计与开发","quantity":1,"unitPriceCents":120000}]`，`discountCents=10000`，`estimatedHours=10`，`directCostCents=100000`，`taxRateBps=600`，`platformFeeRateBps=500`，`targetHourlyCents=20000`；无 share | loss（0） |

模板的 `input` 全文见 `api.md` §4.10。预期可核对（全为整数分）：

| # | totalCents | takeHomeCents | profitCents | trueHourlyCents | profitMarginBps | requiredTotalCents | healthLevel | healthScore |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| 1 | 1050000 | 934500 | 854500 | 17090 | 8138 | 1213484 | tight | 85 |
| 2 | 6000000 | 5340000 | 5140000 | 25700 | 8567 | 4719102 | healthy | 100 |
| 3 | 500000 | 445000 | 395000 | 9875 | 7900 | 955057 | danger | 49 |
| 4 | 110000 | 97900 | -2100 | -210 | -191 | 337079 | loss | 0 |

因此 `GET /api/quotes` 的 seed 统计应为：`totalQuoteCents=7660000`、`averageTrueHourlyCents=13114`、`riskyCount=3`、`acceptedCount=1`（`sum(trueHourly)=52455`，`52455/4=13113.75` → 13114）。这条正好覆盖 4 个健康度等级和「已确认数」。

模板本身在 `shared/templates.ts` 里是静态常量，不写 SQLite；种子 1–3 的 input 必须与模板同一份对象/数据，避免两处漂移。

## 9. 分享 slug、隐私与信任边界

- slug：`crypto.randomBytes(16).toString('base64url')` → 22 字符 `[A-Za-z0-9_-]`，128 bit；UNIQUE；不用 id、UUID 可枚举段、可猜词。只在 `POST /api/quotes/:id/share` 首次插入时生成；后续幂等。
- 公开读取 `GET /api/share/:slug` 与接受 `POST /api/share/:slug/accept` 无鉴权；**持有链接即可访问/确认**，这是本期业务模型，不当作漏洞掩盖。`/api/quotes*` 也无鉴权，必须保持本地 loopback 使用。
- 公开响应使用独立 `toPublicShare()` 白名单：`status`、`title`、`items[]{name,quantity,unitPriceCents,lineTotalCents}`、`discountCents`、`totalCents`、`acceptedAt`（未确认为 `null`）。不得 `...quote` 或返回 `metrics`。单测必须断言公开 JSON 的全部键集合，而不只是抽查。
- 不暴露：`estimatedHours`、`directCostCents`、`taxRateBps`、`platformFeeRateBps`、`targetHourlyCents`、`profitCents`、`takeHomeCents`、`trueHourlyCents`、`profitMarginBps`、`targetProfitCents`、`requiredTotalCents`、`gapToTargetCents`、`healthLevel`、`healthScore`、`advice`、`viewCount`。
- 未知/非法 slug 一律 `404 SHARE_NOT_FOUND`，不区分；不返回 share 内部 id。
- 不做分享撤销/过期/slug 轮换；MVP 的「客户确认」是公开无鉴权的一键确认，接受这一可被链接持有者确认的边界。错误日志不打完整 slug、不打邮箱。
- `GET /api/quotes*` 含内部成本/时薪，属于本地数据；README/UI 不得宣称可安全公网部署。若未来公网化，先补鉴权与限流（见 ADR 复核条件）。

## 10. 前端、计算复用与路由

- `src/lib/api.ts`：`fetch('/api/...')` 封装；非 2xx 解析 `error.code/message/fields`，422 时把 `fields` 交回 `QuoteEditorPage` 做字段级展示。
- `QuoteEditorPage`（`/app/new`、`/app/quotes/:id`）：表单仅存原始输入（元/百分比由输入换算成 cents/bps）；任何改动调 `shared/quote.ts` 的 `computeQuoteMetrics` 实时预览，保存时向服务端 POST/PUT 并以服务端返回的 `metrics` 覆盖预览（服务端为最终权威）。
- `SharePage`（`/q/:slug`）：只调用 `GET /api/share/:slug` 与 `POST /api/share/:slug/accept`；只渲染 `PublicShare` 字段，不请求 `/api/quotes/:id`。确认后本地 `status=accepted`，重复点击幂等。`GET` 会让 viewCount+1，避免在 `useEffect` 里重复触发多次（React StrictMode 注意）。
- 模板页/新建页：`GET /api/templates` 后把 `input` 填进表单；保存即可（`input` 已通过 `api.md` 校验，website-redesign 必得 A4）。
- 工作台列表用 `GET /api/quotes` 的 `quotes` 与 `stats`；统计口径见 `api.md` §4.2，不在前端另写公式。
- 所有路由由客户端 `BrowserRouter` 管；服务端只做 SPA fallback。`/q/:slug` 的 API 请求仍走 `/api/share/:slug`。

## 11. 测试与验收

- `tests/quote.test.ts`：纯函数 A4（api.md §5）、四档边界（50%/100% 恰好、±1 分）、`healthScore` floor、`requiredTotalCents` 的 ceil 与逐分校准、`fmtCny`、校验边界表。
- `tests/api.test.ts`：用临时 DB 的 `createApp(db)` + Supertest；覆盖 `api.md` §6 的 8 项（CRUD、A4、状态机、幂等、隐私白名单、viewCount、waitlist、health）。用 `DB_PATH=:memory:` 或临时文件，不碰 `data/quote-you-di.sqlite`。
- `tests/seed.test.ts`：空库 + 默认 seed → 4 条、统计为 7660000/13114/3/1；再次 init 不重复。
- 验收命令：`pnpm test`、`pnpm typecheck`、`pnpm build`、`pnpm start` 后 `curl http://127.0.0.1:8787/api/health`；页面 390/1440 截图由协调者按 task A10。
- 写作用域提醒：`server/**`、`shared/**`、根配置由后端/前端协商；`shared/quote.ts` 的公式如有改动必须同步两边并跑 A4。契约冻结后，发现不一致先报告、不自行改口径。

## 12. 风险、代价与未决

- `node:sqlite` 是 Node 24 内置（本项目接受）；若部署到更旧 Node 会失败。需要迁移时改 `db.ts` 即可，schema 不变。
- 无迁移框架：只能 `CREATE TABLE IF NOT EXISTS`；以后加列要手写 `ALTER TABLE` 或版本化迁移，当前单 night MVP 可接受。
- 无鉴权 + 公开 accept 是产品边界，不是安全方案；仅在本地/可信演示使用。公网化前需 auth、速率限制、分享过期。
- 不存 derived metrics 意味着公式变化会影响历史报价的显示（这是有意的「唯一口径」）。若以后要留存历史口径，应加 `formula_version`，本版故意不做。
- 大列表全量 `GET /api/quotes`、无分页；预计 < 10^3 条，够本地使用。
- 未定义分享撤销；若产品需要「让旧链接失效」需新增 share 状态/接口并更新 §6.3。
- 精确的逐分校准规则见 `api.md` §3.3；实现不得用 `toFixed` 改口径。若契约与实现冲突，以 `api.md` 为准并上报协调者。
