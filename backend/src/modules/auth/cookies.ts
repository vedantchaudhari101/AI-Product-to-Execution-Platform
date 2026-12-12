import type { CookieOptions, Request, Response } from 'express';
import { isProd } from '../../config/env';

export const REFRESH_COOKIE = 'refresh_token';

function cookieOptions(expires?: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: isProd || process.env.COOKIE_SECURE === 'true',
    // 'lax' blocks cross-site POSTs, which protects /refresh from CSRF. Use 'none' (with secure)
    // only if frontend and API are on different sites.
    sameSite: (process.env.COOKIE_SAMESITE as CookieOptions['sameSite']) || 'lax',
    path: '/api/auth',
    domain: process.env.COOKIE_DOMAIN || undefined,
    expires,
  };
}

export function setRefreshCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(REFRESH_COOKIE, token, cookieOptions(expiresAt));
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

export function readRefreshCookie(req: Request): string | undefined {
  const v = req.cookies?.[REFRESH_COOKIE];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

export const requestMeta = (req: Request) => ({ userAgent: req.get('user-agent'), ip: req.ip });
