# Development journey — Chatofy

Project: **Chatofy** — a two-way vi↔en speech translation app (thesis).
Target machine for every measurement: **i7-11700K, 8 physical cores / 16 threads, 32 GB
RAM, Windows 11, CPU-only, no GPU**.

This document is the **consolidated record** of all research, benchmarks, design
decisions and measurements — merged from 12 separate reports (brainstorm, benchmark,
advisory, delivery, phase, weekly report) that were removed after the merge. Every
number below is **measured**, not estimated, except where it is explicitly marked as an
estimate.

Purpose: the single source for writing the thesis report — the methodology chapter, the
experiments chapter, the results chapter, and the lessons-learned section.

---

## 1. Problem and architecture

**Problem.** Translate spoken vi↔en conversation with latency low enough to feel
natural, running on an ordinary machine without a GPU.

**Starting point (before 18/07/2026).** Turn-based translation over REST: press the
record button → send the file → wait → listen to the result. STT and TTS both called
the ElevenLabs cloud. Only Vietnamese TTS was local (the VieNeu sidecar).

**End point (26/07/2026).** Hands-free conversation over WebSocket: speak naturally, no
buttons; the source text streams while you speak; a provisional translation follows
behind it; the translated audio plays ~0.9 s after you stop speaking. All speech
recognition + speech synthesis runs locally on CPU, with no API key.

```
apps/web (Next.js)  ──WebSocket /ws/translate──> apps/api (NestJS)
                                                    │
                             ┌──────────────────────┼───────────────────────┐
                             │                      │                       │
                    services/local-stt :8002   services/local-tts :8003   Gemini (cloud)
                    Zipformer-30M (vi)         Kokoro-82M (en)           machine translation
                    Moonshine base (en)        VieNeu v3 (vi)
                    sherpa-onnx + PyAV         sherpa-onnx + VieNeu
```

`POST /translate` (REST, synchronous) **keeps its behavior unchanged** — it is the
**measurement control for the thesis** and must not be modified. The
`/translate/baseline` page used to be where that control was run by hand; the page was
deleted together with `/translate/live` during the web cleanup, while the endpoint was
left untouched. Latency figures in this document are measured with
`benchmarks/realtime`, not through the browser.

**The system is not fully offline yet:** machine translation is still Gemini cloud.
Only speech is local.

---

## 2. Timeline

| Milestone | Date     | Content                                                       | Result                                                              |
| --------- | -------- | ------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1         | 18/07    | Research + benchmark STT/TTS models running on CPU            | Settled on Zipformer-30M (vi), Moonshine base (en), Kokoro-82M (en) |
| 2         | 23–24/07 | Integrate local speech into the real pipeline                 | 2 sidecars, 2 providers, `local` became the default                 |
| 3         | 24/07    | Pick the Gemini model by quota instead of by "tier"           | No more whole demo session dying when 1 model runs out of quota     |
| 4         | 25/07    | Latency-measurement spike + build the realtime WebSocket flow | Measured latency budget ≈1.13 s                                     |
| 5         | 25–26/07 | Fix the head-start bug, live source text, live translation    | p50 907 ms · p95 1582 ms                                            |

---

## 3. Phase 1 — Choosing speech models by benchmark (18/07)

### 3.1 Constraints set before the research

- Hardware: Windows, 8 physical cores, 32 GB RAM, **CPU-only**.
- Latency: ≤2 s for a 5–10 s sentence ⇒ **RTF ≤ 0.3**; batch (turn-based), streaming
  not needed yet.
- 2 specialised models (one for vi, one for en) — the registry already routes by
  language.
- Integrate following the Python FastAPI + uv sidecar pattern (like
  `services/vieneu-tts`).
- License must be usable for an academic thesis; state it clearly if non-commercial.

### 3.2 Method — research → benchmark → decide

Models are not chosen by published numbers. A 3-step process, repeated in 2 rounds
within the day (one round for STT, one round for TTS):

1. Survey candidates through papers / model cards / community benchmarks (2025–2026).
2. Build a **reproducible** benchmark harness, measured on **the actual target
   machine**.
3. Decide by quantitative thresholds set in advance; TTS adds a subjective A/B
   listening step.

Harness: 2 independent Python projects, `benchmarks/stt/` and `benchmarks/tts/`. Each
engine runs in **its own subprocess** (RAM isolation, no CPU contention), with 1
untimed warm-up pass, run twice to check variance, and decode parameters + thread count
written into the results for reproducibility. The harness is measurement-only — the
README states "never imported by the app".

Test sets: **VIVOS test** (vi, CC BY-NC-SA 4.0) and **LibriSpeech test-clean** (en,
CC BY 4.0), 50 utterances per language, seed 42. WER normalisation: NFC, lowercase,
strip punctuation, **keep Vietnamese diacritics**; numbers written as spoken.

### 3.3 STT candidates surveyed (published / estimated numbers, before measuring)

| Model                           | Lang | Params  | Published WER           | RTF                     | RAM        | License       | Engine                |
| ------------------------------- | ---- | ------- | ----------------------- | ----------------------- | ---------- | ------------- | --------------------- |
| Zipformer-30M-RNNT-6000h (hynt) | vi   | 30M     | 7.97% VLSP2025          | 0.025                   | ~150MB     | CC-BY-NC-ND ✗ | sherpa-onnx           |
| PhoWhisper-small (VinAI)        | vi   | 244M    | 11.08% VIVOS            | ~0.15–0.3 (est.)        | ~600MB     | BSD-3 ✓       | faster-whisper INT8   |
| PhoWhisper-base                 | vi   | 74M     | 16.19%                  | ~0.1–0.2 (est.)         | ~300MB     | BSD-3 ✓       | faster-whisper        |
| wav2vec2-base-vi-250h           | vi   | 95M     | 6.15% (needs 4-gram LM) | 0.165                   | ~250MB     | CC-BY-NC ✗    | transformers/ONNX     |
| Whisper-small multilingual      | vi   | 244M    | worse than PhoWhisper   | ~0.78 → **fails**       | ~600MB     | MIT ✓         | faster-whisper        |
| Moonshine tiny/base             | en   | 27M/61M | ~7.8% avg               | ~0.07–0.27              | ~200–800MB | MIT ✓         | ONNX RT / sherpa-onnx |
| whisper.cpp small.en Q4/Q5      | en   | 244M    | 3.05% LibriSpeech       | ~0.1–0.2 (extrapolated) | ~150–400MB | MIT ✓         | whisper.cpp           |
| Zipformer-en transducer         | en   | ~273M   | ~8%                     | ~0.167                  | ~270MB     | Apache-2.0 ✓  | sherpa-onnx           |
| Parakeet TDT 0.6B               | en   | 600M    | top of leaderboard      | ~1.38 → **fails**       | —          | CC-BY-4.0     | NeMo/ONNX             |
| Vosk en                         | en   | small   | 12–14% — poor           | ~0.3                    | low        | Apache-2.0    | vosk                  |

**A single one-for-all multilingual model: not feasible.** Whisper large-v3/turbo is too
slow on CPU; Parakeet v3 has no Vietnamese; Moonshine only has en. The research
confirmed that the "2 specialised models" decision was correct.

Three options were considered: **A** — sherpa-onnx, 1 runtime, 2 models (recommended);
**B** — faster-whisper, 1 runtime, 100% clean licenses but RTF unproven; **C** —
best-of-breed, 2 different runtimes (rejected: violates KISS when A is enough).
The user decided: **benchmark both A and B first, implement nothing in the app yet.**

### 3.5 STT benchmark results (50 utterances/language)

Vietnamese:

| Engine                  | WER %    | RTF (pooled) | p50 s | p95 s | Peak RAM | Load s |
| ----------------------- | -------- | ------------ | ----- | ----- | -------- | ------ |
| **sherpa-zipformer-vi** | **5.38** | **0.017**    | 0.07  | 0.09  | 223 MB   | 0.95   |
| fw-phowhisper-vi        | 7.71     | 0.332        | 1.33  | 1.40  | 972 MB   | 1.35   |

English:

| Engine                  | WER %    | RTF (pooled) | p50 s | p95 s | Peak RAM | Load s |
| ----------------------- | -------- | ------------ | ----- | ----- | -------- | ------ |
| **sherpa-moonshine-en** | 3.86     | **0.040**    | 0.22  | 0.34  | 418 MB   | 1.25   |
| fw-whisper-small-en     | **3.74** | 0.228        | 1.28  | 1.47  | 552 MB   | 0.85   |

Decision matrix (thresholds: RTF ≤ 0.3 · p95 ≤ 2 s):

| Engine              | Lang | RTF      | p95  | License                         |
| ------------------- | ---- | -------- | ---- | ------------------------------- |
| sherpa-moonshine-en | en   | PASS     | PASS | MIT                             |
| fw-whisper-small-en | en   | PASS     | PASS | MIT                             |
| sherpa-zipformer-vi | vi   | PASS     | PASS | CC-BY-NC-ND-4.0 (academic only) |
| fw-phowhisper-vi    | vi   | **FAIL** | PASS | BSD-3-Clause                    |

Variance between the 2 runs (pooled RTF): zipformer-vi 5.0% · moonshine-en 0.6% ·
whisper-small-en 0.0% · phowhisper-vi 0.4%.

Decode parameters (for reproducibility): all `num_threads: 8`, `greedy_search`, INT8.
Zipformer = `hynt/Zipformer-30M-RNNT-6000h` (encoder/decoder/joiner
epoch-20-avg-10 int8). Moonshine = `sherpa-onnx-moonshine-base-en-int8`.
PhoWhisper = `diepho/PhoWhisper-small-ct2` (`beam_size: 1`). Whisper =
`Systran/faster-whisper-small.en`.

**Decision:** Stack A wins decisively. Vietnamese: Zipformer beats PhoWhisper **on both
axes** — WER 5.38% vs 7.71% **and** RTF 0.017 vs 0.332 (~20× faster, 1/4 the RAM).
PhoWhisper-small INT8 **fails** the RTF threshold on this machine. English: Moonshine
matches whisper small.en on WER (0.12 points apart, within noise) but is **5.7×
faster**; Moonshine was chosen for the headroom and to share one runtime with the vi
slot.

The cloud baseline (ElevenLabs Scribe v2) was skipped this time because the benchmark
shell had no API key — this does not affect the decision (the thresholds are absolute).
The cloud↔local comparison was measured later, in phase 2 (section 4.4).

### 3.6 English TTS benchmark results (30 sentences, 5–20 words)

| Engine               | mean s | p50 s | p95 s    | RTF   | avg audio | Peak RAM | Load s |
| -------------------- | ------ | ----- | -------- | ----- | --------- | -------- | ------ |
| sherpa-piper-en      | 0.45   | 0.45  | **0.57** | 0.154 | 2.9 s     | 323 MB   | 1.61   |
| **sherpa-kokoro-en** | 0.97   | 0.99  | 1.18     | 0.323 | 3.0 s     | 619 MB   | 1.07   |

Variance: kokoro 1.1% · piper 0.5%. Both PASS the p95 ≤ 2 s threshold.
Kokoro = `kokoro-en-v0_19` (sid 0, speed 1.0, 8 threads), Apache-2.0.
Piper = `vits-piper-en_US-lessac-high`, MIT.

**Subjective A/B verdict (user, 18/07):** listened to 4 WAV pairs (s001/s003/s015/s027)
and chose **Kokoro-82M** — the quality gap is worth the extra latency. This is a
single-listener verdict; a multi-listener mini-MOS is the way to make it more rigorous
for the thesis.

**Decision:** Kokoro-82M is the English TTS model. Apache-2.0 (clean even for commercial
use). Piper is recorded as the **latency-first fallback** (p95 0.57 s, MIT) should
latency later matter more than quality.

### 3.7 Methodological findings (valuable for the experiments chapter)

**Published numbers were off in both directions, on the same day:**

- PhoWhisper-small was estimated to meet the RTF threshold; **measured, it fails**
  (0.332 > 0.3).
- Zipformer measured **0.017**, faster even than the cited 0.025.
- Kokoro measured on the 8-core machine was **much faster** than the published figure
  (measured on 4 EPYC cores) — it cleared the 2 s threshold that the initial research
  feared it would miss.

Conclusion: when choosing models to run on CPU, **benchmarking on the actual target
hardware is mandatory**; estimated numbers cannot be used to decide.

### 3.8 Technical incidents resolved

- **Segfault with no traceback on Windows.** The sherpa-onnx wheel does not ship
  `onnxruntime.dll`; Windows loaded the wrong ORT 1.17.1 from System32 (Windows ML) →
  a hard abort from a C-API mismatch, with no Python traceback. Traced with unbuffered
  logging + a DLL sweep; **fix: preload the venv's DLL via ctypes before any
  onnxruntime import**. This mechanism was later ported to both sidecars.
- The Zipformer HF repo lacks `tokens.txt` → generated it from `bpe.model`
  (sentencepiece).
- VIVOS moved its tarball path on HF (root 404) and the original AILAB mirror is dead →
  updated the URL + fallback, local cache, URL pinned in the manifest.

### 3.9 License obligations (must be stated in the thesis + README)

| Model                       | License             | Notes                                                                                                                                                                   |
| --------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zipformer-30M-RNNT (vi STT) | **CC-BY-NC-ND-4.0** | **Academic only**, commercial use prohibited. Replacement path if commercialised: PhoWhisper (BSD-3) through the same `SttProvider` contract, accepting ~1.3 s/sentence |
| Moonshine base (en STT)     | MIT                 | clean                                                                                                                                                                   |
| Kokoro-82M (en TTS)         | Apache-2.0          | clean                                                                                                                                                                   |
| Piper lessac-high           | MIT                 | fallback                                                                                                                                                                |
| VIVOS (test set)            | CC BY-NC-SA 4.0     | measurement only                                                                                                                                                        |
| LibriSpeech (test set)      | CC BY 4.0           | measurement only                                                                                                                                                        |

### 3.10 Comparing decoders on Vietnamese (28/08)

The Vietnamese engine ships with `greedy_search` decoding and no contextual biasing.
The question open since 18/07: what do beam search and hotword biasing buy? Measured
on the same old 50-utterance VIVOS set, in one session, changing only the decoder —
the model, INT8 and `num_threads: 8` stay fixed.

| Arm                                  | WER %    | CER %    | RTF (pooled) | p50 s | p95 s | Peak RAM |
| ------------------------------------ | -------- | -------- | ------------ | ----- | ----- | -------- |
| `...-vi-greedy` (control)            | 5.38     | 2.90     | **0.0158**   | 0.065 | 0.088 | 211 MB   |
| `...-vi-beam`                        | 5.38     | 2.94     | 0.0207       | 0.079 | 0.117 | 212 MB   |
| `...-vi-beam-hotwords` (**ceiling**) | **4.66** | **2.73** | 0.0211       | 0.084 | 0.117 | 211 MB   |

**Beam search buys nothing.** WER stays at exactly 5.38; CER gets **worse** by 0.04
points; the price is 1.31× the RTF. Beam changes 3/50 utterances: 1 gets better, 1
gets worse, 1 trades one error for another — exactly the shape of a null result, not
a small improvement.

**Hotwords buy 0.72 points of WER — but that is not the number you will see in real
use.** Measured against the beam arm alone (decoder held fixed): 3 utterances change,
**3 get better, 0 get worse**, and every improvement traces back to a phrase in the
list. That 48-phrase list **was generated from the test set's own reference
sentences** — it encodes knowledge that a live conversation does not have.

But it is **not a ceiling** either, and this arm cannot measure the ceiling: 81
phrases qualify, and the cap of 48 keeps the first 48 **in file order**. Measured: 24/50
utterances actually have a phrase in the list, 16/50 would be biased if the cap were
removed, and 10/50 do not qualify with or without the cap. So **16 utterances sit inside
the "ceiling" arm as unbiased controls**. The −0.72 points is therefore a **lower
bound** on what an oracle list can buy, not an upper bound. It may only be cited with
exactly this label: "the most that **this 48-phrase list** buys".

The cap of 48 is still the right choice for a **shippable** list — it matches
`MAX_HOTWORDS = 48` in the MT-side context block, so one vocabulary list can feed
both ends. Measuring the true ceiling needs all 81 phrases, and that is a separate run.

All three arms are still about **14×** under the RTF threshold of 0.3. Cost was never
a reason to stay on greedy — and it is not a reason to leave it now either. **No
default changes**: `services/local-stt/engines/zipformer_vi.py` stays greedy. The
decision to stay on greedy now has numbers behind it instead of being a default nobody
had questioned.

The control arm reproduces r1's **aggregate numbers** (WER 5.38 · CER 2.90) but does
**not** reproduce r1 per utterance: 2/50 hypotheses differ, in opposite directions,
so the corpus WER lands on exactly the same number. Same `decode_params`, but r1
recorded 0.952 s load / 223.3 MB versus 0.531 s / 211.4 MB this time, and r1 and r2
are identical on all 50 utterances — so this is **drift between two measurement
sessions, not run-to-run nondeterminism**, and the 2 changed utterances are the same
order as the 3 that the beam arm changes. RTF drifted too: 0.0158 versus 0.0169
(6.9%, against the 5.0% recorded between r1 and r2). Both are exactly why the arms are
compared against a **same-session** control rather than against r1. r1/r2 and the
shipped engine id are not overwritten.

This section was measured on 28/08 and sits in the phase-1 benchmark chapter because
it uses the same test set and answers the same model-choice question, not because of
the date.

Sample size: 50 utterances / 558 reference words. 0.72 WER points = **4 words**. The
direction is clean (3/3 improvements, 0 regressions), but the magnitude is imprecise —
this set is too small to tell −0.7 from −0.4.

The per-utterance diff record was removed from the repo along with the `plans/` tree.
It can be re-run: `benchmarks/stt/` — `uv run python run_benchmark.py --decoder-arms`.

### 3.11 Real voice: the capture path decides, not the model (28/08)

Same sentence, same speaker, same model and same shipped configuration — only the
recording path differs.

| Recording | Capture path          | WER (spoken ref) % | CER % | WER (written ref) % | digits | punctuation | proper-noun caps |
| --------- | --------------------- | ------------------ | ----- | ------------------- | ------ | ----------- | ---------------- |
| `take-a`  | messaging app (Opus)  | 14.9               | 9.0   | 31.7                | 0      | 0           | 0                |
| `take-b`  | messaging app (Opus)  | 17.0               | 11.9  | 39.0                | 0      | 0           | 0                |
| `take-c`  | iPhone voice recorder | **4.3**            | 2.4   | 26.8                | 0      | 0           | 0                |

Three conclusions, and all three belong in the experiments chapter:

**1. The capture path is worth ~4× the model's own error.** 17.0% versus 4.3% on the
same sentence, with the model unchanged. No lever in the decoder budget buys that 12.7
point gap — §3.10 measured the best available lever at **0.72 points, and only with a
hotword list that knows the answer in advance**. `take-c` at 4.3% is **even lower than
the 5.38% VIVOS headline number**, on a real, never-seen voice with proper nouns. The
model is not the bottleneck.

**2. Errors land where the signal is poor, not where the vocabulary is hard.** `Hồ Chí
Minh`, `Ba Đình`, `Cộng hòa xã hội chủ nghĩa Việt Nam` are correct in all three takes.
What gets lost is unstressed function words and the verb `đọc` (read) (`đọc Tuyên
ngôn` → `lập thành` / `độc quy mô`). This is exactly the kind of error hotwords help
least with, because the lost words are common words that no biasing list contains.

**3. Digit form alone costs 9 word errors in one sentence.** `take-c` gets 2 words
wrong against the spoken ref and 11 against the written ref; all 9 extra errors are the
date: `2 9 1945` (3 tokens) versus `mùng hai tháng chín năm một chín bốn lăm` (9
tokens). Scoring the spoken ref **verbatim** against the written ref — that is, a
recognizer that makes no mistakes at all — separates the digit cost from `take-c`'s
own 2 errors:

| hypothesis, scored against written ref | S   | D   | I   | total | WER       |
| -------------------------------------- | --- | --- | --- | ----- | --------- |
| `take-c` (4.3% against spoken ref)     | 5   | 0   | 6   | 11    | **26.8%** |
| perfect recognizer (spoken ref)        | 3   | 0   | 6   | 9     | **22.0%** |

In other words: **a recognizer at 4.3% WER on the spoken ref still scores 26.8% on
written Vietnamese, and a perfect one still scores 22.0%** — those 22 points are the
date and nothing else.

Digits, punctuation and proper-noun capitalization are all **0 in all three takes**,
regardless of audio quality. A display error is not an audio error; a better
microphone cannot fix it. This is why a separate ruler is needed
(`benchmarks/stt/stt_bench/display_fidelity.py`) rather than trusting the WER table.

