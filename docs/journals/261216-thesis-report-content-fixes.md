# 2026-12-16: thesis report, content fixes

A full content review of the thesis report found 35 problems. All but one optional item (a data diagram for billing) are
now fixed in the Markdown chapters, the figures, the Word file and the PDF. The list of changes is in
`thesis/thesis-review-log-261130.md`, round 33.

## What was wrong

- **Numbers were quoted at the wrong reference point.** The production latency of 2.1 s and 2.8 s came from server logs
  of one run. The client-side measurement of 2026-12-01, counted from the end of speech, is 2.9–3.0 s (p50) and
  4.9–5.8 s (p95).
- **A model comparison was read as a system result.** The 22.3% WER compares recognizers on four short recordings. The
  system's own level is about 6% on six conversations.
- **One improvement was credited to one cause.** The drop from 23.7% to 1.3% is 14.5 points from adding a stronger model
  and 7.9 points from giving it context. It reaches the text line only; the voice still reads the draft.
- **Diagrams had drifted from the code**, for example the order of language identification and recognition.

## How the Word file was rebuilt

The original build needs Word on Windows. The `.docx` was patched instead: each Markdown block was matched to its
paragraph or table, and only changed blocks were rewritten. Page numbers in the contents lists were then read back from
the rendered PDF. The first render had 98 pages against the team's limit of 95, so wording was cut until it fitted.

## Open

- Open the file in Microsoft Word, update the contents lists and export the PDF again. Word may break pages differently
  from LibreOffice, and several chapters end close to a page boundary.
- The team has to read the 15 newly cited sources before the defence.
