/* global document, setTimeout */
// How a person signs: one of six hands, worked out from their own record, so
// it is the same on every page and in every year. Every place that shows a
// signature uses this part.
import { el } from "./dom.mjs";

const SVG = "http://www.w3.org/2000/svg";
/** The box every hand is drawn in: the line it sits on, and its widest run. */
const WIDTH = 240;
const BASE = 44;
const ROOM = 216;
/** The whole name, initial and last name, trailing initials, a first letter and
 *  a squiggle, joined initials, a squiggle alone. */
export const HANDS = ["full", "initial", "trail", "lead", "joined", "squiggle"];

/** A repeatable stream of numbers from 0 to 1, seeded by the record's id. */
function streamOf(key) {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const n = (x) => Math.round(x * 10) / 10;

/** A written-looking run of loops from `from` to `to`, settling into the line. */
function scrawl(next, from, to, height) {
  const steps = 4 + Math.floor(next() * 5);
  const step = (to - from) / steps;
  let path = `M ${n(from)} ${BASE - 4}`;
  for (let i = 0; i < steps; i += 1) {
    const x = from + step * i;
    const rise = height * (1 - i / (steps * 1.4)) * (0.4 + next() * 0.6);
    const lean = step * (next() * 1.2 - 0.3);
    path +=
      ` C ${n(x + step * 0.4 + lean)} ${n(BASE - 4 - rise)},` +
      ` ${n(x + step * 0.2 - lean)} ${n(BASE + 2 + next() * 4)},` +
      ` ${n(x + step)} ${n(BASE - 4 - next() * 6)}`;
  }
  return path;
}

/** What to draw for a person: { id, name }. */
export function signatureShape({ id, name }) {
  if (!id || !name) throw new Error("A signature needs a person and a name.");
  const next = streamOf(id);
  const hand = HANDS[Math.floor(next() * HANDS.length)];
  const parts = name.trim().split(/\s+/);
  const given = parts[0];
  const family = parts.length > 1 ? parts.at(-1) : "";
  const slant = n(-2 - next() * 14);
  const size = n(28 + next() * 9);
  const pen = n(1.1 + next() * 1.2);
  const texts = [];
  const paths = [];
  const write = (text, x, scale = 1) => {
    // About half an em a letter in this hand; a long name is closed up to fit.
    const size_ = n(size * scale);
    const width = n(Math.min(ROOM - x, text.length * size_ * 0.46));
    texts.push({ text, x, size: size_, width });
    return x + width;
  };
  if (hand === "full") write(name, 6);
  if (hand === "initial")
    write(family ? `${given[0]}. ${family}` : given, 6, 1.08);
  if (hand === "trail") {
    const end = write(`${given[0]}${family[0] ?? ""}`, 6, 1.4);
    paths.push(
      `M ${n(end - 4)} ${BASE - 6} q ${n(12 + next() * 16)} ${n(-8 + next() * 6)} ${n(30 + next() * 20)} 3 t ${n(50 + next() * 40)} ${n(-2 + next() * 5)}`,
    );
  }
  if (hand === "lead") {
    const end = write(given[0], 6, 1.4);
    paths.push(scrawl(next, end, end + 60 + next() * 70, 16));
  }
  if (hand === "joined") {
    const end = write(given[0], 10, 1.55);
    if (family) write(family[0], n(end - size * 0.22), 1.55);
  }
  if (hand === "squiggle")
    paths.push(scrawl(next, 8, 90 + next() * 110, 22 + next() * 12));
  return { hand, slant, pen, texts, paths };
}

const draw = (tag, attributes) => {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes))
    node.setAttribute(key, String(value));
  return node;
};

/** The signature on its line with `caption` (the printed name or job) under it. */
export function signature(person, caption = person.name) {
  const shape = signatureShape(person);
  const art = draw("svg", {
    viewBox: `0 0 ${WIDTH} 56`,
    preserveAspectRatio: "xMinYMax meet",
    "aria-hidden": "true",
  });
  const ink = draw("g", {
    transform: `translate(0 ${BASE}) skewX(${shape.slant}) translate(0 ${-BASE})`,
  });
  for (const { text, x, size, width } of shape.texts) {
    const word = draw("text", {
      x,
      y: BASE - 2,
      "font-size": size,
      textLength: width,
      lengthAdjust: "spacingAndGlyphs",
    });
    word.textContent = text;
    ink.append(word);
  }
  for (const d of shape.paths)
    ink.append(draw("path", { d, "stroke-width": shape.pen }));
  art.append(ink);
  return el(
    "div",
    { className: "signature" },
    art,
    el("span", { className: "signature-name", textContent: caption }),
  );
}

/** How long a freshly written signature stays up before the page moves on. */
const READ_MS = 1600;

/** Signing a bill: `person` signs where the sign button was, and the page waits to be read. */
export async function writeSignature(slot, person) {
  slot.replaceChildren(signature(person));
  await new Promise((resolve) => setTimeout(resolve, READ_MS));
}
