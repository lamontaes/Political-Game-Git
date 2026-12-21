---
name: screens
description: >
  Changes what a player sees in src/bench: screens, menus, controls, labels,
  layout, scene pictures, busts and backdrops, and the browser checks that
  cover them. Use when adding or changing a screen or its words' layout,
  giving a scene its picture, or adding art. Not for the lines people say
  (story).
---

# What a player sees

## Which file owns what

- `src/bench/ui/` builds every control, one part each (guard `kit-only-ui`). `src/bench/play.mjs` and the `*-screen.mjs` parts only choose parts and hand them records.
- `:root` in `src/bench/play.css` names sizes, corners, fonts and colors; a rule reads the name, so one edit changes every screen (guard `ui-tokens`).
- `src/bench/ui/README.md` lists the parts and how to add a screen. A list beside its page is `rosterScreen`; its rows are `pickHead`, `pickGroup` and `pickRow`. Names open cards through `nameLink`.
- Server views in `src/bench/*.ts` prepare what a screen shows. A screen formats and never counts or ranks; if a fact is missing, add it to the view. Bill screens read `billStage` (`src/bench/bill-stage.ts`).
- Control labels live in `src/bench/data/controls.json`. Sentences come from the English engine; list missing lines in the pull request instead of typing a stand-in. Each new capitalized label can trip the line-register guard, so reuse a key where one fits.

## Mocks

The approved look is `docs/mocks/2026-11-07-approved/` (`MENU-LOOK.md`, `specs/`, and `base-proto.css` for exact control styles). Before restyling a control, copy its values from there into `:root` names. A screen with no mock follows the same look. Show the mock beside your screenshot. Before rebuilding a screen, look at three to five of its kind in strategy, simulation and narrative games, for ideas and layout only; the approved look still decides.

## Words on screens

Read every string on each screen you touched, because the guards catch only some:

- Record kinds with dots or colons, ids, ISO dates, status codes, scores and debug notes are defects. So is a label that falls back to the raw key.
- A date is in words. A bill number goes through `spokenDesignation` (`src/english/bill-names.ts`) so it does not read as a date.
- Counts are whole and rates carry one decimal.
- Figures that should agree do: parts and totals, the clock and the light, the masthead date and its stories.
- When a number changes, check it still means what its label says.
- Put a repeated word once as a label with a count, not after every name.

## Layout traps

- Nothing on a screen does nothing: a button with no effect, a pop-up that cannot be closed and a heading over an empty panel are defects. There is one way to each screen.
- A list capped to fit one drawn world scrolls in a bigger one. Fit by layout (columns that flow), and keep any scrolling inside a column, never the whole page. What the player must act on goes where it cannot be pushed off.
- `position: fixed` does not work inside `#talk` or `#game`, which are transformed.
- While a meeting, desk, ballot or returns panel is open, the rail and card are hidden.
- A list should not reopen the entry already open, and a page that redraws shows only its newest draw, or buttons go dead.
- A panel never half covers the people in the room.

## Browser checks

- They live in `tests/src/bench/*.browser.mjs`. When you rename or move a control, search them for its old words and selectors, and `desktop/scripts/smoke-test.mjs` for title controls.
- Run one against `npm run bench` with `BENCH_BROWSER=/opt/pw-browsers/chromium`. `npm run ui-look` scans a freshly drawn world for layout faults, so one green run does not clear a red one; its baseline only shrinks.
- `src/bench/data` is read once, so restart the bench after editing it.
- Globals used in a browser check must be declared on its `/* global */` line or lint fails.
- For before pictures, run main's code on the same seed; two drawn worlds show two different rooms.
- Escape opens Options; close a sheet with `[data-testid="sheet-close"]`.

## Scene pictures

- `situationPlaces` in `src/bench/data/scene-places.json` is the only list. Keys are `"<type>:<setting>"` or `"<variant purpose>:<setting>"`, and the value is names tried in order, so put the wanted name first; the scene uses the first one that is painted. `@home`, `@org`, `@door`, `@office` and `@seatroom` are filled from records.
- Add the wanted picture to `wantedPictures`, or a `wantedScenes` line for a scene with no row. A misspelled key is silently skipped by the game (guard `scene-pictures`).
- A wanted picture shows only what the records make true of that household.
- `npm run scene-pictures` regenerates `docs/art/SCENE-PICTURES.md` and `docs/art/WANTED.md`. The lookup is `src/bench/scene-picture-steps.ts`; do not add a second.
- Look at the picture in play: the report says what resolved, not whether it looks right.

## Art and people

- A painted room draws no full-body figures. The people there are busts (`peopleHere` in `src/bench/scene.ts`, `src/bench/ui/bust-strip.mjs`). In a talk the speaker is on the card and the others stand on one dark glass plate at the top right (owner, Nov 24 and Dec 1), never along the bottom. Do not fix or extend full-body staging; `docs/art/full-body-people-after-early-access.md` says how it returns.
- `src/bench/bust.ts` picks a person's pieces from their record and `src/bench/ui/bust.mjs` is the only drawer. A new piece is a file and a row in `art/busts/v1/manifest.json` (spec `docs/art/busts-spec.md`). A bust is a stack of images, so checks count `.bust-stack`.
- A backdrop comes in through `scripts/backdrops/`, with rows in `art/backdrops/manifest.json` and `art/backdrops/categories.json`. Names, seals, headlines and dates go in dynamic slots, never painted into the picture.
- Record where a new asset came from and keep the master apart from what ships. Do not enlarge rasters in the repo or ask about licenses.
- A sparse tree has no images, so take picture screenshots from a copy made with `--keep-images`.
