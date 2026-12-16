# 视觉设计契约 — 「报价有底」MVP

- 状态：frozen v1.0（协调者 2026-12-16 冻结）｜角色：visual-designer｜任务：20261216-quote-you-di｜日期：2026-12-16
- 依据：`task.md`、`contracts/ux.md`（frozen v0.3）、`contracts/api.md`（v1）、`contracts/architecture.md`（v1）、`.team/knowledge/INDEX.md`、`AGENTS.md`
- 读者：frontend、coordinator（QA）、lead
- 权威：颜色/字体/间距/组件外观以本文为准；路由、字段、文案、数字、计算口径以 `ux.md` / `api.md` 为准。本文只定视觉，不写业务逻辑、不改文案。

## 1. 概念与气质

**方向：一本摊开的账本，一单一张体检单，一枚朱红图章。**
把一份报价变成可核对、可留档的「体检单」：纸是暖的，字是墨的，数字像账本一样对齐；只有结论值得盖章。

- **气质**：可信（像认真核对过的账单）、有底气（主数字大、账目对齐、经得起算）、略带幽默（「亏损」章盖歪 2°；「不盖章，不算数」）。
- **三枚视觉戒律**
  1. **朱红只盖在结论上**：`--seal*` 只用于图章、已确认、关键强调、错误、焦点；不做大面积底色、不用渐变；全站只保留朱红一个高饱和强调色（健康度四档为语义色，不成片出现）。
  2. **一个主答案，一把尺**：每屏最大字号只给「真实时薪」与「报价总额」；「达标底线」用底线尺（§6.2）表示；其余指标退到 14–18px 墨色账本行。
  3. **纸与墨，不堆卡片**：层级靠三级纸色 + 1px 账本线 + 留白 + 字重；卡片阴影极轻；hover 不改布局、不浮起。
- **取舍**：放弃热闹的通用 SaaS 观感（多彩卡片、大圆角、玻璃、渐变、插画），换取财务单据般的可信度与「有底」这个记忆点。
- **记忆装置**：`体检单` = 抬头双线 + 朱红健康度图章 + 底线尺 + 账本式指标行 + 建议栏；客户确认后，分享页盖「已确认」章并落确认时间。
  图章只出现在 3 处：首页示例卡（偏紧）、编辑器体检单（四档之一）、已确认分享页（已确认）。其余状态一律用文字徽标，不盖图章。
- **风格红线**：禁止紫/蓝渐变、玻璃拟态、通用圆角卡片墙、纯白 `#FFF` 大底、霓虹色、emoji 图标、外链字体/图标 CDN、彩色阴影、滚动入场动画、装饰性大插画。

## 2. 颜色 token（`src/styles/tokens.css`，复制即用）

```css
:root {
  color-scheme: light;                /* 首版只做浅色：暖纸即品牌，不随系统反色 */
  /* 纸：三级底色 + 交互态 */
  --paper: #F3EDDC;                  /* 页面画布 */
  --paper-raised: #FCF9F2;           /* 卡片 / 单据 / 输入框 */
  --paper-sunken: #EAE3D0;           /* 凹槽：骨架、禁用、表头、进度轨 */
  --paper-hover: #F4EEE0;            /* 行 / 次级 hover */
  --paper-pressed: #E3DBC8;          /* 次级 active */
  /* 墨：四级文字 + 主按钮 */
  --ink: #211A14;                    /* 标题 / 正文 / 主按钮底 */
  --ink-2: #43392F;                  /* 副文案 / 主按钮 hover */
  --ink-press: #12100D;              /* 主按钮 active */
  --ink-3: #695E4F;                  /* 辅助 / 占位符 / 禁用文字 */
  --ink-4: #8C806D;                  /* 仅装饰线/图标，禁止承载文字 */
  /* 账本线 */
  --rule: #D9D0BC;                   /* 分隔、卡片描边 */
  --rule-soft: #E7DFCC;              /* 行内更弱分隔 */
  --control-border: #877B66;         /* 可交互控件边框（对 raised 3.95:1） */
  /* 朱红：只盖结论 */
  --seal: #B33924;                   /* 链接 / 强调文字（对 raised 5.66:1） */
  --seal-strong: #9C2C19;            /* 错误文字、focus、危险实心底 */
  --seal-solid-hover: #872415;
  --seal-solid-active: #6F1D11;
  --seal-tint: #F7E3DA;              /* 危险/错误浅底 */
  --seal-tint-press: #EFD2C6;
  --seal-line: #E2A390;
  /* 健康度四档（fg / bg / line 必须成组，见 §8） */
  --healthy: #1C5842; --healthy-bg: #E3EEE5; --healthy-line: #9CBFAC;
  --tight: #74500C;   --tight-bg: #F8ECCD;   --tight-line: #D7B56B;
  --danger: #9C2C19;  --danger-bg: #F7E3DA;  --danger-line: #E2A390;
  --loss-bg: #241C16; --loss-fg: #FCF9F2;    --loss-icon: #F4B29E;
  /* 其它 */
  --focus: #9C2C19;
  --overlay: rgba(33, 26, 20, .48);
  --toast-bg: #211A14; --toast-fg: #FCF9F2;
}
```

- **用法**：正文/标题只用 `--ink/--ink-2/--ink-3`；`--ink-4` 在纸底不足 4.5:1（3.31–3.68），仅用于装饰。健康四档只用各自成组 token，不用 `--seal` 代替 `--danger`。朱红面积每屏 ≤5%（图章 + 链接 + 错误 + focus）。无渐变；不引入表外颜色（含 inline style）。
- **实测量**（WCAG 2.1 相对亮度，由脚本逐对计算）：

| 前景 / 背景 | 对比度 | 用途 / 门槛 |
|---|---|---|
| `--ink` on `--paper` / `--paper-raised` / `--paper-sunken` | 14.69 / 16.34 / 13.41 | 正文、标题（≥4.5） |
| `--ink-2` on `--paper` / `--paper-raised` / `--paper-hover` | 9.63 / 10.71 / 9.73 | 副文案、按钮文字 |
| `--ink-3` on `--paper` / `--paper-raised` / `--paper-sunken` | 5.42 / 6.03 / 4.95 | 辅助字、placeholder、禁用字（≥4.5） |
| `--ink` on `--paper-hover` / `--paper-pressed` | 14.85 / 12.46 | 行 hover、次级 active |
| `--seal` on `--paper` / `--paper-raised` | 5.09 / 5.66 | 文字链接、强调 |
| `--seal-strong` on `--paper` / `--seal-tint` / `--seal-tint-press` | 6.44 / 6.08 / 5.27 | 错误文字、危险徽标、危险幽灵按钮 |
| `--healthy` on `--healthy-bg` / `--tight` on `--tight-bg` | 6.98 / 6.17 | 健康、偏紧徽标 |
| `--loss-fg` on `--loss-bg` / `--loss-icon` on `--loss-bg` | 15.94 / 9.35 | 亏损反白徽标与图标 |
| `--paper-raised` on `--ink` / `--ink-2` / `--ink-press` | 16.34 / 10.71 / 18.06 | 主按钮（default / hover / active） |
| `--paper-raised` on `--seal-strong` / `--seal-solid-hover` / `--seal-solid-active` | 7.16 / 8.71 / 10.74 | 危险实心确认按钮 |
| `--control-border` vs `--paper-raised` / `--paper` | **3.95 / 3.55** | 控件边框 ≥3:1 |
| `--focus` vs `--paper` / `--paper-raised` / `--paper-sunken` | **6.44 / 7.16 / 5.88** | focus 环 ≥3:1 |
| `--paper-raised` on `--ink`（`.on-ink` 上的 focus 环替代色） | 16.34 | 墨底上的焦点环 |

