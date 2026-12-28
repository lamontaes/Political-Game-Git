// The Metrics page (the approved drawing, Dec 28). It opens on numbers: up to four big
// figures with last year and the change, the area's sentences, then every measure by year.
// A click on a measure lights its row and puts that measure's line where the figures and the
// sentences were; a second click brings them back (owner, Nov 12: numbers are the main view,
// the line shows only on a click). A town shows one area at a time, chosen at the left; the
// state and the country show all of theirs on one page. Places run along the bottom. Every
// figure is the record's; the page only places them.
import { makeButton } from "./button.mjs";
import { el } from "./dom.mjs";
import { metricsChange, metricsFigure } from "./metrics-change.mjs";
import { stripSection, stripSectionBare } from "./strips.mjs";
import { trendLine } from "./trend-line.mjs";

/** One tile of the page: the shared section surface, named for what it holds. */
function tile(name, ...nodes) {
  const node = stripSectionBare(1, ...nodes);
  node.classList.add(name);
  return node;
}

/** The big figures across the top. */
const CARDS = 4;

// What the player last looked at, so a redraw (a day passing under the page) keeps it.
const seen = { level: null, area: null, measure: null };

const fill = (text, words) =>
  text.replace(/\{(\w+)\}/g, (_, name) => words[name]);

function card(row, words) {
  const { direction, size } = metricsChange(row, words.points);
  const say = (value) => metricsFigure(row, value, words.percent);
  const good =
    !row.better || direction === "same"
      ? ""
      : direction === row.better
        ? " good"
        : " bad";
  return tile(
    "metrics-card",
    el(
      "b",
      {},
      say(row.now),
      ...(row.of === undefined
        ? []
        : [
            el("small", {
              textContent: ` ${words.of} ${say(row.of)}`,
            }),
          ]),
    ),
    el("span", { textContent: words[row.key] }),
    ...(direction
      ? [
          el("i", {
            textContent: `${words.lastYear} ${say(row.before)}`,
          }),
          el("em", {
            className: `metrics-change${good}`,
            textContent: `${words[direction]} ${size}`.trim(),
          }),
        ]
      : []),
  );
}

/** A measure's line over its years, titled with the measure and the place. */
function chart(row, place, title, words) {
  return tile(
    "metrics-chart",
    el("h3", {
      textContent: fill(title, {
        measure: words[row.key],
        place,
      }),
    }),
    trendLine(row.history, {
      width: 1018,
      height: 190,
      amountOf: (point) => point.value,
      everyDot: true,
      labels: {
        value: (point) => metricsFigure(row, point.value, words.percent),
        year: (point) => String(point.year),
      },
    }),
  );
}

/**
 * `levels`: the /api/metrics levels; `words`: controls.metrics.
 */
export function metricsScreen({ levels, words }) {
  const root = el("div", { className: "metrics-screen" });
  if (!levels.length) return [root];
  const draw = () => {
    const level = levels.find((l) => l.key === seen.level) ?? levels[0];
    const area = level.split
      ? (level.areas.find((a) => a.key === seen.area) ?? level.areas[0])
      : null;
    const areas = area ? [area] : level.areas;
    const rows = areas.flatMap((a) => a.rows);
    const chosen = rows.find(
      (r) => r.key === seen.measure && r.history.length > 1,
    );
    const years = [
      ...new Set(rows.flatMap((r) => r.history.map((h) => h.year))),
    ]
      .sort((a, b) => a - b)
      .slice(-6);
    const cells = (values) =>
      values.map((text, at) =>
        el("span", {
          className: `metrics-cell${at === years.length - 1 ? " now" : ""}`,
          textContent: text,
        }),
      );
    const yearRow = () =>
      el(
        "div",
        { className: "metrics-row metrics-head" },
        el("span", { className: "metrics-name" }),
        ...cells(years.map(String)),
      );
    const measureRow = (row) => {
      const byYear = new Map(row.history.map((h) => [h.year, h.value]));
      const opens = row.history.length > 1;
      const node = opens
        ? makeButton({ className: "metrics-row" })
        : el("div", { className: "metrics-row" });
      node.dataset.measure = row.key;
      node.append(
        el(
          "span",
          { className: "metrics-name" },
          el(opens ? "u" : "span", { textContent: words[row.key] }),
        ),
        ...cells(
          years.map((year) =>
            byYear.has(year)
              ? metricsFigure(row, byYear.get(year), words.percent)
              : "",
          ),
        ),
      );
      if (opens) {
        node.setAttribute("aria-pressed", String(row === chosen));
        node.addEventListener("click", () => {
          seen.measure = row === chosen ? null : row.key;
          draw();
        });
      }
      return node;
    };
    const pick = (className, label, pressed, choose) => {
      const button = makeButton({ className });
      button.textContent = label;
      button.setAttribute("aria-pressed", String(pressed));
      button.addEventListener("click", () => {
        choose();
        seen.measure = null;
        draw();
      });
      return button;
    };
    const areaName = (a) => a.name ?? words.areas[a.key];
    // A state or country with no earlier year yet: its figures show once, as
    // tiles. A table under them would only say the same numbers again.
    const tiles = !area && rows.every((r) => r.history.length < 2);
    // The books' line is titled with the government whose books they are.
    const owner = chosen && areas.find((a) => a.rows.includes(chosen));
    const top = chosen
      ? [
          owner.government
            ? chart(chosen, owner.government, words.booksTitle, words)
            : chart(chosen, level.inName, words.lineTitle, words),
        ]
      : [
          el(
            "div",
            { className: `metrics-cards${tiles ? " all" : ""}` },
            ...(tiles ? rows : rows.slice(0, CARDS)).map((row) =>
              card(row, words),
            ),
          ),
          ...(area?.report
            ? [tile("metrics-report", el("p", { textContent: area.report }))]
            : []),
        ];
    const table = tiles
      ? null
      : area
        ? tile("metrics-table", yearRow(), ...area.rows.map(measureRow))
        : el(
            "div",
            { className: "metrics-groups" },
            yearRow(),
            ...areas.map((a) => {
              const group = stripSection(
                1,
                areaName(a),
                el(
                  "div",
                  { className: "metrics-table" },
                  ...a.rows.map(measureRow),
                ),
              );
              group.classList.add("metrics-group");
              return group;
            }),
          );
    root.dataset.level = level.key;
    root.dataset.area = area?.key ?? "";
    root.dataset.measure = chosen?.key ?? "";
    root.replaceChildren(
      el(
        "div",
        { className: "metrics-main" },
        ...(area
          ? [
              tile(
                "metrics-areas",
                ...level.areas.map((a) =>
                  pick("metrics-area", areaName(a), a === area, () => {
                    seen.area = a.key;
                  }),
                ),
              ),
            ]
          : []),
        el(
          "div",
          { className: "metrics-page" },
          ...top,
          ...(table ? [table] : []),
        ),
      ),
      el(
        "nav",
        { className: "metrics-levels" },
        ...levels.map((l) =>
          pick("metrics-level", l.name, l === level, () => {
            seen.level = l.key;
          }),
        ),
      ),
    );
  };
  draw();
  return [root];
}
