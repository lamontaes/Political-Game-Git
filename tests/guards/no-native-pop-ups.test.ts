import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

/**
 * No native pop-ups on any player screen (owner, Dec 1, a repeat: "the native
 * Apple UI menu, I don't know how many times I have to say, I don't want any of
 * that, or the scroll wheels"). A pop-up list the system draws (a `<select>`,
 * a `<datalist>`, a date, time, month or week field, a color field, the
 * browser's alert, confirm and prompt) breaks the game's look and cannot be
 * styled. Choices go through the game's own menu (src/bench/ui/choice-menu.mjs,
 * `select` in fields.mjs), dates through the date picker
 * (src/bench/ui/date-picker.mjs).
 *
 * There is no baseline: the count is zero and stays zero. Dev mode is the game
 * and follows the same rule.
 */

const ROOT = path.resolve(__dirname, "../..");

/** Shipped bench screens: the page, its script and every part. Checks and tests are not screens. */
export function screenFiles(): string[] {
  return execFileSync("git", ["ls-files", "src/bench"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter(
      (file) =>
        /^src\/bench\/.*\.(mjs|html)$/.test(file) &&
        !/\.browser\.mjs$/.test(file),
    );
}

const FIELD_TYPES = "date|time|month|week|datetime-local|color";

const SHAPES: readonly { name: string; pattern: RegExp }[] = [
  { name: "<select> in markup", pattern: /<select[\s>]/g },
  { name: 'el("select")', pattern: /\b(?:el|createElement)\(\s*["']select["']/g },
  { name: "<datalist>", pattern: /<datalist[\s>]|["']datalist["']/g },
  { name: "input list=", pattern: /<input[^>]*\blist=/g },
  {
    name: "a native date, time or color field",
    pattern: new RegExp(
      `type\\s*[=:]\\s*["'](?:${FIELD_TYPES})["']`,
      "g",
    ),
  },
  { name: "showPicker()", pattern: /\.showPicker\(/g },
  {
    name: "the browser's alert, confirm or prompt",
    pattern: /(?<![\w.$])(?:window\.)?(?:alert|confirm|prompt)\(/g,
  },
];

/** The native pop-ups one file's source uses, comments removed. */
export function nativePopUps(source: string): string[] {
  const code = source
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
  return SHAPES.flatMap(({ name, pattern }) =>
    Array.from(code.matchAll(pattern), () => name),
  );
}

describe("no native pop-up on a player screen", () => {
  it("uses none in the page, its script or any part", () => {
    const found = screenFiles().flatMap((file) =>
      nativePopUps(readFileSync(path.join(ROOT, file), "utf8")).map(
        (name) => `${file}: ${name}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("finds the old creator's pop-up lists and date fields", () => {
    expect(
      nativePopUps(
        '<label>Month <select id="cr-month" data-testid="start-birth-month"></select></label>',
      ),
    ).toEqual(["<select> in markup"]);
    expect(nativePopUps('el("select", { className })')).toEqual([
      'el("select")',
    ]);
    expect(nativePopUps('el("input", { type: "date" })')).toEqual([
      "a native date, time or color field",
    ]);
    expect(nativePopUps('<input id="date" type="date" readonly />')).toEqual([
      "a native date, time or color field",
    ]);
    expect(nativePopUps("const ok = confirm(text);")).toEqual([
      "the browser's alert, confirm or prompt",
    ]);
  });

  it("leaves the game's own menu and date picker alone", () => {
    expect(
      nativePopUps(
        'import { choiceMenu } from "./choice-menu.mjs"; // not a <select>\nconst s = choiceMenu({ options });',
      ),
    ).toEqual([]);
  });
});
