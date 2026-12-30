import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  sessionVersion?: number;
}

export function generateAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRY as jwt.SignOptions['expiresIn'],
  });
}

export function generateRefreshToken(payload: TokenPayload): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRY as jwt.SignOptions['expiresIn'],
  });
}

export function generateTwoFactorToken(userId: string, sessionVersion?: number): string {
  return jwt.sign({ userId, sessionVersion, purpose: '2fa' }, env.JWT_SECRET, { expiresIn: '5m' });
}

export function verifyAccessToken(token: string): TokenPayload {
  const payload = jwt.verify(token, env.JWT_SECRET);
  if (typeof payload === 'string' || payload.purpose || typeof payload.userId !== 'string' ||
      typeof payload.email !== 'string' || !['user', 'counselor', 'admin'].includes(payload.role)) {
    throw new Error('Invalid access token');
  }
  return payload as TokenPayload;
}

export function verifyRefreshToken(token: string): TokenPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as TokenPayload;
}

export function verifyTwoFactorToken(token: string): { userId: string; sessionVersion?: number } {
  const payload = jwt.verify(token, env.JWT_SECRET) as { userId: string; sessionVersion?: number; purpose?: string };
  if (payload.purpose !== '2fa') {
    throw new Error('Invalid two-factor token');
  }
  return { userId: payload.userId, sessionVersion: payload.sessionVersion };
}
