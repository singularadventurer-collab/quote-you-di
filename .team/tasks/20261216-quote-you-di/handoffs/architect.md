# 架构师交付单 — 20261216-quote-you-di

状态：done（待协调者冻结 / 验收）  
共享任务：task-2  
日期：2026-12-16

## 结论

架构与 API 契约已落盘，后端与前端可按契约实现：

- **技术栈**：单个根 `package.json` 的本地单体；React 19 + TypeScript + Vite + react-router-dom 前端；Node 24 + TypeScript ESM + Express 5 后端；SQLite 用 Node 内置 `node:sqlite`（`DatabaseSync`，无 ORM/原生依赖）；Vitest + Supertest 测试。
- **端口/命令**：API 与生产 `127.0.0.1:8787`，Vite dev `5173` 代理 `/api`；根脚本固定为 `dev` / `build` / `start` / `test` / `typecheck`（`dev:server` / `dev:web` 辅助）。
- **数据**：`quotes` + `quote_items` + `shares`（`quote_id UNIQUE`）+ `waitlist` + `app_meta`；metrics 和 `Quote.status` 都由 `shared/quote.ts` 与 share 派生，不存库；seed 仅首次、4 条、覆盖四档。
- **金额**：整数分；比例整数 bps；工时 centi-hour；`shared/quote.ts` 单源实现，显式 halfUp / ceil；A4 夹具的 `requiredTotalCents=1213484`、`gapToTargetCents=163484` 已算好。
- **分享**：128 bit `randomBytes(16).toString('base64url')` slug；公开投影独立白名单（仅 status/title/items/discountCents/totalCents/acceptedAt），不含成本/目标时薪/利润/健康度；GET 时 viewCount+1，accept 幂等（200）；accepted 后 PUT 409、删除可。

## 交付文件

- `contracts/architecture.md` — 栈、目录、模块边界、根配置/命令/端口、DDL、状态机、seed、隐私边界、测试策略。
- `contracts/api.md` — 全部 REST 端点、请求/响应形状、错误码、校验边界、计算/健康度/建议公式、A4 夹具、模板、验收测试清单。
- `.team/knowledge/decisions/ADR-001-stack-and-data.md` — 技术选型与数据模型 ADR（选项/决定/代价/回滚/复核条件）。
- `handoffs/architect.md` — 本文件。

（以上路径均相对本任务目录 `.team/tasks/20261216-quote-you-di/` 或项目根 `.team/`。）

## 关键证据

- 任务卡 A4：输入 ¥8,000 + ¥1,500×2、优惠 ¥500、50h、成本 ¥800、税 6%、平台费 5%、目标时薪 ¥200 → `api.md` §5 逐项给出：total 1050000、takeHome 934500、profit 854500、trueHourly 17090、profitMarginBps 8138、requiredTotal 1213484、healthLevel=tight、healthScore=85（advice 5 条全文）。
- 四档边界已定：profit<0→loss；真实时薪<50% 目标→danger；50%–<100%→tight；≥目标→healthy；比较用整数不等式（未舍入），score floor。seed 4 条分别落在 tight / healthy / danger / loss，可直接人工核对。
- 状态机：`draft → shared → accepted` 由 share 派生（无 share / `accepted_at NULL` / 非 NULL）；`POST share` 幂等 200/201；`accept` 重复 200；`PUT accepted` 409 `QUOTE_ACCEPTED`；`DELETE` 级联 204；以上在 `api.md` §4 与 `architecture.md` §6.3 一致。
- 种子统计（可作 API 单测期望）：`totalQuoteCents=7660000`、`averageTrueHourlyCents=13114`、`riskyCount=3`、`acceptedCount=1`。
- 运行环境实测：`node --version` = v24.23.0，`pnpm --version` = 12.29.0。
- 与 interaction-designer 对齐：5 条路由、表单单位换算、四档阈值、统计口径、公开白名单、三态 share、accept 200 幂等、waitlist 200 already_joined、`fields` JSON path、`urlPath=/q/{slug}` 均已互告；`title` 1–60、`item.name` 1–40、`targetHourlyCents` 100–1,000,000 已写入 api.md。

## 被否决的选项（详见 ADR-001）

- Next.js / SSR、前后端双包 workspace：对本地小工具过重。
- better-sqlite3、Prisma / Drizzle、JSON 文件：多原生依赖/过重或丢失约束。
- `quotes.items_json`：失去条目级约束；`quotes.status` 双写：会与 share 脑裂。
- 浮点金额、把 metrics 或完整 Quote 用于公开页：违反 A4 与隐私要求。
- 可猜 slug / 用自增 id：违反 A6。

## 风险与未决

- 目前只有契约，**尚无实现/测试运行结果**；`architecture.md` §11 与 `api.md` §6 已列出可执行验收项。后端未实现前不得把 A4 写成已通过。
- 契约冻结后若有实现差异：以 `api.md` 为准；明显错误按第 5 节退回，不自行改口径。
- `node:sqlite` 依赖 Node 24；无迁移框架；无鉴权且默认只可回环使用；公开 accept 是持有链接即确认的产品边界；无分享撤销/过期/分页（本版明确不做）。
- `requiredTotalCents` 在 `api.md` §3.3 定义了「按比例 ceil 后逐分校准」——由于税费分别 halfUp 可能差 1 分；实现需照此而非循环枚举最小总价。A4 结果固定 1213484。
- 模板 3 个值的定义在 `api.md` §4.10；seed 1–3 复用它，seed 4 为 loss 夹具；确保实现没有两处漂移。
- 冻结前请确认 `ux.md` 已同步 3 处（已直接告知 interaction-designer）：①`subtotal`/`directCostCents` 上限为 ¥9,999,999.99、`targetHourlyCents` 为 100–1,000,000（¥1–¥10,000/时）；②§6.3 的建议文案改为引用 `api.md` §3.4 的 `advice` code/text；③`requiredTotalCents` 是按公式的达标参考，不写「最低总价」。`healthLevel`/`healthScore` 等字段名以 api.md 为准。

## 知识候选（0–3）

1. 把跨端金额/评分公式放进 `shared` 纯函数，前端预览与后端权威共用同一实现，比各自实现更能锁死验收夹具。
2. 金额用整数分、比例用 bps、工时用 centi-hour；所有除法显式写 halfUp / ceil 与边界，不用浮点比较。
3. 需要公开投影的模型要做**独立白名单序列化器**，并让测试断言完整键集合，不能在前端隐藏或 `...` 展开。

（已按格式追加到 `agents-guild/memory/architect/inbox.md`。）
