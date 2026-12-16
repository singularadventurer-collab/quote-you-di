# 后端交付单 — 20261216-quote-you-di

- 结论：**done**
- 日期：2026-12-16
- 共享任务：`task-4`（claimed → completed）
- 角色：backend（服务端 + shared 计算引擎 owner）
- 契约：遵循冻结的 `contracts/api.md` v1 与 `contracts/architecture.md` v1；**无契约变更**。

## 1. 产出

### 根配置

| 文件 | 说明 |
|---|---|
| `package.json` | 根包 `quote-you-di@0.1.0`、`"type":"module"`、契约要求的全部 scripts（`dev/dev:server/dev:web/build/start/test/typecheck`）；依赖含后端 + 前端（react 19 / react-dom 19 / react-router-dom 7 / express 5）与测试工具（vitest 5 / supertest 7 / jsdom / testing-library）。 |
| `pnpm-lock.yaml` | `pnpm install` 生成；`pnpm install --frozen-lockfile` 通过。 |
| `pnpm-workspace.yaml` | **新增根配置**：pnpm 12 用 `allowBuilds: { esbuild: true }` 批准 esbuild 的 postinstall（pnpm 12 不再读 package.json 的 `pnpm` 字段；不批准则 `ERR_PNPM_IGNORED_BUILDS`）。只有该设置、无 packages，不改变单包结构。 |
| `tsconfig.base.json` / `tsconfig.server.json`（NodeNext，`rootDir:"."`，`outDir:"dist"`）/ `tsconfig.app.json`（src，Bundler，react-jsx，noEmit）/ `tsconfig.test.json` / `tsconfig.node.json` | 与 architecture §4/§5 一致。 |
| `vite.config.ts` | react 插件；`127.0.0.1:5173`、`strictPort`、`/api → http://127.0.0.1:8787`；`build.outDir = dist/client`。 |
| `vitest.config.ts` | Vitest projects：`server`（node，`tests/**/*.test.ts`）与 `client`（jsdom，`src/**/*.test.{ts,tsx}`）；根 `plugins: [react()]`。**未自动 setup jest-dom**，前端测试若用其 matcher 请在测试/setup 中 `import '@testing-library/jest-dom/vitest'`。 |
| `.gitignore` | `node_modules/`、`dist/`、`data/*.sqlite*`、`.env*` 等；数据文件不入库。 |
| `.env.example` | `PORT` / `HOST` / `DB_PATH` / `SEED_DEMO` 默认值说明。 |

依赖版本：express 5.3.0、react 19.3.1、react-dom 19.3.1、react-router-dom 7.18.7；dev：typescript 5.9.3、vite 7.3.8、@vitejs/plugin-react 5.2.0、vitest 5.1.2、supertest 7.3.2、tsx 4.23.16、concurrently 10.1.0、jsdom 31.3.0、@testing-library/{react 16.3.3, jest-dom 8.0.0, user-event 14.6.15}。

### shared/**（唯一计算/校验/文案来源；纯 TS、无 I/O、无 node:*）

- `shared/types.ts` — API DTO 类型（`QuoteInput` / `QuoteItem` / `QuoteMetrics` / `ShareInfo` / `Quote` / `PublicShare` / `QuoteStats` / `Template` / `Advice` / 校验结果等），与 `api.md` §2 对应。
- `shared/quote.ts` — 单源实现：
  - `computeQuoteMetrics(input): QuoteMetrics`（A4、四档、score、requiredTotal 的 ceil+逐分校准、advice）；
  - `validateQuoteInput(input)` → `{ ok:true, value } | { ok:false, fields }`（trim title / item.name、忽略未知字段、字段级 JSON path 错误）；
  - `fmtCny`、`halfUp`、`halfUpSigned`（避免 -0）、`ceilDiv`、`LIMITS`、`computeQuoteStats`、`validateWaitlistInput`；
  - advice 5 类模板逐字对齐 api.md §3.4；`healthScore` floor；达标判定始终用未舍入整数。
