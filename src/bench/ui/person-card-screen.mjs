/* global URLSearchParams, requestAnimationFrame, getComputedStyle */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: personCardNode takes the page's context first.
import {
  introText,
  peopleSentence,
  stripSection,
  perkList,
  dotRows,
  stripScreen,
} from "./strips.mjs";
import { dateWords } from "../../english/plain-words.mjs";
import { devModeOn } from "./dev-setting.mjs";
import { devMemorySection } from "./dev-memory.mjs";
import { devRecordsSection } from "./dev-records.mjs";
import { devPersonSection } from "./dev-person.mjs";
import { devViewNodes } from "./dev-views.mjs";

/**
 * The bust column's share of the full bust, by how much a card has to tell
 * (the weight is its history lines, record rows, ties and people): a card of
 * this many or fewer stands the smaller bust, so the panel stays the height
 * of its text and is not mostly empty (Replay on #10337, Nov 24).
 */
const CARD_BUSTS = [
  { weight: 11, share: 0.76 },
  { weight: 18, share: 0.89 },
];

/**
 * Sets a card's text a step smaller, in steps, while any column still runs past
 * the panel (a very long story is one column and is never split or cut off,
 * owner, Nov 23 and CTO, Nov 24). Waits until the card is on screen, because it
 * measures it.
 */
async function fitCard(root) {
  for (
    let frame = 0;
    frame < 120 && !root.getBoundingClientRect().height;
    frame++
  )
    await new Promise((resolve) => requestAnimationFrame(resolve));
  const panel = root.closest(".roster-page, #person");
  if (!panel || !root.getBoundingClientRect().height) return;
  const limit =
    panel.getBoundingClientRect().bottom -
    parseFloat(getComputedStyle(panel).paddingBottom) -
    8;
  // A short middle column beside a long story leaves an empty block under it
  // (Replay on #10337, Nov 24, the sheriff's card): the story then stands
  // under the sections in one wide column, whole, in the order it was told.
  const split = root.querySelector(".mx3cols:not(.one)");
  const [front, back] = split ? split.querySelectorAll(".mx3col") : [];
  // Each column's text, not the section stretched to the panel's foot.
  const filled = (column) =>
    Math.max(
      0,
      ...[...column.querySelectorAll("p, .dotrow, h3, .perk")].map(
        (mark) =>
          mark.getBoundingClientRect().bottom -
          column.getBoundingClientRect().top,
      ),
    );
  // Two columns of unlike height (the President's long record beside a short
  // story): the leading sections of the first column stand above the story,
  // while that makes the taller of the two shorter. The story stays whole and
  // last, and the sections keep their order.
  if (back && root.querySelector(".mx3cols:not(.one)"))
    while (front.children.length > 1) {
      const before = Math.max(filled(front), filled(back));
      const moved = front.firstElementChild;
      back.prepend(moved);
      if (Math.max(filled(front), filled(back)) < before - 8) continue;
      front.prepend(moved);
      break;
    }
  const leftHeight = filled(root.querySelector(".mx3left"));
  if (
    back &&
    filled(front) * 2 < filled(back) &&
    filled(back) > leftHeight * 0.8
  ) {
    front.append(...back.children);
    back.remove();
    split.classList.add("one");
  }
  // A bust column taller than the story beside it leaves the rest of the card
  // empty (the Replay's President and sheriff, Nov 24: "no empty half"): the
  // story and the people line are set a little larger, up to a third, until
  // the column ends with the bust.
  const marks = ".mxbust, p, .dotrow, h3, .perk";
  const bottomOf = (selector) =>
    Math.max(
      0,
      ...[...root.querySelectorAll(selector)].map(
        (mark) => mark.getBoundingClientRect().bottom,
      ),
    );
  const lastColumn = ".mx3cols > .mx3col:last-child";
  const runsPast = () =>
    [...root.querySelectorAll(".mx3left, .mx3col")].some((column) =>
      [...column.querySelectorAll(marks)].some(
        (mark) => mark.getBoundingClientRect().bottom > limit,
      ),
    );
  if (!runsPast())
    for (
      let scale = 1.04;
      scale <= 1.36 &&
      bottomOf(`${lastColumn} :is(${marks})`) + 40 <
        bottomOf(`.mx3left :is(${marks})`);
      scale += 0.04
    ) {
      root.style.setProperty("--card-scale", String(scale));
      if (runsPast()) {
        root.style.setProperty("--card-scale", String(scale - 0.04));
        break;
      }
    }
  for (let scale = 0.96; runsPast() && scale >= 0.7; scale -= 0.04)
    root.style.setProperty("--card-scale", String(scale));
}

