import facts from "../../../data/english/pages/facts.json" with { type: "json" };
import page from "../../../data/english/pages/O080.json" with { type: "json" };
import type { Bit, WrittenPage } from "./page-format";
import { petitionDoor } from "./petition-door";
import { pageWorld, type PageMoment } from "./page-world";
import {
  answerTalk,
  holds,
  meaningsFor,
  PART,
  viewTalk,
  silentTalk,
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

// O080 prints three quotations in the resident's paragraph and the three
// possible replies to 25 in 27. Directions between quotations are never said.
function quotations(bits: readonly Bit[] | undefined, count: number) {
  const bit = bits?.[0];
  if (bits?.length !== 1 || !bit || !("say" in bit)) return;
  const words = Array.from(bit.say.matchAll(/"([^"]+)"/g), (m) => m[1]!);
  return words.length === count ? words : undefined;
}
const resident = (page as unknown as WrittenPage).parts
  .find((p) => p.at === 6)
  ?.talks[0]?.picks.find((p) => p.at === 11);
const short = quotations(resident?.bits, 3);
const hello = quotations(
  part?.talks[0]?.picks.find((p) => p.at === 25)?.bits,
  1,
);
const quiet = quotations(
  part?.talks[0]?.silence?.find((p) => p.at === 26)?.bits,
  1,
);
const how = quotations(
  part?.talks[0]?.silence?.find((p) => p.at === 27)?.bits,
  3,
);
const line = (at: number, say: string) => ({
  at,
  who: "Them",
  bits: [{ say }],
});

// Paragraph 11 has no additional household, job or political condition.
// SHORT selects the first answer in 27 for this exchange only.
export function shortDoor(moment: PageMoment, reply?: number | "silent") {
  const person = moment.themId && moment.core.people.get(moment.themId);
  if (
    !person ||
    person.looks?.gender !== "female" ||
    !short ||
    !hello ||
    !how ||
    !quiet
  )
    return null;
  const door = petitionDoor(moment);
  const intro = signatureIntroduction(moment);
  const original = part?.talks[0];
  if (!door || !intro || !("picks" in intro) || !original) return null;
  const talk = {
    opens: [line(11, short[0]!)],
    picks: [
      ...original.picks
        .filter((p) => intro.picks.some((i) => i.at === p.at))
        .map((p) => ({ ...p, then: [line(11, short[door.signed ? 1 : 2]!)] })),
      { at: 25, bits: [{ say: hello[0]! }], then: [line(27, how[0]!)] },
    ],
    silence: [line(26, quiet[0]!)],
  };
  const world = pageWorld(moment);
  if (reply === undefined) return viewTalk(talk, means, world);
  return reply === "silent"
    ? silentTalk(talk, means, world)
    : answerTalk(talk, reply, means, world);
}
