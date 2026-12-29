// The town screen's routes of the play server, moved from handler.ts by scripts/screens/split-routes.mjs.
import { townNameOf } from "../../core2/place-lookup";
import { fullName } from "../../english/said-as";
import { townPlaces, visitPlace } from "../places";
import { backdropFile, benchScene, faceOf, lifePictures } from "../scene";
import { officePlace } from "../filing";
import { parameter } from "../../core2/parameters";
import { tripHours } from "../../core2/home-distance";
import {
  homePapers,
  followsAnyOutlet,
  followChoices,
  followOutlet,
} from "../outlets";
import { heardItems, newsItems } from "../calendar";
import { corePlaceStateIdentities } from "../../core2/place-lookup";
import { nationStories } from "../nation-news";
import controls from "../data/controls.json" with { type: "json" };
import { storyPicture } from "../news-picture";
import { openingFrames } from "../opening";
import { knownCard, personCard } from "../card";
import { coreAPI, personOrFillIn } from "../../core2/state";
import {
  outletMedium,
  outletsHere,
  printedStoryOf,
} from "../../core2/modules/press";
import { peopleMap } from "../people-map";
import { openingsView } from "../openings";
import { makeIsoDate } from "../../core2/kernel/dates";
import type { Route } from "../session-state";
import type { PersonId } from "../../core2/types";
import {
  namesFor,
  requireCore,
  sceneNow,
  shownMinute,
  state,
  withTalkable,
} from "../session-state";

function tvDesk(core: ReturnType<typeof requireCore>) {
  const api = coreAPI(core);
  const stations = outletsHere(api).filter(
    (o) => outletMedium(o.kind) === "television",
  );
  return (org: string, storyId?: string) => {
    const station = stations.find((o) => o.organizationId === org);
    if (!station) return {};
    const live = (id: string) => core.people.get(id)?.alive;
    let id: string | undefined;
    if (storyId === undefined) {
      id = station.reporterIds.find(live);
    } else {
      // A letter or address can make the speaker someone other than the reporter.
      const byline = printedStoryOf(api, storyId);
      if (
        !byline ||
        byline.organizationId !== org ||
        byline.outletId !== station.id
      )
        return {};
      id = byline.reporterId;
    }
    const person = id && core.people.get(id);
    if (!person || !person.alive) return {};
    const face = faceOf(core, person.id, "tv-news-studio", true);
    return { presenter: { personId: person.id, name: fullName(person), face } };
  };
}

