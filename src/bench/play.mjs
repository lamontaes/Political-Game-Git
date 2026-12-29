/* global AbortController, document, fetch, getComputedStyle, requestAnimationFrame, NodeFilter, URLSearchParams, setTimeout, setInterval, window, localStorage, ResizeObserver, MutationObserver, Image, console */
// The game screen on the new core: one scene, the player card, the menus.
// Words on screen are record data, engine text and control names only.
import { makeButton, buttonRow } from "./ui/button.mjs";
import { giveReason } from "./ui/hover-reason.mjs";
import { face as drawFace } from "./ui/face.mjs";
import {
  talkLine,
  transcript,
  talkReply,
  fillTalk,
  mountTalkKeys,
  mountSpeakers,
} from "./ui/talk-box.mjs";
import { showToast, hideToast } from "./ui/toast.mjs";
import { noteLines } from "./ui/office-note.mjs";
import { followBuild } from "./ui/loading-lines.mjs";
import { metricsScreen } from "./ui/metrics-screen.mjs";
import { mountRail } from "./ui/rail.mjs";
import { chamberHeader } from "./ui/chamber.mjs";
import { personCard } from "./ui/person-card.mjs";
import { dateList } from "./ui/date-list.mjs";
import { pager, wholeRowEdges, wholeRowsWithin } from "./ui/pager.mjs";
import {
  ALL,
  changesOf,
  comingByDay,
  didDays,
  inForceByDay,
} from "./ui/issue-filter.mjs";
import { partiesPage, issuesPage } from "./ui/politics-pages.mjs";
import { splitScreen } from "./ui/split-screen.mjs";
import { tabBar, chooseTab } from "./ui/tab.mjs";
import { plate } from "./ui/plate.mjs";
import { townRow } from "./ui/town-row.mjs";

import { devBribePanel } from "./ui/dev-bribe.mjs";
import { devBillsPanel, devPanelsRow } from "./ui/dev-bills.mjs";
import { devViewNodes } from "./ui/dev-views.mjs";

import { traceBox } from "./ui/dev-trace-box.mjs";

import { devWatchSections } from "./ui/dev-watch.mjs";
import { devScenePanel } from "./ui/dev-scene.mjs";
import { devCampaignPanel } from "./ui/dev-campaign.mjs";
import { devRunPanel } from "./ui/dev-run.mjs";
import {
  devModeOn,
  onDevMode,
  restoreDevMode,
  setDevMode,
} from "./ui/dev-setting.mjs";
import {
  colorBlindOn,
  restoreColorBlind,
  setColorBlind,
} from "./ui/palette-setting.mjs";
import { factRow, noteLine } from "./ui/list-row.mjs";
import { picture as pictureFrame } from "./ui/picture.mjs";
import { select, numberBox, statusLine } from "./ui/fields.mjs";
import { lookRow } from "./ui/look-row.mjs";
import { setChoiceWords } from "./ui/choice-menu.mjs";
import { datePicker } from "./ui/date-picker.mjs";
import { lockLabel, lockToggle } from "./ui/lock.mjs";
import { fitUiScale, uiScale, viewHeight, viewWidth } from "./ui/dom.mjs";
import { termWord } from "./ui/term.mjs";
import { watchTerms } from "./ui/term-mark.mjs";
import { clockLines } from "./ui/room.mjs";
import { bustStrip } from "./ui/bust-strip.mjs";
import { tvGlass } from "./ui/tv-set.mjs";
import { calendarScreen } from "./ui/calendar.mjs";
import {
  capitalized,
  dateWords,
  monthWords,
  timeWords,
  moneyWords,
  MONTH_NAMES,
  numericDatesOn,
  setNumericDates,
} from "../english/plain-words.mjs";
/** A government's sum in a readable unit ("$5.2 trillion", "$48,300"). */
const roundedMoney = (minor) => moneyWords(minor, { rounded: true });
// A views label (the views engine's key, "veryLiberal") in the player's words (controls.leanWords).
const leanWord = (label) =>
  controls.leanWords?.[label === "not-sure" ? "notSure" : label] ?? "";
import { newsBoard } from "./ui/news-board.mjs";
import { storyHeadline } from "./ui/newspaper.mjs";
import { openingTab } from "./ui/news-open.mjs";
import { peopleScreen } from "./ui/people-screen.mjs";
import { ballotPaper } from "./ui/ballot-paper.mjs";
import { electionNight as electionNightScreen } from "./ui/election-night.mjs";
import { rosterScreen } from "./ui/roster-screen.mjs";
import { guideScreen } from "./ui/guide-screen.mjs";
import { travelScreen } from "./ui/travel-screen.mjs";

import { meetingItem } from "./ui/meeting-item.mjs";
import { moneyScreen } from "./ui/money-screen.mjs";
import { callSitting } from "./ui/phone-calls.mjs";

import { line, prose, heading } from "./ui/text.mjs";
import { show, mountCloseButtons, mountPanelHeads } from "./ui/panel.mjs";
import {
  stripScreen,
  stripSection,
  perkList,
  introText,
  lifeRows,
  peopleSentence,
  nameLink,
  dotRows,
  stripBoard,
  typedRow,
  departmentRow,
  journalScreen,
  rowsBeside,
  seatNumbers,
  voteRows,
  rosterTitle,
  rosterCols,
  rosterSide,
} from "./ui/strips.mjs";
import { savesScreen } from "./ui/saves-screen.mjs";
import { patchNotesScreen } from "./ui/patch-notes-screen.mjs";
import { optionsScreen } from "./ui/options-screen.mjs";
import {
  lessMotionOn,
  setLessMotion,
  restoreLessMotion,
} from "./ui/motion-setting.mjs";
import { playAsList, playAsDetail } from "./ui/play-as.mjs";
import { campaignParts as campaignPartsIn } from "./ui/campaign-screen.mjs";
import { seatRows as seatRowsIn } from "./ui/seat-screen.mjs";
import { openBillPaper as openBillPaperIn } from "./ui/bill-paper-screen.mjs";
import { officeParts as officePartsIn } from "./ui/office-screen.mjs";
import { personCardNode as personCardNodeIn } from "./ui/person-card-screen.mjs";
mountPanelHeads();
// A sheet's tabs sit in its head row, between its title and its close (the
// approved Government, People and Metrics mocks).
document
  .querySelector("#sheet > .sheet-head")
  ?.insertBefore(
    document.getElementById("sheet-tabs"),
    document.querySelector("#sheet > .sheet-head > .acts"),
  );
// Where the tabs do not fit on one line beside the title (a narrow window, a
// sheet with many tabs), they take their own row under it: measured, not
// counted (play-first: fit by measure).
new ResizeObserver(() => {
  const head = document.querySelector("#sheet > .sheet-head");
  const tabs = [...document.querySelectorAll("#sheet-tabs button")];
  if (!head || !tabs.length) return;
  head.classList.remove("tabs-below");
  const wraps = tabs.at(-1).offsetTop > tabs[0].offsetTop + 2;
  head.classList.toggle("tabs-below", wraps);
}).observe(document.getElementById("sheet-tabs"));
mountCloseButtons();
mountSpeakers();
const $ = (id) => document.getElementById(id);
let me;
let packet;
/** The News tab the player last chose, kept while the game is open. */
let newsTab = null;
// The tab order News first opened with, kept while the game is open, and
// whose life they are (another life starts its own).
let newsOrder = [];
let newsFor = null;
// The stories whose outlet page News has shown: read (ui/news-open.mjs).
let newsSeen = new Set();
// The tab on screen while News stays open: a redraw keeps it (closed or left, it clears).
let newsShowing = null;
// The story the news toast opens the News menu on: read once by the News screen, then cleared.
let newsOpening = null;
// The game's date is the server's clock: a packet's `at` or the card's (the card is re-read after
// every change the server made, a dev panel's run of days included, which returns no packet); me.date
// is only the day the screen loaded (P15, C10: the News kept the opening day).
let clockAt;
const today = () => clockAt?.date ?? me.date;
let talk;
let openTab;
// Counts the sheets asked for: of two loads of one tab, only the last draws.
let sheetLoads = 0;
// The tab whose screen the sheet body holds now (undefined while the sheet is closed or empty).
let sheetBodyTab;
// Where x goes from a page opened inside a menu; unset on the menu itself.
let sheetBack;
// The press the page is working on, from the click until what it led to is on the screen; none at
// rest. A press owns its mark, so one that ends late never frees the buttons of the one after it.
let busy;
// Scenes on their way to the talk box: until one is drawn, nothing moves the clock past it.
let opening = 0;
// A press of the talk box's own Continue, Skip or Leave, until what it does is done.
let talkPressed = false;
// The scenes this life is done with, shown or broken: a stop held again never tells one twice.
const scenesShown = new Set();
// The scenes that failed the first time they were opened.
const failedOnce = new Set();
// Set while an office panel (a meeting, the desk) holds the stop: Continue puts the panel away.
let passPanel;

// What the moved screen builders reach in this page (scripts/screens/split-client.mjs).
const screenContext = {
  get $() {
    return $;
  },
  get PERSON_CARD_BUST() {
    return PERSON_CARD_BUST;
  },
  get amount() {
    return amount;
  },
  get amountUnit() {
    return amountUnit;
  },
  get api() {
    return api;
  },
  get billEstimate() {
    return billEstimate;
  },
  get campaignLines() {
    return campaignLines;
  },
  set campaignLines(value) {
    campaignLines = value;
  },
  get backToCampaign() {
    return backToCampaign;
  },
  get debateView() {
    const owner = me;
    const person = owner?.id;
    const load = sheetLoads;
    const same = () => !!person && owner === me && person === me?.id;
    return {
      owns: (part) =>
        same() &&
        openTab === "campaign" &&
        load === sheetLoads &&
        $("sheet-body").contains(part.tab),
      refresh: () => {
        if (same()) void renderFilingNote();
      },
    };
  },
  get campaignFrom() {
    return campaignFrom;
  },
  set campaignFrom(value) {
    campaignFrom = value;
  },
  get campaignResult() {
    return campaignResult;
  },
  set campaignResult(value) {
    campaignResult = value;
  },
  get closeSheet() {
    return closeSheet;
  },
  get controls() {
    return controls;
  },
  get controlsReady() {
    return controlsReady;
  },
  get dateOrValue() {
    return dateOrValue;
  },
  get drawHere() {
    return drawHere;
  },
  get feeToday() {
    return feeToday;
  },
  get keyWords() {
    return keyWords;
  },
  get leanWord() {
    return leanWord;
  },
  get lifeSection() {
    return lifeSection;
  },
  get markLife() {
    return markLife;
  },
  get me() {
    return me;
  },
  get officeParts() {
    return officeParts;
  },
  get onOffToggle() {
    return onOffToggle;
  },
  get openBillPaper() {
    return openBillPaper;
  },
  get openSheet() {
    return openSheet;
  },
  get plain() {
    return plain;
  },
  get phoneScene() {
    return phoneScene;
  },
  get policyLabel() {
    return policyLabel;
  },
  get post() {
    return post;
  },
  get refresh() {
    return refresh;
  },
  get openInsidePage() {
    return openInsidePage;
  },
  get renderPacket() {
    return renderPacket;
  },
  get roundedMoney() {
    return roundedMoney;
  },
  get row() {
    return row;
  },
  get seatResult() {
    return seatResult;
  },
  set seatResult(value) {
    seatResult = value;
  },
  get seatText() {
    return seatText;
  },
  set seatText(value) {
    seatText = value;
  },
  get setBackdrop() {
    return setBackdrop;
  },
  get showPerson() {
    return showPerson;
  },
  get showStory() {
    return showStory;
  },
  get storyStop() {
    return storyStop;
  },
  get showSquare() {
    return showCampaignTalk;
  },
  get talkTo() {
    return talkTo;
  },
  get ticketSection() {
    return ticketSection;
  },
  get today() {
    return today;
  },
  get volunteerCount() {
    return volunteerCount;
  },
  get endorsementCount() {
    return endorsementCount;
  },
  get voteWords() {
    return voteWords;
  },
};

async function api(path, method = "GET", signal) {
  const response = await fetch(path, { method, signal });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}
const post = (path) => api(path, "POST");

function freshCalendar() {
  return { controller: new AbortController(), hidden: new Set() };
}
let calendarLife = freshCalendar();

async function calendarRequest(path, method, signal) {
  signal.throwIfAborted();
  const bar = document.createElement("progress");
  bar.setAttribute("aria-label", controls.calendar.advance);
  bar.style.width = "5em";
  $("card-clock").after(bar);
  const remove = () => bar.remove();
  signal.addEventListener("abort", remove, { once: true });
  try {
    if (method === "POST") {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      signal.throwIfAborted();
    }
    const value = await api(path, method, signal);
    signal.throwIfAborted();
    return value;
  } finally {
    signal.removeEventListener("abort", remove);
    remove();
  }
}
/** The player card's date, and the time under it: the only place either appears. */
function setClock(at) {
  $("card-clock").replaceChildren(
    ...clockLines(
      dateWords(at.date, { weekday: true }),
      timeWords(at.minuteOfDay),
    ),
  );
}
// A record id as the bench stores it (person_<hex>, official:term:seat:...).
const RECORD_ID =
  /\b(?:[a-z][a-z-]*_[0-9a-f]{8,}|[a-z][a-z-]*(?::[A-Za-z0-9._@-]+){2,})\b/g;
/**
 * A value as a reader sees it: each record id replaced by the name the screen
 * knows for it. Null when the text names an id the screen has no name for, or
 * carries a missing value ("undefined", "NaN"), so nothing half-printed shows.
 */
function plain(value) {
  const text = String(value ?? "");
  if (/\b(?:undefined|NaN|null)\b/.test(text)) return null;
  let unnamed = false;
  const named = text.replace(RECORD_ID, (id) => {
    const name = me?.names?.[id];
    if (!name) unnamed = true;
    return name ?? id;
  });
  return unnamed ? null : named;
}
/**
 * The rows of a section that grows with the world (the people a law reached) stand in a box inside
 * the page that gives rows back until the sheet fits and ends on a whole row, never a page that
 * scrolls the sheet (owner, Oct 29: "The main menu shouldn't really be scrolling. It should be
 * things inside."; `fitPagers` fits it with the sheet's other lists).
 */
function boxedList(nodes) {
  return pager({
    items: nodes,
    render: (node) => node,
    rows: Math.max(200, viewHeight() - 288),
    columns: 1,
    rowHeight: 1,
    gap: 0,
    growRows: true,
    className: "law-rows",
  });
}
/** One labeled line; a value that can't be put in a reader's words hides the line. */
function row(label, value) {
  return factRow(termLabel(label), plain(value));
}

/**
 * The talk box keeps clear of the player card: when the centered box would
 * reach over the dock (a long status line widens the card), it stands above
 * the dock instead, so no reply sits under the card.
 */
function clearDock() {
  // Measured in the real window, placed in the scaled one.
  const k = uiScale();
  const game = $("game").getBoundingClientRect();
  const dock = $("dock").getBoundingClientRect();
  const width = Math.max(
    ...[...document.querySelectorAll("#game .chat")].map(
      (box) => box.offsetWidth,
    ),
  );
  const left = game.left / k + (game.width / k - width) / 2;
  $("game").style.setProperty(
    "--chat-bottom",
    left < dock.right / k + 8
      ? `${Math.ceil((game.bottom - dock.top) / k + 8)}px`
      : "",
  );
}
// A box shown or resized, or the card widened, sets it again.
const docking = new ResizeObserver(clearDock);
docking.observe($("dock"));
for (const box of document.querySelectorAll("#game .chat"))
  docking.observe(box);
window.addEventListener("resize", clearDock);

/** A click on anyone on a strip opens their card (P9), through the one showPerson. */
const openCard = (person) => showPerson({ personId: person.personId });
/** Who is in the room now: the people the strip names, how many more, and what a click on one does. */
let here = { people: [], more: 0 };
/** What a click on a person in the room does when nobody talks: a way into a talk. */
let hereClick;
/**
 * Who is here, small and packed in the top-right corner of the screen (ui/bust-strip.mjs;
 * owner, Nov 16: "the people in the top tight like c", mock C, and Nov 24: "they're
 * supposed to be at the top right"): a room is its painting, and the people in it
 * are a few busts in the corner. `scene` is anything with `people` and `more` (a
 * scene, a visit, a story beat); none clears it. `onClick` makes each person with
 * something to say a way into a talk, until a talk is open: then a click opens a card.
 */
function drawHere(scene, onClick) {
  here = { people: scene?.people ?? [], more: scene?.more ?? 0 };
  hereClick = onClick;
  $("here").replaceChildren(
    ...(here.people.length
      ? [
          bustStrip({
            people: here.people,
            more: here.more,
            words: { more: controls.here.more },
            onClick: onClick
              ? (person) =>
                  !$("talk").hidden
                    ? openCard(person)
                    : person.door
                      ? openDoor(person)
                      : hereClick?.(person)
              : undefined,
            onCard: openCard,
          }),
        ]
      : []),
  );
  drawTalkStrip();
}
/**
 * The speaker of a talk: their bust on the talk box. The rest of the room stay in
 * the corner (the speaker's own place there is empty while the talk lasts). A
 * speaker who is not in the room (a caller, someone a scene brings in) stands on
 * the box by the face their card gave.
 */
let talkFace;
/** Who you are talking to, when someone speaks; nobody while the narrator does. */
let talkPersonId;
// A call or a letter: the one who rings or writes is not in the room, so the strip
// shows no one of theirs (owner, Nov 16, N16-44).
let talkApart = false;
function drawTalkStrip() {
  const name = $("talk-name").textContent;
  const inRoom = here.people.some((p) => p.personId === talkPersonId);
  const speaker =
    talkPersonId && !inRoom && !talkApart && talkFace
      ? [{ personId: talkPersonId, name, face: talkFace }]
      : [];
  const speaking = talkApart
    ? []
    : here.people.filter((p) => p.personId === talkPersonId);
  // Whoever speaks leaves their place in the corner while the talk lasts (play.css).
  for (const cell of $("here").querySelectorAll(".busts-person"))
    cell.classList.toggle(
      "in-talk",
      !talkApart && cell.dataset.person === (talkPersonId ?? "-"),
    );
  const onBox = [...speaker, ...speaking];
  if (!onBox.length) {
    delete $("talk-strip").dataset.who;
    return $("talk-strip").replaceChildren();
  }
  // The same speaker stays where they stand: the strip is drawn again only when who is on the
  // box changes, so the bust does not fade in again at every line (Dec 1 sitting, P53).
  const who = `${talkPersonId ?? ""}|${onBox.map((p) => p.personId).join(",")}|${JSON.stringify(speaker[0]?.face ?? "")}`;
  if ($("talk-strip").dataset.who === who && $("talk-strip").firstChild) return;
  $("talk-strip").dataset.who = who;
  const node = bustStrip({
    people: onBox,
    speakingId: talkPersonId,
    // Anyone named in a talk opens their card, whoever they are to you.
    onCard: openCard,
  });
  node.classList.add("talk-speaker");
  $("talk-strip").replaceChildren(node);
}

let tvRequest = 0;
/** The glass of the television the shown picture paints, when it paints one. */
let backdropScreen;
function setBackdrop(backdrop) {
  $("backdrop").src = backdrop.url;
  backdropScreen = backdrop.screen;
}
/**
 * A speech heard on television, in a room that paints its own set: the speaker is on its glass,
 * not a blank or static screen (C18, Nov 23), placed by the picture's own row. Anywhere else the
 * speaker is on the talk box alone (owner, Nov 23). Anything else clears the glass.
 */
async function drawTv(speech, name, on) {
  const request = ++tvRequest;
  $("tv-screen")?.remove();
  if (on?.medium !== "television" || !backdropScreen) return;
  const c = await api(
    `/api/known?${new URLSearchParams({ id: me.id, other: speech.speakerId })}`,
  ).catch(() => undefined);
  if (!c?.face || request !== tvRequest) return;
  $("stage").append(
    tvGlass({
      rect: backdropScreen,
      speaker: { personId: speech.speakerId, name, face: c.face },
    }),
  );
}

// Each Continue clears the set before the next part draws its own, so the
// narration after a speech is never under it (capture runs before the button's own handler).
$("talk").addEventListener(
  "click",
  (event) => {
    if (event.target.closest("#talk-next")) drawTv();
  },
  true,
);

/**
 * That night's news at home, as a toast top right: it stays until the player opens
 * or closes it, and the story stays in News either way.
 */
/**
 * A story's photo: the painted place its own record is about (the room of the
 * body that acted, the business, the home), chosen on the server; none when
 * the record names no painted place.
 */
const storyPhoto = (story) => story.picture?.url;
function hideNewsToast() {
  hideToast($("news-surface"));
}
/** When the player moves time on, what the day opened with goes: the news and who they are. */
function hideDaysNotes() {
  hideNewsToast();
  hideToast($("you-note"));
}
/**
 * The night's paper: the news engine's stories the player heard, newest
 * first, only those still news on its date (the archive keeps the rest).
 */
async function nightsNews(personId) {
  const rows = await api(`/api/news?id=${encodeURIComponent(personId)}`);
  const stories = rows.filter((r) => r.fresh !== false).filter(storyHeadline);
  return { stories, outlet: stories[0]?.outlet };
}
function showNewsSurface(news) {
  const story = news?.stories?.[0];
  if (!story) return;
  $("news-surface-label").textContent = controls.opening?.news ?? "";
  $("news-surface-headline").textContent = storyHeadline(story);
  $("news-surface-close").setAttribute(
    "aria-label",
    controls.opening?.closeNews ?? "",
  );
  // Open takes the player to the News menu, on that story (one news look).
  $("news-surface-open").onclick = () => {
    hideNewsToast();
    newsOpening = story;
    void openSheet("news");
  };
  $("news-surface-close").onclick = hideNewsToast;
  showToast($("news-surface"));
}
/**
 * Who the player is and where, for the first evening: their name, the first line their own
 * card says of them (card.ts summaryOf) and the town they live in. It tells and asks nothing.
 */
async function showYouNote() {
  const you = await api(
    `/api/known?${new URLSearchParams({ id: me.id, other: me.id })}`,
  );
  const [line] = you.summary;
  $("you-note-label").textContent = you.name;
  $("you-note-line").textContent = `${line.label} · ${line.value}`;
  $("you-note-place").textContent = you.home;
  // A line that already names the town isn't followed by it.
  $("you-note-place").hidden = !you.home || line.value.includes(you.home);
  $("you-note-open").onclick = () => {
    hideToast($("you-note"));
    void openSheet("who");
  };
  $("you-note-close").setAttribute("aria-label", controls.opening.closeYou);
  $("you-note-close").onclick = () => hideToast($("you-note"));
  showToast($("you-note"));
}
// Escape closes the top thing that is open and restores focus; only when nothing is open does it
// open Options (owner, Sept 20: "Escape dismisses the top applicable transient context and
// restores focus; when none is open, it opens the session menu"). In order: a person's card, a
// term's card, the open menu. A talk or a scene is not one of them.
/**
 * Closes every card Escape would close, at once. A scene or a stop that comes due while one is
 * open (a menu opened while the day ran) is drawn under it, and the held clock looked like a
 * stuck game (owner, Nov 16: "I think I'm stuck... I pressed escape"), so whatever holds the
 * clock closes the cards first. Options, the pause Escape opens, is not one of them.
 */
function closeCards() {
  if (!$("person").hidden) closePerson();
  show("tip", false);
  // Options is the pause the player asked for with Escape, not a card left
  // open while the day ran: it stays up, and the scene waits under it.
  if (openTab && openTab !== "options") closeSheet();
}
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!$("person").hidden) {
    closePerson();
    return;
  }
  if (!$("tip").hidden) {
    show("tip", false);
    return;
  }
  if (openTab) {
    // Focus goes back to the rail button that opened the menu.
    const opener = document.querySelector("#rings [data-tab].active");
    leaveSheet();
    if (!openTab) opener?.focus();
    return;
  }
  if ($("front").hidden) openSheet("options");
});

/** Draws the meeting the player is at again, once a talk there ends; unset with no meeting open. */
let backToMeeting;
async function renderScene({ keepBackdrop = false } = {}) {
  if (backToMeeting) return backToMeeting();
  const scene = await api(`/api/scene?id=${encodeURIComponent(me.id)}`);
  // The opening's staged story sets the backdrop itself; setting the room's
  // here first would load two pictures in a row (owner, Oct 28, point 2).
  if (!keepBackdrop) setBackdrop(scene.backdrop);
  // A person in the room is talked to by clicking them; their name in the talk
  // box opens their card (owner, Oct 27: the card has no Talk button).
  drawHere(scene, (p) => talkTo(p.personId));
  me.scene = scene;
}

async function renderCard() {
  const card = await api(`/api/card?id=${encodeURIComponent(me.id)}`);
  me.card = card;
  clockAt = card.at ?? clockAt;
  me.names = { ...me.names, [me.id]: card.name };
  $("card-name").textContent = card.name;
  $("card-place").textContent = me.placeName;
  setClock(clockAt ?? { date: today(), minuteOfDay: me.minuteOfDay ?? 0 });
}

// The Guide's search, kept so an underlined term opens straight to it.
// The government whose budget the Budgets tab shows, once the player picks one.
let budgetGovernment;
let budgetLine;
// The level and the other state the Government tab shows, once the player picks them.
let governmentLevel;
let governmentState = "";
// The branch the Government tab shows, Legislative or Executive.
let governmentBranch;
// What the Issues tab shows: the laws at a level, in force or not, on a subject.
const issueFilter = { level: ALL, force: ALL, subject: ALL };
const partyView = { level: ALL };
let guideQuery = "";
// The word the Guide has open, by its key.
let guideKey;
// Each civic term and its one-line definition.
let guideTerms = new Map();
api("/api/guide?q=").then((rows) => {
  guideTerms = new Map(rows.map((row) => [row.term.toLowerCase(), row]));
  // Every civic term in player text is underlined until learned, wherever it appears.
  watchTerms(document.getElementById("game"), {
    terms: guideTerms,
    learned,
    hooks: {
      onHover: (node, key) => showTip(node, key),
      onLeave: hideTipSoon,
      onClose: () => show("tip", false),
      // By its key, so a plural in a sentence opens the word's own entry.
      onOpen: (key) => {
        show("tip", false);
        guideQuery = "";
        guideKey = key;
        openSheet("guide");
      },
    },
  });
});
// Terms the player marked as learned lose their underline (kept in the Guide).
const LEARNED_KEY = "ocd-learned-terms";
const learned = new Set(
  (() => {
    try {
      return JSON.parse(localStorage.getItem(LEARNED_KEY) ?? "[]");
    } catch {
      return [];
    }
  })(),
);
let tipTerm;
/** The hover card at a node: a term and its line; a Guide term can be marked learned. */
function showTipAt(node, { term, short, key }) {
  tipTerm = { node, key };
  $("tip-term").textContent = term;
  $("tip-short").textContent = short;
  $("tip-learned").hidden = !key;
  show("tip", true);
  // The box is measured in the real window; the tip is placed in the scaled one.
  const rect = node.getBoundingClientRect();
  const k = uiScale();
  const box = {
    left: rect.left / k,
    top: rect.top / k,
    bottom: rect.bottom / k,
  };
  const tip = $("tip");
  tip.style.left = `${Math.min(box.left, viewWidth() - tip.offsetWidth - 16)}px`;
  tip.style.top =
    box.bottom + tip.offsetHeight + 12 < viewHeight()
      ? `${box.bottom + 6}px`
      : `${box.top - tip.offsetHeight - 6}px`;
}
function showTip(node, key) {
  const term = guideTerms.get(key);
  showTipAt(node, { term: term.term, short: term.short, key });
}
function hideTipSoon() {
  setTimeout(() => {
    if (!$("tip").matches(":hover") && !tipTerm?.node.matches(":hover"))
      show("tip", false);
  }, 250);
}
$("tip").addEventListener("mouseleave", hideTipSoon);
$("tip-learned").addEventListener("click", () => {
  if (!tipTerm) return;
  learnTerm(tipTerm.key);
  show("tip", false);
});
/** Marks a term learned: every underline of it, under any plural, goes at once. */
function learnTerm(key) {
  learned.add(key);
  try {
    localStorage.setItem(LEARNED_KEY, JSON.stringify([...learned]));
  } catch {
    // Without storage the underline returns next session.
  }
  for (const node of document.querySelectorAll(
    `[data-term-key="${key}"], .term`,
  ))
    if (
      node.dataset.termKey === key ||
      node.textContent.trim().toLowerCase() === key
    )
      node.classList.remove("term");
}
/** The Guide's reset: every term the player marked learned is underlined again. */
function resetLearned() {
  learned.clear();
  try {
    localStorage.removeItem(LEARNED_KEY);
  } catch {
    // Without storage there is nothing kept to clear.
  }
  for (const node of document.querySelectorAll("[data-term-key]"))
    node.classList.add("term");
}
/**
 * Who holds, over the player's town, the office a Guide word names: the office's own title, or a
 * chamber leader's post. Their own member where a body has several. Null when nobody does.
 */
function guideHolder(views, term) {
  const name = term.toLowerCase();
  const is = (text) => String(text ?? "").toLowerCase() === name;
  for (const view of views)
    for (const office of [...view.executive, ...view.legislative]) {
      const leader = office.leaders?.find((l) => is(words(l.post)));
      const member = leader
        ? (office.members.find((m) => m.cardId === leader.cardId) ?? leader)
        : is(office.title)
          ? (office.members.find((m) => m.own) ?? office.members[0])
          : null;
      if (member)
        return {
          name: member.name,
          face: member.face,
          line: member.serviceStart
            ? controls.guide.since
                .replace("{office}", term)
                .replace("{year}", member.serviceStart.slice(0, 4))
            : term,
          onOpen: () => {
            closeSheet();
            showPerson({ personId: member.cardId });
          },
        };
    }
  return null;
}
/**
 * A label shown on screen, underlined when the whole label is a Guide term
 * (never a search through prose): hover shows its definition, and clicking
 * it opens the Guide there.
 */
function termLabel(text) {
  const key = String(text).trim().toLowerCase();
  return termWord({
    text,
    isTerm: guideTerms.has(key),
    learned: learned.has(key),
    onHover: (b) => showTip(b, key),
    onLeave: hideTipSoon,
    onOpen: () => {
      show("tip", false);
      guideQuery = "";
      guideKey = guideTerms.get(key).key;
      openSheet("guide");
    },
  });
}

let controls = {};
/** A slug or camelCase key as words: "snap-maximum" and "snapMaximum" read "Snap maximum". */
const words = (key) => {
  const text = String(key ?? "")
    .split(":")
    .pop()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .toLowerCase();
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
};
// A key as a person would say it (a name inside a screen that has its own `words`).
const keyWords = words;
// The unit a fee's level is kept in (src/core2/fee-levels.ts): a percent of the fee as it is now.
const FEE_UNIT = "percent of today's fee";
// What a fee's government charge brings in, as the draft card's "today" line.
const feeToday = (charge) =>
  charge
    ? (charge.perHomeMonthMinor
        ? (controls.fees?.todayHome ?? "").replace(
            "{home}",
            moneyWords(Number(charge.perHomeMonthMinor)),
          )
        : (controls.fees?.today ?? "")
      ).replace("{amount}", roundedMoney(Number(charge.yearlyMinor)))
    : null;
// Money amounts are kept in cents; "minor/hour" reads as dollars an hour; a plain amount is rounded.
// A percent reads with its sign, any other unit in words.
const amount = (value, unit) => {
  // A fee is said against today's: "one and a half times today's fee", never a bare 150%.
  if (unit === FEE_UNIT)
    return (
      controls.fees?.levels?.[String(Math.round(Number(value)))] ??
      (controls.fees?.other ?? "").replace(
        "{percent}",
        String(Math.round(Number(value))),
      )
    );
  if (unit?.startsWith("minor"))
    // A rate per hour or day keeps its cents; a plain amount reads rounded, as Budgets does.
    return unit.includes("/")
      ? `${moneyWords(Number(value))}/${unit.split("/")[1]}`
      : roundedMoney(Number(value));
  // A rate as a person would say it: at most two decimals (a combined sales
  // tax of 8.773% reads 8.77%; Medicare's 1.45% stays itself).
  if (unit?.startsWith("percent"))
    return `${Number(Number(value).toFixed(2))}%${unit.length > 7 ? ` ${unit.slice(8).replace(/-/g, " ")}` : ""}`;
  if (unit?.startsWith("USD/")) return `$${value}/${unit.slice(4)}`;
  return `${value ?? ""}${unit ? ` ${unit.replace(/-/g, " ")}` : ""}`;
};
/** What follows a number typed for a law's amount: a percent sign, dollars, or its unit in words. */
const amountUnit = (unit) =>
  !unit
    ? ""
    : unit === FEE_UNIT
      ? (controls.fees?.unit ?? "")
      : unit.startsWith("percent")
        ? "%"
        : unit.startsWith("minor")
          ? `$${unit.includes("/") ? `/${unit.split("/")[1]}` : ""}`
          : unit.replace(/-/g, " ");
