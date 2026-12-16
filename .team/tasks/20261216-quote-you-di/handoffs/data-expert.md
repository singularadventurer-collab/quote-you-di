# 数据专家交付单 — 20261216-quote-you-di

- 结论：**done**（商业化备忘录与复算脚本已交付；7 天实验本身属下一阶段，需 lead/用户决策后执行，不是本单未完成项）
- 日期：2026-12-16（Asia/Shanghai）
- 共享任务：`task-6`（claimed → completed）
- 角色：data-expert
- 写作用域：只写 `.team/knowledge/business-model.md`、本交付单、`scripts/business-economics.mjs`，并追加 `agents-guild/memory/data-expert/inbox.md`；**未改产品代码/契约，未发帖、未私信、未刷评、未联系真实用户**。

## 1. 产出

| 文件 | 内容 |
|---|---|
| `.team/knowledge/business-model.md`（215 行 ≤250） | 商业化备忘录：细分/JTBD/6 个已访问来源、Free/Pro 定价与功能闸门、¥100 回本公式与访客区间、单位经济、已有指标口径、缺口、7 天验证阈值、3 渠道 GTM 与素材清单、verdict、Top 3 风险 |
| `scripts/business-economics.mjs` | 只读复算脚本（Node 24，无第三方依赖）：回本单数、访客换算、漏斗情景、Wilson 区间、seed sanity；`--db` 只读 SQLite（只输出 waitlist 行数，不打印邮箱）；`--api` GET `/api/quotes` |
| 本交付单 | 结论 / 证据 / 口径与假设 / 数据质量与局限 / 知识候选 |
| `memory/data-expert/inbox.md`（agents-guild） | 追加 3 条知识候选（playbook / case / rule） |

## 2. 证据（可复现命令 + 关键输出）

### 2.1 种子库 + API 冒烟（临时目录，不写项目目录）

前提：已有构建产物 `dist/`（后端交付时已生成；没有则先 `pnpm build`）。2026-12-16 实际运行时用 `mktemp -d` 创建临时目录，端口 8899。

```bash
cd <项目根目录>
TMPD=$(mktemp -d /tmp/qy-biz-XXXXXX)
PORT=8899 HOST=127.0.0.1 SEED_DEMO=1 DB_PATH="$TMPD/seed.sqlite" node dist/server/index.js &
for i in $(seq 1 40); do curl -s --max-time 1 http://127.0.0.1:8899/api/health >/dev/null && break; sleep 0.2; done
curl -s http://127.0.0.1:8899/api/health
node scripts/business-economics.mjs --db "$TMPD/seed.sqlite" --api http://127.0.0.1:8899
kill %1
```

本次实际输出（摘要）：

```
health: {"ok":true,"db":"ok","version":"0.1.0"}
GET /api/quotes → quotes=4
stats = {"totalQuoteCents":7660000,"averageTrueHourlyCents":13114,"riskyCount":3,"acceptedCount":1}
逐条：#1 tight/17090/shared(view 12) | #2 healthy/25700/accepted(view 3) | #3 danger/9875/draft | #4 loss/-210/draft
DB 行数：quotes=4, quote_items=5, shares=2, waitlist=0, app_meta=1
share view_count 合计=15；status 分布={"draft":2,"accepted":1,"shared":1}
DB 复算 stats：{"totalQuoteCents":7660000,"averageTrueHourlyCents":13114,"riskyCount":3,"acceptedCount":1}
```

- 结论：种子数据与契约一致，`stats` 可由原始表 + `dist/shared/quote.js` 复算得到同一结果；`waitlist` 行数为 **0**；项目目录没有 `data/`（无真实使用库）。
- 数据质量检查：quote 主键 1–4 唯一；每条报价 1–2 条 item；每个 quote 至多 1 个 share；`quotes` 行数 4、`quote_items` 5、`shares` 2、`app_meta` 1；种子时间戳全部相同（`2026-12-16T15:00:00.000Z`），无法做时间趋势。

### 2.2 脚本独立运行

