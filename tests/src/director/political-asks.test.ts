import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  BRIBE_OFFERED,
  SCANDAL_REPORTED,
  considerBribe,
} from "../../../src/core2/modules/corruption";
import { PARTIES_MODULE_ID } from "../../../src/core2/modules/parties";
import {
  allContests,
  filingWindowOpens,
} from "../../../src/core2/modules/elections";
import { seatParty } from "../../../src/core2/candidate-pool";
import { P } from "../../../src/core2/parameters";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";
import {
  storiesHeard,
  storyOfReadEvent,
} from "../../../src/core2/modules/news";
import { followersOf, outletsHere } from "../../../src/core2/modules/press";
import { contractsOf } from "../../../src/core2/modules/contracts";
import { townGovernment } from "../../../src/core2/output-number-readers";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import { variantArc, variantFamilies } from "../../../src/director/arc-variant";
import { partyMentor } from "../../../src/director/circumstance";
import {
  PARTY_ASKED_EVENT,
  seasonedOfficeholders,
} from "../../../src/core2/modules/candidacy";
import { purposeScene } from "../../../src/director/purpose-scene";
import type { Director } from "../../../src/director/ledger";
import { expectUpToFourDifferent } from "../../support/reply-set-check";

// Two political scenes start from records the engines already write, each
// proven in a played world: the day after the press carries a taken bribe,
// someone close to the official asks whether it is true (`bribe-accused`), and
// the day after a party asks the player to run, the seated officeholder of that
// party who took them under their wing when it asked weighs in
// (`mentor-weighs-in`, read from the party's mentors record).

type Core = CoreState;

/**
 * Plays `personId` as the controlled person through `through`, taking each
 * scene's first offered choice, and hands every staged entry to `seen`.
 * Returns when the clock reaches the date or `seen` says stop.
 */
function playThrough(
  core: Core,
  director: Director,
  personId: PersonId,
  through: string,
  seen: (stop: { recordId: string }) => boolean,
): void {
  let packet = advancePlayerV1(core, {
    controlledPersonId: personId,
    through: { date: through as never, minuteOfDay: P.zero },
  });
  while (packet.kind !== "complete") {
    if (packet.kind === "stop") {
      for (const stop of packet.stop.modules) if (seen(stop)) return;
      packet = resumePlayerV1(core, { kind: "stop", pauseId: packet.pauseId });
    } else
      packet = resumePlayerV1(core, {
        kind: "choice",
        pauseId: packet.pauseId,
        offerId: packet.offers[P.zero]!.offerId,
      });
  }
  void director;
}

function clean(text: string, here: string) {
  expect(text, here).not.toMatch(DAY_PATTERN);
}

/**
 * Places drawn for the advice before the test fails, naming each. A party asks
 * only on the day filing opens for a seat with party labels, so a drawn place
 * where no such window opens in the year is read off its contests and passed
 * over by name before any day is played (4 of 12 drawn places had one, Dec 10,
 * 2026, and their parties asked someone on its first day).
 */
const ADVICE_DRAWS = 20;
/** Months the advice case plays a drawn place for its first ask. */
const ADVICE_MONTHS = 12;
/** Places drawn for the accusation before the test fails, naming each. */
const ACCUSATION_DRAWS = 8;
/** Days the player lives in town before the bribe, meeting people. */
const SETTLE_DAYS = 120;
const DAY_PATTERN =
  /\d{4}-\d{2}-\d{2}|\b[a-z]+[-.:][a-z-]+:|\{|\}|undefined|\d{5,}/;

/** Whether any party in town has a seated officeholder who has held a seat a year or more (read from the records). */
function partyHasVeteran(core: CoreState): boolean {
  if (!core.modules.has(PARTIES_MODULE_ID)) return false;
  return (
    coreAPI(core)
      .moduleState(PARTIES_MODULE_ID)
      .table("parties")
      .rows() as unknown as { id: string; leaderId: string | null }[]
  ).some((party) => {
    const leader = party.leaderId
      ? core.people.get(party.leaderId as PersonId)
      : undefined;
    return (
      !!leader &&
      seasonedOfficeholders(coreAPI(core), party.id, leader.placeId).length > 0
    );
  });
}

