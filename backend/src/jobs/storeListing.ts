import { Job, type IJob } from '../models/Job.js';
import { catalogVersion, earliest, expiry, isClosed, listingExpiry, listingKey, type Identity } from './catalogRules.js';

type Incoming = Identity & Pick<IJob, 'externalId' | 'source' | 'skills' | 'postedAt' | 'salary' |
  'salaryMin' | 'salaryMax' | 'publisher' | 'deadline'>;

export type WriteResult = 'inserted' | 'updated' | 'skipped';

export async function storeListing(listing: Incoming, now = new Date()): Promise<WriteResult> {
  const { source, externalId } = listing;
  if (!externalId?.trim() || !listing.title?.trim() || !listing.company?.trim() ||
      !listing.description?.trim() || !listing.location?.trim()) return 'skipped';
  const published = earliest(listing.postedAt, now)!;
  const expiresAt = expiry(published, now);
  const deadline = earliest(listing.deadline);
  const catalogKey = listingKey(listing);
  const byId = { externalId, source };
  const identity = catalogKey ? { $or: [byId, { catalogKey }] } : byId;

  // The supplied external ID may refer to an archived copy. Use the canonical
  // owner of the content key when both unique indexes match different documents.
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = await Job.find(identity).select('+catalogKey').limit(2).lean();
    const current = rows.find(row => catalogKey && row.catalogKey === catalogKey) ?? rows[0];
    if (!current) {
      if (expiresAt <= now || (deadline && deadline <= now)) return 'skipped';
      try {
        await Job.create({ ...listing, postedAt: published, expiresAt, deadline, catalogKey, catalogVersion });
        return 'inserted';
      } catch (error) {
        if ((error as { code?: number }).code !== 11000 || !await Job.exists(identity)) throw error;
        continue; // Re-read the winning insert before applying any earlier end date.
      }
    }
    if (isClosed(current, now)) return 'skipped';

    const own = current.source === source && current.externalId === externalId;
    const changes: Record<string, unknown> = {};
    if (own) {
      for (const key of ['title', 'company', 'description', 'location', 'jobType', 'workMode',
        'publisher', 'applyUrl', 'salary', 'salaryMin', 'salaryMax'] as const) {
        if (listing[key] != null && listing[key] !== current[key]) changes[key] = listing[key];
      }
    } else {
      // A second source may fill in gaps, never replace the original application link.
      for (const key of ['salary', 'salaryMin', 'salaryMax'] as const) {
        if (listing[key] != null && current[key] == null) changes[key] = listing[key];
      }
    }
    const skills = [...new Set([...(current.skills ?? []), ...listing.skills])];
    if (skills.length !== current.skills?.length) changes.skills = skills;
    if (!current.postedAt || published < current.postedAt) changes.postedAt = published;
    const end = earliest(expiresAt, listingExpiry(current))!;
    if (!current.expiresAt || end < current.expiresAt) changes.expiresAt = end;
    if (deadline && (!current.deadline || deadline < current.deadline)) changes.deadline = deadline;
    if (end <= now || (deadline && deadline <= now)) {
      changes.archivedAt = now;
      changes.isTrending = false;
    }
    if (!Object.keys(changes).length) return 'skipped';
    const nextKey = listingKey({ ...current, ...changes });
    if (nextKey) changes.catalogKey = nextKey;
    try {
      const result = await Job.updateOne({ _id: current._id, archivedAt: null, updatedAt: current.updatedAt },
        { $set: changes, ...(!nextKey && current.catalogKey ? { $unset: { catalogKey: 1 } } : {}) });
      if (result.matchedCount) return result.modifiedCount ? 'updated' : 'skipped';
    } catch (error) {
      if ((error as { code?: number }).code !== 11000 || !nextKey ||
          !await Job.exists({ catalogKey: nextKey })) throw error;
    }
  }
  throw new Error('Listing changed repeatedly during import. Retry the sync.');
}
