import { watched as playerWatched } from "../household-record";
import { addressRecord } from "../home-record";
import {
  inYears,
  sibling,
  siblingOrFriend,
  noView,
  friendName,
} from "../household-record";
import {
  daysBetweenText,
  completedMonthsBetween,
  makeIsoDate,
  ageOnDate,
} from "../../../core2/kernel/dates";
import { partiesHere, partyTie } from "../../../core2/elections-reads";
import type { CoreState } from "../../../core2/types";
import rules from "../../data/talk-record.json" with { type: "json" };
import { talksWith } from "../../talks";
import type { PageMoment, ReaderGroup } from "../page-world";
import { P } from "../../../core2/parameters";
import { RAISE_KEY } from "../../../core2/question-wages";
import { minimumHourlyAt } from "../../../core2/wage-floor";
import { raceLive } from "../../../core2/campaign-day";
import { familyFactsOf } from "../../../core2/closeness";
import { against, delivery, heardSpeech, progress } from "./speech";
import { lawInForce, LAWS_MODULE_ID } from "../../../core2/modules/laws-reads";
import { SPEECH_HEARD, addressesGivenBy } from "../../../core2/modules/speech";
import { filingsInContest } from "../../../core2/modules/elections";
import { promisesOf } from "../../../core2/modules/record";
import { personalBallot, inauguration } from "../home-record";
import { coreAPI } from "../../../core2/state";
import { JOBS_MODULE_ID } from "../../../core2/modules/jobs";
import { socialSecurityAges } from "../../../core2/modules/laws";
import { openingTiesOf } from "../../../core2/opening-ties";
const person = ({ core, themId }: PageMoment) =>
  themId ? core.people.get(themId) : undefined;