## 3. 字体与字阶（零外链；离线可用）

```css
:root {
  --font-display: "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "SimSun", serif;
  --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei",
               "Noto Sans CJK SC", "Source Han Sans SC", sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  --leading-tight: 1.12; --leading-snug: 1.3; --leading-normal: 1.65; --leading-ui: 1.4;
  --measure: 62ch;
  --text-xs: .75rem; --text-sm: .875rem; --text-md: 1rem; --text-lg: 1.125rem; --text-xl: 1.375rem;
  --text-2xl: 1.75rem; --text-3xl: 2.25rem; --text-4xl: 3rem;
  --text-hero: clamp(2.5rem, 1.25rem + 4.4vw, 4.5rem);   /* 40 → 72 */
  --text-metric: clamp(2.25rem, 1.5rem + 2vw, 3.25rem);  /* 36 → 52 */
}
```

| Token | 字号 / 行高 | 字体 · 字重 | 用途 |
|---|---|---|---|
| `--text-xs` | 12 / 18 | sans 500 | 图注、表头、更新/查看次数、helper 极短标注 |
| `--text-sm` | 14 / 22 | sans 400–600 | 表单 label、helper、徽标、次要按钮、账本行标签 |
| `--text-md` | 16 / 26 | sans 400–600 | 正文、输入框、主按钮；移动端正文与输入不得小于 16 |
| `--text-lg` | 18 / 28 | sans 500 | 导语、副标题、建议首条（等级句） |
| `--text-xl` | 22 / 30 | display 700 | 卡片标题 h3、空状态标题、对话框标题 |
| `--text-2xl` | 28 / 36 | display 700 | 工作台 h1、区块标题 h2（移动）、统计数值 |
| `--text-3xl` | 36 / 44 | display 700 | 区块标题 h2（桌面）、分享页/编辑页 h1 |
| `--text-4xl` | 48 / 55 | sans 700 `.num` | 分享页「报价总额」、Hero 示例大数字 |
| `--text-hero` | 40–72 / 1.12 | display 700 | 仅首页 H1 |
| `--text-metric` | 36–52 / 1.1 | sans 700 `.num` | 仅体检单「真实时薪」 |

- **规则**：H1/H2 用 `--font-display` + `text-wrap: balance`，正文 `text-wrap: pretty`，段落最大 `--measure`；图章字、品牌字标也用 display。标题/正文/按钮不加 `letter-spacing`、不做斜体（中文不合成斜体）、不用全大写眉题。
- **数字**：所有金额、时薪、百分比、数量、日期加 `.num { font-variant-numeric: tabular-nums lining-nums; font-feature-settings: "tnum" 1, "lnum" 1; }`；用 sans，不用 mono；表格/账本中右对齐、`white-space: nowrap`。`--font-mono` 只用于分享链接/slug。
- **层级**：每屏 h1 唯一；h1→h2→h3 不跳级；不使用 `!important` 调字号；正文 16、辅助不小于 12；移动输入 16px 防 iOS 放大。

## 4. 间距、圆角、边框、阴影、动效、层级（同一 `:root` 的第二段，可合并）

```css
:root {
  /* 间距：4px 基、13 档；不得新增 6/10/18/28 等表外值 */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px; --space-5: 20px;
  --space-6: 24px; --space-7: 32px; --space-8: 40px; --space-9: 48px; --space-10: 64px;
  --space-11: 80px; --space-12: 96px; --space-13: 128px;
  /* 圆角：印刷品的克制，不出现 20px+ 通用大圆角 */
  --radius-xs: 2px; --radius-sm: 4px; --radius-md: 8px; --radius-lg: 12px; --radius-full: 999px;
  /* 边框 */
  --bw-1: 1px; --bw-2: 2px;
  /* 阴影：只允许这三个；按钮无阴影、无彩色阴影 */
  --shadow-card: 0 1px 0 rgba(42, 33, 23, .05), 0 12px 28px -24px rgba(42, 33, 23, .35);
  --shadow-float: 0 20px 44px -20px rgba(34, 26, 20, .34), 0 2px 0 rgba(34, 26, 20, .05);
  --shadow-inset: inset 0 1px 2px rgba(42, 33, 23, .06);
  /* 动效 */
  --dur-fast: 120ms; --dur-base: 180ms; --dur-slow: 260ms;
  --ease-out: cubic-bezier(.22, .8, .36, 1);
  --ease-stamp: cubic-bezier(.2, 1.5, .4, 1);
  /* 层级 */
  --z-header: 30; --z-report: 20; --z-bottom-bar: 40; --z-overlay: 80; --z-dialog: 90; --z-toast: 100;
  /* 布局与控件尺寸 */
  --container: 1200px; --container-editor: 1240px; --container-share: 760px;
  --gutter: clamp(16px, 4vw, 32px);
  --header-h: 64px; --bottom-bar-h: 64px; --share-bar-h: 72px; --sticky-top: 88px;
  --control-h: 44px; --control-h-lg: 52px; --tap: 44px;
  --section-y: clamp(56px, 8vw, 112px);
  --safe-top: env(safe-area-inset-top, 0px); --safe-bottom: env(safe-area-inset-bottom, 0px);
}
@media (max-width: 767px) { :root { --header-h: 56px; } }
```

- **间距用法**：卡片内边距桌面 24–32、移动 16–20；区块上下 `--section-y`；网格间距 16/24；表单字段纵向 20、label 与控件 8、helper 与控件 4；按钮组 8–12。页面左右统一 `max(var(--gutter), env(safe-area-inset-left/right))`。
- **焦点（全局，复制即用）**：
  ```css
  :where(a, button, input, select, textarea, summary, [tabindex]):focus-visible {
    outline: 2px solid var(--focus); outline-offset: 2px; border-radius: inherit;
  }
  .on-ink :focus-visible { outline-color: var(--paper-raised); }
  ```
  永不 `outline: none` 而不给替代；焦点环不随 hover 消失。
