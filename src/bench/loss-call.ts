import page from "../../data/english/pages/B018.json" with { type: "json" };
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
import { pageWorld, type PageMoment } from "../director/pages/page-world";
import { lossCall } from "../director/pages/world/race";

const part = (page as unknown as WrittenPage).parts.find((p) => p.at === 44)!;
const means = meaningsFor(page.code, facts.rows as unknown as MeaningRow[]);

/** Read only after a player-initiated call reaches the winner. The result
 * screen must not play a call just because somebody opened the count.
 * Stop before choosing the next branch about their campaign history. */
export function winnerOnLine(moment: PageMoment, choice?: number | "silent") {
  const record = lossCall(moment);
  if (!record) return null;
  const world = pageWorld(moment),
    needs = means(PART, part.at)?.needs;
  if (!needs || holds(world, needs) !== true) return null;
  const talk = part.talks[0]!;
  const view = viewTalk(talk, means, world);
  if (!view) return null;
  if (choice === undefined) return { record, view };
  const answer =
    choice === "silent"
      ? silentTalk(talk, means, world)
      : view.picks.some((p) => p.at === choice)
        ? answerTalk(talk, choice, means, world)
        : null;
  return answer ? { record, answer } : null;
}
