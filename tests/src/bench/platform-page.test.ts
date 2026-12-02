// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { coreAPI } from "../../../src/core2/state";
import {
  ballot,
  ELECTIONS_MODULE_ID,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  campaignFor,
  contestPositions,
} from "../../../src/core2/modules/campaigns";
import { campaignDayOpen } from "../../../src/core2/campaign-day";
import { setPlatform } from "../../../src/bench/campaign";
import {
  announceForOffice,
  fileForOffice,
  localRaces,
} from "../../../src/bench/government";
import {
  buildBenchWorld,
  NoPlayerHereError,
  OPENING_WARMUP_DAYS,
} from "../../../src/bench/world";

// The player's platform (owner, Dec 1): Announce leaves it empty and the Platform page sets it.
// Run now, file on the date (owner, Nov 17, after playing v0.113.0): "From
// day one the player can announce for a coming race, form a campaign
// committee, raise money and gather petition signatures. The official filing
// happens in the real window, and the year between is the campaign." A new
// life in a drawn place announces for its own race on day one, campaigns
// before the window, and files in the window with what it gathered.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;

type Race = {
  contestId: string;
  title: string;
  bar: string | null;
  mayAnnounce: boolean;
  announced: boolean;
  playerMayFile: boolean;
  filingOpens: string | null;
};

function opening() {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw++) {
    const place = drawPlace(
      draw === 0 ? seed : `${seed}:${draw}`,
      "platform-page",
    );
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let core;
    try {
      ({ core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        warmUpDays: OPENING_WARMUP_DAYS,
      }));
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passed.push(`${where}: no player can live here`);
      continue;
    }
    const races = (localRaces(core) as unknown as { races: Race[] }).races;
    const race = races.find((r) => r.mayAnnounce);
    if (race) return { core, race, where, passed };
    passed.push(
      `${where} on ${core.date}: no race to announce for (${races
        .map((r) => `${r.title}: ${r.bar ?? "open"}`)
        .join("; ")})`,
    );
  }
  throw new Error(
    `No drawn place had a race to announce for (seed ${seed}):\n${passed.join("\n")}`,
  );
}

describe("the player's platform", () => {
  it("is empty after Announce, set only through the Platform page, and kept through filing", () => {
    const { core, race, where, passed } = opening();
    process.stdout.write(
      `platform-page (GOLDEN_PATH_SEED=${seed}): ${where}, ${race.title}; passed over: ${passed.join(" | ") || "none"}\n`,
    );
    const api = coreAPI(core);
    const playerId = core.playerId!;
    const contest = api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .get(race.contestId) as unknown as ContestRow;
    const made = announceForOffice(core, playerId, race.contestId);
    expect(made.status, `${where}: ${JSON.stringify(made)}`).toBe("announced");
    const filingId = (made as { filing: FilingRow }).filing.id;
    const filing = () =>
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("filings")
        .get(filingId) as unknown as FilingRow;

    // Announce filled in nothing, on the filing or the campaign.
    expect(filing().platform, where).toEqual([]);
    expect(campaignFor(api, filingId).platform, where).toEqual([]);

    // So the event is out of reach until stands are chosen.
    const stands = contestPositions(api, contest);
    expect(
      stands.length,
      `${where}: the seat takes up no question`,
    ).toBeGreaterThan(1);
    const eventOpen = () =>
      campaignDayOpen(api, filingId).find((c) => c.kind === "event")?.available;
    expect(eventOpen(), `${where}: an event with no stands`).toBe(false);

    // The page sets one stand: the campaign and the filing carry it together.
    const [first, second] = stands as [string, string];
    setPlatform(core, playerId, { filingId, question: first, position: 1 });
    expect(campaignFor(api, filingId).platform, where).toEqual([
      { question: first, position: 1 },
    ]);
    expect(filing().platform, where).toEqual([`${first}=1`]);
    expect(campaignFor(api, filingId).platformShares?.[first], where).toBe(1);
    // A second stand, against; the first changed sides.
    setPlatform(core, playerId, { filingId, question: second, position: -1 });
    setPlatform(core, playerId, { filingId, question: first, position: -1 });
    expect(
      Object.fromEntries(
        campaignFor(api, filingId).platform.map((s) => [
          s.question,
          s.position,
        ]),
      ),
      where,
    ).toEqual({ [first]: -1, [second]: -1 });
    expect([...filing().platform].sort(), where).toEqual(
      [`${first}=-1`, `${second}=-1`].sort(),
    );
    // Taking one off leaves the other.
    setPlatform(core, playerId, { filingId, question: second, position: 0 });
    expect(filing().platform, where).toEqual([`${first}=-1`]);
    // A question the seat does not take up is refused; so is another's campaign.
    expect(() =>
      setPlatform(core, playerId, {
        filingId,
        question: "not-a-question",
        position: 1,
      }),
    ).toThrow();
    expect(() =>
      setPlatform(core, "person:someone-else", {
        filingId,
        question: first,
        position: 1,
      }),
    ).toThrow();

    // The window opens and the player files with nothing handed in: the stands set stay.
    advanceToRaceFiling(core, contest);
    const filed = fileForOffice(core, playerId, race.contestId);
    expect(filed.status, `${where}: ${JSON.stringify(filed)}`).not.toBe(
      "refused",
    );
    expect(filing().platform, where).toEqual([`${first}=-1`]);
    expect(campaignFor(api, filingId).platform, where).toEqual([
      { question: first, position: -1 },
    ]);
    // Voting reads the campaign's stands: the ballot's candidate facts take them from it.
    expect(
      ballot(api, race.contestId).some((f) => f.id === filingId) ||
        filing().status === "petitioning",
      where,
    ).toBe(true);
  }, 900_000);
});