describe("the political asks: a bribe in the press and a party that asks you to run", () => {
  // Drawn from all 56 (drawn-place-tests). The scene needs a reader who knows
  // the player and does not live with them (the row casts someone apart), and
  // at the start a person knows only their household, so the player lives
  // their first months in town before the bribe, as a player would, and a
  // place where they still know no adult in town outside their home who
  // follows a local outlet is passed over by name. It was pinned to Adams,
  // Massachusetts until each world's history became its own (Dec 9, 2026),
  // when no one tied to the player there offered a bribe any more.
  const accusationSeed =
    process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
  it(`the accusation: a reader of the paper's story asks whether the reported bribe is true (seed ${accusationSeed})`, () => {
    setBookkeeping(false);
    const tried: string[] = [];
    for (let attempt = 0; attempt < ACCUSATION_DRAWS; attempt += 1) {
      const drawSeed =
        attempt === 0 ? accusationSeed : `${accusationSeed}:${attempt}`;
      const place = drawPlace(drawSeed, "dead-kinds-accusation");
      const where = `${place.name} (${place.key}), seed ${drawSeed}`;
      const { core, director, playerId } = buildBenchWorld(
        place.seed,
        gameStartDate(),
        { twoLevel: true, placeKey: place.key },
      );
      const api = coreAPI(core);
      const me = playerId as PersonId;
      core.focusPersonIds.add(me);
      director.watch(core, me);
      const book = director.ledger.people.get(me)!;
      // The player lives their first months in town, meeting people.
      playThrough(
        core,
        director,
        me,
        addDays(makeIsoDate(core.date), SETTLE_DAYS),
        () => false,
      );
      const self = core.people.get(me)!;
      const outlets = new Set(
        outletsHere(api)
          .filter((outlet) => outlet.tier !== "national")
          .flatMap((outlet) => followersOf(api, outlet.id)),
      );
      const readers = [...self.knownIds].filter((id) => {
        const person = core.people.get(id);
        return (
          person?.alive === true &&
          person.placeId === self.placeId &&
          person.householdId !== self.householdId &&
          outlets.has(id)
        );
      });
      if (!readers.length) {
        tried.push(
          `${where}: after ${SETTLE_DAYS} days the player knows no one outside their home who follows a local outlet`,
        );
        continue;
      }
      // Briber candidates are people the player has a tie with (a tie that can
      // sour), the closest first.
      const tied = [...(core.relationshipsByPerson.get(me) ?? [])]
        .map((id) => core.relationships.get(id)!)
        .map((row) => (row.actorId === me ? row.otherId : row.actorId))
        .filter((id) => {
          const person = core.people.get(id);
          return (
            person?.alive === true &&
            person.tier !== "husk" &&
            person.birthDate <= "2000-01-01"
          );
        });
      const adults = [...new Set(tied)]
        .map((id) => core.people.get(id)!)
        .sort(
          (a, b) => b.liquidMinor - a.liquidMinor || a.id.localeCompare(b.id),
        )
        .slice(0, 80);
      // The favor is the town's latest contract award, in the subject the
      // contracts engine writes (`contract:<government>:<line>:<date>`), so
      // the story names the work the money was for; a town that has awarded
      // none keeps a stand-in subject, and the story names no contract.
      const townGov = townGovernment(api, self.placeId);
      const award = townGov
        ? [...contractsOf(api, townGov.id)]
            .sort(
              (a, b) =>
                a.awardedOn.localeCompare(b.awardedOn) ||
                a.id.localeCompare(b.id),
            )
            .at(-1)
        : undefined;
      let reported: string | undefined;
      let offers = 0;
      const takenIds = new Set<string>();
      for (const offerer of adults) {
        const record = considerBribe(api, {
          offererId: offerer.id,
          officialId: me,
          stakeMinor: 50000000,
          subjectId: award
            ? `contract:${award.governmentId}:${award.line}:${award.awardedOn}`
            : `fixture-contract:${offerer.id}`,
        });
        if (!record?.pending) continue;
        offers += 1;
        takenIds.add(record.id);
        // The player takes it in the scene (the reply the scene writes).
        api.emit({
          id: `scene.reply:test:${record.id}`,
          date: core.date,
          kind: "scene.reply",
          personIds: [me, offerer.id],
          placeId: core.people.get(me)!.placeId,
          facts: {
            typeKey: "bribe-offer",
            causeId: `${BRIBE_OFFERED}:${record.id}`,
            ending: "took-it",
          },
          source: { tag: "SOURCED", asOf: core.date, citation: "test" },
        });
        // The briber's favor is not delivered: the corruption engine's own
        // consequence of that is a soured tie (bribe-unrewarded), and a party to
        // a taken bribe whose tie sours may tell someone, who may take it to
        // the press. Nothing here rolls: their traits decide.
        api.relationship(offerer.id, me, "contact", -500, undefined, {
          cause: "bribe-unrewarded",
          sourceId: record.id,
        });
        const out = [...(core.logByKind.get(SCANDAL_REPORTED) ?? [])]
          .map((id) => core.durableLog.get(id as never)!)
          .find((row) => row.facts?.crimeId === record.id);
        if (out) {
          reported = out.id;
          break;
        }
      }
      if (!reported) {
        // A tie sours and the telling comes with the day's close.
        playThrough(
          core,
          director,
          me,
          addDays(makeIsoDate(core.date), 2),
          () => false,
        );
        reported = [...(core.logByKind.get(SCANDAL_REPORTED) ?? [])]
          .map((id) => core.durableLog.get(id as never)!)
          .find((row) => takenIds.has(String(row.facts?.crimeId)))?.id;
      }
      if (!reported && takenIds.size) {
        // The corruption engine's telling is rare (SG-P15-bribe-falling-out-rare)
        // and no draw is promised one, so the report is written in the engine's
        // own shape for the first bribe taken: this proves the director's side
        // (the circumstance, the type, the scene), not the telling.
        const crimeId = [...takenIds][0]!;
        const listener = [...tied].find((id) => id !== me)!;
        reported = `${crimeId}:reported:${listener}:${core.date}`;
        api.emit({
          id: reported,
          date: core.date,
          kind: SCANDAL_REPORTED,
          personIds: [me],
          witnessIds: [listener],
          placeId: core.people.get(me)!.placeId,
          publicRecord: true,
          news: true,
          facts: { crimeId, officialId: me },
          source: {
            tag: "SOURCED",
            citation:
              "Someone who learned of a recorded bribe took it to the press.",
            asOf: core.date,
          },
        });
      }
      if (!reported) {
        tried.push(`${where}: ${offers} bribes taken, none reached the press`);
        continue;
      }
      let found = 0;
      const skipped: string[] = [];
      playThrough(
        core,
        director,
        me,
        addDays(makeIsoDate(core.date), 21),
        (stop) => {
          const entry = book.schedule.find(
            (row) => row.momentId === stop.recordId,
          );
          const moment = book.momentsById.get(stop.recordId);
          if (
            !entry ||
            !moment ||
            !entry.bindings.some((row) => row.typeKey === "accusation")
          )
            return false;
          const result = purposeScene(core, director, me, entry, {
            typeKey: "accusation",
          });
          // A scene the director staged but could not word is named, never
          // passed over in silence.
          if (result?.kind === "skipped") skipped.push(result.reason);
          if (result?.kind !== "composed") return false;
          const here = `${where}: ${moment.causeId}`;
          const { scene } = result;
          // The accusation plays one of its family's arcs, picked from the
          // complaint's records (#8079; owner, Nov 8: one kind of scene,
          // several arcs): the plain one or a variant, each with its replies.
          expect(variantFamilies()[scene.purpose], here).toBe(
            "conflict-accuse",
          );
          const arc = variantArc(scene.purpose) as
            { replies: readonly string[] } | undefined;
          const moves = arc?.replies ?? [
            "tell",
            "deny",
            "confront",
            "offer",
            "lie",
          ];
          // The accuser is cast from the readers' own record of the paper's
          // story (printed the paper's week after the report): the cause is
          // that story's news.read record, and the asker read it.
          expect(
            storyOfReadEvent(moment.causeId)?.endsWith(`:${reported}`),
            here,
          ).toBe(true);
          expect(
            storiesHeard(coreAPI(core), scene.askerId).some((story) =>
              story.id.endsWith(`:${reported}`),
            ),
            `${here}: the asker read the story`,
          ).toBe(true);
          expect(scene.askerId, here).not.toBe(me);
          const asker = core.people.get(scene.askerId)!;
          expect(
            asker.knownIds.has(me) ||
              core.people.get(me)!.knownIds.has(asker.id),
            here,
          ).toBe(true);
          const root = scene.talk.tree.replies.map((reply) => reply.line);
          expectUpToFourDifferent(root, here);
          for (const row of root) expect(moves, here).toContain(row.move);
          for (const row of [scene.talk.state, ...root]) clean(row.text, here);
          process.stdout.write(
            `ACCUSATION ${here}\n  ${scene.talk.state.text}\n`,
          );
          found += 1;
          return true;
        },
      );
      if (found) {
        process.stdout.write(
          `accusation at ${where}; passed over: ${tried.join("; ") || "none"}\n`,
        );
        return;
      }
      tried.push(
        `${where}: no accusation scene after ${reported}${skipped.length ? ` (${skipped.join("; ")})` : ""}`,
      );
    }
    throw new Error(
      `no accusation scene: ${tried.join("; ")} (seed ${accusationSeed})`,
    );
  }, 1_200_000);

  const adviceSeed =
    process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
  it(`the advice: a seated officeholder of the party weighs in the day after a party asks the player to run (seed ${adviceSeed})`, () => {
    setBookkeeping(false);
    const tried: string[] = [];
    // Drawn from all 56 (drawn-place-tests). It was pinned to Rainelle, West
    // Virginia until each world's history became its own (Dec 9, 2026), when no
    // party there asked anyone in the year played. A town where no party has a
    // seated veteran is read off the built world's records before the months
    // are played, and a town whose parties asked no one is passed over by name.
    for (let attempt = 0; attempt < ADVICE_DRAWS; attempt += 1) {
      const drawSeed = attempt === 0 ? adviceSeed : `${adviceSeed}:${attempt}`;
      const place = drawPlace(drawSeed, "political-asks-advice");
      const where = `${place.name} (${place.key}), seed ${drawSeed}`;
      const open = () =>
        buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      // A member a party asks to run, whose party has a seated veteran in town: the
      // first of them, from an uncontrolled replay of the filing season.
      const first = open();
      if (!partyHasVeteran(first.core)) {
        tried.push(`${where}: no party has a seated veteran in town`);
        continue;
      }
      // The first day filing opens for a seat with party labels, read off the
      // election engine's contests: the day a party asks.
      const api = coreAPI(first.core);
      const yearOut = addDays(makeIsoDate(first.core.date), 30 * ADVICE_MONTHS);
      const opens = allContests(api)
        .filter((contest) => seatParty(api, contest))
        .map((contest) => filingWindowOpens(contest))
        .filter((day) => day >= first.core.date && day < yearOut)
        .sort()[0];
      if (!opens) {
        tried.push(
          `${where}: no seat with party labels opens filing within ${ADVICE_MONTHS} months`,
        );
        continue;
      }
      // The asks are read as they are written. A party's ask of someone the
      // player does not know is not kept in the durable log (only what names
      // the player's circle is), so the first replay reads the event itself;
      // the second replay below watches the member and keeps their ask.
      const written: {
        id: string;
        date: string;
        personIds: readonly string[];
        facts: Record<string, unknown>;
      }[] = [];
      coreAPI(first.core).subscribeEvents(
        "asks-seen",
        [PARTY_ASKED_EVENT],
        (_api, event) =>
          written.push({
            id: event.id,
            date: event.date,
            personIds: event.personIds,
            facts: (event.facts ?? {}) as Record<string, unknown>,
          }),
      );
      // Every ask taken under a seated officeholder's wing, in the order it was
      // written. A party asks several members the same day and the director binds
      // an advice scene to some of them, not all,
      // so each is replayed in turn and the ones passed over are named.
      advanceCore(first.core, addDays(makeIsoDate(opens), 1));
      for (let month = 0; month < ADVICE_MONTHS && !written.length; month += 1)
        if (first.core.date < yearOut)
          advanceCore(first.core, addDays(makeIsoDate(first.core.date), 30));
      const candidates = written
        .map((row) => ({
          id: row.id,
          date: row.date,
          meId: row.personIds[P.zero] as PersonId,
          row,
        }))
        .filter(
          ({ meId, row }) =>
            first.core.people.get(meId)?.alive === true &&
            partyMentor(first.core, row as never).length > 0,
        );
      if (!candidates.length) {
        tried.push(
          written.length
            ? `${where}: no asked member taken under a seated officeholder's wing`
            : `${where}: no party asked anyone though filing opened on ${opens}`,
        );
        continue;
      }
      for (const asked of candidates) {
        const { core, director } = open();
        // The same world replayed to the day before the ask: the asked member may
        // be filled in as a full person only along the way (a counted resident the
        // party's chair knows), so they are watched from there, not from day one.
        advanceCore(core, addDays(makeIsoDate(asked.date), -P.one));
        core.focusPersonIds.add(asked.meId);
        director.watch(core, asked.meId);
        const book = director.ledger.people.get(asked.meId)!;
        let found = 0;
        playThrough(
          core,
          director,
          asked.meId,
          addDays(makeIsoDate(asked.date), 6),
          (stop) => {
            const entry = book.schedule.find(
              (row) => row.momentId === stop.recordId,
            );
            const moment = book.momentsById.get(stop.recordId);
            if (
              !entry ||
              !moment ||
              !entry.bindings.some((row) => row.typeKey === "advice")
            )
              return false;
            const result = purposeScene(core, director, asked!.meId, entry, {
              typeKey: "advice",
            });
            if (result?.kind !== "composed") return false;
            const here = `${where}: ${moment.causeId}`;
            const { scene } = result;
            expect(scene.purpose, here).toBe("mentor-advice");
            // The scene stands on a party's ask of this member. A member can be asked
            // for two seats the same day (the governor's, the attorney general's); the
            // director takes one scene a day, so the moment's cause is whichever ask
            // the record names, and the adviser is checked against that ask.
            const ask = core.durableLog.get(moment.causeId)!;
            expect(ask?.kind, here).toBe("party-asked");
            // The scene says which cause called it, so a line can be the
            // party's mentor's and not a work mentor's.
            expect(
              scene.facts.some((row) => row.key === "cause-party-asked"),
              here,
            ).toBe(true);
            expect(ask.personIds[P.zero], here).toBe(asked!.meId);
            // The adviser is the officeholder the party's mentors record names.
            expect(partyMentor(core, ask), here).toEqual([scene.askerId]);
            const root = scene.talk.tree.replies.map((reply) => reply.line);
            expectUpToFourDifferent(root, here);
            for (const row of root)
              expect(["ask", "disagree", "thank", "tell"], here).toContain(
                row.move,
              );
            for (const row of [scene.talk.state, ...root])
              clean(row.text, here);
            process.stdout.write(
              `ADVICE ${here}\n  ${scene.talk.state.text}\n`,
            );
            found += 1;
            return true;
          },
        );
        if (found) {
          process.stdout.write(
            `advice at ${where}; passed over: ${tried.join("; ") || "none"}\n`,
          );
          return;
        }
        tried.push(`${where}: no advice scene after ${asked.id}`);
      }
    }
    throw new Error(
      `no advice scene: ${tried.join("; ")} (seed ${adviceSeed})`,
    );
  }, 1_800_000);
});
