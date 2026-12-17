import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { requireOrgMembership, requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { idParamSchema } from '../../utils/objectId';
import requirementsRouter from '../requirements/requirements.routes';
import documentsRouter from '../documents/document.routes';
import * as c from './project.controller';
import { createProjectSchema, listProjectsQuerySchema, updateProjectSchema } from './project.validators';

/** All project routes are tenant-scoped through the X-Organization-Id header + membership check. */
const router = Router();
router.use(requireAuth, requireOrgMembership('header'));

router.get('/', requirePermission('project:read'), validate({ query: listProjectsQuerySchema }), c.list);
router.get('/stats', requirePermission('project:read'), c.stats);
router.post('/', requirePermission('project:create'), validate({ body: createProjectSchema }), c.create);
router.get('/:id', requirePermission('project:read'), validate({ params: idParamSchema }), c.get);
router.patch('/:id', requirePermission('project:update'), validate({ params: idParamSchema, body: updateProjectSchema }), c.update);
router.delete('/:id', requirePermission('project:delete'), validate({ params: idParamSchema }), c.remove);

// Documents, brief, PRD and requirements live under /api/projects/:id/...
router.use('/:id/documents', validate({ params: idParamSchema.passthrough() }), documentsRouter);
router.use('/:id', requirementsRouter);

export default router;
