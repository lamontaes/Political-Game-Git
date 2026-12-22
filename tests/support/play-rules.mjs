/* global console, process, URL */
/**
 * What a played life must never show the player, each rule by its own name. A check hands every
 * finding to `judge`: it fails on a rule that is not on the one list of rules main still breaks
 * (tests/guards/not-on-yet.json). That list may only shrink: a rule leaves it in the pull request
 * that fixes it, and no pull request puts one on.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { scanEngineText, scanNoWords } from "./ui-look-scan.mjs";
import { storyText } from "../../src/bench/ui/newspaper.mjs";

const LIST = "tests/guards/not-on-yet.json";

/** Each rule and what breaking it means, in the words a failure says. */
export const RULES = {
  "no-words": "a button, tab or heading with no words on it",
  "engine-text": "a record's id, key, date or raw number on the screen",
  "story-without-body": "a news story with a headline and nothing under it",
  "reason-ignored":
    "a person with a matter of record for the player opened ordinary small talk",
  "decided-for-you":
    "a duty of the player's office settled for them, though they never left it to the game",
  "passed-and-failed":
    "a bill's page says it passed and that it failed, and not why",
  "meeting-never-happened": "a meeting the player said yes to never came",
  "stop-without-answer": "the day stopped for the player with nobody to answer",
  "day-wont-go-on": "the player answered somebody and the day would not go on",
  "scene-without-words": "a kind of scene whose words can't be found",
};

/** @typedef {{ rule: keyof typeof RULES, about: string, said: string }} Finding */

/** Stories a paper or a station ran with a headline and nothing under it. */
export const storiesWithoutBody = (stories) =>
  stories
    .filter(
      (story) =>
        (story.headline || story.lede || story.broadcast?.length) &&
        storyText(story, "").length === 0,
    )
    .map((story) => ({
      rule: "story-without-body",
      // The kind of piece it is, from the record's own id ("printed:outlet:...:profile:...").
      about: story.id.split(":").includes("profile")
        ? "profile"
        : (story.kind ?? "story"),
      said: `"${story.headline ?? story.lede ?? story.broadcast[0].text}" (${story.id})`,
    }));

/**
 * Duties settled by the character and not the player, on the office's own list of what was done.
 * The check that calls this never leaves a choice to the game, so any since it took the seat is one.
 */
export const decidedForYou = (acts, since) =>
  acts
    .filter(
      (act) =>
        act.how === "own-choice" &&
        act.detail !== "before-start" &&
        act.date > since,
    )
    .map((act) => ({
      rule: "decided-for-you",
      about: act.kind,
      said: `${act.kind} on ${act.date}`,
    }));

/**
 * A failed bill that a chamber had passed, whose page says both and not why: the line that gives the
 * decision ("Decided: Failed · September 19, 2025") holds the outcome and the day and nothing else.
 * `page` is the words on the bill's page.
 */
export function passedAndFailed({ number, floor, page }) {
  const passed = floor.find((row) => /pass|adopt/i.test(row.result ?? ""));
  const decided = page.split("\n").find((line) => line.startsWith("Decided"));
  if (!passed) return [];
  if (!decided)
    throw new Error(
      `${number}: the failed bill's page gives no decision at all`,
    );
  const why = decided
    .replace(/^Decided:?\s*\w+/, "")
    .replace(/[A-Z][a-z]+ \d{1,2}, \d{4}/, "")
    .replace(/[^\w]/g, "");
  return why
    ? []
    : [
        {
          rule: "passed-and-failed",
          about: "a failed bill",
          said: `${number}: "${passed.chamberTitle} · ${passed.result}" and "${decided}"`,
        },
      ];
}

/** Engine text by the kind of record it names, so a listed kind is one leak and not a day's copy of it. */
export const leakKind = (hit) =>
  /^\d{4}-\d{2}/.test(hit)
    ? "a record's date"
    : /^\d*\.\d/.test(hit)
      ? "a long decimal"
      : /^(?:undefined|NaN|\[object |\{)/.test(hit)
        ? "a missing value"
        : hit
            .split(":")
            .slice(0, 2)
            .filter((part) => !/\d/.test(part))
            .join(":")
            .split(".")[0];

/** Read every word a page shows now, by the two rules about words. `where` names the screen. */
export async function readWords(page, root, where) {
  const said = (row) => `"${row.said}" (${where})`;
  return [
    ...(await page.evaluate(scanNoWords, root)).map((row) => ({
      rule: "no-words",
      about: row.about,
      said: said(row),
    })),
    ...(await page.evaluate(scanEngineText, root)).map((row) => ({
      rule: "engine-text",
      about: leakKind(row.about),
      said: said(row),
    })),
  ];
}

/** Every rule and kind on a list, as one key each. */
const keysOf = (text) =>
  Object.entries(JSON.parse(text).rules).flatMap(([rule, kinds]) =>
    Object.keys(kinds).map((kind) => `${rule} · ${kind}`),
  );

/** What this tree's list holds and main's does not. */
function gained(mine) {
  const base = process.env.NOT_ON_YET_BASE ?? "origin/main";
  const git = (...args) =>
    execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  // A checkout without main cannot be judged, so this throws there.
  git("rev-parse", "--verify", `${base}^{commit}`);
  // The pull request that starts the list: main has none to compare with.
  if (!git("ls-tree", base, "--", LIST).trim()) return [];
  const known = keysOf(git("show", `${base}:${LIST}`));
  return mine.filter((key) => !known.includes(key));
}

/**
 * Prints every finding by rule, and returns the failures: findings that are not on the list, a key the
 * list gained, a listed rule nobody knows, and a rule that had nothing to judge (`cases` gives how
 * many each rule looked at; none at all would pass for the wrong reason).
 * @param {readonly Finding[]} findings
 * @param {Readonly<Record<string, number>>} cases
 */
export function judge(findings, cases, where) {
  const text = readFileSync(new URL(`../../${LIST}`, import.meta.url), "utf8");
  const listed = keysOf(text);
  const failures = [
    ...gained(listed).map(
      (key) => `${LIST} gained "${key}": the list only shrinks`,
    ),
    ...Object.keys(JSON.parse(text).rules)
      .filter((rule) => !(rule in RULES))
      .map((rule) => `${LIST} names no rule: ${rule}`),
  ];
  for (const [rule, looked] of Object.entries(cases)) {
    const hits = findings.filter((row) => row.rule === rule);
    const kinds = Map.groupBy(hits, (row) => row.about);
    console.log(
      `${rule}: ${hits.length} found in ${looked} looked at, ${where}`,
    );
    if (!looked)
      failures.push(
        `${rule}: nothing to judge, so nothing was checked, in ${where}`,
      );
    for (const [kind, rows] of kinds) {
      const off = listed.includes(`${rule} · ${kind}`);
      console.log(
        `    ${kind}: ${rows.length}${off ? " (not on yet)" : ""}, as ${rows[0].said}`,
      );
      if (!off)
        failures.push(
          `${rule}: ${RULES[rule]} (${kind}, ${rows.length} times: ${rows[0].said}), in ${where}`,
        );
    }
  }
  return failures;
}
