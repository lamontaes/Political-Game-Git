import { fullName } from "../english/said-as";
import { capitalized } from "../english/plain-words.mjs";
import type { CoreState } from "../core2/types";
import { coreAPI } from "../core2/state";
import { historyOf, PAST_MODULE_ID } from "../core2/past";
import { addMonths, ageOnDate, daysBetweenText } from "../core2/kernel/dates";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { familyFactsOf } from "../core2/modules/people";
import {
  termOnSeat,
  officeholderIds,
  servingTermsOf,
  townSeats,
  OFFICES_MODULE_ID,
} from "../core2/modules/offices";
import { allContests, atLargeGroup } from "../core2/modules/elections";
import {
  hirePay,
  jobOffersFor,
  personalOfferToday,
  JOBS_MODULE_ID,
} from "../core2/modules/jobs";
import { allPositions, hasApplied, seekerOf } from "../core2/jobs-reads";
import { collegeOf } from "../core2/school-outcomes";
import { SCHOOL_MODULE_ID } from "../core2/school-measures";
import { ownerOf } from "../core2/modules/business";
import { inCustody } from "../core2/modules/justice";
import { relationWord } from "./words";
import { employerName } from "./card";
import { calendarItems } from "./calendar";
import templates from "./data/journal21.json" with { type: "json" };

const T: Readonly<Record<number, string>> = templates;

const fmt = (d: string, day = true) =>
  new Intl.DateTimeFormat("en-US", {
    month: "long",
    ...(day ? { day: "numeric" as const } : {}),
    timeZone: "UTC",
  }).format(new Date(d + "T00:00:00Z"));

const pay = (n: number) => "$" + (n / 100).toFixed(2);

const line = (k: number, ...xs: string[]) => {
  let i = 0;
  if (xs.some((x) => !x?.trim() || /[[\]\r\n]/.test(x)))
    throw Error("Invalid Journal slot");
  const s = T[k]!.replace(/\[[^\]]+\]/g, () => xs[i++]!);
  if (i !== xs.length) throw Error("Journal arity");
  return s;
};

