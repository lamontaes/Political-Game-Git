/* global document, getComputedStyle, window, NodeFilter, innerHeight */
// The scans of the menu look guard (owner, Nov 23: "a box around boxes ... explicitly
// forbid it. Make it turn main red" and "none of these scrollers, especially when there's
// ample dead space in these menus"). Each is a function that runs inside the page, so a
// browser check passes it to `page.evaluate`; docs/mocks/2026-11-07-approved/MENU-LOOK.md
// is the rule they enforce, tests/guards/ui-look-baseline.json what is still allowed.

/**
 * Guard A, box in box. Every element inside the open framed panel that is a container and
 * not a control, and draws a box: a visible border, a fill (a background color with alpha
 * or a background image) or an inset shadow. Returns one row per element: its selector key.
 * Controls (a button, a tab, an input, a select, a picture, a face or a portrait) are the
 * things that may be boxes; the Nov 5 tab rails are allowed by name.
 */
export function scanBoxes(panelSelector) {
  const root = document.querySelector(panelSelector);
  if (!root) return [];
  const CONTROL =
    "button,[role=tab],.pick,input,select,textarea,option,img,picture,canvas,svg,video,a,label,summary,progress,meter";
  // A face or a portrait: a class that names one, on the element or any ancestor inside the panel.
  const PICTURE =
    /(^|[-_\s])(face|portrait|bust|avatar|picture|photo|figure|crop|plate-art)([-_\s]|$)/i;
  // Allowed by name: the tab rails he approved on Nov 5 and the portrait's pool of light.
  const ALLOWED = ["#sheet-tabs", "#person-tabs", ".tab-rail", ".mxglow"];
  const alpha = (color) => {
    const m = color.match(/rgba?\(([^)]*)\)/);
    if (!m) return color === "transparent" ? 0 : 1;
    const parts = m[1].split(/[,/ ]+/).filter(Boolean);
    return parts.length > 3 ? Number(parts[3]) : 1;
  };
  const classesOf = (node) =>
    typeof node.className === "string"
      ? node.className.split(/\s+/).filter(Boolean).sort()
      : [];
  const keyOf = (node) => {
    const own = `${node.tagName.toLowerCase()}${classesOf(node)
      .map((c) => `.${c}`)
      .join("")}`;
    if (classesOf(node).length || node.id) return node.id ? `#${node.id}` : own;
    const parent = node.parentElement;
    return parent && parent !== root ? `${keyOf(parent)} > ${own}` : own;
  };
  const rows = [];
  for (const node of root.querySelectorAll("*")) {
    if (node === root) continue;
    if (!node.checkVisibility()) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    if (node.closest(CONTROL)) continue;
    if (ALLOWED.some((s) => node.closest(s))) continue;
    // A picture, face or portrait is a control-like part: skip it and what it holds.
    let pictured = false;
    for (let n = node; n && n !== root; n = n.parentElement)
      if (PICTURE.test(typeof n.className === "string" ? n.className : "")) {
        pictured = true;
        break;
      }
    if (pictured) continue;
    const cs = getComputedStyle(node);
    const why = [];
    // A border is a box when it draws two sides or more; one side is a rule or a dot leader.
    let sides = 0;
    for (const side of ["Top", "Right", "Bottom", "Left"]) {
      const style = cs[`border${side}Style`];
      if (
        style !== "none" &&
        style !== "hidden" &&
        parseFloat(cs[`border${side}Width`]) > 0 &&
        alpha(cs[`border${side}Color`]) > 0
      )
        sides += 1;
    }
    if (sides >= 2) why.push("border");
    if (alpha(cs.backgroundColor) > 0) why.push("fill");
    if (cs.backgroundImage !== "none") why.push("picture-fill");
    if (cs.boxShadow !== "none" && /inset/.test(cs.boxShadow))
      why.push("inset-shadow");
    if (why.length) rows.push({ selector: keyOf(node), why: why.join("+") });
  }
  return rows;
}

