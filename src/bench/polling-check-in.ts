import page from "../../data/english/pages/B004b.json" with { type: "json" };
import facts from "../../data/english/pages/facts.json" with { type: "json" };
import type { WrittenPage } from "../director/pages/page-format";
import {
  PART,
  answerTalk,
  holds,
  meaningsFor,
  silentTalk,
  viewTalk,
  type MeaningRow,
} from "../director/pages/page-talk";
import { pageWorld } from "../director/pages/page-world";
import type { BenchPlayer } from "./player";

const plain = (page as unknown as WrittenPage).parts.find(
  (part) => part.at === 157,
)!;
const means = meaningsFor(page.code, facts.rows as unknown as MeaningRow[]);

/** Called on Go vote, never on a staged morning alone. No access to the voter's selections. */
export function checkInAtPolls(player: BenchPlayer, action?: string) {
  const visit = player.pollingPlace;
  const { core, personId } = player;
  if (
    !visit ||
    !personId ||
    visit.record.personId !== personId ||
    visit.record.status !== "open" ||
    !visit.pollingPlaceId ||
    !visit.contests.length ||
    (!visit.checkIn && action !== "go")
  )
    return null;
  const needs = means(PART, plain.at)?.needs;
  if (!needs) return null;
  // Only an assigned worker who meets FIVE's conditions. Never change
  // speakers between a question and its answer.
  const desk = (workerId: string) => {
    const worker = core.people.get(workerId);
    if (!worker?.givenName || !worker.familyName) return null;
    const world = pageWorld({
      core,
      playerId: personId,
      themId: workerId,
      byPhone: false,
      recordId: visit.record.id,
      at: {
        ...player.morningOn(visit.record.electionDate),
        outing: false,
        roomId: visit.pollingPlaceId!,
      },
    });
    return holds(world, needs) === true ? { workerId, worker, world } : null;
  };
  const assigned = visit.checkIn?.workerId;
  const table = visit.pollWorkerIds
    .filter((id) => !assigned || id === assigned)
    .map(desk)
    .find((row) => row !== null);
  if (!table) return null;
  const { workerId, worker, world } = table;
  const talk = plain.talks[0]!;
  const view = viewTalk(talk, means, world);
  if (!view) return null;
  let step = visit.checkIn?.step ?? "ask";
  if (action !== undefined) {
    if (action === "go") {
      if (visit.checkIn) return null;
    } else if (!visit.checkIn || typeof step === "number") return null;
    else if (action === "silent" && step === "ask" && view.silence)
      step = "silent";
    else {
      const pick = view.picks.find((row) => String(row.at) === action);
      if (!pick) return null;
      step = pick.at;
    }
  }
  const turn =
    step === "ask"
      ? view.opens
      : step === "silent"
        ? silentTalk(talk, means, world)
        : answerTalk(talk, step, means, world);
  if (!turn) return null;
  if (action !== undefined)
    player.pollingPlace = { ...visit, checkIn: { workerId, step } };
  const paper = typeof step === "number";
  return {
    id: visit.record.id,
    workerId,
    name: worker.givenName + " " + worker.familyName,
    step,
    lines: turn.lines,
    picks: paper ? [] : view.picks,
    silence: step === "ask" && view.silence,
    paper,
  };
}