export const townRoutes: readonly Route[] = [
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/goto",
    run: async ({ url, send }) => {
      const core = requireCore();
      const id = url.searchParams.get("id") ?? state.player?.personId ?? "";
      const from =
        state.visit?.organizationId ??
        core.people.get(id as PersonId)?.householdId;
      const minutes = parameter("minutesPerHour", core.data.parameters);
      const places = townPlaces(core, id, state.player?.packet);
      send(
        200,
        places.map((place) => {
          const portrait = (person: { personId: string; name: string }) => ({
            ...person,
            face: faceOf(core, person.personId, place.place),
          });
          return {
            ...place,
            tripMinutes: from
              ? Math.round(
                  tripHours(core, from, place.organizationId) * minutes,
                )
              : undefined,
            known: place.known.map(portrait),
            present: place.present.map(portrait),
          };
        }),
      );
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/goto/counter-picture",
    run: async ({ url, send }) => {
      // The picture of the office that takes a contest's filings.
      send(200, {
        url: backdropFile(
          officePlace(url.searchParams.get("filedWith") ?? ""),
          shownMinute() ?? 12 * 60,
        ).url,
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/goto/home",
    run: async ({ send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      // Whether the player is out at a place, and where the day has them
      // otherwise (its picture and who is there), for Travel's way home.
      const id = state.player.personId;
      const there = benchScene(requireCore(), id, state.player.packet);
      send(200, {
        away: Boolean(state.visit ?? state.outing),
        picture: there.backdrop.url,
        who: there.people
          .filter((person) => person.personId !== id)
          .map(({ personId, name, face }) => ({ personId, name, face })),
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/goto/home",
    run: async ({ send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      // Going home from a place is a trip like the one that took them there;
      // from home it is nothing.
      const core = requireCore();
      const home = core.people.get(
        state.player.personId as PersonId,
      )?.householdId;
      const spent =
        state.visit && home
          ? state.player.spend(
              tripHours(core, state.visit.organizationId, home),
            )
          : undefined;
      state.visit = undefined;
      state.outing = undefined;
      send(200, {
        scene: sceneNow(requireCore(), state.player.personId),
        ...(spent
          ? { packet: spent.packet, names: namesFor(spent.packet) }
          : {}),
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/goto/visit",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      // The trip comes first: from home, or from the place they are at, to
      // the place they go, its miles on the map at the town's travel speed;
      // then the room is seen as it stands at the arrival minute, then the
      // errand's hour is spent; the people at the next place are those there
      // at that later hour.
      const core = requireCore();
      const parameters = core.data.parameters;
      const from =
        state.visit?.organizationId ??
        core.people.get(state.player.personId as PersonId)?.householdId;
      const to = url.searchParams.get("org") ?? "";
      const trip = from
        ? state.player.spend(tripHours(core, from, to))
        : undefined;
      const firstRoom = visitPlace(
        requireCore(),
        state.player.personId,
        url.searchParams.get("org") ?? "",
        shownMinute() ?? 12 * 60,
      );
      // stopgapId: SG-PLAY-trip-time-average (every errand takes the same visitHours)
      const spent =
        state.player.spend(parameter("visitHours", parameters)) ?? trip;
      const arrived = state.player.packet?.at;
      // A shift can end or start during the errand. Use the same minute as
      // sceneNow for both the people shown and any waiting conversation.
      const visit = arrived
        ? visitPlace(
            requireCore(),
            state.player.personId,
            firstRoom.organizationId,
            arrived.minuteOfDay,
          )
        : firstRoom;
      state.visit = arrived
        ? {
            organizationId: visit.organizationId,
            date: arrived.date,
            minuteOfDay: arrived.minuteOfDay,
          }
        : undefined;
      state.outing = undefined;
      // Someone a waiting scene waits on is here: that scene plays now
      // (director-a-waiting-scene-is-never-played, fix 3), as a talk with
      // them would open it.
      const met =
        state.director && arrived
          ? state.director.meetWaiting(
              state.player.personId as PersonId,
              Object.keys(visit.names).filter(
                (id) => id !== state.player?.personId,
              ) as PersonId[],
              {
                date: makeIsoDate(arrived.date),
                minuteOfDay: arrived.minuteOfDay,
              },
            )
          : undefined;
      send(200, {
        ...withTalkable(
          requireCore(),
          state.player.personId as PersonId,
          visit,
        ),
        ...(met ? { sceneMomentId: met } : {}),
        ...(spent
          ? {
              packet: spent.packet,
              names: { ...visit.names, ...namesFor(spent.packet) },
            }
          : {}),
      });
      return;
    },
  },
  {
    // The player's own papers, which News shows from the first day.
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/news/home",
    run: async ({ url, send }) => {
      const core = requireCore();
      const desk = tvDesk(core);
      send(
        200,
        homePapers(core, url.searchParams.get("id") ?? "").map((paper) => ({
          ...paper,
          ...desk(paper.id),
        })),
      );
    },
  },
  {
    // Whether the player follows any paper or station, for News's empty page.
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/news/follows",
    run: async ({ url, send }) => {
      send(200, {
        any: followsAnyOutlet(requireCore(), url.searchParams.get("id") ?? ""),
        outlets: followChoices(requireCore(), url.searchParams.get("id") ?? ""),
      });
    },
  },
  {
    // The player follows an outlet or stops: News's Follow control.
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/news/follow",
    run: async ({ url, send }) => {
      const done = followOutlet(
        requireCore(),
        url.searchParams.get("id") ?? "",
        url.searchParams.get("outlet") ?? "",
        url.searchParams.get("on") === "1",
      );
      send(done ? 200 : 400, { done });
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/news",
    run: async ({ url, send }) => {
      const id = url.searchParams.get("id");
      // What you heard first, then your town's public record; not every
      // news event in the world.
      const heard: { id: string; date: string }[] = id
        ? heardItems(requireCore(), id)
        : [];
      const seen = new Set(heard.map((row) => row.id));
      // A public record names who it is about: each fact that is a person
      // or a state.
      const core = requireCore();
      const desk = tvDesk(core);
      const reader = id ? core.people.get(id) : undefined;
      const stateNames = new Map([
        ...corePlaceStateIdentities().map(
          (row) => [row.jurisdictionKey, row.name] as const,
        ),
        ["US", "the United States"] as const,
      ]);
      send(
        200,
        [
          ...heard,
          ...newsItems(core).filter(
            (row) => row.visibility === "public" && !seen.has(row.id),
          ),
          // Laws other states passed lately, under the Nation heading.
          ...nationStories(core, controls.news.nation, id ?? undefined),
        ].map((row) => {
          // The player's own paper: an outlet of the place they live in, which
          // News opens on (homePapers in outlets.ts).
          const outlet = (row as { outlet?: { id: string } }).outlet;
          if (outlet && reader)
            row = {
              ...row,
              outlet: {
                ...outlet,
                home:
                  core.organizations.get(outlet.id as never)?.placeId ===
                  reader.placeId,
              },
            } as typeof row;
          const facts = (row as { facts?: Record<string, unknown> }).facts;
          const names: Record<string, string> = {};
          for (const value of Object.values(facts ?? {})) {
            if (typeof value !== "string") continue;
            const person = core.people.get(value);
            if (person) names[person.id] = fullName(person);
            // A state's jurisdiction by its name, not its key.
            const state = stateNames.get(value);
            if (state) names[value] = state;
          }
          // A story a paper printed carries the picture of what it is about,
          // chosen from its own record.
          const picture =
            outlet && facts
              ? storyPicture(
                  core,
                  facts,
                  [facts.sourceRecordId].filter((x) => typeof x === "string"),
                )
              : null;
          return {
            ...row,
            ...(Object.keys(names).length ? { names } : {}),
            ...(picture ? { picture } : {}),
            ...(outlet ? desk(outlet.id, row.id) : {}),
          };
        }),
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/opening",
    run: async ({ url, send }) => {
      const id = url.searchParams.get("id") ?? "";
      send(
        200,
        state.opening?.home.personId === id
          ? state.opening
          : state.director?.ledger.opening
            ? openingFrames(requireCore(), id, state.director.ledger.opening)
            : null,
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/people-map",
    run: async ({ url, send }) => {
      send(200, peopleMap(requireCore(), url.searchParams.get("id") ?? ""));
    },
  },
  {
    // Work and school's own pictures, the school attended and the workplace.
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/life-pictures",
    run: async ({ url, send }) => {
      send(
        200,
        lifePictures(
          requireCore(),
          url.searchParams.get("id") ?? "",
          shownMinute() ?? 720,
        ),
      );
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/known",
    run: async ({ url, send }) => {
      send(
        200,
        knownCard(
          requireCore(),
          url.searchParams.get("id") ?? "",
          personOrFillIn(requireCore(), url.searchParams.get("other") ?? "")
            ?.id ?? "",
        ),
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/openings",
    run: async ({ url, send }) => {
      send(200, openingsView(requireCore(), url.searchParams.get("id") ?? ""));
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/card",
    run: async ({ url, send }) => {
      // The card also carries the clock a screen shows: the player's own while it runs, else the
      // world's day (a dev panel's run of days lets the character go and returns no packet), so a
      // screen that re-reads the card after any change shows today's date.
      const core = requireCore();
      send(200, {
        ...personCard(core, url.searchParams.get("id") ?? ""),
        town: townNameOf(core),
        at: state.player?.packet?.at
          ? {
              ...state.player.packet.at,
              minuteOfDay: shownMinute() ?? state.player.packet.at.minuteOfDay,
            }
          : { date: makeIsoDate(core.date), minuteOfDay: shownMinute() ?? 0 },
      });
      return;
    },
  },
];
