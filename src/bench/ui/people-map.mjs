/* global document, ResizeObserver */
// People (the approved drawing): you in the middle, everyone you know around
// you, a line to each in their group's color, and the groups as filters. It
// only places what the map view hands it.
import { el, viewHeight } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { searchBox } from "./fields.mjs";
import { personCard } from "./person-card.mjs";

/** The drawing's own size; everything on the stage is a share of it. */
const WIDE = 1312;
const HIGH = 726;
/** The drawing's places around you, clockwise from the middle of the left side. */
const PLACES = [
  { x: 112, y: 292 },
  { x: 112, y: 102, under: true },
  { x: 276, y: 8, above: true },
  { x: 466, y: 8, above: true },
  { x: 656, y: 8, above: true },
  { x: 846, y: 8, above: true },
  { x: 1036, y: 8, above: true },
  { x: 1200, y: 102 },
  { x: 1200, y: 292 },
  { x: 1190, y: 486 },
  { x: 1020, y: 510 },
  { x: 846, y: 510 },
  { x: 664, y: 510 },
  { x: 478, y: 510 },
  { x: 300, y: 510 },
  { x: 122, y: 486 },
];
const ME = { x: 656, y: 322 };
/** The room a line leaves clear around you, and around a place. */
const ME_BOX = { l: 104, r: 104, t: 96, b: 132 };
/* A face with its words under it, or over it: a line stops short of both. */
const BOX = { l: 80, r: 80, t: 56, b: 104 };
const BOX_ABOVE = { l: 80, r: 80, t: 104, b: 56 };
const WORDS = { l: 90, r: 90, t: 34, b: 44 };
const SVG = "http://www.w3.org/2000/svg";

/** Where `n` people stand: spread over the places, in order. */
const placesFor = (n) =>
  Array.from(
    { length: n },
    (_, i) => PLACES[Math.floor((i * PLACES.length) / n)],
  );

/** The middle of a place's picture, where its lines end. */
const middle = (place) => ({
  x: place.x,
  y: place.y + (place.above ? 98 : 52),
});

/** The point where the line from `from` to `to` leaves the box around `from`. */
function leave(from, to, box) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const k = Math.min(
    dx ? (dx > 0 ? box.r : box.l) / Math.abs(dx) : 9,
    dy ? (dy > 0 ? box.b : box.t) / Math.abs(dy) : 9,
  );
  return { x: from.x + dx * k, y: from.y + dy * k };
}

function line(from, fromBox, to, toBox, group) {
  const a = leave(from, to, fromBox);
  const b = leave(to, from, toBox);
  const node = document.createElementNS(SVG, "line");
  for (const [k, v] of Object.entries({
    x1: a.x,
    y1: a.y,
    x2: b.x,
    y2: b.y,
  }))
    node.setAttribute(k, String(v));
  node.setAttribute("class", `people-line people-${group}`);
  return node;
}

const at = (node, x, y) => {
  node.style.left = `${(x / WIDE) * 100}%`;
  node.style.top = `${(y / HIGH) * 100}%`;
  return node;
};

export function peopleMapScreen({ me, around, people, labels, onOpen }) {
  const holder = el("div", { className: "people-map" });
  const stage = el("div", { className: "people-stage" });
  let scale;
  let group = null;
  let typed = "";
  const lines = document.createElementNS(SVG, "svg");
  lines.setAttribute("viewBox", `0 0 ${WIDE} ${HIGH}`);
  lines.setAttribute("preserveAspectRatio", "none");

  const draw = () => {
    const found = people.filter(
      (p) =>
        (!group || p.group === group) &&
        (!typed || p.name.toLowerCase().includes(typed)),
    );
    // Room for so many: the view's order says who, the groups say where.
    const fits = found.slice(0, PLACES.length);
    const shown = around.flatMap((g) => fits.filter((p) => p.group === g));
    const places = placesFor(shown.length);
    const spot = new Map(shown.map((p, i) => [p.personId, places[i]]));
    // A child's place holds the words alone, so its line stops at them.
    const end = (p) => {
      const place = spot.get(p.personId);
      return p.face
        ? [middle(place), place.above ? BOX_ABOVE : BOX]
        : [{ x: place.x, y: place.y + 24 }, WORDS];
    };
    const own = new Map();
    const links = document.createElementNS(SVG, "g");
    lines.replaceChildren(
      ...shown.map((p) => {
        const [to, box] = end(p);
        const node = line(ME, ME_BOX, to, box, p.group);
        own.set(p.personId, node);
        return node;
      }),
      links,
    );
    lines.classList.remove("lit");
    const light = (p, on) => {
      own.get(p.personId).classList.toggle("on", on);
      lines.classList.toggle("lit", on);
      links.replaceChildren(
        ...(on
          ? shown
              .filter((o) => p.kin.includes(o.personId))
              .map((o) => line(...end(p), ...end(o), "family"))
          : []),
      );
      for (const node of links.children) node.classList.add("on");
    };
    const nodes = shown.map((p) => {
      const place = spot.get(p.personId);
      const card = personCard(
        {
          name: p.name,
          line: p.label,
          face: p.face,
          onOpen: () => onOpen(p.personId),
        },
        {
          layout: "node",
          column: Math.round(104 * scale),
          above: place.above,
        },
      );
      card.classList.add("people-node", `people-${p.group}`);
      card.dataset.person = p.personId;
      for (const [type, on] of [
        ["pointerenter", true],
        ["focus", true],
        ["pointerleave", false],
        ["blur", false],
      ])
        card.addEventListener(type, () => light(p, on));
      return at(card, place.x, place.y);
    });
    const center = personCard(
      { name: me.name, face: me.face },
      { layout: "node", column: Math.round(184 * scale) },
    );
    center.classList.add("people-me");
    stage.replaceChildren(lines, at(center, ME.x, ME.y - 122), ...nodes);
  };

  const chips = [null, "home", "family", "work", "town"]
    .filter((g) => !g || people.some((p) => p.group === g))
    .map((g) => {
      const chip = makeButton({
        className: "action people-chip",
        onclick: () => {
          group = g;
          for (const other of chips)
            other.setAttribute("aria-pressed", String(other === chip));
          draw();
        },
      });
      if (g) chip.append(el("i", { className: `people-mark people-${g}` }));
      chip.append(g ? labels[g] : labels.everyone);
      chip.setAttribute("aria-pressed", String(g === group));
      chip.dataset.testid = `people-group-${g ?? "everyone"}`;
      return chip;
    });
  const search = searchBox({
    placeholder: labels.search,
    onInput: (value) => {
      typed = value.trim().toLowerCase();
      draw();
    },
  });
  search.classList.add("people-search");
  search.setAttribute("aria-label", labels.search);
  // Refit portraits when the window changes, keeping the filter and search.
  const fit = () => {
    const height = Math.min(HIGH, Math.max(420, viewHeight() - 214));
    if (scale === height / HIGH) return;
    scale = height / HIGH;
    stage.style.height = `${height}px`;
    stage.style.setProperty("--people-scale", String(Math.max(0.76, scale)));
    draw();
  };
  fit();
  new ResizeObserver(() => {
    if (holder.isConnected) fit();
  }).observe(holder);
  holder.append(stage, search);
  // The groups stand on the title's own row, left of the close.
  return {
    tools: el("div", { className: "people-chips" }, ...chips),
    body: [holder],
  };
}
