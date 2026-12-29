import { corePlaceStateIdentities } from "../core2/place-lookup";

/**
 * The short name a screen gives a legislature's chamber: "Hawaii House",
 * "U.S. House". The record keeps the body's own name, and a council or board
 * keeps it on screen too.
 */
export function chamberLabel(
  office: { readonly kind: string; readonly jurisdiction: string } | undefined,
  name: string,
): string {
  if (name === "United States House of Representatives") return "U.S. House";
  if (name === "United States Senate") return "U.S. Senate";
  if (!office?.kind.startsWith("legislature-")) return name;
  const state = corePlaceStateIdentities().find(
    (row) => row.jurisdictionKey === office.jurisdiction,
  )?.name;
  if (!state || name.includes(state)) return name;
  return `${state} ${name.replace(/^State /, "").replace(/ of (Representatives|Delegates)$/, "")}`;
}
