# 「报价有底」API 契约 v1

> 状态：已冻结 v1（协调者 2026-12-16，task `20261216-quote-you-di`）  
> 本文是 HTTP JSON 形状、校验边界与计算口径的唯一事实源。架构、目录与 SQLite schema 见同目录 `architecture.md`；界面口径见 `ux.md` / `design.md`。
> 修改本文必须同步修改 `shared/` 的计算实现与测试，并重新核对 A4 夹具。

## 0. 端点总览

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/health` | 健康检查（含 DB ping） |
| GET | `/api/quotes` | 报价列表 + 工作台统计 |
| POST | `/api/quotes` | 新建报价 |
| GET | `/api/quotes/:id` | 报价详情 |
| PUT | `/api/quotes/:id` | 整份替换报价（已确认的只读） |
| DELETE | `/api/quotes/:id` | 删除报价（级联条目与分享） |
| POST | `/api/quotes/:id/share` | 发布分享（幂等）；返回分享元数据 |
| GET | `/api/share/:slug` | 公开分享读取（成功时 viewCount + 1） |
| POST | `/api/share/:slug/accept` | 客户确认报价（幂等） |
| GET | `/api/templates` | 3 个内置模板 |
| POST | `/api/pricing/waitlist` | Pro 候补邮箱留资 |

没有登录、账号、租户、支付、开票、邮件、上传端点。本版金额固定为 CNY。

## 1. 通用约定

- API 前缀为 `/api`，与前端同源。开发态 Vite（`127.0.0.1:5173`）把 `/api` 代理到 Node 服务（`127.0.0.1:8787`）；生产态 `pnpm start` 在 8787 同时提供 API 与 `dist/client` 静态文件。
- JSON 字段用 **camelCase**；SQLite 列名用 snake_case，二者只在服务端映射层转换。
- JSON 响应 `Content-Type: application/json; charset=utf-8`。`204` 无响应体。
- 时间戳用 ISO-8601 UTC 毫秒格式（`new Date().toISOString()`，如 `2026-12-16T15:00:00.000Z`）。`id` 为正整数。
- 所有请求体必须是 JSON object。带请求体的写接口要求 `Content-Type: application/json`（可带 charset），否则 `415 UNSUPPORTED_MEDIA_TYPE`。
- 映射前先 `trim` 的字段：`title`、每个 `items[].name`、候补 `email`。未知请求字段**忽略**（因此可以把 GET 到的 Quote 原样 PUT 回来）；只读/计算字段永远不会被写入。
- 服务端不信任客户端传来的计算值；所有 `metrics` 由服务端按第 3 节用原始输入重新计算。
- 数值字段必须是 JSON number，不接受数字字符串；整数字段必须是 `Number.isSafeInteger`。
- 本版没有鉴权：`/api/quotes*` 是本地单用户接口，禁止把 8787 直接暴露到公网；`/api/share/:slug` 的 slug 是 bearer 凭证。

### 1.1 数值单位

| 概念 | API 表示 | 说明 |
|---|---|---|
| 金额 | 整数「分」，字段以 `Cents` 结尾 | 不使用浮点表示金额，不做四舍五入的浮点比较 |
| 比例 | 整数 basis point，字段以 `Bps` 结尾 | 1 bps = 0.01 个百分点；`6% = 600`，`5% = 500` |
| 工时 | `estimatedHours` | JSON number，0.01–1000.00，最多 2 位小数；服务端转成整数 `hoursCenti = round(hours × 100)` |
| 数量 | `quantity` | 整数 1–999 |

前端负责「元 ↔ 分」「百分数 ↔ bps」的换算。`estimatedHours` 必须是能精确表示两位小数的数：
`const hoursCenti = Math.round(h * 100)`，若 `Math.abs(h * 100 - hoursCenti) > 1e-6` 则报字段校验错误。

### 1.2 上限与校验边界

以下为全部硬上限，校验失败统一 `422 VALIDATION_ERROR`（错误形状见 1.3）：

| 字段 | 规则 |
|---|---|
| `title` | trim 后长度 1–60 |
| `items` | 数组长度 1–50 |
| `items[i].name` | trim 后长度 1–40 |
| `items[i].quantity` | 整数 1–999 |
| `items[i].unitPriceCents` | 整数 1–999,999,999 |
| `discountCents` | 整数 0 ≤ x < `subtotalCents`（即 `subtotalCents - 1` 为上限；必须留下正的 `totalCents`） |
| `estimatedHours` | number，0.01–1000.00，最多两位小数 |
| `directCostCents` | 整数 0–999,999,999 |
| `taxRateBps` | 整数 0–10000 |
| `platformFeeRateBps` | 整数 0–10000，且 `taxRateBps + platformFeeRateBps < 10000` |
| `targetHourlyCents` | 整数 100–1,000,000（¥1–¥10,000/小时） |
| 计算出的 `subtotalCents` | 必须 ≤ 999,999,999；否则挂在 `fields.items` |

说明：

- 低于下限的单一字段错误（如 `taxRateBps` 为 10000 且另一个为 0）用 `fields.taxRateBps` / `fields.platformFeeRateBps` 或 `fields` 中的复合键说明；**合计必须小于 10000** 可由任一方字段承载。错误消息只要求可理解中文，测试断言以 `code` 与 `fields` 的键为准。
- `discountCents === subtotalCents` 或更大：报 `fields.discountCents`（「优惠必须小于条目合计」）。
- 空 `items`、字段缺失、类型错误、非整数、超上限都逐字段报错。
- 一次请求可返回多个字段错误；`fields` 的 key 用 JSON path：顶层如 `title`、`taxRateBps`，嵌套如 `items[0].quantity`、`items[1].name`。

### 1.3 错误响应

失败响应统一：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "报价校验失败",
    "fields": {
      "items[0].quantity": "必须是 1–999 的整数",
      "estimatedHours": "必须大于 0 且最多两位小数"
    }
  }
}
```

