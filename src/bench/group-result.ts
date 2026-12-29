import groupPage from "../../data/english/pages/B003b.json" with { type: "json" };
import lost from "../../data/english/pages/H068.json" with { type: "json" };

import facts from "../../data/english/pages/facts.json" with { type: "json" };
import { applyCoreEvent, coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import {
  CAMPAIGNS_MODULE_ID,
  type CampaignRow,
} from "../core2/modules/campaigns";
import type { Director } from "../director/ledger";
import { raceMargin } from "../director/race-margin";
import { ordinalDay } from "../english/day-words";
import { pageWorld, type PageMoment } from "../director/pages/page-world";
import type { WrittenPage } from "../director/pages/page-format";
import {
  meaningsFor,
  viewTalk,
  answerTalk,
  silentTalk,
  PART,
  holds,
  type MeaningRow,
} from "../director/pages/page-talk";
import { electionResults } from "./results";

const read = (source: unknown, at: number) => {
  const page = source as WrittenPage;
  const meaning = meaningsFor(page.code, facts.rows as unknown as MeaningRow[]);
  const talk = page.parts.find((p) => p.at === at)!.talks[0]!;
  return { talk, meaning, needs: meaning(PART, at)?.needs };
};
const finish = read(groupPage, 142),
  loss = read(lost, 186);

// No count of our own. The settled winners decide who has a seat.
// The actor comes from the actual scene, never from the list of voters.
export function groupWords(
  core: CoreState,
  playerId: PersonId,
  recordId: string,
  themId: PersonId,
) {
  const event = core.durableLog.get(recordId);
  const contestId = event?.facts?.race ?? event?.facts?.contestId;
  if (
    !contestId ||
    !event?.personIds.includes(playerId) ||
    event?.kind !== "election-result" ||
    event.date !== core.date ||
    playerId === themId ||
    !core.people.get(themId)?.alive ||
    !core.people.get(playerId)?.alive
  )
    return;
  const race = electionResults(core, playerId).find(
    (r) => r.contestId === contestId,
  );
  if (
    !race?.settled ||
    race.date !== core.date ||
    race.seats < 2 ||
    !race.mine ||
    race.mine.won === null ||
    race.winners.length !== race.seats
  )
    return;
  const index = race.candidates.findIndex((c) => c.id === playerId);
  const mine = race.candidates[index];
  if (!mine || !core.modules.has(CAMPAIGNS_MODULE_ID)) return;
  const campaign = (
    coreAPI(core)
      .moduleState(CAMPAIGNS_MODULE_ID)
      .table("campaigns")
      .query("byContest", [contestId]) as unknown as CampaignRow[]
  ).find((c) => c.candidateId === playerId);
  if (!campaign) return;
  const helpers = new Set([...campaign.staffIds, ...campaign.volunteerIds]);
  const household = core.households.get(
    core.people.get(playerId)!.householdId,
  )?.memberIds;
  if (helpers.size ? !helpers.has(themId) : !household?.includes(themId))
    return;
  const tied = race.candidates.some(
    (c) => c.id !== playerId && c.votes === mine.votes,
  );
  const won = race.mine.won;
  if (won && tied) return;
  const moment: PageMoment = {
    core,
    playerId,
    themId,
    recordId,
    contestId,
    byPhone: false,
    at: { date: core.date, minuteOfDay: 0, outing: false },
    groupFinish: {
      won,
      place: tied ? undefined : ordinalDay(index + 1),
      close: raceMargin(core, recordId, playerId) === "close",
    },
  };
  const world = pageWorld(moment);
  if (!finish.needs || holds(world, finish.needs) !== true) return;
  const opening = viewTalk(finish.talk, finish.meaning, world)?.opens.lines;
  if (opening?.length !== 1 || opening[0]?.at !== (won ? 148 : 151)) return;
  return {
    recordId,
    contestId,
    themId,
    won,
    opener: opening[0],
    moment,
    campaign,
  };
}

export function countExchange(
  core: CoreState,
  director: Director,
  playerId: PersonId,
  momentId: string,
) {
  if (playerId !== core.playerId) return;
  const book = director.ledger.people.get(playerId);
  const entry = book?.schedule.find((x) => x.momentId === momentId);
  const recordId = book?.momentsById.get(momentId)?.causeId;
  if (!entry || !recordId) return;
  const binding = entry.bindings.find(
    (b) => b.typeKey === "race-lost" || b.typeKey === "race-won",
  );
  if (
    !binding ||
    binding.setting.kind !== "venue" ||
    entry.answered?.includes(binding.typeKey)
  )
    return;
  const themId = binding.roles.find((r) => r.role === "supporters")
    ?.personIds[0];
  if (
    !themId ||
    !binding.presentIds.includes(themId) ||
    !binding.presentIds.includes(playerId)
  )
    return;
  const words = groupWords(core, playerId, recordId, themId);
  if (!words || words.won !== (binding.typeKey === "race-won")) return;
  // At most one later talk. No speech, second contact or
  // private ballot is inferred from the count. Only the venue's actual cast.
  const present =
    binding.roles.find((r) => r.role === "supporters")?.personIds ?? [];
  const supporter = present.find(
    (id) =>
      id !== themId &&
      id !== playerId &&
      binding.presentIds.includes(id) &&
      words.campaign.volunteerIds.includes(id) &&
      core.people.get(id)?.alive &&
      core.people.get(id)?.looks?.gender === "male",
  );
  const held =
    entry.replies?.length ||
    [...(core.logByPerson.get(playerId) ?? [])].some((id) => {
      const f = core.durableLog.get(id)?.facts;
      return (
        f?.causeId === recordId &&
        (f.page === "HS12" ||
          f.page === "H068" ||
          f.page === "B003b" ||
          f.typeKey === "race-lost")
      );
    });
  if (held) return;
  const world = pageWorld({ ...words.moment, themId: supporter });
  const follow =
    !words.won && supporter && loss.needs && holds(world, loss.needs) === true
      ? viewTalk(loss.talk, loss.meaning, world)
      : null;
  return {
    words,
    entry,
    binding,
    world,
    contact: supporter && follow ? { id: supporter, view: follow } : undefined,
  };
}

export function respondToCount(
  core: CoreState,
  director: Director,
  playerId: PersonId,
  momentId: string,
  path: readonly number[],
) {
  const active = countExchange(core, director, playerId, momentId);
  if (!active || path.length !== 1) return;
  const { words, entry, binding, contact, world } = active;
  const at = path[0]!;
  const picked = contact?.view.picks.find((p) => p.at === at);
  const answer =
    at === 197 && contact?.view.silence
      ? silentTalk(loss.talk, loss.meaning, world)
      : picked
        ? answerTalk(loss.talk, at, loss.meaning, world)
        : null;
  if (at !== 0 && (!contact || !answer?.lines.length)) return;
  const id = "B003b:" + momentId;
  if (core.eventIds.has(id)) return;
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: "result.exchange",
    personIds: [
      playerId,
      words.themId,
      ...(contact && answer ? [contact.id] : []),
    ],
    placeId: core.people.get(playerId)!.placeId,
    facts: {
      causeId: words.recordId,
      contestId: words.contestId,
      page: "B003b",
      speakerId: words.themId,
      opening: String(words.opener.at),
      ...(contact && answer
        ? {
            contactId: contact.id,
            responsePage: "H068",
            pick: picked ? String(at) : "silent",
            answer: String(answer.lines[0]!.at),
          }
        : { left: "yes" }),
    },
    source: { tag: "SOURCED", citation: words.recordId, asOf: core.date },
  });
  entry.answered = [...(entry.answered ?? []), binding.typeKey];
  entry.replies = [...(entry.replies ?? []), id];
  return { recordId: id, answer: answer?.lines };
}
