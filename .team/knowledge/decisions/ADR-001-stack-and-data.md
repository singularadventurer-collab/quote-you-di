# ADR-001 — 技术栈、金额口径与 SQLite 数据模型

- 状态：accepted（待协调者冻结）
- 日期：2026-12-16
- 任务：`20261216-quote-you-di`
- 决策者：architect
- 依据：`.team/tasks/20261216-quote-you-di/task.md`、`contracts/api.md`、`contracts/architecture.md`

## 背景

「报价有底」要在一夜内交付可本地运行的报价体检 + 客户分享全栈产品，验收包括 A4 的精确金额夹具、SQLite 持久化、重启后分享确认仍在、`pnpm test/typecheck/build/start` 全绿。环境为 macOS + Node 24，允许少量依赖，不要账号/密钥类外部服务。产品首版是本地单用户、无登录、无真实支付。

真正的技术风险不是页面，而是：

1. 金额/税费/时薪/利润率在前后端出现两套口径或浮点误差；
2. 为了「像大系统」引入 ORM、框架或迁移工具，拖慢交付；
3. 公开分享页把内部成本、目标时薪、健康度泄露出去；
4. 报价、分享、确认三者状态在多次写入后互相打架。

## 选项与取舍

### A. 部署形态与前后端

| 选项 | 评价 |
|---|---|
| **A1. Vite SPA + Express API（选）** | 与任务偏好一致；一个 Node 进程、一个端口，本地 `pnpm start` 即完整应用；无 SSR 需求。 |
| A2. Next.js / 全栈 SSR | 对唯一页面的本地工具过重；新增服务端渲染/构建心智；验收端口与进程更复杂。否决。 |
| A3. 前后端两个包/两个进程、pnpm workspace | 对 5 个路由的小项目增加 workspace 配置与跨包脚本，收益为零。否决。 |
| A4. 无后端、纯 localStorage | 直接违反「SQLite 持久化 + 服务端校验与计算 + 重启仍在 + API health」。否决。 |

**决定**：A1。一个根 `package.json`，React 19 + TypeScript + Vite + react-router-dom 前端；Node 24 + TypeScript ESM + Express 5 后端；生产由 Express 同端口托管 `dist/client`。

### B. 持久化与访问层

| 选项 | 评价 |
|---|---|
| **B1. Node 内置 `node:sqlite`（`DatabaseSync`）+ 手写参数化 SQL（选）** | 零原生编译依赖、Node 24 自带；本地单进程性能足够；schema 清晰可审。 |
| B2. `better-sqlite3` | 成熟但没有必要的外部原生依赖，Node 升级后要重编译；与 node:sqlite 能力重叠。否决。 |
| B3. Prisma / Drizzle / ORM | 对 5 张表过重，多一层生成与迁移；一夜交付风险高于收益。否决。 |
| B4. JSON 文件 | 并发写入、级联与查询都自己实现，失去外键/UNIQUE 保障。否决。 |

**决定**：B1。`DB_PATH` 默认 `data/quote-you-di.sqlite`（相对 cwd），启动时打开连接并执行幂等 DDL；所有 SQL 在 `server/repo.ts` 参数绑定；`PRAGMA foreign_keys=ON`，文件 DB 用 WAL。

### C. 数据形状

| 选项 | 评价 |
|---|---|
| **C1. `quotes` + 规范化 `quote_items`（选）** | 条目顺序用 `position`，约束（单位、数量、外键级联）可由 SQLite 兜底；PUT 全量替换事务简单。 |
| C2. `quotes.items_json` JSON 列 | 写入更简单，但失去外键与条目级约束，后续查询/统计更难。否决。 |

| 选项 | 评价 |
|---|---|
| **C3. `Quote.status` 从 share 派生，不存列（选）** | 唯一事实源，不可能出现「quote 说 shared 但无 share 行」的脑裂。 |
| C4. `quotes.status` 与 `shares` 各存一份 | 每个写路径都要双写；bug 会制造不一致。否决。 |

**决定**：C1 + C3。`quotes` 只存输入与时间；`quote_items` 按 position；`shares` 与 quote 一对零/一（`quote_id UNIQUE`）；状态按 `api.md` §2.1 派生。**派生 metrics（总价、税、利润、健康度……）不落库**，每次读取用 `shared/quote.ts` 即时计算——公式只有一份，前端预览与后端权威结果不可能漂移。代价是改公式会影响旧报价显示，这是首版有意选择。

### D. 金额、比例与舍入

| 选项 | 评价 |
|---|---|
| **D1. 金额整数分 + 比例整数 bps + 工时 centi-hour + 整数舍入函数（选）** | 符合 A4「金额不得用浮点误差污染」；边界可测可复现。 |
| D2. 用 JS 浮点元/百分数 | 0.1+0.2、比例边界、round/ceil 会产生不可预知钻空子。否决。 |

