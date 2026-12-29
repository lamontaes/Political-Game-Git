/* global document, localStorage */
// Less motion, one setting for the whole game: a class on the body that play.css reads to stop
// every animation and transition, remembered in the browser, off by default.
const KEY = "ocd-less-motion";

export function lessMotionOn() {
  return document.body.classList.contains("less-motion");
}

/** Turns less motion on or off and remembers it. */
export function setLessMotion(on) {
  document.body.classList.toggle("less-motion", on);
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* private window: the setting lasts until the page closes */
  }
}

/** Restores the remembered setting when the page starts. */
export function restoreLessMotion() {
  try {
    if (localStorage.getItem(KEY) === "1")
      document.body.classList.add("less-motion");
  } catch {
    // Without storage there is nothing kept to restore.
  }
}
