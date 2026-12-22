// Dev mode's Guesses panel: the stand-in markers that have run since dev mode was turned on, in two
// lists by whether the register calls the row open (src/bench/dev-views/guesses.ts). It writes nothing.
import { el } from "./dom.mjs";
import { tableRows } from "./dev-view.mjs";
import { stripSection } from "./strips.mjs";

async function devGuessesPanel({ labels, send }) {
  const ran = await send("guesses");
  const list = (status) => {
    const table = el("table", { className: `dev-guesses-${status}` });
    table.append(
      ...tableRows(
        [
          { name: labels.row, value: (row) => row.id },
          {
            name: labels.times,
            value: (row) => row.times.toLocaleString("en-US"),
          },
          { name: labels.guess, value: (row) => row.whatItFakes },
        ],
        ran[status],
      ),
    );
    return [
      el("h4", { textContent: `${labels[status]}: ${ran[status].length}` }),
      table,
    ];
  };
  return stripSection(8, labels.title, ...list("open"), ...list("resolved"));
}

/** Its place: the Calendar sheet's dev panels (src/bench/ui/dev-views.mjs). */
export const slots = { calendar: devGuessesPanel };