/**
 * Guard B, scroll with free space. The panel, or anything in it, that scrolls (either way)
 * while the panel is shorter than the height the screen allows it. A list beside its detail
 * may scroll inside itself only when the panel is already at its full height
 * (MENU-LOOK, "Menus never scroll as a page"). Returns one row per scroller, with the
 * panel's height, the height it is allowed and whether it is at full height.
 */
export function scanScrollers(panelSelector) {
  const root = document.querySelector(panelSelector);
  if (!root) return [];
  const cs = getComputedStyle(root);
  const rect = root.getBoundingClientRect();
  const maxHeight = parseFloat(cs.maxHeight);
  const bottom = parseFloat(cs.bottom);
  const allowed = Number.isFinite(maxHeight)
    ? maxHeight
    : Number.isFinite(bottom)
      ? window.innerHeight - rect.top - bottom
      : rect.height;
  const full = rect.height >= allowed - 8;
  // The height of the first row a scrolling list does not show whole (0 when it has none): the rows
  // are the box's children, or its grid's.
  const firstHiddenRow = (node) => {
    const box = node.getBoundingClientRect();
    const bottom = box.top + node.clientTop + node.clientHeight;
    const host = node.querySelector(":scope > .pager-grid") ?? node;
    let whole = box.top;
    let cut = 0;
    for (const child of host.children) {
      const r = child.getBoundingClientRect();
      if (r.height <= 0) continue;
      if (r.bottom <= bottom + 1) whole = Math.max(whole, r.bottom);
      else cut = cut ? Math.min(cut, r.bottom) : r.bottom;
    }
    return cut ? cut - whole : 0;
  };
  // The room left in the panel when it is shorter than the tallest it may be.
  const free = allowed - rect.height;
  const keyOf = (node) => {
    if (node === root) return `#${root.id || "panel"}`;
    const classes =
      typeof node.className === "string"
        ? node.className.split(/\s+/).filter(Boolean).sort()
        : [];
    return node.id
      ? `#${node.id}`
      : `${node.tagName.toLowerCase()}${classes.map((c) => `.${c}`).join("")}`;
  };
  const rows = [];
  for (const node of [root, ...root.querySelectorAll("*")]) {
    if (!node.checkVisibility()) continue;
    const s = getComputedStyle(node);
    const y =
      /(auto|scroll)/.test(s.overflowY) &&
      node.scrollHeight - node.clientHeight > 1;
    const x =
      /(auto|scroll)/.test(s.overflowX) &&
      node.scrollWidth - node.clientWidth > 1;
    if (!y && !x) continue;
    // A list ends on its last whole row and its panel on that row (S4, the CTO's Dec 2 ruling), so
    // the panel is short of its tallest by less than the one more row the list could not show: no
    // row fits in what is left, and the list is as tall as it can be. The row is measured here, from
    // the list's own rows, never read from the page.
    const nextRow = y ? firstHiddenRow(node) : 0;
    rows.push({
      selector: keyOf(node),
      axis: `${y ? "y" : ""}${x ? "x" : ""}`,
      panelHeight: Math.round(rect.height),
      allowedHeight: Math.round(allowed),
      full: full || (nextRow > 0 && free < nextRow),
    });
  }
  return rows;
}

/**
 * Guard B2, blank under a list (S4, the CTO's Dec 2 ruling: "keep whole rows, and have the panel
 * shrink to the rows it shows, so no blank sits under a list"). A list that scrolls ends on the
 * foot of its last whole row, with no more than a row gap of blank under it; and a panel with such
 * a list ends under its lowest content, with no more than a gap of blank beyond its own padding.
 * Returns one row per fault: the list's selector, where the blank is and how many pixels.
 */