/** A policy question by its name on the bill catalog, else its key's last part in words. */
const policyLabel = (question) =>
  controls.policyNames?.[question] ?? words(question);
const controlsReady = api("/api/controls").then((value) => {
  controls = value;
  setChoiceWords(value.choiceMenu);
  // A dimmed title entry's reason is a control name from data, never typed here.
  for (const el of document.querySelectorAll("[data-label]"))
    el.textContent =
      el.dataset.label
        .split(".")
        .reduce((node, key) => node?.[key], controls) ?? "";
  $("hour").textContent = controls.time?.hour ?? "";
  $("week").textContent = controls.time?.week ?? "";
  $("day").textContent = controls.time?.day ?? "";
  $("continue").textContent = controls.time?.continue ?? "";
  return value;
});

function renderPacket(value) {
  packet = value ?? packet;
  const open = packet?.kind === "stop";
  const working = Boolean(busy) || opening > 0 || talkPressed;
  $("hour").disabled = $("day").disabled = $("week").disabled = working || open;
  // A stop in the way says so on hover; a press still running is over in a moment and says nothing.
  for (const id of ["hour", "day", "week"])
    giveReason($(id), open ? (controls.time?.stopped ?? "") : "");
  // A press while a press is still running does nothing (`act` takes one at a time), so
  // the button says so instead of looking pressable and ignoring the click.
  $("continue").disabled = working;
  // While somebody is talking, the talk box has its own way on: Continue, a reply or Leave.
  show("continue", open && $("talk").hidden);
  if (packet) {
    clockAt = packet.at;
    setClock(clockAt);
  }
}

/** Shows the talk box or puts it away; the card's Continue stands aside while it is up. */
function showTalk(on) {
  $("talk-silent").hidden = false;
  show("talk", on);
  renderPacket();
}

/**
 * A race the player announced for whose filing is open, or closes within the week, is a toast
 * until they file: the Calendar's own line for it, and File for it opens the counter. Derived from
 * the records on every refresh, so a game loaded onto an open window shows it too; a close is
 * remembered for that stage of that race, and the closing week brings it back. A job offer is the
 * same toast until it is answered, and opens Jobs.
 */
const closedFilingNotes = new Set();
// The race whose page the Elections tab opens on, once (Sim to a filing day sets it).
let electionsFocus = null;
// The filing morning a Sim to is running toward: its race's page opens when the clock reaches it.
let filingJump = null;
async function landOnFilingMorning() {
  if (!filingJump || today() < filingJump.date || packet?.kind === "stop")
    return false;
  const { contestId, date } = filingJump;
  // Past the morning (the player went on another way): nothing to land on.
  filingJump = null;
  if (today() > date) return false;
  electionsFocus = contestId;
  await openSheet("campaigns");
  return true;
}
// This is a receipt for one advance. A refresh, a menu or Continue
// cannot ask for it a second time. The usual notices stay on the server.
function showCampaignWeek(week) {
  const parts = [];
  if (week.joined) {
    parts.push("+" + volunteerCount(week.joined));
    if (week.names.length) parts.push(week.names.join(", "));
  }
  if (week.rivals.length) {
    parts.push(
      week.office
        ? week.rivals[0] +
            " · " +
            controls.lifeEvents["office.filed"] +
            " " +
            week.office
        : controls.person.rival + " · " + week.rivals[0],
    );
    if (week.rivals.length > 1)
      parts.push(
        controls.officeDuties.namesMore.replace(
          "{n}",
          String(week.rivals.length - 1),
        ),
      );
  }
  return showFilingNote({
    week: true,
    label: controls.titles.campaign,
    line: parts.join(" · "),
    open: () => backToCampaign(week.filingId),
  });
}
let debateRead = 0;
let debateOwner;
let debatePerson;
let debateFilings = [];
let debateCount;

function drawDebateCount() {
  if (!debateCount) return;
  const count =
    me && me === debateOwner && me.id === debatePerson
      ? debateFilings.length
      : 0;
  debateCount.hidden = !count;
  debateCount.textContent = String(count);
  const label = `${controls.debate.title} (${count})`;
  debateCount.title = label;
  debateCount.setAttribute("aria-label", label);
}

async function renderFilingNote(week) {
  const read = ++debateRead;
  const owner = me;
  const person = owner?.id;
  drawDebateCount();
  const [notices, offers, asks] = await Promise.all([
    api("/api/government/filing-notices").catch(() => null),
    api("/api/job/offers").catch(() => null),
    api("/api/asks").catch(() => null),
  ]);
  if (read !== debateRead || owner !== me || person !== me?.id) return;
  debateOwner = owner;
  debatePerson = person;
  debateFilings =
    owner && asks?.debatePerson === owner.id ? (asks.debateFilings ?? []) : [];
  drawDebateCount();
  // Keep the existing notice on a failed read unless this advance brought
  // its own receipt. A waiting debate still comes before that receipt.
  if (!week && (!notices || !offers || !asks)) return;
  const invite = week?.invitation;
  const waiting = [
    ...(invite
      ? [
          {
            key: invite.id,
            label: controls.debate.title,
            line: [invite.office, invite.date].filter(Boolean).join(" · "),
            open: () => backToCampaign(invite.filingId),
          },
        ]
      : []),
    ...(offers ?? []).map((offer) => ({
      key: offer.offerId,
      label: controls.jobs.offer,
      line: [offer.title, offer.employer].filter(Boolean).join(", "),
      open: () => openSheet("jobs"),
    })),
    ...(asks?.meetings ?? []).map((ask) => ({
      key: ask.id,
      label: controls.partyInvite.title,
      line: ask.party,
      open: () => {
        partyView.party = ask.party;
        return openSheet("parties");
      },
    })),
    ...(asks?.volunteer ?? []).map((ask) => ({
      key: ask.id,
      label: controls.volunteerAsks.title,
      line: ask.candidate,
      open: () => {
        electionsFocus = ask.id;
        return openSheet("campaigns");
      },
    })),
    ...(notices ?? []).map((n) => ({
      key: `${n.contestId}:${n.stage}`,
      label: controls.localRaces.fileForIt,
      line: n.line,
      open: () => openFiling(n.filedWith, n.contestId),
    })),
  ];
  const note = waiting.find((row) => !closedFilingNotes.has(row.key));
  if (!note) {
    if (week) return showCampaignWeek(week);
    hideToast($("filing-note"));
    return;
  }
  // A decision comes first. The receipt waits for it without writing to the save.
  showFilingNote(note, week ? () => showCampaignWeek(week) : undefined);
}
function showFilingNote(note, dismissed) {
  $("filing-note").classList.toggle("campaign-week", !!note.week);
  const close = () => {
    if (note.key) closedFilingNotes.add(note.key);
    hideToast($("filing-note"));
  };
  $("filing-note-label").textContent = note.label;
  $("filing-note-line").textContent = note.line;
  $("filing-note-open").onclick = async () => {
    close();
    await note.open();
    dismissed?.();
  };
  $("filing-note-close").onclick = () => {
    close();
    dismissed?.();
  };
  showToast($("filing-note"));
}
/**
 * What the player's office came to since they last looked, a line each: a toast that opens Your
 * office. What stood on the record when this life was opened is not news.
 */
const toldOffice = { person: null, since: null, seen: new Set() };
async function renderOfficeNote() {
  const first = toldOffice.person !== me.id;
  const since = first ? today() : toldOffice.since;
  const rows = await api(`/api/office/told?${new URLSearchParams({ since })}`);
  if (first) Object.assign(toldOffice, { person: me.id, seen: new Set() });
  const fresh = rows.filter((row) => !toldOffice.seen.has(row.key));
  for (const row of rows) toldOffice.seen.add(row.key);
  toldOffice.since = today();
  if (first || !fresh.length) return;
  $("office-note-label").textContent = controls.officeTold.label;
  const { lines, more } = noteLines(fresh);
  if (more)
    lines.push(controls.officeDuties.namesMore.replace("{n}", String(more)));
  $("office-note-lines").replaceChildren(...lines.map((line) => prose(line)));
  $("office-note-open").onclick = () => {
    hideToast($("office-note"));
    void openSheet("office");
  };
  $("office-note-close").onclick = () => hideToast($("office-note"));
  showToast($("office-note"));
}
async function refresh(scene = {}, week) {
  await Promise.all([
    renderScene(scene),
    renderCard(),
    renderFilingNote(week),
    renderOfficeNote(),
    markNews(false),
  ]);
  // When your character dies, carry on as someone connected to them.
  if (me.card && me.card.alive === false) {
    await openSheet("handoff");
    return;
  }
  // Election night: the returns for the player's race, once.
  const night = await api(
    `/api/election-night?id=${encodeURIComponent(me.id)}`,
  );
  if (night) {
    closeCards();
    await electionNight(night);
    // That night, once the returns close: the scene of your own result (the
    // concession call or the victory), when the director staged one.
    if (night.resultMomentId) await showStory(night.resultMomentId);
    return;
  }
  // No card notice that "a law took effect" (owner, Oct 27: "Why am I getting a
  // notification that a law took effect?"): a law that reaches the player is
  // told by its own scene and story, which say how.
  if (await landOnFilingMorning()) return;
  if (openTab) await openSheet(openTab);
}

/**
 * One press that moves the day, and everything it leads to. The clock's buttons come back only when
 * the scene or panel it led to is on the screen, so no press goes past what it has not shown.
 */
const act = (path, signal) =>
  onePress((press) => playOn(path, press, signal), signal);
async function onePress(run, signal) {
  if (busy || signal?.aborted) return;
  const press = (busy = Symbol("press"));
  const release = () => {
    if (busy === press) busy = undefined;
  };
  signal?.addEventListener("abort", release, { once: true });
  show("press-failed", false);
  renderPacket();
  try {
    await run(press);
  } catch (error) {
    if (signal?.aborted) return;
    // The server holds an open stop this page does not show (a skip raced a stop another call
    // opened): take it back from the server so Continue shows. Anything else is told.
    if (!(await resyncOpenStop().catch(() => false))) tellFailed(error);
  } finally {
    signal?.removeEventListener("abort", release);
    release();
    if (!signal?.aborted) renderPacket();
  }
}
/**
 * A press that failed, told beside the buttons, which work again. The reason can hold record ids
 * and is written for whoever fixes it, so only dev mode and the console show it.
 */
function tellFailed(error) {
  console.error(error);
  closeCards();
  $("press-failed-line").textContent = controls.time.failed;
  $("press-failed-why").textContent = error.message;
  show("press-failed", true);
}
const resumePath = (pauseId) =>
  `/api/resume?${new URLSearchParams({ kind: "stop", pauseId })}`;
async function playOn(path, press, signal) {
  const request = signal
    ? (route, method) => calendarRequest(route, method, signal)
    : api;
  // Election morning still open (the page reloaded on it): the day first.
  const polls = await request("/api/polling-place");
  if (polls) await electionMorning(polls);
  else {
    const day = await request("/api/election-day");
    if (day?.away) await electionMorning(null);
  }
  const result = await request(path, "POST");
  me.names = { ...me.names, ...result.names };
  renderPacket(result.packet);
  // The clock is held (a scene, a meeting, the polls): no menu stays open over it.
  if (
    result.packet?.kind === "stop" ||
    result.pollingPlace ||
    result.candidateMorning
  )
    closeCards();
  if (result.pollingPlace || result.candidateMorning) {
    // Election morning: canvass if you're running, then vote or stay home
    // (or, with no ballot here, go on with the day).
    await electionMorning(result.pollingPlace);
    signal?.throwIfAborted();
    // A Continue already spent the stop that brought the day here, so sending it again
    // is refused as stale (every election morning reached by Continue, the second
    // request of the recorded replays): take back what the server holds instead.
    // An hour is spent once: it isn't asked for again after the vote.
    if (path.startsWith("/api/resume") || path.startsWith("/api/wait")) {
      if (!(await resyncOpenStop())) await refresh();
      return;
    }
    // Casting or leaving settles the election morning. A calendar jump
    // to that morning is already complete. Only continue toward a later date.
    if (new URLSearchParams(path.split("?")[1]).get("mode") === "calendar") {
      const held = (await request("/api/title")).life?.packet;
      const target = result.through;
      if (
        held &&
        (held.kind === "stop" ||
          held.at.date > target.date ||
          (held.at.date === target.date &&
            held.at.minuteOfDay >= target.minuteOfDay))
      ) {
        renderPacket(held);
        await refresh();
        return present(held, press, signal);
      }
    }
    return playOn(path, press, signal);
  }
  await refresh({}, result.campaignWeek);
  await present(result.packet, press, signal);
}
/**
 * What a stop holds, one thing at a time: its scenes first, since somebody who comes over before a
 * meeting has to be heard before it, then its office panel, and then the day goes on.
 */
async function present(stop, press, signal) {
  signal?.throwIfAborted();
  let broken = false;
  for (let moment; (moment = unseenScene(stop)); broken = true) {
    if (await opened(moment)) return;
    signal?.throwIfAborted();
    scenesShown.add(moment);
  }
  const office = officeStop(stop);
  if (office) await holdPanel(PANELS[office.reasonKey], press);
  else if (!broken) return;
  signal?.throwIfAborted();
  if (packet?.kind !== "stop") return refresh();
  await playOn(resumePath(packet.pauseId), press, signal);
}
/** The next scene a stop holds that has not been on the screen yet: one stop can hold several. */
const unseenScene = (stop) =>
  scenesOf(stop).find((row) => !scenesShown.has(row.recordId))?.recordId;
/**
 * Whether a scene opened. One that fails is told and tried again by the next Continue; if it fails a
 * second time the player goes on without it, so a broken scene never holds the day for good.
 */
async function opened(moment) {
  try {
    await showStory(moment);
    return true;
  } catch (error) {
    if (!failedOnce.has(moment)) {
      failedOnce.add(moment);
      throw error;
    }
    // Nobody saw it, so the game keeps that it never opened, and why.
    await post(
      `/api/story/unopened?${new URLSearchParams({ momentId: moment, reason: error.message })}`,
    );
    return false;
  }
}
/** Continue: whatever else the stop holds, or the day after it. */
const goOn = () =>
  officeStop(packet) || unseenScene(packet)
    ? onePress((press) => present(packet, press))
    : act(resumePath(packet.pauseId));
/** The panel each office stop opens; a stop with none goes on. */
const PANELS = {
  "office-day.meeting": inMeeting,
  "office-day.desk": atDesk,
  "office-day.duty": atOrders,
  "office-day.executive-order": atOrders,
  "office-day.state-of-the-state": atOrders,
  "office-day.own-hearing": atOrders,
  "office-day.committee": atOrders,
  "office-day.caucus": atOrders,
  "office-day.district-office": atOrders,
  "office-day.clemency": atOrders,
  "office-day.legislative-leaders": atOrders,
  "office-day.appointment": atOrders,
  "office-day.budget-proposal": atOrders,
  "office-day-federal.budget-request": atOrders,
  "office-day-federal.joint-address": atOrders,
  "office-day-federal.nomination": atNominations,
  "office-day-federal.floor-vote": atFloor,
  "office-day-state.floor-vote": atFloor,
};
/**
 * An office panel, until the player is done with it or presses Continue. Its own buttons are free
 * meanwhile. Either way the stop is resumed once, by the press that opened the panel.
 */
async function holdPanel(panel, press) {
  if (!panel) return;
  const passed = new Promise((resolve) => (passPanel = resolve));
  busy = undefined;
  renderPacket();
  try {
    // One that fails is told; the server holds the stop, so Continue opens the panel again.
    await Promise.race([panel(), passed]);
  } finally {
    busy = press;
    passPanel = undefined;
    backToMeeting = undefined;
    show("meeting", false);
    show("desk", false);
    renderPacket();
  }
}
/**
 * Show the stop the server holds for the saved life, if one is open; true when that put something
 * new on the screen, false when there is none or the page was already showing it.
 */
async function resyncOpenStop() {
  const held = (await api("/api/title").catch(() => undefined))?.life?.packet;
  if (held?.kind !== "stop") return false;
  const shown = packet?.kind === "stop" && packet.pauseId === held.pauseId;
  renderPacket(held);
  await refresh();
  const moment = unseenScene(held);
  if (moment) await showStory(moment);
  return Boolean(moment) || !shown;
}

// ---- The officeholder's day (OFFICE-LOCAL): the meeting and the desk ----
/** A stop the office-day engine holds: a meeting at its hour, or the desk in the morning. */
function officeStop(value) {
  return value?.kind === "stop"
    ? value.stop.modules.find((row) => row.moduleId === "core2-office-day-v1")
    : undefined;
}
const voteWords = () => controls.meeting ?? {};
/** One agenda item or desk bill as the meeting panel draws it (ui/meeting-item.mjs). */
function billBlock(item, members, rows, onPaper) {
  const paperButton = () => {
    const open = makeButton({
      className: "action",
      textContent: controls.bill?.open ?? "",
    });
    open.addEventListener("click", () => onPaper(item.billId));
    return open;
  };
  return meetingItem({
    item,
    members,
    words: voteWords(),
    floor: controls.floor ?? {},
    rows: [
      [...(onPaper ? [paperButton()] : []), ...(rows[0] ?? [])],
      ...rows.slice(1),
    ],
  });
}
function inMeeting() {
  return new Promise((resolve, reject) => {
    const words = voteWords();
    // A press acts once: every button on the panel is off from the press until
    // the panel redraws from the server's answer, so a second quick press sends
    // nothing. A refusal (the item was already taken up) redraws the meeting as
    // it stands with the server's own line at its top, never a page error.
    const act = async (path) => {
      for (const b of $("meeting").querySelectorAll("button"))
        b.disabled = true;
      try {
        draw(await post(path));
      } catch (refused) {
        draw(await api("/api/meeting"));
        $("meeting-items").prepend(prose(refused.message, "meeting-note"));
      }
    };
    const draw = (scene) => {
      if (!scene) return finish();
      $("meeting-adjourn").disabled = false;
      $("meeting-adjourn").textContent =
        (scene.seated ? words.adjourn : words.leave) ?? "";
      setBackdrop(scene.backdrop);
      // A member with a vote to talk over is tapped before the item is taken
      // up; the agenda is put away for the talk and comes back after it.
      drawHere(scene, async (p) => {
        show("meeting", false);
        await talkTo(p.personId);
      });
      $("card-place").textContent = scene.title;
      $("meeting-title").textContent = scene.title;
      $("meeting-items").replaceChildren(
        ...scene.items.map((item) => {
          const speak = ["for", "against"].map((position) => {
            const b = makeButton({
              className: "action small",
              textContent:
                words[position === "for" ? "speakFor" : "speakAgainst"] ??
                position,
            });
            b.addEventListener("click", () =>
              act(
                `/api/meeting/speak?${new URLSearchParams({ meetingId: scene.id, billId: item.billId, position })}`,
              ),
            );
            return b;
          });
          const vote = ["yes", "no", "abstain", "own"].map((how) => {
            const b = makeButton({
              className: "action",
              textContent: words[how] ?? how,
            });
            b.addEventListener("click", () =>
              act(
                `/api/meeting/item?${new URLSearchParams({ meetingId: scene.id, billId: item.billId, vote: how })}`,
              ),
            );
            return b;
          });
          // Only conversations available on this item at this stage.
          const after = (scene.members ?? [])
            .filter((member) => item.talkAfter?.includes(member.key))
            .map((member) => {
              const b = makeButton({
                className: "action small",
                textContent: member.name,
              });
              b.addEventListener("click", async () => {
                b.disabled = true;
                show("meeting", false);
                await talkTo(member.key, {
                  meetingId: scene.id,
                  billId: item.billId,
                  page: "A003",
                });
              });
              return b;
            });
          // Anyone in the room speaks, at any board; only the seated vote.
          const block = billBlock(
            item,
            scene.members ?? [],
            // A bill a committee already failed stays listed, with nothing to press.
            item.takenUp || item.status !== "drafted"
              ? after.length
                ? [after]
                : []
              : [
                  ...(after.length ? [after] : []),
                  speak,
                  ...(scene.seated ? [vote] : []),
                ],
            (billId) =>
              openBillPaper(
                billId,
                (...nodes) => $("meeting-items").replaceChildren(...nodes),
                () => api("/api/meeting").then(draw),
                controls.bill?.backMeeting,
              ),
          );
          const aside = scene.agendaReply ?? scene.firstAgenda;
          if (aside?.billId === item.billId) {
            const member = scene.members.find((m) => m.key === aside.personId);
            if (member) {
              block.append(prose(member.name, "meeting-note"));
              block.append(prose(aside.opening ?? aside.text, "meeting-note"));
              const replies = document.createElement("div");
              replies.className = "meeting-acts";
              for (const { choice, text } of aside.choices ?? []) {
                const b = makeButton({
                  className: "action small",
                  textContent: text || $("talk-silent").textContent.trim(),
                });
                b.addEventListener("click", () =>
                  act(
                    `/api/meeting/first?${new URLSearchParams({
                      meetingId: scene.id,
                      billId: item.billId,
                      personId: member.key,
                      choice,
                    })}`,
                  ),
                );
                replies.append(b);
              }
              if (replies.childElementCount) block.append(replies);
            }
          }
          return block;
        }),
      );
      if (!scene.items.length)
        $("meeting-items").append(prose(words.emptyAgenda, "meeting-note"));
      // Said before the press, to someone with a vote: what Adjourn does with the items still open.
      $("meeting-adjourn-note")?.remove();
      if (scene.seated && scene.items.some((item) => !item.takenUp))
        $("meeting-adjourn").before(
          Object.assign(prose(words.adjournNote ?? "", "meeting-note"), {
            id: "meeting-adjourn-note",
          }),
        );
      $("meeting-adjourn").onclick = async () => {
        $("meeting-adjourn").disabled = true;
        await post(
          `/api/meeting/adjourn?${new URLSearchParams({ meetingId: scene.id })}`,
        );
        finish();
      };
    };
    const finish = () => {
      backToMeeting = undefined;
      show("meeting", false);
      resolve();
    };
    $("meeting-adjourn").textContent = words.adjourn ?? "";
    show("meeting", true);
    backToMeeting = async () => {
      const scene = await api("/api/meeting");
      show("meeting", true);
      draw(scene);
    };
    backToMeeting().catch(reject);
  });
}
function atDesk() {
  return new Promise((resolve, reject) => {
    const words = controls.desk ?? {};
    // A veto is given with a reason the record supports, or none: Veto opens
    // the reasons for that bill, and the sponsor hears the one given.
    let choosing = null;
    const decide = (billId, how, reason) =>
      post(
        `/api/desk?${new URLSearchParams({ billId, how, ...(reason ? { reason } : {}) })}`,
      );
    const draw = (bills) => {
      if (!bills.length) return finish();
      $("desk-items").replaceChildren(
        ...bills.map((item) =>
          billBlock(
            item,
            [],
            [
              choosing === item.billId
                ? [
                    prose(words.vetoWhy ?? "", "meeting-note"),
                    ...(item.vetoReasons ?? []).map((reason) => {
                      const b = makeButton({
                        className: "action",
                        textContent: words.reasons?.[reason] ?? "",
                      });
                      b.addEventListener("click", async () => {
                        choosing = null;
                        draw(await decide(item.billId, "veto", reason));
                      });
                      return b;
                    }),
                    (() => {
                      const b = makeButton({
                        className: "action",
                        textContent: words.back ?? "",
                      });
                      b.addEventListener("click", () => {
                        choosing = null;
                        draw(bills);
                      });
                      return b;
                    })(),
                  ]
                : ["sign", "veto", "own"].map((how) => {
                    const b = makeButton({
                      className: "action",
                      textContent: words[how] ?? how,
                    });
                    b.addEventListener("click", async () => {
                      if (how === "veto") {
                        choosing = item.billId;
                        return draw(bills);
                      }
                      draw(await decide(item.billId, how));
                    });
                    return b;
                  }),
            ],
            (billId) =>
              openBillPaper(
                billId,
                (...nodes) => $("desk-items").replaceChildren(...nodes),
                () => api("/api/desk").then(draw),
                controls.bill?.backDesk,
              ),
          ),
        ),
      );
    };
    const finish = () => {
      show("desk", false);
      resolve();
    };
    show("desk", true);
    api("/api/desk").then(draw).catch(reject);
  });
}

// The floor vote that holds a member of Congress's clock: each bill on tomorrow's floor with
// the paper to read and Yes, No, Abstain or Decide for me (the engine never votes for the player).
function atFloor() {
  return new Promise((resolve, reject) => {
    const words = controls.meeting ?? {};
    const draw = (bills) => {
      if (!bills.length) return finish();
      $("desk-items").replaceChildren(
        ...bills.map((item) =>
          billBlock(
            item,
            [],
            [
              ["yes", "no", "abstain", "own"].map((how) => {
                const b = makeButton({
                  className: "action",
                  textContent: words[how] ?? how,
                });
                b.addEventListener("click", async () =>
                  draw(
                    await post(
                      `/api/floor?${new URLSearchParams({ billId: item.billId, how })}`,
                    ),
                  ),
                );
                return b;
              }),
            ],
            (billId) =>
              openBillPaper(
                billId,
                (...nodes) => $("desk-items").replaceChildren(...nodes),
                () => api("/api/floor").then(draw),
                controls.bill?.backDesk,
              ),
          ),
        ),
      );
    };
    const finish = () => {
      show("desk", false);
      resolve();
    };
    show("desk", true);
    api("/api/floor").then(draw).catch(reject);
  });
}

// The orders the governor's staff brings for signature hold the clock: each is issued (or revoked) or set aside by the player.
/** The president's open cabinet posts: who each could go to, best first, then the Senate's vote. */
function atNominations() {
  return new Promise((resolve, reject) => {
    const words = controls.nominations ?? {};
    const draw = (posts) => {
      if (!posts.length) return finish();
      $("desk-items").replaceChildren(
        ...posts.map((entry) => {
          let nominee = "";
          return plate(
            entry.title,
            // With no one to nominate the post can only be left open.
            ...(entry.candidates.length
              ? [
                  select({
                    options: [
                      { value: "", label: controls.orders.ownPick },
                      ...entry.candidates.map((c) => ({
                        value: c.id,
                        label: (c.work && c.place
                          ? words.row
                          : c.place
                            ? words.rowPlace
                            : "{name}"
                        )
                          .replace("{name}", c.name)
                          .replace("{work}", c.work ?? "")
                          .replace("{place}", c.place ?? ""),
                      })),
                    ],
                    onChange: (value) => {
                      nominee = value;
                    },
                  }),
                ]
              : [introText(words.nobody ?? "")]),
            buttonRow(
              ...["nominate", "leave"]
                .filter((how) => how === "leave" || entry.candidates.length)
                .map((how) => {
                  const b = makeButton({
                    className: "action",
                    textContent: words[how] ?? "",
                  });
                  b.addEventListener("click", async () =>
                    draw(
                      await post(
                        `/api/nominations?${new URLSearchParams({
                          post: entry.post,
                          ...(how === "leave" ? { how } : {}),
                          ...(how === "nominate" && nominee
                            ? { nomineeId: nominee }
                            : {}),
                        })}`,
                      ),
                    ),
                  );
                  return b;
                }),
            ),
          );
        }),
      );
    };
    const finish = () => {
      show("desk", false);
      resolve();
    };
    show("desk", true);
    api("/api/nominations").then(draw).catch(reject);
  });
}
/** The Budgets screen on one government's books, until the player closes it. */
async function budgetsUntilClosed(governmentId) {
  budgetGovernment = governmentId;
  budgetLine = undefined;
  await openSheet("budgets");
  await new Promise((resolve) => {
    const watch = new MutationObserver(() => {
      if (!$("sheet").hidden) return;
      watch.disconnect();
      resolve();
    });
    watch.observe($("sheet"), {
      attributes: true,
      attributeFilter: ["hidden"],
    });
  });
}
/**
 * The duties waiting on the player, each with the buttons the server names for it. A budget opens
 * on the Budgets screen first, where its lines are set; closing that brings the answer.
 */
function atOrders() {
  return new Promise((resolve, reject) => {
    const words = controls.orders;
    const opened = new Set();
    const toBooks = async (governmentId) => {
      show("desk", false);
      await budgetsUntilClosed(governmentId);
      draw(await api("/api/orders"));
    };
    const draw = (orders) => {
      if (!orders.length) return finish();
      const books = orders.find(
        (item) => item.governmentId && !opened.has(item.entryId),
      );
      if (books) {
        opened.add(books.entryId);
        return void toBooks(books.governmentId).catch(reject);
      }
      show("desk", true);
      $("desk-items").replaceChildren(
        ...orders.map((item) => {
          // An open cabinet post: the people it could go to, best first; left alone, the first stands.
          let nominee = "";
          const answer = async (how) => {
            try {
              const next = await post(
                `/api/orders?${new URLSearchParams({
                  entryId: item.entryId,
                  how,
                  ...(nominee ? { nomineeId: nominee } : {}),
                })}`,
              );
              if (Array.isArray(next)) {
                // Whoever the next duty is with is who is there now.
                if (next.length) await renderScene();
                return draw(next);
              }
              // Naming someone to a post asks them: the sit-down plays, then the desk
              // goes on with what is still waiting (brief J).
              if (next.packet) renderPacket(next.packet);
              show("desk", false);
              if (next.story) await showStory(next.story);
              draw(await api("/api/orders"));
            } catch (error) {
              // It did not happen: the desk stays as it is and says so at its top. The reason is for
              // whoever fixes it, as in `tellFailed`.
              console.error(error);
              show("desk", true);
              for (const old of $("desk-items").querySelectorAll(
                ".meeting-note",
              ))
                old.remove();
              $("desk-items").prepend(
                prose(controls.time.failed, "meeting-note"),
                prose(error.message, "meeting-note dev-only"),
              );
            }
          };
          const press = (label, onClick) => {
            const b = makeButton({ className: "action", textContent: label });
            b.addEventListener("click", onClick);
            return b;
          };
          return plate(
            item.name ?? item.title,
            ...(item.candidates
              ? [
                  select({
                    options: [
                      { value: "", label: words.ownPick },
                      ...item.candidates.map((c) => ({
                        value: c.id,
                        label: c.name,
                      })),
                    ],
                    onChange: (value) => {
                      nominee = value;
                    },
                  }),
                ]
              : []),
            buttonRow(
              ...item.answers.map(({ how, label }) =>
                press(label, () => answer(how)),
              ),
              ...(item.governmentId
                ? [press(words.openBudget, () => toBooks(item.governmentId))]
                : []),
            ),
          );
        }),
      );
    };
    const finish = () => {
      show("desk", false);
      resolve();
    };
    api("/api/orders").then(draw).catch(reject);
  });
}

// ---- Election morning (owner, Oct 26, 2026: going to vote is a choice) ----
// Where the day is spent, a canvass for a
// candidate before the polls close, then Go vote (the ballot at the polls)
// or Stay home (no ballot cast). Buttons are control names.
function electionMorning(scene) {
  return new Promise((resolve) => {
    const labels = controls.electionDay ?? {};
    const buttons = (...rows) =>
      $("election-day-acts").replaceChildren(
        ...rows.map(([text, fn]) => {
          const node = makeButton({ className: "action", textContent: text });
          node.addEventListener("click", fn);
          return node;
        }),
      );
    const finish = () => {
      show("election-day", false);
      resolve();
    };
    const ask = (day) => {
      if (day.away)
        return buttons([
          labels.go,
          async () => {
            await post("/api/election-day/done");
            finish();
          },
        ]);
      buttons(
        [
          labels.vote,
          async () => {
            show("election-day", false);
            await atThePolls(scene);
            finish();
          },
        ],
        [
          labels.stayHome,
          async () => {
            await post("/api/polling-place/leave");
            finish();
          },
        ],
      );
    };
    api("/api/election-day").then((day) => {
      if (!day)
        return (scene ? atThePolls(scene) : Promise.resolve()).then(resolve);
      setClock(day.at);
      if (scene) {
        setBackdrop(scene.backdrop);
        drawHere(scene);
      }
      // The mock's line under the picture: the day, where it is spent, the hour.
      $("election-day-caption").textContent = [
        controls.localRaces?.electionDay,
        day.where,
        timeWords(day.at.minuteOfDay),
      ]
        .filter(Boolean)
        .join(" · ");
      $("election-day-lines").replaceChildren();
      if (day.canvass)
        buttons(
          [
            labels.canvass,
            async () => {
              const done = await post("/api/election-day/canvass");
              if (done.scene) {
                setBackdrop(done.scene.backdrop);
                drawHere(done.scene);
              }
              $("election-day-lines").replaceChildren(dotRows(done.rows));
              ask(day);
            },
          ],
          [labels.skipCanvass, () => ask(day)],
        );
      else ask(day);
      show("election-day", true);
    });
  });
}

