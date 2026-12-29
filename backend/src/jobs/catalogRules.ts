import { createHash } from 'node:crypto';
import { trusted } from 'mongoose';

// v2 also indexes historical listings. A v1 checked flag cannot prove that an archived key survived.
export const catalogVersion = 2;
const lifetime = 30 * 86_400_000;

export interface Identity {
  title: string;
  company: string;
  location: string;
  description: string;
  applyUrl?: string;
  jobType: string;
  workMode: string;
}

const normalize = (text: string) => (text ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

// Ignore attribution only. Keep requisition parameters, path casing and SPA routes.
export function listingKey(job: Identity) {
  if (!job.applyUrl || normalize(job.description).length < 100) return;
  let url: URL;
  try { url = new URL(job.applyUrl); } catch { return; }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return;
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.+|gclid|fbclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if (url.pathname === '/' && !url.search && !url.hash) return;
  const fields = [job.company, job.title, job.location, job.jobType, job.workMode, job.description].map(normalize);
  if (!fields.every(Boolean)) return;
  return createHash('sha256').update(JSON.stringify([url.href, ...fields])).digest('hex');
}

type Dates = {
  postedAt?: Date; createdAt?: Date; expiresAt?: Date; deadline?: Date;
};

export function earliest(...dates: (Date | undefined)[]) {
  return dates.reduce<Date | undefined>((min, date) =>
    date && Number.isFinite(date.getTime()) && (!min || date < min) ? date : min, undefined);
}

export function expiry(postedAt: Date, firstSeen: Date) {
  return new Date((earliest(postedAt, firstSeen) ?? firstSeen).getTime() + lifetime);
}

// A timestamp or an ID change from a provider must never renew an existing vacancy.
export function listingExpiry(job: Dates) {
  const start = earliest(job.postedAt, job.createdAt);
  return earliest(job.expiresAt, start ? new Date(+start + lifetime) : undefined);
}

export function isClosed(job: Dates & {
  archivedAt?: Date; duplicateOf?: unknown; source: string;
}, now = new Date()) {
  if (job.archivedAt || job.duplicateOf || (job.deadline && job.deadline <= now) ||
      (job.expiresAt && job.expiresAt <= now)) return true;
  if (job.source === 'manual') return false;
  const start = earliest(job.postedAt, job.createdAt);
  return !start || start.getTime() <= now.getTime() - lifetime;
}

// Require BOTH known dates to be fresh, with at least one known date for imports.
export function openListings(now = new Date()) {
  const cutoff = new Date(now.getTime() - lifetime);
  return {
    archivedAt: null, duplicateOf: null,
    $and: [
      { $or: [{ expiresAt: null }, { expiresAt: trusted({ $gt: now }) }] },
      { $or: [{ deadline: null }, { deadline: trusted({ $gt: now }) }] },
      { $or: [{ source: 'manual' }, {
        $and: [
          { $or: [{ postedAt: trusted({ $gt: cutoff }) }, { createdAt: trusted({ $gt: cutoff }) }] },
          { $or: [{ postedAt: null }, { postedAt: trusted({ $gt: cutoff }) }] },
          { $or: [{ createdAt: null }, { createdAt: trusted({ $gt: cutoff }) }] },
        ],
      }] },
    ],
  };
}

export interface CatalogRow extends Identity, Dates {
  _id: import('mongoose').Types.ObjectId;
  source: string;
  updatedAt: Date;
  archivedAt?: Date;
  duplicateOf?: import('mongoose').Types.ObjectId;
  catalogKey?: string;
  catalogVersion?: number;
  salaryMin?: number;
  salaryMax?: number;
  salary?: string;
  skills?: string[];
}

type Enrichment = Partial<Pick<CatalogRow, 'skills' | 'salary' | 'salaryMin' | 'salaryMax' | 'expiresAt' | 'deadline'>>;
export type Canonical = { row: CatalogRow; key?: string; extra: Enrichment; closed: boolean };

export function planCatalog(rows: CatalogRow[], now = new Date()) {
  const duplicates: Array<{ row: CatalogRow; primary: CatalogRow }> = [];
  const groups = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    if (row.source === 'manual') continue;
    // Documents without a strong content identity must remain separate.
    const groupId = listingKey(row) ?? 'id:' + row._id;
    const group = groups.get(groupId) ?? [];
    group.push(row);
    groups.set(groupId, group);
  }
  const canonical: Canonical[] = [];
  for (const group of groups.values()) {
    // Historical copies contribute dates, but never replace their original ID.
    const candidates = group.filter(row => !row.duplicateOf);
    if (!candidates.length) continue;
    const key = listingKey(candidates[0]);
    candidates.sort((a, b) => Number(b.catalogKey === key) - Number(a.catalogKey === key) ||
      (a.createdAt?.getTime() || 0) - (b.createdAt?.getTime() || 0) ||
      String(a._id).localeCompare(String(b._id)));
    const [primary, ...copies] = candidates;
    for (const row of copies) duplicates.push({ row, primary });
    const extra: Enrichment = {};
    const end = earliest(...group.map(listingExpiry));
    const deadline = earliest(...group.map(row => row.deadline));
    if (end && (!primary.expiresAt || end < primary.expiresAt)) extra.expiresAt = end;
    if (deadline && (!primary.deadline || deadline < primary.deadline)) extra.deadline = deadline;
    const closed = isClosed({ ...primary, ...extra }, now);
    if (!closed && copies.length) {
      const skills = [...new Set([primary, ...copies].flatMap(job => job.skills ?? []))];
      if (skills.length > (primary.skills?.length ?? 0)) extra.skills = skills;
      for (const field of ['salary', 'salaryMin', 'salaryMax'] as const) {
        const value = copies.find(job => job[field] != null)?.[field];
        if (primary[field] == null && value != null) Object.assign(extra, { [field]: value });
      }
    }
    canonical.push({ row: primary, key, extra, closed });
  }
  return {
    canonical, duplicates,
    keep: canonical.filter(item => !item.closed),
    expired: canonical.filter(item => item.closed && !item.row.archivedAt).map(item => item.row),
  };
}
