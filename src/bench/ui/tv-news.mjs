import { el } from "./dom.mjs";
import { makeTab } from "./tab.mjs";
import { face } from "./face.mjs";
import { storyText } from "./newspaper.mjs";

export function tvNews({
  outlet,
  lead,
  deskStory,
  headlineOf,
  photoOf,
  actionOf,
  onSelect,
  labels,
  followsAny,
}) {
  const who = lead ? lead.presenter : outlet.presenter;
  const src = lead && photoOf?.(lead);
  const field = !!(
    src &&
    who?.face?.bust &&
    deskStory &&
    lead.id !== deskStory.id
  );
  const frame = el("div", {
    className: field ? "tv-frame tv-field" : "tv-frame",
  });
  if (src) frame.append(el("img", { className: "tv-image", src, alt: "" }));
  if (who?.face?.bust) {
    const anchor = face(who.face, { shape: "strip", alt: who.name });
    anchor.dataset.personId = who.personId;
    frame.append(anchor);
  }
  if (!field) frame.append(el("div", { className: "tv-desk" }));
  frame.append(el("div", { className: "tv-glass" }));
  const caption = el("div", { className: "tv-caption" });
  if (who?.name) caption.append(el("b", { textContent: who.name }));
  if (outlet.name) caption.append(el("span", { textContent: outlet.name }));
  if (caption.childElementCount) frame.append(caption);
  const page = el(
    "section",
    { className: "tv-news news-page" },
    el("div", { className: "tv-window" }, frame),
  );
  if (!lead) {
    if (followsAny === false && labels?.followsNone)
      page.append(
        el("p", { className: "tv-copy", textContent: labels.followsNone }),
      );
    return page;
  }
  const copy = el("article", {
    className: "tv-copy news-story lead",
    tabIndex: 0,
  });
  copy.dataset.key = lead.id;
  copy.setAttribute("aria-label", headlineOf(lead));
  const aired = Array.isArray(lead.broadcast)
    ? lead.broadcast.map((part) => part?.text).filter(Boolean)
    : [];
  const lines = aired.length ? aired : storyText(lead);
  for (const textContent of lines.length
    ? lines
    : [lead.lede || headlineOf(lead)].filter(Boolean))
    copy.append(el("p", { textContent }));
  const action = actionOf?.(lead);
  if (action) copy.append(action);
  const segments = el("nav", { className: "tv-segments news-list" });
  for (const story of outlet.stories) {
    const label = headlineOf(story);
    const button = makeTab({
      key: story.id,
      attr: "key",
      label,
      active: story.id === lead.id,
      onSelect: () => onSelect(story),
    });
    button.classList.add("news-row", "news-headline");
    button.title = label;
    segments.append(button);
  }
  page.append(copy, segments);
  return page;
}
