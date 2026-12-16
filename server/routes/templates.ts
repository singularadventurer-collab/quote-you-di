/** GET /api/templates：恰好 3 个内置模板（共享常量，不落库）。 */

import { Router } from 'express';
import { listTemplates } from '../../shared/templates.js';

export function createTemplatesRouter(): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.status(200).json({ templates: listTemplates() });
  });

  return router;
}
