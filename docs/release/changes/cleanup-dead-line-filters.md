---
id: cleanup-dead-line-filters
impact: patch
section: Changed
title: Nineteen lines that failed a grade or an enforced rule are deleted from the banks instead of hidden in play.
---

The lines were still in their banks and filtered out at play time. They are deleted now, along with the filters that hid them, and a line that breaks an enforced rule fails the build instead of being filtered. Nothing new shows on screen.
