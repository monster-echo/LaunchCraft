import type { RequestHandler } from 'express';

type Identity = { uid: string; email?: string; name?: string; email_verified?: boolean };
type Verify = (token: string) => Promise<Identity>;

// Account operations use Firebase credentials. MCP clients use their own
// bearer keys on the RPC endpoint, never as a substitute for account access.
export function requireAccount(verify: Verify): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
    let identity: Identity;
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