- `fields`（可选）仅用于 `VALIDATION_ERROR`：`{ "[json path]": "中文说明" }`。
- 只有成功响应（2xx）使用资源 DTO；错误响应不再包 `data`。

错误码表：

| HTTP | code | 何时 |
|---|---|---|
| 400 | `BAD_JSON` | 请求体不是合法 JSON |
| 404 | `QUOTE_NOT_FOUND` | `/api/quotes/:id` 的 id 不存在或不是正整数 |
| 404 | `SHARE_NOT_FOUND` | slug 不存在（含格式不合法的 slug）；不区分「无效」与「不存在」 |
| 404 | `NOT_FOUND` | 其他未知 `/api` 路径或方法 |
| 409 | `QUOTE_ACCEPTED` | 对已确认（accepted）的报价执行 `PUT` |
| 413 | `PAYLOAD_TOO_LARGE` | JSON 请求体超过 100 KB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 带请求体的接口的 Content-Type 不是 JSON |
| 422 | `VALIDATION_ERROR` | 字段校验失败；带 `fields` |
| 500 | `INTERNAL_ERROR` | 未预期异常（响应不返回堆栈） |
| 503 | `DB_UNAVAILABLE` | `/api/health` 的 DB ping 失败 |

所有错误都有 `error.code` 与 `error.message`；客户端不得依赖 message 的精确措辞。

## 2. DTO 形状

```ts
type QuoteStatus = 'draft' | 'shared' | 'accepted';
type ShareStatus = 'active' | 'accepted';
type HealthLevel = 'healthy' | 'tight' | 'danger' | 'loss'; // 健康 / 偏紧 / 危险 / 亏损

type QuoteItemInput = {
  name: string;
  quantity: number;        // int 1–999
  unitPriceCents: number;  // int 1–999999999
};

type QuoteItem = QuoteItemInput & {
  lineTotalCents: number; // quantity * unitPriceCents
};

type QuoteInput = {
  title: string;
  items: QuoteItemInput[]; // 1–50
  discountCents: number;
  estimatedHours: number;  // 0.01–1000.00
  directCostCents: number;
  taxRateBps: number;
  platformFeeRateBps: number;
  targetHourlyCents: number;
};

type Advice = { code: string; text: string };

type QuoteMetrics = {
  subtotalCents: number;
  totalCents: number;
  taxCents: number;
  platformFeeCents: number;
  takeHomeCents: number;
  profitCents: number;
  trueHourlyCents: number;
  profitMarginBps: number;
  targetProfitCents: number;
  profitCushionCents: number;
  requiredTotalCents: number;
  gapToTargetCents: number;
  meetsTarget: boolean;
  healthScore: number;                  // 0–100
  healthLevel: HealthLevel;
  advice: Advice[];
};

type ShareInfo = {
  slug: string;
  urlPath: string;         // "/q/<slug>"
  status: ShareStatus;
  viewCount: number;
  createdAt: string;
  acceptedAt: string | null;
};

type Quote = QuoteInput & {
  id: number;
  status: QuoteStatus;     // 由 share 派生，见 2.1
  share: ShareInfo | null;
  metrics: QuoteMetrics;
  createdAt: string;
  updatedAt: string;
};

type PublicShare = {
  status: ShareStatus;
  title: string;
  items: QuoteItem[];      // name / quantity / unitPriceCents / lineTotalCents
  discountCents: number;
  totalCents: number;
  acceptedAt: string | null;
};

type QuoteStats = {
  totalQuoteCents: number;          // 所有 Quote.metrics.totalCents 之和
  averageTrueHourlyCents: number;   // 各 Quote.metrics.trueHourlyCents 的算术平均，四舍五入到分
  riskyCount: number;               // healthLevel !== 'healthy' 的数量（tight + danger + loss）
  acceptedCount: number;            // status === 'accepted' 的数量
};

type Template = {
  id: string;
  name: string;
  description: string;
  input: QuoteInput;
};
```

