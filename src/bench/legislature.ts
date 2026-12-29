import { yesLevels } from "../core2/modules/laws-reads";
import { servingOffices } from "./card";
import { policySeriesAtLevel } from "../core2/policy-answers";
import { drawing, townArt } from "./placement";
import { coreAPI } from "../core2/state";
import { makeIsoDate } from "../core2/kernel/dates";
import { governmentProperName } from "../core2/government-proper-name";
import { AMOUNT_SERIES, lawChain, lawHere } from "../core2/modules/laws";
import { bodyNumbering } from "../core2/legislature-bill-form";
import { campaignParameter } from "../core2/campaign-data";
import { billValueInForce } from "../core2/laws-bill-values";
import {
  composeBill,
  dollars,
  valueWords,
  feeChangeWords,
  amountWords,
} from "../english/bill-sections";
import {
  billTitleOf,
  budgetSectionSaid,
  spokenDesignation,
} from "../english/bill-names";
import { moneySaid } from "../english/count-words";
import { questionReasons } from "../english/question-names";
import { pronounSetOfGender, pronounWords } from "../english/pronoun-words";
import { budgetLineNames, policyNames } from "./words";
import { FEE_LEVEL_BASELINE, isFeeLevelSeries } from "../core2/fee-levels";
import {
  billForm,
  billOf,
  bodyOf,
  bodyJurisdiction,
  localPlaceOf,
  bodyReach,
  bodyRow,
  carryAsksAwaiting,
  clotureVotesNeeded,
  currentAmount,
  draftBill,
  FEDERAL_HOUSE,
  FEDERAL_SENATE,
  floorDateOf,
  memberKey,
  members as bodyMembersOf,
  proposalRight,
  publicDeclineReason,
  declinedAsks,
  likelyCarriers,
  proposeAsExecutive,
  sponsoredBills,
  votesOn,
  whipCount,
  type BillRow,
  type Provision,
} from "../core2/modules/legislature";
import { PROMISES_MODULE_ID, promisesOf } from "../core2/modules/promises";
import { placeWhereItMeets } from "../core2/modules/office-day";
import {
  allOffices,
  officeById,
  officeSeats,
  officesInJurisdiction,
  servingTermsOf,
  servingTermsOnSeat,
  termById,
  townSeats,
} from "../core2/modules/offices";
import { appointmentsIn } from "../core2/modules/executive";
import { billCatalog } from "../core2/modules/meetings";
import {
  chargedServicesOf,
  governmentOfJurisdiction,
} from "../core2/modules/budgets";
import { FEE_LEVEL_SERVICES } from "../core2/fee-levels";
import type { CoreState } from "../core2/types";
import controls from "./data/controls.json" with { type: "json" };
import { backdropFor, faceOf, peopleHere } from "./scene";
import { hasBackdrop } from "./backdrop-places";
import scenePlaces from "./data/scene-places.json" with { type: "json" };
import { billById } from "../core2/modules/bodies-reads";

const OFFICES = "core2-offices-v1";
const LEGISLATURE = "core2-legislature-v1";
/** A person's or a named official's name, by their key. */
export function personName(core: CoreState, key: string): string {
  const person = core.people.get(key);
  if (person) return `${person.givenName} ${person.familyName}`;
  const term = termById(coreAPI(core), key.replace(/^official:/, ""));
  return term ? `${term.identity.givenName} ${term.identity.familyName}` : key;
}

/** The bodies the person sits on (more than one seat), with their colleagues. */
export function bodiesOf(core: CoreState, personId: string) {
  const api = coreAPI(core);
  const mine = servingTermsOf(api, personId);
  // A member of Congress sits on the national chamber (each holds a one-seat office of their
  // own district or state), which is the body their bills go before.
  const federal = [FEDERAL_HOUSE, FEDERAL_SENATE].flatMap((chamberId) => {
    const roster = bodyMembersOf(api, chamberId);
    const body = bodyOf(api, chamberId);
    if (!body || !roster.some((row) => row.personId === personId)) return [];
    return [
      {
        officeId: chamberId,
        title: body.bodyName ?? body.governmentName,
        level: "federal",
        kind: body.kind,
        members: roster.map((row) => ({
          key: memberKey(row),
          name: personName(core, memberKey(row)),
          party: row.party,
          you: row.personId === personId,
        })),
      },
    ];
  });
  // A single-seat executive with a proposal right has no seat on the body that votes on
  // their government's bills; they send a bill to it through a member (the one engine,
  // `proposeAsExecutive`), so the body is theirs to draft for.
  const sitting = new Set(
    mine.flatMap((term) => {
      const office = officeById(api, term.officeId);
      return office && office.seats >= 2 ? [office.id] : [];
    }),
  );
  const byRequest = mine.flatMap((term) => {
    const office = officeById(api, term.officeId);
    if (!office || office.seats >= 2) return [];
    if (proposalRight(api, office.kind).mode !== "by-request") return [];
    // An executive who presides over the board (the place's own county data) is the body's chair,
    // not an outsider: the bill goes before it in their own name (`seatAct`), never through a member.
    const presides = office.presidesOverBody === true;
    return officesInJurisdiction(api, office.jurisdiction).flatMap(
      (chamber) => {
        // Only the government's own lawmaking body: a state's U.S. senators share its
        // jurisdiction, and a three-seat commission passes no bills.
        const body =
          chamber.seats >= 2 &&
          chamber.level === office.level &&
          bodyRow(chamber.kind)
            ? bodyOf(api, chamber.id)
            : undefined;
        if (!body || sitting.has(chamber.id)) return [];
        const roster = bodyMembersOf(api, chamber.id);
        return [
          {
            officeId: chamber.id,
            title: body.bodyName ?? body.governmentName,
            level: chamber.level,
            kind: chamber.kind,
            seats: chamber.seats,
            // Sent through a member, never in the executive's own name, unless the executive
            // presides over this body and puts the bill before it as its chair.
            ...(presides ? { presides: true } : { byRequest: true }),
            members: roster.map((row) => ({
              key: memberKey(row),
              name: personName(core, memberKey(row)),
              party: row.party,
              you: row.personId === personId,
            })),
          },
        ];
      },
    );
  });
  return [
    ...federal,
    ...byRequest,
    ...mine.flatMap((term) => seatedBody(core, term.officeId, personId)),
  ];
}

