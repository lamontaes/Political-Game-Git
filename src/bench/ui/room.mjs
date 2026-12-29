// The player card's clock. (A room is its painting alone; the people in it are
// the strip of busts, ui/bust-strip.mjs.)
import { el } from "./dom.mjs";

/** The player card's clock: the date and time on one line. */
export function clockLines(day, time) {
  return [day, el("span", { className: "clock-join" }, ", "), time];
}
