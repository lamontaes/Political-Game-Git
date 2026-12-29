import source from "../../../data/english/pages/B009b.json" with { type: "json" };
import list from "../../../data/english/pages/facts.json" with { type: "json" };
import {
  meaningsFor,
  viewTalk,
  holds,
  PART,
  type MeaningRow,
} from "./page-talk";
import { pageWorld, type PageMoment } from "./page-world";
import type { WrittenPage } from "./page-format";

const page = source as WrittenPage;
const meanings = meaningsFor(page.code, list.rows as MeaningRow[]);
const part = page.parts.find((p) => p.at === 219)!;

// SIX changes the chair's opening only. The original decision and reply
// paths stay with the invitation that staged the call.
export function nextInvitation(moment: PageMoment) {
  const world = pageWorld(moment);
  const needs = meanings(PART, part.at)?.needs;
  if (!needs || !holds(world, needs)) return;
  return viewTalk(part.talks[0]!, meanings, world)?.opens.lines[0];
}