/** A body of two seats or more by its office, with its serving members; `personId` marks which member is the viewer, if any. */
function seatedBody(core: CoreState, officeId: string, personId: string) {
  const api = coreAPI(core);
  const office = officeById(api, officeId);
  if (!office || office.seats < 2) return [];
  const members = officeSeats(api, office.id).flatMap((seat) =>
    servingTermsOnSeat(api, seat.id),
  );
  return [
    {
      officeId: office.id,
      title: office.title,
      level: office.level,
      kind: office.kind,
      seats: office.seats,
      members: members.map((row) => ({
        key: memberKey(row),
        name: personName(core, memberKey(row)),
        party: row.party,
        you: row.personId === personId,
      })),
    },
  ];
}

/**
 * The body whose room a person is in: one they sit on, or, for someone who came to
 * watch its meeting (`watching`), the body itself with none of its members marked as them.
 */
function roomBody(
  core: CoreState,
  personId: string,
  officeId: string,
  watching: boolean,
) {
  return (
    bodiesOf(core, personId).find((b) => b.officeId === officeId) ??
    (watching ? seatedBody(core, officeId, personId)[0] : undefined)
  );
}

/** The seats this person left on taking another, with the law that required it. */
function incompatibilitiesOf(core: CoreState, personId: string) {
  const api = coreAPI(core);
  const officeTitle = (termId: string) => {
    const term = termById(api, termId);
    const office = term ? officeById(api, term.officeId) : undefined;
    return office?.title ?? termId;
  };
  return (
    api.moduleState(OFFICES).table("incompatibilities").rows() as unknown as {
      id: string;
      personId: string;
      previousTermId: string;
      acceptedTermId: string;
      date: string;
      law: { citation: string };
    }[]
  )
    .filter((row) => row.personId === personId)
    .map((row) => ({
      id: row.id,
      date: row.date,
      left: officeTitle(row.previousTermId),
      took: officeTitle(row.acceptedTermId),
      law: row.law.citation,
    }));
}

/**
 * Where a bill stands on the floor: the day the floor takes it up and, from
 * the chambers' own members, how many are for, against or undecided.
 */
function floorOf(core: CoreState, bill: BillRow) {
  const api = coreAPI(core);
  const billId = bill.id;
  // A body with regular meetings posts the bill on its next agenda; a
  // chamber's bill waits for the floor, which names its date.
  const agendaDate = placeWhereItMeets(api, billId);
  return {
    agendaDate,
    floorDate: agendaDate ?? floorDateOf(api, billId),
    whip: whipCount(api, billId).map((row) => ({
      chamber: officeById(api, row.chamber)?.title ?? "",
      yes: row.yes.length,
      no: row.no.length,
      undecided: row.undecided.length,
    })),
  };
}

/** Your seat: the bodies you sit on, what you could change, and your bills. */
/** How a bill's recorded votes came out: the yes and no counts the screens show. */
function tallyOf(votes: readonly { vote: string }[]) {
  return {
    yes: votes.filter((row) => row.vote === "yes").length,
    no: votes.filter((row) => row.vote === "no").length,
  };
}

// Render the existing section bank without numbering, sponsoring or filing a bill.
export function draftWords(
  core: CoreState,
  personId: string,
  officeId: string,
  key: string,
  value: number,
) {
  const api = coreAPI(core);
  const seated = bodiesOf(core, personId).find((b) => b.officeId === officeId);
  const body = bodyOf(api, officeId);
  if (!body || !seated || !Number.isFinite(value)) return null;
  const item = menusFor(api, seated.level, officeId)
    .flatMap((g) => g.items)
    .find(
      (x) =>
        key ===
        (x.line
          ? "line:" + x.line
          : x.series
            ? "series:" + x.series
            : "question:" + x.question),
    );
  if (!item) return null;
  const numbering = bodyNumbering(body, core.date, localPlaceOf(api, body));
  const form = {
    kind: numbering.kind,
    enactingClause: numbering.enactingClause.replace(
      "{body}",
      body.bodyName ?? body.governmentName,
    ),
  };
  if (item.line) {
    const name = budgetLineNames()["budget-line:" + item.line] ?? item.name;
    const titles = [-1, 0, 1].map(
      (change) =>
        billTitleOf({
          form,
          provisions: [{ kind: "budget-line", line: item.line, value: change }],
        })?.title,
    );
    const [left, right] = budgetSectionSaid(name, "{amount}").split("{amount}");
    return { titles, left, right };
  }
  const provision: Provision = item.series
    ? {
        kind: "law-amount",
        series: item.series,
        value,
        unit: item.unit,
        ...feeNaming(item.series, value),
      }
    : { kind: "policy-question", question: item.question!, value };
  const prior = billValueInForce(
    api,
    provision,
    bodyJurisdiction(api, officeId),
  );
  const madeBy = prior.row?.terms?.enactedByBill;
  const priorBill =
    typeof madeBy === "string" ? billOf(api, madeBy) : undefined;
  const cite = prior.row?.terms?.cite;
  const words = composeBill({
    id: "",
    number: "",
    form,
    provisions: [provision],
    before: [
      {
        value: prior.value,
        unit: prior.unit,
        statute: priorBill?.number ?? (typeof cite === "string" ? cite : null),
        statuteForm: priorBill?.form.kind,
      },
    ],
    effective:
      form.kind === "ordinance"
        ? {
            kind: "days-after-adoption",
            days: campaignParameter("ordinanceEffectiveDays"),
            date: null,
          }
        : null,
  });
  if (!words) return null;
  const section = words.sections[0]!;
  // The words in the section the player presses: the amount, or a fee's change.
  const token = !item.series
    ? ""
    : isFeeLevelSeries(item.series)
      ? value === 0
        ? ""
        : feeChangeWords(value, prior.value)
      : valueWords(value, item.unit ?? prior.unit ?? undefined);
  const at = token ? section.lastIndexOf(token) : -1;
  return {
    title: words.title,
    shortTitle: words.shortTitle,
    section,
    effective: words.effective,
    ...(at < 0
      ? {}
      : {
          left: section.slice(0, at),
          right: section.slice(at + token.length),
          token,
        }),
  };
}

