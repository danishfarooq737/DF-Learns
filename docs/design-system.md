# DF Learn — Design System

Source: UI/UX Pro Max skill (`--design-system` for "education LMS SaaS
dashboard"), adapted to the brief §8 palette (deep indigo primary, soft
lavender secondary, cyan/teal accent) and the brief's typography
(Inter body, Manrope headings). The skill suggested Fira Code/Fira Sans;
Inter + Manrope was chosen instead because it matches the brief and reads
better for an education product.

## Tokens

Tokens live in `frontend/src/index.css` (shadcn CSS variables, light +
dark) and `frontend/tailwind.config.ts` (brand palette, fonts, radius,
animations). Change a token once; every component follows.

### Colors

| Role | Light | Dark | Notes |
| ---- | ----- | ---- | ----- |
| Primary | Indigo 600 `#4F46E5` (`--primary` 243 75% 59%) | Indigo 400 `#818CF8` | Buttons, active nav, links |
| Secondary | Lavender `#F5F3FF` (`--secondary`) | Indigo 900-ish slate | Subtle surfaces, icon chips |
| Accent | Teal/cyan `#0891B2` (`--accent`) | Brighter teal | Success states, highlights |
| Background | White `#FFFFFF` | Deep slate `#0F172A` | Page background |
| Surface | White `--card` | Slate `#1A2233`-ish `--card` | Cards, sidebar |
| Text | Slate 900 `#0F172A` | Slate 50 `#F8FAFC` | Body text, 4.5:1+ contrast |
| Muted text | Slate 600 `#475569` minimum | Slate 400 | Secondary text — never lighter in light mode |
| Border | Slate 200 `#E2E8F0` | Slate 800-ish | Visible in both modes |
| Destructive | Red 500 `#EF4444` | Dark red | Errors, destructive actions |

### Typography

- Headings: **Manrope** 700/800 (`font-display`), tight tracking.
- Body: **Inter** 400/500/600 (`font-sans`), line-height 1.5–1.75.
- Body text minimum 16px on mobile; line length 65–75 characters.
- Loaded from Google Fonts with system fallbacks (`ui-sans-serif`).

### Spacing, radius, shadows

- Radius: `--radius: 0.75rem` (cards `rounded-xl`, buttons `rounded-lg`).
- Spacing: Tailwind scale; page container `max-w-7xl`, content padding
  `px-4 sm:px-6 lg:px-8`.
- Shadows: `shadow-sm` on cards/buttons only — no heavy decorative
  shadows, no excessive glassmorphism.

### Motion

- Micro-interactions 150–300ms, transform/opacity only.
- Page transitions: 200ms fade + 8px rise. Drawer: 250ms slide.
- `MotionConfig reducedMotion="user"` + CSS `prefers-reduced-motion`
  rule disable animation for users who ask for it.

## Components (shadcn/ui, Sprint 1)

`Button` (default/secondary/outline/ghost/destructive/link; sm/default/
lg/icon), `Card` (+ Header/Title/Description/Content/Footer), `Input`,
`Badge` (default/secondary/destructive/outline/success), `Skeleton`,
`Separator`, `EmptyState` (honest empty state — never fake data).

New components follow the same pattern: `cva` variants, `cn()` merging,
`forwardRef` where DOM access is needed, visible focus rings, `aria-label`
on icon-only buttons, minimum 44×44px touch targets.

## Layout

- Desktop: fixed 256px sidebar + sticky header (64px) + `max-w-7xl`
  content. Mobile: slide-over drawer, same navigation.
- Skip-to-content link for keyboard users; semantic landmarks
  (`nav`, `main`, `header`, `aside`).
- No horizontal overflow at 320px; responsive at 375 / 768 / 1024 / 1440.

## Rules (from the skill, enforced on every screen)

- No emoji icons — Lucide SVG only, consistent 24×24 viewBox.
- `cursor-pointer` on clickable elements; clear hover feedback.
- Visible focus states; color is never the only status indicator.
- Light-mode contrast ≥ 4.5:1 for body text; borders visible in both
  modes; glass/transparent elements opaque enough in light mode.
- Forms: real `<label>`s, inline errors, no `alert()`/`confirm()`/
  `prompt()` — accessible confirmation dialogs for destructive actions.
