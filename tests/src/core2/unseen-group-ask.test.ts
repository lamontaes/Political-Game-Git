// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { partyOf, seatParty } from "../../../src/core2/candidate-pool";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import playerAsks from "../../../src/core2/data/candidacy/player-asks.json" with { type: "json" };
import {
  GROUP_ASKED_EVENT,
  filingWindowOpens,
  groupProspects,
} from "../../../src/core2/modules/candidacy";
import {
  ELECTIONS_MODULE_ID,
  checkEligibility,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  foundMovement,
  interestGroupOf,
  movementGroupId,
} from "../../../src/core2/modules/interest-groups";
import { servingTermsOnSeat } from "../../../src/core2/modules/offices";
import { votesCast } from "../../../src/core2/modules/record";
import { isExplicitlyControlledPersonV1 } from "../../../src/core2/player-control-state-v1";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";

// An ask the player can't see never reaches the player (CTO, Dec 3, on the
// Story lead's SL14: "Nothing happens to the player off screen"). A residents'
// group's ask to run has no scene of its own yet
// (src/core2/data/candidacy/player-asks.json), so the group asks other members.
//
// A drawn life rarely puts the player in a group whose way a seated holder
// voted against, so the test builds that case in the life it draws (CTO,
// Dec 3). Someone the player knows starts a movement, by the movement
// engine's own function (owner, Nov 8: "can you start a movement?"), over a
// question the holder voted against and no group yet stands for. The player
// is its one other member, so the one its speaker would ask. The player's
// days are played to the morning the first such seat opens for filing, since
// a group asks only while a seat is open. A place with no seat the player
// could file for whose holder voted against such a question is passed over
// by name.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const DRAWS = 4;
/** A player old enough for any seat a town files for. */
const AGE = 35;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(method: string, route: string): Promise<Json> {
  const reply = await benchRequest(
    method,
    new URL(route, "http://bench"),
    { developer: true },
    "",
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  return { status: reply.status, ...(text ? JSON.parse(text) : {}) };
}
const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

it(`a group's ask with no scene never names the player (seed ${seed})`, async () => {
  expect(playerAsks.seenByPlayer).not.toContain(GROUP_ASKED_EVENT);
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `unseen-group-ask:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const person = JSON.stringify({
        givenName: "Sam",
        familyName: "Reyes",
        gender: "female",
        birthYear: 2025 - AGE - 1,
        birthMonth: 6,
        birthDay: 15,
      });
      const made = await ask(
        "POST",
        `/api/newlife?${q({ seed: place.seed, placeKey: place.key, person })}`,
      );
      expect(made.status, where).toBe(200);
      const me = (benchWorld().core! as CoreState).playerId as PersonId;
      expect((await ask("POST", `/api/play?${q({ id: me })}`)).status).toBe(
        200,
      );
      // The player's days run by the page's own routes: the game holds the
      // player as theirs while it runs them. A day that stops on a moment is
      // resumed, and a visit to the polling place is left.
      const playTo = async (date: string) => {
        for (let n = 0; n < 400 && benchWorld().core!.date < date; n += 1) {
          const open = (benchWorld() as Json).player?.packet;
          if ((benchWorld() as Json).player?.pollingPlace)
            await ask("POST", "/api/polling-place/leave");
          else if (open?.kind === "stop")
            await ask(
              "POST",
              `/api/resume?${q({ kind: "stop", pauseId: String(open.pauseId ?? "") })}`,
            );
          else
            await ask("POST", `/api/advance?${q({ mode: "calendar", date })}`);
        }
      };
      await ask("POST", "/api/advance?mode=day");
      const core = benchWorld().core! as CoreState;
      const api = coreAPI(core);
      const elections = api.moduleState(ELECTIONS_MODULE_ID);
      const town = (
        elections.table("town").get("town") as unknown as {
          townPlaceId: string;
        }
      ).townPlaceId;
      // The first seat to open for filing that the player could file for once
      // it opens, whose holder voted against a question, with that question.
      const unmetBut = (contest: ContestRow, allowed: string[]) => {
        const party = seatParty(api, contest) ? partyOf(api, me) : null;
        return checkEligibility(api, me, contest.id, party).filter(
          (check) => !check.met && !allowed.includes(check.rule),
        );
      };
      const chosen = (
        elections.table("contests").rows() as unknown as ContestRow[]
      )
        .filter((contest) => contest.electionDate > core.date)
        .flatMap((contest) => {
          const holderId = (
            servingTermsOnSeat(api, contest.seatId) as unknown as {
              personId?: string | null;
            }[]
          )[0]?.personId;
          if (!holderId || holderId === me) return [];
          if (unmetBut(contest, ["filing-deadline"]).length) return [];
          // A seat whose window has opened is taken only while it's open.
          const opens = filingWindowOpens(api, contest);
          if (opens <= core.date && unmetBut(contest, []).length) return [];
          // A question no group stands for yet, so the new group's only
          // members are the one who starts it and the player.
          const against = votesCast(core, holderId).find(
            (vote) =>
              vote.stance.position < 0 &&
              !interestGroupOf(
                api,
                movementGroupId(town, vote.stance.question),
              ),
          );
          return against
            ? [
                {
                  contest,
                  holderId,
                  question: against.stance.question,
                  opens: opens > core.date ? opens : core.date,
                },
              ]
            : [];
        })
        .sort(
          (x, y) =>
            x.opens.localeCompare(y.opens) ||
            x.contest.id.localeCompare(y.contest.id),
        )[0];
      if (!chosen) {
        passed.push(
          `${where}: no seat the player could file for has a holder who voted against a question by ${core.date}`,
        );
        continue;
      }
      await playTo(chosen.opens);
      expect(isExplicitlyControlledPersonV1(core, me), where).toBe(true);
      const player = core.people.get(me)!;
      const friend = [...player.knownIds]
        .map((id) => core.people.get(id))
        .find(
          (row) =>
            !!row?.alive && row.placeId === town && row.id !== chosen.holderId,
        );
      if (
        core.date !== chosen.opens ||
        unmetBut(chosen.contest, []).length ||
        !friend
      ) {
        passed.push(
          `${where}: ${!friend ? "the player knows no one in town" : `the ${chosen.contest.title} seat wasn't open to the player on ${chosen.opens} (reached ${core.date})`}`,
        );
        continue;
      }
      // Residents may have formed a group on the question since; the
      // movement is started over one no group stands for that morning.
      const question = votesCast(core, chosen.holderId).find(
        (vote) =>
          vote.stance.position < 0 &&
          !interestGroupOf(api, movementGroupId(town, vote.stance.question)),
      )?.stance.question;
      if (!question) {
        passed.push(
          `${where}: by ${core.date} a group stood for every question the ${chosen.contest.title} seat's holder voted against`,
        );
        continue;
      }
      foundMovement(api, {
        town,
        question,
        memberIds: [friend.id, me],
        formedOver: `unseen-group-ask:${question}`,
        citation: "Residents organizing in a test",
        organizerId: friend.id,
      });
      const named = groupProspects(api, chosen.contest)
        .filter((row) => row.members.some((member) => member.id === me))
        .map((row) => `${row.group.id} for ${chosen.contest.title}`);
      process.stdout.write(
        `UNSEEN-GROUP-ASK ${where}: the ${chosen.contest.title} seat, open ${core.date}, its holder against ${question}; passed over: ${passed.join("; ") || "none"}\n`,
      );
      expect(named, `${where}: groups that would ask the player`).toEqual([]);
      return;
    }
    expect.fail(`no case built: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);
