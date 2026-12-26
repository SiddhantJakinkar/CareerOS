import './env.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { ResumeDraft } from '../models/ResumeDraft.js';
import { getDraft, saveDraft, saveDraftSchema } from '../controllers/resumeDraft.controller.js';

const userId = '507f1f77bcf86cd799439011';
const content = {
  template: 'modern', accent: 'blue', name: 'Anita', role: 'Developer', email: '', phone: '', city: '',
  links: '', summary: '', skills: 'React, HTML', certifications: '', education: [], experience: [], projects: [],
};
const fail = (error?: unknown) => { throw error; };

it('rejects oversized drafts and unknown fields, including a different owner', () => {
  const payload = { revision: 0, content };
  assert.deepEqual(saveDraftSchema.parse(payload), payload);
  for (const invalid of [
    { ...payload, userId: 'other' }, { ...payload, revision: -1 },
    { ...payload, content: { ...content, summary: 'x'.repeat(1801) } },
    { ...payload, content: { ...content, template: 'arbitrary' } },
  ]) assert.throws(() => saveDraftSchema.parse(invalid));
});

it('only reads the signed-in student’s versions and returns an empty workspace on first use', async t => {
  t.mock.method(ResumeDraft, 'findById', (id: string) => {
    assert.equal(id, userId);
    return { lean: async () => null };
  });
  const json = t.mock.fn();
  await getDraft({ user: { userId } } as Request, { json } as unknown as Response, fail);
  assert.deepEqual(json.mock.calls[0].arguments[0].data, { revision: 0, versions: [] });
});

it('saves bounded versions atomically and never overwrites a newer revision', async t => {
  const body = { revision: 2, content };
  const req = { user: { userId }, body } as Request;
  const res = { json() {} } as Response;
  let conflict = false;
  t.mock.method(ResumeDraft, 'findOneAndUpdate', (where: object, changes: {
    $inc: { revision: number };
    $push: { versions: { $slice: number; $position: number; $each: { content: object; number: number }[] } };
  }, options: { upsert: boolean }) => {
    assert.deepEqual(where, { _id: userId, revision: 2 });
    assert.equal(options.upsert, false);
    assert.equal(changes.$inc.revision, 1);
    const history = changes.$push.versions;
    assert.equal(history.$slice, 8);
    assert.equal(history.$position, 0);
    assert.equal(history.$each[0].number, 3);
    assert.deepEqual(history.$each[0].content, content);
    return { lean: async () => conflict ? null : { revision: 3, versions: history.$each } };
  });
  await saveDraft(req, res, fail);
  conflict = true;
  await assert.rejects(saveDraft(req, res, fail), { statusCode: 409 });
});

it('treats concurrent first saves as version conflicts', async t => {
  t.mock.method(ResumeDraft, 'findOneAndUpdate', () => ({ lean: async () => { throw { code: 11000 }; } }));
  await assert.rejects(saveDraft({ user: { userId }, body: { revision: 0, content } } as Request,
    { json() {} } as Response, fail), { statusCode: 409 });
});

it('casts real version updates through Mongoose without storing client-supplied paths', async t => {
  const { default: mongoose } = await import('mongoose');
  mongoose.set('sanitizeFilter', true);
  t.after(() => { mongoose.set('sanitizeFilter', false); });
  let captured: { number: number; content: unknown } | undefined;
  t.mock.method(ResumeDraft.collection, 'findOneAndUpdate', (filter: { _id: unknown }, update: {
    $push: { versions: { $each: Array<{ number: number; content: object }> } };
  }) => {
    assert.equal(String(filter._id), userId);
    captured = update.$push.versions.$each[0];
    return Promise.resolve({ revision: 1, versions: [captured] });
  });
  const json = t.mock.fn();
  await saveDraft({ user: { userId }, body: { revision: 0, content } } as Request, { json } as unknown as Response, fail);
  assert.equal(captured?.number, 1);
  assert.deepEqual(captured?.content, content);
  assert.equal(json.mock.calls[0].arguments[0].data.revision, 1);
});