### 2.1 派生 status

- 无 share 行 ⇒ `Quote.status = 'draft'`，`share = null`。
- 有 share 且 `accepted_at IS NULL` ⇒ `Quote.status = 'shared'`，`share.status = 'active'`。
- 有 share 且 `accepted_at IS NOT NULL` ⇒ `Quote.status = 'accepted'`，`share.status = 'accepted'`。

`Quote.status` 不单独存列；永远从 share 派生，避免两个状态打架。

## 3. 计算口径（唯一权威）

所有中间值均为整数；`hoursCenti`、`subtotalCents` 等整数均来自第 1 节校验后的输入。**不要用浮点数做金额比较，也不要用展示用的舍入值做判定。**

### 3.1 舍入函数

定义（`den > 0`，`num >= 0`）：

```ts
const halfUp = (num: number, den: number): number =>
  Math.floor((2 * num + den) / (2 * den));        // 四舍五入，.5 向上
const halfUpSigned = (num: number, den: number): number =>
  num < 0 ? -halfUp(-num, den) : halfUp(num, den);
const ceilDiv = (num: number, den: number): number =>
  Math.floor((num + den - 1) / den);
```

负数的 `halfUpSigned` 是「绝对值四舍五入再取负」（例如 -2100 分/10 小时 = -210 分/小时）。

### 3.2 金额与指标

```ts
const hoursCenti = Math.round(estimatedHours * 100); // 1 = 0.01 小时

subtotalCents      = Σ (items[i].quantity * items[i].unitPriceCents);
totalCents         = subtotalCents - discountCents;                  // 客户端总价
taxCents           = halfUp(totalCents * taxRateBps, 10000);
platformFeeCents   = halfUp(totalCents * platformFeeRateBps, 10000);
takeHomeCents      = totalCents - taxCents - platformFeeCents;       // 可落袋
profitCents        = takeHomeCents - directCostCents;                // 利润
trueHourlyCents    = halfUpSigned(profitCents * 100, hoursCenti);    // 真实时薪
profitMarginBps    = halfUpSigned(profitCents * 10000, totalCents);  // 利润率：利润 / 总价
targetProfitCents  = halfUp(targetHourlyCents * hoursCenti, 100);    // 目标时薪 × 工时（展示用）
```

- `taxCents` 与 `platformFeeCents` 都按**客户端总价** `totalCents` 计算并各自四舍五入到分；税费不按「总价 − 平台费」重复扣。
- `profitMarginBps` 是**利润 ÷ 客户端总价**；`8138` 表示 81.38%，前端展示一位小数即 81.4%。
- `trueHourlyCents` 可以为负（亏损）。
- 所有 `*Cents` 都是整数；接口不返回浮点金额。

### 3.3 达标、健康度与分数

设 `targetHourlyCents`（校验后 ≥ 100）与 `hoursCenti` 均为正整数。以下全部比较用整数，**不使用已经四舍五入的 `trueHourlyCents`**：

