/* eslint-disable @typescript-eslint/no-explicit-any -- reads recorded telling inputs */
/**
 * The news writer's gate inputs (the Story lead, Nov 24), built from the
 * six packet worlds' State of the Union inputs: the address story's facts are the
 * address's own (the President, the stand, a line of the speech).
 * Synthetic beyond that speech's facts, so they speak to sentence frames
 * only, which is what the gate measures.
 * Run: node --import tsx scripts/sameness/news-inputs.ts
 */
import { readFileSync, writeFileSync } from "node:fs";

const fact = (text: string) => ({ text, sourceRecordIds: ["record:gate"] });
const rows: any[] = readFileSync(
  "scripts/sameness/inputs/state-of-the-union-six.jsonl",
  "utf8",
)
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const address: string[] = [];
rows.forEach((row) => {
  const f = row.facts;
  const name = f.speaker?.text ?? "the President";
  const stance = f["stance-for"] ? "president-for" : "president-against";
  address.push(
    JSON.stringify({
      facts: {
        name: fact(name),
        surname: fact(name.split(" ").at(-1)),
        date: fact("January 20"),
        about: f.about,
        ...(f["about-one"] ? { "about-one": f["about-one"] } : {}),
        ...(f["about-many"] ? { "about-many": f["about-many"] } : {}),
        inaugural: fact("yes"),
        [stance]: fact("yes"),
        ...(f["belief-sentence"] ? { quote: f["belief-sentence"] } : {}),
      },
      traits: row.traits,
      momentKey: `news-address:${row.worldSeed}`,
      worldSeed: row.worldSeed,
    }),
  );
});
writeFileSync(
  "scripts/sameness/inputs/news-address-six.jsonl",
  `${address.join("\n")}\n`,
);
// The headline is told from the same facts (a headline has no lede or body, so the
// same worlds draw its wording); the gate runs on it as its own kind.
writeFileSync(
  "scripts/sameness/inputs/news-address-headline-six.jsonl",
  `${address.map((line) => line.replace("news-address:", "news-address-headline:")).join("\n")}\n`,
);
