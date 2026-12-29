/* global requestAnimationFrame */
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { tabBar, chooseTab } from "./tab.mjs";
import { pickRow } from "./list-row.mjs";
import { dateWords } from "../../english/plain-words.mjs";
import { editionDate, storyText } from "./newspaper.mjs";
import { picture } from "./picture.mjs";
import { tvNews } from "./tv-news.mjs";

// Match outletOf. The modern layout includes radio and online as well as TV.
const typeOf = (o) => o?.id?.split(":")[2];
const icons = {
  paper:
    "M4 4h13v16H5a1 1 0 0 1-1-1zM17 8h3v11a1 1 0 0 1-3 0M7 8h7M7 12h7M7 16h4",
  tv: "M3 7h18v12H3zM8 3l4 4 4-4M8 22h8",
  radio: "M3 9h18v11H3zM6 9l11-6M8 14.5a2 2 0 1 0 .01 0M14 13h4M14 16h4",
};
const isTV = (o) => ["television", "cable"].includes(typeOf(o));

export function newsBoard({
  outlets,
  labels,
  date,
  placeName,
  headlineOf,
  photoOf,
  chosenKey,
  chosenStoryId,
  onChoose,
  followsAny = true,
  actionOf,
  followed,
  onFollow,
}) {
  let chosen = outlets.has(chosenKey) ? chosenKey : outlets.keys().next().value;
  let opened = chosenStoryId;
  const holder = el("div", { className: "news-board" });
  if (!outlets.size) return holder;
  const tabs = tabBar({
    attr: "outlet",
    active: chosen,
    tabs: [...outlets].map(([key, outlet]) => ({
      key,
      label: outlet.name ?? labels.title,
      onSelect() {
        if (!holder.isConnected) return;
        chosen = key;
        opened = undefined;
        onChoose?.(key);
        chooseTab(tabs, "outlet", key);
        draw();
      },
    })),
  });
  for (const tab of tabs.querySelectorAll(".tab")) {
    const outlet = outlets.get(tab.dataset.outlet);
    tab.dataset.medium = isTV(outlet)
      ? "tv"
      : typeOf(outlet) === "radio"
        ? "radio"
        : "paper";
    const icon = el("span", {});
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      icons[tab.dataset.medium] +
      '"/></svg>';
    tab.prepend(icon);
  }
  const rail = el("div", { className: "news-rail" }, tabs);
  const follow = el("div", {});
  rail.append(follow);
  holder.append(rail);
  function draw() {
    const key = chosen;
    const outlet = outlets.get(key);
    const stories = outlet.stories;
    const selected = stories.find((s) => s.id === opened);
    const deskStory = stories.reduce(
      (a, b) => (a && storyText(a).length >= storyText(b).length ? a : b),
      undefined,
    );
    const lead = selected ?? deskStory;
    const onSelect = (story) => {
      if (
        !holder.isConnected ||
        holder.lastChild !== page ||
        (story && !stories.includes(story))
      )
        return;
      opened = story?.id;
      draw();
      if (!isTV(outlet)) holder.lastChild.focus({ preventScroll: true });
    };
    holder.dataset.outlet = key;
    follow.replaceChildren();
    if (followed?.has(key) && onFollow) {
      const on = followed.get(key);
      follow.append(
        makeButton({
          className: "action news-follow",
          textContent: on ? labels.unfollow : labels.follow,
          onclick: () => {
            if (holder.isConnected && holder.lastChild === page)
              onFollow(key, !on);
          },
        }),
      );
    }
    const props = {
      outlet,
      lead,
      headlineOf,
      photoOf,
      actionOf,
      onSelect,
      labels,
      date,
      followsAny,
    };
    const page = isTV(outlet)
      ? tvNews({ ...props, deskStory })
      : paper({ ...props, placeName, detail: !!selected });
    if (holder.lastChild === rail) holder.append(page);
    else holder.lastChild.replaceWith(page);
  }
  draw();
  requestAnimationFrame(() => {
    if (holder.isConnected)
      tabs.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  });
  return holder;
}

