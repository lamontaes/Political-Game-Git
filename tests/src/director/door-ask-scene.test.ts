import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { campaignDay } from "../../../src/bench/campaign";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  CAMPAIGNS_MODULE_ID,
  type CauseRow,
} from "../../../src/core2/modules/campaigns";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import { townSeats } from "../../../src/core2/modules/offices";
import { P } from "../../../src/core2/parameters";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import type { ScheduleEntry } from "../../../src/director/scheduling";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

// A door the player's own canvass knocks, where the resident's agreement is
// the day's strongest, plays as the player's ask: the player asks for their
// vote and the resident answers from where the knock left them (the campaign
// engine's warmth after the knock), through the one scene builder. While the
// player's petition circulates, the player asks for a signature instead, and
// the resident answers from the petition record: signed or not. The player's
// ask is written back as the resident's answer, with the ending the purpose
// names.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 4;
// A place's local filing opens on its own calendar day, past a year out at
// some places (Starkweather, North Dakota, seed 6651a5023745c86a), so the wait
// is two years.
const WEEKS = 104;
const DAYS = 10;
const LABELS = [
  "circumstance:door-first",
  "circumstance:door-again",
  "circumstance:door-petition",
];

/** A local filing by a resident who holds no seat, from the open contests. */
function fileLocal(core: CoreState, personId: string) {
  const api = coreAPI(core);
  if (townSeats(api).some((s) => s.holder?.personId === personId)) return null;
  for (const contest of openContests(api)) {
    if (contest.level === "federal" || contest.level === "state") continue;
    const filed = fileCandidacy(api, {
      personId,
      contestId: contest.id,
      platform: [`${PLATFORM_QUESTIONS[0]}=1`],
    });
    if (
      filed.status !== "refused" &&
      ["petitioning", "on-ballot"].includes(filed.filing.status ?? "")
    )
      return filed.filing;
  }
  return null;
}

it(`a door the player knocks plays as the player's ask, answered from the knock or the petition (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `door-ask:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    // The town's weeks go by until a local race opens for filing.
    const local = () =>
      openContests(coreAPI(core)).some(
        (row) => row.level !== "federal" && row.level !== "state",
      );
    for (let week = 0; week < WEEKS && !local(); week += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const start = makeIsoDate(core.date);
    // The town's own residents (officials living elsewhere cannot file here).
    const town = corePlaceByKey(place.key)?.context.jurisdiction.id;
    const adults = townResidentsByCash(core, coreAPI(core)).filter(
      (row) =>
        row.alive &&
        row.placeId === town &&
        row.tier !== "husk" &&
        ageOnDate(makeIsoDate(row.birthDate), start) >= 35,
    );
    let filing: ReturnType<typeof fileLocal> = null;
    let personId: PersonId | undefined;
    for (const row of adults.slice(0, 60)) {
      core.playerId = row.id;
      filing = fileLocal(core, row.id);
      if (filing) {
        personId = row.id;
        break;
      }
    }
    if (!filing || !personId) {
      tried.push(`${where}: no local race to file for by ${start}`);
      continue;
    }
    core.focusPersonIds.add(personId);
    director.watch(core, personId);
    const book = director.ledger.people.get(personId)!;
    // The player's clock: at the day's first pause the candidate knocks
    // doors, as the campaign day lets them, until a door is asked.
    let entry: ScheduleEntry | undefined;
    const open = () => {
      entry ??= book.schedule.find((row) =>
        LABELS.includes(book.momentsById.get(row.momentId)?.label ?? ""),
      );
    };
    let canvassedOn = "";
    let packet = advancePlayerV1(core, {
      controlledPersonId: personId,
      through: { date: addDays(start, DAYS), minuteOfDay: P.zero },
    });
    while (packet.kind !== "complete" && !entry) {
      open();
      if (entry) break;
      if (canvassedOn !== core.date) {
        campaignDay(core, personId, { filingId: filing.id, kind: "canvass" });
        canvassedOn = core.date;
      }
      packet = resumePlayerV1(core, {
        kind: packet.kind === "stop" ? "stop" : "own-choice",
        pauseId: packet.pauseId,
      } as never);
    }
    open();
    if (!entry) {
      tried.push(
        `${where}: canvassed ${DAYS} days as ${personId}, no door asked`,
      );
      continue;
    }
    const moment = book.momentsById.get(entry.momentId)!;
    const cause = coreAPI(core)
      .moduleState(CAMPAIGNS_MODULE_ID)
      .table("causes")
      .get(moment.causeId) as unknown as CauseRow;
    expect(cause?.act, where).toBe("door");
    expect(cause.actorId, where).toBe(personId);
    expect(cause.voterId, where).not.toBe(personId);
    expect(core.people.get(cause.voterId)?.alive, where).toBe(true);
    expect(
      entry.bindings.flatMap((b) => b.presentIds),
      where,
    ).toContain(cause.voterId);
    return;
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 900_000);
