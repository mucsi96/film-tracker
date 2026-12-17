---
name: Film Tracker
source: "@mucsi96/react-ui (packages/ui/src/styles/theme.css) and @mucsi96/angular-material-theme. Both share the --bt-* palette."
mode: dark-only
colors:
  canvas: "hsl(221, 39%, 11%)" # --bt-surface-0
  surface-1: "hsl(215, 28%, 17%)" # --bt-surface-1: cards, popovers, menus
  surface-2: "hsl(217, 19%, 27%)" # --bt-surface-2: hover wash, selected rows
  surface-3: "hsl(216, 17%, 27%)" # --bt-surface-3
  surface-4: "hsl(218, 18%, 27%)" # --bt-surface-4
  outline: "hsl(215, 14%, 34%)" # --bt-outline: hairlines, input borders
  ink-strong: "#ffffff" # --bt-text-strong: headings
  ink: "hsl(220, 13%, 91%)" # --bt-text-default: body text
  ink-muted: "hsl(218, 11%, 65%)" # --bt-text-muted
  ink-muted-on-raised: "#aab2bf" # --bt-text-muted-on-raised
  on-brand: "#ffffff" # --bt-text-on-brand
  inverse-surface: "#e5e1e6" # --bt-surface-inverse: tooltips, snackbars
  inverse-ink: "#303034" # --bt-text-inverse
  primary: "hsl(220, 89%, 53%)" # --bt-primary
  primary-hover: "hsl(221, 79%, 48%)" # --bt-primary-hover
  link: "hsl(218, 93%, 61%)" # --bt-link: links, focused field border
  link-hint: "hsl(217, 93%, 72%)" # --bt-link-hint: focus ring
  success: "hsl(161, 92%, 25%)"
  success-hover: "hsl(163, 93%, 22%)"
  success-soft: "hsl(145, 78%, 68%)"
  success-on: "hsl(145, 100%, 14%)"
  warn: "hsl(42, 93%, 46%)"
  warn-hover: "hsl(37, 97%, 39%)"
  warn-soft: "hsl(56, 62%, 70%)"
  error: "hsl(0, 75%, 51%)"
  error-hover: "hsl(0, 74%, 45%)"
  error-soft: "hsl(0, 96%, 77%)"
  error-on: "hsl(0, 74%, 16%)"
typography:
  family: system-ui
  button: { size: 0.875rem, weight: 500, tracking: 0.006rem }
  label: { size: 0.875rem, weight: 500, line-height: 1.25rem }
rounded:
  xs: 4px
  sm: 6px
  md: 8px # --bt-radius: buttons, inputs, menus, badges
  lg: 12px # --bt-radius-lg: cards, dialogs
  xl: 16px
  pill: 9999px # avatars and icon buttons only
elevation:
  flat: "none" # default card: 1px outline border, no shadow
  raised: "0 3px 1px -2px rgb(0 0 0 / 20%), 0 2px 2px rgb(0 0 0 / 14%), 0 1px 5px rgb(0 0 0 / 12%)"
  overlay: "0 8px 32px rgb(0 0 0 / 25%)" # --bt-shadow: elevated cards, dialogs, popovers
controls:
  button-height: 40px
  button-padding-x: 24px
  text-button-padding-x: 12px
  icon-button: 40px
  input-height: 56px # outlined field with floating label
  compact-input-height: 40px
  badge-height: 32px
focus:
  style: "2px solid {colors.link-hint}, 3px offset (buttons); field border turns {colors.link}"
---

# Film Tracker design system

## Overview

Film Tracker uses the same visual language as the owner's component libraries,
[`@mucsi96/react-ui`](https://github.com/mucsi96/react-ui) and
[`@mucsi96/angular-material-theme`](https://github.com/mucsi96/angular-material-theme).
It is dark-first: deep blue-grey surfaces, a saturated blue primary, and semantic
success, warn and error tones. The UI is built with shadcn/ui, and its theme
variables are mapped onto the `--bt-*` tokens, so a shadcn screen reads as the
same product as a react-ui or Angular Material screen.

The ready-to-use Tailwind v4 theme is in [`design/shadcn-theme.css`](design/shadcn-theme.css).
After `npx shadcn@latest init`, replace the generated theme variables in the
app's `tailwindCssFile` with that file's contents (or `@import` it).

## Colors

- **Canvas** `surface-0` is the page. **Cards, popovers and menus** sit on `surface-1`.
  **Hover, selected and active** states use `surface-2`.
- **Text** is `ink` for body text, `ink-strong` for headings and `ink-muted` for
  secondary text. Never use pure white for body text.
- **Primary** blue is for the one main action in a view. Hover and pressed states darken it
  (`primary-hover`, which is about L − 0.07 in OKLCH).
- **Links** use `link`. **Focus** uses `link-hint`.
- **Semantic tones**: use the solid `success`, `warn` and `error` for filled buttons, and the
  `*-soft` fill with `*-on` text for badges and inline alerts.
- **Inverse** (`inverse-surface` / `inverse-ink`) is only for tooltips and toasts.

## Typography

Use the system font stack (`system-ui`) everywhere, with no web fonts. Buttons and labels are
14px/500. Headings use `ink-strong` and the weight carries the hierarchy, not color.

## Shapes and elevation

The radius is 8px for controls and 12px for cards and dialogs. Pills are only for avatars
and icon buttons. Cards are flat by default: a 1px `outline` border and no shadow. Use the
`overlay` shadow only for floating layers and elevated cards.

## Components

- **Button**: 40px high, 24px horizontal padding, 8px radius, 14px/500 label. The default
  variant is filled `primary`. Map the shadcn `destructive` variant to `error`, and add
  `success` and `warn` variants rather than recoloring with ad-hoc classes.
- **Input / Select**: outlined, with a 1px `outline` border on `surface-1`. On hover the border
  turns `ink-muted`, on focus `link`, and when invalid `error`.
- **Badge**: 32px high, 8px radius, `outline` border with `ink-muted` text. Tones use the soft
  fills described under Colors.
- **Table**: rows on `surface-1`, hover and selected on `surface-2`, `outline` dividers.
- **Loading**: prefer one centred loader per area over skeleton placeholders. This matches
  react-ui's `LoadingArea`.

## Do's and Don'ts

- Do reference tokens (`bg-background`, `text-muted-foreground`, `bg-success` …). Don't
  hard-code hex, hsl or Tailwind palette colors (`bg-blue-600`).
- Do keep the app dark-only. Don't add a light theme unless the libraries gain one.
- Don't put a shadow and a border on the same card.
- Don't introduce new accent hues. Use the chart colors only for data visualization.

## Known Gaps

- react-ui has no light palette, so `.dark` and `:root` are identical in the shadcn theme.
- The `--bt-surface-3` and `--bt-surface-4` tokens are almost identical to `--bt-surface-2`
  upstream and are kept for parity only.
