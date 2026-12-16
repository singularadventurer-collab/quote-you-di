/** 报价 CRUD 与发布分享路由，挂载于 `/api/quotes`。 */

import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { computeQuoteStats, validateQuoteInput } from '../../shared/quote.js';
import { quoteAccepted, quoteNotFound, validationError } from '../errors.js';
import { jsonBody, parseQuoteId, requireJson } from '../http.js';
import {
  createQuote,
  deleteQuote,
  getQuote,
  getQuoteStatus,
  listQuotes,
  replaceQuote,
  shareQuote,
} from '../repo.js';

export function createQuotesRouter(db: DatabaseSync): Router {
  const router = Router();

  // GET /api/quotes —— 全部报价（id DESC）+ 工作台统计
  router.get('/', (_req, res) => {
    const quotes = listQuotes(db);
    res.status(200).json({ quotes, stats: computeQuoteStats(quotes) });
  });

  // POST /api/quotes —— 校验后由服务端重算 metrics 并落库；201 + Location
  router.post('/', requireJson, jsonBody, (req, res) => {
    const result = validateQuoteInput(req.body);
    if (!result.ok) throw validationError('报价校验失败', result.fields);
    const quote = createQuote(db, result.value);
    res.status(201).location(`/api/quotes/${quote.id}`).json(quote);
  });

  // GET /api/quotes/:id
  router.get('/:id', (req, res) => {
    const id = parseQuoteId(req.params.id);
    if (id === null) throw quoteNotFound();
    const quote = getQuote(db, id);
    if (!quote) throw quoteNotFound();
    res.status(200).json(quote);
  });

  // PUT /api/quotes/:id —— 整份替换；accepted 只读 409；shared 保留原 share
  router.put('/:id', requireJson, jsonBody, (req, res) => {
    const id = parseQuoteId(req.params.id);
    if (id === null) throw quoteNotFound();
    const status = getQuoteStatus(db, id);
    if (status === null) throw quoteNotFound();
    if (status === 'accepted') throw quoteAccepted();
    const result = validateQuoteInput(req.body);
    if (!result.ok) throw validationError('报价校验失败', result.fields);
    const quote = replaceQuote(db, id, result.value);
    res.status(200).json(quote);
  });

  // DELETE /api/quotes/:id —— 任意 status；级联条目与分享；204 无响应体
  router.delete('/:id', (req, res) => {
    const id = parseQuoteId(req.params.id);
    if (id === null) throw quoteNotFound();
    const deleted = deleteQuote(db, id);
    if (!deleted) throw quoteNotFound();
    res.status(204).end();
  });

  // POST /api/quotes/:id/share —— 幂等：首次 201，已有 200，不换 slug / 不清 viewCount
  router.post('/:id/share', (req, res) => {
    const id = parseQuoteId(req.params.id);
    if (id === null) throw quoteNotFound();
    const { share, created } = shareQuote(db, id);
    res.status(created ? 201 : 200).json(share);
  });

  return router;
}
