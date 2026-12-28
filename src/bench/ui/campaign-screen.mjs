/* global URLSearchParams */
// The Campaign page (the approved Dec 28 drawing): the race and who is in it, then a row for each
// thing the player can do and what it has brought in. Every figure is the view's
// (`/api/campaign`); a press calls the act's own route.
import { el } from "./dom.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { stripBoard, stripSection } from "./strips.mjs";
import { dateWords, monthName } from "../../english/plain-words.mjs";
import { actButton, actRow, datedRows, dollars } from "./campaign-acts.mjs";
import {
  standsSet,
  standWords,
  whereIStandPage,
} from "./where-i-stand-screen.mjs";
import { giveSpeechPage } from "./give-speech-screen.mjs";
import {
  amountPage,
  debatePage,
  everyonePage,
} from "./campaign-ask-screen.mjs";
import {
  campaignDonePage,
  doneShort,
  doneResult,
} from "./campaign-done-screen.mjs";
import { personCard } from "./person-card.mjs";

/** How many of each the page has room for; the rest are one press away. */
const RUNNING = 3;
const WITH_ME = 3;
const STANDS = 4;
const COMING = 4;
const DONE = 3;

/** The day's choice each outing's button takes. */
const DAY_KINDS = {
  doors: "canvass",
  calls: "raise-money",
  event: "event",
  forum: "forum",
  interview: "interview",
  party: "donor-meeting",
};

export async function campaignParts(ctx) {
  const v = await ctx.api(`/api/campaign?id=${encodeURIComponent(ctx.me.id)}`);
  return v.campaigns.map((race) => ({
    filing: race.filing,
    contest: race.contest,
    tab: board(ctx, v, race),
  }));
}

