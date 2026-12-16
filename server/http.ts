/** HTTP 层小工具：JSON body 解析、Content-Type 守卫、id 解析。 */

import express, { type RequestHandler } from 'express';
import { ApiError } from './errors.js';

/** 契约 §1：带请求体的写接口必须 `Content-Type: application/json`（可带 charset），否则 415。 */
export const requireJson: RequestHandler = (req, _res, next) => {
  if (!req.is('application/json')) {
    next(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求必须使用 Content-Type: application/json'));
    return;
  }
  next();
};

/**
 * 仅挂在需要 JSON 请求体的路由上（POST/PUT quotes、POST waitlist）。
 * 这样 `/api/share/:slug/accept` 等「忽略 body」的端点不会因畸形 body 被 400。
 * strict: false 让 `null`/`[]`/标量等合法 JSON 进入字段校验（→ 422），而不是误报 BAD_JSON。
 */
export const jsonBody: RequestHandler = express.json({ limit: '100kb', strict: false });

/** 报价 id 必须是正的十进制整数；其余一律视为不存在（→ 404 QUOTE_NOT_FOUND）。 */
export function parseQuoteId(raw: string | undefined): number | null {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}
