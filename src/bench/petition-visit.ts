import { impressionOf } from "../core2/modules/campaigns";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { doorsKnocked } from "../director/doors";
import type { Together } from "../director/ledger";
import type { Answered, Offered } from "../director/pages/page-talk";
import { shortDoor } from "../director/pages/signature";
import type { CampaignOuting } from "./campaign";
import { voteDoor, type VoteStep } from "./vote-door";
import { keepVoice } from "../director/speaker-voice";
import { noteTalk, talkStart, type TalkStart } from "../director/talks";

interface Visit {
  start?: TalkStart;
  spoke?: boolean;
  vote?: NonNullable<ReturnType<typeof voteDoor>>;
  voteStep?: VoteStep;
  introduce?: boolean;
  askedHow?: boolean;
  id: string;
  other: PersonId;
  asked: boolean;
  waited: boolean;
  step: number;
  last?: Answered;
  chosen?: Offered;
  done?: boolean;
}
const visiting = new WeakMap<CoreState, Visit>();
const finished = new WeakMap<CoreState, Set<string>>();

export function offeredDoor(
  core: CoreState,
  playerId: PersonId,
  themId: PersonId,
  at: Together,
  outing?: CampaignOuting,
) {
  if (
    !at.outing ||
    outing?.kind !== "canvass" ||
    outing.date !== core.date ||
    !outing.met.includes(themId) ||
    themId === playerId
  )
    return;
  if (at.date !== core.date || !core.people.get(themId)?.alive) return;
  const knock = doorsKnocked(core, playerId).filter(
    (r) => r.personIds[0] === themId,
  );
  const recordId = knock[0]?.id;
  if (!recordId || knock.length !== 1 || finished.get(core)?.has(recordId))
    return;
  const contestId = impressionOf(coreAPI(core), themId, playerId)?.contestId;
  if (!contestId) return;
  const moment = {
    core,
    playerId,
    themId,
    recordId,
    contestId,
    at,
    byPhone: false,
  };
  const facts = knock[0]!.facts;
  if (facts?.petition === "false") {
    const vote = voteDoor(
      core,
      playerId,
      themId,
      contestId,
      recordId,
      facts.first === "true",
    );
    if (vote) return { moment, vote, view: vote.view(vote.start, true) };
    return;
  }
  const view = shortDoor(moment);
  if (!view || !("picks" in view)) return;
  return { moment, view };
}

// A tap only reads the recorded canvass. It never asks the simulation for
// a second signature. Each command must match the displayed turn.
export function atDoor(
  core: CoreState,
  playerId: PersonId,
  at: Together,
  outing: CampaignOuting,
  scene: {
    people: readonly { personId: string; name: string; door?: string }[];
  },
  press?: URLSearchParams,
) {
  let v = visiting.get(core);
  const action = press?.get("action");
  if (v && !scene.people.some((p) => p.door === v?.id)) v = undefined;
  if (action === "open" && !v) {
    const id = press?.get("id"),
      other = press?.get("other") as PersonId;
    if (!id || !other) return null;
    v = { id, other, asked: false, waited: false, step: 0 };
  } else if (
    press &&
    (!v ||
      press.get("id") !== v.id ||
      press.get("other") !== v.other ||
      press.get("step") !== String(v.step))
  )
    return null;
  if (!v) return null;
  const { id, other } = v;
  const person = scene.people.find(
    (p) => p.personId === other && p.door === id,
  );
  const door = person && offeredDoor(core, playerId, other, at, outing);
  if (!person || !door || door.moment.recordId !== id) return null;
  const { moment } = door;
  // Reuse the recorded circumstances at the opening. A reply updates the
  // last-talk date, which belongs to this visit and must not change its picks.
  const vote = v.vote ?? door.vote;
  const step = v.voteStep ?? vote?.start ?? "hello";
  const view = vote
    ? vote.view(step, v.introduce ?? true, v.askedHow)
    : door.view;
  if (press) {
    if (action === (v.done ? "continue" : "leave")) {
      visiting.delete(core);
      const seen = finished.get(core) ?? new Set<string>();
      seen.add(id);
      finished.set(core, seen);
      return { closed: true };
    }
    if (v.done) return null;
    if (action === "open") {
      if (v.step) return null;
      v.start = talkStart(core, playerId, other, at);
      v.vote = vote;
      if (vote && view.opens.lines.length) keepVoice(core, other);
      visiting.set(core, v);
    } else {
      const choice = view.picks.find((p) => String(p.at) === action);
      const key =
        action === "silent" && view.silence && !v.waited
          ? "silent"
          : choice?.at;
      if (key === undefined) return null;
      if (vote) {
        const answer = vote.answer(step, key);
        // The canvass records signatures and pledges. The talk ledger counts
        // this conversation once the player actually says a line.
        if (choice && v.start && !v.spoke) {
          keepVoice(core, other);
          noteTalk(core, playerId, v.start);
          v.spoke = true;
        }
        v.voteStep = answer.next;
        if (step === "hello") {
          v.introduce = key !== 15;
          // H117 D9:219 and H113 J3:59 are the same spoken question.
          v.askedHow ||= key === 219;
        }
        v.last = answer.said;
        v.waited = key === "silent" && answer.next === step;
        v.done = answer.done;
      } else {
        if (key === 25 && v.asked) return null;
        const answer = shortDoor(moment, key);
        if (!answer || !("lines" in answer)) return null;
        v.last = answer;
        if (key === 25) v.asked = true;
        else if (key === "silent") v.waited = true;
        else v.done = true;
      }
      v.chosen = choice;
    }
    v.step++;
  }
  const now = vote
    ? vote.view(v.voteStep ?? vote.start, v.introduce ?? true, v.askedHow)
    : view;
  return {
    id,
    other,
    name: person.name,
    step: v.step,
    door: true,
    scene,
    view: {
      ...now,
      picks: now.picks.filter((p) => p.at !== 25 || !v?.asked),
      silence: now.silence && !v.waited,
    },
    lines: v.last?.lines ?? view.opens.lines,
    chosen: v.chosen,
    done: v.done,
  };
}
