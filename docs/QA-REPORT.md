# QA 验收报告 — 报价有底

- 验收日期：2026-12-16/17（Asia/Shanghai）
- 验收人：coordinator（lead）
- 任务卡：`.team/tasks/20261216-quote-you-di/task.md`（A1–A12）
- 冻结契约：`contracts/api.md` v1、`contracts/architecture.md` v1、`contracts/ux.md` v0.3、`contracts/design.md` v1
- 环境：Node v24.23.0、pnpm 12.29.0、macOS、Chromium（agent-browser / headless Chrome）

## 1. 最终门禁（lead 独立重跑）

| 命令 | 结果 |
|---|---|
| `pnpm typecheck` | exit 0（app / server / test / node 四套 tsc） |
| `pnpm test` | 8 files、**154 passed**（server 122 + client 32） |
| `pnpm build` | exit 0；`dist/client/index.html` 1.20 kB、CSS 60.92 kB、JS 411.65 kB |
| `pnpm start`（8787） | `GET /api/health` → `{"ok":true,"db":"ok","version":"0.1.0"}`；`GET /` 返回 HTML；`/app`、`/app/new`、`/q/x` SPA fallback 200 |
| 独立 API 冒烟（临时库 8799） | seed 4 条；A4 精确；share 白名单；accept 幂等；重启持久化（见下） |

### 独立 API 冒烟输出（lead，生产构建 `dist/server/index.js`）

```
health {ok:true,db:'ok',version:'0.1.0'} stats {totalQuoteCents:7660000,averageTrueHourlyCents:13114,riskyCount:3,acceptedCount:1} quotes 4
A4 {status:201,total:1050000,takeHome:934500,profit:854500,trueHourly:17090,margin:8138,required:1213484,gap:163484,level:'tight',score:85}
share keys acceptedAt,discountCents,items,status,title,totalCents  sluglen 22
accepted accepted 2026-12-16T15:43:04.225Z
```

## 2. 浏览器 E2E（lead 独立走查）

在临时 DB（端口 8799）上用 agent-browser 完成「模板 → A4 体检 → 保存 → 生成分享 → 客户确认 → 已确认只读」：

- 首页：`set viewport 390 844` 后 `innerWidth=390, scrollWidth=390`；H1「别让辛苦活，变成亏本单。」主 CTA 首屏可见；截图 `docs/screenshots/home-390.png`、`home-1440.png`。
- 新建 `/app/new`：初始「待完善」+ 2 条可点问题；点击「官网改版」模板后填起全部字段。浏览器 DOM 命中：`¥10,500.00`、`¥170.90/时`、`¥12,134.84`、`偏紧`、「离目标还差一点…」。
- 保存：URL 变为 `/app/quotes/5`（replace），页面出现「未分享」+「生成分享链接」。API 重新取 `metrics` 与 A4 逐字段一致。
- 生成分享：取得 22 位 slug；客户页文本**未出现** 真实时薪/目标时薪/利润/安全垫/预估工时/直接成本/税费/平台抽成/健康度/达标底线/查看。
- 客户确认：点击后出现「你已确认这份报价」，确认按钮消失；刷新仍是 accepted；后端 `status=accepted`、`share.viewCount=2`、`acceptedAt` 固定。再次确认幂等。
- 已确认后编辑页：全部 input `readOnly=true`、无「保存报价」按钮、锁定条与「已确认」徽标存在。
- 候补 API：首次 POST `201 joined`；大小写/空格变体 POST `200 already_joined`。
- 截图：`docs/screenshots/` 共 12+ 张（1440 / 390，含 accepted 与锁定态）。

## 3. 验收标准逐条对照

| AC | 证据 | 结果 |
|---|---|---|
| A1 首页 | 截图 `home-1440.png` / `home-390.png` / `home-1440-full.png`；文案/三步/定价/候补可见；CTA 测试通过；390 `scrollWidth=390` | 通过 |
| A2 工作台 | 截图 `app-1440.png` / `app-390.png`；4 统计卡与列表；空/加载/错误态由 `WorkbenchPage.test.tsx`（6 测试）覆盖；种子统计 `¥76,600.00 / ¥131.14/时 / 3 / 1` | 通过 |
| A3 编辑器 | 浏览器模板→保存→刷新持久化；字段/模板/422 映射/删除/dirty 测试在 `EditorPage.test.tsx`；保存后以服务端 metrics 覆盖 | 通过 |
| A4 公式 | `tests/quote.test.ts` + `tests/api.test.ts`；lead 独立复算与浏览器 DOM/生产 API 冒烟三方一致 | 通过 |
| A5 体检/校验 | 四档边界 ±1 分、score floor、requiredTotal ceil+逐分校准均单测；无条目/工时/比例越界有可理解错误；建议文案与契约逐字一致 | 通过 |
| A6 分享 | 浏览器 E2E；slug 22 位 `[A-Za-z0-9_-]`；公开白名单顶层 6 键（精确断言）；accept 幂等；不暴露内部字段；重启仍在 | 通过 |
| A7 模板 | `/api/templates` 3 个；浏览器套用「官网改版」得 A4；3 模板校验通过 | 通过 |
| A8 定价/候补 | 首页定价与候补（`home-1440-full.png`）；候补真实写 SQLite，201/200/422；无虚假评价/收入承诺 | 通过 |
| A9 工程质量 | 见 §1；profile 无额外不可控依赖；`pnpm-lock.yaml` frozen 可装 | 通过 |
| A10 UI 质量/a11y | 1440/390 截图 12+ 张；焦点 2px `--focus`、skip link、label、aria、reduced-motion；健康度=文字+形状+成组色；390 无溢出 | 通过（以自动化+截图+组件测试为据） |
| A11 文档 | 本报告、README、FRAMEWORK-EVALUATION、business-model、ADR、contracts、handoffs | 通过 |
| A12 版本 | 独立 git 仓库；提交见仓库 log（本轮结束前 commit） | 通过 |

## 4. 采用的契约偏差（不改变对外口径）

来自 `handoffs/frontend.md` §4，已由 lead 接受：

- 编辑器条目列桌面宽度调整（1440 下名称列约 180px）、右栏 440px；1024–1199 条目行两行布局；1024–1199 真实时薪用 `--text-3xl`。
- 已确认图章字号移动端 16px、右栏共用 sticky+内部滚动；待完善时真实时薪用 `--text-2xl`。
- 不展示 `healthScore`（design v1 决策；契约允许可选）；不改字段名、计分口径、白名单、幂等/只读逻辑。

## 5. 未覆盖 / 风险

- **真实商业验证**：无真实用户访谈/流量/支付，收入 ¥0；商业模型为假设，见 `business-model.md`。
- 未跑 `evals/matrix.md` 完整黄金任务集（本轮是真实项目演练；发现的角色规则已回写到 `agents-guild/memory`，下一轮建议补跑）。
- 仅浅色主题；`healthScore` 不展示；无登录/多租户/撤销分享/过期。
- `node:sqlite` 需 Node 24；没有迁移框架，仅幂等 DDL。
- 无公网部署；`/api/quotes*` 无鉴权，服务必须保持 127.0.0.1；分享 slug 是 bearer 凭证（产品边界）。
- 未交付真实 PDF 导出，分享页支持浏览器打印样式；未接邮件。

## 6. 复盘结论

**工程交付 done；商业价值未验证；框架的协作与知识闭环可行，但“越用越好用”的长期复利仍需多轮验证。** 详见 `docs/FRAMEWORK-EVALUATION.md` 与 `.team/runs/20261216-quote-you-di.md`。
