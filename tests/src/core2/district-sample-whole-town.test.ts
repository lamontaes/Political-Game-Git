/**
 * The rest of a district is counted from the town's own adults, met or not.
 * Knocking on doors fills counted households in as named people; that must
 * not take them out of the sample, or the harder a campaign works, the fewer
 * people are left to stand for everyone else and the result hangs on chance.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  countPlaces,
  townEngagementCenter,
} from "../../../src/core2/electorate";
import { gameStartDate } from "../../../src/core2/game-start";
import { campaignParameter } from "../../../src/core2/campaign-data";
import { closenessBetween } from "../../../src/core2/closeness";
import {
  CAMPAIGNS_MODULE_ID,
  knockDoors,
  pledgesOf,
} from "../../../src/core2/modules/campaigns";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import {
  countedHabit,
  countedVoters,
  electorateSample,
  turnoutReasons,
  weeklyWorkOf,
} from "../../../src/core2/modules/voting";
import { countedEngagement } from "../../../src/core2/modules/views";
import { readinessOf } from "../../../src/core2/turnout";
import { coreAPI } from "../../../src/core2/state";
import { advanceToFilingOpen } from "../../support/gov-test-clock";

/**
 * In a town the game keeps as a sample, each counted household stands for
 * several real ones, and a met one hands all but its own to its neighbors.
 */
