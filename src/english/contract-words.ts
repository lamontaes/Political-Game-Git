/**
 * A public contract award as people say it: "the road contract", by the
 * spending line it pays from (data/english/contract-words.json). Every line
 * the contracts engine buys work on has a word there
 * (contract-words.test.ts); a line with none is an error, never "the
 * contract".
 */
import data from "../../data/english/contract-words.json" with { type: "json" };

const WORK = data.work as Readonly<Record<string, string>>;

/** The contract for a spending line, with its article. */
export function contractSaid(line: string | undefined): string {
  const work = line && WORK[line];
  if (!work)
    throw new Error(
      `No word for a contract on the spending line "${line}" (data/english/contract-words.json).`,
    );
  return `the ${work} contract`;
}
