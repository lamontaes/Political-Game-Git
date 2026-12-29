/**
 * A campaign day for the player: a handful of choices read from the records,
 * each run through the campaign engine's own act (owner ruling, Oct 14), in a
 * random place drawn from all 56.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildPopulation } from "../../../src/core2/population";
import { createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { setJournalTrace } from "../../../src/core2/journal-state";
import type { CoreState } from "../../../src/core2/types";
import { lawChain, openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  fileCandidacy,
  atLargeGroup,
  openContests,
  openElections,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  CAMPAIGN_MONEY_KINDS,
  campaignFor,
  contributeOwnMoney,
  doorsKnockedOf,
  donorReason,
  giftBudget,
  giftOf,
  impressionOf,
  openCampaigns,
  reachablePeople,
  type CauseRow,
} from "../../../src/core2/modules/campaigns";
import {
  MEETINGS_MODULE_ID,
  meetingParameter,
  openMeetings,
  townHallDrives,
  townHallQuestionPlan,
  type TownHallRow,
} from "../../../src/core2/modules/meetings";
import { personLean } from "../../../src/core2/campaign-views";
import {
  campaignParameter,
  PLATFORM_QUESTIONS,
  type Stance,
} from "../../../src/core2/campaign-data";
import type { ModuleRow } from "../../../src/core2/module-data";
import { openParties } from "../../../src/core2/modules/parties";
import { openPress } from "../../../src/core2/modules/press";
import { viewOn, viewsModule } from "../../../src/core2/modules/views";
import {
  campaignDayChoices,
  takeCampaignDayChoice,
  whyNotToday,
} from "../../../src/core2/campaign-day";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";
import { advanceToFilingOpen } from "../../support/gov-test-clock";
import { openRecord } from "../../support/open-modules";

const START = "2026-01-05";
const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`campaign-day:${Date.now()}`).digest("hex");

function setupAt(
  drawSeed: string,
  options: { meetings?: boolean; local?: boolean; bare?: boolean } = {},
) {
  const place = drawPlace(drawSeed, "campaign-day");
  const core = createLifeCore(
    buildPopulation({
      seed: place.seed,
      placeKey: place.key,
      startedAt: START,
      minimumPeople: 300,
    }),
    { modules: [viewsModule] },
  );
  openLaws(core);
  openOffices(core, place.seed, core.date);
  openElections(core);
  openCampaigns(core);
  openParties(core);
  openRecord(core);
  openPress(core);
  if (options.meetings) openMeetings(core);
  const api = coreAPI(core);
  // Every race opens its filing on its own real day, and most places have none
  // open on the start date: move to the first day one is open here, as a
  // player would wait, instead of building another place (each build costs
  // seconds, and eight in a row ran past the test's 30-second limit).
  if (!options.bare) advanceToFilingOpen(core);
  const where = `${place.name}, ${place.state} (${place.key}), run seed ${runSeed}, draw seed ${drawSeed}, place seed ${place.seed}`;
  // The player is the wealthiest adult old enough to file for something
  // (for a town or county race, one who lives in the town).
  const town = lawChain(api).townPlaceId;
  const adults = townResidentsByCash(core, coreAPI(core)).filter(
    (p) =>
      p.alive &&
      Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35 &&
      (!options.local || p.placeId === town),
  );
  let filing: FilingRow | null = null;
  for (const candidate of options.bare
    ? []
    : adults.slice(0, options.local ? 30 : 5)) {
    core.playerId = candidate.id;
    for (const contest of openContests(api)) {
      // A town or county race, where a forum is held (never state or federal).
      if (
        options.local &&
        (contest.level === "state" || contest.level === "federal")
      )
        continue;
      const filed = fileCandidacy(api, {
        personId: candidate.id,
        contestId: contest.id,
        platform: [],
      });
      if (
        filed.status !== "refused" &&
        ["petitioning", "on-ballot"].includes(filed.filing.status ?? "")
      ) {
        filing = filed.filing;
        break;
      }
    }
    if (filing) break;
  }
  const drew = `${place.name}, ${place.state} (${place.key}), draw seed ${drawSeed}`;
  return { core: core as CoreState, api, filing, where, drew };
}

interface CampaignPayment {
  readonly kind: string;
  readonly id: string;
  readonly postings: readonly {
    readonly accountId: string;
    readonly deltaMinor: number;
  }[];
}

/** The campaign payments the journal posts while `act` runs: each one's source and postings. */
function campaignPayments<T>(act: () => T): [T, CampaignPayment[]] {
  const payments: CampaignPayment[] = [];
  setJournalTrace((input) => {
    if (CAMPAIGN_MONEY_KINDS.includes(input.sourceRef.kind))
      payments.push({ ...input.sourceRef, postings: input.postings });
  });
  try {
    return [act(), payments];
  } finally {
    setJournalTrace(null);
  }
}

