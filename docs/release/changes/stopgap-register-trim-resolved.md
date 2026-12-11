---
id: stopgap-register-trim-resolved
impact: none
---

Source-only cleanup: the stopgap register drops 172 resolved or dead rows that no game code calls and that sit outside the files another session is rewriting, the markers that named them, and the six family files left empty, and the register check fails on an open row whose file is gone. Nothing in play changes.
