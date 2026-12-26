# CareerOS — AI Placement Copilot

A production-grade AI-powered career operating system for students and freshers. Combines ATS resume analysis, AI job recommendations, mock interviews, voice interviews, coding assessments, skill gap analysis, learning roadmaps, LinkedIn analysis, and application tracking.

## Tech Stack

| Layer | Technologies |
|-------|-------------|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Framer Motion, Zustand, TanStack Query |
| Backend | Node.js, Express, TypeScript, JWT, bcrypt |
| Database | MongoDB Atlas, Mongoose |
| AI | Google Gemini API, OpenAI Whisper API, Web Speech API |
| Storage | Cloudinary |
| Job APIs | Remotive, Arbeitnow, JSearch |

## Project Structure

```
ai/
├── backend/                 # Express API server
│   └── src/
│       ├── ai/              # Gemini & Whisper services
│       ├── config/          # Database, Cloudinary, env
│       ├── controllers/     # Route handlers
│       ├── jobs/            # External job fetcher
│       ├── middleware/      # Auth, rate limit, upload
│       ├── models/          # Mongoose schemas
│       ├── routes/          # API routes
│       ├── scheduler/       # Cron jobs
│       ├── services/        # Business logic
│       └── utils/           # Helpers
├── frontend/                # React SPA
│   └── src/
│       ├── components/      # UI & layout
│       ├── pages/           # Feature pages
│       ├── services/        # API client
│       ├── store/           # Zustand state
│       └── types/           # TypeScript types
└── docs/                    # PRD, TRD, design specs
```

## Getting Started

### Prerequisites

- Node.js 20+
- MongoDB (local or Atlas). Single-use interview links and the live verification scripts require transactions. Use Atlas or a local replica set.
- Gemini API key
- Cloudinary account

### Backend Setup

```bash
cd backend
cp .env.example .env
# Edit .env with your credentials
npm install
npm run dev
```

### Frontend Setup

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:5000/api

## Student workflows

- **Career Copilot** lets you search recent conversations and insert starter questions. Enter sends a message and Shift + Enter adds a line. Each chat keeps its own unsent draft while the page is open. Leaving the page or reloading clears unsent drafts.
- In **Resume & profile → LinkedIn Analyzer**, enter a LinkedIn profile URL and paste 50–3,000 characters of profile text. The analysis uses the pasted text. Review your five sections in score order. Suggestions are saved to **Progress & reports** and the checklist resets when you close the review.
- Open **Notifications** with the bell. All updates shows the latest 50 notifications. Unread shows up to 50 unread items, including older ones. Mark all as read applies to the entire inbox.

- Open **Resume & profile → Resume Builder** to start with your profile, edit the sections and select a template. **Save version** stores a copy in your account. History retains the last eight saves. A newer save from another tab triggers a conflict prompt. Unsaved edits are held in memory during your signed-in session and are lost on reload.
- Use **Print / PDF** and choose **Save as PDF** in the browser. To score a new version, upload the exported file in Resume Analyzer and run the analysis. The analyzer compares the primary upload with the previous analyzed upload, excluding job-specific drafts.
- **Today’s plan** suggests three tasks using resume status, skill gaps, practice scores and open interviews. Minutes are estimates. Checkmarks are local to the student and browser and reset at local midnight.
- In **Preparation → Roadmap**, select a saved role, open a week and track completion. A request for a role that already has a plan opens the saved plan and keeps its progress.
- **Progress & reports** shows the score history for assessments, interviews and resume analyses. Choose a date range for the chart and report library. Search saved feedback, expand a result to review focus areas, and open a practice tool from the result. Current readiness always uses the latest profile scores.

## Job matching and interview practice

- **Best job match** shows your highest match among the 100 most recent India listings. Select it to see the ranked recommendations. Both the dashboard and current readiness use this score.
- Open a role to see matching skills, missing profile skills and the weights used by CareerOS. The extra AI review runs when you choose **Get AI advice**. A match score estimates alignment with your profile. It does not predict hiring decisions.
- Use **Practice interview** from a listing or your application tracker. You can also choose a bookmark in **AI Interview**. Practice questions reflect the listing and are simulations.
- Choose 3, 5 or 8 questions for a text or voice round. In voice mode you can review or correct the transcript before submitting. Submitted answers are saved with feedback. Reopen a round from **Your interviews** to continue. When a submission is interrupted, the app checks whether your answer was saved. If it cannot confirm the save, your draft stays in the editor for retry. Unsaved text is lost when you leave or reload.
- If a single-use screening link starts but the response is lost, press **Start Interview** again in the same tab without reloading. The same signed-in student can recover the first unanswered question while the link is valid. The link cannot create a second interview.
- Live video keeps the camera preview on your device. When browser captions are unavailable or stop early, select **Submit answer** to send the audio for transcription. The timer also submits the clip. Leaving releases the devices and ends the live round.
- Audio transcription uses Whisper by default and needs a working WHISPER_API_KEY. Select **Use Gemini instead of Whisper** to use the configured Gemini account for new recordings in that round. On a failed upload you can retry the clip with the same provider, choose **Transcribe clip with Gemini** for that clip, record again or type. The live timer pauses while you recover. Unsaved clips are kept in memory and are lost if you leave or reload.
- Open a completed interview from the report library to review each answer. New rounds average the five areas equally across evaluated answers. A skipped live question is excluded and a graded zero counts. Existing completed scores are preserved.

