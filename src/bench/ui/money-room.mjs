/* global document */
// Asking a room for money: the evening's title at the top left, over the house
// it is held in, and the button that asks the room, bottom right. The people in
// the room are the shared box at the top right.
import { el } from "./dom.mjs";

let shown;
let acts;

/**
 * `room` is the scene's `{ hostName, meetingId }`, or nothing for any other
 * scene, which takes the page down. `meetingId` is there until the room has
 * been asked; `ask(meetingId)` asks it and answers with the gifts. `when` is
 * the date and time the clock card shows.
 */
export function drawMoneyRoom(room, { labels, when, ask, money }) {
  shown?.remove();
  acts?.remove();
  shown = acts = undefined;
  if (!room) return;
  shown = el(
    "div",
    { className: "panel money-room-title" },
    el("strong", {
      textContent: labels.title.replace("{host}", room.hostName),
    }),
    el("span", { textContent: when.trim().replace(/\s*\n\s*/g, ", ") }),
  );
  document.getElementById("game").append(shown);
  if (!room.meetingId) return;
  const button = el("button", {
    type: "button",
    className: "action",
    textContent: labels.ask,
    onclick: async () => {
      button.disabled = true;
      const asked = await ask(room.meetingId);
      acts.remove();
      shown.append(
        el("strong", {
          textContent: labels.raised.replace(
            "{money}",
            money(asked.raisedMinor),
          ),
        }),
        ...asked.gifts.map((gift) =>
          el("span", {
            textContent: `${gift.name} · ${money(gift.givenMinor)}`,
          }),
        ),
      );
    },
  });
  acts = el("div", { className: "panel money-room-acts" }, button);
  document.getElementById("game").append(acts);
}
