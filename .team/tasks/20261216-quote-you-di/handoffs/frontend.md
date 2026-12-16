# 前端交付单 — 20261216-quote-you-di

- 结论：**done**
- 日期：2026-12-16
- 角色：frontend
- 共享任务：`task-5`（claimed → completed）
- 契约：遵循冻结的 `contracts/ux.md` v0.3、`contracts/design.md` v1.0、`contracts/api.md` v1；**未改任何契约**。
- 写作用域：仅 `index.html`、`src/**`、本交付单；另按授权向 `agents-guild/memory/frontend/inbox.md` 追加 3 条候选。**未改** `vite.config.ts`、`vitest.config.ts`、`package.json`、tsconfig、`server/**`、`shared/**`、`tests/**`、`.team` 契约或他人交付物。

## 1. 产出

| 区域 | 文件 |
|---|---|
| 入口 | `index.html`（viewport-fit=cover、内联 SVG data-URI favicon）、`src/main.tsx` |
| 路由 | `src/App.tsx`（data router：`/`、`/app`、`/app/new`、`/app/quotes/:id`、`/q/:slug`、`*`；RootLayout=ToastProvider+SkipLink+ScrollManager；含 errorElement 兜底） |
| 页面 | `src/pages/HomePage.tsx`、`WorkbenchPage.tsx`、`EditorPage.tsx`、`SharePage.tsx`、`NotFoundPage.tsx` |
| 组件 | `src/components/`：`SiteHeader`、`SiteFooter`、`Seal`、`Ruler`、`Badge`（Health/Status/Pending）、`ReportPanel`、`SharePanel`、`ConfirmDialog`、`Feedback`（ErrorBar/ErrorSummary/InlineFeedback/Spinner）、`Toast`、`Icon`（内联 SVG） |
| 逻辑 | `src/lib/`：`draft.ts`（字符串草稿↔整数分/bps、`validateQuoteInput` 复用、dirty 指纹、失焦规范化）、`api.ts`（10s 超时/统一错误/422 fields 映射）、`format.ts`、`hooks.ts`（document.title、media query、noindex） |
| 样式 | `src/styles/tokens.css`（design.md §2/§3/§4 合并落地）、`base.css`、`layout.css`、`home.css`、`workbench.css`、`editor.css`、`share.css`（含移动端与打印） |
| 客户端测试 | `src/lib/draft.test.ts`、`src/pages/{Home,Workbench,Editor,Share}Page.test.tsx`、`src/test/renderApp.tsx`：**32 tests**（jsdom + Testing Library，各测试文件 `import '@testing-library/jest-dom/vitest'`） |
| 知识候选 | `agents-guild/memory/frontend/inbox.md` 追加 3 条（StrictMode 下「GET 即计数」去重、sticky 滚动列子卡片 flex-shrink 裁切、字符串草稿+语义指纹） |

## 2. 实现要点（对照 A1–A10 / ux / design）

