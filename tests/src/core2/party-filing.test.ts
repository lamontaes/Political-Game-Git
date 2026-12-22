/**
 * Filing under a party takes membership (CTO, player-path audit finding b,
 * Oct 14, 2026): a person with no tie to the party is refused its label and
 * may file as an independent; joining the party (their views read against
 * the party's positions) lets them file under it.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { openLaws } from "../../../src/core2/modules/laws";
import { buildPopulation } from "../../../src/core2/population";
import { createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  checkEligibility,
  ELECTIONS_MODULE_ID,
  openContests,
  openElections,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { openCampaigns } from "../../../src/core2/modules/campaigns";
import {
  joinParty,
  openParties,
  partiesHere,
  partyMemberIds,
  partyTie,
} from "../../../src/core2/modules/parties";
import { openVoting } from "../../../src/core2/modules/voting";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  PARTIES_MODULE_ID,
  type TieRow,
} from "../../../src/core2/modules/parties";

const START = "2026-01-05";
// Both cases draw their place from all 56 (the owner, Sept 28, "Random
// places": "be random with it"). Seed from GOLDEN_PATH_SEED, random when
// unset; draw k plays `${seed}:${k}`, and every place passed over is named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;

describe(`filing under a party (seed ${seed})`, () => {
  // Limit, measured with the wait for the earliest local window (Dec 11):
  // the case took 34 s at Jobos, Puerto Rico (seed f7503114be88362b) and
  // 17 s at Kagman I, Northern Mariana Islands (seed f57477ad99ceb2c5); the
  // longest wait seen (Oriental, North Carolina, to 2027-05-17) took about
  // 28 s a draw. Eight long waits all passed over would take about 225 s,
  // past this 180 s; that did not happen in 24 draws.
  it("refuses a party's label without membership, takes an independent, and takes the label after joining", () => {
    // A place needs a party, a local contest still open for filing and an
    // adult outside the party; a draw without one is passed over by name.
    const passedOver: string[] = [];
    let found:
      | {
          where: string;
          core: ReturnType<typeof createLifeCore>;
          api: ReturnType<typeof coreAPI>;
          party: ReturnType<typeof partiesHere>[number];
          contest: ReturnType<typeof openContests>[number];
          outsider: NonNullable<
            ReturnType<ReturnType<typeof createLifeCore>["people"]["get"]>
          >;
        }
      | undefined;
    for (let k = 0; k < DRAWS && !found; k += 1) {
      const place = drawPlace(`${seed}:${k}`, "party-filing");
      const where = `${place.name} (${place.key}), seed ${seed}:${k}`;
      const core = createLifeCore(
        buildPopulation({
          seed: place.seed,
          placeKey: place.key,
          startedAt: START,
          minimumPeople: 300,
        }),
      );
      // The laws in force: the campaign engine reads them on the days the
      // world plays to the first filing window.
      openLaws(core);
      openOffices(core, place.seed, core.date);
      openElections(core);
      openCampaigns(core);
      openParties(core);
      openVoting(core);
      // A place whose local filing windows open after the start date has
      // nothing to file for that day; the world plays to the earliest local
      // window whose deadline hasn't passed, as a player there would wait for
      // it. A federal window open first is not waited on (it is not the
      // contest this case files for).
      const api = coreAPI(core);
      const race = (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .rows() as unknown as ContestRow[]
      )
        .filter((c) => c.level !== "federal" && c.filingDeadline >= core.date)
        .sort(
          (a, b) =>
            (a.filingOpens ?? core.date).localeCompare(
              b.filingOpens ?? core.date,
            ) ||
            a.filingDeadline.localeCompare(b.filingDeadline) ||
            a.id.localeCompare(b.id),
        )[0];
      if (!race) {
        passedOver.push(`${where}: no local contest with filing still ahead`);
        continue;
      }
      advanceToRaceFiling(core, race);
      const party = partiesHere(api)
        .filter((p) => p.side !== 0)
        .sort((a, b) => b.share - a.share)[0];
      if (!party) {
        passedOver.push(`${where}: no party to file under`);
        continue;
      }
      const contest = openContests(api).find((c) => c.id === race.id);
      if (!contest) {
        passedOver.push(
          `${where}: ${race.id} not open for filing on ${core.date}`,
        );
        continue;
      }
      const outsider = [...core.people.values()]
        .filter(
          (p) =>
            p.alive &&
            Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 30 &&
            partyTie(api, p.id)?.partyId !== party.id,
        )
        .sort((a, b) => a.id.localeCompare(b.id))[0];
      if (!outsider) {
        passedOver.push(`${where}: nobody 30 or older outside ${party.id}`);
        continue;
      }
      found = { where, core, api, party, contest, outsider };
    }
    process.stdout.write(
      `party filing: ${found?.where ?? "no place"}; passed over: ${passedOver.join("; ") || "none"}\n`,
    );
    expect(
      found,
      `no drawn place had a party, an open local contest and an outsider: ${passedOver.join("; ")}`,
    ).toBeDefined();
    const { where, core, api, party, contest, outsider } = found!;
    const before = checkEligibility(
      api,
      outsider!.id,
      contest!.id,
      party!.name,
    );
    expect(before.find((c) => c.rule === "party-member")?.met, where).toBe(
      false,
    );
    const independent = checkEligibility(api, outsider!.id, contest!.id, null);
    expect(
      independent.some((c) => c.rule === "party-member"),
      where,
    ).toBe(false);
    expect(partyMemberIds(api, party!.id), where).not.toContain(outsider!.id);
    const joined = joinParty(api, outsider!.id, party!.id);
    expect(joined.tie.partyId, where).toBe(party!.id);
    // Joining is an act: the party's membership holds them too, by the
    // membership record the roster (meetings, chair) reads.
    expect(
      core.memberships.has(`${outsider!.id}:${party!.organizationId}`),
      `${where}: membership ${outsider!.id}:${party!.organizationId}`,
    ).toBe(true);
    expect(partyMemberIds(api, party!.id), where).toContain(outsider!.id);
    expect(joined.agreement, where).toBeGreaterThanOrEqual(-1);
    expect(joined.agreement, where).toBeLessThanOrEqual(1);
    const after = checkEligibility(api, outsider!.id, contest!.id, party!.name);
    expect(after.find((c) => c.rule === "party-member")?.met, where).toBe(true);
  }, 180_000);

  // Before (Nov 16), this case waited for anyone to join a party as an act
  // in a played year at Three Rivers, and the only one who ever did was a
  // sitting state senator the voting engine named the party's stand-in
  // nominee for a statewide race nobody of that party had filed for
  // (voting.ts, fileStandingCandidates). Whether a stand-in is needed depends
  // on who files, which moves with the president's approval (#9689 opened it
  // per world), so on the Train at ce78169a nobody joined and the case went
  // red. Residents take their ties by the party rule instead, never as an
  // act. Now the player joins through the request the game's party page
  // sends (/api/party/join), in a new life at a drawn place, and the year is
  // played; everyone who joined as an act, the player among them, must be on
  // the party's roll at its end.
  // Limit: twice the slowest drawn case measured (the CTO, Dec 11, 10:48
  // AM, on #10703), nearly all of it the played year. Measured in a
  // cloud session on Dec 11: Island Park, Idaho (1640600), 405 s at seed
  // 5321c4a1218ba92e; Horine, Missouri, 53 s. Twice 405 s is 810 s.
  it("holds everyone who joined as an act in the party's membership, in a played year", async () => {
    setBookkeeping(false);
    try {
      const ask = (method: string, path: string) =>
        benchRequest(method, new URL(path, "http://bench"), {
          developer: true,
        });
      // A place needs a party the player is not already in; a draw without
      // one is passed over by name before any year is played.
      const passedOver: string[] = [];
      let where = "";
      let party: ReturnType<typeof partiesHere>[number] | undefined;
      for (let k = 0; k < DRAWS && !party; k += 1) {
        const place = drawPlace(`${seed}:${k}`, "party-join-played");
        where = `${place.name} (${place.key}), seed ${seed}:${k}`;
        const opened = await ask(
          "POST",
          `/api/newlife?${new URLSearchParams({ seed: place.seed, placeKey: place.key })}`,
        );
        expect(opened.status, where).toBe(200);
        const { core, player } = benchWorld();
        const api = coreAPI(core!);
        const held = partyTie(api, player!.personId!)?.partyId;
        party = [...partiesHere(api)]
          .sort((a, b) => a.id.localeCompare(b.id))
          .find((row) => row.id !== held);
        if (!party) passedOver.push(`${where}: no party to join`);
      }
      process.stdout.write(
        `party join: ${party ? where : "no place"}; passed over: ${passedOver.join("; ") || "none"}\n`,
      );
      expect(
        party,
        `no drawn place had a party to join: ${passedOver.join("; ")}`,
      ).toBeDefined();
      const { core, player } = benchWorld();
      const api = coreAPI(core!);
      const playerId = player!.personId!;
      const joined = await ask(
        "POST",
        `/api/party/join?${new URLSearchParams({ partyId: party!.id })}`,
      );
      expect(joined.status, where).toBe(200);
      advanceCore(core!, addDays(makeIsoDate(core!.date), 365));
      const ties = api
        .moduleState(PARTIES_MODULE_ID)
        .table("ties")
        .rows() as unknown as TieRow[];
      const joinedAsAct = ties.filter(
        (t) => t.partyId && t.reason.startsWith("joined;"),
      );
      expect(
        joinedAsAct.map((t) => t.personId),
        `${where}: the player joined ${party!.id} as an act`,
      ).toContain(playerId);
      for (const tie of joinedAsAct)
        expect(
          partyMemberIds(api, tie.partyId!),
          `${where}: ${tie.id} joined ${tie.partyId} on ${tie.since}`,
        ).toContain(tie.personId);
      process.stdout.write(
        `party join membership: ${where}; ${joinedAsAct.length} joined as an act, the player ${playerId} in ${party!.id}\n`,
      );
    } finally {
      setBookkeeping(true);
    }
  }, 810_000);
});
