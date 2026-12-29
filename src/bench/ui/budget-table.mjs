// The budget on the table (the approved Dec 28 drawings): a card to each line of
// the budget on the desk, the three totals over them, and under them the card in
// hand being raised or cut. It writes only the executive's priority for a line.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { budgetMoney, budgetMoneyPair } from "./budget-money.mjs";

const SCALE = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };

/** What was typed, as a plain number: "$60 million", "60,000" or "2.5". */
export function typedNumber(text) {
  const found = /^\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*([a-z]+)?\s*%?\s*$/i.exec(
    text,
  );
  if (!found) return null;
  const scale = found[2] ? SCALE[found[2].toLowerCase()] : 1;
  return scale ? Number(found[1].replaceAll(",", "")) * scale : null;
}

/**
 * `load()` reads the government's books; `write(line, changeMinor)` saves the
 * priority; `leave()` takes the table away.
 */
export function budgetTable({ controls, stamp, load, write, leave }) {
  const words = controls.budgetTable;
  const root = el("section", { id: "budget-table" });
  root.dataset.noTerms = "";
  let gov;
  let picked;
  let draft = { sign: 1, text: "", mode: "amount" };

  const money = (minor) => budgetMoney(minor, gov.level);
  const changes = () => gov.priorities?.changes ?? {};
  const lastYear = (line) =>
    gov.prior?.spending.find((row) => row.line === line)?.minor;
  // A line with nothing this year and nothing last year gets no card.
  const rows = () =>
    gov.latest.spending
      .filter((row) => row.minor || lastYear(row.line))
      .map((row) => ({
        ...row,
        name: controls.budgetStrips.shortNames[row.line] ?? row.name,
      }));

  // The change the card in hand would make: null while nothing usable is typed.
  const drafted = () => {
    // A saved change reopened and left as it was stays the amount saved.
    if (draft.exact !== undefined) return draft.sign * draft.exact;
    const row = rows().find((item) => item.line === picked);
    const typed = row && typedNumber(draft.text);
    if (!typed) return null;
    const size =
      draft.mode === "percent"
        ? Math.round((row.minor * typed) / 100)
        : Math.round(typed * 100);
    const change = draft.sign * size;
    return row.minor + change < 0 ? null : change;
  };

  const figure = (label, value, note) =>
    el(
      "div",
      { className: "bt-figure" + (note ? " " + note : "") },
      el("small", { textContent: label }),
      el("b", { textContent: value }),
    );

  const totals = () => {
    const saved = Object.values(changes()).reduce((sum, n) => sum + n, 0);
    const shown = drafted();
    const going =
      gov.latest.spendingMinor +
      saved +
      (shown === null ? 0 : shown - (changes()[picked] ?? 0));
    const left = gov.latest.revenueMinor - going;
    return el(
      "header",
      { className: "panel bt-totals" },
      figure(controls.budgetStrips.comingIn, money(gov.latest.revenueMinor)),
      figure(controls.budgetStrips.goingOut, money(going)),
      left < 0
        ? figure(controls.budgetStrips.shortfall, money(-left), "bt-short")
        : figure(words.leftOver, left ? money(left) : words.nothing),
    );
  };

  const card = (row) => {
    const change = changes()[row.line] ?? 0;
    const before = lastYear(row.line);
    const button = makeButton(
      {
        className:
          "bt-card" +
          (row.line === picked ? " picked" : picked ? " passed-over" : ""),
      },
      el("b", { textContent: row.name }),
      el(
        "span",
        { className: "bt-amount" },
        ...(change
          ? budgetMoneyPair(row.minor, row.minor + change, gov.level).map(
              (textContent, at) => el(at ? "span" : "s", { textContent }),
            )
          : [el("span", { textContent: money(row.minor) })]),
      ),
      ...(before === undefined
        ? []
        : [
            el(
              "small",
              {},
              el("span", { textContent: controls.bill.lastYear }),
              el("span", { textContent: money(before) }),
            ),
          ]),
    );
    button.dataset.line = row.line;
    button.onclick = () => {
      picked = row.line;
      draft = {
        sign: change < 0 ? -1 : 1,
        text: change ? money(Math.abs(change)).replace("−", "") : "",
        mode: "amount",
        exact: change ? Math.abs(change) : undefined,
      };
      draw(".bt-field");
    };
    return button;
  };

  const choice = (label, on, press, testid) => {
    const button = makeButton({
      className: "action small" + (on ? " sel" : ""),
      textContent: label,
      onclick: press,
    });
    button.setAttribute("aria-pressed", String(on));
    button.dataset.testid = testid;
    return button;
  };

  const save = async (change) => {
    await write(picked, change);
    picked = undefined;
    await refresh();
  };

  const editor = () => {
    const row = rows().find((item) => item.line === picked);
    const field = el("input", {
      className: "bt-field",
      value: draft.text,
      inputMode: "decimal",
      ariaLabel: words.by,
    });
    field.dataset.testid = "bt-field";
    // Typing redraws the totals and the result, never the field under the hand.
    field.oninput = () => {
      // An amount wears its dollar sign as it is typed.
      if (draft.mode === "amount" && /^\s*\d/.test(field.value)) {
        const at = field.selectionStart + 1;
        field.value = "$" + field.value.trimStart();
        field.setSelectionRange(at, at);
      }
      draft.text = field.value;
      delete draft.exact;
      root.querySelector(".bt-totals").replaceWith(totals());
      root.querySelector(".bt-result").replaceWith(result(row));
      write_.disabled = drafted() === null;
    };
    const write_ = choice(
      words.writeDown,
      false,
      () => save(drafted()),
      "bt-write",
    );
    write_.disabled = drafted() === null;
    const sign = (value) => () => {
      draft.sign = value;
      draw(".bt-field");
    };
    const mode = (value) => () => {
      draft.mode = value;
      draft.text = "";
      delete draft.exact;
      draw(".bt-field");
    };
    return el(
      "div",
      { className: "bt-editor" },
      el(
        "div",
        { className: "bt-change" },
        el("h3", { textContent: row.name }),
        el("small", {
          textContent: words.now.replace("{amount}", money(row.minor)),
        }),
        el(
          "div",
          { className: "bt-line" },
          choice(words.raise, draft.sign > 0, sign(1), "bt-raise"),
          choice(words.cut, draft.sign < 0, sign(-1), "bt-cut"),
        ),
        el(
          "div",
          { className: "bt-line" },
          el("span", { textContent: words.by }),
          field,
          choice(
            words.amount,
            draft.mode === "amount",
            mode("amount"),
            "bt-amount",
          ),
          choice(
            words.percent,
            draft.mode === "percent",
            mode("percent"),
            "bt-percent",
          ),
        ),
        el(
          "div",
          { className: "bt-line" },
          write_,
          choice(words.putBack, false, () => save(0), "bt-back"),
        ),
      ),
      result(row),
    );
  };

  const result = (row) => {
    const would = row.minor + (drafted() ?? changes()[row.line] ?? 0);
    const before = lastYear(row.line);
    const more = before ? ((would - before) / before) * 100 : 0;
    return el(
      "div",
      { className: "bt-result" },
      figure(words.wouldBe, budgetMoneyPair(row.minor, would, gov.level)[1]),
      ...(before && Math.abs(more) >= 0.05
        ? [
            figure(
              more > 0 ? words.moreThanLast : words.lessThanLast,
              words.percentOf.replace("{n}", Math.abs(more).toFixed(1)),
            ),
          ]
        : []),
    );
  };

  // Two rows of cards, as drawn: seven across, or more for a longer budget.
  const cards = () => {
    const desk = el("div", { className: "bt-cards" }, ...rows().map(card));
    desk.style.setProperty(
      "--bt-across",
      String(Math.max(7, Math.ceil(rows().length / 2))),
    );
    return desk;
  };

  function draw(focus) {
    const out = makeButton({
      className: "action small bt-leave",
      textContent: words.leave,
      onclick: leave,
    });
    out.dataset.testid = "bt-leave";
    const room = gov.executive?.backdrop;
    if (room)
      root.style.backgroundImage = `url("/art/backdrops/${room}__midday.jpg")`;
    root.replaceChildren(
      el(
        "div",
        { className: "panel bt-stamp" },
        el("b", {
          textContent: words.office.replace("{title}", gov.executive.title),
        }),
        // The day and hour, as drawn: no weekday or year.
        el("span", {
          textContent: stamp.replace(/^\w+day, /, "").replace(/, \d{4}/, ""),
        }),
      ),
      totals(),
      cards(),
      el(
        "footer",
        { className: "panel bt-desk" + (picked ? " open" : "") },
        ...(picked ? [editor()] : []),
        out,
      ),
    );
    if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
  }

  async function refresh() {
    gov = await load();
    draw();
  }

  return { node: root, ready: refresh() };
}
