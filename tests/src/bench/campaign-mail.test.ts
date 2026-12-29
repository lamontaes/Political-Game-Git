/**
 * Mail and the donor meeting from the Campaigns screen (campaign-like-real-
 * races, phase A): the player's Mail act spends the amount they set on
 * mailers through the campaign engine's `sendMail`, never past what the
 * campaign holds, and the house party outing is offered by its control word
 * and runs the engine's donor meeting, in a random place drawn from all 56.
 */
import { advanceToFilingOpen } from "../../support/gov-test-clock";
import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildPopulation } from "../../../src/core2/population";
import { createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { setJournalTrace } from "../../../src/core2/journal-state";
import type { CoreState } from "../../../src/core2/types";
import { openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import { openParties } from "../../../src/core2/modules/parties";
import { openPress } from "../../../src/core2/modules/press";
import { viewsModule } from "../../../src/core2/modules/views";
import {
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  openContests,
  openElections,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  CAMPAIGN_MONEY_KINDS,
  adTimeForSale,
  campaignFor,
  leastBuys,
  openCampaigns,
  townShareOfRace,
  unitPrice,
  type CauseRow,
} from "../../../src/core2/modules/campaigns";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { takeCampaignDayChoice } from "../../../src/core2/campaign-day";
import {
  campaignAct,
  campaignDay,
  campaignView,
  outingScene,
} from "../../../src/bench/campaign";
import {
  FOLDED_AT_POST,
  ID_PARTS_ENGINE,
  findRecord,
  traceNode,
} from "../../../src/bench/dev-trace";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { townResidentsByCash } from "../../support/resident-adults-test-kit";
import { openRecord } from "../../support/open-modules";

const START = "2026-01-05";
const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`campaign-mail:${Date.now()}`).digest("hex");

/**
 * Each test's own limit. Alone on a four-core machine the file's two tests take
 * 16 to 22 s together (Thomasville, Georgia; Satsop, Washington;
 * Bellair-Meadowbrook Terrace, Florida). With four files sharing GitHub's
 * machine the first took 34.7 s, past the default 30 s. Twice that leaves room
 * for a bigger town.
 */
vi.setConfig({ testTimeout: 70_000 });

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

function world(statewide = false, draw = 0) {
  const place = drawPlace(
    runSeed,
    draw ? `campaign-mail-${draw}` : "campaign-mail",
  );
  const where = `${place.name}, ${place.state} (${place.key}), run seed ${runSeed}, place seed ${place.seed}`;
  // Said before the town is built, so a run cut off by its limit names it.
  process.stdout.write(`campaign mail: ${where}\n`);
  const core = createLifeCore(
    buildPopulation({
      seed: place.seed,
      placeKey: place.key,
      startedAt: START,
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
  // Every race opens its filing on its own real day, so play to the first.
  advanceToFilingOpen(core);
  const api = coreAPI(core);
  const town = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("town")
      .get("town") as unknown as { townPlaceId: string }
  ).townPlaceId;
  // A resident old enough to file, with the most cash: they can fund mail.
  const residents = townResidentsByCash(core, coreAPI(core)).filter(
    (p) =>
      p.alive &&
      p.placeId === town &&
      Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
  );
  let filing: FilingRow | null = null;
  for (const candidate of residents.slice(0, 5)) {
    core.playerId = candidate.id;
    // A local seat, or what a place with none (a territory's towns) has.
    const open = openContests(api);
    // The race most of whose voters live here first: a district's mail
    // reaches the town only by its share of the voters.
    const local = open
      .filter((c) => c.level !== "federal" && c.level !== "state")
      .sort((a, b) => townShareOfRace(api, b.id) - townShareOfRace(api, a.id));
    const wide = open.filter((c) => c.level === "state");
    for (const contest of statewide ? wide : local.length ? local : open) {
      const filed = fileCandidacy(api, {
        personId: candidate.id,
        contestId: contest.id,
        platform: [`${PLATFORM_QUESTIONS[0]}=1`],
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
  return { core, api, filing, where };
}

it("mail spends what the player set on mailers and reaches the households it buys", () => {
  const { core, api, filing, where } = world();
  expect(filing, `nobody could file: ${where}`).not.toBeNull();
  const id = filing!.id;
  const personId = filing!.personId;
  const perPiece = unitPrice(api, "mailer-print") + unitPrice(api, "postage");

  // With nothing raised, mail buys nothing.
  const empty = campaignAct(core, personId, {
    filingId: id,
    kind: "mail",
    amountMinor: 50 * perPiece,
  }) as { reached: number; spentMinor: number };
  expect(empty.spentMinor, where).toBe(0);
  expect(empty.reached, where).toBe(0);

  // The player puts in their own money, then sends mail with part of it.
  const share = townShareOfRace(api, filing!.contestId);
  const put = Math.min(
    Math.ceil((100 * perPiece) / share),
    Math.floor((core.people.get(personId)?.liquidMinor ?? 0) / 2),
  );
  const [, gifts] = campaignPayments(() =>
    campaignAct(core, personId, {
      filingId: id,
      kind: "contribute",
      amountMinor: put,
    }),
  );
  // The player's own gift is one journal entry; its money record was let go
  // once it posted, and dev mode's trace from the player's receipt says so in
  // words.
  expect(
    gifts.map((g) => g.kind),
    where,
  ).toEqual(["campaigns:donation"]);
  const receipt = [...core.cashJournal.detailedReceipts.values()].find(
    (r) => r.sourceRef.id === gifts[0]!.id,
  );
  expect(receipt, `the player's receipt is kept: ${where}`).toBeDefined();
  // No store keeps the gift: its id is known only by the ids it is made of.
  expect(findRecord(core, gifts[0]!.id)?.engine, where).toBe(ID_PARTS_ENGINE);
  const folded = traceNode(core, undefined, receipt!.id).children.find(
    (c) => c.id === gifts[0]!.id,
  );
  expect(folded?.kind, where).toBe("missing");
  expect(folded?.value, where).toBe(FOLDED_AT_POST);
  const held =
    campaignFor(api, id).raisedMinor - campaignFor(api, id).spentMinor;
  expect(held, `the candidate's own money is in: ${where}`).toBeGreaterThan(
    perPiece,
  );
  const amount = Math.min(
    held,
    Math.ceil((20 * perPiece) / share) + perPiece - 1,
  );
  const before = campaignFor(api, id);
  const [sent, payments] = campaignPayments(
    () =>
      campaignAct(core, personId, {
        filingId: id,
        kind: "mail",
        amountMinor: amount,
      }) as { reached: number; spentMinor: number; causes: CauseRow[] },
  );
  const after = campaignFor(api, id);
  // Whole mailers, the whole amount's worth: the town gets its share of them
  // and the rest of the race the others.
  expect(sent.spentMinor, where).toBeGreaterThan(0);
  expect(sent.spentMinor % perPiece, where).toBe(0);
  expect(sent.spentMinor, where).toBeLessThanOrEqual(amount);
  expect(amount - sent.spentMinor, where).toBeLessThan(perPiece);
  const buy = after.buys!.at(-1)!;
  expect(buy.paidMinor, where).toBe(sent.spentMinor);
  expect(sent.reached, where).toBe(buy.town + buy.outside);
  if (share < 1) expect(buy.outside, where).toBeGreaterThan(0);
  else expect(buy.outside, where).toBe(0);
  expect(after.spentMinor - before.spentMinor, where).toBe(sent.spentMinor);
  expect(
    (after.spentByKind?.mail ?? 0) - (before.spentByKind?.mail ?? 0),
    where,
  ).toBe(sent.spentMinor);
  // The town's print is one purchase on the cash journal, out of the
  // campaign's cash; the postage (the Postal Service is never in town) and
  // any print bought outside the town are transfers to the outside account.
  expect(
    payments.map((p) => p.kind),
    `on the journal: ${where}`,
  ).toEqual(["campaigns:purchase"]);
  const printed = -(
    payments[0]!.postings.find(
      (p) => p.accountId === `cash:${after.organizationId}:residual`,
    )?.deltaMinor ?? 0
  );
  expect(printed, where).toBeGreaterThan(0);
  const pieces = sent.spentMinor / perPiece;
  expect(sent.spentMinor - printed, `outside: ${where}`).toBe(
    pieces * unitPrice(api, "postage") +
      (pieces - printed / unitPrice(api, "mailer-print")) *
        unitPrice(api, "mailer-print"),
  );
  // Each full adult it reached is a recorded mail cause; counted households
  // are counted as reached.
  expect(buy.town, `mail reached someone: ${where}`).toBeGreaterThan(0);
  for (const cause of sent.causes) {
    expect(cause.act, where).toBe("mail");
    expect(cause.candidateId, where).toBe(personId);
  }

  // Asking for more than the campaign holds spends no more than it holds.
  const left = after.raisedMinor - after.spentMinor;
  const big = campaignAct(core, personId, {
    filingId: id,
    kind: "mail",
    amountMinor: left * 10 + perPiece,
  }) as { spentMinor: number };
  expect(big.spentMinor, where).toBeLessThanOrEqual(left);
  const end = campaignFor(api, id);
  expect(end.raisedMinor - end.spentMinor, where).toBeGreaterThanOrEqual(0);
  // The screen's Mail control is worded.
  expect(controls.campaignActs.mail, where).toBeTruthy();
});

it("offers the house party by its control word and runs the engine's donor meeting", () => {
  const { core, api, filing, where } = world();
  expect(filing, `nobody could file: ${where}`).not.toBeNull();
  const id = filing!.id;
  const personId = filing!.personId;
  const view = () =>
    campaignView(core, personId).campaigns.find((c) => c.filing.id === id)!;
  const party = () => view().outings.find((o) => o.outing === "party");
  expect(party(), where).toBeDefined();
  expect(controls.campaignOutings.party, where).toBeTruthy();
  // The town hears of the candidate first: a few shifts of doors.
  for (let shift = 0; shift < 4 && !party()!.available; shift += 1)
    takeCampaignDayChoice(api, id, "canvass");
  const offered = party()!;
  if (!offered.available) {
    // Nobody close to the candidate would host: the screen says so in words.
    expect(offered.why?.key, where).toBe("noHost");
    expect(controls.campaignUnavailable.noHost, where).toBeTruthy();
    return;
  }
  const out = campaignDay(core, personId, {
    filingId: id,
    kind: "donor-meeting",
  });
  expect(out.kind, where).toBe("donor-meeting");
  // Each person in the room was asked, by name, with what they gave or why not.
  expect(out.calls.length, where).toBeGreaterThan(0);
  for (const call of out.calls) {
    expect(call.name, where).toBeTruthy();
    expect(call.line, `${call.personId} ${call.why}: ${where}`).toBeTruthy();
  }
  expect(out.callsLine, where).toBeTruthy();
  expect(out.raisedMinor, where).toBe(
    out.calls.reduce((t, c) => t + c.givenMinor, 0),
  );
  // Seen in the host's home, the people in the room around the candidate.
  const scene = outingScene(core, personId, out, new Set());
  expect(scene.people.length + scene.more, where).toBeGreaterThan(0);
});

it("a buy takes the whole amount and reaches the town and the rest of its race", () => {
  for (const statewide of [false, true]) {
    // Draw again where nobody could file for a race of this width today.
    let drawn = world(statewide);
    for (let draw = 1; !drawn.filing && draw < 6; draw += 1)
      drawn = world(statewide, draw);
    const { core, api, filing, where } = drawn;
    expect(filing, `nobody could file: ${where}`).not.toBeNull();
    const { id, personId } = filing!;
    const share = townShareOfRace(api, filing!.contestId);
    campaignAct(core, personId, {
      filingId: id,
      kind: "contribute",
      amountMinor: core.people.get(personId)!.liquidMinor,
    });
    const least = leastBuys(api);
    const budget = 30 * least.mailerMinor;
    for (const kind of ["ad", "mail"] as const) {
      const before = campaignFor(api, id).spentMinor;
      const sent = campaignAct(core, personId, {
        filingId: id,
        kind,
        amountMinor: budget,
      }) as { reached: number; spentMinor: number };
      const paid = campaignFor(api, id).spentMinor - before;
      // A town with no paper or station sells no ad time.
      if (kind === "ad" && !adTimeForSale(api)) {
        expect(paid, where).toBe(0);
        expect(sent.reached, where).toBe(0);
        continue;
      }
      const buy = campaignFor(api, id).buys!.at(-1)!;
      process.stdout.write(
        `${kind} ${filing!.contestId} share ${share}: asked ${budget}, paid ${paid}, reached ${buy.town} in town and ${buy.outside} outside (${where})\n`,
      );
      expect(buy.kind, where).toBe(kind);
      expect(sent.spentMinor, where).toBe(paid);
      expect(buy.paidMinor, where).toBe(paid);
      expect(sent.reached, where).toBe(buy.town + buy.outside);
      // All of it but the change from the last whole mailer.
      expect(budget - paid, where).toBeGreaterThanOrEqual(0);
      expect(budget - paid, where).toBeLessThan(least.mailerMinor);
      expect(sent.reached, where).toBeGreaterThan(0);
      if (share < 1) expect(buy.outside, where).toBeGreaterThan(0);
      else expect(buy.outside, where).toBe(0);
    }
    if (statewide) expect(share, where).toBeLessThan(1);
  }
});