- **动效**：hover/focus 120ms `--ease-out`；图章落下 180ms `--ease-stamp`（仅健康度变化时一次）；对话框/Toast 180ms；骨架 shimmer 1.4s 循环。**不做**滚动入场、不闪烁、不自动轮播、不长时间循环（骨架除外）。`prefers-reduced-motion: reduce` 时全局关过渡/动画与平滑滚动，图章保留静态角度（见 §6.1 CSS）：
  ```css
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; scroll-behavior: auto !important; } }
  ```
- **纸纹**：可选、非必需；若加：8×8 `feTurbulence` SVG data-URI，`opacity:.035`，固定覆盖 `pointer-events:none`；不得引用外链图片。无把握就不加，平涂暖纸已成立。

## 5. 布局网格

**断点（mobile-first）**：`<768` 移动（390 基准）｜`768–1023` 平板（单栏）｜`1024–1279` 桌面（双栏）｜`≥1280` 宽屏（容器到顶）。媒体查询只写 `min-width:768px / 1024px / 1280px` 与 `max-width:767px`；分享页移动堆叠规则必须写 `@media screen and (max-width:767px)`，避免打印时被套用。

**通用**：`box-sizing:border-box`；容器 `margin-inline:auto; padding-inline:max(var(--gutter), env(safe-area-inset-left/right))`；所有网格子项 `min-width:0`；长文本 `overflow-wrap:anywhere`；`html { scroll-padding-top: calc(var(--header-h) + 16px); }`；页面 `overflow-x: clip`（仅兜底，仍须逐页验 `scrollWidth ≤ innerWidth`）。头部 64px：纸底、底部 1px `--rule`、`position:sticky; top:0; z-index:30`（移动 56px）。

### 5.1 首页 `/`（1440×900 首屏预算 ≤900）

```
header 64 | 品牌(Songti 22 + 20px 朱红「底」方印) … 锚点导航(14) … 打开工作台(secondary)
Hero  1200 容器, 上48 下64: 左 1.08fr | 右 0.92fr(min 380)  gap 56, align center
  eyebrow 14 ink-2 · H1 --text-hero(≤2行) · 副标题 18/28(--measure) · [免费体检我的报价 lg 52] [看看怎么算 文字链]
  信任行 12 ink-3（按 ux 原文） ｜ 右：体检单示例卡 460×~440（配 76px「偏紧」图章，见 §6）
#pain   y-section: 标题组(左对齐) → 3 列 gap 16；卡 = raised/1px rule/radius 12/pad 24；左上 32px 墨线方框单字「漏/扣/让」
#how    y-section: 标题组 → 3 列 gap 24，每列顶部 1px ink 线；大号宋体数字 1/2/3（48px，ink）+ h3 22 + 正文 16；底部文字 CTA
#pitfalls y-section: 「误区 ↔ 纠正」两列账本行 (5fr|7fr, gap 32)，行间 1px rule-soft；误区用「✕(--seal-strong) + 引用」(display 22, ink-3)，纠正用正文 + 3px 墨色左竖条
#pricing  y-section: 居中标题组 → 2 卡 max 920，gap 24；Free=raised+顶部 2px ink；Pro=paper 底+1px 虚线 control-border+中性「候补中 · 当前不收费」徽标；价格 48 `.num`
#waitlist y-section: 一块 raised 单据(max 880, pad 32/40, 顶部 2px ink): 左文案 | 右邮箱表单(桌面 inline, 移动 stacked)
footer 1200: 顶部 2px ink + 1px rule 双线；左品牌+一句话，右锚点链接；底行 12 ink-3
```
- Hero 双列 ≥1024；`768–1023` 单列（示例卡在 CTA 之后）；`<768` 单列：header 只留品牌 + 「打开工作台」(次要按钮高 44)，H1 40px，主 CTA 全宽，示例卡紧随（可横向压缩到全宽，不横向滚动）。`#pain/#how/#pitfalls` 在 `<1024` 全部纵向堆叠，编号/单字方框在上。锚点标题滚动偏移由 `scroll-padding-top` 负责。

### 5.2 工作台 `/app`

```
AppHeader 64 (品牌→/ · 「工作台」14) | 容器 1200
标题行: h1 36 display「报价工作台」+ 副标题 16 ink-3  |  右：「新建报价」primary (移动: 标题下方全宽)
统计账头: raised 单据 (1px rule, radius 12, 无叠加阴影) grid 4 列；格间 1px rule 竖线；每格 pad 20 24：
  label 14 ink-3 · 数值 28/700 `.num` · 副文案 12 ink-3；空值「—」+「暂无报价」
列表: raised 单据 (radius 12, 1px rule)；表头 12 ink-3 (桌面)：
  grid-template-columns: minmax(0, 2.2fr) 104px 132px 132px 92px 128px 48px
  列：报价(名称 16/500 单行省略 + title 提示 + 更新于 12 ink-3) | 健康度 | 客户端总价 | 真实时薪 | 利润率 | 客户状态 | 删除
行: min-height 64, padding 12 16, 行间 1px rule-soft；hover 背景 --paper-hover；标题可点(<a>) + 整行 ::after 覆盖；删除按钮 z-index 1
```
- 数值列右对齐 `.num`；「删除」44×44 danger-ghost 图标，`aria-label="删除报价：{名称}"`，与行点击分离；无行内阴影。
- **1024–1199**：隐藏「利润率」列（grid 去掉 92px）；**<1024**：列表降级为纵向行卡片（raised 内每行独立分隔，`grid: 标题/状态 → 健康度+总价+时薪 → 更新时间+删除`），不出现横向表格；**<768**：统计 2×2（`grid-template-columns:1fr 1fr`；内部 1px rule 分隔），标题下的「新建报价」全宽，行卡片标题最多 2 行，删除独立 44×44。
- 空状态（加载成功且 0 条才显示）：raised 面板 `border:1px dashed var(--control-border)`，居中 pad 48 24，标题 28 display「还没有报价」，正文 16 ink-3，主按钮「新建报价」；统计显示「—」。加载 = 4 块统计骨架 + 3 行列表骨架（`aria-busy`）；错误 = 同位置错误面板（标题「报价加载失败」+ 正文 + 「重试」primary），不得闪空状态。

### 5.3 报价编辑器 `/app/new`、`/app/quotes/:id`

