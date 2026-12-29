/* global process, console */
// Roadmap M2-03, filing in person, as the play screen files, headless, in the
// place the golden-path runner draws (GOLDEN_PATH_SEED, GOLDEN_PATH_PLACE_KEY).
// The player is the resident who turns 18 soonest. First they file for a
// contest whose rules they don't meet (an age, residency or deadline its
// records name) and are refused by that rule. At 18 they file once, where a
// contest they can enter files, and take a stand on Where I stand: their
// petition is out with the signatures the place asks (or, where its law asks
// none, the filing is taken at the counter), they stand in the race, and a
// second filing is refused. Filing is a petition; no one pays a fee (owner,
// Oct 28; src/core2/modules/elections.ts). Exits nonzero naming each failed
// clause.
// Usage: node --max-old-space-size=8192 --import tsx scripts/bench/m2-03-check.ts
import { buildBenchWorld } from "../../src/bench/world";
import { BenchPlayer } from "../../src/bench/player";
import { governmentView, fileForOffice } from "../../src/bench/government";
import { fileAtCounter } from "../../src/bench/filing";
import { setPlatform } from "../../src/bench/campaign";
import { contestPositions } from "../../src/core2/modules/campaigns";
import { gameStartDate } from "../../src/core2/game-start";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { coreAPI } from "../../src/core2/state";
import { ballot, petitionOf } from "../../src/core2/modules/elections";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";

const seed = process.env.GOLDEN_PATH_SEED ?? "m2-03-check";
const placeKey = process.env.GOLDEN_PATH_PLACE_KEY;
const failures: string[] = [];
const check = (ok: unknown, message: string) => {
  if (!ok) failures.push(message);
};

setBookkeeping(false);
const w = buildBenchWorld(seed, gameStartDate(), {
  twoLevel: true,
  ...(placeKey ? { placeKey } : {}),
});
const me = w.playerId!;
const player = new BenchPlayer(w.core, w.director);
player.select(me);
const where = `${w.place.displayName} (${w.place.key}), seed ${seed}`;
const report: Record<string, unknown> = { place: where, player: me };

/** Live until the date, the character answering its own choices. */
function liveUntil(date: string) {
  for (let guard = 0; w.core.date < date && guard < 400; guard++) {
    if (player.pollingPlace) player.leavePolls();
    const packet =
      player.packet?.kind === "stop"
        ? player.packet
        : player.advance(
            "calendar",
            addDays(makeIsoDate(player.packet?.at.date ?? w.core.date), 7),
          ).packet;
    if (packet.kind === "stop")
      player.resume({ kind: "stop", pauseId: packet.pauseId });
  }
}

// 1. Ineligible: refused, and not in the race.
const young = governmentView(w.core, me).contests.find((c) =>
  c.checks.some((k) => !k.met),
);
if (!young)
  failures.push(`${where}: no open contest has a rule the player doesn't meet`);
else {
  // The office refuses by the rules that stop the filing, or says why the race
  // is not one the player can file for at all.
  let answer: string[];
  try {
    const result = fileAtCounter(w.core, me, young.contest.id);
    answer =
      result.status === "refused" ? result.unmet.map((row) => row.rule) : [];
  } catch (error) {
    answer = [(error as Error).message];
  }
  report.ineligible = {
    unmet: young.checks.filter((k) => !k.met).map((k) => k.rule),
    contestId: young.contest.id,
    filedWith: young.filingOffice.filedWith,
    answer,
  };
  check(
    answer.length > 0,
    `${where}: an ineligible player filed for ${young.contest.id}`,
  );
  check(
    !ballot(coreAPI(w.core), young.contest.id).some((f) => f.personId === me),
    `${where}: an ineligible player is on the ballot for ${young.contest.id}`,
  );
}

