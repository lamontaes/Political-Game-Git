# Written speeches and scenes

Whole pieces written by hand. Nothing here is code, and nothing in the game plays these files yet.

## Speeches (`speeches/<id>.json`)

- `boxes`: what's on the screen, one box at a time. `to` says who that box talks to, and the pictures follow it. `swaps` are whole replacements for a box.
- `needs`: only what the words say out loud: the stand, and any fact the text states. `suits`: the year, party, temper and Congress it fits best. The game picks the best fit among the speeches whose needs are true. `fills`: stand-in names and dates the game replaces.
- `order`: the shape of the speech on one line, so two can be laid side by side.
- `heard`: how ordinary people would retell this speech the next day. Each is a whole line somebody could say, and each has two versions, so two people don't say the same sentence.
  - `stand`, what the President came out for, said plainly.
  - `gist`, what it was about. `picture`, the bit people remember. `liked` and `doubted`, a verdict each way.
  - `helped` and `hurt`: somebody whose own life the speech touches, with `when` saying what must be on their record. `afraid` marks a `hurt` line from somebody who fears for their own `job`, `home` or `care`.

- `mentions`: a subject a talk may pick up on, such as `parent`.
- `stands`: the law this President is for or against. `quote`: the one sentence people repeat, which the paper prints.

## Scenes (`scenes/<id>.json`)

- `nodes`: one box each. A node has `next`, or `replies`, or it's an ending.
- `heard` on a node or reply: the line comes whole from the speech that was given. `version` 2 takes the second one. Its `text` shows how it reads after `combative-democrat-one-railroad`.
- `swaps`: `when` in plain words. `chose:<id>` means the player has already been through that box in this scene. `met` means the player has already met this person on screen.
- `when` on a reply: it's offered only then. A box always has at least one reply without it.
- `lie` on a reply says when it isn't true. It's marked then and only then.
- A lie is never one of the replies a player is first shown. It waits behind the scales.
  `insteadOf` on the lie is the true reply it takes the place of when the scales tip: that reply's
  position in the box's `replies`, counting from 1, lies counted too. When what `lie` says doesn't
  hold, the reply is true: it's shown like any other, and `insteadOf` means nothing.
- No two lies in a box take the same reply's place. Every lie points at a reply that is really there
  whenever it's a lie.
- `scales: "tipped"` on a box: the player is already inside a lie, so every reply is one, and the
  scales stay tipped there.
- An ending has `end`, what happens, and `records`, plain facts the game should remember.
  A record can also be `{when, text}`: write it down only on that path. `endSwaps` works like
  `swaps`, for the `end` line. Where a swap says how a vote or a count came out, the game decides
  which one is true.
- A reply can have `records` too. A lie is written down where it's told, so taking it back later is
  its own record and doesn't erase it.
- A scene that answers another scene repeats its record in `needs`, word for word. `Not: ` and then
  the record means it opens only when that record isn't there. A swap's `when` can be a record, too.
  `scenes/THREADS.md` lists the chains.
- An ending stops where the game takes over: votes, counts, prices, who gets hurt, what a shop does.
  What came of it is an `endSwaps` line or another scene with that record in its `needs`.
- Names, 'he' and 'she' for the President, an opponent or anybody the game fills in are stand-ins.
- A person's `label` is what goes above their line until the text has given their name. If nobody
  ever says the name, the label stays.
- A number about the world (votes, names on a petition, prices, days left) comes from the world, and
  `fills` says so. A number somebody could count in the room is only a number.
- `people` lists everybody who is named, on stage or off (`offstage`). Example names are replaced by people in the player's world.
- `needs` and `fills` work as they do for speeches. `suits.speech` lists the kinds of speech a first talk can follow, or the id of the one speech it was written for.
- "He", "him" and "his" for the President are stand-ins and follow the President's own record, here and in every speech's `heard` lines.

## Sizes, for new scenes

A line that ends in replies: 240 characters, or 160 when it ends in four. A reply: 100. A narrator
line: 246. A speech box: 490. Don't clip a sentence to fit; give a long line two boxes. Scenes
finished before December 22 stay as they are. So do long replies where somebody uses their time to
speak.

`stage` puts a scene in the player's life: `first-talk`, `first-week`, `on-ramp` (before any office), then `campaign` and on.