// ---- Election night (owner, Oct 26, 2026: its own pop-up) ----
// The returns for the player's race as each place reports, smallest first,
// with the running count; Next returns steps through them; the call ends it,
// with the governor races elsewhere that night. Numbers and names are the
// count's record data.
function electionNight(night) {
  return new Promise((resolve) => {
    const labels = controls.returns ?? {};
    if (night.scene) {
      setBackdrop(night.scene.backdrop);
      drawHere(night.scene);
    }
    // The governor races elsewhere that night have their own page after the
    // call, rows in columns across the board, so all of them fit the panel at 1024x768
    // with nothing to scroll (owner, Oct 27 audit: rows past the panel's foot
    // could not be reached).
    const steps = night.nation.races.length
      ? [...night.steps, { nation: night.nation }]
      : night.steps;
    let at = 0;
    const phone = night.phone;
    const request = (action, pick) =>
      post(
        "/api/election-night/call?" +
          new URLSearchParams({
            id: me.id,
            contestId: night.contestId,
            to: phone.contact.id,
            action,
            ...(pick === undefined ? {} : { pick: String(pick) }),
          }),
      );
    const speak = ({ contact, view }) => {
      show("returns", false);
      showTalk(true);
      setWho(contact.id, contact.name, true);
      setScales({ available: false });
      const heard = (lines) =>
        lines.map((line) => ({
          text: line.text,
          speakerId: line.who ? contact.id : undefined,
        }));
      const greeting = heard(view.opens.lines);
      let answered = false;
      const closeCall = () => {
        showTalk(false);
        setWho(null, null);
        resolve();
      };
      const hangUp = async () => {
        if (answered) return;
        await request("leave");
        answered = true;
        exchange = undefined;
        closeCall();
      };
      const answerWith = async (key) => {
        if (answered) return;
        const { answer } = await request("reply", key);
        answered = true;
        exchange = undefined;
        const picked = view.picks.find((p) => p.at === key);
        const lines = [];
        if (picked)
          lines.push(
            talkLine({
              kind: picked.act ? "speech narration" : "history mine",
              text: picked.text,
              ...(picked.act ? {} : { who: $("card-name").textContent }),
            }),
          );
        for (const line of answer.lines)
          lines.push(
            talkLine({
              kind: line.who ? "speech" : "speech narration",
              text: line.text,
            }),
          );
        fillTalk({ lines, replies: [] });
        onContinue = closeCall;
      };
      exchange = {
        // What the page has them say to a silence; with none, the call is over.
        silent: () => {
          if (view.silence) return answerWith("silent");
          exchange = undefined;
          fillTalk({ replies: [] });
          onContinue = hangUp;
        },
        leave: hangUp,
      };
      fillTalk({
        lines: spokenLines(greeting),
        replies: replies(view.picks, (p) => talkPress(() => answerWith(p.at))),
      });
    };
    if (phone?.view) return speak(phone);
    let busy = false;
    const draw = () => {
      // The page of the races elsewhere lays its rows across the board (play.css, #returns.nation).
      $("returns").classList.toggle("nation", Boolean(steps[at].nation));
      $("returns").replaceChildren(
        electionNightScreen({
          title: night.title,
          step: steps[at],
          labels,
          last: at === steps.length - 1,
          onNext: async () => {
            if (at < steps.length - 1) {
              at += 1;
              draw();
              return;
            }
            if (busy) return;
            busy = true;
            if (phone) await request("close");
            else
              await post(
                `/api/election-night/watched?${new URLSearchParams({ id: me.id, contestId: night.contestId })}`,
              );
            show("returns", false);
            resolve();
          },
        }),
      );
      if (phone && at === steps.length - 1) {
        const next = $("returns-next");
        const dial = makeButton({
          className: "action",
          textContent: "☎ " + phone.contact.name,
        });
        dial.id = "returns-dial";
        dial.onclick = async () => {
          if (busy) return;
          busy = true;
          try {
            speak(await request("dial"));
          } finally {
            busy = false;
          }
        };
        const row = buttonRow();
        next.replaceWith(row);
        row.append(dial, next);
      }
    };
    draw();
    show("returns", true);
  });
}

// ---- Election day (owner, Oct 14, 2026: election day is a scene) ----
// The polling place's picture with the voter and the household members who
// may vote, and the ballot over it (ui/ballot-paper.mjs). Each mark is kept on
// the visit's record; the voting engine counts only a ballot that was cast.
function atThePolls(scene) {
  return new Promise((resolve) => {
    // The page of the ballot and the person pointed at stay put when a mark redraws it.
    const view = { page: 0, person: null };
    const finish = () => {
      show("ballot", false);
      // The paper goes with the visit: a ballot left in the page keeps live race buttons that
      // would post a mark to polls that are no longer open.
      $("ballot").replaceChildren();
      resolve();
    };
    const known = new Map();
    let drawn;
    // A press that failed leaves the ballot up as it was marked and says so on it, and the button
    // works again. The ballot closes only when the visit is over (voted, or the polls closed),
    // which the server says: never on an error, or the player would think they had voted.
    const press = async (path, then) => {
      view.failed = null;
      try {
        then(await post(path));
      } catch (error) {
        console.error(error);
        const visit = await api("/api/polling-place").catch(() => drawn);
        if (!visit) return finish();
        view.failed = error.message;
        draw(visit);
      }
    };
    const draw = (value) => {
      drawn = value;
      setBackdrop(value.backdrop);
      drawHere(value);
      const focused = document.activeElement?.dataset?.person;
      $("ballot").replaceChildren(
        ballotPaper({
          heading: value.heading,
          contests: value.contests,
          view,
          labels: {
            ...controls.polling,
            for: voteWords().for,
            against: voteWords().against,
            betweenUs: controls.person.betweenUs,
            sharedWords: controls.person.sharedWords,
            noFilers: controls.localRaces.noFilers,
            failed: controls.time.failed,
          },
          topic: policyLabel,
          onMark: (contestId, candidateId) =>
            press(
              `/api/polling-place/mark?${new URLSearchParams({ contestId, candidateId })}`,
              (result) =>
                result.pollingPlace ? draw(result.pollingPlace) : finish(),
            ),
          know: (personId) => {
            if (!known.has(personId))
              known.set(
                personId,
                api(
                  `/api/known?${new URLSearchParams({ id: me.id, other: personId })}`,
                ),
              );
            return known.get(personId);
          },
          onCast: () => press("/api/polling-place/cast", finish),
          onLeave: () => press("/api/polling-place/leave", finish),
        }),
      );
      if (focused)
        $("ballot").querySelector(`[data-person="${focused}"]`)?.focus();
    };
    show("ballot", true);
    draw(scene);
  });
}
// Day and Week run the world forward (owner, Oct 15, 2026); a calendar day
// runs it to that day. A scene the director fires stops any of them there.
for (const mode of ["day", "week"])
  $(mode).addEventListener("click", () => {
    // Living on puts the evening's paper away.
    hideDaysNotes();
    return act(`/api/advance?mode=${mode}`);
  });
// Hour lets an hour go by where the player stands (the clock's own wait, /api/wait):
// the people at a place are those there at that hour, so waiting is how a player
// lets the shift change. A scene the director fires stops it there, as with Day.
$("hour").addEventListener("click", () => {
  hideDaysNotes();
  return act("/api/wait?hours=1");
});
// Stories News held when it was last open: a dot on the rail's News icon until it is read.
// The first count a life is opened with is already read: a reload starts with
// nothing unread, and only what arrives after it lights the dot (P12).
let seenNews;
async function newsCount() {
  const rows = await api(`/api/news?id=${encodeURIComponent(me.id)}`);
  // Only what News has to show: a record with no headline lights no dot.
  return rows.filter(storyHeadline).length;
}
async function markNews(read) {
  const count = await newsCount();
  if (read || seenNews === undefined) seenNews = count;
  document
    .querySelector('#rings [data-tab="news"]')
    ?.classList.toggle("unread", count > seenNews);
}
$("continue").addEventListener("click", () =>
  passPanel ? passPanel() : goOn(),
);

// ---- Conversation (lower third: portraits top left, scales upper right) ----
// The scales toggled on: the whole set of choices turns false, each a different move.
let lying = false;
/** Who you are talking to: their name on the box, and their bust lit on the strip above it. */
async function setWho(personId, name, apart = false) {
  // The same speaker on the next part keeps their bust: no blink on a Continue.
  const same = Boolean(personId) && personId === talkPersonId && !apart;
  talkPersonId = personId;
  talkApart = apart;
  $("talk-name").textContent = name ?? "";
  if (!same) talkFace = undefined;
  show("talk-who", Boolean(name));
  drawTalkStrip();
  // Someone in the room is already on the strip; anyone else stands there by their card's face.
  if (!personId || apart || here.people.some((p) => p.personId === personId))
    return;
  if (same && talkFace) return;
  const c = await api(
    `/api/known?${new URLSearchParams({ id: me.id, other: personId })}`,
  ).catch(() => undefined);
  if (!c || $("talk-name").textContent !== (name ?? "")) return;
  talkFace = c.face ?? undefined;
  drawTalkStrip();
}
/** A talk's lines: what you said before, what they said before, and what is said now. */
function spokenLines(lines) {
  return transcript(
    lines.map((line) => ({
      text: line.text,
      mine: line.speakerId === me.id && !line.told,
      told: line.told,
      lying: line.act === "lie",
    })),
    {
      mineWho: $("card-name").textContent,
      theirWho: $("talk-name").textContent,
    },
  );
}
// What comes after the lines on the box (the next part of a speech, the end of a
// call) waits here for Continue.
let onContinue;
// The call or talk being answered, with what each of its two ways out does
// (`{ silent, leave }`); none in a talk the server keeps.
let exchange;
/**
 * Numbered replies; a key press of the number says it. Each is shown as the
 * player's own words, the line the transcript then records (owner, Nov 1:
 * a choice "should be an actual reply").
 */
function replies(choices, onPick) {
  return choices.map((choice) => talkReply(choice, choice.text, onPick));
}
mountTalkKeys(() => $("game").classList.contains("sheet-open"));
function setScales({ available, on }) {
  $("talk-lie").disabled = !available;
  giveReason($("talk-lie"), available ? "" : (controls.talkBox?.noLie ?? ""));
  $("talk-lie").classList.toggle("on", Boolean(available && on));
}
function renderTalk(value) {
  if (value?.otherId !== talk?.otherId) lying = false;
  talk = value;
  exchange = undefined;
  showTalk(Boolean(value));
  gapButton.classList.remove("marked");
  if (!value) return;
  const other = value.lines.find((line) => line.speakerId === value.otherId);
  if (
    other?.speaker !== $("talk-name").textContent ||
    !$("talk-name").textContent
  )
    setWho(value.otherId, other?.speaker ?? me.names?.[value.otherId]);
  // Lying, the false set stands in place of the true choices.
  const lies = value.lies ?? [];
  const choices = (lying && lies.length ? lies : value.choices).slice(0, 6);
  fillTalk({
    lines: spokenLines(value.lines),
    replies: replies(choices, (choice) => sayLine(choice.key)),
  });
  // Dim when there is nothing false to say; tipped and red while lying.
  setScales({ available: lies.length > 0, on: lying });
}
// A reply counts once: while its answer is on the way the other presses (a
// double click, a number key) do nothing, and the buttons show it. A refused
// answer gives the buttons back so the player can press again.
let saying = false;
async function sayLine(key) {
  if (saying) return;
  saying = true;
  lying = false;
  for (const button of $("talk-choices").children) button.disabled = true;
  try {
    renderTalk(await post(`/api/talk/say?key=${encodeURIComponent(key)}`));
  } catch (error) {
    for (const button of $("talk-choices").children) button.disabled = false;
    throw error;
  } finally {
    saying = false;
  }
}
async function openDoor(person) {
  closeSheet();
  const turn = await post(
    "/api/story/door?" +
      new URLSearchParams({
        id: person.door,
        other: person.personId,
        action: "open",
      }),
  );
  showCampaignTalk(turn);
}
function showCampaignTalk(turn) {
  const { id, other, name, view, answer, pick, scene, step } = turn;
  setBackdrop(scene.backdrop);
  drawHere(scene);
  showTalk(true);
  setWho(other, name);
  setScales({ available: false });
  onContinue = undefined;
  const press = async (action) => {
    const next = await post(
      (turn.door ? "/api/story/door?" : "/api/campaign/square?") +
        new URLSearchParams({
          id,
          other,
          action,
          ...(turn.speech || turn.door ? { step } : {}),
        }),
    );
    if (!next.closed) return showCampaignTalk(next);
    exchange = undefined;
    showTalk(false);
    setWho(null, null);

    if (turn.door) return renderScene();
    drawHere(scene, (person) => talkTo(person.personId));
  };
  if (turn.speech) {
    exchange = undefined;
    const runs = turn.speech.runs ?? [turn.speech];
    fillTalk({
      lines: runs.map(({ who, text }) =>
        talkLine({ kind: who ? "speech" : "narration", text }),
      ),
      replies: [],
    });
    onContinue = () => press("continue");
    return;
  }
  const chosen = turn.chosen ?? view.picks.find((p) => p.at === pick);
  const rows = (turn.lines ?? answer?.lines ?? view.opens.lines).map(
    (line) => ({
      text: line.text,
      told: !line.who,
      speakerId: line.who ? other : undefined,
    }),
  );
  if (chosen) rows.unshift({ text: chosen.text, speakerId: me.id });
  if (answer || turn.done) {
    exchange = undefined;
    fillTalk({ lines: spokenLines(rows), replies: [] });
    onContinue = () => press("continue");
    return;
  }
  exchange = { silent: () => press("silent"), leave: () => press("leave") };
  fillTalk({
    lines: spokenLines(rows),
    replies: replies(view.picks, (p) => talkPress(() => press(p.at))),
  });
  $("talk-silent").hidden = !view.silence;
}

async function talkTo(otherId, momentId, details) {
  // The menu hides the conversation, so a conversation closes it first.
  closeSheet();
  lying = false;
  $("talk-name").textContent = "";
  const opened = await post(
    `/api/talk/open?otherId=${encodeURIComponent(otherId)}${details ? "&" + new URLSearchParams(details) : ""}`,
  );
  // A scene that waited for the two of you to meet plays in place of the talk.
  if (opened?.sceneMomentId) {
    await showStory(opened.sceneMomentId);
    return;
  }
  renderTalk(opened);
  // Nothing to say opens no box (the server answers none): the room is handed
  // back, as after a talk's end.
  if (!opened) await renderScene();
}
// Saying nothing is a smaller control beside the four replies (owner, Oct 14).
// A line that does not read right is marked where it is said; no time passes.
// Mark gap is a developer control: it joins the talk box only while dev
// mode is on, and is never in the player's markup.
const gapButton = makeButton({
  id: "talk-gap",
  className: "action small",
  textContent: "",
});
void controlsReady.then(() => {
  gapButton.textContent = controls.talkBox?.markGap ?? "";
});
gapButton.addEventListener("click", async () => {
  if (!talk) return;
  await post("/api/gap");
  gapButton.classList.add("marked");
});
// Say nothing stays in the talk: the silence is sent, and the other person carries on.
$("talk-silent").addEventListener("click", () =>
  talkPress(async () => {
    lying = false;
    if (exchange) await exchange.silent();
    else if (talk) renderTalk(await post("/api/talk/silent"));
  }),
);
$("talk-lie").addEventListener("click", () => {
  if (!talk?.lies?.length) return;
  lying = !lying;
  renderTalk(talk);
});
// Continue, bottom left, when there is nothing to answer: the beat is over, and
// a stop that held the clock for it goes on.
$("talk-next").addEventListener("click", () =>
  talkPress(async () => {
    if (onContinue) {
      const then = onContinue;
      onContinue = undefined;
      await then();
      return;
    }
    await endTalk();
  }),
);
// Skip scene ends the address at once; the room is handed back as at its last Continue.
let stopViewing;
$("talk-skip").addEventListener("click", () =>
  talkPress(async () => {
    await stopViewing?.();
    await endTalk();
  }),
);
// One press of the talk box at a time: a second one while the first is still on its way does
// nothing, and the buttons show it, so it can never land on the scene that comes next.
const TALK_WAYS_ON = ["talk-next", "talk-skip", "talk-silent", "talk-leave"];
async function talkPress(run) {
  if (talkPressed) return;
  talkPressed = true;
  for (const id of TALK_WAYS_ON) $(id).disabled = true;
  renderPacket();
  try {
    await run();
  } finally {
    talkPressed = false;
    for (const id of TALK_WAYS_ON) $(id).disabled = false;
    renderPacket();
  }
}
/**
 * The talk is over: the room is handed back, and the stop that was held for it goes on. Only that
 * stop: one that came up in the talk's own minutes plays instead.
 */
async function endTalk() {
  stopViewing = undefined;
  const held = packet?.kind === "stop" ? packet.pauseId : undefined;
  onContinue = undefined;
  show("talk-skip", false);
  const left = talk ? await post("/api/talk/leave") : undefined;
  // A story's end hands the room back to the one scene renderer, so the people in it can be
  // clicked to talk again (a story draws them without a click).
  renderTalk(undefined);
  // The talk's minutes moved the clock: the card shows the new time.
  renderPacket(left?.packet);
  const room = renderScene();
  // With nothing holding the clock, time is the player's again while the room is drawn.
  if (packet?.kind !== "stop" || passPanel) return;
  await room;
  if (packet.pauseId === held) {
    // Not waited for: the box is put away, and the next talk needs its buttons.
    void goOn();
    return;
  }
  const moment = unseenScene(packet);
  if (moment) await showStory(moment);
}
$("talk-leave").addEventListener("click", () =>
  talkPress(async () => {
    if (exchange) return exchange.leave();
    onContinue = undefined;
    const left = await post("/api/talk/leave");
    renderTalk(undefined);
    // The talk's minutes moved the clock: the card shows the new time.
    renderPacket(left?.packet);
    await renderScene();
  }),
);

// Travel names the office first. Use the same grouped races as Elections.
async function visitCounter(office) {
  const ballot = await api("/api/government/local-races");
  const choices = ballot.races.filter(
    (r) => office.offices.has(r.filedWith) && r.playerMayFile && !r.cannotFile,
  );
  if (!choices.length) return openSheet("campaigns");
  const choose = (r) => openFiling(r.filedWith, r.contestId);
  if (choices.length === 1) return choose(choices[0]);
  closeSheet();
  renderTalk(undefined);
  drawHere();
  setBackdrop({ url: office.presentation.imageUrl });
  showTalk(true);
  setScales({ available: false });
  setWho(null, office.name);
  onContinue = undefined;
  exchange = {
    leave: async () => {
      renderTalk(undefined);
      setWho(null, null);
      await refresh();
    },
  };
  fillTalk({
    lines: [talkLine({ text: controls.localRaces.fileForIt })],
    replies: replies(
      choices.map((r) => ({ ...r, text: r.title })),
      (r) => talkPress(() => choose(r)),
    ),
  });
  $("talk-silent").hidden = true;
}

