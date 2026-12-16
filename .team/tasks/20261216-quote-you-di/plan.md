# Plan 20261216-quote-you-di

任务卡：`task.md`。协调者：lead（主会话）。工作目录：`/Users/xuean/Projects/quote-you-di`。

## 路线

| 步骤 | 角色 | 依赖 | 状态 | 产出 |
|---|---|---|---|---|
| 0 | coordinator | - | done | task.md / plan.md / 初始项目目录 |
| 1 | interaction-designer | 0 | done | `contracts/ux.md`、`handoffs/interaction-designer.md` |
| 2 | architect | 0 | done | `contracts/api.md`、`contracts/architecture.md`、ADR-001、`handoffs/architect.md` |
| 3 | visual-designer | 1 | done | `contracts/design.md`、`handoffs/visual-designer.md` |
| 4 | backend | 2 | done | `server/**`、`shared/**`、后端测试、`handoffs/backend.md` |
| 5 | frontend | 1,2,3 | done | `src/**`、`index.html`、前端测试、`handoffs/frontend.md` |
| 6 | coordinator | 4,5 | done | QA、验收结论（`docs/QA-REPORT.md`） |
| 7 | backend + frontend | 6 | done（无返工） | 无 coordinator 退回；子 agent 交付前自检 |
| 8 | coordinator + data-expert | 6 | done | 本地部署、13 张截图、`business-model.md`、`FRAMEWORK-EVALUATION.md` |
| 9 | coordinator | 8 | done | 复盘、知识分诊/晋升（7 条）与丢弃（9 条） |

## 并行授权

- 1 与 2 可并行：写作用域不同（UX 文档 vs 架构/API 契约），都依赖步骤 0 的任务卡。
- 3 与 4 可并行：视觉只依赖 UX，后端只依赖 API 契约，写入范围互不重叠。
- 5 必须等 1、2、3 都完成（契约/设计已冻结）。同一时刻子 agent ≤ 3。
- 步骤 8 之后可以发第二轮任务（polish）验证新沉淀知识是否被命中；届时另开 task 目录与 run。

## 角色与写入范围

| 角色 | 可写 | 不得写 |
|---|---|---|
| interaction-designer | `contracts/ux.md`、`handoffs/interaction-designer.md` | 业务代码、其他契约 |
| architect | `contracts/architecture.md`、`contracts/api.md`、`knowledge/decisions/ADR-001*.md`、`handoffs/architect.md` | 业务代码、UX/视觉契约 |
| visual-designer | `contracts/design.md`、`handoffs/visual-designer.md` | 业务代码、API 契约 |
| backend | `server/**`、`shared/**`、`tests/**`（后端测试文件）、`package.json` 中后端依赖、`handoffs/backend.md` | `src/**`、`.team` 里的他人交付物 |
| frontend | `src/**`、`index.html`、`src/**/*.test.*`、`vite.config.*`、前端依赖、`handoffs/frontend.md` | `server/**`、`.team` 他人交付物 |
| coordinator | `.team/**`、根配置、`README.md`、`AGENTS.md`、`scripts/*` 验收脚本（<20 行业务胶水需注明） | 业务实现 |

根配置（package.json / tsconfig / vite.config 等）由 architect 在契约中给出版本；实际安装/合并可由 backend 与 frontend 在各自范围内完成，或由协调者做无业务逻辑的胶水。

## 验收方式

- 每个角色交付后：协调者读交付单 → 逐条核对 `task.md` AC → 运行其声称的命令 → 检查文件/截图。
- 不通过：写下「现象/期望/证据」，退回同一角色；最多 2 轮，再不行升级用户（但用户已睡，记录 partial 并完成可完成部分）。
- 最终：`pnpm test`、`pnpm typecheck`、`pnpm build`、`pnpm start`，API 冒烟，390/1440 截图，分享链接人工/自动复核。

## 决策记录

- 2026-12-16：选题「报价有底」— 独立职业者报价体检 + 客户分享。假设与小范围验证优先，不接真实支付。
- 2026-12-16：初始目录 & git 仓库在 `/Users/xuean/Projects/quote-you-di`，不污染 agents-guild 框架仓库。
- 2026-12-16：验收并**冻结** `contracts/ux.md` v0.3、`contracts/api.md` v1、`contracts/architecture.md` v1、`ADR-001`。协调者独立复算 A4：total=1050000、tax=63000、fee=52500、takeHome=934500、profit=854500、trueHourly=17090、marginBps=8138、requiredTotal=1213484、gap=163484、tight/85，与契约一致。后续契约变更须经协调者记录。
