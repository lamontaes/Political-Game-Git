// The elections screen's routes of the play server, moved from handler.ts by scripts/screens/split-routes.mjs.
import { electionResults } from "../results";
import {
  electionNight,
  resultAsker,
  resultMomentOf,
  electionDay,
  canvassedLine,
  stayedHomeLine,
} from "../election-night";
import { campaignDay, outingScene } from "../campaign";
import { pollingScene } from "../polling";
import { storyScene } from "../story";
import type { Route } from "../session-state";
import { requireCore, state } from "../session-state";

/** The hour election night is spent at: ten in the evening. */
const NIGHT_MINUTE = 22 * 60;

export const electionsRoutes: readonly Route[] = [
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/results",
    run: async ({ url, send }) => {
      send(
        200,
        electionResults(requireCore(), url.searchParams.get("id") ?? ""),
      );
      return;
    },
  },
  // Election night: the newest night's race, its returns place by place
  // and the call, once per race until the player has watched it.
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/election-night",
    run: async ({ url, send }) => {
      const id = url.searchParams.get("id") ?? "";
      const { director } = state;
      // The director's scene of the player's own result, staged that night
      // once the returns close (resultMomentOf). The night is spent in its room.
      const stagedFor = (recordId: string) =>
        director ? resultMomentOf(director, id, recordId) : null;
      const night = id
        ? electionNight(requireCore(), id, (recordId) => {
            const staged = stagedFor(recordId);
            return director && staged
              ? storyScene(requireCore(), director, id, staged, NIGHT_MINUTE)
              : undefined;
          })
        : null;
      const result = night && stagedFor(night.recordId);
      const asker =
        result && director
          ? resultAsker(requireCore(), director, id, result)
          : null;
      send(
        200,
        night && !state.nightsWatched.has(`${id}|${night.contestId}`)
          ? {
              ...night,
              // The page has room for a few faces: whoever it offers to talk to is one of them.
              scene: night.scene && {
                ...night.scene,
                people: [...night.scene.people].sort(
                  (a, b) =>
                    Number(b.personId === asker?.id) -
                    Number(a.personId === asker?.id),
                ),
              },
              resultMomentId: result,
              asker,
            }
          : null,
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" &&
      url.pathname === "/api/election-night/watched",
    run: async ({ url, send }) => {
      state.nightsWatched.add(
        `${url.searchParams.get("id") ?? ""}|${url.searchParams.get("contestId") ?? ""}`,
      );
      send(200, { ok: true });
      return;
    },
  },
  // Election morning: what the day holds, the canvass for a candidate,
  // and the choice to vote.
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/election-day",
    run: async ({ send }) => {
      const visit = state.player?.pollingPlace;
      const date = visit?.record.electionDate ?? state.player?.candidateMorning;
      send(
        200,
        date && state.player?.personId
          ? {
              ...electionDay(
                requireCore(),
                state.player.personId,
                visit ?? null,
                state.canvassedOn.has(`${state.player.personId}|${date}`),
                date,
              ),
              // The card shows election morning, not the midnight the
              // clock stopped at to ask; the clock moves to the same moment
              // when the morning is over (`settleMorning`).
              at: state.player.morningOn(date),
            }
          : null,
      );
      return;
    },
  },
  // A candidate's morning with no ballot here: done once they go on.
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/election-day/done",
    run: async ({ send }) => {
      if (state.player) {
        const date = state.player.candidateMorning;
        state.player.candidateMorning = undefined;
        if (date) state.player.settleMorning(date);
      }
      send(200, { ok: true });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/election-day/canvass",
    run: async ({ send }) => {
      const visit = state.player?.pollingPlace;
      const date = visit?.record.electionDate ?? state.player?.candidateMorning;
      if (!date || !state.player?.personId)
        throw new Error("There is no election today.");
      const day = electionDay(
        requireCore(),
        state.player.personId,
        visit ?? null,
        false,
        date,
      );
      if (!day.canvass) throw new Error("You aren't on the ballot today.");
      const result = campaignDay(requireCore(), state.player.personId, {
        filingId: day.canvass.filingId,
        kind: "canvass",
      });
      state.canvassedOn.add(`${state.player.personId}|${date}`);
      send(200, {
        line: canvassedLine(
          requireCore(),
          state.player.personId,
          date,
          day.canvass.filingId,
          result,
        ),
        // The vote is on: a door knocked today says nothing more than its answer.
        scene: result.met.length
          ? outingScene(
              requireCore(),
              state.player.personId,
              { kind: "canvass", met: result.met },
              new Set(),
            )
          : null,
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/polling-place",
    run: async ({ send }) => {
      send(
        200,
        state.player?.pollingPlace
          ? pollingScene(requireCore(), state.player.pollingPlace)
          : null,
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/polling-place/mark",
    run: async ({ url, send }) => {
      if (!state.player) throw new Error("Generate a town first.");
      const record = state.player.markBallot(
        url.searchParams.get("contestId") ?? "",
        url.searchParams.get("candidateId") ?? "",
      );
      send(200, {
        record,
        pollingPlace: state.player.pollingPlace
          ? pollingScene(requireCore(), state.player.pollingPlace)
          : null,
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/polling-place/cast",
    run: async ({ send }) => {
      if (!state.player) throw new Error("Generate a town first.");
      send(200, { record: state.player.castVotes(), pollingPlace: null });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/polling-place/leave",
    run: async ({ send }) => {
      if (!state.player) throw new Error("Generate a town first.");
      const date = state.player.pollingPlace?.record.electionDate;
      const record = state.player.leavePolls();
      send(200, {
        record,
        pollingPlace: null,
        // Leaving casts nothing, whatever was marked on the paper.
        line:
          date && state.player.personId
            ? stayedHomeLine(
                requireCore(),
                state.player.personId,
                date,
                record.contestIds,
              )
            : null,
      });
      return;
    },
  },
];
