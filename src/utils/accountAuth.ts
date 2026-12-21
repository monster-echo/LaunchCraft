import type { RequestHandler } from 'express';

export const SESSION_COOKIE_NAME = 'lc_session';

export type AccountIdentity = {
  uid: string;
  email?: string;
  name?: string;
  email_verified?: boolean;
};

type Verify = (token: string) => Promise<AccountIdentity>;

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(rawVal);
    } catch {
      out[name] = rawVal;
    }
  }
  return out;
}

export function extractAccountToken(req: {
  get: (name: string) => string | undefined;
}): { token: string | null; source: 'bearer' | 'cookie' | null } {
  const bearer = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (bearer) {
    return { token: bearer, source: 'bearer' };
  }
  const cookies = parseCookieHeader(req.get('cookie'));
  const sessionCookie = cookies[SESSION_COOKIE_NAME];
  if (sessionCookie) {
    return { token: sessionCookie, source: 'cookie' };
  }
  return { token: null, source: null };
}

// Account operations use LaunchCraft session JWTs (via lc_session cookie or Bearer header).
// MCP clients use their own lc_live_... bearer keys on the RPC/AI endpoints, never as a substitute for account access.
export function requireAccount(verify: Verify): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const { token, source } = extractAccountToken(req);
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
    let identity: AccountIdentity;
    try {
      identity = await verify(token);
    } catch {
      return res.status(401).json({ error: 'Please sign in again.' });
    }
    const owner = req.method === 'GET' ? req.query.ownerId : req.body?.ownerId;
    if (!identity.uid || !identity.email_verified || (owner !== undefined && owner !== identity.uid)) {
      return res.status(403).json({ error: 'This account cannot access the requested data.' });
    }
    res.locals.account = identity;
    res.locals.authSource = source;
    if (req.method !== 'GET') {
      req.body = {
        ...req.body,
        ownerId: identity.uid,
        ownerEmail: identity.email || '',
        ownerName: identity.name || '',
      };
    }
    next();
  };
}
