import { z } from 'zod';

const text = z.string().trim().min(1);
const optionalText = z.string().trim().nullish().transform(value => value || undefined);
const id = z.union([text, z.number().int().safe().nonnegative()]).transform(String);
const salary = z.number().finite().nonnegative().nullish().transform(value => value ?? undefined);
const link = text.refine(value => {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
});

export const jsearchRow = z.object({
  job_id: id, job_title: text, employer_name: text, job_description: text,
  job_city: optionalText, job_state: optionalText, job_country: optionalText,
  job_employment_type: optionalText, job_is_remote: z.boolean().nullish(),
  job_apply_link: link, job_publisher: optionalText,
  job_posted_at_datetime_utc: optionalText,
  job_offer_expiration_datetime_utc: optionalText.refine(date => !date || Number.isFinite(Date.parse(date))),
  job_min_salary: salary, job_max_salary: salary,
});

export const adzunaRow = z.object({
  id, title: text, company: z.object({ display_name: text }),
  location: z.object({ display_name: optionalText, area: z.array(text).nullish() }).nullish(),
  description: text, redirect_url: link, created: optionalText, contract_type: optionalText,
  salary_min: salary, salary_max: salary,
});

export const remotiveRow = z.object({
  id, title: text, company_name: text, candidate_required_location: optionalText,
  salary: optionalText, job_type: optionalText, description: text, publication_date: optionalText, url: link,
});

// Reject malformed rows individually. Database failures must still fail the import.
export function* validRows<T extends z.ZodTypeAny>(schema: T, rows: unknown[]): Generator<z.output<T>> {
  for (const row of rows) {
    const result = schema.safeParse(row);
    if (result.success) yield result.data;
  }
}
