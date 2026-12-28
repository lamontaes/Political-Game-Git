import { el } from "./dom.mjs";
import { typedRow } from "./strips.mjs";
import { trendLine } from "./trend-line.mjs";
import {
  MONTH_NAMES,
  dateWords,
  moneyWords,
} from "../../english/plain-words.mjs";

export function paymentHistory(months, line, words) {
  const points = months.flatMap(({ date, lines }) => {
    const record = lines[line];
    if (!record) return [];
    const [year, month] = date.split("-").map(Number);
    return [{ ...record, date, period: year * 12 + month }];
  });
  if (!points.length) return "";
  const graph = trendLine(points, {
    width: 340,
    height: 180,
    amountOf: (p) => p.paidMinor,
    periodOf: (p) => p.period,
    labels: {
      wide: true,
      year: (p) => {
        const [year, month] = p.date.split("-").map(Number);
        return [MONTH_NAMES[month - 1].slice(0, 3), year].join(" ");
      },
      value: (p) => moneyWords(p.paidMinor),
      ends: true,
    },
  });
  return el(
    "details",
    { className: "bill-doc" },
    el("summary", { className: "action", textContent: words.closes }),
    ...(graph ? [graph] : []),
    ...points
      .reverse()
      .map((p) =>
        el(
          "div",
          {},
          el("strong", { textContent: dateWords(p.date) }),
          typedRow(words.due, moneyWords(p.dueMinor)),
          typedRow(words.paid, moneyWords(p.paidMinor)),
          typedRow(words.unpaid, moneyWords(p.shortMinor)),
        ),
      ),
  );
}
