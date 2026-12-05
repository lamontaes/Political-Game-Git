import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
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
  ELECTIONS_MODULE_ID,
  announceCandidacy,
  filingOf,
  filingRequirements,
  filingWindowOpens,
  petitionCirculating,
  petitionOf,
  petitionSigners,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  petitionAsksAtDoors,
  signaturesToGather,
} from "../../../src/core2/modules/campaigns";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { coreAPI } from "../../../src/core2/state";
import { campaignDay } from "../../../src/bench/campaign";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

// Owner, Nov 14 (decision card "Switch to asking for votes"): a door asks for a
// signature only while the petition holds less than what a campaign gathers,
// and that target is zero where the law asks no signatures. So an announced
// candidate whose race asks none (the law's side is read from the place's own
// filing data) has nothing to circulate: no door, event or circle asks anyone to
// sign, and the doors meet voters as on any outing. Where the law does ask signatures, an
// announced candidate's doors still ask until the petition holds the target (a small
// petition the candidate's circle fills first leaves the doors asking for the vote).
// Played in places drawn from all 56 (E30 found it at La Plata, Maryland: needed
// 0, 1,155 signed at the doors); a place that cannot show the case is passed over
// by name. Each place's own records are read, never its name.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const WANTED = 3;
const DRAWS = 40;

type Case = "asks-none" | "asks-some";

/** Announces the first adult able to, in the first local race still ahead of its window; null with the reason. */
function announce(placeSeed: string, placeKey: string, where: string) {
  let built: ReturnType<typeof buildBenchWorld>;
  try {
    built = buildBenchWorld(placeSeed, gameStartDate(), {
      twoLevel: true,
      placeKey,
    });
  } catch (error) {
    // A place where no player can live is passed over by name.
    if (!(error instanceof NoPlayerHereError)) throw error;
    return { why: `${where}: ${error.message}` } as const;
  }
  const { core } = built;
  const api = coreAPI(core);
  const ahead = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as ContestRow[]
  ).filter(
    (c) =>
      c.level !== "federal" &&
      c.level !== "state" &&
      filingWindowOpens(c) > core.date,
  );
  if (!ahead.length)
    return { why: `${where}: no local race ahead of its window` } as const;
  const town = corePlaceByKey(placeKey)?.context.jurisdiction.id;
  const start = makeIsoDate(core.date);
  const adults = townResidentsByCash(core, api)
    .filter(
      (row) =>
        row.alive &&
        row.placeId === town &&
        row.tier !== "husk" &&
        ageOnDate(makeIsoDate(row.birthDate), start) >= 35,
    )
    .slice(0, 60);
  for (const adult of adults) {
    core.playerId = adult.id;
    for (const contest of ahead) {
      const out = announceCandidacy(api, {
        personId: adult.id,
        contestId: contest.id,
        platform: [`${PLATFORM_QUESTIONS[0]}=1`],
      });
      if (out.status === "announced") {
        // The voting engine opens the announced petition from the announcement.
        if (!petitionOf(api, out.filing.id))
          advanceCore(core, addDays(makeIsoDate(core.date), 1));
        return {
          core,
          api,
          personId: adult.id,
          filingId: out.filing.id,
        } as const;
      }
    }
  }
  return { why: `${where}: no adult could announce` } as const;
}

function playPlace(
  which: Case,
  placeSeed: string,
  placeKey: string,
  where: string,
): string | null {
  const got = announce(placeSeed, placeKey, where);
  if ("why" in got) return got.why;
  const { core, api, personId, filingId } = got;
  const petition = petitionOf(api, filingId);
  if (!petition) return `${where}: the announcement opened no petition`;
  if (which === "asks-none" && petition.needed !== 0)
    return `${where}: the announced petition needs ${petition.needed}, not none`;
  if (which === "asks-some" && petition.needed === 0)
    return `${where}: the announced petition needs none, not some`;
  const doorSigned = () =>
    petitionSigners(api, filingId).filter((s) => s.via === "door").length;
  const before = doorSigned();
  const gather = signaturesToGather(api, filingId);
  const circulating = petitionCirculating(api, filingId);
  const asks = petitionAsksAtDoors(api, filingId);
  const out = campaignDay(core, personId, { filingId, kind: "canvass" });
  const status = filingOf(api, filingId)?.status;
  const line = `${where}: filing ${status}, needed ${petition.needed}, circulating ${circulating}, asks ${asks}, ${out.doorsKnocked} doors, signed ${out.signed}, reached ${out.reached}, door signers ${before} to ${doorSigned()}`;
  process.stdout.write(`DOORS NO PETITION ${which} ${filingId} ${line}\n`);
  // The case is an announced, unfiled candidacy: the clerk has checked nothing yet.
  expect(status, line).toBe("announced");
  expect(petition.check, line).toBeUndefined();
  if (which === "asks-none") {
    // Nothing is out to sign: no door asks for a name, and the outing is the
    // ordinary one that meets voters.
    expect(circulating, line).toBe(false);
    expect(asks, line).toBe(false);
    expect(out.signed, line).toBeNull();
    expect(doorSigned(), line).toBe(before);
    expect(out.reached, line).toBeGreaterThan(0);
  } else {
    // A petition the law asks still circulates from the announcement, and the
    // doors ask for it until it holds the target.
    expect(circulating, line).toBe(true);
    expect(asks, line).toBe(true);
    // The doors ask for a name unless the candidate's own circle (asked first
    // on the day, `askCircleToSign`) already filled a small petition, and then
    // the doors ask for the vote. A door that asked and signed no one reads 0.
    if (out.signed === null)
      expect(
        petitionSigners(api, filingId).length,
        `${line}: no door asked, so the circle must have filled the petition`,
      ).toBeGreaterThanOrEqual(gather);
  }
  return null;
}

function run(which: Case) {
  setBookkeeping(false);
  const passed: string[] = [];
  let checked = 0;
  for (let draw = 0; draw < DRAWS && checked < WANTED; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, `campaign-doors-no-petition`);
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    // Read from the place's own filing data whether its law asks a petition of
    // a town office, before playing it, as a walk draws a place where its case
    // can play.
    const asksNone =
      filingRequirements(place.state, "municipalOffice", "independent").petition
        .basis === "none-in-law";
    const why =
      asksNone === (which === "asks-none")
        ? playPlace(which, place.seed, place.key, where)
        : `${where}: its law ${asksNone ? "asks no" : "asks a"} petition of a town office`;
    process.stdout.write(
      `DOORS NO PETITION place ${where}: ${why ?? "checked"}\n`,
    );
    if (why) passed.push(why);
    else checked += 1;
  }
  expect(
    checked,
    `${WANTED} places needed; passed over: ${passed.join("; ")}`,
  ).toBe(WANTED);
}

it(`an announced race that asks no signatures has none to circulate, and the doors ask for no names (${WANTED} drawn places, seed ${seed})`, () => {
  run("asks-none");
}, 1_800_000);

it(`an announced race that asks signatures still asks them at the doors (${WANTED} drawn places, seed ${seed})`, () => {
  run("asks-some");
}, 1_800_000);