- **首页 `/`**：Hero（H1「别让辛苦活，变成亏本单。」、副标题、主 CTA「免费体检我的报价」→`/app`、次 CTA「看看怎么算」→`#how`、信任行）、三条痛点（漏/扣/让）、三步走、三个误区、Free/Pro 定价（Pro「候补中 · 当前不收费」、价格「待定」、3 项「规划中」）、候补、页脚。**示例卡数字由 `computeQuoteMetrics(官网改版模板)` 真实计算**（¥170.90/时、偏紧、¥10,500.00、¥12,134.84、还差 ¥1,634.84），非手写；无虚构评价/收入/客户 logo/支付入口。
- **候补**：`POST /api/pricing/waitlist` 真实落库；空/非法格式本地校验且不发请求；`joined` 清空输入 + 成功提示；`already_joined` 中性提示；失败「提交失败，请稍后重试。你填写的内容已保留。」不清空、不假成功；成功后焦点再次进入输入框会收起历史成功提示。
- **工作台 `/app`**：4 张统计卡（总报价、平均真实时薪、风险报价数、已确认数）；桌面账本式列表（名称/健康度/客户端总价/真实时薪/利润率/客户状态/删除），`<1024` 纵向卡片；固定 `id DESC`；加载骨架（4 卡 + 3 行，`aria-busy`）、**加载失败 ≠ 空**、空状态统计 `—` +「暂无报价」；删除对话框（默认焦点「保留报价」、Esc/遮罩、焦点陷阱与归还、`删除中…`、失败内联「删除失败，请重试。」）；删除成功用 `computeQuoteStats` 重算统计 + Toast。
- **编辑器 `/app/new`、`/app/quotes/:id`**：
  - 8 字段齐全；金额输入元（前缀 ¥）、比例输入百分数（后缀 %）、工时小时、目标时薪元/时；`parseScaled` 整数换算后**显式提交 8 个字段**（分/bps）；失焦规范化（金额两位小数、可选金额空→0、比例去尾零）。
  - 实时预览：`validateDraft` → `validateQuoteInput`（shared 权威）→ `computeQuoteMetrics`；`advice` **原样渲染**、展示 5 项指标 + 盈亏安全垫 + 达标底线 + 底线尺 + 「怎么算的？」；不展示 `healthScore`。标题错误不阻断体检；计算字段无效 → 「待完善」+ 全 `—` + 最多 3 条可点问题；`prefers-reduced-motion` 下图章不动画。
  - 条目增删（最多 50；删光显示「还没有条目」+ 添加按钮；新行自动聚焦）；添加/删除后错误与预览即时更新。
  - 模板：`GET /api/templates` 按服务端顺序渲染 3 张卡；加载骨架 +「正在加载模板…」、失败「模板加载失败」+「重试」不阻塞手填；初始态点击直接套用，已有输入（dirty）时弹「套用「X」模板？」确认（保留当前内容／覆盖并套用）；套用后 Toast + 聚焦名称；不自动保存。
  - 校验/错误：首次不显示、失焦后显示、保存时全量；错误摘要「还有 N 项需要修正」`role=alert` + 聚焦第一个错误字段；字段错误与 `aria-invalid`/`aria-describedby` 关联；422 `fields` 按 JSON path 映射（`items[1].unitPriceCents` → 「第 2 条：…」），`_body` 等无法映射的进顶部错误条；409 `QUOTE_ACCEPTED` 顶部持久条 +「刷新页面／返回工作台」；404「这份报价已被删除，无法保存。」；网络/超时/5xx 文案与保留输入；保存中按钮禁用。
  - 保存：新建成功 `POST` → **replace** 到 `/app/quotes/:id` + Toast「报价已保存，可生成客户分享链接」；编辑成功留页 + Toast「已保存」；保存后以**服务端返回的 Quote.metrics/草稿**覆盖本地（基线重置、dirty 清除、`authoritativeMetrics` 展示）。
  - dirty：站内离开（链接/品牌/面包屑/浏览器后退）用 `useBlocker` 弹「有未保存的修改」（继续编辑／放弃修改并离开，默认焦点安全项、Esc 归还焦点）；刷新/关闭用 `beforeunload`。
  - accepted 只读：顶部锁定提示 +「新建报价」入口；所有输入 `readOnly`；无保存/添加/删除条目；主操作变为「复制链接」；仍可打开客户页、删除（追加「这份报价已被客户确认。」）。
  - 分享区（仅已保存编辑页）：未生成「还没有客户分享链接」+「生成分享链接」；生成中/失败内联；成功显示只读链接（可聚焦全选，`origin + urlPath`）、「已查看 N 次 · 打开链接即计 1 次，含你本人预览」（服务端值，不本地自增）、复制链接（成功 Toast；失败选中链接并提示手动复制）、打开客户页（`target=_blank rel="noopener noreferrer"`）；accepted 显示「客户已于 YYYY-MM-DD HH:mm 确认」；无「重新生成」。
  - 移动端 `<768`：单列、固定底栏（健康度徽标 + 真实时薪或「待完善 · 补齐后查看」+ 唯一保存按钮；`待完善` 时按钮仍可点触发校验；`aria-label="查看报价体检：{等级}，真实时薪 ¥…/时"`）；页面底部留白；accepted 底栏变「已确认，报价已锁定」；同一时刻只有一个保存入口。
