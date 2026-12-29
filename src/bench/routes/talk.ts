import { afterAddress, answerMissed, isMissed } from "../missed-address";
import { noteTalk, talkStart } from "../../director/talks";
import { answerJobOfferAs } from "../openings";
import { writtenScene } from "../../director/written-scene";
import { endorsementRequest } from "../endorsement-request";
import { atDoor } from "../petition-visit";

// The talk screen's routes of the play server, moved from handler.ts by scripts/screens/split-routes.mjs.
import { pageWorld } from "../../director/pages/page-world";
import { joinPartyAs } from "../government";
import { personOrFillIn } from "../../core2/state";
import { openingArrivalMinute } from "../../director/opening-evening";
import { roomIds } from "../scene";
import { meetOverTalk } from "../../director/conversation";
import { homeTalk, homeReply } from "../opening-talk";
import {
  keepsAt,
  answerPage,
  isPage,
  type SpotStart,
} from "../../director/pages/spots";
import { openSpot } from "../page-spots";
import { parameter } from "../../core2/parameters";
import type { PersonId } from "../../core2/types";
import { SITUATION_LIBRARY } from "../../director/scheduling";
import { storyScene } from "../story";
import { openReason, tapOpens } from "../meeting-reason";
import { unopenedScenes } from "../unopened-scenes";
import { pollingScene } from "../polling";
import type { Route } from "../session-state";
import {
  gapMarker,
  namesFor,
  requireCore,
  roomNow,
  sceneNow,
  state,
  talkView,
  togetherNow,
} from "../session-state";

