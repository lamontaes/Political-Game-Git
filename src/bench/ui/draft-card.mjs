// Writing a bill, as drawn (Dec 23): the bill's own sentence carries the amounts and
// dates, each pressable, and "Raise" opens one line that fills in the raises.
import { face } from "./face.mjs";
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { datePicker } from "./date-picker.mjs";
import { signature } from "./signature.mjs";
import { MONTH_NAMES } from "../../english/plain-words.mjs";

/** How often a raise comes, in months; a press moves to the next. */
const PERIODS = [12, 24, 6];

const addMonths = (iso, months) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

/**
 * `item`: the law being written on: { value, label, current, cents, series, line,
 * question, onOff, yearly, canRepeal, display }; `current` is what is in force in the
 * record's own units (cents where `cents`), `yearly` a fee's yearly take in cents.
 * `preview(value)` returns the bill's words for a value. `onFile(typed, steps)` files
 * it: `typed` and each step's `amount` are in the units the player reads.
 * Returns the screen's node.
 */
export function draftCard({
  item,
  words,
  body,
  sponsor,
  sponsorId,
  bill,
  roster,
  preview,
  money,
  today,
  onFile,
}) {
  const text = (tag, className, textContent) =>
    el(tag, { className, textContent });
  const box = (className, ...children) =>
    el("section", { className }, ...children);
  const scale = item.cents ? 100 : 1;
  // Cents are whole; a rate keeps the four places the engine keeps.
  const round = (n) =>
    item.cents ? Math.round(n) : Math.round(n * 10_000) / 10_000;
  const chosen = Boolean(item.question || item.onOff);
  // A fee's record holds a percent of today's fee; the player reads the change to it.
  const fee = item.yearly != null;
  const base = item.current ?? 0;
  const phases = Boolean(item.series) && !item.onOff && !body.byRequest;

  let value = base;
  let steps = [];
  let plan = null; // { mode, by, months, times } once Raise or Lower is pressed
  let picked = 0;
  let editing = null; // which lit number is being typed: "value", "by", "times" or a step
  let direction = 1;
  let pressing = false; // the pointer is down on the card

  const heading = text("h2", "writing-title", item.label);
  const clause = el("div", { className: "writing-clause" });
  const controls = el("div", { className: "writing-raise" });
  const estimate = box("writing-estimate");
  const why = text("span", "draft-why", "");
  const file = makeButton({
    className: "action primary",
    textContent: words.file,
  });

  // What the lit number shows and takes: a fee its percent change, money in dollars.
  // Each step of a fee says its change from the step before it, as the filed
  // bill words it.
  const change = (n, from) => Number((Math.abs(n / from - 1) * 100).toFixed(1));
  const before = (i) => (i ? steps[i - 1].value : base);
  const shown = (n, from = base) =>
    fee ? Number(((n / from - 1) * 100).toFixed(1)) : n / scale;
  const read = (typed, from = base) =>
    fee
      ? round(from * (1 + Number(typed) / 100))
      : round(Number(typed) * scale);

  const lit = (label, key, raw, commit, on = false) => {
    if (editing === key) {
      const input = el("input", {
        className: "draft-type",
        value: raw ?? "",
        inputMode: "decimal",
        ariaLabel: words.newAmount,
      });
      const done = () => {
        if (editing !== key) return;
        editing = null;
        const typed = input.value.replace(/[^0-9.-]/g, "");
        if (typed !== "" && Number.isFinite(Number(typed))) commit(typed);
        // Leaving the box by pressing a button: redraw after that press lands,
        // or the button is replaced under the pointer and the press is lost.
        if (!pressing) return draw();
        const at = generation;
        globalThis.addEventListener(
          "pointerup",
          () =>
            globalThis.setTimeout(() => {
              // The press may have redrawn already, and opened a box of its own.
              if (generation === at) draw();
            }),
          { once: true },
        );
      };
      input.addEventListener("blur", done);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") input.blur();
        if (e.key !== "Escape") return;
        e.stopPropagation();
        editing = null;
        draw();
      });
      globalThis.queueMicrotask(() => {
        input.focus();
        input.select();
      });
      return input;
    }
    const b = makeButton({ className: "draft-lit", textContent: label });
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", () => {
      editing = key;
      draw();
    });
    return b;
  };

  const inForce = () => Number.isFinite(item.current);
  const firstDay = () => {
    const july = `${today.slice(0, 4)}-07-01`;
    return july > today ? july : addMonths(july, 12);
  };
  // The raises the line fills in, from what is in force.
  const fill = () => {
    steps = [];
    if (!plan || !(plan.by > 0)) return;
    const first = plan.first ?? firstDay();
    let last = base;
    for (let i = 0; i < plan.times; i += 1) {
      last =
        plan.mode === "percent"
          ? last * (1 + (direction * plan.by) / 100)
          : last + direction * plan.by * scale;
      steps.push({
        value: Math.max(0, round(last)),
        date: addMonths(first, i * plan.months),
      });
    }
    picked = steps.length - 1;
  };
  const open = (way) => {
    direction = way;
    // An amount already typed is where the raises end.
    const gap = Math.abs(value - base);
    plan = {
      mode: fee ? "percent" : "amount",
      by: gap && !fee ? round(gap / 3) / scale : 0,
      months: PERIODS[0],
      times: 3,
    };
    fill();
    if (!plan.by) editing = "by";
    draw();
  };

  const dateField = (step, i) => {
    const field = datePicker({
      labels: words.datePicker,
      monthNames: MONTH_NAMES,
      empty: words.datePicker.pick,
      yearsFor: async () =>
        Array.from({ length: 31 }, (_, n) => {
          const year = Number(today.slice(0, 4)) + n;
          return { year, label: String(year) };
        }),
    });
    field.classList.add("draft-date");
    field.value = step.date;
    field.addEventListener("input", () => {
      step.date = field.value;
      if (i === 0) plan.first = field.value;
      check();
      drawEstimate();
    });
    return field;
  };

  const end = () => (steps.length ? steps.at(-1).value : value);
  const ordered = () =>
    steps.every((s, i) => s.date > (i ? steps[i - 1].date : today));
  const check = () => {
    const unchanged = steps.length
      ? steps.every((s) => s.value === base)
      : value === item.current;
    const reason = !ordered()
      ? words.dateNeeded
      : unchanged
        ? words.noChange
        : "";
    file.disabled = Boolean(reason);
    why.textContent = ordered() ? "" : words.dateNeeded;
  };

  const figure = (label, figureValue, className = "") =>
    el(
      "div",
      { className: "writing-figure" },
      text("span", "", label),
      el("i"),
      text("strong", className, figureValue),
    );
  const worth = (n) =>
    fee ? money(Math.round((item.yearly * n) / base)) : item.display(n);
  function drawEstimate() {
    const before = inForce() ? worth(base) : words.none;
    const year = steps.length ? steps.at(-1).date.slice(0, 4) : "";
    const after =
      end() === item.current && !steps.length ? before : worth(end());
    estimate.replaceChildren(
      text("h3", "writing-heading", bill.estimate),
      figure(bill.before, before),
      figure(
        bill.afterLaw,
        year
          ? words.byYear.replace("{value}", after).replace("{year}", year)
          : after,
      ),
    );
  }

  const sentence = (copy, stepCopies) => {
    heading.textContent = item.label;
    const title = copy?.title;
    const parts = [];
    if (title) parts.push(text("p", "writing-purpose", title));
    if (chosen) {
      parts.push(el("p", {}, ...opening(copy?.section ?? "")));
    } else if (steps.length) {
      parts.push(el("p", {}, ...opening((copy?.left ?? "").trimEnd())));
      steps.forEach((step, i) => {
        const after =
          i === steps.length - 1
            ? (copy?.right ?? ".")
            : i === steps.length - 2
              ? words.and
              : ",";
        const [number, unit] = fee
          ? [String(change(step.value, before(i))), ` ${words.percentWord}`]
          : parted(stepCopies[i]?.token ?? item.display(step.value));
        const line = el(
          "div",
          { className: "draft-raise-line" },
          lit(
            number,
            `step:${i}`,
            fee ? change(step.value, before(i)) : shown(step.value),
            (typed) => {
              const was = step.value;
              step.value = read(
                fee ? direction * Math.abs(Number(typed)) : typed,
                before(i),
              );
              // The later steps keep their own percents.
              if (fee && was)
                for (const later of steps.slice(i + 1))
                  later.value = round((later.value * step.value) / was);
              picked = i;
            },
            picked === i,
          ),
          `${unit} ${words.on} `,
          dateField(step, i),
          after,
        );
        if (picked === i) {
          const out = makeButton({
            className: "action small draft-out",
            textContent: words.takeOut,
          });
          out.addEventListener("click", () => {
            steps.splice(i, 1);
            picked = steps.length - 1;
            if (!steps.length) plan = null;
            draw();
          });
          line.append(out);
        }
        line.addEventListener("focusin", () => {
          picked = i;
        });
        parts.push(line);
      });
    } else {
      // Nothing changed yet asks how much, never "raised from $5 to $5".
      const blank = inForce() && value === base;
      const [number, unit] = blank
        ? [words.howMuch, ""]
        : parted(copy?.token ?? item.display(value));
      const amount = lit(
        number,
        "value",
        inForce() ? shown(value) : "",
        (typed) => {
          value = read(typed);
        },
      );
      // A budget line's section has no amount to light, so the amount follows it.
      parts.push(
        ...(copy?.token || !copy?.section
          ? [
              el(
                "p",
                {},
                ...opening(copy?.left ?? ""),
                amount,
                unit + (copy?.right ?? ""),
              ),
            ]
          : [el("p", {}, ...opening(copy.section)), el("p", {}, amount, unit)]),
      );
    }
    if (!steps.length && copy?.effective)
      parts.push(text("p", "", copy.effective));
    clause.replaceChildren(...parts);
  };

  const word = (label, on, press) => {
    const b = makeButton({ className: "action small", textContent: label });
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", press);
    return b;
  };
  const drawControls = () => {
    if (chosen) {
      controls.replaceChildren(
        ...[
          [1, words.yes],
          [0, words.no],
        ].map(([n, label]) => {
          const b = word(label, value === n && value !== item.current, () => {
            value = n;
            draw();
          });
          b.disabled = n === item.current || (n === 0 && !item.canRepeal);
          return b;
        }),
      );
      return;
    }
    if (!phases || !(base > 0)) {
      controls.replaceChildren();
      return;
    }
    const press = (way, label) =>
      word(label, plan !== null && direction === way, () => {
        if (plan && direction === way) {
          plan = null;
          steps = [];
          draw();
        } else open(way);
      });
    // A fee's change is typed as a percent, so both ways are offered; an amount
    // already typed below what is in force reads as lowering it.
    const down = plan ? direction < 0 : value < base;
    const ways = fee
      ? [press(1, words.raise), press(-1, words.lower)]
      : [press(down ? -1 : 1, down ? words.lower : words.raise)];
    const rows = [el("div", { className: "draft-ways" }, ...ways)];
    if (plan) {
      const mode = (key, label) =>
        word(label, plan.mode === key, () => {
          if (plan.mode === key) return;
          plan.mode = key;
          plan.by = 0;
          steps = [];
          editing = "by";
          draw();
        });
      const amountWords =
        plan.mode === "percent"
          ? `${plan.by}%`
          : item.display(Math.round(plan.by * scale));
      const period = makeButton({
        className: "draft-lit",
        textContent: words.periods[plan.months],
      });
      period.addEventListener("click", () => {
        plan.months =
          PERIODS[(PERIODS.indexOf(plan.months) + 1) % PERIODS.length];
        fill();
        draw();
      });
      const span = (plan.months === 12 ? words.years : words.times).replace(
        "{n}",
        String(plan.times),
      );
      rows.push(
        el(
          "div",
          { className: "draft-how" },
          mode("percent", words.percent),
          ...(fee ? [] : [mode("amount", words.amount)]),
          text("span", "", words.by),
          lit(
            plan.by ? amountWords : words.howMuch,
            "by",
            plan.by || "",
            (typed) => {
              plan.by = Math.abs(Number(typed));
              fill();
            },
          ),
          text("span", "", words.every),
          period,
          text("span", "", words.for),
          lit(span, "times", plan.times, (typed) => {
            plan.times = Math.min(10, Math.max(2, Math.round(Number(typed))));
            fill();
          }),
        ),
      );
    }
    controls.replaceChildren(...rows);
  };

  // Each value's words come from the server; a later press supersedes an earlier draw.
  const copies = new Map();
  const copyFor = (n) => {
    if (!copies.has(n)) copies.set(n, preview(n));
    return copies.get(n);
  };
  // "$12.00 an hour": the number is pressed, the unit reads as the sentence's words.
  const parted = (words_) => {
    const at = words_.indexOf(" ");
    return at < 0 ? [words_, ""] : [words_.slice(0, at), words_.slice(at)];
  };
  const opening = (words_) => {
    const [, head = "", rest = words_] =
      /^(Section \d+\.)(.*)$/s.exec(words_) ?? [];
    return head ? [el("strong", { textContent: head }), rest] : [words_];
  };
  let generation = 0;
  function draw() {
    const stamp = ++generation;
    drawControls();
    drawEstimate();
    check();
    Promise.all([copyFor(end()), ...steps.map((s) => copyFor(s.value))]).then(
      ([copy, ...stepCopies]) => {
        if (stamp === generation) sentence(copy, stepCopies);
      },
    );
  }

  file.addEventListener("click", async () => {
    file.disabled = true;
    try {
      await onFile(
        value / scale,
        steps.map((s) => ({ amount: s.value / scale, date: s.date })),
      );
    } finally {
      check();
    }
  });

  const byline = body.byRequest
    ? el("div")
    : el(
        "div",
        { className: "writing-author" },
        signature(
          { id: sponsorId, name: sponsor },
          `${sponsor}, ${body.title}`,
        ),
      );
  const paper = box("writing-paper", clause, controls);

  const seats = body.seats ?? body.members.length;
  // A chamber too big for one row of faces reads as counts: no bill is filed
  // yet, so nobody has told the player anything about it.
  const others = body.members.filter((m) => !m.you).length;
  const many = body.members.length > 9;
  const tally = el(
    "div",
    { className: "writing-tally" },
    text("h3", "writing-heading", words.votes),
    figure(words.toPass, String(Math.floor(seats / 2) + 1)),
    ...(many
      ? [
          figure(words.yesSoFar, "0"),
          figure(words.noSoFar, "0"),
          figure(words.haventSaid, String(others)),
        ]
      : []),
  );
  const rows = many
    ? []
    : body.members.map((m) =>
        el(
          "div",
          { className: "writing-person" },
          el(
            "div",
            {},
            text("strong", "", m.name),
            text(
              "span",
              m.you ? "" : "draft-silent",
              m.you ? words.you : words.silent,
            ),
          ),
        ),
      );
  const members = box(
    many ? "writing-members writing-counts" : "writing-members",
    tally,
    ...rows,
  );
  if (rows.length)
    roster?.()
      .then((view) => {
        if (!view) return;
        const byId = new Map(view.members.map((m) => [m.cardId, m]));
        body.members.forEach((m, i) => {
          const record = byId.get(m.key);
          if (record?.face) rows[i].prepend(face(record.face));
        });
      })
      .catch(() => {
        /* Keep the seat roster if the optional portraits are unavailable. */
      });

  draw();
  const card = el(
    "div",
    { className: "draft-card" },
    box("writing-head", heading),
    paper,
    estimate,
    members,
    el("div", { className: "writing-actions" }, byline, why, file),
  );
  card.addEventListener("pointerdown", () => {
    pressing = true;
    globalThis.addEventListener("pointerup", () => (pressing = false), {
      once: true,
    });
  });
  return card;
}
