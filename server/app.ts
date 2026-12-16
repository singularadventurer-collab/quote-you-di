/**
 * Express 5 应用工厂：createApp(db) —— 测试用 Supertest 直接打 app，不监听端口。
 * 先挂 `/api` 路由，再挂静态文件与 SPA fallback；未知 `/api` 路径永远是 JSON 404。
 */

import { existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import express, { type Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { ApiError, apiErrorHandler } from './errors.js';
import { createHealthRouter } from './routes/health.js';
import { createQuotesRouter } from './routes/quotes.js';
import { createShareRouter } from './routes/share.js';
import { createTemplatesRouter } from './routes/templates.js';
import { createWaitlistRouter } from './routes/waitlist.js';

export type CreateAppOptions = {
  /** 前端构建产物目录；默认 `<cwd>/dist/client`。目录里没有 index.html 时跳过静态托管（测试环境）。 */
  clientDir?: string;
};

export function createApp(db: DatabaseSync, options: CreateAppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');

  // ---- API 路由（全部在 /api 下）----
  app.use('/api/health', createHealthRouter(db));
  app.use('/api/quotes', createQuotesRouter(db));
  app.use('/api/share', createShareRouter(db));
  app.use('/api/templates', createTemplatesRouter());
  app.use('/api/pricing', createWaitlistRouter(db));

  // 未知 /api 路径或方法：JSON 404 NOT_FOUND，绝不落入 SPA fallback
  app.use('/api', (_req, _res, next) => {
    next(new ApiError(404, 'NOT_FOUND', '接口不存在'));
  });

  // ---- 生产静态文件 + SPA fallback（仅当 dist/client 已存在）----
  const clientDir = resolve(options.clientDir ?? join(process.cwd(), 'dist', 'client'));
  const indexHtml = join(clientDir, 'index.html');
  if (existsSync(indexHtml)) {
    app.use(express.static(clientDir, { index: false }));
    app.get(/.*/, (req, res, next) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      // 缺失的静态资源（带扩展名）不返回 index.html
      if (extname(req.path) !== '') {
        next();
        return;
      }
      res.sendFile(indexHtml, (err) => {
        if (err) next(err);
      });
    });
  }

  // ---- 兜底错误处理：Unified error shape，绝不返回堆栈 ----
  app.use(apiErrorHandler);

  return app;
}
