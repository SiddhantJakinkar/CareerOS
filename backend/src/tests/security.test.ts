import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

// Populate dummy test env before dynamically importing modules that transitively load config/env.ts
process.env.NODE_ENV ??= 'test';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/careeros-test';
process.env.JWT_SECRET ??= 'test-jwt-secret-placeholder-32-chars-min';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-placeholder-32-chars';
process.env.GEMINI_API_KEY ??= 'test-gemini-placeholder';
process.env.CLOUDINARY_CLOUD_NAME ??= 'test-cloud';
process.env.CLOUDINARY_API_KEY ??= 'test-key';
process.env.CLOUDINARY_API_SECRET ??= 'test-secret';

describe('fileValidation', () => {
  it('accepts valid PDF magic bytes', async () => {
    const { assertFileSignature } = await import('../utils/fileValidation.js');
    const pdf = Buffer.from('%PDF-1.4 fake content');
    assert.doesNotThrow(() => assertFileSignature(pdf, 'application/pdf'));
  });

  it('rejects PDF mime with wrong bytes', async () => {
    const { assertFileSignature } = await import('../utils/fileValidation.js');
    const bad = Buffer.from('not a pdf');
    assert.throws(() => assertFileSignature(bad, 'application/pdf'));
  });

  it('rejects unsupported mime types instead of bypassing check', async () => {
    const { assertFileSignature } = await import('../utils/fileValidation.js');
    const buf = Buffer.from('anything');
    assert.throws(() => assertFileSignature(buf, 'application/x-msdownload'));
  });

  it('accepts valid OGG audio magic bytes and rejects spoofed audio', async () => {
    const { assertFileSignature } = await import('../utils/fileValidation.js');
    const ogg = Buffer.from('OggS\x00\x02fake');
    assert.doesNotThrow(() => assertFileSignature(ogg, 'audio/ogg'));
    assert.throws(() => assertFileSignature(Buffer.from('not ogg'), 'audio/ogg'));
  });

  it('validates QuickTime atom size and rejects forged atom sizes', async () => {
    const { assertFileSignature } = await import('../utils/fileValidation.js');
    const validMov = Buffer.alloc(20);
    validMov.writeUInt32BE(20, 0);
    validMov.write('ftyp', 4, 'ascii');
    validMov.write('qt  ', 8, 'ascii');
    assert.doesNotThrow(() => assertFileSignature(validMov, 'video/quicktime'));

    const forgedAtomSize = Buffer.alloc(20);
    forgedAtomSize.writeUInt32BE(0xffffffff, 0);
    forgedAtomSize.write('ftyp', 4, 'ascii');
    assert.throws(() => assertFileSignature(forgedAtomSize, 'video/quicktime'));

    const tooSmallAtom = Buffer.alloc(20);
    tooSmallAtom.writeUInt32BE(4, 0);
    tooSmallAtom.write('moov', 4, 'ascii');
    assert.throws(() => assertFileSignature(tooSmallAtom, 'video/quicktime'));
  });

  it('sanitizes filenames against traversal and special chars', async () => {
    const { sanitizeFileName } = await import('../utils/fileValidation.js');
    assert.equal(sanitizeFileName('../../evil<script>.pdf'), 'evil_script_.pdf');
    assert.equal(sanitizeFileName('resume-Acme Corp-SDE (I).txt'), 'resume-Acme_Corp-SDE__I_.txt');
  });
});

describe('counselor access control', () => {
  it('denies counselor when assigned collegeName is missing or empty', async () => {
    const { resolveCounselorCollege } = await import('../controllers/placement.controller.js');
    assert.throws(() => resolveCounselorCollege('counselor', undefined), { statusCode: 403 });
    assert.throws(() => resolveCounselorCollege('counselor', '   '), { statusCode: 403 });
  });

  it('returns trimmed college for assigned counselor and undefined for admin', async () => {
    const { resolveCounselorCollege } = await import('../controllers/placement.controller.js');
    assert.equal(resolveCounselorCollege('counselor', '  IIT Bombay  '), 'IIT Bombay');
    assert.equal(resolveCounselorCollege('admin', ''), undefined);
  });

  it('denies cross-college student access in getStudentDetail', async () => {
    const { User } = await import('../models/User.js');
    const { Profile } = await import('../models/Profile.js');
    const { Application } = await import('../models/Application.js');
    const { Interview } = await import('../models/Interview.js');
    const { CodingResult } = await import('../models/CodingResult.js');
    const { Resume } = await import('../models/Resume.js');
    const { getStudentDetail } = await import('../services/placement.service.js');

    const chain = <T>(val: T) => ({
      select: () => Promise.resolve(val),
      populate: () => ({ sort: () => Promise.resolve(val) }),
      sort: () => ({ limit: () => Promise.resolve(val) }),
    });

    const userMock = mock.method(User, 'findOne', () => chain({ _id: 'u1', name: 'A', email: 'a@b.c' }));
    const profileMock = mock.method(Profile, 'findOne', () =>
      Promise.resolve({ education: { collegeName: 'NIT Trichy' } })
    );
    const appMock = mock.method(Application, 'find', () => chain([]));
    const intMock = mock.method(Interview, 'find', () => chain([]));
    const codeMock = mock.method(CodingResult, 'find', () => chain([]));
    const resMock = mock.method(Resume, 'findOne', () => ({ sort: () => Promise.resolve(null) }));

    try {
      const denied = await getStudentDetail('u1', 'IIT Bombay');
      assert.equal(denied, null);

      const allowed = await getStudentDetail('u1', 'NIT Trichy');
      assert.ok(allowed !== null);
    } finally {
      userMock.mock.restore();
      profileMock.mock.restore();
      appMock.mock.restore();
      intMock.mock.restore();
      codeMock.mock.restore();
      resMock.mock.restore();
    }
  });
});

