import { expect, it } from "vitest";
import { benchRequest } from "../../../src/bench/handler";
import { loadingLines } from "../../../src/english/loading-step-words";
import bank from "../../../data/english/parts/loading-steps.json" with { type: "json" };

it("serves each admitted loading line once and keeps related lines together in order", async () => {
  const reply = await benchRequest(
    "GET",
    new URL("http://bench/api/loading-lines"),
    { developer: false },
  );
  expect(reply.status).toBe(200);
  const { lines } = JSON.parse(String(reply.body)) as { lines: string[] };
  const expected = loadingLines(() => 0);
  expect(expected.length).toBeGreaterThan(0);
  expect([...lines].sort()).toEqual([...expected].sort());
  for (const move of new Set(bank.parts.map((p) => p.move))) {
    const run = bank.parts
      .filter((p) => p.move === move && expected.includes(p.text))
      .map((p) => p.text);
    if (run.length < 2) continue;
    const start = lines.indexOf(run[0]!);
    expect(lines.slice(start, start + run.length)).toEqual(run);
  }
});