export function seatView(core: CoreState, personId: string) {
  if (!core.modules.has(LEGISLATURE))
    return {
      bodies: [],
      bills: [],
      requests: [],
      amounts: [],
      questions: [],
      incompatibilities: [],
    };
  const api = coreAPI(core);
  // The bills they sponsored, as their history tells them.
  const bills = (sponsoredBills(core, personId) as unknown as BillRow[]).map(
    (bill) => {
      const votes = votesOn(api, bill.id);
      const spoken = spokenDesignation(bill.number, bill.form.kind);
      const titled = billTitleOf({
        form: bill.form,
        provisions: bill.provisions,
        budgetFor: bill.budgetFor,
      });
      return {
        bill,
        // The bill said with its form's word ("Ordinance 2025-8"), never bare.
        spoken,
        title: titled?.title ?? spoken,
        ...floorOf(core, bill),
        votes: votes.map((row) => ({
          ...row,
          name: personName(core, row.memberId),
        })),
        tally: tallyOf(votes),
      };
    },
  );
  // Each body's own catalog: what its level can pass, with the amount in force.
  const bodies = bodiesOf(core, personId).map((body) => {
    const row = bodyOf(api, body.officeId);
    const office = officeById(api, body.officeId);
    const rawGov = row?.governmentName ?? office?.governmentName;
    const jurisdiction = row?.jurisdiction ?? office?.jurisdiction ?? "";
    return {
      ...body,
      government: rawGov
        ? governmentProperName(rawGov, jurisdiction)
        : body.title,
      cloture: clotureVotesNeeded(api, body.officeId),
      menus: menusFor(api, body.level, body.officeId),
    };
  });
  // Real requests on record for this official: waiting carry-asks and open policy promises.
  const myKeys = new Set([
    personId,
    ...bodies.flatMap((body) =>
      body.members.filter((m) => m.you).map((m) => m.key),
    ),
  ]);
  const provisionKey = (p: Provision) =>
    p.kind === "law-amount" && p.series
      ? `series:${p.series}`
      : p.kind === "policy-question" && p.question
        ? `question:${p.question}`
        : p.kind === "budget-line" && p.line
          ? `line:${p.line}`
          : null;
  const carryRequests = carryAsksAwaiting(api)
    .filter((ask) => myKeys.has(ask.memberId))
    .map((ask) => ({
      personId: ask.askerId,
      name: personName(core, ask.askerId),
      face: faceOf(core, ask.askerId.replace(/^official:/, ""), "default"),
      date: ask.date,
      source: "carry-ask" as const,
      bodyOfficeId: ask.bodyOfficeId,
      keys: ask.provisions
        .map(provisionKey)
        .filter((k): k is string => Boolean(k)),
    }));
  const promiseRequests = (
    core.modules.has(PROMISES_MODULE_ID) ? promisesOf(api, personId) : []
  )
    .filter((row) => row.outcome === "open" && Boolean(row.question))
    .map((row) => ({
      personId: row.otherId,
      name: personName(core, row.otherId),
      face: faceOf(core, row.otherId, "default"),
      date: row.since,
      source: "promise" as const,
      bodyOfficeId: null,
      keys: [`question:${row.question!}`],
    }));
  return {
    bodies,
    requests: [...carryRequests, ...promiseRequests],
    // Seats the law made them leave on taking another (offices engine).
    incompatibilities: incompatibilitiesOf(core, personId),
    amounts: lawHere(api, undefined, AMOUNT_SERIES).map((row) => ({
      series: row.series,
      unit: row.unit,
      current: currentAmount(api, row.series),
    })),
    questions: [
      ...new Set(
        bodies.flatMap((body) =>
          body.menus.flatMap((menu) =>
            menu.items.flatMap((item) =>
              item.question ? [item.question] : [],
            ),
          ),
        ),
      ),
    ],
    bills,
  };
}

/**
 * Draft a bill from your seat: it goes on the body's next agenda that is not
 * yet posted. Asking a colleague, offering a deal and taking the vote are
 * acts in the day and the meeting scene (office-day), not buttons here.
 *
 * A phase-in is the same bill in dated steps (the owner's ruling, Sept 12
 * travel clarification, item 1): one section per step, each the same law
 * with its own amount and date, never a second bill. The legislature
 * engine puts each section into law on its own date when the bill is
 * enacted, for the bill's government and by that government's rule
 * (`enact`), so the seat names no jurisdiction and computes no date.
 */
