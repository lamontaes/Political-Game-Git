---
id: opening-story-reads-after-the-day-closes
impact: none
section: Fixed
title: The opening-address test reads the day's scenes after the director's board picks them
---

The director's board picks each day's scenes when the day closes. The opening-address test read the opening day's scenes before that, so it found the address still waiting on the board. It now plays the opening day to its close first.
