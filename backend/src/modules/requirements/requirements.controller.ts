import type { Request, Response } from 'express';
import { ok } from '../../utils/response';
import * as briefSvc from './brief.service';
import * as prdSvc from './prd.service';
import * as refineSvc from './refinement.service';
import * as reviewSvc from './review.service';

const org = (req: Request) => req.membership!.organizationId;
const pid = (req: Request) => String(req.params.id);
const uid = (req: Request) => req.user!.id;
const rid = (req: Request) => String(req.params.refinementId);

export const getBrief = async (req: Request, res: Response) => ok(res, await briefSvc.getBrief(org(req), pid(req)));
export const saveBrief = async (req: Request, res: Response) => ok(res, await briefSvc.saveBrief(org(req), pid(req), uid(req), req.body));

/** Submit = mark the brief final and start AI generation (202: generation runs in the background). */
export const submitBrief = async (req: Request, res: Response) => {
  // Check before marking the brief submitted, so a misconfigured server leaves it as a draft.
  prdSvc.assertAIConfigured();
  await briefSvc.submitBrief(org(req), pid(req), uid(req));
  const brief = await briefSvc.getBrief(org(req), pid(req));
  const prd = await prdSvc.startGeneration(org(req), pid(req), uid(req));
  ok(res, { brief, prd }, 202);
};

export const generatePrd = async (req: Request, res: Response) => ok(res, await prdSvc.startGeneration(org(req), pid(req), uid(req), req.body ?? {}), 202);
export const getPrd = async (req: Request, res: Response) => ok(res, await prdSvc.getPrd(org(req), pid(req)));
export const updatePrd = async (req: Request, res: Response) => ok(res, await prdSvc.updatePrd(org(req), pid(req), uid(req), req.body));
export const approvePrd = async (req: Request, res: Response) => ok(res, await prdSvc.approvePrd(org(req), pid(req), uid(req)));
export const reopenPrd = async (req: Request, res: Response) => ok(res, await prdSvc.reopenPrd(org(req), pid(req)));
export const listVersions = async (req: Request, res: Response) => ok(res, await prdSvc.listVersions(org(req), pid(req)));
export const getVersion = async (req: Request, res: Response) => ok(res, await prdSvc.getVersion(org(req), pid(req), Number(req.params.version)));
export const restoreVersion = async (req: Request, res: Response) =>
  ok(res, await prdSvc.restoreVersion(org(req), pid(req), uid(req), Number(req.params.version)));
export const compareVersions = async (req: Request, res: Response) => {
  const q = res.locals.query as { from: number; to: number };
  ok(res, await prdSvc.compareVersions(org(req), pid(req), q.from, q.to));
};
export const getRequirements = async (req: Request, res: Response) => ok(res, await prdSvc.getRequirements(org(req), pid(req)));

export const startRefinement = async (req: Request, res: Response) =>
  ok(res, await refineSvc.startRefinement(org(req), pid(req), uid(req), { prompt: req.body.prompt }), 202);
export const listRefinements = async (req: Request, res: Response) => ok(res, await refineSvc.listRefinements(org(req), pid(req)));
export const getRefinement = async (req: Request, res: Response) => ok(res, await refineSvc.getRefinement(org(req), pid(req), rid(req)));
export const acceptRefinement = async (req: Request, res: Response) => {
  const prd = await refineSvc.acceptRefinement(org(req), pid(req), rid(req), uid(req));
  ok(res, await prdSvc.toPrdDto(prd, pid(req)));
};
export const rejectRefinement = async (req: Request, res: Response) =>
  ok(res, await refineSvc.rejectRefinement(org(req), pid(req), rid(req), uid(req), req.body.reason));

export const reviewAssumption = async (req: Request, res: Response) =>
  ok(res, await reviewSvc.reviewAssumption(org(req), pid(req), String(req.params.assumptionId), uid(req), req.body));
export const saveAnswers = async (req: Request, res: Response) => ok(res, await reviewSvc.saveAnswers(org(req), pid(req), uid(req), req.body.answers));
export const submitAnswers = async (req: Request, res: Response) =>
  ok(res, await reviewSvc.submitAnswers(org(req), pid(req), uid(req), req.body.answers), 202);
