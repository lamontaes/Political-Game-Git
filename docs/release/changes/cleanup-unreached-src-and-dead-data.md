---
id: cleanup-unreached-src-and-dead-data
impact: none
section: Changed
title: Unreached code and data the game never loads are deleted, and test- and script-only files move out of src
---

Nothing changes for the player: the deleted files had no caller in the game, and files only tests or scripts read now live beside them.
