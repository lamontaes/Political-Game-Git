/**
 * Law wiring, government operations and elections: in one played world (a
 * random place from all 56, the bench's world with every module installed),
 * each law is enacted, and the engine that decides under it is shown reading
 * it: the voting engine applies the four election laws to the roll (named
 * voters and counted groups) and the government that runs the election pays
 * for it from its administration line; term limits and the lobbying ban are
 * applied where a filing or a lobbyist is chosen; home rule is applied where
 * a body drafts a bill; ward lines are drawn by a commission; the
 * administration line hires and lays off real staff; and the public pay floor
 * raises every public job under it, named and counted. A repeal ends each.
 */
import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { setJournalTrace } from "../../../src/core2/journal-state";
import type { CoreAPI, CoreState, Source } from "../../../src/core2/types";
import {
  enactLaw,
  lawChain,
  LAWS_MODULE_ID,
} from "../../../src/core2/modules/laws";
import type { LawRowInput } from "../../../src/core2/laws-starting";
import {
  amendBudget,
  budgetsOf,
  governments,
} from "../../../src/core2/modules/budgets";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { OUTCOME_WEB_MODULE_ID } from "../../../src/core2/modules/outcome-web";
import {
  appliedOn,
  type LawAppliedRow,
} from "../../../src/core2/law-reach/applied";
import { localOfficesForPlace } from "../../../src/core2/offices-local";
import { councilElectionMethod } from "../../../src/core2/gov-rules/council-election-method";
import { allGovernmentUnits } from "../../../src/core2/reference/government-units";
import {
  electorateRoll,
  holdElection,
} from "../../../src/core2/modules/voting";
import { policyAuthority } from "../../../src/core2/policy-authority";
import { POLICY_QUESTIONS } from "../../../src/core2/policy-answers";
import {
  checkEligibility,
  fileCandidacy,
} from "../../../src/core2/modules/elections";
import { draftBill } from "../../../src/core2/modules/legislature";
import {
  OFFICES_MODULE_ID,
  townSeats,
  vacateSeat,
  type TermRow,
} from "../../../src/core2/modules/offices";
import {
  applyElectionLaws,
  lobbyingBarredUntil,
} from "../../../src/core2/law-reach/group-a-voting";
import { decideToRun } from "../../../src/core2/modules/candidacy";
import { govReport } from "../../../scripts/core2/gov-test-report";
import {
  currentStaff,
  mechanicRow,
  townOrganizations,
} from "../../../src/core2/law-reach/group-a-records";
import { outsideAccountOf } from "../../../src/core2/budgets-treasury";
import { drawPlace } from "../../golden-path/place";
import { realLocalities } from "../../../src/core2/places";
import { jobsAt } from "../../../src/core2/law-reach/group-b-money";
import {
  countedJob,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
import {
  PUBLIC_EMPLOYER_CLASSES,
  PUBLIC_PAY_FLOOR,
} from "../../../src/core2/public-pay-floor";

const P = "us-policy-positions:government-operations.";
const ALL_MAIL = `${P}all-mail-voting`;
const AUTO = `${P}automatic-voter-registration`;
const PHOTO = `${P}require-photo-id-to-vote`;
const SAME_DAY = `${P}same-day-voter-registration`;
const REDISTRICT = `${P}independent-redistricting`;
const TERM = `${P}legislative-term-limits`;
const LOBBY = `${P}ban-lobbying-after-office`;
const HOME_RULE = `${P}broaden-local-authority`;
const ADMIN = "budget-line:administration";
const VOTING_LAWS = [ALL_MAIL, AUTO, PHOTO, SAME_DAY];

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
// Cheap draws: a place is only built once its council elects by ward.
const DRAWS = 12;

/**
 * Wards are the only lines a commission draws in play, and few councils
 * elect by ward. The first draws are from all 56 places; the later ones are
 * from the councils whose own charter sets ward seats.
 */
function wardPlace(attempt: number) {
  // Only a place the bench world can build: a charter municipality the
  // place corpus does not list as a locality would throw at the build.
  const buildable = new Set(realLocalities().map((row) => row.key));
  const keys = allGovernmentUnits()
    .filter((unit) => {
      if (unit.unitType !== "municipality" || !unit.functionalActive)
        return false;
      const method = councilElectionMethod(unit);
      return method?.basis === "charter" && method.wardSeats > 0;
    })
    .map((unit) => unit.placeGeoid)
    .filter((key): key is string => !!key && buildable.has(key))
    .sort();
  const hash = createHash("sha256")
    .update(`${seed}:ward-place:${attempt}`)
    .digest("hex");
  const key = keys[parseInt(hash.slice(0, 8), 16) % keys.length]!;
  return { seed: hash, key, name: `ward charter ${key}`, state: "" };
}

const next = (api: CoreAPI, days = 1) =>
  addDays(makeIsoDate(api.state.date), days);

function setQuestion(api: CoreAPI, key: string, value: 0 | 1, tag: string) {
  const laws = api.moduleState(LAWS_MODULE_ID).table("laws");
  const date = next(api);
  const ids: string[] = [];
  for (const { level, jurisdiction } of lawChain(api).levels) {
    const latest = (
      laws.query("bySeries", [jurisdiction, key]) as unknown as LawRowInput[]
    )
      .filter((r) => r.effectiveDate <= api.state.date)
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
    if (value === 0 && latest?.value !== 1) continue;
    // A yes goes in at the state's level, which is where election law lives.
    if (value === 1 && level !== "state") continue;
    ids.push(
      enactLaw(api, {
        jurisdiction,
        level,
        series: key,
        value,
        effectiveDate: date,
        measureId: `law-wiring-government-${tag}`,
        citation: "Law-wiring test",
      }).id,
    );
  }
  return ids;
}

const contestsOf = (api: CoreAPI) =>
  api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .rows() as unknown as ContestRow[];

const open = (api: CoreAPI, key: string) =>
  appliedOn(api, key).filter((r) => !r.endedOn);

describe(`government operations laws are applied by their engines (seed ${seed})`, () => {
  it("applies each law, moves the money, moves the outcome, and a repeal ends it", () => {
    const tried: string[] = [];
    const posts: { id: string; gross: number }[] = [];
    setJournalTrace((input) => {
      let gross = 0;
      for (const p of input.postings)
        if (p.deltaMinor > 0) gross += p.deltaMinor;
      posts.push({ id: `${input.id} ${input.sourceRef.id}`, gross });
    });
    const priorBookkeeping = setBookkeeping(false);
    try {
      for (let attempt = 0; attempt < DRAWS; attempt++) {
        const drawn =
          attempt < 4
            ? drawPlace(seed, `law-wiring-government-${attempt}`)
            : wardPlace(attempt);
        // Wards are the only lines a commission draws in play: a place whose
        // council elects no seat by ward is redrawn without being built.
        if (
          !localOfficesForPlace(drawn.key, drawn.seed).some((o) => o.wardSeats)
        ) {
          tried.push(`${drawn.name} (${drawn.key}): council elects at large`);
          continue;
        }
        const where = `seed ${seed}, ${drawn.name} (${drawn.key}), attempt ${attempt}`;
        const core = buildBenchWorld(drawn.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: drawn.key,
        }).core as CoreState;
        const api = coreAPI(core);
        const admin = governments(api).find(
          (g) => g.level === "county" || g.level === "city",
        );
        if (!admin || core.people.size === 0) {
          tried.push(
            `${drawn.name} (${drawn.key}): no administering government or no people`,
          );
          continue;
        }

        // The town must elect a council seat by ward, or no commission has
        // lines to draw: redraw the place when it does not.
        const election =
          contestsOf(api)
            .filter(
              (c) =>
                c.electionDate > api.state.date &&
                c.family === "municipalOffice" &&
                c.district !== null,
            )
            .sort((a, b) => a.electionDate.localeCompare(b.electionDate))[0] ??
          null;
        if (!election) {
          tried.push(
            `${drawn.name} (${drawn.key}): no council ward contest ahead`,
          );
          continue;
        }

        // Start from no election law in force, then enact all four.
        for (const key of [...VOTING_LAWS, REDISTRICT, TERM, LOBBY, HOME_RULE])
          setQuestion(api, key, 0, "clear");
        advanceCore(core, next(api, 2));
        const lawIds = new Map<string, string[]>();
        for (const key of [...VOTING_LAWS, REDISTRICT, TERM, LOBBY, HOME_RULE])
          lawIds.set(key, setQuestion(api, key, 1, "enact"));
        const enactedOn = api.state.date;
        // The law the test enacted, or a later yes a body in play passed over it.
        const inForce = (key: string) => [
          ...(lawIds.get(key) ?? []),
          ...(
            api
              .moduleState(LAWS_MODULE_ID)
              .table("laws")
              .rows() as unknown as LawRowInput[]
          )
            .filter(
              (row) =>
                row.series === key &&
                row.value === 1 &&
                row.effectiveDate >= enactedOn,
            )
            .map((row) => row.id),
        ];
        for (const [key, ids] of lawIds)
          expect(ids.length, `${where}: ${key} enacted`).toBeGreaterThan(0);

        // The administration line: raise it.
        const gov = governments(api).find((g) => g.level === "city") ?? admin;
        const budget = [...budgetsOf(api, gov.id)].sort(
          (a, b) => b.fiscalYear - a.fiscalYear,
        )[0];
        const base = budget?.spendingMinor.administration ?? 0;
        // Staffing follows the line in whole positions: the raise funds at least one more at the town's largest employer.
        const staff = Math.max(
          1,
          ...townOrganizations(api, "cityGovernment").map(
            (o) => currentStaff(api, o.id).length,
          ),
        );
        const delta = Math.max(
          10_000_000,
          Math.round(base * 0.3),
          Math.ceil(base / staff),
        );
        amendBudget(api, {
          governmentId: gov.id,
          line: "administration",
          deltaMinor: delta,
          measureId: "law-wiring-government-admin",
        });
        // The government that runs the election, as the voting engine picks
        // it: it pays what it holds and owes the rest until cash arrives.
        const electionAdmin = ["county", "city", "state"]
          .map((level) => governments(api).find((g) => g.level === level))
          .find((g) => g !== undefined)!;
        const owedOf = (key: string) =>
          Number(
            mechanicRow(api, `election-cost-owed:${key}:${electionAdmin.id}`)
              ?.facts.owedMinor ?? 0,
          );
        const owedAtStart = new Map(VOTING_LAWS.map((k) => [k, owedOf(k)]));
        const start = posts.length;
        advanceCore(core, next(api, 35));
        // The state's own legislature, in play, may repeal an election law the
        // test enacted before its rows are read: that state is no subject.
        const repealed = VOTING_LAWS.filter((key) =>
          (
            api
              .moduleState(LAWS_MODULE_ID)
              .table("laws")
              .rows() as unknown as LawRowInput[]
          ).some(
            (row) =>
              row.series === key &&
              row.value === 0 &&
              row.effectiveDate > enactedOn &&
              row.effectiveDate <= api.state.date &&
              !String(row.terms?.enactedBy ?? "").startsWith(
                "law-wiring-government",
              ),
          ),
        );
        if (repealed.length) {
          tried.push(
            `${drawn.name} (${drawn.key}): the state repealed ${repealed.join(", ")} in play`,
          );
          continue;
        }

        // Registration: photo ID and automatic registration reach named
        // voters and counted groups, and the administering government paid.
        for (const key of [PHOTO, AUTO, SAME_DAY, ALL_MAIL]) {
          const rows = open(api, key);
          expect(rows.length, `${where}: ${key} applied rows`).toBeGreaterThan(
            0,
          );
          const named = rows.filter((r) => r.target === "person");
          const groups = rows.filter((r) => r.target === "group");
          expect(named.length, `${where}: ${key} named voters`).toBeGreaterThan(
            0,
          );
          expect(
            groups.length,
            `${where}: ${key} counted voter groups reached`,
          ).toBeGreaterThan(0);
          if (key === PHOTO || key === AUTO)
            expect(
              groups.some((g) => g.amountMinor > 0),
              `${where}: ${key} costs a counted group something`,
            ).toBe(true);
          for (const r of rows) {
            expect(r.engine, r.id).toBe("core2-voting-v1");
            expect(
              inForce(key),
              `${where}: ${r.id} cites the enacted law`,
            ).toContain(r.lawId);
          }
          for (const g of groups)
            expect(
              g.count,
              `${where}: ${g.id} stands for people`,
            ).toBeGreaterThanOrEqual(1);
        }
        const paid = (key: string) =>
          posts
            .slice(start)
            .filter((p) => p.id.includes(`election-admin:${key}:`))
            .reduce((n, p) => n + p.gross, 0);
        // What the laws cost reached the treasury's books: paid, or owed where
        // its cash ran short (what it paid plus what it now owes beyond the
        // debt it started with).
        const charged = (key: string) =>
          paid(key) + owedOf(key) - (owedAtStart.get(key) ?? 0);
        expect(
          charged(PHOTO),
          `${where}: photo ID issuance paid or owed by ${electionAdmin.id}`,
        ).toBeGreaterThan(0);
        expect(
          charged(AUTO),
          `${where}: automatic registration paid or owed by ${electionAdmin.id}`,
        ).toBeGreaterThan(0);

        // The administration line pays real staff: the employer is funded,
        // and the jobs engine fills the openings it posts from named and
        // counted seekers alike, each hire recorded.
        // The funded opening is taken only by a seeker whose finding progress
        // reaches one at a monthly jobs review (the 1st) while the opening is
        // already past its vacancy wait (jobs.ts reviewRegionalFinds; 36 to 49
        // days for a government, vacancyDays); a seeker who reaches one before
        // that takes a regional job instead. So play on a week at a time, up
        // to the longest wait, the month to the next review and two weekly
        // rounds (98 days after the change), until the hire is recorded.
        let playedDays = 35;
        const hired = () =>
          open(api, ADMIN).find((r) => r.what === "hired-on-budget-line");
        while (playedDays < 98 && !hired()) {
          advanceCore(core, next(api, 7));
          playedDays += 7;
        }
        const staffRows = open(api, ADMIN);
        const firstHire = hired();
        process.stdout.write(
          `${where}: administration hire ${firstHire ? `${firstHire.targetId} at ${firstHire.id} by ${core.date}` : "none"}, ${playedDays} days after the change\n`,
        );
        expect(
          staffRows.filter((r) => r.target === "organization").length,
          `${where}: administration staffing applied to an employer`,
        ).toBeGreaterThan(0);
        const lineHires = staffRows.filter(
          (r) => r.what === "hired-on-budget-line",
        );
        expect(
          lineHires.length,
          `${where}: someone hired on the raised administration line`,
        ).toBeGreaterThan(0);
        for (const r of lineHires)
          expect(r.engine, `${where}: ${r.id}`).toBe("jobs");

        // The state's redistricting commission is paid at the month's close
        // out of the state's administration line.
        const commission = open(api, REDISTRICT).filter(
          (r) => r.what === "redistricting-commission-funded",
        );
        expect(
          commission.length,
          `${where}: the state's commission funded`,
        ).toBeGreaterThan(0);
        expect(
          posts
            .slice(start)
            .filter((p) => p.id.includes("redistricting-commission:"))
            .reduce((n, p) => n + p.gross, 0),
          `${where}: the commission's pay on the journal`,
        ).toBeGreaterThan(0);

        // The revolving-door law: a council seat is worth less to someone
        // who does not hold it, read when they weigh running.
        const weigher = [...core.people.values()].find(
          (p) =>
            p.alive &&
            p.placeId === lawChain(api).townPlaceId &&
            !townSeats(api).some((s) => s.holder?.personId === p.id),
        );
        expect(weigher, `${where}: a resident to weigh the seat`).toBeDefined();
        const weighed = decideToRun(
          api,
          weigher!.id,
          {
            contestId: election.id,
            officeName: election.title,
            filingDeadline: election.filingDeadline,
            sourceIds: [election.id],
          },
          true,
        );
        expect(
          weighed?.reasons.afterOffice,
          `${where}: ${weigher!.id} weighed the revolving-door law`,
        ).toBeLessThan(0);

        // Home rule: a question the state's grant decides (a power cell the
        // catalog marks unknown) is one a council may answer under it.
        // Checking what a council may do, as a screen does, records nothing;
        // drafting a bill under it records the government the grant let.
        const homeRuleRowsBefore = open(api, HOME_RULE).length;
        const homeRuleQuestion =
          Object.keys(POLICY_QUESTIONS).find((question) => {
            const source = policyAuthority(api, question, "city").source;
            const row = api
              .moduleState(LAWS_MODULE_ID)
              .table("laws")
              .get(source) as unknown as LawRowInput | undefined;
            return row?.series === HOME_RULE && row.value === 1;
          }) ?? "";
        expect(
          open(api, HOME_RULE).length,
          `${where}: checking what a council may do recorded home rule`,
        ).toBe(homeRuleRowsBefore);
        const homeRuleCouncil = townSeats(api).find(
          (s) =>
            (s.office.kind === "council" ||
              s.office.kind === "township-board") &&
            s.holder?.personId,
        );
        if (homeRuleQuestion && homeRuleCouncil)
          draftBill(api, {
            bodyOfficeId: homeRuleCouncil.office.id,
            sponsorId: homeRuleCouncil.holder!.personId!,
            provisions: [
              {
                kind: "policy-question",
                question: homeRuleQuestion,
                value: 1,
              },
            ],
          });
        if (!homeRuleQuestion || !open(api, HOME_RULE).length) {
          tried.push(
            `${drawn.name} (${drawn.key}): no question's power cell is decided by home rule`,
          );
          continue;
        }
        // Term limits: each legislative seat's incumbent files to run again,
        // and the filing reads the limit. A screen's preview of eligibility
        // records nothing.
        const termRowsBefore = open(api, TERM).length;
        const incumbents = contestsOf(api)
          .filter((c) => c.incumbentTermId !== null)
          .map((contest) => ({
            contest,
            personId: (
              api
                .moduleState(OFFICES_MODULE_ID)
                .table("terms")
                .get(contest.incumbentTermId!) as unknown as TermRow | undefined
            )?.personId,
          }))
          .filter((row) => row.personId);
        for (const { contest, personId } of incumbents)
          checkEligibility(api, personId!, contest.id);
        expect(
          open(api, TERM).length,
          `${where}: previewing eligibility recorded the term limit`,
        ).toBe(termRowsBefore);
        for (const { contest, personId } of incumbents)
          fileCandidacy(api, {
            personId: personId!,
            contestId: contest.id,
            platform: [],
          });
        // Election day: ballots mailed, registrations at the polls, wards.
        const before = posts.length;
        const owedBeforeDay = new Map(VOTING_LAWS.map((k) => [k, owedOf(k)]));
        // The election day itself is a year of simulation away, more memory
        // than a played world allows a test: the voting engine's own
        // election-day function runs on the ward contest today.
        holdElection(api, election.id);
        const day = posts.slice(before);
        const dayPaid = (key: string) =>
          day
            .filter((p) => p.id.includes(`election-admin:${key}:`))
            .reduce((n, p) => n + p.gross, 0);
        const dayCharged = (key: string) =>
          dayPaid(key) + owedOf(key) - (owedBeforeDay.get(key) ?? 0);
        expect(
          dayCharged(ALL_MAIL),
          `${where}: ballots mailed, paid or owed by ${electionAdmin.id}`,
        ).toBeGreaterThan(0);
        expect(
          dayCharged(SAME_DAY),
          `${where}: polls registrations, paid or owed by ${electionAdmin.id}`,
        ).toBeGreaterThan(0);
        // Another contest on the same ballot mails no voter a second ballot:
        // the county pays for each voter once that day. The town's other
        // contest that day is held if it has one; otherwise the second
        // contest's election-day charge runs on the same roll, as the voting
        // engine runs it for every contest it holds (`voting.ts`).
        const sameBallot = contestsOf(api).find(
          (c) =>
            c.id !== election.id && c.electionDate === election.electionDate,
        );
        const mailedOnce = dayCharged(ALL_MAIL);
        const rowsOnce = new Map(
          open(api, ALL_MAIL).map((r) => [r.id, r.amountMinor]),
        );
        const second = posts.length;
        if (sameBallot) holdElection(api, sameBallot.id);
        else
          applyElectionLaws(
            api,
            "vote",
            electorateRoll(api),
            `${election.id}:same-ballot`,
          );
        const secondPaid = posts
          .slice(second)
          .filter((p) => p.id.includes(`election-admin:${ALL_MAIL}:`))
          .reduce((n, p) => n + p.gross, 0);
        expect(
          dayPaid(ALL_MAIL) +
            secondPaid +
            owedOf(ALL_MAIL) -
            (owedBeforeDay.get(ALL_MAIL) ?? 0),
          `${where}: ${sameBallot?.id ?? "a second contest"} charged the ballots again`,
        ).toBe(mailedOnce);
        for (const [id, amount] of rowsOnce)
          expect(
            open(api, ALL_MAIL).find((r) => r.id === id)?.amountMinor,
            `${where}: ${id} charged twice for one ballot`,
          ).toBe(amount);

        // The voting laws' turnout links are carried by the law reach's
        // turnout relief (electionLawTurnoutCost), which the voting engine
        // takes off each voter's cost, so the outcome web does not run them.
        const months = (
          api
            .moduleState(OUTCOME_WEB_MODULE_ID)
            .table("months")
            .rows() as unknown as {
            effects: Record<string, number>;
          }[]
        ).filter((m) => m.effects);
        for (const link of [
          "all-mail-voting-to-turnout",
          "same-day-registration-to-youth-turnout",
        ])
          expect(
            months.some((m) => m.effects[link] !== undefined),
            `${where}: the web leaves the carried ${link} alone`,
          ).toBe(false);

        // The lobbying ban: a council member resigns through the offices
        // engine, and the interest-groups engine's own question is asked.
        const held = townSeats(api).find((s) => s.holder?.personId);
        expect(held, `${where}: a seated official`).toBeDefined();
        const former = held!.holder!.personId!;
        vacateSeat(api, held!.seat.id, "resigned");
        const barredUntil = lobbyingBarredUntil(api, former);
        expect(
          barredUntil,
          `${where}: ${former} barred from lobbying`,
        ).not.toBe(null);

        // The other laws were applied by their engines, citing the enacted law.
        for (const [key, what] of [
          [TERM, ["kept-off-ballot", "term-count-checked"]],
          [LOBBY, ["barred-from-lobbying"]],
          [HOME_RULE, ["home-rule-lets-body-legislate"]],
          [
            REDISTRICT,
            [
              "ward-lines-drawn-by-commission",
              "redistricting-commission-funded",
            ],
          ],
        ] as const) {
          const rows = open(api, key);
          expect(rows.length, `${where}: ${key} applied rows`).toBeGreaterThan(
            0,
          );
          for (const r of rows) {
            expect(what, `${where}: ${r.id}`).toContain(r.what);
            expect(inForce(key), `${where}: ${r.id} cites the law`).toContain(
              r.lawId,
            );
          }
        }

        // The record of each law: an applied row, the money on the journal
        // and the person, group or government reached, by id.
        const moneyOf = (needle: string) =>
          posts.find((p) => p.gross > 0 && p.id.includes(needle))?.id ?? null;
        // A named hire's payroll cites the line (its job is the funded
        // position's); a counted hire is paid in its employer's wage post.
        const hire =
          lineHires.find((r) => r.target === "person") ?? lineHires[0];
        // A line hire's pay: a named hire's payroll under their commitment
        // (its job is the funded position's, so the post cites the line); a
        // counted hire's in the wage flow that pays their job.
        const rt = residentsRuntime(core);
        const countedHireJob = hire
          ? [...(rt?.jobs.values() ?? [])].find(
              (j) => j.personId === hire.targetId && j.endsAt === undefined,
            )
          : undefined;
        const hireFlow = countedHireJob
          ? rt?.wageFlowByJob.get(countedHireJob.id)
          : undefined;
        // A named hire is paid on the employer's own pay calendar; one that
        // pays monthly pays a late-month hire after the window above, so the
        // world plays on to the first payday (at most nine weeks).
        const hireCalendar = hire
          ? [...core.work.payrollCalendars.values()].find((cal) =>
              cal.workCommitmentIds.some((id) => id.endsWith(hire.targetId)),
            )
          : undefined;
        let waited = 0;
        for (; waited < 63 && hireCalendar && !moneyOf(ADMIN); waited += 7)
          advanceCore(core, next(api, 7));
        if (waited)
          console.log(
            `${where}: the line's hire was first paid ${waited} days after the window (${hireCalendar?.rule}, first payday ${hireCalendar?.firstPaydayAt})`,
          );
        const hirePay =
          moneyOf(ADMIN) ??
          (hireFlow
            ? (posts.find((p) => p.gross > 0 && p.id.includes(hireFlow.id))
                ?.id ?? null)
            : null);
        const reached = Object.fromEntries(
          [...VOTING_LAWS, REDISTRICT, TERM, LOBBY, HOME_RULE, ADMIN].map(
            (key) => {
              const rows = open(api, key);
              const row =
                rows.find((r) => r.target === "person") ??
                rows.find((r) => r.target === "group") ??
                rows[0];
              const money =
                key === REDISTRICT
                  ? moneyOf("redistricting-commission:")
                  : key === ADMIN
                    ? hirePay
                    : VOTING_LAWS.includes(key)
                      ? moneyOf(`election-admin:${key}:`)
                      : null;
              return [
                key,
                {
                  applied: row?.id ?? null,
                  reached: row ? `${row.target} ${row.targetId}` : null,
                  money,
                },
              ];
            },
          ),
        );
        // The line's money reached a hire: a named hire's payroll citing the
        // line, or the wage flow that pays a counted hire.
        expect(
          hirePay,
          `${where}: the administration line's hire was paid (${hire?.id}, hired ${hire?.since}, today ${api.state.date}; ${lineHires.length} line hires; named job ${
            [...core.jobs.values()]
              .filter((j) => j.personId === hire?.targetId)
              .map((j) => `${j.id}${j.endsAt ? ` to ${j.endsAt}` : ""}`)
              .join(", ") || "none"
          }; counted job ${countedHireJob?.id ?? "none"}; calendar ${hireCalendar ? `${hireCalendar.rule} first payday ${hireCalendar.firstPaydayAt}` : "none"}; posts naming the person ${
            posts.filter((p) => p.id.includes(hire?.targetId ?? "-")).length
          })`,
        ).not.toBeNull();
        govReport(
          "law-wiring-government",
          JSON.stringify({
            seed,
            place: where,
            election: election.id,
            adminHire: hire
              ? {
                  row: hire.id,
                  job: countedHireJob?.id ?? null,
                  flow: hireFlow?.id ?? null,
                  payerId: hireFlow?.payerId ?? null,
                  lastPaidMinor:
                    (hireFlow as { lastPaidMinor?: number } | undefined)
                      ?.lastPaidMinor ?? null,
                }
              : null,
            reached,
          }),
        );

        // Repeal every law: each engine's rows end.
        for (const key of [...VOTING_LAWS, REDISTRICT, TERM, LOBBY, HOME_RULE])
          setQuestion(api, key, 0, "repeal");
        amendBudget(api, {
          governmentId: gov.id,
          line: "administration",
          deltaMinor: -delta,
          measureId: "law-wiring-government-admin-undo",
        });
        advanceCore(core, next(api, 3));
        for (const key of [...VOTING_LAWS, REDISTRICT, TERM, LOBBY, HOME_RULE])
          expect(
            open(api, key).map((r: LawAppliedRow) => r.id),
            `${where}: ${key} ended after repeal`,
          ).toEqual([]);
        // The treasury ends a row for a law that no longer raises a line at its
        // month's close (the 1st; budgets-treasury.ts endLineLaws), so play past
        // the next close before reading the staffing rows.
        const afterClose = addDays(
          makeIsoDate(`${api.state.date.slice(0, "YYYY-MM".length)}-01`),
          33,
        ).slice(0, "YYYY-MM".length);
        advanceCore(core, makeIsoDate(`${afterClose}-02`));
        // What the test added is what ends: the staffing hired on its raise and
        // every row its own measure carries. A row for a budget bill the world's
        // own body enacted and carried (a different measure, which the close
        // keeps paying) is the town's baseline, not this test's staffing.
        const OWN_MEASURE = "law-wiring-government-admin";
        expect(
          open(api, ADMIN).filter(
            (r) =>
              r.target === "organization" &&
              (r.what === "hired-on-budget-line" || r.lawId === OWN_MEASURE),
          ),
          `${where}: staffing ended when the line returned to base`,
        ).toEqual([]);
        return;
      }
      throw new Error(
        `No drawn place had a subject for the government operations laws (seed ${seed}); tried ${tried.join("; ")}`,
      );
    } finally {
      setJournalTrace(null);
      setBookkeeping(priorBookkeeping);
    }
  }, 300_000);

  it("a cost owed by a treasury short of cash is still paid after the law is repealed", () => {
    const tried: string[] = [];
    const posts: { id: string; gross: number }[] = [];
    setJournalTrace((input) => {
      let gross = 0;
      for (const p of input.postings)
        if (p.deltaMinor > 0) gross += p.deltaMinor;
      posts.push({ id: `${input.id} ${input.sourceRef.id}`, gross });
    });
    const priorBookkeeping = setBookkeeping(false);
    const testSource: Source = {
      tag: "SOURCED",
      asOf: gameStartDate(),
      citation: "Law-wiring test: the treasury is emptied and refilled",
    };
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const drawn = drawPlace(seed, `law-wiring-government-owed-${attempt}`);
        const where = `seed ${seed}, ${drawn.name} (${drawn.key}), attempt ${attempt}`;
        const core = buildBenchWorld(drawn.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: drawn.key,
        }).core as CoreState;
        const api = coreAPI(core);
        // The government that runs the election, as the voting engine picks it.
        const govs = governments(api);
        const gov = ["county", "city", "state"]
          .map((level) => govs.find((g) => g.level === level))
          .find((g) => g !== undefined);
        const outside = outsideAccountOf(api);
        if (!gov || !outside || core.people.size === 0) {
          tried.push(
            `${drawn.name} (${drawn.key}): no administering government, outside account or people`,
          );
          continue;
        }
        const accounts = api.accounts();
        const treasury = accounts.main(gov.organizationId);
        const move = (id: string, from: string, to: string, amount: number) =>
          amount >= 1
            ? accounts.transfer({
                id,
                from,
                to,
                amountMinor: amount,
                reasonKey: "law-wiring-test",
                source: testSource,
                partial: true,
              }).paidMinor
            : 0;

        // No photo ID law, then the treasury is emptied the day before the
        // law takes effect, so the ID issuance it brings is owed.
        setQuestion(api, PHOTO, 0, "owed-clear");
        advanceCore(core, next(api, 2));
        let drained = move(
          `law-wiring-government-drain:${attempt}`,
          treasury,
          accounts.main(outside),
          accounts.balance(treasury),
        );
        expect(
          setQuestion(api, PHOTO, 1, "owed-enact").length,
          `${where}: photo ID enacted`,
        ).toBeGreaterThan(0);
        advanceCore(core, next(api, 2));
        const owedId = `election-cost-owed:${PHOTO}:${gov.id}`;
        const owedBefore = Number(
          mechanicRow(api, owedId)?.facts.owedMinor ?? 0,
        );
        if (owedBefore < 1) {
          tried.push(
            `${drawn.name} (${drawn.key}): the photo ID issuance was paid in full, nothing owed`,
          );
          continue;
        }

        // Repeal the law while the treasury is still empty: the debt stands.
        drained += move(
          `law-wiring-government-drain-again:${attempt}`,
          treasury,
          accounts.main(outside),
          accounts.balance(treasury),
        );
        setQuestion(api, PHOTO, 0, "owed-repeal");
        advanceCore(core, next(api, 1));
        const atRepeal = mechanicRow(api, owedId);
        const owedAtRepeal = Number(atRepeal?.facts.owedMinor ?? 0);
        if (owedAtRepeal < 1) {
          tried.push(
            `${drawn.name} (${drawn.key}): the cash that came in paid the photo ID cost before the repeal`,
          );
          continue;
        }
        expect(
          atRepeal?.active,
          `${where}: the ${owedAtRepeal} owed is still collectible after the repeal`,
        ).toBe(true);

        // The cash comes back, and the debt is paid in full.
        const repealedAt = posts.length;
        const refilled = move(
          `law-wiring-government-refill:${attempt}`,
          accounts.main(outside),
          treasury,
          drained + owedAtRepeal,
        );
        expect(refilled, `${where}: the treasury refilled`).toBeGreaterThan(0);
        // The treasury's other spending draws on the same cash, so the debt is
        // paid down day by day: a month, or until it is paid.
        for (
          let day = 0;
          day < 30 && Number(mechanicRow(api, owedId)?.facts.owedMinor) >= 1;
          day++
        )
          advanceCore(core, next(api, 1));
        const after = mechanicRow(api, owedId);
        const owedAfter = Number(after?.facts.owedMinor);
        const repaid = posts
          .slice(repealedAt)
          .filter((p) =>
            p.id.includes(`election-admin:${PHOTO}:${gov.id}:owed:`),
          )
          .reduce((n, p) => n + p.gross, 0);
        expect(repaid, `${where}: repaid after the repeal`).toBeGreaterThan(0);
        expect(
          owedAtRepeal - owedAfter,
          `${where}: the debt fell by what was repaid`,
        ).toBe(repaid);
        expect(
          after?.active,
          `${where}: ${owedId} stays collectible until it is paid`,
        ).toBe(owedAfter >= 1);
        console.info(
          `law-wiring-government owed ${where}: ${owedId} owed ${owedAtRepeal} at the repeal, repaid ${repaid}, still owed ${owedAfter}`,
        );
        // The repeal still ended the law's rows; paying the old cost reopens none.
        expect(
          open(api, PHOTO).map((r: LawAppliedRow) => r.id),
          `${where}: photo ID rows ended after repeal`,
        ).toEqual([]);
        return;
      }
      throw new Error(
        `No drawn place owed a photo ID cost (seed ${seed}); tried ${tried.join("; ")}`,
      );
    } finally {
      setJournalTrace(null);
      setBookkeeping(priorBookkeeping);
    }
  }, 300_000);

  it("the public pay floor raises every public job under it, named and counted, and its repeal ends their rows", () => {
    const tried: string[] = [];
    const posts: { id: string; date: string; gross: number }[] = [];
    setJournalTrace((input) => {
      let gross = 0;
      for (const p of input.postings)
        if (p.deltaMinor > 0) gross += p.deltaMinor;
      posts.push({
        id: `${input.id} ${input.sourceRef.id}`,
        date: input.date,
        gross,
      });
    });
    const priorBookkeeping = setBookkeeping(false);
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const drawn = drawPlace(seed, `law-wiring-government-pay-${attempt}`);
        const where = `seed ${seed}, ${drawn.name} (${drawn.key}), attempt ${attempt}`;
        const core = buildBenchWorld(drawn.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: drawn.key,
        }).core as CoreState;
        const api = coreAPI(core);
        const jobs = jobsAt(api, PUBLIC_EMPLOYER_CLASSES).filter(
          (j) => (j.hourlyMinor ?? 0) > 0 && j.wageDailyMinor > 0,
        );
        const federal = lawChain(api).levels.find((l) => l.level === "federal");
        if (!jobs.some((j) => core.jobs.has(j.id)) || !federal) {
          tried.push(`${drawn.name} (${drawn.key}): no named public job`);
          continue;
        }
        // A floor a thousand dollars over the best-paid public job in town,
        // so it binds every one of them.
        const top = Math.max(...jobs.map((j) => j.wageDailyMinor));
        const floor = Math.ceil((top * 365) / 100 / 1000) * 1000 + 1000;
        const before = new Map(jobs.map((j) => [j.id, j.hourlyMinor ?? 0]));
        const lawId = enactLaw(api, {
          jurisdiction: federal.jurisdiction,
          level: "federal",
          series: PUBLIC_PAY_FLOOR,
          value: floor,
          effectiveDate: next(api),
          measureId: "law-wiring-government-pay-floor",
          citation: "Law-wiring test: a public pay floor",
        }).id;
        advanceCore(core, next(api, 2));
        const raisedOn = api.state.date;
        const rows = open(api, PUBLIC_PAY_FLOOR);
        // Every named public job is raised and recorded by name; the counted
        // ones are raised and recorded as their employer's group.
        for (const job of jobs) {
          const now = core.jobs.get(job.id) ?? countedJob(core, job.id);
          expect(
            now?.hourlyMinor ?? 0,
            `${where}: ${job.id} raised to the floor`,
          ).toBeGreaterThan(before.get(job.id)!);
        }
        const named = jobs.filter((j) => core.jobs.has(j.id));
        for (const job of named)
          expect(
            rows.some(
              (r) =>
                r.target === "person" &&
                r.targetId === job.personId &&
                r.lawId === lawId,
            ),
            `${where}: ${job.personId} reached`,
          ).toBe(true);
        const counted = jobs.length - named.length;
        expect(
          rows
            .filter((r) => r.target === "group")
            .reduce((n, r) => n + r.count, 0),
          `${where}: counted public workers reached`,
        ).toBe(counted);
        // The raised pay is what payroll pays: a pay post for a raised named
        // job after the raise, on the journal (payroll posts each period
        // under the worker's commitment to the job; a public employer's
        // period can run a month).
        advanceCore(core, next(api, 40));
        const commitmentOf = new Map(
          named.flatMap((j) =>
            [...(core.work.commitmentsByPerson.get(j.personId) ?? [])]
              .filter((id) => core.work.commitments.get(id)?.jobId === j.id)
              .map((id) => [id, j] as const),
          ),
        );
        const paid = posts.find(
          (p) =>
            p.date > raisedOn &&
            p.gross > 0 &&
            p.id.includes(" work-payroll:") &&
            [...commitmentOf.keys()].some((id) => p.id.includes(`${id}:`)),
        );
        expect(
          paid,
          `${where}: a raised public worker paid after the raise`,
        ).toBeDefined();
        const job = [...commitmentOf].find(([id]) =>
          paid!.id.includes(`${id}:`),
        )![1];
        const person = rows.find(
          (r) => r.target === "person" && r.targetId === job.personId,
        )!;
        const pay = paid!.id;
        const group = rows.find((r) => r.target === "group");
        govReport(
          "law-wiring-government",
          JSON.stringify({
            seed,
            place: where,
            [PUBLIC_PAY_FLOOR]: {
              floor,
              applied: person.id,
              reached: `person ${person.targetId}`,
              group: group ? `${group.id} (${group.count})` : null,
              money: pay,
            },
          }),
        );
        // Putting the old amount back ends every row; the raises stay.
        enactLaw(api, {
          jurisdiction: federal.jurisdiction,
          level: "federal",
          series: PUBLIC_PAY_FLOOR,
          value: 0,
          effectiveDate: next(api),
          measureId: "law-wiring-government-pay-floor-repeal",
          citation: "Law-wiring test: the floor repealed",
        });
        advanceCore(core, next(api, 2));
        expect(
          open(api, PUBLIC_PAY_FLOOR).map((r) => r.id),
          `${where}: pay floor rows ended after repeal`,
        ).toEqual([]);
        expect(
          core.jobs.get(job.id)?.hourlyMinor ?? 0,
          `${where}: ${job.id} keeps its raise`,
        ).toBeGreaterThan(before.get(job.id)!);
        return;
      }
      throw new Error(
        `No drawn place had a named public job (seed ${seed}); tried ${tried.join("; ")}`,
      );
    } finally {
      setJournalTrace(null);
      setBookkeeping(priorBookkeeping);
    }
  }, 300_000);
});

