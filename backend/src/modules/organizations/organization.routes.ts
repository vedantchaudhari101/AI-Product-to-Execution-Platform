import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { requireOrgMembership, requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { idParamSchema } from '../../utils/objectId';
import * as c from './organization.controller';
import { addMemberSchema, createOrgSchema, joinSchema, memberParamsSchema, updateMemberSchema, updateOrgSchema } from './organization.validators';

const router = Router();
router.use(requireAuth);

router.post('/', validate({ body: createOrgSchema }), c.create);
router.get('/', c.list);
router.post('/join', validate({ body: joinSchema }), c.join);

const member = requireOrgMembership('param', 'id');
router.get('/:id', validate({ params: idParamSchema }), member, requirePermission('org:read'), c.get);
router.patch('/:id', validate({ params: idParamSchema, body: updateOrgSchema }), member, requirePermission('org:update'), c.update);
router.post('/:id/join-code', validate({ params: idParamSchema }), member, requirePermission('member:manage'), c.rotateJoinCode);
router.get('/:id/members', validate({ params: idParamSchema }), member, requirePermission('member:read'), c.listMembers);
router.post('/:id/members', validate({ params: idParamSchema, body: addMemberSchema }), member, requirePermission('member:manage'), c.addMember);
router.patch(
  '/:id/members/:userId',
  validate({ params: memberParamsSchema, body: updateMemberSchema }),
  member,
  requirePermission('member:manage'),
  c.updateMember,
);
router.delete('/:id/members/:userId', validate({ params: memberParamsSchema }), member, requirePermission('member:manage'), c.removeMember);

export default router;
