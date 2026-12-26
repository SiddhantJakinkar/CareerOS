import mongoose, { Schema } from 'mongoose';
import { z } from 'zod';

const entry = z.object({
  title: z.string().max(180),
  organization: z.string().max(180),
  dates: z.string().max(80),
  highlights: z.string().max(2500),
}).strict();

export const draftContent = z.object({
  template: z.enum(['modern', 'classic', 'compact']),
  accent: z.enum(['blue', 'teal', 'plum', 'ink']),
  name: z.string().max(180),
  role: z.string().max(180),
  email: z.string().max(254),
  phone: z.string().max(50),
  city: z.string().max(180),
  links: z.string().max(1200),
  summary: z.string().max(1800),
  skills: z.string().max(2000),
  certifications: z.string().max(1500),
  education: z.array(entry).max(8),
  experience: z.array(entry).max(8),
  projects: z.array(entry).max(8),
}).strict();

// One workspace per user. Each snapshot is validated by draftContent before insertion.
const draft = new Schema({
  _id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  revision: { type: Number, required: true },
  versions: [{
    _id: false,
    number: Number,
    createdAt: Date,
    content: { type: Schema.Types.Mixed, required: true },
  }],
}, { versionKey: false });

export const ResumeDraft = mongoose.model('ResumeDraft', draft);