async function openFiling(filedWith, contestId) {
  closeSheet();
  renderTalk(undefined);
  const query = new URLSearchParams({ filedWith, contestId });
  const act = (action) => post("/api/filing/" + action + "?" + query);
  const visit = await act("open");
  const update = (value) => {
    if (value.packet) {
      me.names = { ...me.names, ...value.names };
      renderPacket(value.packet);
    }
  };
  update(visit);
  if (visit.waiting) {
    const moment = storyStop(visit.packet);
    if (moment) await showStory(moment.recordId);
    return;
  }
  const finish = async (filed) => {
    onContinue = undefined;
    renderTalk(undefined);
    setWho(null, null);
    await refresh();
    const held = unseenScene(filed?.packet ?? visit.packet);
    if (held) return showStory(held);
    if (filed?.result?.filing) return backToCampaign(filed.result.filing.id);
  };
  const clerk = visit.clerk;
  drawHere();
  setBackdrop(await api("/api/goto/counter-picture?" + query));
  showTalk(true);
  setScales({ available: false });
  setWho(clerk?.id, clerk ? clerk.name + " · " + clerk.title : filedWith);
  onContinue = undefined;
  const say = (text) => ({ text, speakerId: clerk?.id });
  const mine = (text) => ({ text, speakerId: me.id });
  const done = (rows, filed) => {
    exchange = undefined;
    fillTalk({ lines: spokenLines(rows), replies: [] });
    onContinue = () => finish(filed);
  };
  if (visit.refusal) return done([{ text: visit.refusal, told: true }]);
  let spoken;
  exchange = {
    leave: async () => {
      if (spoken) query.set("reply", spoken);
      await act("leave");
      await finish();
    },
  };
  const speech = clerk?.speech;
  const prompt = (rows, actions, silent) => {
    fillTalk({
      lines: spokenLines(rows),
      replies: replies(actions, (choice) => talkPress(choice.press)),
    });
    $("talk-silent").hidden = !silent;
    exchange.silent = silent;
  };
  const hand = async () => {
    const filed = await act("hand");
    update(filed);
    const filing = filed.result?.filing;
    if (!filing)
      return done(
        [
          {
            text:
              filed.refusal ?? controls.localRaces.refusal["not-your-office"],
            told: true,
          },
        ],
        filed,
      );
    const accepted = filing.status === "on-ballot";
    const petition = filed.result.petition;
    const board = controls.campaignBoard;
    const receipt = {
      text: [
        $("card-name").textContent,
        visit.title,
        dateWords(filing.filedOn),
        accepted ? controls.localRaces.youFiled : null,
        !accepted && petition
          ? board.signatures + " " + petition.signed + "/" + petition.needed
          : null,
        !accepted && petition
          ? board.signaturesHeld.replace("{date}", dateWords(petition.due))
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
      told: true,
    };
    if (!speech || !accepted)
      return done([...(speech ? [say(speech.look)] : []), receipt], filed);

    // B1 only after the real ballot decision. No second hand-in or extra time.
    exchange = { leave: () => finish(filed) };
    const answer = (text, response) => ({
      text,
      press: () => done([mine(text), ...response, receipt], filed),
    });
    prompt(
      [say(speech.look), say(speech.accepted), receipt],
      [
        answer(speech.check, [
          say(speech.sure),
          { text: speech.lookAgain, told: true },
          say(speech.checked),
        ]),
        answer(speech.thanks, [say(speech.welcome)]),
      ],
      () => done([say(speech.silent), receipt], filed),
    );
  };
  const submit = { text: visit.hand, press: hand };
  const title = { text: visit.title, told: true };
  if (!speech) return prompt([title], [submit]);
  const familiar = speech.familiar;
  if (familiar) {
    const offer = (rows) => prompt([...rows, title], [submit]);
    return prompt(
      [say(familiar.hello)],
      familiar.picks.map(({ text, reply }) => ({
        text,
        press: () => offer([mine(text), say(reply)]),
      })),
      () => offer([say(familiar.silent)]),
    );
  }
  const ask = (text, question, reply) => ({
    text,
    press: () => {
      spoken = reply;
      return prompt(
        [mine(text), say(question)],
        [
          {
            text: speech.yes,
            press: () => {
              spoken = "12";
              return prompt([mine(speech.yes), title], [submit]);
            },
          },
        ],
      );
    },
  });
  prompt(
    [say(speech.hello)],
    [
      ask(speech.ask, speech.papers, "10"),
      ask(speech.inquire, speech.question, "13"),
      submit,
    ],
  );
}

// Read the player's own bodies. Federal counts cover the home delegation.
async function localBodies(levels) {
  const views = await Promise.all(
    levels.map((level) =>
      api(
        "/api/government/bodies?" + new URLSearchParams({ id: me.id, level }),
      ),
    ),
  );
  return views.flatMap((v) => v.legislative);
}

/**
 * The Budgets board's columns: the departments at the left, and the chosen department's rows over
 * the government's totals in one column at the right, so a short department does not stand in a
 * column of its own with the panel empty under it.
 */
function stackRight(columns) {
  return columns.length === 3
    ? [columns[0], [...columns[1], ...columns[2]]]
    : columns;
}

/** The campaign record's count of volunteers, worded (one count for every line that shows it). */
/** The campaign record's count of endorsements, worded (as the volunteers' is). */
function endorsementCount(n) {
  return n === 1
    ? controls.campaignEndorsements.one
    : controls.campaignEndorsements.other.replace("{n}", String(n));
}
function volunteerCount(n) {
  return n === 1
    ? controls.campaignVolunteers.one
    : controls.campaignVolunteers.other.replace("{n}", String(n));
}

// ---- Campaigning (step 4): each act answered by the people it reaches ----
let campaignResult = "";
// Each person the last act asked, and what came of it.
let campaignLines = [];
// The filing the last campaign act was for: Campaign opens on that race, and what the act did shows there.
let campaignFrom;
/**
 * The town's next local ballot: every city, township and county seat on it
 * with each filer by name, from the filing records, marked unopposed or
 * unfilled where that is what the records hold.
 */
// The campaign phone uses the ordinary scene and reply controls. A press
// makes at most one call. Closing the scene never schedules another.
function phoneScene({ filingId, ask, dial }) {
  closeSheet();
  renderTalk(undefined);
  onContinue = undefined;
  showTalk(true);
  setScales({ available: false });
  const stop = { text: controls.campaignContact.stop };
  function showTurn(person, lines, choices, choose) {
    exchange = {
      silent: () => {
        exchange = undefined;
        fillTalk({ replies: [] });
        onContinue = endTalk;
      },
      leave: endTalk,
    };
    setWho(person?.personId ?? null, person?.name ?? null);
    fillTalk({
      lines: lines.map((text) =>
        talkLine({ kind: person ? "speech" : "speech narration", text }),
      ),
      replies: replies([...choices, stop], (choice) =>
        talkPress(async () => {
          if (choice === stop) {
            await endTalk();
            return;
          }
          await choose(choice);
        }),
      ),
    });
  }
  const calls = callSitting({
    labels: controls.campaignContact,
    money: moneyWords,
    ask,
    dial: async (from) => {
      const r = await dial(from);
      if (r.packet) renderPacket(r.packet);
      if (r.calls?.[0] && r.scene) {
        setBackdrop(r.scene.backdrop);
        drawHere();
      }
      return r;
    },
    offer: (lines, choice, press) => showTurn(null, lines, [choice], press),
    tell: (lines) => showTurn(null, lines, [], () => {}),
    leave: endTalk,
    // The sitting is over: its total, then Continue back to Campaign.
    end: (lines) => {
      exchange = undefined;
      setWho(null, null);
      fillTalk({
        lines: lines.map((text) =>
          talkLine({ kind: "speech narration", text }),
        ),
        replies: [],
      });
      onContinue = async () => {
        await endTalk();
        await openSheet("campaign");
      };
    },
    talk: (r, done) => {
      const d = r.dialogue;
      showTurn(
        d,
        d.opens.lines.map((l) => l.text),
        d.picks,
        async (choice) => {
          const answered = await post(
            "/api/campaign/reply?" +
              new URLSearchParams({
                filingId,
                index: String(d.index),
                source: d.source,
                personId: d.personId,
                at: String(choice.at),
              }),
          );
          setWho(d.personId, d.name);
          fillTalk({
            lines: answered.reply.lines.map((l) =>
              talkLine({ kind: "speech", text: l.text }),
            ),
            replies: [],
          });
          onContinue = done;
        },
      );
    },
  });
  calls([controls.campaignOutings.calls]);
}
/**
 * A governor's race that carries the office the law elects on its ticket: the running mate
 * once named, else the people of the player's party the world's own pick ranks, best first, to
 * choose from, and Choose for me for the world's pick (owner, Nov 14).
 */
function ticketSection(filing, ticket) {
  const words = controls.runningMate ?? {};
  const title = words.title;
  if (ticket.mate) return stripSection(1, title, introText(ticket.mate.name));
  if (!ticket.choices.length)
    return stripSection(
      1,
      title,
      introText(
        ticket.joinsAfterPrimary
          ? words.nominee.replace("{ticket}", ticket.officeSaid)
          : words.later,
      ),
    );
  // Only someone who may be asked now is offered; a no stands for a while.
  const askable = ticket.choices.filter((c) => c.mayAsk);
  let picked = askable[0]?.id;
  const chooseForMe = async () => {
    await post(
      `/api/campaign/running-mate?${new URLSearchParams({ filingId: filing.id })}`,
    );
    await openSheet("campaign");
  };
  // The answer is theirs. With no scene to play, the race shows who said yes.
  const ask = async (personId) => {
    const asked = await post(
      `/api/campaign/running-mate/ask?${new URLSearchParams({ filingId: filing.id, personId })}`,
    );
    if (asked.packet) renderPacket(asked.packet);
    const moment = storyStop(asked.packet);
    closeSheet();
    // The sit-down itself first; anything else that came up waits behind it.
    if (asked.story) await showStory(asked.story);
    else if (moment) await showStory(moment.recordId);
    else await openSheet("campaign");
  };
  const rowLabel = (c) =>
    (c.work && c.place
      ? words.row
      : c.place
        ? words.rowPlace
        : c.work
          ? words.rowWork
          : "{name}"
    )
      .replace("{name}", c.name)
      .replace("{work}", c.work ?? "")
      .replace("{place}", c.place ?? "");
  const declined = ticket.choices.filter((c) => c.declined && !c.mayAsk);
  return stripSection(
    1,
    title,
    ...(askable.length
      ? [
          select({
            options: askable.map((c) => ({ value: c.id, label: rowLabel(c) })),
            onChange: (value) => {
              picked = value;
            },
          }),
        ]
      : []),
    ...declined.map((c) => introText(words.declined.replace("{name}", c.name))),
    buttonRow(
      ...(askable.length
        ? [
            makeButton({
              className: "action primary",
              textContent: words.ask,
              onclick: () => ask(picked),
            }),
          ]
        : []),
      makeButton({
        className: "action",
        textContent: words.own,
        onclick: () => chooseForMe(),
      }),
    ),
  );
}
async function campaignParts(...args) {
  return campaignPartsIn(screenContext, ...args);
}
/** Back to the campaign's own board: from a page inside it, or after an act that stays on the screen (a poll, a mailing). */
async function backToCampaign(filingId) {
  campaignFrom = filingId;
  await openSheet("campaign");
}

// ---- A big moment, staged when it stops the clock ----
async function showStory(momentId) {
  opening += 1;
  renderPacket();
  try {
    await openStory(momentId);
    scenesShown.add(momentId);
  } finally {
    opening -= 1;
    renderPacket();
  }
}
async function playOath(story) {
  const a = story.villageOath;
  await setWho(a.clerk, story.names[a.clerk]);
  setScales({ available: false });
  const show = (lines, choices = [], next, silent) => {
    onContinue = next;
    async function pass(by) {
      await post(
        "/api/story/pass?" +
          new URLSearchParams({
            momentId: story.momentId,
            typeKey: "swearing-in",
            by,
          }),
      );
      exchange = undefined;
      if (by === "leaving") return endTalk();
      fillTalk({ replies: [] });
      onContinue = endTalk;
    }
    exchange = choices.length
      ? {
          silent: silent ?? (() => pass("silence")),
          leave: () => pass("leaving"),
        }
      : undefined;
    fillTalk({
      lines: lines.map((l) =>
        talkLine({ kind: l.who ? "speech" : "speech narration", text: l.text }),
      ),
      replies: choices,
    });
  };
  let sent = false;
  let greeting = 0;
  const closePage = () =>
    show(
      a.end.opens.lines,
      replies(a.end.picks, (p) => talkPress(() => finish([p.at]))),
      undefined,
      () => finish([0]),
    );
  const finish = async (path) => {
    if (sent) return;
    sent = true;
    const query = new URLSearchParams({
      momentId: story.momentId,
      typeKey: "B007b",
      path: path.join("."),
    });
    try {
      const out = await post("/api/story/reply?" + query);
      if (path.length === 3) {
        sent = false;
        closePage();
        return;
      }
      show(out.answer, [], () => endTalk());
    } catch (e) {
      sent = false;
      throw e;
    }
  };
  function repeat(pick, mode, index) {
    const pieces = mode === 2 ? a.affirm : a.swear;
    const text = pieces[index];
    const say = () =>
      index + 1 < pieces.length
        ? repeat(pick, mode, index + 1)
        : show(
            [{ text: pieces.join(" ") }],
            replies([{ text: "Sign" }], () =>
              talkPress(() => finish([pick, mode, greeting])),
            ),
          );
    show([{ text, who: true }], replies([{ text }], say));
  }
  function choose(pick) {
    const modes = [
      { mode: 1, text: "Swear" },
      { mode: 2, text: "Affirm" },
    ].filter((p) => pick !== 52 || p.mode === 2);
    show(
      pick ? a.answers[pick] : a.silence,
      replies(modes, (p) => repeat(pick, p.mode, 0)),
    );
  }
  const opening = () =>
    show(
      a.view.opens.lines,
      replies(a.view.picks, (p) => choose(p.at)),
      undefined,
      a.view.silence ? () => choose(0) : undefined,
    );
  if (a.signed) return closePage();
  if (!a.recognition) return opening();
  show(
    a.recognition.opens.lines,
    replies(a.recognition.picks, (p) => {
      greeting = p.at;
      show(a.remembered[p.at], [], opening);
    }),
    undefined,
    opening,
  );
}
function playCount(story) {
  const { themId, opener, contact } = story.groupResult;
  setWho(themId, story.names[themId]);
  setScales({ available: false });
  let sent = false;
  async function choose(path) {
    if (sent) return;
    sent = true;
    const query = new URLSearchParams({
      momentId: story.momentId,
      typeKey: "B003b",
      path: String(path),
    });
    const result = await post("/api/story/reply?" + query).catch((error) => {
      sent = false;
      throw error;
    });
    exchange = onContinue = undefined;
    if (!result.answer) return endTalk();
    const pick = contact.view.picks.find((row) => row.at === path);
    const lines = pick
      ? [
          talkLine({
            kind: "history mine",
            who: $("card-name").textContent,
            text: pick.text,
          }),
        ]
      : [];
    for (const line of result.answer)
      lines.push(
        talkLine({
          kind: line.who ? "speech" : "speech narration",
          text: line.text,
        }),
      );
    fillTalk({ lines, replies: [] });
    onContinue = () => endTalk();
  }
  const finish = () => choose(0);
  fillTalk({
    lines: [talkLine({ kind: "speech", text: opener.text })],
    replies: [],
  });
  onContinue = () => {
    if (!contact) return finish();
    const { view, id } = contact;
    setWho(id, story.names[id]);
    exchange = {
      silent: () => {
        if (view.silence) return choose(197);
        exchange = undefined;
        fillTalk({ replies: [] });
        onContinue = finish;
      },
      leave: finish,
    };
    fillTalk({
      lines: view.opens.lines.map((line) =>
        talkLine({ kind: "speech", text: line.text }),
      ),
      replies: replies(view.picks, (choice) =>
        talkPress(() => choose(choice.at)),
      ),
    });
  };
}
async function openStory(momentId) {
  const story = await api(
    `/api/story?momentId=${encodeURIComponent(momentId)}`,
  );
  me.names = { ...me.names, ...story.names };
  // A scene opens over nothing: a menu or a person's card open when it comes due is closed.
  closeCards();
  setBackdrop(story.backdrop);
  drawHere(story);
  showTalk(true);
  setWho(null, null);
  if (story.villageOath) return playOath(story);
  if (story.groupResult) return playCount(story);
  // A speech heard (the address on the evening news): its speaker's own
  // words from the record, then Continue.
  if (story.speech) {
    // The speech plays one part per Continue (owner, Oct 28 sitting, 11:
    // "Each Continue can carry a paragraph"); the last Continue ends it.
    const { parts, speakerId } = story.speech;
    const speakerName = story.names[speakerId];
    // Every part's picture is fetched up front, so a cutaway never shows the
    // last room under the next part's people.
    for (const beat of story.beats ?? []) new Image().src = beat.backdrop.url;
    const sayPart = (at) => {
      show("talk-skip", true);
      // The part's picture and cast: the desk, the town, the colonnade, the
      // officials on the strip with their office under their name, and home.
      const beat = story.beats?.[at];
      if (beat) {
        setBackdrop(beat.backdrop);
        drawHere({
          ...beat,
          people: beat.people.map((person) =>
            person.personId === speakerId
              ? { ...person, name: speakerName, role: undefined }
              : person,
          ),
        });
      }
      // The speaker is always on the talk box (owner's Dec 1 sitting, C4: the
      // President has no bust on the box during the address). A cutaway
      // (America, the state, home) shows its own people in the corner, and the
      // speaker is on the box by the face their card gives, as on the set.
      setWho(speakerId, speakerName);
      // The address cuts away from the chamber to the country and to homes:
      // a room that paints a set shows the speaker on it.
      drawTv(
        story.speech,
        speakerName,
        beat && !beat.inRoom ? { medium: "television" } : undefined,
      );
      fillTalk({
        lines: [talkLine({ kind: "speech", text: parts[at] })],
        replies: [],
      });
      setScales({ available: false });
      const part = at + 1;
      const listen = story.listening;
      const mark = (stop) =>
        post(
          "/api/broadcast?" +
            new URLSearchParams({
              id: listen.id,
              part: String(part),
              ...(stop ? { stop: "1" } : {}),
            }),
        );
      const stored = listen && part > listen.heard ? mark(false) : undefined;
      stopViewing = listen
        ? async () => {
            await stored;
            if (part < parts.length) await mark(true);
          }
        : undefined;
      if (part < parts.length)
        onContinue = async () => {
          await stored;
          sayPart(part);
        };
      else if (listen)
        onContinue = async () => {
          await stored;
          stopViewing = undefined;
          return story.talk ? playExchange(story) : endTalk();
        };
      // A floor or campaign speech is followed by its exchange: the player
      // answers the member who rose, or the candidate who comes over.
      else if (story.talk) onContinue = () => playExchange(story);
    };
    sayPart(story.listening?.heard ?? 0);
    return;
  }
  // What the page has them say, then Continue.
  if (story.talk) return playExchange(story);
  const [first] = story.lines;
  if (!first) return endTalk();
  setWho(first.speakerId, story.names[first.speakerId], story.apart);
  fillTalk({ lines: spokenLines(story.lines), replies: [] });
  setScales({ available: false });
}
/** A scene with a purpose, tapped through: each reply leads to its own branch, to the close. */
function playExchange(story) {
  const { talk } = story;
  setWho(talk.askerId, story.names[talk.askerId], story.apart);
  const passed = (by) =>
    api(
      `/api/story/pass?${new URLSearchParams({ momentId: story.momentId, typeKey: talk.typeKey, by })}`,
      "POST",
    );
  // Use the selected opening once, then play the original resident's tree.
  const intro = story.introduction;
  if (intro && !intro.chosen) {
    exchange = {
      silent: async () => {
        await passed("silence");
        exchange = undefined;
        fillTalk({ replies: [] });
        onContinue = endTalk;
      },
      leave: async () => {
        await passed("leaving");
        await endTalk();
      },
    };
    fillTalk({
      lines: [],
      replies: replies(intro.picks, (pick) =>
        talkPress(async () => {
          const next = await post(
            "/api/story/introduce?" +
              new URLSearchParams({ momentId: story.momentId, at: pick.at }),
          );
          playExchange(next);
        }),
      ),
    });
    return;
  }
  const said = intro?.chosen
    ? [{ role: "asked", text: intro.chosen.text }]
    : [...talk.opening];
  const shown = () =>
    transcript(
      said.map((line) => ({
        text: line.text,
        mine: line.role === "asked",
        held: line.held,
      })),
      {
        mineWho: $("card-name").textContent,
        theirWho: story.names[talk.askerId],
      },
    );
  if (talk.page === "B001b") {
    const press = async (action) => {
      const next = await post(
        "/api/story/reply?" +
          new URLSearchParams({
            momentId: story.momentId,
            typeKey: talk.page,
            action,
          }),
      );
      if (action === "leave") return endTalk();
      playExchange({ ...story, talk: next });
    };
    exchange = talk.finished
      ? undefined
      : { silent: () => press("silent"), leave: () => press("leave") };
    onContinue = talk.finished ? endTalk : undefined;
    const choices = talk.pending
      ? [
          { text: controls.desk.back, at: "back" },
          { text: talk.pending.text, at: "confirm-" + talk.pending.at },
        ]
      : talk.picks;
    setScales({ available: false });
    fillTalk({
      lines: shown(),
      replies: replies(choices, (p) => talkPress(() => press(String(p.at)))),
    });
    return;
  }
  // The path is the index of each reply chosen, from the first.
  const devWhy = () => [];
  // Continue once the last line is read: a moment that staged another scene plays it.
  const endsAfter = (kept) => {
    exchange = undefined;
    fillTalk({ lines: shown(), replies: [] });
    onContinue = async () => {
      await kept;
      if (talk.page === "A004" || !(await nextScene(story))) await endTalk();
    };
  };
  exchange = {
    // A writer's page says what they do with a silence; with none, they say nothing.
    silent: () => {
      if (talk.page === "A004") said.push(talk.silence);
      endsAfter(passed("silence"));
    },
    leave: async () => {
      await passed("leaving");
      await endTalk();
    },
  };
  if (talk.page === "A004") {
    const t = talk.terms;
    const labels = controls.jobs;
    const hours = labels.weekHours
      .replace("{hours}", String(t.weeklyMinutes / 60))
      .replace("{from}", timeWords(t.startMinute))
      .replace("{to}", timeWords(t.endMinute));
    const day = dateWords(t.startsAt, { weekday: true, year: false });
    const due = dateWords(t.deadline, { year: false });
    const terms = [
      t.title,
      moneyWords(t.hourlyMinor) + " " + labels.hourly,
      hours,
      labels.work + " " + day,
      controls.officeCases.by + " " + due,
    ].join(" · ");
    setScales({ available: false });
    fillTalk({
      lines: [
        talkLine({ text: said[0].text }),
        talkLine({ kind: "speech narration", text: terms }),
      ],
      replies: replies(
        talk.tree.replies.map((reply, index) => ({
          text: reply.line.text,
          reply,
          index,
        })),
        ({ reply, index }) =>
          talkPress(async () => {
            const query = new URLSearchParams({
              momentId: story.momentId,
              typeKey: talk.typeKey,
              path: String(index),
              offerStart: t.startsAt,
            });
            try {
              await post("/api/story/reply?" + query);
            } catch (error) {
              await showStory(story.momentId);
              throw error;
            }
            said.push(reply.line, ...reply.next.lines);
            endsAfter();
          }),
      ),
    });
    return;
  }
  const play = (node, path) => {
    const heard = [...node.lines, ...(node.end?.close ? [node.end.close] : [])];
    said.push(...heard);
    fillTalk({ lines: [...shown(), ...devWhy(node, heard)] });
    fillTalk({
      replies: replies(
        node.replies.map((reply, index) => ({
          text: reply.line.text,
          held: reply.line.held,
          reply,
          index,
        })),
        ({ reply, index }) => {
          const chosen = [...path, index];
          // The reply is the player's: the game keeps it (purpose-scene.ts
          // replyInScene).
          const kept = api(
            `/api/story/reply?momentId=${encodeURIComponent(story.momentId)}&typeKey=${encodeURIComponent(talk.typeKey)}&path=${chosen.join(".")}`,
            "POST",
          );
          said.push(reply.line);
          if (reply.next) play(reply.next, chosen);
          else endsAfter(kept);
        },
      ),
    });
  };
  play(talk.tree, []);
}
/** Plays the moment's next staged scene with a purpose, once one ends; false when there is none. */
async function nextScene(story) {
  const next = await api(
    `/api/story?momentId=${encodeURIComponent(story.momentId)}`,
  );
  if (!next.talk || next.talk.typeKey === story.talk.typeKey) return false;
  await showStory(story.momentId);
  return true;
}
/** The scenes a stop is held for, in the order they came up. */
function scenesOf(value) {
  return value?.kind === "stop"
    ? value.stop.modules.filter(
        (row) =>
          row.kind === "interrupt" && row.moduleId === "p13-story-director",
      )
    : [];
}
const storyStop = (value) => scenesOf(value)[0];

/**
 * Why a race is not the player's, in words: the office rule's cause with the office and the home's own
 * offices the player runs for instead (crew list #9747, item 3a: closed offices show why), else the
 * clerk's one reason. The words are Story's (`localRaces.refusalWhy`).
 */
function closedOfficeWords(race, labels) {
  const line = race.barWhy && labels.refusalWhy?.[race.barWhy.why];
  if (!line || !race.barWhy.instead.length) return labels.refusal[race.bar];
  return line
    .replace("{office}", race.title)
    .replace(
      "{instead}",
      new Intl.ListFormat("en-US", { type: "disjunction" }).format(
        race.barWhy.instead,
      ),
    );
}

// ---- The person card: only what you could know about them ----
let personRequest = 0;
let personOpener;
function closePerson() {
  personRequest++;
  show("person", false);
  $("game").classList.remove("person-open");
  personOpener?.focus();
}
/**
 * The approved person card's strip screen for one person, built from their known record
 * (owner, Nov 7, item 54, "perfect"). Shown in its own panel by showPerson and inside the
 * People screen beside the roster. Returns null when the person is gone.
 */
async function personCardNode(...args) {
  return personCardNodeIn(screenContext, ...args);
}
/**
 * A member card's height in pixels (`#sheet-body .member-card` in play.css): the row a pager of
 * member cards is cut to, so a card is never taller than its row and the box never scrolls.
 */
const MEMBER_CARD_ROW = 68;
/** The person card's bust column, in pixels: --card-bust in play.css. */
const PERSON_CARD_BUST = 440;
/** A card's life story section, marked so the card can set it in its second column. */
function markLife(node) {
  node.dataset.life = "1";
  return node;
}
/**
 * A card never runs past its panel (owner's menu rule; CTO, Nov 18). The life
 * story sits under the bust; when it is longer than the room there it moves to
 * the card's second column, which has more, and stays under the bust when it
 * fits. Either way a story longer than its section scrolls inside it.
 */
function fitLifeStory(facts) {
  const life = facts.querySelector('[data-life="1"]');
  if (!life || life.closest(".mx3col")) return;
  // The card is bounded by its panel, so the story scrolls inside its own section when it is
  // longer than the room under the bust: it goes to the second column instead, which has more.
  const body = life.querySelector(".secbody");
  if (!body || body.scrollHeight <= body.clientHeight + 1) return;
  const columns = facts.querySelectorAll(".mx3col");
  const target = columns[columns.length - 1];
  if (target) target.append(life);
}
/**
 * A story that scrolls in its section ends on its last whole line, the way a list ends on its last
 * whole row (the CTO's Dec 2 ruling): the box is cut back to the foot of the last line it shows
 * whole, so no line is half under the box's edge. The lists' `wholeRowsWithin` is not used here: a
 * story's rows are its sentences, which wrap over several lines, and cutting back to a whole one
 * shrank the card by up to 150 pixels where a line is 21. The box is measured from its own lines,
 * so a late face or a resize asks again.
 */
function endStoryOnWholeLine(facts) {
  const body = facts.querySelector('[data-life="1"] .secbody');
  if (body) endOnWholeLine(body);
}
/** Patch notes' headings in the order the drawing puts them. */
const NOTE_HEADINGS = ["Added", "Improved", "Changed", "Fixed"];
function byDrawnHeading(a, b) {
  const rank = (group) => {
    const at = NOTE_HEADINGS.indexOf(group.heading);
    return at < 0 ? NOTE_HEADINGS.length : at;
  };
  return rank(a) - rank(b);
}
/** A box that scrolls is cut back to the foot of the last line it shows whole. */
function endOnWholeLine(body) {
  body.style.maxHeight = "";
  body.scrollTop = 0;
  const layoutRoom = body.clientHeight;
  if (body.scrollHeight <= layoutRoom + 1) return;
  // Lines are measured on screen and the box is sized in its own pixels: the ratio is the page's
  // scale above 1440 by 900.
  const scale = body.getBoundingClientRect().height / body.offsetHeight || 1;
  const top = body.getBoundingClientRect().top + body.clientTop * scale;
  const lines = [];
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.nodeValue.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(t);
    for (const line of range.getClientRects())
      if (line.height > 4 * scale)
        lines.push([(line.top - top) / scale, (line.bottom - top) / scale]);
  }
  // The foot moves up to the top of any line it would cut; a line shares its row with taller
  // ones (a bold word, a larger face), so the cut is checked again until no line straddles it.
  let foot = layoutRoom;
  for (let moved = true; moved;) {
    moved = false;
    for (const [from, to] of lines)
      if (from < foot - 0.5 && to > foot + 2.5) {
        foot = from;
        moved = true;
      }
  }
  // Nothing whole fits (a very short box): leave the box as the card made it.
  if (foot < 40 || foot >= layoutRoom) return;
  const height = parseFloat(getComputedStyle(body).height);
  body.style.maxHeight = `${height - (layoutRoom - Math.floor(foot))}px`;
}
async function showPerson(person) {
  const request = ++personRequest;
  const opener = document.activeElement;
  const card = await personCardNode(person, () => request === personRequest);
  if (!card) return;
  personOpener = opener;
  closeSheet();
  $("person-name").textContent = card.name;
  $("person-facts").replaceChildren(card.node);
  show("person", true);
  fitLifeStory($("person-facts"));
  $("game").classList.add("person-open");
  // The story's face loads just after a card opens and changes where its lines wrap, so the story is
  // fitted again once the faces are in (the wait fitPagersNow makes for the lists).
  document.fonts?.ready.then(() =>
    requestAnimationFrame(() => {
      fitLifeStory($("person-facts"));
      endStoryOnWholeLine($("person-facts"));
    }),
  );
  $("person-close").focus();
}
$("person-close").addEventListener("click", closePerson);
// The name over a talk opens that person's card, by pointer or key.
$("talk-name").setAttribute("role", "button");
$("talk-name").tabIndex = 0;
$("talk-name").addEventListener("click", () => {
  if (talkPersonId && talkPersonId !== me?.id)
    showPerson({ personId: talkPersonId });
});
$("talk-name").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  $("talk-name").click();
});

// ---- Go to a place in town: its picture now, and whoever works there ----
async function visit(organizationId) {
  closeSheet();
  renderTalk(undefined);
  const v = await post(
    `/api/goto/visit?org=${encodeURIComponent(organizationId)}`,
  );
  me.names = { ...me.names, ...v.names };
  setBackdrop(v.backdrop);
  drawHere(v, (p) => talkTo(p.personId));
  me.scene = v;
  $("card-place").textContent = v.name;
  // The visit's hour moved the clock: the card shows the new time.
  if (v.packet) renderPacket(v.packet);
  // Someone here was waited on by a scene: it plays now.
  if (v.sceneMomentId) await showStory(v.sceneMomentId);
}

// ---- Go home from a place: the trip back, then the room the day has you in ----
async function goHome() {
  closeSheet();
  renderTalk(undefined);
  const v = await post("/api/goto/home");
  me.names = { ...me.names, ...(v.names ?? {}) };
  $("card-place").textContent = me.placeName;
  if (v.packet) renderPacket(v.packet);
  await renderScene();
}

// ---- Play someone else: the one you leave finishes their day ----
async function playAs(personId) {
  const value = await post(`/api/play?id=${encodeURIComponent(personId)}`);
  me.id = value.personId;
  closeSheet();
  renderTalk(undefined);
  renderPacket(value.packet);
  await refresh();
}

/** An On and Off toggle (the Options pattern): `on()` says which is lit, `set(bool)` changes it. */
function onOffToggle({ attr, on, set, testid, labels }) {
  const bar = tabBar({
    attr,
    active: on() ? "on" : "off",
    tabs: ["on", "off"].map((key) => ({
      key,
      label: labels[key],
      onSelect: async () => {
        await set(key === "on");
        chooseTab(bar, attr, on() ? "on" : "off");
      },
    })),
  });
  for (const tab of bar.querySelectorAll(".tab"))
    tab.dataset.testid = `${testid}-${tab.dataset[attr]}`;
  return bar;
}

// ---- The seat as a job, and what stops you (OFFICE-LOCAL) ----
/**
 * What the player holds as an official, as plate-built nodes for Your office: the seat (office,
 * pay, next meeting, the posts they name, what they have done), the budget lines they may send
 * and the deals they offer colleagues. Each is empty when the player has none of it.
 */
async function officeParts(...args) {
  return officePartsIn(screenContext, ...args);
}

// ---- The bill on paper: one document, every section clickable ----
/** The simulation's estimate beside a clicked section, every figure a record
 * the server read: the statute it amends with the values before and after,
 * the budget line and its amount, and the bill's own cost estimate. */
