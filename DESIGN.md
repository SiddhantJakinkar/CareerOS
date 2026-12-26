# CareerOS interface

## Foundations

Use the Tailwind theme in frontend/src/index.css. New visitors start in light mode. The top bar saves the student’s theme choice on this device. The landing page and account forms always use a light palette. Use background for the canvas, background-secondary for navigation, surface for panels and surface-hover for selected rows. Use action with white labels for filled controls. Use primary for links and active navigation. Success, warning and error colors always accompany text.

Use the bundled DM Sans variable font with a system sans-serif fallback. Reserve Instrument Serif italic for the word “takeoff” in the public headline. Page titles are 24–36 px, panel titles 18 px, body text 14–16 px and supporting labels 12–14 px. Group related controls with 8–12 px gaps and separate panels by 16–24 px.

## Public site

Keep the paper plane visible to the right of the desktop headline and below the mobile actions. The original WebP artwork lives in frontend/public. Use ToolArt for the six illustrations on tools.webp, ordered by row from resume to tracker. Each preview runs on sample data and resets on close. Keep sample scores labeled and separate from student data.

## Navigation and layout

The 72 px header stays visible. At 1024 px and above, reserve 256 px for the sidebar or 80 px for its collapsed state. At smaller widths, show a menu button and open the same links in a modal drawer. Close it on navigation or Escape and restore keyboard focus. Keep primary actions reachable without horizontal scrolling. Organize job search, saved jobs and the tracker under Jobs. Group profile tools and preparation tools separately. The full sidebar opens the active group and the compact sidebar shows the individual icons.

Use the shared Card, Button, Input, Badge, ErrorState and PageSkeleton components. Every icon-only action needs an accessible name and keyboard focus indicator. Render empty states separately from loading and errors. Respect reduced motion. For external applications, only record submission after the student confirms it.

## Resume and preparation

Desktop editing pairs a section editor with a live preview. Smaller screens use Edit resume and Preview tabs. Offer three layouts and four accent colors, preserve real text when printing, and hide the application shell in print. Each save creates a new version. Restoring an earlier version loads an editable copy.

Show daily tasks as checkboxes with separate links to the relevant tools. Label time estimates and device-local progress. Use actual completion values for progress bars and display recommendations as a numbered list.

## Progress and reports

Plot each score type separately in chronological order on a 0–100 scale. Keep the latest attempt first in the searchable library. Show one session per attempt even when it also has a saved report. Explain when there is only one result and offer an action when there are none.

## Interview practice

Keep the selected job visible across text, voice and video setup. Show a role-specific warm-up and label suggestions. Keep general practice available without bookmarks. Show a score only for a completed round in the interview list. Give each submitted answer its own review. Use explicit controls for recording, submission and leaving a live interview.

Explain when the app sends audio for transcription and ask the student before switching providers. Keep the video preview local. Pause the timer on failure, keep the unsaved clip in memory and offer an editable answer. If a response is lost, check the saved question index before asking the student to retry. For text and voice practice, confirm the saved text matches before clearing the editor. A retry of a screening start in the same tab should return the original first question.

## Career tools and Placement Cell

Use PageHeading for a page title, short description and actions that can wrap. The first keyboard shortcut in the workspace is Skip to content. Keep focused controls clear of the fixed header. Buttons with visible labels should retain that text in their accessible names. Announce a changing score once and hide decorative animation from assistive technology.

Career Copilot keeps the message editor in view and scrolls the conversation independently. At 1200 px and above, show conversation search and history beside it. At smaller widths, use a drawer. A starter fills the editor so the student can revise the question. Confirm deletion and keep failed messages editable. Use plain text for AI replies with limited formatting for emphasis, code, headings and lists.

Use separate input and review views for LinkedIn Analyzer. Show the lowest scoring section first, display numeric scores alongside progress bars and explain how long checklist marks last. Group notifications by day. Display the unread count from the account, and apply the unread filter before limiting the list to 50 entries.

Placement Cell summarizes the whole selected college. Label student review lists with the 10-student limit, show counts on the readiness chart and pair each application stage with a count and percentage. Preserve the selected college and list in the URL when opening a student record. On small screens, use two columns of metrics followed by stacked charts, student review and results.

## Verification

Run the browser suite from the frontend package with npm run test:browser. Check the landing page, navigation menu, interactive demos and account forms at 320, 390, 768 and 1440 px. At 390 and 1440 px, check sign-in, the dashboard, theme persistence, the navigation drawer, uploads, job filters, bookmarks and pagination. Exercise the tracker at both sizes. A saved job counts separately until the user records an application. Preserve submitted stages, notes and history when removing a bookmark. Check version conflicts, PDF output, score comparisons, daily checklist persistence and roadmap progress. Check date filters, report search and expandable feedback in both themes. Test the job-to-interview flow at 320, 390 and 1440 px with simulated media devices. Check permission denial, recorder failure, interrupted captions, opt-in transcription, typed recovery, a lost response following a successful save, a graded zero, reopening a report and releasing media tracks. Browser tests use mock data and write screenshots to frontend/node_modules/.tmp.

The browser suite includes automated axe checks for WCAG 2.0 and 2.1 A/AA and 2.2 AA rules on public, student and staff screens. Cover keyboard navigation, narrow layouts, reduced motion and both app themes. Include realistic data, long lists, empty states and retry flows. A clean automated run covers only the routes, states and rules exercised. Also review keyboard order, touch targets, zoom and screen reader announcements on real devices before a release.
