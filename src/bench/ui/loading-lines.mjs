/* global setInterval, clearInterval, ResizeObserver */
import { el } from "./dom.mjs";

// The build stages set only the bar. The server shuffles entire runs of quips.
const STEPS = [
  "people",
  "past",
  "economy",
  "core",
  "government",
  "elections",
  "budgets",
  "legislature",
  "cabinet",
  "workings",
  "history",
  "warmup",
  "opening",
];
const LINE_MS = 1500;

export function followBuild(bar, log, api, restoring = false) {
  log.replaceChildren();
  log.hidden = false;
  bar.hidden = false;
  const fill = bar.firstElementChild;
  fill.style.width = restoring ? "" : "0";
  if (restoring) bar.setAttribute("aria-busy", "true");
  let stopped = false;
  let turn;
  const fit = () => {
    while (log.scrollHeight > log.clientHeight && log.childElementCount > 1)
      log.firstElementChild.remove();
  };
  const observer = new ResizeObserver(fit);
  observer.observe(log);
  void api("/api/loading-lines")
    .then(({ lines }) => {
      if (stopped || !lines?.length) return;
      let at = 0;
      const next = () => {
        log.append(el("span", { textContent: lines[at] }));
        at = (at + 1) % lines.length;
        fit();
      };
      next();
      turn = setInterval(next, LINE_MS);
    })
    .catch(() => {}); // The bar still works if the optional text is unavailable.
  // A restore replays requests after world generation. Only /api/load knows when it ends.
  let polling = false;
  const poll = restoring
    ? undefined
    : setInterval(async () => {
        if (polling || stopped) return;
        polling = true;
        const state = await api("/api/newlife/progress").catch(() => null);
        polling = false;
        if (stopped || !state) return;
        const at =
          state.stage === "done"
            ? STEPS.length
            : Math.max(0, STEPS.indexOf(state.stage));
        fill.style.width = String(Math.round((100 * at) / STEPS.length)) + "%";
      }, 400);
  return {
    stop() {
      stopped = true;
      clearInterval(turn);
      clearInterval(poll);
      observer.disconnect();
      bar.removeAttribute("aria-busy");
      fill.style.width = "100%";
      if (log.children.length) log.replaceChildren();
    },
  };
}
