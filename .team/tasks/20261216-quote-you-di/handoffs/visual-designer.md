# visual-designer 交付单 — 20261216-quote-you-di

- 结论：**done**（设计契约 v1.0 已交付，待协调者冻结；未写任何业务代码）
- 日期：2026-12-16 ｜ 共享任务：`task-3`（claim → complete）
- 产出：`contracts/design.md`（413 行，11 节 + 交接约定）+ 本交付单 + 3 条知识候选
- 依据：角色卡、`memory/visual-designer/INDEX.md`/`rules.md`/playbooks/cases/inbox、`task.md`、`plan.md`、`contracts/ux.md`（§0–§15 通读，重点 §3、§4–§10、§14）、`contracts/api.md`（§2 DTO、§3.4 advice）、`contracts/architecture.md`（技术栈/目录/前端约定）、`.team/knowledge/INDEX.md`、`AGENTS.md`。

## 产出清单（design.md 章节）

1. **概念与气质**：`一本摊开的账本，一单一张体检单，一枚朱红图章`；可信、有底气、略带幽默；三条视觉戒律（朱红只盖结论 / 一个主答案一把尺 / 纸与墨不堆卡片）；风格红线（无紫蓝渐变、玻璃、通用大圆角卡片墙、外链字体/图标）。
2. **§2 颜色 token**：`src/styles/tokens.css` 可复制 `:root`（纸 5 级、墨 4 级、账本线 3、朱红 7、健康四档 11、focus/overlay/toast）；**13 行实测对比度表**（WCAG 相对亮度脚本逐对计算）。
3. **§3 字体与字阶**：零外链中文字体栈（Songti SC 标题 / PingFang SC 正文 / 等宽仅用于 slug）；`--text-xs … --text-hero/--text-metric` 共 10 档 + 行高/用途；`.num` 等宽数字规则。
4. **§4 空间/圆角/边框/阴影/动效/层级**：4px 基 13 档间距、2/4/8/12 圆角、3 个阴影、动效 token、z-index、容器/底栏/安全区 token；全局 `:focus-visible` 与 reduced-motion 可复制 CSS。
5. **§5 布局网格**：首页（1440×900 首屏预算、Hero 双列、各区块）、工作台（统计账头 4 列 + 账本行 7 列 grid）、编辑器（≥1024 双栏 `1fr/minmax(420,480)` + sticky report + 移动底栏 + 键盘弹起）、分享页（760 窄版卡、移动底栏、已确认态）；各页 390 折叠规则与 404/加载/错误/空态位置。
6. **§6 签名装置「报价体检单」**：`.seal` 朱红健康度图章（76/60px、双线印、角度、`seal-in` CSS、可复制）、`.ruler` 底线尺（域 = max(total, required)、斜纹缺口、菱形/竖线刻度、`aria-hidden`）、体检单抬头双线 + 账本行 + 建议块 + 折叠区；**v1 不展示 `healthScore`**。
7. **§7 组件规范**：全局状态词汇（default/hover/active/focus-visible/disabled/error/loading/empty）；按钮 5 变体 + disabled；徽标（健康 4 + 待完善 + 3 状态）；输入 6 态 + 前后缀 + 错误/条目行/模板卡/候补；错误条/摘要/Toast/对话框/空态/骨架/分享链接框/header/footer。
8. **§8 健康度四档**：`健康/偏紧/危险/亏损` = 两字文字 + ●/◐/▲/✕ 形状 SVG + 成组色 fg/bg/line + 图章角度（-3/-5/-6/+2°）；亏损实心墨底反白最醒目、健康最克制；给出可复制 SVG path。
9. **§9 移动端（390）与安全区**：`viewport-fit=cover`、`env(safe-area-inset-*)`、底栏 64/72 + safe、页面底留白、键盘弹起策略、44px 触控、溢出排查（1440/390/320/200%）。
10. **§10 分享页打印**：可复制 `@media print`（A4 16/14mm、白底黑字、隐藏交互、`thead` 重复、`break-inside`、仅图章保留朱红）；提醒用 `@media screen` 限定移动堆叠。
11. **§11 可访问性自检**（9 项勾选 + 实测数字）；**§12 交接与实现约定**（tokens.css/base.css 建议、禁止魔法值、必须复用规则、QA 视觉检查 7 条）。

## 关键视觉决策（新增 token 与理由）

- **无既有设计系统可复用**：项目除 `architecture.md`「设计 token 来自 design.md」外没有任何 CSS/token/组件；本契约全部一次新建，不复用第三方 UI 框架；组件全部用原生语义元素 + CSS 变量。
- **暖纸 + 墨 + 朱红**：`--paper #F3EDDC` / `--ink #211A14` / `--seal #B33924`。主 CTA 用**墨黑底反白**（`--ink` + `--paper-raised`），朱红只用于图章、已确认、链接/强调、错误、focus（每屏 ≤5%）——避免「红 = 主按钮」与「红 = 危险」打架，也是与通用 SaaS 的分水岭。
- **健康四档成组色**：每档 `fg / bg / line` 独立（healthy/tight/danger/loss），不拿 `--seal` 当 `--danger`；亏损用实心墨底反白，权重最高。
- **`--control-border #877B66`**：为可交互控件单列 token，保证对 `--paper-raised` 3.95:1、对 `--paper` 3.55:1（≥3:1）：普通 `--rule` 只有 1.3–1.5:1，不能做输入边框。
- **`--seal-strong #9C2C19` 拆档**：用于小字错误/危险/焦点（6.44–7.16:1），与 `--seal #B33924`（5.09–5.66）分开，避免同一色在不同底上踩线。
- **`--ink-4` 仅装饰**：在纸底 3.31–3.68:1，不承载文字（已写明）；`--ink-3` 在纸/raised/sunken 为 5.42/6.03/4.95，可做辅助字、placeholder、禁用文字。
- **新增布局/尺寸 token**（`--container*`、`--header-h`、`--bottom-bar-h`、`--share-bar-h`、`--sticky-top`、`--control-h`、`--tap`、`--section-y`、safe-area）：给前端可复制，避免各页自定魔法值；`--header-h` 在 <768 覆盖为 56。
- **新增 `--ink-press` / `--seal-solid-hover/active` / `--paper-pressed`**：补齐按钮 active 态，避免 opacity 或临时调色。

