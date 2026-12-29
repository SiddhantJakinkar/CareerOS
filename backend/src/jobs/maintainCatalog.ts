import { type ClientSession, trusted } from 'mongoose';
import { Job } from '../models/Job.js';
import { catalogVersion, openListings, planCatalog, type CatalogRow } from './catalogRules.js';
import { cacheDelPrefix } from '../utils/cache.js';

const automated = { source: trusted({ $ne: 'manual' }) };
const projection = 'company title location jobType workMode description applyUrl postedAt createdAt updatedAt ' +
  'archivedAt duplicateOf deadline expiresAt source salary salaryMin salaryMax skills catalogKey catalogVersion';

// Imported records are keyed on write. Only a legacy import needs a full grouping pass.
export async function refreshCatalog() {
  if (await Job.exists({ ...automated, duplicateOf: null, catalogVersion: trusted({ $ne: catalogVersion }) })) {
    try {
      await Job.db.transaction(session => maintainCatalog(true, session));
      await cacheDelPrefix('dashboard:');
    } catch (error) {
      // A standalone local MongoDB has no transaction support. Keep the ordered, guarded fallback.
      if ((error as { code?: number }).code !== 20) throw error;
      await maintainCatalog(true);
    }
    return;
  }
  const now = new Date();
  // Retain the unique identity on expiry so refreshed provider IDs cannot revive the listing.
  const expired = await Job.updateMany({ ...automated, archivedAt: null, $nor: [openListings(now)] },
    { $set: { archivedAt: now, isTrending: false } });
  if (expired.modifiedCount) await cacheDelPrefix('dashboard:');
}

export async function maintainCatalog(apply = false, session?: ClientSession) {
  const now = new Date();
  const rows = await Job.find(automated).select(projection).session(session ?? null).lean<CatalogRow[]>();
  const { canonical, keep, duplicates, expired } = planCatalog(rows, now);
  const updates = canonical.filter(({ row, key, extra, closed }) =>
    (closed && !row.archivedAt) || row.catalogVersion !== catalogVersion || key !== row.catalogKey || Object.keys(extra).length);
  const summary = {
    examined: rows.length, retained: keep.length, indexOrMerge: updates.length,
    duplicates: duplicates.length, expired: expired.length, changed: 0,
  };
  if (!apply) return summary;

  // Leave every original document addressable by saved jobs, applications and interviews.
  // Protect concurrent edits with the version timestamp from this scan.
  const guard = (row: CatalogRow) => ({
    _id: row._id, archivedAt: row.archivedAt ?? null, updatedAt: row.updatedAt ?? null,
  });
  const writes = [
    ...duplicates.map(({ row, primary }) => ({
      updateOne: {
        filter: guard(row),
        update: {
          $set: { archivedAt: row.archivedAt ?? now, isTrending: false, duplicateOf: primary._id },
          $unset: { catalogKey: 1 },
        },
      },
    })),
    ...updates.map(({ row, key, extra, closed }) => ({
      updateOne: {
        filter: guard(row),
        update: {
          $set: {
            ...extra, catalogVersion, ...(key ? { catalogKey: key } : {}),
            ...(closed ? { archivedAt: row.archivedAt ?? now, isTrending: false } : {}),
          },
          ...(!key && row.catalogKey ? { $unset: { catalogKey: 1 } } : {}),
        },
      },
    })),
  ];
  if (writes.length) {
    const result = await Job.bulkWrite(writes, { session, ordered: true });
    summary.changed = result.modifiedCount;
    if (result.matchedCount !== writes.length) throw new Error('Catalog changed during cleanup. Retry the scan.');
    if (!session) await cacheDelPrefix('dashboard:');
  }
  return summary;
}