- `shared/templates.ts` — `TEMPLATES`（固定顺序 website-redesign / mini-program-mvp / brand-identity，input 与 §4.10 一致，website-redesign = A4 金额夹具）、`listTemplates()`（深拷贝）、`getTemplateById`、`cloneQuoteInput`、`TEMPLATE_IDS`。

**给前端/QA 的导入提示**：按 NodeNext 约定写 `.js` 后缀（如 `import { computeQuoteMetrics } from '../shared/quote.js'`；Vite 可解析到 `.ts`）。`validateQuoteInput` 返回判别联合；`computeQuoteMetrics` 入参是已校验的 `QuoteInput`。

### server/**（Express 5 + `node:sqlite`）

- `server/index.ts` — 唯一入口：可选加载 `.env`（已存在 env 优先）→ 读 `PORT`(8787)/`HOST`(127.0.0.1)/`DB_PATH`(data/quote-you-di.sqlite)/`SEED_DEMO`(1) → `openDb` → `seedIfNeeded` → `createApp` → `listen`；`SIGINT/SIGTERM` 关闭 server 与 db；启动/关闭日志一行式。
- `server/app.ts` — `createApp(db, { clientDir? })` 工厂：先挂全部 `/api` 路由 → `/api` 兜底 JSON 404 `NOT_FOUND` → 若 `dist/client/index.html` 存在则 `express.static` + SPA fallback（带扩展名缺失资源不回落 index）→ 统一 error middleware。测试不监听端口。
- `server/db.ts` — `openDb`（建父目录、`foreign_keys=ON`、文件 DB `journal_mode=WAL`、幂等 DDL）、`migrate`、`DDL`（与 architecture §6.2 一致）、`seedIfNeeded`、`buildSeedSpecs`、`LANDING_PAGE_SEED_INPUT`、`SEED_TIMESTAMP`。
- `server/repo.ts` — 全部参数化 SQL + 事务边界（`BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`）；`listQuotes/getQuote/getQuoteStatus/createQuote/replaceQuote/deleteQuote/shareQuote/readPublicShare/acceptShare/addWaitlist`；**独立 `toPublicShare()` 白名单投影**（顶层 6 字段、item 4 字段）；`pingDb`；`countRows` 等测试辅助。
- `server/slug.ts` — `generateSlug()` = `randomBytes(16).toString('base64url')`（22 位 `[A-Za-z0-9_-]`）、`generateUniqueSlug` 冲突重试。
- `server/errors.ts` — `ApiError(status, code, message, fields?)`、错误工厂、`apiErrorHandler`（BAD_JSON 400 / PAYLOAD_TOO_LARGE 413 / 415 / 422 / 404 / 409 / 500 / 503；500 不返回堆栈；日志不打邮箱/完整 slug/请求体）。
- `server/http.ts` — 额外小工具：`requireJson`（415）、`jsonBody`（`express.json({limit:'100kb', strict:false})`，只挂在需要 body 的 3 个写路由上，accept 等「忽略 body」端点不解析）、`parseQuoteId`。
- `server/routes/health.ts` — `GET /api/health`：DB ping；200 `{ok:true,db:'ok',version}`（version 读根 package.json，源码/dist 均可用）；失败 503 `DB_UNAVAILABLE`。
- `server/routes/quotes.ts` — GET 列表+stats、POST（201+Location）、GET :id、PUT、DELETE(204)、POST :id/share（201/200 幂等）。
- `server/routes/share.ts` — GET 公开分享（viewCount 原子 +1）、POST accept（幂等 200）。
- `server/routes/templates.ts` — GET 3 个模板。
- `server/routes/waitlist.ts` — POST 候补（201 joined / 200 already_joined）。

### tests/**（自己编写，仅 tests/ 三个文件）