export function seatAct(
  core: CoreState,
  personId: string,
  input: {
    kind: string;
    officeId?: string;
    series?: string;
    question?: string;
    /** A budget line the bill changes, by the amount in cents. */
    line?: string;
    value?: number;
    /** A phase-in: each step's amount and the date it takes effect, in place of `value`. */
    steps?: readonly { value: number; effectiveDate: string }[];
    /**
     * A phase-in by a percent a year, in place of `steps`: the amount in force rises by the percent
     * on `firstDate` and again on each of the next `years - 1` anniversaries, each step the amount
     * before it raised by the percent. It is drafted as the same dated steps, one section a year.
     */
    risePerYear?: { percent: number; years: number; firstDate: string };
  },
  replayBill = false,
) {
  const api = coreAPI(core);
  if (input.kind !== "draft") throw new Error("Unknown act from your seat.");
  if (input.risePerYear && input.steps?.length)
    throw new Error("A phase-in is dated steps or a percent a year, not both.");
  const body = bodiesOf(core, personId).find(
    (b) => b.officeId === input.officeId,
  );
  if (!body) throw new Error("You don't sit on that body.");
  // An executive's bill goes through a member (`seatAsk`), never drafted in their name.
  if ("byRequest" in body && body.byRequest)
    throw new Error("An executive asks a member (seatAsk).");
  if (!replayBill) checkQuestion(api, body.officeId, input);
  // A budget line's amount in force today, as the writing screen shows it
  // beside the box: the player types the line's new amount, and a budget-line
  // section records the change to the line (`value`) on that amount (`of`),
  // as every other drafter of a budget bill does (legislature.ts
  // `budgetProvisions`, world-legislating), so the law sets the line to what
  // was typed.
  const lineToday = input.line
    ? (menusFor(api, body.level, input.officeId!)
        .flatMap((menu) => menu.items)
        .find((row) => row.line === input.line)?.inForce ?? null)
    : null;
  const sectionOf = (value: number | undefined): Provision =>
    input.line
      ? {
          kind: "budget-line",
          line: input.line,
          value: value === undefined ? 0 : value - (lineToday ?? 0),
          ...(lineToday ? { of: lineToday } : {}),
        }
      : input.series
        ? {
            kind: "law-amount",
            series: input.series,
            value: value ?? 0,
            unit:
              menusFor(api, body.level, input.officeId!)
                .flatMap((menu) => menu.items)
                .find((row) => row.series === input.series)?.unit ?? undefined,
            ...feeNaming(input.series, value),
          }
        : {
            kind: "policy-question",
            question: input.question ?? "",
            value: value ?? 1,
          };
  // A percent a year is the same dated steps, one a year, each the amount before it raised by the percent.
  const rise = input.risePerYear;
  let steps = input.steps;
  if (rise) {
    if (!input.series || input.line)
      throw new Error("A phase-in steps a law amount.");
    if (!Number.isFinite(rise.percent) || rise.percent === 0)
      throw new Error("An increase a year needs a percent.");
    if (!Number.isInteger(rise.years) || rise.years < 2)
      throw new Error("An increase a year runs for two years or more.");
    const inForce = menusFor(api, body.level, input.officeId!)
      .flatMap((menu) => menu.items)
      .find((row) => row.series === input.series)?.inForce;
    if (typeof inForce !== "number" || inForce <= 0)
      throw new Error(
        "An increase by a percent a year needs an amount in force above zero.",
      );
    const base = inForce;
    const first = makeIsoDate(rise.firstDate);
    let amount = base;
    steps = Array.from({ length: rise.years }, (_, i) => {
      amount *= 1 + rise.percent / 100;
      const value = Number.isInteger(base)
        ? Math.round(amount)
        : Math.round(amount * 10_000) / 10_000;
      const year = Number(first.slice(0, 4)) + i;
      return {
        value,
        effectiveDate: `${year}${first.slice(4)}`,
      };
    });
  }
  if (steps?.length) {
    if (input.value !== undefined)
      throw new Error("A phase-in gives each step's amount, not a value.");
    // Only a law amount reads a section's date: a budget line is amended the
    // day the bill becomes law (SG-LEGISLATURE-dated-budget-line-amended-on-enactment),
    // so its steps would land at once, and a policy question has no amount.
    if (!input.series || input.line)
      throw new Error("A phase-in steps a law amount.");
    let last = core.date;
    for (const step of steps) {
      const date = makeIsoDate(step.effectiveDate);
      if (date <= last)
        throw new Error(
          "Each step of a phase-in takes effect after today and after the step before it.",
        );
      last = date;
    }
  }
  if ("byRequest" in body && body.byRequest && steps?.length)
    throw new Error(
      "An executive's bill is sent as one amount, not a phase-in.",
    );
  const provisions: Provision[] = steps?.length
    ? steps.map((step) => ({
        ...sectionOf(step.value),
        effectiveDate: makeIsoDate(step.effectiveDate),
      }))
    : [sectionOf(input.value)];
  const bill = draftBill(api, {
    bodyOfficeId: input.officeId!,
    sponsorId: personId,
    provisions,
  });
  // The bill on paper, worded from its record: title, sections with the old
  // and new values and the statute amended, and the effective date.
  const form = billForm(api, bill);
  const text =
    composeBill({
      ...bill,
      effective: form.effectiveSection,
      before: form.sections.map((section) => section.before),
    })?.text ?? [];
  const floor = floorOf(core, bill);
  return {
    ...bill,
    // The bill said with its form's word ("Ordinance 2025-8"), never bare.
    spoken: spokenDesignation(bill.number, bill.form.kind),
    text,
    ...(floor.agendaDate ? { agendaDate: floor.agendaDate } : {}),
    floorDate: floor.floorDate,
    whip: floor.whip,
  };
}

/**
 * A repeal from this seat: the player's own body that can repeal the law at
 * this level (the body's bill catalog allows the series), or, for an
 * officeholder whose bodies lack the power, the legislature bodies that hold
 * it, named from the record. A resident with no office gets neither, and the
 * law page shows no Repeal action. Single-seat executives sit on no body, so
 * the action appears for them only with the mayors' and governors' bill menu.
 */
export function repealFor(
  core: CoreState,
  personId: string,
  series: string,
  level: string,
): { officeId: string | null; body: string | null } {
  const api = coreAPI(core);
  const mine = bodiesOf(core, personId)
    .filter((body) => body.level === level)
    .sort((a, b) => a.officeId.localeCompare(b.officeId));
  for (const body of mine) {
    const hit = menusFor(api, body.level, body.officeId)
      .flatMap((menu) => menu.items)
      .find(
        (item) =>
          (item.kind === "law-amount" && item.series === series) ||
          (item.kind === "policy-question" && item.question === series),
      );
    // A repeal is a draft with the value 0 (an amount zeroed, a yes-or-no
    // law answered No): the same value dev mode's Repeal button sends, and
    // the seat's draft marks it blocked where the catalog does not allow it.
    if (hit?.allowed && (!hit.question || hit.canRepeal))
      return { officeId: body.officeId, body: null };
  }
  const serving = servingTermsOf(api, personId).length > 0;
  if (!serving) return { officeId: null, body: null };
  const names = [
    ...new Set(
      townSeats(api)
        .filter(
          (seat) => seat.office.level === level && bodyRow(seat.office.kind),
        )
        .map((seat) => seat.office.bodyName ?? seat.office.title),
    ),
  ].sort();
  return { officeId: null, body: names.length ? names.join(" or ") : null };
}

