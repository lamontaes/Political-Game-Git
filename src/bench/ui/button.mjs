// The one button part. A button is `type="button"` unless a form says otherwise; its look
// comes from the class it is given (`action`, `action primary`, `action small`, a tab, a
// reply) in play.css. Screens call this and never `el("button")`. A button given a `reason`
// shows it on hover (`ui/hover-reason.mjs`): the way a disabled button says why, never a title.
import { el } from "./dom.mjs";
import { giveReason } from "./hover-reason.mjs";

export function makeButton(props = {}, ...children) {
  const { reason, ...rest } = props;
  const node = el("button", { type: "button", ...rest }, ...children);
  return reason ? giveReason(node, reason) : node;
}

/** Buttons side by side, wrapping (the `.acts` row under a block or a panel). */
export function buttonRow(...buttons) {
  return el("div", { className: "acts" }, ...buttons);
}