**决定**：D1。所有金额字段 `*Cents` 是整数；税与平台费率 `*Bps`；`estimatedHours` 最多两位小数，转 `hoursCenti` 存整数。`shared/quote.ts` 是唯一实现：`subtotal → total → tax/platform(halfUp) → takeHome → profit → trueHourly(halfUpSigned) → marginBps`，以及 `requiredTotalCents` 的 ceil 与逐分校准、健康度/分数/建议。A4 夹具（api.md §5）必须逐项精确通过。

### E. 分享、隐私与 slug

| 选项 | 评价 |
|---|---|
| **E1. 128 bit 随机 base64url slug，独立公开白名单投影（选）** | 不可猜、不暴露自增 id；公开页只有 title/items/discount/total/status/acceptedAt。 |
| E2. 用 quote id 或可读短名 | 可枚举/可猜，违反 A6「不可猜」。否决。 |
| E3. 返回完整 Quote 给公开页、前端隐藏字段 | 字段仍在 HTTP 里，违反「不得暴露内部成本/目标时薪」。否决。 |

**决定**：`crypto.randomBytes(16).toString('base64url')`（22 字符、128 bit、UNIQUE）；`POST /api/quotes/:id/share` 幂等、不轮换 slug；公开路由调用独立 `toPublicShare()`，单测断言键集合。公开 accept 无鉴权是业务模型（持有链接即可确认），不属于本期要修的漏洞；本服务默认只能绑回环地址。no auth / no payment 明确不做。

### F. 种子与初始化

**决定**：`app_meta.seed_version` 只插一次；空库首次初始化插入 4 条示例（覆盖 healthy / tight / danger / loss，含 1 条 active share 与 1 条 accepted share），`SEED_DEMO=0` 可以关闭。模板是 `shared/templates.ts` 静态常量，不入库。这样 A2 一打开就有数据，A4/A7 用 `website-redesign` 模板一步复现。种子只在空库且无 seed 标记时写入，不覆盖用户数据。

## 决定汇总

1. 单根包、单体：React 19 + TS + Vite + Express 5（Node 24，ESM），`node:sqlite`；测试用 Vitest + Supertest。
2. `shared/quote.ts` 单源计算；金额整数分、比例 bps、工时 centi-hour，显式 halfUp/ceil。
3. `quotes` + `quote_items` + `shares` + `waitlist` + `app_meta`；metrics 与 status 都派生。
4. 端口：API/生产 `8787`（`HOST=127.0.0.1`），Vite dev `5173` 代理 `/api`；根脚本固定 `dev/build/start/test/typecheck`。
5. slug 128 bit 随机；公开投影白名单；本地单用户无登录、无真实支付；seed 只做一次。

## 后果

**正面**：无 ORM/无原生依赖/无外部服务，安装与启动路径最短；金额与评分的口径只有一个实现，A4 可被纯函数测试钉死；状态不脑裂；公开面按白名单最小化；4 条种子覆盖所有健康度档。

**代价与风险**：

- `node:sqlite` 需要 Node 24；没有 ORM 与迁移框架，未来改 schema 要手写 DDL 迁移。
- 不存 metrics 意味着公式变更是全局的；若未来要保留历史口径，需要加 `formula_version`。
- 无鉴权、绑回环；`/api/quotes*` 暴露内部成本，只能在本地/可信演示使用，README 必须写明；公开 accept 任何人拿到链接即可确认。
- 全量列表无分页，适合本地 <1000 条；分享无撤销/过期。
- 每次 GET 分享会 +1 查看次数（按要求）；React StrictMode 下前端需避免重复请求。
- 无真实支付/邮件，不代表已产生收入。

## 回滚与复核条件

- 本 ADR 不改数据库历史记录；如未来要回滚到 ORM/换 DB，只需替换 `server/db.ts` 与 `server/repo.ts`，对外 API 与 `shared/quote.ts` 不变。
- 重新审视触发条件：需要多用户/公网 → 必补 auth、限流、分享过期，并给分享 token 加生命周期；Node 24 不可用 → 换 driver，schema 不变；报价 > 1000 或需要筛选 → 加分页/索引；需要保留历史公式 → 引入 `formula_version`；需要撤销链接 → 给 shares 加状态/撤销接口并改 `api.md`；schema 变更 → 写迁移；报价规模接近 1e9 分/1000 小时边界 → 评估是否改 BigInt。
- 复核人：协调者（Lead）在实现完成后按 A4/A6/A9 验证；`pnpm test` 中 A4 与公开白名单测试是硬门禁。

## 验证（可执行，实现后补齐）

- 现在只有契约与任务卡，**尚未有运行时测试结果**；这一行是对「架构阶段」的诚实状态。
- 必须通过：`pnpm test`、`pnpm typecheck`、`pnpm build`、`pnpm start` 后 `GET http://127.0.0.1:8787/api/health` 返回 200；A4 metrics 与 `api.md` §5 逐项相等；公开分享 JSON 的键集合等于白名单；`POST /api/share/:slug/accept` 两次均 200 且 `acceptedAt` 不丢。
- 关键证据位置：`contracts/api.md`（公式/端点/夹具）、`contracts/architecture.md`（目录/DDL/脚本）、`tests/quote.test.ts`、`tests/api.test.ts`（后端实现后）。
