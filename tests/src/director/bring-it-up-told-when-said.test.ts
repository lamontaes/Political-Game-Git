/**
 * A printed story a talk says is told to the player, whichever way the talk reaches it (queue, Dec. 3
 * triage, Reader's #10340 check: a story a housemate opens a talk on was said and left no told record,
 * because only the "bring up the newest change" path wrote one). Seen at Greigsville, New York
 * (3630807): "Did you hear about more assistance spending?" said, nothing recorded.
 *
 * The test draws places (drawn-place-tests). In each, a housemate who follows a local outlet holds a
 * stand; the outlet prints two stories naming them and the player, the first day's and the next day's,
 * the housemate reads both, and the player talks to them. Every story a line of the talk says must be on
 * the player's record as told. A place with no such housemate
 * or outlet is named and passed over; at least two places must show a said story.
 */
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  storiesHeard,
  storyOfReadEvent,
} from "../../../src/core2/modules/news";
import { deskContext, outletsHere } from "../../../src/core2/modules/press";
import { printItem } from "../../../src/core2/press-desk";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { BRING_IT_UP_ROWS } from "../../../src/director/bring-it-up";
import { openConversation } from "../../../src/director/conversation";
import { strongestQuestion } from "../../../src/director/view-learned";

const BASE = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const WITNESSES = 2;
const MAX_DRAWS = 14;

describe("a printed story a talk says", () => {
  let was = false;
  beforeAll(() => {
    was = setBookkeeping(false);
  });
  afterAll(() => {
    setBookkeeping(was);
  });

  it(`is on the player's record as told, seed ${BASE}`, () => {
    const passed: string[] = [];
    const seen: string[] = [];
    const toldKeys = (
      core: ReturnType<typeof buildBenchWorld>["core"],
      me: PersonId,
    ) =>
      [...(core.knowledgeByPerson.get(me)?.keys() ?? [])].filter((key) =>
        key.startsWith(`${BRING_IT_UP_ROWS.heardKey}:`),
      );
    for (let draw = 0; draw < MAX_DRAWS && seen.length < WITNESSES; draw += 1) {
      const place = drawPlace(`${BASE}:${draw}`, "told-when-said");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      // A place where every adult lives in group quarters has no household for the player: it is
      // passed over and named.
      let built: ReturnType<typeof buildBenchWorld>;
      try {
        built = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      } catch (error) {
        if (!(error instanceof NoPlayerHereError)) throw error;
        passed.push(`${where}: every adult in group quarters`);
        continue;
      }
      const { core, director, playerId } = built;
      const me = playerId as PersonId;
      const api = coreAPI(core);
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      // A housemate who follows a local outlet and holds a stand on a question.
      const mates = [...core.people.values()]
        .filter(
          (p) =>
            p.alive &&
            p.id !== me &&
            p.householdId === core.people.get(me)!.householdId,
        )
        .sort((a, b) => a.id.localeCompare(b.id));
      let outlet: ReturnType<typeof outletsHere>[number] | undefined;
      let housemate: (typeof mates)[number] | undefined;
      for (const o of outletsHere(api).filter((o) => o.tier !== "national")) {
        const followers = deskContext(api).followers(o.id);
        const found = mates.find(
          (p) =>
            followers.includes(p.id) &&
            strongestQuestion(api, p.id as PersonId),
        );
        if (found) {
          outlet = o;
          housemate = found;
          break;
        }
      }
      const reporterId = (outlet?.reporterIds ?? []).find(
        (r) => core.people.get(r as PersonId)?.alive,
      );
      if (!outlet || !housemate || !reporterId) {
        passed.push(
          `${where}: no housemate with a stand follows a local outlet`,
        );
        continue;
      }
      const id = housemate.id as PersonId;
      const heardBy = (storyId: string) => {
        for (
          let day = 0;
          day < 7 && !storiesHeard(api, id).some((r) => r.id === storyId);
          day += 1
        )
          advanceCore(core, addDays(makeIsoDate(core.date), 1));
        return storiesHeard(api, id).some((r) => r.id === storyId);
      };
      const print = (suffix: string) =>
        printItem(
          api,
          deskContext(api),
          outlet!,
          reporterId,
          {
            id: `fixture:told-when-said:${draw}:${suffix}`,
            kind: "interview",
            date: makeIsoDate(core.date),
            level: "town",
            topic: strongestQuestion(api, id)!.question,
            desiredChange: "enact",
            ending: false,
            subjectIds: [id, me],
          } as never,
          null,
          // The story names the player, the tie a story needs to be raised with them.
          { facts: { personId: me } },
        ).id;
      const first = print("a");
      if (!heardBy(first)) {
        passed.push(`${where}: the housemate never heard the first story`);
        continue;
      }
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      const second = print("b");
      if (!heardBy(second)) {
        passed.push(`${where}: the housemate never heard the second story`);
        continue;
      }
      const talk = openConversation(core, me, id, { director });
      const told = toldKeys(core, me);
      const said = [first, second].filter((storyId) =>
        talk.lines.some(
          (line) =>
            line.speakerId === id && line.subjectId.endsWith(`news:${storyId}`),
        ),
      );
      for (const storyId of said)
        expect(
          told.some(
            (key) =>
              storyOfReadEvent(key.slice(key.indexOf(":") + 1)) === storyId,
          ),
          `${where}: said ${storyId} but not told; lines ${JSON.stringify(talk.lines.map((l) => `${l.kind} ${l.speakerId === id ? "they" : "you"} [${l.subjectId}]: ${l.text}`))}, recorded ${JSON.stringify(talk.recorded)}`,
        ).toBe(true);
      if (said.length) seen.push(`${where}: ${said.length} said and told`);
      else passed.push(`${where}: the talk said neither story`);
    }
    process.stdout.write(
      `bring-it-up-told-when-said: base ${BASE}\n  seen: ${seen.join("; ")}\n  passed over: ${passed.join("; ") || "none"}\n`,
    );
    expect(
      seen.length,
      `base ${BASE}: ${seen.length} of ${WITNESSES} places showed a said story; passed over: ${passed.join("; ")}`,
    ).toBe(WITNESSES);
  }, 900_000);
});