```ts
meetsTarget = profitCents * 100 >= targetHourlyCents * hoursCenti;

if (profitCents < 0) {
  healthLevel = 'loss';                    // 亏损
  healthScore = 0;
} else if (meetsTarget) {
  healthLevel = 'healthy';                 // 健康
  healthScore = 100;
} else if (profitCents * 200 < targetHourlyCents * hoursCenti) {
  healthLevel = 'danger';                  // 危险：真实时薪 < 50% × 目标时薪
  healthScore = Math.floor(profitCents * 10000 / (targetHourlyCents * hoursCenti));
} else {
  healthLevel = 'tight';                   // 偏紧：50% × 目标时薪 ≤ 真实时薪 < 目标时薪
  healthScore = Math.floor(profitCents * 10000 / (targetHourlyCents * hoursCenti));
}
```

边界（必须按此判定）：

- `profitCents < 0` ⇒ `loss`（哪怕只亏 1 分）。
- `profitCents * 100 === targetHourlyCents * hoursCenti` ⇒ `healthy`。
- `profitCents * 200 === targetHourlyCents * hoursCenti` ⇒ `tight`（恰好 50% 归偏紧）。
- `healthScore` 是向下取整的 0–100 整数：健康恰为 100，偏紧约 50–99（具体由上述 floor 得出），危险 0–49，亏损恒 0。边界按原始整数不等式判定，不按 score 反推等级。

`targetProfitCents`、`profitCushionCents` 与 `gapToTargetCents`：

```ts
profitCushionCents = profitCents - targetProfitCents;   // 可正可负的「利润安全垫」

// 理论达标总价：按比例换算后向上取整到分（A4 必须得到 1213484）
let requiredTotalCents = ceilDiv(
  (targetHourlyCents * hoursCenti + 100 * directCostCents) * 10000,
  100 * (10000 - taxRateBps - platformFeeRateBps),
);
// 因 tax 与 platform 分别 halfUp 到分，个别边界会差 1 分：从上述候选起逐分校正，直到
//   用「同一套 halfUp 公式」算出的 profitCents * 100 >= targetHourlyCents * hoursCenti
// 为止。A4 不需要校正。
while (profitAtTotal(requiredTotalCents) * 100 < targetHourlyCents * hoursCenti) {
  requiredTotalCents += 1;
}
gapToTargetCents = meetsTarget ? 0 : Math.max(0, requiredTotalCents - totalCents);
```

`profitAtTotal(T)` 定义为把 `totalCents = T` 代入 3.2 的 `taxCents` / `platformFeeCents` / `takeHomeCents` / `profitCents` 四个公式后得到的 `profitCents`（`discountCents`、`directCostCents`、`taxRateBps`、`platformFeeRateBps` 不变）。

对 A4 夹具：`requiredTotalCents = 1213484`；因 `meetsTarget=false`，`gapToTargetCents = 1213484 - 1050000 = 163484`。

`requiredTotalCents` 按上面的公式定义，**不是逐分枚举搜索出的最小总价**；不要用循环找最小值来替代（A4 必须锁 `1213484`）。健康判定只看 `meetsTarget` / `healthLevel`；差额只看 `gapToTargetCents`。

### 3.4 建议 `advice`

`advice` 是 `{ code, text }[]`，顺序固定如下；`code` 必须恰好用这 5 种。`text` 必须使用下方模板，其中的金额用 `fmtCny` 输出：

`fmtCny(cents)`：负数写成 `-¥...`；整数部分加千分位逗号；两位小数。例：`1213484 → ¥12,134.84`，`-2100 → -¥21.00`。

1. **等级句（永远第一条）**，code 就是 `healthLevel`：
   - `healthy`：`已达成目标时薪，这份报价可以发给客户。`
   - `tight`：`离目标还差一点：小幅提价或缩短工时即可达标。`
   - `danger`：`真实时薪不足目标的一半：建议按达标总价重新报价或缩减范围。`
   - `loss`：`这单会亏损：必须先提价或压成本。`
2. `!meetsTarget` 时，code `required_total`：`达标总价至少 ${fmtCny(requiredTotalCents)}；当前还差 ${fmtCny(gapToTargetCents)}。`
3. `taxCents > 0 || platformFeeCents > 0` 时，code `fees`：`税费与平台费合计 ${fmtCny(taxCents + platformFeeCents)}，需从总价中预留。`
4. `discountCents > 0` 时，code `discount`：`优惠 ${fmtCny(discountCents)} 会直接减少利润，请确认它换来了成交。`
5. `directCostCents > 0` 时，code `direct_cost`：`直接成本 ${fmtCny(directCostCents)} 已从可落袋金额中扣除。`

没有规则命中就不追加；`advice` 至少有一条等级句。A4 的完整 `advice`：

