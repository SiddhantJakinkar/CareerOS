// Run from backend. Read-only unless --apply is supplied. Never calls a job provider.
import 'dotenv/config';
import mongoose from 'mongoose';
import { env } from '../src/config/env.ts';

mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);
mongoose.set('sanitizeFilter', true);
const { maintainCatalog } = await import('../src/jobs/maintainCatalog.ts');
const { Job } = await import('../src/models/Job.ts');
const { openListings } = await import('../src/jobs/catalogRules.ts');
const { pauseJSearch, quotaReset } = await import('../src/jobs/feedSchedule.ts');
const apply = process.argv.includes('--apply');
const verify = process.argv.includes('--verify');
if (apply && verify) throw new Error('Choose either --verify or --apply');

try {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 12000 });
  const plan = await maintainCatalog();
  console.log(JSON.stringify({ mode: apply ? 'apply' : verify ? 'rollback' : 'dry run', plan }));
  if (apply) {
    if (process.argv.includes('--pause-jsearch')) {
      console.log(JSON.stringify({ nextEligible: await pauseJSearch(quotaReset(new Date())) }));
    }
    await Job.createIndexes();
  }
  if (apply || verify) {
    const cancel = new Error('Intentional rollback');
    try {
      await mongoose.connection.transaction(async session => {
        const changes = await maintainCatalog(true, session);
        const next = await maintainCatalog(false, session);
        const open = await Job.countDocuments(openListings()).session(session);
        const archived = await Job.countDocuments({ archivedAt: mongoose.trusted({ $ne: null }) }).session(session);
        console.log(JSON.stringify({ changes, next, open, archived }));
        if (next.indexOrMerge || next.duplicates || next.expired || next.retained !== changes.retained) {
          throw new Error('Catalog changed during verification');
        }
        if (verify) throw cancel;
      });
    } catch (error) {
      if (error !== cancel) throw error;
    }
    const final = await maintainCatalog();
    console.log(JSON.stringify({ committed: apply, final }));
    if (verify && final.examined !== plan.examined) process.exitCode = 1;
  }
} catch (error) {
  console.error(JSON.stringify({ name: error.name, code: error.code, reason: error.message?.match(/Catalog changed|timed out|not authorized|transaction numbers|duplicate key/i)?.[0] }));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
