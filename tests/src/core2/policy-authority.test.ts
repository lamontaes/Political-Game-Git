import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { coreAPI } from "../../../src/core2/state";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  enactLaw,
  lawChain,
  localPowerBarred,
} from "../../../src/core2/modules/laws";
import {
  draftBill,
  holdVote,
  members,
  memberKey,
  votesOn,
  FEDERAL_HOUSE,
} from "../../../src/core2/modules/legislature";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { policyAuthority } from "../../../src/core2/policy-authority";
import { POLICY_QUESTIONS } from "../../../src/core2/policy-answers";
import catalog from "../../../data/research/powers-catalog/catalog.json" with { type: "json" };
import mapping from "../../../data/research/powers-catalog/question-powers.json" with { type: "json" };
import nacoCounties from "../../../data/research/core/naco-2022-county-authority.json" with { type: "json" };
import { placeRow } from "../../../src/core2/place-map";
import type { CoreAPI } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const place = drawPlace(seed, "policy-authority-test");
let api: CoreAPI;
beforeAll(() => {
  api = coreAPI(
    buildBenchWorld(place.seed, gameStartDate(), {
      placeKey: place.key,
      twoLevel: true,
    }).core,
  );
}, 600_000);

describe("recorded policy powers", () => {
  it("does not give Congress a question reserved to state law", () => {
    // A question the catalog reserves to the states and below: none names the
    // federal level (the income tax is concurrent since Congress was given the
    // power to repeal and restore its own).
    const reserved = Object.entries(
      (
        mapping as unknown as {
          questions: Record<string, { levels: string[] }>;
        }
      ).questions,
    )
      .filter(([, row]) => row.levels.length && !row.levels.includes("federal"))
      .map(([question]) => question)
      .sort()[0]!;
    expect(
      reserved,
      "the catalog reserves some question to the states",
    ).toBeDefined();
    const result = policyAuthority(api, reserved, "federal");
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("level-lacks-power");
    expect(result.source).toContain("question-powers.json");
  });
  it("keeps every adopted committee and floor section inside the body's powers", () => {
    const sponsorId = memberKey(members(api, FEDERAL_HOUSE)[0]!);
    const bill = draftBill(api, {
      bodyOfficeId: FEDERAL_HOUSE,
      sponsorId,
      provisions: [
        {
          kind: "policy-question",
          question:
            "us-policy-positions:health-human-services.medicaid-work-requirement",
          value: 1,
        },
      ],
    });
    expect(bill.status).toBe("drafted");
    const voted = holdVote(api, bill.id);
    expect(voted.authority).toHaveLength(voted.provisions.length);
    expect(voted.authority.every((row) => row.allowed)).toBe(true);
  });
  it("does not turn a missing mapping into permission", () => {
    expect(
      policyAuthority(api, "fixture:unmapped-power", "state"),
    ).toMatchObject({ allowed: false, warning: "disputed" });
  });
  it("reads a home-rule grant and its same-day repeal from law records", () => {
    const state = lawChain(api).stateKey;
    const rows = mapping.questions as Record<
      string,
      { dial: string; levels: string[]; gate?: unknown }
    >;
    const question = Object.entries(rows).find(
      ([key, row]) =>
        row.levels.includes("city") &&
        !row.gate &&
        !localPowerBarred(api, key) &&
        catalog.dials.some(
          (d) => d.id === row.dial && d.levels.city.may === "UNKNOWN",
        ),
    )?.[0];
    expect(question, `${place.name}; seed ${seed}`).toBeDefined();
    // Use a county even in the federal district only when its catalog column
    // is local: the district's combined powers are already explicit grants.
    const homeRule =
      "us-policy-positions:government-operations.broaden-local-authority";
    const grant = enactLaw(api, {
      jurisdiction: state,
      level: "state",
      series: homeRule,
      value: 1,
      effectiveDate: api.state.date,
      measureId: "authority-fixture-grant",
      citation: "Authority-reader regression fixture",
    });
    const granted = policyAuthority(api, question!, "city");
    if (granted.source === grant.id) {
      expect(granted.allowed).toBe(true);
      const repeal = enactLaw(api, {
        jurisdiction: state,
        level: "state",
        series: homeRule,
        value: 0,
        effectiveDate: api.state.date,
        measureId: "authority-fixture-repeal",
        citation: "Authority-reader regression fixture",
      });
      expect(policyAuthority(api, question!, "city")).toMatchObject({
        allowed: false,
        source: repeal.id,
      });
    } else {
      expect(granted.source).toContain("/dc");
    }
  });
  it("refuses a town council's bill outside its powers for the recorded reason, and the state's chamber drafts the same bill", () => {
    // A place with a town body to draft in: a council, a township board, or
    // the county board where the place is unincorporated. Some places (a
    // territory with no municipal body on record) have none, so the draw
    // goes on to the next.
    let found:
      | {
          api: CoreAPI;
          core: Parameters<typeof seatView>[0];
          where: string;
          placeSeed: string;
          council: { id: string; kind: string };
          chamber: { id: string };
        }
      | undefined;
    for (let i = 0; i < 10 && !found; i += 1) {
      const where = drawPlace(`${seed}:${i}`, "policy-authority-refusal");
      const core = buildBenchWorld(where.seed, gameStartDate(), {
        placeKey: where.key,
        twoLevel: true,
      }).core;
      const tried = coreAPI(core);
      const offices = tried
        .moduleState("core2-offices-v1")
        .table("offices")
        .rows() as unknown as { id: string; kind: string }[];
      const council = ["council", "township-board", "county-board"]
        .map((kind) => offices.find((o) => o.kind === kind))
        .find((o) => o !== undefined);
      const chamber = offices.find((o) => o.kind === "legislature-lower");
      if (council && chamber)
        found = {
          api: tried,
          core,
          where: where.name,
          placeSeed: where.seed,
          council,
          chamber,
        };
    }
    expect(found, "a place with a town body and a state chamber").toBeTruthy();
    const { api: world, core, where, placeSeed, council, chamber } = found!;
    const level = council.kind === "county-board" ? "county" : "city";
    // A question the town lacks the power for and the state holds.
    const question = Object.keys(POLICY_QUESTIONS).find((q) => {
      const city = policyAuthority(world, q, level);
      return (
        !city.allowed &&
        city.reason === "level-lacks-power" &&
        policyAuthority(world, q, "state").allowed
      );
    });
    expect(
      question,
      `${where}: a power the town lacks and the state holds`,
    ).toBeTruthy();
    const draft = (bodyOfficeId: string) =>
      draftBill(world, {
        bodyOfficeId,
        sponsorId: memberKey(members(world, bodyOfficeId)[0]!),
        provisions: [
          { kind: "policy-question", question: question!, value: 1 },
        ],
      });
    const refused = draft(council.id);
    expect(refused.status, refused.id).toBe("blocked");
    expect(refused.authority[0]).toMatchObject({
      allowed: false,
      reason: "level-lacks-power",
    });
    expect(refused.authority[0]!.source).toContain("question-powers.json");
    const accepted = draft(chamber.id);
    expect(accepted.status, accepted.id).toBe("drafted");
    // The same lack of power through the seat route the draft card uses: the
    // council member's own draft stays blocked with the recorded reason, the
    // seat view marks it not allowed by bill id, and the vote never happens.
    const person = members(world, council.id).find((m) => m.personId)?.personId;
    const seatTag = `${where}; seed ${placeSeed}`;
    expect(person, seatTag).toBeDefined();
    process.stdout.write(
      `SEAT-BAN ${JSON.stringify({ place: where, seed: placeSeed })}\n`,
    );
    const acted = seatAct(core, person!, {
      kind: "draft",
      officeId: council.id,
      question: question!,
      value: 1,
    });
    const tag = `${seatTag}; bill ${acted.id}`;
    expect(acted.status, tag).toBe("blocked");
    expect(acted.authority[0]).toMatchObject({
      allowed: false,
      reason: "level-lacks-power",
    });
    const entry = seatView(core, person!).bills.find(
      (b) => b.bill.id === acted.id,
    );
    expect(entry, `${tag} in the seat view`).toBeDefined();
    expect(entry!.bill.status, tag).toBe("blocked");
    expect(entry!.bill.authority[0]!.reason, tag).toBe("level-lacks-power");
    expect(holdVote(world, acted.id).status, tag).toBe("blocked");
    expect(votesOn(world, acted.id), `${tag} has no vote row`).toHaveLength(0);
  }, 600_000);
  it("gives a territorial legislature its state cell's power where the catalog has not read its own", async () => {
    // A territory drawn by the seed (the five island areas), in its own world.
    const territories = ["PR", "GU", "VI", "AS", "MP"];
    const usps =
      territories[parseInt(seed.slice(0, 4), 16) % territories.length]!;
    const { searchCorePlaces } =
      await import("../../../src/core2/place-lookup");
    const places = [
      ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
        stateJurisdictionKey: `US-${usps}`,
        scope: "locality",
      }),
    ].sort((a, b) => a.key.localeCompare(b.key));
    const key = places[parseInt(seed.slice(4, 8), 16) % places.length]!.key;
    const world = buildBenchWorld(seed, gameStartDate(), {
      placeKey: key,
      twoLevel: true,
    });
    const territory = coreAPI(world.core);
    const rows = mapping.questions as Record<
      string,
      { dial: string; levels: string[] }
    >;
    const unread = Object.entries(rows).filter(
      ([, row]) =>
        row.levels.includes("state") &&
        catalog.dials.some(
          (d) =>
            d.id === row.dial &&
            (d.levels as Record<string, { may: string }>).territory?.may ===
              "UNKNOWN" &&
            (d.levels as Record<string, { may: string }>).state?.may === "yes",
        ),
    );
    expect(unread.length, `${usps} ${key}; seed ${seed}`).toBeGreaterThan(0);
    for (const [question] of unread.slice(0, 10)) {
      const result = policyAuthority(territory, question, "state");
      expect(result.allowed, question).toBe(true);
      expect(result.source, question).toContain("territory-grant.json");
    }
  }, 600_000);

  it("checks a county's limited power against its state's county authority, from the place map", () => {
    const zoning = Object.entries(
      mapping.questions as Record<string, { dial: string; levels: string[] }>,
    ).find(([, row]) => row.dial === "zoning" && row.levels.includes("county"));
    expect(zoning).toBeDefined();
    const state = lawChain(api).stateKey;
    const usps = state.slice(state.lastIndexOf("-") + 1);
    const result = policyAuthority(api, zoning![0], "county");
    const form = placeRow(state)?.form;
    if (form !== "state") return; // a district or territory reads its own column, never a county cell
    const row = (
      nacoCounties.places as Record<
        string,
        | { homeRuleOption?: string; dillonsRuleFlexibilities?: string }
        | undefined
      >
    )[usps];
    const option = row?.homeRuleOption ?? "";
    // The state's own law on the question (a preemption or a gate) is read first and cites its law record.
    if (result.source.startsWith("law:")) {
      expect(result.warning).not.toBe("disputed");
    } else if (option.startsWith("N/A")) {
      expect(result).toMatchObject({ allowed: true, warning: "none" });
      expect(result.source).toContain(
        `naco-2022-county-authority.json#${usps}`,
      );
    } else if (
      option.startsWith("N -") &&
      !(row?.dillonsRuleFlexibilities ?? "").includes("Services")
    ) {
      expect(result).toMatchObject({
        allowed: false,
        reason: "level-lacks-power",
      });
      expect(result.source).toContain(
        `naco-2022-county-authority.json#${usps}`,
      );
    } else {
      // The state's own grant of home rule decides, cited by its law record.
      expect(result.warning).not.toBe("disputed");
    }
  });
});