export function scanBlank(panelSelector) {
  const root = document.querySelector(panelSelector);
  if (!root) return [];
  const GAP = 12;
  const keyOf = (node) => {
    const classes =
      typeof node.className === "string"
        ? node.className.split(/\s+/).filter(Boolean).sort()
        : [];
    return node.id
      ? `#${node.id}`
      : `${node.tagName.toLowerCase()}${classes.map((c) => `.${c}`).join("")}`;
  };
  const rows = [];
  let scrolls = false;
  for (const node of root.querySelectorAll("*")) {
    if (!node.checkVisibility()) continue;
    const s = getComputedStyle(node);
    if (!/(auto|scroll)/.test(s.overflowY)) continue;
    if (node.scrollHeight - node.clientHeight <= 1) continue;
    scrolls = true;
    const box = node.getBoundingClientRect();
    const bottom = box.top + node.clientTop + node.clientHeight;
    // The foot of the last row that shows whole inside the box: the box's rows are its children, or
    // its grid's. A box whose children are taller than itself (a page of wrappers) is read by its
    // lowest piece of content that shows whole: text, a control or a picture.
    const host = node.querySelector(":scope > .pager-grid") ?? node;
    let last = box.top;
    for (const child of host.children) {
      const r = child.getBoundingClientRect();
      if (r.height > 0 && r.top >= box.top - 1 && r.bottom <= bottom + 1)
        last = Math.max(last, r.bottom);
    }
    if (last === box.top)
      for (const leaf of node.querySelectorAll("*")) {
        if (leaf.children.length && !leaf.matches("button,.nm,.dl")) continue;
        if (!leaf.checkVisibility()) continue;
        const r = leaf.getBoundingClientRect();
        if (r.height < 4 || r.width < 4) continue;
        if (r.top >= box.top - 1 && r.bottom <= bottom + 1)
          last = Math.max(last, r.bottom);
      }
    const under = bottom - last;
    if (under > GAP)
      rows.push({
        selector: keyOf(node),
        where: "under its last row",
        blank: Math.round(under),
      });
  }
  if (scrolls) {
    const rect = root.getBoundingClientRect();
    const pads = [root, document.getElementById("sheet-body")]
      .filter((n, i, all) => n && all.indexOf(n) === i)
      .reduce(
        (sum, n) => sum + (parseFloat(getComputedStyle(n).paddingBottom) || 0),
        0,
      );
    // The lowest box any element draws in the panel (clipped to the boxes that clip it), not counting
    // what is placed out of the flow (corner ornaments): the blank is what the panel leaves under it.
    let lowest = rect.top;
    for (const node of root.querySelectorAll("*")) {
      if (!node.checkVisibility()) continue;
      const r = node.getBoundingClientRect();
      if (r.height < 4 || r.width < 4) continue;
      if (/(absolute|fixed)/.test(getComputedStyle(node).position)) continue;
      let low = r.bottom;
      let gone = false;
      for (let a = node.parentElement; a && a !== root; a = a.parentElement) {
        if (/(absolute|fixed)/.test(getComputedStyle(a).position)) gone = true;
        if (!/(auto|scroll|hidden|clip)/.test(getComputedStyle(a).overflowY))
          continue;
        const ab = a.getBoundingClientRect();
        low = Math.min(low, ab.bottom);
        if (r.top >= ab.bottom) gone = true;
      }
      if (!gone) lowest = Math.max(lowest, low);
    }
    const blank = rect.bottom - pads - lowest;
    if (blank > GAP)
      rows.push({
        selector: keyOf(root),
        where: "under the panel's content",
        blank: Math.round(blank),
      });
  }
  return rows;
}

/**
 * Rule 1, text clipped at a box's edge (Impeccable: "text-overflow", content cut by a clipping
 * ancestor). A line of text that is partly inside a scroller or a clipping box and partly cut by its
 * edge: a list whose last row shows its top half ("FAILED" at the foot of Bills). A line wholly
 * scrolled out of sight is not a hit, and a one-line truncation with an ellipsis is meant.
 * Returns one row per clipping box that cuts a line, keyed by the box's selector.
 */
