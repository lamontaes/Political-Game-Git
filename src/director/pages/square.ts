import page from "../../../data/english/pages/B006b.json" with { type: "json" };
import facts from "../../../data/english/pages/facts.json" with { type: "json" };
import type { WrittenPage } from "./page-format";
import { pageWorld, type PageMoment } from "./page-world";
import {
  answerTalk,
  holds,
  meaningsFor,
  PART,
  silentTalk,
  viewTalk,
  type MeaningRow,
} from "./page-talk";
import { heardSpeech } from "./world/speech";

const part = (page as WrittenPage).parts.find((p) => p.at === 121);
const means = meaningsFor(page.code, facts.rows as MeaningRow[]);

// Call from the delivered speech scene with its listener and promise.
export function squareAfter(moment: PageMoment, action?: number | "silent") {
  const delivery = heardSpeech(moment);
  if (
    !delivery ||
    ![
      "rally-town-square",
      "rally-courthouse-square",
      "courthouse-square",
    ].includes(delivery.venue)
  )
    return null;
  const talk = part?.talks[0],
    gate = part && means(PART, part.at);
  const world = pageWorld(moment);
  if (
    !talk ||
    gate?.missing ||
    gate?.waits ||
    !gate?.needs ||
    holds(world, gate.needs) !== true
  )
    return null;
  const view = viewTalk(talk, means, world);
  if (!view) return null;
  if (action === undefined) return view;
  return action === "silent"
    ? silentTalk(talk, means, world)
    : answerTalk(talk, action, means, world);
}
