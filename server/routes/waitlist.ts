/** POST /api/pricing/waitlist：Pro 候补邮箱留资（挂载于 `/api/pricing`）。 */

import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { validateWaitlistInput } from '../../shared/quote.js';
import { validationError } from '../errors.js';
import { jsonBody, requireJson } from '../http.js';
import { addWaitlist } from '../repo.js';

export function createWaitlistRouter(db: DatabaseSync): Router {
  const router = Router();

  router.post('/waitlist', requireJson, jsonBody, (req, res) => {
    const result = validateWaitlistInput(req.body);
    if (!result.ok) throw validationError('候补邮箱校验失败', result.fields);
    const created = addWaitlist(db, result.value.email);
    const email = result.value.email;
    if (created) {
      res.status(201).json({ status: 'joined', email, message: '已加入候补名单。' });
    } else {
      res.status(200).json({ status: 'already_joined', email, message: '这个邮箱已经在候补名单里了。' });
    }
  });

  return router;
}
