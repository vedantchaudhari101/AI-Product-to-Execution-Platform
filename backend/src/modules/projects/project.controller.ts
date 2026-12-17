import type { Request, Response } from 'express';
import { created, ok } from '../../utils/response';
import * as svc from './project.service';

const org = (req: Request) => req.membership!.organizationId;

export const list = async (req: Request, res: Response) => {
  ok(res, await svc.listProjects(org(req), res.locals.query));
};
export const stats = async (req: Request, res: Response) => {
  ok(res, await svc.getDashboardStats(org(req)));
};
export const get = async (req: Request, res: Response) => {
  ok(res, await svc.getProject(org(req), String(req.params.id)));
};
export const create = async (req: Request, res: Response) => {
  created(res, await svc.createProject(org(req), req.user!.id, req.body));
};
export const update = async (req: Request, res: Response) => {
  ok(res, await svc.updateProject(org(req), String(req.params.id), req.body));
};
export const remove = async (req: Request, res: Response) => {
  await svc.deleteProject(org(req), String(req.params.id));
  ok(res, { deleted: true });
};
