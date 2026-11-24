# DF Learn — Accessibility Audit (Sprint 9, WCAG 2.2 AA)

Date: 23 November 2026. Scope: every frontend page and shared
component in `frontend/src`. Method: code inspection of the components
plus a computed contrast check of the design-system tokens (scripted
WCAG ratio calculation, run 23 Nov 2026). No automated axe run was
available on this VM; the checklist below is the evidence instead.

## Contrast — 3 failures found and fixed

The palette is indigo / lavender / teal on a light background with a
dark theme. Ratios are WCAG contrast of the token colour against the
surface it sits on (text on background, 4.5:1 required for AA normal
text).

| Token | Before | After | Result |
| --- | --- | --- | --- |
| Light `--primary` (indigo) | 243 75% 59% — 3.89:1 | 243 75% **52%** — **4.62:1** | Pass |
| Light `--destructive` | 0 84% 60% — 3.78:1 | 0 84% **47%** — **5.03:1** | Pass |
| Dark `--accent` | 187 85% 45% — 3.34:1 | 187 85% **58%** — **4.56:1** | Pass |

The fix darkened/lightened only the lightness channel of the token,
so the hue and the visual identity are unchanged. All other token
pairs were already ≥ 4.5:1. Location: `frontend/src/index.css`
(design tokens).

## Checklist

### Keyboard navigation — Pass

- Every interactive element is a real `<button>`, `<a>`, `<input>` or
  `<select>` — no `div onClick` handlers anywhere in `frontend/src`.
- **Skip link:** `layouts/AppLayout.tsx` renders "Skip to content"
  as the first focusable element.
- **Visible focus:** a global `:focus-visible` ring is defined in the
  stylesheet; no component removes the outline without a replacement.
- **Drag-and-drop reorder** (curriculum builder) works from the
  keyboard: `CurriculumBuilderPage.tsx` wires `KeyboardSensor` with
  `sortableKeyboardCoordinates` from @dnd-kit, and each handle has an
  `aria-label` ("Drag to reorder …").
- **Dialogs:** `ConfirmDialog` (`components/ui/confirm-dialog.tsx`)
  has `role="alertdialog"`, moves focus to Cancel on open, and Escape
  cancels. The notification bell panel closes on Escape (added
  23 Nov 2026, system-testing fix) and also has a focusable "Close
  notifications" control in the tab order.

### ARIA / semantics — Pass

- ConfirmDialog: `role="alertdialog"` + labelled title/description.
- Notification bell: `aria-label` ("Notifications" / "Notifications,
  N unread"), `aria-expanded` on the toggle, unread items carry an
  `aria-label="Unread"` marker.
- Quiz timer: `role="timer"` (`QuizAttemptPage.tsx`).
- Charts (admin + instructor analytics): each chart section is a
  labelled `<section>` with a text heading and the underlying numbers
  are also rendered as text (totals, per-course rows) — the charts
  never carry information that is not also in text.
- Form errors: `FormField` and the hand-built fields set
  `aria-invalid` and render the error with `role="alert"`, so screen
  readers announce validation failures.

### Reduced motion — Pass (verified)

- `MotionConfig reducedMotion="user"` wraps the app (respects the OS
  `prefers-reduced-motion` setting) and the stylesheet has a
  `prefers-reduced-motion` media query that disables the remaining
  CSS transitions/animations.

### Form labels — Pass

- Every form input has an associated `<label>` (`htmlFor`/`id` or the
  `FormField` label prop): sign-in, sign-up, course form, curriculum
  lesson form, quiz builder, profile, admin forms. Error text is
  announced via `role="alert"` (see above).

### Colour alone / raw HTML — Pass

- Status is never conveyed by colour alone: badges carry text
  (Draft / Submitted / Approved / Published / Passed / Not passed).
- No `dangerouslySetInnerHTML` anywhere in `frontend/src` (grep,
  23 Nov 2026); lesson text is rendered as paragraphs.

## What is left

- Run an automated axe/Playwright accessibility scan in CI when the
  project has a CI runner (none exists on this VM yet) — the checklist
  above is manual and should be re-verified with a scanner before
  release.