```bash
cd <项目根目录>
node scripts/business-economics.mjs          # 假设表 + 种子 sanity（7 项 [OK]）
node scripts/business-economics.mjs --db <sqlite路径> --api http://127.0.0.1:8787
```

关键输出（完整 stdout 可由上面的命令重现）：

| 项目 | 输出 |
|---|---|
| 回本 ~¥100（n=ceil(100/(P×(1−f)))） | 年付 ¥199 → 1 单（f=0/1%/3%）；月付 ¥29 → 4 单（毛 ¥116）；测试 ¥19 → 6 单（毛 ¥114） |
| 访客→付费直接换算（0.5/1/2/5%） | 4 单月付需 800/400/200/80 访客；1 单年付需 200/100/50/20 访客 |
| 三步漏斗（保守/基准/乐观） | 访客→付费 0.05%/0.40%/1.50%；4 单月付需 8000/1000/267 访客；年付需 2000/250/67 访客 |
| Wilson 95% 区间 | 4/200=2.0% → 0.8%–5.0%；0/200 → 0%–1.9%；8/200=4.0% → 2.0%–7.7% |
| 种子 sanity | 7 项全 `[OK]`：7660000、13114（Σ=52455÷4）、risky=3、accepted=1、view 合计 15、waitlist=0 |

### 2.3 外部来源核查（全部 2026-12-16 访问；实际抓取/读取过）

| URL | 核查结果（用于备忘录 §1.3 / §4） |
|---|---|
| https://www.hellobonsai.com/pricing | HTTP 200；Basic $9 年付/$15 月付；Essentials $19/$25（含 Proposals & Contracts）；Premium $29/$39（含利润报表）；Elite $49（年付，按 user/月） |
| https://www.hellobonsai.com/rates/freelance | HTTP 200；Freelance Rates Explorer，500,000+ freelancers；仅 US/UK/Canada；定位为 market rates |
| https://support.toggl.com/en-us/article/basic-information-on-toggl-track-pricing-1jk9e2l/ | HTTP 200；Starter $12 月付/$9 年付；Premium $20/$18；按 license/月；更新 2026-07-15 |
| https://support.toggl.com/en-us/article/payment-plans-at-toggl-track-1ghiwye/ | HTTP 200；免费版存在（basic time-tracking）；Starter/Premium 权益说明；更新 2026-07-24 |
| https://github.com/topics/rate-calculator | HTTP 200；搜索结果摘要显示 12 个 public repos；免费 freelance hourly rate calculator |
| https://global.v2ex.co/t/1234253 | HTTP 200；「独立开发接单上瘾~~~」2026-08-14，4,028 浏览 / 10 回复；¥3,000 与 ¥6,000 两单；「想值 3000 先报 5000」、定金、尾款 |
| https://prod.codegym.cc/zh/groups/posts/25857-2025- | HTTP 200；2025-09-17；最低费率公式（月支出+税+业务支出+期望利润）÷ 120–140h；定价过低是常见错误 |
| https://eleduck.com/ | HTTP 200；电鸭社区 21,521 帖，有「自由职业」分类；用于 §4 渠道证据 |

- 未采用：知乎文章（HTTP 403）与猪八戒页面（HTTP 403）→ **未引用其内容**；未做用户访谈。

## 3. 口径与假设（备忘录中均已显式标注）