```json
[
  {"code":"tight","text":"离目标还差一点：小幅提价或缩短工时即可达标。"},
  {"code":"required_total","text":"达标总价至少 ¥12,134.84；当前还差 ¥1,634.84。"},
  {"code":"fees","text":"税费与平台费合计 ¥1,155.00，需从总价中预留。"},
  {"code":"discount","text":"优惠 ¥500.00 会直接减少利润，请确认它换来了成交。"},
  {"code":"direct_cost","text":"直接成本 ¥800.00 已从可落袋金额中扣除。"}
]
```

## 4. 端点

### 4.1 `GET /api/health`

成功 `200`：

```json
{"ok": true, "db": "ok", "version": "0.1.0"}
```

- `db: "ok"` 表示执行 `SELECT 1` 成功；`version` 取根 `package.json` 的 version。
- DB ping 失败：`503` + 标准错误形状，`error.code = "DB_UNAVAILABLE"`。

### 4.2 `GET /api/quotes`

成功 `200`：

```json
{"quotes": [/* Quote */], "stats": {/* QuoteStats */}}
```

- 列表为全部未删除报价，按 `id DESC`（新建在前）排序；MVP 不分页、不筛选。
- 每个 `Quote` 都带 `metrics` 与 `share`。
- `stats` 按以下定义，`quotes=[]` 时全 0：
  - `totalQuoteCents = Σ metrics.totalCents`；
  - `averageTrueHourlyCents = halfUpSigned(Σ metrics.trueHourlyCents, quotes.length)`（各报价 `trueHourlyCents` 的算术平均；为 0 条时 0）；
  - `riskyCount = count(metrics.healthLevel !== 'healthy')`（`tight`、`danger`、`loss` 都算风险）；
  - `acceptedCount = count(status === 'accepted')`。

### 4.3 `POST /api/quotes`

请求体为 `QuoteInput`（全部 8 个字段都必填；`discountCents` 等 0 也要显式传）。

成功 `201`，响应体 `Quote`（`status='draft'`、`share=null`）。推荐同时返回 `Location: /api/quotes/:id`。

校验失败 `422 VALIDATION_ERROR`；请求体超过 100 KB `413`；非 JSON `415`。

### 4.4 `GET /api/quotes/:id`

成功 `200` `Quote`；不存在/非法 id `404 QUOTE_NOT_FOUND`。

### 4.5 `PUT /api/quotes/:id`

请求体为完整的 `QuoteInput`（整份替换，不是 PATCH）。`items` 全量替换；成功 `200` 最新 `Quote`。会更新 `updatedAt`。

状态规则：

- `status = 'draft'` 或 `'shared'`：允许修改。`shared` 时保留原 slug、原 `viewCount`、原 `share.createdAt`，公开页读取到更新后的值。
- `status = 'accepted'`：`409 QUOTE_ACCEPTED`，不修改任何数据。已确认的报价只读，仅可复制为新建或删除。
- `404` / `422` / `413` / `415` 同上。校验失败不产生任何写入。

### 4.6 `DELETE /api/quotes/:id`

成功 `204`（空响应体），并级联删除 quote_items 与 share。任意 status 都可删。不存在 → `404 QUOTE_NOT_FOUND`。

### 4.7 `POST /api/quotes/:id/share`

无请求体；成功 `200` 或 `201`，响应体为 `ShareInfo`。

- 首次发布：生成 slug 并插入 share，`status='active'`、`viewCount=0`、`acceptedAt=null`；返回 `201`。同时更新 quote 的 `updatedAt`。
- 已有 share：幂等，返回已有 `ShareInfo`（`200`），不换 slug、不清 viewCount、不改 accepted 状态。
- 不存在 quote：`404 QUOTE_NOT_FOUND`。
- 没有撤销分享、轮换 slug 的接口（MVP 不做）。
- `slug` 生成：`crypto.randomBytes(16).toString('base64url')`，恰为 22 个 `[A-Za-z0-9_-]` 字符（128 bit 熵）；插入冲突时重新生成（理论上可忽略）。`urlPath = '/q/' + slug`。不得用自增 id、可猜词或可枚举序列。
- 示例：

```json
{
  "slug": "gJ0x...22位",
  "urlPath": "/q/gJ0x...22位",
  "status": "active",
  "viewCount": 0,
  "createdAt": "2026-12-16T15:00:00.000Z",
  "acceptedAt": null
}
```

