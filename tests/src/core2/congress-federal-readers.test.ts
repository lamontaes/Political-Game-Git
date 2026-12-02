// @vitest-environment node
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import federalQuestions from "../../../data/research/campaigns/federal-questions-2026.json" with { type: "json" };
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  federalQuestionAdmitted,
  legislativeSessionsOf,
} from "../../../src/core2/modules/world-legislating";
import { coreAPI } from "../../../src/core2/state";

const rows = (
  federalQuestions as unknown as {
    questions: { question: string; reader: string | null }[];
  }
).questions;

/** Every .ts file under src, which is where an engine that reads a question lives. */
function sources(dir: string, found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) sources(file, found);
    else if (file.endsWith(".ts")) found.push(file);
  }
  return found;
}

// Congress files only on a question the research list gives a reader (the
// engine that reads its law). The list was written Oct 29 and the engines kept
// going: on Dec 2, 2026 seven questions it called unread (the debt limit, the
// consumer loan cap, Medicare drug prices, federal mandatory minimums, the
// number of immigrants admitted, the disaster cost share and national data
// privacy) had each been read by an engine for weeks, and Congress never
// filed on them.
// A question the list calls unread must have no engine that reads it.
it("a federal question the list calls unread is read by no engine", () => {
  const code = sources("src").map((file) => ({
    file,
    text: readFileSync(file, "utf8"),
  }));
  const wrong = rows
    .filter((row) => row.reader === null)
    .flatMap((row) =>
      code
        .filter((c) => c.text.includes(`"${row.question}"`))
        .map((c) => `${row.question} is read in ${c.file}`),
    );
  expect(wrong, wrong.join("; ")).toEqual([]);
});

// The change is felt in a played world: members file on the questions now
// admitted. Filings are made when a session opens, so a world holds them from
// its first day. A place is drawn on a seed nobody chose, and the draws go on
// until one has a member filing on any of them.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const NEWLY_ADMITTED = [
  "us-federal-positions:budget.pay-for-a-higher-debt-limit",
  "us-federal-positions:monetary-financial.cap-consumer-loan-interest",
  "us-federal-positions:health.medicare-drug-price-negotiation",
  "us-federal-positions:justice-rights.reduce-mandatory-minimums",
  "us-federal-positions:immigration.admit-more-immigrants",
];

it(`members file on the questions the list now admits, seed ${seed}`, () => {
  setBookkeeping(false);
  for (const question of NEWLY_ADMITTED)
    expect(federalQuestionAdmitted(question), question).toBe(true);
  const passedOver: string[] = [];
  for (let draw = 0; draw < 12; draw++) {
    const place = drawPlace(`${seed}:${draw}`, "federal-readers");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    process.stdout.write(`federal-readers: ${where}\n`);
    let built: ReturnType<typeof buildBenchWorld>;
    try {
      built = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passedOver.push(`${where}: ${error.message}`);
      continue;
    }
    const filed = legislativeSessionsOf(coreAPI(built.core))
      .flatMap((s) => s.filings)
      .filter((f) => NEWLY_ADMITTED.includes(f.question));
    if (filed.length === 0) {
      passedOver.push(`${where}: no member filed on any of them`);
      continue;
    }
    process.stdout.write(
      `federal-readers: ${filed.length} filing(s) on ${filed.map((f) => f.question.split(":")[1]).join(", ")}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place had a member file on any of them: ${passedOver.join("; ")}`,
  );
}, 1_800_000);
