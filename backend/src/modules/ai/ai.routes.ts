import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { ok } from '../../utils/response';
import { getAIStatus } from './providerFactory';

const router = Router();
/** Lets the UI explain why generation is unavailable instead of failing silently. Never exposes the key. */
router.get('/status', requireAuth, (_req, res) => {
  ok(res, getAIStatus());
});
export default router;
