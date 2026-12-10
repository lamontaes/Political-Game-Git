import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  allContests,
  checkEligibility,
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  petitionOf,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import { advanceToRaceFiling } from "../../support/gov-test-clock";

// Where the law asks no signatures, the clerk takes the filing at the counter
// and checks nothing (E12, Dec 4: a played Journal said "my petition for
// Council member went through a check: 0 good names, 0 needed", Whitehall, and
// the check went to the press as a story). A check is a record only when
// there was a petition to check. The test draws places by waiting for a town
// race whose clerk asks no signatures, files a resident, and reads the public
// record. It names every place it passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 12;

it(`a filing that needs no petition leaves no petition check (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `petition-none-asked:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const race = allContests(api)
      .filter((c: ContestRow) => !c.special && c.filingOpens)
      .sort((a, b) => a.filingOpens!.localeCompare(b.filingOpens!))[0];
    if (!race) {
      passedOver.push(`${where} (no race)`);
      continue;
    }
    advanceToRaceFiling(core, race);
    const town = core.people.get(core.playerId!)?.placeId;
    const resident = [...core.people.values()]
      .filter(
        (p) =>
          p.alive &&
          p.placeId === town &&
          !checkEligibility(api, p.id, race.id, null).some((c) => !c.met),
      )
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (!resident) {
      passedOver.push(`${where} (no resident who may file)`);
      continue;
    }
    const result = fileCandidacy(api, {
      personId: resident.id,
      contestId: race.id,
      platform: [],
    });
    if (!["petitioning", "on-ballot"].includes(result.status ?? "")) {
      passedOver.push(`${where} (the clerk did not take the filing)`);
      continue;
    }
    const filing = api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .get(result.filing.id) as unknown as FilingRow;
    const petition = petitionOf(api, filing.id);
    if (!petition || petition.needed !== 0) {
      passedOver.push(
        `${where} (the law asks ${petition?.needed ?? "no"} signatures)`,
      );
      continue;
    }
    const checks = [...core.durableLog.values()].filter(
      (e) =>
        (e as { kind?: string }).kind === "petition-checked" &&
        (e as { facts?: { filingId?: string } }).facts?.filingId === filing.id,
    );
    expect(
      checks.map((e) => (e as { id: string }).id),
      `${where}: ${filing.id} asked no signatures, so no check was kept`,
    ).toEqual([]);
    expect(filing.status, `${where}: the clerk took it at the counter`).toBe(
      "on-ballot",
    );
    process.stdout.write(
      `petition-none-asked: ${where}; ${filing.id} on the ballot with no petition check; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place gave a filing with no petition (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}, 600_000);
