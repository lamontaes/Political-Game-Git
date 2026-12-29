import page from "../../../data/english/pages/B008c.json" with { type: "json" };
import facts from "../../../data/english/pages/facts.json" with { type: "json" };
import type { WrittenPage } from "./page-format";
import { pieceText, meaningsFor, type MeaningRow } from "./page-talk";
import { pageWorld, type PageMoment } from "./page-world";
import type { PageWorld } from "./page-talk";
import { delivery, heardSpeech } from "./world/speech";

const pieces = (page as unknown as WrittenPage).parts.flatMap((p) => p.pieces);
const means = meaningsFor(page.code, facts.rows as unknown as MeaningRow[]);

// B008c 139 gives one phrasing per side for rules. Use only paragraphs
// that name the subject and need no personal or local history. The budget
// sections need the player's separate choice of how to say it.
const rules = new Set([141, 142, 144, 150, 151, 153, 154, 156]);
function standAt(subject: string, position: number) {
  if (position !== 1 && position !== -1) return;
  const heading = Object.entries(facts.subjects).find(
    ([address, q]) => address.startsWith(page.code + ":") && q === subject,
  )?.[0];
  const part = page.parts.find(
    (p) => heading === page.code + ":" + p.at + "#" + page.prints[p.at - 1],
  );
  return part?.pieces.find(
    (p) =>
      rules.has(p.at) &&
      (position === 1 ? /^FOR\b/ : /^AGAINST\b/).test(p.name),
  )?.at;
}

const VENUES = [
  "rally-town-square",
  "rally-courthouse-square",
  "courthouse-square",
];

// A different kind of public address is not a previous campaign speech.
// What is written for a first speech on the moment's subject, at this place,
// on this side of the stand, to a listener or to an empty square.
function written(
  moment: PageMoment,
  venue: string,
  position: number,
  empty: boolean,
) {
  if (!VENUES.includes(venue)) return;
  const world = pageWorld(moment);
  if (
    world.fact("race.running") !== true ||
    world.fact("race.sets-this") !== true ||
    world.fact("you.gave-speech-before") !== false
  )
    return;
  return squareLines(
    world,
    moment.subject,
    position,
    empty ? 35 : 38,
    empty ? 172 : 168,
  );
}

// The page supplies a way in, exactly the stand selected, and a way out.
export function squareLines(
  world: PageWorld,
  subject: string | undefined,
  position: number,
  opening: 35 | 36 | 38,
  closing: 167 | 168 | 172,
) {
  const body = subject && standAt(subject, position);
  if (!body) return;
  const lines = [];
  for (const at of [opening, body, closing]) {
    const piece = pieces.find((p) => p.at === at);
    if (!piece) return;
    const said = pieceText(piece.bits, at, means, world);
    if (!said?.[0]?.who || !said[0].text) return;
    // Keep the closing words and the action between them on the same page.
    lines.push(said.length === 1 ? said[0] : { ...said[0], runs: said });
  }
  return lines;
}

/** Whether a first speech not yet given would have its words here, asked of the same writing the speech is read from. */
export function firstSpeechWritten(
  moment: PageMoment,
  venue: string,
  position: number,
) {
  return (
    !!written(moment, venue, position, true) &&
    !!written(moment, venue, position, false)
  );
}

export function firstSpeech(moment: PageMoment) {
  // The speaker can deliver the empty-square page without claiming a listener.
  // With a listener, their own knowledge and cause must still match.
  const empty = moment.themId === undefined;
  const speech = empty ? delivery(moment) : heardSpeech(moment);
  if (
    !speech ||
    pageWorld(moment).fact("audience.any") !== (moment.themId !== undefined)
  )
    return;
  return written(moment, speech.venue, speech.stance.position, empty);
}
