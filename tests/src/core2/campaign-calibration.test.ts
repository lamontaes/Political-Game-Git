/**
 * Campaign calibration (CTO, Oct 12, from OPUS-PLAY's runs): checks on totals
 * against field rates, never dice. In a two-level town, a candidate's doors
 * are reported beside the field band (about a quarter to a third of the
 * households knocked open, filling in the counted ones that do), not checked
 * against it: a real band is reported, never a pass or fail line (owner,
 * Nov 8), and a town whose openers are older opens more doors by the door
 * rule's own age lean. A walk that opens no door at all fails. A small share
 * of acquaintances volunteer, and a speech on a question few care about moves
 * few listeners.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { govReport } from "../../../scripts/core2/gov-test-report";
import { buildPopulation } from "../../../src/core2/population";
import { createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { collapseToTwoLevels } from "../../../src/core2/residents";
import { openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  fileCandidacy,
  openContests,
  openElections,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  askForDonation,
  askToVolunteer,
  campaignFor,
  commissionPoll,
  giveSpeech,
  knockDoors,
  openCampaigns,
} from "../../../src/core2/modules/campaigns";
import { personStance } from "../../../src/core2/campaign-views";
import {
  campaignParameter,
  PLATFORM_QUESTIONS,
} from "../../../src/core2/campaign-data";
import {
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../../../src/core2/place-lookup";
import { advanceToFilingOpen } from "../../support/gov-test-clock";

const START = "2026-01-05";
const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`calibration:${Date.now()}`).digest("hex");
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}
const states = [...corePlaceStateIdentities()]
  .map((s) => s.jurisdictionKey)
  .filter((k) => !["US-AS", "US-GU", "US-MP", "US-VI"].includes(k))
  .sort();

describe("campaign calibration on totals", () => {
  it("doors, volunteers and a niche speech land near field rates", () => {
    let report: Record<string, unknown> | null = null;
    const passedOver: string[] = [];
    for (let attempt = 0; attempt < 6 && !report; attempt += 1) {
      const state = pick(states, `state:${attempt}`);
      const places = [
        ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
          stateJurisdictionKey: state,
          scope: "locality",
        }),
      ].sort((a, b) => a.key.localeCompare(b.key));
      const key = pick(places, `place:${attempt}`).key;
      const full = buildPopulation({
        seed,
        placeKey: key,
        startedAt: START,
        minimumPeople: 400,
      });
      const adults = [...full.people]
        .filter((p) => 2026 - Number(p.birthDate.slice(0, 4)) >= 30)
        .sort(
          (a, b) =>
            b.knownIds.length - a.knownIds.length || a.id.localeCompare(b.id),
        );
      const player = adults[0]!;
      const core = createLifeCore(
        collapseToTwoLevels({ ...full, playerId: player.id }),
      );
      openLaws(core);
      openOffices(core, seed, core.date);
      openElections(core);
      openCampaigns(core);
      // A place whose filing windows open after the start date has nothing
      // to file for that day; the world plays to the first one, as a player
      // there would wait for it.
      advanceToFilingOpen(core);
      const api = coreAPI(core);
      let filing: FilingRow | null = null;
      for (const contest of openContests(api)) {
        const r = fileCandidacy(api, {
          personId: player.id,
          contestId: contest.id,
          platform: [],
          party: null,
        });
        if (r.status === "refused") continue;
        filing = r.filing;
        break;
      }
      if (!filing) {
        passedOver.push(
          `${state} ${key}: no contest ${player.id} could file for`,
        );
        continue;
      }
      const namedBefore = core.people.size;
      const met = knockDoors(api, {
        filingId: filing.id,
        canvasserId: player.id,
        // About 180 doors: a few dozen leaves the contact rate within chance of
        // the 15% floor in a town that answers at the field rate.
        hours: 12,
      });
      const knocked = campaignFor(api, filing.id).doorsKnockedCount ?? 0;
      const contact = met.length / Math.max(1, knocked);
      const filled = core.people.size - namedBefore;
      const known = [...(core.people.get(player.id)?.knownIds ?? [])].filter(
        (id) => core.people.has(id),
      );
      const volunteers = known.filter((id) =>
        askToVolunteer(api, filing!.id, id),
      ).length;
      // A question few people care about: the weakest left-right split.
      const niche = [...PLATFORM_QUESTIONS].sort(
        (a, b) =>
          Math.abs(personStance(1, a)) - Math.abs(personStance(1, b)) ||
          a.localeCompare(b),
      )[0]!;
      const heard = giveSpeech(api, {
        filingId: filing.id,
        venue: "town-hall",
        statements: [{ question: niche, position: 1 }],
      });
      const moved = heard.filter(
        (c) => Math.abs(c.warmthAfter - c.warmthBefore) > 0.05,
      );
      // A poll: paid per completed interview from the campaign's money,
      // reaching the counted residents too.
      for (const id of [...core.people.keys()].sort())
        askForDonation(api, filing.id, id);
      const spentBefore = campaignFor(api, filing.id).spentMinor;
      const poll = commissionPoll(api, { filingId: filing.id, sampleSize: 40 });
      expect(campaignFor(api, filing.id).spentMinor - spentBefore).toBe(
        poll.contacted * campaignParameter("pollCostPerInterviewMinor"),
      );
      const countedRespondents = poll.respondentIds.filter(
        (id) => !core.people.has(id),
      ).length;
      report = {
        seed,
        poll: {
          contacted: poll.contacted,
          counted: countedRespondents,
          answers: poll.answers,
        },
        state,
        place: key,
        knocked,
        contacts: met.length,
        contact: Math.round(contact * 100) / 100,
        filledInAtDoor: filled,
        acquaintances: known.length,
        volunteers,
        niche,
        listeners: heard.length,
        movedMuch: moved.length,
      };
      expect(knocked, `${state} ${key}`).toBeGreaterThan(10);
      expect(
        met.length,
        `${state} ${key} ${seed}: a walk opened no door`,
      ).toBeGreaterThan(0);
      // The doors' rate is reported beside the field band, not checked.
      process.stdout.write(
        `doors in ${state} ${key}, seed ${seed}, filed on ${core.date}: ${met.length} of ${knocked} knocked opened, contact ${contact.toFixed(3)}, field band about 0.25 to 0.33 (a quarter to a third); passed over: ${passedOver.join("; ") || "none"}\n`,
      );
      // The top of the measured range across places (31% of acquaintances,
      // volunteerThreshold) plus two standard errors of a sample this size:
      // a dozen acquaintances can't tell 31% from 45% apart by chance.
      if (known.length >= 10) {
        const top = 0.31;
        expect(
          volunteers / known.length,
          `${state} ${key} ${seed} volunteers (${volunteers} of ${known.length})`,
        ).toBeLessThan(top + 2 * Math.sqrt((top * (1 - top)) / known.length));
      }
      if (heard.length >= 10)
        expect(
          moved.length / heard.length,
          `${state} ${key} niche speech`,
        ).toBeLessThan(0.5);
    }
    expect(
      report,
      `no town to campaign in; passed over: ${passedOver.join("; ")}`,
    ).not.toBeNull();
    govReport("campaign-calibration", JSON.stringify(report));
  });
});