- **客户分享页 `/q/:slug`**：
  - `GET /api/share/:slug` **只发一次**：`startedRef` 以 `slug#attempt` 为键去重，StrictMode 二次 effect 直接跳过、不取消首个请求；重试时换键；不请求任何 owner 接口。
  - 只渲染 `PublicShare` 白名单 6 字段（title/items/discountCents/totalCents/status/acceptedAt）+ 由 `lineTotalCents` 求和展示条目合计；不出现工时/成本/税费/平台费/利润/时薪/健康度/达标底线/建议/查看次数/报价 id。
  - 待确认：明细（桌面表格/移动纵向两条目）、条目合计、优惠 `-¥500.00`、报价总额大字、确认说明、确认按钮（桌面内联 / 移动固定底栏）。
  - 确认：POST 中禁用「确认中…」；成功切已确认态、Toast「已确认报价」、焦点移到「你已确认这份报价」标题、显示本地时区确认时间、无确认按钮；失败内联「确认未成功，请检查网络后重试。」并恢复按钮；重复确认按 200 accepted 幂等处理；确认时 404 → 切「链接无效」。
  - 加载骨架 +「正在加载报价单…」；404「这份报价链接无效」（与加载失败严格区分，不泄露是否存在）；网络/5xx「报价加载失败」+「重试」。
  - `useNoindex` 动态加 `meta robots noindex,nofollow`；打印样式按 design §10（隐藏 header/底栏/按钮/Toast、白底、保留表格/合计/确认时间/脚注、已确认章保留朱红、`thead` 续页重复）。
- **404**：`页面不存在` + 说明 +「回到首页」/「去工作台」；`title`「页面不存在 · 报价有底」。
- **视觉/可访问性**：暖纸+墨+朱红 tokens 1:1；「报价体检单」图章+底线尺+账本行；无外链字体/图标；浅色；`prefers-reduced-motion` 全局关闭动画；`focus-visible` 2px `--focus`；跳过链接；每页唯一 h1；可见 label + 必填标识；图标 `aria-hidden`；健康度 = 文字+形状+成组色，状态 = 文字+图标；对话框/Toast/错误条语义与焦点管理；移动输入 16px、触控 ≥44px；safe-area 与 `100dvh`。

## 3. 验证证据

### 3.1 最终门禁（全部 exit 0）

```
$ pnpm typecheck
$ tsc -p tsconfig.app.json --noEmit && tsc -p tsconfig.server.json --noEmit && tsc -p tsconfig.test.json --noEmit && tsc -p tsconfig.node.json --noEmit
EXIT 0

$ pnpm test
 ✓ |server| tests/quote.test.ts (53 tests)
 ✓ |server| tests/seed.test.ts (15 tests)
 ✓ |client| src/lib/draft.test.ts (11 tests)
 ✓ |server| tests/api.test.ts (54 tests)
 ✓ |client| src/pages/SharePage.test.tsx (5 tests)
 ✓ |client| src/pages/WorkbenchPage.test.tsx (6 tests)
 ✓ |client| src/pages/HomePage.test.tsx (3 tests)
 ✓ |client| src/pages/EditorPage.test.tsx (7 tests)
 Test Files  8 passed (8)
      Tests  154 passed (154)      # 122 server + 32 client
EXIT 0

$ pnpm build
dist/client/index.html                   1.20 kB │ gzip:   0.80 kB
dist/client/assets/index-BUC9tfdW.css   60.92 kB │ gzip:  10.57 kB
dist/client/assets/index-CfyvNyq-.js   411.65 kB │ gzip: 127.01 kB
✓ built in 392ms
EXIT 0
```

> 客户端测试覆盖：`draft.ts` 单位换算/A4 精确指标/全部校验文案边界/dirty 指纹/失焦规范化（11）；首页 CTA/文案红线/候补空-非法-成功-重复-失败（3）；工作台统计/四档/三态/加载-空-错误/删除确认与失败重试（6）；编辑器本地校验/模板→A4→加删条目→保存 payload→replace/模板失败重试/422 映射与聚焦/accepted 只读/404/加载失败重试（7）；分享页 StrictMode 只 GET 一次/白名单/确认成功焦点/404/加载失败重试/确认时 404（5）。