/**
 * The body's lawyer's warning on a bill whose authority row the drafting
 * engine marked disputed (DECISION-REGISTER, "A law changes the record
 * first", Sept 22: the city attorney warns the player), in the English
 * engine's words. A bill before the town's own body (its office is one of the
 * town's seats and its body row makes the place's law, the council the
 * executive engine staffs departments for) names the lawyer by the title of
 * the town's appointment whose post is its attorney or counsel (the City
 * Attorney the executive engine seats at the opening); any other bill, or a
 * town whose attorney post nobody was appointed to, names the body's lawyer
 * by the body as the bill's enacting clause names it.
 */
function disputedWarning(
  api: ReturnType<typeof coreAPI>,
  bill: BillRow,
): string | null {
  const body = bodyOf(api, bill.bodyOfficeId);
  if (!body) return null;
  const name = body.bodyName ?? body.governmentName;
  const townBody = townSeats(api).some(
    (s) => s.office.id === body.id && bodyRow(s.office.kind)?.law === "place",
  );
  const lawyer = townBody
    ? appointmentsIn(api, lawChain(api).townPlaceId).find((row) =>
        /-(attorney|counsel)$/.test(row.post),
      )?.title
    : undefined;
  // Every body has counsel; where the executive engine seated none (a county board in a place a council runs, a township
  // board, a state chamber) the paper names the role by the body, never a person.
  return controls.bill.authorityDisputed.replace(
    "{who}",
    lawyer ?? controls.bill.counsel.replace("{body}", name),
  );
}

/**
 * The amount a budget-line section sets its line to: the engine's own after
 * (the line in force plus the change), else the change on the amount the
 * section names it is made on.
 */
function lineSets(
  provision: Provision,
  section: { after: { value: number | null } } | null,
): number {
  return typeof section?.after.value === "number"
    ? section.after.value
    : (provision.of ?? 0) + provision.value;
}

/**
 * The bill as one paper document, read from its records: the designation and
 * title in the English engine's words, the sponsor by name, each section with
 * the estimate the records give for it (the statute it amends with the values
 * before and after, the budget line and its amount, the simulation's own cost
 * estimate) and its own authority row, the lawyer's warning where a row is
 * disputed, the floor date and whip, and the vote and signature records when
 * the body has made them. Every figure is a record read; the screen formats
 * but never computes.
 */
export function billPaper(core: CoreState, billId: string) {
  if (!core.modules.has(LEGISLATURE)) throw new Error("No bills on record.");
  const api = coreAPI(core);
  const bill = billById(api, billId) as unknown as BillRow | undefined;
  if (!bill) throw new Error("That bill is not before any body.");
  const form = billForm(api, bill);
  const composed = composeBill({
    ...bill,
    effective: form.effectiveSection,
    before: form.sections.map((section) => section.before),
  });
  const titled = billTitleOf({
    form: bill.form,
    provisions: bill.provisions,
    budgetFor: bill.budgetFor,
  });
  const names = { ...policyNames(), ...budgetLineNames() };
  // A fee's section cites what the government's charge is today: the records the draft card reads.
  const billBody = bodyOf(api, bill.bodyOfficeId);
  const billGovernment = governmentOfJurisdiction(
    api,
    bodyRow(billBody?.kind ?? "")?.jurisdiction ?? billBody?.jurisdiction ?? "",
  );
  const billCharges = billGovernment
    ? chargedServicesOf(api, billGovernment.id)
    : [];
  const sections = bill.provisions.map((provision, index) => {
    const subject = bill.title?.subjects[index] ?? null;
    const purpose =
      titled?.sections.find((row) => row.index === index)?.purpose ?? null;
    const named =
      (subject ? names[subject.key] : undefined) ??
      (provision.question ? names[provision.question] : undefined) ??
      (provision.series ? names[provision.series] : undefined) ??
      null;
    const section = form.sections[index] ?? null;
    // Preserve the exact amount on a single-line bill. Keep the usual
    // rounded wording for a full budget.
    const clause =
      composed?.sections[index] ??
      (provision.kind === "budget-line" && named
        ? budgetSectionSaid(
            named,
            (bill.provisions.length === 1 ? dollars : moneySaid)(
              lineSets(provision, section),
            ),
          )
        : purpose && named
          ? `${named}: ${purpose}`
          : (purpose ?? named));
    // The section's authority row as the drafting engine recorded it.
    const authority = bill.authority[index];
    return {
      index,
      key: subject?.key ?? null,
      text: clause,
      authority: authority
        ? {
            allowed: authority.allowed,
            warning: authority.warning,
            reason: authority.reason,
          }
        : null,
      estimate: {
        // The bill that passed the law this section amends, said as the section
        // text names it ("Ordinance 2025-3"): the record's designation and form
        // through the English engine's `spokenDesignation`.
        statute: section?.before.statute
          ? spokenDesignation(
              section.before.statute,
              section.before.statuteForm ?? "",
            )
          : null,
        lawId: section?.before.lawId ?? null,
        beforeValue: section?.before.value ?? null,
        beforeUnit: section?.before.unit ?? null,
        ...feeCharge(
          provision.series,
          section,
          billCharges,
          // The level in force is the first section's "before"; a later step of the same fee follows an earlier one.
          form.sections[
            bill.provisions.findIndex((p) => p.series === provision.series)
          ]?.before.value ?? null,
          bill.provisions.findIndex((p) => p.series === provision.series) ===
            index,
        ),
        afterValue: section?.after.value ?? null,
        afterUnit: section?.after.unit ?? null,
        // The date this section names for itself (a phase-in's step), or
        // null when it takes effect by the bill's closing section.
        effectiveDate: section?.after.effectiveDate ?? null,
        line: provision.line ?? null,
        // The amount the bill sets the line to for the year: the change added
        // to the amount it is made on, as the law would pay it.
        lineNewMinor:
          provision.kind === "budget-line"
            ? lineSets(provision, section)
            : null,
        ofMinor: provision.of ?? null,
      },
    };
  });
  const floor = floorOf(core, bill);
  return {
    id: bill.id,
    number: bill.number,
    spoken: spokenDesignation(bill.number, bill.form.kind),
    title:
      composed?.title ??
      titled?.title ??
      spokenDesignation(bill.number, bill.form.kind),
    // The name a list calls it by, where its policy has one.
    shortTitle: titled?.title ?? null,
    purpose: titled?.purpose ?? null,
    sponsor: personName(core, bill.sponsorId),
    bodyOfficeId: bill.bodyOfficeId,
    sections,
    authorityWarning: bill.authority.some((row) => row.warning === "disputed")
      ? disputedWarning(api, bill)
      : null,
    effective: composed?.effective ?? null,
    estimate: {
      workers: bill.costEstimate.workersRaised,
      payMinor: bill.costEstimate.annualPayMinor,
      note: bill.costEstimate.note,
    },
    agendaDate: floor.agendaDate ?? null,
    floorDate: floor.floorDate,
    whip: floor.whip,
    votes: votesOn(api, bill.id).map((row) => ({
      ...row,
      name: personName(core, row.memberId),
    })),
    tally: tallyOf(votesOn(api, bill.id)),
    decision:
      bill.status === "drafted"
        ? null
        : {
            status: bill.status,
            passedOn: bill.passedOn ?? null,
            // The day the bill's fate was decided: its veto was beaten, it passed, or a vote or a committee ended it.
            decidedOn:
              (bill.status === "overridden"
                ? core.durableLog.get(`veto-override:${bill.id}`)?.date
                : bill.passedOn) ??
              bill.failedOn ??
              null,
          },
  };
}

