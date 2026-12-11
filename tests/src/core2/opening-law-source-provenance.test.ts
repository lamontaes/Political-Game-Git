// @vitest-environment node
/** Opening law provenance (the world's own century) is read through the same law answer used by the game. */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  lawHere,
  lawChain,
  LAWS_MODULE_ID,
} from "../../../src/core2/modules/laws";
import { POLICY_QUESTIONS } from "../../../src/core2/policy-answers";
import { centuryLaw } from "../../../src/core2/modules/elections";
import type { LawRowInput } from "../../../src/core2/laws-starting";
import { coreAPI } from "../../../src/core2/state";

const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(replay, "opening-law-source-provenance");
it(`opening laws keep each jurisdiction's source: ${place.name}, replay ${replay}`, () => {
  setBookkeeping(false);
  try {
    console.log(
      JSON.stringify({
        stage: "opening",
        place: place.name,
        placeKey: place.key,
        replay,
        worldSeed: place.seed,
      }),
    );
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      placeKey: place.key,
      twoLevel: true,
    });
    const api = coreAPI(world.core);
    const rows = api
      .moduleState(LAWS_MODULE_ID)
      .table("laws")
      .rows() as unknown as LawRowInput[];
    const answers = lawHere(api);
    const checked: { id: string; source: string; cite?: unknown }[] = [];
    const state = lawChain(api).stateKey;
    for (const question of Object.keys(POLICY_QUESTIONS)) {
      for (const jurisdiction of [state, "US"]) {
        if (
          question.startsWith("us-federal-positions:") &&
          jurisdiction !== "US"
        )
          continue;
        const enacted = centuryLaw(place.seed, jurisdiction, question);
        if (enacted === undefined) continue;
        const row = rows.find(
          (r) => r.series === question && r.jurisdiction === jurisdiction,
        )!;
        expect(row, `${question}, ${jurisdiction}`).toBeDefined();
        // The opening law is what the world's century left: the session that
        // enacted it, or none.
        if (enacted) {
          expect(row.source, row.id).toContain(enacted.id);
          expect(row.terms?.centuryRecordId, row.id).toBe(enacted.id);
        } else
          expect(row.source, row.id).toBe(
            "The century's sessions: no session enacted it",
          );
        const resolved = answers.find((a) => a.series === question)!;
        expect(resolved, row.id).toBeDefined();
        // A future operative law is exposed in pending; an opening law is
        // exposed at its own level even when another law sets it aside.
        const visible =
          row.effectiveDate > api.state.date
            ? resolved.pending.find((r) => r.id === row.id)
            : resolved.levels.find((l) => l.row?.id === row.id)?.row;
        expect(visible?.source, row.id).toBe(row.source);
        checked.push({ id: row.id, source: row.source, cite: row.terms?.cite });
      }
    }
    expect(checked.length).toBeGreaterThan(0);
    console.log(
      JSON.stringify({
        place: place.name,
        placeKey: place.key,
        replay,
        worldSeed: place.seed,
        checked,
      }),
    );
  } finally {
    setBookkeeping(true);
  }
}, 120_000);
