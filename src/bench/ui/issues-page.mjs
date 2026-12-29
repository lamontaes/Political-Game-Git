/* global ResizeObserver */
// The Issues page (the approved drawing): subjects, the chosen subject's laws
// under its picture, and the chosen law beside them, with the governments
// along the foot. It lays out what the views hand it and computes no fact.
import { capitalized } from "../../english/plain-words.mjs";
import { el, viewHeight } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { pickRow } from "./list-row.mjs";
import { chooseTab, tabBar } from "./tab.mjs";
import { ALL, filterLaws, levelChoices, levelsOf } from "./issue-filter.mjs";
import { places } from "./politics-places.mjs";
import { recordStand } from "./where-i-stand-screen.mjs";

const box = (className, ...children) => el("div", { className }, ...children);
const fill = (pattern, values) =>
  Object.entries(values).reduce(
    (text, [k, v]) => text.replaceAll("{" + k + "}", v),
    pattern,
  );

// Each subject's painting.
const artwork = {
  fiscal: "bank-lobby",
  "housing-land-use": "apartment-starter-living",
  "labor-workforce": "factory-floor",
  "health-human-services": "hospital-lobby",
  education: "school-exterior",
  "justice-public-safety": "county-courthouse",
  "environment-energy": "park",
  "business-commerce": "downtown-sidewalk",
  "agriculture-natural-resources": "farm-field",
  "technology-privacy": "public-library",
  "transportation-infrastructure": "train-platform",
  "civil-family-community": "apartment-kitchen",
  "government-operations": "city-hall-exterior",
};
const picture = (name) =>
  el("img", { src: `/art/backdrops/${name}__midday.jpg`, alt: "" });

// The drawing's sizes, in the game's own pixels: a law's row, the taller row a
// name that wraps takes, the button that turns the list, the least picture
// worth showing, and what the header and footer leave of a window.
const FEW = 5;
const ROW = 49;
const WRAPPED = 66;
const LINE = 30;
const MORE = 56;
const PICTURE = 98;
const AROUND = 280;

function row(label, value, data) {
  const button = pickRow({ label, aside: value, className: "roster-row" });
  Object.assign(button.dataset, data);
  return button;
}
function press(list, chosen) {
  for (const button of list.querySelectorAll(".roster-row"))
    button.setAttribute("aria-pressed", String(button === chosen));
}
const fact = (label, value) =>
  box(
    "issue-fact",
    el("span", { textContent: label }),
    el("span", { textContent: value }),
  );

/** Where the player stands on a law, on the filing that speaks for them. */
function stance(race, series, controls, post, ...more) {
  const w = controls.politics.board;
  // A filing's leaning is a fraction; its side is its sign, as Where I stand reads it.
  const position = () =>
    String(
      Math.sign(
        race.campaign.platform.find((s) => s.question === series)?.position ??
          0,
      ),
    );
  const bar = tabBar({
    attr: "position",
    active: position(),
    tabs: [
      ["1", w.for],
      ["-1", w.against],
      ["0", w.unset],
    ].map(([key, label]) => ({
      key,
      label,
      onSelect: async () => {
        if (key === position()) return;
        const buttons = bar.querySelectorAll("button");
        for (const button of buttons) button.disabled = true;
        try {
          const saved = await recordStand(
            post,
            race.filing.id,
            series,
            Number(key),
          );
          race.campaign.platform = saved.platform;
          chooseTab(bar, "position", position());
        } finally {
          for (const button of buttons) button.disabled = false;
        }
      },
    })),
  });
  return box(
    "issue-box issue-stance",
    el("h3", { textContent: controls.whereIStand.title }),
    bar,
    ...more,
  );
}