export function scanClipped(panelSelector) {
  const root = document.querySelector(panelSelector);
  if (!root) return [];
  const classesOf = (node) =>
    typeof node.className === "string"
      ? node.className.split(/\s+/).filter(Boolean).sort()
      : [];
  const keyOf = (node) =>
    node.id
      ? `#${node.id}`
      : `${node.tagName.toLowerCase()}${classesOf(node)
          .map((c) => `.${c}`)
          .join("")}`;
  const clips = (node) => {
    const s = getComputedStyle(node);
    return /(auto|scroll|hidden|clip)/.test(`${s.overflowX} ${s.overflowY}`);
  };
  const rows = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.nodeValue.trim()) continue;
    const el = t.parentElement;
    if (!el || !el.checkVisibility()) continue;
    const range = document.createRange();
    range.selectNodeContents(t);
    const lines = [...range.getClientRects()].filter(
      (r) => r.width > 2 && r.height > 4,
    );
    if (!lines.length) continue;
    for (let a = el; a; a = a.parentElement) {
      if (clips(a)) {
        const s = getComputedStyle(a);
        const ellipsis =
          s.textOverflow === "ellipsis" ||
          getComputedStyle(el).textOverflow === "ellipsis";
        const box = a.getBoundingClientRect();
        const top = box.top + a.clientTop;
        const bottom = top + a.clientHeight;
        const left = box.left + a.clientLeft;
        const right = left + a.clientWidth;
        for (const r of lines) {
          const seenH = Math.min(r.bottom, bottom) - Math.max(r.top, top);
          const seenW = Math.min(r.right, right) - Math.max(r.left, left);
          const cutV = seenH > 1 && r.height - seenH >= 3;
          const cutH = !ellipsis && seenW > 1 && r.width - seenW >= 3;
          if ((cutV || cutH) && !rows.has(keyOf(a))) {
            // Where the first cut line sits against the box, in screen pixels, and its words: the
            // run's log says which line slips and by how much (CTO, Dec 10, on #10534).
            const words = t.nodeValue.replace(/\s+/g, " ").trim();
            rows.set(keyOf(a), {
              selector: keyOf(a),
              detail: {
                text: words.length > 80 ? `${words.slice(0, 80)}…` : words,
                boxTop: Math.round(top * 10) / 10,
                boxBottom: Math.round(bottom * 10) / 10,
                lineTop: Math.round(r.top * 10) / 10,
                lineBottom: Math.round(r.bottom * 10) / 10,
                boxMaxHeight: a.style.maxHeight || null,
              },
            });
          }
        }
      }
      if (a === root) break;
    }
  }
  return [...rows.values()];
}

/**
 * Rule 2, one fact shown twice on one screen (Impeccable: "repeated-container-text"). A fact is
 * narrowly an exact date ("June 21, 2026", "Jun 21, 2026": the same day) or a record number (a bill
 * or ordinance: HB 2, H.R. 2, Ordinance 2025-1) in the visible text. It is a hit when the same fact
 * stands in two or more different elements of the one panel. Returns one row per kind of fact
 * repeated, with an example.
 */
export function scanRepeated(panelSelector) {
  const root = document.querySelector(panelSelector);
  if (!root) return [];
  const months = [
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
  ];
  const date =
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? (\d{1,2}),? (\d{4})\b/g;
  const number =
    /\b(H\.R\.|HB|SB|LB|AB|HF|SF|Ordinance|Act|Resolution)\s?(\d+(?:-\d+)?)\b/g;
  const found = { date: new Map(), "record number": new Map() };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const el = t.parentElement;
    if (!el || !el.checkVisibility() || el.closest("script,style")) continue;
    const text = t.nodeValue;
    const add = (kind, fact) => {
      const set = found[kind].get(fact) ?? new Set();
      set.add(el);
      found[kind].set(fact, set);
    };
    for (const m of text.matchAll(date))
      add(
        "date",
        `${m[3]}-${months.indexOf(m[1].slice(0, 3).toLowerCase()) + 1}-${Number(m[2])}`,
      );
    for (const m of text.matchAll(number))
      add("record number", `${m[1].toUpperCase().replace(/\./g, "")}${m[2]}`);
  }
  const rows = [];
  for (const [kind, facts] of Object.entries(found))
    for (const [fact, set] of facts)
      if (set.size >= 2) {
        rows.push({ kind, fact, places: set.size });
        break;
      }
  return rows;
}

