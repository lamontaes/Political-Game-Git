/**
 * O2: a local body's sitting with nothing on the agenda to vote on passes
 * without holding the seated player's clock, while a sitting with an open
 * bill to vote on still stops the player (CTO, Dec. 3, 2026).
 * Drawn from all 56 places; set GOLDEN_PATH_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { billCatalog } from "../../../src/core2/bill-catalog";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  billOf,
  bodyOf,
  bodyReach,
  draftBill,
  members,
} from "../../../src/core2/modules/legislature";
import {
  adjourn,
  meetingInProgress,
  OFFICE_DAY_MODULE_ID,
  placeOnAgenda,
  setStops,
  type MeetingRow,
} from "../../../src/core2/modules/office-day";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI, type CoreState } from "../../../src/core2/state";
import type { CoreAPI } from "../../../src/core2/types";

const baseSeed =
  process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

const LOCAL = ["city", "township", "county"];
const MAX_DRAWS = 12;
const PLAY_DAYS = 90;

const reasons = (packet: unknown): string[] =>
  (
    (packet as { stop?: { modules?: { reasonKey: string }[] } })?.stop
      ?.modules ?? []
  ).map((m) => m.reasonKey);

function localBody(api: CoreAPI): string | undefined {
  return [
    ...new Set(
      townSeats(api)
        .filter(
          (s) => LOCAL.includes(s.office.level) && bodyOf(api, s.office.id),
        )
        .map((s) => s.office.id),
    ),
  ].find((id) => members(api, id).filter((m) => m.personId).length >= 2);
}

function bodyMeetings(api: CoreAPI, officeId: string): MeetingRow[] {
  return api
    .moduleState(OFFICE_DAY_MODULE_ID)
    .table("meetings")
    .query("byOffice", [officeId]) as unknown as MeetingRow[];
}

function fileColleagueBill(
  api: CoreAPI,
  bodyOfficeId: string,
  sponsorId: string,
): string | null {
  const level = bodyReach(api, bodyOfficeId);
  for (const menu of billCatalog(api, level)) {
    for (const topic of menu.topics) {
      for (const policy of topic.policies) {
        if (
          policy.kind === "policy-question" &&
          policy.question &&
          policy.authority.allowed
        ) {
          const bill = draftBill(api, {
            bodyOfficeId,
            sponsorId,
            provisions: [
              {
                kind: "policy-question",
                question: policy.question,
                value: policy.inForce === 1 ? 0 : 1,
              },
            ],
          });
          if (bill.status === "drafted") {
            placeOnAgenda(api, bill.id);
            return bill.id;
          }
        }
      }
    }
  }
  return null;
}

it(
  "passes empty sittings without stopping a seated player and stops at sittings with a vote",
  () => {
    const passedOver: string[] = [];
    let witnessed: string | null = null;

    for (let draw = 0; draw < MAX_DRAWS && !witnessed; draw += 1) {
      const placeSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
      const place = drawPlace(placeSeed, "o2-empty-meeting");
      const world = buildBenchWorld(placeSeed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const core = world.core as CoreState;
      const api = coreAPI(core);
      const body = localBody(api);
      if (!body) {
        passedOver.push(
          `${place.name} (${placeSeed}): no local body with 2+ seated members`,
        );
        continue;
      }
      const seated = members(api, body)
        .map((m) => m.personId)
        .filter((id): id is string => Boolean(id));
      const member = seated[0]!;
      const colleague = seated[1]!;
      const player = new BenchPlayer(core, world.director);
      player.select(member);
      // Exercise every-meeting directly (own-bill-vote and deciding-vote off).
      setStops(api, member, {
        "every-meeting": true,
        "own-bill-vote": false,
        "deciding-vote": false,
      });

      const end = new Date(
        Date.parse(`${core.date}T00:00:00Z`) + PLAY_DAYS * 86_400_000,
      )
        .toISOString()
        .slice(0, 10);

      let voteStopId: string | null = null;
      let emptyPassedId: string | null = null;
      let filedBillId: string | null = null;

      for (let guard = 0; guard < 1_500 && core.date < end; guard += 1) {
        if (player.pollingPlace) player.leavePolls();
        const packet = player.packet;
        if (packet?.kind === "stop") {
          if (reasons(packet).includes("office-day.meeting")) {
            const meeting = meetingInProgress(api);
            expect(
              meeting,
              `${place.name} (${placeSeed}): meeting stop without active meeting`,
            ).toBeDefined();
            const openVotes = meeting!.agenda.filter(
              (id) =>
                !meeting!.takenUp.includes(id) &&
                billOf(api, id)?.status === "drafted",
            );
            expect(
              openVotes.length,
              `${place.name} (${placeSeed}): stopped at empty sitting ${meeting!.id}`,
            ).toBeGreaterThan(0);
            if (!voteStopId) voteStopId = meeting!.id;
            adjourn(api, meeting!.id);
          }
          player.resume({ kind: "stop", pauseId: packet.pauseId });
        } else if (packet?.kind === "choice") {
          player.resume({ kind: "own-choice", pauseId: packet.pauseId });
        } else {
          player.advance("day");
        }

        if (!emptyPassedId) {
          const passed = bodyMeetings(api, body).find(
            (m) =>
              m.status === "adjourned" &&
              m.agenda.length === 0 &&
              !m.playerPresent,
          );
          if (passed) emptyPassedId = passed.id;
        }
        // Once an empty sitting has passed without stopping, place a colleague's
        // bill on the next agenda if no vote sitting has stopped the player yet.
        if (emptyPassedId && !voteStopId && !filedBillId) {
          filedBillId = fileColleagueBill(api, body, colleague);
        }
        if (voteStopId && emptyPassedId) break;
      }

      if (!voteStopId || !emptyPassedId) {
        passedOver.push(
          `${place.name} (${placeSeed}) through ${core.date}: voteStop=${voteStopId ?? "none"}, emptyPassed=${emptyPassedId ?? "none"}`,
        );
        continue;
      }
      witnessed = `${place.name} (seed ${placeSeed}): empty passed=${emptyPassedId}, vote stopped=${voteStopId}`;
    }

    process.stdout.write(
      `O2 witnessed: ${witnessed ?? "none"}\n` +
        (passedOver.length
          ? `O2 passed over:\n  ${passedOver.join("\n  ")}\n`
          : ""),
    );
    expect(
      witnessed,
      `No drawn place witnessed both empty sitting pass and vote sitting stop. Passed over: ${passedOver.join("; ")}`,
    ).not.toBeNull();
  },
  300_000,
);