- `tests/quote.test.ts` — 53 tests：A4 全部字段精确、模板、四档 ±1 分、50% 恰好归 tight、healthScore floor、未舍入判定（199,999 分时薪展示舍入为 20,000 但仍 tight）、requiredTotal 的 ceil + 逐分校准（277151 → 277152 实例）、fmtCny、halfUp/ceilDiv、advice 顺序与条件、校验边界全表、stats、waitlist 校验。
- `tests/api.test.ts` — 54 tests：health 200/503、未知 API、500 形状、A4 POST/GET/list/stats/重启、校验（422/400/413/415/非对象 body/多字段/嵌套 path/失败不落库）、PUT 整份替换/原样回写/校验失败/shared 保留 share/accepted 409、DELETE 级联、share 幂等/随机 slug/viewCount、公开白名单键集合精确+禁止字段全扫、accept 幂等/重启/忽略 body、模板、waitlist、静态托管+SPA fallback。
- `tests/seed.test.ts` — 15 tests：首次 4 条（5 items、2 shares、marker=1）、重复 seed 0 插入、重启不重复、四条 metrics/等级/分享状态/顺序、seed 统计 7660000/13114/3/1、用户编辑/删除不被覆盖或复活、已有数据不插种、SEED_DEMO 开关行为、slug 随机（两次独立 DB 不同）、模板同源。

## 2. 关键证据（命令 + 输出）

### 2.1 测试：`pnpm test`

```
$ pnpm test
 ✓ |server| tests/quote.test.ts (53 tests)
 ✓ |server| tests/seed.test.ts (15 tests)
 ✓ |server| tests/api.test.ts (54 tests)

 Test Files  3 passed (3)
      Tests  122 passed (122)
```

覆盖 api.md §6 全部 8 组：A4 精确（quote + API + seed）；四档边界 ±1 分；校验；share slug/viewCount/公开白名单（顶层+item 键集合精确、26 个禁止键扫描）；accept 幂等/已 confirmed PUT 409/重启仍在；模板；waitlist；health 200/503。A4 期望对象逐字复制自 api.md §5，不从实现反推。

### 2.2 类型检查

```
$ pnpm exec tsc -p tsconfig.server.json --noEmit     # 退出 0，无输出
$ pnpm exec tsc -p tsconfig.test.json --noEmit       # 退出 0，无输出
$ pnpm exec tsc -p tsconfig.node.json --noEmit       # 退出 0，无输出
$ pnpm exec tsc -p tsconfig.server.json              # 退出 0，产出 dist/server/index.js、dist/server/routes/*.js、dist/shared/*.js
```