function billEstimate(paper, section, law = false) {
  const words = controls.bill ?? {};
  // Law in force: the left cell is what stood before it, the right what stands now.
  const todayLabel = (law ? words.before : words.today) ?? "";
  const newLabel = (law ? words.afterLaw : words.proposed) ?? "";
  const est = section.estimate;
  const lines = [];
  if (est.statute) lines.push(`${words.amends ?? ""} ${est.statute}`);
  // A question answered yes or no has no numeric scale: its clause says
  // what it does, so bare 0/1 values stay off the screen.
  const scaled = est.beforeUnit != null || est.afterUnit != null;
  const before =
    scaled && est.beforeValue != null
      ? amount(est.beforeValue, est.beforeUnit)
      : null;
  const after =
    scaled && est.afterValue != null
      ? amount(est.afterValue, est.afterUnit)
      : null;
  // Today's amount beside the new one, as two cells: the law in force, and what the bill makes it.
  let compare = null;
  if (before && after && est.charge) {
    // A fee's paper cites the record's own figure for the first step; a later step starts from what the step before made it.
    const home = (level, minor) =>
      minor
        ? (controls.fees?.newHome ?? "")
            .replace("{level}", level)
            .replace("{home}", moneyWords(Number(minor)))
        : level;
    compare = {
      todayLabel,
      today: est.charge.first
        ? feeToday(est.charge)
        : home(before, est.charge.beforePerHomeMonthMinor),
      newLabel,
      proposed: home(after, est.charge.newPerHomeMonthMinor),
    };
  } else if (before && after)
    compare = {
      todayLabel,
      today: before,
      newLabel,
      proposed: after,
    };
  else if (est.line && est.ofMinor != null && est.lineNewMinor != null)
    compare = {
      todayLabel,
      today: roundedMoney(est.ofMinor),
      newLabel,
      proposed: roundedMoney(est.lineNewMinor),
    };
  else if (after) lines.push(`${words.to ?? ""} ${after}`);
  // A phase-in's step names the day it takes effect.
  if (est.effectiveDate)
    lines.push(`${words.takesEffectOn ?? ""} ${dateWords(est.effectiveDate)}`);
  // The two cells above carry the amounts; the line is then only named.
  if (est.line)
    lines.push(
      [
        `${words.line ?? ""}: ${policyLabel(`budget-line:${est.line}`)}`,
        !compare && est.lineNewMinor != null
          ? roundedMoney(est.lineNewMinor)
          : null,
        !compare && est.ofMinor != null
          ? `${words.from ?? ""} ${roundedMoney(est.ofMinor)}`
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  lines.push(
    [
      paper.estimate.workers > 0
        ? `${paper.estimate.workers} ${words.workers ?? ""}`
        : null,
      paper.estimate.payMinor > 0
        ? roundedMoney(paper.estimate.payMinor)
        : null,
    ]
      .filter(Boolean)
      .join(" · "),
  );
  // The estimate says what the records give, never the section's own words
  // again; a section that changes a rule and no amount says so.
  const shown = lines.filter(Boolean);
  return {
    // A section with no figure says nothing: no line, and the strip is hidden when it is empty.
    prose: "",
    lines: shown,
    compare,
    // A phase-in's step: the paper lists every step beside the others, in order.
    dated: Boolean(est.effectiveDate),
  };
}
/**
 * Open a bill as one paper document: designation, title, sponsor, each
 * section in plain words, the floor date and whip, and the vote and signature
 * records when the body has made them. Clicking a section shows its estimate
 * beside it. `show` draws the nodes, `back` returns to the rows.
 */
/**
 * Another state's change opened (play-states-screen-opens-any-state): who voted
 * yes and no in each chamber and its sponsor, from the roll call kept the day
 * it passed. It closes like every menu, by its tabs and close control (owner,
 * Oct 29: no Back in any menu).
 */
async function showRollCall(lawId) {
  const call = await api(
    `/api/state/roll-call?${new URLSearchParams({ lawId })}`,
  );
  if (!call) return;
  await controlsReady;
  const labels = controls.politics;
  const fill = (text, values) =>
    Object.entries(values).reduce(
      (t, [k, v]) => t.replaceAll(`{${k}}`, String(v)),
      text ?? "",
    );
  $("sheet-body").replaceChildren(
    rosterTitle(
      policyLabel(call.series),
      [call.repealed ? labels.repealed : labels.passed, dateWords(call.date)]
        .filter(Boolean)
        .join(" · "),
    ),
    ...(call.sponsor ? [row(labels.rollCallSponsor, call.sponsor)] : []),
    ...call.chambers.map((chamber, at) =>
      stripSection(
        Math.min(at + 1, 5),
        chamber.chamber,
        // Each side as a paragraph of names, read left to right.
        prose(
          `${fill(labels.rollCallYes, { n: chamber.yes.length })}: ${chamber.yes.join(", ")}`,
          "roll-call-names",
        ),
        prose(
          `${fill(labels.rollCallNo, { n: chamber.no.length })}: ${chamber.no.join(", ")}`,
          "roll-call-names",
        ),
      ),
    ),
  );
}
async function openBillPaper(...args) {
  return openBillPaperIn(screenContext, ...args);
}

// ---- From your seat (steps 6 to 9): draft; the vote is at the meeting ----
// Asking colleagues and the vote itself are acts in the day and the meeting
// scene (OFFICE-LOCAL); the seat drafts, and a drafted bill goes on the
// body's next agenda.
let seatResult = "";
let seatText = [];
// The tab of Your office the player last used.
async function seatRows(...args) {
  return seatRowsIn(screenContext, ...args);
}

/** The Kit 13 calendar icon a kind of dated record is drawn with. */

/** The player's own picture: the look chosen in the creator, else their figure in the room. */
/** The player's own history, oldest first: the reader every person's card uses. */
async function ownHistory() {
  const card = await api(
    `/api/known?${new URLSearchParams({ id: me.id, other: me.id })}`,
  );
  return card.history ?? [];
}
/**
 * A tab of the You group as the approved strip screen: the player's name and
 * the one bust every tab of the group shows (the card's own face record), with
 * the tab's sections beside it. No whole figure stands beside a menu (owner,
 * Nov 7).
 */
function ownStrip(columns) {
  const c = me.card;
  return stripScreen({
    name: c.name,
    role: c.job
      ? [c.job.title, c.job.employer].filter(Boolean).join(", ")
      : `${controls.who.age} ${c.age}`,
    face: c.face ?? null,
    columns,
  });
}
/** A life's dated rows, one for each record. */
function lifeSection(lines) {
  // Dev mode: each row opens its record in the one Trace box, drawn under the rows.
  if (!devModeOn()) return [lifeRows(lines)];
  const { node, open } = traceBox(controls.devTrace.trace);
  return [lifeRows(lines, open), node];
}
/** A record image has no substitute when its producer has not supplied one. */

// ---- Menus ----
const sheets = {
  async people() {
    const labels = controls.people;
    const records = new Map();
    const household = new Set(
      (me.card.home?.members ?? []).map((p) => p.personId),
    );
    for (const person of [
      ...(me.card.home?.members ?? []),
      ...(me.scene?.people ?? []),
      // Everyone you know, not only the card's closest page.
      ...(me.card.known ?? me.card.ties),
    ]) {
      if (person.personId === me.id) continue;
      const prior = records.get(person.personId) ?? {};
      records.set(person.personId, {
        ...prior,
        ...person,
        // The groups each record puts them in (the card view's), joined.
        groups: [
          ...new Set([...(prior.groups ?? []), ...(person.groups ?? [])]),
        ],
      });
    }
    // Closest first within each group (the roster keeps this order).
    const level = new Map(
      (me.card.known ?? me.card.ties).map((t) => [t.personId, t.level]),
    );
    return peopleScreen({
      people: [...records.values()].sort(
        (a, b) =>
          (level.get(b.personId) ?? -Infinity) -
          (level.get(a.personId) ?? -Infinity),
      ),
      household,
      labels,
      card: (person, stillWanted, openOther) =>
        personCardNode(person, stillWanted, openOther),
    });
  },
  /**
   * You, as the owner approved it on Nov 7 (item 53; the mock's you-ol-g): your
   * name and role over a bust, "Who I am" and "What I'm like" in the first
   * person from your own records, and the people you're closest to as names
   * that open their cards. "What people say about me" waits for a record of
   * what people say about a person (stopgap in the PR body).
   */
  async who() {
    const c = me.card;
    const labels = controls.who ?? {};
    const known = await api(
      `/api/known?${new URLSearchParams({ id: me.id, other: me.id })}`,
    ).catch(() => ({ summary: [] }));
    const strengthWord = { strong: labels.strong, mild: labels.mild };
    const peopleLine = peopleSentence(
      (c.home?.members ?? []).map((member) => ({
        name: member.name,
        relation: member.relation,
        onOpen: () => {
          closeSheet();
          showPerson(member);
        },
      })),
    );
    const role = c.job
      ? [c.job.title, c.job.employer].filter(Boolean).join(", ")
      : `${labels.age} ${c.age}`;
    return [
      stripScreen({
        name: c.name,
        role,
        face: c.face ?? null,
        columns: [
          [
            ...(known.summary?.length
              ? [stripSection(1, labels.whoIAm, dotRows(known.summary))]
              : []),
            // Where the player places themselves politically: the views engine's own label.
            ...(c.view
              ? [stripSection(2, labels.views, introText(leanWord(c.view)))]
              : []),
            ...(c.traitLines?.length
              ? [
                  stripSection(
                    2,
                    labels.whatImLike,
                    perkList(
                      c.traitLines.map((row) => ({
                        name: row.label,
                        strength: strengthWord[row.strength],
                      })),
                    ),
                  ),
                ]
              : []),
          ],
          [
            ...(peopleLine
              ? [stripSection(3, labels.myPeople, peopleLine)]
              : []),
          ],
        ],
      }),
    ];
  },
  async money() {
    const [bank, campaigns] = await Promise.all([
      api(`/api/bank?id=${encodeURIComponent(me.id)}`),
      api(`/api/campaign?id=${encodeURIComponent(me.id)}`),
    ]);
    const labels = controls.money;
    // Whole dollars, so the figures agree with the Campaign page to the
    // dollar; only a home's worth, an estimate, is rounded further.
    const dollars = (minor) =>
      moneyWords(Math.round(minor / 100) * 100).replace(/\.00$/, "");
    const debtName = (kind) => labels.debtKinds[kind] ?? words(kind);
    // What was paid out in the month just closed, one row for each thing by
    // its worded label, with what was left unpaid beside it.
    const out = new Map();
    const note = (label, paid, asked) => {
      const row = out.get(label) ?? { paid: 0, short: 0 };
      out.set(label, {
        paid: row.paid + paid,
        short: row.short + Math.max(0, asked - paid),
      });
    };
    for (const line of bank?.spending ?? [])
      note(
        labels.reasons[line.reasonKey] ??
          words(line.reasonKey.split(".").pop()),
        line.paidMinor,
        line.requestedMinor,
      );
    for (const payment of bank?.loanPayments ?? [])
      if (payment.date.slice(0, 7) === bank.closedMonth)
        note(labels.loanPayments, payment.paidMinor, payment.dueMinor);
    const budget = [
      ...(bank?.earners ?? []).map((earner) => ({
        label: earner.you ? earner.payer : `${earner.name} · ${earner.payer}`,
        value: dollars(earner.takeHomeMinor),
        income: true,
      })),
      ...[...out].map(([label, row]) => ({
        label,
        value: row.short
          ? `${dollars(row.paid)} · ${dollars(row.short)} ${labels.unpaid}`
          : dollars(row.paid),
      })),
    ];
    const debts = (bank?.debts ?? []).map((debt) => ({
      label: debtName(debt.kind),
      value:
        debt.pastDueMinor > 0
          ? `${dollars(debt.owedMinor)} · ${dollars(debt.pastDueMinor)} ${labels.pastDue}`
          : dollars(debt.owedMinor),
    }));
    const tenure = bank?.home.tenure;
    const homeAmount =
      tenure === "own" ? bank.home.valueMinor : bank?.home.rentMinor;
    const row = campaigns?.campaigns?.[0];
    const give = async (amountMinor) => {
      await post(
        `/api/campaign/act?${new URLSearchParams({ filingId: row.filing.id, kind: "contribute", amountMinor })}`,
      );
      await renderCard();
      await openSheet("money");
    };
    const household = dollars(bank?.cash.nowMinor ?? me.card.liquidMinor);
    // What the candidate can put in is their own money, not the household's:
    // the buttons gray out on it, so it is shown beside them when the two differ.
    const own = row && dollars(row.prices.ownMinor);
    const ownWords =
      row && controls.campaignBoard.have.replace("{amount}", own);
    return [
      moneyScreen({
        labels,
        account: {
          title: bank?.name ?? labels.cash,
          figure: household,
        },
        budget,
        debts,
        job: bank?.job && {
          title: bank.job.title,
          note: bank.job.employer,
          picture: bank.job.picture,
        },
        home: bank && {
          title: bank.shared ? labels.ourHome : labels.myHome,
          note: [
            tenure === "own"
              ? labels.owned
              : tenure
                ? labels.rented
                : undefined,
            homeAmount
              ? tenure === "own"
                ? roundedMoney(homeAmount)
                : `${dollars(homeAmount)} ${labels.monthly}`
              : undefined,
          ]
            .filter(Boolean)
            .join(" · "),
          picture: bank.home.picture,
        },
        campaign: row && {
          title: row.contest
            ? labels.forOffice
                .replace("{name}", me.card.name)
                .replace("{office}", row.contest.title)
            : me.card.name,
          figure: dollars(row.prices.cashMinor),
          picture: bank?.campaignPicture,
          books: [
            {
              label: labels.raised,
              value: dollars(row.campaign.raisedMinor),
            },
            {
              label: labels.spent,
              value: dollars(row.campaign.spentMinor),
            },
          ],
          spending: Object.entries(row.campaign.spentByKind ?? {})
            // Under half a dollar would print as nothing spent.
            .filter(([, minor]) => minor >= 50)
            .sort((a, b) => b[1] - a[1])
            .map(([kind, minor]) => ({
              label: controls.campaignActs[kind] ?? words(kind),
              value: dollars(minor),
            })),
          donors: row.donors.shown.map((donor) => ({
            face: donor.face,
            name: donor.name,
            figure: dollars(donor.minor),
            onOpen: () => {
              closeSheet();
              showPerson({ personId: donor.personId });
            },
          })),
          others: row.donors.others
            ? (row.donors.others === 1 ? labels.otherOne : labels.others)
                .replace("{n}", row.donors.others)
                .replace("{sum}", dollars(row.donors.othersMinor))
            : "",
          steps: labels.contributeSteps.map((minor) => ({
            text: dollars(minor),
            disabled: minor > row.prices.ownMinor,
            why: ownWords,
            onclick: () => give(minor),
          })),
          own: own === household ? null : ownWords,
          contributed: row.donors.ownMinor
            ? dollars(row.donors.ownMinor)
            : null,
          ask: () => openSheet("campaign"),
        },
        findJob: () => openSheet("jobs"),
      }),
    ];
  },
  async jobs() {
    // On framed plates: your job with its workplace's
    // painting, its title in the name type, pay and hours; beside it the work
    // and school of your life as sentences, from the one history every
    // card reads. Never a scroll.
    const labels = controls.jobs;
    const job = me.card.job;
    const life = await ownHistory();
    const worked = life.filter((h) => h.kind === "work" || h.kind === "school");
    const work = stripSection(
      1,
      labels.work,
      ...(job
        ? [
            ...(job.presentation?.imageUrl
              ? [
                  pictureFrame({
                    src: job.presentation.imageUrl,
                    className: "job-picture",
                  }),
                ]
              : []),
            heading(job.title, "h3"),
            ...(job.employer ? [prose(job.employer, "job-employer")] : []),
            row(
              labels.pay,
              job.hourlyMinor == null
                ? `${moneyWords(job.wageDailyMinor)} ${labels.daily}`
                : `${moneyWords(job.hourlyMinor)} ${labels.hourly}`,
            ),
            ...(job.week
              ? [
                  row(
                    labels.hours,
                    labels.weekHours
                      .replace(
                        "{hours}",
                        String(Math.round(job.week.weeklyMinutes / 60)),
                      )
                      .replace("{from}", timeWords(job.week.startMinute))
                      .replace("{to}", timeWords(job.week.endMinute)),
                  ),
                ]
              : []),
            // Leaving is the holder's own press. A post held by office, or a
            // business you own, has its own way out and shows no button.
            ...(job.leave === null
              ? [
                  (() => {
                    const leave = makeButton({
                      textContent: labels.leaveJob,
                    });
                    leave.dataset.testid = "leave-job";
                    leave.addEventListener("click", async () => {
                      await post("/api/job/leave");
                      await renderCard();
                      openSheet("jobs");
                    });
                    return leave;
                  })(),
                ]
              : []),
          ]
        : [prose(labels.noJob, "record-empty")]),
    );
    work.classList.add("job-plate");
    // What an employer has offered the player: who made it, and their answer.
    const answer = (offerId, take, textContent, testid) => {
      const button = makeButton({ textContent });
      button.dataset.testid = testid;
      button.addEventListener("click", async () => {
        await post(`/api/job/answer?${new URLSearchParams({ offerId, take })}`);
        await refresh();
        await renderCard();
        openSheet("jobs");
      });
      return button;
    };
    const offers = job ? [] : await api("/api/job/offers");
    const offered = offers.map((offer) =>
      stripSection(
        1,
        labels.offer,
        heading(offer.title, "h3"),
        ...(offer.employer ? [prose(offer.employer, "job-employer")] : []),
        row(labels.pay, `${moneyWords(offer.hourlyMinor)} ${labels.hourly}`),
        factRow(
          termLabel(labels.from),
          nameLink(offer.from.name, () => {
            closeSheet();
            showPerson({ personId: offer.from.personId });
          }),
        ),
        row(labels.answerBy, dateWords(offer.deadline, { year: today() })),
        buttonRow(
          answer(offer.offerId, "1", labels.take, "take-job"),
          answer(offer.offerId, "0", labels.turnDown, "turn-down-job"),
        ),
      ),
    );
    // The jobs open in town, from the position records; shown to a person with no job.
    const { openings } = job
      ? { openings: [] }
      : await api(`/api/openings?id=${encodeURIComponent(me.id)}`);
    return [
      ownStrip([
        [
          work,
          ...offered,
          ...(job
            ? []
            : [
                stripSection(
                  1,
                  labels.openings,
                  ...(openings.length
                    ? openings.flatMap((o) => [
                        heading(o.title, "h3"),
                        ...(o.employer
                          ? [prose(o.employer, "job-employer")]
                          : []),
                        row(
                          labels.pay,
                          `${moneyWords(o.hourlyMinor)} ${labels.hourly}`,
                        ),
                        ...(o.ask
                          ? [
                              (() => {
                                const ask = makeButton({
                                  textContent: o.ask.text,
                                });
                                ask.dataset.testid = "ask-about-opening";
                                ask.addEventListener("click", () =>
                                  talkTo(o.ask.otherId, undefined, {
                                    on: "ask",
                                    about: o.recordId,
                                  }),
                                );
                                return ask;
                              })(),
                            ]
                          : []),
                        (() => {
                          const apply = makeButton({
                            textContent: o.applied
                              ? labels.applied
                              : labels.apply,
                          });
                          apply.dataset.testid = "apply-for-opening";
                          apply.disabled = o.applied;
                          apply.addEventListener("click", async () => {
                            await post(
                              `/api/job/apply?${new URLSearchParams({ position: o.recordId })}`,
                            );
                            openSheet("jobs");
                          });
                          return apply;
                        })(),
                      ])
                    : [prose(labels.noOpenings, "record-empty")]),
                ),
              ]),
        ],
        worked.length
          ? [stripSection(2, labels.workAndSchool, ...lifeSection(worked))]
          : [],
      ]),
    ];
  },
  // Your own life in dated rows, the same rows a person's card shows of anyone you open.
  async history() {
    const life = await ownHistory();
    return [
      ownStrip([
        [stripSection(1, controls.titles.history, ...lifeSection(life))],
      ]),
    ];
  },
  async journal() {
    return journalScreen(controls.journal);
  },
  async handoff() {
    const people = [
      ...(me.card.home?.members ?? []).map((m) => ({
        id: m.personId,
        name: m.name,
        why: m.relation ?? "home",
        alive: m.alive,
      })),
      ...me.card.ties.map((t) => ({
        id: t.personId,
        name: t.name,
        why: t.relation ?? t.kind,
        alive: t.alive,
      })),
    ]
      // Only the living can be carried on as.
      .filter((p) => p.alive !== false)
      .filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i);
    // The one who died heads the list of each living person they can carry on as; a name
    // opens that person's card, and Play opens that life.
    let request = 0;
    return rosterScreen({
      title: `${me.card.name} †`,
      className: "handoff",
      groups: [
        {
          entries: people.map((p) => ({
            key: p.id,
            label: p.name,
            aside: p.why,
          })),
        },
      ],
      render: async (entry) => {
        const mine = ++request;
        const built = await personCardNode(
          { personId: entry.key, name: entry.label },
          () => mine === request,
        );
        const play = makeButton({
          className: "action primary",
          textContent: controls.handoff.play,
        });
        play.addEventListener("click", () => playAs(entry.key));
        return [...(built ? [built.node] : []), buttonRow(play)];
      },
    });
  },
  // How the place is doing (owner, Nov 5, ruling 23: "Keep it, call it Metrics"): plain numbers,
  // this year beside last, no charts. Every figure is the record's; the words are control names.
  async metrics() {
    const view = await api("/api/metrics");
    const screen = metricsScreen({
      sections: view.sections,
      words: controls.metrics,
      title: controls.titles.metrics,
    });
    // Views registered from their own files (ui/dev-views.mjs, slot "metrics"), under the board.
    const devViews = devModeOn()
      ? await devViewNodes("metrics", {
          refresh: () => openSheet("metrics"),
        })
      : [];
    return [...screen, ...(devViews.length ? [devPanelsRow(...devViews)] : [])];
  },
  async budgets() {
    const view = await api(`/api/budget?id=${encodeURIComponent(me.id)}`);
    const labels = controls.politics;
    // The town's own books open first: the government the budget view names as the town's
    // (its city, or the county that runs a town with no city government).
    const town = view.governments.find(
      (g) => g.id === view.townGovernmentId && g.latest,
    );
    const chosen =
      view.governments.find((g) => g.id === budgetGovernment) ?? town;
    const gov = chosen ?? view.governments[0];
    const tabs = tabBar({
      attr: "gov",
      active: gov?.id,
      tabs: view.governments
        .filter((g) => g.latest)
        .map((g) => ({
          key: g.id,
          label: g.name,
          onSelect: () => {
            budgetGovernment = g.id;
            budgetLine = undefined;
            void openSheet("budgets");
          },
        })),
    });
    if (!gov?.latest) return [stripBoard({ tabs, columns: [[]] })];
    const latest = gov.latest;
    // The executive steps a spending line's priority up or down.
    const steps = (record) => {
      // A step is a tenth of the line, so it is felt in a village's books and a state's; a line too
      // small to have a tenth has no step.
      const step = Math.round(record.minor / 10);
      return gov.youAreExecutive && step
        ? [
            [labels.decrease, -1],
            [labels.increase, 1],
          ].map(([name, sign]) => ({
            glyph: sign > 0 ? "+" : "−",
            title: name,
            label: `${name} ${record.name ?? record.line}`,
            onClick: async () => {
              await post(
                `/api/budget/priority?${new URLSearchParams({ governmentId: gov.id, line: record.line, change: String((gov.priorities?.changes?.[record.line] ?? 0) + sign * step) })}`,
              );
              await openSheet("budgets");
            },
          }))
        : [];
    };
    // The approved Budgets screen (owner, Nov 7, item 56; the mock's bud-strips): the
    // governments as tabs, the fiscal year typed at the right, the departments, the open
    // department as a typed page, the town's money, and who wrote it. The game keeps
    // budget lines by category rather than departments, so each spending line is a
    // department; Last year comes from the government's previous budget; "Asked" is the line
    // before this year's budget bill (lineBeforeBill); the executive's bust is the offices
    // record's chief executive; a department's head is the executive's appointee for its line
    // (budget.ts headsOf).
    const words = controls.budgetStrips;
    const books = gov.books;
    const prior = gov.prior;
    const lastOf = (lines, key) => lines?.find((r) => r.line === key)?.minor;
    // A line the government spends nothing on is not listed (P29): a budget
    // reads like a real one. The line open stays, so a pick always shows.
    const spending = latest.spending.filter((r) => r.minor !== 0);
    const opened =
      spending.find((r) => r.line === budgetLine) ??
      latest.spending.find((r) => r.line === budgetLine) ??
      spending[0] ??
      latest.spending[0];
    // "Since last year ... up by ..." from the record's own change, set beside last year's
    // figure (Nation's budgetView: changeMinor, changePct); never computed here. No little
    // chart (owner, Nov 5: data, never charts).
    const pctFormat = new Intl.NumberFormat("en-US", {
      style: "percent",
      maximumFractionDigits: 1,
    });
    const sinceLast = (record, { short = false } = {}) => {
      if (record?.changeMinor === undefined || record.changeMinor === null)
        return [];
      const how =
        record.changeMinor === 0
          ? controls.bill.unchanged
          : (record.changeMinor > 0
              ? controls.bill.increased
              : controls.bill.decreased
            )
              .replace("{amount}", roundedMoney(Math.abs(record.changeMinor)))
              // A total's row is the amount alone; a line's carries its share too.
              .replace(
                short ? " ({pct})" : "{pct}",
                short
                  ? ""
                  : pctFormat.format(Math.abs(record.changePct ?? 0) / 100),
              );
      return [typedRow(controls.bill.sinceLastYear, how)];
    };
    // What the executive has set to add to or cut from the line, as a signed amount.
    const changeWords = (minor) =>
      minor === 0
        ? controls.bill.unchanged
        : `${minor > 0 ? "+" : "−"}${roundedMoney(Math.abs(minor))}`;
    // Last year is a row of its own with the figure on the same line, never a note under.
    const lastYear = (minor) =>
      minor === undefined
        ? []
        : [typedRow(controls.bill.lastYear, roundedMoney(minor))];
    // A government whose books list no spending line has no department to open (opened is undefined).
    const stepButtons = (opened ? steps(opened) : []).map((step) => {
      const button = makeButton({
        className: "action small",
        textContent: step.glyph,
        title: step.title,
      });
      button.setAttribute("aria-label", step.label);
      button.onclick = async () => {
        button.disabled = true;
        try {
          await step.onClick();
        } finally {
          button.disabled = false;
        }
      };
      return button;
    });
    const balance = latest.balanceMinor;
    return [
      stripBoard({
        tabs,
        fiscal: `${words.fiscalYear} ${latest.fiscalYear}`,
        columns: stackRight([
          [
            stripSection(
              1,
              words.departments,
              pager({
                items: spending.map((r) =>
                  departmentRow({
                    name: r.name ?? r.line,
                    amount: roundedMoney(r.minor),
                    head: r.head,
                    selected: r.line === opened?.line,
                    onSelect: () => {
                      budgetLine = r.line;
                      void openSheet("budgets");
                    },
                  }),
                ),
                render: (node) => node,
                rows: Math.max(4, Math.floor((viewHeight() - 380) / 56)),
                columns: 1,
                rowHeight: 52,
                gap: 2,
                growRows: true,
                wholeRows: true,
                className: "bsdepts",
              }),
            ),
          ],
          ...(opened
            ? [
                [
                  stripSection(
                    2,
                    opened.name ?? opened.line,
                    typedRow(
                      opened.name ?? opened.line,
                      roundedMoney(opened.minor),
                    ),
                    ...lastYear(lastOf(prior?.spending, opened.line)),
                    ...sinceLast(opened),
                    ...(opened.askedMinor !== undefined
                      ? [typedRow(words.asked, roundedMoney(opened.askedMinor))]
                      : []),
                    ...(gov.youAreExecutive
                      ? [
                          typedRow(
                            words.myChange,
                            changeWords(
                              gov.priorities?.changes?.[opened.line] ?? 0,
                            ),
                          ),
                        ]
                      : []),
                    ...(stepButtons.length ? [buttonRow(...stepButtons)] : []),
                  ),
                ],
              ]
            : []),
          [
            stripSection(
              3,
              gov.name,
              // The one who wrote it stands beside the town's money, unless that is the player, whose page this is to set.
              rowsBeside(
                [
                  typedRow(words.comingIn, roundedMoney(latest.revenueMinor)),
                  ...lastYear(prior?.revenueMinor),
                  ...sinceLast(latest.totals?.revenue, { short: true }),
                  typedRow(words.goingOut, roundedMoney(latest.spendingMinor)),
                  ...lastYear(prior?.spendingMinor),
                  ...sinceLast(latest.totals?.spending, { short: true }),
                  typedRow(
                    words.balance,
                    `${roundedMoney(Math.abs(balance))} ${balance < 0 ? words.short : words.ahead}`,
                  ),
                  ...sinceLast(latest.totals?.balance, { short: true }),
                  ...(books
                    ? [typedRow(words.savings, roundedMoney(books.cashMinor))]
                    : []),
                ],
                gov.executive?.title && !gov.youAreExecutive
                  ? personCard(
                      {
                        face: gov.executive.face,
                        name: gov.executive.name,
                        party: gov.executive.party,
                        line: gov.executive.title,
                        onOpen: () =>
                          showPerson({ personId: gov.executive.cardId }),
                      },
                      { layout: "leader" },
                    )
                  : null,
              ),
            ),
            // Who wrote it is the body on the adoption record (a budget the body voted); an opening
            // or carried budget has no named author, so nothing stands in for one.
            ...(latest.adoptedOn && latest.adoptedBy?.tallies?.[0]?.title
              ? [
                  stripSection(
                    5,
                    words.whoWrote,
                    typedRow(
                      words.adoptedBy,
                      latest.adoptedBy.tallies[0].title,
                    ),
                    typedRow(labels.adopted, dateWords(latest.adoptedOn)),
                  ),
                ]
              : []),
          ],
        ]),
      }),
    ];
  },
  async calendar() {
    const {
      controller: { signal },
      hidden,
    } = calendarLife;
    const { date: recordDate, items } = await api(
      `/api/calendar?id=${encodeURIComponent(me.id)}`,
      "GET",
      signal,
    );
    signal.throwIfAborted();
    const worldDate =
      clockAt?.date > recordDate
        ? (await api("/api/title", "GET", signal)).life?.packet?.at?.date
        : undefined;
    signal.throwIfAborted();
    const date = worldDate && worldDate > recordDate ? worldDate : recordDate;
    const labels = controls.calendar;
    return [
      calendarScreen({
        date,
        items,
        hidden,
        labels: { ...labels, fileForIt: controls.localRaces.fileForIt },
        held: packet?.kind === "stop",
        onFile: ({ contestId, filedWith }) => openFiling(filedWith, contestId),
        onAdvance: (day) => {
          if (signal.aborted || busy || packet?.kind === "stop") return;
          closeSheet();
          return act(`/api/advance?mode=calendar&date=${day}`, signal);
        },
        onAttend: async ({ officeId, date: day }, attend) =>
          (
            await post(
              `/api/meeting/attend?${new URLSearchParams({ officeId, date: day, attend: String(attend) })}`,
            )
          ).items,
      }),
      devRunPanel({ labels: controls.devRun, onDone: () => refresh() }),
      ...(devModeOn()
        ? [
            await devScenePanel({
              labels: controls.devScene,
              wordOf: keyWords,
              onDone: () => refresh(),
            }),
          ]
        : []),
      ...(devModeOn()
        ? [
            await devCampaignPanel({
              labels: controls.devCampaign,
              onDone: () => refresh(),
            }),
          ].filter(Boolean)
        : []),
      // Views registered from their own files (ui/dev-views.mjs, slot "calendar").
      ...(devModeOn()
        ? await devViewNodes("calendar", {
            onDone: () => refresh(),
            dateWords: controls.datePicker,
          })
        : []),
    ];
  },
  async news() {
    const labels = controls.news;
    // One feed, what you heard, newest first: News and the toast read the
    // news engine's same stories through storyHeadline.
    const { stories } = await nightsNews(me.id);
    if (newsFor !== me.id) {
      newsFor = me.id;
      newsOrder = [];
      newsTab = null;
      newsSeen = new Set();
      newsShowing = null;
    }
    const outlets = new Map();
    // The player's own outlets have a tab from the first day, before they print.
    for (const paper of await api(
      `/api/news/home?id=${encodeURIComponent(me.id)}`,
    ))
      outlets.set(paper.id, { ...paper, stories: [] });
    for (const story of stories) {
      const outlet = story.outlet ?? {
        id: "news",
        name: labels.desk,
        layout: "broadsheet",
      };
      const key = outlet.id ?? outlet.name;
      if (!outlets.has(key)) outlets.set(key, { ...outlet, stories: [] });
      outlets.get(key).stories.push(story);
    }
    // A place with no press of its own opens on the desk of stories no outlet
    // printed, there every day.
    if (
      ![...outlets.values()].some((outlet) => outlet.home) &&
      !outlets.has("news")
    )
      outlets.set("news", {
        id: "news",
        name: labels.desk,
        layout: "broadsheet",
        stories: [],
      });
    // One tab order, whatever came in last (play-nov8-news-opens-on-a-different-paper-each-time):
    // the player's own paper first (an outlet of the place they live in), then the
    // desk of stories no outlet printed (there from day one), the other papers by
    // name, the Nation's last; which tab it opens on is ui/news-open.mjs.
    const rank = (outlet) =>
      outlet.home || outlet.stories.some((st) => st.outlet?.home)
        ? 0
        : outlet.id === "news"
          ? 1
          : outlet.id === "nation"
            ? 3
            : 2;
    // Tabs News showed before keep their places; new ones follow by rank.
    const placeOf = (key) => {
      const at = newsOrder.indexOf(key);
      return at < 0 ? newsOrder.length : at;
    };
    const ordered = new Map(
      [...outlets].sort(
        ([keyA, a], [keyB, b]) =>
          placeOf(keyA) - placeOf(keyB) ||
          rank(a) - rank(b) ||
          // The player's own outlets keep the order the press record gives them.
          (rank(a) ? String(a.name).localeCompare(String(b.name)) : 0),
      ),
    );
    newsOrder = [
      ...newsOrder,
      ...[...ordered.keys()].filter((key) => !newsOrder.includes(key)),
    ];
    // News opens on the last tab chosen if it has something new, else the
    // followed outlet with the newest unread story, else the home paper.
    const read = (key) => {
      for (const story of ordered.get(key)?.stories ?? [])
        newsSeen.add(story.id);
    };
    // The toast's Open: that story's paper, and the story itself, shown first.
    let openStoryId;
    if (newsOpening) {
      const outlet = newsOpening.outlet;
      const key = outlet?.id ?? outlet?.name ?? "news";
      if (ordered.has(key)) {
        newsShowing = key;
        openStoryId = newsOpening.id;
      }
      newsOpening = null;
    }
    const opening =
      newsShowing && ordered.has(newsShowing)
        ? newsShowing
        : openingTab(ordered, newsTab, newsSeen);
    newsShowing = opening;
    read(opening);
    const follows = await api(
      `/api/news/follows?id=${encodeURIComponent(me.id)}`,
    );
    return [
      newsBoard({
        outlets: ordered,
        chosenKey: opening,
        chosenStoryId: openStoryId,
        followsAny: follows.any,
        followed: new Map(follows.outlets.map((o) => [o.id, o.follows])),
        onFollow: async (key, on) => {
          newsShowing = key;
          await post(
            `/api/news/follow?id=${encodeURIComponent(me.id)}&outlet=${encodeURIComponent(key)}&on=${on ? 1 : 0}`,
          );
          await refresh();
        },
        onChoose: (key) => {
          newsTab = key;
          newsShowing = key;
          read(key);
        },
        labels,
        date: today(),
        headlineOf: storyHeadline,
        photoOf: storyPhoto,
        // Another state's law opens its roll call (play-states-screen-opens-any-state).
        actionOf: (story) =>
          story.kind === "nation.law"
            ? makeButton({
                className: "action",
                textContent: controls.politics.rollCallOpen ?? "",
                onclick: () => showRollCall(story.id),
              })
            : null,
      }),
    ];
  },
  // The Guide as an encyclopedia page (owner, Oct 29: every menu like
  // Government, never blocks of text): the terms as cards on a plate, paged
  // two across, and the chosen term's article beside them; the search narrows
  // the cards as it is typed.
  async guide() {
    const [terms, views] = await Promise.all([
      api("/api/guide?q="),
      Promise.all(
        ["local", "state", "federal"].map((level) =>
          api(
            "/api/government/bodies?" +
              new URLSearchParams({ id: me.id, level }),
          ),
        ),
      ),
    ]);
    const room = views[0].legislative[0]?.picture ?? null;
    return guideScreen({
      terms,
      labels: controls.guide,
      query: guideQuery,
      chosen: guideKey,
      room,
      place: me.placeName,
      holder: (term) => guideHolder(views, term),
      learned: (key) => learned.has(key),
      onChoose: (key) => {
        guideKey = key;
      },
      onSearch: async (text) => {
        guideQuery = text;
        const found = await api(`/api/guide?q=${encodeURIComponent(text)}`);
        // A slower answer to an older query never replaces a newer one.
        return text === guideQuery ? found : null;
      },
      onLearned: learnTerm,
    });
  },
  /** The title's Patch notes (ui/patch-notes-screen.mjs), from the release file alone. */
  async patchNotes() {
    const { releases } = await api("/api/patch-notes");
    return patchNotesScreen({
      builds: releases.map((r) => {
        // The release file says "Released November 8, 2026."; the list shows the day.
        const day = new Date(
          `${String(r.released ?? "")
            .replace(/^Released\s+/i, "")
            .replace(/\.$/, "")} 12:00 UTC`,
        );
        return {
          name: r.version,
          when: Number.isNaN(day.getTime())
            ? ""
            : dateWords(day.toISOString().slice(0, 10), { year: false }),
          // The drawn order of headings; any other keeps the file's place after them.
          groups: [...(r.groups ?? [])].sort(byDrawnHeading).map((group) => ({
            heading: group.heading,
            notes: group.notes.map((note) => note.headline),
          })),
        };
      }),
    });
  },
  /**
   * The title's Saved games (ui/saves-screen.mjs): every saved life, to play or delete.
   * Deleting the last one goes back to the title, which then has no Saved games button.
   */
  async saves() {
    await controlsReady;
    return savesScreen({
      labels: controls.saves,
      lives: titleSaves.map((life) => ({
        name: life.name,
        face: life.face,
        role: life.office,
        picture: life.backdrop?.url,
        place: life.placeName,
        date: dateWords(life.date),
        onPlay: () => {
          closeSheet();
          void continueLife(life);
        },
        onDelete: async () => {
          await post(
            `/api/saves/delete?save=${encodeURIComponent(life.saveId)}`,
          );
          await refreshTitle();
          if (titleSaves.length) void openSheet("saves");
          else closeSheet();
        },
      })),
      onNew: () => {
        closeSheet();
        $("new-life").click();
      },
    });
  },
  /**
   * Options (ui/options-screen.mjs): how the game looks and reads, then, in a life, which
   * scenes may stop the day, the Guide's underlines, Save now and Quit to title. Color-blind
   * colors and less motion are each one global setting.
   */
  async options() {
    await controlsReady;
    const labels = controls.options;
    const inLife = $("front").hidden && Boolean(me);
    const row = (label, spec, words = labels) => ({
      label,
      control: onOffToggle({ ...spec, labels: words }),
    });
    const display = [
      row(labels.colorBlind, {
        attr: "palette",
        testid: "options-color-blind",
        on: colorBlindOn,
        set: setColorBlind,
      }),
    ];
    if (document.fullscreenEnabled)
      display.push(
        row(labels.fullScreen, {
          attr: "full",
          testid: "options-fullscreen",
          on: () => Boolean(document.fullscreenElement),
          set: async (wanted) => {
            try {
              if (wanted) await document.documentElement.requestFullscreen();
              else if (document.fullscreenElement)
                await document.exitFullscreen();
            } catch {
              // The browser refused; the toggle shows the state it is in.
            }
          },
        }),
      );
    display.push(
      row(labels.lessMotion, {
        attr: "motion",
        testid: "options-less-motion",
        on: lessMotionOn,
        set: setLessMotion,
      }),
    );
    const dates = row(
      labels.dates,
      {
        attr: "dates",
        testid: "options-dates",
        on: () => !numericDatesOn(),
        set: async (long) => {
          await setDateStyle(!long);
          if (inLife) await refresh();
        },
      },
      { on: labels.dateLong, off: labels.dateShort },
    );
    const devMode = row(labels.devMode, {
      attr: "dev",
      testid: "options-dev-mode",
      on: devModeOn,
      set: setDevMode,
    });
    const action = (text, testid, onclick, lit) => {
      const node = makeButton({
        className: lit ? "action primary" : "action",
        textContent: text,
        onclick,
      });
      node.dataset.testid = testid;
      return node;
    };
    const done = action(labels.done, "options-done", closeSheet, true);
    if (!inLife)
      return optionsScreen({
        panels: [{ rows: display }, { rows: [dates, devMode] }],
        done,
      });
    // Which kinds of scene may stop the day: the director's own record of the
    // player's setting (/api/scene-filter), one On/Off per group of kinds.
    const filter = await api(
      `/api/scene-filter?id=${encodeURIComponent(me.id)}`,
    );
    const groups = new Map();
    for (const [kind, group] of Object.entries(filter.groups ?? {}))
      if (group && labels.sceneGroups[group])
        groups.set(group, [...(groups.get(group) ?? []), kind]);
    let allowed = new Set(filter.allowed ?? filter.kinds ?? []);
    // The drawn order: the order the words are listed in.
    const order = Object.keys(labels.sceneGroups).filter((g) => groups.has(g));
    const stopping = order
      .map((g) => [g, groups.get(g)])
      .map(([group, kinds]) =>
        row(labels.sceneGroups[group], {
          attr: "stop",
          testid: `options-stop-${group}`,
          on: () => kinds.every((kind) => allowed.has(kind)),
          set: async (wanted) => {
            for (const kind of kinds) {
              if (wanted) allowed.add(kind);
              else allowed.delete(kind);
            }
            const every = allowed.size === filter.kinds.length;
            const saved = await post(
              `/api/scene-filter?id=${encodeURIComponent(me.id)}&kinds=${every ? "all" : [...allowed].join(",")}`,
            );
            allowed = new Set(saved.allowed ?? saved.kinds);
          },
        }),
      );
    const saveNow = action(labels.saveNow, "options-save-now", async () => {
      saveNow.disabled = true;
      try {
        await post("/api/saves/now");
      } finally {
        saveNow.disabled = false;
      }
    });
    return optionsScreen({
      panels: [
        { title: labels.display, rows: [...display, dates] },
        { title: labels.interruptions, rows: stopping },
        { rows: [devMode] },
        {
          rows: [
            {
              label: labels.underlines,
              control: action(
                labels.underlineAgain,
                "options-underline",
                resetLearned,
              ),
            },
          ],
        },
      ],
      buttons: [
        saveNow,
        action(labels.quitToTitle, "quit-to-title", () =>
          window.location.reload(),
        ),
      ],
      done,
    });
  },
  async travel() {
    const [places, government] = await Promise.all([
      api(`/api/goto?id=${encodeURIComponent(me.id)}`),
      api(`/api/government?id=${encodeURIComponent(me.id)}`),
    ]);
    const labels = controls.travel;
    // The offices that take your filings: one card each.
    const byOffice = new Map();
    for (const c of government.contests) {
      const filedWith = c.filingOffice.filedWith;
      const name = c.filingOffice.said;
      // A town's or county's own clerk is named for the place ("City or town
      // clerk, Point Pleasant"); a state's or the nation's office already is.
      const title =
        c.contest.family === "municipalOffice"
          ? labels.counterTitle
              .replace("{office}", name)
              .replace("{town}", me.placeName.split(",")[0])
          : name;
      if (!byOffice.has(name))
        byOffice.set(name, {
          name: title,
          filedWith,
          filing: true,
          offices: new Set(),
        });
      byOffice.get(name).offices.add(filedWith);
    }
    const counters = await Promise.all(
      [...byOffice.values()].map(async (office) => ({
        ...office,
        presentation: {
          imageUrl: (
            await api(
              `/api/goto/counter-picture?filedWith=${encodeURIComponent(office.filedWith)}`,
            )
          ).url,
        },
      })),
    );
    const destinations = [...counters, ...places];
    // What you can do at a place is the core's own offers for it: bare action names.
    const doHere = (p) =>
      p.filing
        ? []
        : [
            // Why you may go: your party's office.
            ...p.reasons
              .filter((r) => r.kind === "member")
              .map(() => labels.memberHere ?? ""),
            ...p.reasons
              .filter((r) => r.kind === "action")
              .map((r) => controls.actions?.[r.recordId] ?? ""),
          ].filter(Boolean);
    const town = me.placeName.split(",")[0];
    const groupOf = (p) => (p.filing ? labels.groupFiling : town);
    // A place's detail loads when it is chosen: an office keeps its clerk's hours.
    const detailOf = (p) => async () => {
      const hours = p.filing
        ? await api(
            `/api/filing/hours?filedWith=${encodeURIComponent(p.filedWith)}`,
          )
        : {};
      const opensLine = hours.opens
        ? labels.opensAt
            .replace("{day}", dateWords(hours.opens.date, { weekday: true }))
            .replace("{time}", timeWords(hours.opens.minuteOfDay))
        : "";
      const people = new Map();
      for (const person of [...(p.known ?? []), ...(p.present ?? [])])
        people.set(person.personId, person);
      const open = p.filing
        ? opensLine || labels.filing
        : p.presentCount
          ? labels.open
          : labels.closed;
      return {
        status: open,
        minutes: p.tripMinutes,
        people: [...people.values()],
        does: doHere(p),
      };
    };
    // Out at a place, the way home comes first.
    const home = await api("/api/goto/home");
    return travelScreen({
      labels,
      onPerson: (personId) => {
        closeSheet();
        showPerson({ personId });
      },
      entries: [
        ...(home.away
          ? [
              {
                group: town,
                title: labels.home,
                home: true,
                picture: home.picture,
                load: () => ({ people: home.who }),
                go: { label: labels.goHome, onClick: goHome },
              },
            ]
          : []),
        ...destinations.map((p) => ({
          group: groupOf(p),
          title: p.name,
          filing: Boolean(p.filing),
          picture: p.presentation?.imageUrl,
          load: detailOf(p),
          go: {
            label: `${labels.go} ${p.name}`,
            onClick: () =>
              p.filing ? visitCounter(p) : visit(p.organizationId),
          },
        })),
      ],
    });
  },
  async politics() {
    return sheets.government();
  },
  async office() {
    return seatRows();
  },
  /**
   * Campaigns: the coming ballot's real races (owner, Oct 28, point 19), each
   * opening to who runs, with their filed views, every candidate's name their
   * card, and File for it taking you to the office that takes the filing.
   * The player's own filed campaign stays above it (screens-campaign-board
   * is the one board that replaces those rows).
   */
  /** The campaign board of each filed race (the Campaign tab; one filed race shows its board). */
  async campaign() {
    const parts = await campaignParts();
    // What the last act did is said once, on the board it was done from.
    campaignResult = "";
    campaignLines = [];
    if (!parts.length) return [];
    if (parts.length === 1) return [parts[0].tab];
    return rosterScreen({
      title: controls.campaignBoard.title,
      className: "campaign-screen",
      chosenKey: campaignFrom,
      groups: [
        {
          entries: parts.map((part) => ({
            key: part.filing.id,
            label: part.contest?.title ?? part.filing.id,
            data: { campaign: part.filing.id },
            part,
          })),
        },
      ],
      render: async (entry) => [entry.part.tab],
    });
  },
  async campaigns() {
    const [v, ballot, asked, { volunteer, volunteerAnswers }] =
      await Promise.all([
        api(`/api/government?id=${encodeURIComponent(me.id)}`),
        api("/api/government/local-races"),
        api("/api/campaign/asks").catch(() => ({ asks: [] })),
        api("/api/asks"),
      ]);
    // stopgapId: SG-PLAY-campaign-ask-on-screen
    // A candidate who knows you asking for money (play-campaign-ask-reaches-player):
    // what they asked, the sum you'd give by your own reasons, and your answer.
    const askWords = controls.campaignAsks;
    const askPage = (ask) => {
      const status = statusLine();
      const dollarsIn = numberBox({
        value: Math.round(ask.suggestedMinor / 100),
        min: 1,
        step: 1,
        label: askWords.amount,
      });
      const answer = (kind) =>
        makeButton({
          className: kind === "give" ? "action primary" : "action",
          textContent: askWords[kind],
          onclick: async () => {
            const response = await post(
              `/api/campaign/asks/answer?${new URLSearchParams({
                askId: ask.id,
                answer: kind,
                ...(kind === "give"
                  ? {
                      amountMinor: String(
                        Math.round(Number(dollarsIn.value) * 100),
                      ),
                    }
                  : {}),
              })}`,
            ).catch(() => ({ answered: false }));
            // A sum they can't give (more than they hold, past the limit, not whole dollars) is refused here.
            if (!response.answered) {
              status.textContent = askWords.notGiven;
              return;
            }
            await refresh();
            await openSheet("campaigns");
          },
        });
      return [
        rosterTitle(ask.candidate, ask.party ?? undefined),
        stripSection(
          1,
          askWords.title,
          row(askWords.race, ask.race),
          row(askWords.asked, dateWords(ask.askedOn)),
          row(askWords.suggested, roundedMoney(ask.suggestedMinor)),
          row(askWords.cash, roundedMoney(asked.cashMinor)),
        ),
        buttonRow(dollarsIn, answer("give"), answer("decline")),
        status,
      ];
    };
    // A campaign asking for the player's evenings: who, for what, and a yes or a no.
    const volunteerPage = (ask) => {
      const words = controls.volunteerAsks;
      const reply = (move, textContent) =>
        makeButton({
          className: move === "agree" ? "action primary" : "action",
          textContent,
          onclick: async (e) => {
            const buttons =
              e.currentTarget.parentElement.querySelectorAll("button");
            for (const button of buttons) button.disabled = true;
            try {
              await post(
                `/api/asks/answer?${new URLSearchParams({ id: ask.id, move })}`,
              );
              if (openTab === "campaigns") electionsFocus = ask.id;
              await refresh();
            } finally {
              for (const button of buttons) button.disabled = false;
            }
          },
        });
      return [
        rosterTitle(ask.candidate),
        stripSection(
          1,
          ask.answer === "asked" ? words.title : words.yes,
          row(controls.campaignAsks.race, ask.race),
          row(words.asked, dateWords(ask.date, { year: today() })),
        ),
        ask.answer === "asked"
          ? buttonRow(reply("agree", words.yes), reply("decline", words.no))
          : row(controls.askAnswers.label, controls.askAnswers[ask.answer]),
      ];
    };
    const labels = controls.localRaces;
    const stance = voteWords();
    // An announcement is not a filing: the race still offers its filing in the window.
    const filedFor = new Set(
      v.filings.filter((f) => f.status !== "announced").map((f) => f.contestId),
    );
    // A filing for any seat of an at-large race is a filing for the race.
    const filed = {
      has: (contestId) =>
        filedFor.has(contestId) ||
        ballot.races.some(
          (race) =>
            race.contestId === contestId &&
            race.contestIds?.some((id) => filedFor.has(id)),
        ),
    };
    const status = (race) =>
      filed.has(race.contestId)
        ? labels.youFiled
        : race.filers.length
          ? labels.running.replace("{n}", race.filers.length)
          : labels.noFilers;
    // One race's page: its title and date, who is running (face, party, where they stand),
    // its dates, and File for it when the player may.
    const racePage = (race) => {
      const candidates = race.filers.length
        ? race.filers.map((f) =>
            personCard({
              name: f.name ?? "",
              // One who has said they are running and files when the window
              // opens is marked announced beside their party.
              line: f.announced
                ? [f.party, labels.youAnnounced].filter(Boolean).join(" · ")
                : (f.party ?? ""),
              party: f.party,
              face: f.face,
              onOpen: () => {
                closeSheet();
                showPerson({ personId: f.cardId });
              },
              // Where they stand, as typed rows in the strip screens' own
              // sentence case, not the capitals of a form's label (owner,
              // Nov 23, C11 and P28).
              more: f.stances.length
                ? [
                    dotRows(
                      f.stances.map((st) => ({
                        // The question's own plain words, never a catalog's name
                        // ("a bigger police budget", not "Police protection").
                        label: capitalized(st.said ?? policyLabel(st.question)),
                        value:
                          st.position > 0
                            ? (stance.for ?? "")
                            : (stance.against ?? ""),
                      })),
                    ),
                  ]
                : [],
            }),
          )
        : [prose(labels.noFilers, "record-empty")];
      const mayFile =
        race.filingOpen &&
        race.playerMayFile &&
        !filed.has(race.contestId) &&
        race.filedWith;
      // A race the player may run for in kind but cannot file for today
      // says why, from the eligibility rule's own record, and offers no filing.
      // So does one whose filing hasn't opened, where the player is still too
      // young on its last filing day: waiting for it to open won't help.
      const tooYoungForRace =
        Boolean(race.filingDeadline) &&
        race.cannotFile?.rule === "minimum-age" &&
        race.cannotFile.metOn > race.filingDeadline;
      const cannotFile =
        (race.playerMayFile || tooYoungForRace) &&
        !filed.has(race.contestId) &&
        race.cannotFile
          ? race.cannotFile
          : null;
      const cannotFileWords = cannotFile
        ? (cannotFile.rule === "minimum-age"
            ? labels.cantFileAge
            : cannotFile.rule === "residency"
              ? labels.cantFileResidency
              : labels.cantFile
          )
            .replace("{required}", cannotFile.required)
            .replace("{actual}", cannotFile.actual)
            // The day an unmet minimum age is met, from the clerk's own check
            // (`cannotFile.metOn`, always set when that rule fails); the other
            // rules' lines have no slot for it.
            .replace(
              "{day}",
              cannotFile.metOn
                ? dateWords(cannotFile.metOn, { year: today() })
                : "",
            )
        : null;
      const fileButton = makeButton({ textContent: labels.fileForIt });
      fileButton.dataset.testid = "file-for-it";
      fileButton.addEventListener("click", () =>
        openFiling(race.filedWith, race.contestId),
      );
      // Run now, file on the date (owner, Nov 17): announce for a race whose
      // filing opens later; the campaign starts today.
      const announceButton = makeButton({
        className: "action primary",
        textContent: labels.announce,
      });
      announceButton.dataset.testid = "announce";
      announceButton.addEventListener("click", async () => {
        await post(
          `/api/announce?${new URLSearchParams({ contestId: race.contestId })}`,
        );
        await refresh();
        await openSheet("campaign");
      });
      // A race whose filing hasn't opened runs the world to that morning, as a
      // calendar day does (owner, Nov 17: "so I don't have to figure out the
      // filing thing"); what needs the player on the way stops it there.
      // Not for a player who is old enough only after this race's filing
      // closes: the morning it opens, they still could not file.
      const opensLater =
        !race.filingClosed &&
        !race.filingOpen &&
        race.filingOpens &&
        race.filingOpens > today() &&
        !tooYoungForRace;
      const simButton = makeButton({
        textContent: labels.simTo.replace(
          "{date}",
          dateWords(race.filingOpens, { month: "short", year: today() }),
        ),
      });
      simButton.dataset.testid = "sim-to-filing";
      simButton.addEventListener("click", async () => {
        closeSheet();
        await act(`/api/advance?mode=calendar&date=${race.filingOpens}`);
        // Landed on the filing morning with the clock free: the race's page is open with File for it.
        // A stop on the way (a scene, the polls) keeps the clock; the run on to that morning, once
        // the stop is released, lands there the same way (refresh), and the toast and the Calendar
        // offer the filing too.
        filingJump = { contestId: race.contestId, date: race.filingOpens };
        await landOnFilingMorning();
      });
      // A race the player cannot file for today keeps its File for it, disabled, and says why when
      // the pointer rests on it: the engine's reason in words (owner, Dec 1: "put the reason on the
      // disabled button itself ... where you hover over it and then it tells you"), never a caption
      // under the buttons (the Nov 8 no-subtext rule) and never a native title. A race whose filing
      // hasn't opened keeps its Sim to the opening day.
      const whyNot =
        cannotFileWords ?? (race.bar ? closedOfficeWords(race, labels) : null);
      const refusedButton =
        !filed.has(race.contestId) && !(mayFile && !cannotFile) && whyNot
          ? makeButton({
              textContent: labels.fileForIt,
              disabled: true,
              reason: whyNot,
            })
          : null;
      if (refusedButton) refusedButton.dataset.testid = "file-for-it-disabled";
      const raceButtons = [
        ...(mayFile && !cannotFile ? [fileButton] : []),
        ...(race.mayAnnounce ? [announceButton] : []),
        ...(refusedButton ? [refusedButton] : []),
        ...(opensLater && race.bar === "window-not-open" ? [simButton] : []),
      ];
      return [
        rosterTitle(
          race.title,
          dateWords(race.electionDate, { year: today() }),
        ),
        rosterCols(
          // A candidate's name opens their card; there is no rally to go to
          // (SG-SCREENS-candidate-rally: no engine keeps a rally as a place and a time).
          // The candidates sit in one box that keeps whole candidates, so the last
          // stand is never cut at the panel's foot; the rest is a scroll in the box.
          stripSection(
            1,
            labels.whoIsRunning,
            race.filers.length
              ? pager({
                  items: candidates,
                  render: (node) => node,
                  rows: Math.max(200, viewHeight() - 288),
                  columns: 1,
                  rowHeight: 1,
                  gap: 0,
                  growRows: true,
                  wholeRows: true,
                  className: "candidate-pager",
                })
              : candidates[0],
          ),
          rosterSide(
            // An at-large race fills several seats at once.
            ...(race.seats > 1
              ? [
                  stripSection(
                    3,
                    labels.seats,
                    dotRows([{ label: labels.seatsToFill, value: race.seats }]),
                  ),
                ]
              : []),
            ...(race.lastTime
              ? [
                  stripSection(
                    3,
                    labels.lastTime,
                    dotRows(
                      [
                        {
                          label: dateWords(race.lastTime.date, {
                            year: today(),
                          }),
                          value: race.lastTime.winnerId
                            ? nameLink(race.lastTime.winner, () =>
                                showPerson({
                                  personId: race.lastTime.winnerId,
                                }),
                              )
                            : race.lastTime.winner,
                        },
                        {
                          label: labels.share,
                          value: `${race.lastTime.sharePercent} ${labels.percent}`,
                        },
                      ],
                      { oneLine: true },
                    ),
                  ),
                ]
              : []),
            stripSection(
              2,
              labels.dates,
              dateList([
                ...(race.filingOpens && race.filingOpens > today()
                  ? [
                      {
                        when: dateWords(race.filingOpens, {
                          month: "short",
                          year: today(),
                        }),
                        text: labels.filingOpens,
                      },
                    ]
                  : []),
                ...(race.filingClosed
                  ? []
                  : [
                      {
                        when: dateWords(race.filingDeadline, {
                          month: "short",
                          year: today(),
                        }),
                        text: labels.filingCloses,
                      },
                    ]),
                {
                  when: dateWords(race.electionDate, {
                    month: "short",
                    year: today(),
                  }),
                  text: labels.electionDay,
                },
              ]),
            ),
            ...(raceButtons.length ? [buttonRow(...raceButtons)] : []),
          ),
        ),
      ];
    };
    // The player's own record in office, as voters read it: roll calls, bills sponsored and
    // promises with their status, each row tagged with its record id for the Trace.
    const recordSection = (record) => {
      const floor = controls.floor?.status ?? {};
      const tag = (rows) => {
        const node = dotRows(
          rows.map((row) => ({ label: row.label, value: row.value })),
        );
        [...node.children].forEach((child, at) => {
          child.dataset.recordId = rows[at].id;
        });
        return [node];
      };
      const voteRows = record.votes.map((vote) => ({
        id: vote.id,
        label: vote.number
          ? `${vote.number} · ${policyLabel(vote.question)}`
          : `${policyLabel(vote.question)} · ${dateWords(vote.date)}`,
        value: `${vote.position > 0 ? labels.votedFor : labels.votedAgainst} · ${
          vote.passed ? labels.votePassedResult : labels.voteAgainstResult
        }`,
      }));
      const billRows = record.bills.map((bill) => ({
        id: bill.id,
        label: bill.number,
        value: floor[bill.status] ?? "",
      }));
      const promiseRows = record.promises.map((promise) => ({
        id: promise.id,
        label: `${policyLabel(promise.question)} · ${promise.position > 0 ? (stance.for ?? "") : (stance.against ?? "")}`,
        value:
          promise.status === "kept"
            ? labels.promiseKept
            : promise.status === "broken"
              ? labels.promiseBroken
              : labels.promiseOpen,
      }));
      return voteRows.length || billRows.length || promiseRows.length
        ? [
            stripSection(
              2,
              labels.yourRecord,
              ...(voteRows.length
                ? [stripSection(3, labels.recordVotes, ...tag(voteRows))]
                : []),
              ...(billRows.length
                ? [stripSection(3, labels.recordBills, ...tag(billRows))]
                : []),
              ...(promiseRows.length
                ? [stripSection(3, labels.recordPromises, ...tag(promiseRows))]
                : []),
            ),
          ]
        : [];
    };
    // A race of an office the player runs for (the clerk's own answer: it is
    // not "not-your-office") is theirs; the rest are the town's and county's.
    const mine = ballot.races.filter((race) => race.bar !== "not-your-office");
    // The player turns old enough only after this race's filing closes.
    const tooYoungFor = (race) =>
      Boolean(
        race.filingDeadline &&
        race.cannotFile?.rule === "minimum-age" &&
        race.cannotFile.metOn > race.filingDeadline,
      );
    const entryOf = (race, own) => ({
      key: race.contestId,
      label:
        race.officeLevel === "county"
          ? `${race.title} · ${labels.countyOffice}`
          : race.title,
      // A race the player filed for says so before anything about filing:
      // its page offers no filing, so its line must not either. Every row has
      // an aside, so every row breaks alike: a race with no one filed says so.
      aside:
        (filed.has(race.contestId)
          ? status(race)
          : // An announced race says so only until its window opens: then the row says File for it.
            race.announced &&
              !(race.filingOpen && race.playerMayFile && race.filedWith)
            ? labels.youAnnounced
            : // Old enough only after this race's filing closes: filing never
              // opens for them in this race, so its line names no filing day.
              own && race.cannotFile?.metOn && tooYoungFor(race)
              ? race.filers.length
                ? status(race)
                : ""
              : own && race.cannotFile?.metOn
                ? `${labels.filingOpens} ${dateWords(
                    race.filingOpens && race.filingOpens > race.cannotFile.metOn
                      ? race.filingOpens
                      : race.cannotFile.metOn,
                    { year: today() },
                  )}`
                : own && race.bar === "window-not-open" && race.filingOpens
                  ? `${labels.filingOpens} ${dateWords(race.filingOpens, { year: today() })}`
                  : own && race.playerMayFile && race.filingOpen
                    ? labels.fileForIt
                    : race.filers.length
                      ? status(race)
                      : "") || labels.noFilers,
      data: { contest: race.contestId },
      race,
    });
    const byDate = new Map();
    for (const race of ballot.races.filter(
      (race) => race.bar === "not-your-office",
    )) {
      const day = byDate.get(race.electionDate) ?? [];
      day.push(race);
      byDate.set(race.electionDate, day);
    }
    const groups = [
      ...(asked.asks.length
        ? [
            {
              title: askWords.title,
              entries: asked.asks.map((ask) => ({
                key: ask.id,
                // Office first, like every row of the list; the page names who asks.
                label: ask.race,
                aside: askWords.title,
                data: { ask: ask.id },
                ask,
              })),
            },
          ]
        : []),
      ...(volunteer.length
        ? [
            {
              title: controls.volunteerAsks.title,
              entries: volunteer.map((ask) => ({
                key: ask.id,
                label: ask.candidate,
                aside: ask.race,
                data: { ask: ask.id },
                volunteer: ask,
              })),
            },
          ]
        : []),
      ...(volunteerAnswers.length
        ? [
            {
              title: controls.volunteerAsks.yes,
              entries: volunteerAnswers.map((ask) => ({
                key: ask.id,
                label: ask.candidate,
                aside: controls.askAnswers[ask.answer],
                data: { answer: ask.id },
                volunteer: ask,
              })),
            },
          ]
        : []),
      // One list, no headings over it (owner, Nov 24): the offices the player
      // runs for come first, each with when they can file, then the rest of the
      // ballot by election day; a race's page says its day.
      ...(mine.length || byDate.size
        ? [
            {
              entries: [
                ...mine.map((race) => entryOf(race, true)),
                ...[...byDate.entries()]
                  .sort(([a], [b]) => a.localeCompare(b))
                  .flatMap(([, races]) =>
                    races.map((race) => entryOf(race, false)),
                  ),
              ],
            },
          ]
        : []),
    ];
    if (!groups.length) return [prose(labels.noBallot, "record-empty")];
    const focus = electionsFocus;
    electionsFocus = null;
    return rosterScreen({
      title: labels.title,
      groups,
      className: "elections-screen",
      chosenKey: focus,
      // The tab already says Elections; every row takes its aside on its own
      // line, and the list shows whole rows only.
      headed: false,
      stacked: true,
      wholeRows: true,
      rowHeight: 54,
      // The list fills the sheet, so a list that scrolls is never beside free room.
      reserve: 217,
      render: async (entry) =>
        entry.volunteer
          ? volunteerPage(entry.volunteer)
          : entry.ask
            ? askPage(entry.ask)
            : [
                ...racePage(entry.race),
                ...(filed.has(entry.race.contestId) ||
                entry.race.lastTime?.winnerId === me.id
                  ? recordSection(await api(`/api/campaign/record?id=${me.id}`))
                  : []),
              ],
    });
  },
  /**
   * Politics → Government, drawn as a game menu (owner, Oct 29: "make it look like a real
   * game menu"). The level (Local, State, Federal) and the branch
   * (Legislative, Executive) are two rows of tabs. A lawmaking body is its
   * room's painting with its name and when it meets, its party split, its
   * members as cards (a big chamber as a seat chart with your members and its
   * leaders first), its recent roll calls as bars and what is coming up, with
   * the level's executive beside it. One fixed panel: what does not fit pages
   * inside its box, never a scroll (owner, Oct 29). Every card opens the
   * person's card, where you act (owner, Oct 29: see and jump).
   */
  // Bills before your state's chambers and Congress, followed from home: where each is, how
  // your own members voted, whether it reaches your place; a card opens the bill's paper.
  async bills() {
    const words = controls.billFollow ?? {};
    const status = controls.floor?.status ?? {};
    const list = await api("/api/bills/following");
    if (!list.length)
      return [stripSection(1, controls.titles.bills, prose(words.empty))];
    // The bills a player follows, listed by where each stands, beside the
    // chosen bill's own page (the one list-beside-page part): no button to
    // read a bill and no Back from it.
    const stages = [...new Set(list.map((item) => item.status))];
    return rosterScreen({
      title: controls.titles.bills,
      className: "bills",
      // The list takes the sheet's room: the pager gives rows back until the sheet fits.
      maxRows: 20,
      reserve: 240,
      groups: stages.map((stage) => ({
        title: status[stage] ?? "",
        entries: list
          .filter((item) => item.status === stage)
          .map((item) => ({
            key: item.id,
            label: item.title,
            // The number, the body that has the bill and, where one body numbers two sessions alike, the year.
            aside: [item.number, item.body, item.session]
              .filter(Boolean)
              .join(" · "),
          })),
      })),
      render: (entry, show) => void openBillPaper(entry.key, show, () => {}),
    });
  },
  /** Dev mode's Watch: what moved since the first dev change, month by month, and the golden path's steps. */
  async watch() {
    return [
      await devWatchSections({ labels: controls.devWatch, playerId: me.id }),
    ];
  },
  async government() {
    const labels = controls.politics;
    const [{ states }, gov] = await Promise.all([
      api(`/api/government/state?state=`),
      api(`/api/government?id=${encodeURIComponent(me.id)}`),
    ]);
    const fill = (text, values) =>
      Object.entries(values).reduce(
        (t, [k, v]) => t.replaceAll(`{${k}}`, String(v)),
        text ?? "",
      );
    const short = (iso) => dateWords(iso, { month: "short", year: today() });
    const open = (cardId) => () => {
      closeSheet();
      showPerson({ personId: cardId });
    };
    // A seat as a voter says it: a town's ward, a state's district, at large.
    const seatWords = (body, district) =>
      !district
        ? body.seats > 1
          ? labels.atLarge
          : ""
        : /^\d+$/.test(district)
          ? fill(labels.district, {
              n: Number(district),
            })
          : district;
    const card = (body, m, line, large = false) =>
      personCard(
        {
          name: m.name,
          line,
          party: m.party,
          face: m.face,
          onOpen: open(m.cardId),
        },
        { large },
      );
    const sinceLine = (m) =>
      m.party
        ? fill(labels.partySince, {
            party: m.party,
            date: monthWords(m.serviceStart),
          })
        : fill(labels.sinceOnly, { date: monthWords(m.serviceStart) });
    // How many rows of cards fit under the room's picture in this window:
    // the panel never scrolls, so a short window pages sooner.
    const rowsFor = (taken, most) =>
      Math.max(
        1,
        Math.min(
          most,
          Math.floor((viewHeight() - taken) / (MEMBER_CARD_ROW + 8)),
        ),
      );
    const comingWords = (item) =>
      item.kind === "meeting"
        ? labels.regularMeeting
        : item.kind === "bill"
          ? // A bill with no composed title is named by the law it changes; a
            // row never ends in a colon.
            item.title || item.law
            ? fill(labels.billOnFloor, {
                number: item.number ?? "",
                title: item.title || policyLabel(item.law),
              })
            : (item.number ?? "")
          : (item.title ?? "");
    const comingList = (items) =>
      dateList(
        items.map((item) => ({
          when: short(item.date),
          text: comingWords(item),
        })),
        labels.nothingComing,
      );
    // A body's recent votes beside what is coming up: the newest rows that fit the room left, whole.
    // The rest are not drawn: no scrolling box and no arrows (owner, Nov 8 and Dec 1).
    const fitVotes = (allowance, list) => {
      if (!allowance) return list;
      const trim = (tries = 0) => {
        // A list built before its screen is on the page waits for its place.
        if (!list.isConnected) {
          if (tries < 60) window.requestAnimationFrame(() => trim(tries + 1));
          return;
        }
        while (
          list.children.length > 1 &&
          list.getBoundingClientRect().height > allowance
        )
          list.lastElementChild.remove();
      };
      window.requestAnimationFrame(() => trim());
      return list;
    };
    const voteList = (votes, allowance = 0) =>
      votes.length
        ? [
            fitVotes(
              allowance,
              voteRows(
                votes.map((v) => ({
                  title: v.title,
                  result: `${v.repealed ? labels.repealed : v.passed ? labels.passed : labels.failed} · ${fill(labels.yesCount, { n: v.yes })}, ${fill(labels.noCount, { n: v.no })}`,
                  when: short(v.date),
                  // Another state's change: its roll call (play-states-screen-opens-any-state).
                  ...(v.rollCall
                    ? {
                        onOpen: () => showRollCall(v.lawId),
                      }
                    : {}),
                  ...(v.openable
                    ? {
                        onOpen: () =>
                          openBillPaper(
                            v.billId,
                            (...nodes) =>
                              $("sheet-body").replaceChildren(...nodes),
                            () => openSheet("government"),
                          ),
                      }
                    : {}),
                })),
              ),
            ),
          ]
        : [dateList([], labels.noVotes)];
    // The party split, largest first, as big numbers in the party's color; a nonpartisan body as one.
    const splitBar = (body) => {
      const total = fill(labels.seatsTotal, { n: body.seats });
      const held = body.members.length;
      const parts = body.parties.length
        ? body.parties.map((p) => ({
            party: p.party,
            seats: p.seats,
            label:
              (p.seats === 1 ? labels.partySingular : labels.partyPlural)?.[
                p.party
              ] ?? p.party,
          }))
        : [{ party: null, seats: held, label: labels.nonpartisan }];
      const unlisted = held - parts.reduce((sum, p) => sum + p.seats, 0);
      return seatNumbers(
        unlisted > 0 && body.parties.length
          ? [...parts, { party: null, seats: unlisted, label: total }]
          : parts,
        body.vacant
          ? {
              count: body.vacant,
              label: fill(labels.vacantCount, { n: body.vacant }),
            }
          : null,
      );
    };
    const lawmakingView = (body, executive) => {
      // The body's name over its room, no line under it (owner, Nov 7: no
      // subtitles on menus): its seats are in Seats, its meeting and election
      // in Coming up.
      const header = chamberHeader({
        picture: body.picture,
        name: body.name,
      });
      const big = body.seats > 12;
      // A big chamber: your own members and its leaders first, then everyone
      // by party, paged; a small body: every member, paged when it must.
      const leaderIds = new Set(body.leaders.map((l) => l.cardId));
      const people = big
        ? [
            ...body.members
              .filter((m) => m.own)
              .map((m) => card(body, m, seatWords(body, m.district))),
            ...body.leaders.map((l) => {
              // A leader who sits in this chamber is drawn as its member,
              // party included; one from elsewhere by name.
              const seated = body.members.find((m) => m.cardId === l.cardId);
              // A leader's post is a civic term: underlined until learned, its
              // meaning on hover, the Guide on a click.
              return card(
                body,
                seated ?? { ...l, party: null },
                termLabel(words(l.post)),
              );
            }),
            ...[...body.members]
              .filter((m) => !m.own && !leaderIds.has(m.cardId))
              .sort(
                (a, b) =>
                  (a.party ?? "").localeCompare(b.party ?? "") ||
                  a.name.localeCompare(b.name),
              )
              .map((m) => card(body, m, seatWords(body, m.district))),
          ]
        : body.members.map((m) => card(body, m, seatWords(body, m.district)));
      // The level's chief executive beside its lawmakers, where it has one.
      const chief = executive.find((e) => e.chief);
      return {
        main: [
          header,
          stripSection(1, labels.seats, splitBar(body)),
          stripSection(
            2,
            labels.members,
            pager({
              items: people,
              render: (node) => node,
              rows: big ? rowsFor(700, 3) : rowsFor(620, 4),
              columns: 2,
              rowHeight: MEMBER_CARD_ROW,
              gap: 8,
              className: "members-pager",
            }),
          ),
        ],
        side: [
          {
            title: null,
            nodes: [
              stripSection(
                3,
                labels.recentVotes,
                ...voteList(
                  body.recentVotes,
                  // The panel's height less what stands above, the heading, what is coming up (an empty
                  // list still says so) and the chief executive's card where the level has one.
                  Math.max(
                    100,
                    viewHeight() -
                      454 -
                      26 * Math.max(1, body.comingUp.length) -
                      (chief?.members[0] ? 230 : 0),
                  ),
                ),
              ),
              stripSection(
                4,
                controls.calendar.upcoming,
                comingList(body.comingUp),
              ),
              ...(chief?.members[0]
                ? [
                    stripSection(
                      5,
                      chief.title,
                      personCard(
                        {
                          face: chief.members[0].face,
                          name: chief.members[0].name,
                          party: chief.members[0].party,
                          line: chief.title,
                          onOpen: open(chief.members[0].cardId),
                        },
                        { layout: "leader", note: sinceLine(chief.members[0]) },
                      ),
                    ),
                  ]
                : []),
            ],
          },
        ],
      };
    };
    // The executive branch: the chief executive's office on the left, the
    // level's other elected officers and what is coming up on the right.
    const executiveView = (executive) => {
      const chief = executive.find((e) => e.chief) ?? executive[0];
      const officers = executive.filter((e) => e !== chief);
      const head = chief?.members[0];
      const runs = peopleSentence(
        officers.flatMap((o) =>
          o.members.map((m) => ({
            name: m.name,
            relation: o.title,
            onOpen: open(m.cardId),
          })),
        ),
      );
      // What is coming up sits under the chief, and only when something is scheduled (no filler
      // line for an empty calendar; the CTO, Nov 24).
      const comingItems = executive
        .flatMap((o) => o.comingUp)
        .sort((x, y) => x.date.localeCompare(y.date))
        .slice(0, 4);
      const coming = comingItems.length
        ? [stripSection(3, controls.calendar.upcoming, comingList(comingItems))]
        : [];
      return {
        main: chief
          ? [
              chamberHeader({
                picture: chief.picture,
                name: chief.title,
              }),
              ...(head
                ? [
                    stripSection(
                      1,
                      chief.title,
                      personCard(
                        {
                          face: head.face,
                          name: head.name,
                          party: head.party,
                          line: chief.title,
                          onOpen: open(head.cardId),
                        },
                        { layout: "leader", note: sinceLine(head) },
                      ),
                    ),
                  ]
                : []),
              ...coming,
            ]
          : [],
        side: runs
          ? [
              {
                title: null,
                nodes: [
                  stripSection(
                    2,
                    fill(labels.whoRuns, {
                      name: chief?.government ?? chief?.title ?? "",
                    }),
                    runs,
                  ),
                ],
              },
            ]
          : [],
      };
    };
    // The chosen level, branch, state and body, kept while the sheet is open.
    let bodyChoice = null;
    const devBills = devModeOn()
      ? await devBillsPanel({
          labels: controls.devBills,
          onDone: () => refresh(),
        })
      : null;
    const devBribe = devBills
      ? await devBribePanel({
          labels: { ...controls.devBribe, noBill: controls.devBills.noBill },
          bodies: devBills.bodies,
          billId: devBills.billId,
          onDone: () => refresh(),
        })
      : null;
    const devPanels = devBills
      ? devPanelsRow(
          devBills.section,
          ...(devBribe ? [devBribe] : []),
          // Views registered from their own files (ui/dev-views.mjs, slot "panels").
          ...(await devViewNodes("panels", {
            billId: devBills.billId,
            onDone: () => refresh(),
          })),
        )
      : null;
    const screen = async () => {
      const level = governmentLevel ?? gov.ownRace?.tier ?? "local";
      const stateKey = level === "local" ? "" : governmentState;
      const v = await api(
        `/api/government/bodies?${new URLSearchParams({ id: me.id, level, state: stateKey })}`,
      );
      // A place with no local government of its own (the District, an unincorporated place)
      // opens on the level that governs it; Local stays a tab and says so when chosen.
      const empty = !v.legislative.length && !v.executive.length;
      if (empty && !governmentLevel && level === "local") {
        governmentLevel = "state";
        return screen();
      }
      // A branch the level has nothing in is not offered (nothing on screen
      // does nothing): a township with no executive shows its board alone.
      // SG-PLAY-government-judicial-no-judges: no Judicial branch yet, since no
      // judge exists in the world to show (owner, Oct 29: judges read-only).
      const offered = ["legislative", "executive"].filter((key) =>
        key === "legislative" ? v.legislative.length : v.executive.length,
      );
      const branch = offered.includes(governmentBranch)
        ? governmentBranch
        : (offered[0] ?? "legislative");
      const redraw = async () => {
        const node = await screen();
        if (openTab === "government") {
          $("sheet-body").replaceChildren(node);
          // A government page with only its main column (a town with only a mayor) is as wide
          // as what it holds; one with a side column takes the window.
          $("sheet").style.minHeight = "";
          $("sheet").classList.toggle(
            "fits",
            node.classList.contains("single"),
          );
        }
      };
      const levels = tabBar({
        attr: "level",
        className: "government-picker",
        active: level,
        tabs: ["local", "state", "federal"].map((key) => ({
          key,
          label: controls.levels?.[key] ?? words(key),
          onSelect: () => {
            governmentLevel = key;
            bodyChoice = null;
            void redraw();
          },
        })),
      });
      const branches = tabBar({
        attr: "branch",
        className: "government-branch",
        active: branch,
        tabs: offered.map((key) => ({
          key,
          label: labels.branches?.[key] ?? words(key),
          onSelect: () => {
            governmentBranch = key;
            void redraw();
          },
        })),
      });
      // The state filter: the kit's dropdown, the player's state by name
      // first (owner, Oct 28, point 15).
      const stateFilter =
        level !== "local"
          ? select({
              className: "government-state",
              label: labels.stateFilter,
              value: stateKey,
              options: [
                { value: "", label: gov.homeState?.name ?? labels.ownState },
                ...states
                  .filter((st) => st.key !== gov.homeState?.key)
                  .map((st) => ({ value: st.key, label: st.name })),
              ],
              onChange: (state) => {
                governmentState = state;
                bodyChoice = null;
                void redraw();
              },
            })
          : null;
      const bodies = v.legislative;
      const body =
        bodies.find((b) => b.officeId === bodyChoice) ?? bodies[0] ?? null;
      // More than one lawmaking body at a level (a town council and the
      // county board; a state's two chambers): one tab each.
      const bodyTabs =
        branch === "legislative" && bodies.length > 1
          ? [
              tabBar({
                attr: "body",
                className: "government-bodies",
                active: body?.officeId,
                tabs: bodies.map((b) => ({
                  key: b.officeId,
                  label: b.name,
                  onSelect: () => {
                    bodyChoice = b.officeId;
                    void redraw();
                  },
                })),
              }),
            ]
          : [];
      const view = empty
        ? {
            main: [
              plate(
                null,
                prose(
                  (labels.noLocalGovernment ?? "").replace(
                    "{state}",
                    gov.homeState?.name ?? "",
                  ),
                ),
              ),
            ],
            side: [],
          }
        : branch === "executive" || !body
          ? executiveView(v.executive)
          : lawmakingView(body, v.executive);
      /** The view's room painting, when it opens with one. */
      const roomOf = (nodes) =>
        nodes[0]?.classList?.contains("chamber") ? nodes[0] : null;
      const screenNode = splitScreen({
        className: "government-screen strip-screen strip-wrap strips ol-g",
        controls: [
          levels,
          stateFilter,
          offered.length > 1 ? branches : null,
        ].filter(Boolean),
        // The room's painting runs across both columns under the tabs, as a
        // short strip with its name (the approved gov-local, gov-state and
        // gov-federal mocks); the rest of the view stays in the main column.
        header: roomOf(view.main),
        // Dev mode's Bills and Bribe panels sit in the main column under what they act on.
        main: [
          ...bodyTabs,
          ...view.main.filter((node) => node !== roomOf(view.main)),
          ...(devPanels ? [devPanels] : []),
        ],
        side: view.side,
      });
      // The panel never scrolls: the members' pager gives up rows first (`fitPagers`, here and
      // when the sheet opens).
      fitPagers(screenNode);
      return screenNode;
    };
    return [await screen()];
  },
  async parties(gov) {
    const [{ meetings, meetingAnswers }, bodies, destinations] =
      await Promise.all([
        api("/api/asks"),
        localBodies(["local", "state", "federal"]),
        gov.party?.member
          ? api("/api/goto?id=" + encodeURIComponent(me.id))
          : [],
      ]);
    const office = destinations.find(
      (d) =>
        d.organizationId === gov.party?.member?.organizationId &&
        d.reasons.some((r) => r.kind === "member"),
    );
    return [
      partiesPage({
        gov,
        invitations: [...meetings, ...meetingAnswers],
        answer: async (id, move) => {
          await post(`/api/asks/answer?${new URLSearchParams({ id, move })}`);
          await refresh();
        },
        bodies,
        controls,
        office,
        visit,
        state: partyView,
        dateWords,
        policyLabel,
        open: (personId) => {
          closeSheet();
          showPerson({ personId });
        },
        join: async (partyId) => {
          const party = gov.party?.parties.find((p) => p.id === partyId);
          if (!party?.canAsk || !party.leaderId) return;
          await talkTo(party.leaderId, undefined, {
            on: "party",
            about: party.id,
          });
        },
      }),
    ];
  },
  /**
   * Issues: the law in force here as cards by subject (owner, Oct 28, point
   * 21: "click an issue (minimum wage) and see the law itself and find the
   * law"), each card opening the law's own screen: what is in force at each
   * level and since when, the statute it rests on, the measure that enacted
   * it, what is coming, and who voted. No row repeats the state the filter
   * and the card already name.
   */
  async issues(v) {
    const [changes, bodies, campaign] = await Promise.all([
      api(`/api/changes?id=${encodeURIComponent(me.id)}`),
      localBodies(["local"]),
      v.filings.length
        ? api(`/api/campaign?id=${encodeURIComponent(me.id)}`)
        : { campaigns: [] },
    ]);
    const labels = controls.politics;
    // A policy question's law reads yes or no; every other law, its amount.
    const lawText = (law, value, unit) =>
      law.yesNo ? (value ? labels.yes : labels.no) : amount(value, unit);
    // Who sets it, by level: "Federal law", "State law", the local body's.
    // The state level reads the place's own word (Commonwealth, Territory...).
    const setBy = (level) =>
      (labels.issueSetBy?.[level] ?? words(level)).replaceAll(
        "{level}",
        v.homeState?.levelWord ?? "",
      );
    // The subject a series belongs to: the policy question's own domain
    // ("us-policy-positions:fiscal.adopt-income-tax"), or the table's for an amount.
    const groupOf = (series) =>
      series.includes(":")
        ? series.split(":")[1].split(".")[0]
        : (labels.issueGroupOf?.[series] ?? "fiscal");
    // An additive tax (income) is one law per level, each at its own rate:
    // the list names each level's rate, never their sum as one rate.
    const valueText = (law, level) => {
      if (level !== ALL) {
        const item = law.levels.find(
          (l) => l.level === level && l.row && !l.setAside,
        );
        return item
          ? lawText(law, item.row.value, item.row.unit)
          : labels.coming;
      }
      return (
        law.text ??
        (law.additive
          ? law.levels
              .filter((l) => l.row && l.row.value !== null && !l.setAside)
              .map(
                (l) =>
                  `${setBy(l.level)} ${lawText(law, l.row.value, l.row.unit)}`,
              )
              .join(" · ") || null
          : law.value !== null && law.value !== undefined
            ? lawText(law, law.value, law.unit)
            : null)
      );
    };
    // What a law passed in play did (play-what-this-law-did-page): each row it
    // passed, newest first, with whom it reached by the reach records and the
    // money for each, full people by name and counted people by count; a row a
    // later one replaced says when, and each person when it stopped for them.
    const didSection = async (law) => {
      const did = await api(
        `/api/law/did?${new URLSearchParams({ series: law.series })}`,
      ).catch(() => []);
      if (!did.length) return [];
      const w = labels.lawDid;
      const fill = (text, values) =>
        Object.entries(values).reduce(
          (t, [k, v]) => t.replaceAll(`{${k}}`, String(v)),
          text ?? "",
        );
      // Each day is said once on the page: one In force, Coming or Changed already names is left out.
      const days = didDays(law, changes, did);
      const nodes = did.flatMap((d, i) => {
        const day = days[i];
        const head = row(
          setBy(d.level),
          [
            d.repeal ? w.repealed : lawText(law, d.value, d.unit),
            ...(day.from ? [fill(w.from, { date: dateWords(day.from) })] : []),
            ...(day.until
              ? [fill(w.until, { date: dateWords(day.until) })]
              : []),
          ].join(" · "),
        );
        if (!d.records) return [head, prose(w.noOneYet, "record-empty")];
        const group = (key, part) =>
          Math.round(part.people)
            ? [
                row(
                  // Counted groups stand for whole people in words.
                  fill(w[key], {
                    n: Math.round(part.people).toLocaleString("en-US"),
                  }),
                  roundedMoney(part.amountMinor),
                ),
              ]
            : [];
        return [
          head,
          ...group("fullHere", d.fullInTown),
          ...group("fullElsewhere", d.fullElsewhere),
          ...group("counted", d.counted),
          ...(d.organizations?.count
            ? [
                row(
                  fill(w.organizations, {
                    n: d.organizations.count.toLocaleString("en-US"),
                  }),
                  roundedMoney(d.organizations.amountMinor),
                ),
              ]
            : []),
          ...d.named.map((p, n) =>
            row(
              p.name,
              [
                roundedMoney(p.amountMinor),
                ...(day.stopped[n]
                  ? [fill(w.stopped, { date: dateWords(day.stopped[n]) })]
                  : []),
              ].join(" · "),
            ),
          ),
          ...(d.namedOrganizations ?? [])
            .filter((o) => o.name)
            .map((o) => row(o.name, roundedMoney(o.amountMinor))),
        ];
      });
      return [stripSection(5, w.title, boxedList(nodes))];
    };
    // One law's page: what is in force at each level and since when, the statute, the
    // measure that enacted it, what is coming, what changed, what it did and how members voted.
    const lawPage = async (law) => {
      // Levels that began the same day say it once, after the last of them.
      const inForce = inForceByDay(law).flatMap(([day, levels]) => [
        ...levels.map((l) =>
          row(setBy(l.level), lawText(law, l.row.value, l.row.unit)),
        ),
        ...(day ? [row(labels.since, dateWords(day))] : []),
      ]);
      const statutes = law.levels
        .filter((l) => l.row?.terms?.cite)
        .map((l) => row(labels.statute, l.row.terms.cite));
      const measures = (
        await Promise.all(
          law.levels
            .filter((l) => l.row?.terms?.enactedBy)
            .map(async (l) => {
              const billId = l.row.terms.enactedBy;
              const paper = await api(
                `/api/bill?billId=${encodeURIComponent(billId)}`,
              ).catch(() => null);
              return paper
                ? makeButton({
                    textContent: `${labels.enactedBy} ${paper.title}`,
                    onclick: () =>
                      openBillPaper(
                        billId,
                        (...nodes) => $("sheet-body").replaceChildren(...nodes),
                        () => openSheet("issues"),
                      ),
                  })
                : null;
            }),
        )
      ).filter(Boolean);
      // Phases that start the same day are one row, so a date is said once.
      const coming = comingByDay(law).map(([day, phases]) =>
        row(
          dateWords(day),
          phases
            .map(
              (pending) =>
                `${setBy(pending.level)} ${lawText(law, pending.value, pending.unit)}`,
            )
            .join(" · "),
        ),
      );
      // A change names the measure that made it by its paper's title, never its id, and what it set
      // at which level; changes on one day are one row, so a date is said once.
      const changeParts = await Promise.all(
        // A law that took effect at the value it already had changed nothing, the law in force
        // already says when it began under "In force", and "Coming" already dates what is ahead.
        changesOf(law, changes).map(async (change) => {
          const paper = change.measure
            ? await api(
                `/api/bill?billId=${encodeURIComponent(change.measure)}`,
              ).catch(() => null)
            : null;
          return {
            date: change.date,
            text: [
              paper?.title,
              `${setBy(change.level)} ${lawText(law, Number(change.value), change.unit)}`,
            ]
              .filter(Boolean)
              .join(" · "),
          };
        }),
      );
      const byDate = new Map();
      for (const part of changeParts)
        byDate.set(part.date, [
          ...new Set([...(byDate.get(part.date) ?? []), part.text]),
        ]);
      const changed = [...byDate].map(([date, texts]) =>
        row(dateWords(date), texts.join(" · ")),
      );
      const did = await didSection(law);
      const votes = (law.votes ?? []).map((vote) =>
        row(vote.name, controls.meeting?.[vote.vote] ?? ""),
      );
      // Repeal from the player's seat: an officeholder whose body has the
      // power drafts the repeal through the one bill engine (a draft with
      // the value 0, an amount zeroed or a yes-or-no law answered No, the
      // same call dev mode's Repeal button makes) and opens its paper; where
      // the player's bodies lack the power the page names the bodies that
      // have it. A resident with no office sees neither.
      const repealButtons = [];
      const repealLines = [];
      for (const level of law.levels) {
        if (!level.row || !level.repeal) continue;
        if (level.repeal.officeId) {
          const officeId = level.repeal.officeId;
          const params = { kind: "draft", officeId, value: "0" };
          if (law.yesNo) params.question = law.series;
          else params.series = law.series;
          const button = makeButton({
            className: "action",
            textContent: `${labels.repeal} · ${setBy(level.level)}`,
          });
          button.addEventListener("click", async () => {
            const out = await post(
              `/api/seat/act?${new URLSearchParams(params)}`,
            );
            openBillPaper(
              out.id,
              (...nodes) => $("sheet-body").replaceChildren(...nodes),
              () => openSheet("issues"),
            );
          });
          repealButtons.push(button);
        } else if (level.repeal.body) {
          repealLines.push(
            row(
              setBy(level.level),
              labels.repealElsewhere.replace("{body}", level.repeal.body),
            ),
          );
        }
      }
      return [
        stripSection(1, labels.inForce, ...inForce, ...statutes),
        ...(repealButtons.length ? [buttonRow(...repealButtons)] : []),
        ...(repealLines.length
          ? [stripSection(5, labels.repeal, ...repealLines)]
          : []),
        ...(v.receipts?.series.includes(law.series)
          ? [
              stripSection(
                2,
                labels.board.impact,
                row(
                  labels.board.receipts.replace(
                    "{date}",
                    dateWords(v.receipts.since),
                  ),
                  roundedMoney(v.receipts.collectedMinor),
                ),
              ),
            ]
          : []),
        ...(measures.length ? [buttonRow(...measures)] : []),
        ...(coming.length ? [stripSection(2, labels.coming, ...coming)] : []),
        ...(changed.length
          ? [stripSection(3, labels.changed, ...changed)]
          : []),
        ...did,
        ...(votes.length ? [stripSection(4, labels.votes, ...votes)] : []),
      ];
    };
    if (!v.law.length) return [prose(labels.noIssues, "record-empty")];
    return [
      issuesPage({
        gov: v,
        controls,
        bodies,
        races: campaign.campaigns,
        post,
        state: issueFilter,
        groupOf,
        policyLabel,
        valueText,
        lawPage,
      }),
    ];
  },
};
// Screens shown as tabs across the top of one menu screen.
const groups = {
  politics: [
    "government",
    "office",
    "campaigns",
    "campaign",
    "parties",
    "issues",
    "bills",
    "budgets",
    "metrics",
  ],
  who: ["who", "jobs", "history"],
  // Dev mode's Watch has the Calendar's sheet to itself, as a second tab.
  calendar: ["calendar", "watch"],
};
const groupOf = (tab) =>
  Object.entries(groups).find(([, tabs]) => tabs.includes(tab))?.[0] ?? tab;
// The Politics tab the player was last on, for this life: the rail button reopens it there
// (owner, Dec 1, S41: "Politics always reopens on Government > Federal, never the tab I was on").
let politicsLast = { for: undefined, tab: undefined };
async function openSheet(tab) {
  const signal =
    tab === "calendar" ? calendarLife.controller.signal : undefined;
  const calendarClosed = () => signal && (signal.aborted || !$("front").hidden);
  await controlsReady;
  if (calendarClosed()) return;
  const fromRail = tab === "politics";
  if (fromRail)
    tab = (politicsLast.for === me?.id && politicsLast.tab) || "government";
  openTab = tab;
  sheetBack = undefined;
  const load = (sheetLoads += 1);
  // A tab switched to shows nothing of the tab it left while it loads: what stayed on the page would
  // still be clickable under the new tab's name. The panel keeps its size, so it does not jump.
  if (sheetBodyTab && sheetBodyTab !== tab) {
    const box = $("sheet").getBoundingClientRect();
    $("sheet").style.minHeight = `${box.height / uiScale()}px`;
    $("sheet").style.minWidth = `${box.width / uiScale()}px`;
    $("sheet-body").replaceChildren();
    sheetBodyTab = undefined;
  }
  // What the sheet shows now: a page opened from it while this loads is the player's, and stays.
  const shown = $("sheet-body").firstChild;
  if (tab !== "news") newsShowing = null;
  if (tab === "news") {
    markNews(true);
    hideNewsToast();
  }
  show("tip", false);
  const group = groupOf(tab);
  const politics =
    group === "politics"
      ? await api(`/api/government?id=${encodeURIComponent(me.id)}`)
      : { seats: [], filings: [], ofVotingAge: false };
  // A slower request for an earlier sheet must not put its tabs over the one opened since.
  if (openTab !== tab || sheetLoads !== load) return;
  const holdsOffice =
    politics.holdsOffice ||
    politics.seats.some((s) => s.holder?.personId === me.id);
  for (const b of document.querySelectorAll("[data-tab]"))
    b.classList.toggle("active", b.dataset.tab === group);
  $("sheet-title").textContent = controls.titles[group];
  // The tabs of the sheet's group that are the player's business today; a
  // group with one tab left (the Calendar outside dev mode) shows no tab row.
  const tabNames = (groups[group] ?? []).filter(
    (name) =>
      (name !== "office" || holdsOffice) &&
      (name !== "watch" || devModeOn()) &&
      // Budgets wait until they are the player's business: an office, a
      // filing, or the age to vote.
      (name !== "campaign" || politics.filings.length > 0) &&
      (name !== "budgets" ||
        holdsOffice ||
        politics.filings.length > 0 ||
        politics.ofVotingAge),
  );
  // The tab it left off on may be gone (a campaign that ended): Politics then opens on Government.
  if (fromRail && !tabNames.includes(tab)) return openSheet("government");
  if (group === "politics") politicsLast = { for: me?.id, tab };
  // The sheet's tabs on the one tab bar (ui/tab.mjs).
  $("sheet-tabs").replaceChildren(
    ...(tabNames.length > 1
      ? [
          tabBar({
            tabs: tabNames.map((name) => ({
              key: name,
              label: controls.titles[name],
              onSelect: () => openSheet(name),
            })),
            active: tab,
          }),
        ]
      : []),
  );
  const obsolete = () =>
    calendarClosed() ||
    openTab !== tab ||
    sheetLoads !== load ||
    $("sheet-body").firstChild !== shown;
  let body;
  try {
    body = await (tab === "parties" || tab === "issues"
      ? sheets[tab](politics)
      : sheets[tab]());
  } catch (error) {
    if (signal && obsolete()) return;
    throw error;
  }
  if (obsolete()) return;
  // A sheet opened from the title (Options, Patch notes) sits centered over the painting.
  $("sheet").classList.toggle(
    "options-sheet",
    tab === "options" || !$("front").hidden,
  );
  const character = groupOf(tab) === "who";
  // You carries its own bust (the approved strip screen). Jobs and study and
  // Your life are strip screens too: no full-body figure stands beside a menu
  // (owner, Nov 7: "let's just do the busts"; Nov 10: "start removing the people").
  $("sheet").classList.toggle(
    "strip-sheet",
    character ||
      tab === "budgets" ||
      tab === "metrics" ||
      tab === "journal" ||
      tab === "money" ||
      tab === "campaign" ||
      tab === "calendar" ||
      tab === "watch" ||
      tab === "news",
  );
  $("sheet-body").replaceChildren(...body);
  sheetBodyTab = tab;
  $("sheet-body").classList.remove("compact", "tight");
  $("sheet-body").classList.toggle(
    "cols",
    tab !== "who" && tab !== "calendar" && body.length > 12,
  );
  // A screen is as tall as what it holds (owner, Oct 27: "so much dead space");
  // the calendar, the people web and two-column readers fill the window.
  // A screen that ends under its content fits; one that flows in columns or
  // lays its sections out side by side (Politics, Budgets) takes the window.
  $("sheet").style.minHeight = "";
  $("sheet").style.minWidth = "";
  $("sheet").classList.toggle(
    "fits",
    !["calendar", "people", "watch", "bills", "parties", "issues"].includes(
      tab,
    ) &&
      !$("sheet-body").classList.contains("cols") &&
      !$("sheet-body").querySelector(
        ".split-screen:not(.single.government-screen)",
      ),
  );
  // Bills end under their content, up to the window's height (CTO, Nov 24: the panel fits its content).
  $("sheet").classList.toggle("hugs", tab === "bills");
  show("sheet", true);
  $("game").classList.add("sheet-open");
  fitPagers($("sheet-body"));
}
/**
 * No menu scrolls (owner, Oct 29; Lane 4, path 11): once a sheet is on
 * screen, each pager in a part of it that runs past its foot (the sheet's
 * body, or a split screen's side or main) gives back a row at a time until
 * the part fits, the pager holds one row, or a row given back no longer
 * shortens the part (something else in it is the taller). A screen counts its rows from the
 * window; what sits above a pager (a row of buttons, a long title) is only
 * known once drawn.
 */
function fitPagers(root) {
  // Again once late type and pictures have their size.
  document.fonts?.ready.then(() => fitPagersNow(root));
  for (const image of root.querySelectorAll("img"))
    if (!image.complete)
      image.addEventListener("load", () => fitPagersNow(root), { once: true });
  fitPagersNow(root);
}
/**
 * A list that still scrolls takes the whole rows the room holds, and no more (owner, Nov 23: no
 * scroller "when there's ample dead space"; the CTO's Dec 2 ruling: whole rows, and the panel fits
 * the rows it shows): the box grows by what room is left, cut back to the last whole row, so the
 * panel ends under that row with no blank beneath it.
 */
function growIntoRoom(box) {
  const sheet = $("sheet");
  const tallest = parseFloat(getComputedStyle(sheet).maxHeight);
  if (!Number.isFinite(tallest)) return;
  const hidden = box.scrollHeight - box.clientHeight;
  // The sheet's own room, and the room its column leaves under it where the column beside is taller
  // (Government's members beside a long side): growing there never makes the sheet taller.
  const body = box.closest(".split-body");
  const part = box.closest(".split-main, .split-side");
  const slack =
    body && part
      ? (Math.min(
          body.getBoundingClientRect().bottom,
          $("sheet-body").getBoundingClientRect().bottom,
        ) -
          part.getBoundingClientRect().bottom) /
        uiScale()
      : 0;
  const room =
    Math.max(0, tallest - sheet.getBoundingClientRect().height / uiScale()) +
    Math.max(0, slack);
  if (hidden <= 1) return;
  let next = box.clientHeight + Math.max(0, Math.min(hidden, Math.floor(room)));
  // Rows are taken whole: the foot of the box never cuts one, and a box that scrolls ends on the
  // last row it shows, so no blank sits under it, even when that gives a row back to the panel. A
  // list the room holds entire is left whole. The panel is then as tall as those rows.
  if (next < box.scrollHeight - 1) {
    const whole = wholeRowsWithin(box, next);
    if (whole.height > 0) next = whole.height;
  }
  // The room above is an estimate, and it undercounts a roster screen: the race page stands beside a
  // taller list of races, so the page can grow into the list's height without making the sheet taller,
  // but only a split screen's slack was counted. Each further whole row is tried instead, and kept
  // while the sheet still holds it with nothing scrolling (Dec 5: a race of four candidates stood at
  // one on a 720-pixel window, with two that fit).
  if (next < box.scrollHeight - 1) {
    const part = box.closest(".split-side, .split-main, .roster-page");
    const screen = box.closest(".split-screen");
    const holds = () =>
      sheet.getBoundingClientRect().height / uiScale() <= tallest + 0.5 &&
      ![part, screen, $("sheet-body")].some(
        (node) => node && node.scrollHeight > node.clientHeight + 1,
      );
    for (const edge of wholeRowEdges(box)) {
      if (edge <= next + 0.5) continue;
      box.style.maxHeight = `${Math.ceil(edge)}px`;
      if (!holds()) break;
      next = edge;
    }
  }
  box.style.maxHeight = `${Math.ceil(next)}px`;
}
function fitPagersNow(root, waits = 30) {
  window.requestAnimationFrame(() => {
    // A screen fitted as it is built waits for the sheet to mount it.
    if (!root.isConnected) {
      if (waits > 0) fitPagersNow(root, waits - 1);
      return;
    }
    // A fit starts from the sheet as its content leaves it; a list that still scrolls asks again below.
    $("sheet").style.minHeight = "";
    const over = (node) => node && node.scrollHeight > node.clientHeight + 1;
    for (const box of root.querySelectorAll(".pager")) {
      if (!box.setRows) continue;
      const part = box.closest(".split-side, .split-main");
      // A screen that shares its sheet with dev panels is made shorter than its content; its own
      // overflow counts, so the pager gives rows up and nothing is drawn over a dev panel.
      const screen = box.closest(".split-screen");
      while (
        (over(part) || over(screen) || over($("sheet-body"))) &&
        box.rowCount() > 1
      ) {
        // A row given back only where it makes the part shorter: a list
        // beside a taller page (a race's page of candidates) keeps its rows.
        const tall = over(part)
          ? part
          : over(screen)
            ? screen
            : $("sheet-body");
        const before = tall.scrollHeight;
        box.setRows(box.rowCount() - 1);
        if (tall.scrollHeight < before) continue;
        box.setRows(box.rowCount() + 1);
        break;
      }
      growIntoRoom(box);
      // The pager cuts itself back to whole rows when its grid settles, after this fit: it asks
      // for the room again then.
      if (!box.dataset.grows) {
        box.dataset.grows = "";
        box.addEventListener("pagerfit", () => growIntoRoom(box));
      }
    }
    // The News list is a capped list, not a pager: it takes the room the same way.
    for (const list of root.querySelectorAll(".news-list")) growIntoRoom(list);
    // A side still past its foot: its list of recent votes keeps the newest
    // that fit (at least one).
    for (const part of root.querySelectorAll(".split-side")) {
      const shown = () =>
        [...part.querySelectorAll(".vote-rows .dl")].filter((v) => !v.hidden);
      while (over(part) && shown().length > 1) shown().at(-1).hidden = true;
    }
  });
}
// The rail over the player card: a column of round icons, News among them; it is
// the one menu, Who you are among them, the Guide its own entry (owner, Oct 28,
// point 23: not a tab in Politics). The card under it shows only the date
// and time (owner, Oct 27: "the time and date on the bottom"; no second picture).
// The rail is named from the controls file, so it is mounted once that loads.
void controlsReady.then(() => {
  mountRail(
    $("rings"),
    [
      "who",
      "journal",
      "calendar",
      "money",
      "politics",
      "news",
      "people",
      "travel",
      "guide",
    ],
    controls.titles,
  );
  const politics = $("rings").querySelector('.ring[data-tab="politics"]');
  if (politics) {
    const group = document.createElement("span");
    group.className = "politics-ring-group";
    politics.replaceWith(group);
    debateCount = document.createElement("button");
    debateCount.type = "button";
    debateCount.className = "politics-debate-count";
    group.append(politics, debateCount);
    debateCount.addEventListener("click", () => {
      if (
        me &&
        me === debateOwner &&
        me.id === debatePerson &&
        debateFilings.length
      )
        void backToCampaign(debateFilings[0]);
    });
    drawDebateCount();
  }
  for (const b of document.querySelectorAll("[data-tab]"))
    b.addEventListener("click", () =>
      groupOf(openTab) === b.dataset.tab && b.classList.contains("ring")
        ? closeSheet()
        : openSheet(b.dataset.tab),
    );
});
function closeSheet() {
  openTab = undefined;
  sheetBack = undefined;
  sheetBodyTab = undefined;
  newsShowing = null;
  show("tip", false);
  for (const b of document.querySelectorAll("[data-tab]"))
    b.classList.remove("active");
  show("sheet", false);
  $("game").classList.remove("sheet-open");
}
/** x and Escape: a page opened inside a menu (Where I stand, inside Campaign) goes back to it; a menu closes. */
function leaveSheet() {
  if (sheetBack) sheetBack();
  else closeSheet();
}
/**
 * A page inside the open menu (Where I stand and Give a speech, inside
 * Campaign): its own title in the head, `aside` beside it in place of the
 * tabs, and `back` where x and Escape go. `build` gives the page's nodes.
 */
async function openInsidePage({ title, aside = "", back, build }) {
  const tab = openTab;
  const load = (sheetLoads += 1);
  const body = await build();
  // The menu was closed or another opened while this loaded.
  if (openTab !== tab || sheetLoads !== load) return;
  sheetBack = back;
  $("sheet-title").textContent = title;
  $("sheet-tabs").replaceChildren(
    ...(aside ? [line(aside, "sheet-aside")] : []),
  );
  $("sheet-body").replaceChildren(...body);
  fitPagers($("sheet-body"));
}
$("sheet-close").addEventListener("click", leaveSheet);
// A roster screen's next page is fitted like a sheet just opened (its lists, the panel's height).
$("sheet-body").addEventListener("roster-page", (event) => {
  fitPagers(event.target);
});
document.addEventListener("fullscreenchange", () => {
  const checkbox = document.querySelector('[data-testid="options-fullscreen"]');
  if (checkbox) checkbox.checked = Boolean(document.fullscreenElement);
});

fitUiScale();
window.addEventListener("resize", fitUiScale);
window.addEventListener("resize", () => {
  if (!$("person").hidden) endStoryOnWholeLine($("person-facts"));
});

// A dock that comes into view under a resting pointer (the click that began the
// life, a scene that ends, a sheet that closes) shows no hover light until the
// pointer moves: nothing glows on its own (owner, Nov 23, N8-P12). It watches
// every panel that hides the dock, not only the rail's own `hidden`.
{
  const dock = $("dock");
  const dockShown = () =>
    !$("rings").hidden && getComputedStyle($("rings")).display !== "none";
  let wasShown = dockShown();
  const unsettle = () => dock.classList.remove("settling");
  const watch = () => {
    const shown = dockShown();
    if (shown && !wasShown) {
      dock.classList.add("settling");
      window.addEventListener("pointermove", unsettle, {
        once: true,
        capture: true,
      });
    }
    wasShown = shown;
  };
  const observer = new MutationObserver(watch);
  for (const id of [
    "rings",
    "game",
    "talk",
    "meeting",
    "desk",
    "election-day",
    "returns",
    "ballot",
    "sheet",
  ])
    if ($(id))
      observer.observe($(id), {
        attributes: true,
        attributeFilter: ["hidden", "class"],
      });
}

// ---- New life ----
// The title screen: a national scene or event, full window, that moves on with
// each visit (owner, Oct 8 and Oct 14). Continue resumes the life in progress.
let titleLife = null;
// Every saved life the title offers (Saved games), the most recently played first.
let titleSaves = [];
// The painting drifts by CSS while the title is open; every few seconds the
// next scene of the day's rotation fades in over it.
function rotateTitle(scenes, seconds) {
  let at = 0;
  const next = $("backdrop-next");
  // The rotation runs only on the title menu itself: a creator panel keeps the
  // painting it opened on (owner, Oct 28: "the double background jump").
  const onTitleMenu = () => !$("front").hidden && !$("front-main").hidden;
  setInterval(() => {
    if (lessMotionOn()) return;
    if (!onTitleMenu()) return;
    at = (at + 1) % scenes.length;
    next.src = scenes[at].backdrop.url;
    next.onload = () => {
      next.onload = null;
      next.classList.add("fading");
      setTimeout(() => {
        if (!onTitleMenu()) return next.classList.remove("fading");
        // One picture, one fade: both layers drift on the same clock, so the
        // base takes the new picture underneath and the top layer clears at once
        // (no second fade, no restarted zoom; owner, Nov 8 P1).
        const back = $("backdrop");
        const clear = () => {
          back.onload = null;
          next.style.transition = "none";
          next.classList.remove("fading");
          void next.offsetWidth;
          next.style.transition = "";
        };
        back.onload = clear;
        back.src = next.src;
        if (back.complete) clear();
      }, 3100);
    };
  }, seconds * 1000);
}
/** Options' date style: kept in the browser and told to the server, which words dates too. */
const DATES_KEY = "ocd-numeric-dates";
async function setDateStyle(numeric) {
  setNumericDates(numeric);
  try {
    localStorage.setItem(DATES_KEY, numeric ? "1" : "0");
  } catch {
    /* private window: the setting lasts until the page closes */
  }
  await post(`/api/date-style?numeric=${numeric ? 1 : 0}`);
}
function restoreDateStyle() {
  let numeric = false;
  try {
    numeric = localStorage.getItem(DATES_KEY) === "1";
  } catch {
    // Without storage the long dates stand.
  }
  return setDateStyle(numeric);
}

/** The title from the server: its painting, the life to continue and every saved life. */
async function refreshTitle() {
  const title = await api("/api/title");
  if (!$("front").hidden) setBackdrop(title.backdrop);
  if (title.scenes?.length > 1) rotateTitle(title.scenes, title.rotateSeconds);
  titleLife = title.life;
  titleSaves = title.saves ?? [];
  $("front-continue").disabled = !titleLife;
  show("front-life", Boolean(titleLife));
  show("front-continue", Boolean(titleLife));
  show("front-saves", titleSaves.length > 0);
  $("front-name").textContent = titleLife?.name ?? "";
  // As drawn: what they hold, or where they live when they hold nothing.
  $("front-place").textContent =
    titleLife?.office ?? titleLife?.placeName ?? "";
  void controlsReady.then(() => {
    $("front-continue").textContent = controls.title.keepPlaying;
  });
  $("front-continue-bust").replaceChildren(
    ...(titleLife?.face
      ? [drawFace(titleLife.face, { shape: "bust", column: 590 })]
      : []),
  );
  // New game's two choices, each under its busts (the mock's fr-new): someone
  // starting out, and three who hold office.
  $("new-start-busts").replaceChildren(
    ...(title.newGame?.start
      ? [drawFace(title.newGame.start, { shape: "bust", column: 210 })]
      : []),
  );
  $("new-advanced-busts").replaceChildren(
    ...(title.newGame?.advanced ?? []).map((face) =>
      drawFace(face, { shape: "bust", column: 132 }),
    ),
  );
}
restoreLessMotion();
void restoreDateStyle().then(refreshTitle);
/**
 * A saved life not in play is loaded first, behind the loading card: the
 * server replays its requests (POST /api/load), then it opens as Continue does.
 */
async function loadSavedLife(life) {
  frontPanel(null);
  document.querySelector("#front > .title").textContent = life.placeName ?? "";
  const bar = document.querySelector("#front .progress");
  const progress = followBuild(bar, $("front-status"), api, true);
  try {
    return await post(`/api/load?save=${encodeURIComponent(life.saveId)}`);
  } catch (error) {
    bar.hidden = true;
    $("front-status").textContent = error.message;
    frontPanel("front-main");
    return null;
  } finally {
    progress.stop();
  }
}
/** Continue, or Load in Saved games: the life opens where it was. */
async function continueLife(chosen) {
  const life = chosen.playing ? chosen : await loadSavedLife(chosen);
  if (!life) return;
  titleLife = { ...life, playing: true };
  me = {
    id: life.personId,
    placeName: life.placeName,
    date: life.date,
    minuteOfDay: life.minuteOfDay,
    names: {},
  };
  show("front", false);
  for (const id of ["rings", "card"]) show(id, true);
  $("game").classList.add("in-play");
  if (life.packet) renderPacket(life.packet);
  if (life.homeTalk) {
    renderTalk(life.homeTalk);
    return;
  }
  await refresh();
  if (life.pageTalk) {
    renderTalk(life.pageTalk);
    return;
  }
  if (life.pendingCall) return showStory(life.pendingCall);
  const square = await api("/api/campaign/square");
  if (square?.id) return showCampaignTalk(square);
  const door = await api("/api/story/door");
  if (door?.id) return showCampaignTalk(door);
  // Still the opening evening: the night's paper is back on the table, read
  // from the kept opening, until living on clears it.
  const opening = await api(
    `/api/opening?id=${encodeURIComponent(life.personId)}`,
  );
  if (opening?.home?.date === life.date)
    showNewsSurface(await nightsNews(life.personId));
}
$("front-continue").addEventListener("click", () => {
  if (titleLife) void continueLife(titleLife);
});
// The desktop window closes (and the app quits); a browser tab has no Quit.
if (window.location.protocol === "app:") {
  show("front-quit", true);
  $("front-quit").addEventListener("click", () => window.close());
}
// The seed draws a world; Random draws a new one (Oct 13 front).
const drawSeed = () =>
  api("/api/seed").then((value) => {
    $("seed").value = value.seed;
    // The opening day is shown in words; the world is asked for it by its record date.
    $("date").value = dateWords(value.date);
    $("date").dataset.iso = value.date;
  });
void drawSeed();
$("seed-random").addEventListener("click", () => void drawSeed());
/** What the player changed from real data; nothing means a real world. */
// The world's settings, as the approved world screen draws them: a row of arrows over
// the figure each step means (owner, Nov 8: "the figure itself in each control"). The
// chosen step of each row is kept here; the server reads the settings it makes.
const worldStep = {};
function worldWords(row, value) {
  const w = controls.worldSettings;
  const words = (template, n) => template.replace("{n}", String(n));
  if (row.id === "population")
    return value === null ? w.real : words(w.people, count(value));
  if (row.id === "lean")
    return value === 0
      ? w.even
      : words(value < 0 ? w.left : w.right, Math.round(Math.abs(value) * 100));
  if (value === 1) return w.usual;
  const percent = Math.round(Math.abs(value - 1) * 100);
  return words(value > 1 ? w.more : w.less, percent);
}
const usualStep = (row) =>
  row.values.findIndex(
    (v) => v === null || v === 1 || (row.id === "lean" && v === 0),
  );
function count(n) {
  return new Intl.NumberFormat("en-US").format(n);
}
function drawWorldRows() {
  const holder = $("world-rows");
  if (!controls.worldSettings || !holder) return;
  holder.replaceChildren(
    ...controls.worldSettings.rows.map((row) => {
      worldStep[row.id] ??= usualStep(row);
      const at = worldStep[row.id];
      return lookRow(
        {
          id: `world-${row.id}`,
          label: row.label,
          value: worldWords(row, row.values[at]),
        },
        {
          onMove: (_id, by) => {
            worldStep[row.id] = Math.max(
              0,
              Math.min(row.values.length - 1, at + by),
            );
            drawWorldRows();
          },
          arrowLabel: (by, r) =>
            controls.creator[by < 0 ? "previous" : "next"].replace(
              "{row}",
              r.label.toLowerCase(),
            ),
        },
      );
    }),
  );
}
function worldSettings() {
  const chosen = {};
  for (const row of controls.worldSettings.rows) {
    const value = row.values[worldStep[row.id] ?? usualStep(row)];
    if (value !== null && value !== 1 && !(row.id === "lean" && value === 0))
      chosen[row.id] = value;
  }
  const pick = (ids) =>
    Object.fromEntries(
      ids
        .filter(([, id]) => chosen[id] !== undefined)
        .map(([key, id]) => [key, chosen[id]]),
    );
  const economy = pick([
    ["wages", "wages"],
    ["householdCash", "cash"],
    ["outsideDemand", "demand"],
  ]);
  const politics = pick([
    ["leanShift", "lean"],
    ["turnout", "turnout"],
  ]);
  const settings = {
    ...(chosen.population !== undefined
      ? { population: chosen.population }
      : {}),
    ...(Object.keys(economy).length ? { economy } : {}),
    ...(Object.keys(politics).length ? { politics } : {}),
  };
  return Object.keys(settings).length ? settings : undefined;
}
$("front-options").addEventListener("click", () => openSheet("options"));
$("front-saves").addEventListener("click", () => openSheet("saves"));
$("front-patch-notes").addEventListener("click", () => openSheet("patchNotes"));
// Dev mode is a setting in Options, off by default; its controls show while it is on.
onDevMode((dev) => {
  if (dev) $("talk-silent").before(gapButton);
  else gapButton.remove();
});
restoreDevMode();
restoreColorBlind();
if (devModeOn()) $("talk-silent").before(gapButton);
// New game: Custom world (the world's settings, then the creator), Start a
// life (the creator) or New world (straight in, a random person and place).
const FRONT_PANELS = [
  "front-main",
  "front-new",
  "front-advanced",
  "front-pick",
  "cr-screen",
];
/**
 * Where the close X on the front takes you from each panel: one level out. There is no Back
 * button on any menu (owner, Oct 28: "Remove every Continue and Back from every menu").
 */
const FRONT_OUT = {
  "front-new": () => frontPanel("front-main"),
  "front-advanced": () => frontPanel("front-new"),
  "front-pick": () => frontPanel("front-advanced"),
  "cr-screen": () => {
    filledIn();
    hideTowns();
    frontPanel("front-new");
  },
};
document.getElementById("front-close")?.addEventListener("click", () => {
  const here = FRONT_PANELS.find((id) => !document.getElementById(id).hidden);
  FRONT_OUT[here]?.();
});
show("front-close", false);
// Restore the title after leaving a front panel.
const GAME_TITLE = document.querySelector("#front > .title")?.textContent ?? "";
function frontPanel(name) {
  for (const id of FRONT_PANELS) show(id, id === name);
  // A sheet opened over the title (Patch notes, Options, Saves) closes when a front panel
  // opens, so New game never sits under it (owner, Nov 23, P2).
  if (openTab !== undefined) closeSheet();
  // The close X is on every front panel but the title menu itself.
  show("front-close", name !== "front-main" && name !== null);
  // Each panel is named for what it is (the Nov 8 front mock), not by the game's name.
  const title = document.querySelector("#front > .title");
  if (name === "front-main") title.textContent = GAME_TITLE;
  else if (title && controls.frontTitles?.[name])
    title.textContent = controls.frontTitles[name];
  // The loading card (no panel) sits in the top-left corner (owner, Oct 14).
  $("front").classList.toggle("loading", name === null);
  // The loading page is headed by the place, once a caller names one.
  if (name === null) title.textContent = "";
}
// What the creator has chosen so far (the Oct 12 SetupScreen's setup).
const setup = {
  custom: false,
  seed: "",
  gender: null,
  nameDraws: 0,
  birthdayDraws: 0,
  appearanceDraws: 0,
  state: null,
  town: null,
  placeDraws: 0,
  recipe: null,
  initial: null,
  previous: [],
  // The creator's open tab of clothes and the look last shown, so a tab flips at once.
  lookTab: "everyday",
  lookView: null,
  // The rows the player locked: Randomize leaves them as they are (owner, Dec 1).
  locks: new Set(),
};
/** A row's lock: lit while it is locked, so Randomize skips the row. */
function lockFor(id, rowName) {
  return lockToggle({
    id,
    name: (controls.creator.lock ?? "").replace("{row}", rowName),
    locked: setup.locks.has(id),
    onToggle: (on) => setup.locks[on ? "add" : "delete"](id),
  });
}
/** Puts each lockable row's lock before its name, once the creator's words are in. */
function attachLocks() {
  for (const host of document.querySelectorAll("#cr-screen [data-lockable]")) {
    if (host.querySelector(":scope > .label-cell")) continue;
    const id = host.dataset.lockable;
    lockLabel(
      host.querySelector(":scope > .label"),
      lockFor(id, controls.creator.rows[id] ?? ""),
    );
  }
}
/** A record value as the player reads it: an ISO date in words, else as kept. */
function dateOrValue(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? dateWords(value) : value;
}
/** The birthday: one date picker in the game's look. The years a month and day allow come from the server. */
let birthday = null;
/** Draws the date picker once the creator's words are in. */
function drawBirthday() {
  birthday = datePicker({
    onChange: showDetails,
    labels: controls.datePicker,
    monthNames: MONTH_NAMES,
    yearsFor: async (month, day) => {
      const { start, years } = await api(
        `/api/creator/years?month=${month}&day=${day}`,
      );
      setup.start = start;
      return years;
    },
  });
  $("cr-birthday").append(birthday);
}
/** A filled field drops its missing mark and the line at the bottom. */
function filledIn() {
  for (const group of document.querySelectorAll("#cr-screen .missing"))
    group.classList.remove("missing");
  $("front-status").textContent = "";
}
for (const id of ["cr-given", "cr-family"])
  $(id).addEventListener("input", filledIn);
function markGender(g) {
  setup.gender = g;
  filledIn();
  // The look, and the person in it, appear only once a gender is picked (owner, Nov 17).
  $("cr-look-col").classList.remove("waiting");
  for (const b of document.querySelectorAll("[data-gender]")) {
    const on = b.dataset.gender === g;
    b.setAttribute("aria-pressed", String(on));
  }
}
function pickGender(g) {
  markGender(g);
  void openLook();
}
for (const b of document.querySelectorAll("[data-gender]"))
  b.addEventListener("click", () => pickGender(b.dataset.gender));
async function setBirthday(b) {
  await birthday.set(b);
  showDetails();
}
/** The birthday a new creator opens on: the youngest a life may begin at, 18, unless one is picked (owner, Nov 16 and 17). */
async function defaultBirthday() {
  await birthday.set({ year: 9999, month: 1, day: 1 });
}

/** Opens the creator for Start a life. */
async function openCreator() {
  // The seed Advanced holds, drawn when the page loads, draws the world.
  setup.seed = $("seed").value || (await api("/api/seed")).seed;
  await controlsReady;
  if (!birthday) drawBirthday();
  if (!birthday.get().year) await defaultBirthday();
  attachLocks();
  fitCreator();
  markLookButtons();
  frontPanel("cr-screen");
}
$("new-life").addEventListener("click", () => {
  $("front-status").textContent = "";
  frontPanel("front-new");
});
$("new-advanced").addEventListener("click", () => {
  drawWorldRows();
  frontPanel("front-advanced");
});
$("new-start").addEventListener("click", () => void openCreator());
$("new-world").addEventListener("click", () => startLife({ custom: true }));
$("advanced-build").addEventListener(
  "click",
  () => void startLife({ custom: true, pick: true }),
);
// Begin names what is still missing and marks it, until it is filled (owner, Oct 28: "It
// should flash red, or say what is missing at the bottom").
function missingForBegin() {
  const given = $("cr-given").value.trim();
  const family = $("cr-family").value.trim();
  if (!setup.gender)
    return { group: "gender-choices", text: controls.creator.missingGender };
  if (!given || !family)
    return { group: "creator-name", text: controls.creator.missingName };
  if (!setup.town)
    return {
      group: "creator-stage-place",
      text: controls.creator.missingPlace,
    };
  return null;
}
function showDetails() {
  if (!setup.town || !setup.start || !birthday?.get().year) return;
  const { year, month, day } = birthday.get();
  const [y, m, d] = setup.start.split("-").map(Number);
  const age = y - year - Number(month > m || (month === m && day > d));
  $("cr-details").textContent = controls.creator.livesIn
    .replace("{age}", String(age))
    .replace(
      "{town}",
      setup.town.name.endsWith(`, ${setup.state.name}`)
        ? setup.town.name.slice(0, -setup.state.name.length - 2)
        : setup.town.name,
    );
}
function nameFigure() {
  $("cr-figure-name").textContent =
    `${$("cr-given").value.trim()} ${$("cr-family").value.trim()}`.trim();
}
for (const id of ["cr-given", "cr-family"])
  $(id).addEventListener("input", nameFigure);

// Where are you from: one typed field. What is typed finds towns in every state (a few at a
// time, so the list never scrolls); choosing one fills the state too (owner, Dec 1: "the town is typed").
let townAsk = 0;
async function listTowns() {
  const ask = ++townAsk;
  const typed = $("cr-town-search").value.trim();
  const plate = $("cr-towns");
  if (!typed) {
    hideTowns();
    return;
  }
  const towns = await api(
    `/api/creator/places?${new URLSearchParams({ q: typed, seed: setup.seed })}`,
  );
  if (ask !== townAsk) return;
  const count = new Intl.NumberFormat("en-US");
  const words = controls.creator ?? {};
  plate.replaceChildren(
    ...towns.map((t) =>
      townRow(
        t,
        words,
        (n) => count.format(n),
        (town) => {
          setup.state = town.state;
          holdCapitol(town.state);
          setup.town = town;
          showPlaceName();
          filledIn();
          $("cr-town-search").value = "";
          hideTowns();
        },
      ),
    ),
  );
  plate.hidden = towns.length === 0;
  $("cr-town-search").setAttribute("aria-expanded", String(!plate.hidden));
}
function hideTowns() {
  townAsk++;
  $("cr-towns").hidden = true;
  $("cr-town-search").setAttribute("aria-expanded", "false");
}
$("cr-town-search").addEventListener("input", () => void listTowns());
$("cr-town-search").addEventListener("focus", () => {
  if ($("cr-town-search").value) void listTowns();
});
document.addEventListener("pointerdown", (event) => {
  if (!$("cr-screen").hidden && !$("cr-town-pick").contains(event.target))
    hideTowns();
});

// The three columns keep their proportions below the common 1440 by 900 scale.
function fitCreator() {
  $("front").style.setProperty(
    "--creator-scale",
    String(Math.min(1, viewWidth() / 1440, viewHeight() / 900)),
  );
}
window.addEventListener("resize", fitCreator);
/** Draws the portrait, keeping the one being left up until the new one has every piece, so it is never blank while the look changes (owner, Nov 16, N16-9). */
function drawPortrait(view, tab) {
  const portrait = drawFace(view.faces[tab], { shape: "bust", column: 316 });
  const portraitTurn = (setup.portraitTurn = (setup.portraitTurn ?? 0) + 1);
  const arrived = portrait.querySelector(".bust-stack")?.ready;
  const put = () => {
    $("cr-bust").replaceChildren(portrait);
  };
  if (!arrived || !$("cr-bust").firstChild) put();
  else
    void arrived.then(() => {
      if (portraitTurn === setup.portraitTurn) put();
    });
}
function showLook(view) {
  setup.recipe = view.recipe;
  setup.lookView = view;
  const tab = setup.lookTab;
  drawPortrait(view, tab);
  const row = (r) =>
    lookRow(r, {
      onPick: (id, option) => void pickLook(id, option),
      picture: (option) => drawFace(option.face, { shape: option.picture }),
      lock: (r) => lockFor(r.id, r.label),
    });
  const tabs = Object.entries(controls.creator.lookTabs).filter(([key]) =>
    view.rows.some((r) => r.tab === key),
  );
  $("cr-tabs").replaceChildren(
    ...(tabs.length
      ? [
          tabBar({
            attr: "lookTab",
            className: "look-tabs",
            active: tab,
            tabs: tabs.map(([key, label]) => ({
              key,
              label,
              onSelect: () => {
                setup.lookTab = key;
                showLook(setup.lookView);
              },
            })),
          }),
        ]
      : []),
  );
  $("cr-rows").replaceChildren(
    ...view.rows.filter((r) => !r.tab || r.tab === tab).map(row),
  );
  markLookButtons();
}
/** Reset and Undo are pressable only once there is a change to undo; disabled, each says why on hover. */
function markLookButtons() {
  $("cr-reset").disabled =
    JSON.stringify(setup.recipe) === JSON.stringify(setup.initial);
  giveReason(
    $("cr-reset"),
    $("cr-reset").disabled ? (controls.creator?.nothingToReset ?? "") : "",
  );
  $("cr-undo").disabled = setup.previous.length === 0;
  giveReason(
    $("cr-undo"),
    $("cr-undo").disabled ? (controls.creator?.nothingToUndo ?? "") : "",
  );
}
const lookQuery = (extra) =>
  new URLSearchParams({
    seed: setup.seed,
    gender: setup.gender,
    draw: setup.appearanceDraws,
    ...extra,
  });
async function openLook() {
  if (!setup.recipe || setup.lookGender !== setup.gender) {
    setup.lookGender = setup.gender;
    setup.previous = [];
    const view = await api(`/api/creator/appearance?${lookQuery({})}`);
    setup.initial = view.recipe;
    showLook(view);
  } else
    showLook(
      await api(
        `/api/creator/appearance?${lookQuery({ recipe: JSON.stringify(setup.recipe) })}`,
      ),
    );
}
/** The place chosen or drawn in Where I live. */
function showPlaceName() {
  showDetails();
  // A town record's name may already carry its state ("Pewaukee, Wisconsin").
  $("cr-place-summary-name").textContent = setup.town.name.includes(
    setup.state.name,
  )
    ? setup.town.name
    : `${setup.town.name}, ${setup.state.name}`;
}
async function pickLook(row, pick) {
  const view = await post(
    `/api/creator/appearance?${lookQuery({ recipe: JSON.stringify(setup.recipe), row, pick })}`,
  );
  setup.previous = [...setup.previous, setup.recipe].slice(-20);
  showLook(view);
}
async function setLook(recipe, keepHistory) {
  if (keepHistory)
    setup.previous = [...setup.previous, setup.recipe].slice(-20);
  showLook(
    await api(
      `/api/creator/appearance?${lookQuery({ recipe: JSON.stringify(recipe) })}`,
    ),
  );
}
/**
 * Starts loading the chosen state's capitol the moment the state is chosen, so
 * it is already painted when Begin shows it behind the loading card, with the
 * place's name and not a moment after it (the Player on #9995).
 */
let heldCapitol = null;
function holdCapitol(state) {
  if (!state?.capitol || heldCapitol?.url === state.capitol) return;
  const held = { url: state.capitol, blob: null };
  heldCapitol = held;
  fetch(state.capitol)
    .then((response) => response.blob())
    .then((blob) => {
      held.blob = window.URL.createObjectURL(blob);
    })
    .catch(() => {});
}
/**
 * Puts a picture behind the room and waits until the room itself can paint it,
 * no longer than a moment, so a card that appears after it never shows an older one.
 */
async function showBackdrop(url) {
  const backdrop = $("backdrop");
  backdrop.src = url;
  await Promise.race([
    backdrop.decode().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, CAPITOL_WAIT_MS)),
  ]);
}
/** The longest the loading card waits for a capitol picture, in milliseconds. Engineering value. */
const CAPITOL_WAIT_MS = 800;
/** The picture to show for a state's capitol: the one already in hand, else its address. */
const capitolSrc = (url) =>
  heldCapitol?.url === url && heldCapitol.blob ? heldCapitol.blob : url;
