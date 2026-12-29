// Saved games (the approved drawing): the lives stand side by side, the most recently played
// first and lit. One life fills the row; five to eight take two rows. Delete asks once, on the
// card itself. It words only what each save's cover holds.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { personCard } from "./person-card.mjs";

/**
 * `lives`: [{ name, face, role, picture, place, date, onPlay, onDelete }], newest first; `role`
 * and `picture` where the save holds them. `onNew` starts a new game. Returns the screen's nodes.
 */
export function savesScreen({ lives, labels, onNew }) {
  // The bust's width, by how many lives share the page.
  const column = lives.length === 1 ? 372 : lives.length > 4 ? 176 : 240;
  const button = (text, testid, onclick, lit) => {
    const node = makeButton({
      className: lit ? "action primary" : "action",
      textContent: text,
      onclick,
    });
    node.dataset.testid = testid;
    return node;
  };
  const card = (life, at) => {
    const who = el("b", { textContent: life.name });
    const where = el("span", { textContent: life.place });
    const when = el("span", { textContent: life.date });
    const role = el("i", { className: "save-role" });
    const acts = el("div", { className: "acts" });
    const node = el(
      "article",
      { className: at ? "save-life" : "save-life latest" },
      el(
        "div",
        { className: "save-face" },
        ...(life.face
          ? [personCard({ face: life.face }, { layout: "portrait", column })]
          : []),
      ),
      el("div", { className: "save-words" }, who, role, where, when, acts),
    );
    node.dataset.testid = "saved-life";
    node.style.setProperty("--face", `${column}px`);
    if (life.picture)
      node.prepend(
        el("div", {
          className: "save-room",
          style: `background-image:url(${life.picture})`,
        }),
      );
    const rest = () => {
      node.classList.remove("asking");
      role.textContent = life.role ?? "";
      where.textContent = life.place;
      when.textContent = life.date;
      acts.replaceChildren(
        button(labels.play, "save-play", life.onPlay, !at),
        button(labels.delete, "save-delete", confirm),
      );
    };
    const confirm = () => {
      node.classList.add("asking");
      role.textContent = labels.confirm;
      where.textContent = labels.gone;
      when.textContent = "";
      const yes = button(labels.deleteIt, "save-delete-yes", async () => {
        yes.disabled = true;
        await life.onDelete();
      });
      acts.replaceChildren(
        yes,
        button(labels.keep, "save-delete-no", rest, true),
      );
    };
    rest();
    return node;
  };
  const page = el(
    "div",
    { className: "saves-page" },
    ...lives.map(card),
    el(
      "div",
      { className: "saves-foot" },
      button(labels.newGame, "save-new-game", onNew),
    ),
  );
  page.dataset.count =
    lives.length === 1 ? "one" : lives.length > 4 ? "many" : "few";
  page.dataset.total = String(lives.length);
  page.style.setProperty(
    "--across",
    String(lives.length > 4 ? Math.ceil(lives.length / 2) : lives.length),
  );
  return [page];
}
