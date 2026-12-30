import { z } from 'zod';

export const passwordGuide = 'Use 8–72 characters with uppercase and lowercase letters, a number and a symbol. Allowed symbols are @ $ ! % * ? &.';

export const passwordSchema = z.string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Use up to 72 characters.')
  .regex(/^[A-Za-z\d@$!%*?&]+$/, 'Use only letters A–Z, numbers and the listed symbols.')
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/, 'Include uppercase and lowercase letters, a number and an allowed symbol.');