export function issuesPage({
  gov,
  controls,
  bodies,
  races,
  post,
  state,
  town,
  groupOf,
  policyLabel,
  valueText,
  lawText,
  dateWords,
  money,
  billsAbout,
  openBill,
  writeBill,
  lawPage,
}) {
  const labels = controls.politics;
  const fw = labels.issueFilter;
  const nameOf = (law) =>
    law.said ? capitalized(law.said) : policyLabel(law.series);
  const subjectOf = (series) => {
    const own = groupOf(series);
    return labels.issueGroupAlias[own] ?? own;
  };
  // The town is the page's first place and shows everything in force there; a
  // wider government shows its own laws.
  const wider = places(gov, bodies, levelChoices(gov.law)).filter(
    ([key]) => key !== "city" && key !== "township",
  );
  const levels = [
    [ALL, town],
    ...wider.map(([key, name]) => [
      key,
      key === "federal" ? labels.unitedStates : name,
    ]),
  ];
  if (!levels.some(([key]) => key === state.level)) state.level = ALL;
  let shown = 0;
  let record = false;
  const content = box("issues-subjects");
  const tabs = (attr, rows, key, onPick) => {
    const bar = tabBar({
      attr,
      active: key,
      tabs: rows.map(([value, label]) => ({
        key: value,
        label,
        onSelect: () => {
          chooseTab(bar, attr, value);
          onPick(value);
        },
      })),
    });
    return bar;
  };
  const screen = box(
    "politics-page issues-screen issues-page",
    content,
    box(
      "politics-places",
      tabs("level", levels, state.level, (key) => {
        state.level = key;
        draw();
      }),
      tabs(
        "force",
        [
          [ALL, fw.all],
          ["in", fw.inForce],
          ["not", fw.notInForce],
        ],
        state.force,
        (key) => {
          state.force = key;
          draw();
        },
      ),
    ),
  );

  /** What each government says on one law, nearest first. */
  function whereRows(law) {
    const order = { city: 0, township: 0, county: 1, state: 2, federal: 3 };
    return [...law.levels]
      .sort((a, b) => order[a.level] - order[b.level])
      .flatMap((level) => {
        // The same names as the foot of the page.
        const name = order[level.level]
          ? levels.find(([key]) => key === level.level)?.[1]
          : town;
        if (!name) return [];
        const coming = (law.pending ?? []).find((p) => p.level === level.level);
        // A law set aside here says why, in the record's own words.
        const value = level.setAside
          ? capitalized(level.setAside)
          : level.row
            ? lawText(law, level.row.value, level.row.unit)
            : coming
              ? fill(labels.comingOn, { date: dateWords(coming.effectiveDate) })
              : labels.noLaw;
        return [fact(name, value)];
      });
  }

  function detail(right, law, art) {
    const mine = () =>
      right.isConnected && right.dataset.key === law.series && !record;
    if (record) {
      // The law's whole record: what is in force and since when, the statute,
      // the measures, what it did and how members voted.
      const back = makeButton({
        className: "action issue-back",
        textContent: labels.back,
        onclick: () => {
          record = false;
          detail(right, law, art);
        },
      });
      const body = box("issue-record");
      right.replaceChildren(
        back,
        el("h3", { className: "roster-title", textContent: nameOf(law) }),
        body,
      );
      // Where the player's bodies cannot repeal it, the bodies that can.
      const elsewhere = law.levels
        .filter((l) => l.row && l.repeal?.body)
        .map((l) =>
          el("p", {
            textContent: fill(labels.repealElsewhere, { body: l.repeal.body }),
          }),
        );
      lawPage(law).then((nodes) =>
        body.replaceChildren(...elsewhere, ...nodes),
      );
      return;
    }
    const hero = box(
      "issue-hero",
      box(
        "issue-art",
        picture(art),
        makeButton({
          className: "issue-open roster-title",
          textContent: nameOf(law),
          onclick: () => {
            record = true;
            detail(right, law, art);
          },
        }),
      ),
      ...whereRows(law),
    );
    const impact =
      gov.receipts?.series.includes(law.series) &&
      box(
        "issue-box",
        el("h3", { textContent: labels.board.impact }),
        fact(
          fill(labels.board.receipts, {
            date: dateWords(gov.receipts.since),
          }),
          money(gov.receipts.collectedMinor),
        ),
      );
    // Only a uniquely identified, eligible filing can speak for the player.
    const eligible = races.filter((r) =>
      r.stands.some((s) => s.question === law.series),
    );
    // Write a bill ends the Where I stand row; without that row it sits below.
    const write = () =>
      gov.holdsOffice
        ? [
            makeButton({
              className: "action primary issue-write",
              textContent: labels.writeBill,
              onclick: () => writeBill(law),
            }),
          ]
        : [];
    const stand =
      eligible.length === 1 &&
      stance(eligible[0], law.series, controls, post, ...write());
    const bills = box("issue-slot");
    const foot = box("issue-slot");
    const repeals = law.levels
      .filter((l) => l.row && l.repeal?.officeId)
      .map((l) =>
        makeButton({
          className: "action",
          textContent: `${labels.repeal} · ${levels.find(([key]) => key === l.level)?.[1] ?? town}`,
          onclick: () => writeBill(law, l.repeal.officeId),
        }),
      );
    const acts = [
      ...(repeals.length ? [box("issue-repeals", ...repeals)] : []),
      ...(stand ? [] : write()),
    ];
    if (acts.length) foot.replaceChildren(box("issue-box issue-acts", ...acts));
    right.replaceChildren(
      hero,
      ...[impact, stand].filter(Boolean),
      bills,
      foot,
    );
    billsAbout(law.series).then((rows) => {
      if (!rows.length || !mine()) return;
      bills.replaceChildren(
        box(
          "issue-box issue-bills",
          el("h3", { textContent: labels.billsAbout }),
          ...rows.map((bill) =>
            box(
              "issue-fact",
              makeButton({
                className: "issue-bill",
                textContent: bill.title,
                onclick: () => openBill(bill.id),
              }),
              el("span", {
                textContent: [
                  controls.floor.status[bill.status],
                  bill.date && dateWords(bill.date),
                ]
                  .filter(Boolean)
                  .join(", "),
              }),
            ),
          ),
        ),
      );
    });
  }

  function draw() {
    record = false;
    const laws = filterLaws(gov.law, { ...state, subject: ALL }, subjectOf);
    const order = labels.issueSubjects;
    const groups = [...new Set(laws.map((l) => subjectOf(l.series)))].sort(
      (a, b) => order.indexOf(a) - order.indexOf(b),
    );
    if (!groups.length) {
      content.replaceChildren(box("record-empty", fw.none));
      return;
    }
    if (!groups.includes(state.subject)) state.subject = groups[0];
    const subjects = box("roster pick-list issue-subject-list");
    const main = box("issues-laws");
    for (const key of groups) {
      const button = row(labels.issueGroups[key], null, { subject: key });
      button.onclick = () => {
        state.subject = key;
        shown = 0;
        record = false;
        press(subjects, button);
        showLaws();
      };
      button.setAttribute("aria-pressed", String(state.subject === key));
      subjects.append(button);
    }
    content.replaceChildren(subjects, main);

    // A shorter window can hide More below the last law. Repaginate the
    // list on resize, leaving the open law or record in place.
    let room = viewHeight() - AROUND;
    new ResizeObserver(() => {
      if (!main.isConnected || !main.clientHeight) return;
      const available = main.clientHeight - 16;
      if (room === available) return;
      room = available;
      showLaws(main.querySelector(".issue-detail"));
    }).observe(main);
    function showLaws(openDetail) {
      // A wider government's page reads its own values; the town's reads what
      // applies there.
      const valueOf = (law) =>
        state.level === ALL && law.additive
          ? nearest(law)
          : valueText(law, state.level);
      const rows = laws
        .filter((l) => subjectOf(l.series) === state.subject)
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      if (!rows.some((l) => l.series === state.series))
        state.series = rows[0].series;
      // No menu scrolls: what the window cannot hold turns with a button.
      const heightOf = (law) =>
        nameOf(law).length > LINE || rows.length <= FEW ? WRAPPED : ROW;
      const whole = rows.reduce((sum, law) => sum + heightOf(law), 0);
      const pages = [];
      let used = 0;
      for (const law of rows) {
        const next = used + heightOf(law);
        const limit = whole > room ? room - MORE : room;
        if (!pages.length || (next > limit && pages.at(-1).length)) {
          pages.push([]);
          used = 0;
        }
        pages.at(-1).push(law);
        used += heightOf(law);
      }
      const art = artwork[state.subject];
      const listArt = whole + PICTURE <= room;
      const menu = box("roster pick-list issue-law-list");
      const right = openDetail ?? box("issue-detail roster-page");
      const heroArt = listArt ? "county-courthouse" : art;
      if (openDetail) main.firstElementChild.replaceWith(menu);
      else main.replaceChildren(menu, right);
      const select = (law) => {
        state.series = law.series;
        record = false;
        right.dataset.key = law.series;
        detail(right, law, heroArt);
      };
      function turn(page) {
        shown = page % pages.length;
        const list = pages[shown];
        menu.replaceChildren(
          ...(listArt ? [box("issue-list-art", picture(art))] : []),
          ...list.map((law) => {
            const button = row(nameOf(law), valueOf(law), {
              series: law.series,
            });
            button.style.minHeight = `${heightOf(law) - 4}px`;
            button.setAttribute(
              "aria-pressed",
              String(state.series === law.series),
            );
            button.onclick = () => {
              press(menu, button);
              select(law);
            };
            return button;
          }),
          ...(pages.length > 1
            ? [
                makeButton({
                  className: "action issue-more",
                  textContent: labels.issueMore[state.subject] ?? labels.more,
                  onclick: () => turn(shown + 1),
                }),
              ]
            : []),
        );
      }
      const at = rows.find((l) => l.series === state.series);
      turn(pages.findIndex((list) => list.includes(at)));
      if (!openDetail) select(at);
    }
    showLaws();
  }

  /** The nearest government's own rate, where each level sets its own. */
  function nearest(law) {
    const order = ["city", "township", "county", "state", "federal"];
    const level = order.find(
      (key) =>
        levelsOf(law).includes(key) &&
        law.levels.some((l) => l.level === key && l.row && !l.setAside),
    );
    return level ? valueText(law, level) : null;
  }

  draw();
  return screen;
}
