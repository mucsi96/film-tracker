# Design

## Context

`client/src/films/FilmsPage.tsx` sizes the poster and its placeholder with one shared class string,
`posterBox = "aspect-40/21 w-24 rounded-md"`: 96 px wide at the RTL+ key art's 1200 × 630 ratio,
about 96 × 50 px. The owner can't tell what's on a poster that small. Posters are stored and served
at their original 1200 px width, so only the displayed size is the problem.

## Goals / Non-Goals

**Goals:**

- Show posters and the placeholder twice as large: 192 px wide, same aspect ratio.

**Non-Goals:**

- Click-to-zoom, a film detail page or a lightbox.
- Responsive sizes per breakpoint. The table already scrolls horizontally on narrow screens.
- Thumbnails or resized images on the server. The 1200 px JPEG is well above 192 px (and 384 px on
  2× displays), and it's cached as immutable.

## Decisions

- **Change `w-24` to `w-48` in `posterBox`.** The image and the placeholder share that constant, so
  they keep matching sizes. `aspect-40/21` and `object-cover` stay. This is the smallest change that
  does what was asked. A fixed pixel width was chosen over a percentage of the table so the size
  doesn't depend on the other columns' content.
- **Test the rendered size in a UI test.** Extend the existing poster test in
  `test/tests/films.ui.test.ts` to check the bounding box of the "Poster" image and the "No poster"
  placeholder's box: 192 px wide, about 101 px high (within 1 px for rounding). The placeholder's
  accessible image is the icon, so the test measures its parent box, the element that has the size.
  The mock poster is 40 × 60, so a correct result shows that the CSS box sets the size, not the image.

## Risks / Trade-offs

- [Rows get taller, about 101 px instead of 50 px, so fewer films fit on screen] → Accepted. Being
  able to recognize a poster is the point of this change.
- [The table gets about 96 px wider] → It already scrolls horizontally when it doesn't fit, and the
  description column keeps its `min-w-64`.
- [The `film-catalog` main spec is created by the `add-film-capture-dashboard` archive PR (#65),
  which is still open] → The delta only adds a requirement, so it applies cleanly either way. Archive
  this change after #65 is merged.
