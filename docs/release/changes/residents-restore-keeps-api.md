---
id: residents-restore-keeps-api
impact: patch
section: Fixed
title: A loaded game no longer stops on the first day of a new month
---

A game loaded from a save made on the last day of a month now runs on into the new month. Before, the households the town counts rather than names lost their link to the world when the save was loaded, and their monthly step stopped the game on the first of the month. A loaded game now runs those days exactly as the same game would have run without being saved and loaded.
