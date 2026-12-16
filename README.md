# 报价有底 · quote-you-di

> 别让辛苦活，变成亏本单。

GitHub: <https://github.com/singularadventurer-collab/quote-you-di>

「报价有底」是给独立开发者、设计师和小工作室的**报价体检 + 客户确认**工具。
把工时、直接成本、税费、平台抽成、优惠和目标时薪摊开，3 分钟看清一单的真实时薪、可落袋金额、利润安全垫、健康度与达标总价；再生成一份客户可在线确认的分享报价单。

![首页](docs/screenshots/home-1440.png)

## 功能

- **首页**：价值主张、三个报价误区、三步流程、Free/Pro 定价假设、Pro 候补。
- **工作台** `/app`：总报价 / 平均真实时薪 / 风险报价数 / 已确认数；报价列表与健康度、状态、删除。
- **报价编辑器** `/app/new`、`/app/quotes/:id`：条目增删、优惠、工时、成本、税费、平台费、目标时薪；模板一键套用；实时体检预览。
- **报价体检单**：真实时薪、可落袋、利润、利润率、利润安全垫、健康度四档（健康/偏紧/危险/亏损）、达标总价与建议。
- **客户分享页** `/q/:slug`：22 位不可猜 slug；客户可读的报价明细，在线确认；确认后报价只读。
- **候补留资**：Pro 候补邮箱真实写入 SQLite（201 新加入 / 200 已存在）。
- 响应式（390px 起）、键盘焦点、可访问标签、打印样式（分享专用）。

## 截图

| | |
|---|---|
| ![工作台](docs/screenshots/app-1440.png) | ![编辑器](docs/screenshots/editor-1440.png) |
| ![客户报价单](docs/screenshots/share-1440.png) | ![移动端首页](docs/screenshots/home-390.png) |

更多：`docs/screenshots/`（1440 / 390，含已确认态与锁定编辑态）。

## 快速开始

要求 Node.js **24+** 与 pnpm 12（SQLite 使用内置 `node:sqlite`，无需原生编译）。

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm start
# 打开 http://127.0.0.1:8787
```

开发：`pnpm dev`（API 8787 + Vite 5173，`/api` 代理到 8787）。

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 并发启动 API 与 Vite |
| `pnpm build` | `tsc` 编译 server/shared + Vite 客户端 |
| `pnpm start` | 生产启动（API + `dist/client`） |
| `pnpm test` | Vitest：服务端 122 + 客户端 32 测试 |
| `pnpm typecheck` | app/server/test/node 四套 TS 检查 |

环境变量见 `.env.example`：`PORT`（默认 8787）、`HOST`（默认 127.0.0.1）、`DB_PATH`（默认 `data/quote-you-di.sqlite`）、`SEED_DEMO`（默认开启 4 条演示种子）。

首次启动会自动 seed 四条演示报价（`官网改版` / `小程序 MVP` / `品牌视觉` / `活动落地页`），覆盖四档健康度；重启不会重复插。想重置：停服后删除 `data/quote-you-di.sqlite*`。

## 计算口径（一行版）

金额全部以整数**分**存储/计算（比例用 bps，工时用 centi-hour），唯一计算源是 `shared/quote.ts`，前端预览与后端保存共用它。示例夹具（`contracts/api.md` §5）：

- 条目 ¥8,000 + ¥1,500×2，优惠 ¥500 ⇒ 客户端总价 **¥10,500**
- 税 6% / 平台费 5% ⇒ 可落袋 **¥9,345**，利润 **¥8,545**
- 50 小时、目标时薪 ¥200 ⇒ 真实时薪 **¥170.90/时**，利润率 **81.4%**，健康度 **偏紧**，达标总价 **¥12,134.84**
- 四档判定：先亏损 → 达标为健康 → 低于目标 50% 为危险 → 其余偏紧；达标参考线按公式 ceil 后逐分校准。

完整 HTTP 契约：`.team/tasks/20261216-quote-you-di/contracts/api.md`；架构与 DDL：`contracts/architecture.md`；交互与视觉契约在 `contracts/ux.md`、`contracts/design.md`。

## 架构

- 单包单体：React 19 + TypeScript + Vite + React Router；Node 24 + Express 5 + 内置 `node:sqlite`。
- 目录：`shared/**`（DTO/计算/模板，客户端与服务端共用）、`server/**`（API/SQLite/seed）、`src/**`（页面/组件/样式）、`tests/**`、`.team/**`（协作证据）。
- API：`/api/health`、`/api/quotes`（GET/POST）、`/api/quotes/:id`（GET/PUT/DELETE）、`/api/quotes/:id/share`、`/api/share/:slug`（GET 同时 `viewCount+1`）、`/api/share/:slug/accept`（幂等）、`/api/templates`、`/api/pricing/waitlist`。
- 公开分享响应是独立白名单（仅 6 个顶层字段），不返回成本、目标时薪、利润、健康度等内部信息。

## 隐私与部署边界

- **首版是本地单用户工具**：无登录/权限/多租户，`/api/quotes*` 可读全部报价；默认只监听 `127.0.0.1`，**不要直接暴露到公网**。
- 分享 slug 是持有链接即可查看/确认的 bearer 凭证（产品约定，不是安全漏洞）。
- 不接真实支付、不发送邮件；Pro 候补只写本机 SQLite。
- 若要公网化：先加认证、速率限制、分享过期/撤销、部署与合规评估（见 `business-model.md`）。

## 商业价值状态（诚实版）

**尚未验证**：未接真实支付、无真实用户、候补 0、收入 ¥0。已完成的是可演示的完整闭环与一份基于公开竞品/假设的商业备忘录：
[`business-model.md`](.team/knowledge/business-model.md)。建议定价是 Pro ¥29/月或 ¥199/年（只做新增能力，不削弱 Free）；按约 ¥100 回本线，1 单年付或 4 单月付即可覆盖；7 天实验门槛为 200 访客 → 40 次体检 → 8 条候补 → ≥4 个可信价格意向。详见备忘录中的公式、区间、渠道利弊与红线。
待发布的草稿素材（小红书 / V2EX / 知乎）：[`LAUNCH.md`](docs/LAUNCH.md)。

## 协作与验证证据

- 用 team-mode + DSH「智能体团队协作」共享任务板跑完：interaction-designer → architect → visual-designer → backend → frontend → data-expert 六个角色，6 个 shared task 全部 claim→complete；契约冻结前有交互/架构交叉对齐。
- 验收：`pnpm typecheck` exit 0；`pnpm test` 154/154；`pnpm build` 成功；独立 API 冒烟和真实浏览器走完「模板 → A4 预览 → 保存 → 发布分享 → 客户确认 → 已确认只读」；1440/390 截图在 `docs/screenshots/`。
- 详细报告：[QA-REPORT.md](docs/QA-REPORT.md)。框架是否真的「越用越好用」：[FRAMEWORK-EVALUATION.md](docs/FRAMEWORK-EVALUATION.md)。
- 知识候选分诊：`.team/knowledge/knowledge-triage.md`；复盘：`.team/runs/20261216-quote-you-di.md`。

## 目录

```text
shared/         计算/校验/模板（唯一口径）
server/         Express API、SQLite、slug、seed、错误
src/            React 页面、组件、样式、客户端测试
tests/          服务端与 API 测试
docs/           截图、QA、框架评估
.team/          任务卡、契约、交付单、决策、商业备忘录、复盘
```

## License

MIT