export async function personCardNode(
  ctx,
  person,
  stillWanted = () => true,
  openOther = (other) => ctx.showPerson(other),
) {
  const c = await ctx.api(
    `/api/known?${new URLSearchParams({ id: ctx.me.id, other: person.personId })}`,
  );
  await ctx.controlsReady;
  if (!stillWanted()) return null;
  const labels = ctx.controls.person;
  const known = c.publicKnowledge;
  const stance = ctx.voteWords();
  const pronoun = c.pronouns;
  const fill = (text) =>
    text.replace(/\{(\w+)\}/g, (_all, slot) => pronoun?.[slot] ?? "");
  const heading = (key, theyKey) =>
    pronoun ? fill(labels[key]) : labels[theyKey ?? key];
  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const role = [c.relation && capital(c.relation), known?.party]
    .filter((part) => part !== null && part !== undefined && part !== "")
    .join(" · ");
  // Who they are, from their records: age, home, work and each office held with
  // its place and years (owner, Nov 23, P17, P23, P26). Each fact once; the
  // story under it is told apart.
  const yearsOf = (office) =>
    office.to === null
      ? `${labels.since}\u00a0${office.from}`
      : office.to === office.from
        ? String(office.from)
        : `${office.from}\u2013${office.to}`;
  const officeTitles = new Set((c.offices ?? []).map((o) => o.office));
  const factRows = [
    ...(c.age !== null && c.age !== undefined
      ? [{ label: labels.age, value: String(c.age) }]
      : []),
    ...(c.home ? [{ label: labels.place, value: c.home }] : []),
    ...(c.work?.title && !officeTitles.has(c.work.title)
      ? [
          {
            label: labels.work,
            value: [c.work.title, c.work.employer]
              .filter(Boolean)
              .join(" \u00b7 "),
          },
        ]
      : []),
  ];
  const sharedLines = (c.shared ?? [])
    .filter((s) => labels.sharedWords?.[s.kind])
    .map((s) =>
      introText(
        s.name
          ? `${labels.sharedWords[s.kind]} · ${s.name}`
          : labels.sharedWords[s.kind],
      ),
    );
  // When you were last in touch and why, read from the tie's own record (the
  // card's tie row: its latestChange); an event only, never how close you are
  // (owner, Oct 29: no band word for how someone feels, on any screen); a
  // person with no tie to you has no line.
  const change = person.latestChange;
  const changeLine = change
    ? introText(
        [
          labels.lastInTouch,
          labels.tieCauses[change.cause],
          dateWords(change.date),
        ]
          .filter(Boolean)
          .join(" · "),
      )
    : null;
  if (changeLine) sharedLines.push(changeLine);
  // Their public record, from the past module's public tier: a fact the record does not hold is left out.
  const recordRows = known
    ? [
        ["since", ctx.dateOrValue(known.serviceStart)],
        ["votes", known.votesOnRecord],
        ["sponsored", known.lawsSponsored],
        ["signed", known.lawsSigned],
      ]
        .filter(([, value]) => value !== null && value !== undefined)
        .map(([key, value]) => ({
          label: labels.publicRecord[key],
          value: String(value),
        }))
        .concat(
          known.positions.map((p) => ({
            label: p.said ?? ctx.policyLabel(p.question),
            value: p.position > 0 ? (stance.for ?? "") : (stance.against ?? ""),
          })),
        )
    : [];
  const people = peopleSentence([
    ...(c.family ?? []).map((k) => ({
      name: k.name,
      relation: k.relation,
      onOpen: () => openOther({ personId: k.personId }),
    })),
    ...(c.colleagues ?? []).map((k) => ({
      name: k.name,
      relation: k.office,
      onOpen: () => openOther({ personId: k.personId }),
    })),
  ]);
  // The two sections that say who they are stand under the bust (the portrait
  // column leaves no hole); their politics, people and public record stand
  // beside it; and their story stands alone in the last column, one story read in
  // one place, in order (owner, Nov 23, P17, P24, P25; CTO, Nov 24: a story is
  // never split between columns).
  const whoSections = [
    ...(factRows.length || c.offices?.length
      ? [
          stripSection(
            1,
            heading("whoIs", "whoAre"),
            dotRows(factRows),
            // Each office is a line of its own, wrapping as a phrase.
            ...(c.offices ?? []).map((office) =>
              introText(
                [capital(office.office), office.place, yearsOf(office)]
                  .filter(Boolean)
                  .join(" \u00b7 "),
              ),
            ),
          ),
        ]
      : []),
    ...(c.traitLines?.length
      ? [
          stripSection(
            2,
            heading("howISee", "howISeeThem"),
            perkList(c.traitLines.map((t) => ({ name: t.label }))),
          ),
        ]
      : []),
  ];
  const storySection = [
    // Their life from the records, oldest first, as the card has told it since
    // #6772 and #7090: the card is sent the story and draws it (owner's
    // playtest, Nov 8).
    ...(c.history?.length
      ? [
          stripSection(
            5,
            capital(heading("lifeStory", "lifeStoryThey")),
            ...ctx.lifeParagraphs(c.history),
          ),
        ]
      : []),
  ];
  const firstColumn = [
    ...(c.face ? [] : whoSections),
    // Where they place themselves politically, once the player has learned it; until then the
    // card says so (the world still holds the real view).
    ...(c.view || c.viewUnknown
      ? [
          stripSection(
            2,
            ctx.controls.who.views,
            introText(
              c.view
                ? ctx.leanWord(c.view)
                : pronoun
                  ? fill(ctx.controls.who.viewUnknown)
                  : ctx.controls.who.viewUnknownThey,
            ),
            ...(c.viewAbout
              ? [
                  introText(
                    ctx.controls.who.viewAbout.replace("{about}", c.viewAbout),
                  ),
                ]
              : []),
          ),
        ]
      : []),
    ...(sharedLines.length
      ? [stripSection(5, labels.betweenUs, ...sharedLines)]
      : []),
    ...(people
      ? [stripSection(3, capital(heading("herPeople", "theirPeople")), people)]
      : []),
    ...(recordRows.length
      ? [stripSection(4, labels.publicRecordTitle, dotRows(recordRows))]
      : []),
  ];
  const secondColumn = [...storySection];
  // Dev mode: what they remember, a section only while dev mode is on.
  const memory = devModeOn()
    ? await devMemorySection({
        personId: person.personId,
        labels: ctx.controls.devMemory,
        dateOf: (iso) => dateWords(iso),
      })
    : null;
  if (memory) firstColumn.push(memory);
  if (devModeOn())
    firstColumn.push(
      await devRecordsSection({
        personId: person.personId,
        labels: ctx.controls.devRecords,
      }),
      await devPersonSection({
        personId: person.personId,
        labels: ctx.controls.devPerson,
        onDone: () => ctx.refresh(),
      }),
      // Views registered from their own files (ui/dev-views.mjs, slot "person").
      ...(await devViewNodes("person", {
        personId: person.personId,
        onDone: () => ctx.refresh(),
      })),
    );
  if (!stillWanted()) return null;
  // A card with little to tell stands a smaller bust, so the panel is not
  // mostly empty (Replay on #10337, Nov 24: "no empty half"); the weight is
  // the records' own count of lines and rows.
  const weight =
    (c.history?.length ?? 0) +
    recordRows.length +
    sharedLines.length +
    (people ? 1 : 0) +
    (c.view || c.viewUnknown ? 1 : 0);
  // The bust stands smaller as the card has less to tell, so the panel stays
  // the height of its text; a long card keeps the full bust.
  const bustShare =
    CARD_BUSTS.find((step) => weight <= step.weight)?.share ?? 1;
  const bustColumn = devModeOn()
    ? ctx.PERSON_CARD_BUST
    : bustShare * ctx.PERSON_CARD_BUST;
  const node = stripScreen({
    name: c.name,
    role,
    nameBeside: true,
    // The approved card's bust stands as tall as its sections (pl-people).
    bustColumn,
    ...(c.face ? { underBust: whoSections } : {}),
    face: c.face ?? null,
    columns: secondColumn.length ? [firstColumn, secondColumn] : [firstColumn],
  });
  node.style.setProperty("--card-bust", `${Math.round(bustColumn)}px`);
  fitCard(node);
  return { name: c.name, node };
}
