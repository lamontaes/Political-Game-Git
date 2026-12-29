import facts from "../../../data/english/pages/facts.json" with { type: "json" };
import page from "../../../data/english/pages/O080.json" with { type: "json" };
import type { WrittenPage } from "./page-format";
import { pageWorld, type PageMoment } from "./page-world";
import {
  answerTalk,
  holds,
  meaningsFor,
  PART,
  viewTalk,
  type MeaningRow,
} from "./page-talk";

const part = (page as unknown as WrittenPage).parts.find((p) => p.at === 21);
const means = meaningsFor(page.code, facts.rows as unknown as MeaningRow[]);

// Just the introduction, after the shared opener has identified the resident.
// The other paragraphs need an address, a voice or decisions by the writer.
export function signatureIntroduction(moment: PageMoment, reply?: number) {
  const original = part?.talks[0];
  const gate = part && means(PART, part.at);
  const world = pageWorld(moment);
  if (
    !original ||
    gate?.missing ||
    gate?.waits ||
    !gate?.needs ||
    holds(world, gate.needs) !== true
  )
    return null;
  const talk = {
    opens: original.opens,
    silence: null,
    picks: original.picks.filter((p) => p.at === 22 || p.at === 23),
  };
  const view = viewTalk(talk, means, world);
  if (!view) return null;
  return reply === undefined ? view : answerTalk(talk, reply, means, world);
}
