/* global URLSearchParams */
// Where I stand (the approved Dec 23 drawing): a page inside Campaign. The areas the seat's
// questions fall in are at the left; the chosen area's questions are at the right, each with
// For and Against under the player and what each rival's filing says beside it. Pressing the
// side already taken takes the stand off. Every stand here is the filing's own record.
import { el } from "./dom.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { personCard } from "./person-card.mjs";
import { rosterScreen } from "./roster-screen.mjs";

/** Campaign and Issues edit the very same filing. */
export function recordStand(post, filingId, question, position) {
  return post(
    `/api/campaign/platform?${new URLSearchParams({ filingId, question, position: String(position) })}`,
  );
}

/** The rivals an area's page has columns for; past this, those whose filings say something on the area come first. */
const RIVAL_COLUMNS = 5;

/** Each column's heading: the first name, or the full name for any two people here who share one. */
export function columnNames(people) {
  return people.map(({ firstName, name }) =>
    people.filter((other) => other.firstName === firstName).length > 1
      ? name
      : firstName,
  );
}

/** A stand in words: "For a lawyer for tenants facing eviction". */
export function standWords(ctx, stand, position) {
  const side = ctx.controls.meeting;
  return `${position > 0 ? side.for : side.against} ${stand.said}`;
}

/** The stands the player has set on this seat's questions: [{ stand, position }]. */
export function standsSet(race) {
  const held = new Map(
    race.campaign.platform.map((stand) => [stand.question, stand.position]),
  );
  return race.stands
    .filter((stand) => held.has(stand.question))
    .map((stand) => ({ stand, position: held.get(stand.question) }));
}

/** The seat's questions by area (controls `whereIStand.areas`), each area holding whole families of question; one with none is left out. */
function areasOf(ctx, stands) {
  const areas = ctx.controls.whereIStand.areas;
  for (const { family } of stands)
    if (!areas.some((area) => area.families.includes(family)))
      throw new Error(`No area holds the questions on ${family}.`);
  return areas
    .map(({ label, families }) => ({
      key: families[0],
      label,
      questions: stands.filter(({ family }) => families.includes(family)),
    }))
    .filter((area) => area.questions.length);
}

/** `race` is one row of `/api/campaign`; `aside` the race and its day, for the page's head. */
export async function whereIStandPage(ctx, { race, aside }) {
  const words = ctx.controls.whereIStand;
  const side = ctx.controls.meeting;
  const filingId = race.filing.id;
  const held = new Map(
    race.campaign.platform.map((stand) => [stand.question, stand.position]),
  );
  const picked = (area) => {
    const n = area.questions.filter((q) => held.has(q.question)).length;
    return n ? words.picked.replace("{n}", String(n)) : words.none;
  };
  const areas = areasOf(ctx, race.stands);
  const head = (name, face, personId) =>
    personCard(
      {
        name,
        face,
        onOpen: personId
          ? () => {
              ctx.closeSheet();
              ctx.showPerson({ personId });
            }
          : undefined,
      },
      { layout: "head" },
    );
  const rivalsFor = (area) => {
    const says = (rival) =>
      area.questions.filter((q) => rival.positions[q.question]).length;
    return [...race.rivals]
      .sort((a, b) => says(b) - says(a))
      .slice(0, RIVAL_COLUMNS);
  };
  const pages = new Map();
  const pending = new Set();
  let leaving = false;
  const page = (area) => {
    if (pages.has(area.key)) return [pages.get(area.key)];
    const rivals = rivalsFor(area);
    const [mine, ...theirs] = columnNames([race.you, ...rivals]);
    const table = el("div", {
      className: rivals.length ? "stand-table" : "stand-table alone",
    });
    table.style.setProperty("--rivals", String(rivals.length));
    table.append(
      el("h3", { className: "stand-area", textContent: area.label }),
      head(mine, race.you.face),
      ...rivals.map((r, i) => head(theirs[i], r.face, r.hasCard && r.personId)),
    );
    for (const stand of area.questions) {
      const buttons = [
        [1, side.for, "for"],
        [-1, side.against, "against"],
      ].map(([position, label, key]) => {
        const node = makeButton({
          className: "action small",
          textContent: label,
        });
        node.dataset.testid = `stand-${key}`;
        node.addEventListener("click", async () => {
          if (leaving || node.disabled) return;
          const next = held.get(stand.question) === position ? 0 : position;
          const sent = recordStand(ctx.post, filingId, stand.question, next);
          pending.add(sent);
          for (const b of buttons) b.node.disabled = true;
          try {
            await sent;
            if (next) held.set(stand.question, next);
            else held.delete(stand.question);
            mark();
            const badge = screen.querySelector(
              `.roster-row[data-key="${area.key}"] span`,
            );
            if (badge) badge.textContent = picked(area);
          } finally {
            pending.delete(sent);
            for (const b of buttons) b.node.disabled = false;
          }
        });
        return { node, position };
      });
      const mark = () => {
        for (const { node, position } of buttons)
          node.setAttribute(
            "aria-pressed",
            String(held.get(stand.question) === position),
          );
      };
      mark();
      const question = el("div", {
        className: "stand-question",
        textContent: stand.said,
      });
      question.dataset.question = stand.question;
      table.append(
        question,
        buttonRow(...buttons.map(({ node }) => node)),
        ...rivals.map((r) => {
          const position = r.positions[stand.question];
          return el("span", {
            className: position ? "stand-said" : "stand-said silent",
            textContent: position
              ? position > 0
                ? side.for
                : side.against
              : words.silent,
          });
        }),
      );
    }
    pages.set(area.key, table);
    return [table];
  };
  const screen = el("div", { className: "where-i-stand" });
  screen.append(
    ...rosterScreen({
      title: words.title,
      headed: false,
      // Each area's count sits under its name, as drawn.
      stacked: true,
      rowHeight: 62,
      className: "stand-areas",
      groups: [
        {
          entries: areas.map((area) => ({
            key: area.key,
            label: area.label,
            aside: picked(area),
            area,
          })),
        },
      ],
      render: async (entry) => page(entry.area),
    }),
  );
  await ctx.openInsidePage({
    title: words.title,
    aside,
    back: async () => {
      if (leaving) return;
      leaving = true;
      try {
        await Promise.allSettled(pending);
        if (screen.isConnected && !screen.closest("[hidden]"))
          await ctx.backToCampaign(filingId);
      } finally {
        leaving = false;
      }
    },
    build: async () => [screen],
  });
}
