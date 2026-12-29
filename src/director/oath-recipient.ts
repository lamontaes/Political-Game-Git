import type { CoreState, PersonId } from "../core2/types";
import { coreAPI } from "../core2/state";
import { contestOf, atLargeGroup } from "../core2/modules/elections";
import { ballot } from "../core2/elections-reads";
import { localClerkFor } from "../core2/modules/filing-clerk";
import { termsOfPerson } from "../core2/offices-reads";
import { swornOffice } from "./swearing-in";
import { electedCouncilStart } from "./pages/world/law";
import { governmentUnit } from "../core2/reference/government-units";
import type { SceneBinding } from "./scheduling";

export const counterFilingReplyId = (filingId: string) =>
  "scene-reply:filing-counter:" + filingId;

export function oathRecipient(
  core: Readonly<CoreState>,
  playerId: PersonId,
  recordId: string,
  binding: SceneBinding,
  minuteOfDay: number,
) {
  const seat = swornOffice(core, recordId);
  if (
    seat?.stateUsps !== "MI" ||
    seat.kind !== "council" ||
    seat.level !== "city" ||
    // The recorded authority is MCL 64.5(6), which names the village clerk.
    !/^village of /i.test(governmentUnit(seat.jurisdiction)?.name ?? "")
  )
    return;
  const clerk = binding.roles.find((r) => r.role === "officiant")?.personIds[0];
  if (
    !clerk ||
    clerk === playerId ||
    !binding.presentIds.includes(clerk) ||
    !core.people.get(clerk)?.alive ||
    !binding.presentIds.includes(playerId) ||
    !core.people.get(playerId)?.alive
  )
    return;
  const api = coreAPI(core as CoreState);
  if (localClerkFor(api, "municipalOffice")?.personId !== clerk) return;
  const start = electedCouncilStart(
    {
      core,
      playerId,
      themId: clerk,
      at: { date: core.date, minuteOfDay, outing: false },
      byPhone: false,
      recordId,
    },
    { seatedOn: seat.date },
  );
  if (!start) return;
  const earlier = termsOfPerson(api, playerId).filter(
    (t) => t.officeId === start.officeId && t.startDate < start.start,
  );
  // A candidate can win any seat in an at-large contest, not necessarily the one on the form.
  const contest = contestOf(api, start.contestId);
  const receipt =
    contest &&
    atLargeGroup(api, contest)
      .flatMap((c) => ballot(api, c.id))
      .filter((f) => f.personId === playerId)
      .map((f) => {
        const r = core.durableLog.get(counterFilingReplyId(f.id));
        return r?.kind === "scene.reply" &&
          r.facts?.filingId === f.id &&
          r.facts.recipientId === clerk &&
          r.facts.contestId === f.contestId &&
          r.facts.filedWith === f.filedWith &&
          r.personIds[0] === playerId &&
          r.personIds[1] === clerk &&
          r.date === f.filedOn &&
          r.date <= contest.electionDate
          ? r
          : undefined;
      })
      .find((r) => r !== undefined);
  return { seat, clerk, start, earlier, receipt };
}
