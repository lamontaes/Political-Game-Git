/**
 * An ad or a mailing the player pays for is seen (found Dec 28: in a small
 * town in a big county, $50 of ad time was cut to the town's share of the
 * county and reached nobody). In a town drawn from all 56 where the player
 * runs for an office wider than the town, the money they chose is what is
 * spent and what they are told it reached is more than nobody, an amount too
 * small to reach anyone is not taken, and a rival's campaign turn never pays
 * for an ad nobody sees. Set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { campaignAct } from "../../../src/bench/campaign";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { createLifeCore } from "../../../src/core2/life";
import {
  campaignFor,
  campaignTurn,
  openCampaigns,
  townShareOfRace,
  unitPrice,
} from "../../../src/core2/modules/campaigns";
import {
  fileCandidacy,
  openContests,
  openElections,
} from "../../../src/core2/modules/elections";
import { openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import { openParties } from "../../../src/core2/modules/parties";
import { openPress } from "../../../src/core2/modules/press";
import { viewsModule } from "../../../src/core2/modules/views";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import { advanceToFilingOpen } from "../../support/gov-test-clock";
import { openRecord } from "../../support/open-modules";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 12;
const AD = 50_00;
const MAIL = 200_00;

/** A drawn town where a resident with the money files for an office wider than the town, by the smallest share the town has of one. */
function filedForWiderOffice() {
  const passed: string[] = [];
  for (let draw = 1; draw <= DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "ad-money-reaches-somebody");
    const where = `${place.name}, ${place.state} (${place.key}), run seed ${seed}, draw ${draw}, place seed ${place.seed}`;
    const core = createLifeCore(
      buildPopulation({
        seed: place.seed,
        placeKey: place.key,
        startedAt: "2026-01-05",
        minimumPeople: 300,
      }),
      { modules: [viewsModule] },
    ) as CoreState;
    openLaws(core);
    openOffices(core, place.seed, core.date);
    openElections(core);
    openCampaigns(core);
    openParties(core);
    openRecord(core);
    openPress(core);
    advanceToFilingOpen(core);
    const api = coreAPI(core);
    const payers = townResidentsByCash(core, api)
      .filter(
        (p) =>
          p.alive &&
          p.birthDate < "1990-01-01" &&
          p.liquidMinor > 2 * (AD + MAIL),
      )
      .slice(0, 5);
    const wider = openContests(api)
      .filter((c) => townShareOfRace(api, c.id) < 0.25)
      .sort((a, b) => townShareOfRace(api, a.id) - townShareOfRace(api, b.id));
    for (const person of payers) {
      core.playerId = person.id;
      for (const contest of wider) {
        const filed = fileCandidacy(api, {
          personId: person.id,
          contestId: contest.id,
          platform: [`${PLATFORM_QUESTIONS[0]}=1`],
        });
        if (
          filed.status !== "refused" &&
          ["petitioning", "on-ballot"].includes(filed.filing.status ?? "")
        )
          return { core, api, person, contest, id: filed.filing.id, where };
      }
    }
    passed.push(where);
  }
  throw new Error(
    `nobody could file for a wider office:\n${passed.join("\n")}`,
  );
}

it("the player's ad and mail are paid for as chosen, and somebody sees them", () => {
  const { core, api, person, contest, id, where } = filedForWiderOffice();
  const act = (kind: "contribute" | "ad" | "mail", amountMinor: number) =>
    campaignAct(core, person.id, { filingId: id, kind, amountMinor }) as {
      reached: number;
      spentMinor: number;
    };
  act("contribute", AD + MAIL + 100);

  // A cent buys no ad time, and is not taken.
  expect(act("ad", 1), `${where}: one cent`).toMatchObject({
    reached: 0,
    spentMinor: 0,
  });

  const ad = act("ad", AD);
  expect(ad.spentMinor, `${where}: the ad`).toBe(AD);
  expect(ad.reached, `${where}: the ad`).toBeGreaterThan(0);
  const kept = campaignFor(api, id).adReaches!.at(-1)!;
  expect(ad.reached, `${where}: the ad`).toBeLessThanOrEqual(
    kept.full + kept.counted,
  );

  const perPiece = unitPrice(api, "mailer-print") + unitPrice(api, "postage");
  const mail = act("mail", MAIL);
  expect(mail.reached, `${where}: the mail`).toBeGreaterThan(0);
  expect(mail.spentMinor % perPiece, where).toBe(0);
  expect(mail.spentMinor, `${where}: the mail`).toBeLessThanOrEqual(MAIL);

  // The campaign's own turn spends only the town's part of a wide race's
  // money here, and never on an ad nobody sees.
  act("contribute", AD);
  const adsBefore = campaignFor(api, id).spentByKind?.ad ?? 0;
  const seenBefore = campaignFor(api, id).adReaches!.length;
  campaignTurn(api, id, contest.electionDate);
  const spent = (campaignFor(api, id).spentByKind?.ad ?? 0) - adsBefore;
  const seen = campaignFor(api, id).adReaches!.length - seenBefore;
  expect(spent > 0, `${where}: the turn's ads were seen`).toBe(seen > 0);
  process.stdout.write(
    `AD MONEY ${where}: ${contest.title}, the town ${(100 * townShareOfRace(api, contest.id)).toFixed(3)}% of the race; ad ${ad.spentMinor} cents reached ${ad.reached}, mail ${mail.spentMinor} cents reached ${mail.reached}\n`,
  );
}, 300_000);
