// Placement 8 originals, indexed by drawing name. The trailing numbers are
// sheet rows. Only these exact files may be served as PNG backdrops.
import type { CoreState } from "../core2/types";
import { placeStateKey } from "../core2/place-map";
export function townArt(core: CoreState) {
  const state = placeStateKey(core.placeMetadata?.placeKey)?.slice(3) ?? "";
  const population = Number(core.placeMetadata?.referencePopulation);
  return {
    state,
    small: population > 0 && population < 10000,
    metro: population >= 100000,
    south: ["AL", "AR", "GA", "LA", "MS", "SC", "TN"].includes(state),
    plains: ["ND", "SD"].includes(state),
    midwest: [
      "IN",
      "IL",
      "MI",
      "OH",
      "WI",
      "MN",
      "IA",
      "MO",
      "KS",
      "NE",
      "ND",
      "SD",
    ].includes(state),
  };
}
export const DRAWINGS = {
  "County-Notices": "county-clerk-office__filing.png", // 2
  "Rosales-Aisle": "factory-floor__visitor.png", // 3
  "Associates-Desks": "office__visitor.png", // 4
  "Market-Checkout": "grocery-store__checkout.png", // 7
  "Walkup-Landing": "door-knocking-apartment__canvass.png", // 8
  "Council-Forward": "council-chamber-small__resident.png", // 10
  "Council-Seat": "council-chamber-small__member.png", // 11
  "School-Entry": "school-hallway__reception.png", // 23
  "Telephone-Cooperative": "telephone-office__visitor.png", // 31
  "Peck-Services": "building-services__dispatch.png", // 32
  "Inn-Arrival": "inn__arrival.png", // 43
  "Inn-Desk": "inn__desk.png", // 44
  "Nguyen-Commons": "nursing-home-commons__visitor.png", // 73
  "Jacobs-Waiting": "clinic__waiting.png", // 80
  "Machine-Shop": "factory-floor__machinist.png", // 102
  "Prairie-Floor": "council-chamber__resident.png", // 103
  "Prairie-Seat": "council-chamber__member.png", // 104
  "Workers-Local": "union-hall__visitor.png", // 110
  "Police-Window": "police-station-lobby__visitor.png", // 111
  "Volunteer-Calls": "phone-bank-room__calls.png", // 5
  "Market-Panorama": "grocery-store__produce.png", // 6
  "Count-Hall": "election-night-venue__hall.png", // 14
  "County-Oath": "county-commission__oath.png", // 15
  "Greer-Stock": "wholesale__stockroom.png", // 24
  "Rented-Forum": "community-room__forum.png", // 28
  Returns: "election-night-venue__returns.png", // 55
  "Hospital-Doors": "hospital-lobby__entry.png", // 61
  "Harris-Lunch": "diner__lunch.png", // 68
  "Harris-Guest": "diner__guest.png", // 69
  "Rush-Entry": "classroom__arrival.png", // 70
  "Chatham-Lobby": "county-clerk-office__lobby.png", // 71
  "Hubbard-Intake": "office__insurance.png", // 72
  "Rowland-Office": "office__reception.png", // 74
  "Metro-Floor": "council-chamber-large__resident.png", // 105
  "Metro-Seat": "council-chamber-large__member.png", // 106
  "Stamps-Hall": "clerk-counter__municipal.png", // 112
  "McLeod-Line": "factory-floor__assembly.png", // 118
  "Beloit-Help": "public-library__help.png", // 122
  "Row-Stoop": "door-knocking-urban__row.png", // 123
  "Farm-Approach": "door-knocking-rural__farm.png", // 124
  "Conway-Day": "trucking__day.png", // 130
  "Vernon-Seat": "public-meeting-room__member.png", // 131
  "Vernon-Resident": "public-meeting-room__resident.png", // 134
  "Square-Lawn": "courthouse-square__midwest.png", // 138
  "Hutchinson-Desk": "office__prairie.png", // 149
  "Thomas-Lunch": "diner__southern.png", // 157
  "Cobb-Clear": "diner__plains.png", // 159
  "Senate-Aisle": "us-senate-floor__aisle.png", // 164
  "House-Aisle": "us-house-floor__aisle.png", // 165
  "Minnesota-House": "state-house-chamber__minnesota.png", // 166
  "Norris-Chamber": "state-legislative-chamber-unicameral__nebraska.png", // 192
  "Minnesota-Senate": "state-legislative-chamber-bicameral__minnesota.png", // 193
  "Pennsylvania-House": "state-house-chamber__pennsylvania.png", // 194
} as const;

export function isPlacement(file: string) {
  return Object.values<string>(DRAWINGS).includes(file);
}

export function drawing(name: keyof typeof DRAWINGS) {
  const file = DRAWINGS[name];
  return {
    file,
    variant: file.split("__")[1]!.slice(0, -4),
    url: "/art/backdrops/" + file,
  };
}

// A Go to visit grants reception access only. It does not put a visitor
// behind the desk, in a classroom or through a medical examination.
export function visitorPicture(
  kind: string | undefined,
  place: string,
  cashier: boolean,
  businessName: string,
  town?: ReturnType<typeof townArt>,
  minute = 0,
  reception = false,
) {
  const day = minute >= 540 && minute < 1020;
  switch (kind) {
    case "enterprise:insurance":
      return place === "office" ? drawing("Hubbard-Intake") : undefined;
    case "enterprise:wholesale":
      return /\bsupply\b/i.test(businessName)
        ? drawing("Greer-Stock")
        : undefined;
    case "enterprise:transportation":
      return town?.south && day && /\btrucking\b/i.test(businessName)
        ? drawing("Conway-Day")
        : undefined;
    case "service:private-school":
      return minute >= 420 && minute < 540 ? drawing("Rush-Entry") : undefined;
    case "service:municipal-government":
      return town?.small ? drawing("Stamps-Hall") : undefined;
    case "service:county-government":
      return place === "county-admin-lobby"
        ? drawing("Chatham-Lobby")
        : undefined;
    case "service:hospital":
      return drawing("Hospital-Doors");
    case "enterprise:food-service":
      if (place !== "diner" && place !== "diner-counter") return;
      if (day && town?.small && town.plains) return drawing("Cobb-Clear");
      if (day && town?.south && minute >= 660 && minute < 840)
        return drawing("Thomas-Lunch");
      return drawing("Harris-Guest");
    case "enterprise:retail":
      return place === "grocery-store"
        ? drawing(cashier ? "Market-Checkout" : "Market-Panorama")
        : undefined;
    case "enterprise:professional-services":
      if (place !== "office") return;
      if (town?.plains && town.small) return drawing("Hutchinson-Desk");
      return drawing(reception ? "Rowland-Office" : "Associates-Desks");
    case "enterprise:manufacturing":
      return place === "factory-floor" ? drawing("Rosales-Aisle") : undefined;
    case "service:school":
    case "service:public-school":
      return drawing("School-Entry");
    case "enterprise:telecommunications":
      return /\btelephone cooperative\b/i.test(businessName)
        ? drawing("Telephone-Cooperative")
        : undefined;
    case "enterprise:building-services":
      return drawing("Peck-Services");
    case "enterprise:lodging":
      return drawing("Inn-Arrival");
    case "service:nursing-home":
      return drawing("Nguyen-Commons");
    case "service:clinic":
      return drawing("Jacobs-Waiting");
    case "membership:labor-union":
      return place === "union-hall" ? drawing("Workers-Local") : undefined;
    case "service:police":
      return drawing("Police-Window");
  }
}
