import type { Profile, User } from '@/types';

export const templates = ['modern', 'classic', 'compact'] as const;
export const accents = { blue: '#1849ab', teal: '#006756', plum: '#713060', ink: '#202936' };

export type EntrySection = 'experience' | 'education' | 'projects';
export interface ResumeEntry {
  title: string;
  organization: string;
  dates: string;
  highlights: string;
}

export interface ResumeContent extends Record<EntrySection, ResumeEntry[]> {
  template: typeof templates[number];
  accent: keyof typeof accents;
  name: string;
  role: string;
  phone: string;
  city: string;
  email: string;
  links: string;
  summary: string;
  skills: string;
  certifications: string;
}

export interface ResumeWorkspace {
  revision: number;
  versions: { number: number; createdAt: string; content: ResumeContent }[];
}

export function seedResume(user: User, profile?: Profile | null): ResumeContent {
  const school = profile?.education;
  const skills = profile?.skills;
  const title = [school?.degree, school?.branch].filter(Boolean).join(' · ');
  const combined = [skills?.languages, skills?.frameworks, skills?.databases, skills?.tools]
    .flatMap(items => items ?? []).map(value => value.trim()).filter(Boolean);
  return {
    template: 'modern', accent: 'blue',
    name: user.name.slice(0, 180),
    role: profile?.careerPreferences?.targetRole?.slice(0, 180) ?? '',
    phone: profile?.phone?.slice(0, 50) ?? '',
    city: profile?.location?.slice(0, 180) ?? '',
    email: user.email.slice(0, 254),
    links: [profile?.linkedinUrl, profile?.githubUrl, profile?.portfolioUrl].filter(Boolean).join('\n').slice(0, 1200),
    skills: Array.from(new Set(combined)).join(', ').slice(0, 2000),
    certifications: (skills?.certifications ?? []).join('\n').slice(0, 1500),
    summary: '',
    education: school && (title || school.collegeName) ? [{
      title: title.slice(0, 180),
      organization: school.collegeName?.slice(0, 180) ?? '',
      dates: school.graduationYear ? String(school.graduationYear) : '',
      highlights: school.cgpa ? 'CGPA ' + school.cgpa : '',
    }] : [],
    experience: [],
    projects: [],
  };
}

export const hasEntry = (entry: ResumeEntry) => Object.values(entry).some(value => value.trim());
export const lines = (value: string) => value.split('\n').map(item => item.trim()).filter(Boolean);
