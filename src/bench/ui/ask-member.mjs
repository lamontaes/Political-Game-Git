// Who to ask to carry an executive's bill: each member's face over their name, as
// The votes shows them on the writing page; a press asks that member.
import { face } from "./face.mjs";
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";

export function askMember({ words, likelyWords, members, faces, onAsk }) {
  const picks = members.map((member) => {
    const pick = makeButton({ className: "ask-person" });
    const record = faces.get(member.key);
    pick.append(
      ...(record ? [face(record)] : []),
      el("strong", { textContent: member.name }),
      ...(member.likely ? [el("span", { textContent: likelyWords })] : []),
    );
    pick.dataset.act = "ask-member";
    pick.addEventListener("click", () => onAsk(member.key));
    return pick;
  });
  return el(
    "section",
    { className: "ask-member" },
    el("h3", { textContent: words }),
    el("div", { className: "ask-people" }, ...picks),
  );
}
