# call-budget harness

What a turn costs in paid model calls, read off the API log.

Measurement-only, **not** part of the pnpm/turbo workspace and never imported by
the app — same convention as `benchmarks/error-analysis` and
`benchmarks/live-translate`.

## What it reads

Every paid model request the translation host makes writes one line
(`apps/api/src/libs/ai-provider-registry/llm-call-log.ts`):

```
llm kind=translate purpose=speculation host=commandcode model=deepseek/deepseek-v4-flash-fast ms=1878 ok=1 in=412 out=31 cached=384 h=a1b2c3d4
```

- `kind`: `translate`, `polish`, `respell`, `fusion`, `homophones` or `digest`.
- `purpose`: the lane of a translation (`live`, `speculation`, `final`, `retry`, `block`, `chat`); `-` for other kinds.
- `in`, `out`, `cached`: token counts from the response's `usage`, or `-` when the host did not report them. Streamed translations only carry them on hosts configured with `reportStreamUsage`.
- `h`: the first 8 hex chars of a hash of the model and the messages, so identical prompts can be counted. No text is ever logged.

`analyze.mjs` also reads the `TurnMetricsRecorder` turn lines (`translated=`, `speculation=hit|miss/K`), the `session.start` lines, the `homophones(…) accepted=N` lines and `correction late, dropped`.

## Running it

Always bound the window. The calls are logged by three services:
`realtime-translate` (translation, polish, homophones), `workspace` and
`conference` (minutes). Merge their logs, sort by timestamp, and cut at the
window's end, because `kubectl logs` has `--since-time` but no `--until`:

```bash
export KUBECONFIG=~/.kube/chatofy-k3s.yaml
start=2026-11-02T03:00:00Z end=2026-11-02T03:20:00Z
for svc in realtime-translate workspace conference; do
  kubectl -n chatofy logs deploy/$svc --since-time=$start --timestamps
done | node benchmarks/utc-log-timestamps.mjs | sort -s -k1,1 | awk -v end=$end '$1 < end' \
  | node benchmarks/call-budget/analyze.mjs > benchmarks/call-budget/results/<tag>/summary.md

node --test benchmarks/call-budget/analyze.test.mjs
```

The summary prints `turns=`, `starts=`, `calls/turn=`, billed tokens per turn,
p50/p95 `translated=`, a table by `kind/purpose`, duplicate prompts, wasted
speculation, accepted homophone corrections and late corrections.

`starts=` counts distinct `session.start` ids. One is logged per turn, so in a
replay window it must match the number of turns the replay sent; more means
someone else used prod during the window.

Nothing under `results/` is committed.

## Replaying recordings

`replay-recordings.mts` plays the owner's recordings in
`benchmarks/speaker-id/rulers/conversations/` through the API as the web client
would. It uses the shipped `CapturePump`, `TurnPipeline` and `TranslateSocket`
with `CASCADE_RUNTIME_OPTIONS`, a vi↔en two-way session, and voice off.

```bash
cd apps/api && npx tsx ../../benchmarks/call-budget/replay-recordings.mts \
  --api http://127.0.0.1:4000 --token-file "$SCRATCHPAD/owner-token" --run-tag baseline-1
```

It prints `window-start=` and `window-end=` (UTC) for the analysis, and writes
`results/<run-tag>/rows.jsonl` with one row per turn whose start it sent. Rows
carry ids, timings and outcomes, never text. The token comes from a 0600 file.

The five recordings come to 530 s of audio. The client cuts them into 81 turns,
51 of them at the 8 s ceiling, and raises 188 "probably over" signals. This was
counted offline through the same pump, at no cost. One run takes about 9 minutes,
and every call it makes goes to the prod translation host.