export function page21(c: CoreState, id: string, used: Set<number>) {
  const p = c.people.get(id),
    now = c.date;
  if (
    !p?.alive ||
    ![PAST_MODULE_ID, JOBS_MODULE_ID, OFFICES_MODULE_ID].every((k) =>
      c.modules.has(k),
    )
  )
    return null;

  const api = coreAPI(c),
    home = c.households.get(p.householdId);
  if (inCustody(api, id) || !home?.memberIds.includes(id)) return null;

  const H = historyOf(c, { person: id }, { through: now });
  const recent = (d: string, n: number) =>
    d <= now && daysBetweenText(d, now) <= n;
  const kin = familyFactsOf(p);

  const died = (n: number) =>
    H.some(
      (e) =>
        recent(e.date, n) &&
        (e.what === "died" || e.facts?.ended === "widowed"),
    ) ||
    [...new Set([...p.familyIds, ...kin.keys()])].some((r) => {
      if (c.people.get(r)?.alive) return false;
      const deaths = historyOf(
        c,
        { person: r },
        {
          kinds: ["life.death"],
          through: now,
        },
      ).filter((e) => e.personIds.includes(r));
      return (
        deaths.some((e) => recent(e.date, n)) ||
        (!deaths.length && c.people.get(r)?.alive === false)
      );
    });

  const urgent = historyOf(
    c,
    { household: p.householdId },
    {
      kinds: ["disaster.home-damaged"],
      through: now,
    },
  );

  if (
    died(21) ||
    urgent.some((e) => recent(e.date, 21)) ||
    H.some((e) => recent(e.date, 21) && e.what === "damaged")
  )
    return null;

  const page = (key: number, paragraphs: string[], proof: string[]) =>
    used.has(key) ? null : { key, paragraphs, proof };

  const work = H.filter((e) => e.life === "work" && e.what === "job-started");
  const last = work.at(-1),
    f = last?.facts;
  const end = f?.endedAt,
    old = Number(f?.hourlyMinor);
  const former = f?.organizationId && employerName(c, f.organizationId);

  const lost =
    !p.jobId &&
    end &&
    end <= now &&
    end > addMonths(now, -12) &&
    f?.end === "let-go" &&
    !f.employerEstimated &&
    last?.from === "past" &&
    former &&
    Number.isSafeInteger(old) &&
    old > 0 &&
    !H.some(
      (e) => e.life === "work" && e.date > end && e.what === "job-started",
    );

  const contests = c.modules.has("core2-elections-v1") ? allContests(api) : [];

  function meeting() {
    if (!contests.length) return;
    const seats = townSeats(api).filter(
      (x) =>
        x.office.kind === "council" &&
        x.office.level === "city" &&
        x.office.elected,
    );
    const o = seats[0]?.office,
      y = now.slice(0, 4);

    if (
      !o?.bodyName ||
      seats.length !== o.seats ||
      seats.some(
        (x) =>
          x.office.id !== o.id ||
          !x.holder ||
          !contests.some(
            (t) =>
              t.seatId === x.seat.id &&
              t.officeId === o.id &&
              t.electionDate.slice(0, 4) > y,
          ),
      ) ||
      contests.some((t) => t.officeId === o.id && t.electionDate.startsWith(y))
    )
      return;

    const m = calendarItems(c, id).find(
      (x) =>
        x.kind === "meeting" &&
        x.attend?.officeId === o.id &&
        x.attend.date === x.date &&
        !x.attend.marked &&
        x.date > now &&
        x.date.startsWith(y),
    );

    if (m)
      return {
        text: line(329, o.bodyName, fmt(m.date)),
        id: o.id + "@" + m.date,
      };
  }

  const founded = H.find(
    (e) =>
      e.record === "organization.founded" &&
      e.life === "business" &&
      e.what === "founded" &&
      recent(e.date, 21),
  );

  if (founded) {
    const oid = founded.facts?.organizationId;
    const book = oid && c.finance.businesses.get(oid);
    const org = oid && employerName(c, oid);
    const past = f?.jobId && c.jobs.get(f.jobId);

    if (
      !oid ||
      !org ||
      !book ||
      book.closedAt ||
      ownerOf(api, oid) !== id ||
      !last ||
      !past ||
      past.personId !== id ||
      past.organizationId !== f?.organizationId ||
      !f?.startedAt ||
      !past.endsAt ||
      past.endsAt > founded.date ||
      past.endsAt <= f.startedAt ||
      p.jobId ||
      !/^(cook|receptionist|teacher|cashier|nurse|production worker)$/i.test(
        past.title,
      )
    )
      return null;

    const m = meeting(),
      years = ageOnDate(f.startedAt, past.endsAt);
    return years >= 2 && m
      ? page(
          198,
          [
            line(198, capitalized(org), fmt(founded.date)),
            line(202, past.title.toLowerCase(), years + " years"),
            m.text,
          ],
          [founded.id, oid, last.id, m.id],
        )
      : null;
  }

  if (officeholderIds(api).has(id) || servingTermsOf(api, id).length)
    return null;

  const offers = jobOffersFor(api, id).filter(
    (o) =>
      o.personId === id &&
      o.status === "pending" &&
      !o.answeredAt &&
      o.offeredAt <= now &&
      now <= o.deadline,
  );

  for (const o of offers) {
    const giver = c.people.get(o.offeredBy);
    const org = employerName(c, o.organizationId);

    if (
      !giver?.alive ||
      !giver.givenName ||
      !giver.familyName ||
      !org ||
      giver.id === id ||
      personalOfferToday(api, o.id)?.offer.id !== o.id ||
      !Number.isSafeInteger(o.hourlyMinor) ||
      !(o.hourlyMinor > 0) ||
      used.has(61)
    )
      continue;

    const a = line(
      61,
      fullName(giver),
      "on " + fmt(o.offeredAt),
      org,
      giver.givenName,
    );
    const z = line(71, fmt(o.deadline), giver.givenName);

    if (lost && end && former && last)
      return page(
        61,
        [a, line(65, fmt(end, false), former, pay(old), pay(o.hourlyMinor)), z],
        [o.id, last.id],
      );

    for (const r of home.memberIds) {
      const q = c.people.get(r);
      const job = q?.jobId && c.jobs.get(q.jobId);
      const rel = relationWord(c, r, kin.get(r)?.relation);

      if (
        q?.alive &&
        q.householdId === p.householdId &&
        q.givenName &&
        r !== id &&
        r !== giver.id &&
        rel &&
        job &&
        !job.endsAt &&
        job.personId === r &&
        job.organizationId === o.organizationId
      )
        return page(61, [a, line(67, rel, q.givenName), z], [o.id, r, job.id]);
    }
  }
  if (offers.length) return null;

  const rows = allPositions(api)
    .filter((r) => r.placeId === p.placeId && r.status === "open")
    .sort((a, b) => a.id.localeCompare(b.id));

  const free = rows.filter(
    (r) =>
      r.openedAt <= now &&
      !r.filledBy &&
      !r.offeredTo &&
      !r.offerId &&
      employerName(c, r.organizationId),
  );

  const n = new Set(free.map((r) => r.organizationId)).size;
  const town = corePlaceByJurisdictionId(p.placeId as never)?.displayName;
  const age = ageOnDate(p.birthDate, now);

  if (!p.jobId) {
    if (
      !lost ||
      !end ||
      !former ||
      !last ||
      !f?.startedAt ||
      !town ||
      age < 21 ||
      age >= api.parameter("jobsEarliestRetirementAge") ||
      !c.modules.has(SCHOOL_MODULE_ID) ||
      seekerOf(api, id)?.employed !== false ||
      n < 2 ||
      rows.length !== free.length ||
      !free.some((r) => !hasApplied(api, r.id)) ||
      p.pastFacts?.some((x) => x.kind === "opening-income:retirement-claim") ||
      H.some((e) => e.facts?.ended === "retired" || e.facts?.end === "retired")
    )
      return null;

    const edu = collegeOf(api, id, p.birthDate);
    if (
      (edu?.enrolled && (!edu.endsOn || edu.endsOn > now)) ||
      H.filter((e) => e.life === "school")
        .at(-1)
        ?.what.endsWith("started")
    )
      return null;

    const m =
      (+end.slice(0, 4) - +f.startedAt.slice(0, 4)) * 12 +
      +end.slice(5, 7) -
      +f.startedAt.slice(5, 7);
    if (m < 2 || addMonths(f.startedAt, m) !== end) return null;

    return page(
      77,
      [
        line(77, String(n), town),
        line(83, capitalized(former), fmt(end, false), m + " months"),
        line(90, pay(old), String(n)),
      ],
      [last.id, ...free.map((r) => r.id)],
    );
  }

  if (
    died(365) ||
    H.some(
      (e) =>
        (recent(e.date, 70) && e.life === "child") ||
        (recent(e.date, 365) &&
          (e.life === "partner" ||
            e.what === "moved-in" ||
            e.what === "founded" ||
            e.what === "damaged")),
    )
  )
    return null;

  const race = H.filter(
    (e) => e.life === "politics" && ["lost", "won"].includes(e.what),
  ).at(-1);

  if (race?.what === "lost") {
    const t = contests.find((x) => x.id === race.facts?.contestId);
    const m = meeting();
    const diff = Number(race.facts?.winnerVotes) - Number(race.facts?.votes);

    if (
      !t ||
      t.electionDate !== race.date ||
      !m ||
      !/^\d+$/.test(race.facts?.votes ?? "") ||
      !/^\d+$/.test(race.facts?.winnerVotes ?? "") ||
      race.record !== "election-result" ||
      atLargeGroup(api, t).length !== 1 ||
      !Number.isSafeInteger(diff) ||
      diff < 2 ||
      diff > 20
    )
      return null;

    return page(
      153,
      [
        line(153, String(diff)),
        line(159, String(Math.floor(diff / 2) + 1)),
        m.text,
      ],
      [race.id, m.id],
    );
  }

  const job = c.jobs.get(p.jobId),
    rate = job?.hourlyMinor;
  if (
    !job ||
    job.personId !== id ||
    job.endsAt ||
    !rate ||
    !Number.isSafeInteger(rate) ||
    rate <= 0 ||
    !employerName(c, job.organizationId)
  )
    return null;
  if ([...kin.keys()].some((r) => officeholderIds(api).has(r))) return null;

  const start = work.find(
    (e) =>
      e.facts?.jobId === job.id &&
      e.facts.organizationId === job.organizationId &&
      !e.facts.endedAt,
  );

  if (age < 21) {
    const term = termOnSeat(api, "seat:US:president");
    const day = term?.elected?.date;
    const began = start?.facts?.startedAt;
    const org = employerName(c, job.organizationId);

    if (
      age < 18 ||
      !term ||
      !day ||
      day >= now ||
      term.startDate > now ||
      !began ||
      began > now ||
      began < p.birthDate ||
      !org ||
      api.parameter("votingAge") !== 18 ||
      ageOnDate(p.birthDate, day) !== 17 ||
      p.birthDate.slice(5, 7) === day.slice(5, 7)
    )
      return null;

    const m = meeting();
    return m
      ? page(
          240,
          [
            line(240, "seventeen", fmt(day, false)),
            line(246, org, String(ageOnDate(p.birthDate, began))),
            m.text,
          ],
          [term.id, start!.id, m.id],
        )
      : null;
  }

  const same = free.filter(
    (r) =>
      r.title === job.title &&
      r.occupation === (job.occupationClassification ?? job.title),
  );

  const more = same.find(
    (r) =>
      r.organizationId === job.organizationId &&
      Number.isSafeInteger(hirePay(api, r, id)) &&
      hirePay(api, r, id) > rate,
  );

  const other = same.find(
    (r) =>
      r.organizationId !== job.organizationId &&
      employerName(c, r.organizationId) !==
        employerName(c, job.organizationId) &&
      Number.isSafeInteger(hirePay(api, r, id)) &&
      hirePay(api, r, id) > 0,
  );

  const a = home.memberIds.filter((r) => r !== id);
  const q = a.length === 1 ? c.people.get(a[0]!) : undefined;
  const second = q?.jobId ? c.jobs.get(q.jobId) : undefined;
  const dual =
    q?.alive &&
    q.id !== id &&
    q.householdId === p.householdId &&
    q.givenName &&
    second?.personId === q.id &&
    !second.endsAt &&
    (second.hourlyMinor ?? 0) > 0 &&
    !servingTermsOf(api, q.id).length
      ? line(279, q.givenName)
      : undefined;

  const years = start?.facts?.startedAt
    ? ageOnDate(start.facts.startedAt, now)
    : 0;
  const middle = years >= 2 ? line(277, years + " years") : dual;

  const lastLine = () =>
    other
      ? {
          text: line(
            282,
            capitalized(employerName(c, other.organizationId)!),
            pay(hirePay(api, other, id)),
          ),
          id: other.id,
        }
      : meeting();

  if (more && middle && !used.has(270)) {
    const z = lastLine();
    if (z)
      return page(
        270,
        [line(270, pay(hirePay(api, more, id) - rate)), middle, z.text],
        [job.id, more.id, z.id, years >= 2 ? start!.id : second!.id],
      );
  }

  if (
    n === 2 &&
    town &&
    rows.length === free.length &&
    job.title.toLowerCase() === "cook" &&
    free.every((r) => r.title.toLowerCase() === "production worker")
  ) {
    const m = meeting();
    if (m)
      return page(
        275,
        [
          line(275, "two", town, "production workers", "cook"),
          ...(dual ? [dual] : []),
          m.text,
        ],
        [job.id, ...free.map((r) => r.id), ...(dual ? [second!.id] : []), m.id],
      );
  }
  return null;
}
