/* global window */
// Ask for money (the approved drawing): who can be called, at the left, and the
// one picked beside their record, with the button that calls them.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face as drawFace } from "./face.mjs";
import { factRow } from "./list-row.mjs";
import { rosterScreen } from "./roster-screen.mjs";
import {
  dateWords,
  moneyWords,
  monthName,
} from "../../english/plain-words.mjs";

/** How many people the list shows at once; More people turns to the next of them. */
const SHOWN = 6;

/** Who a person is to the player: family by the relation, else their work. */
const whoLine = (person, labels) =>
  person.relation
    ? labels.myRelation.replace("{relation}", person.relation)
    : person.work;

const gaveWords = (gift, labels) =>
  labels.amountInMonth
    .replace("{amount}", moneyWords(gift.minor).replace(/\.00$/, ""))
    .replace("{month}", monthName(gift.date));

export function phoneWho({ title, people, today, labels, onCall }) {
  const holder = el("div", { className: "phone-who" });
  let from = 0;
  const page = (person) => {
    const call = makeButton({
      className: "action primary",
      textContent: labels.call.replace("{name}", person.givenName),
      onclick: () => {
        call.disabled = true;
        onCall(person.personId);
      },
    });
    call.dataset.testid = "phone-who-call";
    return [
      el(
        "div",
        { className: "phone-who-face" },
        drawFace(person.face, { shape: "bust", alt: person.name, column: 250 }),
      ),
      el(
        "div",
        { className: "phone-who-facts" },
        el("h3", { textContent: person.name }),
        el("p", { textContent: whoLine(person, labels) }),
        ...(person.gave
          ? [
              factRow(
                labels.gaveMe[person.gender] ?? labels.gaveMe.other,
                gaveWords(person.gave, labels),
              ),
            ]
          : []),
        ...(person.talked
          ? [
              factRow(
                labels.lastTalked,
                dateWords(person.talked, { year: today }),
              ),
            ]
          : []),
      ),
      el("div", { className: "phone-who-actions" }, call),
    ];
  };
  const draw = () => {
    const shown = people.slice(from, from + SHOWN);
    const more = makeButton({
      className: "action",
      textContent: labels.more,
      onclick: () => {
        from = from + SHOWN < people.length ? from + SHOWN : 0;
        draw();
      },
    });
    more.dataset.testid = "phone-who-more";
    holder.replaceChildren(
      ...rosterScreen({
        title,
        headed: false,
        wholeRows: true,
        // The drawing's rows; closer ones where the window is low.
        rowHeight: window.innerHeight > 800 ? 72 : 62,
        maxRows: SHOWN,
        groups: [
          {
            entries: shown.map((person) => ({
              key: person.personId,
              label: person.name,
              note: whoLine(person, labels),
              aside: person.gave
                ? gaveWords(person.gave, labels)
                : person.asked
                  ? labels.declined
                  : labels.never,
            })),
          },
        ],
        render: (entry) =>
          page(shown.find((person) => person.personId === entry.key)),
      }),
      ...(people.length > SHOWN
        ? [el("div", { className: "phone-who-more" }, more)]
        : []),
    );
  };
  draw();
  return [holder];
}
