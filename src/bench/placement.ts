// Placement 8 originals, indexed by drawing name. The trailing numbers are
// sheet rows. Only these exact files may be served as PNG backdrops.
const files = {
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
} as const;

export function isPlacement(file: string) {
  return Object.values<string>(files).includes(file);
}

export function drawing(name: keyof typeof files) {
  const file = files[name];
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
) {
  switch (kind) {
    case "enterprise:retail":
      return place === "grocery-store" && cashier
        ? drawing("Market-Checkout")
        : undefined;
    case "enterprise:professional-services":
      return place === "office" ? drawing("Associates-Desks") : undefined;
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
