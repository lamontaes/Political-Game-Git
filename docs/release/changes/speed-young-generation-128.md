---
id: speed-young-generation-128
impact: patch
section: Improved
title: An election year runs a few seconds faster.
---

The game's server collects its short-lived records in a bigger young-generation area, 128 MiB instead of 64, so it stops to clean up less often. Nothing the game computes changes.
