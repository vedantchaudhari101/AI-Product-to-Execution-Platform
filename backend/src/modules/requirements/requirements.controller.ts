import type { Request, Response } from 'express';
import { ok } from '../../utils/response';
import * as briefSvc from './brief.service';
import * as prdSvc from './prd.service';

const org = (req: Request) => req.membership!.organizationId;
const pid = (req: Request) => String(req.params.id);

export const getBrief = async (req: Request, res: Response) => ok(res, await briefSvc.getBrief(org(req), pid(req)));
export const saveBrief = async (req: Request, res: Response) => ok(res, await briefSvc.saveBrief(org(req), pid(req), req.user!.id, req.body));

/** Submit = mark the brief final and start AI generation (202: generation runs in the background). */
export const submitBrief = async (req: Request, res: Response) => {
  // Check before marking the brief submitted, so a misconfigured server leaves it as a draft.
  prdSvc.assertAIConfigured();
  await briefSvc.submitBrief(org(req), pid(req), req.user!.id);
  const brief = await briefSvc.getBrief(org(req), pid(req));
  const prd = await prdSvc.startGeneration(org(req), pid(req), req.user!.id);
  ok(res, { brief, prd }, 202);
};

export const generatePrd = async (req: Request, res: Response) => ok(res, await prdSvc.startGeneration(org(req), pid(req), req.user!.id), 202);
export const getPrd = async (req: Request, res: Response) => ok(res, await prdSvc.getPrd(org(req), pid(req)));
export const updatePrd = async (req: Request, res: Response) => ok(res, await prdSvc.updatePrd(org(req), pid(req), req.user!.id, req.body));
export const approvePrd = async (req: Request, res: Response) => ok(res, await prdSvc.approvePrd(org(req), pid(req), req.user!.id));
export const reopenPrd = async (req: Request, res: Response) => ok(res, await prdSvc.reopenPrd(org(req), pid(req)));
export const listVersions = async (req: Request, res: Response) => ok(res, await prdSvc.listVersions(org(req), pid(req)));
export const getVersion = async (req: Request, res: Response) =>
  ok(res, await prdSvc.getVersion(org(req), pid(req), Number(req.params.version)));
export const getRequirements = async (req: Request, res: Response) => ok(res, await prdSvc.getRequirements(org(req), pid(req)));