/**
 * The picture of a body's own meeting room, by its kind and size (scene-places
 * bodyPlaces and bodyPlacesBySize); null when the person does not sit on it.
 * The body scene and any scene staged in that chamber show the same room.
 */
export function bodyPicture(
  core: CoreState,
  personId: string,
  officeId: string,
  watching = false,
): string | null {
  const body = roomBody(core, personId, officeId, watching);
  if (!body) return null;
  const places = scenePlaces.bodyPlaces as unknown as Record<string, string[]>;
  // A legislature with no upper chamber on record meets in a one-house chamber.
  const kind =
    body.kind === "legislature-lower" &&
    !allOffices(coreAPI(core)).some((row) => row.kind === "legislature-upper")
      ? "legislature-unicameral"
      : body.kind;
  // A council's room by its seats, a county board's by the town's size.
  const sized = (
    scenePlaces.bodyPlacesBySize as unknown as Record<
      string,
      { underSeats?: number; underPopulation?: number; places: string[] }[]
    >
  )[kind]?.find((row) =>
    row.underSeats !== undefined
      ? (officeById(coreAPI(core), officeId)?.seats ?? body.members.length) <
        row.underSeats
      : Number(core.placeMetadata?.referencePopulation ?? 0) <
        (row.underPopulation ?? 0),
  )?.places;
  const place =
    [...(sized ?? []), ...(places[kind] ?? []), ...places.default!].find(
      hasBackdrop,
    ) ?? places.default![0]!;
  return place;
}

/** The body in its meeting room: the player at the front, colleagues behind. */
export function bodyScene(
  core: CoreState,
  personId: string,
  officeId: string,
  minute: number,
  watching = false,
) {
  const body = roomBody(core, personId, officeId, watching);
  if (!body) throw new Error("You don't sit on that body.");
  const place = bodyPicture(core, personId, officeId, watching)!;
  const cast = [
    ...body.members.filter((m) => m.you),
    ...body.members.filter((m) => !m.you),
  ].map((m) => ({
    id: m.key.replace(/^official:/, ""),
    name: m.name,
    reason: m.you ? ("you" as const) : ("official" as const),
  }));
  // Use the chamber's full seat count, never the number on this ballot.
  // A candidacy or certification by itself is not a seat at the table.
  const office = officeById(coreAPI(core), officeId);
  const member = !watching && body.members.some((m) => m.you);
  const council = body.kind === "council" && office && (watching || member);
  const town = townArt(core);
  const seat = member && office ? office.kind : undefined;
  const jurisdiction = office?.jurisdiction;
  const backdrop =
    seat === "us-house"
      ? drawing("House-Aisle")
      : seat === "us-senate"
        ? drawing("Senate-Aisle")
        : seat === "legislature-upper" && jurisdiction === "US-MN"
          ? drawing("Minnesota-Senate")
          : seat === "legislature-lower" && jurisdiction === "US-MN"
            ? drawing("Minnesota-House")
            : seat === "legislature-lower" && jurisdiction === "US-PA"
              ? drawing("Pennsylvania-House")
              : seat === "legislature-lower" &&
                  jurisdiction === "US-NE" &&
                  place === "state-legislative-chamber-unicameral"
                ? drawing("Norris-Chamber")
                : body.kind === "township-board" &&
                    town.small &&
                    office?.seats === 5 &&
                    (watching || member)
                  ? drawing(member ? "Vernon-Seat" : "Vernon-Resident")
                  : council &&
                      town.metro &&
                      place === "council-chamber-large" &&
                      /\bcity\b/i.test(office.governmentName)
                    ? drawing(member ? "Metro-Seat" : "Metro-Floor")
                    : council && office.seats === 7
                      ? drawing(member ? "Council-Seat" : "Council-Forward")
                      : council &&
                          place !== "council-chamber-large" &&
                          (/\bcity council\b/i.test(office.bodyName ?? "") ||
                            (/\bcommon council\b/i.test(
                              office.bodyName ?? "",
                            ) &&
                              /\bcity\b/i.test(office.governmentName)))
                        ? drawing(member ? "Prairie-Seat" : "Prairie-Floor")
                        : backdropFor(core, place, minute);
  return {
    title: body.title,
    place,
    backdrop,
    ...peopleHere(core, backdrop.file, cast),
  };
}

