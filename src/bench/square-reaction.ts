import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { shownMinute } from "./session-state";
import { promisesOf } from "../core2/modules/record";
import { filingsOfPerson } from "../core2/modules/elections";
import { squareAfter } from "../director/pages/square";
import type { PageMoment } from "../director/pages/page-world";
import type { Answered, TalkView } from "../director/pages/page-talk";
import type { speechGive } from "./campaign";

type Scene = ReturnType<typeof speechGive>["scene"];
interface Reaction {
  moment: PageMoment;
  scene: Scene;
  view: TalkView;
  name: string;
  answer?: Answered;
  pick?: number | "silent";
}
const present = new WeakMap<CoreState, Reaction>();
const heard = new WeakMap<CoreState, Set<string>>();

function screen(r: Reaction) {
  return {
    id: r.moment.recordId,
    other: r.moment.themId,
    name: r.name,
    view: r.view,
    answer: r.answer,
    pick: r.pick,
    scene: r.scene,
  };
}

// The speaker has finished. Only one visible listener who heard this very
// promise and whose attitude changed can open this part of the page.
export function afterSpeech(
  core: CoreState,
  playerId: PersonId,
  input: Parameters<typeof speechGive>[2],
  scene: Scene,
) {
  present.delete(core);
  const api = coreAPI(core);
  const filing = filingsOfPerson(api, playerId).find(
    (f) => f.id === input.filingId,
  );
  if (!filing) return null;
  const recordId = promisesOf(api, playerId).find(
    ({ promise: p }) =>
      p.contestId === filing.contestId &&
      p.stance.question === input.question &&
      p.venue === input.venue &&
      p.id ===
        `promise:${playerId}:${core.date}:speech:${input.venue}:${input.question}`,
  )?.promise.id;
  if (!recordId || heard.get(core)?.has(recordId)) return null;
  const date = core.date;
  const minuteOfDay = shownMinute();
  if (minuteOfDay === undefined) return null;
  for (const person of scene.people) {
    if (!person.personId || person.personId === playerId) continue;
    const moment: PageMoment = {
      core,
      playerId,
      themId: person.personId as PersonId,
      recordId,
      contestId: filing.contestId,
      subject: input.question,
      byPhone: false,
      at: { date, minuteOfDay, outing: true },
    };
    const view = squareAfter(moment);
    if (!view || !("picks" in view)) continue;
    const r = { moment, scene, view, name: person.name };
    present.set(core, r);
    const seen = heard.get(core) ?? new Set<string>();
    seen.add(recordId);
    heard.set(core, seen);
    return screen(r);
  }
  return null;
}
export function atSquare(
  core: CoreState,
  playerId: PersonId,
  press?: URLSearchParams,
) {
  const r = present.get(core);
  if (!r || r.moment.playerId !== playerId) return null;
  const now = { date: core.date, minuteOfDay: shownMinute() };
  if (
    now.date !== r.moment.at.date ||
    now.minuteOfDay !== r.moment.at.minuteOfDay ||
    !squareAfter(r.moment)
  )
    return null;
  if (!press) return screen(r);
  if (
    press.get("id") !== r.moment.recordId ||
    press.get("other") !== r.moment.themId
  )
    return null;
  const key = press.get("action");
  if (key === (r.answer ? "continue" : "leave")) {
    present.delete(core);
    return { closed: true };
  }
  if (r.answer) return null;
  const pick =
    key === "silent" && r.view.silence
      ? "silent"
      : r.view.picks.find((p) => String(p.at) === key)?.at;
  if (pick === undefined) return null;
  const answer = squareAfter(r.moment, pick);
  if (!answer || !("lines" in answer)) return null;
  r.answer = answer;
  r.pick = pick;
  return screen(r);
}
