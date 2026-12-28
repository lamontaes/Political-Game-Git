/* global URLSearchParams, setTimeout */
import { dateWords, moneyWords } from "../../english/plain-words.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { stripSection } from "./strips.mjs";
import { line } from "./text.mjs";

/** What an interview request came to, from the press's own record of it. */
export function interviewText(T, row) {
  if (row.status === "published") return T.published;
  if (row.status === "invited") return T.invited;
  return T.why[row.reason] ?? T.declined;
}
/** The campaign's calls and interview requests as log rows: each day's calls together, then each one. */
export function contactLog(T, calls, interviews) {
  const days = new Map();
  for (const call of calls) {
    const total = days.get(call.date) ?? { n: 0, sum: 0 };
    total.n++;
    total.sum += call.givenMinor;
    days.set(call.date, total);
  }
  return [
    ...Array.from(days, ([date, t]) => ({
      date,
      text:
        (t.n === 1 ? T.callsOne : T.calls.replace("{n}", t.n)) +
        " · " +
        moneyWords(t.sum),
    })),
    ...calls.map((c) => ({
      date: c.date,
      text:
        c.name +
        " · " +
        (c.givenMinor
          ? moneyWords(c.givenMinor)
          : (T.gift[c.why] ?? T.declined)),
    })),
    ...interviews.map((r) => ({
      date: r.date,
      text: (r.outlet || T.interview) + " · " + interviewText(T, r),
    })),
  ];
}
const button = (textContent, onclick) => makeButton({ textContent, onclick });
export function interviewResult(ctx, row) {
  const T = ctx.controls.campaignContact;
  ctx.trailView({
    trail: [
      stripSection(
        1,
        row.outlet || T.interview,
        line(dateWords(row.date)),
        line(interviewText(T, row)),
        buttonRow(
          button(ctx.controls.campaignBuy.back, () =>
            ctx.openSheet("campaign"),
          ),
        ),
      ),
    ],
  });
}

/** How many of the latest calls the panel keeps up. */
const SHOWN = 5;

/** A session of donor calls, one at a time: the player starts it and may stop after any call. */
export function callsPanel(ctx, filing, choice) {
  const T = ctx.controls.campaignContact;
  const progress = line(""),
    money = line("");
  // The latest calls stay up, the newest last, so each answer can be read.
  const told = [];
  const lines = Array.from({ length: SHOWN }, () => line(""));
  const tell = (text) => {
    told.push(text);
    told.slice(-SHOWN).forEach((said, at) => (lines[at].textContent = said));
  };
  let stopping = false,
    running = false,
    count = 0,
    sum = 0;
  const back = button(ctx.controls.campaignBuy.back, () =>
    ctx.openSheet("campaign"),
  );
  const stop = button(T.stop, () => {
    stopping = true;
    stop.disabled = true;
  });
  const controls = buttonRow();
  const panel = stripSection(
    1,
    ctx.controls.campaignOutings.calls,
    line(T.minutesPerCall.replace("{n}", choice.minutes)),
    progress,
    money,
    ...lines,
    controls,
  );
  const paint = () => {
    progress.textContent = T.progress
      .replace("{n}", count)
      .replace("{limit}", choice.limit);
    money.textContent = T.raised.replace("{amount}", moneyWords(sum));
  };
  const run = async () => {
    if (running || !panel.isConnected) return;
    running = true;
    controls.replaceChildren(stop);
    try {
      while (!stopping && count < choice.limit && panel.isConnected) {
        const r = await ctx.post(
          "/api/campaign/day?" +
            new URLSearchParams({
              filingId: filing.id,
              kind: "raise-money",
              oneCall: "1",
            }),
        );
        if (r.packet) ctx.renderPacket(r.packet);
        const answer = r.calls?.[0];
        if (answer) {
          count++;
          sum += answer.givenMinor;
          tell(answer.line);
          paint();
        }
        if (!panel.isConnected) return;
        const moment = r.packet && ctx.storyStop(r.packet);
        const person = r.scene?.people?.find(
          (p) => p.talkable && p.personId === answer?.personId,
        );
        if (moment || person || (r.packet && r.packet.kind !== "complete")) {
          ctx.closeSheet();
          if (r.scene) {
            ctx.setBackdrop(r.scene.backdrop);
            ctx.drawHere(r.scene, (p) => ctx.talkTo(p.personId));
          }
          if (moment) await ctx.showStory(moment.recordId);
          else if (person && r.packet?.kind === "complete")
            await ctx.talkTo(person.personId);
          return;
        }
        if (!answer || r.paused) break;
        if (!stopping && count < choice.limit)
          await new Promise((resolve) => setTimeout(resolve, 450));
      }
    } catch {
      tell(ctx.controls.campaignBuy.unconfirmed);
    } finally {
      controls.replaceChildren(back);
    }
  };
  paint();
  controls.append(button(T.start, run), back);
  ctx.trailView({ trail: [panel] });
}
