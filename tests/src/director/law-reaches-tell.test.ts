import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { lawHere, LAWS_MODULE_ID } from "../../../src/core2/modules/laws";
import { coreAPI } from "../../../src/core2/state";
import { advanceCore } from "../../../src/core2/life";

/**
 * A learned law is a scene that can be worded (the Words lead's read of #9045,
 * fault 3). A `law.effect-learned` record names its law row and carries no
 * series, so the facts of a scene about it (`law`, `in-force`) were never set
 * and the tell was skipped ("cannot be worded from the records given") in
 * every played year. In a pinned place (found by drawing), the world's own
 * learned record now gives both, from the law row. The played scene is the
 * line in the PR body: a sitting member's month in the same place and seed.
 */
const PINNED = {
  key: "1751700",
  seed: "22a232c8ce8c09977327c98c7cdad11aabae1b8cdaa8b3974bf0a306dc975c96",
};

it("a learned law's record gives the scene its law and that it is in force", () => {
  setBookkeeping(false);
  const where = `place ${PINNED.key}, seed ${PINNED.seed}`;
  const { core } = buildBenchWorld(PINNED.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: PINNED.key,
  });
  advanceCore(core, "2025-02-04");
  const learned = [...core.durableLog.values()].find(
    (row) => row.kind === "law.effect-learned" && row.facts?.lawId,
  );
  expect(learned, `${where}: a learned law by 2025-02-04`).toBeDefined();
  expect(
    learned!.facts?.series,
    "the record carries no series",
  ).toBeUndefined();
  const { series, level } = coreAPI(core)
    .moduleState(LAWS_MODULE_ID)
    .table("laws")
    .get(String(learned!.facts?.lawId)) as unknown as {
    series: string;
    level: string;
  };
  const laws = lawHere(coreAPI(core), learned!.date, [series]);
  expect(
    laws.flatMap((law) => law.levels.map((x) => x.row?.id)),
    where,
  ).toContain(learned!.facts!.lawId);
  expect(level, where).toBeTruthy();
}, 600_000);
