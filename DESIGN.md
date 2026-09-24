# CareerOS Design System

> Version 2 · Branch `redesign/ui-v2`

## Philosophy

**One cohesive career operating system.** Calm, confident, trustworthy — never cluttered.
Students should always know "what should I do next?"

Inspired by Linear/Vercel clarity with a warmer, encouraging tone for Indian students.
Avoid: AI-purple gradients, emoji-as-icons, heavy glassmorphism, decorative animation.

---

## Fonts

| Role | Family | Usage |
|---|---|---|
| UI / body | Inter | All body text, labels, UI strings |
| Display | Plus Jakarta Sans | Hero headings, large titles |

Loaded via Google Fonts link. Fallback: `system-ui, sans-serif`.

**Type scale (px/rem):** 12 / 14 / 16 / 20 / 24 / 32 / 48  
**Heading tracking:** `-0.025em` to `-0.04em` (tight, display face).

---

## Color System

All colors live as CSS custom properties under `--cos-` namespace, mapped into
Tailwind v4 `@theme {}`. Light mode is **default**; dark mode via `.dark` class or
`@media (prefers-color-scheme: dark)`.

### Light Mode

| Token | Value | Role |
|---|---|---|
| `--cos-bg` | `#FAFAF9` | Page background |
| `--cos-surface` | `#FFFFFF` | Card / panel surface |
| `--cos-surface-2` | `#F5F4F2` | Recessed panel, input bg |
| `--cos-border` | `#E7E5E4` | Default border |
| `--cos-border-2` | `#D6D3D1` | Stronger separator |
| `--cos-text` | `#1C1917` | Primary text |
| `--cos-text-2` | `#57534E` | Secondary text |
| `--cos-muted` | `#78716C` | Placeholder, caption |

### Dark Mode

| Token | Value | Role |
|---|---|---|
| `--cos-bg` | `#0B0B0C` | Page background |
| `--cos-surface` | `#141416` | Card / panel surface |
| `--cos-surface-2` | `#1C1C20` | Recessed panel, input bg |
| `--cos-border` | `#26262A` | Default border |
| `--cos-border-2` | `#363639` | Stronger separator |
| `--cos-text` | `#F4F4F5` | Primary text |
| `--cos-text-2` | `#A1A1AA` | Secondary text |
| `--cos-muted` | `#71717A` | Placeholder, caption |

### Primary Accent — Indigo

| Token | Light | Dark |
|---|---|---|
| `--cos-primary` | `#4F6EF7` | `#6B84FA` |
| `--cos-primary-fg` | `#FFFFFF` | `#FFFFFF` |
| `--cos-primary-subtle` | `#EEF1FE` | `#1A1D3B` |

### Semantic Colors

| Token | Light | Dark |
|---|---|---|
| `--cos-success` | `#16A34A` | `#22C55E` |
| `--cos-success-bg` | `#F0FDF4` | `#0F2E1A` |
| `--cos-warning` | `#D97706` | `#F59E0B` |
| `--cos-warning-bg` | `#FFFBEB` | `#2C1E06` |
| `--cos-danger` | `#DC2626` | `#EF4444` |
| `--cos-danger-bg` | `#FEF2F2` | `#2C0B0B` |
| `--cos-info` | `#0891B2` | `#22D3EE` |
| `--cos-info-bg` | `#F0F9FF` | `#0B1F28` |

### Score Color Thresholds

Used by `ScoreRing` and `ScoreBar`:

| Range | Token |
|---|---|
| 0–39 | danger |
| 40–69 | warning |
| 70–84 | info |
| 85–100 | success |

---

## Spacing

Base unit: **4px**. All spacing multiples of 4.  
Content max-width: **1200px** (`max-w-[1200px]`).

---

## Radius

| Token | Value | Usage |
|---|---|---|
| `--cos-radius` | `10px` | Cards, panels |
| `--cos-radius-ctrl` | `8px` | Buttons, inputs |
| `--cos-radius-sm` | `6px` | Tags, chips |
| `--cos-radius-xl` | `16px` | Modals, sheets |

---

## Shadows

Two levels only:

```
shadow-1: 0 1px 3px rgba(0,0,0,.08), 0 1px 2px rgba(0,0,0,.05)
shadow-2: 0 4px 16px rgba(0,0,0,.12), 0 2px 6px rgba(0,0,0,.07)
```

Dark mode: base opacity ×2.5.

---

## Motion

| Token | Value |
|---|---|
| Short | 150ms |
| Base | 200ms |
| Long | 300ms |
| Easing | `cubic-bezier(0.16, 1, 0.3, 1)` |

- Page transition: fade + y:12→0, 200ms
- List stagger: 40ms per-item delay, capped at 5 items
- Score ring: 1.2s spring animation
- **Always** guard with `@media (prefers-reduced-motion: reduce)` — use instant transitions

---

## Shared Components

### ScoreRing
SVG donut ring. Color from threshold table. Center: animated counter + label.
Sizes: `sm` (80px) / `md` (120px) / `lg` (160px).

### ScoreBar
Horizontal progress bar. Same threshold color mapping.

### InsightCard
`severity dot | icon | finding text | "Fix this →" CTA`  
Severity: `critical` (danger) / `warning` / `suggestion` (info).

### Stepper
Horizontal (≥768px) / vertical (mobile). States: done / current / upcoming.

### EmptyState / ErrorState
Centered, icon in colored circle, heading, description, one primary CTA.

### PageSkeleton
3-row skeleton: title bar + 4-col grid + large block. Uses `animate-pulse`.

---

## App Shell

### Sidebar (desktop ≥768px)
Width: 240px expanded · 60px collapsed. Animated with Framer Motion.

**Nav groups:**

| Group | Items |
|---|---|
| Prepare | Resume Analyzer, AI Interview, Coding/Assessment, Skill Gap, Roadmap |
| Apply | Job Search, Applications, LinkedIn Analyzer |
| Grow | Career Copilot, Reports, Notifications |
| Admin | Placement Cell (counselor/admin only) |

### Mobile (< 768px)
Bottom tab bar: Dashboard · Jobs · Prepare · Profile  
"More" opens a bottom drawer with remaining nav items.

### Top Bar
Height: 60px. Left: breadcrumb/page title. Right: Cmd+K · Bell (badge) · Avatar.

### Command Palette (Cmd+K / Ctrl+K)
Keyboard-navigable modal. Nav search + recent jobs. ESC to close.