```
AppHeader 64 → 容器 1240
面包屑 14 ink-3 (工作台 / 新建报价) → 标题行 h1 36 + 状态徽标(编辑页) 
≥1024: grid: minmax(0, 1fr) minmax(420px, 480px); gap 32; align-items:start   (左≈7/12 右≈5/12)
  左：模板条(仅新建) → 表单单据(3 个分组) → [保存报价 primary] + 删除报价(弱, 编辑页) 
  右：体检单 sticky (top: var(--sticky-top); max-height: calc(100dvh - var(--sticky-top) - 24px); overflow:auto; overscroll-behavior:contain)
      → 客户分享面板(已保存编辑页) 
<1024: 单栏，顺序 = 模板 → 表单(含保存按钮) → 体检 → 分享 → 删除；不 sticky
<768 : 固定底部条 + 页底 padding: calc(var(--bottom-bar-h) + var(--safe-bottom) + 24px)
```
- 表单单据：`raised`，`1px rule`，`radius 12`，`pad 24`（≥1280 为 32）；分组标题 h2 22 display，组间 `--space-7` + 顶部 1px rule；图注/说明 12–14 `--ink-3`。条目区为内嵌分组（fieldset），行布局见 §7.4。模板条：小标题 14/600「没有头绪？从模板开始」+ 3 张卡，间距 12。
- 右栏体检单见 §6；「客户分享」「删除报价」在右栏/表单末尾，视觉权重低于「保存报价」。已确认只读：顶部 `paper-sunken` 锁定提示条 + 图章/徽标；字段 `readonly` 样式（§7.4）；隐藏保存、添加/删除条目；分享区「复制链接」升为主操作。
- 移动底栏（`<768`）：`position:fixed; inset:auto 0 0; z-index:40; background:var(--paper-raised); border-top:1px solid var(--ink); box-shadow:var(--shadow-float); padding:8px 16px calc(8px + var(--safe-bottom)); min-height:calc(var(--bottom-bar-h) + var(--safe-bottom))`。左：健康度小徽标 + 真实时薪 16/700 `.num`（按钮，点击平滑滚动到体检，`aria-label="查看报价体检：{等级}，真实时薪 ¥…/时"`）；右：「保存报价」primary，高 44，`min-width:120px`。待完善时左显示「待完善 · 补齐后查看」，保存按钮**仍可点**（触发校验）。已确认只读：不显示保存，左显示「已确认，报价已锁定」。键盘弹起：若 body 加 `.keyboard-open`，隐藏底栏并在表单末尾显示同款保存按钮（同一时刻只存在一个）。Toast 位于底栏之上：`bottom: calc(var(--bottom-bar-h) + var(--safe-bottom) + 12px)`。
- 平板 768–1023：单栏、无固定底栏、无空间时保存按钮在表单末尾（高 44/52 可视）。桌面：保存按钮位于左栏表单末，左对齐；删除为文字次级按钮置于其右侧 16px 或页面更下方。
- 编辑页加载：表单与报告骨架（`aria-busy` + 视觉隐藏「正在加载报价…」）；加载失败：错误面板「报价加载失败」+「重试」+「返回工作台」；404：空状态页「这份报价不存在或已被删除」+「返回工作台」primary +「新建报价」secondary。

### 5.4 客户分享页 `/q/:slug`

```
极简头: 64 (仅品牌 → /，无导航)  容器 760 (居中)
主卡: raised / 1px rule / radius 12 / pad 40 (移动 20) / max 760
  顶行: 「报价单」12 ink-3(仅此一处小标签) + 右侧状态徽标(待确认/已确认)
  H1 36 display 报价名称 · 辅助句 16 ink-3
  明细表: 列 项目(左) 数量(右) 单价(右) 小计(右)；表头 12 ink-3 / 行 16-14, 行间 rule-soft；金额右对齐 `.num`
  合计区: 条目合计行 → 优惠行(>0 时, `-¥500.00`) → 双线(2px ink + 细线) → 「报价总额」14 ink-3 + 金额 48 `.num`(最大视觉)
  确认说明 14 ink-3 · [确认报价] primary lg 全宽(卡内桌面) · 脚注 12 ink-3
  <768: 卡全宽(左右 16)，明细表改纵向条目(名称换行；`数量 × 单价` 14 ink-3 + 小计 16/600 右对齐)；确认按钮移入固定底栏
```
- 已确认态：**卡片顶部**优先显示成功区（首屏可见）——右侧 76px「已确认」朱红图章（移动 60px），左侧「你已确认这份报价」22 display + 说明 16 ink-3 + `确认时间：YYYY-MM-DD HH:mm` 14 ink-3；不再显示确认按钮（底栏消失或改为不可点状态）。
- 确认失败：按钮恢复，按钮上方显示错误条（单行：感叹图标 + 14 `--seal-strong` 文案「确认未成功，请检查网络后重试。」）；页面保持待确认，不显示已确认态。
- 移动确认底栏（`<768`）：`position:fixed; bottom:0; z-index:40; background:var(--paper-raised); border-top:1px solid var(--ink); padding:12px 16px calc(12px + var(--safe-bottom));` 内按钮全宽高 48；`main` 底部 padding ≥ `var(--share-bar-h) + var(--safe-bottom) + 24px`。
- 加载：骨架卡（小标签/标题/3 条目/总额块），`aria-busy` + 视觉隐藏「正在加载报价单…」。错误/无效链接：居中窄卡 max 520、pad 32；「链接无效」用 raised 卡 + 顶部 2px ink；标题 28 display；正文 16 ink-3；主 CTA primary 全宽/定宽，次 CTA secondary/文字链。404 全局页同此规格（标题 28，两按钮）。
- 分享页**不出现**：内部字段、查看次数、管理入口、后台导航；视觉上也不放图表/健康度（见 ux §7.1）。

## 6. 签名装置：报价体检单

**6.1 朱红健康度图章（`.seal`）** —— 尺寸：桌面 76×76，移动 60×60；抬头右侧斜置；印面透明（保留纸色）。结构：`2px currentColor` 外框（`--radius-xs`）+ `1px currentColor` 内框（`outline; outline-offset:-6px`）；上 14–16px 形状图标，下 2 字宋体 700（22px / 手机 18px），`line-height:1.1`。角度写入 `--seal-rotate`：健康 -3°、偏紧 -5°、危险 -6°、亏损 +2°（盖歪了，是唯一的玩笑点，不加抖动/脉冲）；已确认章用 `--seal-strong`、-5°。**待完善不盖图章**（用虚线中性徽标 + 三点图标）。