### 4.8 `GET /api/share/:slug`

公开读取，无鉴权。成功 `200` 时 `PublicShare`（顶层**恰好**这 6 个字段）：

```json
{
  "status": "active",
  "title": "官网改版报价",
  "items": [
    {"name": "品牌官网设计与开发", "quantity": 1, "unitPriceCents": 800000, "lineTotalCents": 800000},
    {"name": "内容录入与上线培训", "quantity": 2, "unitPriceCents": 150000, "lineTotalCents": 300000}
  ],
  "discountCents": 50000,
  "totalCents": 1050000,
  "acceptedAt": null
}
```

- **每次成功的 200 都把该 share 的 `view_count` 原子 +1**（`UPDATE ... SET view_count = view_count + 1`），包括已 accepted 的分享；返回体不暴露 viewCount。
- 不存在的 slug（无论格式是否合法）：`404 SHARE_NOT_FOUND`；不要返回 422/400 以区别「格式错」和「不存在」。
- **公开投影白名单**：只允许 `status`、`title`、`items`（每项只有 `name`、`quantity`、`unitPriceCents`、`lineTotalCents`）、`discountCents`、`totalCents`、`acceptedAt`（未确认为 `null`）。禁止输出 `estimatedHours`、`directCostCents`、`taxRateBps`、`platformFeeRateBps`、`targetHourlyCents`、`profitCents`、`takeHomeCents`、`trueHourlyCents`、`profitMarginBps`、`targetProfitCents`、`requiredTotalCents`、`gapToTargetCents`、`healthLevel`、`healthScore`、`advice` 以及 share 的 viewCount/内部 id。实现必须走独立 `toPublicShare()` 显式白名单，不能 `...quote` 展开。
- 公开页的「确认」按钮调用 4.9，不需要其他字段。

### 4.9 `POST /api/share/:slug/accept`

无鉴权；不需要请求体（忽略 body）。成功 `200`，响应体与 4.8 的 `PublicShare` 同形，其中 `status: "accepted"`、`acceptedAt` 为首次确认时间。

- 首次确认：在同一事务里把 `shares.accepted_at` 设为 `now`，并更新 quote 的 `updatedAt`；引出的 `Quote.status` 变为 `accepted`。
- 重复确认：幂等，返回 `200` 与同样的 `status: "accepted"`；`acceptedAt` 不变、quote 不再变动。不得 409/400。
- `viewCount` **不**因 accept 变化（只有 4.8 的 GET 增加）。
- 不存在 slug → `404 SHARE_NOT_FOUND`。
- 已 accepted 的报价后不可再 PUT（409），但可以 DELETE。

### 4.10 `GET /api/templates`

成功 `200`：`{"templates": Template[]}`。恰好 3 个，顺序固定如下；`input` 是可直接 `POST /api/quotes` 保存的合法 `QuoteInput`。

| id | name | input 摘要 |
|---|---|---|
| `website-redesign` | `官网改版` | **即 A4 夹具**：`title="官网改版报价"`，items = 品牌官网设计与开发 ×1 @800000 + 内容录入与上线培训 ×2 @150000，`discountCents=50000`，`estimatedHours=50`，`directCostCents=80000`，`taxRateBps=600`，`platformFeeRateBps=500`，`targetHourlyCents=20000` |
| `mini-program-mvp` | `小程序 MVP` | `title="小程序 MVP 报价"`，items = 小程序 MVP 开发 ×1 @6000000，`discountCents=0`，`estimatedHours=200`，`directCostCents=200000`，`taxRateBps=600`，`platformFeeRateBps=500`，`targetHourlyCents=20000` |
| `brand-identity` | `品牌视觉` | `title="品牌视觉报价"`，items = 品牌视觉设计 ×1 @500000，`discountCents=0`，`estimatedHours=40`，`directCostCents=50000`，`taxRateBps=600`，`platformFeeRateBps=500`，`targetHourlyCents=20000` |

`description` 自选可读中文（brief 说明适用场景）。模板为代码内常量（`shared/templates.ts`），不写 SQLite，无新增/修改模板端点。

### 4.11 `POST /api/pricing/waitlist`

Free / Pro 的功能对比与价格文案是 UI 静态内容（以 `ux.md` §3.6 为准），本版**没有** `/api/pricing`、订阅、结账或支付端点；唯一与商业验证相关的接口就是本候补端点。

请求体：