/** How many places setup draws (seed, seed:1, ...) before it gives up. */
const DRAWS = 12;

/**
 * A drawn place can hold no race the player may enter (a forum is held only
 * for a town or county race; an island area's village has only
 * territory-wide offices, and elsewhere no town or county race may take any
 * of the wealthiest local adults), so the run seed is redrawn (seed, seed:1,
 * ...) from all 56 until the player can file, as seat-leavings does; the
 * place and draw seed used are named, and when no draw files, every place
 * tried is.
 */
function setup(options: { meetings?: boolean; local?: boolean } = {}) {
  const tried: string[] = [];
  for (let redraw = 0; ; redraw += 1) {
    const drawSeed = redraw ? `${runSeed}:${redraw}` : runSeed;
    const { drew, ...drawn } = setupAt(drawSeed, options);
    if (drawn.filing)
      return tried.length
        ? {
            ...drawn,
            where: `${drawn.where}; redrawn after ${tried.join("; ")}`,
          }
        : drawn;
    tried.push(drew);
    if (redraw === DRAWS - 1)
      return { ...drawn, where: `every place tried: ${tried.join("; ")}` };
  }
}

describe("a campaign day", () => {
  it("offers a handful of record-read choices and runs them through the engine", () => {
    const { core, api, filing, where } = setup();
    expect(
      filing,
      `the player could file for nothing: ${where}`,
    ).not.toBeNull();
    const id = filing!.id;

    const choices = campaignDayChoices(api, id);
    expect(
      choices.map((c) => c.kind),
      where,
    ).toEqual([
      "canvass",
      "event",
      "forum",
      "interview",
      "raise-money",
      "donor-meeting",
      "rest",
    ]);
    const by = (kind: string) => choices.find((c) => c.kind === kind)!;
    expect(by("rest").available, where).toBe(true);
    expect(by("canvass").available, `doors left: ${where}`).toBe(true);

    // An event needs the venue's price in the campaign's account.
    const event = by("event");
    if (event.kind !== "event") throw new Error("event first");
    expect(event.facts.cashMinor, where).toBe(0);
    expect(event.available, `event without money: ${where}`).toBe(false);
    expect(() => takeCampaignDayChoice(api, id, "event"), where).toThrow();

    // Canvass: doors knocked and people reached.
    const canvass = by("canvass");
    if (canvass.kind !== "canvass") throw new Error("canvass first");
    const result = takeCampaignDayChoice(api, id, "canvass");
    expect(result.doorsKnocked, `doors knocked: ${where}`).toBeGreaterThan(0);
    expect(doorsKnockedOf(api, id).length, where).toBe(result.doorsKnocked);
    expect(campaignFor(api, id).doorsKnockedCount, where).toBe(
      result.doorsKnocked,
    );
    expect(result.causeIds.length, `people reached: ${where}`).toBeGreaterThan(
      0,
    );
    const after = campaignDayChoices(api, id).find(
      (c) => c.kind === "canvass",
    )!;
    if (after.kind !== "canvass") throw new Error("canvass first");
    expect(after.facts.doorsKnocked, where).toBe(result.doorsKnocked);
    expect(after.facts.doorsLeft, where).toBeLessThan(canvass.facts.doorsLeft);

    // Raise money: gifts land on the journal through the engine.
    const raised: string[] = [];
    let total = 0;
    const [, payments] = campaignPayments(() => {
      for (let session = 0; session < 6; session += 1) {
        const ask = campaignDayChoices(api, id).find(
          (c) => c.kind === "raise-money",
        )!;
        if (!ask.available) break;
        const got = takeCampaignDayChoice(api, id, "raise-money");
        raised.push(...got.giftIds);
        total += got.raisedMinor;
        // More people meet the candidate; they become reachable.
        if (total > 0) break;
        if (canvassLeft(api, id)) takeCampaignDayChoice(api, id, "canvass");
      }
    });
    // A reachable adult with something to give from (the month's income
    // after the bills, or savings beyond their cushion) can give; where
    // nobody does, the asks rightly raise nothing and the rest of this day
    // (which needs the committee's cash) has nothing to run.
    const canGive = reachablePeople(api, campaignFor(api, id)).filter((pid) => {
      const p = core.people.get(pid);
      if (!p) return false;
      const budget = giftBudget(api, p);
      return (
        p.alive &&
        p.tier !== "husk" &&
        Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 18 &&
        p.liquidMinor > 0 &&
        (budget.discretionaryMinor > 0 || budget.savingsMinor > 0) &&
        // Giving is the donor's own choice: only someone whose reasons for
        // this candidate are above zero would give.
        donorReason(api, id, pid) > 0
      );
    });
    if (!canGive.length) {
      expect(
        total,
        `nobody reachable has anything to give from: ${where}`,
      ).toBe(0);
      return;
    }
    expect(
      total,
      `money raised from reachable people (${canGive.length} could give): ${where}`,
    ).toBeGreaterThan(0);
    const campaign = campaignFor(api, id);
    expect(campaign.raisedMinor, where).toBe(total);
    for (const giftId of raised) {
      const donor = giftId.split("|")[1]!;
      expect(giftOf(api, id, donor)?.totalMinor ?? 0, where).toBeGreaterThan(0);
    }
    // Each gift is one entry on the cash journal, into the committee's
    // cash, and the committee's cash holds them all.
    const donations = payments.filter((r) => r.kind === "campaigns:donation");
    expect(donations.length, `donations on the journal: ${where}`).toBe(
      raised.length,
    );
    expect(
      donations
        .flatMap((r) => r.postings)
        .filter(
          (p) => p.accountId === `cash:${campaign.organizationId}:residual`,
        )
        .reduce((sum, p) => sum + p.deltaMinor, 0),
      `donations into the committee's cash: ${where}`,
    ).toBe(total);
    expect(
      core.organizations.get(campaign.organizationId)?.liquidMinor,
      where,
    ).toBe(total);

    // With the venue paid for, the event is offered and runs.
    const cash =
      core.organizations.get(campaign.organizationId)?.liquidMinor ?? 0;
    const eventNow = campaignDayChoices(api, id).find(
      (c) => c.kind === "event",
    )!;
    if (eventNow.kind !== "event") throw new Error("event first");
    expect(eventNow.facts.cashMinor, where).toBe(cash);
    if (eventNow.available) {
      const held = takeCampaignDayChoice(api, id, "event");
      expect(held.eventMoneyId, where).not.toBeNull();
      expect(campaignFor(api, id).spentMinor, where).toBe(
        eventNow.facts.venuePriceMinor,
      );
    }

    // Rest is always there and writes nothing.
    const rest = takeCampaignDayChoice(api, id, "rest");
    expect(rest.causeIds.length + rest.giftIds.length, where).toBe(0);
  });

  /** Up to `count` other residents file in `contestId`, each known to the player; their ids and filings. */
  function fileRivals(
    core: CoreState,
    api: ReturnType<typeof coreAPI>,
    playerId: string,
    contestId: string,
    count: number,
    skip: readonly string[] = [],
  ): FilingRow[] {
    const rivals: FilingRow[] = [];
    for (const p of [...core.people.values()]
      .filter(
        (q) =>
          q.alive &&
          q.id !== playerId &&
          !skip.includes(q.id) &&
          q.tier !== "husk" &&
          Number(START.slice(0, 4)) - Number(q.birthDate.slice(0, 4)) >= 35,
      )
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, 120)) {
      const filed = fileCandidacy(api, {
        personId: p.id,
        contestId,
        platform: [],
      });
      if (filed.status !== "refused") {
        rivals.push(filed.filing);
        core.people.get(playerId)?.knownIds.add(p.id);
      }
      if (rivals.length === count) break;
    }
    return rivals;
  }

  /** A drawn place where the player can file, from a fixed seed (seed, seed:1, ...), as `setup` redraws. */
  const setupFrom = (seed: string) => {
    for (let redraw = 0; ; redraw += 1) {
      const drawSeed = redraw ? `${seed}:${redraw}` : seed;
      console.log(`rival call list: draw seed ${drawSeed}`);
      const drawn = setupAt(drawSeed, { local: true });
      if (drawn.filing || redraw === DRAWS - 1) return drawn;
    }
  };

  for (const seed of ["aaa111", "bbb222"]) {
    it(`never calls a rival in the same race, or the rival's household, for money, and a rival's list never reaches the player (seed ${seed})`, () => {
      const { core, api, filing, where } = setupFrom(seed);
      expect(
        filing,
        `the player could file for nothing: ${where}`,
      ).not.toBeNull();
      const id = filing!.id;
      const playerId = filing!.personId;
      const rivals = fileRivals(core, api, playerId, filing!.contestId, 2);
      expect(
        rivals.length,
        `nobody else could file in the race: ${where}`,
      ).toBeGreaterThan(0);
      const rivalIds = rivals.map((f) => f.personId);
      // The rival's spouse or housemate, who is also someone the player knows.
      const rivalHome = core.households.get(
        core.people.get(rivalIds[0]!)!.householdId,
      )!;
      const housemates = rivalHome.memberIds.filter(
        (m) => m !== rivalIds[0] && m !== playerId,
      );
      for (const m of housemates) core.people.get(playerId)!.knownIds.add(m);
      core.people.get(rivalIds[0]!)!.knownIds.add(playerId);
      const list = reachablePeople(api, campaignFor(api, id));
      for (const r of [...rivalIds, ...housemates])
        expect(
          list,
          `a rival or their household is on the player's list: ${where}`,
        ).not.toContain(r);
      expect(
        reachablePeople(api, campaignFor(api, rivals[0]!.id)),
        `the player is on a rival's list: ${where}`,
      ).not.toContain(playerId);
      let asked = 0;
      for (let session = 0; session < 8; session += 1) {
        const ask = campaignDayChoices(api, id).find(
          (c) => c.kind === "raise-money",
        )!;
        if (!ask.available) break;
        const got = takeCampaignDayChoice(api, id, "raise-money");
        asked += got.asked ?? 0;
        const answered = got.answers?.map((a) => a.personId) ?? [];
        for (const r of [...rivalIds, ...housemates]) {
          expect(
            answered,
            `the player's own opponent or their household was asked for money: ${where}`,
          ).not.toContain(r);
          expect(giftOf(api, id, r)?.totalMinor ?? 0, where).toBe(0);
        }
      }
      expect(asked, `someone else was asked: ${where}`).toBeGreaterThan(0);
    });
  }

  // Two drawn places that hold at-large seats up together (found by scanning
  // draw seeds); each is a fixed case, so nothing here depends on the draw.
  for (const drawSeed of ["g1:atlarge:7", "g2:atlarge:9"])
    it(`also passes over a rival filed in a sibling at-large seat, and keeps a candidate for another office on the same day reachable (draw seed ${drawSeed})`, () => {
      console.log(`sibling seats: draw seed ${drawSeed}`);
      const { core, api, where } = setupAt(drawSeed, {
        local: true,
        bare: true,
      });
      // Two at-large seats of one body up the same day, and a seat of another office.
      const open = openContests(api);
      const mine = open.find((c) => atLargeGroup(api, c).length > 1);
      expect(
        mine,
        `no at-large seats with siblings open: ${where}`,
      ).toBeDefined();
      const sibling = atLargeGroup(api, mine!).find((c) => c.id !== mine!.id)!;
      const other = open.find(
        (c) =>
          c.officeId !== mine!.officeId &&
          atLargeGroup(api, c).every((g) => g.id !== mine!.id),
      );
      expect(other, `no other office open for filing: ${where}`).toBeDefined();
      const home = (id: string) =>
        core.households.get(core.people.get(id)!.householdId)?.memberIds ?? [];
      const [first] = fileRivals(core, api, "", mine!.id, 1);
      expect(first, `nobody could file: ${where}`).toBeDefined();
      const [inSibling] = fileRivals(
        core,
        api,
        first!.personId,
        sibling.id,
        1,
        [...home(first!.personId)],
      );
      expect(
        inSibling,
        `nobody could file in the sibling seat: ${where}`,
      ).toBeDefined();
      const [elsewhere] = fileRivals(core, api, first!.personId, other!.id, 1, [
        ...home(first!.personId),
        ...home(inSibling!.personId),
      ]);
      expect(
        elsewhere,
        `nobody could file for the other office: ${where}`,
      ).toBeDefined();
      const list = reachablePeople(api, campaignFor(api, first!.id));
      expect(
        list,
        `a rival in a sibling at-large seat is on the first candidate's list: ${where}`,
      ).not.toContain(inSibling!.personId);
      expect(
        list,
        `a candidate for another office was dropped: ${where}`,
      ).toContain(elsewhere!.personId);
    });

  it("goes round again once every door in town is knocked, and every knock counts", () => {
    const { api, filing, where } = setup();
    expect(
      filing,
      `the player could file for nothing: ${where}`,
    ).not.toBeNull();
    const id = filing!.id;
    const canvass = () => {
      const choice = campaignDayChoices(api, id).find(
        (c) => c.kind === "canvass",
      )!;
      if (choice.kind !== "canvass") throw new Error("canvass first");
      return choice;
    };
    // The first pass: every household in town, a shift at a time.
    for (let shift = 0; canvass().facts.doorsLeft > 0; shift += 1) {
      expect(shift, `the first pass ends: ${where}`).toBeLessThan(10_000);
      takeCampaignDayChoice(api, id, "canvass");
    }
    const households = doorsKnockedOf(api, id).length;
    const before = campaignFor(api, id).doorsKnockedCount ?? 0;
    // The last shift of the first pass may already start the second.
    expect(before, where).toBeGreaterThanOrEqual(households);
    // With every door knocked the canvass is still offered, and the next
    // shift knocks again, the doors knocked longest ago first.
    expect(canvass().available, `canvass after every door: ${where}`).toBe(
      true,
    );
    const again = takeCampaignDayChoice(api, id, "canvass");
    expect(again.doorsKnocked, `second-pass doors: ${where}`).toBeGreaterThan(
      0,
    );
    expect(campaignFor(api, id).doorsKnockedCount, where).toBe(
      before + again.doorsKnocked,
    );
    expect(canvass().facts.doorsKnocked, where).toBe(
      before + again.doorsKnocked,
    );
    // Still one row a household, and its knocks add up to the count.
    const rows = api
      .moduleState(CAMPAIGNS_MODULE_ID)
      .table("doors")
      .query("byCampaign", [id]) as unknown as { knocks?: number }[];
    expect(rows.length, where).toBe(households);
    expect(
      rows.reduce((sum, row) => sum + (row.knocks ?? 1), 0),
      where,
    ).toBe(before + again.doorsKnocked);
    expect(
      rows.some((row) => (row.knocks ?? 1) > 1),
      where,
    ).toBe(true);
  });

  it("reaches someone every week it knocks, filing to election day, at the field contact rate", () => {
    const { core, api, filing, where } = setup();
    expect(
      filing,
      `the player could file for nothing: ${where}`,
    ).not.toBeNull();
    const id = filing!.id;
    let weeks = 0;
    let knocked = 0;
    let reached = 0;
    // The weeks the drawn place's own calendar leaves before its election day (its contest record's
    // date), at most a year: a town with a spring election closes its campaign sooner.
    const electionDate = openContests(api).find(
      (c) => c.id === filing!.contestId,
    )?.electionDate;
    expect(
      electionDate,
      `the filing's contest has an election date: ${where}`,
    ).toBeTruthy();
    const weeksLeft = Math.min(
      52,
      Math.floor(
        (Date.parse(electionDate!) - Date.parse(core.date)) / 604_800_000,
      ),
    );
    // A shift a week up to a year, until the election closes the campaign:
    // the oldest households first, then round again, a week apart.
    while (
      weeks < 52 &&
      campaignDayChoices(api, id).some(
        (c) => c.kind === "canvass" && c.available,
      )
    ) {
      const shift = takeCampaignDayChoice(api, id, "canvass");
      expect(
        shift.doorsKnocked,
        `week ${weeks} doors: ${where}`,
      ).toBeGreaterThan(0);
      // A street of reluctant homes still opens a few doors.
      expect(
        shift.causeIds.length,
        `week ${weeks} reached: ${where}`,
      ).toBeGreaterThan(0);
      knocked += shift.doorsKnocked;
      reached += shift.causeIds.length;
      weeks += 1;
      core.date = addDays(makeIsoDate(core.date), 7);
    }
    // Every week the calendar leaves is a week of knocking (the last may be the election week itself).
    expect(
      weeks,
      `weeks of knocking, ${weeksLeft} left to ${electionDate}: ${where}`,
    ).toBeGreaterThanOrEqual(weeksLeft - 1);
    expect(weeks, `weeks of knocking: ${where}`).toBeGreaterThan(0);
    // The field contact rate, a quarter to a third of doors (Green and
    // Gerber 2019; Arceneaux 2005), with room for a small town's ages.
    expect(reached / knocked, `contact rate: ${where}`).toBeGreaterThanOrEqual(
      0.15,
    );
    expect(reached / knocked, `contact rate: ${where}`).toBeLessThan(0.45);
  });

  it("hosts a forum: the meetings engine's town hall for the race, its venue paid like an event's, met by people the campaign had not reached", () => {
    const { core, api, filing, where } = setup({ meetings: true, local: true });
    expect(
      filing,
      `the player could file for nothing: ${where}`,
    ).not.toBeNull();
    const id = filing!.id;
    const playerId = filing!.personId;
    const forum = () => {
      const choice = campaignDayChoices(api, id).find(
        (c) => c.kind === "forum",
      )!;
      if (choice.kind !== "forum") throw new Error("forum first");
      return choice;
    };

    // The platform the player runs on (what they chose at filing, here a
    // fixture write of the campaign row).
    const choosePlatform = (platform: readonly Stance[]) =>
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("campaigns")
        .put({ ...campaignFor(api, id), platform } as unknown as ModuleRow);
    const filed = campaignFor(api, id).platform;

    // With no platform the forum is grayed as an event is: the candidate
    // answers from it, so there would be nothing to say.
    choosePlatform([]);
    const bare = forum();
    expect(bare.facts.platformStances, where).toBe(0);
    expect(bare.available, where).toBe(false);
    expect(whyNotToday(bare)?.key, where).toBe("noPlatform");
    expect(() => takeCampaignDayChoice(api, id, "forum"), where).toThrow();
    choosePlatform(
      filed.length
        ? filed
        : [{ question: PLATFORM_QUESTIONS[0]!, position: 1 }],
    );

    // Without the evening's venue in the account, the forum is grayed by the records.
    const unpaid = forum();
    expect(unpaid.facts.meetingsKept, where).toBe(true);
    expect(unpaid.facts.cashMinor, where).toBe(0);
    expect(unpaid.available, where).toBe(false);
    expect(whyNotToday(unpaid)?.key, where).toBe("eventMoney");
    expect(() => takeCampaignDayChoice(api, id, "forum"), where).toThrow();

    // A canvass first, so the campaign has already reached part of the town.
    takeCampaignDayChoice(api, id, "canvass");
    const reachedBefore = new Set(reachablePeople(api, campaignFor(api, id)));
    const heardBefore = new Set(
      (
        api
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("impressions")
          .query("byCandidate", [playerId]) as unknown as {
          voterId: string;
          heardOf: boolean;
        }[]
      )
        .filter((row) => row.heardOf)
        .map((row) => row.voterId),
    );

    // The candidate puts the venue's price in from their own money.
    const price = unpaid.facts.venuePriceMinor;
    expect(
      contributeOwnMoney(api, id, price),
      `own money for the venue: ${where}`,
    ).toBe(price);
    // The player's platform holds the room's commonest question, at the
    // opposite of their own view (so an answer from their views would show),
    // and leaves out at least one other the room asks.
    const room = townHallDrives(api, playerId, id).slice(
      0,
      meetingParameter("townHallSize"),
    );
    const counts = new Map<string, number>();
    for (const r of room)
      if (r.question) counts.set(r.question, (counts.get(r.question) ?? 0) + 1);
    const top = [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0]?.[0];
    expect(top, `the room asks something: ${where}`).toBeDefined();
    const player = core.people.get(playerId)!;
    const own = viewOn(api, playerId, top!, personLean(core.people, player, 0));
    choosePlatform([
      { question: top!, position: own > 0 ? -1 : 1 },
      ...campaignFor(api, id).platform.filter(
        (st) => st.question !== top && !counts.has(st.question),
      ),
    ]);
    const platformBefore = campaignFor(api, id).platform;

    const offered = forum();
    expect(offered.available, `the venue is paid for: ${where}`).toBe(true);
    const spentBefore = campaignFor(api, id).spentMinor;
    const plan = townHallQuestionPlan(api, { hostId: playerId, filingId: id });
    expect(campaignFor(api, id).spentMinor, where).toBe(spentBefore);
    expect(
      plan.taken.every((question) =>
        plan.attendees.some((person) => person.id === question.askedBy),
      ),
      where,
    ).toBe(true);
    const [held, payments] = campaignPayments(() =>
      takeCampaignDayChoice(api, id, "forum"),
    );

    // The candidate answers from the platform and declines what it does not
    // hold: the forum never rewrites the platform, and every promise it puts
    // on the record is a platform stance.
    expect(campaignFor(api, id).platform, where).toEqual(platformBefore);
    const answers = held.townHall!.answers;
    for (const answer of answers) {
      const stated = platformBefore.find(
        (st) => st.question === answer.question,
      );
      expect(answer.position, `${answer.question}: ${where}`).toBe(
        stated ? stated.position : null,
      );
    }
    expect(
      answers.find((a) => a.question === top)?.position,
      `the commonest question is answered from the platform: ${where}`,
    ).toBe(own > 0 ? -1 : 1);
    const promises = (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("promises")
        .rows() as unknown as { venue: string; stance: Stance }[]
    ).filter((row) => row.venue === held.townHall!.id);
    expect(promises.length, `one promise per answered question: ${where}`).toBe(
      answers.filter((a) => a.position !== null).length,
    );
    for (const promise of promises)
      expect(platformBefore, where).toContainEqual(promise.stance);

    // The meeting row is the meetings engine's town hall, hosted by the candidate for this race.
    const row = api
      .moduleState(MEETINGS_MODULE_ID)
      .table("townHalls")
      .get(held.townHall!.id) as unknown as TownHallRow;
    expect(row.attendeeIds, where).toEqual(
      plan.attendees.map((person) => person.id),
    );
    expect(row.questions, where).toEqual(plan.taken);
    expect(row.hostId, where).toBe(playerId);
    expect(row.filingId, where).toBe(id);
    expect(row.attendeeIds.length, `people came: ${where}`).toBeGreaterThan(0);
    expect(held.hours, where).toBe(campaignParameter("playerForumHours"));

    // The venue is paid through the event's path: one purchase on the journal, on the campaign's books.
    expect(held.eventMoneyId, where).toBe(
      `event:${id}:${core.date}:${spentBefore}`,
    );
    const venue = payments.find((p) => p.id === held.eventMoneyId);
    expect(venue?.kind, where).toBe("campaigns:purchase");
    expect(
      venue?.postings.find(
        (p) =>
          p.accountId ===
          `cash:${campaignFor(api, id).organizationId}:residual`,
      )?.deltaMinor,
      `the venue is paid from the campaign's cash: ${where}`,
    ).toBe(-price);
    expect(campaignFor(api, id).spentMinor, where).toBe(spentBefore + price);
    expect(campaignFor(api, id).spentByKind?.event, where).toBe(price);

    // Each attendee's view of the candidate moved by a town-hall cause on record.
    const causes = row.causeIds.map(
      (cid) =>
        api
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("causes")
          .get(cid) as unknown as CauseRow | undefined,
    );
    expect(held.causeIds, where).toEqual(row.causeIds);
    for (const cause of causes) {
      expect(cause, where).toBeDefined();
      expect(cause!.act, where).toBe("town-hall");
      expect(cause!.candidateId, where).toBe(playerId);
    }
    expect(
      causes.map((c) => c!.voterId).sort(),
      `every attendee has a cause: ${where}`,
    ).toEqual([...row.attendeeIds].sort());

    // New constituents came: people with no impression of the candidate
    // before, whom the campaign can now reach (their next call can ask them).
    const newcomers = row.attendeeIds.filter((pid) => !heardBefore.has(pid));
    expect(
      newcomers.length,
      `attendees new to the campaign (${row.attendeeIds.length} came): ${where}`,
    ).toBeGreaterThan(0);
    const reachedAfter = new Set(reachablePeople(api, campaignFor(api, id)));
    for (const pid of newcomers) {
      expect(impressionOf(api, pid, playerId)?.heardOf, where).toBe(true);
      expect(reachedAfter.has(pid), where).toBe(true);
    }
    expect(
      newcomers.some((pid) => !reachedBefore.has(pid)),
      `someone outside the campaign's reach came: ${where}`,
    ).toBe(true);

    // The day's record the director reads: a town hall naming the race.
    expect(
      core.durableLog.get(`town-hall:${row.id}`)?.facts?.filingId,
      where,
    ).toBe(id);

    // One a day: the rest of today the forum is grayed, and says why.
    const again = forum();
    expect(again.available, where).toBe(false);
    expect(again.facts.heldTodayId, where).toBe(row.id);
    expect(whyNotToday(again)?.key, where).toBe("forumHeld");

    process.stdout.write(
      `forum: ${where}; filing ${id}; town hall ${row.id}; ${row.attendeeIds.length} came, ${newcomers.length} new to the campaign; answered ${answers.filter((a) => a.position !== null).length} of ${answers.length} from the platform (${promises.map((p) => p.stance.question).join(", ")}), declined the rest; causes ${row.causeIds.slice(0, 3).join(", ")}; venue ${held.eventMoneyId}\n`,
    );
  });

  it("offers an interview where an outlet has room, and the press desk records it", () => {
    const { api, filing, where } = setup();
    // `setup` redraws places until the player can file; none is a failure that names them.
    expect(
      filing,
      `the player could file for nothing: ${where}`,
    ).not.toBeNull();
    const interview = campaignDayChoices(api, filing!.id).find(
      (c) => c.kind === "interview",
    )!;
    if (interview.kind !== "interview") throw new Error("interview first");
    if (!interview.available) {
      expect(interview.facts.outlets, where).toHaveLength(0);
      return;
    }
    const got = takeCampaignDayChoice(api, filing!.id, "interview");
    expect(got.interview?.filingId, where).toBe(filing!.id);
  });
});

function canvassLeft(api: ReturnType<typeof coreAPI>, id: string): boolean {
  return !!campaignDayChoices(api, id).find((c) => c.kind === "canvass")
    ?.available;
}
