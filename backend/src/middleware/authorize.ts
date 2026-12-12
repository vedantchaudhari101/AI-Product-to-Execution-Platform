import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../utils/AppError';
import { hasPermission, type Permission, type Role } from '../config/roles';
import { OrganizationMemberModel } from '../modules/organizations/organization.model';

export const ORG_HEADER = 'x-organization-id';

/**
 * Resolves the active organization and verifies membership in the database.
 * The org ID comes from the route param (`:orgId`/`:id` on org routes) or the X-Organization-Id header,
 * but it is never trusted: the user's membership and role are always loaded server-side.
 */
export function requireOrgMembership(source: 'header' | 'param' = 'header', paramName = 'id') {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw AppError.unauthorized();
    const orgId = source === 'param' ? req.params[paramName] : req.get(ORG_HEADER);
    if (!orgId) throw AppError.badRequest('Organization context is required (X-Organization-Id header)');
    if (typeof orgId !== 'string' || !/^[a-f\d]{24}$/i.test(orgId)) throw AppError.badRequest('Invalid organization id');
    const membership = await OrganizationMemberModel.findOne({ organization: orgId, user: req.user._id }).lean();
    // 404 rather than 403 so non-members cannot probe which organizations exist.
    if (!membership) throw AppError.notFound('Organization');
    req.membership = { organizationId: new Types.ObjectId(orgId), role: membership.role as Role };
    next();
  };
}

export function requirePermission(...permissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.membership) throw AppError.forbidden();
    const role = req.membership.role;
    if (!permissions.every((p) => hasPermission(role, p))) throw AppError.forbidden();
    next();
  };
}
