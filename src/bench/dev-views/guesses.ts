/**
 * Dev mode's Guesses view: every stand-in marker that has run since dev mode was turned on (or the
 * page last loaded), how many times, and whether its row in the register is still open
 * (`stopgapsRan`, src/core2/stopgaps.ts). Read-only; the page part is src/bench/ui/dev-guesses.mjs,
 * on the Calendar sheet.
 */
import type { DevView } from "../dev-views";
import { stopgapsRan } from "../../core2/stopgaps";

const view: DevView = {
  name: "guesses",
  client: "dev-guesses.mjs",
  routes: { "GET guesses": () => stopgapsRan() },
  labels: {
    title: "Guesses",
    open: "Marked open",
    resolved: "Marked resolved, still running",
    row: "Row",
    times: "Times",
    guess: "Guess",
  },
};

export default view;
