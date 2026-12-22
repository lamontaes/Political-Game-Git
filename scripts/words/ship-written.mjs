/* global console, process */
/**
 * Ships Story's written speeches and scenes into the game.
 *
 *   node scripts/words/ship-written.mjs <commit>   writes data/english/written/ from that commit
 *   node scripts/words/ship-written.mjs --check    fails if a shipped file was edited by hand
 *
 * Story's file (docs/story/written/) is the one master. This reads it at a
 * named commit, drops what only a writer needs (sources, what a person wants,
 * who it suits) and writes what the game plays, with the commit and the file's
 * git id beside it. Nobody edits what it writes.
 *
 * A line may hold a word that belongs to the world: the player's name, "he"
 * for the President, how long somebody has had a job. `written-marks.json`
 * says which words those are, line by line. Every capitalized name, number and
 * "he" or "she" must be accounted for there, or nothing is written. A mark is
 * found by the line's exact words, so a line Story rewrites asks to be read
 * again.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "../..");
const FROM = "docs/story/written";
const TO = path.join(ROOT, "data/english/written");
const MARKS = path.join(import.meta.dirname, "written-marks.json");

const PRONOUN = /\b(?:he|him|his|she|her|hers|himself|herself)\b/gi;
const NUMBER =
  /\b(?:\d[\d,.]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundreds?|thousands?|millions?)\b/gi;
const NAME = /\b[A-Z][a-z]+\b/g;
const SLOT = /\{([a-zA-Z]+)\}/g;

/** Words that are capitalized for where they stand, not because they name something. */
function names(text) {
  return [...text.matchAll(NAME)]
    .filter(
      (m) => !/(?:^|[.?!:]["”]?\s+["“]?|["“])$/.test(text.slice(0, m.index)),
    )
    .map((m) => m[0]);
}

/** Every word of a line that could belong to the world. */
export function flagged(text) {
  return [
    ...names(text),
    ...(text.match(NUMBER) ?? []),
    ...(text.match(PRONOUN) ?? []),
  ];
}

/**
 * One line as it ships, or the reasons it can't. A mark's `slots` name the
 * words the world fills, `plain` the ones that are only words here. Putting
 * the examples back must give Story's line exactly, so a mark can't change it.
 */
export function shipLine(text, mark) {
  const found = flagged(text);
  if (!mark)
    return found.length
      ? { problems: [`no mark for ${found.join(", ")} in: ${text}`] }
      : { text };
  const shipped = mark.ships ?? text;
  const problems = [];
  const back = shipped.replace(SLOT, (_, slot) => {
    if (mark.slots?.[slot] === undefined)
      problems.push(`{${slot}} has no example in: ${text}`);
    return mark.slots?.[slot] ?? "";
  });
  if (back !== text) problems.push(`the mark changes the line: ${text}`);
  const plain = [...(mark.plain ?? [])];
  for (const word of flagged(shipped.replace(SLOT, " "))) {
    const at = plain.indexOf(word);
    if (at < 0) problems.push(`no mark for ${word} in: ${text}`);
    else plain.splice(at, 1);
  }
  for (const word of plain)
    problems.push(`${word} is marked but not in: ${text}`);
  return problems.length ? { problems } : { text: shipped };
}

/** A file's lines shipped, with every problem in it named. */
function shipper(file, marks, problems, used) {
  return (text) => {
    if (marks[text]) used.add(text);
    const out = shipLine(text, marks[text]);
    for (const problem of out.problems ?? [])
      problems.push(`${file}: ${problem}`);
    return out.text ?? text;
  };
}

const known = (file, row, keys, where, problems) => {
  for (const key of Object.keys(row))
    if (!keys.includes(key))
      problems.push(
        `${file}: ${where} has "${key}", which the reader doesn't know`,
      );
};

export function shipSpeech(file, d, marks, problems, used) {
  const line = shipper(file, marks, problems, used);
  known(
    file,
    d,
    [
      "id",
      "kind",
      "party",
      "who",
      "about",
      "world",
      "stands",
      "needs",
      "quote",
      "suits",
      "boxes",
      "heard",
      "sources",
      "order",
      "fills",
      "mentions",
    ],
    "the speech",
    problems,
  );
  if (!d.boxes.some((box) => box.text.includes(d.quote)))
    problems.push(`${file}: the quote is in none of its boxes`);
  const heard = {};
  for (const [kind, rows] of Object.entries(d.heard))
    heard[kind] = rows.map((row) =>
      typeof row === "string"
        ? line(row)
        : {
            when: row.when,
            text: line(row.text),
            ...(row.afraid ? { afraid: row.afraid } : {}),
          },
    );
  return {
    id: d.id,
    kind: d.kind,
    party: d.party,
    needs: d.needs,
    quote: line(d.quote),
    boxes: d.boxes.map((box, at) => {
      known(file, box, ["to", "text", "swaps"], `box ${at + 1}`, problems);
      return {
        to: box.to,
        text: line(box.text),
        ...(box.swaps
          ? {
              swaps: box.swaps.map((s) => ({
                when: s.when,
                text: line(s.text),
              })),
            }
          : {}),
      };
    }),
    heard,
  };
}

export function shipScene(file, d, marks, problems, used) {
  const line = shipper(file, marks, problems, used);
  known(
    file,
    d,
    [
      "id",
      "title",
      "stage",
      "pattern",
      "place",
      "people",
      "needs",
      "suits",
      "fills",
      "sources",
      "start",
      "nodes",
    ],
    "the scene",
    problems,
  );
  const goes = new Set(d.nodes.map((node) => node.id));
  const to = (id, where) => {
    if (!goes.has(id))
      problems.push(`${file}: ${where} goes to ${id}, which isn't there`);
    return id;
  };
  const words = (row) =>
    row.heard
      ? { heard: row.heard, ...(row.version ? { version: row.version } : {}) }
      : { text: line(row.text) };
  to(d.start, "the start");
  return {
    id: d.id,
    title: d.title,
    stage: d.stage,
    needs: d.needs,
    people: d.people.map((p) => ({
      id: p.id,
      role: p.role,
      age: p.age,
      ...(p.label ? { label: p.label } : {}),
    })),
    start: d.start,
    nodes: d.nodes.map((node) => {
      known(
        file,
        node,
        [
          "id",
          "who",
          "text",
          "heard",
          "version",
          "next",
          "replies",
          "end",
          "records",
        ],
        node.id,
        problems,
      );
      if (!node.next && !node.replies && !node.end)
        problems.push(`${file}: ${node.id} goes nowhere and doesn't end`);
      return {
        id: node.id,
        who: node.who,
        ...words(node),
        ...(node.next ? { next: to(node.next, node.id) } : {}),
        ...(node.replies
          ? {
              replies: node.replies.map((reply, at) => {
                known(
                  file,
                  reply,
                  [
                    "text",
                    "heard",
                    "version",
                    "next",
                    "when",
                    "lie",
                    "records",
                  ],
                  `${node.id} reply ${at + 1}`,
                  problems,
                );
                return {
                  ...words(reply),
                  next: to(reply.next, `${node.id} reply ${at + 1}`),
                  ...(reply.when ? { when: reply.when } : {}),
                  ...(reply.lie ? { lie: reply.lie } : {}),
                  ...(reply.records ? { records: reply.records } : {}),
                };
              }),
            }
          : {}),
        ...(node.end ? { end: line(node.end) } : {}),
        ...(node.records ? { records: node.records } : {}),
      };
    }),
  };
}

export const hashOf = (text) => createHash("sha256").update(text).digest("hex");
const git = (...args) =>
  execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8" });

/** Shipped files whose words no longer match what this script wrote. */
export function editedByHand() {
  const source = JSON.parse(readFileSync(path.join(TO, "source.json"), "utf8"));
  return Object.entries(source.files)
    .filter(
      ([name, row]) =>
        hashOf(readFileSync(path.join(TO, name), "utf8")) !== row.sha256,
    )
    .map(([name]) => name);
}

function main(arg) {
  if (arg === "--check") {
    const edited = editedByHand();
    if (edited.length) {
      console.error(
        `Edited by hand (change Story's file, then ship it again): ${edited.join(", ")}`,
      );
      process.exit(1);
    }
    return console.log("Every shipped file is as it was written.");
  }
  if (!arg) throw new Error("Name the commit to ship from.");
  const commit = git("rev-parse", `${arg}^{commit}`).trim();
  const { ships, lines } = JSON.parse(readFileSync(MARKS, "utf8"));
  const problems = [],
    used = new Set(),
    out = {},
    files = {};
  for (const name of ships) {
    const from = `${FROM}/${name}`;
    const row = JSON.parse(git("show", `${commit}:${from}`));
    const ship = name.startsWith("speeches/") ? shipSpeech : shipScene;
    out[name] =
      `${JSON.stringify(ship(name, row, lines[name] ?? {}, problems, used), null, 2)}\n`;
    files[name] = {
      from,
      blob: git("rev-parse", `${commit}:${from}`).trim(),
      sha256: hashOf(out[name]),
    };
    for (const text of Object.keys(lines[name] ?? {}))
      if (!used.has(text))
        problems.push(`${name}: a mark for a line that isn't there: ${text}`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  for (const [name, text] of Object.entries(out)) {
    mkdirSync(path.dirname(path.join(TO, name)), { recursive: true });
    writeFileSync(path.join(TO, name), text);
  }
  writeFileSync(
    path.join(TO, "source.json"),
    `${JSON.stringify({ commit, files }, null, 2)}\n`,
  );
  console.log(`Shipped ${ships.length} files from ${commit.slice(0, 10)}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv[2]);
