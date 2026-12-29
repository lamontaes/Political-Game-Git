// The player card's clock. (A room is its painting alone; the people in it are
// the strip of busts, ui/bust-strip.mjs.)
import { el } from "./dom.mjs";

/** The player card's clock: the date, and the time under it. */
export function clockLines(day, time) {
  // One line in the clock bar; a talk breaks it in two (play.css).
  return [day, el("span", { className: "clock-join" }, ", "), el("br"), time];
}