// 2. At 18: file once at the real office, take a stand; on the ballot.
// Where the place's records open no contest at 18 (every contest's age rule
// is still unmet), the player files on the day the youngest rule lets them:
// in the U.S. Virgin Islands every office starts at 21. A contest open at 18
// that the player still cannot enter fails here as before.
const born = w.core.people.get(me)!.birthDate;
const eighteenth = `${Number(born.slice(0, 4)) + 18}${born.slice(4)}`;
if (w.core.date <= eighteenth) liveUntil(addDays(makeIsoDate(eighteenth), 1));
let gov = governmentView(w.core, me);
const tooYoung = (c: (typeof gov.contests)[number]) =>
  c.checks.some((k) => k.rule === "minimum-age" && !k.met);
if (gov.contests.length && gov.contests.every(tooYoung)) {
  const youngest = gov.contests
    .flatMap((c) => c.checks.filter((k) => k.rule === "minimum-age" && k.metOn))
    .sort((a, b) => a.metOn!.localeCompare(b.metOn!))[0];
  report.youngestFiling = {
    reason: "no contest in the place's records is open at 18",
    required: youngest?.required,
    metOn: youngest?.metOn,
    source: youngest?.source,
  };
  if (youngest?.metOn) {
    liveUntil(addDays(makeIsoDate(youngest.metOn), 1));
    gov = governmentView(w.core, me);
  }
}
const enterable = gov.contests.find((c) => c.checks.every((k) => k.met));
if (!enterable)
  failures.push(
    report.youngestFiling
      ? `${where}: at the youngest age the records allow there is no contest the player can enter`
      : `${where}: at 18 there is no contest the player can enter`,
  );
else {
  const result = fileAtCounter(w.core, me, enterable.contest.id);
  const filing = result.status === "refused" ? undefined : result.filing;
  report.filed = {
    contestId: enterable.contest.id,
    title: enterable.contest.title,
    filedWith: enterable.filingOffice.filedWith,
    date: w.core.date,
    result,
  };
  check(
    filing,
    `${where}: an eligible player's filing for ${enterable.contest.id} was refused`,
  );
  if (filing) {
    const question = contestPositions(coreAPI(w.core), enterable.contest)[0];
    if (question)
      setPlatform(w.core, me, { filingId: filing.id, question, position: 1 });
    check(
      !question ||
        (petitionOf(coreAPI(w.core), filing.id) &&
          ballot(coreAPI(w.core), enterable.contest.id).some(
            (row) => row.id === filing.id && row.platform.length > 0,
          )),
      `${where}: the filing kept no platform`,
    );
  }
  const petition = filing ? petitionOf(coreAPI(w.core), filing.id) : null;
  check(!!petition, `${where}: the filing opened no petition`);
  // Signatures where the place's law asks them; where it asks none, the
  // clerk takes the filing at the counter.
  check(
    result.status ===
      ((petition?.needed ?? 0) > 0 ? "petitioning" : "on-ballot"),
    `${where}: filing for ${enterable.contest.id} came back ${result.status} with ${petition?.needed ?? "no"} signatures needed`,
  );
  check(
    filing?.filedWith === enterable.filingOffice.filedWith,
    `${where}: the filing names ${filing?.filedWith}, not ${enterable.filingOffice.filedWith}`,
  );
  check(
    ballot(coreAPI(w.core), enterable.contest.id).some(
      (f) => f.personId === me,
    ),
    `${where}: the player does not stand in the race for ${enterable.contest.id}`,
  );
  // Once: a second filing for the same contest is refused.
  const second = fileForOffice(w.core, me, enterable.contest.id) as {
    status: string;
    unmet?: { rule: string }[];
  };
  report.second =
    second.status === "refused"
      ? second.unmet?.map((u) => u.rule)
      : second.status;
  check(
    second.status === "refused" &&
      second.unmet?.some((u) => u.rule === "already-filed"),
    `${where}: a second filing for ${enterable.contest.id} came back ${second.status}`,
  );
}

console.log(JSON.stringify(report, null, 2));
if (failures.length) {
  console.error(`M2-03 FAIL:\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`M2-03 passed: ${where}`);
