/* global document, MutationObserver */
// The one toast part (owner, Oct 26: a toast that never leaves is a defect; CTO, Nov 24,
// N16-24: "pop-ups vanish before you can read them"). A toast is a `.toast` panel at a
// screen corner. It never times out: it stays until the player opens or closes it (a
// `[data-close]` slot, see panel.mjs). One asked for while the player has something open (a
// scene, a talk, a person's card or a menu) waits behind it and shows when that closes. One the
// player already saw, that a scene or menu then covered, is dropped: it does not come back after
// every scene (CTO, Dec 2, Reader's rule (b); owner, N16-24: a toast never seen still waits).
// What it announced stays where it lives: the Journal's dot until read, the story in News.
import { SCENE_PANELS } from "./panel.mjs";
// What is waiting for the stage to clear.
const waiting = new Set();
// The toasts on screen now: a scene, a card or a menu that opens takes them down for good.
const shown = new Set();
let watching = false;
// The panels that take the stage: the talk, a person's card, a menu, and the scenes and held
// decisions (the meeting, the desk, the floor vote, nominations and orders, election day, its
// returns and the ballot).
const STAGE = ["talk", "person", "sheet", "folder", ...SCENE_PANELS];
const stagePanels = () =>
  STAGE.map((id) => document.getElementById(id)).filter(Boolean);
const stageTaken = () => stagePanels().some((panel) => !panel.hidden);
function watchStage() {
  if (watching) return;
  const panels = stagePanels();
  if (!panels.length) return;
  watching = true;
  const observer = new MutationObserver(() => {
    if (stageTaken()) {
      // A toast already up was seen: it comes down and is dropped, not shown again.
      // One the President's folder covers opened in the same press, so it waits instead.
      const folder = document.getElementById("folder");
      for (const node of [...shown]) {
        shown.delete(node);
        node.hidden = true;
        if (folder && !folder.hidden) waiting.add(node);
      }
      return;
    }
    for (const node of [...waiting]) {
      waiting.delete(node);
      showToast(node);
    }
  });
  for (const panel of panels)
    observer.observe(panel, {
      attributes: true,
      attributeFilter: ["hidden"],
    });
}

export function hideToast(node) {
  waiting.delete(node);
  shown.delete(node);
  node.hidden = true;
}

export function showToast(node) {
  watchStage();
  if (stageTaken()) {
    node.hidden = true;
    waiting.add(node);
    return;
  }
  node.hidden = false;
  shown.add(node);
}