```css
.seal { --seal-rotate: -5deg; width: 76px; height: 76px; display: grid; place-items: center; align-content: center;
  border: 2px solid currentColor; border-radius: var(--radius-xs); outline: 1px solid currentColor;
  outline-offset: -6px; transform: rotate(var(--seal-rotate)); background: transparent;
  font-family: var(--font-display); font-weight: 700; line-height: 1.1; color: var(--tight); font-size: var(--text-xl); }
.seal[data-level="healthy"] { color: var(--healthy); --seal-rotate: -3deg; }
.seal[data-level="tight"]   { color: var(--tight);   --seal-rotate: -5deg; }
.seal[data-level="danger"]  { color: var(--danger);  --seal-rotate: -6deg; }
.seal[data-level="loss"]    { color: var(--loss-fg); background: var(--loss-bg); border-color: var(--loss-bg);
                              outline-color: var(--loss-fg); --seal-rotate: 2deg; }
.seal[data-level="accepted"]{ color: var(--seal-strong); --seal-rotate: -5deg; }
@keyframes seal-in { 0% { transform: scale(1.22) rotate(0); opacity: 0; } 60% { transform: scale(.97) rotate(var(--seal-rotate)); opacity: 1; } 100% { transform: rotate(var(--seal-rotate)); } }
.seal--live { animation: seal-in var(--dur-base) var(--ease-stamp) both; }
@media (prefers-reduced-motion: reduce) { .seal--live { animation: none; } }
@media (max-width: 767px) { .seal { width: 60px; height: 60px; font-size: var(--text-lg); } }
```
- 触发：`key={healthLevel}` 让图章在等级变化时重放一次 `seal--live`；首次加载不播。文案固定「健康 / 偏紧 / 危险 / 亏损 / 已确认」，**文字和图标始终是主信息，图章是增强**。QA 需验证 `aria-hidden="true"`（语义由旁边的可读文字/徽标承担）。

**6.2 底线尺（`.ruler`）** —— 放在体检单「达标底线」块、三项文字（`达标底线 ¥12,134.84` / `还差 ¥1,634.84 达标`）之下；`aria-hidden="true"`（信息已由文字完整给出）。
- 轨道：高 8px，宽 100%，`--paper-sunken`，`--radius-xs`；域 = `max(totalCents, requiredTotalCents)`（JS 用整数分算百分比，写入 `--now` / `--target` 两个 CSS 变量，禁止在前端重算健康判定）。
- 已报段：0→`--now`，未达标 `--ink`，已达标 `--healthy`；未达标时的缺口 `--now`→`--target` 用 135° 斜纹 `repeating-linear-gradient(135deg, var(--seal-line) 0 2px, var(--seal-tint) 2px 7px)`（形状 + 图案，不只靠红）。
- 标记：当前总价 = 轨道上的 10px 菱形（ink 底 + 2px `--paper-raised` 外圈，`left: var(--now)`）；达标底线 = `2px × 20px` 的 ink 竖线（`left: var(--target)`，高出轨道上下 6px）。下方 12px 两列：左「已报 …」右「底线 …」；已达标时右侧 `--healthy`，未达标时「还差」行用 `--seal-strong`（负数另有 `-` 号，颜色不承担唯一含义）。
- 390：尺宽 100% 不减数字；两端标签允许换行，不隐藏；距上文字 8px、下文字 8px。

**6.3 体检单外观（右栏报告卡）** —— `raised`、`1px rule`、`radius 12`、`--shadow-card`、`overflow:hidden`。抬头：`pad 12 24`，底边 `2px solid var(--ink)` + 4px 下一条 `--rule-soft` 细线（双线是单据母题，仅用于此、分享总额上方、页脚）；左「报价体检单」12 ink-3，右「实时预览 · 保存后以服务端计算为准」12 ink-3。主体 `pad 24`（桌面）/ 20（移动）：
1. 顶行：左 76px 图章；右：label「真实时薪」14 ink-3 + `--text-metric`（`.num`）+ 辅助行「目标 ¥200.00/时」14 ink-3。
2. 指标账本行（5 行）：`客户端总价 / 可落袋 / 利润 / 利润率 / 利润安全垫` —— label 14 ink-3 左，值 18/600 `.num` 右，行高 36 + 1px `--rule-soft`；负值（`-¥1,455.00`）用 `--seal-strong` 且保留 `-`；利润安全垫行下方附 12px ink-3 定义说明。**不用 2×2 小卡片堆**，账本行更省空间、更可读。
3. 达标底线块：`1px rule` 顶线，pad 16 0；label「达标底线」14 ink-3 + 金额 22/700 `.num`（左）；状态句「还差 ¥1,634.84 达标」16/600 `--seal-strong`；已达标时显示「已达标」（`--healthy`）并可选「当前总价高于底线 ¥12,808.98」（14 ink-3）；其下底线尺。
4. 建议块：顶线；label「建议」14/600 ink-3；首条（`advice[0]`）= 18/28 `--ink`，左侧 3px 健康色竖条 + 左 padding 12；其余每条 14/22 `--ink-2`，6px `--ink-4` 方块作项目符号，间距 8；**原样渲染 `advice[].text`，不改字、不拼金额**；每条的 `code` 只影响小图标，不改文案。
5. 折叠区「怎么算的？」：`<details>`；`summary` 14 ink-2，44px 行高，`+`/`−` 自绘（`marker` 隐藏）；展开内容 14/22 ink-3，`border-top:1px rule-soft`，内文按 ux §6.5 原文，`white-space: pre-line`。
- 待完善：无图章、无建议、无底线尺；徽标「待完善」+ 5 个指标全 `—` + 文案「补齐必填项后显示体检结果」+ 最多 3 条问题（14 ink-2，可点定位字段）；不显示 0 / NaN / 部分数字。**不展示 `healthScore`**（v1 决策：避免与四档打架；如未来展示，只能作辅助，不得替代徽标）。

## 7. 组件规范与状态

**7.1 全局状态词汇（所有组件适用）**

| 状态 | 视觉规则 |
|---|---|
| default | 按各组件 token；按钮无阴影，卡片仅 `--shadow-card`；无渐变 |
| hover | 120ms `--ease-out`；只改底色/边框/下划线；不改布局，位移 ≤1px |
| active | 底色再深一档；仅按钮 `transform: translateY(1px)` |
| focus-visible | `outline:2px solid var(--focus); outline-offset:2px`；墨底上用 `--paper-raised`；任何组件不得去掉 outline 而无替代 |
| disabled | bg `--paper-sunken`、fg `--ink-3`、border `--rule`、`cursor:not-allowed`、无 hover/active；原生 `disabled`；文字仍 4.95:1 |
| error | 字段红边 + 图标 + 文字（§7.4）；区域级用错误条（7.5）；不只靠颜色 |
| loading | 按钮：UX 文案「保存中… / 生成中… / 提交中…」+ 14px 旋转环（2px `currentColor`，`border-right-color:transparent`，0.8s linear infinite），保持原宽度；区域：骨架（7.5）；`aria-busy` |
| empty | 居中留白：标题 + 一句说明 + 唯一主 CTA；不用插画，不显示伪数据 |

**7.2 按钮**（原生 `<button>`；链接用 `<a>`；`min-height:44px`，`padding:0 var(--space-5)`，`radius:8px`，`font:600 var(--text-md)/1 var(--font-sans)`，gap 8；`.btn--lg` = 52px / 18px / 左右 24；图标按钮 44×44 透明底，hover `--paper-hover`）

