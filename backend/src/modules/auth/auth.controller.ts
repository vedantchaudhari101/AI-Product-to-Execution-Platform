import type { Request, Response } from 'express';
import { ok, created } from '../../utils/response';
import { UserModel, toPublicUser } from '../users/user.model';
import { listMembershipsForUser } from '../organizations/organization.service';
import * as authService from './auth.service';
import { revokeRefreshToken } from './token.service';
import { clearRefreshCookie, readRefreshCookie, requestMeta, setRefreshCookie } from './cookies';

type Session = Awaited<ReturnType<typeof authService.login>>;

function sendSession(res: Response, session: Session, status = 200) {
  setRefreshCookie(res, session.refresh.raw, session.refresh.expiresAt);
  const body = { user: toPublicUser(session.user), accessToken: session.accessToken };
  return status === 201 ? created(res, body) : ok(res, body);
}

export async function register(req: Request, res: Response) {
  sendSession(res, await authService.register(req.body, requestMeta(req)), 201);
}

export async function login(req: Request, res: Response) {
  sendSession(res, await authService.login(req.body, requestMeta(req)));
}

export async function google(req: Request, res: Response) {
  sendSession(res, await authService.loginWithGoogle(req.body.credential, requestMeta(req)));
}

export async function refresh(req: Request, res: Response) {
  try {
    sendSession(res, await authService.refresh(readRefreshCookie(req), requestMeta(req)));
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }
}

export async function logout(req: Request, res: Response) {
  const raw = readRefreshCookie(req);
  if (raw) await revokeRefreshToken(raw);
  clearRefreshCookie(res);
  ok(res, { loggedOut: true });
}

export async function me(req: Request, res: Response) {
  const user = await UserModel.findById(req.user!.id);
  const memberships = await listMembershipsForUser(req.user!.id);
  ok(res, { user: toPublicUser(user!), organizations: memberships });
}

export function config(_req: Request, res: Response) {
  ok(res, { googleClientId: process.env.GOOGLE_CLIENT_ID || null });
}