## Optional live verification

The automated browser suite uses simulated media and API responses. Run these checks manually from the repository root with dependencies installed and the backend environment configured. The camera and speech checks require Chrome. Speech synthesis also requires Windows PowerShell and System.Speech.

| Command | What it checks |
|---|---|
| `node frontend/scripts/check-camera.mjs` | Opens the real camera in an isolated local page, checks five frames and releases the stream. It requests no microphone access and saves no media. |
| `cd backend` | Run the remaining commands from the backend directory. |
| `node --import tsx scripts/check-live.mjs --database-only` | Pings MongoDB, writes and reads a synthetic interview, then verifies rollback. Look for the atlas flag to confirm an Atlas host. |
| `node --import tsx scripts/check-live.mjs` | Adds live Gemini question generation, answer evaluation and report retrieval. |
| `node --import tsx scripts/check-speech.mjs --live-turn` | Records computer-generated speech as WebM in Chrome, checks Gemini transcription, submits a final live answer and verifies the report and notification. |
| `node --import tsx scripts/check-speech.mjs --whisper` | Checks Whisper with the same synthetic recording. |

The provider calls use real quota. The database tests use synthetic IDs, abort their transactions and check for leftover records. Rollback does not refund provider usage. No student account is needed.

## API Endpoints

| Module | Endpoints |
|--------|-----------|
| Auth | POST /auth/register, /login, /google, /refresh, /logout, GET /me |
| Profile | GET/PUT /profile, POST /profile/onboarding |
| Resume | POST /resume/upload, /analyze, /generate, GET /report |
| Resume Builder | GET and PUT /resume/draft. Send the revision and content when saving. A stale revision returns HTTP 409. |
| Jobs | GET /jobs, /recommended, /trending, /latest, /:id, /:id/match |
| Applications | GET/POST /applications, PATCH /:id, cover letter routes |
| Interview | POST /interview/start with domain, type, optional jobId and count. POST /interview/answer with interviewId, questionIndex and answer. GET /interview/report/:id for progress and feedback. |
| Live interview | POST /interview/live/start with an inviteToken and a per-start UUID attemptId for invitation recovery. POST /interview/live/turn with interviewId and questionIndex. |
| Voice | POST /voice/transcribe with audio and optional provider (whisper or gemini), /voice/evaluate |
| Coding | GET /tests, /:id, POST /submit |
| Skills | GET /skills/gap, POST/GET /skills/roadmap, PATCH /skills/roadmap/:id |
| LinkedIn | POST /linkedin/analyze |
| Dashboard | GET /dashboard, /dashboard/reports, /dashboard/analytics. Use ?view=progress for the feedback history without answer submissions. |
| Chat | GET/POST /chat, DELETE /chat/:id |
| Insights | POST /insights/company-research, /salary-prediction, /auto-apply/:jobId |
| Placement | GET /placement/overview, /colleges, /students/:id (counselor/admin) |
| Video Interview | GET/POST /video-interview, DELETE /video-interview/:id |

All answer routes require a zero-based questionIndex, including /interview/answer, /interview/live/turn, /voice/evaluate and /interview/video-answer. Send the same index on retry. The API rejects missing or invalid indices with HTTP 400. If a question has already advanced, fetch /interview/report/:id to check the saved answer before continuing.

## Counselor / Admin Access

**Placement Cell** shows readiness, applications and placement outcomes for the selected college. Counselors see their assigned college. Admins can switch colleges. The support count includes every student below 50% readiness. Search covers the current review list of up to 10 students. Select a student to review scores, application stages, recent interviews and assessments.

To enable the Placement Cell Dashboard, set the role and verified institution on the user record in MongoDB. Existing counselors also need an assignedCollege value before they can view students. Only administrators should manage this field. Never copy it automatically from self-reported education.

```javascript
db.users.updateOne({ email: "counselor@college.edu" }, { $set: { role: "counselor", assignedCollege: "Example College" } })
```

Roles: `user` (default), `counselor`, `admin`

## Security & Production Upgrades

- **httpOnly refresh cookies** — refresh token not stored in `localStorage` (XSS-safe)
- **CSRF protection** — double-submit token on cookie-auth routes (`/auth/refresh`, `/auth/logout`)
- **Access token in memory** — short-lived JWT kept in session memory only
- **Redis cache** (optional `REDIS_URL`) — shared cache across instances; falls back to in-memory
- **API versioning** — `/api/v1/*` and `/api/*` (same routes)
- **Helmet CSP** — Content-Security-Policy headers
- **Audit logging** — security events in `AuditLog` collection
- **Email verification** — on register (SMTP optional; dev logs link)
- **2FA (TOTP)** — admin/counselor accounts via `/auth/2fa/setup`
- **File upload validation** — MIME + magic-byte checks for resumes
- **Sentry** (optional `SENTRY_DSN`) — error monitoring
- bcrypt password hashing, rate limiting, Zod validation, AI prompt sanitization

### Optional env vars

See `backend/.env.example` for `REDIS_URL`, `SENTRY_DSN`, and `SMTP_*` settings.

## License

Proprietary — Siddhant Jakinkar
