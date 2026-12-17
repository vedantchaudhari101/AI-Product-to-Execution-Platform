import { Router } from 'express';
import { requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { idParamSchema } from '../../utils/objectId';
import * as c from './requirements.controller';
import { saveBriefSchema, updatePrdSchema, versionParamSchema } from './requirements.validators';

/**
 * Mounted at /api/projects/:id. Auth + org membership are already enforced by the projects router;
 * every service call additionally scopes the project lookup to the caller's organization.
 */
const router = Router({ mergeParams: true });
router.use(validate({ params: idParamSchema.passthrough() }));

router.get('/brief', requirePermission('project:read'), c.getBrief);
router.put('/brief', requirePermission('brief:write'), validate({ body: saveBriefSchema }), c.saveBrief);
router.post('/brief/submit', requirePermission('brief:write', 'prd:generate'), c.submitBrief);

router.get('/requirements', requirePermission('prd:read'), c.getRequirements);
router.post('/generate-prd', requirePermission('prd:generate'), c.generatePrd);
router.get('/prd', requirePermission('prd:read'), c.getPrd);
router.patch('/prd', requirePermission('prd:edit'), validate({ body: updatePrdSchema }), c.updatePrd);
router.post('/prd/approve', requirePermission('prd:approve'), c.approvePrd);
router.post('/prd/reopen', requirePermission('prd:approve'), c.reopenPrd);
router.get('/prd/versions', requirePermission('prd:read'), c.listVersions);
router.get('/prd/versions/:version', requirePermission('prd:read'), validate({ params: versionParamSchema }), c.getVersion);

export default router;
