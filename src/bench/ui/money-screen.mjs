// The Money page (the approved drawing): the household's bank and month at the left; beside it the
// job and the home, or during a campaign the campaign's money and who gave it. It only words what
// the bank view and the campaign view hand it.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { factRow } from "./list-row.mjs";
import { personCard } from "./person-card.mjs";

const section = (className, ...nodes) =>
  el("section", { className }, ...nodes.filter(Boolean));
const headed = (title, rows) =>
  rows.length
    ? section(
        "money-list",
        el("h3", { textContent: title }),
        ...rows.map((row) => {
          const node = factRow(row.label, row.value);
          if (row.income) node.classList.add("money-income");
          return node;
        }),
      )
    : null;
const button = (text, testid, onclick, reason, className = "action") => {
  const node = makeButton({ className, textContent: text, onclick, reason });
  node.dataset.testid = testid;
  return node;
};

/**
 * `account`: { title, figure }. `budget`, `debts`: [{ label, value }]. `job`, `home`:
 * { title, note, picture } or null. `campaign`: null, or { title, figure, picture, books, spending,
 * donors: [{ face, name, figure, onOpen }], others, steps: [{ text, disabled, onclick }],
 * contributed, ask }.
 */
export function moneyScreen({
  labels,
  account,
  budget,
  debts,
  job,
  home,
  campaign,
  findJob,
}) {
  const find = () => button(labels.findJob, "money-find-job", findJob);
  // One transfer may be in flight while the account and campaign redraw.
  const gifts = campaign
    ? campaign.steps.map((step, at) => {
        const give = async () => {
          if (node.disabled) return;
          for (const gift of gifts) gift.disabled = true;
          try {
            await step.onclick();
          } finally {
            gifts.forEach((gift, i) => {
              gift.disabled = campaign.steps[i].disabled;
            });
          }
        };
        const node = button(
          step.text,
          `money-give-${at}`,
          give,
          step.disabled ? step.why : "",
        );
        node.disabled = step.disabled;
        return node;
      })
    : [];
  const left = section(
    "money-account",
    el("h3", { textContent: account.title }),
    el("p", { className: "money-figure", textContent: account.figure }),
    campaign &&
      section(
        "money-list",
        el("h3", { textContent: labels.contribute }),
        el("div", { className: "money-steps" }, ...gifts),
        campaign.own && el("span", { textContent: campaign.own }),
        ...(campaign.contributed
          ? [factRow(labels.contributed, campaign.contributed)]
          : []),
      ),
    headed(labels.monthlyBudget, budget),
    !campaign && headed(labels.debts, debts),
    // With no job there is no job panel to carry the button.
    (campaign || !job) && find(),
  );
  const tile = (place, ...extra) =>
    place &&
    el(
      "section",
      { className: "money-tile" },
      el("img", { src: place.picture, alt: "" }),
      el(
        "div",
        { className: "money-tile-words" },
        el("h3", { textContent: place.title }),
        ...(place.note ? [el("span", { textContent: place.note })] : []),
        ...extra,
      ),
    );
  if (!campaign)
    return el(
      "div",
      { className: job ? "money-page" : "money-page jobless" },
      ...[left, job && tile(job, find()), tile(home)].filter(Boolean),
    );
  return el(
    "div",
    { className: "money-page campaigning" },
    left,
    section(
      "money-campaign",
      campaign.picture && el("img", { src: campaign.picture, alt: "" }),
      section(
        "money-list",
        el("h3", { textContent: campaign.title }),
        el("p", { className: "money-figure", textContent: campaign.figure }),
        el("span", {
          className: "money-on-hand",
          textContent: labels.cashOnHand,
        }),
        ...campaign.books.map((row) => factRow(row.label, row.value)),
      ),
      headed(labels.spending, campaign.spending),
    ),
    section(
      "money-donors",
      // Until somebody has given there is only the button.
      ...(campaign.donors.length
        ? [el("h3", { textContent: labels.donors })]
        : []),
      el(
        "div",
        { className: "money-faces" },
        ...campaign.donors.map((donor) =>
          personCard(donor, {
            layout: "head",
            figure: donor.figure,
            crop: "bust-small",
          }),
        ),
      ),
      el(
        "div",
        { className: "money-donors-foot" },
        el("span", { textContent: campaign.others }),
        button(
          labels.askForMoney,
          "money-ask",
          campaign.ask,
          "",
          "action primary",
        ),
      ),
    ),
  );
}