/**
 * A city's and a county's administration lines fund one employer, the city
 * government. A raise to the city's line posts an opening, and a county line
 * change landing before the opening's vacancy wait ends used to rebase the
 * employer's staffing and withdraw it, so nobody was hired on the raise. Two
 * pinned places with a city and a county government, each with a world seed
 * chosen from data (not drawn): the raise is hired on within 98 days.
 */
const PINNED_ADMINISTRATION = [
  // Ada County, Idaho: the raise's opening was withdrawn on day 42 by the county's line (this world seed replays the failure).
  {
    key: "1608830",
    worldSeed: createHash("sha256").update("aa2:ward-place:4").digest("hex"),
  },
  // New Castle County, Delaware: a second city and county that fund one employer.
  {
    key: "1077580",
    worldSeed: createHash("sha256").update("aa2:ward-place:0").digest("hex"),
  },
];

describe("a raise to the city's administration line is hired on whatever the county's line does", () => {
  for (const { key, worldSeed } of PINNED_ADMINISTRATION)
    it(`hires on the raise at place ${key} (world seed ${worldSeed.slice(0, 8)})`, () => {
      const priorBookkeeping = setBookkeeping(false);
      try {
        const core = buildBenchWorld(worldSeed, gameStartDate(), {
          twoLevel: true,
          placeKey: key,
        }).core as CoreState;
        const api = coreAPI(core);
        const where = `place ${key}, world seed ${worldSeed}`;
        const levels = governments(api).map((g) => g.level);
        expect(levels, `${where}: a city and a county government`).toEqual(
          expect.arrayContaining(["city", "county"]),
        );
        const gov = governments(api).find((g) => g.level === "city")!;
        const budget = [...budgetsOf(api, gov.id)].sort(
          (a, b) => b.fiscalYear - a.fiscalYear,
        )[0];
        const base = budget?.spendingMinor.administration ?? 0;
        const staff = Math.max(
          1,
          ...townOrganizations(api, "cityGovernment").map(
            (o) => currentStaff(api, o.id).length,
          ),
        );
        amendBudget(api, {
          governmentId: gov.id,
          line: "administration",
          deltaMinor: Math.max(
            10_000_000,
            Math.round(base * 0.3),
            Math.ceil(base / staff),
          ),
          measureId: "law-wiring-government-admin-pinned",
        });
        const hired = () =>
          open(api, ADMIN).find((r) => r.what === "hired-on-budget-line");
        let days = 0;
        while (days < 98 && !hired()) {
          advanceCore(core, next(api, 7));
          days += 7;
        }
        expect(
          hired(),
          `${where}: someone hired on the raised administration line within ${days} days`,
        ).toBeDefined();
      } finally {
        setBookkeeping(priorBookkeeping);
      }
    }, 600_000);
});