## 对比度与关键尺寸自检（实测）

- 脚本：WCAG 2.1 相对亮度 + 0.05，对 `design.md` §2 的 hex 逐对计算（全部见 §2 表）：
  - 正文/辅助字最低 **4.95:1**（`--ink-3` on `--paper-sunken`；禁用文字）；`--ink` on paper/raised/sunken = **14.69/16.34/13.41**；`--ink-3` on paper/raised = **5.42/6.03**。
  - `--seal` on paper/raised = **5.09/5.66**；`--seal-strong` on paper/seal-tint/seal-tint-press = **6.44/6.08/5.27**。
  - 四档徽标：健康 **6.98**、偏紧 **6.17**、危险 **6.08**、亏损反白 **15.94**（图形 **9.35**）。
  - 主按钮：raised on ink/ink-2/ink-press = **16.34/10.71/18.06**；危险实心按钮 = **7.16/8.71/10.74**。
  - 控件边框：**3.95/3.55**（≥3:1）；focus 环：**6.44/7.16/5.88**（≥3:1）；`--ink-4` 仅装饰（3.31–3.68，已禁用为文字色）。
- 尺寸：间距仅 4–128 的 13 档；圆角 2/4/8/12/999（无 20px+ 卡片）；正文字号 ≥16（移动输入 16）；辅助 ≥12；按钮 44（lg 52）；触控/图标按钮 44×44；行高 ≥56（列表 64）；输入 44；容器 1200/1240/760；header 64（移动 56）；底栏 64/72 + safe-area；封面首屏预算：header 64 + hero ≤ 约 800 < 900；390 首屏 H1 + 副标题 + 主 CTA。
- 状态覆盖：default / hover / active / focus-visible / disabled / error / loading / empty 全部有规范；健康四档 + 待完善；状态三态；已确认只读；模态、Toast、骨架、错误条均列出。
- **未验证**：① 当前仅有契约、没有实现，未做真实浏览器截图/取色器验收；② 对比度是脚本计算 hex 的结果，不是浏览器渲染后采样；③ 字体渲染依赖用户系统（macOS 有 Songti SC/PingFang SC，Windows 退到 SimSun/微软雅黑，Linux 退到 Noto CJK），未在其他平台实机截图；④ 暗色不做（见下）。这些留给 frontend 实现后 QA 按 §12 QA 清单验收。

## 待 lead 知悉/确认（均不阻塞前端开工，默认按 design.md）

1. **首版仅浅色**：`color-scheme: light`，不随系统反色（暖纸即品牌；暗色需另立契约并重测对比）。任务中 dark 为 optional。
2. **`healthScore` 不展示**：ux §13.2 列为可选；避免与四档打架，v1 仅图章+四档+尺。
3. **主按钮墨黑、朱红只盖章**：若 lead 一定要「红底主 CTA」，只需将 `.btn--primary` 换 `--seal-strong`（对比 7.16 已达标），但会削弱「朱红只盖结论」和红=danger 的区分；建议维持现方案。
4. **首页三张痛点卡的「漏/扣/让」墨线单字方框**是可选装饰（aria-hidden），删掉不影响布局与验收。
5. **首页示例卡/客户页已确认章的图章** 是视觉装置的一部分，文字/数字仍按 ux 原文；未新增任何业务文案。已确认页图章出现位置以 ux「顶部成功区」为准。

## 与既有系统的差异

- 项目无既有设计系统/组件库/品牌素材（无 logo 位图；品牌字标 = 宋体「报价有底」+ 20px 朱红方印「底」，纯 CSS/文字，无版权素材、无外链资源）。
- 未引入 Tailwind、UI kit、图标库、Web Font；组件全部原生 HTML + CSS 变量（符合 architecture「不引 UI 框架/状态库」）。

## 知识候选（已追加 3 条到 `agents-guild/memory/visual-designer/inbox.md`，仅追加）

1. `rule`：把高饱和品牌色限定为「结论/印章/错误/focus」，主 CTA 用墨色，避免品牌强调色与危险语义色打架，也避免通用 SaaS 观感。
2. `playbook`：多档状态（如报价健康度）用「文字 + 形状（●◐▲✕）+ fg/bg/line 成组色 + 位置/角度」四重编码，灰度/色弱可辨；负值保留 `-` 作冗余。
3. `rule`：可交互控件边框、focus 环、浅底上的状态文字要分开取 token 并按最不利底色实测（≥3:1 / ≥4.5:1）；正文配色通过不代表 UI 边界达标。
