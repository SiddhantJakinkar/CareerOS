import './env.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import type { Request, Response } from 'express';
import nodemailer from 'nodemailer';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { env } from '../config/env.js';
import { forgotPassword, resetPassword } from '../controllers/passwordRecovery.controller.js';
import { forgotPasswordSchema, registerSchema, resetPasswordSchema, verifyTwoFactor } from '../controllers/auth.controller.js';
import { authenticate, optionalAuthenticate } from '../middleware/auth.js';
import { generateAccessToken, generateTwoFactorToken } from '../utils/jwt.js';
import { comparePassword } from '../utils/password.js';

const fail = (error?: unknown) => { if (error) throw error; };
const request = (body: object) => ({ body, headers: { host: 'untrusted.invalid' } }) as Request;
function response() {
  const data = { status: 200, json: {} as unknown, cleared: [] as string[] };
  const res = {
    status(code: number) { data.status = code; return this; },
    json(json: unknown) { data.json = json; },
    clearCookie(name: string) { data.cleared.push(name); },
  } as unknown as Response;
  return { res, data };
}

it('validates reset input with the same rules as registration and redacts reset metadata', () => {
  const token = randomBytes(32).toString('hex');
  const email = 'user@example.org';
  assert.equal(forgotPasswordSchema.safeParse({ email: 'invalid' }).success, false);
  for (const password of ['short', 'invalid!1', 'Goodpass1!', 'A1!' + 'x'.repeat(70)]) {
    assert.equal(resetPasswordSchema.safeParse({ token, password }).success,
      registerSchema.safeParse({ name: 'Student', email, password }).success);
  }
  assert.equal(resetPasswordSchema.safeParse({ token: 'invalid', password: 'Goodpass1!' }).success, false);
  for (const path of ['passwordResetHash', 'passwordResetRequestedAt', 'passwordResetExpires', 'sessionVersion']) {
    assert.equal(User.schema.path(path).options.select, false);
  }
});