it.each([
  ["every household is on record", undefined],
  ["each household stands for five", 5],
] as const)(
  "people met at their doors still stand for the rest of the district where %s",
  (_, countScale) => {
    const seed =
      process.env.GOLDEN_PATH_SEED ||
      process.env.DISTRICT_SAMPLE_SEED ||
      randomBytes(8).toString("hex");
    const passedOver: string[] = [];
    for (let draw = 0; draw < 6; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "district-sample");
      const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
      setBookkeeping(false);
      const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        playerBirthDate: "1980-06-01",
        ...(countScale ? { countScale } : {}),
      });
      advanceToFilingOpen(core);
      const api = coreAPI(core);
      let filingId: string | null = null;
      let contestId = "";
      for (const contest of openContests(api)) {
        const result = fileCandidacy(api, {
          personId: playerId,
          contestId: contest.id,
          platform: [],
        });
        if (result.status !== "refused") {
          filingId = result.filing.id;
          contestId = contest.id;
          break;
        }
      }
      if (!filingId) {
        passedOver.push(`${where}: no race took the filing`);
        continue;
      }
      // The sample is kept by the day and the cost of voting: asking at another
      // cost first makes the next reading a fresh one.
      const read = () => {
        electorateSample(api, core.date, 1);
        return electorateSample(api, core.date, 0);
      };
      const before = read();
      // Each stands at the interest in politics their own record opened with. Read
      // at their group's average instead, they are all lukewarm, and far fewer
      // votes are cast outside the town than people like them cast in it.
      const unread = new Map(
        countedVoters(api).map((v) => [
          v.id,
          {
            interest: countedEngagement(api, v),
            without: turnoutReasons(
              api,
              v,
              v.weeklyMinutes + (v.awayMinutes ?? 0),
              0,
              false,
              null,
            ),
            habit: countedHabit(api, v, core.date),
          },
        ]),
      );
      const own = before.filter((v) => unread.has(v.id));
      if (!own.length) {
        passedOver.push(`${where}: every adult was already met`);
        continue;
      }
      expect(
        new Set(own.map((v) => unread.get(v.id)!.interest)).size,
        `${where}: how closely they follow politics`,
      ).toBeGreaterThan(own.length / 2);
      for (const v of own) {
        const { interest, without, habit } = unread.get(v.id)!;
        expect(
          v.readiness -
            readinessOf({
              duty: without.duty,
              reach: 0,
              habit,
              cost: without.cost,
            }),
          `${where}: what ${v.id}'s interest adds`,
        ).toBeCloseTo(
          campaignParameter("turnoutEngagementWeight") *
            (interest - townEngagementCenter(core)),
          9,
        );
      }
      const awayBefore = new Map(
        countedVoters(api).map((v) => [v.id, v.awayMinutes ?? 0]),
      );
      const hoursBefore = new Map(
        countedVoters(api).map((v) => [v.id, v.weeklyMinutes]),
      );
      const met = new Set(core.people.keys());
      const opened = new Map(countedVoters(api).map((v) => [v.id, v.weight]));
      knockDoors(api, {
        filingId,
        canvasserId: playerId,
        hours: 6,
        fillCounted: 60,
      });
      const after = read();
      const inSample = new Set(before.map((v) => v.id));
      const filledIn = [...core.people.keys()].filter(
        (id) => !met.has(id) && inSample.has(id),
      );
      if (!filledIn.length) {
        passedOver.push(`${where}: no counted voter was met`);
        continue;
      }

      // Nobody is a part of a person. A home that was lost since the opening
      // stands for that one home, so the case asked for is that some of those
      // met had stood for several.
      for (const id of filledIn)
        expect(
          opened.get(id),
          `${where}: ${id} as counted`,
        ).toBeGreaterThanOrEqual(1);
      const several = filledIn.filter((id) => opened.get(id)! > 1).length;
      if (countScale && !several) {
        passedOver.push(`${where}: nobody met had stood for several`);
        continue;
      }
      expect(new Set(after.map((v) => v.id)), where).toEqual(inSample);
      expect(after.length, `${where}: someone stands twice`).toBe(
        before.length,
      );
      // Meeting someone changes nothing about how they stand for others: not
      // their readiness to vote, nor what passed at the door. What the meeting
      // does settle is whose work away from town it is: the counted records
      // share it out between the members free to do it, and the filled-in one
      // gives a week of it to a member by name
      // (SG-GOV-met-away-worker-whole-week). Only those who held a share may
      // read differently.
      const settled = new Set(
        before.map((v) => v.id).filter((id) => (awayBefore.get(id) ?? 0) > 0),
      );
      for (const id of filledIn)
        if (!settled.has(id))
          expect(weeklyWorkOf(core, id), `${where}: ${id}'s hours`).toBe(
            hoursBefore.get(id),
          );
      if (filledIn.every((id) => settled.has(id))) {
        passedOver.push(`${where}: everyone met is in a home with work away`);
        continue;
      }
      // Nor where they stand on the lean order, whoever they are.
      expect(
        after.map((v) => v.id),
        where,
      ).toEqual(before.map((v) => v.id));
      for (const [i, v] of after.entries()) {
        expect(v.rank, `${where}: ${v.id}'s place`).toBeCloseTo(
          before[i]!.rank,
          9,
        );
        expect(v.weight, `${where}: ${v.id} stands for`).toBeCloseTo(
          before[i]!.weight,
          9,
        );
      }
      const stand = (sample: typeof before) =>
        Object.fromEntries(
          sample
            .filter((v) => !settled.has(v.id))
            .map((v) => [v.id, [v.readiness, v.incumbentLean]]),
        );
      expect(stand(after), where).toEqual(stand(before));

      // A yes at the door and a friendship with a candidate are this town's: the
      // people given them stand for everyone else exactly as they did.
      for (const id of filledIn) {
        api.meet(id, playerId, {
          placeId: core.people.get(id)!.householdId,
          sourceId: `test:${id}`,
          cause: "neighbors",
          hours: 40,
        });
        api
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("pledges")
          .put({
            id: `${id}|${contestId}|${playerId}`,
            voterId: id,
            candidateId: playerId,
            contestId,
            date: core.date,
            canvasserId: playerId,
            causeId: null,
            firmness: 1,
          });
        expect(pledgesOf(api, id).length, `${where}: ${id}`).toBeGreaterThan(0);
        expect(
          closenessBetween(core, id, playerId),
          `${where}: ${id}`,
        ).toBeGreaterThan(0);
      }
      expect(read(), `${where}: a yes or a friendship carried`).toEqual(after);

      // What a place counted from afar makes of it, with no candidate campaigning.
      const cast = (sample: typeof before) =>
        countPlaces(
          sample,
          [
            {
              id: "afar",
              name: "afar",
              eligible: 50_000,
              rightShare: 0.5,
              votes2024: 0,
              source: "test",
            },
          ],
          [1, -1].map((side) => ({
            id: String(side),
            side,
            isIncumbent: false,
            standing: 0,
            localStanding: 0,
            recognition: 0,
            platform: [],
          })),
        ).cast;
      process.stdout.write(
        `district sample: ${where}; ${filledIn.length} of ${before.length} voters met at the door, ${several} of them having stood for several, ${settled.size} in a household with work away from town; votes cast afar ${cast(before)}, then ${cast(after)}; passed over: ${passedOver.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `seed ${seed}: no drawn place had a counted voter met at a door: ${passedOver.join("; ")}`,
    );
  },
  600_000,
);
