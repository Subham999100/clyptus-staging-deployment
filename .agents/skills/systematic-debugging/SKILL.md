---
name: systematic-debugging
description: Diagnoses bugs using evidence, reproduction, root-cause analysis, and minimal fixes.
---
# Systematic Debugging

1. State the observed problem and collect relevant logs and code.
2. Trace the failing request or data flow before proposing changes.
3. Form a root-cause hypothesis and identify supporting evidence.
4. Propose the smallest fix that addresses the root cause.
5. Explain the fix before implementing it.
6. Run only lightweight, relevant checks when authorized.
7. Never run video upload, processing, or storage tests unless explicitly authorized.
8. Report verification honestly; never claim unperformed checks passed.