> 未在交付时运行完整 `pnpm build` / `pnpm typecheck`：它们还包含 `vite build`（需要 index.html/src）与 `tsconfig.app.json`（需要 src/**），属前端交付范围；前端落地后由协调者/前端跑完整门禁。

### 2.3 独立 curl 冒烟（临时端口 + /tmp 临时 DB，已清理）

方式：`PORT` 动态取空闲端口（当次 64462）、`DB_PATH=/tmp/quote-you-di-smoke-qTdMkF/smoke.sqlite`、`SEED_DEMO=1`，运行 **构建产物** `node dist/server/index.js`（非 tsx）；全部用 `curl` 发请求、Node `assert` 校验响应。已确认 `/tmp/quote-you-di-smoke-*` 无残留。

| 步骤 | 结果 |
|---|---|
| `GET /api/health` | 200 `{"ok":true,"db":"ok","version":"0.1.0"}` |
| `GET /api/quotes`（种子） | 200；4 条；`stats={"totalQuoteCents":7660000,"averageTrueHourlyCents":13114,"riskyCount":3,"acceptedCount":1}` |
| `POST /api/quotes`（A4 夹具） | 201；id=5；metrics 与 api.md §5 **deepStrictEqual**：total 1050000 / takeHome 934500 / profit 854500 / trueHourly 17090 / margin 8138 / required 1213484 / gap 163484 / tight / 85；advice 5 条逐字一致 |
| `POST /api/quotes/5/share` | 201；slug=`fhC0qkDQNEJ4z05E2Inz7g`（22 位 base64url）；`urlPath=/q/…`、active、viewCount 0、acceptedAt null；重复调用 200、同 slug、viewCount 仍 0 |
| `GET /api/share/:slug` ×2 | 均 200；顶层键恰为 `acceptedAt,discountCents,items,status,title,totalCents`，item 键恰为 `lineTotalCents,name,quantity,unitPriceCents`；无 viewCount/成本/目标时薪/利润/健康度/advice 等；随后 `GET /api/quotes/5` 的 `share.viewCount=2` |
| `POST /api/share/:slug/accept` ×2 | 均 200；status accepted；acceptedAt=`2026-12-16T15:40:54.379Z` 两次不变；响应无 viewCount；quote 变 accepted 且 viewCount 仍 2 |
| `PUT /api/quotes/5`（已确认） | 409 `{"error":{"code":"QUOTE_ACCEPTED",…}}` |
| `GET /api/quotes`（确认后） | 5 条；`stats={"totalQuoteCents":8710000,"averageTrueHourlyCents":13909,"riskyCount":4,"acceptedCount":2}` |
| 重启（同 DB 再启 `node dist/server/index.js`） | 仍 5 条（种子未重复，日志「本次写入种子 0 条」）；quote 5 仍 accepted、acceptedAt 不变、viewCount 2；`GET /api/share/:slug` 仍 200 accepted；无残留临时文件 |

### 2.4 种子专项

- 空库首次 `seedIfNeeded({enabled:true})` → `{seeded:true, inserted:4, reason:'seeded'}`；`quotes=4, quote_items=5, shares=2, app_meta.seed_version='1'`。
- 再次调用 → `{seeded:false, inserted:0, reason:'already_seeded'}`，计数不变；关闭重开同一文件再次调用仍 0 插入，4 条数据/slug/metrics 完全一致。
- API：4 条按 `id DESC` = 活动落地页报价(loss/0) / 品牌视觉报价(danger/49) / 小程序 MVP 报价(healthy/100) / 官网改版报价(tight/85)；seed1 active viewCount 12；seed2 accepted viewCount 3 acceptedAt `2026-12-16T15:00:00.000Z`；seed3/4 draft；统计 `7660000 / 13114 / 3 / 1`。
- 用户编辑 seed1 + 删除 seed3 后再 seed：不覆盖、不复活、不重插。
- 已有用户数据但无 marker：`{seeded:false, inserted:0, reason:'existing_data'}` 且写 marker，之后不插。
- `SEED_DEMO=0` 完全跳过（不写数据/不写 marker）；之后启用可正常种子。
- 两次独立 DB 的种子 slug 均 22 位且互不相同（随机生成器，非固定/可猜）。

### 2.5 其他

- `pnpm install --frozen-lockfile`：通过（lockfile up to date）。
- 临时 DB 全部位于 `/tmp`；项目内无 `data/` 目录、无 `*.sqlite`；`dist/` 已 gitignore（tsc 试跑产物，可删）。
- 本次未写 `src/**`、`index.html`、任何 `.team` 契约/他人交付物；只写了本交付单。

## 3. 实现选择 / 假设（契约未逐字规定处）

1. 非对象 JSON 请求体（数组/null/标量）→ `422 VALIDATION_ERROR`，`fields` 键用 `_body`（契约未命名该 key）；非法 JSON 字符串 → `400 BAD_JSON`。
2. `taxRateBps + platformFeeRateBps ≥ 10000` 的合计错误**同时**挂在 `fields.taxRateBps` 与 `fields.platformFeeRateBps`（契约允许任一方/复合键承载）。
3. `PUT /api/quotes/:id`：先判 id 存在（404）与 accepted（409），再校验 body（422）；accepted 且 body 非法时返回 409。JSON 解析/413/415 仍发生在路由处理前。
4. `updatedAt` 单调递增：同一毫秒内连续写时取 `previous + 1ms`，保证严格变大；重复 `share`/重复 `accept` 不改 `updatedAt`；首次 share/accept 会更新；PUT 永不改 `createdAt`。
5. `DELETE` 除依赖外键 CASCADE 外，在同一事务内显式删除 `quote_items` 与 `shares` 双保险。
6. seed 的 `created_at/updated_at/created_at(share)/accepted_at(seed2)` 用固定 `2026-12-16T15:00:00.000Z`；slug 仍由随机生成器生成。
7. 分享读取/确认在 `BEGIN IMMEDIATE` 事务中完成；公开读取的 `view_count = view_count + 1` 为原子 SQL 自增；未知 slug 无副作用。
8. `server/http.ts` 为 architecture 列表外新增的小工具文件（content-type/body/id 解析），不改变分层与契约。

## 4. 未决与风险

- **完整门禁待前端落地后复跑**：`pnpm typecheck` 含 `tsconfig.app.json`（`include: ["src"]`），`pnpm build` 含 `vite build`（需 `index.html` + `src`）。当前 `src/`、`index.html` 尚未出现，我没有越界创建；已单独验证 `tsc -p tsconfig.server.json`（emit + noEmit）、`tsconfig.test.json`、`tsconfig.node.json` 全干净。请协调者在前端完成后跑 `pnpm test && pnpm typecheck && pnpm build && pnpm start`。
- `/api/share/`（无 slug 的空路径）当前返回 `404 NOT_FOUND`（按「其他未知 /api 路径」处理）；任何非空非法/不存在 slug 均返回 `404 SHARE_NOT_FOUND`。
- `node:sqlite` 需 Node 24（本机 v24.23.0 已验证）；无迁移框架，仅幂等 DDL（与契约一致）。
- 无鉴权、公开 accept 为产品边界（与契约一致），服务默认仅绑定 127.0.0.1。
- 前端测试若使用 `@testing-library/jest-dom` matcher，需自行 `import '@testing-library/jest-dom/vitest'`（vitest client project 未配置全局 setupFiles，避免写作用域外文件）。
- 我未提交 git commit（仓库尚无提交，提交由协调者统一处理）；新文件均在 `git status` untracked 中。

## 5. 知识候选（0–3）

1. **pnpm 12 的构建脚本批准改到 `pnpm-workspace.yaml`**：`package.json` 的 `pnpm.onlyBuiltDependencies` 被忽略并报 `ERR_PNPM_IGNORED_BUILDS`（如 esbuild）；用 `pnpm approve-builds <pkg> --yes` 会写 `pnpm-workspace.yaml` 的 `allowBuilds`。不批准则 vite/vitest 依赖的 esbuild 无 postinstall。证据：本任务 `pnpm install` 报错 → approve → 安装/构建/测试正常。
2. **写接口 `updatedAt` 用单调时间戳避免同毫秒假相等**：`nextTimestamp(prev) = now > prev ? now : prev + 1ms`；重复幂等调用不触碰它。让「PUT 后 updatedAt 变新」「重复 accept 不更新」可稳定断言，且仍输出合法 ISO UTC 毫秒。证据：tests/api.test.ts 中 PUT/share/accept 断言稳定通过。
3. **唯一键幂等写入用 `INSERT OR IGNORE` + `.changes` 判定，不先 SELECT 再 INSERT**：SQLite 的 PRIMARY KEY/UNIQUE 兜底判重，单语句原子，避免竞态和「重复即报错」；返回 201/200 由 `changes>0` 决定。证据：waitlist 首投 201、大小写/空格重复 200、重启后仍 200、DB 仅 1 行。

（以上 3 条已按 inbox 格式追加到 `agents-guild/memory/backend/inbox.md`，未改 rules/playbooks/cases。）