/**
 * A body's members as the meeting panel draws them: each with their headshot (the
 * face they wear in the chamber), party and the key their votes are recorded under.
 */
export function bodyMembers(
  core: CoreState,
  personId: string,
  officeId: string,
  place: string,
  watching = false,
) {
  const body = roomBody(core, personId, officeId, watching);
  return (body?.members ?? []).map((m) => {
    const id = m.key.replace(/^official:/, "");
    return {
      key: m.key,
      name: m.name,
      // The name under a face, as the drawing puts it: the family name.
      short: core.people.get(id as never)?.familyName ?? null,
      // Every member is named by the office they hold, not only those the
      // room's strip of faces had space for.
      title: servingOffices(core, id)[0] ?? null,
      party: m.party ?? null,
      you: m.you,
      face: faceOf(core, id, place),
    };
  });
}

/**
 * The bill catalog for a body: each law area's policies and budget lines that
 * its level can pass, with the amount in force today and whether the state
 * lets a town act (`billCatalog`, never the raw catalog file).
 */
// The catalog may show a higher government's rule. A repeal must target
// this body's own active row, not a parent, a future law or an ended one.
export function canRepealQuestion(
  api: ReturnType<typeof coreAPI>,
  officeId: string,
  question: string,
) {
  const level = bodyReach(api, officeId);
  const jurisdiction = bodyJurisdiction(api, officeId);
  return yesLevels(api, policySeriesAtLevel(question, level)).some(
    (row) => row.jurisdiction === jurisdiction && row.level === level,
  );
}
function checkQuestion(
  api: ReturnType<typeof coreAPI>,
  officeId: string,
  input: { question?: string; value?: number },
) {
  if (
    input.question &&
    !((input.value ?? 1) > 0) &&
    !canRepealQuestion(api, officeId, input.question)
  )
    throw new Error("No rule in force to repeal.");
}

function menusFor(
  api: ReturnType<typeof coreAPI>,
  bodyLevel: string,
  officeId: string,
) {
  const lineNames = budgetLineNames();
  const level =
    bodyLevel === "federal" || bodyLevel === "state" || bodyLevel === "county"
      ? bodyLevel
      : "city";
  const body = bodyOf(api, officeId);
  // A senator's seat is of a state; its lawmaking body is the one US chamber.
  const jurisdiction =
    bodyRow(body?.kind ?? "")?.jurisdiction ?? body?.jurisdiction;
  return billCatalog(api, level, jurisdiction).map((menu) => ({
    id: menu.id,
    name: menu.name,
    items: menu.topics
      .flatMap((topic) => topic.policies)
      .filter(
        (row) =>
          (row.kind === "policy-question" && row.question) ||
          (row.kind === "budget-line" && row.line) ||
          (row.kind === "law-amount" && row.series),
      )
      .map((row) => ({
        kind: row.kind,
        // A budget line by its name on the budgets screen, never its key.
        name:
          (row.kind === "budget-line" &&
            lineNames[`budget-line:${row.line}`]) ||
          row.name,
        ...(row.question
          ? {
              question: row.question,
              canRepeal: canRepealQuestion(api, officeId, row.question),
            }
          : {}),
        ...(row.line ? { line: row.line } : {}),
        ...(row.series ? { series: row.series } : {}),
        // A law that only grants or withdraws is picked, never typed.
        ...(row.series && amountWords(row.series)?.grant
          ? { onOff: true }
          : {}),
        ...(row.unit ? { unit: row.unit } : {}),
        // A fee: what the government's charge for it brings in, which the draft card shows as today's.
        ...(row.charge ? { charge: row.charge } : {}),
        inForce: row.inForce,
        // The amount the law in force holds, as the bill's paper cites it ("before"): the
        // draft card shows this beside the new amount so both screens say one thing.
        today: {
          value: row.inForce,
          unit: row.inForceUnit ?? row.unit ?? null,
          recordId: row.inForceRecordId,
        },
        allowed: row.authority.allowed,
        warning: row.authority.warning,
        reason: row.authority.reason,
      })),
  }));
}

/** Whether the person's bill to this body goes through a member (a single-seat executive's right). */
export function isByRequest(
  core: CoreState,
  personId: string,
  officeId: string | undefined,
): boolean {
  return bodiesOf(core, personId).some(
    (b) => b.officeId === officeId && "byRequest" in b && b.byRequest,
  );
}

/**
 * An executive sends one bill to the body that votes on their government's bills: the
 * member most inclined to carry it is asked (`proposeAsExecutive`, the one engine) and
 * answers from their own position and tie to the executive. Returns who was asked, what
 * they said and the bill when they carried it; a refusal files nothing.
 */
/** The one provision an executive's ask names, from the menu item and amount the player picked. */
/**
 * A fee bill names the fee it sets and whether it raises or lowers it (the
 * level is a percent of today's fee, so above 100 raises and below lowers),
 * which is what the bill's title is made from.
 */
/** A fee section's charge: what it brings in a year, the home's monthly figure, and the home's figure at the level the bill sets. */
function feeCharge(
  series: string | undefined,
  section: {
    before: { value: number | null };
    after: { value: number | null };
  } | null,
  charges: readonly {
    service: string;
    yearlyMinor: number | bigint;
    perHomeMonthMinor?: number | bigint | null;
  }[],
  inForceLevel: number | null,
  first: boolean,
) {
  const service =
    series && isFeeLevelSeries(series) ? FEE_LEVEL_SERVICES[series] : undefined;
  const row = service ? charges.find((c) => c.service === service) : undefined;
  if (!row) return {};
  // The charge row is at the level in force today; a section's new home figure scales it to its own level.
  const before = inForceLevel ?? FEE_LEVEL_BASELINE;
  const after = section?.after.value;
  return {
    charge: {
      // Only the first step reads today's figure; later steps say what the step before made it.
      first,
      yearlyMinor: String(row.yearlyMinor),
      perHomeMonthMinor:
        row.perHomeMonthMinor == null ? null : String(row.perHomeMonthMinor),
      // What a home pays at the level this step starts from (a later step starts from the one before).
      beforePerHomeMonthMinor:
        row.perHomeMonthMinor != null && inForceLevel
          ? String(
              Math.round(
                (Number(row.perHomeMonthMinor) *
                  (section?.before.value ?? inForceLevel)) /
                  inForceLevel,
              ),
            )
          : null,
      newPerHomeMonthMinor:
        row.perHomeMonthMinor != null && typeof after === "number" && before
          ? String(Math.round((Number(row.perHomeMonthMinor) * after) / before))
          : null,
    },
  };
}

