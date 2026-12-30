import { createHash, randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { trusted } from 'mongoose';
import { env, getAllowedOrigins } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../middleware/errorHandler.js';
import { auditLog } from '../services/audit.service.js';
import { sendEmail } from '../services/email.service.js';
import { clearAuthCookies } from '../utils/cookies.js';
import { logger } from '../utils/logger.js';
import { hashPassword } from '../utils/password.js';

const EXPIRY_MINUTES = 15;
const RESEND_MS = 60_000;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const invalidLink = () => new AppError('This reset link is invalid or has expired.', 400, 'RESET_LINK_INVALID');

function resetUrl(token: string) {
  // Never use request headers for the link. The fragment stays out of HTTP request URLs.
  const origin = getAllowedOrigins()[0];
  if (!env.SMTP_HOST?.trim() || !origin || !URL.canParse('/reset-password', origin)) return;
  const url = new URL('/reset-password', origin);
  const local = env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return;
  if (url.username || url.password) return;
  url.hash = 'token=' + token;
  return url.href;
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = randomBytes(32).toString('hex');
  const link = resetUrl(token);
  if (!link) {
    next(new AppError('Password recovery is temporarily unavailable. Please try again later.', 503));
    return;
  }
  const passwordResetHash = digest(token);
  const now = new Date();
  let user;
  try {
    // One reservation per account, across all app instances. Do not create passwords for Google-only accounts.
    user = await User.findOneAndUpdate({
      email: req.body.email.toLowerCase(),
      password: trusted({ $type: 'string', $ne: '' }),
      $or: [
        { passwordResetRequestedAt: null },
        { passwordResetRequestedAt: trusted({ $lte: new Date(+now - RESEND_MS) }) },
      ],
    }, {
      $set: {
        passwordResetHash,
        passwordResetExpires: new Date(+now + EXPIRY_MINUTES * 60_000),
        passwordResetRequestedAt: now,
      },
    }, { new: true }).select('email').lean();
  } catch (error) {
    next(error);
    return;
  }

  // Never wait for SMTP before replying. Unknown, throttled and eligible addresses get the same response.
  res.status(202).json({ success: true, message: 'If the account uses a password, a reset link will be emailed.' });
  if (!user) return;
  try {
    const sent = await sendEmail({
      to: user.email,
      subject: 'Reset your CareerOS password',
      text: `Choose a new CareerOS password at ${link}\nThis link works once and expires in ${EXPIRY_MINUTES} minutes. If you didn’t request it, ignore this email.`,
      html: `<h2>Reset your CareerOS password</h2><p><a href="${link}">Choose a new password</a></p>
        <p>This link works once and expires in ${EXPIRY_MINUTES} minutes.</p>
        <p>If you didn’t request it, ignore this email. Your password hasn’t changed.</p>`,
    });
    if (sent) return;
  } catch {
    // Do not log SMTP errors that may contain the message or the recipient.
  }
  logger.warn('Password reset email delivery failed');
  // A late failure must never remove a newer link.
  await User.updateOne({ _id: user._id, passwordResetHash }, {
    $unset: { passwordResetHash: 1, passwordResetExpires: 1 },
  }).catch(() => logger.warn('Password reset cleanup failed'));
}

export async function resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const passwordResetHash = digest(req.body.token);
    const active = () => ({ passwordResetHash, passwordResetExpires: trusted({ $gt: new Date() }) });
    // Check before bcrypt, then recheck atomically in case of expiry, replacement or simultaneous use.
    if (!await User.exists(active())) throw invalidLink();
    const password = await hashPassword(req.body.password);
    const user = await User.findOneAndUpdate(active(), {
      $set: { password, failedLoginAttempts: 0 },
      $inc: { sessionVersion: 1 },
      $unset: {
        passwordResetHash: 1, passwordResetExpires: 1, passwordResetRequestedAt: 1,
        refreshToken: 1, lockUntil: 1,
      },
    }, { new: true }).select('email').lean();
    if (!user) throw invalidLink();

    clearAuthCookies(res);
    res.json({ success: true, message: 'Password updated. Sign in with your new password.' });
    const id = String(user._id);
    await auditLog({ userId: id, action: 'auth.password_reset', resource: 'user', resourceId: id, ip: req.ip });
    const notice = 'Your CareerOS password was changed and previous sessions were signed out. If you didn’t make this change, reset your password immediately and secure your email account.';
    await sendEmail({ to: user.email, subject: 'Your CareerOS password changed', text: notice, html: '<p>' + notice + '</p>' })
      .catch(() => logger.warn('Password change notification failed'));
  } catch (error) {
    next(error);
  }
}