### 3.2 生产构建 curl 冒烟

方式：临时 `PORT=8798`、`DB_PATH=/tmp/quote-you-di-fe-check/smoke2.sqlite`，`pnpm start`（`node dist/server/index.js`）跑最终 `dist/`；全部 curl：

| 路径 | 结果 |
|---|---|
| `GET /api/health` | 200 `application/json` → `{"ok":true,"db":"ok","version":"0.1.0"}` |
| `GET /` | 200 `text/html` → 构建后的 index.html |
| `GET /app` | 200 `text/html` → SPA fallback index |
| `GET /app/new` | 200 `text/html` → SPA fallback index |
| `GET /q/x` | 200 `text/html` → SPA fallback index（前端再请求 `/api/share/x` 得 404 → 「链接无效」） |
| `GET /app/quotes/1`、`GET /nope` | 200 `text/html` → SPA fallback index |
| `GET /api/nope` | 404 JSON `{"error":{"code":"NOT_FOUND","message":"接口不存在"}}`（不落入 SPA） |
| `GET /api/quotes`（新库种子） | 4 条；stats `{"totalQuoteCents":7660000,"averageTrueHourlyCents":13114,"riskyCount":3,"acceptedCount":1}` |
| 静态 JS 资源（`/assets/index-*.js`） | 200 `text/javascript`（最终构建文件名与 index.html 引用一致） |

（另一次同法冒烟：`PORT=8797`、`/tmp/quote-you-di-fe-check/smoke.sqlite`。）

### 3.3 真实浏览器走查（agent-browser，Chromium，临时 DB）

证据截图保存在 `/tmp/quote-you-di-fe-check/*.png`（临时目录；协调者最终验收请用新库重拍）。关键流程与实测：

