import { inaugural } from "../inaugural-record";
import type { ReaderGroup } from "../page-world";

export const congress: ReaderGroup = {
  facts: {
    "congress.president-has-both": (moment) =>
      inaugural(moment).facts["congress.president-has-both"],
    "congress.other-has-both": (moment) =>
      inaugural(moment).facts["congress.other-has-both"],
    "congress.split": (moment) => inaugural(moment).facts["congress.split"],
  },
  fills: {
    "congress.own-party-many": (moment) =>
      inaugural(moment).fills["congress.own-party-many"],
    "congress.other-party-many": (moment) =>
      inaugural(moment).fills["congress.other-party-many"],
    "congress.own-chamber": (moment) =>
      inaugural(moment).fills["congress.own-chamber"],
    "congress.other-chamber": (moment) =>
      inaugural(moment).fills["congress.other-chamber"],
    "congress.years-to-election": (moment) =>
      inaugural(moment).fills["congress.years-to-election"],
  },
};
