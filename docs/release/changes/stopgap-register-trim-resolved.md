---
id: stopgap-register-trim-resolved
impact: none
---

Source-only cleanup: the stopgap register drops 208 resolved or dead rows outside the files another session is rewriting, the markers that named them, and the eight family files left empty, and the register check fails on an open row whose file is gone. Nothing in play changes.
