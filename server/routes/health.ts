/** GET /api/health：DB ping 成功 200 {ok,db,version}；失败 503 DB_UNAVAILABLE。 */

import { readFileSync } from 'node:fs';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { ApiError } from '../errors.js';
import { pingDb } from '../repo.js';

function readVersion(): string {
  try {
    // src: server/routes/health.ts → 根 package.json；dist: dist/server/routes/health.js → 根 package.json
    const raw = readFileSync(new URL('../../../package.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.length > 0) return parsed.version;
  } catch {
    // 读不到时退回与 package.json 一致的默认版本；健康检查仍可用。
  }
  return '0.1.0';
}

const APP_VERSION = readVersion();

export function createHealthRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    try {
      pingDb(db);
    } catch {
      throw new ApiError(503, 'DB_UNAVAILABLE', '数据库暂时不可用');
    }
    res.status(200).json({ ok: true, db: 'ok', version: APP_VERSION });
  });

  return router;
}