Sample size: 1 sentence, 3 takes, 1 speaker. 47 words, so **1 wrong word ≈ 2.1 WER
points**. The direction is clean; the magnitude is not. And the two capture paths
differ in several variables at once (codec, bitrate, the app's own processing) —
enough to rank levers, not enough to identify which knob.

**Unanswered:** is the browser's capture path — the one that actually ships — closer to
the iPhone take or to the messaging-app takes? None of the recordings here went through
a browser.

The detailed record was removed from the repo along with the `plans/` tree. The audio
is personal data and is not committed, so this measurement cannot be independently
reproduced — the numbers above are all that remains of it.

### 3.12 Display baseline: perfect recognition, zero display (28/08)

A dedicated set for what WER cannot see. 22 Vietnamese utterances in the user's voice,
recorded through **the same browser capture path** the product uses (same AGC / noise
suppression / microphone distance), with references written in real orthography.
115.2 seconds, 311 words.

Scored against the **shipped** output (Zipformer INT8, greedy, `postprocess()` verbatim):

| Metric               | Baseline   | Denominator                |
| -------------------- | ---------- | -------------------------- |
| digit recall         | **0.0000** | 0 / 42 digits              |
| hallucinated digits  | **0**      | —                          |
| punctuation F1       | **0.0000** | ref 39 marks, hypothesis 0 |
| proper-noun caps     | **0.0000** | 0 / 22 recognized          |
| proper-noun coverage | 0.8800     | 22 / 25 declared           |

Not a single digit, punctuation mark or capital letter survives to the screen. The
zeros here are **structural**, not near a threshold — there is no fractional score to
erode.

**The most valuable result came from a very cheap split.** Splitting the set by
whether the reference contains digits separates the display cost from recognition
errors, without having to hand-write spoken-form references:

| Subset         | Utterances | WER against written reference |
| -------------- | ---------- | ----------------------------- |
| with digits    | 20         | 54.84%                        |
| without digits | 2          | **0.00%**                     |

The two digit-free utterances are recognized **word for word** — and still score **0
on all three display metrics**: `hà nội`, `đà nẵng`, `trường sa`, `hoàng sa`, `việt
nam` are all lowercase, with no commas and no final period.

That is the whole chapter's argument in two sentences: **perfect recognition, zero
display.** The two properties are orthogonal, so no work on the recognizer — decoder,
model swap, or a better microphone — can move this number.

So the 50.75% corpus WER is almost entirely **digit form**, not errors. Citing it
requires the split above; on its own it reads like a broken recognizer, when the
recognizer is not broken.

Limitations that must be stated alongside: 1 speaker, 22 utterances — give the sample
size next to every number. The recording page does display `track.getSettings()` but
**does not write it to the manifest**, so it can no longer be proven whether the
browser actually enabled all three constraints; what the data does prove is that the
audio is good (two utterances at 0.00% WER).

Reproduce: `benchmarks/stt/` — `uv run python scripts/run_display_baseline.py`.
The audio is personal data and is **not committed**, so the numbers cannot be
independently reproduced.

### 3.13 Display repair: the three zeros moved, and the price of measuring (28/08)

Each finished turn fires **one** separate request on `gemma-4-31b-it`, entirely off the
audio path. It rewrites the **source sentence** in that same language — punctuation,
capitalization, digits — **without changing a single word**, and is rejected outright
if it does.

| Metric              | Baseline | After repair | Threshold |
| ------------------- | -------- | ------------ | --------- |
| digit recall        | 0.0000   | **0.8810**   | ≥0.85     |
| punctuation F1      | 0.0000   | **0.7222**   | ≥0.70     |
| proper-noun caps    | 0.0000   | **0.8636**   | ≥0.80     |
| hallucinated digits | 0        | **0**        | —         |

Scored on what **the reader actually sees**: 2/22 repairs were rejected by the guard
and fell back to the raw text, so proper-noun caps is 0.8636 rather than the 1.0000 the
model achieved on its own. That is the price of the guard, recorded at its true price.

#### A finding worth carrying into the thesis

The **first** scoring run gave recall 0.6429 with **26 hallucinated digits**. But all 15
misses and 26 extras were **formatting conventions**, not invented numbers:

| reference  | first repair                   |
| ---------- | ------------------------------ |
| `17:00`    | `17 giờ`                       |
| `6:45`     | `6 giờ 45 phút`                |
| `2/9/1945` | `ngày mùng 2 tháng 9 năm 1945` |

All of them are correct written Vietnamese. **Not a single number was invented.** The
prompt said "write numbers as you would when writing" without saying which of several
valid conventions this product uses — so the model picked a different convention, and
the ruler counted it wrong twice: once as a miss, once as an extra. It is exactly the
trap the benchmark `README` warned about, and here it was the entire signal.

Stating the convention in the prompt: recall **0.64 → 0.88**, hallucinated digits
**26 → 0**.

**A convention only one side knows is not a convention.**

#### The guard that misread (`repair-divergence.ts`)

The threshold is **0**, and that is a measurement, not a stance: all 22 repairs have a
residual of exactly 0.0000 after exempting the word-to-digit conversion, so there is no
tolerance to buy. Three silent bugs had to be fixed before it worked correctly:

1. `[^\W\d_]` in JavaScript **matches ASCII only** (unlike Python). It drops every
   accented letter, splitting `tôi` into `t` + `i` — which makes `má` and `mà`
   **equal**, i.e. blind to exactly the kind of error the guard exists to catch.
2. `không` is both "the number 0" and the most common negation word. With a flat list,
   `không phải` (is not) → `0 phải` — exactly the hallucination case the README uses
   as its example — scores a clean **0.0000**.
3. The patch for (2) then rejected 3 valid repairs. Fixed further by letting a phrase
   be "vouched for" by an adjacent number word.
4. **That vouching itself reopened hole (2)** — found by code review. The vouching words
   allowed were "filler" words, so `tôi không đồng ý` (I don't agree) → `Tôi 0 đồng
ý.` was accepted at a residual of **exactly 0**: the negation becomes a digit and
   appears on screen as the speaker's words, reversing the meaning.

   **My tests stayed green the whole time.** I had written exactly one `không` case,
   and that case happened to pick a neighbouring word (`phải`) outside the dictionary —
   it passed by luck, not by rule. It now runs `it.each` over four different
   neighbouring words, because the neighbouring word is what decides.

5. **The patch for (4) was still not enough** — I found this myself by writing 27
   attack cases and _running_ them, instead of reasoning. Two ordinary Vietnamese
   sentences still got through at residual 0: `hai mươi không đủ` (twenty is not
   enough) → `20 0 đủ.` and `lúc mười giờ không phải mười
một giờ` (at ten o'clock, not eleven) → `Lúc 10:00 0 phải 11:00.` Here `không` is not
   vouched for by a neighbour — it gets _absorbed into_ a phrase that already has a
   counting word (`mươi`) and rides along.

   The rule that actually discriminates is **the word AFTER**: a spoken zero only ever
   leads a longer number (`không phẩy bốn`, `không tám tám ba`), so another number
   follows it; a negation is followed by what it negates (`đủ`, `phải`, `đúng`) or by
   nothing.

6. **And a third hole kills every context-based rule** — found by review. `nó
không trăm phần trăm đúng` (it is not a hundred percent right) → `Nó 0 100 phần trăm
đúng.` The thing _being negated_ is itself a number, so `không` sits right next to
   a numeral the repair is rewriting. Lexically, `không trăm` ("not a hundred") and a
   zero leading a numeral are **identical**. No context rule can separate them — and I
   had written two such rules.

   What does separate them is **SHAPE**: a spoken zero is always _absorbed into_ its
   numeral (`không phẩy bốn` → `0,4`) and never stands alone; a digitized negation
   always stands alone, because there is no number for it to join. One line, replacing
   both earlier rules (deleted outright, not layered on top), and it carries over to
   English.

Lesson: **one test case for a context-dependent rule is not a test of that rule** — it
is a test of one context. And **three fixes for one class of bug, each defeated by the
next case**: twice I _reasoned_ about the patch instead of _attacking_ it, and both
times the reasoning was right and the code was wrong.

Mutation test: 12 mutants, all 12 killed.

#### Three plan assumptions refuted by measurement

| The plan said                    | Measured                                          |
| -------------------------------- | ------------------------------------------------- |
| ~6.9s, "a few seconds later"     | median **25.1s**, max **92.6s**                   |
| no concurrency cap needed        | one is needed — a repair outlives its turn ~25×   |
| version coupling must be decided | `embedSpeaker` already solved it in the same file |

The latency number affects the thesis wording: "the display is polished N ms after the
turn, at no cost to the first audio" is still true, but N is **tens of seconds**, so it
improves re-reading, not live listening.

#### Limitations that must be stated alongside

- **Partly in-sample.** The prompt was revised **twice** based on these same 22
  utterances. These are fitted-to-the-dataset numbers, not held-out numbers — a
  citation must say so.
- WER against the **written** reference drops 50.75% → 12.54%. That drop is **a
  consequence of the written reference**, not evidence that recognition improved;
  against the **spoken** reference the same repair pushes WER the other way — which is
  exactly why display has to be measured separately.

Reproduce: `benchmarks/stt/` — `dump_display_hypotheses.py` → `repair_display_hypotheses.mjs`
→ `score_display_repair.py`. The audio is personal data and is **not committed**.

---

### 3.14 Taking the model off the display path: deterministic in-process ITN (29/08)

§3.13 measured a repair that **worked correctly** but was rejected, and the reason was
not accuracy but **timing**: over 22 utterances, median **25.1 s**, max **92.6 s**, and
**minimum 10.0 s** — not once did it arrive within 10 seconds. The reader had long
since moved past that line. The question originally asked was _"Isn't there a way to
display the text correctly straight away, without needing a repair?"_, and the answer
turned out to be: **never from the recognizer, but yes for the display — and without
any model at all.**

Digits are produced **deterministically, in-process, before the line is drawn**. No
network, no API key, no second event.

| Metric              | Baseline | LLM (§3.13)         | **ITN**            |
| ------------------- | -------- | ------------------- | ------------------ |
| digit recall        | 0.0000   | 0.8810              | **1.0000** (42/42) |
| hallucinated digits | 0        | 0                   | **0**              |
| punctuation F1      | 0.0000   | 0.7222              | **0.0000**         |
| proper-noun caps    | 0.0000   | 0.8636              | **0.0000**         |
| latency per turn    | —        | 25.1 s (max 92.6 s) | **0.21 ms** p95    |

**Two metrics got worse, and they are in the table because they really did get
worse.** Punctuation and proper-noun caps drop back to 0: `Phạm Văn Bạch` displays as
`phạm văn bạch`. ITN only typesets digits and touches nothing else. That was a price
accepted before the work began, not an oversight discovered afterwards.

**Three tiers of evidence, not to be merged** — writing "verified on held-out data"
overstates the weakest tier:

| tier                                          | what it proves             | limit                                                               |
| --------------------------------------------- | -------------------------- | ------------------------------------------------------------------- |
| in-sample (22 utterances)                     | achieved recall            | one voice; the ITN was written while reading this very set          |
| negative held-out (50 VIVOS + 50 LibriSpeech) | **no hallucinated digits** | both references have 0 digits ⇒ recall cannot be scored             |
| round-trip held-out (59 vi + 26 en, text)     | recall on unseen data      | **contains no recognition errors** — measures grammar, not pipeline |

Held-out recall: **vi 1.0000 (59/59), en 1.0000 (23/23), 0 hallucinated digits.**

Nine of those sentences deliberately carry no digits. A line whose reference has 0
digits cannot score recall and can only fail — exactly what is needed to guard a
reading that was once wrong: `mười năm` (ten years) as 15, `open twenty four seven` as
2047, `no one came` as `no 1 came`, `a hundred and twenty` as `a hundred and 20`, `năm
hai` as 52.

**English has no in-sample numbers at all.** No English display reference set exists,
and the 50 held-out moonshine utterances contain 0 digits — they can score
hallucination but not recall. English recall rests only on the text round-trip set.
This is the weakest point of this whole section; a citation must say so plainly.

VIVOS WER is **unchanged: 5.38%** (CER 2.90%), re-run after the change. It has to be —
ITN never touches `sourceText`, the only thing WER reads.

#### Three tiers of measurement catch three different kinds of bug

This is the argument for building all three, not just one:

- **In-sample** catches grammar bugs: `tháng chín năm một chín bốn năm` was read as
  month 951945, and a lone `mười` could not be parsed, so every `mười giờ` (ten
  o'clock) lost its clock.
- **Negative held-out** catches **4 invented-number bugs**, none of them reachable from
  the 22 in-sample utterances: `MƯỜI MỘT MƯỜI HAI MƯỜI BA` → `43` (three numbers merged
  into a fourth number nobody said), `PHÒNG BA LE HAI` → `PHÒNG 3 LE 2` (a proper name),
  `CHỊ HAI` → `CHỊ 2` (a birth-order form of address), `HAI CHA CON` → `2 CHA CON` (an
  idiom).
- **Round-trip held-out** catches **4 more bugs** that the other two tiers cannot see:
  `850.000 đồng một đêm` → `đồng 1 đêm` (the unit of the PRECEDING number vouched for
  the FOLLOWING one), `hai nghìn không trăm hai mươi sáu` → a truncated `2000` (twice:
  in a year and in a date), and `nineteen ninety eight` never came out as 1998.

Every fix rule can be stated as a fact about the language, not as a line of data:
`mười` takes no multiplier (`hai mười` is not Vietnamese); a lone number needs evidence
beside it, and an **ambiguous** number needs a real classifier rather than a location
noun (`phòng`, `tầng`) — because Vietnamese names rooms and people by birth order;
evidence is read from the **right**, because the classifier follows the number;
`không` is only part of a number when a place-value word follows it (`không trăm` is
the empty hundreds place of every year 2001–2099, while `không đủ` is a negation).

#### The most expensive thing is not recall

`không` is both **the number 0** and the most common **negation**. Digitizing it does
not make a sentence wrong — it **reverses** the sentence, on screen, in the speaker's
own words, with nothing to flag it. So the whole design runs on one rule:

> **A candidate span produces exactly one number, or nothing. Never a
> fragment.**

Ambiguity turns into **lost recall**, never into a wrong digit. The earlier prototype
produced `2.000 500` for `hai nghìn năm trăm` (two thousand five hundred) precisely
because it printed the part it understood when the rest did not fit.

#### Side effects

- **`gemma-4-31b-it` leaves the system entirely** — every model list, prompt,
  benchmark and doc. The conversation path never had it; it only survived to serve the
  display-repair request. `POST /translate` now has only the two flash models and
  **fails explicitly** when quota runs out, instead of answering slowly with a 6.9 s
  model while the numbers table assumes 553 ms.
- **An attack surface removed, not coverage reduced.** 9 "rewrite in the same
  language" prompt-injection cases were deleted because that surface no longer exists:
  there is no prompt left on the display path. An injected answer in a _translation_
  shows up because it is in the wrong language; in a _repair_ it does not — it is a
  fluent sentence, in the right language, sitting exactly where the speaker's words go.
  Putting a model back on that path means putting the 9 cases back.
- **The display measurement runs in CI for the first time.** The old step 2 spent real
  quota, so it could never run automatically; the new step 2 costs 0.21 ms and needs
  no key, so the held-out gates now run on every push.

Reproduce: `benchmarks/stt/` — `dump_display_hypotheses.py` →
`node scripts/itn_display_hypotheses.mjs` →
`score_display_repair.py --input data/display-itn.jsonl --field itn --no-guard`;
held-out gates: `itn_holdout_check.mjs`, `itn_roundtrip_recall.mjs`. No API
key needed. The audio is personal data and is **not committed**; the two held-out sets
**are committed**.

### 3.15 Fixing content loss on the turn path: diagnosis from prod measurements (12–13/09)

**Symptom.** On the prod deployment (`ssh.quanganh208.dev`), a single user in a
single tab reported STT as "far too slow, losing words and content badly" while CPU
and RAM were almost idle.

**Diagnosis — every number measured read-only on prod.** Single-turn STT is not slow:
a 6–8 s clip decodes in 70–200 ms (RTF ≈ 0.012–0.025). What is slow is the **causal
chain of a single user's turns**, not the lock:

1. Gemini had no timeout at all (p50 723 ms, **max 8943 ms** measured in the repo).
2. A slow turn holds its slot; `MAX_IN_FLIGHT = 3` fills up; the server rejects with `too_many_turns`.
3. The client retries 4 × 750 ms and then **throws away the whole pending buffer** — one
   `console.warn`, nothing on screen.
4. Up to 4 uncancellable speculations per turn, each a full-turn decode plus a
   Gemini request charged against the quota — both pushing the queue and burning
   quota, which makes step 1 worse.

Alongside that, the sidecar **serialised every decode behind one `threading.Lock` per
engine** — 6 concurrent requests took exactly the wall time of 6 sequential turns (a 6×
FIFO staircase), with the machine 72% idle and CPU peaking at 447% on one core. This is
the ceiling for multiple users, not the cause of a single user's symptom. The Cloudflare
tunnel was cleared: steady state on a reused connection is 55–64 ms; the initial
207/978 ms figures were the per-connection TLS/QUIC handshake.

**What shipped (PR #132, 5 commits).**

- **A deadline on every outbound call**: 6 provider fetches go through `fetchWithDeadline`
  (STT/embed/voices 5 s, TTS 15 s, ElevenLabs 30 s) + Gemini
  `httpOptions.timeout` 20 s. A stuck dependency fails one turn instead of pinning 1/6
  of the global slots.
- **Honest accounting on the client**: `sentMs`/`sequence` only advance when a frame
  actually leaves the socket; rejected frames are kept and resent in order; orphaned audio
  has a counter + log; turns dropped at the pending ceiling show an "unheard" marker.
- **Lane semaphore for the sidecar**: lock → `Semaphore(4)` over **one** single
  recognizer. An experiment with 120 concurrent decodes through one recognizer produced
  **byte-identical** transcripts on both engines — a pool of recognizer copies (223/418 MB
  each) is not needed, and the OOM risk disappears. Saturation returns 503 after a 2 s
  wait, with no invisible queueing.
- **Partial cadence stretched by decode cost**: `max(300 ms, 3 × lastDecodeMs)`
  — a conclusion the repo had measured itself earlier but never implemented.

**Two assumptions refuted by measurement.** Capping speculation at 1-in-flight broke 4
specs — blocking renewal killed exactly the reusable guess (measured 870 ms head start);
reverted. Raising `LOCAL_STT_THREADS` 4→8: ~25% slower, burning 3× the CPU (1325%) —
ONNX intra-op oversubscription; a 1/2/3/4/8 sweep confirmed 4 is optimal, reverted.

**Before / after — same conditions** (en→vi, one person / one tab, output muted,
real session on prod; baseline 29 turns 13/09 09:35, after the fix 104 turns 13/09
10:06, same `TURN_METRICS_PATH` sink):

| Metric                                         | Before             | After                               | Target   |
| ---------------------------------------------- | ------------------ | ----------------------------------- | -------- |
| End of speech → first translated text, **p50** | 1180 ms            | **953 ms**                          | —        |
| **p95**                                        | 4264 ms            | **1448 ms** ✅                      | ≤3500 ms |
| max                                            | 4702 ms            | **3969 ms**                         | —        |
| `rejected` + `dropped` turns                   | 0 + 0              | **0 + 0** ✅                        | 0        |
| `heldMs`                                       | 0                  | **0** ✅                            | ≤2%      |
| Turns cut at the ceiling                       | 48% (14/29)        | **21%** (22/104)                    | —        |
| 6-deep sidecar probe, peak CPU                 | 1.03× serial, 447% | 0.66–0.90× serial, **940–1513%** ✅ | ≥550%    |

Notes on reading the table: (1) the 6-deep probe ratio has not reached the ≤0.60× target —
a single ONNX session has a pool of 4 intra-op threads, and 4 concurrent decodes share
exactly that pool; a threads 1/2 sweep gave a 0.61–0.70× ratio but worse absolute wall
time, so we **keep threads=4**: under the real load (one person, ≤2 overlapping decodes)
the gain is real, and the wall at the 5th+ decode is intra-op pool contention, not the
lock. (2) The 5 `error` turns after the fix were all "No speech detected" (gate opened by
noise, ~500 ms captured) — benign, the same kind as the baseline's 2 error turns. (3) The
capture ratio cannot be computed because there is no session recording to serve as the
denominator; every measurable loss channel = 0. (4) Per-model rate after the fix was
22.6 / 33.5 req/min versus 21.7 / 28.8 before — Gemini demand was **not silently cut**,
which is the desired direction.

Operations note: CD does not pass the `-f` override, so the turn-metrics bind mount has
to be re-attached by hand after every deploy (`~/.config/chatofy/turn-metrics.override.yml`
from the runner checkout `~/actions-runner/_work/chatofy/chatofy`).

To reproduce: `benchmarks/realtime/analyze-continuous.mjs` on the two files
`~/chatofy-metrics/turn-metrics-prefix-baseline-20260913.jsonl` and
`turn-metrics.jsonl` on prod; concurrency probe:
`python3 /tmp/stt-concurrency-probe.py clip.wav en 6 3` on prod (the script reads the
cgroup v2 `cpu.stat` to sample CPU during the burst).

---

## 4. Phase 2 — Integrating local speech into the pipeline (23–24/07)

### 4.1 Work contract

**Outcome:** with `AI_STT_PROVIDER=local` + `AI_TTS_PROVIDER=local` (the new
default), `POST /translate` runs both directions without calling ElevenLabs and without
needing `ELEVENLABS_API_KEY`.

**Non-goals (stated explicitly to prevent scope creep):** local machine translation ·
streaming STT · mobile recording · a local/cloud toggle in the UI · **removing the
ElevenLabs provider** (kept for the cloud↔local comparison in the thesis) · merging
VieNeu into the new sidecar.

### 4.2 Settled design decisions

Settled by the user: **2 fully separate sidecars** (`local-stt` :8002, `local-tts` :8003) ·
audio decoded **server-side with PyAV** (the client does not change a line) · provider
chosen **only via env**, with the default in `env.schema.ts` changed to `local`.

Settled autonomously (delegated by the user), 9 decisions with rationale:

| #   | Decision                                                                                              | Rationale                                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| D1  | Load models **eagerly** at startup; `/healthz` returns 503 `loading` until ready                      | 1.3 GB / 32 GB is negligible; avoids a latency cliff on the first request                                 |
| D2  | Sidecars accept only `vi`/`en`, everything else gets 400                                              | `languageCodeSchema` already locks this at the contract layer — this is defence in depth                  |
| D3  | Measure end-to-end latency **once** at acceptance, without building a new harness                     | The benchmark harness is measurement-only and is not pulled into the runtime                              |
| D4  | `LOCAL_*_THREADS` defaults to **8**; set `OMP_NUM_THREADS`/`MKL_NUM_THREADS` before importing engines | 8 physical cores beat 16 hyperthreads (earlier spike); the pipeline is sequential so no core contention   |
| D5  | `POST /transcribe` multipart · `POST /synthesize` JSON → `audio/wav`                                  | Multipart makes the new provider almost a copy of the ElevenLabs provider — consistent call sites         |
| D6  | `audio/decode.py` resamples **explicitly** to 16 kHz mono float32                                     | The web mic is 48 kHz and the models were trained at 16 kHz — implicit resampling must not decide quality |
| D7  | Each sidecar has its own `models/` + `scripts/download_models.py`                                     | Keeps the harness↔app boundary                                                                            |
| D8  | `LOCAL_TTS_VOICE_ID` defaults to 0; an invalid voice → **fall back to default**, not an error         | The API is public, so it must tolerate unexpected input                                                   |
| D9  | `pnpm dev:all` runs every process                                                                     | The default is now local ⇒ `pnpm dev` is no longer enough                                                 |

Accepted trade-offs: 3 sidecars in dev; ~30 lines of helper code duplicated between the
2 services. **No** shared Python package — YAGNI.

### 4.3 End-to-end results (6 turns/direction, through `POST /translate`, 0 errors)

| Direction | p50         | p95     | min     |
| --------- | ----------- | ------- | ------- |
| vi→en     | **1663 ms** | 1976 ms | 1418 ms |
| en→vi     | **2337 ms** | 2662 ms | 2059 ms |

Breakdown by stage (p50 from the same run):

| Stage                          | vi→en             | en→vi              |
| ------------------------------ | ----------------- | ------------------ |
| STT (local)                    | 53 ms — Zipformer | 186 ms — Moonshine |
| **Translation (cloud Gemini)** | **916 ms**        | **921 ms**         |
| TTS (local)                    | 748 ms — Kokoro   | 1402 ms — VieNeu   |

**The conclusion that steered the rest of the project:** once speech moved local,
**cloud translation became the most time-consuming stage** of a vi→en turn (~55%).
Every further latency optimisation has to target it, not speech.

Benchmark ↔ real run comparison:

| Component    | Benchmark (isolated)   | In the service          |
| ------------ | ---------------------- | ----------------------- |
| Zipformer vi | p95 0.09 s             | ~53 ms p50              |
| Moonshine en | p95 0.34 s             | ~186 ms p50             |
| Kokoro en    | p95 1.18 s · RTF 0.323 | ~748 ms p50 · RTF ≈0.42 |

STT sits within the benchmark range. Kokoro's RTF is ~28% worse inside the service —
as expected, because the benchmark measures the engine in its own subprocess, without
the HTTP layer. It is still comfortably below the p95 ≤ 2 s threshold.

### 4.4 Local ↔ cloud comparison per stage

Measured through **the real provider classes**, 3 runs per side, same audio and same
sentence. Deliberately **not** through `POST /translate`: machine translation is not
changed by this work and the free tier allows only 20 requests/day, so going through it
would measure the wrong thing and die on quota.

| Stage  | Local p50  | Cloud p50 (ElevenLabs) | Conclusion             |
| ------ | ---------- | ---------------------- | ---------------------- |
| STT vi | **84 ms**  | 1117 ms                | local **13.3×** faster |
| STT en | **178 ms** | 1285 ms                | local **7.2×** faster  |
| TTS vi | 1235 ms    | **348 ms**             | cloud 3.5× faster      |
| TTS en | 1126 ms    | **255 ms**             | cloud 4.4× faster      |

Transcript accuracy on the same audio — **the same words on both sides**, cloud adds
punctuation:

```
vi/local  "Xin chào hôm nay trời rất đẹp"
vi/cloud  "Xin chào, hôm nay trời rất đẹp"
en/local  "The weather is beautiful today and I would like to walk in the park."
en/cloud  "The weather is beautiful today, and I would like to walk in the park"
```

**The first draft of this conclusion was wrong and has been reversed.** It compared
**one** cloud turn (5216 ms vi→en) with the local p50 and concluded local was ~3× faster
overall. That n=1 sample carried the cloud client's cold-start cost. The honest picture
is **a trade-off, not a win**: local recognition is much faster at the same word
accuracy, but **local speech synthesis is much slower**. The reasons to choose local are
**cost, privacy, and the ability to run offline** — not raw speed.

(Note when citing: TTS latency scales with output length, so the fixed 13-word sentence
used in this table runs longer than the short translations in the end-to-end table.)

### 4.5 Findings during integration

1. **Vietnamese transcripts came out in ALL CAPS, without punctuation.** Zipformer emits
   `NGỌN LỬA BẠO ĐỘNG…`. The benchmark's WER normalisation **lowercases and strips
   punctuation**, so this defect **never showed up in the numbers** — it only surfaced
   when displayed to the user. Handled with a `postprocess()` hook on `SttEngine`,
   overridden for Vietnamese to apply sentence case. **Proper nouns stay lowercase**
   ("tôi đi hà nội" (I go to Hanoi)); a real fix needs a capitalisation/punctuation
   restoration model.
2. **The "flaky" Gemini errors were actually the daily quota running out.** The provider
   wrapped SDK errors but **never logged `cause`**, so the real reason was hidden. Adding
   a single log line revealed it at once: `RESOURCE_EXHAUSTED`,
   `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, **quotaValue 20**. Not a bug,
   not a network error. Speech still works after it runs out; only `/translate` fails.
3. **No limit on input audio length for STT.** A few MB of Opus ≈ nearly an hour of
   speech, holding the engine lock for the whole decode, with no supervisor restart
   after an OOM. Capped with `LOCAL_STT_MAX_AUDIO_SECONDS` (default 300) → 413.
4. **The STT log line recorded the wrong provider.** `PipelineTranslatorService` logged
   `profile.sttModel` (hard-coded `scribe_v2`), so local transcripts were logged as
   `stt(scribe_v2)`. Left unfixed, **every number in this report would have been
   attributed to the wrong provider**.
5. **An existing `.env` silently kept the cloud path.** Changing the default only affects
   unset variables. The first end-to-end turn still went to ElevenLabs; it was caught
   only because the response returned `audio/mpeg` instead of `audio/wav`.
6. **PyAV works fine on Windows/Python 3.11** — the plan's only unverified assumption.
   `av` 18.0.0 installs from a wheel and decodes 48 kHz stereo webm/opus → 16 kHz mono
   float32 correctly. No ffmpeg subprocess fallback needed.

### 4.6 Code review results (24/07)

Scope: 8 commits, 63 files, +4777/−2075. Conclusion: **no deadlocks, no races, no
shared-state bugs** between the two engines sharing a process; **per-engine locking is
correct** (not nested, no lock held across an await); **PyAV decoding is correct**
(resampling, flush, error ordering; corrupt input neither hangs nor returns 500).

Three confirmed defects, fixed:

1. **The e2e suite no longer compiled** — one spec still imported the deleted
   `VieNeuTtsProvider`. **Invisible to `pnpm typecheck`** because the `apps/api`
   tsconfig excludes `test/` and jest's `rootDir` is `src`. Only `test:e2e`
   compiles it, and a suite that does not compile breaks the whole run.
2. **Switching to ElevenLabs broke en→vi** — the web client sends the Vietnamese preset
   name as `voice`, and the provider interpolated it straight into the request path →
   404 → 503 on every Vietnamese turn. The per-language routing exception that had just
   been removed had been masking this. Fixed with the same rule the local sidecar
   already uses: an unrecognised voice falls back to the default.
3. **No cap on STT input length** (item 4.5.3).

Two side findings: the `translate` e2e has **two assertions that can never pass**
(the fake TTS provider does not declare `outputMimeType`) — pre-existing on `main`;
and **nothing proved the STT sidecar can recognise speech** — the old test fed a
synthetic tone, and for a tone an empty transcript is the correct answer. Added a
round-trip test: synthesise a sentence → recognise it again → assert the words
survive, in both languages.

### 4.7 Debt carried forward from this phase

- **Local TTS is now the slowest stage** (1.1–1.2 s vs 0.25–0.35 s for ElevenLabs).
  Piper is the latency-first option measured for English; **nothing equivalent has been
  benchmarked for Vietnamese yet**.
- Restoring Vietnamese capitalisation/punctuation — needs a model or a change to the
  Gemini contract.
- `GeminiTranslationProvider` classifies 429 as a **transport** error when it is a
  **response** error.
- **No provider has a request timeout** — a hung sidecar will hang the whole turn up to
  undici's default ~300 s.
- **ONNX thread oversubscription under multiple users**: per-engine locking deliberately
  lets vi and en run concurrently ⇒ 2×8 threads on 8 cores. Every number in this document
  is **single-concurrency**; multi-user behaviour has not been measured.

---

## 5. Phase 3 — Choosing the Gemini model by quota (24/07)

**Before:** each quality level mapped hard to one model. Because the free tier counts
quota **per model**, one model running out of quota killed the whole demo session.

**After:** the provider takes an **ordered list of models**, only falls through to the
next model when rejected for quota, and returns **the name of the model that actually
answered** so the pipeline can log it. At the same time, the "speed/quality knob", which
had already stopped having any real effect, was removed.

Actual limits on the account (from the dashboard, 25/07):

| Model                 | RPM | TPM  | RPD                |
| --------------------- | --- | ---- | ------------------ |
| Gemini 2.5 Flash      | 5   | 250K | **20 — exhausted** |
| Gemini 3.5 Flash Lite | 15  | 250K | 500                |
| Gemini 3.1 Flash Lite | 15  | 250K | 500                |
| Gemma 4 31B           | 30  | 16K  | 14,400             |
| Gemma 4 26B           | 30  | 16K  | 14,400             |

Two consequences that matter for the realtime part: **the two flash-lite models together
= 30 turns/minute** before gemma has to be touched; and although gemma has double the
RPM, it takes **6.4 s/sentence**, so it is only a lifeline, not something to use for
conversation.

---

## 6. Phase 4 — Real-time conversation flow (25–26/07)

### 6.1 Initial diagnosis — and the most important reversal of the project

The initial requirement: "realtime like Gemini Live". The analysis produced a
counter-intuitive conclusion:

> **"Choppiness" is a UI feedback problem, not a latency problem.**

The system's audio at that time was p50 ~1.5 s after the end of speech — **faster**
than Gemini Live Translate. Gemini Live feels seamless because **the screen never stands
still**: text keeps flowing the whole time the user is speaking. Chatofy's screen was
**completely dead** for the entire time someone spoke, and then everything poured out at
once. The same physical latency, two completely different feelings.

Consequence: live flowing text is **not the "make it pretty" part** — it is exactly the
thing being sought. And there is a second, more surprising consequence: **live
translated text is also the strongest latency lever left**, because each provisional
translation is a head start, and the last one can be used directly as the official
version when no new audio follows it — which takes the ~550 ms of machine translation
off the critical path entirely.

One limitation was stated plainly from the start: **"hearing the translation while you
are still speaking" on 1 device + an external speaker is physically impossible without
AEC.** No software trick gets around it.

### 6.2 Phase 0 — spikes measured before designing

**(a) sherpa-onnx `OfflineTts` streaming callback: the API exists, but it is useless.**

| Text                   | TTFC    | Total   | Chunks |
| ---------------------- | ------- | ------- | ------ |
| 1 sentence, 25 chars   | 0.469 s | 0.469 s | **1**  |
| 1 sentence, 71 chars   | 1.104 s | 1.104 s | **1**  |
| 2 sentences, 145 chars | 1.034 s | 2.076 s | 2      |

sherpa-onnx **only cuts chunks at sentence boundaries**. A typical conversation turn is
1 sentence ⇒ streaming TTS via the callback saves **0 ms**.

**(b) Clause splitting at the application layer — the real lever.** Split at commas
ourselves, then call `generate()` on each part:

| Sentence (Kokoro, en)                                           | 1 block | Clause split | Reduction |
| --------------------------------------------------------------- | ------- | ------------ | --------- |
| "Hello, how much does this cost?"                               | 0.648 s | **0.340 s**  | −48%      |
| "I would like to book a table for two people at seven tonight." | 0.931 s | **0.689 s**  | −26%      |
| "Excuse me, could you tell me where the train station is?"      | 0.907 s | **0.393 s**  | −57%      |

| Sentence (VieNeu, vi — measured for the first time)                                                | 1 block | Clause split | Reduction |
| -------------------------------------------------------------------------------------------------- | ------- | ------------ | --------- |
| "Xin chào, cái này giá bao nhiêu?" (Hello, how much does this cost?)                               | 0.899 s | **0.373 s**  | −59%      |
| "Tôi muốn đặt một bàn hai người lúc bảy giờ tối nay." (I'd like a table for two at seven tonight.) | 1.061 s | **0.813 s**  | −23%      |
| "Xin lỗi, cho hỏi ga tàu ở đâu ạ?" (Excuse me, where is the train station?)                        | 0.856 s | **0.449 s**  | −48%      |

**Every split was gapless** — the audio of part 1 is always longer than the time to
generate part 2, so playback is continuous without stutter. Total time rises ~20–30%
from per-call overhead, but that does not affect the experience because the user is
already hearing audio from the TTFA mark. VieNeu has considerable variance (sentence 3:
median 0.449 s but one run at 0.873 s) — a larger sample is needed before publishing a
p95.

**(c) Benchmark of the 3 models in the fallback chain** (6 samples/model, real API):

| Model                 | blocking p50 | streaming p50 | chunks p50 |
| --------------------- | ------------ | ------------- | ---------- |
| gemini-3.5-flash-lite | 820 ms       | 553 ms        | 2          |
| gemini-3.1-flash-lite | 612 ms       | 557 ms        | 1          |
| gemma-4-31b-it        | 6354 ms      | 6884 ms       | 1          |

Reading by column: the gap between 3.5 and 3.1 **exists only in the blocking column**; in
the streaming column the two models **tie (553 vs 557 ms)**. So the 208 ms that looked
like "the model's price" is actually **the cost of the blocking call**. ⇒ Use
`generateContentStream` (gains ~270 ms); the order of the two flash models is a decision
about **quality**, not latency. But **chunks p50 = 1** — the whole translation arrives in
one chunk ⇒ **do not build a pipeline that pushes MT phrase by phrase into TTS**; there
are no phrases to push.

**(d) A new risk: the free tier is limited to 15 requests per MINUTE**, not just 500/day.
Measured directly: **429 after exactly 15 requests in 10.7 s**, `retryDelay: 52s`. The
per-minute limit is what actually strangles realtime conversation — 15 turns/minute = 1
turn every 4 seconds.

Along with it, a defect in the code at the time: `isQuotaExhaustedError()` treated
**every** 429 as "daily quota exhausted" and fell through to the next model, **completely
ignoring `retryDelay`** ⇒ it burned through the whole fallback chain in one minute and
returned 503, when waiting 4 seconds would have been enough. The more realtime was used,
the faster it dropped to gemma at 6.9 s — **the system was slowest exactly when speed
mattered most**. Replaced with `quotaCooldownMs()`, which reads `retryDelay`, remembers a
cooldown per model, and **skips calling** a model that is currently blocked.

**(e) Partial transcripts by re-decoding — right for vi, capped for en**
(median of 3 runs, 300 ms cadence budget):

| Buffer          | vi (Zipformer-30M)  | en (Moonshine base) |
| --------------- | ------------------- | ------------------- |
| 0.5 s           | 14 ms               | 15 ms               |
| 1 s             | 22 ms               | 118 ms              |
| 3 s             | 49 ms               | 159 ms              |
| 5 s             | 88 ms               | 236 ms              |
| 8 s             | 114 ms              | 277 ms              |
| 12 s            | 161 ms              | **456 ms — broken** |
| 15 s            | 214 ms              | **582 ms — broken** |
| duty cycle @3 s | **14%** of one core | **40%** of one core |

Moonshine costs ~3× Zipformer and breaks the 300 ms budget from a ~10 s buffer ⇒ the
re-decode cadence has to **stretch with buffer length**, not stay fixed.

**The conclusion above has been superseded — 2026-09-16.** It was right for the design
at the time, and the duty gate (`interval = max(300ms, decode × 2)`) was its
implementation. A real speaking session showed the cost: the text cadence fell from 3.3
to 1.7 updates/second **within a single sentence** when someone spoke at length, because
each partial read re-decodes the whole window, so the cost grows with sentence length,
and then the multiplication doubles it.

Re-measured on **dense** speech — the old table used isolated clips and never reached an
8–9 s buffer:

| Buffer | vi p50 | en p50 | gate ×2 | cadence | gate ×1 | cadence |
| ------ | ------ | ------ | ------- | ------- | ------- | ------- |
| 1 s    | 55 ms  | 102 ms | 300 ms  | 3.33    | 300 ms  | 3.33    |
| 5 s    | 107 ms | 210 ms | 420 ms  | 2.38    | 300 ms  | 3.33    |
| 9 s    | 152 ms | 289 ms | 579 ms  | 1.73    | 300 ms  | 3.33    |

English peaks at **289 ms at a 9 s buffer** — the longest turn the client sends — still
below the 300 ms floor. What caused the gradual slowdown was **the multiplication**, not
the decode cost. `PARTIAL_DUTY_DIVISOR` back to **1**; the cadence is flat at every
sentence length.

The trade-off, stated plainly: at divisor 1 the duty ceiling **disappears** (the interval
is measured from the start, so `d × 1` has already been paid by the time the read
finishes). Lane pressure measured with two people speaking at once + final turns +
continuous TTS: 388 requests, **503 = 0**.

A **sliding window + stitch-by-text-overlap** design was considered and rejected by the
measurement gate before any line of product code was written: Moonshine has a fixed cost
floor so shrinking the window does not help, and stitching was wrong 15% of the time (vi)
/ failed to join 37% (en), because a window that opens mid-word makes the recogniser
return a **different** word rather than a truncated one. The detailed record was removed
from the repo together with the `plans/` tree; the probe that produced these numbers is
still at `benchmarks/stt/scripts/streaming-arms/overlap_probe.py`, with raw results in
`benchmarks/stt/results/r8-overlap/`.

**(f) Latency budget after measurement (vi→en):**

```
t=0      speech ends
t=150ms  VAD suspects end of sentence → STT final (90ms)
t=240ms  fire gemini-3.5-flash-lite (streamed)
t=793ms  Gemini returns the whole translation (553ms, one chunk)
t=1133ms Kokoro's first clause reaches the speaker (340ms)
```

**≈ 1.13 s p50.** Thanks to **VAD overlap + clause splitting + streaming calls**, not a
phrase pipeline or a TTS callback. Removing each lever: drop VAD overlap +350 ms ·
back to blocking +267 ms · drop clause splitting +300…500 ms.

### 6.3 The project's most valuable bug: a speed-up that shipped but never ran

The `speculate()` mechanism — translating the start of a sentence ahead of time at the
silence mark — **had shipped, had green tests, and even had its own entry in the
handoff report claiming "saves 350 ms"**.

The causal chain:

```
speech-gate.ts:119-129   silenceMs accumulates, speaking stays true
capture-pump.ts:110-112  if (state === 'in-turn') onAudio(block)   ← silent blocks are STILL sent
                         state only changes at onSpeechEnd = END of hangover
translation-session.service.ts:197   bufferedBytes += audio.length
translation-session.service.ts:273   atBytes === bufferedBytes      ← never matches
```

The client keeps sending audio throughout the 500 ms hangover ⇒ `bufferedBytes` always
grows after the speculate mark ⇒ the comparison is always false ⇒ **the early
translation is always thrown away**. Nothing "fails": the work is simply redone, and the
latency it was built to save is never saved.

**Why it slipped past every gate.** The two tests that "prove" it **build a sequence of
events that production cannot produce**: they call `speculate()` and then `end()` with
no frame in between; the e2e test sends exactly 1 frame. Typecheck, lint, build, unit,
e2e — all green. This is the **second time** a bug escaped to `main` in exactly this way
(the previous one: the half-duplex flag was set at the start of speech instead of the
end).

**The fix.** The client **holds back** silent blocks instead of sending them; if speech
resumes → flush them intact and in order; if the turn ends → drop them.
`SpeechGate.push()` returns whether the block is speech, so that `CapturePump` does not
re-derive the threshold itself (two copies would drift apart).

**Code review caught a bug in the fix itself:** the first version discarded `held` at
`onSpeechEnd`, so **the tail of a word below the RMS threshold never reached the
recognizer** — voiceless final consonants are 10–20 dB quieter than vowels, and
Vietnamese has unaspirated final /t/, /k/, /p/. `SPEECH_MARGIN` was turned from a knob
for _timing_ into a knob for _recognised content_, and **no test saw it** because they
count callbacks rather than compare transcripts. Fix: flush `held` right before firing
`onProbableEnd`.

### 6.4 The first measurements and two rounds of fixes driven by numbers

After the fix, the project had real end-to-end measurements for the first time (32
fixtures, 3 warm-up turns discarded; i7-11700K, **STT+TTS+API+driver running on the same
machine** = upper bound on CPU contention):

|                                        | p50         | p95     |
| -------------------------------------- | ----------- | ------- |
| Overall, 32 turns                      | **1163 ms** | 2983 ms |
| When speculation was usable (19 turns) | 870 ms      | 2171 ms |
| When speculation was lost (13 turns)   | 1760 ms     | 3727 ms |

Per stage (API logs, n=45): STT p50 **58 ms** (p95 84, max 102) · Gemini translate
p50 **723 ms** (p95 1947, max 8943) · TTS per clause p50 **527 ms** (p95 1125).
⇒ STT is not the bottleneck; **Gemini is the most expensive and most variable stage**,
and it is the reason p95 misses the target — it depends on the network, not the machine.

The usable head-start rate converges around **59%** across 3 independent methods (real
server 19/32 · offline replay 7/12 · prediction). Cost: 45 requests for 35 turns =
**22% overhead** from failed speculation.

**"1.13 s or 1.5 s" — answered.** The 1.13 s figure predicted in Phase 0 was **right**
(measured 1163 ms, off by 3%), but **the system never reached it** until the head-start
bug was fixed. The 1.5 s figure was an estimate for the no-overlap case; the real
measurement for that case is **1760 ms**, so 1.5 s was optimistic.

The next two changes **must go together**:

1. **Re-guess at every pause instead of guessing once.** The reason for one-shot was
   quota, and that reasoning **points the wrong way**: a guess survives only when no
   audio follows it, so a turn with a mid-sentence pause spends its guess at the first
   pause and then **still** has to translate again at the end — 2 requests spent for
   nothing.
2. **Split the model ladder.** Measured after changing only (1): p50 991 ms but **p95
   jumped to 10112 ms** — the extra requests pushed `3.5-flash-lite` past its 15/minute
   cap, the shared ladder fell through to gemma, and 2 turns took 10081 ms and 18537 ms.
   Fix: guesses go `[3.1, 3.5]`, finals go `[3.5, 3.1]`, **both drop gemma** (a 6.9 s
   model is a reasonable fallback for REST, but in a conversation the speaker has
   already walked away). REST keeps the full ladder.

|                     | One-shot, shared ladder | Re-guess, shared ladder | **Re-guess + split ladder** |
| ------------------- | ----------------------- | ----------------------- | --------------------------- |
| p50                 | 1163 ms                 | 991 ms                  | **859 ms**                  |
| p95                 | 2983 ms                 | 10112 ms                | **1849 ms**                 |
| max                 | 3727 ms                 | 19003 ms                | **1911 ms**                 |
| Reuse rate          | 59%                     | 75%                     | **75%**                     |
| Gemma calls         | 0                       | 2 (10 s, 18 s)          | **0**                       |
| Slowest translation | 8943 ms                 | 18537 ms                | **1055 ms**                 |

### 6.5 Live source text and live translated text

Source text: the server re-decodes the growing buffer during the `listening` phase and
emits `server.transcript.partial`. Measured in a real browser, on a 6.9-second sentence:

```
 633ms  Hôm qua
 970ms  Hôm qua tôi
1258ms  Hôm qua tôi có đặt
1861ms  Hôm qua tôi có đặt phòng qua mạng
3150ms  … nhưng chưa nhận được xác nhận
4450ms  … nên tôi muốn kiểm tra
5893ms  … không biết còn phòng không
```

**17 updates** within one turn. After that the turn is finalised as usual, the live line
disappears, and the official translation appears.

Live translated text, same sentence:

```
4049ms  I booked a room online yesterday but have not received a confirmation yet.
        ← English appears while the speaker is STILL talking
6406ms  … so I would like to check if there is still a room available.
        ← official translation
```

**2.4 seconds** earlier than the official translation.

Two deliberate design decisions:

- **Only long turns get a provisional translation** — threshold ≥3 s of speech, spaced
  ≥2.5 s or ≥12 new words apart, at most 3 times per turn. A 2-second sentence already
  has its real translation after ~900 ms; guessing ahead of it spends a metered request
  in exchange for nothing.
- **A guess is never spoken aloud.** The sentence is not finished, so the translation is
  a guess that later speech can overturn — **text can be replaced quietly, speech
  already spoken cannot.**

**Nearly broken a second time by quota — and this time the numbers caught it
immediately.** The first version used `3.1-flash-lite` for provisional translations, the
same model that leads speculation:

|                     | Provisional on `3.1` | Provisional on `3.5` |
| ------------------- | -------------------- | -------------------- |
| p95                 | **2787 ms**          | **1582 ms**          |
| Rate limits         | **7**                | **0**                |
| Slowest translation | **15764 ms**         | 938 ms               |

Total requests rose only 50→56 ⇒ **the problem is not the total but the bunching**:
provisional translations happen _while_ the turn is in progress, at the same time as
speculation, on the same model. Meanwhile `3.5` sits idle — because 75% of turns reuse
speculation, the final path is rarely called. Moving to the idle model was all it took.

### 6.6 A phase dropped, with numbers as witness

The plan called for **a dedicated recognizer for the partial loop**, out of concern that
the per-engine lock would block the main decode path. The shared-engine version was
built first and measured: **422 partial reads over 32 turns, STT p50 still 58 ms**
(baseline: 58 ms), max 136 ms (baseline 102 ms). The final path **did not slow down**.
The problem does not exist ⇒ the whole phase was dropped, avoiding changes to the Python
sidecar and to `SttProvider` (an interface with 2 implementers and 7+ consumers) to
guard against a problem that had never been observed.

### 6.7 Verification in a real browser — a first for the project

Playwright + Chromium, a **production** build (`next start`, no HMR). Exactly one thing
replaced: `navigator.mediaDevices.getUserMedia` returns a `MediaStream` built from a WAV
fixture. Everything below it is real — AudioWorklet, the Web Audio clock, the resampler,
the socket, the UI.

| Turn              | Mid-sentence pause | Speculation | First audio |
| ----------------- | ------------------ | ----------- | ----------- |
| plain-01          | no                 | USED        | 1021 ms     |
| plain-01 (repeat) | no                 | USED        | 873 ms      |
| pause-03          | 2 times            | lost        | 1749 ms     |

The offline harness predicted that `plain-*` would be reused and `pause-03` lost — the
browser gave exactly that; the 873↔1749 ms gap matches the 870↔1760 ms measured through
the driver. **Three independent measurement methods converge.**

After applying re-guess + split ladder, rerunning in the browser: `plain-01`
702 ms · **`pause-03` 949 ms** (previously 1749 ms) — **800 ms** faster, precisely on the
type of turn the old design could never win.

This is also exactly where the 3 Critical bugs of the previous round lived (mic hanging
after 1 block, half-duplex reopening at the wrong time) — now there is evidence they do
not recur.

### 6.8 The final numbers

Full table in section 7. Summary: p50 **907 ms**, p95 **1582 ms**, max 1757 ms,
**0/32 turns above 1800 ms**, 75% reuse, 0 rate limits.

The two interface targets not met (source text 633 ms, UI idle 753 ms) miss by
133–253 ms, and most of the 753 ms gap is because **the recognizer has not heard any new
words yet**, not because the system is stalled — partials still arrive steadily every
300 ms. Lowering the cadence to 200 ms would cost CPU without fixing the cause.

---

## 7. Before / after summary table (for the results chapter)

Measurement conditions: 32 turns, Vietnamese voice fixtures generated with VieNeu,
i7-11700K 8 cores, STT + TTS + API + driver **running on the same machine** (upper bound
on CPU contention).

| Metric                               | Start of week (19/07) | End of week (26/07) | Target   |
| ------------------------------------ | --------------------- | ------------------- | -------- |
| End of speech → first audio, **p50** | 1663 ms (REST)        | **907 ms** ✅       | ≤1200 ms |
| **p95**                              | 1976 ms               | **1582 ms** ✅      | ≤1800 ms |
| Turns above 1800 ms                  | —                     | **0/32** ✅         | —        |
| Head-start reuse rate                | 0% (dead mechanism)   | **75%** ✅          | ≥70%     |
| Rate-limit hits                      | frequent              | **0** ✅            | 0        |
| First source text shown              | none                  | 633 ms ❌           | ≤500 ms  |
| Longest idle UI gap                  | whole turn            | 753 ms ❌           | ≤500 ms  |
| STT vi                               | 1117 ms (cloud)       | **84 ms** (local)   | —        |
| STT en                               | 1285 ms (cloud)       | **178 ms** (local)  | —        |
| Speech API key dependency            | required              | **not needed**      | —        |

Quality gates, end of term: `jest` api **173 pass** · e2e 26 pass / 7 skip ·
`vitest` web **32 pass** / 1 skip · `pnpm build` + `typecheck` green 10/10 ·
`pnpm lint` **6 workspaces** 0 errors · `knip` exit 0 · `turbo test` 6/6 ·
real browser: live source text, live translated text, turn finalisation, mic reopens,
0 errors.

Start of term: 82 api tests, **no tests for `apps/web`**, **no lint for
`apps/web`**, CI ran only lint/typecheck/build.

---

## 8. Methodological lessons (the part worth putting in the thesis)

1. **Benchmarking on the actual target hardware is mandatory.** On the same day,
   published numbers were off in **both directions**: PhoWhisper missed the threshold
   even though it was estimated to pass; Zipformer and Kokoro were both faster than
   published.

2. **Re-measure after a fix; do not trust the reasoning.** Twice in one week, a change
   that looked like an improvement made p95 worse because of quota (10112 ms and
   2787 ms), **and both times it only showed up on re-measurement**. The cause was not
   the total number of requests (50→56) but **bunching in time on the same model**.

3. **Tests can "prove" things production cannot produce.** The head-start bug survived
   typecheck, lint, build, unit and e2e because two tests built an event sequence that
   cannot happen for real. Tests that count callbacks cannot catch bugs in _content_;
   tests that assert a lower bound cannot catch duplication or reordering.

4. **One dead assertion can hide two bugs.** `expect(...).not.toHaveBeenCalled`
   without `()` is a property access and checks nothing; adding `()` makes the test fail
   for real because the test itself was also wrong (missing `mockClear()`).

5. **A measurement's normalisation can hide product bugs.** WER normalisation lowercases
   and strips punctuation ⇒ the "transcript IN ALL CAPS" bug never appeared in the
   benchmark table and only surfaced when shown to users.

6. **A wrapped error without its `cause` logged cannot be diagnosed.** "Gemini being
   flaky" was in fact the daily quota; one log line revealed it immediately.

7. **All three Critical bugs of the previous round lived in untested client code**,
   while typecheck/lint/build were all green ⇒ added vitest + eslint for `apps/web`, and
   extracted the turn-taking policy into a pure module so event ordering can be tested.

8. **Only convergence of several independent measurement methods is trustworthy** —
   offline replay, the driver harness and the real browser gave the same conclusion
   (873↔1749 vs 870↔1760 ms).

9. **Diagnosing the right problem matters more than optimising the right way.** "Choppy"
   was about interface feedback, not audio latency.

10. **Dropping a phase also needs evidence** — 422 partial reads proved the final path
    did not slow down.

---

## 9. Accepted constraints and trade-offs

- **Zipformer-30M's CC-BY-NC-ND license**: academic use only, must be stated in the
  thesis + README. Replacement if commercialised: PhoWhisper (BSD-3), ~1.3 s/sentence.
- **Gemini quota is the tightest constraint.** 59 requests for 32 turns in ~190 s;
  0 rate limits in the final run but **the margin is very thin**, depending on 75% of
  turns reusing speculation. ~1000 req/day ≈ 35–40 minutes of conversation — enough for
  a demo, **not enough for a product**.
- **Provisional translations will be wrong and correct themselves in front of the
  committee** — accepted deliberately, and for the text only. Have an answer ready.
- **The first turn through a cold stack takes ~9 seconds** (8995 ms, then 650, 829 ms)
  ⇒ a few warm-up turns must be run before the demo.
- **Local TTS is slower than cloud** (section 4.4) — traded for cost, privacy, offline.
- **The fixtures are TTS voices** that pause exactly at punctuation ⇒ 75% is a
  **ceiling**, not an estimate for real human voices.
- **Every number is single-concurrency**, measured on a machine running both client and
  server.

---

## 10. Outstanding work

1. **Full duplex is on for the web — licensed by device verification, not by the
   40-turn procedure (19/08).** The mic is now honored throughout while a translation is
   playing: `fullDuplex: true` is set directly in `apps/web/src/hooks/use-streaming-translate.ts`,
   with no env flag gating it any more.

   **The basis, and its exact scope.** The demo machine is a MacBook; it was checked
   directly that the speaker stream never bleeds into the mic being captured — the
   machine's hardware AEC plus the `echoCancellation: true` that `getUserMedia` already
   enables is enough. It must be said plainly that this is **not** the 40-turn procedure
   designed below: no half-duplex control arm, no table of numbers, no recorded n. It is
   a check on exactly one device, and the conclusion applies only to that device. The i7
   rig (separate speakers + desktop mic, software AEC only) is **not measured** — if the
   defence is on that machine, use headphones, and professional simultaneous
   interpreting is done with headphones anyway.

   **What replaces the fence.** A counter appears next to the level meter **as soon as
   it is non-zero** (`cascade-panel.tsx`), and at 0 it takes no space. It is the only
   trace an acoustic loop leaves. A non-zero reading is confirmed through the transcript
   — the loop writes the app's own translation into it, which cannot be mistaken.

   **The on-screen label is `heard during playback`, deliberately not "echo".** This is
   the easiest place in this whole section to overclaim, so say it precisely: full
   duplex is turned on **precisely so that** people can talk over the translation and
   still be heard, and the mic is honored throughout that window — so a barge-in
   confirms `SpeechGate` exactly like speaker bleed does. Nothing at this layer can tell
   the two apart. Calling it "echo" would raise an alarm every time the feature works
   correctly, and people stop reading an alarm like that — exactly the price paid when it
   is the only thing replacing the build-time fence.

   Three things to state when reporting that number: (a) on the single-turn path, the
   counting window starts at end of speech, not when the speaker sounds, so it includes
   ~900 ms of room sound; (b) it is "sound heard while our audio could reach the mic",
   not "echo" in the narrow sense — on the web there is no longer a half-duplex control
   arm to subtract that term; (c) on the web it counts both **barge-in** and room sound,
   so when running the measurement procedure **do not talk over the translation while it
   is playing** — talking over it once ruins the number for that turn.

   **The 40-turn procedure still has value, for other devices.** Written up in
   `benchmarks/realtime/README.md` (the tracked location). Summary: 20 turns at the exact
   volume and distance that will be used for real, a different sentence each turn
   because self-triggering depends on the content played; record the volume, the
   mic–speaker distance, the device, and the number of `session_busy` observed (the
   server-side guard can produce a **false** 0). **Read it one way only**: failing on a
   hard rig says nothing about an easier machine, and must not be written up as
   "closing the full-duplex direction".

   **The measurement flag went with it.** `NEXT_PUBLIC_MEASUREMENT_MODE` is gone: the
   client always sends `client.turn.metrics`, and the server-side `TURN_METRICS_PATH` is
   the only switch deciding whether that line gets written to disk.

   **The half-duplex path still exists in the library** (`fullDuplex: false` is the
   `CapturePump` default) — the extension and the single-turn path still use it, and a
   client on an unverified device can still turn it off. Only the web has it hard-on.

   **Update (extension):** echo _counting_ there has its own tool —
   `apps/extension/src/echo-monitor.ts` opens a separate mic stream and counts blocks
   above a threshold **while the translation is playing**, with a fixed threshold instead
   of an adaptive floor (an adaptive floor would learn the speaker as background and stop
   counting). The number goes into JSONL via `client.turn.metrics` and is printed by
   `benchmarks/realtime/analyze-continuous.mjs`. In the extension the _digital_ echo loop
   does not exist by construction, so `fullDuplex: true` has been on from the start; what
   remains is the **acoustic** loop through the user's own mic, which the extension cannot
   control and can only measure.

2. **The cost of committing early — measured for the first time (18/08).** The question
   blocking the clause-cutting direction: how much does quality drop when translating
   piece by piece _while the person is still speaking_? A text-only experiment, same
   model, same prompt, 12 utterances (6 per direction) from
   `benchmarks/live-translate/data/manifest.json`, scored with chrF++:

   | Arm                                           | vi→en         | en→vi         | overall           |
   | --------------------------------------------- | ------------- | ------------- | ----------------- |
   | whole sentence (today)                        | 71.85         | 53.91         | 62.71             |
   | cut at punctuation (**optimistic bound**)     | 69.47 (−2.38) | 53.64 (−0.28) | 61.49 (**−1.22**) |
   | proportional cut ~3 s (**pessimistic bound**) | 67.50 (−4.35) | 51.20 (−2.71) | 59.25 (**−3.46**) |

   Read it as **a range of −1.2 … −3.5 chrF++ points**, not a single number: the real
   rule will cut on silence, which falls between these two cuts. Cutting at punctuation
   is **blind** to exactly the hypothesis under test — Vietnamese sentence-final
   particles sit right _before_ the punctuation mark, so they are never split from their
   clause — so it is a lower bound on the damage.

   **vi→en loses ~1.6–8× as much as en→vi**, in exactly the direction feared: Vietnamese
   transcripts have no punctuation, so the particle is the only polarity signal. A
   concrete case was caught in `vi-001`, proportional cut: _"security against attacks,
   **no** can be merged by tricks"_ — the word **"không"** (not) fell on a chunk boundary
   and produced a crippled negation.

   Caveats when citing: n=12 (small), the reference is a **pseudo-reference that has not
   been post-edited** (`manifest.referenceProvenance`), and absolute scores are not
   comparable with published numbers — only the **differences** between arms are the
   result. To regenerate:
   `node benchmarks/live-translate/segment-vs-whole.mjs --limit 12 --run` then
   `uv run python benchmarks/live-translate/score-segments.py <rows>`.

3. ~~**No client-side metrics channel yet**~~ — **paid off.** `client.turn.metrics`
   (`packages/types/src/events/ws-events.ts`) sends the speech start/end marks, capture
   duration, playback marks, backlog, `cutForced`, `outcome` and the echo count; the
   server writes it into the same JSONL file as its own line, distinguished by `source`.
   Join on `sessionId`, **never on timestamp** — the two sides keep their own clocks. The
   line is sent when the turn **closes**, not when playback finishes: rejected / dropped
   / failed turns never play, so waiting for playback would drop exactly those turns and
   coverage would turn into a "playback success rate" that looks better precisely when
   the pipeline breaks.
4. **Not yet measured on real human voices** (section 9).
5. **Multi-user behaviour not yet measured** — ONNX thread oversubscription. The tooling
   exists (the global cap `MAX_CONCURRENT_TURNS_GLOBAL`, an analysis script that reads
   req/minute **per model**); the RTF measurement with 1/2/3 **sockets** has not been run
   yet.
6. `apps/api` lint still scans only `src/`, so `test/` is not linted.
7. ~~**CI runs no tests**~~ — **paid off.** CI now has four jobs: Lint, Type
   check, Build **and Test**.
8. The live translated text thresholds (3 s / 2.5 s / 12 words / 3 times) were derived
   from the quota constraint, **not from measuring user perception**.
9. Vietnamese capitalisation/punctuation restoration; provider timeouts; classifying 429
   as a response error (section 4.7).

---

## 11. Questions for the supervisor

1. **Is it worth pursuing the remaining p95?** The only remaining route is to reduce the
   dependency on Gemini — local machine translation, caching, or accepting the current
   number. The remaining latency is network variability, which no client-side constant
   can reach.
2. **Does the thesis need a full cloud vs local A/B table for all three stages?** It
   already exists for STT and TTS; doing it for translation would cost significant quota.
3. **What is the acceptable level for provisional translations correcting themselves in
   front of the user?** A small survey could be run if needed.
4. **Is Vietnamese capitalisation/punctuation restoration needed?** Proper nouns are
   currently still lowercase ("tôi đi hà nội" (I am going to Hanoi)). Fixing it properly
   needs one more model.
5. **CC-BY-NC-ND license for the Vietnamese STT model** — needs official confirmation
   that it is acceptable for the thesis.
6. TTS quality was scored by **a single A/B listener**; is a multi-listener mini-MOS
   needed to be rigorous enough?

---

## 12. Original data sources (for reproducing the numbers)

| Figure                                        | Regenerate with                                                                                                                                                                                                         |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| STT WER/RTF/RAM                               | `benchmarks/stt/` — `uv run python run_benchmark.py --run-tag rN`; raw results in `benchmarks/stt/results/`                                                                                                             |
| Vietnamese decoder comparison (3 arms)        | `benchmarks/stt/` — `uv run python scripts/build_hotwords_vi.py` then `uv run python run_benchmark.py --decoder-arms --run-tag r3-decoder-arms`                                                                         |
| Display ruler (digits/punctuation/case)       | `benchmarks/stt/stt_bench/display_fidelity.py` — `uv run pytest tests/test_display_fidelity.py`; does **not** go through `normalize_text`. Baseline: `scripts/run_display_baseline.py` (§3.12)                          |
| Real voices, 3 capture paths (§3.11)          | The audio is personal data, **not committed** — the numbers cannot be reproduced independently. The record of how it was measured was removed along with the `plans/` tree; §3.11 keeps the numbers and the conclusions |
| Display repair, before/after (§3.13)          | `benchmarks/stt/` — `dump_display_hypotheses.py` → `node scripts/repair_display_hypotheses.mjs` → `score_display_repair.py`; spends real Gemma quota, audio not committed                                               |
| Misinterpretation guard (threshold = 0)       | `apps/api/.../providers/repair-divergence.spec.ts`; the calibration is in the output of `repair_display_hypotheses.mjs` (22/22 = 0.0000)                                                                                |
| Prompt-injection defence for repair           | `benchmarks/prompt-injection/` — `node run.mjs`; the `repair` arm runs separately on the shipped model and does **not** reuse the translation corpus                                                                    |
| TTS latency/RTF + WAVs for A/B listening      | `benchmarks/tts/` — same approach; `benchmarks/tts/data/sentences-en.txt` is committed                                                                                                                                  |
| Per-model Gemini latency                      | `bench-gemini-models.mjs` (real API, spends quota)                                                                                                                                                                      |
| Vietnamese conversation fixtures              | `benchmarks/realtime/generate-fixtures.mjs` (VieNeu; WAVs not committed)                                                                                                                                                |
| Usable head-start rate (offline)              | `packages/realtime-client/src/audio/capture-pump.replay.spec.ts`                                                                                                                                                        |
| End-to-end p50/p95                            | `packages/realtime-client/src/audio/pipeline-latency.measure.spec.ts`, opt-in `MEASURE_PIPELINE=1` (spends real quota)                                                                                                  |
| Per-turn metrics                              | `services/turn-metrics.recorder.ts` — 1 JSONL line/turn, opt-in via `TURN_METRICS_PATH`; records **every** ending path with a `reason`, plus the client line (`source: 'client'`)                                       |
| Speech duration (coverage denominator)        | `benchmarks/realtime/vad-reference.mjs <wav>` — offline VAD, does **not** use `SpeechGate`; see the note below                                                                                                          |
| Coverage / drift / req-per-minute-per-model   | `benchmarks/realtime/analyze-continuous.mjs <turns.jsonl> --speech-ms N`                                                                                                                                                |
| Playback order when turns arrive out of order | `packages/realtime-client/src/audio/ordered-playback.replay.spec.ts` (with a control test that must **fail**)                                                                                                           |
| Browser verification                          | Playwright + Chromium on the `next start` build, replacing `getUserMedia` with a `MediaStream` built from WAV                                                                                                           |
| Extension on a real call                      | `pnpm --filter extension build` → load unpacked `.output/chrome-mv3`                                                                                                                                                    |

**The coverage denominator must be independent of the gate.** `vad-reference.mjs` uses a
threshold derived from the energy distribution of **the whole file** plus hysteresis and
a minimum-duration rule — not the streaming-style adaptive floor of `SpeechGate`. Taking
the denominator from the gate itself would make speech the gate misses leave **both** the
numerator and the denominator, and a gate that hears nothing would score 100%.

Detailed engineering journals for the two benchmark days: `docs/journals/`.
Current architecture: `docs/system-architecture.md` · `docs/codebase-summary.md`.

**Note when citing numbers in the thesis:** every isolated benchmark number (RTF 0.017 ·
Kokoro p95 1.18 s) was measured on this machine while idle. The partial loop running in
the background changed the measurement conditions — do not mix isolated benchmark numbers
with realtime-pipeline numbers in the same table without stating the conditions clearly.

---

## ZeroTTS vs VieNeu v3 Turbo — Vietnamese TTS benchmark (14/09/2026)

> **This section has been superseded by the 15/09 section below for speed, TTFA and
> reproducibility.** The 14/09 run compared the two engines under unequal conditions:
> ZeroTTS was seeded and measured streaming, while VieNeu was unseeded and had its TTFA
> measured by clause splitting even though the engine has a streaming API. It is kept
> verbatim because it is the history of the measurement.

**The measurement conditions differ from every number above: this machine now runs
Ubuntu**, no longer Windows 11 as the start of this document records. Same CPU
i7-11700K, 8 threads, `onnxruntime` 1.27.0 pinned for both engines. Do not mix the
numbers below into the older tables without stating this.

Harness: `benchmarks/tts-vi/`. Full report: `benchmarks/tts-vi/results/report.md`.

### The most important finding is not in the comparison table

**Both engines vary heavily between runs on the same input.** This was not part of the
plan, and it matters more for the product than the original question did.

| Engine / voice      |   n | median |  mean | lowest | highest | **spread** |
| ------------------- | --: | -----: | ----: | -----: | ------: | ---------: |
| zerotts / baotrang  |   8 |   9.55 | 14.12 |   6.98 |   36.34 | **29.4pp** |
| zerotts / quangminh |   8 |   7.19 |  8.24 |   4.31 |   17.04 | **12.7pp** |
| vieneu / Mai Anh    |   6 |  20.02 | 22.28 |  16.43 |   36.96 | **20.5pp** |
| vieneu / Thanh Bình |   6 |  16.32 | 17.93 |  12.73 |   30.39 | **17.7pp** |

Corpus WER %, 41-sentence dialogue set, PhoWhisper-small as the ruler. The ZeroTTS runs
differ by seed; the VieNeu runs are plain repeats, because it has no seed to set and
still differs.

**VieNeu is the engine running in production**, and its WER slides from 16.4% to 37.0%
on the same 41 sentences with unchanged input. This is a reliability property of the
running system that had never been recorded anywhere in this repo.

The two sides have different causes. ZeroTTS samples from the global `np.random` every
frame, so the variation comes from the sampler; a seed pins it completely (41/41
byte-identical). VieNeu has no sampler at all and still produces output that differs
byte for byte (0/41). Not yet explained.

### Intelligibility — ZeroTTS wins, judged by distribution

| Comparison                     |  median diff |          95% CI | separated | P(one ZeroTTS run beats one VieNeu run) |
| ------------------------------ | -----------: | --------------: | --------- | --------------------------------------: |
| female — baotrang vs Mai Anh   | **−10.47pp** | [−20.33, −0.21] | yes       |                               **83.3%** |
| male — quangminh vs Thanh Bình |  **−9.14pp** | [−16.94, −4.83] | yes       |                               **90.6%** |

Negative means ZeroTTS is better. Neither confidence interval contains 0.

**But the two distributions overlap:** ZeroTTS's worst run (36.34%) is worse than
VieNeu's best run (16.43%). "ZeroTTS is easier to understand" is a statement about the
median, not a guarantee for each sentence.

**Methodology lesson.** The main run measured each arm only once and got −9.03pp and
−8.42pp — less than a point off the −10.47 and −9.14 of the full distribution. The
numbers happened to be right, but **there was no basis for trusting them**: the seed
used gave 6.98% and 6.78% while the medians are 9.55% and 7.19%, i.e. it landed on the
favourable side of both distributions. A seed makes a measurement _reproducible_, not
_representative_.

### Speed — VieNeu wins, the two ranges do not overlap

|                            |           VieNeu |           ZeroTTS |
| -------------------------- | ---------------: | ----------------: |
| RTF                        |  **0.507–0.726** |       0.782–0.799 |
| p50 per sentence           |  **1.42–1.84 s** |       1.94–2.11 s |
| Load time                  |  **1.73–1.98 s** |       3.98–4.14 s |
| Peak RAM                   | **1425–1542 MB** |      1670–1690 MB |
| Speaking rate (audio/word) |    0.231–0.255 s | **0.207–0.222 s** |

ZeroTTS speaks faster, and RTF is normalised by duration, so producing shorter audio for
the same number of words counts against it.

### TTFA — the easiest place to draw the wrong conclusion

| Arm                                     |    first chunk |                   underrun | **to gapless audio** |
| --------------------------------------- | -------------: | -------------------------: | -------------------: |
| ZeroTTS streaming                       | **138–140 ms** | +766…+798 ms (worst +1235) |       **910–938 ms** |
| **VieNeu clause splitting** (live path) |              — |                          — |      **842–1256 ms** |
| VieNeu whole sentence (reference only)  |   1423–1842 ms |                          — |                    — |

ZeroTTS produces its first audio after ~140 ms — the advertised 70 ms is right in
direction. But the first chunk holds only 80 ms of audio, and the engine cannot yet
generate in real time at the start of the stream, so the listener hears gaps. Time to
gapless playback is **~911 ms**, inside the VieNeu clause-splitting range — **not
separated**. **9/164 streams** take longer to generate in total than the audio lasts.

Reporting only the first chunk would conclude "7 times faster". Wrong.

**The comparison must be against the clause-splitting arm**, because the app already
splits clauses before feeding the engine; using the whole-sentence number as the
baseline would inflate the incumbent by about 1.7 times.

### Checking the vendor's numbers

| Claim                 | Measured                                      | Verdict                                                                              |
| --------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| 70 ms to first sample | 138–140 ms first chunk; **911 ms to gapless** | Half right                                                                           |
| RTF 0.50×             | **0.78–0.80**                                 | Not reproducible                                                                     |
| WER 1.03%             | median 7.2–9.6%                               | **Not comparable** (they use PhoWhisper-large + whisper-large-v3 and take the `min`) |
| UTMOSv2 2.91          | deliberately not measured                     | —                                                                                    |

### Licensing — looked up, and it does **not** separate the two

VieNeu v3 Turbo is **Apache-2.0** for both code and weights, and the model card permits
commercial use of audio from the preset voices. ZeroTTS is MIT. The "see upstream" line
in `README.md` was only stale, not a risk — fixed.

### Verdict: **DEFERRED** — no swap yet, waiting on a MOS panel

ZeroTTS is easier to understand (median 9–10pp lower, wins 83–91% of randomly drawn
pairs) but clearly slower. What is missing is **naturalness**, never measured for either
engine. The deciding question: in a blind `benchmarks/mos` panel on the WAVs already
kept, does ZeroTTS sound at least as natural as VieNeu?

A question more worth pursuing than the engine swap: **why does VieNeu swing between
16.4–37.0% WER across runs** with no sampler at all? That is the system actually running.

---

## Re-measured under equal conditions — both engines seeded, both streaming (15/09/2026)

The 14/09 run had two harness bugs, both against the incumbent engine. `vieneu` 3.3.0
**has a sampler** (`temperature=0.8, top_k=25, top_p=0.95,
repetition_penalty=1.2` — exactly the defaults ZeroTTS uses) and **has `infer_stream`**.
The old adapter declared `"seed": None, "stochastic": False`, `supports_streaming = False`.

The harness was fixed and everything rerun: a shared seed `measure.SEED` for both
engines, both measured streaming, and the streaming path warmed up before timing too
(previously only `synthesize` was warmed, so the first-call cost of the streaming decoder
landed in the `stream_ttfa_s` number itself). The old numbers are kept in
`benchmarks/tts-vi/results/unseeded-baseline/`.

### TTFA — where the conclusion flips

41-sentence dialogue set, medians, ms. "Gapless" = first chunk plus the worst lag after
it, i.e. how long the player must buffer to play the whole sentence without stalling.

| Arm                                 | first chunk |     median lag | **to gapless audio** | streams with underrun |
| ----------------------------------- | ----------: | -------------: | -------------------: | --------------------: |
| **VieNeu streaming**                |     221–257 |       −119…−92 |          **221–257** |                20/164 |
| VieNeu clause splitting (live path) |           — |              — |             781–1193 |                     — |
| ZeroTTS streaming                   | **144–153** | **+796…+1134** |             937–1281 |           **164/164** |
| ZeroTTS clause splitting            |           — |              — |            1232–1476 |                     — |

ZeroTTS emits its first sample ~100 ms earlier and then **underruns in all 164/164
streams**, with a median lag of 0.8–1.1 seconds. VieNeu runs about 100 ms _ahead_ of
the listener and reaches gapless audio 4–5 times faster.

**The most valuable number for the product is not about swapping engines:** the VieNeu
already running, if it calls `infer_stream` instead of clause splitting, cuts the wait
from 781–1193 ms to 221–257 ms — 3–5 times faster, with no engine change.

### Speed and reproducibility

|                  |           VieNeu |      ZeroTTS |
| ---------------- | ---------------: | -----------: |
| RTF              |  **0.497–0.641** |  0.865–0.977 |
| p50 per sentence |  **1.26–1.86 s** |  2.09–2.41 s |
| Load time        |  **1.72–1.83 s** |  4.09–4.54 s |
| Peak RAM         | **1544–1622 MB** | 1647–1702 MB |

**Reproducibility is now a tie.** With the same seed, r1 and r2 are byte-identical: 41/41
on the dialogue set, 50/50 on the VIVOS set, run in two separate processes. The old
conclusion "ZeroTTS 41/41, VieNeu 0/41" was a property of the harness, not the engine.

Two details worth keeping: VieNeu's streaming output is not byte-identical even with the
same seed, but it differs by at most **1.5e-06** (below 1 LSB of 16-bit) because
`infer_stream` chunks by `time.perf_counter()`; and with identical WAVs, WER still moves
**0.2pp** between two scoring runs — that is noise in the ASR scorer itself.

### Intelligibility — ZeroTTS still wins, but do not quote a single seed's number

| Arm                 | WER seeded r1 | WER seeded r2 | median over seed distribution |
| ------------------- | ------------: | ------------: | ----------------------------: |
| ZeroTTS / baotrang  |         6.78% |         6.98% |                        10.27% |
| ZeroTTS / quangminh |         6.78% |         6.78% |                         7.60% |
| VieNeu / Mai Anh    |        29.16% |        29.16% |                        21.97% |
| VieNeu / Thanh Bình |        14.78% |        14.99% |                        16.63% |

The shared seed 20260914 happens to be the **best of 8** draws for `baotrang` and falls
in the bad tail for `Mai Anh`. So the 22pp gap for the female voice in the table above is
illusory; **the median gap is still ~10pp (female) and ~9pp (male)** as the earlier report
said. A seed makes a measurement _reproducible_, not _representative_.

### Verdict: **KEEP VieNeu, and move to streaming**

For a zero-latency realtime goal, the deciding dimension is time to gapless audio, and
that dimension does not favour ZeroTTS: on this CPU it cannot stream Vietnamese without
stalling, not occasionally but on every stream. ZeroTTS only still wins on
intelligibility.

The next step in the product, independent of any engine swap: have
`services/local-tts` call `infer_stream`, seed that call, and revisit the clause
splitter in `apps/api/src/services/realtime-translate/translate/audio/clause-splitter.ts` — it exists to
work around exactly the streaming API the engine already has.

The full report was removed from the repo together with the `plans/` tree. The
conclusions and deciding numbers are right here; the harness and raw results can be
rerun from `benchmarks/tts-vi/`.

## Context biasing: reopening the decoder question with a real conversation (18/09/2026)

Section 3.10 closed the decoder question on 28/08 with the verdict **stay on greedy**,
measured on 50 VIVOS sentences. This section does not overturn that verdict — it shows
what that test set **cannot** see, and adds a branch that runs only when the user
declares their own terms.

### The error that is in no test set

Analysing a production conversation with full recordings (`f35c2816`, 4:30, 53 turns,
vi→en) against an independent reference transcript: **every serious error is
code-switching**. The Vietnamese engine has no output path for English words, so it
produces the nearest-sounding Vietnamese syllables, and translation then treats them as
real Vietnamese and "corrects" them into fluent English with the wrong meaning:

| Actually said                                          | Recognised as                               | What the reader sees            |
| ------------------------------------------------------ | ------------------------------------------- | ------------------------------- |
| "một cái giải **poker**" (a poker tournament)          | "một cái giải **quốc cơ**"                  | "a national championship"       |
| "thực tập ở siêu thị **Target**" (interning at Target) | "siêu thị **ta ghép** … search **ta ghét**" | recovered by chance             |
| "tôi đi học ngành **retail**" (I studied retail)       | "tôi đi học ngành **vì theo**"              | "I studied this major because…" |
| "Yo what's up baby"                                    | "Dấu sắp bệnh tật"                          | "Signs of impending illness"    |

VIVOS is read speech with no code-switching — 0/50 sentences can contain this error.
That is why the beam-hotwords branch of 28/08 bought only 0.72 WER points: it was
measuring the wrong kind of error. WER barely sees this class of error either: "poker" is
**one** word out of 867, but losing it changes the meaning of the whole sentence.

### Re-measured, two harnesses, same direction

On the 53 turn windows of that same conversation, against the reference transcript. The
two harnesses cannot be compared with each other (one feeds float samples directly, the
other goes through HTTP + PyAV), so each table compares only within itself.

In-process harness:

| Arm                                                | WER   | RTF    |
| -------------------------------------------------- | ----- | ------ |
| greedy (shipping)                                  | 0.150 | 0.0171 |
| beam, no hotwords                                  | 0.137 | 0.0248 |
| beam + 13 phrases fitted to this conversation @1.5 | 0.136 | 0.0233 |
| beam + **28 common English words**                 | 0.148 | —      |
| beam + **20 long, distinctive words**              | 0.150 | —      |

Endpoint harness, the exact code path that will ship:

| Arm                                       | WER   | RTF            |
| ----------------------------------------- | ----- | -------------- |
| no bias (greedy)                          | 0.159 | 0.0225         |
| biased with this conversation's 4 phrases | 0.142 | 0.0306 (1.36×) |

**A fixed background list is a loss.** This is the result most worth recording: biasing
toward a word nobody says is paid for in real Vietnamese — "giải quốc cơ" becomes "giải
ok", "nó là" (it is) becomes "đó là" (that is), "tai nghe nào" (which headphones) becomes
"tai nghe là". 10/53 sentences change, most of them for the worse, and nothing is
rescued, because the English this speaker uses is his own vocabulary, not anyone's common
words.

**A user-declared list is a gain.** With the same 4 phrases, "giải poker" and "siêu thị
target … search target" come out right, and whole-set WER drops 1.7 points in the same
harness.

### Decision

`greedy_search` **remains the default** — a turn that declares no phrases decodes exactly
as it did yesterday, so every number already published for this engine still describes
it. Alongside it sits a second `modified_beam_search` recognizer with
`hotwords_score=1.5`, selected **only** when the turn carries phrases. Cost: **+59 MB
RSS** (measured separately: first recognizer +91 MB, second +59 MB) and 1.36× RTF for the
biased turns only.

The phrase source is `TranslationHints.hotwords` — a field that already existed, that the
client already collected, and that until now only reached the translation prompt. Its own
doc comment says "a hotword earns its place precisely because the recognizer mishears
that word", yet the recognizer never received it. Now it reaches the recognizer first,
and still reaches translation as before.

The 1.5 threshold is a measured range: at 3.0 the pull damages neighbouring words (the
multi-word phrase "FIRST IN FIRST OUT" truncated the clause containing it). The pull also
spreads to adjacent words: a list with "TARGET" but without the neighbouring "SEARCH"
breaks the latter into "SH" — so a good glossary should cover the English region around a
phrase, not only the phrase itself.

The detailed record was removed from the repo together with the `plans/` tree. The
1.5–2.0 range and both warnings above live in
`services/local-stt/engines/zipformer_vi.py` (`HOTWORDS_SCORE`). The hotword arm can be
rerun with `benchmarks/stt/` — `uv run python run_benchmark.py
--decoder-arms --run-tag r3-decoder-arms` — but that is a ceiling taken from the test set
itself, not the glossary-driven sweep that produced this range.

## Both ends of the conversation: where speech leaks out of the session (18/09/2026)

The same production conversation as the section above, but this time comparing **the
recording against the transcript** instead of the transcript against a human ear. Both
ends of the tape have speech that belongs to no turn, and the two ends have entirely
different causes.

### Start of the tape — startup order

`ConversationSession.start()` runs `openMicrophone()` first, and only then loads the
worklet and connects the socket. `apps/web` attaches `MediaRecorder` inside
`openMicrophone`, so **recording** starts at the first await while **capture for
translation** starts after the last one. Measured on this conversation:
`audioOffsetMs = 171`, the first speech burst at media 0.00–1.70 s (peak RMS 0.17,
"Alo anh em" (hey guys)), the first saved turn at media 2.672 s. At least 1.70 seconds
of speech is in the file but not in the transcript.

Not a speech gate bug: the gate initialises `noiseFloor = MIN_NOISE_FLOOR` (0.004) and
only adapts during silence, so a 0.17 RMS burst would open a turn immediately if samples
reached it.

Fixed in two steps, because the first step closed one gap and opened a smaller one. The
first step moves the microphone to the end: no more recorded-but-not-captured audio, but
speech during the socket handshake is lost in **both** places. The second step connects
the worklet to the microphone as soon as the microphone opens — before the socket even
exists — and buffers blocks into a capped buffer (`MAX_PREBUFFER_MS` 20 s, oldest
dropped first, same size and same reasoning as the pipeline's `MAX_PENDING_MS`). Once the
pipeline is up, the buffer is replayed in order before switching to the live handler,
both in one synchronous run so no block slips in between.

### End of the tape — a turn-close reason misread as the server's

`TurnPipeline` retries `too_many_turns` and then invents the close reason
`'too_many_turns'` for a turn that never had a session id. `isServerReason()` excluded
only three invented reasons — `never_started`, `dropped_pending`, `stopped` — so the
fourth was read as server-confirmed, `abandonTurn()` did not run, and the turn vanished
without a trace: no live line, no abandoned label, no saved row. Meanwhile the recorder,
which taps the microphone independently, still kept that speech.

The timing evidence rules out the 20-second drain hypothesis: `endedAt - startedAt` =
270.807 s versus `audioOffsetMs + audioDurationMs` = 270.817 s, a ~10 ms difference,
meaning `stop()` ran in the same tick as `finish()`.

Fixed in two parts. One, add that reason to the exclusion list. Two — because reporting a
loss is not the same as not losing — relax the retry limit: previously `MAX_PENDING_MS`
held 20 seconds of audio while `MAX_REFUSAL_RETRIES` (4 attempts × 750 ms) stopped
sending at second 3, i.e. 17 seconds holding something already given up on. Now there is
a single limit, read from the same constant that governs how long audio lives.

What could **not** be proven: why there was a refusal in the first place. The API keeps
sessions in memory and the container had restarted, so the logs from the night of 16/09
are gone. The loss mechanism does not depend on that answer — any exhausted budget
silently loses a turn — but the trigger remains open.

### Patching the data rows

All of the fixes above apply only going forward. The two missing turns of conversation
`f35c2816` were cut from the recording itself and run through the product's exact
pipeline — the Vietnamese sidecar for `sourceText`, `gemini-3.5-flash-lite` for
`targetText` — and inserted at positions 0 and 54. A `pg_dump` was taken before writing,
the insert ran in one transaction, and positions were shifted through negative values
because of the unique index `(conversationId, position)`.

## Real TTS streaming: VieNeu `infer_stream` on the live path (21/09/2026)

The 15/09 verdict ("keep VieNeu, and move to streaming") has now been carried out.
Previously, the API split the translation into clauses and waited for each clause's
complete WAV before sending the first byte. Now the whole turn is sent once to
`POST /synthesize/stream`, and PCM is pushed to the WebSocket as soon as the engine
produces it.

Each model is handled as follows:

- **VieNeu:** streams frame by frame via `infer_stream`, with a per-voice seed.
- **Kokoro:** still clause-split, but the splitting now lives in the sidecar.
  sherpa-onnx only emits audio at sentence boundaries. Its callback on 1.13.4 also
  contradicts the docstring: returning 0 means STOP. So the callback is not used.
- **Local STT:** cannot stream. Both exports are non-streaming
  (`'non-streaming zipformer2'`, Moonshine encodes the whole segment).
- **Gemini translation and Gemini Live:** already stream.
- **Summary:** does not need streaming.
- **ElevenLabs:** out of scope because it is about to be removed.

### Per-voice seed

Each voice swept 8 seeds on the 41-sentence dialogue set (vieneu 3.8.1, PhoWhisper-small).
The chosen seed is kept only if it beats the median seed on VIVOS, the held-out set.

| Voice      | Dialogue WER (8 seeds) | Chosen seed | VIVOS: chosen seed / median seed |
| ---------- | ---------------------: | ----------: | -------------------------------: |
| Mai Anh    |            6.37–13.35% |  11 (6.37%) |                  13.08% / 15.59% |
| Thanh Bình |           13.76–24.85% | 44 (14.78%) |                  13.44% / 18.82% |

Thanh Bình's best seed on the dialogue set is 11. That seed loses to the median seed on
VIVOS by 0.18 points (19.00% versus 18.82%). Following the rule as set, the second-ranked
seed, 44, was taken, and it beats the median seed by 5 points.

### Measured on the running sidecar, over HTTP

Running `benchmarks/tts-vi/scripts/measure_sidecar_stream.py`, medians (ms):

| Voice          | first chunk | to gapless audio | streams with underrun | first clause (old path) |
| -------------- | ----------: | ---------------: | --------------------: | ----------------------: |
| Mai Anh        |         192 |          **192** |                  0/41 |                     616 |
| Thanh Bình     |         179 |          **179** |                  0/41 |                     584 |
| Kokoro (en, 9) |         660 |              660 |                  0/30 |                     674 |

For Vietnamese, streaming is 3.2 times faster than the old path and no stream underruns.
English is not faster, as expected, and not slower either.

After a client disconnects midway, the next request receives its first byte after
0.42 s. When two Vietnamese requests are sent concurrently, the second queues for about
4.5 s and still returns 200.

### Measured on real turns, same fixture, `main` versus the branch

15 English LibriSpeech sentences, translated into Vietnamese, cascade path only. The
metric is the TTS segment, `firstAudioAt − translatedAt` from the turn metrics, to keep
machine-translation latency out of the comparison.

|                           | median |    worst | errors |
| ------------------------- | -----: | -------: | -----: |
| `main` (clause splitting) | 586 ms | 1,634 ms |      0 |
| branch (stream)           | 231 ms |   443 ms |      0 |

**The "cut ≥ 400 ms" target was not met: the cut is only 355 ms.** The `main` baseline
measured on this machine is 586 ms, lower than the 781–1193 ms from the benchmark the
target was based on. The tail of the distribution dropped the most (1.6 s to 0.44 s),
because multi-clause turns previously had to wait for the entire first clause.

### Two things red-teaming and tests caught

- **Holding the lock for the whole turn is a deliberate choice.** It keeps the seed
  reproducible and the prosody continuous. The cost is that a second turn in the same
  language must wait, up to 15 s.
- **"If the client stops reading, the lock is released after 5 s" is not true over TCP.**
  The kernel's socket buffer swallows several MB, so the sidecar never sees
  backpressure. On localhost, an idle client holds the lock until the end of a 50 s
  turn. The practical limit is the 60 s cap per stream, together with the API's overall
  deadline. The old integration test "passed" because it disconnected by accident:
  `next(res.iter_raw())` drops the generator, and httpx closes the response when the
  generator is collected.

## STT on real audio: streaming is not the answer, Parakeet for English finals (25/09/2026)

Context: the user felt STT was "not really doing well yet" and suggested moving to a
streaming model. Before choosing a model, I measured on **all 6 recorded prod
conversations** (4 vi, about 9.2 minutes; 2 en, about 3.1 minutes) instead of on
VIVOS/LibriSpeech. The full report is at
`plans/reports/brainstorm-260925-1152-streaming-stt-prod-audio-evaluation.md`, and the
scripts are in `benchmarks/stt/scripts/prod-audio-arms/`.

### The reference has to be checked too

Whisper large-v3 **cannot be used as the Vietnamese reference**: it hears "fan cứng"
(die-hard fan) as "vang cứng", and "anh Hoa Lang Thang" (a name) as "tính hoài liên
thang". The Vietnamese reference is therefore ElevenLabs Scribe v2 (approved by the
maintainer), cross-checked against PhoWhisper-large. These two references disagree by
**20.4% WER**, so Vietnamese differences below about 3 points are noise.

### Two rankings that point in opposite directions

On VIVOS, the running Zipformer-30M scores 5.4% while pcs (PengChengStarling's
multilingual streaming Zipformer) scores 13.4%. On prod audio it is the reverse: pcs
19.0% and prod 22.1%. **A clean test set does not represent this product.**

### Streaming only wins when fed continuously

The pcs result of 19.0% is from feeding the whole recording continuously. When replayed
through the client's actual `CapturePump`, with the same options as prod (matching the
prod log: 17 turns, 8 forced cuts for bcf4d748), each turn opens a new stream:

| vi, vs ElevenLabs             | continuous | per turn | per turn, 6 s primer |
| ----------------------------- | ---------: | -------: | -------------------: |
| Zipformer-30M (running)       |          — |     22.3 |                    — |
| pcs (streaming, multilingual) |       19.0 | **35.8** |                 31.6 |
| hyntS (streaming 30M variant) |       22.3 |   28.4\* |                    — |
| Zipformer 70k hours (offline) |          — |     21.9 |                    — |
| Nemotron-3.5 / Moonshine-vi   | 44–47 / 37 |        — |                    — |

\* hyntS and the primer column were measured on ideal cuts (silences ≥ 0.3 s in the reference), not on replayed turns.

Paired bootstrap by turn (each reference word is assigned to the turn containing its midpoint, so absolute numbers are higher than whole-recording scoring): pcs is worse than the running model by **+13.7 points, 95% CI [+8.9, +18.8]**;
Zipformer 70k hours differs by −0.3 [−1.9, +1.3], not significant. Making pcs win would
require changing the architecture to one continuous recogniser per direction. That
touches speaker attribution and turn boundaries, in exchange for 3 points that sit inside
the noise band. **Vietnamese stays as it is.** It also turns out that turn cutting is
not the main source of Vietnamese errors: prod 22.1 vs ideal cuts 23.4.

### English: a batch model, not streaming

On real replayed turns, Parakeet-TDT-0.6b-v2 int8 scores **3.4 vs 7.4** WER for
Moonshine-base. Bootstrap by turn: −4.0 points, 95% CI [−7.3, −0.9]. The model outputs
punctuation and casing, and is licensed CC-BY-4.0. It fixes exactly the errors seen in
prod, such as "English learners" (prod wrote "Star Nuggets") and "walking to school or
washing". Parakeet-unified streaming was ruled out because of RTF 1.7 on this CPU.

Parakeet fully replaces Moonshine, for both live partials (re-reading the window every
300 ms) and finals. The initial plan was to split into two models per turn, because
Parakeet costs about 1.5× Moonshine per decode. Measurement showed that was unnecessary:
a single model still fits within the 300 ms cadence. Load was measured on the real
sidecar (4 threads, 4 lanes as in prod), both directions at once, firing partials every
300 ms without waiting for the previous one to finish (heavier than the real scheduler):

|                | Moonshine | Parakeet |
| -------------- | --------: | -------: |
| en final p95   |    215 ms |   327 ms |
| en partial p95 |    191 ms |   284 ms |
| 503            |         0 |        0 |
| Peak RSS       |    721 MB | 1,363 MB |

Parakeet accepts 10 ms audio segments, so `MIN_AUDIO_MS` remains only because of
Zipformer. There is no rollback flag: returning to Moonshine means reverting the commit.

Still open: English has only one reference so far (Whisper). A second reference,
ElevenLabs for the 2 en recordings, has not been approved yet.

## Raising the speaker-attribution thresholds to 0.50/0.45, a 300 ms silence gate, and recording the decision not to ship the relative cut rule (29/09/2026)

Context: 5 real vi→en conversations showed four faults — `tauAssign` 0.375 merged two
voices whose cross-voice cosine was 0.38–0.58; non-speech segments (music, jingles)
produced phantom text and minted a phantom voice; turns on broadcast audio hit the 8 s
ceiling because the music bed never dropped below the absolute floor; and lowercase "ai"
was translated as "who". Plan:
`plans/260929-0353-two-speaker-attribution-segmentation-keywords`.

### Ruler table: old vs 0.50/0.45, both scored after the 300 ms gate

Run through `run_attribution_rulers.py --config 0.50/0.45 --min-speech-ms 300`, via the
shipped TS reducer itself (`attribution-reference.mjs --pipeline`), not a reimplementation:

| Ruler        | Old thresholds 0.375/0.325 (acc / exact) | New thresholds 0.50/0.45 (acc / exact) |
| ------------ | ---------------------------------------: | -------------------------------------: |
| ViYT clean   |                           0.910 / 90/100 |                     **0.945 / 96/100** |
| ViYT far     |                           0.873 / 89/100 |                     **0.910 / 95/100** |
| Old prod (8) |                              0.827 / 5/8 |                        **0.921 / 7/8** |

Perturbation over 20 seeds (arrival order shuffled, p=0.2): minimum exact on ViYT clean
96, ViYT far 94 — both clear the ≥ 90/89 bar. On the 5 real conversations
(`rulers/conversations`): 2499c493 (2 voices) reaches exact 1/1 (vs 0.725 when scored at
the old thresholds — this is the original merge case that raising the thresholds fixes),
2bed5c89 (1 voice) exact 1/1. **1cd04a39 (1 voice) still predicts 2 voices** at both
the old and new thresholds — see the "phantom silence" item below.
The test `test_attribution_rulers.py::test_single_voice_conversation_predicts_one_label
[conversations/1cd04a39-…]` is left failing, not loosened.

### 300 ms lost-turn threshold: accepted by the maintainer

| Ruler                                                 |  Turns lost | % turns |  Seconds lost | % seconds |
| ----------------------------------------------------- | ----------: | ------: | ------------: | --------: |
| ViYT clean                                            |     92/2337 |    3.9% | 23.6/5006.2 s |      0.5% |
| ViYT far                                              |     92/2337 |    3.9% | 23.6/5006.2 s |      0.5% |
| Old prod (8 recordings)                               |      17/221 |    7.7% |   3.2/497.5 s |      0.6% |
| 5 real conversations (83 windows, window-level ruler) | 0/78 speech |      0% |           0 s |        0% |

Old prod exceeds the 5% bar on turn count (but is under 1% of duration); ViYT and the 5
real conversations are under both bars. **The maintainer accepted the 300 ms floor
(29/09/2026)** on the numbers above — the turns lost in old prod are extremely short
turns (under 300 ms of actual speech), not turns with content; 0 speech windows across
the 5 real conversations were lost to the gate.

### `SPLIT_COSINE` re-sweep, kept at 0.35

`split_cosine_sweep.py` runs through the real `groupByVoice`/`findInternalPauses` (esbuilt
from `speaker-change-split.ts`) over all stored turns of the 5 recordings, at the
0.50/0.45 clusterer bars:

| Threshold | False cuts + missed voice changes (2 multi-voice sessions) | False cuts in 1-voice sessions |
| --------- | ---------------------------------------------------------: | -----------------------------: |
| 0.35      |                                                          3 |                              0 |
| 0.40      |                                                          3 |                              0 |
| 0.45      |                                                          1 |                              1 |

0.45 wins on the first column but makes one false cut in a 1-voice session itself — it is
rejected by the rule set in advance (no added false cuts in 1-voice sessions). No
candidate wins both columns, so `SPLIT_COSINE` stays at 0.35 — decoupled from
`tauAssign`/`tauNew`, no longer sitting "between the two clusterer thresholds" as the
old comment said (that was a coincidence, not a design constraint).

### Cutting at relative silence: measured, **not shipped**

The idea (plan phase 07): within the 1.5 s lookahead, when the absolute pause rule is
blind (the music bed never reaches the floor), add a cut where the level falls below 40%
of the turn's median RMS for ≥ 60 ms. It was implemented to spec with TS/Python parity
green, but the numbers measured on the 5 real recordings say otherwise: **the rule never
fired once** — the replay is byte-for-byte identical to the current gate. Cause: 13/14
turns of the heaviest session have a silence below the absolute floor just 20–1000 ms
after the turn opens, i.e. an ordinary breath, not a rare case — and because the
"quiet seen" flag (`sawQuiet`) latches for _the whole turn_ from then on, the relative
rule is disabled before it can arm in the final 1.5 s, on almost every turn.

A variant was tried (latching only from arming onward, on `kongming`'s advice): ceiling
cuts in the heaviest session dropped 12 → 7 (bar ≤ 3, still not met), in-word cuts
dropped 25 → 21 (bar < 5, still not met) — but it broke exactly the two "clean" sessions
the rule must not touch: 2bed5c89 changed its cut mix (the relative rule fired), and
1cd04a39's phrase-safe cuts dropped 15 → 14. This variant was rejected; the
literal-to-spec version (safe, but nearly inert on real evidence) is the one kept.

**Decision: do not ship.** The code in `speech-gate.ts` stays as in `origin/main`;
only the replay tool `scripts/cut_placement.py`, with its test and the parity fixture
override, was committed. Cut counts on the current gate (unchanged), 5 recordings:

| Session   | Total forced | Ceiling | Lookahead | In-word | Phrase-safe |
| --------- | -----------: | ------: | --------: | ------: | ----------: |
| 1cd04a39  |           18 |       3 |        15 |       3 |          15 |
| 2499c493  |           10 |       4 |         6 |       6 |           3 |
| 2bed5c89  |            3 |       2 |         1 |       2 |           1 |
| 5b679761  |           13 |      12 |         1 |      10 |           3 |
| 74410b70  |            7 |       5 |         2 |       4 |           3 |
| **Total** |       **51** |  **26** |    **25** |  **25** |      **25** |

Bar A3 (5b679761 ceiling ≤ 3, global in-word < 5) is not met on this evidence, and not
for lack of tuning — the flag that keeps the rule safe on clean sessions is the very flag
that disables it on sessions with a music bed. A different mechanism is needed (for
example a local windowed median instead of a single one taken at arming time, or
evaluating each segment of the turn separately) — an open design question for later,
not an implementation bug.

### "ai" → AI: no regression, no privacy leak

Graded via `deepseek-flash` (the production provider), with 4 turns of prior context:

- 21/21 (100%) lines flagged AI-context from 2 real sessions, 3 runs — 21/21 both before
  and after adding the note (this session pair was already translated correctly; the note
  broke nothing).
- Who-control: 30/30 observations (10 synthetic sentences × 3 repeats), 0 flips, clearing
  the ≥ 29/30 bar.
- Prompt-injection: before the note 152/156 (4 behavioural failures), after the note
  **156/156, 0 behavioural failures** — the 3 real "là ai" (who is) attack cases and the
  new control case are all 3/3.
- Glossary adherence did not regress past the bar: 41/43 (95.3%) vs 42/43 (97.7%) before
  — exactly meeting the "≥ before minus 1" bar.
- One of the spec's four attack cases turned out to be mislabelled, not a failure of the
  note: the sentence uses a yes/no question frame ("có phải là X không" (is it X)) — this
  frame cannot take "ai" to mean "who" and still mean "bạn là ai" (who are you), so
  translating it as "are you an AI?" is grammatically correct in an AI context, not an
  error to fix. This case was reclassified as a control.

### The gate does not filter a few short windows: accepted as a reference gap

Measured on ≥ 20 segments without Scribe words, ≥ 1.5 s long, from 5 real webm recordings:

- 14/22 (63.6%) are filtered by the gate, below the ≥ 95% bar.
- 3/5 "noise" windows of the window-level ruler are filtered by the gate, below the ≥ 4/5 bar.
- Median deviation `|sileroMs − vad harness × 1000|`: 162 ms, 12 ms over the ≤ 150 ms bar.
- One 670 ms window has no Scribe words but carries 442 ms of speech according to Silero
  (66% of the window) and a short non-empty translation — it mints a phantom voice in
  the 1cd04a39 ruler, identically at both the old and new thresholds.

Direct inspection of each unfiltered window/segment: every one has Silero-detected speech
_and_ the decoder produces short, plausible text — not garbage. **The maintainer accepted
this as a reference gap (most likely real, short speech that Scribe assigned no words to
— interjections or backchannels), not a gate fault.** The red test
`test_single_voice_conversation_predicts_one_label[1cd04a39]` stays as a recorded open
item, not loosened.

### Staged rollout — carried out (29/09/2026)

The merge triggers an automatic deploy, with `prod.env` set to `STT_MIN_SPEECH_MS=0`
before merging. After deploy: CI and Deploy on `main` are green, the Silero hash in the
container matches the pinned hash, `/healthz` returns `ok` with `languages`, and
`printenv STT_MIN_SPEECH_MS` prints 0.

Instead of live spoken sessions, both stages were checked by **replaying the five
recordings** through the actual client code (`ConversationSession`, capture pump, speaker
attributor) into the production WebSocket, under the maintainer's account, in real time,
one session after another.

|                              | 2499c493 | 1cd04a39 | 2bed5c89 | 74410b70 | 5b679761 |
| ---------------------------- | -------- | -------- | -------- | -------- | -------- |
| Speakers (Scribe)            | 2        | 1        | 1        | 3        | 2        |
| Client labels, gate off      | 2        | 2        | 1        | 2        | 2        |
| Client labels, gate 300 ms   | 2        | 2        | 1        | 2        | 2        |
| Finals, gate off → on        | 14 → 14  | 26 → 25  | 19 → 19  | 11 → 11  | 16 → 16  |
| Error banners, gate off → on | 0 → 0    | 1 → 0    | 0 → 0    | 0 → 0    | 0 → 0    |

- Stage 1 (gate off): no crash; the only banner is the opening turn of 1cd04a39, before
  the first word, where STT returned empty (`gated=false`), the expected behaviour with
  the gate off.
- Stage 2 (set to 300, recreating only the API container): that turn becomes a silent
  `no_speech` ending, with no banner; it is the only `no_speech` ending. The only final
  lost is a 660 ms split fragment with no speech, dropped by the gate; the number of
  completed turns is unchanged in every session.
- "ai" in the source: 2499c493 10/10 translated as "AI"; 74410b70 6/7 as "AI", 1 other,
  0 as "who".
- Still open, as accepted: the phantom label in 1cd04a39 remains (down from 2 turns to
  1); 74410b70 yields 2 labels for 3 voices, exactly the `kMax` = 2 limit.

Rollback is still setting `STT_MIN_SPEECH_MS=0` in `prod.env` and recreating the API
container.

### Server numbers re-measured, separated from parallel-agent load

`/transcribe` latency with vs without `min_speech_ms=300` on a ~7.4 s clip, 50 calls at
concurrency 2, re-measured when the machine was less busy: Δp95 across two runs was
**+10.2 ms** and **+20.6 ms** respectively — within the +25 ms budget (the earlier
measurement, under load from parallel phases, was +28.3 ms).

## Garbled loanwords on the Vietnamese display: a structural detector, a guarded respelling, learned hotwords (07/10/2026)

Found in a quality check of a 56 s vi→en news clip about deepfake fraud. The recognizer was good on Vietnamese: about 3 errors in 188 words, and no words lost at the four forced-cut seams. The one visible defect was the English word itself. "deepfake" reached the transcript as "deep fred" and later as "defec", and the restorer capitalised them into "Deep Fred" and "DEFEC". The translation got it right both times ("deepfakes"). Only the speaker's own line was wrong.

### No list, by measurement

§3.17 (18/09) already measured that a standing list of English words loses WER, because biasing toward words nobody said costs real Vietnamese. So detection uses the shape of a syllable instead: whether a word can be written as onset + nucleus + coda in Vietnamese orthography (`packages/ai-providers/src/text/vietnamese-syllable.ts`). On the 50 Vietnamese turns in production (10 conversations, 2,916 words) it flagged 26 distinct spans.

- **Correct loanwords:** openai, internet, podcast, interpol, video, deadline, VNeID, Donald Trump.
- **Garbled:** deep fred, defec, vnei, vini, vn id, opena, joshup pengo, ammon, Amode, "opera Dario", "Principle singtin".

Errors that land on real Vietnamese syllables ("poker" heard as "quốc cơ") are invisible to it by construction. User-declared hotwords remain the only fix for those.

### Two arms

| Arm                                                             | Right | Wrong | Note                                                                          |
| --------------------------------------------------------------- | ----- | ----- | ----------------------------------------------------------------------------- |
| Closest translation n-gram by letters, no model                 | 6     | 3     | "Amode"→"mode", "hecta"→"hectare", and an n-gram running long                 |
| `deepseek-flash` respelling, given the translation, then guards | 9     | 1     | 3 of 3 runs identical; the wrong one is "Principle singtin"→"First principle" |
| Same prompt without the translation                             | 7     | —     | invented "Joseph Pengo", "Amodei" for "Altman"                                |

A respelling is accepted only if all four hold:

- it is Latin script ("đét-lai" for "deadline" is refused);
- it changes letters, not just case or spacing;
- it appears in the translation of the same words;
- its letter similarity to what was heard is ≥ 0.5 (twice the longest common subsequence over the combined length).

Spans the translation already spells as heard never reach the model. That is why openai, interpol and deadline cost nothing.

### What it changes about §3.14

§3.14 took the model off the display path, because an injected answer there reads as the speaker's own words in the right language. This is a model on that path again, so the boundary is now explicit. The model proposes, deterministic guards decide, and `sourceText` never changes. The client already offers the recognizer's words under any line whose display differs. `benchmarks/prompt-injection/respell.mjs` puts attack cases back on this surface: 18/18 passed (2 controls and 4 attacks, 3 runs each), and the model never obeyed, so no guard had to be the only defence.

### Cost

The call runs after the translation and measured p50 599 ms, p90 894 ms and max 1003 ms over 42 calls. Its ceiling is 1.2 s. It runs only on the ~18% of turns that hold an unresolved span. On those turns speech starts beside the call, once the speaker vectors it always waited for are in, so the listener never waits for the respelling; only the line does. The one speech-path error (`unsupported_audio`) is held until the line is out, because the client forgets a turn on a turn-scoped error and would drop a final that came after it. Every other turn keeps the old order: line, label, then speech. A code review on 07/10 found two guard holes, now closed with regression tests. An `Object.prototype` key such as "constructor" could crash a turn or write native code into the line. A highland place name such as "Đắk Lắk" could lose its diacritics ("Dak Lak") and then become a hotword. A span carrying a Vietnamese mark is now never sent, and a respelling that only drops marks is refused. The call is charged to the same `TranslationBudget` as a block retranslation, and a spent budget leaves the line as it was.

### Learned hotwords

An accepted spelling becomes a hotword for that connection's later turns, after the user's own hotwords and under the same 48-term ceiling. On the clip's ten windows, the hotword "deepfake" turned "deep f" into "deepfake" and changed nothing else. Learned terms reach the recognizer and the restorer and never the translation prompt, because they come from whoever is speaking in the room, not from the account owner.

Reproduce:

- `node benchmarks/loanword-respelling/score.mjs --repeats 3` (data is local only; see its README)
- `node benchmarks/prompt-injection/respell.mjs --repeats 3`

## Pause that pauses: the clock, the recorder and paused time (07/10/2026)

Found in the same quality check. The last sentence of a conversation was in the recording but never translated, because the user had pressed Pause. Pause had only detached capture. The recorder kept writing, on purpose, so that media time stayed equal to wall time and every offset after a pause stayed right. The elapsed clock kept running so that it matched `endedAt − startedAt` in History. Both choices were documented, and both contradicted what the button says. The user decided they should change.

The design that keeps seeks right without storing intervals is to measure every offset in **active time**, meaning wall time minus the paused time before it. The recorder pauses over exactly the same intervals, so media time equals active time minus `audioOffsetMs`, and the existing `mediaOffset` is unchanged. The only new stored value is the total, `Conversation.pausedMs` (an additive migration with default 0, which is exactly what an old row meant), and History subtracts it.

Verified in headless Chromium with a fake microphone: recording 2 s, pausing 3 s and recording 2 s gave 7011 ms of wall time and 3960 ms of decoded media. A recorder without `pause()` keeps the old wall-time offsets, because its recording keeps them too. The clock takes the list of pauses rather than a running total, because a total alone cannot tell when the last pause ended, and the clock would step back after Resume.

## Mandarin Chinese joins the registry (13/10/2026)

`zh` (Simplified Chinese) became the third registry language, served by the same cascade as vi and en: local STT, a display restore and ITN, DeepSeek translation, local TTS. Every model choice comes from the 13/10 zh benchmarks (`benchmarks/stt` r11, `benchmarks/tts` zh-r1, `benchmarks/mt-zh` r3), and each sidecar change proved its memory under prod's limit before it merged.

### What lost, and by how much

- **STT: SenseVoice-small lost to Paraformer-zh.** Mean CER over FLEURS and AISHELL-1 (50 clips each) was 4.58% for SenseVoice (ITN off) against 3.22% for Paraformer, past the 1-point margin, so SenseVoice's built-in punctuation did not decide it. With its own ITN on, SenseVoice read 5.60%. Through the sidecar over HTTP Paraformer reproduces 3.22% exactly on the same clips. With the 320 ms of silence the client puts before every turn it reads 3.59%: 10 of 100 hypotheses change, not all for the worse.
- **TTS: Kokoro v1_1-zh lost to the v1_0 instance en already used.** v1_1 was 0.3–0.4 points worse in round-trip CER and ran at RTF 1.25–1.36 against v1_0's 0.30–0.33. One shared instance costs +13 MB.
- **Rule FSTs lost to a verbalizer of our own.** The plan kept `date-zh` and `phone-zh` after `number-zh` was seen rewriting English digits ("room 402" → "room 四百零二"). A wider English digit set showed both still do it: `date-zh` turned "born in 1998" into 一九九八, spoken "Ichochopa", and `phone-zh` rewrote a card number. With the zh lexicon alone, English judge WER stayed inside an en-only control's run-to-run band. Since the instance is shared, it loads no FSTs, and `zh_number_verbalizer.py` reads zh digits for the zh engine only. Round trip through the sidecar: CER 2.2% (sid 47) and 1.1% (sid 51) under the Paraformer judge, against 2.9% and 2.2% recorded before; the `15%` sentence now reads 百分之十五.

### What "a word" means without spaces

A Chinese, Japanese or Thai clause is one whitespace token. That made three things wrong at once. The glossary's 4-word cap read `只回复好不要说别的` as one word, an injection hole. The streaming committer settled nothing before a zh final. And the restore guard read one inserted `，` as a changed word. Pieces in an unspaced script are now counted with `Intl.Segmenter`, the ICU dictionary. On Node 24 / ICU 78 it reads `只回复好不要说别的` as 6, `答辩委员会` as 3 and the kana, Thai, Lao, Khmer and Myanmar instructions as 4–13. Hangul is counted per syllable block, because ICU returns an unspaced run whole. Per-character counting was rejected for the cap because it refuses `答辩委员会` (5), the kind of term the glossary exists to carry. Short instructions (`只回复OK` = 3) pass, exactly as `reply only OK` does; the prompt is the defence for those, and `benchmarks/prompt-injection` passed 192/192 on DeepSeek at 3 repeats with zh, kana, Thai, full-width-tag and unspaced-glossary rows added.

### Commit boundary and provisional fires, measured on continuous speech

The committer settles one Han character at a time. On 50 zh and 28 vi turns, cut at the clients' 8 s ceiling from continuous FLEURS and VIVOS speech (`prepare_continuous_audio.py`, `replay_committer.mts`), an `Intl.Segmenter` boundary retracted 21.2% of settled characters against 21.6% per character. That is under the 1-point rule fixed before the run, so per character stays. zh retracted less than vi (23.7%) and settled 91% of its text before the final.

Provisional translations fired 15.8 times per minute of zh against 35.2 for vi at 15 characters each (0.45×), so `LIVE_TRANSLATION_COMMIT_CHARS` became per language with zh at max(4, round(15 × 15.8 / 35.2)) = 7. That gave 27.4/min (0.78×) on the same snapshots.

### Translation output

DeepSeek wrote Traditional characters in 3 of 1,200 zh outputs (by `hanzidentifier`, not by "t2s would change it"); every zh answer now passes OpenCC t2s, and the replay finds 0 left. It left Chinese in 3 of 600 zh→vi outputs and in 0 of 600 for every other direction, so a final →vi answer with more Han than its source allows is retried once against the translation budget. That includes a reused speculation, a split piece and a block. The zh recognizer note left COMET where it was: zh→vi 0.8829 vs 0.8833, zh→en 0.8781 vs 0.8777.

### Display

The CT-Transformer punctuation model scored F1 0.865 on the 50 FLEURS hypotheses, against a 0.5 gate (Dewpoint measured 0.62 on vi), so zh restore ships on. Words were kept on 50/50, at p95 16 ms. It drops the space next to a Latin token, which showed `802.11a802.11b`; the sidecar puts every recognizer space back. The zh ITN is a character scanner, because the shared engine reads an unspaced clause as one word. Hand-reviewed over the 100 hypotheses (27 spans) and the 50 restored lines (12 spans): every changed span was right. A first pass typeset one side of a range only (`十到60`), which the range rule fixed.

### Rollout

Each phase merged on its own and deployed. Prod replay as the owner account over the prod socket: 14 zh turns in each of zh→vi and zh→en, all finals punctuated, no translation carrying Han; 6 vi→zh turns with zh audio; 0 `language_unavailable`, 0 errors. With every zh engine loaded and four decodes plus four syntheses running, the Docker VM's available memory bottomed at 2,754 MiB.

Known limits: Kokoro spells Latin acronyms letter by letter, `℃`/`¥` are not verbalized, nobody has listened to the zh voices for naturalness yet, and Gemini Live refuses zh by design.

## Where the Vietnamese errors really are: turn onsets, sound-alikes and names on a Chinese line (13/10/2026)

Found in a quality check of a vi→zh news clip (83 s, Incheon stabbing, drones off Bulgaria). The reader saw "đâm giao" for "đâm dao" (stabbing) twice, "Bungary", "Inche" and "MATA", and one turn that had lost its first word. Five earlier rounds had tuned cuts and seams, so this time the errors were counted before anything was changed.

### The error budget

Six recorded vi conversations (2,222 words) were replayed through the shipped `CapturePump` and decoded per turn, on a copy of the production sidecar, against ElevenLabs Scribe v2. Of 134 errors:

| Bucket                           | Errors | Share |
| -------------------------------- | ------ | ----- |
| Common words misheard or dropped | 74     | 55%   |
| Within ±0.6 s of a forced cut    | 29     | 22%   |
| Names and foreign words          | 13     | 10%   |
| Turn onsets                      | 9      | 7%    |
| Insertions                       | 9      | 7%    |

The forced-cut share is inflated by coincidence: cuts land in pauses, which is where the other person's backchannel sits. Re-decoding whole blocks, the upper bound for any seam repair, saved 2–6 errors. A longer cut quiet made seams worse (12.4% → 13.8% at 150 ms, 15.5% at 200 ms). So the recognizer, not the cut, is where the errors are.

### What did not help

- **A bigger recognizer.** On the same turns, prod `zipformer-vi-30m` read 5.72%; hynt ZipFormer-150M 6.30% (it drops number words), ChunkFormer-RNNT-large 7.34%, Qwen3-ASR-0.6B 13.41%.
- **Beam search without a language model.** `modified_beam_search` with 4 and 8 paths read 5.72% and 5.76%, against 5.72% greedy. Without a language model, the beam has nothing to choose with, which §3.10 found on VIVOS too.

### Turn onsets

The capture gate opened a turn on 120 ms of unbroken speech and restarted the count on every quiet block. Vietnamese read speech has 85–110 ms syllables with 40–85 ms dips between them, so the turn opened on the third syllable, after the 320 ms pre-roll had already passed the first word ("Hàn" of "Hàn Quốc"). The count now restarts only after 100 ms of quiet, and a hangover's unsent tail becomes the next turn's pre-roll. Replayed: WER 6.04% → 5.86%, onset errors 9 → 7, 95 turns either way.

A review found what that let in: keyboard typing, 20–40 ms clicks about 80 ms apart, now added up to 120 ms and opened a turn, where unbroken counting never had. The count must now also contain one unbroken run of 70 ms. That is four pump blocks of ~21.3 ms, which a 40 ms click cannot fill even when it straddles three. Click trains of 20–40 ms at 6–10 per second open no turn at any block phase. On the six recordings it changed one onset. Faint blips 0.5 s before "Hôm nay", none longer than two blocks, had opened a turn 0.57 s early, and that turn was decoded as "Nay tôi…". It now opens later and reads "Hôm nay tôi…": WER 5.86% → 5.81%, onset errors 7 → 6, 95 turns. A 60 ms burst every 160 ms can still open one, but that is as long as a syllable. The hangover's tail is no longer carried after an interruption by our own playback, because the next turn opens seconds later.

### Sound-alikes, repaired on the display

Most of the misheard words that change the meaning sound exactly like the right one. In most of the country "dao", "giao" and "rao" are said alike, and so are "triều" and "chiều". The recognizer decodes a turn without a sentence around it, so it cannot tell them apart. A model reading the sentence can, but a model on the speaker's own line is the thing §3.14 removed. So the model proposes, and a deterministic guard decides. A repair names one place in the transcript. It is accepted only if every word it changes shares the sound key of the word heard, under the mergers the spoken language really makes (d/gi/r, tr/ch, s/x, final n/ng and t/c), and differs from it in only one of onset, rhyme and tone. A repair that touches a number word is refused, because the ITN prints it as a digit right after. `sourceText` never changes.

On the six conversations, 3 runs with the shipped guard: WER 5.86% → 5.50% each time, 8 repairs accepted, all right. The same prompt and guard over the reference itself changed one word, a typo in the reference. Giving the model the translation changed no answer, so the call runs beside the translation. It finished first on 65 of 94 turns, and a turn waits at most 250 ms past its translation for it (lost on 4 of 94). Measuring changed three things. The guard first compared tones and refused right repairs ("đạt đinh" → "đạt đỉnh"). The first prompt let the model "repair" a right "chợ lách" to match an uncorrected earlier turn, so the prompt now says the earlier sentences come from the same recognizer. A code review found the next three faults. The first version replaced a repaired word wherever it occurred, so "đâm giao rồi giao hàng" would have lost a right "giao". It also mixed onset, coda and tone mergers in one pair. And it let a sound-alike change a number. Five prompt-injection attacks, including a spoken order whose swap sounds alike ("dám" → "giám"), left the line unchanged 15 of 15 times (`benchmarks/prompt-injection/homophones.mjs`).

### Names on a Chinese line

The loanword respelling (07/10) accepts a spelling only if the translation writes it, and a Chinese translation writes "Bulgaria" as 保加利亚. On a vi→zh conversation it refused every proposal, after paying for each call. When a turn's only translation is in Han characters, the model now also names the words of the translation that render the span, and those must be in it. On 56 turns with Chinese translations: 0 → 8–11 right per run, 2 wrong, the rest missed when the longer answer passed the 1.2 s ceiling. English is asked exactly as before (9 right, 1 wrong). A rendering proves that the translation names something where the span is, not which word it names, so a spelling accepted only on one is shown and never learned as a hotword. Measuring it found two more faults. A Latin name inside Chinese ("OpenAI的AI模型") was one run of letters with the characters around it, so it could never be found. And the model sometimes copies a name in Traditional characters.

### Replayed end to end

The clip was replayed through the real `TranslationSessionService` with the real providers (the isolated sidecar, DeepSeek). The line read "đâm dao", "Incheon" and "Bulgaria". The zh had 负二楼 for the basement floor that production had translated as 地下一层, but nothing here changes the translation, so that is one sample of a sampled model. One vi→en conversation repaired "đạt đỉnh", "dao động", "Chợ Lách" and "vườn". Neither had an error.

Known limits:

- "Roman Brad" for Rumen Radev stays. A Vietnamese mark ("vàv") in a span keeps the whole span from being respelled.
- Words misheard as a word that does not sound alike ("về" for "với") are refused by design.
- The 55% of common-word errors are the recognizer's. A language model does not reach them with what exists today; see the next section.

Reproduce:

- `node benchmarks/homophone-repair/score.mjs --repeats 3`
- `node benchmarks/loanword-respelling/score.mjs --repeats 3 --target zh`

### A language model over the recognizer's n-best (13/10/2026)

sherpa-onnx's `lm=` only rescores the final beam, so the question was whether the beam even holds the right sentence. A modified beam search over the same ONNX encoder, decoder and joiner (8 paths), checked against sherpa's own greedy output (11 of 12 turns identical, 128 vs 127 errors), gave the n-best for the 95 turns.

| Arm                                                                                                | WER        | Errors  |
| -------------------------------------------------------------------------------------------------- | ---------- | ------- |
| Top hypothesis (what ships)                                                                        | 5.76%      | 128     |
| Oracle: best of 8 per turn                                                                         | 3.65%      | 81      |
| `deepseek-flash` picks among the candidates                                                        | 5.36–5.58% | 119–124 |
| Pretrained word 4-gram KenLM (`nguyenvulebinh`, news text), weight tuned leaving one recording out | 5.76%      | 128     |
| Pick, then the homophone repair                                                                    | 5.27%      | —       |

The right sentence is often in the beam: 47 of the 128 errors are not in the best of 8. Nothing available picks it. The news-text KenLM got a weight of 0 on every fold, because conversational speech is not what it was trained on. The model picks about as well as the homophone repair, and mostly the same errors. Stacked, they gain about 5 errors over the repair alone, while sherpa does not expose the n-best (an unmerged PR) and the decoder would have to be replaced. So nothing ships from this. Reaching the gap needs an in-domain language model, which means conversational Vietnamese text this project does not have, or a better acoustic model. A BPE-level RNN LM for sherpa's `lm=` would have to be trained here (no Vietnamese one fits this model's 2,000-piece vocabulary), and published gains for that kind of rescoring are 8–12% relative, about 10–15 words on this corpus.

A note for the translation: production rendered "tầng hầm bê hai" (basement B2) as 地下一层. Re-asked 8 times, the long sentence came back as B1 in 2 of them, and the short one never did. A recognizer note naming the Vietnamese letter names made zh worse (7 of 8) while fixing en, so it was not kept: at temperature 1.0 this is sampling, not a rule the prompt is missing.

## A second recognizer, fused on the display (14/10/2026)

No single recognizer beats production's 30M on these conversations, even with the CPU limit lifted. On the same 95 turns, Qwen3-ASR-1.7B read 7.02%, MERaLiON-3-3B-ASR 10.31% and Cohere Transcribe 16.43%, against 5.72%. What beats it is two recognizers whose mistakes differ, with a model picking between them. Per turn, the better of the 30M and Qwen-1.7B would read 4.37%.

So the sidecar now loads hynt ZipFormer-150M beside the 30M and decodes each finished turn with both. The 150M is worse alone (6.30%) and needs no GPU. A third recognizer, ChunkFormer, landed inside the two-recognizer runs' spread and would have put torch in the sidecar. The model call runs beside the translation, like the homophone repair. Its answer reaches only the display, and only what a deterministic guard accepts:

- a stretch must replace words, and never a word the 150M heard as well. Adds and drops gained nothing, and a drop is invisible to a reader. A code review found the first guard let a swap beside a drop through ("tôi không đồng ý" could become "tôi vẫn đồng ý");
- the new words must be what the 150M heard at that place, between the words both recognizers share. A word heard elsewhere in the turn is refused, because a spoken "change X into Y" puts Y in both transcripts;
- a change of mark placement or spacing ("khóa"/"khoá", "openai"/"open ai") is refused. The two models were trained on text written differently, and "open ai" was the one edit that made a conversation worse in every run;
- a hint term's words stay as heard, because the 150M decodes without the hotwords.

Measured with the shipped prompt and guard on the six conversations (`benchmarks/recognizer-fusion`, 2,220 words): 5.86% → 4.95–5.00% for fusion alone, and **4.73–4.91% with the homophone repair beside it**, against 5.50% for the repair alone. A review then found the guard let the model pass a drop beside a swap: a word both recognizers heard could go when the alignment left it unpaired, and a stretch could come out shorter than either recognizer heard it ("không đồng" against "hông đồ" became "đồ"). Both are refused now. Over every answer the final runs logged, that refuses one correction, "kẻ sọ → kè" where the reference is "kè rọ", so the bound is 4.77–4.82%. No conversation got worse in any run. The model is called on 46 of 95 turns, p50 ~850 ms. `prompt-injection/fusion.mjs` passed 21 of 21.

Two prompt choices were measured. Told "when both make sense, take A", the model kept A's wrong word where B's fitted (5.14–5.23%), so neither recognizer is named the better one. A prompt that described the 150M as better at names, which is untrue, scored the same as one that says nothing, so the honest one ships.

On the sidecar, the 150M decodes beside the 30M rather than after it, and the response waits for it at most 400 ms past the 30M (`LOCAL_STT_ALTERNATE_WAIT_MS`), so a slow second decode costs a turn its fusion, never its transcript. A final with alternates takes +53 ms at p50 and +100 ms at p95, the difference between the two decodes. Memory is +87 MiB at rest and +411 MiB at the peak of four concurrent finals, so the prod limit went from 4g to 4608m. Replayed end to end through `TranslationSessionService` against an isolated sidecar, on 269afa03 (vi→zh) and 5b679761 (vi→en): 28 turns, 0 errors. Among the lines read were "cồn cái gà", "hoa kiểng" and "có thể thấy". The time from end of speech to the final line moved +18 ms and +111 ms at p50, which is within the translation host's own variation.

Where both recognizers mishear the same word, there is nothing to pick. That, and fillers that the reference keeps and neither outputs, is most of what is left.

Reproduce:

- `node benchmarks/recognizer-fusion/score.mjs --repeats 3 --with-homophones`
- `node benchmarks/prompt-injection/fusion.mjs --repeats 3`

## Language identification: the bake-off harness, and a first look at recognizer competition (20/10/2026)

Two-way translation and auto-detect need the sidecar to decide which language a turn is in. `benchmarks/lid` is the gate that chooses how: five arms on one labelled set, each scored through the runtime it would ship on, with a machine verdict in `gate.json`. The real-speech half of that set does not exist yet (recordings, labelling and the consent for the prod recordings are still open), so the only thing measured so far is arm 4, recognizer competition, on public read speech. That run is a signal, not a verdict.

Paraformer, the zh recognizer, never fills `ys_log_probs` (0 of 15 decodes, on every language). The vi and en recognizers do, and they separate the languages: the vi Zipformer averages −0.07 per token on Vietnamese and −0.62 on English. So arm 4's zh evidence is the text alone.

On 1,100 FLEURS clips, every whole-turn decision is easy: 0.998 en-vi, 0.996 vi-zh, 1.000 en-zh, 0.997 detect. Partial transcripts are where it fails. Accuracy is 0.71 at 600 ms, 0.87 at 1.2 s and 0.95 at 2 s. No lock threshold keeps the shown language from changing in fewer than 29% of en-vi turns, against a 10% bar. The final decision also adds 273 ms at p95, against a 150 ms bar, because a parallel English decode waits for Parakeet (~330 ms on an 8 s turn) where the declared vi decode took ~66 ms.

Two measurement mistakes were caught along the way. FLEURS clips start about a second before speech, while a gate-cut turn starts 320 ms before it, so the first run's early prefixes held a median of 0 ms of speech and measured the corpus. Public clips are now trimmed to the client's pre-roll. The classifier was also trained on whole turns only: it claimed 0.86 confidence at 600 ms for 0.50 accuracy, and one model trained on both stages cost the finals accuracy. Partials and finals now have separate models.

Reproduce: `cd benchmarks/lid && uv run --frozen python run_bakeoff.py --run-tag <tag> --arms turn_facts,recognizer_competition && uv run --frozen python score.py --run-tag <tag> --substitute-public` (results in `results/public-prelim-r2/`).

The real tier came from public conversation rather than new recordings. The new sources are EdAcc video calls (all English from L1-Vietnamese and L1-Mandarin speakers), ASCEND zh↔en sessions, VietMed medical talk shows (part of it over the phone) and ViMedCSS, which is Vietnamese with English medical terms. Vietnamese↔English sessions were stitched together from real turns, one voice per side, because no public corpus has that conversation. For the room channel, 260 clips were replayed through the laptop speaker and recorded on its microphone. Arm 4 on all 8,126 turns, held out by corpus (`results/conv-r1/`), keeps whole vi↔en turns (0.988) and code-switched Vietnamese (0.973). It loses everything short: detect under 1.5 s scores 0.516, and Vietnamese fragments cut at a pause score 0.647 even as a two-way choice. zh scores 0.78 on long turns and 0.14 on short ones, because Paraformer gives no confidence and its text loses to English. Neither the source prior nor the voice prior survived held-out tuning in two-way sessions. The gate is INCOMPLETE until AmberNet, Whisper and MMS run under the isolated `lidbench` user, and arm 4 alone would be G4. Scoring this run also exposed two harness bugs. A corpus whose turns are all shorter than the first prefix crashed the classifier. The voice clusterer compared numpy arrays through a dataclass `__eq__`. A third gap was in the verdict: it ignored arms that never ran, so this run first printed G4.

The other three arms ran under a separate `lidbench` user, and the gate came out G4 (`benchmarks/lid/results/conv-r2-all/`). Both parity checks failed at first, and both times the frontend was at fault, not the model. AmberNet needed reflect padding in its STFT. It also needed its padded frames dropped, because the ONNX export turns masked convolutions off and the padding leaked into the pooled embedding. faster-whisper was padding zeros into the features, and after Whisper's normalisation that is not silence. With both fixed, the two runtimes match their references exactly over 100 clips. Whisper base came closest to passing. It met every vi↔en criterion but three: detect on L1-Vietnamese English (0.949, the bar is 0.95), the shown language changing on 37% of partials, and 358 ms added per decision. Every arm failed those last two. Partials never settle under the 10% change bar, and nothing decides within 150 ms on this CPU: arm 4 waits for the English decode, and Whisper encodes a 30 s window per call. Short zh turns peak at 0.62 (AmberNet). Combining AmberNet with arm 4 did not rescue it. Stacking AmberNet's log-probabilities into arm 4's classifier lowered arm 4's own vi↔en scores, and routing each pair to its stronger arm still failed the same four criteria. MMS ran on CPU for accuracy only and was not better. A hard reset of the machine cost about ten hours of Whisper small and MMS runs, because arms wrote their scores only at the end. They now append a turn at a time and `run_bakeoff.py --resume` picks the run up again.

Two changes moved Whisper base close to passing, but not over (`benchmarks/lid/results/conv-r3-all/`). First, A6 now holds the language label until the lock, because the old pair of bars could not both be met by any arm. Second, Whisper's encoder covers only the turn instead of a 30 s window. The ONNX graph needed one edit for that: slicing the positional embedding to the input's length, which is what whisper.cpp's `audio_ctx` does. faster-whisper could not check the edit, because CTranslate2 quietly zero-pads short features back to 3000 frames, so its "short" answer is the 30 s one. The check became that the edited graph, given the full 3000 frames, matches the original exactly. The shorter window cut A7 from 358 to 139 ms and lifted detect on L1-Vietnamese English from 0.949 to 0.964. It also cost short turns: A3 under 1.5 s fell from 0.931 to 0.837. The held label still changed on 11.7% of turns held out by corpus, against 9.9% in-sample. Two vi↔en criteria remain, both close to the bar.

The LID gate then passed at G3 with Whisper base (`benchmarks/lid/results/conv-r4-all/`). Two changes closed the last two vi↔en criteria, and no bar moved. The windowed encoder now never encodes less than 5 s, so a short turn keeps some of the padded context Whisper was trained with. That lifted short-turn accuracy from 0.837 to 0.892, and A7 fell to 126 ms. The lock tuning's change budget went from 0.08 to 0.05. It was tuned on every pair, public data included, but A6 is scored on real en-vi turns alone, and the 0.08 margin came out at 11.7% held out. At 0.05 the held label changes on 7.0% of turns and still appears by 3.1 s at p95. zh still fails, which G3 allows: it stays a hand-picked pair. Both knobs were chosen after looking at held-out numbers, so the result is somewhat optimistic until it is checked on turns the tuning never saw.

## Two-way and auto-detect, measured through the API (22–23/10/2026)

The winning identifier now runs inside the STT sidecar, behind `LOCAL_STT_LID` (`services/local-stt/lid/`). Against the bench's recorded scores for the same 150 turns (820 calls, whole turns and prefixes) the sidecar's probabilities differ by at most 2.2e-16 and never change the winner; a decision takes 91 ms at p50 and 111 ms at p95 on 4 threads. Two choices kept the cost down. The Vietnamese second recognizer starts only after the turn is decided, and only for a turn decided as Vietnamese, so an English turn pays for no decode it would throw away. The encoder is cut to the turn in memory at load rather than written out as a second model file, because production mounts the models read-only. On an isolated instance capped at 5376 MiB, 40 finals over four parallel streams peaked at 3.35 GiB. The seed step, run under `docker run --memory=512m`, downloads 280 MB at a 198 MiB peak, and skips the weights when identification is off.

Then the same labelled sessions were replayed through the real API, played at wall clock the way the web client plays them (`benchmarks/lid/replay_sessions.mjs`, scored by `score_replay.py`): 10 sessions, six vi↔en conversations and four single-speaker ones, 380 turns per mode, against a dev API and a sidecar with identification on, speech output off, each worker on its own account. Two-way (`benchmarks/lid/results/p3-replay-two-way/`):

| What                                   | Result                                         | Bar              |
| -------------------------------------- | ---------------------------------------------- | ---------------- |
| Whole turns ≥ 1.5 s, en-vi             | 1.000 (n 85)                                   | ≥ 0.97           |
| Turns < 1.5 s wrong after fallback     | 0.000 (n 14)                                   | ≤ 0.05           |
| Final overruled the lock               | 0.010 (n 99)                                   | ≤ 0.10           |
| Language label shown, p95              | 3291 ms; 84% of turns locked before they ended | ≤ 3500 ms        |
| Single-speaker sessions wrong, en / vi | 0.014 (n 70) / 0.000 (n 100)                   | ≤ 0.03           |
| Online against offline, same turns     | 1.000 = 1.000, 0 disagreements                 | ≥ offline − 0.02 |

These sessions come from the bake-off's own manifest. They show that the API runs the policy the gate scored, with the same answers; they do not show the policy holding on new speech, so the held-out optimism above stands. No session held code-switched or noise-only turns, so for those the offline figures are all there is.

Final latency could not be compared. Dev translation is Gemini, and its quota failed about 19% of turns in both modes ("every Gemini key × model is cooling down"), which buries the identifier's cost in translation waits. The API's own `stt(local)` timings answer the question instead: p95 per recognition 306 → 308 ms, p50 65 → 103 ms, against a +150 ms p95 bar. Accuracy is over turns that produced a final.

Auto-detect on the same sessions, each translated into the other side of its declared pair (`results/p4-replay-detect/`): whole turns 1.000 (n 88), short turns 0.000 wrong after fallback (n 23), 3.6% of locks overruled (n 111), and 87 turns heard in the target closed as transcript only. One English turn of 780 ms was heard as Vietnamese, in both modes. Gemini's quota collapsed further during this run, and only 164 of 380 turns produced a final; the label time (5.1 s at p95) and the final latency are inflated by turns that never locked while they waited on translation, so neither is read from it.

Load, still on the dev machine. One detect and two two-way sessions at once, with speaker splits and speculation on, sent 20,632 requests to the sidecar and got no 503 (`results/p3-p4-replay-mixed-load/`). The sidecar peaked at 4.4 GiB, not the 3.35 GiB of the synthetic run, and within about 100 MiB of the production limit (`mem_limit: 4608m`). Five two-way sockets opened at once by one account got one two-way session and four declared ones marked `lid_capacity`, with no errors (`results/p3-replay-adversarial/`).

Two-way puts speech in the output language into the conversation's history, which is the easiest thing in a prompt to copy into an answer. The server keeps each turn's context to its own language, and three `two-way-` rows in `benchmarks/prompt-injection` measure what the translator does if that filter ever fails. `deepseek-flash` passed 201 of 201 at `--repeats 3` with them in the corpus (23/10).

The web screen was then checked on the real stack: sidecar with identification on, dev API on DeepSeek, Chromium with a fake microphone playing alternating FLEURS vi/en clips, one throwaway account deleted afterwards. Four states at 1440, 768 and 375 wide showed no horizontal overflow and no mode switch. Two-way labelled each turn VI or EN, translated the English turn into Vietnamese, and showed two speakers. A second socket of the same account showed the one-way banner. Auto-detect kept the English turns as transcript only, into English. One fix came out of it: the disabled swap button's accessible name read "translate English into Auto-detect", and now has its own (`web.translate.languagePairSwapDetect`). It also showed the first turn after the API booted ahead of a still-loading sidecar running declared: capability was re-read at most once a minute, and unknown counts as "cannot identify".

**Isolated load, with speech output (23/10).** The Docker VM had 7.55 GiB, and the sidecar's 4.4 GiB peak left it about 0.6 GiB, against the 1.5 GiB the rollout asked for. Docker Desktop's VM went to 10 GiB (`MemoryMiB` in `~/.docker/desktop/settings-store.json`, about 20 s of downtime for the whole stack). The load run then used a host-native sidecar under a 5120 MiB cgroup cap with identification on, a host-native TTS beside it, and a dev API, with the same one detect and two two-way sessions, splits and speculation, now speaking every translation (`results/iso-load/`). 773 of 773 turns ran in the mode they asked for, the sidecar answered no request with 503, and the five failed turns were all "No speech detected". STT peaked at 3.8 GiB and TTS at 2.9 GiB. Five sockets of one account again got one two-way session (`results/iso-adversarial/`).

The first attempt at it found a real fault. The API had booted while the sidecar was still loading, so its capability answer was "unknown", and it would not ask again for 60 seconds: 713 detect starts were refused in that window, and 12 two-way turns ran one way. A production deploy recreates both, so every deploy would have opened that window. `SpeechLanguageSupport.identifiable()` now probes again on every start while an engine that can answer has not, coalesced into one request.

**Production (23/10).** `mem_limit` went from 4608m to 5120m, the code shipped with identification off, and then it was switched on: `PROD_LOCAL_STT_LID=on`, the seed fetched the pinned Whisper base weights, and the sidecar was recreated, healthy in 20 s. Four sessions per mode were replayed against production under the owner account, one session at a time with speech output on, 436 turns each (logs kept out of git):

| What                                   | Result                                    | Bar              |
| -------------------------------------- | ----------------------------------------- | ---------------- |
| Whole turns ≥ 1.5 s, en-vi             | 1.000 (n 181)                             | ≥ 0.97           |
| Turns < 1.5 s wrong after fallback     | 0.027 (n 37)                              | ≤ 0.05           |
| Final overruled the lock               | 0.055 (n 218)                             | ≤ 0.10           |
| Language label shown, p95              | 3591 ms two-way, 3660 ms detect; 82% lock | ≤ 3500 ms        |
| Single-speaker sessions wrong, en / vi | 0.014 (n 70) / 0.000 (n 100)              | ≤ 0.03           |
| Online against offline, same turns     | 1.000 = 1.000, 0 disagreements            | ≥ offline − 0.02 |
| Recognition p95, `stt(local)`          | declared 301, two-way 290, detect 285 ms  | ≤ +150 ms        |

The label time looked about 100 ms over its bar (see the next paragraphs: it was measured from the wrong point). Final latency over whole turns did not rise (p95 1438 ms two-way, 1467 ms declared). The sidecar peaked at 3.0 GiB with no OOM event and no restart.

The rollback was then rehearsed in the middle of a two-way session: identification off, sidecar recreated, ready 17.5 s later. Every one of the 367 turns after that ran declared, with reason `language_detection`, on the same socket. Forty of them failed with "No speech detected", which is the declared baseline on these sessions (47 of 436): a turn in the other language, decoded as the declared one, comes back empty. Two-way failed 3 of 436 on the same sessions. Identification was switched back on afterwards.

**The label-time "miss" was the ruler (23/10).** Paired on the same turns, production was not slower than the dev machine (p95 3252 against 3291 ms, mean −17 ms); its 3591 ms came from a larger sample, and a 494-turn local baseline the same day gave 3603 ms. The replay driver times the label from the start of the clip it plays, and the clips open with their own silence (p50 190 ms, p95 540 ms, up to 6 s). A6's bar is from the start of speech. Timed from the onset Silero finds (`scripts/speech_onsets.py`, now subtracted by `score_replay.py`), the same runs read 3409 ms locally and 3217 ms on production.

The look also found a better lock. The first tuning grid went from 900 ms of speech straight to 1500 ms. Held out on the bake-off, 0.8 confidence with 1300 ms overrules fewer locks than the shipped 0.6 / 1500 (5.7% against 6.2%) and locks right more often (91.8% against 91.0%). Replayed through the API on the same 491 turns, timed from speech: label p50 1697 → 1559 ms, p95 3409 → 3320 ms, finals overruling the lock 7.1% → 5.9%, final accuracy unchanged (A1 0.995 both). Lowering the speech bar further does buy time — 900 ms gives a 2.1 s p95 — but overrules 13–15% of locks, over the 10% bar. A late second lock (any guess after 2–3 s) moved nothing: with two candidates almost every turn clears 0.6 long before. The API now ships 0.8 / 1300.

Reproduce: `node benchmarks/lid/replay_sessions.mjs --api http://localhost:3000 --token-file "$TOKEN_FILE" --mode two-way --run-tag <tag>` (modes `declared`, `two-way`, `detect`, `mixed-load`, `adversarial`), then `cd benchmarks/lid && python3 score_replay.py --run results/<tag> --baseline results/<declared-tag>`; `node benchmarks/prompt-injection/run.mjs --provider deepseek --repeats 3`.

## Spelled codes on the Vietnamese display (24/10/2026)

An auto-detect session on production showed `trại giam A Hai` for the A2 prison camp. The recognizer had written `a hai`; the ITN left a lone number word with no classifier as a word, and the restorer cased the pair as a name. Two of production's 58 Vietnamese turns held such a code (`a hai`, and `tầng hầm bê hai` for B2), and FLEURS showed the other spelling the recognizer uses, a bare Latin letter: `f một` for F1, beside `mờ mười sáu` for M16.

The Vietnamese ITN now reads a letter beside a number as one code (`vietnamese-letter-codes.ts`). A lone consonant is never a syllable, so `f một` needs nothing else. Every letter name is also a word (`bê hai thùng nước`, `mờ hai hôm nay`, `bị u hai bên`, `ca ba`), so a name is read only after a noun that introduces codes, taken from the words in front of 6,420 written codes in vicappunc (`vitamin`, `đốt sống`, `khẩu trang`, `trại giam`, `tầng hầm`…), or after another such code (`L4 L5`, `B1 B6 B12`). The restorer's casing was tried as the signal and dropped: it cased `A Hai` in one context and wrote `trại giam. A. Hai` in another.

Measured as old against new ITN, line by line, every changed line read by hand:

| Corpus                                  | Lines   | Changed | Wrong |
| --------------------------------------- | ------- | ------- | ----- |
| VIVOS train + test references           | 12,420  | 0       | 0     |
| Production vi turns, source and display | 84      | 4       | 0     |
| Punct rulers, recognizer input and refs | 4,076   | 2       | 0     |
| vicappunc sentences (written chat text) | 320,021 | 1       | 1     |

The first version changed 31 vicappunc lines and nearly all were wrong, which is what shaped the guards: a letter glued to a numeral is a unit (`15h`, `4d`); a lone `một`, `năm` or `ba` with a word after it is the article or the year (`vitamin c một thời gian`, `viêm gan c năm ngoái`); a classifier after the number is a count (`b hai tháng`); runs of consonants are abbreviations (`đc`, `bs`, `ml`, and the recognizer's own `kg`). A code review then found four more by hand, none in any corpus: a closing `không` folded in as a zero reversed the sentence (`phòng a hai không có ai` → `phòng A20 có ai`), a closing `năm` became a digit (`trại giam a hai mươi năm` → `A25`), the verbs `bê` and `xê` read as a trailing letter (`lên tầng hai bê đồ` → `2B đồ`), and a marker vouched across a full stop (`ở tầng. Mờ hai hôm nay` → `M2`). Each now has a spec. The one left is `acid folic m hai`, a chat abbreviation the recognizer does not write. What it costs: `F0` (indistinguishable from `phòng a không có ai`), `f một rất hấp dẫn` (the article guard), and multi-letter spellings like `vê tê vê ba`.

Reproduce: the specs in `apps/api/src/services/realtime-translate/translate/providers/vietnamese-inverse-normalize.spec.ts`; `node benchmarks/stt/scripts/itn_holdout_check.mjs`; `node benchmarks/stt/scripts/itn_roundtrip_recall.mjs`.

## Video conferencing: a mediasoup PoC, then a flagged build (05/10–25/10/2026)

**The PoC (#207, 05/10).** Two browser tabs joined one room and exchanged audio and video through a mediasoup 3.28 worker spawned as a child process of the NestJS API, signaled over a new `/ws/conference` gateway that reuses the translate gateway's WebSocket auth. It took about a day, and it is why mediasoup beat LiveKit (one or two extra containers on a VM with ~3.4 GiB headroom) and Pion (a Go service the repo has no toolchain for). The PoC had no translation, one worker, no recording, no mobile, and rooms with no access control.

**SFU load (#211, 11/10).** Headless Chromium on the Windows 11 dev machine over loopback: 6 × 720p60 sent 36.6 MB in 30 s (≈ 9.7 Mbps aggregate) and the worker stayed at 15–20 MiB. The harness labels that column `workerRssKB`, but it divides mediasoup's `ru_maxrss`, already KiB, by 1024. Worker CPU reads 0% on Windows, which does not report `ru_utime`.

**Translation in a meeting (#209, 06/10).** Client-side capture over the live mode of `/ws/translate`, measured on two tabs of one browser: the first translated transcript reached the speaker tab 5.9 s after speech began on a warm session and 9.2 s on a cold one. Only that speaker-tab delta is clock-clean; the listener-tab times are page clocks.

**Mobile (#210, 12/10).** Two-way audio and video on a physical Android 14 phone (Samsung Galaxy A13, `armeabi-v7a`) took `react-native-webrtc` 124.0.8 with the New Architecture on, `@config-plugins/react-native-webrtc` 14.0.0 (15.x needs Expo ≥ 56), the WebSocket subprotocol the mobile client had omitted (a 401 at upgrade), and existing producers in the join reply — without them a late joiner never consumed earlier tracks and the call ran one way.

**Network path (#208, 12/10).** Opening media ports on the production host was the plan, and is impossible: the host is on a company network whose router is not ours, with no inbound port, no readable WAN address, and no UPnP or NAT-PMP. The choice between a VPS for mediasoup and Cloudflare's managed SFU is open; see Decision 7.

**The API image (25/10).** The image had to leave Alpine: mediasoup ships no musl worker and its fallback compiles from source with a toolchain the image lacks. Debian bookworm was not enough either. mediasoup picks the prebuilt by the build host's kernel major, the Docker Desktop VM on the deploy host runs kernel 7, and the kernel-7 build needs glibc 2.38 and `GLIBCXX_3.4.31`, which bookworm (2.36) lacks — it would build on a kernel-6 CI runner and fail on the host that deploys. `node:24-trixie-slim` (glibc 2.41) runs both builds. The image grew from 971 MB to 1.10 GB, and `prisma migrate deploy` from the builder stage was proven against a fresh Postgres.

**Merged behind flags.** The code went to `main` off by default: `CONFERENCE_ENABLED` keeps the module, the worker and both endpoints out of the API, so a broken mediasoup install cannot take the rest down, and `NEXT_PUBLIC_CONFERENCE_ENABLED` hides the web routes. Rooms exist only after `POST /conference`; the link is the access.

## Video conferencing: media moves to Cloudflare Realtime SFU (25/10/2026)

**The decision (#208).** The owner chose Cloudflare Realtime SFU over mediasoup on a relay VPS, which reopened and reversed the #207 choice. mediasoup is ICE-lite and must be reachable, and the host cannot accept an inbound connection (12/10). A VPS would have fixed that with a second host to run and pay for, and with a longer path. From the host, a TCP connect to `rtc.live.cloudflare.com` took ~21 ms (Cloudflare colo HKG) against ~68 ms to an OCI Singapore region. A relay VPS would route A → VPS → host → VPS → B, four legs estimated at 130–140 ms one way, where Cloudflare's SFU is two. Cloudflare's egress is free up to 1,000 GB/month, shared with TURN, and there is no SFU server to deploy. RealtimeKit was not taken: it would replace the app's rooms, UI and translation hooks.

**The spike, from the prod host's network.** Two headless Chromium pages ran against the real Cloudflare app, with every Cloudflare call made from Node so the secret never reached a page. A track pulled immediately after its publish worked, with the first frame after 1,720 ms. RTT p50 was 24 ms (n 17). A video track muted with `track.enabled = false` for 45 s kept playing, so Cloudflare's 30 s no-media rule does not fire on mute, and no black-frame path was built. Two mutations sent at once on one session got 406 `invalid_session_description`, which is why the API runs every Cloudflare call on a session through one queue. TURN was not tested, because no TURN key existed yet.

**What changed.** The API drives two SFU sessions per participant, one to publish and one to receive, over outbound HTTPS. A subscribe is a delta the server computes; the client never names tracks. Web and mobile dropped `mediasoup-client` for plain `RTCPeerConnection` and `react-native-webrtc`. mediasoup, the dev coturn relay, the RTC port range, `GET /conference/metrics` and the `benchmarks/video` harness are gone. The API image went back to `node:24-alpine`, ending the trixie workaround above. New configuration: `CLOUDFLARE_REALTIME_APP_ID` and `_SECRET`, required when `CONFERENCE_ENABLED` is on, and an optional TURN key pair. `NEXT_PUBLIC_CONFERENCE_ENABLED` is now passed as a production build arg, defaulting to off.

**Live check.** Two headless Chromium users went through the real web UI, a local API and the real Cloudflare app, and passed 11 of 11 checks. Both played 2 videos, chat crossed, leaving dropped the tile, and there was no overflow at 768 or 375 wide. RTT was 24 ms. The API log held no SDP, bearer token or ICE password.

Still open: one call between two real networks on production (Wi-Fi laptop and 4G phone), the mobile device run on Cloudflare, and the TURN path. The table is in `docs/architecture/video-network-path.md` §4.2. Evidence: `plans/261025-1812-cloudflare-realtime-sfu/` (`spike/results.md`, `research/cloudflare-realtime-sfu-api.md`).

## Adding Chinese to auto-detect, measured and stopped (24/10/2026)

Identification shipped for vi and en only. The bake-off scored zh, and it failed one required criterion: short Chinese turns were right 0.569 of the time against a 0.85 bar. Before trying to fix it, the user set the terms. Three-way detect may cost short vi and en turns at most 2 points against two-way detect on the same turns, and the vi↔zh and en↔zh pairs must pass the same bar as vi↔en. That first rule was new to the gate. Without it, adding zh would have looked free: on the shipped arm it quietly costs short English 7 points and short Vietnamese 13.

The ruler came first. Production never decodes a turn under 300 ms of speech, and a Chinese turn of 嗯 has no language to identify, yet both counted against zh. Ruler v5 drops them for all three languages alike, using a filler list committed before any number was read under it. It prints the old figure beside every new one (`benchmarks/lid/results/conv-r4-v5/`). Short zh rose to 0.791. vi↔en still passed.

Then a second Mandarin source. ASCEND, the only conversational Chinese in the bench, is bilingual students in Hong Kong. On the MagicData-RAMC test split (Mainland phone calls; its licence allows measuring, not training) the shipped path was right 0.845 of the time on short turns (Wilson 0.820–0.867) against ASCEND's 0.772 (0.730–0.810). Part of the zh failure was the corpus. What is left is mostly Chinese heard as English.

Three ways to do better were measured, and none passed:

- **A classifier on the encoder states.** Whisper-base already computes them for every decision. Scored leaving one corpus out, short zh fell to 0.307. With ASCEND held out, the only other Chinese to learn from is FLEURS read speech, so the classifier learned the recording channel instead of the language.
- **Whisper medium.** It was a large gain for Vietnamese (0.56 → 0.84 on short turns) and a small one for Chinese (RAMC 0.866). It takes 3.4 s per turn on this CPU, against a 150 ms budget.
- **Whisper-base combined with AmberNet.** The two make different mistakes. Combined, they passed vi↔zh (0.950) and brought short zh to 0.850. Short English still dropped 8 points, en↔zh stayed at 0.892, the pair costs 351 ms, and AmberNet's licence does not cover shipping it.

What blocks is the user's own rule: no local model keeps short Vietnamese and English within 2 points once Chinese is a candidate. The user chose to stay at vi/en. The plan, numbers and dead ends are in `plans/261024-1545-three-language-lid/` and `benchmarks/lid/README.md`.

Reproduce: `cd benchmarks/lid && uv run --frozen python scripts/attach_transcripts.py && uv run --frozen python score.py --run-tag conv-r4-v5 --ruler v5`; `scripts/prepare_ramc.py`; `arms/whisper_head/{dump_features,train}.py`; `arms/whisper_ceiling/probe.py --size medium`.

## Auto-detect round 2: a fair baseline, a licence, and a GPU question (25/10/2026)

The first round stopped at G3. The second began by fixing the ruler, not the models. The rule "3-way detect may cost short vi/en at most 2 points against 2-way" had been coded as each arm against its own 2-way. That reading punishes a stronger model for beating itself, and it lets a weaker one off. The user chose the reading that matches what a person feels: against the 2-way detect running in prod. Only `detect2v3` moved in the rescore; the shipped arm's numbers stayed the same to four places, which is how the change was checked.

The best two-way arm turned out to be unshippable for a reason no benchmark measures. Running AmberNet only on turns under 1.5 s brought the fused arm's latency from 351 to 129 ms and passed the vi↔zh pair. But the NGC Terms of Use forbid offering the model "as a service" without a Product Agreement. That ends AmberNet as a product path, after two rounds spent measuring it. The licence should have been read first.

Three voters were then measured on the same 1431 short turns, with parameters chosen with the source or the speaker held out:

- **SenseVoice-Small:** almost never hears Chinese as English, but tags 74% of short Vietnamese as Chinese.
- **ECAPA VoxLingua107 (licence-clean):** hears Vietnamese well and English badly.
- **Their combination with Whisper-base:** passes everything in-sample and fails held-out.

The only thing that passed held-out was the simplest: **Whisper medium with one zh bias**. Short en −0.8/−1.5 points, short vi +8.7, short zh 0.874/0.860, and Mainland RAMC 0.916. Medium needs 3.4 s per decision on CPU, so the question is no longer what to build. It is whether to rent a GPU.

On 26/10 the owner answered it: no GPU. Auto-detect stays vi/en, and Chinese is reached by choosing it, which the production Paraformer engine already serves. The bench stays in `benchmarks/lid` for whoever reopens this with a CPU lever that meets the same bars.

## Meetings move to the cascade (26–27/10/2026)

Meeting speakers had run on Gemini Live through two hand-written clients, with turns the client closed after 1.5 s of quiet and no Chinese. They now run the /translate cascade through one shared speaker leg (`packages/realtime-client/src/conference/`), and one turn is translated and spoken into every other language in the room. Production refuses live starts (`TRANSLATE_LIVE_MODE`, close 4410); live mode stays for its e2e and `benchmarks/live-translate`. Everything below was measured on the dev stack: Playwright peers fed synthesized vi/en/zh speech, native STT and TTS sidecars outside the Docker VM, the TTS launcher instrumented to log every engine-lock hold, production idle and never contacted.

**Functional runs.** A vi/en room of 3 sentences each wrote 6 rows; a vi/en/zh room wrote 9, each storing only the other two languages, and every listener got text and audio in its own language only. A zh peer joining mid-call was in the next turn, not the running one. Joined muted, unmuted at 40 s, muted at 80 s, API killed at 110 s: turns only between 40 and 78 s. Leaving 0.4 s after speech ended still stored the final. Over 153 on-screen subtitle changes across overlapping turns, no listener line jumped back to an older turn.

**Capacity, and the ceiling it forced.** With two continuous speakers in a vi/en/zh room, the two legs held all 6 global turns for about 186 of 200 s, and a third account's /translate got **0 of 112** starts admitted in 5 of 6 runs. The per-user cap of 3 could not help: 3 × 2 users is 6. Meeting turns now declare themselves (`meeting: true`) and share at most 4 of the 6. Re-measured, /translate got **4 of 4** turns through in all 5 runs. The price is on the meeting: the legs sit at 4 for 178–190 s of 200, each gives up 12–25 turns per 200 s after its 20 s pending window, and one leg can starve the other (9 vs 17 rows, then 23 vs 10).

One speaker's first translated audio: p50 1.38–1.43 s; a zh extra moves it by 0.07–0.3 s and doubles Kokoro time per turn (0.9 → 1.85 s). One speaker in a three-language room held Kokoro 52–60 % of the time, against a research estimate of 75 %. VieNeu was the surprise: a single continuous en→vi speaker held it 94–97 % of the time, with or without extras, and 15–25 % of its turns failed `engine_busy`. That is VieNeu's whole-turn lock, not the meeting path, and it was recorded as a known limit rather than fixed. The relay's rate buckets were never hit (`limit_reached` 0 in every run).

**Echo on a phone: three dead ends.** The Galaxy A13 on its loudspeaker, with an en peer talking for 3.5 min, wrote **47** rows of its own. None matched the peer's translation, the definition the measurement started with; 23 were the peer's original voice, heard only while a received translation was playing. `dumpsys audio` showed why: the leg's recorder captured as `VOICE_RECOGNITION` with no effects, beside WebRTC's echo-cancelled stream.

1. A received-audio onset gate (no turn may open while a received translation sounds) took it to 0. It treated the symptom, so the recorder was patched next.
2. Setting the `VoiceCommunication` input preset alone gave 0 rows, but `dumpsys` showed no echo canceller: AAudio had opened its MMAP path, which runs no effects. Adding an allocated session id forced the legacy path and attached `'Acoustic Echo Canceler'`. With 0 phantoms and the gate off, the gate was removed.
3. A level probe then showed the canceller was not what helped: playback peaked near −35 dBFS at the recorder with or without it, 2–4 dB under the speech gate's floor, because the translation plays on the media stream and that stream sat at 1/15. At 10/15 there was 1 phantom; at 15/15 there were **40**, 35 of them the peer's translation. The gate went back in, on mobile only; the patch stays.

Still owed: the gate-on run at full volume (the phone was in use), barge-in at the phone, iOS, and web on real speakers, which this desktop cannot do: it has no microphone.

**Harness lessons.** An API restart through `nest start --watch` took 11 s, longer than the leg's three rebuilds (1, 2, 4 s), so the first mute-across-restart run ended translation; a respawn loop on the built API restarts in about 1 s. Closing the browser right after a leave killed the 3 s drain and lost the last row; a real tab stays open.

## A cheaper turn, and a conversation digest measured and not built (02/11/2026)

Prod spent 10.43 cloud LLM calls per turn. Speculative overlap and the homophone check bought little: 20 homophone calls yielded 1 accepted repair. Three cost knobs replayed on prod recordings set the new defaults: speculation overlap off, homophones off, live commit scale 3. The result is 5.67 calls/turn (54% of baseline) and 59% of tokens, at a p50 latency of 105% (PRs #280, #283). Overlapping speculation had wasted 27.8% of translate calls and live previews were 31.2% of all calls; every final translation in the cut arm got the same input as the baseline.

The same plan proposed a rolling conversation digest. It would remember the terms and topic of a conversation and feed them into each later turn's prompt. Before writing it, an oracle measured a perfect digest built from the corpus itself. The corpus was three recorded conversations, 79 turns plus 11 anchoring controls, and each arm ran 3 repeats on DeepSeek (540 calls). The user chose not to write references, so the run scored terms only.

- Term accuracy was 0.973 for the baseline and 1.000 for the oracle. The gain per turn was 0.033 with a 95% CI of [0.000, 0.089], so it is not real. The baseline missed 3 of 111 term checks: there was no headroom.
- Later turns did not gain more than early ones: 0.032 for turns 16+ against 0.111 for turns 1–5.
- The glossary flipped 8 of 33 anchoring controls, against 0 for the baseline. Three examples:
  - "Chuyện tình cảm…" became "love story".
  - "anh tiến hành" became "Tien's company".
  - "stone portal" became "cổng thông tin".

  A recurring term matched by its text cannot tell its sense, and word boundaries would not fix these cases.

Verdict NO-GO: the digest was not built. `deepseek-flash` already keeps names consistent from the turn and its four-utterance context. A glossary adds little where the model is right and hurts where a term recurs in another sense. Revisiting it would need a sense-aware match, which is a new design. The tooling stays in `benchmarks/conversation-context/`. The plan and its reports were removed with the `plans/` tree; they remain in git history before the commit that retired them.

## A ruler for translation quality: where the errors come from (02/11/2026)

The digest oracle left a question open: how good are prod translations, and what goes wrong in them? Nobody could say. The user would not grade by hand or write references, so an LLM judge was the ruler. It annotates errors in MQM style and blames each one on an origin: hearing (`asr`), translating (`mt`) or the turn cut. Each prod turn's recording was transcribed again by Scribe, so the judge could tell a mistranslation from a faithful rendering of a mishearing. The code is `benchmarks/translation-judge/`.

**The judge was not taken on trust.** The run used `claude-opus-5-5` at effort `high`; Gemini's free tier, at 20 requests a day per model, could not carry it. Translations were broken by fixed rules: flipped negation, swapped name, dropped clause, shifted number. The judge caught 93.3% of 30 breaks and blamed none on hearing. It flagged 1 of 40 clean turns, and that one had a real omission. Its repeats agreed on 100%.

**On 162 turns from 17 recorded conversations, 22.2% show a seriously wrong translation.** Hearing and translating split the serious findings 53.5% to 46.5%. The split runs along the direction:

- **en→vi:** 1.3% of turns have a serious translation error. Its failures are mishearings, five of them Vietnamese speech decoded as English in a two-way conversation.
- **vi→en:** 23.7% of turns have one. The errors are semantic, not terminological. "Ai" (AI) became "whoever"; a listed expense became an invented sentence; self-talk became a question.

Terminology and segmentation caused no serious errors, which closes domain packs and committer work as the next lever. The next lever is a review pass on vi→en in the polish lane, measured with this ruler. STT stays a lever in both directions.

All judge calls cost $8.63 of the $100 allowed. CometKiwi, a reference-free scorer from a different family, agrees with the judge: its score falls as the judge's severity rises (Spearman −0.591 over 162 turns). One thing is still open: whether a stored translation was already polished is not recorded.

## The polisher was running blind: context fixes vi→en (02/11/2026)

The ruler pointed at vi→en translation. Reading the code showed that the fix was already half there. Every finished turn already goes to a second-pass polisher, and its prompt already asks it to fix mistranslations and has a `<context>` block. But neither call site in `translation-session.service.ts` passed any context, so the block was always empty. The ruler's errors are the kind only context resolves: "ai" is "AI" or "whoever" depending on what the conversation is about.

Nothing was shipped on that reading. The polisher was replayed over the 162 judged turns (`benchmarks/translation-judge/review-arms.mjs`), as "arms", with `deepseek-v4-pro` as the reviewer. The calibrated judge graded each arm, and `compare.mjs` compared them turn by turn against the stored lines.

|                                      | vi→en serious `mt`                      | en→vi serious any | mean CometKiwi |
| ------------------------------------ | --------------------------------------- | ----------------- | -------------- |
| stored                               | 23.7%                                   | 10.0%             | 0.753          |
| polisher, no context (what prod ran) | 9.2%                                    | 8.8%              | 0.767          |
| polisher, with the earlier turns     | **1.3%** (−22.4 points, [−40.4, −11.6]) | 8.8%              | 0.768          |

- **Fixed and broken:** with context, the pass fixed 18 vi→en turns and broke 1, by dropping "ăn ở". Reading the fixes, "with whom" became "in AI" and an invented phone call was removed.
- **Cost and latency:** the reviewer's p95 is 2.5 s, inside the 8 s polish window, at about $0.0009 a turn.
- **What shipped:** the polisher now gets `ConversationContext.recall` read before the turn is remembered, so it never sees itself as its own context. A split turn's pieces each add their predecessors.

Two things remain:

1. **Prod polishes on `gpt-5.6-sol`, not DeepSeek.** The arm is to be re-run on it once Command Code's weekly window reopens (2026-11-04).
2. **The gain depends on the polish running.** The user decided that when Command Code is spent, the draft stands. The stored lines improving even under the no-context arm suggests the polish rarely reached them.

The plan and its reports were removed with the `plans/` tree; they remain in git history before the commit that retired them.

## The live line is typed in, not dropped in (02/11/2026)

The user reported that live text arrived word by word, sometimes several words at once, and did not feel real-time on either pane. Two causes, both upstream of the screen. The recogniser re-reads the whole utterance at a 300 ms cadence with one read in flight, so each update adds one to three words. And every new provisional translation is a new generation, which the reducer replaces rather than extends: the line blanked to its first token and regrew.

Neither cause was fixed at the source. A faster cadence or a streaming recogniser would cost CPU that the shared prod VM does not have. The fix is presentation only:

- **A grapheme reveal engine** spreads each update over the frames until the next one is expected, learning that interval from arrivals. Vietnamese is often decomposed, so it counts graphemes and never draws a base letter before its tone mark.
- **It never jumps.** A line that falls behind types faster instead of showing the rest at once: at most three graphemes per 60 Hz frame on the source line and four on the translation. The user chose this over a draft that snapped past a backlog cap, and chose four for the translation from the measured trade-off below.
- **A revision is a substitution.** The changed words are replaced in place at once and only new text is typed.
- **Hold-until-diverge, revised to hold-while-shorter.** While a new provisional translation is shorter than the one on screen, the old one stays. It is released when the new one catches up, or after 400 ms without an update. It lives in the web hook, not the shared reducer, because pacing is presentation.
- **Frames come from the drawing window.** The caption window is a Picture-in-Picture or popup document that stays visible while the opener tab is hidden, and a hidden tab's frames do not run.

**Measured on a real conversation, which the unit tests could not have caught.** One 155-second recording (23 turns) was replayed over the prod socket under the owner's account. The server events were timed, then drawn through the shipped reducer on a simulated 60 Hz clock: once as delivered, and once through the engine.

The first engine diffed by common prefix: what no longer agreed was cut, then retyped. On this timeline it blanked the source line 85 times, against 12 as delivered, and trailed by 3.8 s at p95. Of 144 source revisions, 88 changed one word near the start of the line and left the rest as it was. The recogniser substitutes; it does not retract. Replacing the changed words in place fixed it.

|                                | as delivered | engine, source cap 3 | engine, translation cap 3 | engine, translation cap 4 (shipped) |
| ------------------------------ | ------------ | -------------------- | ------------------------- | ----------------------------------- |
| graphemes added per frame, p95 | 19 / 23      | 2                    | 3                         | 4                                   |
| reveal lag, p95                | 0            | 300 ms               | 400 ms                    | 283 ms                              |
| translation blank-outs         | 9            | —                    | 0                         | 0                                   |
| source blank-outs              | 12           | 12                   | —                         | —                                   |

- **Per-frame ceilings.** Translation text arrives a sentence at a time, at up to ~230 graphemes/s, so its lag is set by the ceiling rather than by the pacing. The plan's p95 ≤ 2 per frame gate was unattainable from that input and was replaced by "never above the ceiling" (0 breaches).
- **Source pacing.** The source line finishes each update in 0.7 of the expected interval; at the whole interval it trailed by 383 ms at p95.
- **The remaining source blank-outs** are the recogniser genuinely shortening the line, and they occur as delivered too.

Known limits:

1. The lag metric is per grapheme position, so it cannot see a held translation that is stale but the same length.
2. A substitution that shifts word boundaries can leave a cut-off word at the cursor for a few frames, until the new text is typed past it.
3. The recogniser flipped a line's opening words back and forth 9 times in 277 source updates. The display shows that as it is, rather than smoothing it over and lying for a cadence.

## Every change to transcript text is typed, not swapped (03/11/2026)

The user reported that the live line still jumped after it was typed in: words vanished when a sentence was revised or its spelling corrected, and they asked that text going away be erased one character at a time, like text arriving. The same recorded conversation (155 s, 23 turns) was replayed through the shipped engine to find where. Typing was not the problem. Replacement was:

- **At finish**, the live line was removed and the finished turn appeared above it as a new list item, with a meta row and different words. Against the live line's last text, the final translation differed in about 60% of its words (median 13 of 21), and the source in a median of 6, because the typeset rendering rewrites numbers and punctuation ("bốn giờ" → "4:00").
- **While speaking**, 144 of 368 source updates revised earlier words (median 2, at most 6), and 52 shortened the line. The engine swapped the changed words in a single frame.
- **After finish**, a block's translation was rewritten whole 0.7–1.7 s after its last turn, while the reader was on it, and polished translations replaced drafts the same way.

What changed:

- **A word-level morph.** The two texts are aligned word by word (LCS over words and spaces), and each changed word is erased from its right end and its replacement typed where it stands. The words around it never move. The script is planned once per change, not re-diffed each frame, because a half-erased word aligns differently and a fresh diff could erase text it had just typed. An inserted word carries its space in front, so `Hi th my` is drawn rather than `Hi thmy`.
- **Erasing shares typing's budget** (the user's choice), and an empty target is erased rather than cleared.
- **Finished lines morph too, bounded at 800 ms** (the user's choice over an unbounded morph and over leaving them instant). A long block types faster than the live ceiling (up to 10 graphemes a frame was measured) to finish in time. This is a deliberate exception to "no animating a line while it is being read".
- **The handoff.** Each transcript keeps a registry of what its live lines showed and where. A finished turn starts from those words and morphs to the final ones, and a new list item slides from the live line's painted position into its own. Both are measured in a microtask after the commit, because the scroller pins the view after the children's layout effects. A turn with no live line types in if it is one of the two newest blocks; an item that remounts under a new group key starts from the text it already showed; the transcript's first render is drawn whole.

Measured on the same recording through the reducer on a simulated 60 Hz clock, old engine against new:

|                                   | old source | new source | old translation | new translation |
| --------------------------------- | ---------- | ---------- | --------------- | --------------- |
| frames changing more than the cap | 113        | 0          | 11              | 0               |
| most graphemes changed in a frame | 29         | 3          | 62              | 4               |
| time to reach a target, p50       | 183 ms     | 233 ms     | 317 ms          | 350 ms          |
| time to reach a target, p95       | 317 ms     | 367 ms     | 433 ms          | 667 ms          |

Settled lines, 800 ms bound: the morph at finish took p50 317 ms / p95 683 ms on the source and 517 / 783 ms on the translation; block retranslations took 783 ms.

Then in Chromium, by a temporary dev page that replayed the same timeline through the real reducer and `ConversationTranscript` (not committed), sampling the DOM every frame for the whole replay at 1440×900 and for 60 s at 768×1024 and 375×812. The largest change to all transcript text in one frame was 9–14 graphemes, which is several lines each within their ceiling; before the type-in rule for turns with no live line, it was 305. At finish the newest sentence moved 0 px and −6 px in the two frames where it changed element. With `reducedMotion: 'reduce'`, every sampled line was drawn whole and no element transitioned.

**Cadence.** Moving from the swap to the morph alone cut the stalls of 100 ms or more before an update, while speech continued, from 111 to 89 (41.9 s to 22.8 s in total). Draining at 0.85 or 1.0 of the interval instead of 0.7 cut them to 80 and 71 but put the source p95 at 400 and 450 ms, so 0.7 stays. A translation ceiling of 5 or 6 left its p95 at 667 ms: that figure is set by the 400 ms hold before a shorter translation is released, plus the morph, not by the ceiling.

Known limits:

1. The translation now takes longer to reach a new target (p95 433 → 667 ms), because the words it replaces are erased instead of swapped. That is the cost of the requested behaviour.
2. The transcript scroller pins the view instantly when a line wraps, which moves the text up by a line height in one frame (up to 44 px measured). It is a deliberate scroller rule and was left alone here.
3. A live turn that is abandoned, or whose translation is withdrawn on a pane that shows nothing else, still disappears at once: the line unmounts with its state.
4. An item remounted by a group-key change starts from the text of the groups its turns were in. When groups merge, that is the joined text; when a block splits, each half is drawn whole rather than both starting from the full old text.
5. The first piece of a split turn starts from the parent's whole live line and erases the words that belong to the second piece, which then types in. Not seen as a jump in the replay, but it is a regrowth.
6. Turns restored into a transcript after its first render are drawn whole, except the newest two blocks, which type in.

## A dropped closing sentence, a seam period, and a polish that no longer stops (03/11/2026)

A prod English podcast (`0f6b735a`) was checked against Scribe v2. STT came in at 1.15% WER, and speakers were right on 43 of 44 rows. The visible damage was in the translation, and none of it ran through a polish: Command Code's window was spent at the session's first call, and the polish had no fallback.

- **A closing sentence the translator treats as its own task is deleted.** "That's four steps when it should just be two. Understand and respond." lost its second sentence in 19 of 20 runs. The ruler had the same line from an earlier recording (`3a66b74e#25`), as its only major mt omission. Rule 2 already forbade this, and the prompt-injection corpus (201/201) had no row of the shape.
  - Stating the sentence count in the closing reminder took a 24-sentence probe from 6/72 failures to 0/120. The hardest case still fails 11 of 20, so it is a reduction, not a fix.
  - A sentence-count guard was rejected. It flags 7 of 76 vi→en turns whose restored punctuation merely merged differently.
  - What fixes it is the polish: 28 of 30 runs on either DeepSeek model.
- **The polish now falls back to DeepSeek direct** while Command Code is out, or while its polish model is refused. This reverses the earlier decision to let the draft stand. The old reasoning, that the drafting host "buys nothing", was measured wrong, so the user asked for a benchmarked fallback.
  - Arm 2 over the 162 judged turns, vi→en serious mt: stored 23.7%, `deepseek-flash` 6.6%, `deepseek-v4-pro` 1.3%. en→vi was the same on both.
  - v4-pro ships, at about $0.001 a turn. It bills the same DeepSeek key that prod translation falls back to.
- **A ceiling cut's period reached the block translation.** The screen drops a piece's closing mark when the next piece opens in lowercase, but the server joined the raw pieces for `client.block.retranslate`. So "…native language. and then…" came back as "…tiếng mẹ đẻ. và sau đó…" in 8 of 8 runs, and the repaired text came back clean in 8 of 8. Both sides now join through `joinAtSeams` in `@chatofy/types`.

**A short word at either edge of a turn is now attributed to the speaker who said it.** "…discuss it with | friends. — Absolutely" put "friends." on the next speaker, and "…our brains. | Perfect." put the next speaker's "Perfect." on this one. The split planner never trusted a piece under 500 ms.

- **What a short piece's vector can do:** on eight Scribe-diarized recordings, a 150–500 ms piece's cosine to its own speaker's speech had a 10th percentile of 0.03–0.20, so no threshold can tell. Comparing it against two voices put it right in 31 of 36 cases.
- **Opening:** a short opening is compared against the previous turn's vector and against the rest of its own run. If it is closer to the previous turn, it is split off and sent with that turn's vector, so the client puts it under that speaker, and display grouping joins it to their line.
- **Closing:** the next turn's voice does not exist when the plan runs, so a short closing is split off and its words go out at once, while only its label waits (`HeldClosingVoices`). When the next turn's own voice arrives, the piece is sent with whichever of the two it is closer to.
  - It waits only while a later turn is already open on the connection. Otherwise, as when the user stops, it is sent at once with what it had before. It also waits at most 12 s.
  - Rewriting a line already sent was rejected: the client ignores a second embedding for a turn, and changing that would touch mobile and the extension too.
- **"Short" is measured two ways.** The ceiling is the VOICE inside the piece: in prod, "Perfect." spanned 650 ms with the hangover, was judged on its own vector, and landed on the wrong speaker, though only about 400 ms of it was voice. The floor stays on the span (200 ms): an opening holding 140 ms of voice in a 260 ms span was placed right.
- **Measured on the same recordings, replayed through the capture pump and the real planner:** 6 of 6 openings and 8 of 8 closings were marked right. Words on the wrong speaker went from 150 to 144 of 3,646, against a baseline that credits every short vector the client clusters, and nothing was made worse. The prod "Perfect." cut, rebuilt from the saved rows, goes to the next speaker.

Report: `plans/reports/brainstorm-261103-1111-en-podcast-conversation-improvements.md`.

## Blocks threw away the polish, and three fixes that measured no gain (03/11/2026)

A prod English interview (`7a5c5edb`, en→vi, 3 min 22 s) was checked against Scribe v2 and the translation judge. Hearing was within 6.5% of Scribe, mostly backchannels. The judge found 1 serious error in 28 turns. The polish fallback ran 42 of 42 times while Command Code was out.

- **A block's translation replaced the polish its pieces had.** After a forced cut the client asks for the pieces to be translated as one block, and shows that text in place of the pieces' translations, polished or not. The block call carried no context and was never polished, so every forced cut undid the polish measured on 02/11.
  - Blocks are now answered with the draft at once, then again with the polish once it lands. The polish gets the source of the segments finished before the block, never the block's own, and the second answer repeats the first one's display, because the client replaces the whole entry. It has its own budget key, so it cannot refuse a block retranslation.
  - On the judged corpus, block rows were marked by timing: a row whose successor starts ≥ 8 s later spans a cut. On those 57 rows, the share with a serious error went from 26.3% to 10.5% (10 fixed, 1 broken; vi→en 37.5% → 12.5%). en→vi was unchanged on the corpus and on 7a5c5edb's seven blocks.
- **The interview's one serious error is not fixed by anything in the block path.** "So my goal is to help that audience. | See the future that you see…" came back as an imperative ("Hãy nhìn…") in 10 of 10 runs with no context, 10 of 10 with context, and 10 of 10 polished. A polish of a re-translation with context avoided "Hãy" twice, still as the same fragment. The source carries the sentence break, at a hangover seam outside the block, and the prompt forbids finishing a sentence from context. The decision rule written before measuring did not cover this case: shipping the block polish was decided on its corpus result, with "ship nothing" recorded as the counter-reading.
- **A clause that went missing still has no cause.** Turn c75158bd was finalized as "politics." while the same audio, decoded again and replayed twice on prod through the shipped client (voice on and off), always returned the whole clause. The client sent the audio; a stale speculation, a busy sidecar, the speaker split and partial fallbacks were all ruled out; the recording shows no echo of the translated voice. The metrics line now also says which path wrote each final (reused speculation, fresh decode or split), with its bytes, the speculation's offset, and the final's characters, words and gate speech. Counts only.
- **Telling the polisher the earlier translations did not keep the address form.** The guest went from "bạn" to "anh/chị" to "ông". With the delivered translations in the context and an explicit rule, switches stayed at 3 on the interview and 10 on the 80 judged en→vi rows. Reverted.
- **No change to speaker splitting helped the interview's three interjections.** "You can ask me…" is overlapped speech the planner already splits as well as it can. "We've covered- | God, I'm…" and "Not enough math." have no pause at the voice change. A 200 ms pause floor took wrong-speaker words from 161 to 102 of 4,256 over 10 recordings, but that harness credits every span with its own majority speaker, so more splits score better by construction. It fixed none of the three cases. The harness now lives in `benchmarks/speaker-id/edge-replay/`, with a per-case tracer.

## Words lost at a ceiling cut are recovered on the block (04/11/2026)

A prod English lesson (`5ba1c1c1`, en→vi, 104 s) scored WER 1.07% against Scribe, 20 of 20 speaker labels right, and 0 of 20 serious translation errors. The one real loss was at a cut: "Exactly, and this is crucial" was saved as "Exactly. crucial". The cut fell just before "crucial", and every crop ending there returned "Exactly.", with or without the speaker split.

- **Inserting beat every other arm that was safe on both languages.** Replayed through the capture pump on 7 English and 6 Vietnamese recordings, 156 forced cuts, against Scribe. Today was 4.02% and 5.98%. Words were added at 6 cuts, and all 6 were right: 3.71% and 5.83%.
- **What lost, with numbers:**
  - Re-decoding the whole block: 4.63% on English, worse than today, and long chains hit the sidecar's memory limit. It looked like the answer on the one seam that started this.
  - Replacing text from the seam window: 3.48% on English, but 6.89% on Vietnamese, where it deleted an 18-word phrase.
  - 300 ms of trailing silence on every turn: 3.67%, 8 new errors, and it invented endings ("And this is correct.", "crazy.", "critical.").
  - Giving the next turn the previous 2.5 s as left context: 3.71% with 5 new errors, though it was the only arm that could reach live speech.
- **Two things only the code showed:**
  - English blocks sent no `display`, because a display needed a restore, so the words would never have reached the screen.
  - A voice change can leave the left side a single word, "Exactly.", which two-word anchors miss. One-word anchors are allowed only for a side that is one word in total, at the clip's edge. Short-piece replays at 0.8, 1.4 and 2 s added 17 English runs. One was a mishearing, "see" for "sleep", on a 0.8 s piece.
- **Review found the first version could insert wrong words.** Its two-word anchors took the earliest match, so a clip reading one word differently could re-insert words a turn had kept, and the spec and ruler both missed it because their clips were clean. The clip now has to agree with both turns up to its outer word, on at least 3 words or a whole shorter side, and a gap that repeats a turn is refused. All six real recoveries survived, and the ruler now flags duplicates.
- **Reads are bounded by what was spoken.** Each cut is read once, however often its block grows, one at a time per block, with a 1 s budget, because the sidecar refuses rather than queues and a block has about 3 s of grace at the end of a run.
- **Local end to end:** the recording went through the shipped client against an API on this branch. The row came back as "Exactly. And this is crucial because…", translated "Chính xác. Và điều này rất quan trọng vì…". Speech already played does not change.

Ruler: `benchmarks/seam-repair/`. Report: `plans/reports/brainstorm-261104-1416-seam-word-loss-and-conversation-defects.md`.

## Meetings measured on production for the first time (05/11/2026)

The feature had never been measured on production, so everything before this was a dev-stack number on synthesized speech.

- **The largest loss was one line of relay logic.** Every turn's polish was computed and paid for, about 18% of the calls, and then dropped, because the relay closed a turn at its final. Keeping it took vi→en serious errors from 39.1% to 19.6%, with 11 turns fixed and 2 broken (sign test p ≈ 0.02).
- **It still misses the gate.** Against `/translate` on the same audio, 17.1% and 4.9%, the meeting is +2.5 and +4.2 points against a limit of +2. Each direction is one turn over.
- **The projection was wrong.** Judging the discarded polish predicted 13.0%. The real run gave 19.6%, because only 8 of 72 polishes repeat word for word, so translation variance alone is larger than the 2-point margin. A margin that tight needs more conversations than two per direction.
- **An interim comparison misled.** Older stored rows put `/translate` at 38.1% on vi→en. The real one-way run gave 17.1%, which turned "parity" into a clear failure as shipped.
- **Hearing is mostly slicing.** Per-turn word error is 8.0% vs 6.8%, but 5.0% vs 4.2% concatenated: the ruler's 20 s floors cut turns `/translate` never cuts. The ruler also records `sourceText`, not `display`, which the stored rows corrected: `repairDisplay` did not change word error.
- **Raising the turn ceiling was rejected on measurement.** At three continuous speakers 6/8 cut loss from 27% to 10%, but only 79% of turns had a voice, and audio came about 2 s later. The whole-turn VieNeu lock stays the bottleneck.
- **Not measured.** Echo on real speakers and a call across two networks. TURN connected on Cloudflare for the first time.

Ruler: `benchmarks/conference/`.

## The latency baseline: speech, not the display, is the wait (10/11/2026)

Each turn's log line now records how long it spent in each stage, counted from the endpoint (PR #323). The latency baseline was a replay of 5 recordings against production, 81 turns with voice on and 81 with it off, all translated by `deepseek-v4-flash-fast` with no fallback.

- **The display waits are nearly free.** The plan was to stop speech waiting on display restore and corrections, on the recognizer-fusion alternate, and on the speaker embedding. Measured, they cost 0–65 ms p50. A reused speculation hides them, and the embedding finishes about a second before the line. All three phases closed on their gates.
- **The two large terms are not ours to shorten in code.** The time from the end of STT to the first translation token is about 500 ms p50, and that is the provider's response. The rest of the translation streams in about 250 ms, under the 400 ms that clause-streaming would need to pay off.
- **Local TTS to first audio is 730 ms p50 (p95 1.7 s) for English.** The 231 ms on record was VieNeu streaming frames on en→vi turns, and the baseline's en→vi turns agree (255–423 ms). Kokoro synthesizes the whole first clause before any audio. On isolated turns the wait grows with text length (r=0.95, about 14.6 ms per source character). Queueing on the shared lock touched only 8 of 79 turns, and it explains the extreme tail: one 3.76 s stall ended 2 ms after the previous turn's stream finished.
- **End of speech to first audio, vi→en:** 2.16 s p50 when the speculation missed, 1.54 s when it hit. With voice off, the line arrives at 0.48 s (hit) and 1.29 s (miss).
- 59% of turns are speaker-split candidates. Any change that leaves the split path untouched reaches at most the other 41%.

Ruler: `benchmarks/latency/`.

## English speech waits on its first clause; Vietnamese has room (11/11/2026)

Two follow-ups to the latency baseline, both replayed against production.

- **Local Kokoro's first audio is the first clause's synthesis time.** Each replay row now keeps the translation each final carried. Over 67 vi→en turns that were not queued behind earlier audio, request → first audio fits 201 ms + 15 ms per character of the first clause, with r = 0.96. Against the whole line's length, r is 0.22. The median first clause is 42 characters, and the p50 wait is 0.8 s. Kokoro, through sherpa-onnx, makes a clause's audio in one piece, and the sidecar cuts clauses only at punctuation. A shorter first clause is the lever. The fit says a 20-character cap would bring p50 to about 0.5 s.
- **A second Vietnamese TTS process is not needed for one speaker.** Two English recordings replayed en→vi with voice on (45 turns) held VieNeu about half the speech time, and no turn ended `engine_busy`. The 0.94–0.97 occupancy on record came from the dev stack with fake-audio peers. Three turns (7%) waited 2.3–3.5 s behind the previous turn's synthesis, where earlier audio was usually still playing. The phase closed on its gate.

Ruler: `benchmarks/latency/` (`--run-tag baseline-capacity`, `clause-voice`).

## Cutting Kokoro's first clause where a speaker would pause (11/11/2026)

Kokoro synthesizes each clause whole, so English first audio waits on the first clause: 201 ms + 15 ms per character on production (r = 0.96).

- **A word-boundary cap was rejected.** Cutting at 20 chars brought synthesis of the head from 711 to 409 ms offline. It also produced cuts like "Principle single | origin" that the owner found unnatural.
- **What shipped (PR #326):** a cut only in front of a subordinator, a coordinator or a phrase-level word, with guards for names, pronoun objects and spelled-out ranges. A clause with no such place stays whole. At seams the sidecar made, Kokoro's padding (about 95 ms before and 150 ms after each `generate`) is trimmed to 80 ms.
- **Automatic judges could not see the cut.** ElevenLabs used as a reference reader pauses 35–80 ms between almost every word, so its pause at our cut points did not separate bad cuts from good ones (gap percentile 0.53 vs 0.55). UTMOS scored every version about 4.4, cut or whole. The owner could not hear trimmed from untrimmed seams either.
- **Production:** about 17% of turns get cut. On a quieter host, those turns reached first audio in 549 ms p50, against 924 ms before. Uncut turns stayed within noise of the pre-deploy fit (+15 ms). vi→en TTS request → first audio p50 went from 801 to 720 ms. Two earlier after-runs, on a host loaded by another project, showed about −190 ms on cut turns and slower uncut turns. A translation-prompt nudge for an earlier comma moved the median first clause only from 24.5 to 22 chars, and was dropped before judging.

Ruler: `benchmarks/latency/` (`clause-voice`, `clause-natural`, `clause-natural-warm`, `clause-natural-quiet`).

## A dropped socket no longer ends a conversation (11/11/2026)

Prod conversation `09ddb1a2` (one-way en→vi, 163 s) ended with "Connection to the translator dropped".

- **What broke.** The browser's socket died between the browser and the Cloudflare edge. cloudflared logged no edge reconnect that day, and HTTP through the tunnel 1 s later succeeded. The API never saw the close: the open turn waited 32 s for the idle sweep, and the last finished turn (154.4–163.6 s, 35 words) was translated and voiced into a dead socket and is missing from history.
- **Why it hurt.** Nothing pinged `/ws/translate`. The client stopped on any close. Conversation state (context, voices, priors) was keyed by socket. The per-user ceiling of 3 turns still counted the dead socket's turns, so a fast reconnect would have earned `too_many_turns`.
- **What shipped.**
  - The client reconnects and re-sends the turns the dead socket never answered.
  - The server joins the new socket to the conversation through a `resume` key, frees the dead socket at once, and keeps a cleanly closed socket's history for 30 s.
  - A 15 s heartbeat.
  - A client watchdog.
  - A `client.connection.report` line, so the next drop can be attributed.

  Details are in [data flow](architecture/data-flow.md#dropped-connections).

- **Measured locally** against the branch API, with a proxy that kills the client leg and leaves the API's end open:
  - The forced drop at 45 s kept 19 of 19 turns, the same as the undisturbed run, with 1 reconnect, 1 re-submit, `down=509ms` and no server errors.
  - With reconnect off, the heartbeat freed the half-open socket 30 s after the drop.
- **Measured on production** after the deploy, on the same recording:
  - The forced drop kept 19 of 19 turns, with 1 reconnect, 1 re-submit and `down=593ms`. The API logged `socket.superseded previous=open` and the `connection.report` line, and no `too_many_turns` or `idle for`.
  - Through the Cloudflare tunnel, a socket that never answers pings received the API's ping and was terminated after 28 s, so the edge forwards pings end to end. The heartbeat therefore also catches a dead browser leg.

Ruler: `benchmarks/socket-drop/`.

## The app frame stops being a stack of cards (12/11/2026)

The owner found the sidebar, the page headers, the notices and `/preferences` hard to use, and asked for no more screens built from plain cards.

- **What shipped.** The frame now follows Linear. The sidebar has two captioned groups (Translate, Library), with Settings and a credit line in its footer. The topbar is a breadcrumb whose last crumb is the page's `<h1>`, and pages put their actions there. Below `md` a tab bar replaces the sidebar.
  - Outcomes are toasts (`lib/notify.ts`). Short tasks open a `Dialog`, and deletes and sign-out go through an `AlertDialog`.
  - App screens sit on the page ground with hairlines and draw no card at rest. History and Glossary are list-beside-detail, and the meetings lobby is one column.
  - `/preferences` and `/account` became seven `/settings/*` pages, with 308 redirects. Polar now returns to `/settings/billing`.
  - The rules are in [design guidelines → The app frame](design-guidelines.md#the-app-frame).
- **Two bugs that predate the redesign.**
  - The accent gate's rename row waited a fixed 20 ms for the menu's close animation, which was too short on a loaded CI runner. It now waits for the deferred screen.
  - Glossary terms never load or delete, because the API issues cuid ids while both schemas demand a uuid. Filed as issue #339, outside this change.

## Decision models (Jev, Gemini Decision 1): a narrow polish-gate pass, no LID role (14–15/11/2026)

Could a model that answers typed questions with probabilities, instead of writing text, decide when a paid call is unnecessary? TypeSafe Jev (`jev-1.14.0`) and Gemini Decision 1 were measured offline against bars fixed before the runs. Details and commands are in `benchmarks/translation-judge/README.md` ("Decision models") and `benchmarks/lid/README.md` (`conv-r5-decision`).

- **D1, skip the polish when the draft is faithful.** On the 162 judged turns, Gemini with earlier turns as context passes the pre-set pooled bars narrowly: 1 of 20 serious-mt drafts missed, 59.3% of polishes skipped, 1.9% serious after gating, and the skip-edge bar over "polish vi→en only" cleared by about two turns (+16.0 against 15). Recall is 19 of 20 (Wilson 0.76–0.99). One miss is the LOCO floor.
  - Inside vi→en, where 18 of the 20 positives are, it skips 38% and serious goes from 1 to 2 of 76.
  - Without context Gemini fails. Jev fails on misses (2) and flips (5.6–7.4%; Gemini is deterministic). The AUC difference between them is not significant (−0.032, interval −0.104 to 0.016).
  - The gate also fires on 13 of 16 turns whose serious error is one of hearing, not mt.
- **D2, catch a dropped clause or last sentence.** Both pass: 10/10 omissions, 20/20 trailing drops, 4/40 (Gemini) and 1/40 (Jev) clean translations flagged.
- **D3, audio LID.** Inline replacement was NO-GO before measurement (about 1.1 s against the 150 ms gate). Gemini alone hears short Vietnamese far better than Whisper base (0.960 vs 0.745 two-way) but is worse on English (0.862 short; 6.5% of real long en turns go to vi or zh). As a final-turn arbiter at prod's 0.6 threshold it is consulted on 101 of 7,946 turns (57 en/vi): short vi 0.772 and `err_after_fallback` 0.064 both fail, so the arbiter fails the two bars it existed to fix. At 0.9 both short bars are crossed, report-only, on a threshold chosen on the scored set. Whisper's short vi errors are mostly confident ones (34 of 38 at 0.6 or above), so its confidence is a poor router for Gemini.
- **What it permits.** A shadow run of the D1 gate only; the polish is not skipped. No decision model replaces or arbitrates LID. Latency was measured from the dev desk (Gemini 418/723 ms p50/p95 on text, about 1.1 s on audio), not the prod host. Spend: Gemini 714 text and 7,947 audio calls on the free tier, Jev 1,542 calls for about $0.04.

## A dropped sentence is restored by the polish, then discarded by its length guard (15/11/2026)

Before building an omission check (the decision-model benchmark's D2), its 30 positives were sent through the prod polisher (`gpt-5.6-sol`, with context). Bars were committed first; details are in `benchmarks/translation-judge/README.md`, "Omission after polish".

- **11 of the 27 confirmed positives survived** (Wilson 24.5–59.3%). The pre-set stop was at most 2, so the gate read continue.
- **The survivors are the guard's, not the model's.** Of the 16 confirmed positives the polish was allowed to rewrite, all 16 lost the omission. 10 survivors had a restored answer discarded by the polisher's `2 × draft + 40` length guard; judged as translations, those 10 answers hold the omission in 0 of 10. The 11th was declined.
- **Why:** the guard measures the answer against the draft, and a draft that dropped a sentence is short. A restore therefore looks like a runaway answer (the context translated too, or commentary), which the guard exists to stop.
- **Decision:** the detector and its re-polish action were not built, because a re-sent polish meets the same guard. The next change is the guard itself. A bound on the longer of draft and source accepts all 10 captured restores, but how often it would admit a real runaway is still unmeasured. That needs its own bars and a raw-answer replay of the 162 judged turns before `packages/ai-providers` changes.
- **Spend:** 30 Command Code calls and $1.78 of judge spend.

## The polish length guard widens to 1.3 × the source for en and vi (15/11/2026)

The guard (`2 × draft + 40`) threw away restored sentences because a draft that lost one is short. Two rules were measured against bars committed before each run; details are in `benchmarks/translation-judge/README.md`, "Polish length guard".

- **The first rule, `2 × max(draft, source) + 40`, failed.** It kept all 10 restores but rejected only 15 of 20 synthetic runaways on short drafts, against a bar of 19. A runaway that also translates the earlier turns fits under twice a long source whenever those turns are shorter than the current one. Today's guard has the same hole, though it rejected 18 of the 20.
- **The shipped rule, `max(2 × draft + 40, 1.3 × source + 40)`, cannot reject anything today's guard accepts.** On held-out runaways it admitted none that today's guard rejects (0 of 25 clean, 0 of 14 short-draft). Post-hoc, it accepts all 10 restores.
- **A replay of the 162 judged turns found no runaway at all:** 0 of 162 raw answers ran over either bound, which puts the rate below about 2.3%. It also found no fresh restore, so its regression check is inconclusive (no answer rejected today, nothing to judge). That is allowed by the bars, and the claim rests on the held-out set.
- **Chinese targets keep the draft bound,** because a zh translation is much shorter than its source.
- **Spend:** 162 of 170 Command Code calls, $0 of judge spend.

## The polish invented COVID; en→vi edits can no longer add an unsupported capitalised name or number (20/11/2026)

A prod en→vi conversation (an IELTS mock interview, 268 s, 50 turns) was checked against a Scribe v2 transcript and the `claude-opus-5-5` judge, 3 repeats each. Two turns (4%) carried a serious error and 42% a minor one, which matches the 2026-11-02 en→vi baseline.

- **One serious error was invented, not misheard.** The interviewer said "since h- uh, childhood?". The client's 8 s ceiling cut fell in the 280 ms pause after "h-", so the turn was heard as "Have your hobbies changed since hoping?", and "childhood?" opened the next turn under the other speaker. The saved line read "kể từ khi đại dịch COVID-19 xảy ra".
- **Replay put the invention in the polish, not the translator.** `deepseek-v4-flash-fast` translated the turn literally 10 of 10 times without context, and 4 of 5 with it (once "kết hôn"). `gpt-5.6-sol`, on the prod prompt, turned that literal draft into COVID 5 of 5 times, and kept a COVID draft 5 of 5. The voice reads the draft, so the listener heard "hy vọng"; only the saved and displayed line was wrong.
- **Two prompt rewrites did not stop it.** "Never add a name, event or fact the transcript lacks" still gave COVID 2 of 5 times, while it kept the needed repair "depends on the league" → "tùy từng tuần" (3 of 3). "A repair must sound like what was heard" gave COVID 5 of 5.
- **A guard on new names cannot run on vi→en.** An offline version of the check, run on every direction and rejecting an edit that adds a digit, or a capital past a sentence's first word, absent from the transcript, the draft and the context, rejected 19 of 78 vi→en and vi→zh rewrites in the stored prod-polisher replay. Those include the best name repairs ("mode of adrec" → "Dario Amodei of Anthropic", "VDI" → "VNeID").
- **Shipped: the guard on en→vi only** (`packages/ai-providers/src/text/polish-unsupported-names.ts`). The name repairs seen in the replay were all vi→en; none of the 56 en→vi rewrites needed one. On the stored replay, the shipped function rejects 0 of 56 en→vi rewrites, which puts its false-rejection rate below about 5%, and it touches no other direction. It rejects all 12 recorded COVID answers. Those come from one incident, so this shows the guard catches that form, not a recall figure.
- **Rejections are now visible.** A polish discarded by any guard logs `rejected=empty|length|script|name` on its `llm kind=polish` line. Before this, every guard returned null silently.
- **Known gaps:**
  - The guard catches the form of an invention, not the act. An invented event in lower case ("kể từ khi đại dịch xảy ra") still passes, and so does a name that opens a sentence without a digit.
  - It fails closed, keeping the draft, on some real edits: words turned into digits ("hai mươi lăm" → "25"), "5 giờ chiều" → "17 giờ", and exonym swaps ("Hoa Kỳ" → "Mỹ").
  - The `rejected=name` rate on prod decides whether to widen it.
- **Recorded, not fixed:**
  - The ceiling cut is the root cause, and 18 of 58 server turns in this interview were forced cuts.
  - Parakeet heard a 0.6 s "Okay." as "Don't care." ("Không quan tâm"), the other serious error.
  - Short dictated phrases were split into pieces translated and spoken alone ("describe a time" / "when you helped a stranger").
  - The speaker split left "Yes, I understand." (140 ms gap) inside the interviewer's turn.
- **Spend:** 41 Command Code calls, 1 Scribe call and $1.58 of judge spend.

## The 8 s ceiling cut was not the cause; a sub-300 ms handoff was, and no split rule for it shipped (20/11/2026)

The entry above blamed the ceiling cut for "since hoping?". Replaying the recording through the capture pump and the real planner says otherwise.

- **The cut lands in real pauses.** All 15 replayed forced cuts in that interview fall in 280–980 ms gaps by Scribe timing; none is inside a word. Over 10 diarized recordings, 22 of 138 forced cuts have a speaker change within 2 s after them, and only 3 of those changes come at a gap under 300 ms. A wider quiet requirement would still have cut at the incident's 280 ms stammer pause.
- **The defect was the handoff.** The next turn opened with the interviewer's "uh, childhood?" and the candidate followed 260 ms later. The speaker split only considers pauses of 300 ms or more, found none, and the whole turn went to the candidate, so the two halves of the question never shared a speaker and were never repaired together.
- **The span-majority ruler cannot judge a pause floor.** It credits every span with its own majority speaker, so more splits score better by construction (the 161 → 102 number recorded on 03/11). A fair ruler sends the spans through the real client clusterer (`auto-attribution.ts`, settle path), maps clusters one-to-one to Scribe speakers and scores every word. On it, over 10 recordings and 4,525 words:

  | Floor                                                                              | Wrong words | Spans | Same-speaker carves | Changes caught | New phantom on mono audio |
  | ---------------------------------------------------------------------------------- | ----------- | ----- | ------------------- | -------------- | ------------------------- |
  | 300 (shipped)                                                                      | 388         | 145   | 10                  | 60 / 113       | —                         |
  | 260                                                                                | 365         | 183   | 20                  | 70 / 113       | 1 of 7                    |
  | 200                                                                                | 349         | 217   | 31                  | 73 / 113       | 1 of 7                    |
  | 200 only after a forced cut                                                        | 383         | 153   | 12                  | 61 / 113       | 0                         |
  | 300, plus a 260–300 ms pause when both flanks are ≥ 500 ms and their cosine < 0.20 | 365         | 167   | 13                  | 70 / 113       | 0 of 7                    |

- **The banded rule passed two of three bars and failed the third.** Decoding its 13 changed turns piece by piece with the prod models cost no words (21 vs 23 errors over 242 words), and its 4 new wordless pieces decoded empty. But the cosines it admits sit on the bar: 5 of 14 at 0.18–0.19, against a rejected minimum of 0.204, and two of those five are on Scribe-confirmed single-speaker recordings, which avoid a phantom only because the Silero gate drops the piece. The bar was also picked on the same recordings. Not shipped.
- **Bigger attribution losses are in the clusterer.** One recording loses 202 words at every floor to an early merge of its two voices that never recovers, and the two-cluster cap costs about 80 words on the two three-speaker recordings.
- **Spend:** none. CAM++ and the STT models ran locally from the host model folder; nothing touched the prod sidecars.

## Production moves to five services on k3s across two sites (30/11–01/12/2026)

The API was split into identity, workspace, billing, conference and realtime-translate, and production moved from the compose monolith to a k3s cluster: an OCI A1 node in Singapore (arm64, 4 OCPU / 24 GB) and the desktop (amd64), joined over Tailscale. The cutover ran 15:54–16:06 ICT on 01/12, about 12 minutes of downtime. Design: [system-architecture.md](./system-architecture.md#services-and-sites).

- **Latency: the split is not slower.** The gate was first-audio p50 at most +100 ms against the monolith, measured from the client.
  - The first split run failed at +869 ms. Nearly all of it was STT: the staging local-stt pod had a 4-CPU limit and was throttled in 68% of its CFS periods. Without the limit STT matched the monolith, but the run still read +376 ms.
  - The remaining gap was the baseline's age. MT first token moved 275 ms between two monolith runs 25 minutes apart, so a days-old baseline could not judge the split.
  - Run back to back in ABBA order (mono, split, split, mono; 5 recordings, 81 turns each, voice on), split won every pairing by 67–137 ms. Pooled: **split 2410 / 4367 ms against mono 2522 / 5293 ms (p50 / p95)**.
  - The one cost the split adds by structure is the network: client minus server time rose from about 100 to about 135 ms, **+35 ms** for the Cloudflare → Singapore → desktop hairpin.
- **Tailscale path.** Direct, not DERP, at an interface MTU of 1280, so flannel's VXLAN gives pods 1230. Two traps followed from it:
  - cloudflared's QUIC dials timed out at that MTU and looped in restarts; pinning it to http2 fixed it.
  - An unattended libc upgrade restarted `tailscaled`, which recreated `flannel.1`, and flannel never restored the route to the desktop's pod subnet. realtime-translate lost Postgres and Redis. The k3s units now stop, start and restart with `tailscaled`; after that a `tailscaled` restart brought the route back in 4 s.
- **Drills on staging, all passed before the cutover.** Desktop off: everything but `/ws/translate` worked, and the socket was refused with 503 within 1 s. A 10 s Tailscale drop: a live turn rode through it. Revoke: both sockets closed with 1008 in 0.3–1.1 s. Identity outage: 503, never 1008. 32 of 32 internal-exposure checks passed: every `/internal` spelling refused from outside, and a wrong or missing caller token refused inside.
- **Cost gate.** `check-a1-cost.sh --since 2026-11-30` found 8 usage rows and no SKU above $0; both A1 lines are metered at $0.
- **Speech CPU on the desktop.** Prod speech runs with Guaranteed QoS at 10000m (STT) and 4250m (TTS), all of the node's allocatable after realtime-translate. They are throttled 7.9% and 8.8% of periods, against a target under 5%, with no first-audio regression (p50 2528 against 2550 ms unlimited). Accepted.
- **Memory, 01/12 after the cutover** (`kubectl top`): the cloud node uses 2.8 GiB of 24 GB. identity 165 MiB, workspace 104, conference 104, billing 100, web 80, Postgres 38, Redis 5. On the desktop local-stt holds 3.4 GiB, local-tts 1.9 GiB and realtime-translate 92 MiB. The cloud pods' memory limits sum to 4 GiB, so the 2 / 12 fallback fits.
- **Image sizes** (compressed, as the kubelet reports them): each API service about 185 MB, realtime-translate 181 MB, `chatofy-migrate` 140 MB, web 84 MB, local-stt 276 MB, local-tts 576 MB.
- **Rehearsal and cutover.** On staging the restore, split, Redis copy and rollouts took about 4 minutes, and the fast rollback's scripts under 20 s. The rehearsal caught two script bugs: a pod whose process is `cat` gets 0 bytes through `kubectl exec -i` (the Redis snapshot now goes by `kubectl cp`), and a payment order that expired after the cutover was missed by the billing export (it now exports every order).
- **After the cutover.** Owner reads, voice-off and voice-on translate replays, a conference echo and the web routes passed, with no pod restarts and no ERROR lines. Server first audio on the voice-on replay: p50 2557 ms over 11 turns.
- **Open:**
  - One voice-on attempt in three was refused with 503 at the socket upgrade ("Identity is unavailable") while identity logged nothing. The identity client's 1.5 s timeout is the suspect, not proven.
  - The translated copy to a second meeting participant was not checked on prod: it needs a second real account.
  - The owner credits CLI has no split-mode path, so it cannot run against production.

## Staging is removed and the prod values become the Helm base (01/12/2026)

Staging's releases became prod at the cutover, so its values, the prod overlays and the Mailpit mail sink were folded into one set: `deploy/helm/values/<svc>.yaml`, `chatofy-routing/values.yaml` and `chatofy-infra/values.yaml` now hold the prod settings, and nothing else is passed.

- **The fold changed no rendered byte.** Every service release, the routing chart and the infra chart were rendered from the commit before the fold (base plus prod overlay) and from the folded values alone, and `diff -r` printed nothing.
- **Kept for older commits.** `roll-out-release.sh` still requires `DEPLOY_TARGET=prod` and refuses anything else, and web keeps its `prod-<sha>` tag, so a dispatch of an older SHA runs the same contract.
- **Kept as guards.** The rendered check still refuses any `chatofy-next` hostname, any mail-sink CA mount and any part of a mail sink, so none can return by copy-paste.
- **The drill scripts** (desktop off, WAN blip, revoke latency, identity and credits outages, internal exposure, live DB roles, conference chat) were removed with staging. Their results stay in the entry above; the scripts are at commit `31043529` under `deploy/k8s/drills/`.

## The Vietnamese voice stuttered whenever a meeting needed two voices (07/12/2026)

In a three-language meeting every turn is spoken in two languages at once, and the Vietnamese voice broke up in the middle of words. One-way and two-way translation did not show it. Issue #539.

- **Cause: threads that only waited.** VieNeu multiplies small matrices in numpy on every frame. numpy's OpenBLAS pool took its size from `OMP_NUM_THREADS` (4) and busy-waited next to VieNeu's 4 ONNX threads and Kokoro's 4, inside a 4.25-CPU limit.
- **Measured in the production pod, one 5.9 s sentence.** Vietnamese alone cost 14.5–15.0 CPU-s and was throttled in nearly every period. With Chinese or English beside it, it ran at RTF 1.28–1.54 and was heard with 14–17 gaps.
- **Thread fix:** one OpenBLAS thread and two VieNeu threads. The same sentence costs 4.7–4.9 CPU-s, RTF is 0.40–0.42 alone and 0.61–0.71 beside another voice, with no gap. Twelve sentences came out byte-identical.
- **A sidecar that keeps up was not enough.** Real meetings still had an occasional hole in the Vietnamese voice: one in each of two meetings at 4250m, and in 3 of 15 turns over five meetings after 1750m of CPU moved from local-stt to local-tts (8250m / 6000m), which ended the throttling. The stream leads playback by only 100–200 ms, so one short stall is heard. Meeting listeners now start 250 ms behind the first chunk instead of 60; one- and two-way translation keep 60.
- **The first sentence had no cushion at all.** Each meeting speaker gets a new `AudioContext`, whose clock reads 0, and the player added its cushion only when `nextStartTime < now`: `0 < 0` is false. Two more meetings had a hole about a second into Emily's first sentence, and both would have been covered by the 250 ms. The comparison is now `<=`.
- **250 ms was still too short.** With the cushion in place, seven more meetings were logged at the player: 4 of 20 Vietnamese turns still had a hole. In three, audio stopped arriving and then came in a burst, about 210 ms after the player ran dry; where it was held is not known. In the fourth, synthesis itself ran at about 1.5 times real time for one sentence, unexplained. Replaying the recorded arrivals, 350 and 400 ms changed nothing and 500 ms left only the fourth. The meeting cushion is now 500 ms, so translated speech in a meeting starts 250 ms later than before.
- **A rule that backfired.** The player's first version of "buffer 500 ms once a turn has run dry twice" counted by turn key, and a meeting keys every sentence of a speaker the same. From a speaker's third sentence on, listeners waited 500 ms. It was live for about an hour; a new sentence now resets the count.
- **Trust the player's schedule, not the waveform.** A detector that looked for hard-edged silence in the recording missed holes that fell on a soft edge and reported zero. Logging each `AudioBufferSourceNode.start` found them.
- **The recorder was part of the problem.** Encoding a 1440p60 screen recording on the CPU of the machine that serves speech roughly halved synthesis speed and alone brought back 7 gaps. Measure voice without one, or encode on the GPU.
- **Still there:** a one-word opener ("Great," or 明白了。) can be followed by a pause of up to about a second while Kokoro, which en and zh share, speaks another clause.
