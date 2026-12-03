// Played proof of the town-hall-question scene (FALLBACK route): in a drawn place's bench world the player hosts a town hall through the
// meetings engine's holdTownHall (the call the campaign day's forum makes, with no filing), the world lives on a few days, the director
// stages town-hall-question for the player, and purposeScene composes it. Prints the tree. Up to 8 draws, until 3 scenes print.
// Usage: node --import tsx scripts/story/town-hall-played.mts [run-seed]
import { drawPlace } from "../core2-year/place";
import { BenchPlayer } from "../../src/bench/player";
import { buildBenchWorld } from "../../src/bench/world";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { gameStartDate } from "../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";
import { holdTownHall } from "../../src/core2/modules/meetings";
import { coreAPI } from "../../src/core2/state";
import {
  adjourn,
  deskWaiting,
  leaveDeskToCharacter,
  meetingInProgress,
  takeUpItem,
} from "../../src/core2/modules/office-day";
import { actOn, waitingEntries } from "../../src/core2/office-day-state";
import { purposeScene } from "../../src/director/purpose-scene";
import type { TreeNode } from "../../src/director/scene-talk";

setBookkeeping(false);
const out = (text: string) => process.stdout.write(`${text}\n`);

function walk(node: TreeNode, indent: string) {
  for (const line of node.lines) out(`${indent}${line.role}: ${line.text}`);
  for (const reply of node.replies) {
    out(`${indent}> [${reply.line.move}] ${reply.line.text}`);
    if (reply.next) walk(reply.next, `${indent}    `);
  }
  if (node.end?.close)
    out(`${indent}  (close, ${node.end.outcome}) ${node.end.close.text}`);
  else if (node.end) out(`${indent}  (ends: ${node.end.outcome})`);
}

const run = process.argv[2] ?? "town-hall-played";
let printed = 0;
for (let draw = 0; draw < 8 && printed < 3; draw += 1) {
  const place = drawPlace(`${run}:${draw}`, "town-hall-played");
  out(
    `\n## ${place.name}, ${place.state} (${place.key}), place seed ${place.seed}, draw ${run}:${draw}`,
  );
  try {
    const w = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = w.core;
    const api = coreAPI(core);
    const me = w.playerId!;
    const player = new BenchPlayer(core, w.director);
    player.select(me);
    const live = (days: number) => {
      const to = addDays(makeIsoDate(core.date), days);
      for (let g = 0; core.date < to && g < 60; g++) {
        const at = player.packet?.at ?? {
          date: addDays(makeIsoDate(core.date), 1),
          minuteOfDay: 0,
        };
        const packet =
          player.packet?.kind === "stop"
            ? player.packet
            : player.advance("calendar", addDays(makeIsoDate(at.date), 1))
                .packet;
        if (packet.kind === "stop") {
          const meeting = meetingInProgress(api);
          if (meeting) {
            for (const billId of meeting.agenda)
              takeUpItem(api, meeting.id, billId, "own");
            adjourn(api, meeting.id);
          }
          for (const bill of deskWaiting(api))
            leaveDeskToCharacter(api, bill.id);
          const holderId = (packet as { controlledPersonId?: string })
            .controlledPersonId;
          if (holderId)
            for (const entry of waitingEntries(api, holderId))
              actOn(api, entry);
          player.resume({ kind: "stop", pauseId: packet.pauseId });
        }
      }
    };
    live(4);
    const hall = holdTownHall(api, { hostId: me });
    out(
      `  hall ${hall.id} on ${hall.date}: ${hall.attendeeIds.length} attendees, ${hall.questions.length} questions`,
    );
    if (!hall.attendeeIds.length || !hall.questions.length) {
      out("  not held: no attendees or no questions");
      continue;
    }
    const book = w.director.ledger.people.get(me);
    const find = () =>
      book?.schedule.find((row) =>
        row.bindings.some((b) => b.typeKey === "town-hall-question"),
      );
    let entry = find();
    for (let i = 0; i < 10 && !entry; i++) {
      live(3);
      entry = find();
    }
    if (!entry) {
      out(
        `  not held: no town-hall-question staged by ${core.date} (${book?.schedule.length ?? 0} schedule entries; types ${[...new Set(book?.schedule.flatMap((r) => r.bindings.map((b) => b.typeKey)))].join(",")})`,
      );
      continue;
    }
    const result = purposeScene(core, w.director, me, entry, {
      typeKey: "town-hall-question",
    });
    out(`  staged ${entry.momentId}; composed on ${core.date}`);
    out(`  result.kind: ${result?.kind ?? "null"}`);
    if (!result || result.kind !== "composed") {
      out(
        `  reason: ${result && "reason" in result ? result.reason : "no result (moment missing)"}`,
      );
      printed += 1;
      continue;
    }
    const scene = result.scene;
    out(
      `  cause: ${scene.cause.label} ${scene.cause.id} on ${scene.cause.date}`,
    );
    out(`  fact keys: ${scene.facts.map((f) => f.key).join(", ")}`);
    for (const line of scene.talk.narration) out(`  narrator: ${line.text}`);
    if (scene.talk.open)
      out(`  ${scene.talk.open.role}: ${scene.talk.open.text}`);
    out(`  ${scene.talk.state.role}: ${scene.talk.state.text}`);
    walk(scene.talk.tree, "  ");
    if (scene.talk.gaps.length) out(`  GAPS: ${scene.talk.gaps.join(" | ")}`);
    printed += 1;
  } catch (error) {
    out(
      `  ERROR: ${error instanceof Error ? (error.stack ?? error.message).split("\n").slice(0, 4).join(" | ") : String(error)}`,
    );
  }
}
out(`\n${printed} scene(s) printed`);