// Randomize draws the whole character (owner, Nov 17: "you should be able to randomize an
// entire character"): gender, name, birthday, place and look, on the creator's seed. A row the
// player locked stays as it is (owner, Dec 1). A locked look row, like a locked gender, keeps the
// gender: the look's pictures belong to it.
$("cr-random").addEventListener("click", async () => {
  setup.nameDraws++;
  setup.birthdayDraws++;
  setup.placeDraws++;
  setup.appearanceDraws++;
  const draw = setup.nameDraws;
  const was = setup.lookView?.rows ?? [];
  const lockedLook = was.filter((row) => setup.locks.has(row.id));
  const keepGender =
    setup.gender && (setup.locks.has("gender") || lockedLook.length > 0);
  const who = await api(
    `/api/creator/character?${new URLSearchParams({ seed: setup.seed, draw })}`,
  );
  // A newer press has gone out since: its draw is the one that lands.
  const stale = () => draw !== setup.nameDraws;
  if (stale()) return;
  const gender = keepGender ? setup.gender : who.gender;
  if (!setup.locks.has("town")) {
    setup.state = who.place.state;
    holdCapitol(setup.state);
    setup.town = who.place.town;
    showPlaceName();
  }
  if (!setup.locks.has("name")) {
    const name =
      gender === who.gender
        ? who.name
        : await api(
            `/api/creator/name?${new URLSearchParams({ seed: setup.seed, draw, gender })}`,
          );
    if (stale()) return;
    $("cr-given").value = name.givenName;
    $("cr-family").value = name.familyName;
    nameFigure();
  }
  if (!setup.locks.has("birthday")) await setBirthday(who.birthday);
  markGender(gender);
  let look =
    gender === who.gender
      ? who.look
      : await api(`/api/creator/appearance?${lookQuery({})}`);
  if (stale()) return;
  // The locked rows go back on the drawn look, each by the pick that was on it.
  for (const row of lockedLook) {
    const pick = row.options?.find((option) => option.chosen)?.id;
    // Only a pick the drawn look offers goes back on: a row the look does not have (a top's color
    // with no top yet), or a choice it does not list, is left as drawn.
    const offered = look.rows.find((r) => r.id === row.id);
    if (!pick || !offered?.options?.some((option) => option.id === pick))
      continue;
    look = await post(
      `/api/creator/appearance?${lookQuery({ recipe: JSON.stringify(look.recipe), row: row.id, pick })}`,
    );
  }
  if (stale()) return;
  setup.previous = [];
  setup.initial = look.recipe;
  showLook(look);
  setup.lookGender = gender;
  filledIn();
});
$("cr-reset").addEventListener(
  "click",
  () => void setLook(setup.initial, true),
);
$("cr-undo").addEventListener("click", () => {
  const last = setup.previous.pop();
  if (last) void setLook(last, false);
});
$("cr-begin").addEventListener("click", () => {
  const missing = missingForBegin();
  if (missing) {
    $("front-status").textContent = missing.text;
    document
      .querySelector(`[data-testid="${missing.group}"]`)
      .classList.add("missing");
    return;
  }
  void startLife({
    placeKey: setup.town.key,
    person: {
      givenName: $("cr-given").value.trim(),
      familyName: $("cr-family").value.trim(),
      gender: setup.gender,
      birthYear: birthday.get().year,
      birthMonth: birthday.get().month,
      birthDay: birthday.get().day,
      recipe: setup.recipe,
    },
  });
});
const placeControls = ["new-world", "advanced-build", "cr-begin"];

