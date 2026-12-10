/* global requestAnimationFrame, ResizeObserver, getComputedStyle, Event */
// The one long-list box: a bounded box that shows `rows` rows and scrolls
// inside itself for the rest. No arrows and no "1 of N" (owner, Nov 8: "like
// those shitty survey sites"); the menu panel itself still never scrolls (Oct
// 29), only this box. The box keeps its height, so a short list never moves
// the screen. A list this long sits beside its detail (patch notes, the
// journal's chapters): choosing a row shows its detail, it never turns a page.
import { el } from "./dom.mjs";

/**
 * The tallest a list box may stand, at most `px`, and still end on the foot of a row: the rows shown
 * are whole and the box fits them, so no blank sits under the last one. `more` says a row is left
 * below those (the box scrolls). Rows are the children of the box's grid (a pager) or of the box
 * itself (a plain list); a row's own bottom margin is part of it.
 */
export function wholeRowsWithin(box, px) {
  const edges = wholeRowEdges(box);
  return {
    height: Math.max(0, ...edges.filter((edge) => edge <= px + 0.5)),
    more: edges.some((edge) => edge > px + 0.5),
  };
}

/** The foot of each row of the box, from the box's top, lowest last: the heights the box may end on. */
export function wholeRowEdges(box) {
  const host = box.querySelector(":scope > .pager-grid") ?? box;
  const top = host.getBoundingClientRect().top;
  return [...host.children]
    .map(
      (child) =>
        child.getBoundingClientRect().bottom -
        top +
        (parseFloat(getComputedStyle(child).marginBottom) || 0),
    )
    .sort((a, b) => a - b);
}

/**
 * `items`: anything `render` turns into a node. `rows` of `columns` show at
 * once, each `rowHeight` tall with `gap` between, in pixels.
 */
export function pager({
  items,
  render,
  rows = 3,
  columns = 2,
  rowHeight = 64,
  gap = 8,
  className = "",
  /** A row grows past `rowHeight` when its text wraps (the box scrolls), never clips or overlaps. */
  growRows = false,
  /** The box is sized to whole rows (growing rows only): the last row shown is never cut at its foot. */
  wholeRows = false,
}) {
  const grid = el("div", { className: "pager-grid" });
  grid.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  grid.style.gridAutoRows = growRows
    ? `minmax(${rowHeight}px, auto)`
    : `${rowHeight}px`;
  grid.style.gap = `${gap}px`;
  const box = el("div", { className: `pager ${className}` }, grid);
  grid.replaceChildren(...items.map(render));
  const sizeBox = () => {
    // Rows that grow when their text wraps get the whole allowance, so a
    // short list of long names shows whole before the box scrolls.
    const shown = growRows
      ? rows
      : Math.min(rows, Math.ceil(items.length / columns));
    box.style.maxHeight = `${shown * rowHeight + Math.max(0, shown - 1) * gap}px`;
  };
  // With whole rows, once the box is on screen its height is cut back to the
  // last row that fits the allowance, so no row is shown half and the rest is a
  // scroll away.
  const fitWholeRows = (tries = 0) => {
    if (!wholeRows || !growRows) return;
    // A box built before its screen is on the page waits for its place.
    if (!box.isConnected) {
      if (tries < 60) requestAnimationFrame(() => fitWholeRows(tries + 1));
      return;
    }
    const limit = rows * rowHeight + Math.max(0, rows - 1) * gap;
    const { height, more } = wholeRowsWithin(box, limit);
    // Rows that do not all fit: the box is as tall as the whole rows it shows and scrolls for the
    // rest, so no row is shown half and no blank sits under the last one (the screen then takes
    // back any room a whole row would fit in, `growIntoRoom`). Rows that all fit leave the box as
    // tall as they are (it does not scroll).
    if (more && height) box.style.maxHeight = `${Math.ceil(height)}px`;
  };
  sizeBox();
  // The content settles after it is on the page (fonts, faces): fit again when it does.
  if (wholeRows && growRows && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      box.style.maxHeight = "";
      sizeBox();
      fitWholeRows();
      // The screen takes the room whole rows left over again (its box was just cut back).
      box.dispatchEvent(new Event("pagerfit"));
    }).observe(grid);
  }
  if (wholeRows) requestAnimationFrame(() => fitWholeRows());
  box.wholeWithin = (px) => wholeRowsWithin(box, px);
  // A screen that finds its box too tall for the room asks for fewer rows (never fewer than one).
  box.rowCount = () => rows;
  box.setRows = (next) => {
    rows = Math.max(1, next);
    sizeBox();
    if (wholeRows) requestAnimationFrame(() => fitWholeRows());
  };
  return box;
}
