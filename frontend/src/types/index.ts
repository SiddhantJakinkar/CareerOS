export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  onboardingCompleted: boolean;
  isEmailVerified?: boolean;
  totpEnabled?: boolean;
}

export interface AuthResponse {
  user: User;
  accessToken?: string;
  csrfToken?: string;
  refreshToken?: string;
  requiresTwoFactor?: boolean;
  twoFactorToken?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export type AcademicStreamId =
  | 'engineering'
  | 'commerce'
  | 'management'
  | 'arts'
  | 'science'
  | 'law'
  | 'healthcare'
  | 'other';

export interface Profile {
  _id: string;
  userId: string;
  academicStream?: AcademicStreamId;
  phone?: string;
  location?: string;
  education: {
    collegeName: string;
    degree: string;
    branch: string;
    currentYear?: number;
    graduationYear: number;
    cgpa?: number;
  };
  careerPreferences: {
    targetRole: string;
    preferredLocations: string[];
    jobType: string;
    workMode: string;
    expectedSalary?: { min: number; max: number; currency: string };
  };
  skills: {
    languages: string[];
    frameworks: string[];
    databases: string[];
    tools: string[];
    certifications: string[];
  };
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  resumeUrl?: string;
  placementReadinessScore: number;
  atsScore: number;
  codingScore: number;
  interviewScore: number;
  jobMatchScore: number;
}

export interface JobMatch {
  weights: Record<'skillsMatch' | 'preferencesMatch' | 'educationMatch' | 'codingScore' | 'interviewScore' | 'locationMatch', number>;
  totalScore: number;
  skillsMatch: number;
  preferencesMatch: number;
  educationMatch: number;
  locationMatch: number;
  codingScore: number;
  interviewScore: number;
  reason: string;
  matchedSkills: string[];
  missingSkills: string[];
}

export interface JobDetails {
  job: Job;
  matchAnalysis: { algorithmic: JobMatch } | null;
  practiceDomain?: { id: string; label: string };
}

export interface JobAdvice {
  reason: string;
  strengthAreas: string[];
  recommendations: string[];
  missingSkills: string[];
  matchPercentage: number;
}

export interface Job {
  _id: string;
  title: string;
  company: string;
  companyWebsite?: string;
  companyIndustry?: string;
  companySize?: string;
  location: string;
  salary?: string;
  salaryMin?: number;
  salaryMax?: number;
  experience: string;
  jobType: string;
  workMode: string;
  description: string;
  requirements: string[];
  responsibilities: string[];
  benefits: string[];
  skills: string[];
  applyUrl?: string;
  source?: string;
  publisher?: string;
  archivedAt?: string;
  duplicateOf?: string;
  expiresAt?: string;
  deadline?: string;
  createdAt?: string;
  postedAt: string;
  matchScore?: {
    totalScore: number;
    missingSkills: string[];
    reason: string;
    skillsMatch: number;
  };
}

export interface ResumeAnalysis {
  atsScore: number;
  missingKeywords: string[];
  weakSections: string[];
  suggestions: string[];
  extractedSkills: string[];
  extractedEducation: string[];
  extractedProjects: string[];
  extractedExperience: string[];
  summary: string;
}

export interface Resume {
  _id: string;
  fileName: string;
  fileUrl: string;
  rawText: string;
  analysis: ResumeAnalysis;
  analyzedAt?: string;
  previousAnalysis?: { fileName: string; atsScore: number; missingKeywords: string[] };
  isActive: boolean;
  generatedForJobId?: string;
  createdAt: string;
}

export interface Application {
  _id: string;
  jobId: Job;
  status: string;
  notes: string;
  timeline: Array<{ status: string; note?: string; date: string }>;
  appliedAt?: string;
  updatedAt: string;
}

export interface PracticeAnswer {
  questionIndex: number;
  question: string;
  answer: string;
  transcript?: string;
  evaluation: {
    score: number;
    feedback: string;
    improvements: string[];
    strengths: string[];
  };
}

export interface InterviewReview {
  interview: Interview;
  answers: PracticeAnswer[];
}

export interface Interview {
  liveMeta?: { jobId?: string; companyName?: string; jobTitle?: string; maxQuestions?: number };
  completedAt?: string;
  _id: string;
  type: string;
  domain: string;
  status: string;
  questions: string[];
  currentQuestionIndex: number;
  overallScore: number;
  metrics: Record<string, number>;
  feedback: string;
  suggestions: string[];
  strengths?: string[];
  focusAreas?: string[];
  createdAt: string;
}

export interface CodingTest {
  _id: string;
  category: string;
  title: string;
  description: string;
  duration: number;
  totalPoints: number;
  isPersonalized?: boolean;
  questionCount?: number;
  questions?: Array<{
    id: string;
    type: string;
    question: string;
    options?: string[];
    topic: string;
    difficulty: string;
    points: number;
  }>;
}

export interface AssessmentHubMeta {
  academicStream: string;
  streamLabel: string;
  targetRole: string;
  assessmentScore: number;
  focusAreas: string[];
  allowedCategories: string[];
  categories: Array<{ id: string; label: string; count: number }>;
  recommendedTestId: string | null;
  recentWeakAreas: string[];
  skills: string[];
  branch: string | null;
  degree: string | null;
}

export interface AssessmentHub {
  tests: CodingTest[];
  meta: AssessmentHubMeta;
}

export interface Roadmap {
  _id: string;
  targetRole: string;
  progress: number;
  skillGaps: string[];
  weeks: Array<{
    week: number;
    title: string;
    topics: string[];
    resources: string[];
    projects: string[];
    completed: boolean;
  }>;
}

export interface DashboardData {
  placementReadiness: number;
  scores: { ats: number; coding: number; interview: number; jobMatch: number };
  resume: { atsScore: number; status: 'not_uploaded' | 'pending' | 'analyzed'; topSkills: string[] };
  recommendedJobs: Array<Pick<Job, '_id' | 'title' | 'company' | 'location'> & { matchScore: Pick<JobMatch, 'totalScore'> }>;
  skillGaps: string[];
  codingProgress: Array<{ _id: string }>;
  interviewProgress: Array<Pick<Interview, '_id' | 'status'>>;
  applicationStats: {
    total: number;
    applied: number;
    interviews: number;
    selected: number;
    rejected: number;
  };
  recentActivities: Array<{ action: string; entity: string; createdAt: string }>;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface ChatConversation {
  _id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}