it('uses a trusted URL and one-time digest, hides account eligibility and blocks concurrent redemption', async t => {
  const original = { SMTP_HOST: env.SMTP_HOST, FRONTEND_URL: env.FRONTEND_URL };
  t.after(() => { Object.assign(env, original); });
  env.SMTP_HOST = 'smtp.example.invalid';
  env.FRONTEND_URL = 'https://careeros.example.org/,http://localhost:5173';
  const mail: Array<{ to: string; text: string; html: string }> = [];
  let rejectDelivery = false;
  t.mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (message: typeof mail[number]) => {
      if (rejectDelivery) throw new Error('SMTP unavailable');
      mail.push(message);
    },
  }));
  t.mock.method(AuditLog, 'create', async () => ({}));
  const user = { _id: new Types.ObjectId(), email: 'student@example.org' };
  type Filter = {
    email?: string; password?: { $type: string }; passwordResetHash?: string;
    passwordResetExpires?: { $gt: Date }; $or?: Array<{ passwordResetRequestedAt: { $lte: Date } }>;
  };
  type Update = {
    $set: { passwordResetHash?: string; passwordResetExpires?: Date; password?: string; failedLoginAttempts?: number };
    $unset: Record<string, number>; $inc: { sessionVersion: number };
  };
  let hash: string | undefined;
  let expiry = 0;
  let stored = '';
  let writes = 0;
  const eligible = (query: Filter) => !!hash && query.passwordResetHash === hash && +query.passwordResetExpires!.$gt < expiry;
  t.mock.method(User.collection, 'findOneAndUpdate', async (filter: Filter, update: Update) => {
    if (filter.email) {
      assert.equal(filter.password?.$type, 'string');
      assert.ok(filter.$or![1].passwordResetRequestedAt.$lte <= new Date(Date.now() - 60_000));
      if (filter.email !== user.email || hash) return null;
      hash = update.$set.passwordResetHash;
      expiry = +update.$set.passwordResetExpires!;
      return user;
    }
    if (!eligible(filter)) return null;
    assert.equal(update.$inc.sessionVersion, 1);
    assert.equal(update.$set.failedLoginAttempts, 0);
    for (const field of ['passwordResetHash', 'passwordResetExpires', 'passwordResetRequestedAt', 'lockUntil', 'refreshToken']) {
      assert.ok(field in update.$unset);
    }
    assert.ok(!('totpSecret' in update.$unset));
    stored = update.$set.password!;
    hash = undefined;
    writes++;
    return user;
  });
  t.mock.method(User, 'exists', async (filter: Filter) => eligible(filter) ? user : null);
  const ask = async (email: string) => {
    const { res, data } = response();
    await forgotPassword(request({ email }), res, fail);
    return data;
  };
  const known = await ask(user.email.toUpperCase());
  assert.equal(known.status, 202);
  assert.deepEqual(await ask('other@example.org'), known);
  assert.deepEqual(await ask(user.email), known);
  assert.equal(mail.length, 1);
  const token = mail[0].text.match(/#token=([a-f0-9]{64})/)?.[1];
  assert.ok(token);
  assert.ok(mail[0].html.includes('https://careeros.example.org/reset-password#token=' + token));
  assert.equal(hash, createHash('sha256').update(token).digest('hex'));
  assert.ok(!JSON.stringify(known).includes(token));
  assert.ok(expiry > Date.now() + 14 * 60_000 && expiry <= Date.now() + 15 * 60_000);

  const password = 'StrongExample1!';
  const redeem = async () => {
    const { res, data } = response();
    await resetPassword(request({ token, password }), res, fail);
    return data;
  };
  const deadline = expiry;
  expiry = Date.now() - 1;
  await assert.rejects(redeem(), { code: 'RESET_LINK_INVALID' });
  expiry = deadline;
  const results = await Promise.allSettled([redeem(), redeem()]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected')?.reason.code, 'RESET_LINK_INVALID');
  assert.equal(writes, 1);
  assert.ok(await comparePassword(password, stored));
  assert.equal(mail.length, 2);
  assert.ok(!mail[1].text.includes(password) && !mail[1].text.includes(token));
  await assert.rejects(redeem(), { code: 'RESET_LINK_INVALID' });

  rejectDelivery = true;
  const cleanup = t.mock.method(User, 'updateOne', async (filter: Filter) => {
    assert.equal(filter.passwordResetHash, hash);
  });
  assert.deepEqual(await ask(user.email), known);
  assert.equal(cleanup.mock.callCount(), 1);
  env.SMTP_HOST = '';
  await assert.rejects(ask(user.email), { statusCode: 503 });
});

it('rejects prior access and pending 2FA credentials after a password change', async t => {
  const userId = String(new Types.ObjectId());
  const user = { userId, role: 'admin', email: 'sample@example.org' };
  const token = generateAccessToken(user);
  const pending = generateTwoFactorToken(userId);
  let version: number | null = null;
  t.mock.method(User, 'exists', async (filter: { sessionVersion: number | null }) =>
    filter.sessionVersion === version ? { _id: userId } : null);
  const req = (bearer: string) => ({ headers: { authorization: 'Bearer ' + bearer } }) as Request;
  const { res } = response();
  const legacy = req(token);
  await authenticate(legacy, res, fail);
  assert.equal(legacy.user?.userId, userId);
  version = 1;
  await assert.rejects(authenticate(req(token), res, fail), { statusCode: 401 });
  const anonymous = req(token);
  await optionalAuthenticate(anonymous, res, fail);
  assert.equal(anonymous.user, undefined);
  const fresh = req(generateAccessToken({ ...user, sessionVersion: version }));
  await authenticate(fresh, res, fail);
  assert.equal(fresh.user?.userId, userId);
  t.mock.method(User, 'findById', () => ({ select: async () => ({ sessionVersion: version, totpEnabled: true }) }));
  await assert.rejects(verifyTwoFactor(request({ twoFactorToken: pending, code: '123456' }), res, fail), { statusCode: 401 });
});
