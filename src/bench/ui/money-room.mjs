/* global document */
// Asking a room for money: the evening's title at the top left over the house it
// is held in, the host in the kitchen, who is through the door, what little is
// known about a stranger, and the player's own moves, bottom right. The people
// in the room are the shared box at the top right.
import { el } from "./dom.mjs";
import { face as drawFace } from "./face.mjs";

let parts = [];

const fill = (words, values) =>
  words.replace(/\{(\w+)\}/g, (_, key) => values[key]);

/**
 * `room` is the scene's `moneyRoom`, or nothing for any other scene, which takes
 * the page down. With `back`, the player has left today's evening and can return.
 * Otherwise `step` is where the evening stands. `move(name, meetingId)` makes one
 * of the player's moves and draws the room again.
 */
export function drawMoneyRoom(room, { labels, when, move, money, people }) {
  for (const part of parts) part.remove();
  parts = [];
  if (!room) return;
  const game = document.getElementById("game");
  const add = (node, to = game) => {
    to.append(node);
    parts.push(node);
    return node;
  };
  const acts = (list) =>
    add(
      el(
        "div",
        { className: "panel money-room-acts" },
        ...list.map(([label, name, meetingId]) =>
          el("button", {
            type: "button",
            className: "action",
            textContent: label,
            onclick: (event) => {
              event.target.disabled = true;
              move(name, meetingId);
            },
          }),
        ),
      ),
    );
  const host = room.hostName;
  if (room.back)
    return void acts([[fill(labels.back, { host }), "return", room.back]]);

  const kitchen = room.step === "kitchen";
  add(
    el(
      "div",
      { className: "panel money-room-title" },
      el("strong", {
        textContent: fill(kitchen ? labels.kitchen : labels.title, { host }),
      }),
      el("span", { textContent: when.trim().replace(/\s*\n\s*/g, ", ") }),
      ...(room.step === "asked"
        ? [
            el("strong", {
              textContent: fill(labels.raised, {
                money: money(
                  room.gifts.reduce((sum, g) => sum + g.givenMinor, 0),
                ),
              }),
            }),
            ...room.gifts.map((gift) =>
              el("span", {
                textContent: `${gift.name} · ${money(gift.givenMinor)}`,
              }),
            ),
          ]
        : []),
    ),
  );
  if (kitchen) {
    const heading = el("strong", {
      className: "money-room-elsewhere",
      textContent: labels.elsewhere,
    });
    document.getElementById("here").prepend(heading);
    parts.push(heading);
    if (room.host)
      add(
        el(
          "div",
          { className: "panel money-room-host" },
          drawFace(room.host.face, { shape: "bust" }),
          el("strong", {
            textContent: room.strangers[room.host.personId]
              ? host
              : room.host.name,
          }),
          el("span", { textContent: room.host.role ?? "" }),
        ),
      );
  }
  // While there is talk, the talk box carries Say nothing and Leave
  // conversation; these are for when it is put away.
  acts(
    [
      kitchen ? [labels.goIn, "room", room.meetingId] : undefined,
      [labels.leave, "leave", room.meetingId],
    ].filter(Boolean),
  );

  // Pointing at a stranger shows what the player really knows about them.
  let card;
  const close = () => {
    card?.remove();
    card = undefined;
  };
  for (const cell of document.querySelectorAll("#here .busts-person")) {
    const id = cell.dataset.person;
    const pronoun = room.strangers[id];
    const person = people.find((p) => p.personId === id);
    if (!pronoun || !person) continue;
    const show = () => {
      close();
      card = add(
        el(
          "div",
          { className: "panel money-room-stranger" },
          el("button", {
            type: "button",
            className: "action",
            textContent: "✕",
            ariaLabel: labels.close,
            onclick: close,
          }),
          drawFace(person.face, { shape: "bust" }),
          el("strong", { textContent: labels.noName[pronoun] }),
          el("span", { textContent: labels.notMet }),
          el("strong", { textContent: labels.why[pronoun] }),
          el("span", { textContent: fill(labels.asked[pronoun], { host }) }),
        ),
      );
    };
    cell.addEventListener("pointerenter", show);
    cell.addEventListener("focusin", show);
    cell.addEventListener("click", show);
  }
}
