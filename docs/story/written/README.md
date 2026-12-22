# Written speeches and scenes

Whole pieces written by hand. Nothing here is code, and nothing in the game plays these files yet.

## Speeches (`speeches/<id>.json`)

- `boxes`: what's on the screen, one box at a time. `to` says who that box talks to, and the pictures follow it. `swaps` are whole replacements for a box.
- `needs`: what must already be true. `writes`: small things about this President's past the game can add when the speech is given, if nothing on record says otherwise. `fills`: stand-in names and dates the game replaces.
- `order`: the shape of the speech on one line, so two can be laid side by side.
- `heard`: how ordinary people would retell this speech the next day. Each is a whole line somebody could say.
  - `gist`, what it was about. `picture`, the bit people remember. `liked` and `doubted`, a verdict each way.
  - `helped` and `hurt`: somebody whose own life the speech touches, with `when` saying what must be on their record.

## Scenes (`scenes/<id>.json`)

- `nodes`: one box each. A node has `next`, or `replies`, or it's an ending.
- `heard` on a node or reply: the line comes whole from the speech that was given. Its `text` shows how it reads after `combative-democrat-one-railroad`.
- `swaps`: `when` in plain words. `chose:<id>` means the player has already been through that box in this scene. `met` means the player has already met this person on screen.
- An ending has `end`, what happens, and `records`, plain facts the game should remember.
- `people` lists everybody who is named, on stage or off (`offstage`). Example names are replaced by people in the player's world.
- `needs`, `writes` and `fills` work as they do for speeches. A scene still makes sense when nothing in `writes` can be added.
