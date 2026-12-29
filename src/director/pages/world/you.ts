import type { ReaderGroup } from "../page-world";

export const you: ReaderGroup = {
  facts: {},
  fills: {
    "you.name": ({ core, playerId }) => {
      const p = core.people.get(playerId);
      return p?.givenName && p.familyName
        ? p.givenName + " " + p.familyName
        : undefined;
    },
  },
};
