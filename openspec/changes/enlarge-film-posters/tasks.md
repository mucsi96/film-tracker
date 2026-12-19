# Tasks

## 1. Larger posters in the film list

- [ ] 1.1 Show posters and the "No poster" placeholder 192 px wide: test-first, extend "shows each film's poster, or a placeholder for a film without one" in `test/tests/films.ui.test.ts` to check that the "Poster" image's bounding box and the placeholder's box are 192 px wide and about 101 px high (within 1 px), see it fail, then change `posterBox` in `client/src/films/FilmsPage.tsx` from `w-24` to `w-48`; verify `npm test` in `test/` passes against the pod

## Workflow follow-up

- Archive this change after the `add-film-capture-dashboard` archive PR (#65) is merged, so the `film-catalog` main spec exists.
