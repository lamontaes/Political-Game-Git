import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
/** The director says a date in speech with its own spoken date (owner, Oct 28). */

const ROOT = path.resolve(__dirname, "../../..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}

describe("the director's dates", () => {
  it("the director says a date in speech with the director's own spoken date", () => {
    // The kernel's spokenDate always says the year; the director's drops it
    // within the year, as people say a date.
    const found = files(path.join(ROOT, "src/director"))
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .filter((file) =>
        /import \{[^}]*\bspokenDate\b[^}]*\} from "\.\.\/core2\/kernel\/dates"/.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => path.relative(ROOT, file));
    expect(found).toEqual([]);
  });
});