| 变体 | default | hover | active | 用途 |
|---|---|---|---|---|
| `.btn--primary` | bg `--ink`，fg `--paper-raised` | bg `--ink-2` | bg `--ink-press` | 每屏唯一主操作：首页 CTA、新建报价、保存报价、确认报价、重试、加入候补 |
| `.btn--secondary` | bg `--paper-raised`，border `--control-border`，fg `--ink` | bg `--paper-hover` | bg `--paper-pressed` | 次操作：打开客户页、复制链接、保留/继续编辑、添加条目、打开工作台 |
| `.btn--ghost` | 透明，fg `--ink-2` | bg `--paper-hover` | bg `--paper-pressed` | 低权重：看看怎么算、返回工作台 |
| `.btn--danger-ghost` | 透明，fg `--seal-strong` | bg `--seal-tint` | bg `--seal-tint-press` | 删除报价 / 删除条目触发（弱化，不与主按钮并排） |
| `.btn--danger-solid` | bg `--seal-strong`，fg `--paper-raised` | bg `--seal-solid-hover` | bg `--seal-solid-active` | 仅对话框内破坏性确认：删除报价、放弃修改并离开、覆盖并套用 |
| disabled（所有变体） | bg `--paper-sunken`，fg `--ink-3`，border `--rule`，无 hover/active | — | — | 例：提交中、删除中；**移动底栏「保存报价」在待完善时不得置灰**（点了触发校验） |

- 禁用/加载态避免整按钮 `opacity`（会拉低对比）；按钮不换行、不用阴影；窄屏主 CTA `width:100%`。加载时 `aria-busy="true"` + `disabled`，文案按 UX 原文。
- 文字链接：正文内联链接 `--seal`，常显下划线（`text-underline-offset:3px`）；导航链接 `--ink-2`，hover/focus 出下划线 + `--ink`；不把链接做成 button，不用只有颜色的链接。

**7.3 徽标**（`display:inline-flex; align-items:center; gap:6px; height:28px; padding:0 8px; border-radius:var(--radius-sm); border:1px solid; font:600 var(--text-sm)/1 var(--font-sans); white-space:nowrap`；图标 12–14px，`aria-hidden`）

| 徽标 | 图标（形状） | fg / bg / border | 出现处 |
|---|---|---|---|
| 健康 / 偏紧 / 危险 / 亏损 | 四档形状，见 §8 | `--healthy`/`--tight`/`--danger` 成组；亏损反白 `--loss-fg` on `--loss-bg` | 列表、编辑页标题、报告、底栏 |
| 待完善 | `…` 三点 | `--ink-3` / `--paper-sunken` / 1px dashed `--control-border` | 仅体检单与底栏 |
| 未分享 `draft` | 8px 空心圆 | `--ink-3` / transparent / 1px dashed `--control-border` | 列表、编辑页 |
| 待客户确认 `shared` | 12px 时钟 | `--ink-2` / `--paper-sunken` / 1px `--rule` | 列表、编辑页、分享区 |
| 已确认 `accepted` | 12px 对勾 | `--seal-strong` / `--seal-tint` / 1px `--seal-line` | 列表、编辑页、分享区 |

- 状态与健康度在列表相邻列时必须同时带文字；两种徽标形状不同（健康=圆/半圆/三角/叉，状态=空心圆/钟/勾），不靠色相区分。健康度权重：亏损最醒目（实心墨底反白），危险次之（朱红浅底+三角），偏紧（赭黄浅底），健康最克制（墨绿浅底）。

**7.4 表单控件**

| 控件状态 | 外观 |
|---|---|
| default | bg `--paper-raised`；border 1px `--control-border`；fg `--ink`；`radius:8px`；`height:44px`（桌面与移动统一）；`padding:0 12px`；`font:400 16px/1.4 var(--font-sans)`；placeholder `--ink-3`（6.03:1） |
| hover | border `--ink-2` |
| focus | border `--ink` + 全局 focus 环（2px `--focus`，offset 2） |
| error | `border-color:var(--seal-strong); box-shadow: inset 0 0 0 1px var(--seal-strong)`；下方 8px 处错误行：14px `--seal-strong` + 14px 圆形感叹图标，`aria-invalid="true"` 且 `aria-describedby` 指向 helper+error |
| disabled | bg `--paper-sunken`；fg `--ink-3`；border `--rule`；not-allowed |
| readonly（已确认页） | bg `--paper-sunken`；fg `--ink-2`；border `--rule`；保留 focus 环以便键盘复制；无 hover |
| prefix / suffix | `¥`、`小时`、`%`、`元/时`：14px `--ink-3`，绝对定位在输入内左右 12px；有前缀时 `padding-left:28px`，有后缀时 `padding-right:44px`；不遮挡输入值 |

- Label：14/500 `--ink`，与控件间距 8；helper 12/18 `--ink-3`，间距 4；必填 `*`（`--seal-strong`，`aria-hidden`）+ `required`；label 永远可见，placeholder 只给示例。条目用 `fieldset`+`legend`（视觉隐藏的「条目 N」+ 可见字段 label）。
- 字段纵向间距 20；分组之间 32 + 顶线；字段错误首次 blur 后出现、首次保存失败后改为即时校验；同一字段只显示一条。
- **条目行**：桌面 `grid-template-columns: minmax(0,1fr) 96px 160px 132px 44px; gap:12px`（名称/数量/单价/小计/删），小计右对齐 `.num`；每行底部 1px `--rule-soft` + 16px 间距。`<768`：名称全宽；第二行数量+单价各 `1fr` gap 12；第三行小计右对齐 + 删除 44×44；错误各自落在字段下方，不挤压同行。最多 50 条，仅纵向，无拖拽。删除按钮 danger-ghost，`aria-label="删除条目 N"`。
- **添加条目**：secondary + `border-style:dashed`，全宽 44px，文案「＋ 添加条目」；50 条后 disabled + 「最多添加 50 条」。删光条目后条目区显示空提示「还没有条目」（16 `--ink-3`）+「添加条目」；保存时由字段错误提示。
- **模板卡**：`<button>` 整卡；≥1024 三列 gap 12；768–1023 可三列或两列；`<768` 纵向全宽。`min-height:76px; padding:14px 16px; text-align:left; background:var(--paper-raised); border:1px solid var(--rule); border-radius:var(--radius-md)`；title 14/600 ink + desc 12 ink-3；hover：border `--ink-2` + bg `--paper-hover`；active `--paper-pressed`；disabled（模板加载/套用中）：bg sunken、fg ink-3；无「已选中」态。加载骨架 3 张 + 「正在加载模板…」；失败 = 同行 14 ink-3 文案 + 文字按钮「重试」。
- **候补表单**：桌面 inline（input `flex:1` + primary，gap 8），`<768` 纵向全宽；状态信息紧接输入下方：成功 = 对勾图标 + `--healthy` on `--healthy-bg`（radius 8，padding 8 12）；重复 = 信息图标 + `--ink-2` on `--paper-sunken`（中性，非报错）；错误 = 感叹图标 + `--seal-strong` 文本。输入保留，按钮恢复。

