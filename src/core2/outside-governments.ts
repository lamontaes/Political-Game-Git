/**
 * A government that keeps no treasury at its own scale in this world (the
 * federal government, another state's, a county or town the world doesn't
 * model) as an outside party: it pays its own officials and receives the taxes
 * and estates due to it, recorded as an outside flow on the journal. Stopgap
 * SG-CORE-outside-governments covers it until every government that
 * acts here keeps a treasury.
 */
import { localGovernmentName } from "./government-proper-name";
import { corePlaceStateIdentities } from "./place-lookup";
import type { CoreAPI, Source } from "./types";

/** A government's name from its key, as people write it ("Ohio", "Smiths Station"); the nation's is its key ("US"). */
function governmentName(governmentKey: string): string {
  if (governmentKey === "US") return governmentKey;
  const name =
    corePlaceStateIdentities().find(
      (row) => row.jurisdictionKey === governmentKey,
    )?.name ?? localGovernmentName(governmentKey);
  if (!name) throw new Error(`No government on record for ${governmentKey}.`);
  return name;
}

export function outsideGovernment(api: CoreAPI, governmentKey: string): string {
  const id = `organization:outside-government:${governmentKey}`;
  if (!api.state.organizations.has(id)) {
    // stopgapId: SG-CORE-outside-governments
    api.stopgap("SG-CORE-outside-governments");
    const source: Source = {
      tag: "ESTIMATED",
      asOf: api.state.date,
      citation: `The ${governmentKey} government, whose treasury this world does not keep.`,
      estimatedFrom: "SG-CORE-outside-governments",
    };
    api.addOrganization({
      id,
      placeId: governmentKey,
      name: governmentName(governmentKey),
      kind: "government-outside",
      liquidMinor: 0,
      outsideFlow: source,
      source,
    });
  }
  return id;
}