function feeNaming(
  series: string,
  value: number | undefined,
): { policyId?: string; operation?: "raise" | "lower" } {
  if (!isFeeLevelSeries(series) || value === undefined) return {};
  return {
    policyId: `law:${series}`,
    operation: value >= FEE_LEVEL_BASELINE ? "raise" : "lower",
  };
}

function askProvision(
  api: ReturnType<typeof coreAPI>,
  body: { level: string },
  input: {
    officeId?: string;
    series?: string;
    question?: string;
    line?: string;
    total?: number;
    value?: number;
  },
): Provision {
  // New requests carry the displayed total. Older saves used a raw change.
  if (input.line && input.total !== undefined) {
    const before = menusFor(api, body.level, input.officeId!)
      .flatMap((m) => m.items)
      .find((i) => i.line === input.line)?.inForce;
    if (before == null || !Number.isSafeInteger(input.total))
      throw new Error("Unknown act from your seat.");
    return {
      kind: "budget-line",
      line: input.line,
      value: input.total - before,
      of: before,
    };
  }
  return input.line
    ? { kind: "budget-line", line: input.line, value: input.value ?? 0 }
    : input.series
      ? {
          kind: "law-amount",
          series: input.series,
          value: input.value ?? 0,
          unit:
            menusFor(api, body.level, input.officeId!)
              .flatMap((menu) => menu.items)
              .find((row) => row.series === input.series)?.unit ?? undefined,
          ...feeNaming(input.series, input.value),
        }
      : {
          kind: "policy-question",
          question: input.question ?? "",
          value: input.value ?? 1,
        };
}

/**
 * The members an executive may ask to carry this bill, with the one the engine would ask marked as
 * the likely yes (`likelyCarriers`, the ranking the ask itself reads).
 */
export function seatAskOptions(
  core: CoreState,
  personId: string,
  input: {
    officeId?: string;
    series?: string;
    question?: string;
    line?: string;
    total?: number;
    value?: number;
  },
  replayBill = false,
) {
  const api = coreAPI(core);
  const body = bodiesOf(core, personId).find(
    (b) => b.officeId === input.officeId && "byRequest" in b && b.byRequest,
  );
  if (!body) throw new Error("You can't send a bill to that body.");
  if (!replayBill) checkQuestion(api, body.officeId, input);
  const ranked = likelyCarriers(api, input.officeId!, [
    askProvision(api, body, input),
  ]);
  return {
    members: ranked.map((row, index) => ({
      key: row.key,
      name: personName(core, row.key),
      party: body.members.find((m) => m.key === row.key)?.party ?? null,
      // Marked only when the engine's ranking puts one member ahead.
      likely: index === 0 && row.total > (ranked[1]?.total ?? -Infinity),
    })),
  };
}

export function seatAsk(
  core: CoreState,
  personId: string,
  input: {
    officeId?: string;
    series?: string;
    question?: string;
    line?: string;
    total?: number;
    value?: number;
    /** The member the executive chose to ask; none asks the likeliest yes. */
    memberId?: string;
  },
  replayBill = false,
) {
  const api = coreAPI(core);
  const body = bodiesOf(core, personId).find(
    (b) => b.officeId === input.officeId && "byRequest" in b && b.byRequest,
  );
  if (!body) throw new Error("You can't send a bill to that body.");
  if (!replayBill) checkQuestion(api, body.officeId, input);
  const provision = askProvision(api, body, input);
  const asked = proposeAsExecutive(api, {
    bodyOfficeId: input.officeId!,
    provisions: [provision],
    byPlayer: true,
    ...(input.memberId ? { memberId: input.memberId } : {}),
  });
  if (!asked)
    throw new Error("No member of that body can be asked to carry it.");
  // The member asked is never the player: `proposeAsExecutive` skips the executive's own key,
  // and `bodiesOf` offers an executive only a body they do not sit on, so the engine's held
  // ask for the player (`awaitingPlayer`) cannot come back here and the screen has no line for it.
  if (asked.awaitingPlayer)
    throw new Error(
      "An executive's bill was asked of the player; the menu should not offer this body.",
    );
  // A no is kept with its reason and date (the ask's own row, `declinedAsks`) and can be asked
  // again later; the screen reads the reason back and says when the same member said no before.
  const reason = asked.carried ? null : publicDeclineReason(asked);
  const section = asked.provisions[0]!;
  const spoken =
    reason === "views" &&
    section.kind === "policy-question" &&
    section.question &&
    section.value > 0
      ? questionReasons(section.question, "against").reason
      : null;
  const earlier = declinedAsks(
    api,
    asked.askerId,
    asked.memberId,
    asked.bodyOfficeId,
  )
    .filter((row) => row.id !== asked.id)
    .map((row) => row.date);
  const seat = bodyMembersOf(api, input.officeId!).find(
    (row) => memberKey(row) === asked.memberId,
  );
  const person = api.state.people.get(asked.memberId);
  const words = pronounWords(
    person?.looks?.pronouns ?? pronounSetOfGender(seat?.identity.gender),
  );
  return {
    asked: {
      memberId: asked.memberId,
      // How the screen speaks of the member, from their record: null is the they form.
      pronouns: words
        ? {
            lower: words.lower,
            object: words.object,
            possessive: words.possessive,
          }
        : null,
      name: personName(core, asked.memberId),
      carried: asked.carried,
      askId: asked.id,
      billId: asked.billId,
      ...(reason ? { reason, ...(spoken ? { reasonWords: spoken } : {}) } : {}),
      ...(!asked.carried && earlier.length ? { earlier } : {}),
    },
  };
}
