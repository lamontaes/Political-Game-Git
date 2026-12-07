---
name: estimate-not-unknown
description: >
  Use whenever a value a player could see is blank or not yet made by the
  world. The world makes it at game start; it is never UNKNOWN, never a
  placeholder a player can tell is fake, and never a real figure copied in.
---

# Made by the world, never UNKNOWN

No value a player can see is ever UNKNOWN. The world makes it when the game
starts (owner, Dec 6: "It needs to come from the game. It needs to be
generated, set, simulated, whatever the hell, when you start the game."): its
generation, the history from 1925 and the engine that owns it. It is never a
real average, a real rate or a real formula copied in (owner, Dec 6: "I want
any rates or anything to come from the game world. The only thing real world
stuff is used for is calibration."; Nov 16: "Everything comes from the
simulation. Stop pegging things to real numbers."). Real data sets only how
strongly the engines move the value, and the band a run is checked against
(`researcher`). Worlds may diverge completely. Player screens never show
sources.

When no engine makes the value yet, make it at game start from the causes the
world already holds, register a stopgap naming the engine that should make
it, and never fill it with a real figure.

## Check your own work

Grep the diff for `null`, `undefined`, `"UNKNOWN"`, `TODO`, or a hardcoded zero
standing in for a value the player screen renders. Each one needs a value the
world makes, with a registered stopgap if its engine is not built yet. Then
ask of every number you added: would the world's value change if the
published figure changed? If so it is a pin; turn it into a strength or a
check.
