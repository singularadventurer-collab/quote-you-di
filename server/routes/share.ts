/** 公开分享读取与客户确认，挂载于 `/api/share`；slug 即 bearer 凭证，无鉴权。 */

import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { shareNotFound } from '../errors.js';
import { acceptShare, readPublicShare } from '../repo.js';

export function createShareRouter(db: DatabaseSync): Router {
  const router = Router();

  // GET /api/share/:slug —— 成功时 viewCount 原子 +1；响应严格走 PublicShare 白名单
  router.get('/:slug', (req, res) => {
    const slug = req.params.slug ?? '';
    const result = readPublicShare(db, slug);
    if (!result) throw shareNotFound();
    res.status(200).json(result);
  });

  // POST /api/share/:slug/accept —— 幂等 200；忽略 body；不改变 viewCount
  router.post('/:slug/accept', (req, res) => {
    const slug = req.params.slug ?? '';
    const result = acceptShare(db, slug);
    if (!result) throw shareNotFound();
    res.status(200).json(result);
  });

  return router;
}
