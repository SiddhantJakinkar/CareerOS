/** India-focused rotation across all academic streams. */
export const JOB_CATEGORIES = [
  { category: 'internship', queries: ['internship', 'summer internship', 'winter internship'] },
  { category: 'engineering', queries: ['software engineer', 'full stack developer', 'backend developer', 'frontend developer', 'devops engineer', 'data engineer'] },
  { category: 'data', queries: ['data analyst', 'data scientist', 'business analyst', 'machine learning engineer'] },
  { category: 'finance', queries: ['accounts executive', 'finance analyst', 'chartered accountant', 'banking jobs'] },
  { category: 'marketing', queries: ['digital marketing', 'marketing executive', 'content marketing', 'SEO specialist'] },
  { category: 'sales', queries: ['sales executive', 'business development', 'inside sales', 'field sales'] },
  { category: 'hr', queries: ['HR executive', 'recruiter', 'talent acquisition'] },
  { category: 'legal', queries: ['legal associate', 'corporate lawyer', 'legal intern'] },
  { category: 'healthcare', queries: ['nursing jobs', 'pharmacist', 'medical officer', 'healthcare assistant'] },
  { category: 'design', queries: ['UI UX designer', 'graphic designer', 'product designer'] },
  { category: 'operations', queries: ['operations executive', 'supply chain', 'logistics coordinator'] },
  { category: 'fresher', queries: ['fresher graduate', 'graduate trainee', 'campus placement', 'entry level jobs'] },
  { category: 'management', queries: ['management trainee', 'MBA fresher', 'project manager'] },
  { category: 'civil', queries: ['civil engineer', 'site engineer', 'structural engineer'] },
  { category: 'mechanical', queries: ['mechanical engineer', 'production engineer', 'maintenance engineer'] },
  { category: 'electrical', queries: ['electrical engineer', 'electronics engineer'] },
  { category: 'content', queries: ['content writer', 'copywriter', 'technical writer'] },
  { category: 'customer', queries: ['customer support', 'call center', 'customer success'] },
] as const;

export const PRIMARY_SYNC_CITIES = [
  'Bangalore',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
  'Kolkata',
  'Gurgaon',
  'Noida',
  'Ahmedabad',
] as const;