/** Advanced start: everyone who holds an office in the built world, to play as. */
async function offerPlayAs(life) {
  const holders = await api("/api/advanced/officeholders");
  const labels = controls.advanced;
  const list = $("pick-list");
  let chosen = null;
  const choose = async (holder) => {
    chosen = holder;
    draw();
    const { face } = await api(
      `/api/advanced/officeholder-face?id=${encodeURIComponent(holder.personId)}`,
    );
    if (chosen !== holder) return;
    $("pick-detail").replaceChildren(
      playAsDetail(holder, {
        face,
        labels,
        levels: controls.levels,
        onPlay: () => void enterAs(life, holder.personId),
      }),
    );
  };
  const draw = () => {
    const found = holders.filter((h) =>
      `${h.name} ${h.title} ${h.government}`
        .toLowerCase()
        .includes($("pick-search").value.trim().toLowerCase()),
    );
    list.replaceChildren(
      ...playAsList(found.slice(0, 200), {
        levels: controls.levels,
        selected: chosen?.personId,
        onSelect: (holder) => void choose(holder),
      }),
      ...(found.length === 0 ? [noteLine(labels.none)] : []),
    );
  };
  $("pick-search").oninput = draw;
  $("pick-detail").replaceChildren();
  draw();
  show("front-status", false);
  document.querySelector("#front .progress").hidden = true;
  frontPanel("front-pick");
  for (const id of placeControls) $(id).disabled = false;
}
async function enterAs(life, personId) {
  frontPanel(null);
  try {
    await openLife({
      ...life,
      ...(await post(
        `/api/play?${new URLSearchParams({ id: personId, opens: "1" })}`,
      )),
    });
  } catch (error) {
    $("front-status").textContent = error.message;
    show("front-status", true);
    frontPanel("front-pick");
  }
}
/**
 * A game opens on this person's evening: the player New game made, or whoever was picked in Play as.
 * Everything is made ready behind the loading card, which goes when the first box is drawn.
 */
