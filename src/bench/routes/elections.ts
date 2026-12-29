// The elections screen's routes of the play server, moved from handler.ts by scripts/screens/split-routes.mjs.
import { writtenScene } from "../../director/written-scene";
import { callOffer, resultCall } from "../result-call";
import { pastRaces } from "../past-elections";
import { electionResults } from "../results";
import {
  electionNight,
  resultMomentOf,
  electionDay,
  canvassedRows,
} from "../election-night";
import { campaignDay, outingScene } from "../campaign";
import { pollingScene } from "../polling";
import type { Route } from "../session-state";
import { requireCore, state } from "../session-state";

export const electionsRoutes: readonly Route[] = [
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/elections/past",
    run: async ({ url, send }) =>
      send(200, pastRaces(requireCore(), url.searchParams.get("id") ?? "")),
  },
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
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/election-night/call",
    run: async ({ url, send }) => {
      const response = resultCall(url);
      send(response ? 200 : 400, response ?? { unavailable: true });
    },
  },
  // Election night: the newest night's race, its returns place by place
  // and the call, once per race until the player has watched it.
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/election-night",
    run: async ({ url, send }) => {
      const id = url.searchParams.get("id") ?? "";
      const night = id ? electionNight(requireCore(), id) : null;
      // The director's scene of the player's own result, staged that night
      // once the returns close (resultMomentOf).
      const result =
        night?.settled && state.director
          ? resultMomentOf(state.director, id, night.recordId)
          : null;
      if (!night || state.nightsWatched.has(id + "|" + night.contestId)) {
        send(200, null);
        return;
      }
      const own = state.player?.personId === id;
      const phone = own ? callOffer(night) : undefined;
      const director = state.director;
      const entry =
        own && result && director && !phone
          ? director.ledger.people
              .get(id)
              ?.schedule.find((row) => row.momentId === result)
          : undefined;
      const written =
        entry && director
          ? writtenScene(requireCore(), director, id, entry, {
              minuteOfDay: state.player?.packet?.at.minuteOfDay ?? 12 * 60,
            })
          : undefined;
      const first = written?.lines[0]?.speakerId;
      const asker =
        first && first !== id ? requireCore().people.get(first) : undefined;
      send(200, {
        ...night,
        resultMomentId: result,
        phone,
        ...(asker?.alive
          ? { asker: { id: asker.id, name: asker.givenName } }
          : {}),
      });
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
        rows: canvassedRows(result),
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
      // Leaving casts nothing, whatever was marked on the paper.
      send(200, { record: state.player.leavePolls(), pollingPlace: null });
      return;
    },
  },
];