| 流程 | 实测结果 |
|---|---|
| 首页 1440 / 390 | H1/副标题/主 CTA 首屏可见（390 下主 CTA bottom=385 < 844）；示例卡 ¥170.90/时、¥10,500.00、¥12,134.84、还差 ¥1,634.84；`scrollWidth == innerWidth`；`home-1440.png`、`home-390.png`、`home-pain/how/pitfalls/pricing/waitlist-1440.png` |
| 工作台 1440 / 390 | 统计 `¥76,600.00 / ¥131.14/时 / 3 / 1`；4 行顺序 活动落地页→品牌视觉→小程序 MVP→官网改版；四档健康+三态；390 统计 2×2、列表为卡片非表格；`app-1440.png`、`app-390.png` |
| 新建 → 模板 → A4 | 初始「待完善」+ 2 条问题；套用「官网改版」toast；报告 客户端总价 ¥10,500.00 / 可落袋 ¥9,345.00 / 利润 ¥8,545.00 / 利润率 81.4% / 利润安全垫 -¥1,455.00 / 真实时薪 ¥170.90/时 / 达标底线 ¥12,134.84 / 还差 ¥1,634.84 达标 / 5 条 advice 与 api.md 逐字一致（浏览器 DOM 断言） |
| 新建 → 保存 | 保存后 URL `/app/quotes/5`（replace）、title「官网改版报价 · 编辑 · 报价有底」、状态「未分享」、toast「报价已保存，可生成客户分享链接」、分享区空态；刷新后数据仍在 |
| 生成分享 → 客户确认 | 生成后 `/q/zW4S6DfnA8lNKh4fKcMFDg`（22 位 slug）、状态「待客户确认」、已查看 0 次；客户页仅白名单字段（DOM 全文搜「预估工时/直接成本/税费/平台抽成/目标时薪/利润/真实时薪/健康度/达标底线/查看」→ 0 命中）；点确认→「你已确认这份报价」、焦点在成功标题、无确认按钮、`确认时间：2026-12-16 23:55`、toast「已确认报价」；`meta robots=noindex,nofollow` |
| 编辑页 accepted 只读 | 返回编辑页：标题徽标「已确认」、锁定条、7 个字段 `readOnly=true`、条目输入全 `readOnly`、保存按钮数 0、无添加/删除条目、分享区「已确认｜客户已于 … 确认」、「复制链接」为 `btn--primary`、仍可删除 |
| 删除确认（390） | 对话框宽 358=`calc(100vw-32px)`、按钮纵向、默认焦点「保留报价」、Esc 关闭；确认删除后行消失、toast「报价已删除」、统计即时重算（5→4 条时 ¥86,000.00/¥174.39/时/3/2；再删到 3 条时 ¥66,100.00/风险 2/已确认 1） |
| dirty 离开确认 | 修改后点「工作台」→「有未保存的修改」对话框，默认焦点「继续编辑」；Esc 关闭并归还焦点、仍在原页；再次点击并「放弃修改并离开」→ `/app` |
| 模板覆盖确认 | 已套用官网改版后点「小程序 MVP」→「套用「小程序 MVP」模板？」（默认焦点「保留当前内容」）；「覆盖并套用」→ 标题「小程序 MVP 报价」、¥257.00/时、健康、toast |
| 校验（手机 390） | 工时 0 + 税 60% + 平台 50%：摘要「还有 3 项需要修正」、聚焦「预估工时」、字段错误「预估工时需在 0.01–1,000 小时之间。」「税费比例需在 0–100 之间。」「税费比例与平台抽成合计必须小于 100%（当前 110%）。」、报告回「待完善」、不发请求 |
| 候补（390） | 空→「请填写邮箱地址。」焦点回输入框；非法→「请输入有效的邮箱地址，例如 name@example.com。」；合法 `qa-frontend-1@example.com`→成功文案且输入清空；大小写/空格变体→中性「这个邮箱已经在候补名单里了，无需重复提交。」；两次 POST 均到 `/api/pricing/waitlist` |
| 无效链接 / 404 | `/q/x` →「这份报价链接无效」+ 两个入口、doc title「链接无效 · 报价有底」、无报价数据；`/nope` →「页面不存在」；`notfound-390.png`、`share-invalid-390.png` |
| 横向溢出扫描 | 1440/1024/768/390/320 × `/`、`/app`、`/app/new`、`/app/quotes/5`、`/app/quotes/1`、`/q/<slug>`、`/q/x`、`/nope`：**全部 `documentElement.scrollWidth == innerWidth`** |
| console / 页面异常 | `agent-browser errors` 在首页、新建（含模板套用）、分享/确认、编辑页、工作台等页面为空；无未捕获异常 |
| 1024 编辑器 | 双栏保留；条目行改为两行布局后名称输入宽 458px；`new-1024b.png` |

说明：浏览器走查用临时库，过程里删过 1 条种子、创建过 1 条报价并接受，**不属于仓库数据**；项目内未创建 `data/` 目录。422 映射、空状态、加载态、候补失败、分享加载失败重试等由客户端测试覆盖（浏览器不便稳定触发）。

## 4. 与设计稿的偏差及原因

