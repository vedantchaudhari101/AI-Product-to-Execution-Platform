import type { Request, Response } from 'express';
import { created, ok } from '../../utils/response';
import * as svc from './organization.service';

const ctx = (req: Request) => req.membership!;

export const create = async (req: Request, res: Response) => {
  created(res, await svc.createOrganization(req.user!.id, req.body));
};
export const list = async (req: Request, res: Response) => {
  ok(res, await svc.listMembershipsForUser(req.user!.id));
};
export const get = async (req: Request, res: Response) => {
  ok(res, await svc.getOrganization(ctx(req).organizationId, ctx(req).role));
};
export const update = async (req: Request, res: Response) => {
  ok(res, await svc.updateOrganization(ctx(req).organizationId, ctx(req).role, req.body));
};
export const rotateJoinCode = async (req: Request, res: Response) => {
  ok(res, await svc.rotateJoinCode(ctx(req).organizationId));
};
export const listMembers = async (req: Request, res: Response) => {
  ok(res, await svc.listMembers(ctx(req).organizationId));
};
export const addMember = async (req: Request, res: Response) => {
  created(res, await svc.addMember(ctx(req).organizationId, req.user!.id, req.body));
};
export const updateMember = async (req: Request, res: Response) => {
  ok(res, await svc.updateMemberRole(ctx(req).organizationId, String(req.params.userId), req.body.role));
};
export const removeMember = async (req: Request, res: Response) => {
  await svc.removeMember(ctx(req).organizationId, String(req.params.userId));
  ok(res, { removed: true });
};
export const join = async (req: Request, res: Response) => {
  created(res, await svc.joinWithCode(req.user!.id, req.body.code));
};
