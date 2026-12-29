// The parts of the Campaign board a player presses: an act's button and a debate's
// invitation. Screens call these and never draw their own.
import { el } from "./dom.mjs";
import { moneyWords } from "../../english/plain-words.mjs";
import { makeButton } from "./button.mjs";

/** Whole dollars where the sum is whole, cents where it is not. */
export const dollars = (minor) => moneyWords(minor).replace(/\.00$/, "");

/**
 * An act on the page: what it does, and under it one short fact (its price, its hours, what it has
 * brought in). `closed` is why it can't be done now: the button is dim and says so in red, and on hover.
 */
export function actButton({
  label,
  takes = "",
  closed = "",
  testid,
  ...props
}) {
  const under = closed || takes;
  const node = makeButton(
    {
      ...props,
      className: "action act-button",
      ...(closed ? { disabled: true, reason: closed } : {}),
    },
    el("b", { textContent: label }),
    ...(under
      ? [el("span", { className: closed ? "closed" : "", textContent: under })]
      : []),
  );
  node.dataset.testid = testid;
  return node;
}

/** Acts side by side, each as wide as the next. */
export function actRow(...buttons) {
  return el("div", { className: "act-row" }, ...buttons);
}

/** What is ahead, a line each: the day, what it is, and the buttons that answer it when it asks something. */
export function datedRows(rows) {
  return el(
    "div",
    { className: "dated-rows" },
    ...rows.flatMap(({ date, words, actions = [] }) => [
      el("b", { textContent: date }),
      el("span", { textContent: words }),
      el("div", { className: "dated-actions" }, ...actions),
    ]),
  );
}
