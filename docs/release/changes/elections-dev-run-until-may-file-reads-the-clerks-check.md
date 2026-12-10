---
id: elections-dev-run-until-may-file-reads-the-clerks-check
impact: patch
section: Fixed
title: Dev mode's run-until "may file" stops on a seat the player may file for, not one they are too young for.
---

Running the world until a seat opens used to stop at the first filing window of any office, including seats an 18-year-old cannot hold, such as governor or state senate, months before their own council race opened. It now reads the clerk's own check, so the run stops only on a seat the player's character may file for.
