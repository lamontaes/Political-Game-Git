/* global document, window */
// The one hover reason (owner, Dec 1: "put the reason on the disabled button itself. but in the
// way where you hover over it and then it tells you"; and again and again: no native pop-ups,
// so never a `title`). A button given a reason carries it in `data-reason`; resting the pointer
// over it shows the reason on one small plate in the menu look (the panel's dark glass and brass
// edge), and moving off takes it away. The plate is found by position, not by the pointer's
// target, because a disabled button takes no pointer events in some engines.
import { el } from "./dom.mjs";

let plate = null;
let current = null;

const plateNode = () => {
  if (!plate) {
    plate = el("div", {
      className: "panel reason-plate",
      role: "tooltip",
      hidden: true,
    });
    document.body.append(plate);
  }
  return plate;
};

/** Takes the plate down. */
export function hideReason() {
  current = null;
  if (plate) plate.hidden = true;
}

function showReason(node) {
  if (current === node) return;
  current = node;
  const box = plateNode();
  box.textContent = node.dataset.reason;
  box.hidden = false;
  const at = node.getBoundingClientRect();
  const size = box.getBoundingClientRect();
  const wide = document.documentElement.clientWidth;
  // Above the button, or below when there is no room above; kept inside the window.
  const above = at.top - size.height - 8;
  box.style.top = `${Math.max(8, above < 8 ? at.bottom + 8 : above)}px`;
  box.style.left = `${Math.min(
    Math.max(8, at.left + at.width / 2 - size.width / 2),
    wide - size.width - 8,
  )}px`;
}

/** The button with a reason under the pointer, the topmost one: a hit test over the reasons on screen. */
function reasonAt(x, y) {
  for (const node of document.querySelectorAll("[data-reason]")) {
    // A control that is not drawn (a `visibility: hidden` column that is still waiting for its
    // content, a closed panel) has no reason to give.
    if (
      !node.checkVisibility({
        checkVisibilityCSS: true,
        visibilityProperty: true,
      })
    )
      continue;
    const at = node.getBoundingClientRect();
    if (
      at.width &&
      x >= at.left &&
      x <= at.right &&
      y >= at.top &&
      y <= at.bottom
    )
      return node;
  }
  return null;
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener(
    "pointermove",
    (event) => {
      const node = reasonAt(event.clientX, event.clientY);
      if (node) showReason(node);
      else if (current) hideReason();
    },
    { passive: true },
  );
  // A screen that changes under a resting pointer takes the plate down with it.
  document.addEventListener("pointerdown", hideReason, true);
  window.addEventListener("blur", hideReason);
}

/**
 * Gives a control the reason it is not available (or what it does), shown on hover. A control
 * that is disabled keeps its `disabled` attribute and styles; the reason is added beside it.
 */
export function giveReason(node, reason) {
  listen();
  if (reason) {
    node.dataset.reason = reason;
    node.setAttribute("aria-description", reason);
  } else {
    delete node.dataset.reason;
    node.removeAttribute("aria-description");
  }
  return node;
}