function paper({
  outlet,
  lead,
  headlineOf,
  photoOf,
  actionOf,
  onSelect,
  labels,
  date,
  placeName,
  followsAny,
  detail,
}) {
  const stories = outlet.stories;
  const issued = editionDate(stories, date);
  const national =
    outlet.id === "nation" || typeOf(outlet) === "national-paper";
  const sheet = el("div", {
    className:
      "news-page news-paper " +
      (detail ? "news-detail" : national ? "news-national" : "news-local"),
    lang: "en",
    tabIndex: 0,
  });
  const name = outlet.name ?? labels.title;
  const title = detail
    ? makeButton({
        className: "news-home",
        textContent: name,
        onclick: () => onSelect(),
      })
    : name;
  const line = el("div", { className: "news-edition" });
  if (!national && outlet.home && placeName)
    line.append(el("span", { textContent: placeName }));
  line.append(
    el("span", { textContent: dateWords(issued, { weekday: true }) }),
  );
  sheet.append(
    el("header", { className: "news-masthead" }, el("h2", {}, title), line),
  );
  if (!lead) {
    sheet.classList.add("news-quiet");
    if (!followsAny)
      sheet.append(
        el("p", { className: "intro", textContent: labels.followsNone }),
      );
    return sheet;
  }
  const when = (s) =>
    s.date && s.date !== issued ? dateWords(s.date, { year: date }) : "";
  const row = (s, lines) => {
    const button = pickRow({
      label: headlineOf(s),
      className: "news-row",
      aside: s === lead && !lines ? "" : when(s),
    });
    button.dataset.key = s.id;
    button.removeAttribute("aria-pressed");
    if (lines)
      for (const text of storyText(s).slice(0, lines))
        button.append(
          el("span", { className: "news-summary", textContent: text }),
        );
    button.addEventListener("click", () => onSelect(s));
    return button;
  };
  const briefs = (items) =>
    el("div", { className: "news-briefs" }, ...items.map((s) => row(s, 1)));
  if (
    !detail &&
    outlet.id === "nation" &&
    stories.every((s) => s.kind === "nation.law")
  ) {
    sheet.append(briefs(stories));
    return sheet;
  }
  const article = el("article", { className: "news-story lead" });
  article.dataset.key = lead.id;
  const heading = el(
    "h3",
    { className: "news-headline lead" },
    detail ? headlineOf(lead) : row(lead, 0),
  );
  const rest = stories.filter((s) => s !== lead);
  const nationalFront = national && !detail;
  const side = nationalFront ? [] : rest.slice(0, detail ? rest.length : 2);
  const split = el("div", { className: "news-columns" });
  const main = el("div", { className: "news-main" });
  const top = detail || nationalFront ? article : main;
  top.append(heading);
  if (when(lead))
    top.append(
      el("span", { className: "news-dateline", textContent: when(lead) }),
    );
  const src = photoOf?.(lead);
  if (src) {
    const img = picture({ src, className: "story-image" });
    if (detail) main.append(img);
    else {
      const photo = makeButton(
        { className: "news-photo", onclick: () => onSelect(lead) },
        img,
      );
      photo.setAttribute("aria-label", headlineOf(lead));
      main.append(photo);
    }
  }
  const paragraphs = storyText(lead);
  const copy = el("div", { className: "news-text" });
  for (const text of detail ? paragraphs : paragraphs.slice(0, 3))
    copy.append(el("p", { className: "intro", textContent: text }));
  const action = actionOf?.(lead);
  if (action) copy.append(action);
  main.append(copy);
  split.append(main);
  if (side.length)
    split.append(el("aside", {}, ...side.map((s) => row(s, detail ? 0 : 2))));
  article.append(split);
  sheet.append(article);
  if (rest.length > side.length) sheet.append(briefs(rest.slice(side.length)));
  return sheet;
}
