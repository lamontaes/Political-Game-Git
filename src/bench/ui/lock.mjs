/* global document */
// The lock on a creator row (owner, Dec 1: "I should be able to like lock things that do or
// do not get randomized"): a small padlock button that lights when the row is locked.
// Randomize leaves a locked row as it is. The row's name comes from the screen.
import { makeButton } from "./button.mjs";

const SVG = "http://www.w3.org/2000/svg";

/** A padlock drawn in the button's own color, shut or open. */
function padlock(locked) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const path = (d) => {
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.6");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    svg.append(p);
  };
  path("M3.5 7.5h9v6h-9z");
  path(
    locked
      ? "M5.5 7.5v-2a2.5 2.5 0 0 1 5 0v2"
      : "M5.5 7.5v-2a2.5 2.5 0 0 1 4.6-1.3",
  );
  return svg;
}

/** The lock button: `name` is its spoken name ("Lock hair"); `onToggle(locked)` runs on a click. */
export function lockToggle({ id, name, locked = false, onToggle }) {
  const b = makeButton({ className: "lock-toggle" });
  b.dataset.lock = id;
  b.dataset.testid = `lock-${id}`;
  b.setAttribute("aria-label", name);
  const set = (on) => {
    b.setAttribute("aria-pressed", String(on));
    b.replaceChildren(padlock(on));
  };
  set(locked);
  b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    set(on);
    onToggle(on);
  });
  return b;
}

/**
 * Puts a lock before a row's name: the name moves into one cell with the lock, so every row of the
 * creator reads lock, name, then its choices.
 */
export function lockLabel(label, lock) {
  const cell = document.createElement("div");
  cell.className = "label-cell";
  label.replaceWith(cell);
  cell.append(lock, label);
  return cell;
}