function board(ctx, view, race) {
  const T = ctx.controls.campaignBoard;
  const closedWords = ctx.controls.campaignUnavailable;
  const { filing, contest, campaign, petition } = race;
  const say = (text, facts) =>
    Object.entries(facts).reduce(
      (out, [key, value]) => out.replace(`{${key}}`, String(value)),
      text,
    );
  const card = (person) =>
    person.hasCard === false
      ? undefined
      : () => {
          ctx.closeSheet();
          ctx.showPerson({ personId: person.personId });
        };
  // The race and its day, in the head of a page opened from this one.
  const aside = `${contest.title}, ${dateWords(contest.electionDate, { year: false })}`;
  const inside = { race, aside };

  const goOut = async ({ outing, outletId }) => {
    const result = await ctx.post(
      `/api/campaign/day?${new URLSearchParams({ filingId: filing.id, kind: DAY_KINDS[outing], ...(outletId ? { outletId } : {}) })}`,
    );
    // The outing's hours moved the clock: the card shows the new time.
    if (result.packet) ctx.renderPacket(result.packet);
    // The player didn't live to do it: there is no outing to report.
    if (!result.kind) return;
    // An evening of calls: each person heard by name with what they gave or why not, then the total.
    if (outing === "calls" && result.callsLine) {
      ctx.playAsks({
        asked: result.calls ?? [],
        summary: result.callsLine,
        scene: result.scene,
      });
      return;
    }
    // Something that came up while out holds the clock: it is shown, so
    // Continue never stands over an empty screen.
    const moment = ctx.storyStop(result.packet);
    if (result.scene || moment) ctx.closeSheet();
    if (result.scene) {
      ctx.setBackdrop(result.scene.backdrop);
      ctx.drawHere(result.scene, (p) => ctx.talkTo(p.personId));
    }
    if (moment) await ctx.showStory(moment.recordId);
    if (!result.scene && !moment) ctx.backToCampaign(filing.id);
  };
  const act = async (kind, extra = {}) => {
    const result = await ctx.post(
      `/api/campaign/act?${new URLSearchParams({ filingId: filing.id, kind, ...extra })}`,
    );
    if (kind === "ad" && result.scene) {
      ctx.playAsks({ asked: [], summary: result.line, scene: result.scene });
      return;
    }
    // Asking for help or support is a scene: each person asked is the next Continue.
    if (
      (kind === "volunteer" || kind === "endorsement") &&
      result.answers?.length
    ) {
      ctx.playAsks({
        asked: result.answers,
        summary:
          kind === "volunteer"
            ? ctx.volunteerCount(result.volunteers)
            : ctx.endorsementCount(result.endorsements),
        scene: result.scene,
        said: result.answers.map((a) => a.said).filter(Boolean),
      });
      return;
    }
    ctx.backToCampaign(filing.id);
  };

  // ---- The race: who is running, and the player's own last poll.
  const running = [{ ...race.you, you: true }, ...race.rivals];
  const poll = race.poll;
  const cards = (people) =>
    people.map((person) =>
      personCard(
        {
          ...person,
          figure: poll ? poll.named[person.personId] : undefined,
          onOpen: person.you ? undefined : card(person),
        },
        { layout: "beside" },
      ),
    );
  const all = (people, title, show) => {
    const node = makeButton({
      className: "action small",
      textContent: say(T.all, { n: people.length }),
      onclick: () =>
        everyonePage(ctx, { ...inside, title, cards: show(people) }),
    });
    return node;
  };
  const raceRow = el(
    "div",
    { className: "race-row" },
    ...cards(running.slice(0, RUNNING)),
    ...(running.length > RUNNING ? [all(running, T.running, cards)] : []),
    ...(poll
      ? [
          el(
            "div",
            { className: "poll-note" },
            el("b", {
              textContent: say(T.myPoll, { month: monthName(poll.date) }),
            }),
            el("span", { textContent: say(T.people, { n: poll.contacted }) }),
            el("span", {
              className: "soft",
              textContent: say(T.notSure, { n: poll.undecided }),
            }),
          ),
        ]
      : []),
  );

  // ---- What the player can do. A button that can't be pressed says why under its name.
  const outings = new Map(race.outings.map((row) => [row.outing, row]));
  const outButton = (outing, takes) => {
    const choice = outings.get(outing);
    if (!choice)
      throw new Error(`The campaign day has no choice for ${outing}.`);
    const closed = choice.available
      ? ""
      : say(closedWords[choice.why?.key ?? "notToday"], {
          price: dollars(choice.why?.priceMinor ?? 0),
          cash: dollars(choice.why?.cashMinor ?? 0),
        });
    return actButton({
      label: ctx.controls.campaignOutings[outing],
      takes: takes(choice),
      closed,
      testid: `board-${outing}`,
      onclick: () => goOut(choice),
    });
  };
  const hours = ({ hours: n }) =>
    n === 1
      ? ctx.controls.campaignOutings.hour
      : say(ctx.controls.campaignOutings.hours, { n });
  const count = (n, words, none) => (n ? say(words, { n }) : none);
  // What takes money is priced before it is pressed, and dim when the campaign can't pay.
  const buy = (kind, { priceMinor, needMinor = priceMinor, takes, onclick }) =>
    actButton({
      label: ctx.controls.campaignActs[kind],
      takes: takes ?? dollars(priceMinor),
      closed:
        needMinor > race.cashMinor
          ? say(T.tooDear, {
              price: dollars(needMinor),
              cash: dollars(race.cashMinor),
            })
          : "",
      testid: `board-${kind}`,
      onclick,
    });
  const amount = (kind, haveMinor, eachMinor) => () =>
    amountPage(ctx, {
      ...inside,
      kind,
      haveMinor,
      eachMinor,
      onSpend: (amountMinor) => act(kind, { amountMinor: String(amountMinor) }),
    });
  // stopgapId: SG-PLAY-campaign-acts-buttons
  const asks = (kind, n) =>
    actButton({
      label: ctx.controls.campaignActs[kind],
      takes: count(n, T.saidYes, T.nobodyYet),
      testid: `board-${kind}`,
      onclick: () => act(kind),
    });
  const stood = standsSet(race);
  const speechClosed = !stood.length ? "noPlatform" : view.speechHeld;

  // ---- With me, where I stand, what is ahead and what is done.
  const withCards = (people) =>
    people.map((person) =>
      personCard(
        { ...person, line: T[person.as], onOpen: card(person) },
        { layout: "beside" },
      ),
    );
  const mate = race.runningMate;
  const mateButton = mate
    ? [
        makeButton({
          className: "action small",
          textContent: ctx.controls.runningMate.title,
          onclick: () =>
            everyonePage(ctx, {
              ...inside,
              title: ctx.controls.runningMate.title,
              nodes: [ctx.ticketSection(filing, mate)],
            }),
        }),
      ]
    : [];
  const change = makeButton({
    className: "action",
    textContent: ctx.controls.whereIStand.change,
    onclick: () => whereIStandPage(ctx, inside),
  });
  change.dataset.testid = "board-where-i-stand";
  const shownStands =
    stood.length > STANDS ? stood.slice(0, STANDS - 1) : stood;
  const election = race.comingUp.at(-1);
  const ahead =
    race.comingUp.length > COMING
      ? [...race.comingUp.slice(0, COMING - 1), election]
      : race.comingUp;
  const aheadRow = (row) => ({
    date: dateWords(row.date, { year: false }),
    ...{
      petition: () => ({ words: T.petition }),
      primary: () => ({ words: T.primary }),
      election: () => ({ words: T.electionDay }),
      debate: () => {
        const answer = makeButton({
          className: "action small",
          textContent: T.answer,
          onclick: () => debatePage(ctx, { ...inside, debate: row }),
        });
        answer.dataset.testid = "debate-answer";
        // A debate no outlet holds is said without one.
        const words = row.outlet
          ? row.accepted
            ? say(T.debateOn, { outlet: row.outlet })
            : say(T.debate, {
                outlet: row.outlet[0].toUpperCase() + row.outlet.slice(1),
              })
          : row.accepted
            ? T.debateOnNoOutlet
            : T.debateNoOutlet;
        return row.accepted ? { words } : { words, action: answer };
      },
      meeting: () => {
        const { officeId, date, marked } = row.attend;
        const go = makeButton({
          className: "action small",
          textContent: marked
            ? ctx.controls.calendar.attending
            : ctx.controls.calendar.attend,
          onclick: async () => {
            await ctx.post(
              `/api/meeting/attend?${new URLSearchParams({ officeId, date, attend: String(!marked) })}`,
            );
            ctx.backToCampaign(filing.id);
          },
        });
        return { words: row.line.replace(/\.$/, ""), action: go };
      },
    }[row.kind](),
  });
  const done = race.done;
  const allDone = makeButton({
    className: "action small",
    textContent: ctx.controls.campaignDone.all,
    onclick: () => campaignDonePage(ctx, inside),
  });
  allDone.dataset.testid = "board-done";

  return stripBoard({
    className: "campaign-board",
    columns: [
      [
        stripSection(
          1,
          {
            name: contest.title,
            note: [
              dateWords(contest.electionDate, { year: false }),
              T.ballot[filing.status],
            ],
          },
          raceRow,
        ),
        stripSection(
          2,
          T.meet,
          actRow(
            actButton({
              label: T.speech,
              takes: T.free,
              closed: speechClosed ? closedWords[speechClosed] : "",
              testid: "board-speech",
              onclick: () =>
                giveSpeechPage(ctx, { ...inside, venues: view.venues }),
            }),
            outButton("doors", (choice) =>
              say(petition?.asksAtDoors ? T.forSignatures : T.forVotes, {
                hours: hours(choice),
              }),
            ),
            outButton("event", (choice) => dollars(choice.hallMinor)),
            outButton("forum", (choice) => dollars(choice.hallMinor)),
          ),
        ),
        stripSection(
          2,
          T.ask,
          actRow(
            outButton("calls", () =>
              campaign.raisedMinor
                ? say(T.soFar, { amount: dollars(campaign.raisedMinor) })
                : T.noneYet,
            ),
            outButton("party", () =>
              count(
                (campaign.donorMeetingHostIds ?? []).length,
                T.hosted,
                T.nobodyYet,
              ),
            ),
            asks("volunteer", campaign.volunteerIds.length),
            asks("endorsement", campaign.endorsements),
            outButton("interview", () =>
              count(campaign.interviews, T.hosted, T.noneYet),
            ),
          ),
        ),
        stripSection(
          3,
          {
            name: T.buy,
            note: say(T.left, { amount: dollars(race.cashMinor) }),
          },
          actRow(
            buy("ad", {
              priceMinor: race.adMinor,
              needMinor: race.adBuyMinor,
              onclick: () =>
                act("ad", { amountMinor: String(race.adBuyMinor) }),
            }),
            buy("mail", {
              priceMinor: race.mailerMinor,
              takes: say(T.each, { price: dollars(race.mailerMinor) }),
              onclick: amount("mail", race.cashMinor, race.mailerMinor),
            }),
            buy("poll", {
              priceMinor: race.pollMinor,
              needMinor: race.pollEachMinor,
              onclick: () => act("poll"),
            }),
            // Paid circulators gather the signatures a wider race needs outside the town.
            ...(petition?.outside
              ? [
                  buy("circulators", {
                    priceMinor: race.signatureMinor,
                    takes: say(T.each, { price: dollars(race.signatureMinor) }),
                    onclick: amount(
                      "circulators",
                      race.cashMinor,
                      race.signatureMinor,
                    ),
                  }),
                ]
              : []),
            actButton({
              label: ctx.controls.campaignActs.contribute,
              takes: say(T.have, { amount: dollars(race.ownMinor) }),
              closed: race.ownMinor
                ? ""
                : say(T.have, { amount: dollars(race.ownMinor) }),
              testid: "board-contribute",
              onclick: amount("contribute", race.ownMinor),
            }),
          ),
        ),
        ...(race.withMe.length || mate
          ? [
              stripSection(
                4,
                T.withMe,
                el(
                  "div",
                  { className: "people-row" },
                  ...withCards(race.withMe.slice(0, WITH_ME)),
                  ...(race.withMe.length > WITH_ME
                    ? [all(race.withMe, T.withMe, withCards)]
                    : []),
                  ...mateButton,
                ),
              ),
            ]
          : []),
        stripSection(
          4,
          ctx.controls.whereIStand.title,
          el(
            "div",
            { className: "stands-row" },
            el(
              "div",
              { className: "stands-set" },
              ...(stood.length
                ? shownStands.map(({ stand, position }) =>
                    el("span", {
                      textContent: standWords(ctx, stand, position),
                    }),
                  )
                : [el("span", { textContent: ctx.controls.whereIStand.none })]),
              ...(shownStands.length < stood.length
                ? [
                    el("span", {
                      textContent: say(ctx.controls.whereIStand.more, {
                        n: stood.length - shownStands.length,
                      }),
                    }),
                  ]
                : []),
            ),
            change,
          ),
        ),
        stripSection(
          5,
          T.comingUp,
          el(
            "div",
            { className: "ahead-row" },
            datedRows(ahead.map(aheadRow)),
            ...(done.length
              ? [
                  el(
                    "div",
                    { className: "done-part" },
                    el(
                      "div",
                      { className: "done-head" },
                      el("b", { textContent: ctx.controls.campaignDone.title }),
                      buttonRow(allDone),
                    ),
                    datedRows(
                      done.slice(0, DONE - 1).map((entry) => ({
                        date: dateWords(entry.date, { year: false }),
                        words: `${doneShort(ctx, entry)}: ${doneResult(ctx, entry)}`,
                      })),
                    ),
                  ),
                ]
              : []),
          ),
        ),
      ],
    ],
  });
}