async function openLife(life) {
  scenesShown.clear();
  failedOnce.clear();
  const opening = await api(
    `/api/opening?id=${encodeURIComponent(life.personId)}`,
  );
  me = {
    id: life.personId,
    placeName: life.placeName,
    date: life.date,
    names: life.names,
  };
  if (opening?.home) me.minuteOfDay = opening.home.minuteOfDay;
  renderPacket(life.packet);
  await refresh({ keepBackdrop: Boolean(life.sceneMomentId) });
  const news = await nightsNews(life.personId);
  // The address the director staged for the evening plays first and sets the one
  // backdrop the opening loads. The night's news waits until the speech ends (C5;
  // owner, Nov 7: "News pop-ups wait until the scene ends"). The scene says its own
  // arrival; nothing lands the player twice (owner, Nov 23, P7 and P19: "I thought I
  // was sitting at the kitchen table"). The server names no scene only for a President,
  // who gives the address.
  if (life.sceneMomentId) await showStory(life.sceneMomentId);
  show("front", false);
  for (const id of ["rings", "card"]) show(id, true);
  $("game").classList.add("in-play");
  await showYouNote();
  showNewsSurface(news);
}

async function startLife({ custom = false, pick = false, placeKey, person }) {
  calendarLife.controller.abort();
  calendarLife = freshCalendar();
  for (const id of placeControls) $(id).disabled = true;
  // The loading card: the panel holds only the progress over the scene.
  // Loading shows the player's state (owner, Nov 16): its capitol behind the
  // card, from the state chosen in the creator, or the drawn one once known.
  if (placeKey && setup.state?.capitol)
    await showBackdrop(capitolSrc(setup.state.capitol));
  frontPanel(null);
  if (placeKey && setup.town)
    document.querySelector("#front > .title").textContent =
      setup.town.name.endsWith(`, ${setup.state.name}`)
        ? setup.town.name
        : `${setup.town.name}, ${setup.state.name}`;
  const bar = document.querySelector("#front .progress");
  const progress = followBuild(bar, $("front-status"), api);
  try {
    const settings = custom ? worldSettings() : undefined;
    // Outside Custom world, a fresh seed draws the world.
    const seed = custom
      ? $("seed").value
      : setup.seed || (await api("/api/seed")).seed;
    const life = await post(
      `/api/newlife?${new URLSearchParams({ seed, date: $("date").dataset.iso, ...(placeKey ? { placeKey } : {}), ...(person ? { person: JSON.stringify(person) } : {}), ...(settings ? { settings: JSON.stringify(settings) } : {}), ...(pick ? { pick: "1" } : {}) })}`,
    );
    if (life.capitol) $("backdrop").src = life.capitol;
    // Advanced: the world is built; choose whom to play, with no address.
    if (pick) {
      await offerPlayAs(life);
      return;
    }
    await openLife(life);
  } catch (error) {
    bar.hidden = true;
    $("front-status").textContent = error.message;
    for (const id of placeControls) $(id).disabled = false;
    frontPanel(person ? "cr-screen" : "front-new");
  } finally {
    progress.stop();
  }
}
