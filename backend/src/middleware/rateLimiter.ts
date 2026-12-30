import rateLimit from 'express-rate-limit';
import type { Request, RequestHandler } from 'express';

export function keyByUserOrIp(req: Request): string {
  return req.user?.userId ? 'user:' + req.user.userId : 'ip:' + req.ip;
}

export const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  keyGenerator: keyByUserOrIp,
  message: { success: false, message: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { success: false, message: 'Too many authentication attempts.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/refresh',
});

export const recoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many reset requests. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  keyGenerator: keyByUserOrIp,
  message: { success: false, message: 'AI rate limit exceeded.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: keyByUserOrIp,
  message: { success: false, message: 'Upload rate limit exceeded.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Optional audio routes accept text-only turns. Their AI request limit still applies.
export const limitAttachedAudio: RequestHandler = (req, res, next) => {
  if (!req.file) return next();
  return uploadLimiter(req, res, next);
};
