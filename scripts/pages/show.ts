/**
 * What a page asks of the game, and what it means so far.
 *
 *   npx tsx scripts/pages/show.ts <code>
 *
 * A row for each asking: its address, the writer's words, and its meaning, or
 * NOTHING YET. The address is what goes in a row's `at`. Then everything
 * that's wrong with the page, and how many askings are tied to a fact.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { meaningsFor, PART } from "../../src/director/pages/page-talk";
import type { WrittenPage } from "../../src/director/pages/page-format";
import {
  askings,
  crowded,
  pageFaults,
  printFaults,
  type FactList,
  type Refused,
} from "./check";

const code = process.argv[2];
if (!code) throw new Error("Give the page's code.");
const read = <T>(name: string) =>
  JSON.parse(
    readFileSync(
      path.join(import.meta.dirname, "../../data/english/pages", name),
      "utf8",
    ),
  ) as T;
const page = read<WrittenPage>(`${code}.json`);
const list = read<FactList>("facts.json");
const means = meaningsFor(code, list.rows);
const rows = [
  ...page.parts.map((part) => ({ at: part.at, says: PART, name: part.id })),
  ...askings(page).map(({ at, says }) => ({ at, says, name: "" })),
];
let tied = 0;
for (const { at, says, name } of rows) {
  const meaning = means(says, at);
  if (meaning?.needs || meaning?.fills || meaning?.lie) tied += 1;
  const said = Object.entries(meaning ?? {})
    .filter(([key]) => key !== "says" && key !== "at")
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join("; ");
  console.log(
    `${code}:${at}#${page.prints[at - 1]}  ${says}${name ? ` ${name}` : ""}  ->  ${said || "NOTHING YET"}`,
  );
}
console.log(`\n${rows.length} askings, ${tied} tied to something it knows.`);
for (const at of crowded(page))
  console.log(`${code}:${at} has more than four things to say.`);
for (const fault of [
  ...pageFaults(page, list, read<Refused>("refused.json")),
  ...printFaults(page),
])
  console.log(`NO: ${fault}`);