- **回本口径**：按用户目标取 ~¥100 为回本线（规划假设）。DSH 账户余额 2026-12-16 23:22 约 ¥83.05、更早约 ¥85.04，是预付余额快照，**不是成本流水**；未把它当已花费。真实收入：**¥0**（未接支付）。
- **定价假设**：Free ¥0（保留 v1 全部现有能力）；Pro **¥29/月 或 ¥199/年**（≈5.7 折，折合 ¥16.58/月）；¥19/月 仅作价格敏感度对照。功能闸门只增加 Pro 新能力（更多模板/回执导出/历史对比/多方案/品牌/云同步），不挪走 Free 现有能力，不搞虚假稀缺。**未改页面/契约，现网文案仍是候补中·当前不收费。**
- **回本公式**：`n = ceil(100 / (P × (1−f)))`，f=0/1%/3% 支付渠道费假设；访客 `V = ceil(N / (c1×c2×c3))`，c1/c2/c3 与直接转化率均为**未实测假设**。
- **单位经济**：本地单机边际成本 ≈ ¥0（无付费 AI 调用）；云托管固定成本假设 ¥30–100/月（回本线升至 ¥130–200，需 5–8 个活跃月订户）；CAC 未验证、LTV 未知；`回本 ¥100` 不含开发时间机会成本。
- **7 天实验阈值（提议，待 lead/用户同意后执行）**：M1 合格访客 ≥200（≥2 渠道各 ≥30）、M2 完成体检 ≥40、M3 候补 ≥8、M4 可信价格意向 ≥4（¥29/月）或 ≥1（¥199/年）；任一 fail 线（M1<100 先查渠道、M2<20、M3<4、M4≤1）则停止/转向。主指标是「可信价格意向」，不是点赞/浏览；**意向≠收入**。通过后下一关：14 天内 ≥1 笔真实付款。
- **前置阻塞（重要）**：① 公网部署与渠道账号需用户/lead 同意（当前本地 demo 不可被外部访问；契约禁止暴露无鉴权的 8787 到公网）；② 需最小埋点（UTM/匿名事件）与候补价格意向字段，属产品改动，不在本角色写权限内，只提需求未实现。

## 4. 数据质量与局限

- 已验证：seed 库 API/DB 计数与 stats 复算一致（见 §2.1）；无重复 seed、无空库误判；`waitlist` 真实行数 0；项目无 `data/` 目录 → 无真实用户数据。
- **不能外推**：4 条种子是合成夹具；3/4 风险、1/4 已确认只是口径 sanity，不是需求/traction 证据；种子 `viewCount` 12/3 是写入值而非实测访问，且 `viewCount` 每次 GET 都 +1（含本人/重复），不是 UV。
- **指标口径提醒**：`averageTrueHourlyCents` 是各报价 `trueHourlyCents` 的等权算术平均（非工时加权）；`riskyCount = healthLevel !== 'healthy'`；`acceptedCount = status === 'accepted'`；`totalQuoteCents = Σ totalCents`。
- **缺口**：无访问埋点/UTM/事件表、无匿名用户 ID 与留存、无支付与价格意向、无推荐归因、无定价 A/B、候补无读取接口；因此当前**不能计算任何真实转化率**。任何转化率/回本数字均为假设。
- **外部证据局限**：价格为 2026-12-16 当日公开页面；知乎/猪八戒 403 未用；渠道利弊为假设，未实测 CAC；无用户访谈。
- **未做**：未运行 UI 验收/`pnpm test`/`pnpm build`（不在本角色范围，前端当时 in_progress）；seed 冒烟用的是后端已有的 `dist/server`；若之后源码有改动需重新 `pnpm build`。
- **未越界**：未改产品代码、契约、README；未实际发帖、群发 DM、刷评或伪造评价；未导出候补邮箱。

## 5. 知识候选（0–3；已追加至 `agents-guild/memory/data-expert/inbox.md`）

1. **playbook**：无支付产品的商业化验证主指标应是「可信价格意向」（明确选价 + 联系方式 + 同意回访），阈值对齐回本线（4×¥29 或 1×¥199 覆盖 ¥100），并给 Wilson 区间（4/200 ≈ 0.8%–5.0%）提醒小样本。
2. **case**：演示/种子统计可复算 ≠ traction：本任务 seed 统计 7660000/13114/3/1 与契约一致，但 `waitlist=0`、时间戳全同、无 `data/` 库；必须做「真假数据分层」，不能写进商业证据。
3. **rule**：预付费余额快照（¥83.05@23:22、¥85.04 更早）不是成本流水；回本测算要分「已发生现金 / 预付余额 / 时间机会成本」三本账，把 ~¥100 显式标成规划假设。
