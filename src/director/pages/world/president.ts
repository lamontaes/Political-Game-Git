import { inaugural } from "../inaugural-record";
import type { ReaderGroup } from "../page-world";
import { inauguration, heardAddress } from "../home-record";
import { speechNumber } from "../../inaugural-facts";

export const president: ReaderGroup = {
  facts: {
    "president.won-majority": (moment) =>
      inaugural(moment).facts["president.won-majority"],
    "president.second-term": (moment) =>
      inaugural(moment).facts["president.second-term"],
    "president.first-term": (moment) =>
      inaugural(moment).facts["president.first-term"],
    "president.beat-sitting": (moment) =>
      inaugural(moment).facts["president.beat-sitting"],
    "president.after-own-party": (moment) =>
      inaugural(moment).facts["president.after-own-party"],
    "president.after-other-party": (moment) =>
      inaugural(moment).facts["president.after-other-party"],
    "president.last-unnamed": (moment) =>
      inaugural(moment).facts["president.last-unnamed"],
    "president.lost-popular-vote": (moment) =>
      inaugural(moment).facts["president.lost-popular-vote"],
    "president.won-plurality": (moment) =>
      inaugural(moment).facts["president.won-plurality"],
    "president.close-election": (m) => {
      const race = inauguration(m)?.now;
      if (race) return race.winnerShare < speechNumber("closeShare");
    },
  },
  fills: {
    "president.name": (moment) => inaugural(moment).fills["president.name"],
    "president.family-name": (moment) =>
      inaugural(moment).fills["president.family-name"],
    "president.last-family-name": (moment) =>
      inaugural(moment).fills["president.last-family-name"],
    "president.last": (moment) => inaugural(moment).fills["president.last"],
    "president.last-party-one": (moment) =>
      inaugural(moment).fills["president.last-party-one"],
    "president.last-party-many": (moment) =>
      inaugural(moment).fills["president.last-party-many"],
    "president.party-one": (moment) =>
      inaugural(moment).fills["president.party-one"],
    "president.party-adjective": (moment) =>
      inaugural(moment).fills["president.party-adjective"],
    "president.other-party-one": (moment) =>
      inaugural(moment).fills["president.other-party-one"],
    "president.other-party-adjective": (moment) =>
      inaugural(moment).fills["president.other-party-adjective"],
    "president.vote-percent": (moment) =>
      inaugural(moment).fills["president.vote-percent"],
    "president.first-asked": (moment) =>
      moment.themId && !heardAddress(moment)
        ? undefined
        : inaugural(moment).fills["president.first-asked"],
    "president.said-no-to": (moment) =>
      moment.themId && !heardAddress(moment)
        ? undefined
        : inaugural(moment).fills["president.said-no-to"],
    "president.first-asked-about": (m) =>
      heardAddress(m)?.points.find(
        (p) => p.kind === "policy" && p.stance === "for",
      )?.about,
    "president.one-thing-said": (m) => heardAddress(m)?.points[0]?.about,
  },
};
