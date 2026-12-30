import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../utils/jwt.js';
import { User } from '../models/User.js';
import { AppError } from './errorHandler.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: TokenPayload;
  }
}

// The global limiter and protected routes share the same verified principal per request.
// Legacy accounts and tokens both have no version until their first password reset.
async function identify(req: Request): Promise<TokenPayload | undefined> {
  if (req.user) return req.user;
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return;
  let payload: TokenPayload;
  try {
    payload = verifyAccessToken(header.slice(7));
  } catch {
    return;
  }
  const active = await User.exists({ _id: payload.userId, sessionVersion: payload.sessionVersion ?? null });
  return active ? payload : undefined;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    req.user = await identify(req);
  } catch (error) {
    next(error);
    return;
  }
  next(req.user ? undefined : new AppError('Invalid or expired token', 401));
}

export async function optionalAuthenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    req.user = await identify(req);
  } catch (error) {
    next(error);
    return;
  }
  next();
}

export function authorize(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Unauthorized', 401));
      return;
    }
    if (roles.length && !roles.includes(req.user.role)) {
      next(new AppError('Forbidden', 403));
      return;
    }
    next();
  };
}

export function requireOwnership(resourceUserId: string, requestUserId: string): void {
  if (resourceUserId !== requestUserId) {
    throw new AppError('Forbidden', 403);
  }
}