const startedJob = (moment: PageMoment) => {
  const id = person(moment)?.jobId;
  if (!id) return undefined;
  const { work } = moment.core;
  for (const held of work.commitmentsByPerson.get(moment.themId!) ?? []) {
    const row = work.commitments.get(held)!;
    if (row.jobId === id) return row.heldSince ?? row.startsAt;
  }
  return undefined;
};
const daysInJob = (moment: PageMoment) => {
  const from = startedJob(moment);
  return from ? daysBetweenText(from, moment.at.date) : undefined;
};
function other(m: PageMoment) {
  return m.themId ? m.core.people.get(m.themId) : undefined;
}
function job(m: PageMoment, id: PageMoment["themId"]) {
  const jobId = id && m.core.people.get(id)?.jobId;
  const held = jobId ? m.core.jobs.get(jobId) : undefined;
  if (held && !held.endsAt && held.personId === id) return held;
}
function livesWith({ core, playerId, themId }: PageMoment) {
  const you = core.people.get(playerId),
    them = themId && core.people.get(themId);
  if (!you || !them) return undefined;
  const home = core.households.get(you.householdId);
  return (
    home &&
    them.householdId === you.householdId &&
    home.memberIds.includes(them.id) &&
    home.memberIds.includes(playerId)
  );
}
function watched(m: PageMoment) {
  const { recordId, themId } = m;
  if (!recordId || !themId) return undefined;
  return addressRecord(m)?.witnessIds?.includes(themId);
}
export const them: ReaderGroup = {
  facts: {
    "them.seven-to-twelve": (m) => inYears(m, 7, 12),
    "them.school-age-child": (m) => inYears(m, 8, 11),
    "them.sibling": sibling,
    "them.sibling-or-friend": siblingOrFriend,
    "them.no-view-of-address": noView,
    "them.party-chair": ({ core, playerId, themId, recordId }) => {
      if (!recordId || !themId || themId === playerId) return false;
      const api = coreAPI(core as CoreState);
      return (
        !partyTie(api, playerId)?.partyId &&
        partiesHere(api).some(
          (row) => row.id === recordId && row.leaderId === themId,
        )
      );
    },
    "them.new-job": (moment) => {
      const days = daysInJob(moment);
      return days === undefined ? undefined : days <= rules.newJobDays;
    },
    "them.long-in-job": (moment) => {
      const days = daysInJob(moment);
      return days === undefined ? undefined : days >= rules.longInJobDays;
    },
    "them.got-job-since": (moment) => {
      const { core, playerId, themId } = moment;
      const last = themId && talksWith(core, playerId, themId)?.lastDate;
      if (!last) return undefined;
      const from = startedJob(moment);
      return from ? from > last : person(moment)?.jobId ? undefined : false;
    },
    "them.heard": (m) => (heardSpeech(m) ? true : undefined),
    "them.warmer": (m) => {
      const c = heardSpeech(m)?.cause;
      return c && c.warmthAfter > c.warmthBefore;
    },
    "them.has-sister": ({ core, themId }) => {
      const person = themId && core.people.get(themId);
      if (!person) return;
      for (const [id, fact] of familyFactsOf(person)) {
        const relative = core.people.get(id);
        if (
          fact.relation === "sibling" &&
          relative?.alive &&
          relative.looks?.gender === "female"
        )
          return true;
      }
      // An incomplete family record cannot establish the opposite.
      return undefined;
    },
    "them.cooler": (m) => {
      const c = heardSpeech(m)?.cause;
      return c && c.warmthAfter < c.warmthBefore;
    },
    "them.against": against,
    "them.waiting": (m) => {
      const log = progress(m);
      if (!log || !m.themId) return;
      return (
        log.phase === "waiting" &&
        !!delivery(m)?.event.witnessIds?.includes(m.themId)
      );
    },
    "them.would-leave-it-alone": (m) => {
      const d = heardSpeech(m);
      if (!d || !m.core.modules.has(LAWS_MODULE_ID)) return;
      if (
        !d.stance.question.startsWith("us-policy-positions:") ||
        d.stance.position <= P.zero
      )
        return false;
      // Voting down a raise and having no wage floor are different facts.
      if (d.stance.question === RAISE_KEY) {
        const place = m.core.people.get(m.playerId)?.placeId;
        if (!place) return;
        if (minimumHourlyAt(d.api, place) !== null) return false;
      }
      const law = lawInForce(d.api, d.stance.question);
      if (!law.levels.some((l) => l.row && !l.setAside)) return;
      return law.value === P.zero && against(m);
    },
    "them.heard-another-speech": (m) => {
      const d = heardSpeech(m);
      if (!d || !m.contestId || !m.themId) return;
      const who = m.themId;
      for (const f of filingsInContest(d.api, m.contestId)) {
        if (
          f.personId === m.playerId ||
          f.personId === who ||
          !raceLive(d.api, f)
        )
          continue;
        for (const key of addressesGivenBy(d.api, f.personId)) {
          const event = m.core.durableLog.get(key);
          if (
            event?.kind !== SPEECH_HEARD ||
            event.facts?.occasionKind !== "speech" ||
            event.date > m.at.date ||
            !event.witnessIds?.includes(who)
          )
            continue;
          const record = event.facts.occasionId;
          if (
            typeof record !== "string" ||
            !promisesOf(d.api, f.personId).some(
              (p) =>
                p.promise.id === record && p.promise.contestId === m.contestId,
            )
          )
            continue;
          const heard = d.api.knows(who, record);
          if (heard?.access === "perceived" && heard.value === "heard")
            return true;
        }
      }
      // A folded event is not proof of absence.
      return undefined;
    },
    "them.did-not-vote": (m) => {
      const b = personalBallot(m, m.themId);
      if (b) return !b.voted;
    },
    "them.voted-for-president": (m) => personalBallot(m, m.themId)?.winner,
    "them.voted-against-president": (m) => {
      const won = personalBallot(m, m.themId)?.winner;
      if (won !== undefined) return !won;
    },
    "them.first-election": (m) => {
      const p = other(m),
        r = inauguration(m);
      if (p && r) return ageOnDate(p.birthDate, r.previous) < P.votingAge;
    },
    "them.has-little-child": (m) => {
      const p = other(m);
      if (!p) return;
      const school = coreAPI(m.core).parameter("openingSchoolAgeFirst");
      const kids = [...familyFactsOf(p)]
        .filter(([, f]) => f.relation === "child")
        .map(([id]) => m.core.people.get(id));
      if (
        kids.some((k) => k?.alive && ageOnDate(k.birthDate, m.at.date) < school)
      )
        return true;
      if (kids.length && kids.every(Boolean)) return false;
    },
    "them.retirement-age": (m) => {
      const p = other(m);
      if (!p) return;
      const full = socialSecurityAges(
        coreAPI(m.core),
        p.birthDate,
        m.at.date,
      ).fullMonths;
      return (
        completedMonthsBetween(
          makeIsoDate(p.birthDate),
          makeIsoDate(m.at.date),
        ) >= full
      );
    },
    "them.works-with": (m) => {
      const a = job(m, m.playerId),
        b = job(m, m.themId);
      if (a && b) return a.organizationId === b.organizationId;
    },
    "them.works-for-government": (m) => {
      const j = job(m, m.themId),
        org = j && m.core.organizations.get(j.organizationId);
      if (org) return !!(org.publicPayAuthority || org.governmentFacts);
    },
    "them.lost-job": (m) => {
      const p = other(m);
      if (!p) return;
      if (job(m, p.id)) return false;
      if (p.jobId || !m.core.modules.has(JOBS_MODULE_ID)) return;
      const status = coreAPI(m.core)
        .moduleState(JOBS_MODULE_ID)
        .table("seekers")
        .get(p.id);
      if (!status?.isSeeker || !status.reasonKey) return;
      const ended = [...m.core.jobs.values()]
        .filter((j) => j.personId === p.id && j.endsAt && j.endsAt <= m.at.date)
        .sort((a, b) => b.endsAt!.localeCompare(a.endsAt!))[0];
      if (ended && ended.endsAt === status.since)
        return status.reasonKey === "demand-below-staff";
    },
    "them.neighbor-or-met": (m) => {
      const p = other(m),
        me = m.core.people.get(m.playerId);
      if (!p || !me || !m.opening || m.opening.date !== m.at.date) return;
      // Presence in a room alone cannot establish a chance meeting.
      for (const [a, b] of [
        [me, p],
        [p, me],
      ] as const) {
        const h = m.core.households.get(a.householdId);
        if (
          h &&
          a.knownIds.has(b.id) &&
          a.householdId !== b.householdId &&
          openingTiesOf(m.core, a, h, true).includes(b.id)
        )
          return true;
      }
      return undefined;
    },
    "them.lives-with": livesWith,
    "them.saw-address": watched,
    "them.watched-with-you": (m) =>
      livesWith(m) && watched(m) && playerWatched(m, m.playerId),
    "them.grown": (m) => {
      const p = m.themId && m.core.people.get(m.themId);
      return p ? ageOnDate(p.birthDate, m.at.date) >= P.votingAge : undefined;
    },
  },
  fills: {
    "them.friend-name": friendName,
    "them.name": (moment) => person(moment)?.givenName,
  },
};