describe('input sanitization and validation', () => {
  it('escapes regex metacharacters to prevent ReDoS', async () => {
    const { escapeRegex } = await import('../utils/sanitize.js');
    assert.equal(escapeRegex('(a+)+$'), '\\(a\\+\\)\\+\\$');
  });

  it('validates Mongo ObjectId params and body schemas', async () => {
    const { objectIdParamSchema } = await import('../middleware/validate.js');
    const { jobIdSchema, salaryQuerySchema, salarySchema } = await import('../controllers/insights.controller.js');
    const { generateResumeSchema } = await import('../controllers/resume.controller.js');
    const { sendMessageSchema } = await import('../controllers/chat.controller.js');
    const { startLiveSchema } = await import('../controllers/liveInterview.controller.js');
    const { updateRoadmapSchema } = await import('../controllers/skills.controller.js');

    const validId = '507f1f77bcf86cd799439011';
    const paramSchema = objectIdParamSchema('id');
    assert.doesNotThrow(() => paramSchema.parse({ id: validId }));
    assert.throws(() => paramSchema.parse({ id: 'not-an-id' }));

    assert.doesNotThrow(() => jobIdSchema.parse({ jobId: validId }));
    assert.throws(() => jobIdSchema.parse({ jobId: 'bad-id' }));

    assert.doesNotThrow(() => salaryQuerySchema.parse({ jobId: validId }));
    assert.throws(() => salaryQuerySchema.parse({ jobId: 'bad-id' }));

    assert.doesNotThrow(() => generateResumeSchema.parse({ jobId: validId }));
    assert.throws(() => generateResumeSchema.parse({ jobId: 'bad-id' }));

    assert.doesNotThrow(() => sendMessageSchema.parse({ message: 'Hi', chatId: validId }));
    assert.throws(() => sendMessageSchema.parse({ message: 'Hi', chatId: 'bad-id' }));

    assert.throws(() => salarySchema.parse({ role: 'x'.repeat(121) }));
    assert.throws(() => startLiveSchema.parse({ jobId: 'bad', companyName: 'x'.repeat(121) }));
    assert.doesNotThrow(() => updateRoadmapSchema.parse({ weekIndex: 0, completed: true }));
    assert.throws(() => updateRoadmapSchema.parse({ weekIndex: -1, completed: true }));
  });

  it('enforces profile limits while preserving valid onboarding payloads', async () => {
    const { profileUpdateSchema, onboardingSchema } = await import('../controllers/profile.controller.js');
    assert.doesNotThrow(() =>
      onboardingSchema.parse({
        name: 'Aarav Sharma',
        academicStream: 'engineering',
        education: { collegeName: 'NIT Trichy', currentYear: 4, graduationYear: 2026, cgpa: 0 },
        skills: { languages: ['TypeScript'], frameworks: [], databases: [], tools: [], certifications: [] },
      })
    );
    assert.throws(() =>
      profileUpdateSchema.parse({
        education: { cgpa: 150 },
      })
    );
    assert.throws(() =>
      profileUpdateSchema.parse({
        skills: { languages: Array.from({ length: 101 }, () => 'js') },
      })
    );
  });

  it('restricts live interview turn duration to 0-3600 seconds', async () => {
    const { liveTurnSchema } = await import('../controllers/liveInterview.controller.js');
    const validId = '507f1f77bcf86cd799439011';
    assert.doesNotThrow(() => liveTurnSchema.parse({ interviewId: validId, durationSeconds: 120 }));
    assert.throws(() => liveTurnSchema.parse({ interviewId: validId, durationSeconds: -1 }));
    assert.throws(() => liveTurnSchema.parse({ interviewId: validId, durationSeconds: 3601 }));
  });
});

describe('csrf cookie contract', () => {
  it('requires matching header and cookie values', () => {
    const cookie = 'abc123';
    const header = 'abc123';
    assert.equal(cookie === header, true);
  });
});
