import { Router } from 'express';
import { requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { idParamSchema } from '../../utils/objectId';
import * as c from './requirements.controller';
import {
  assumptionParamSchema, assumptionReviewSchema, compareQuerySchema, generatePrdSchema, refineSchema, refinementParamSchema, rejectSchema,
  saveAnswersSchema, saveBriefSchema, submitAnswersSchema, updatePrdSchema, versionParamSchema,
} from './requirements.validators';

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
router.post('/generate-prd', requirePermission('prd:generate'), validate({ body: generatePrdSchema }), c.generatePrd);
router.get('/prd', requirePermission('prd:read'), c.getPrd);
// Advanced manual editing of the full structured PRD (validated, saved as a new version).
router.patch('/prd', requirePermission('prd:edit'), validate({ body: updatePrdSchema }), c.updatePrd);
router.post('/prd/approve', requirePermission('prd:approve'), c.approvePrd);
router.post('/prd/reopen', requirePermission('prd:approve'), c.reopenPrd);

// Versions: history, view, compare, restore.
router.get('/prd/versions', requirePermission('prd:read'), c.listVersions);
router.get('/prd/compare', requirePermission('prd:read'), validate({ query: compareQuerySchema }), c.compareVersions);
router.get('/prd/versions/:version', requirePermission('prd:read'), validate({ params: versionParamSchema }), c.getVersion);
router.post('/prd/versions/:version/restore', requirePermission('prd:edit'), validate({ params: versionParamSchema }), c.restoreVersion);

// AI refinement: request -> proposal -> accept (new version) or reject.
router.get('/prd/refinements', requirePermission('prd:read'), c.listRefinements);
router.post('/prd/refinements', requirePermission('prd:edit'), validate({ body: refineSchema }), c.startRefinement);
router.get('/prd/refinements/:refinementId', requirePermission('prd:read'), validate({ params: refinementParamSchema }), c.getRefinement);
router.post('/prd/refinements/:refinementId/accept', requirePermission('prd:edit'), validate({ params: refinementParamSchema }), c.acceptRefinement);
router.post('/prd/refinements/:refinementId/reject', requirePermission('prd:edit'), validate({ params: refinementParamSchema, body: rejectSchema }), c.rejectRefinement);

// Assumption decisions and clarification answers.
router.patch('/prd/assumptions/:assumptionId', requirePermission('prd:edit'), validate({ params: assumptionParamSchema, body: assumptionReviewSchema }), c.reviewAssumption);
router.put('/prd/questions/answers', requirePermission('prd:edit'), validate({ body: saveAnswersSchema }), c.saveAnswers);
router.post('/prd/questions/submit', requirePermission('prd:edit'), validate({ body: submitAnswersSchema }), c.submitAnswers);

export default router;