export const talkRoutes: readonly Route[] = [
  {
    match: ({ request, url }) =>
      (request.method === "GET" || request.method === "POST") &&
      url.pathname === "/api/story/door",
    run: async ({ request, url, send }) => {
      const core = requireCore(),
        id = state.player?.personId;
      if (!id) throw new Error("Choose a resident first.");
      const post = request.method === "POST";
      const response =
        state.outing?.kind === "canvass"
          ? atDoor(
              core,
              id,
              togetherNow(core, id),
              state.outing,
              sceneNow(core, id),
              post ? url.searchParams : undefined,
            )
          : null;
      if (post && !response) return send(409, { stale: true });
      send(200, response);
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/scene",
    run: async ({ url, send }) => {
      const current = requireCore();
      const id = url.searchParams.get("id") ?? "";
      // Someone still in the counts is filled in the moment they're looked at.
      if (!personOrFillIn(current, id))
        throw new Error("Resident does not exist in core records.");
      send(200, sceneNow(current, id));
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/talk/open",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      const otherId = url.searchParams.get("otherId") ?? "";
      if (!personOrFillIn(requireCore(), otherId)?.alive)
        throw new Error("Talk to a living resident.");
      // The minute the talk is had at: the opening day is that evening at
      // home, when the household gets home (the opening's talks spend their
      // minutes from the clock's morning); else the clock.
      const clockMinute = state.player.packet?.at.minuteOfDay;
      const arrivalMinute =
        state.director?.ledger.opening?.date === requireCore().date
          ? openingArrivalMinute(requireCore(), state.player.personId)
          : undefined;
      const minuteOfDay =
        arrivalMinute === undefined
          ? clockMinute
          : Math.max(clockMinute ?? arrivalMinute, arrivalMinute);
      const room = roomIds(
        requireCore(),
        state.player.personId,
        state.player.packet,
        arrivalMinute === undefined ? undefined : minuteOfDay,
      );
      // The scene that is the reason the two of them are together (a door the
      // player knocked, a donor on the phone, a mentor who waited to see
      // them) plays now, in place of the talk; a reason with no scene here
      // opens nothing. A talk a scene opens about its own moment is that
      // scene's, never another's.
      const me = state.player.personId as PersonId;
      const other = otherId as PersonId;
      // What started it: a tap, or a button of its own (src/director/data/spots.json), which
      // names the record it's about.
      const on = (url.searchParams.get("on") ??
        (url.searchParams.has("position") ? "ask" : "tap")) as SpotStart;
      const page = () => {
        const about =
          url.searchParams.get("about") ??
          url.searchParams.get("position") ??
          undefined;
        const opened = openSpot(requireCore(), me, other, on, room, about);
        if (opened) state.conversation = opened;
        send(200, talkView(opened) ?? null);
      };
      if (on === "after-address") {
        send(200, null);
        return;
      }
      if (on !== "tap") return page();
      if (state.director) {
        const at = togetherNow(requireCore(), me);
        const opens = tapOpens(requireCore(), state.director, me, other, at);
        if (opens === "scene") {
          // The scene plays in the room the player is standing in.
          const room = roomNow(requireCore(), me);
          const sceneMomentId = openReason(
            requireCore(),
            state.director,
            me,
            other,
            at,
          );
          state.tapped = { momentId: sceneMomentId, ...room };
          send(200, { sceneMomentId });
          return;
        }
        if (opens === "none") {
          send(200, null);
          return;
        }
        if (opens === "page") return page();
      }
      const home =
        !state.visit && !state.outing && !state.player.packet
          ? homeTalk(
              requireCore(),
              state.director?.ledger.opening,
              me,
              other,
              room,
            )
          : undefined;
      if (!home) {
        const missed = afterAddress(requireCore(), me, other, room);
        if (missed && missed !== true) {
          state.conversation = missed;
          send(200, talkView(missed));
          return;
        }
      }
      if (!home) return page();
      state.talkStart = talkStart(requireCore(), me, other, {
        date: requireCore().date,
        minuteOfDay:
          home.minuteOfDay ?? togetherNow(requireCore(), me).minuteOfDay,
      });
      state.conversation = home;
      meetOverTalk(requireCore(), home);
      send(200, talkView(home));
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/talk/say",
    run: async ({ url, send }) => {
      if (!state.conversation) throw new Error("No conversation is open.");
      try {
        const key = url.searchParams.get("key") ?? "";
        if (isMissed(state.conversation)) {
          state.conversation = answerMissed(
            requireCore(),
            state.conversation,
            key,
          );
          send(200, talkView(state.conversation));
          return;
        }
        if (isPage(state.conversation)) {
          const { now, moment } = state.conversation.page;
          const join =
            now?.spot.on === "party" &&
            now.view.picks.some(
              (p) =>
                key === now.spot.page + ":" + p.at &&
                keepsAt(now, "join-party", p.at),
            );
          if (
            join &&
            (!moment.recordId || !pageWorld(moment).fact("them.party-chair"))
          )
            throw Error("Party no longer available.");
          const answered = answerPage(requireCore(), state.conversation, key);
          if (join)
            joinPartyAs(requireCore(), answered.playerId, moment.recordId!);
          state.conversation = answered;
          send(200, talkView(state.conversation));
          return;
        }
        state.conversation = homeReply(
          requireCore(),
          state.director?.ledger.opening,
          state.conversation,
          key,
        );
        if (state.talkStart)
          noteTalk(requireCore(), state.conversation.playerId, state.talkStart);
        state.talkStart = undefined;
      } catch (error) {
        // A press of a reply the talk has already moved past (a second press
        // that was in flight with the first, or a button from an older beat) is
        // answered with the talk as it stands now: nothing is said twice and
        // nothing is lost. The engine still refuses the stale key.
        if (
          !(error instanceof Error) ||
          !/^Not an offered line/.test(error.message)
        )
          throw error;
      }
      send(200, talkView(state.conversation));
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/talk/silent",
    run: async ({ send }) => {
      if (!state.conversation) throw new Error("No conversation is open.");
      state.conversation = isMissed(state.conversation)
        ? answerMissed(requireCore(), state.conversation, null)
        : isPage(state.conversation)
          ? answerPage(requireCore(), state.conversation, null)
          : homeReply(
              requireCore(),
              state.director?.ledger.opening,
              state.conversation,
              null,
            );
      send(200, talkView(state.conversation));
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/gap",
    run: async ({ url, send }) => {
      // Mark the talk's newest line as a gap (play-mark-gap): one record
      // naming the scene and the line; no game time passes.
      if (!state.conversation) throw new Error("No conversation is open.");
      const view = talkView(state.conversation)!;
      const at = Number(url.searchParams.get("line") ?? view.lines.length - 1);
      const line = view.lines[at];
      if (!line) throw new Error("No such line.");
      const sceneId = `talk:${state.conversation.playerId}:${state.conversation.otherId}:${requireCore().date}`;
      send(200, gapMarker().markGap(sceneId, `${sceneId}#${at}`, line.text));
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/gaps",
    run: async ({ send }) => {
      send(200, gapMarker().gaps());
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/talk/leave",
    run: async ({ send }) => {
      // A talk spends its own length on the player's clock when it ends: the
      // lines said and heard, each a few minutes.
      const lines = state.conversation
        ? (talkView(state.conversation)?.lines.length ?? 0)
        : 0;
      state.conversation = undefined;
      state.talkStart = undefined;
      const parameters = requireCore().data.parameters;
      // The opening evening comes before the player's first morning, and the
      // clock has not started: a talk then is part of that evening and holds
      // it. Spent, its minutes would run from tomorrow morning, and the next
      // Day would land a day late.
      const spent =
        lines > 0 && state.player?.personId && state.player.packet
          ? state.player.spend(
              (lines * parameter("talkMinutesPerLine", parameters)) /
                parameter("minutesPerHour", parameters),
            )
          : undefined;
      send(
        200,
        spent ? { packet: spent.packet, names: namesFor(spent.packet) } : {},
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/wait",
    run: async ({ url, send }) => {
      // Stay or wait where the player is: the hours asked for, at most a day,
      // spent on the existing clock.
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      const parameters = requireCore().data.parameters;
      const asked = Number(url.searchParams.get("hours") ?? "");
      if (!Number.isFinite(asked) || asked <= 0)
        throw new Error("Wait for a number of hours.");
      const spent = state.player.spend(
        Math.min(asked, parameter("hoursPerDay", parameters)),
      );
      // Where a scene already holds the clock no hour goes by: the page is
      // handed that stop, so it can show what is waiting.
      const packet = spent?.packet ?? state.player.packet;
      // An hour that runs into election morning opens it, as Day does.
      const morning = state.player.electionMorningOpen
        ? {
            pollingPlace: state.player.pollingPlace
              ? pollingScene(requireCore(), state.player.pollingPlace)
              : null,
            candidateMorning: state.player.candidateMorning ?? null,
          }
        : {};
      send(
        200,
        packet ? { packet, names: namesFor(packet), ...morning } : morning,
      );
      return;
    },
  },
  // The player's interrupt setting (owner, Oct 14, 2026): which kinds of
  // scene may stop the day. A director record its scheduling reads.
  {
    match: ({ url }) => url.pathname === "/api/scene-filter",
    run: async ({ request, url, send }) => {
      if (!state.director || !state.player?.personId)
        throw new Error("Start a life first.");
      if (request.method === "POST") {
        const kinds = url.searchParams.get("kinds");
        state.director.setSceneFilter(
          state.player.personId,
          kinds === null || kinds === "all"
            ? null
            : kinds.split(",").filter(Boolean),
          requireCore().date,
        );
      }
      const filter = state.director.ledger.sceneFilters.get(
        state.player.personId,
      );
      send(200, {
        kinds: SITUATION_LIBRARY.types.map((row) => row.key),
        // Each kind's group (its tag's endpoint), for the Options screen.
        groups: Object.fromEntries(
          SITUATION_LIBRARY.types.map((row) => [
            row.key,
            (row as unknown as { tag?: { endpoint?: string } }).tag?.endpoint,
          ]),
        ),
        allowed: filter?.allowedKinds ?? null,
        ...(filter ? { recordId: filter.id } : {}),
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/story",
    run: async ({ url, send }) => {
      if (!state.player?.personId || !state.director)
        throw new Error("Choose a resident first.");
      const story = storyScene(
        requireCore(),
        state.director,
        state.player.personId,
        url.searchParams.get("momentId") ?? "",
        // The opening day's scene is that evening at home (as /api/scene).
        state.player.packet?.at.minuteOfDay ??
          (state.director.ledger.opening?.date === requireCore().date
            ? openingArrivalMinute(requireCore(), state.player.personId)
            : 12 * 60),
        state.tapped?.momentId === url.searchParams.get("momentId")
          ? state.tapped
          : undefined,
      );
      const talk = endorsementRequest(story.momentId);
      send(200, talk ? { ...story, narration: [], talk } : story);
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/story/unopened",
    run: async ({ url, send }) => {
      if (!state.player?.personId || !state.director)
        throw new Error("Choose a resident first.");
      const momentId = url.searchParams.get("momentId") ?? "";
      const reason = url.searchParams.get("reason");
      if (!reason) throw new Error("Say why the scene did not open.");
      if (
        !state.director.ledger.people
          .get(state.player.personId)
          ?.momentsById.has(momentId)
      )
        throw new Error("No moment with that id.");
      const scenes = unopenedScenes(requireCore());
      scenes.set(momentId, reason);
      send(200, { unopened: scenes.size });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" &&
      (url.pathname === "/api/story/reply" ||
        url.pathname === "/api/story/pass"),
    run: async ({ url, send, options }) => {
      if (!state.player?.personId || !state.director)
        throw new Error("Choose a resident first.");
      const momentId = url.searchParams.get("momentId") ?? "";
      const typeKey = url.searchParams.get("typeKey");
      if (typeKey === "job-offer") {
        const core = requireCore(),
          me = state.player.personId;
        const packet = state.player.packet;
        const entry = state.director.ledger.people
          .get(me)
          ?.schedule.find((row) => row.momentId === momentId);
        if (
          !entry ||
          packet?.kind !== "stop" ||
          !packet.stop.modules.some(
            (m) =>
              m.moduleId === "p13-story-director" && m.recordId === momentId,
          )
        )
          return send(409, { stale: true });
        const offer = writtenScene(core, state.director, me, entry)?.offer;
        if (!offer) return send(409, { stale: true });
        if (url.pathname === "/api/story/pass") {
          entry.passed = {
            ...entry.passed,
            [typeKey]:
              url.searchParams.get("by") === "silence" ? "silence" : "leaving",
          };
          return send(200, {});
        }
        const path = url.searchParams.get("path") ?? "";
        const pick = /^[0-9]+$/.test(path) && offer.tree.replies[Number(path)];
        if (
          !pick ||
          url.searchParams.get("offerStart") !== offer.terms.startsAt
        )
          return send(409, { stale: true });
        if (pick.line.n === 35 || pick.line.n === 40)
          answerJobOfferAs(core, me, offer.terms.id, pick.line.n === 35);
        entry.answered = [...(entry.answered ?? []), typeKey];
        return send(200, pick.next);
      }
      if (typeKey === "B001b") {
        const talk = endorsementRequest(
          momentId,
          url.searchParams.get("action") ?? "",
        );
        return talk ? send(200, talk) : send(409, { stale: true });
      }
      return send(409, { stale: true });
    },
  },
];
