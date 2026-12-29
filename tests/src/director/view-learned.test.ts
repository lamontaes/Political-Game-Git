/**
 * Where a person stands politically, as the player learns it (the person's
 * card says "You don't know where he stands yet." (she, they) until a talk or a story
 * teaches it). In places drawn from all 56:
 *
 * - someone close to the player who follows politics and carries a talk on
 *   says where they stand; the knowledge key is written, citing the views
 *   engine's record, with the talk as its source, and the card goes from the
 *   unknown line to their view;
 * - someone the player has no tie to says nothing of the kind, and the key is
 *   not written (the slide gives a stranger no weight);
 * - the same person weighs more with a closer tie, a keener follower of
 *   politics and a more outgoing temperament, never by a flip.
 */
import { expect, it } from "vitest";
// The bench world first: its modules load in the order play loads them.
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { knownCard } from "../../../src/bench/card";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { storiesHeard } from "../../../src/core2/modules/news";
import { outletsHere } from "../../../src/core2/modules/press";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { viewKey, viewRecordId } from "../../../src/director/view-learned";
const SEED_LETTER = "44";
// Only some towns print letters the player's habits bring to them (about one
// in three of the draws), so the news test draws until one does. Letters are
// a local newspaper's page (press.ts), so a town with none is passed over at
// the opening; a town's year is played a month at a time and stops once a
// letter the player read has been printed.
const NEWS_DRAWS = 10;
const MONTH_DAYS = 30;
const YEAR_DAYS = 365;

/** The card's political-view line as the screen shows it (play.mjs): "he stands" or "they stand" by the card's pronouns. */
const viewLine = (card: {
  view: string | null;
  pronouns: { lower: string } | null;
}) =>
  card.view
    ? ((controls.leanWords as Record<string, string>)[card.view] ?? card.view)
    : card.pronouns
      ? controls.who.viewUnknown.replace("{lower}", card.pronouns.lower)
      : controls.who.viewUnknownThey;

it(`a letter to the editor the player reads teaches where its writer stands, and one they do not read teaches nothing (seed ${SEED_LETTER})`, () => {
  setBookkeeping(false);
  const notes: string[] = [];
  let proved = 0;
  for (let draw = 0; draw < NEWS_DRAWS && !proved; draw += 1) {
    const place = drawPlace(`${SEED_LETTER}:news:${draw}`, "view-learned-news");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const me = playerId as PersonId;
    if (
      !outletsHere(api).some(
        (row) => row.kind === "newspaper" && row.tier !== "national",
      )
    ) {
      notes.push(`${where}: no local newspaper, so no letters`);
      continue;
    }
    const printedLetters = () =>
      (
        api.moduleState("news").table("stories").rows() as unknown as {
          id: string;
          facts: Record<string, string>;
        }[]
      ).filter((row) => String(row.facts.sourceRecordId).startsWith("letter:"));
    const end = addDays(makeIsoDate(core.date), YEAR_DAYS);
    while (core.date < end) {
      const next = addDays(makeIsoDate(core.date), MONTH_DAYS);
      advanceCore(core, next < end ? next : end);
      const read = new Set(storiesHeard(api, me).map((row) => row.id));
      if (printedLetters().some((row) => read.has(row.id))) break;
    }
    const letters = printedLetters();
    const heard = new Set(storiesHeard(api, me).map((row) => row.id));
    notes.push(
      `${where}: ${letters.length} letters by ${core.date}, ${letters.filter((row) => heard.has(row.id)).length} read by the player`,
    );
    for (const letter of letters) {
      const writer = letter.facts.personId!;
      const key = api.knows(me, viewKey(writer));
      if (!heard.has(letter.id)) {
        // A letter nobody told the player of teaches them nothing, unless
        // another route did (a talk, an earlier letter by the same writer).
        if (key)
          expect(
            letters.some(
              (row) => row.facts.personId === writer && heard.has(row.id),
            ) || key.sourceId.startsWith("conversation:"),
            `${where}: ${writer} known without a letter read`,
          ).toBe(true);
        continue;
      }
      expect(key, `${where}: ${writer}`).toBeTruthy();
      expect(key!.access).toBe("told");
      expect(key!.value.split(" ")[0]).toBe(viewRecordId(writer));
      expect(letters.map((row) => row.id)).toContain(key!.sourceId);
      expect(heard.has(key!.sourceId)).toBe(true);
      proved += 1;
      const card = core.people.has(writer as PersonId)
        ? knownCard(core, me, writer)
        : undefined;
      if (proved <= 3)
        notes.push(
          `${where}: writer ${writer}, key ${viewKey(writer)} = "${key!.value}" from ${key!.sourceId}${card ? `; card says "${viewLine(card)}"` : ""}`,
        );
      if (card) expect(card.viewUnknown, where).toBe(false);
    }
  }
  process.stdout.write(`${notes.join("\n")}\n`);
  expect(proved, notes.join("; ")).toBeGreaterThan(0);
}, 300_000);
