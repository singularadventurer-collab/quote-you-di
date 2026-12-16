/** 展示格式化：金额、时薪、利润率、本地时间。所有金额来自 shared 的整数分，不重新做浮点舍入判定。 */

import { fmtCny, halfUpSigned } from '../../shared/quote.js';

/** 「真实时薪」展示：¥170.90/时、-¥2.10/时。 */
export function fmtHourly(cents: number): string {
  return `${fmtCny(cents)}/时`;
}

/** 利润安全垫 / 达标差距等：fmtCny 已处理 -¥ 与千分位。 */
export function fmtMoney(cents: number): string {
  return fmtCny(cents);
}

/** profitMarginBps（1 bps = 0.01%）→ 保留一位小数的百分数：8138 → 81.4%；-191 → -1.9%。 */
export function fmtPercentFromBps(bps: number): string {
  const tenths = halfUpSigned(bps, 10);
  const sign = tenths < 0 ? '-' : '';
  const abs = Math.abs(tenths);
  return `${sign}${Math.floor(abs / 10)}.${abs % 10}%`;
}

/** ISO-8601 UTC → 本地时区 YYYY-MM-DD HH:mm（ux §11.3）。 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 用于「更新于 YYYY-MM-DD HH:mm」。 */
export function formatUpdatedAt(iso: string): string {
  return `更新于 ${formatDateTime(iso)}`;
}
