# Critique of SPEC.md draft (critic subagent, read-only)

Not yet folded into SPEC.md — waiting on the user's answers to the open questions.

## Gaps against the brief
- Hush direction: brief says conversations stop "in a wave toward the event"; D14 sends all fronts outward. Pick one.
- Goal reaction includes chants, but tempo-locked chants are a non-goal. Define free-running chant or drop it.
- Preset→room mapping missing (nightclub queue, market); brief lists 5 rooms, spec 6.
- No distributions for group size, walking speed; no default voice-mix ratios.
- How shared code (language generator, PRNG) reaches both main thread and Blob worklet module is unspecified.
- Offline stem capture: needs one 6-channel destination via ChannelMerger; mix = sum of stems.

## Weak or risky decisions
- D1/R3 CPU: ~290M ops/s for 24 near voices plus clusters, far grains, props, sim on one audio thread. Real time plausible, 2× offline on an i5 doubtful. Make far bed statistical per sector; spread sim work evenly across quanta.
- R3 adaptive near-voice count breaks D18 determinism; fix count per render or record it.
- D17 folding: phrases cut at L overlap the same agent's next phrase at t=0; walkers/LOD/Lombard/mood jump at seam. Fold whole phrases by onset; periodic walker paths or keep walkers out of near/mid; filter state is per voice.
- Export memory: 600 s × 48k × 6 ch × 4 B ≈ 690 MB. Cap ~300 s or render stems in separate passes.
- Convolver: normalize=false plus explicit gain calibration.
- 30 Hz transferred Float32Array snapshots allocate; use returned buffer pool.
- Live determinism: quantise live events to 512-frame tick; record mid-play edits.
- file://: Safari worklet/blob issues → data-URL fallback; namespace localStorage keys; forced sampleRate unreliable in Safari/Firefox.
- D8 blocklist: exact phoneme match misses near-homophones; use equivalence classes for Tier B; start Tier B at ~500 reviewed entries.
- D13: 1/r with 1 m ref gives +6 dB at 0.5 m — clamp min distance.
- D12 Lombard: "local crowd level" radius undefined.

## Criteria problems
- M1 "0 blocklist matches" is circular — use a held-out list or near-match count.
- Baseline-laptop speed/fps can't be run by the builder in a cloud container.
- M3 ±1.5 dB per-agent across tiers not measurable inside a shared cluster/bed; percentile step tests weak (also M5 seam). Compare spectral flux/envelope against random cut points.
- M2 RT60 ±15%: specify Schroeder T20.
- M4 sweep: sectors centred on listener or event? Hush wording ambiguous.
- M5 "−80 dBFS (24-bit quantisation)" mislabeled (24-bit ≈ −144 dBFS); clipping without limiter unaddressed.
- M5 [L] seam test: 4 seams/listener too few for a chance-level statistic.

## Overreach for v1
Binaural, custom flavour panel, inspector regroup/talkativeness edits, 32-bit float, nasal pole/zero, colour vowels, stick-slip chairs, horns, 6 rooms × 7 presets at speed bar, one-shot variation batches, live take recording, 600 s loop max, M6 F0-matched selection.
Suggested v1 core: stereo only, 4 rooms, 4 presets (café, restaurant, stadium, street), loops ≤ 300 s.

## Critic's extra questions
1. Will the user run #selftest on their own laptop for speed criteria?
2. Must loops contain moving agents?
3. Hush: silence spreads outward from or inward toward the speaker?
4. May live preview differ from export under CPU load?
5. Calibrated output level (e.g. LUFS target relative to dialogue)?