1. **编辑器条目行桌面列宽**：design 规定 `96px / 160px / 132px / 44px`。实际在 ≥1200 用 `84px / 148px / 120px / 44px`（gap 12），并把右栏固定为 **440px**（仍在 design 的 `minmax(420px, 480px)` 范围内）。原因：按 design 原值 + 1240 容器 + 32px 表单内边距，名称列只有约 120px，9 字中文条目名被截断；调整后 1440 下名称列约 180px、条目名完整可见。
2. **1024–1199 条目行**：编辑器仍保持双栏（右栏 420px），但条目行采用与移动端相同的两行布局（名称全宽 → 数量/单价 → 小计/删除），而不是 5 列。原因：1024 下 5 列会把名称列压到 <100px。其余字段/报告仍按桌面双栏。
3. **1024–1199 真实时薪字号**：用 `--text-3xl`（36px）而非 `--text-metric` 的 52px，避免在 420px 右栏内 `¥170.90/时` 折成两行；≥1200 恢复 `--text-metric`（1440 实测 52px 单行，高 57px）。
4. **「已确认」图章字号**：`--text-lg`（18px，移动 16px）而非 22px——图章固定 76/60px 且要容纳 3 个汉字「已确认」；2 字四档图章仍按 design 的 22/18px。
5. **右栏滚动**：整个右栏（体检单→客户分享→删除）共用 `sticky + max-height + overflow-y:auto`；1440×900 下体检单约 942px 高，达标底线/建议/分享面板需在右栏内滚动查看（与 design「sticky + overflow:auto + 底部客户分享面板」一致）。已修掉 flex 子项被 `flex-shrink` 压扁并被 `overflow:hidden` 裁切的 bug（`> * { flex: 0 0 auto }`）。
6. **待完善的「真实时薪 —」**：用 `--text-2xl` 而非 `--text-metric` 显示，避免 52px 破折号看起来像进度条；其余指标行仍为 `—`。
7. **模板条**：未再加一层带边框面板（模板卡自身按 design 有 raised 边框），作为表单上方的普通区块；其余（标题/说明/3 列/骨架/失败重试）按 design。
8. **可点问题**：待完善问题按钮在 ink-2 文案下用 currentColor 下划线，保证「可点定位」的可发现性（design 只规定 14 ink-2）。
9. 文案、字段、单位、健康度阈值、`advice` 文本、公开白名单、幂等/只读逻辑、路由与 `<title>` **无偏差**；未展示 `healthScore`（design v1 决策）。

## 5. 契约 / 后端问题

- **无阻塞问题、无契约变更**。实测 `shared` 计算/校验、422 `fields`（0-based `items[i]` → 界面第 i+1 条）、409 `QUOTE_ACCEPTED`、404、分享白名单、`viewCount` 只随 GET 增加、accept 幂等与公开 6 字段均与冻结契约一致；A4 全部整数字段精确。
- 备注（非缺陷）：`POST /api/quotes/:id/share` 的 404 在前端分享区按通用失败文案「生成分享链接失败，请重试。」处理，未单独区分；`_body` 这类未映射 422 字段按 ux 放顶部错误条并保留输入。
- 根配置未改动（`vite.config.ts`/`vitest.config.ts`/tsconfig/package.json 均保持后端交付时状态）。

## 6. 给协调者的验收提示

- 用**全新临时 DB**（或清空数据文件）重启 `pnpm start` 后再做最终截图：默认种子 4 条/统计 `¥76,600.00 / ¥131.14/时 / 3 / 1`。我的走查库在 `/tmp/quote-you-di-fe-check/`，未写仓库 `data/`。
- 截图时请补充：编辑器右栏需在右栏内滚动才能看到「达标底线→建议→客户分享」（非缺陷，见偏差 5）；分享页打印用 `page.pdf`/打印预览验证。
- 本机临时 run 的端口 8797/8798 已在交付前停止；如仍占用可 `lsof -i :8797/:8798` 清理。
- 证据截图（临时）：`/tmp/quote-you-di-fe-check/` 下 `home-1440/390.png`、`app-1440/390.png`、`new-1024b.png`、`new-390.png`、`new-applied-390.png`、`new-report-390.png`、`quote-edit-1440b.png`、`quote-shared-1440.png`、`share-1440.png`、`share-accepted-1440.png`、`quote-accepted-1440.png`、`share-active-390.png`、`share-invalid-390.png`、`notfound-390.png`、`delete-dialog-390.png`、`errors-390.png`、`waitlist-390.png`、`home-*.png` 等。

## 7. 知识候选（已追加 `agents-guild/memory/frontend/inbox.md`）

1. **rule**：StrictMode 下「每次 GET 即计数」页面用 `startedRef` 的 `slug#attempt` 键去重，cleanup 不取消首个请求，重试换键；配 StrictMode 单次 fetch 测试。
2. **case**：sticky 侧栏若自身 `max-height + overflow-y:auto` 且是 flex 列，子卡片默认 `flex-shrink:1` 会被压扁，卡片 `overflow:hidden` 再静默裁内容 → 子项加 `flex:0 0 auto`。
3. **playbook**：金额/比例表单用字符串草稿 + `parseScaled` 整数分/bps + shared 校验/计算 + 语义指纹 dirty；失焦规范化、提交显式整数、标题错误不阻断预览。