**7.5 反馈与容器**

| 组件 | 规格与状态 |
|---|---|
| 错误条（保存/加载/409/404） | bg `--seal-tint`；border 1px `--seal-line`；border-left 4px `--seal-strong`；radius 8；padding 12 16；图标 16 `--seal-strong` + 文案 14/22 `--ink`；`role="alert"`；持久显示，不自动消失；操作用 secondary（重试/刷新页面/返回工作台）。输入保留 |
| 错误摘要（表单顶部） | 同错误条；标题 16/600「还有 N 项需要修正」；`role="alert"` 且可聚焦；位于表单单据顶部、第一组字段之前 |
| Toast | bg `--toast-bg`；fg `--toast-fg`；`font:500 var(--text-sm)/1.45 var(--font-sans)`；padding 12 16；radius 8；`--shadow-float`；`max-width:calc(100vw - 32px)`；桌面 `bottom:24px` 居中，移动 `bottom:calc(var(--bottom-bar-h) + var(--safe-bottom) + 12px)`；`role="status"`；约 3s 自动消失；错误提示必须另有内联持久提示 |
| 对话框 | 遮罩 `--overlay`；面板 bg `--paper-raised`；border 1px `--rule`；radius 12；`--shadow-float`；桌面宽 ≤440、padding 24；`<768` 宽 `calc(100vw - 32px)`、按钮纵向全宽（安全操作在上、破坏性在下）；标题 22 display；正文 16/26 `--ink-2`；默认焦点在安全操作，Esc/遮罩关闭，焦点陷阱并在关闭后归还；`aria-modal="true"` + `aria-labelledby`；删除中「删除中…」+ 环；失败在按钮上方 14 `--seal-strong`；成功由 Toast 反馈 |
| 空状态 | 居中，`padding:48px 24px`；标题 22–28 display；说明 16 `--ink-3`；一个 primary CTA；工作台空面板用 1px dashed `--control-border`，分享无效/加载错误用 raised 卡；不用插画与伪数据；空状态与加载失败视觉必须不同（骨架/错误条 vs 空文案） |
| 骨架屏 | 块 bg `--paper-sunken`，radius 4，shimmer：`linear-gradient(90deg,var(--paper-sunken) 25%,var(--paper-hover) 37%,var(--paper-sunken) 63%); background-size:400% 100%; animation:shimmer 1.4s ease infinite`（`@keyframes shimmer { to { background-position: -400% 0 } }`）；尺寸对应真实内容（统计 4 块、列表 3 行×64px、报告 6 块、分享卡条目）；不写文字/数字；`aria-busy="true"` + 视觉隐藏「正在加载…」；reduced-motion 时静态 |
| 分享链接框 | 只读框 bg `--paper-sunken`；border 1px `--control-border`；radius 8；padding 12；`font:400 var(--text-sm)/1.5 var(--font-mono)`；`overflow-wrap:anywhere`；可聚焦、全选；下方 12 ink-3「已查看 N 次」；「复制链接」「打开客户页」= secondary（桌面并排，移动各 50% 或全宽），复制失败时焦点移到链接文本并 Toast 提示 |
| 抬头/导航/页脚 | header 高 64（移动 56，含 `padding-top:var(--safe-top)`）；bg `--paper` 不透明（滚动后不透明遮住内容），底 1px `--rule`；品牌字标 display 22/700 + 20px 朱红方印「底」；导航 14 `--ink-2`，当前页 `--ink` + 2px 下划线 `--seal`；页脚顶部 2px ink 双线，正文 14 ink-3，链接 14 ink-2。客户分享页 header 仅品牌。 |

## 8. 健康度四档：颜色 + 形状 + 文字三重编码（不得只靠颜色）

| 等级 | 文案（固定） | 形状图标（14×14，`currentColor`） | 徽标 fg / bg / border | 图章角度 | 建议首条左竖条 | 视觉权重 |
|---|---|---|---|---|---|---|
| `healthy` | **健康** | ● 实心圆 | `--healthy` / `--healthy-bg` / `--healthy-line` | -3° | `--healthy` | 克制（浅底） |
| `tight` | **偏紧** | ◐ 半圆（右半实心，外圈描边） | `--tight` / `--tight-bg` / `--tight-line` | -5° | `--tight` | 中 |
| `danger` | **危险** | ▲ 实心三角 | `--danger` / `--danger-bg` / `--danger-line` | -6° | `--danger` | 强 |
| `loss` | **亏损** | ✕ 叉（方头） | `--loss-fg` / `--loss-bg` / `--loss-bg` | +2°（盖歪） | `--loss-bg` | 最强（实心墨底反白） |

```html
<!-- 14×14 viewBox="0 0 14 14" aria-hidden="true"；外层 svg 用 fill="currentColor"（描边项单独写） -->
健康 <circle cx="7" cy="7" r="5.5"/>
偏紧 <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7 2a5 5 0 0 1 0 10z"/>
危险 <path d="M7 1.5 13 12.5H1z"/>
亏损 <path d="M2.2 2.2 11.8 11.8M11.8 2.2 2.2 11.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/>
```

- 任何位置的四档呈现 = **固定两字中文 + 上述形状 + 成组颜色**；报告与已保存徽标再加图章角度。灰度打印、色弱、强制高对比模式下仍可辨。`aria-hidden` 图标，文字由 DOM 读出。
- 等级语义只用健康四档 token：`--seal` 不作为 `danger` 的替代；`--healthy` 可用于候补成功等轻提示（与「健康」同色可接受），不得用于无关装饰。
- 边界与阈值、四档判定文字、`advice` 文案由 `api.md`/`ux.md` 决定，**视觉不重算、不改写**；负金额保留半角 `-`，颜色只作冗余。
- 待完善：中性虚线徽标「待完善」+ `…` 图标，无图章、无底线尺、指标全 `—`；不得套用任何一档颜色。
- `healthScore`：v1 不展示。

## 9. 移动端（390）与安全区

