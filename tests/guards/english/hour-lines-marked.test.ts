import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { dayParts } from "../../../src/director/day-part";

/**
 * A line that greets by the hour or names the part of the day it is said in
 * ("Morning. Which office?", "this afternoon") is held to that hour by its
 * marks (src/director/day-part.ts), so it can never be said at another. The
 * filing clerk said "Morning." at three in the afternoon because three lines
 * had no mark (the CTO, Dec 22, 2026). The newscast's own lines are left out:
 * english-newscast.ts reads the hour in their words and the broadcast's record.
 */
const PARTS = path.resolve(import.meta.dirname, "../../../data/english/parts");
const HOURS = [9, 14, 20].map((hour) => dayParts(hour * 60));
const SAYS: Record<string, RegExp> = {
  morning: /(?:^|[.!?] )(?:Good )?[Mm]orning[.,!]|\b[Tt]his morning\b/,
  afternoon: /(?:^|[.!?] )(?:Good )?[Aa]fternoon[.,!]/,
  evening: /(?:^|[.!?] )(?:Good )?[Ee]vening[.,!]|\b[Tt]his evening\b/,
};

interface Use {
  requiresFacts?: string[];
  onlyWhen?: string[];
  excludesFacts?: string[];
}

it("a line that names its own hour can only play at that hour", () => {
  const loose: string[] = [];
  let read = 0;
  for (const file of readdirSync(PARTS).filter(
    (name) => name.endsWith(".json") && name !== "newscast.json",
  ))
    for (const part of (
      JSON.parse(readFileSync(path.join(PARTS, file), "utf8")) as {
        parts: { key: string; text: string; uses?: Use[] }[];
      }
    ).parts)
      for (const [hour, says] of Object.entries(SAYS)) {
        if (!says.test(part.text)) continue;
        read += 1;
        for (const use of part.uses ?? []) {
          const needs = [...(use.requiresFacts ?? []), ...(use.onlyWhen ?? [])];
          const plays = HOURS.some(
            (marks) =>
              !marks.includes(hour) &&
              !marks.some((mark) => use.excludesFacts?.includes(mark)) &&
              !needs.includes(hour),
          );
          if (plays) loose.push(`${file}: ${part.key}: ${part.text}`);
        }
      }
  expect(read).toBeGreaterThan(0);
  expect(loose, "mark the hour these lines name").toEqual([]);
});