```json
{"email": "user@example.com"}
```

- `email`：trim 后转小写作为唯一键；格式只做最小校验：≤254 字符且匹配 `^[^\s@]+@[^\s@]+\.[^\s@]+$`（不做完整 RFC 校验）。非法/缺失 → `422 VALIDATION_ERROR`，`fields.email`。
- 新邮箱 → `201`：
  ```json
  {"status": "joined", "email": "user@example.com", "message": "已加入候补名单。"}
  ```
- 已存在（按 trim+lowercase 比较，大小写不同也算重复）→ `200`：
  ```json
  {"status": "already_joined", "email": "user@example.com", "message": "这个邮箱已经在候补名单里了。"}
  ```
  重复不是错误，不能 5xx，也不能只在前端假存——必须由 SQLite UNIQUE 约束兜底。
- 不发送任何邮件；不暴露候补名单列表（无 GET）。

## 5. A4 验收夹具（必须逐字对上）

`POST /api/quotes` 请求体（键值固定）：

```json
{
  "title": "A4 夹具",
  "items": [
    {"name": "条目一", "quantity": 1, "unitPriceCents": 800000},
    {"name": "条目二", "quantity": 2, "unitPriceCents": 150000}
  ],
  "discountCents": 50000,
  "estimatedHours": 50,
  "directCostCents": 80000,
  "taxRateBps": 600,
  "platformFeeRateBps": 500,
  "targetHourlyCents": 20000
}
```

期望 `metrics`（全部整数精确相等）：

```json
{
  "subtotalCents": 1100000,
  "totalCents": 1050000,
  "taxCents": 63000,
  "platformFeeCents": 52500,
  "takeHomeCents": 934500,
  "profitCents": 854500,
  "trueHourlyCents": 17090,
  "profitMarginBps": 8138,
  "targetProfitCents": 1000000,
  "profitCushionCents": -145500,
  "requiredTotalCents": 1213484,
  "gapToTargetCents": 163484,
  "meetsTarget": false,
  "healthScore": 85,
  "healthLevel": "tight",
  "advice": [
    {"code":"tight","text":"离目标还差一点：小幅提价或缩短工时即可达标。"},
    {"code":"required_total","text":"达标总价至少 ¥12,134.84；当前还差 ¥1,634.84。"},
    {"code":"fees","text":"税费与平台费合计 ¥1,155.00，需从总价中预留。"},
    {"code":"discount","text":"优惠 ¥500.00 会直接减少利润，请确认它换来了成交。"},
    {"code":"direct_cost","text":"直接成本 ¥800.00 已从可落袋金额中扣除。"}
  ]
}
```

对应中文口径：客户端总价 ¥10,500；可落袋 ¥9,345；利润 ¥8,545；真实时薪 ¥170.90；利润率 81.38% ≈ 81.4%；达标总价 ¥12,134.84；等级「偏紧」。

## 6. 验收测试清单

后端至少覆盖以下（`pnpm test` 全绿）：

1. 第 5 节 A4 的全部字段精确相等；且 `POST` 后 `GET /api/quotes/:id` 与列表中的 metrics 相同（重启后仍相同）。
2. 四档边界：`profit < 0 → loss`；恰好 50% 目标时薪 → `tight`；恰好 100% → `healthy`；各自差 1 分时落入另一档；`healthScore` 的 floor 边界。
3. 校验：空 items、`estimatedHours=0`、`discount >= subtotal`、比例越界/合计 ≥100%、title 为空、超长、非整数、超过 100 KB 均返回约定状态与 code；`fields` 路径能映射到表单项。
4. 分享：slug 为 22 位 base64url；`GET /api/share/:slug` 两次使 `viewCount` 从 0 到 2；公开 JSON 的所有键等于白名单，不含任何内部字段；未知 slug 只能得到 `SHARE_NOT_FOUND`。
5. accept：第一次后 `status=accepted` 且重启仍在；重复 accept 200、`acceptedAt` 不变；`GET /api/quotes` 的 acceptedCount +1；GET share 不再增加 accepted 状态数。
6. 模板：3 个都能通过校验；website-redesign 的 input 保存后 metrics 等于第 5 节。
7. waitlist：首次 201 joined；同邮箱不同大小写/前后空格 200 already_joined；非法邮箱 422；重启后重复仍判重。
8. health：200/`db: ok`；模拟 DB 错误返回 503 错误形状（可单测 handler）。
