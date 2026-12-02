/* global document, window */
// The one choice menu, in the game's look: a button that names the choice, and a dark glass
// plate of buttons under it. It replaces the system's pop-up list everywhere (owner, Dec 1:
// "the native Apple UI menu, I don't know how many times I have to say, I don't want any of
// that, or the scroll wheels"). A long list never scrolls: it spreads over columns.
import { el, uiScale } from "./dom.mjs";
import { makeButton } from "./button.mjs";

/** The most rows a column of a plate holds before the next column starts. */
const COLUMN_ROWS = 12;
/** The most columns a plate spreads over. */
const MOST_COLUMNS = 4;
/** A list longer than this is found by typing: the plate holds a search box and shows only the first few matches. */
const SEARCH_AT = 15 * MOST_COLUMNS;
/** The matches a searched plate shows at once (it never scrolls). */
const SHOWN = 24;

let words = {};
/** The menu's own control names, from controls.json (`choiceMenu`): the search box's name. */
export function setChoiceWords(value) {
  words = value ?? {};
}

/** The nearest ancestor that clips what runs past it: where a plate must stay inside. */
function clipBox(node) {
  for (let up = node.parentElement; up; up = up.parentElement) {
    const style = window.getComputedStyle(up);
    if (style.overflowX !== "visible" || style.overflowY !== "visible")
      return up.getBoundingClientRect();
  }
  return {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
}

/** Keeps an open plate inside the box that clips it: pulled left past the right edge, and above its trigger when there is no room below. */
function keepInside(plate) {
  const box = clipBox(plate);
  const scale = uiScale();
  plate.style.left = "";
  plate.style.top = "";
  plate.style.bottom = "";
  plate.style.marginTop = "";
  let at = plate.getBoundingClientRect();
  if (at.right > box.right)
    plate.style.left = `${-(at.right - box.right) / scale}px`;
  at = plate.getBoundingClientRect();
  // Never past the left edge either: pushed back right, whatever the right edge says.
  if (at.left < box.left)
    plate.style.left = `${parseFloat(plate.style.left || "0") + (box.left - at.left) / scale}px`;
  at = plate.getBoundingClientRect();
  if (
    at.bottom > box.bottom &&
    at.height < plate.parentElement.getBoundingClientRect().top - box.top
  ) {
    plate.style.top = "auto";
    plate.style.bottom = "100%";
    plate.style.marginTop = "0";
  }
}

/**
 * Opens and closes a plate under its trigger: a click outside or Escape closes it, and
 * closing by Escape hands the focus back to the trigger. `onOpen` runs as it opens.
 */
export function dropPlate({ trigger, plate, onOpen }) {
  const close = (focusTrigger = false) => {
    if (plate.hidden) return;
    plate.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", escape, true);
    if (focusTrigger) trigger.focus();
  };
  const outside = (event) => {
    if (!plate.contains(event.target) && !trigger.contains(event.target))
      close();
  };
  const escape = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close(true);
    }
  };
  const open = () => {
    if (!plate.hidden) return;
    onOpen?.();
    plate.hidden = false;
    keepInside(plate);
    trigger.setAttribute("aria-expanded", "true");
    plate.querySelector(".choice-search")?.focus();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
  };
  trigger.setAttribute("aria-haspopup", "true");
  trigger.setAttribute("aria-expanded", "false");
  trigger.addEventListener("click", () => (plate.hidden ? open() : close()));
  return { open, close };
}

/**
 * A choice menu of `options` ({ value, label, data? }, or { group, options }), `value`
 * chosen; `onChange` gets the new value. `.value` reads and sets the choice as a select's
 * did, and `.setOptions(options, value)` swaps the choices.
 */
export function choiceMenu({
  options,
  value,
  label,
  name,
  className = "",
  onChange,
}) {
  let list = [];
  let current = "";
  const trigger = makeButton({
    className: "action small choice-trigger",
    ...(label ? { ariaLabel: label } : {}),
  });
  const plate = el("div", { className: "choice-plate", hidden: true });
  const root = el(
    "div",
    { className: `choice-menu ${className}`.trim() },
    trigger,
    plate,
  );
  if (name) root.dataset.name = name;
  const flat = () =>
    list.flatMap((o) => (o.group ? o.options : [o])).filter(Boolean);
  const nameOf = (v) => flat().find((o) => String(o.value) === v);
  let find = "";
  const search = el("input", { type: "search", className: "choice-search" });
  search.addEventListener("input", () => {
    find = search.value.trim().toLowerCase();
    draw();
  });
  const found = el("div", { className: "choice-found" });
  const draw = () => {
    trigger.textContent = nameOf(current)?.label ?? "";
    const everyone = flat();
    const searched = everyone.length > SEARCH_AT;
    const shown = searched
      ? everyone
          .filter(
            (o) =>
              !find || `${o.label} ${o.value}`.toLowerCase().includes(find),
          )
          .slice(0, SHOWN)
      : null;
    const rows = searched ? SHOWN / MOST_COLUMNS : COLUMN_ROWS;
    const count = searched ? shown.length : everyone.length;
    plate.style.setProperty(
      "--choice-columns",
      String(Math.min(MOST_COLUMNS, Math.max(1, Math.ceil(count / rows)))),
    );
    const button = (o) => {
      const b = makeButton({
        className: "choice-option",
        textContent: o.label,
      });
      b.setAttribute("role", "option");
      b.setAttribute("aria-selected", String(String(o.value) === current));
      b.setAttribute("aria-pressed", String(String(o.value) === current));
      b.dataset.value = String(o.value);
      Object.assign(b.dataset, o.data ?? {});
      b.addEventListener("click", () => {
        const changed = String(o.value) !== current;
        current = String(o.value);
        draw();
        dropper.close(true);
        if (changed) {
          // A select's own "change" event, which the screens that listen for it still hear.
          root.dispatchEvent(new window.Event("change"));
          if (onChange) onChange(current, root);
        }
      });
      return b;
    };
    if (searched) {
      search.placeholder = words.find ?? "";
      search.setAttribute("aria-label", words.find ?? "");
      if (search.parentNode !== plate) plate.replaceChildren(search, found);
      found.replaceChildren(...shown.map(button));
      plate.classList.add("searched");
      return;
    }
    plate.classList.remove("searched");
    plate.replaceChildren(
      ...list.map((o) =>
        o.group
          ? el(
              "div",
              { className: "choice-group" },
              el("span", {
                className: "choice-group-name",
                textContent: o.group,
              }),
              ...o.options.map(button),
            )
          : button(o),
      ),
    );
  };
  const dropper = dropPlate({
    trigger,
    plate,
    onOpen: () => {
      if (flat().length <= SEARCH_AT) return;
      search.value = "";
      find = "";
      draw();
    },
  });
  root.setOptions = (next, chosen) => {
    list = next;
    const all = flat();
    const pick =
      chosen !== undefined
        ? String(chosen)
        : String((all.find((o) => o.selected === true) ?? all[0])?.value ?? "");
    current = all.some((o) => String(o.value) === pick)
      ? pick
      : String(all[0]?.value ?? "");
    draw();
  };
  Object.defineProperty(root, "value", {
    get: () => current,
    set: (v) => {
      current = String(v);
      draw();
    },
  });
  root.setOptions(options ?? [], value);
  return root;
}
