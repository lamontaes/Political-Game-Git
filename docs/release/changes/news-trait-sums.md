---
id: news-trait-sums
impact: patch
section: Improved
title: Days with a lot of births, deaths and moves pass about 6% faster in a big town.
---

The news desk's groups of townspeople are read again whenever someone in the group is born, dies or moves. Adding up each person's traits for the group was the slowest part of that read. It now adds them straight from the stored columns, in the same order, so every group's totals are exactly what they were.
