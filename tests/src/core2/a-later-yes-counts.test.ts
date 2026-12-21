/**
 * In a talk the player can say no, be pressed, and then say yes. The yes
 * counts: an interview, a debate and an offer of help answered that way are
 * taken, and a no that stays a no still ends as one. Played in the bench world
 * in a place drawn from all 56 (GOLDEN_PATH_SEED pins the seed): the player
 * files, the engines ask, the director stages each ask, and every answer is
 * said in its scene (`replyInScene`).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { applyChosenPerson } from "../../../src/bench/creator";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  fileCandidacy,
  openContests,
  playerMayFileFor,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import {
  purposeScene,
  replyInScene,
} from "../../../src/director/purpose-scene";
import { gatherSignatures } from "../../support/campaign-petition-kit";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const KINDS = ["interview-invite", "debate-invite", "volunteer-offer"] as const;
type Kind = (typeof KINDS)[number];

it(
  "a no given up in the same talk is a yes; a no that stands is a no",
  () => {
    setBookkeeping(false);
    const gaveUp = new Set<Kind>();
    const stood = new Set<Kind>();
    const log: string[] = [];
    for (let draw = 0; draw < 8; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "a-later-yes-counts");
      const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const { core, director } = world;
      const me = world.playerId! as PersonId;
      applyChosenPerson(core, me, {
        givenName: "Pat",
        familyName: core.people.get(me)!.familyName,
        gender: "female",
        birthYear: 1985,
        birthMonth: 6,
        birthDay: 1,
      });
      director.watch(core, me);
      const api = coreAPI(core);
      const next = (days: number) =>
        advanceCore(core, addDays(makeIsoDate(core.date), days));
      const open = () =>
        [...openContests(api)]
          .filter(
            (c) =>
              c.electionDate >= addDays(makeIsoDate(core.date), 77) &&
              playerMayFileFor(api, c.id),
          )
          .sort(
            (a, b) =>
              a.electionDate.localeCompare(b.electionDate) ||
              a.id.localeCompare(b.id),
          )[0];
      let contest = open();
      for (let week = 0; week < 60 && !contest; week += 1) {
        next(7);
        contest = open();
      }
      if (!contest) continue;
      const filingId = `filing:${contest.id}:${me}`;
      const filed = fileCandidacy(api, {
        personId: me,
        contestId: contest.id,
        platform: [],
        party: null,
      }) as { filing?: { status?: string } };
      if (!["petitioning", "on-ballot"].includes(filed.filing?.status ?? ""))
        continue;
      gatherSignatures(core, filingId);
      log.push(`${where}: ${contest.id}, election ${contest.electionDate}`);

      const row = (module: string, table: string, id: string) =>
        api.moduleState(module).table(table).get(id) as unknown as
          Record<string, unknown> | undefined;
      // Whether the ask was taken, and whether its no was carried out.
      const read = (kind: Kind, facts: Record<string, string>) => {
        if (kind === "interview-invite") {
          const id = facts.interviewId!;
          return {
            taken: core.durableLog.has(`interview-accepted:${id}` as never),
            refused:
              row("core2-press-v1", "interviews", id)?.status === "declined",
          };
        }
        if (kind === "debate-invite") {
          const id = facts.debateId!;
          return {
            taken: core.durableLog.has(`debate-accepted:${id}` as never),
            refused: row("core2-meetings-v1", "debates", id)?.status === "held",
          };
        }
        const campaign = api
          .moduleState("core2-campaigns-v1")
          .table("campaigns")
          .get(facts.filingId!) as unknown as {
          volunteerIds: string[];
          staffIds: string[];
        };
        const on = [...campaign.volunteerIds, ...campaign.staffIds].includes(
          facts.offeredBy!,
        );
        return { taken: on, refused: !on };
      };

      const seen = new Set<string>();
      while (core.date < contest.electionDate) {
        next(1);
        for (const entry of [...director.ledger.people.get(me)!.schedule]) {
          if (seen.has(entry.momentId)) continue;
          seen.add(entry.momentId);
          const kind = KINDS.find((key) =>
            entry.bindings.some((binding) => binding.typeKey === key),
          );
          if (!kind) continue;
          const result = purposeScene(core, director, me, entry, {
            typeKey: kind,
          });
          if (result?.kind !== "composed") continue;
          const facts = core.durableLog.get(result.scene.cause.id as never)!
            .facts as Record<string, string>;
          const first = result.scene.talk.tree.replies;
          const no = first.findIndex((r) => r.line.move === "decline");
          const again = first[no]?.next?.replies ?? [];
          const yes = again.findIndex((r) => r.line.move === "agree");
          // No press after the no: the talk is over on it.
          if (no < 0 || yes < 0) continue;
          const say = (path: number[]) => {
            const id = replyInScene(core, director, me, entry, path, {
              typeKey: kind,
            });
            expect(id, `${where}: ${kind} ${path.join(".")}`).toBeTruthy();
            return core.durableLog.get(id as never)!;
          };
          const at = `${where}: ${kind} ${result.scene.cause.id}`;
          const onBefore = read(kind, facts).taken;
          const said = say([no]);
          expect(said.facts!.ending, at).toBeUndefined();
          // The talk is still open: nothing has been done about the no.
          expect(read(kind, facts).refused, `${at}: after the no`).toBe(false);
          expect(read(kind, facts).taken, at).toBe(onBefore);
          // The debate is asked once a race, so its standing no is the
          // meetings test below.
          if (!gaveUp.has(kind) || kind === "debate-invite" || stood.has(kind)) {
            say([no, yes]);
            next(1);
            expect(read(kind, facts), `${at}: no, then yes`).toEqual({
              taken: true,
              refused: false,
            });
            gaveUp.add(kind);
            log.push(`${at}: no, then yes`);
          } else {
            next(1);
            expect(read(kind, facts).refused, `${at}: the no stands`).toBe(true);
            stood.add(kind);
            log.push(`${at}: the no stood`);
          }
        }
        if (gaveUp.size === 3 && stood.size === 2) break;
      }
      if (gaveUp.size === 3 && stood.size === 2) break;
    }
    process.stdout.write(`${log.join("\n")}\n`);
    expect([...gaveUp].sort(), `seed ${seed}: ${log.join("; ")}`).toEqual(
      [...KINDS].sort(),
    );
    expect([...stood].sort(), `seed ${seed}: ${log.join("; ")}`).toEqual(
      ["interview-invite", "volunteer-offer"].sort(),
    );
  },
  600_000,
);
