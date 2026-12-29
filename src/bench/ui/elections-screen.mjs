/* global ResizeObserver, getComputedStyle */
import { wholeRowsWithin } from "./pager.mjs";
import { el, uiScale } from "./dom.mjs";
import { tabBar, chooseTab } from "./tab.mjs";
import { face } from "./face.mjs";
import { rosterScreen } from "./roster-screen.mjs";
import { officeHeading } from "./find-a-race-screen.mjs";
import { monthWords } from "../../english/plain-words.mjs";

const section = (cls, ...children) =>
  el("section", { className: cls }, ...children.filter(Boolean));
const words = (tag, text) => el(tag, { textContent: text });
const count = (n) => n?.toLocaleString("en-US") ?? "";

function table(header, rows) {
  const line = (tag, cells) =>
    el(
      "tr",
      {},
      ...cells.map((value, i) =>
        el(tag === "th" || i === 0 ? "th" : "td", {
          textContent: value,
          ...(tag === "th"
            ? { scope: "col" }
            : i === 0
              ? { scope: "row" }
              : {}),
        }),
      ),
    );
  return section(
    "past-table",
    el(
      "table",
      {},
      el("thead", {}, line("th", header)),
      el("tbody", {}, ...rows.map((r) => line("td", r))),
    ),
  );
}

/** "Won by 39,404" where one winner's count and the next one's are both on record; else "Won". */
function wonWords(race, winner, labels) {
  const others = race.candidates.filter((c) => !c.won);
  const counted =
    race.candidates.filter((c) => c.won).length === 1 &&
    others.length > 0 &&
    winner.votes != null &&
    others.every((c) => c.votes != null);
  if (!counted) return labels.results.won;
  const margin = winner.votes - Math.max(...others.map((c) => c.votes));
  return labels.results.wonBy.replace("{margin}", count(margin));
}

function pastDetail(race, labels) {
  const banner = section(
    "past-candidates",
    el(
      "header",
      {},
      words("h3", officeHeading(race, labels.localRaces)),
      ...(race.choices.length
        ? [
            words(
              "span",
              labels.results.myBallot.replace(
                "{name}",
                race.choices.join(", "),
              ),
            ),
          ]
        : []),
    ),
    el(
      "div",
      { className: "past-faces" },
      ...race.candidates.map((c) =>
        section(
          "past-candidate",
          c.face && face(c.face, { shape: "bust-small" }),
          section(
            "past-figures",
            words("b", c.name),
            c.party && words("span", c.party),
            c.votes != null && words("strong", count(c.votes)),
            // Each one's share of every vote cast for the office.
            c.share != null && words("span", `${c.share}%`),
            c.won && words("b", wonWords(race, c, labels)),
          ),
        ),
      ),
    ),
  );
  if (race.image)
    banner.style.backgroundImage =
      "linear-gradient(#17130ccc,#17130cb0),url(" +
      JSON.stringify(race.image) +
      ")";
  return [
    banner,
    ...(race.places.length
      ? [
          table(
            ["", ...race.candidates.map((c) => c.name), labels.floor.voted],
            [
              ...race.places.map((p) => [
                p.name,
                ...race.candidates.map((c) => count(p.votes?.[c.id])),
                count(p.cast),
              ]),
              [
                race.title,
                ...race.candidates.map((c) => count(c.votes)),
                count(race.ballots),
              ],
            ],
          ),
        ]
      : []),
    ...(race.history.length
      ? [
          table(
            ["", labels.results.winner, ""],
            race.history
              .slice()
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((e) => [
                e.date.slice(0, 4),
                e.holder,
                Number.isFinite(e.share)
                  ? `${(e.share * 100).toFixed(1)}%`
                  : "",
              ]),
          ),
        ]
      : []),
  ];
}

export function electionsScreen({ groups, focus, render, labels, loadPast }) {
  const body = el("div", { className: "elections-body" });
  const roster = (entries, renderer, chosenKey, title) => {
    const nodes = rosterScreen({
      title,
      groups: entries,
      render: renderer,
      chosenKey,
      className: "elections-screen",
      headed: false,
      stacked: true,
      wholeRows: true,
      rowHeight: 66,
      reserve: 244,
    });
    const list = nodes[0].querySelector(".roster"),
      box = list.querySelector(".roster-pages");
    const resize = new ResizeObserver(() => {
      const style = getComputedStyle(list);
      const height =
        list.clientHeight -
        parseFloat(style.paddingTop) -
        parseFloat(style.paddingBottom);
      if (height <= 0) return;
      const scale = uiScale(),
        whole = wholeRowsWithin(box, height * scale);
      box.style.height =
        Math.min(height, whole.height / scale || height) + "px";
    });
    resize.observe(list);
    resize.observe(box.firstElementChild);
    return nodes;
  };
  const upcoming = groups.length
    ? roster(groups, render, focus, labels.localRaces.title)
    : [words("p", labels.localRaces.noBallot)];
  let previous,
    pending,
    period = "upcoming";
  const select = async (key) => {
    if (key === period && !(key === "past" && !previous && !pending)) return;
    period = key;
    chooseTab(tabs, "period", key);
    if (key === "upcoming") {
      body.removeAttribute("aria-busy");
      body.replaceChildren(...upcoming);
      return;
    }
    if (!previous) {
      body.replaceChildren();
      body.setAttribute("aria-busy", "true");
      try {
        pending ??= loadPast();
        const races = await pending;
        previous ??= races.length
          ? roster(
              [
                {
                  entries: races.map((r) => ({
                    key: r.key,
                    label: r.title,
                    aside: [
                      monthWords(r.date),
                      races.some(
                        (other) =>
                          other !== r &&
                          other.title === r.title &&
                          other.date === r.date,
                      )
                        ? r.candidates
                            .filter((c) => c.won)
                            .map((c) => c.name)
                            .join(", ")
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · "),
                    race: r,
                  })),
                },
              ],
              (e) => pastDetail(e.race, labels),
              null,
              labels.results.past,
            )
          : [words("p", labels.campaignBoard.noneYet)];
      } catch (error) {
        pending = null;
        if (period === "past")
          body.replaceChildren(
            el("p", { role: "alert", textContent: error.message }),
          );
        return;
      } finally {
        if (period === "past") body.removeAttribute("aria-busy");
      }
    }
    if (period === "past") body.replaceChildren(...previous);
  };
  const tabs = tabBar({
    attr: "period",
    active: period,
    className: "elections-periods",
    tabs: [
      {
        key: "upcoming",
        label: labels.calendar.upcoming,
        onSelect: () => select("upcoming"),
      },
      {
        key: "past",
        label: labels.results.past,
        onSelect: () => select("past"),
      },
    ],
  });
  tabs.setAttribute("aria-label", labels.titles.campaigns);
  body.append(...upcoming);
  return [el("div", { className: "elections-board" }, body, tabs)];
}