/**
 * Rule 3, headline leading under 1.3 (Impeccable: "tight-leading"). A title that is allowed to wrap
 * (it is not set on one line or cut with an ellipsis) with a line height under 1.3 times its font
 * size. Whether a title does wrap depends on the world's words (a long name, a long headline), but
 * its leading is the stylesheet's, so the rule reads the leading and not the wrap: the same title
 * fails in every world. Returns one row per selector.
 */
export function scanLeading(panelSelector) {
  const root = document.querySelector(panelSelector);
  if (!root) return [];
  const classesOf = (node) =>
    typeof node.className === "string"
      ? node.className.split(/\s+/).filter(Boolean).sort()
      : [];
  const keyOf = (node) =>
    `${node.tagName.toLowerCase()}${classesOf(node)
      .map((c) => `.${c}`)
      .join("")}`;
  const rows = new Map();
  for (const el of root.querySelectorAll(
    "h1,h2,h3,h4,h5,h6,[class*=headline],[class*=title],.heading,.lbig",
  )) {
    if (!el.checkVisibility() || !el.textContent.trim()) continue;
    const s = getComputedStyle(el);
    if (/^(nowrap|pre)$/.test(s.whiteSpace) || s.textOverflow === "ellipsis")
      continue;
    const size = parseFloat(s.fontSize);
    const line = Number.isFinite(parseFloat(s.lineHeight))
      ? parseFloat(s.lineHeight)
      : size * 1.2;
    if (line / size < 1.3) rows.set(keyOf(el), { selector: keyOf(el) });
  }
  return [...rows.values()];
}

/**
 * Rule 4, a title over a picture it cannot be read against (Impeccable: "low-contrast", read on the
 * pixels behind a title). Finds each visible title with a picture under its box and marks it
 * `data-ui-look-title`; the caller hides the title's own text, photographs its box and measures
 * the pixels against the text's color. Returns the box, the color and the mark of each.
 */
export function scanTitles(panelSelector) {
  const root = document.querySelector(panelSelector);
  if (!root) return [];
  const classesOf = (node) =>
    typeof node.className === "string"
      ? node.className.split(/\s+/).filter(Boolean).sort()
      : [];
  const keyOf = (node) =>
    `${node.tagName.toLowerCase()}${classesOf(node)
      .map((c) => `.${c}`)
      .join("")}`;
  // A mark left on a hidden node by an earlier scan would be found first and hidden in place of this
  // one (Yigo, Guam, seed fee68eee: the closed sheet's heading), so the card's own letters were
  // measured as a picture.
  for (const stale of document.querySelectorAll("[data-ui-look-title]"))
    stale.removeAttribute("data-ui-look-title");
  const rows = [];
  let mark = 0;
  for (const el of root.querySelectorAll(
    "h1,h2,h3,h4,h5,h6,[class*=headline],[class*=title],.heading,.lbig",
  )) {
    if (!el.checkVisibility() || !el.textContent.trim()) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    if (r.top < 0 || r.bottom > innerHeight) continue;
    // A picture under the title: an image, or a background picture, in the stack at its middle.
    const stack = document.elementsFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    const under = stack.some(
      (n) =>
        n !== el &&
        !el.contains(n) &&
        (n.tagName === "IMG" ||
          (getComputedStyle(n).backgroundImage.includes("url(") &&
            !n.contains(el))),
    );
    if (!under) continue;
    el.setAttribute("data-ui-look-title", String(mark));
    rows.push({
      selector: keyOf(el),
      mark,
      color: getComputedStyle(el).color,
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
    });
    mark += 1;
  }
  return rows;
}

/**
 * No words: a button, tab or heading on the screen that says nothing: no text, no name for a screen
 * reader and no picture. Returns one row per control: its selector and the words nearest it.
 */
