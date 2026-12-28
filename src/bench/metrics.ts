import { governmentProperName } from "../core2/government-proper-name";
import {
  outputReads,
  readOutputHistory,
  readOutputNumber,
  townGovernment,
  type OutputReads,
} from "../core2/output-number-readers";
import {
  METRICS_SECTIONS,
  OUTPUT_NUMBERS,
  type OutputNumber,
} from "../core2/output-numbers";
import {
  corePlaceByJurisdictionId,
  corePlaceStateIdentities,
} from "../core2/place-lookup";
import type { CoreState } from "../core2/types";
import type { EntityId } from "../core2/kernel/brands";
import { metricsReport } from "../english/metrics-report";
import controls from "./data/controls.json" with { type: "json" };
import { metricsFigure, shownValue } from "./ui/metrics-change.mjs";

/** How many years the table has room for, the newest last (the approved page). */
const YEARS_SHOWN = 6;

/**
 * Where each registered figure stands on the page: its area, in the page's
 * order, and which way is good news where that is plain ("" colors neither).
 */
export const METRICS_AREAS: readonly {
  key: string;
  figures: readonly (readonly [string, "up" | "down" | ""])[];
}[] = [
  {
    key: "jobs",
    figures: [
      ["city:unemployment", "down"],
      ["city:employed", "up"],
      ["city:employerJobs", "up"],
      ["city:typicalPay", "up"],
      ["city:earnings", "up"],
      ["city:businesses", "up"],
      ["city:openPositions", "up"],
      ["city:seekers", "down"],
      ["benefits:claims", "down"],
      ["state:unemployment", "down"],
      ["state:pay", "up"],
      ["state:jobs", "up"],
      ["nation:unemployment", "down"],
      ["nation:pay", "up"],
    ],
  },
  {
    key: "prices",
    figures: [
      ["nation:inflation", "down"],
      ["nation:policyRate", ""],
      ["nation:mortgage", "down"],
    ],
  },
  {
    key: "homes",
    figures: [
      ["housing:rentals", ""],
      ["housing:vacant", ""],
      ["housing:rent", ""],
      ["housing:homeValue", ""],
      ["housing:homeless", "down"],
      ["evictions:evictionNotices", "down"],
    ],
  },
  {
    key: "schools",
    figures: [
      ["schools:students", ""],
      ["schools:studentSpending", ""],
    ],
  },
  {
    key: "books",
    figures: [
      ["budget:revenue", ""],
      ["budget:spending", ""],
      ["state:revenue", ""],
      ["state:spending", ""],
    ],
  },
  {
    key: "people",
    figures: [
      ["city:people", ""],
      ["city:households", ""],
      ["state:statePeople", ""],
    ],
  },
];

interface Row {
  key: string;
  unit: string;
  better: string;
  now: number;
  before: number | null;
  of?: number;
  history: { year: number; value: number }[];
}

/** One figure's row, or nothing where its owner holds no value. */
function rowOf(
  reads: OutputReads,
  number: OutputNumber,
  better: string,
): Row | undefined {
  if (!number.metrics) return;
  const read = readOutputNumber(reads, number.id);
  if (!read || (number.metrics.absentWhenZero && !(read.now > 0))) return;
  // The people behind a small town's count ("13 of 86 looking for work").
  const of = number.metrics.of ? read.inputs[number.metrics.of] : undefined;
  // A share is kept as part of one; the page says it as a percent.
  const scale =
    number.unit === "share" && number.metrics.unit === "percent" ? 100 : 1;
  const history = readOutputHistory(reads, number.id, YEARS_SHOWN).map(
    (point) => ({ year: point.year, value: point.value * scale }),
  );
  const latest = history.at(-1);
  if (!latest)
    throw new Error(`"${number.id}" reads ${read.now} with no year.`);
  const prior = history.at(-2);
  return {
    key: number.metrics.key,
    unit: number.metrics.unit,
    better,
    now: latest.value,
    // Last year is the year just before, and only that one.
    before: prior?.year === latest.year - 1 ? prior.value : null,
    ...(typeof of === "number" ? { of } : {}),
    history,
  };
}

const LEVEL_OF: Readonly<Record<string, "town" | "state" | "nation">> = {
  nation: "nation",
  state: "state",
};

/**
 * How the place is doing: the town, its state and the country, each a set of
 * areas of registered output numbers (src/core2/data/output-numbers.json) with
 * the years their owners keep. A figure nobody holds, an area with no figure
 * and a level with no area are left out. The town's areas each open with their
 * own sentences.
 */
export function metricsView(core: CoreState, placeId: string) {
  const place = corePlaceByJurisdictionId(placeId as EntityId);
  if (!place) throw new Error(`No place "${placeId}".`);
  const state = corePlaceStateIdentities().find(
    (s) => s.jurisdictionKey === place.stateJurisdictionKey,
  );
  if (!state) throw new Error(`No state for the place "${place.displayName}".`);
  const reads = outputReads(core, placeId);
  const better = new Map(METRICS_AREAS.flatMap((a) => a.figures));
  const rowsByFigure = new Map<string, Row>();
  for (const number of OUTPUT_NUMBERS) {
    const shown = number.metrics;
    if (!shown) continue;
    const figure = `${shown.section}:${shown.key}`;
    if (!METRICS_SECTIONS.includes(shown.section))
      throw new Error(`Unlisted Metrics section "${shown.section}".`);
    const good = better.get(figure);
    if (good === undefined)
      throw new Error(`"${number.id}" has no area on Metrics.`);
    const row = rowOf(reads, number, good);
    if (!row) continue;
    rowsByFigure.set(figure, row);
  }
  // Whose books they are. A county that runs a town with no government of its
  // own is named on the area, never taken for the town.
  const ran = townGovernment(reads.api, placeId);
  const government = ran && governmentProperName(ran.name, ran.id);
  const county = ran?.level === "county" ? government : undefined;
  // What each level is called on its button, and after "in" in a line's title.
  const town = place.formalName ?? place.displayName.split(",")[0]!;
  const names = {
    town: { name: town, inName: town },
    state: { name: state.name, inName: state.name },
    nation: {
      name: controls.metrics.nation,
      inName: controls.metrics.inNation,
    },
  };
  const levels = (["town", "state", "nation"] as const).flatMap((level) => {
    const areas = METRICS_AREAS.flatMap((area) => {
      const rows = area.figures.flatMap(([figure]) => {
        if ((LEVEL_OF[figure.split(":")[0]!] ?? "town") !== level) return [];
        return rowsByFigure.get(figure) ?? [];
      });
      if (!rows.length) return [];
      const report =
        level === "town"
          ? metricsReport(
              rows.map((row) => ({
                key: row.key,
                history: row.history,
                say: (value) => metricsFigure(row, value, "%"),
                shown: (value) => shownValue(row, value),
              })),
            )
          : "";
      return [
        {
          key: area.key,
          // The books' line names whose they are; the nation has none here.
          ...(area.key === "books"
            ? { government: level === "town" ? government : state.name }
            : {}),
          ...(area.key === "books" && level === "town" && county
            ? { name: county }
            : {}),
          rows,
          report,
        },
      ];
    });
    return areas.length
      ? [{ key: level, ...names[level], split: level === "town", areas }]
      : [];
  });
  return { levels };
}
