// The form controls a screen offers: a search box, a choice menu, a checkbox setting.
// Their words come from the screen's labels; a screen never builds an input itself.
import { el } from "./dom.mjs";
import { choiceMenu } from "./choice-menu.mjs";

/** A search box; `onInput` runs with the text each time it changes. */
export function searchBox({ value = "", placeholder, onInput }) {
  const box = el("input", { type: "search", value, placeholder });
  if (onInput) box.addEventListener("input", () => onInput(box.value));
  return box;
}

/**
 * A choice menu of `options` ({ value, label, data? }), `value` chosen; `onChange` gets the
 * new value. An option with `group` and `options` instead is a group of choices under
 * its name. An option's `data` is kept on it (a choice typed in dollars). It is the game's
 * own menu (ui/choice-menu.mjs), never the system's pop-up list.
 */
export function select(props) {
  return choiceMenu(props);
}

/** A box for a number, `value` to start; `label` is its spoken name. */
export function numberBox({
  value = 0,
  min,
  max,
  step,
  label,
  className = "number-box",
}) {
  return el("input", {
    type: "number",
    value: String(value),
    className,
    ...(min !== undefined ? { min: String(min) } : {}),
    ...(max !== undefined ? { max: String(max) } : {}),
    ...(step !== undefined ? { step: String(step) } : {}),
    ...(label ? { ariaLabel: label } : {}),
  });
}

/** A line that says what a setting did, read out when it changes; empty until then. */
export function statusLine() {
  return el("p", { role: "status", className: "option-status" });
}
