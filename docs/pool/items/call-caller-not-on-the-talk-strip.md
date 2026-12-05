---
id: call-caller-not-on-the-talk-strip
title: "A phone call still stands the caller in the player's room, on the talk box's strip"
area: play
kind: bug
priority: 2
size: S
status: done
standard: 2
claimed-by: claude/pt-carryover-n16-44-calls
pr: #10383
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: CTO send-back 4, Nov 24 (N16-44, calls)
merged-at: 2026-11-24T12:41:47.276Z
seen-by: Screens
seen-at: 2026-12-05T12:05:01.458Z
---

**What.** The owner's Nov 16 words: "A phone caller stands in the room." #10334 stopped the caller being staged on the scene's own strip for a call or a letter, but the reporter's call still shows the caller's bust standing in the player's kitchen: the talk box draws the speaker on its own strip by their card's face. A call is between two people who are not in one room, so the player should stand there alone.
Seen: Nov 24, a drawn place (Lincoln, New Hampshire, seed a4661a4c-7b05-42b8-aa79-916d850892d3, a grown resident filed for a seat, Ask for an interview, then Go): William Rogers' bust stands over the kitchen table while the call plays.

**Cause.** Found in code: `drawTalkStrip` and `setWho` in src/bench/play.mjs add a speaker who is not in the room's list by their card's face (`/api/known`), and `storyScene` in src/bench/story.ts never told the talk box a scene is a call; #10334 changed only `people`.

**Fix.** `storyScene` returns `apart` (the scene's setting is `phone` or `letter`); `setWho` takes it, `drawTalkStrip` draws no speaker for it and `setWho` fetches no face. The caller stays named in the talk box and in `names`, so their lines are unchanged. No player text changes.

**Time box.** 1 hour, one Sonnet session at medium.

**Rules.** Wire to the world: the one flag covers every call and letter scene through the one story builder and the one talk strip, and adds no player text or second renderer.

**Done when.** In a drawn place at 1440x900, the reporter's call shows the player alone in the room, with the caller named in the talk box and no bust of them in the room. A second session plays Ask for an interview in the running game and sees an empty kitchen and the caller's name on the box.

**Waits on.** Nothing.

**Files.** src/bench/story.ts, src/bench/play.mjs

**Notes.**

Seen in the game (2026-12-05, Screens): Powder Horn, Wyoming; Tekoa, Washington, seed a6f27b6c-eb2d-41aa-9616-348e25c212d2 (Powder Horn); c8be294d-d4a3-41c2-83a0-eb57196dd175 (Tekoa), main 07bc000abba: Recorded by Reader from Screens (S26, comment 7437329084), played on main 07bc000abba at 1440 by 900 with dev mode on: filed for a seat through the game's own POST /api/file route (called by Screens' test helper, not through the clerk's counter), opened Ask for an interview on the campaign trail screen, pressed Go and pressed the Hour button until the call; the call itself was the game's. At Powder Horn, Wyoming (U.S. Senate race; scene interview-invited:interview:outlet:newspaper:0:jurisdiction_23f819cd30c623bb:filing:contest:seat:US-WY:us-senate:0:2026-11-03:person_d89128b660f2b2ce:2026-03-31:0) the room is the home kitchen with no one in it, the box reads Tyler is on the phone and then Tyler Ward: Pat? Thanks for picking up, with three replies. At Tekoa, Washington (council race; scene interview-invited:interview:outlet:newspaper:0:jurisdiction_e87129fa51730189:filing:contest:seat:gus2025:114651:council:0:2025-11-04:person_f755f829f942060a:2025-03-11:0) it is the same empty kitchen with Larry O'Neill: Hello, is this Pat? on the box. The caller is named in the talk box and no bust is drawn in the room. Screenshots on Screens' container only: iv41-scene1.png, iv41-scene2.png, iv42-scene1.png, iv42-scene2.png. Passed over: Hiltonia, Georgia (seed 675fd455-55e3-48c6-abe6-232f4ff97cd1, the outlet declined as not newsworthy so no call came) and Townsend, Massachusetts and Fagamalo, American Samoa (the Options sheet was left open over the screen so no call played, runs not counted); Mexico, Indiana (seed 8ad4bcba-5588-4ef9-aeb2-2b22618c1975, from Screens progress comment 7437079098) returned invited with no call scene and is unexplained. Screens' answer on how it filed is comment 7437484341. Earlier Screens sessions built both this item and the phone-caller one (Screens' progress comment 7437079098); this S26 session built neither and pushed nothing
