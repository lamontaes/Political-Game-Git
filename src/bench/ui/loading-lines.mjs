// The loading card's parts: one line of the running log, and the pictures
// under a year of the player's life, each with a first name.
import { el } from "./dom.mjs";
import { face as drawFace } from "./face.mjs";

export function loadingLine(text) {
  return el("span", { textContent: text });
}

/** `rows` are { name, face } from the server's loading story. */
export function loadingFaces(rows) {
  return rows.map((row) =>
    el(
      "figure",
      {},
      drawFace(row.face, { shape: "bust-small" }),
      el("figcaption", { textContent: row.name }),
    ),
  );
}