export function scanNoWords(rootSelector) {
  const root = document.querySelector(rootSelector);
  if (!root) return [];
  const rows = [];
  for (const node of root.querySelectorAll(
    "button,[role=button],[role=tab],a[href],h1,h2,h3,h4,h5,h6,[role=heading]",
  )) {
    if (!node.checkVisibility({ visibilityProperty: true })) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    if (node.innerText.trim()) continue;
    if (
      node.getAttribute("aria-label")?.trim() ||
      node.getAttribute("aria-labelledby") ||
      node.title?.trim() ||
      node.querySelector("svg,canvas") ||
      [node, ...node.querySelectorAll("*")].some((part) =>
        getComputedStyle(part).backgroundImage.includes("url("),
      ) ||
      [...node.querySelectorAll("img[alt]")].some((img) => img.alt.trim())
    )
      continue;
    const near = node.parentElement?.closest(
      "section,article,div",
    )?.parentElement;
    rows.push({
      about: node.id
        ? `#${node.id}`
        : `${node.tagName.toLowerCase()}${[...node.classList].map((c) => `.${c}`).join("")}`,
      said: (near?.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 120),
    });
  }
  return rows;
}

/**
 * Engine text: words on the screen that the game's records use and no person says: a record's id or
 * key ("legislature-lower", "macro-month:2025-02"), a date as a computer writes it, a number with
 * three decimals or more, or a value that was never there ("undefined"). Reads text and the labels
 * of fields. Returns one row per piece of text: the words that broke the rule and the whole line.
 */
export function scanEngineText(rootSelector) {
  const root = document.querySelector(rootSelector);
  if (!root) return [];
  const RULES = [
    // A key with a colon in it: letters, a colon and more with no space ("person:press:outlet").
    /\b[a-z][a-z0-9]*(?:[-_.][a-z0-9]+)*:[a-z0-9][\w.:-]*/,
    // A record's own number ("person_be4583741d1e1664").
    /\b[a-z]+_[a-z0-9]{6,}\b/,
    // A key with a dot in it ("health.medicare-drug-price-negotiation").
    /\b[a-z]+(?:-[a-z]+)*\.[a-z]+(?:-[a-z]+)+\b/,
    // The offices' and bodies' own keys, wherever they stand in a line.
    /\b(?:legislature-(?:lower|upper)|us-(?:house|senate)|county-(?:board|executive)|lieutenant-governor|attorney-general|secretary-of-state|scene-(?:now|waiting)|on-ballot|left-blank|own-choice|before-start)\b/,
    // A day as the records write it, and a month alone on its line (a law's own number, "Ordinance
    // 2025-10", is said so, and never stands alone).
    /\b\d{4}-(?:0[1-9]|1[0-2])-\d{2}\b/,
    /^\d{4}-(?:0[1-9]|1[0-2])$/,
    /\d\.\d{3,}/,
    /\bundefined\b|\bNaN\b|\[object |\{[a-zA-Z]+\}/,
  ];
  const rows = [];
  const read = (text, node) => {
    const line = text.replace(/\s+/g, " ").trim();
    if (!line) return;
    // A label that is nothing but a key ("on-the-floor"): labels here start with a capital.
    const bare = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(line) ? line : null;
    const hit =
      RULES.map((rule) => line.match(rule)?.[0]).find(Boolean) ?? bare;
    if (hit)
      rows.push({
        about: hit,
        said: line.slice(0, 160),
        in: node.closest("[id]")?.id ?? "",
      });
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const el = t.parentElement;
    if (
      !el ||
      el.closest("script,style") ||
      !el.checkVisibility({ visibilityProperty: true })
    )
      continue;
    read(t.nodeValue, el);
  }
  for (const field of root.querySelectorAll("input,select,textarea")) {
    if (!field.checkVisibility({ visibilityProperty: true })) continue;
    read(
      field.tagName === "SELECT"
        ? (field.selectedOptions[0]?.text ?? "")
        : (field.placeholder ?? ""),
      field,
    );
  }
  return rows;
}