- 基准 390×844；页面横向 padding 16（`--gutter` 最小 16）；正文 16/1.65；输入与按钮字号 ≥16；触控目标 ≥44×44，相邻操作间距 ≥8；所有 hover 信息都有静态可见的等价物；不做横向滚动、不做汉堡菜单（首页导航隐藏）、不靠手势。
- **安全区**：`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`；header `padding-top:var(--safe-top)`；固定底栏 `padding-bottom: calc(8px + var(--safe-bottom))`（分享页 `12px`）；左右 `max(var(--gutter), env(safe-area-inset-left/right))`；页面底留白 = 底栏高 + safe-bottom + 24，避免最后一条被遮。用 `100dvh` 而非 `100vh` 做全屏/弹层高度。
- **移动底栏**：编辑器（§5.3）与分享页确认栏（§5.4）分别 64/72 + safe-bottom；`z-index:40`；背景不透明，顶部 1px ink；Toast 位于其上；键盘弹起时编辑器允许隐藏底栏并在表单末尾显示唯一保存入口（同一时刻只有一个主按钮）。
- **390 必查**：首页首屏见 H1 + 副标题 + 主 CTA；工作台标题下全宽「新建报价」；统计 2×2 不溢出；列表为卡片非表格；编辑器无横向溢出、条目行按 §7.4 折叠、底栏不遮字段；分享页总价、条目、确认底栏可见，长条目名换行不截金额；对话框宽 `calc(100vw - 32px)`，内容可滚、按钮全宽；60 字标题/40 字条目名/大金额/长链接/长错误文案均不撑破（`overflow-wrap:anywhere; min-width:0`，金额 `white-space:nowrap`）。
- QA 脚本：1440 与 390 逐页 `document.documentElement.scrollWidth <= window.innerWidth`（`/`、`/app`、`/app/new`、`/app/quotes/:id`、`/q/:slug`、404），并测 200% 缩放与 320px 宽。

## 10. 分享页打印样式

```css
@media print {
  @page { size: A4; margin: 16mm 14mm; }
  html, body { background: #FFF; color: #000; }
  .no-print, .site-header, .share-confirm-bar, .share-confirm-inline, .toast, footer .no-print { display: none !important; }
  .share-card { max-width: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: #FFF; }
  .share-table { display: table; width: 100%; }  /* 移动堆叠规则必须以 @media screen 限定，打印保持表格 */
  thead { display: table-header-group; } tr, .share-total, .share-accepted { break-inside: avoid; }
  .seal { print-color-adjust: exact; -webkit-print-color-adjust: exact; }  /* 只让图章保留朱红 */
  a { color: inherit; text-decoration: none; }
}
```
- 打印只针对分享页：A4 纵向、16/14mm 边距；白底黑字、去阴影/底色/圆角；隐藏 header 导航、确认按钮/底栏、Toast、后台入口；保留品牌行、状态文字（待确认/已确认）、明细表、合计、优惠、总额、确认时间与「这份报价由『报价有底』生成。如有疑问，请直接联系报价方。」脚注；已确认的「已确认」章可保留朱红（其它一律黑白省墨）。长表自动续页并重复表头，合计块不被拆页；「待确认」打印稿不得出现「已确认」。打印预览里不出现交互控件缺口。

## 11. 可访问性自检（视觉侧，配合 ux §10）

- [x] **对比度**：正文/辅助字最低 4.95:1；正文主色 14.69–16.34；链接 5.09–5.66；四档徽标 6.08–15.94；控件边框 3.55/3.95；focus 环 5.88–7.16；禁用文字 4.95；全部见 §2 实测表（脚本：WCAG 相对亮度 + 0.05）。大字号（≥24px）均 ≥3:1；非文本 UI ≥3:1。
- [x] **不只靠颜色**：健康四档 = 两字标签 + ●/◐/▲/✕ 形状 + 角度 + 成组色；状态 = 文字 + 图标；错误 = 红边 + 感叹图标 + 文案；底线尺 = 斜纹 + 刻度 + 数字；链接始终有下划线。
- [x] **键盘与焦点**：原生控件；`:focus-visible` 2px `--focus`（墨底 `--paper-raised`）offset 2，任何元素不得无替代去 outline；顺序=视觉顺序；对话框焦点陷阱 + Esc + 归还；无键盘陷阱；焦点不得被 sticky header/底栏遮挡（`scroll-padding-top`，底栏给页面底部留白）。
- [x] **触控与尺寸**：控件/按钮/图标按钮 ≥44×44，相邻 ≥8；移动输入高 44、字号 16；行高与内边距允许 200% 文字间距而不裁切文字（不用固定高度裁切多行文本）。
- [x] **表单语义**：可见 label、必填标识、helper 与错误经 `aria-describedby` 关联、`aria-invalid`；错误摘要 `role=alert` 并聚焦首个错误；实时报告不做 assertive 逐键播报（只在保存/确认等重要结果用 `role=status`）。
- [x] **动效**：仅 hover/focus 120ms、图章 180ms、对话框 180ms、骨架循环；`prefers-reduced-motion: reduce` 关动画与平滑滚动；无自动播放、无可导致癫痫的闪烁。
- [x] **缩放/重排**：320px 宽与 200% 缩放可单栏重排、无横向滚动；文本不截断关键金额与错误；`max-width:--measure` 控制行长；`text-wrap: pretty/balance`。
- [x] **强制高对比/打印**：不靠 box-shadow 传信息（边框/文字/形状均有）；`forced-colors: active` 下保留 outline 与边框（不设 `forced-color-adjust:none`）；灰度打印仍能凭形状+文字区分四档。
- [x] **其它**：每页唯一 h1；图标 `aria-hidden`；装饰性单字方框/图章 `aria-hidden`；图片无（不加载外部资源）；状态变化用可宣布文本；不出现仅 hover 才可见的信息。

## 12. 交接与实现约定

- **文件**：`src/styles/tokens.css`（§2 + §4 两段 `:root`，合并去重后复制）、`src/styles/base.css`（reset、body `--paper`/`--ink`/`--font-sans`、标题 display、`.num`、`:focus-visible`、`.sr-only`、`prefers-reduced-motion`）。组件样式单列或 colocated 随前端；**所有颜色/间距/字号/圆角/阴影只能引用 token，禁止新 hex/rgba/px 魔法值**（0、1px 边框除外）。
- **必须复用**：`--seal` 不替代四档色；`--ink-4` 不出现在文本上；healthy/danger 的浅底只用于对应徽标/提示；`--shadow-*` 只出现于卡片/浮层；图章只出现 3 处；底线尺只出现在体检单。
- **与 ux 对齐**：文案、字段 label、数字、健康度判定、`advice` 顺序全部由 ux/api 提供；前端直接渲染 `advice[].text`，视觉只负责排版。`healthScore` 不展示（v1 视觉决策）。暗色模式首版不做（`color-scheme: light`），不跟随系统反色；若未来加暗色，须另立契约并重测对比，不得用 CSS filter 反色。
- **QA 视觉检查**：① 1440/390 五类页面截图 + 关键状态（空/加载/错误/校验/待完善/四档/已确认/对话框）；② 逐页无横向溢出；③ 首页 1440×900 首屏出现 H1/副标题/主 CTA/示例卡三项数字，390×844 首屏出现 H1/副标题/主 CTA；④ Tab 走查每屏焦点环可见；⑤ 用取色器抽检上述 token；⑥ 分享页打印预览一页/续页合理、无按钮；⑦ 四档截图转灰度后仍可区分。
