# Crowd Engine — Specification

Status: **M1–M4 approved for build (2026-12-31).** The user chose "Build M1 and M2", then
"Start M3 now" and "Start M4 now" (each taken as approval of that milestone's section).
Decisions D1–D16 and D18 apply as written, with the amendments in §8 (M1–M2), §9 (M3) and
§10 (M4). Everything for M5–M6 stays **PROPOSED**. Open questions the user has not answered use the defaults listed in §8. Source: `docs/Crowd_Engine_Brief.pdf` (Dec 2026). Project rules: `CLAUDE.md`.

---

## 1. Goals and non-goals

### Goals (from the brief)
1. **Human but unintelligible.** It sounds like people talking, but no word can be made out
   to compete with dialogue.
2. **Crowds are conversations.** Agents talk in groups of 2–5 that take turns, overlap,
   interrupt, pause and laugh. They are not hundreds of separate monologues.
3. **Moods that travel.** An event dropped at a point spreads outward at a set speed. Agents
   nearer the event react first and harder.
4. **Mixer-friendly output.** Seamless loopable beds, stems split by distance (near / mid /
   far) and reaction one-shots.
5. **One HTML file**, every sound synthesised (sample mode uses only files the user loads).
6. **Scale.** 500+ agents in real time on a laptop, through three levels of detail.

### Non-goals (v1)
- Any real or intelligible language, text-to-speech, lip-sync or scripted lines.
- A game runtime or live game integration (brief stretch idea).
- Chants or songs locked to a tempo (stretch idea). Free-running stadium claps and stomps
  are in scope.
- The POV Box link (stretch idea; see open question Q9).
- Multichannel output (5.1, 7.1, Ambisonics). v1 outputs stereo or binaural only.
- DAW plugin, MIDI/OSC control, microphone input, cloud features, collaboration.
- Phones and tablets. The target is desktop browsers at 1280×800 or larger.
- Bit-identical renders across different browser engines (see D18).

---

## 2. Users and typical jobs

| User | What they need | Main output |
|---|---|---|
| Film/TV editor or sound designer | Walla under dialogue that never competes with the lines | Looped bed in 3 stems, scripted renders |
| Game audio designer | Crowd beds and reactions to place in middleware | Loops plus reaction one-shots (several variations) |
| Theatre sound designer | Long beds and cues (a crowd falls silent, a roar) | Long loops and scripted renders |

Jobs that act as acceptance scenes (each is a preset or a preset plus an event):
1. **Café murmur** with cups and chairs under dialogue: café preset as a loop.
2. **Market**: vendors call out, shoppers walk past the listener (walkers, callers).
3. **Stadium**: restless, then a roar when a goal is scored (Goal event, sweep).
4. **Quiet street turns to panic**: a Danger event starts in one corner (screams, running).
5. **Restaurant falls silent**: a Hush event spreads toward the speaker.

---

## 3. Decisions (all PROPOSED)

### Architecture

**D1. The whole engine runs inside one AudioWorklet: simulation and DSP.** Agents,
conversations, mood, scheduling and synthesis all run in a single `AudioWorkletProcessor`
loaded from an inline Blob URL, clocked by sample time. The main thread sends user edits
(zones, settings, events stamped with a sample time). It receives state snapshots at 30 Hz
(positions, mood, speaking, LOD tier, as a transferred `Float32Array`) to draw the map.
*Reason:* offline export uses the same code in an `OfflineAudioContext`, with the full scene
and timeline sent before `startRendering()`. The export is then deterministic and matches
the preview. If the simulation ran on the main thread, its messages would race an offline
render that runs faster than real time.

**D2. No SharedArrayBuffer.** The app communicates with `postMessage` and transferables.
*Reason:* a single file opened from `file://` cannot be cross-origin isolated, so
SharedArrayBuffer is not available.

**D3. Control rate and memory.** Audio is processed in 128-frame quanta. The simulation
ticks every 4 quanta (about 10.7 ms at 48 kHz). The mood field updates at 20 Hz and is
spread across ticks (1/5 of the agents per tick). Every buffer is preallocated, with fixed
pools (max 1,000 agents, 32 near voices, 8 clusters × 4 lanes, 2,048 pending events).
*Reason:* the CLAUDE.md rule that nothing allocates in the render loop, and an even CPU load.

**D4. Worklet outputs.** The worklet has three stereo outputs: near, mid and far. Each goes
to its own `ConvolverNode` (D13) plus a dry path. All three are summed to the master. A
soft clipper sits on the master in preview only, never in export. *Reason:* stems are
produced natively and add up exactly to the mix. *(Superseded 2027-01-01: the soft clipper is
replaced by the D24 limiter in preview and export.)*

**D5. Fixed 48 kHz.** Both contexts are created with `sampleRate: 48000`, and the browser
resamples to the device. *Reason:* 48 kHz is the film/TV delivery standard. A fixed rate
also keeps the DSP tuning and determinism simple.

### Language

**D6. Phoneme inventory.** The engine has its own phoneme alphabet: 8 vowels
(i e ɛ a ɔ o u ə), 2 optional "colour" vowels (y ø), and 18 consonants
(p t k b d g m n l r s ʃ f v z h j w). Syllable shapes are V, CV, CVC and CCV, with
weights per flavour. Phrases are 3–12 syllables. Backchannels ("mm", "uh-hm") are a
separate non-word class.

**D7. Four language flavours plus Custom.** Each flavour sets phoneme weights, shape
weights, syllable rate and articulation.

| Flavour | Character | Shapes | Rate (syll/s) |
|---|---|---|---|
| Continental (default) | Balanced 5-vowel feel, generic European | CV 55%, CVC 30%, V 10%, CCV 5% | 5.5 |
| Flowing | Open vowels, sonorants (l m n r), legato | CV 70%, V 20%, CVC 10% | 5.0 |
| Clipped | Stops, short vowels, staccato | CVC 55%, CV 35%, CCV 10% | 6.5 |
| Murmur | Nasals, low rate, low effort (library, restaurant) | CV 60%, CVC 30%, V 10% | 4.0 |

Custom exposes the weight tables in a panel.

**D8. Real-word blocklist: phonemic, two tiers, about 1,800 entries, English only in v1
(Q7).** Words are stored in the engine's own phoneme alphabet. Spelling is irrelevant,
because what matters is what the voice can actually produce.
- **Tier A, "salient", about 300 entries:** attention-grabbing words that are blocked even
  as a single syllable. These are yes/no/hey/stop/help/fire, numbers 1–20, common first
  names and swear words. Swear words also block any match within one phoneme of them.
- **Tier B, "common", about 1,500 entries:** words of 2+ syllables taken from the
  ~5,000 most frequent English words (hello, sorry, okay, money, really…). They are checked
  against every window of 2–3 consecutive syllables, including across word boundaries.
- A match re-rolls the syllable, up to 8 tries, then falls back to a "safe" syllable.

*Reason:* a large share of CV syllables are English monosyllables ("no", "me", "go",
"see"). Blocking them all would gut the inventory. Monosyllables buried in fast babble
without word boundaries are not heard as words unless they are salient. The data is about
15 KB inline. Lists are hand-transcribed by the builder and reviewed by the user.

**D9. Prosody.**
- Declination: F0 falls 12% across a phrase.
- About 20% of phrases are questions, which end with a +25% F0 rise.
- Stress falls every 2–3 syllables. Stressed syllables are 1.4× longer, +3 dB and +8% F0.
- Phrase-final lengthening is 1.3×.
- Pauses: 150–400 ms between phrases inside a turn.

### Voices

**D10. Near voice: Klatt-style cascade formant synthesiser.**
- *Source:* a Rosenberg glottal pulse from a wavetable, with jitter 0.5–1.5%, shimmer and
  breath noise gated by glottal phase.
- *Vocal tract:* 4 cascaded resonators (F1–F4). Targets move in log-frequency over
  30–60 ms. A nasal pole/zero pair is added for m and n.
- *Consonants:* a parallel noise branch (s at 5–8 kHz, ʃ at 2.5–4 kHz, f broadband and
  quiet). Stops are a silence, a 10 ms burst, then aspiration.
- *Per-agent traits:* register (F0 85–260 Hz), vocal tract length factor (0.82–1.18,
  scales all formants), breathiness, roughness and jitter.
- *Reason:* the cascade form gets the relative formant levels of vowels right for free,
  with few parameters. Cost is about 150 operations per sample per voice.

**D11. Level of detail (LOD).**

| Tier | Who | Render | Count |
|---|---|---|---|
| Near | Closest speaking agents inside the near radius | Full D10 voice, own position | 24 default (setting 8–32) |
| Mid | Within the mid radius, or near-radius overflow | 8 cluster voices. Each covers a 45° sector around the listener and has up to 4 *lanes*. Each lane is one active speaker with its own pulse source and F1/F2; F3/F4 and the spatial position are shared per cluster. | 8 × 4 = 32 lanes |
| Far | Everyone else | Babble bed: windowed speech-shaped noise grains, triggered at each far agent's syllable onsets, filtered by the long-term average speech spectrum and grouped into 8 sectors, with a faint voiced pulse layer for "voiciness" | Unbounded |

- **Hysteresis and fades:** an agent must move 1 m past a boundary to change tier, and the
  crossfade takes 400 ms. The agent's syllable schedule continues unchanged through it.
- **Mid lanes:** when a cluster has more than 4 speakers, the 4 loudest get lanes and the
  rest move to the far bed.
- *Reason:* this follows the brief's three tiers. Building the bed from grains makes every
  sound a discrete event with a finite tail, which the loop method (D15) relies on.

**D12. Mood drives the voice.**

| Parameter | Low energy → high energy |
|---|---|
| Pitch | +0 → +6 semitones |
| Pitch range | ×0.7 → ×1.8 |
| Loudness | −6 → +12 dB |
| Speaking rate | ×0.85 → ×1.35 |

- Above energy 0.75 the voice switches to *shout*: flatter spectral tilt, F1 +15%.
- Feeling scales the chance of laughter (positive) and of raised or rough voice (negative).
- **Lombard effect:** speakers get 0.4 dB louder per dB of local crowd level, capped at
  +8 dB. *Reason:* real crowds escalate this way, which gives the restless-stadium build.

### Space

**D13. Spatial processing and reverb.**
- *Distance:* 1/r gain with a 1 m reference and a −60 dB floor. Air absorption is a
  one-pole low-pass whose cutoff falls with distance (20 kHz at 1 m, about 4 kHz at 100 m).
- *Stereo (default):* equal-power pan plus an ITD of up to 0.6 ms.
- *Binaural (option, Q3):* a Brown–Duda spherical-head model (ITD plus a head-shadow
  shelf), in the worklet for each near voice and cluster. Native HRTF `PannerNode`s are
  not used, because a single worklet cannot feed one per voice, and an HRTF dataset would
  break the "no bundled data" rule.
- *Reverb:* the IR is generated from seeded noise with a decay set per band, plus early
  reflections from a simple shoebox image-source model. It runs in a native
  `ConvolverNode`.

| Room | RT60 | Character |
|---|---|---|
| Café | 0.6 s | |
| Restaurant | 0.8 s | |
| Hall | 1.8 s | |
| Station | 3.0 s | |
| Stadium bowl | 2.5 s | 150–300 ms slap echo |
| Street | 0.4 s | Discrete façade reflections |

The send to reverb is constant while the direct sound falls as 1/r, so the
direct-to-reverberant balance follows distance naturally. *Reason:* the convolver is cheap,
native, works offline and stays deterministic.

### Mood and events

**D14. Mood field.**
- **State per agent:** energy *e* ∈ [0,1], feeling *f* ∈ [−1,1], attention *a* ∈ [0,1].
- **Update (20 Hz):**
  - *Relaxation:* each agent moves toward the scene baseline with τ = 20 s (setting
    5–120 s). Attention decays with τ = 8 s.
  - *Contagion:* each agent moves toward the average of its neighbours within 6 m (found
    through a uniform 4 m grid) at a coupling rate of 0.3/s. In a dense crowd this spreads
    at roughly 1–2 m/s.
- **Event wavefront:** the front reaches radius r(t) = v·t. An agent at distance d is hit
  at d/v, plus a reaction delay drawn from a lognormal with median 300 ms. It receives an
  impulse scaled by 1/(1 + d/d₀).
- **Defaults per event:**

| Event | v (m/s) | d₀ (m) | Spreads | Reaction script |
|---|---|---|---|---|
| Goal | 30 | 60 | e+, f+ | Cheer builds, then claps and chants |
| Joke | 4 | 5 | f+, a+ | Laughter, radius limited to about 12 m |
| Crash | 20 | 30 | e+, f− | Gasp, raised voices, chatter |
| Danger | 8 | 25 | e++, f−− | Screams near, then flee (speed ×3) and calls |
| Hush | 3 | 15 | a+, e− | Talk probability → 0, resumes as attention decays |

- *Reason:* two mechanisms. The deterministic front gives the wave the user can see and
  control. Contagion gives momentum and natural fading. The user can set the speed per
  event (1–60 m/s).

**D15. Turn-taking.**
- **Floor:** one floor holder per group. Turn length is lognormal (median 2.5 s), and
  talkativeness weights who takes the next turn.
- **Transitions:** gaps median 200 ms. 25% of transitions overlap by up to 500 ms, and 5%
  are interruptions where the holder stops within 300 ms.
- **Listeners:** backchannels at about 0.1 per second per listener. Laughs at a rate scaled
  by mood.
- **Agents outside groups:** about 15% walk alone, and "callers" (vendors, waiters) make
  periodic calls of 1–2 s at +6 dB.

**D16. Reactions** each have a dedicated model, triggered as events:
- *Laughter:* voiced "ha" bursts at 4–6 Hz with falling F0 and breathy onsets.
- *Cheer:* a sustained open vowel with F0 rising and vibrato.
- *Gasp:* an inhaled noise burst through a vowel configuration, 300 ms.
- *Scream:* high F0 (400–900 Hz), roughness via subharmonic modulation, high level.

### Output

**D17. Loop seam: circular folding, not crossfade.** For a loop of length L:
1. Warm up the simulation silently (30 s simulated, no audio) so that conversations are
   already flowing.
2. Emit events only with start times in [0, L).
3. Render [0, L + T] offline, where T = tail (longest event plus 1.5 × RT60, about 6 s).
4. Fold per stem: `out[i] = y[i] + y[i+L]` for i < T.

All sound is discrete events with finite tails (D11), so the folded result is periodic by
construction and density is constant across the seam. The reverb tail folds too. Loops
carry no events. A render with events is a "take" and is not folded.
*Reason:* a crossfade of two different stretches of speech audibly doubles voices for the
fade length. Folding has no fade and no dip.

**D18. Determinism.**
- **PRNG:** sfc32, seeded through splitmix32.
- **Separate streams:** each subsystem and each agent gets its own stream, derived from
  `hash(sceneSeed, subsystem, agentId)`, so that one edit does not reshuffle everything.
- **Guarantee:** the same seed, scene and timeline give a bit-identical offline render in
  the same browser build. Different engines differ in `Math.sin` and `Math.exp`, so there
  is no cross-browser guarantee.
- **Live takes:** events the user drops during live play are recorded onto the timeline,
  so the take can be re-rendered offline exactly.

**D19. Stems by distance band, not by LOD tier.**

| Stem | Distance band | Café defaults | Stadium defaults |
|---|---|---|---|
| Near | < R₁ | R₁ = 4 m | R₁ = 8 m |
| Mid | R₁–R₂ | R₂ = 12 m | R₂ = 40 m |
| Far | > R₂ | | |

- Each agent's voice, footsteps and props go to the stem for its distance, with a 1 m
  crossfade at band edges. Stems include their own reverb return.
- Sum of stems = mix. Reaction one-shots are a separate export.
- *Reason:* editors think in distance. LOD is an internal CPU decision that can overflow
  (more than 24 agents inside R₁).

**D20. Export.**
- **Files:** WAV, 24-bit PCM, 48 kHz stereo. Option: 32-bit float.
- **Loops:** default length 120 s, range 10–600 s. Exports near, mid and far stems plus
  the mix.
- **Normalisation:** one optional gain applied jointly to all stems, which keeps their sum
  intact. A peak limiter (D24) is on by default; *amended 2027-01-01 by the user's choice,
  was "No limiter".*
- **Bundling:** multiple files go into a store-only ZIP built by a small inline writer
  (CRC32, no library).
- **Names:** `{preset}_s{seed}_{len}s_{stem}.wav`.
- **Reaction one-shots:** each reaction type × N variations (default 5), rendered at a
  chosen distance with trimmed silence.
- **Scene file:** saved and loaded as JSON (seed, zones, settings, timeline), and
  autosaved to `localStorage`.

**D24. Output peak limiter** *(added 2027-01-01; the user chose it over per-room trims or a
warning only).*
- **Where:** after the master gain, on the sum of the dry mix and the reverb. The same
  `Limiter` class runs in preview (in its own worklet node) and over the rendered export, so
  they match. It replaces preview's soft clipper (D4). Rewind and a new scene reset it, as an
  export starts fresh.
- **Not limited:** listening-test clips (normalised instead) and the Voice Lab clip (about
  −6 dBFS, raw).
- **How:**
  - Look-ahead 5 ms, ceiling −1 dBFS sample peak, release τ 150 ms.
  - One gain for both channels, so the image does not shift.
  - Gain reduction never overshoots: a sliding minimum of the required gain, smoothed by a
    box average of the same length, reaches the target before the peak.
- **Exact:** the gain is held in integer fixed point. A signal that never reaches the ceiling
  comes out bit-identical to the input (delayed by 5 ms), and every render is reproducible
  (D18).
- **Export:** the 5 ms delay is compensated, so a take keeps its exact length and timing. The
  export reports the largest gain reduction.
- **Off:** the limiter can be switched off (saved with the scene) for a raw render. Preview
  then clips hard at the device, and the export warns if it clips.
- **Readout:** below the output meter, the largest reduction in the last 1.5 s.
- **Stems (M5):** one linked gain, computed from the mix and applied to every stem. The stems
  then still sum to the mix exactly.
- *Reason:* events can be about 30 dB louder than chatter (D12 and Lombard). Small rooms with a
  Goal or Danger near the listener reached +28 dBFS. A per-room trim would bury normal chatter.

**D21. Non-speech sounds.**
- *Footsteps:* a simple Footfall-style model. Heel and toe impulses go through
  surface-dependent filtered noise plus a low thump, with cadence from walking speed.
- *Cloth:* band-passed noise modulated by step phase.
- *Café props:* cups and cutlery use modal synthesis (3–6 inharmonic modes). Chairs use a
  stick-slip scrape.
- *Stadium props:* claps (2–3 ms band-passed bursts), stomps and horns (sawtooth with a
  pitch bend).
- Each preset sets prop densities.

**D22. Map model.**
- Coordinates are in metres. Scene size comes from the preset (café 16×10 m, stadium
  220×160 m).
- Zones are painted with a brush onto a 1 m grid. Each zone has a type (table, aisle,
  stand, pavement, path) and a density.
- Groups seat around table cells. Walkers path between zones (straight lines with
  avoidance of other agents, no navmesh).
- Drawn with 2D canvas, interpolated between the 30 Hz snapshots.

**D23. Built-in self-test at `#selftest`.** It runs the machine-checkable acceptance
criteria (blocklist, determinism, render speed, seam, stem-sum null) in the page and
prints pass/fail. *Reason:* the builder and reviewer can verify with headless
Playwright/Chromium. The criteria that need listening stay with the user (§4 note).

---

## 4. Milestones and acceptance criteria

**Status marks (M1–M2):** ✅ passes in `#selftest` (headless Chromium, 2026-12-31) · ⚠️ passes in the build
environment, needs the baseline machine · ⏳ waiting for the user's listening test.

**Who checks what.** Criteria marked [M] are machine-checkable through `#selftest` or a
Playwright script. The builder must show them passing. Criteria marked [L] need human ears
and are run by the user, ideally with 2 more listeners, on headphones, using the procedure
given. An AI builder cannot sign off [L] criteria.

**Baseline machine** (until Q8 answers it): 2020-era laptop, 4-core Intel i5 (10th gen) or
Apple M1, latest Chrome. "Real time" means: [M] an offline render runs at ≥ 2× real time on
the baseline, and [L] 60 s of live play with no audible dropouts. Chrome's
`AudioContext.renderCapacity` is logged where available.

### M1 — Voice
Deliverable: one formant voice (D10) speaking the language (D6–D9) with melody. A "Voice
Lab" panel holds the trait sliders, a flavour picker, a seed, and play / play-as-question.

- [M] ✅ 100,000 generated syllables in each of the 4 flavours contain 0 Tier-A matches and
  0 Tier-B matches in any 2–3-syllable window. *(Checked by an independent string checker; see §8.)*
- [M] ✅ The same seed renders bit-identical audio twice (sample-by-sample equality).
- [M] ✅ The phrase F0 contour shows declination (last stressed syllable ≥ 8% below the first)
  and questions end ≥ 15% above the preceding syllable.
- [M] ✅ The output has no NaN, no samples with |x| > 1, and no DC above −50 dBFS.
- [L] ⏳ **Unintelligibility test.** *(Clips: Voice Lab → Listening test pack.)*
  1. Render 20 clips of 4 s each (5 seeds × 4 flavours, varied registers) in random order.
  2. Each listener hears each clip twice and writes down any word they think they heard.
  3. **Pass:** no word is reported by 2 or more listeners on the same clip, and each
     listener reports at most 2 words in the whole set.
  4. Every reported word is added to the blocklist, and the test is rerun on new seeds.
- [L] ⏳ **Speech-likeness.** The same listeners rate each clip from 1 ("machine noise") to 5
  ("a person talking in a language I don't know"). **Pass:** mean ≥ 3.5, and no flavour's
  mean below 3.0.

### M2 — Groups
Deliverable: turn-taking (D15), about 20 placed agents, room reverb (D13), basic map
showing listener, agents and zones, and scene save/load.

- [M] ✅ In a 4-agent table over 120 s, the statistics fall in these ranges:

  | Statistic | Range |
  |---|---|
  | Floor time with exactly one speaker | 55–80% |
  | Overlap | 5–20% |
  | Silence | 10–30% |
  | Median gap between turns | 100–350 ms |
  | Each speaker's share of talk | 10–45% |

- [M] ⚠️ 20 agents with 24 near voices render offline at ≥ 4× real time on the baseline. *(19× in the
  build container's headless Chromium; not yet measured on the baseline laptop.)*
- [M] ✅ Each of the 5 rooms produces an IR whose measured RT60 is within ±15% of its target.
- [L] ⏳ **Conversation test.** *(Clips X/Y in the listening test pack.)*
  1. Two 30 s clips of a 4-agent table heard from 6 m in the café: A uses turn-taking, B
     uses the same voices talking independently ("monologues").
  2. Blind, random order. Listeners choose which sounds like a real conversation.
  3. **Pass:** ≥ 2 of 3 listeners choose A, and A's mean naturalness is ≥ 3.5 / 5.

### M3 — Scale
Deliverable: LOD (D11) with clusters and the babble bed, 500+ agents, stadium preset, LOD
rings on the map.

- [M] ⚠️ The 500-agent stadium renders offline at ≥ 2× real time on the baseline, and the
  1,000-agent stadium renders at ≥ 1×. *(5.6× and 4.3× in headless Chromium in the build
  container; the baseline laptop is unconfirmed.)*
- [M] ✅ The map runs at ≥ 30 fps (target 60) at 1280×800 with 500 agents during audio play.
  *(60 fps, 0.2 ms per draw; 1,000 agents 0.4 ms. `tools/mapfps.js`.)*
- [M] ✅ Agents scripted to walk from 60 m to 1 m (16 walks, half from 40° right, each
  repeating one phrase, left and right channels checked): the mean level per tier, and in
  every 5 m band, stays within ±1.5 dB of the reference 1/r curve; no sample-to-sample step
  within 20 ms of a tier change exceeds the 99.9th percentile of the utterances on either
  side. *(Amended 2026-12-31, accepted by the user; see §9. Worst 5 m band 0.4 dB.)*
- [M] ✅ The allocation check reports no `new`, array literals or closures inside
  `process()` (code review plus a heap snapshot showing a flat heap across 60 s).
  *(Source scan of 41 functions in `#selftest`; `node --expose-gc tools/heapcheck.js` shows a
  flat heap over 60 s and over 4 minutes.)*
- [L] ⏳ 60 s of live stadium play on the baseline has no audible dropouts. The far bed
  reads as a crowd, not as noise: ≥ 2 of 3 listeners say "crowd" in a forced choice of
  crowd / rain / wind / noise.

### M4 — Mood
Deliverable: mood field (D14), all 5 events, reactions (D16), event timeline with record,
mood colours on the map.

- [M] ✅ **Sweep.** *(Self-test: sectors N 14 m 0.2 s … S 111 m 3.3 s, all in their window and
  in order; mix +27 dB within 8 s, peak −11 dBFS, +0.7 dB over baseline at 3τ. Sector level is measured on the
  engine's source power per sector, the total on the rendered audio; see §10.)*
  1. Drop a Goal event in the north stand of the 500-agent stadium.
  2. Measure the onset in each of 8 sectors, defined as when the sector's level rises
     6 dB above its pre-event level.
  3. Onsets must occur in order of distance from the event. Each sector's onset must fall
     within ±20% of d/v, plus a 0.5 s allowance.
  4. The total level must rise ≥ 12 dB within 8 s, then return within 3 dB of baseline
     within 3τ.
- [M] ✅ Hush in the restaurant: speech activity within 5 m of the event drops ≥ 80% before
  it drops at 15 m. Activity recovers after attention decays. *(8 seeds pooled: −80% within 5 m
  at 1.7 s; first −30% at 13–17 m at 5.9 s; both back to 70% at 13.6 s. "Drops at 15 m" is
  read as a 30% fall; see §10.)*
- [M] ✅ The same seed and timeline give a bit-identical render, both when events are placed
  live and when they are placed on the timeline. *(Café, a Joke sent live mid-render and the
  same Joke on the timeline at the engine's stamp: identical; timeline twice: identical.)*
- [M] ✅ **Output limiter (D24, added 2027-01-01).** A Danger 1 m from the café listener, raw
  above −1 dBFS, renders with no sample above −1 dBFS, also at master +6 dB. Two limited
  renders are identical. A mix below the ceiling comes out bit-identical with and without the
  limiter. *(Self-test: raw +25.1 dBFS → −1.00 dBFS, 26.1 dB of gain reduction; identical;
  identical.)*
- [L] ⏳ **Reaction identification.** *(Pack: `M4_reactions/`, 20 clips at 6 m.)*
  1. 20 clips (laugh, cheer, gasp, scream, 5 variations each) in random order.
  2. Forced choice from laugh / cheer / gasp / scream / other.
  3. **Pass:** ≥ 80% correct per type across listeners. Mean "convincing" rating
     ≥ 3 / 5 at 5 m or more. Close range is expected to be weaker (risk R4).
- [L] ⏳ Stadium Goal *(pack: `M4_goal/`)*: ≥ 2 of 3 listeners describe the result unprompted as starting on one
  side and moving round.

### M5 — Ship
Deliverable: footsteps, cloth and props (D21); distance stems (D19); loop export and
one-shot export (D17, D20); all 7 presets (café, restaurant, market, train station,
stadium, nightclub queue, street); the full UI (§5).

- [M] A 2-minute café loop exports near, mid and far stems plus the mix. Each file is
  exactly 5,760,000 frames, 24-bit, 48 kHz, and opens in a WAV reader.
- [M] Summing the three stems and subtracting the mix leaves a residual ≤ −80 dBFS peak
  (24-bit quantisation level).
- [M] **Seam.**
  1. Play the loop twice end to end.
  2. The sample step across the wrap must be ≤ the 99.9th percentile of steps within the
     file.
  3. The 50 ms RMS level across the seam must stay within the 5th–95th percentile of the
     file's 50 ms RMS.
- [M] Each of the 7 presets loads and plays 30 s without errors. Each one's offline speed
  meets the M3 bar.
- [L] **Seam test.**
  1. Play the café loop 4 times in a row (8 min).
  2. Listeners press a key whenever they hear a jump.
  3. **Pass:** presses within ±1 s of the seam are no more frequent than presses elsewhere
     (chance level), for every listener.
- [L] Under a dialogue test clip (the user's own recording), at −18 dB below the dialogue,
  no listener reports a word from the walla.

### M6 — Samples
Deliverable: load the user's walla (WAV, MP3, FLAC via `decodeAudioData`). The file is cut
into syllable segments at onset and energy minima (80–400 ms each) and analysed for F0,
loudness and centroid. Agents then pick segments that match their register and mood,
pitch-shifted by resampling within ±3 semitones, and play them through the same
conversations, LOD, space and stems.

- [M] A 60 s recording gives ≥ 150 segments. No segment is shorter than 80 ms or longer
  than 400 ms. Every segment has 5 ms fades.
- [M] With sample mode on, a Goal event raises the mean level of chosen segments by ≥ 6 dB
  and their mean F0 by ≥ 2 semitones in the affected area, compared with before the event.
- [M] Determinism holds as in D18, given the same file.
- [L] The 4-agent table in sample mode is rated more natural than the synthesised version
  by ≥ 2 of 3 listeners. Reactions (synthesised or from segments) still fire on events.

---

## 5. Interface layout

The layout follows the brief and CLAUDE.md visual rules: dark studio palette, 13 px
system font, no page scroll at 1280×800.

```
┌──────────┬──────────────────────────────────────┬────────────┐
│ LEFT     │ MAP (canvas, scales with window)     │ RIGHT      │
│ 220 px   │ agents = dots, mood colour, glow     │ 280 px     │
│          │ when speaking; listener icon; LOD    │            │
│ Tools    │ rings; expanding event wavefronts;   │ Crowd      │
│ Presets  │ zones as tinted cells; zoom/pan      │ Inspector  │
├──────────┴──────────────────────────────────────┴────────────┤
│ BOTTOM 160 px: timeline · stem meters · loop · export · play  │
└───────────────────────────────────────────────────────────────┘
```

- **Left**
  - *Tools:* select, paint zone (with zone type and density), erase, place listener, and
    drop event (5 types, each with speed and strength).
  - *Presets:* list of the 7 presets, room picker, seed field with a re-roll button.
- **Right**
  - *Crowd settings:* agent count or density, language flavour, voice mix (male/female/
    child register balance), baseline mood (energy and feeling), near voice count, and
    stereo/binaural switch.
  - *Inspector:* shows the selected agent's traits, live mood bars, LOD tier and group,
    with a **Solo** button to hear only that agent or group. Editing a group allows
    regroup and changing its talkativeness.
- **Bottom**
  - *Transport:* play/stop (Space).
  - *Timeline:* length = render length, draggable event markers, and a record-events
    toggle.
  - *Meters:* near, mid and far stem meters (peak and RMS, in dBFS).
  - *Loop:* loop length.
  - *Export:* export loop, take and one-shots, format choice, progress bar with an
    estimated time.
- **Accessibility:** every control has a label, a tooltip and a visible value, plus focus
  rings. A CPU or render-capacity readout sits in the corner.

---

## 6. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | **Formant voices sound robotic up close.** This makes M1's speech-likeness bar the hardest test in the project. | Treat M1 as a go/no-go gate. Use breath, jitter, roughness and an LF-style source if Rosenberg is too buzzy. Keep near voices few and at distance by default. Sample mode (M6) covers close work. |
| R2 | **Accidental words.** English-like phonemes form English monosyllables constantly. | Use the two-tier phonemic blocklist (D8), colour vowels (y ø) in some flavours, overlap and distance. Grow the list from listening-test reports. |
| R3 | **CPU.** About 24 near voices plus 32 lanes plus grains plus props, all in JS in one worklet thread. | Measure offline speed from M2 onward. Near voice count is adaptive; drop to 16 if offline speed falls under 2×. Precompute tables. |
| R4 | **Uncanny laughter and screams.** | Use dedicated models (D16), tuned at distance first. Add sample-mode fallback. Keep identification and convincing scores in M4. |
| R5 | **The worklet is one thread.** Simulation spikes (contagion or replanning for 1,000 agents) cause dropouts. | Spread the mood update across ticks (D3). Use the uniform grid. Cap pathing work per tick. |
| R6 | **`file://` quirks.** Blob-URL `addModule`, autoplay and download behaviour differ by browser. | Make Chrome primary (Q2). A test page checks worklet load. Show a clear message if AudioWorklet is missing. |
| R7 | **Walla masks dialogue** even when unintelligible (energy at 1–4 kHz). | Out of scope for v1 beyond levels and the Murmur flavour. Could add an optional "dialogue-safe" presence dip later (Q11). |
| R8 | **Sample mode reintroduces real words.** Recorded walla is real language, and re-sequenced syllables can still form words. | Shuffle segments across speakers, never play 2 adjacent source segments in order, and warn the user. |
| R9 | **The builder cannot hear.** [L] criteria depend on the user's time and ears. | Keep [L] tests short (under 10 min each). [M] proxies catch regressions between listening sessions. |
| R10 | **Size of a single file.** DSP, UI and data (blocklist about 15 KB) in one file may pass 5,000 lines. | Keep strict section boundaries (CLAUDE.md) so the file can be split later with approval. |

---

## 7. Open questions for the user (ranked)

1. **Scope of first delivery.** Build M1 only and stop for your listening test (the go/no-go
   on voice quality)? Or M1–M2? Or all six milestones? *Recommendation: M1 alone, then
   M2–M3, because everything depends on the voice passing.*
2. **Target browsers.** Chrome/Edge only? Or must Firefox and Safari also pass the
   acceptance criteria? Safari adds the most risk with `file://` and AudioWorklet.
3. **Binaural in v1?** It is an option based on a spherical-head model, not a measured HRTF
   (D13). Or ship stereo only and add binaural later?
4. **Export format and loop length.** Are 24-bit / 48 kHz WAV and a 120 s default loop
   right? Do you need 44.1 or 96 kHz, BWF metadata, or a mono-compatible fold-down?
5. **Is sample mode (M6) in scope for v1?** Or is it a later add-on?
6. **Who runs the listening tests?** Can you and two other people do about 10 minutes per
   milestone? Is the procedure in §4 acceptable as the pass bar for "unintelligible" and
   "natural"?
7. **Blocklist languages.** English only? Or also the languages your productions mix
   dialogue in (e.g. French, German, Spanish)? Each language adds about 1,500 entries and
   a transcription effort.
8. **What is "a laptop"?** Confirm the baseline machine (§4 proposes an i5 10th gen or M1 with
   the latest Chrome) and whether 500 or 1,000 agents is the real-time target.
9. **POV Box.** What is it, and does Crowd Engine need any hook for it now (for example a
   "tune-out" listener focus control)? Or is it purely a later stretch item?
10. **Stem bands.** Are near / mid / far split by distance (D19, preset defaults 4 / 12 m
    café) the stems you want? Or do you want stems by tier, or by category (voices / props
    / reactions)?
11. **Dialogue-safe EQ.** Should v1 include an optional presence dip (about 2.5 kHz,
    0 to −6 dB) on the walla so it sits under dialogue? Or is level alone enough?
12. **Loops with events.** Must a loop ever contain events, for example a stadium bed with
    periodic cheers? D17 assumes loops are event-free beds and that event renders are
    one-off takes.

---

## 8. M1–M2 build record (2026-12-31)

### Defaults used for questions the user has not answered
| Q | Default used for M1–M2 |
|---|---|
| Q2 browsers | Chrome/Edge primary; tested in headless Chromium only. |
| Q3 binaural | Not built. Stereo only. |
| Q4 export | 24-bit / 48 kHz stereo WAV takes (loops are M5). |
| Q6 listening tests | The app builds the test pack; the user runs it. |
| Q7 blocklist | English only. |
| Q8 baseline | Unconfirmed; speed measured in the build container. |
| Critic's "preview may differ from export" | Preview and export use the same engine. No adaptive voice count. |

### Amendments to the decisions, with reasons
- **D1, file:// loading.** Chrome refuses to load a worklet from a `blob:null` URL, which is what a page opened from `file://` gets. The worklet loads from a `data:` URL on `file://` and from a Blob URL over http(s). The engine source sits in one `<script type="text/plain">` block, which the worklet, the main thread (self-test, planning) and Node dev tests all run.
- **D1/D3, ticks and snapshots.** The simulation ticks every quantum (128 samples), not every 4. That is cheap at M2 scale; revisit in M3. Snapshots carry time, speaking count and a level per agent, posted (copied) about 31 times a second. The posting allocates; accepted, as the critic noted.
- **D4, outputs.** The worklet has a dry stereo output and a mono reverb send into a native `ConvolverNode` (normalize = false). The send is constant (1/rc, where rc is the room's critical distance), so the direct-to-reverberant balance follows distance. Near/mid/far outputs come with distance stems in M5. The preview soft clipper has unity gain below −2 dBFS, so preview level matches export. *(Replaced by the D24 limiter after M4.)*
- **D6/D7.** Colour vowels (y ø) and the Custom flavour panel are deferred (critic: overreach). A bare-vowel syllable is only allowed at phrase start or after a coda, which avoids "ri.i" hiatus.
- **D8, blocklist.**
  - Size: 146 Tier A and 310 Tier B entries, plus variants (/@r/ → /@/, dropped final glide on 2+ syllable words, every one-phoneme change of 9 swear words), which gives 800 class keys. That is short of the ~1,800 target. The critic advised starting smaller and growing the list from listening reports.
  - Matching is on equivalence classes: voicing pairs and neighbouring vowels collapse.
  - Window rules:
    - Windows start at a syllable start; they may start at a vowel only if they hold 2+ vowels.
    - Windows run on into the next syllable's onset only if they hold 2+ vowels, or if that onset is a glide (j/w, how "hi" and "now" form).
    - Without these limits, about 60% of syllables were re-rolled and the inventory collapsed. Now 22–26% are re-rolled (40% in Clipped).
  - If 8 tries and 5 fallback syllables all fail, the phrase ends early, so there is never a match.
  - The [M] check rebuilds the word set and windows from plain strings, independent of the generator. A held-out list of 45 words the filter does not know is reported (about 2.7 per 1,000 syllables) as a measure, not a pass/fail.
- **D9, prosody.** Declination is 16% (12% left the "≥ 8% drop" check marginal on short phrases). Questions suspend declination: the final vowel rises to 1.36× the higher of its own and the previous syllable's pitch. Pitch glides with a 30 ms time constant.
- **D10, voice.**
  - Added fixed upper resonances F5–F9 (4.4–8.8 kHz, wide) and a +12 dB high shelf at 1.5 kHz on the voiced path. Measured long-term spectrum before the fix: −26 dB at 2 kHz and −42 dB at 4 kHz relative to peak (real speech is about −13 and −20). After: −17 and −32. A cascade cut off at F4 has no high end: this is Klatt's higher-pole correction.
  - The nasal pole/zero pair is approximated by wider F1/F2 bandwidths (critic: overreach).
  - Gain: about −6 dBFS peak at 1 m, so a café take peaks at about −6 dBFS with no limiter.
- **D13, reverb.**
  - The IR is seeded noise in 3 bands with band-specific decay, plus approximate early reflections (not a full image-source model), a stadium slap and street façade echoes.
  - RT60 is measured as Schroeder T20 on the 1 kHz octave band (critic's request). All 6 rooms are within ±6%.
  - Binaural is not built (Q3).
- **D15, turn-taking.**
  - The next speaker is weighted by talkativeness ÷ (0.4 + 3 × their share of the talk so far), which keeps every share inside 10–45% (45 of 45 seeds pass).
  - Interruptions can land during the holder's final phrase too; they come out at 5.2% of turns.
  - Laughs at turn ends come from someone other than the next speaker (in a pair, the one who just spoke).
  - Walkers and callers are deferred to M3/M5 (they need movement and LOD).
  - "Monologue" mode (the M2 control clip) gives each talker turn-like runs of phrases at about the same duty cycle, ignoring the others. It has about 75% talk vs 87% for conversation, and 35% vs 11% overlap.
- **D11, voices (M1–M2 interim).** First come, first served up to the near-voice count. An agent speaking without a voice shows a dim glow. While a solo is on, muted agents take no voice. Distance-priority allocation comes with LOD in M3.
- **D18, determinism.** Voice noise seeds come from (scene seed, agent id, that agent's utterance count), so adding an agent does not change other agents' noise. A crowd-with-reverb render is checked bit-identical, as well as a lab voice.
- **D22, map.** M2 has tables (group zones), agents and the listener, with select/drag, add table, delete table and place listener. Painted zones with type and density come in M3, when walkers need them.
- **Scenes.** JSON files and the autosave are rebuilt by a validator: known keys only, numbers clamped, unknown rooms and flavours replaced. A bad file cannot break drawing or inject markup.

### Reviewer findings (reviewer agent, after the build) and what happened
| # | Finding | Outcome |
|---|---|---|
| 1 | Preview 4 dB hotter than export (soft clipper gain) | Fixed: unity-gain knee |
| 2 | Deleting a soloed table silenced the scene | Fixed |
| 3 | Malformed scene file could break the app; innerHTML injection | Fixed: validator |
| 4 | Interruptions dropped during final phrases | Fixed (5.2% of turns) |
| 5 | Laugh assigned to the next speaker | Fixed |
| 6 | Array literal and closure in the render path | Fixed |
| 7 | Voice-less speakers glow; solo could be starved | Dim glow; solo priority. Distance priority in M3 |
| 8 | Voice Lab Stop started the crowd | Fixed: Stop stops audio |
| 9 | Space ignored on sliders; key repeat | Fixed |
| 10 | Double AudioContext; silent load failure | Fixed |
| 11 | Scene edits hard-cut voices (clicks) | Fixed: 30 ms fade in place |
| 12 | Tables and drags could leave the room | Fixed: clamped |
| 13 | Export clipped silently above 0 dBFS | Peak reported; warning if clipped |
| – | Global utterance counter in noise seeds | Fixed (D18) |
| – | Determinism only tested on a dry voice | Crowd-with-reverb check added |
| – | Alternative: a look-ahead "conversation score" feeding the voices | Not adopted for M2. Worth revisiting in M3/M4: it would give distance-aware voice priority, loop folding (M5) and cheaper edits |

### Still open
- All [L] criteria wait for the user's listening tests (pack: Voice Lab → Listening test pack).
- Speed on the baseline laptop: run `crowd-engine.html#selftest` there.
- Firefox and Safari are untested.
- Blocklist growth: words reported in listening tests go into Tier A/B.

## 9. M3 build record (2026-12-31)

### What was built
- **LOD (D11).** Near voices as before. Mid: 8 clusters, one per 45° sector (centred on 0°,
  45°, …), each a pool of 5 lane voices of which at most 4 sound. Far: one babble bed per sector.
- **Stadium presets.** "Stadium 500" and "Stadium 1000", generated from the seed: an oval bowl
  round a 105×68 m pitch. Groups of 2–5 sit side by side in rows, denser along the sides. 4% are
  walkers in four concourses outside the bowl. The listener sits low in the south stand.
- **Walkers (D22, partial).** Agents with `walk: true` walk at 0.9–1.6 m/s to random points in
  the walk zone they are in, and make an occasional remark (they are groups of one).
- **Map.** LOD rings (near and mid radius), bowl and pitch, a 10 m grid on big maps, idle agents
  drawn in one batched path, walkers drawn and hit-tested where the engine has them.
- **Controls.** Near radius (3–30 m) and mid radius (10–80 m) sliders. The transport shows
  speaking counts per tier. The inspector shows the tier of a speaking agent.
- **Self-test.** M3 rows for speed, the tier-level walk and the allocation scan. The
  listening-test pack adds `M3_far_bed/` (a far-bed-only clip for the forced choice and a full
  stadium clip). Dev checks that need Node or Playwright live in `tools/`.

### Amendments to the decisions, with reasons
- **D11, when tiers change.** A tier is chosen when an utterance starts and held until it ends,
  so there is no 400 ms crossfade: a voice never changes model mid-word, and the change falls in
  the pause between phrases. Hysteresis is 1 m on the *distance band*, kept apart from the tier
  actually given (an overflow does not count as being far).
- **D11, overflow and priority.** A full tier overflows outward: near → mid → far, so nobody is
  silent.
  - Mid lanes go to the closest talkers. When 4 lanes sound and a new talker is at least 2 m
    closer than the farthest, that lane fades out over 30 ms (into the spare 5th voice's slot)
    and its talker carries on in the far bed.
  - Near voices are not stolen: at the near radius a far-bed stand-in would sound wrong. They
    stay first come, first served within the near radius. Risk: a dense user scene can send a
    close talker to a mid lane for one phrase.
- **D11, mid lanes.** Each lane has its own source and F1–F4 (not F5–F9), its own 1/r gain and
  equal-power pan. The cluster shares one air filter. The spec's "F3/F4 shared per cluster" was
  not used: a per-lane F4 costs little, and a shared formant cannot follow four vowels. A lane is
  lifted 0.45 dB (`CE.LITE_GAIN`) to match a near voice's level.
- **D11, far bed.** It is not grains. Each sector is speech-shaped noise (low-pass 700 Hz, hiss
  band 2.5–5 kHz) plus 3 "phantom" voiced sources with gliding pitch and changing vowels. These
  are scaled by an envelope: the square root of the summed energy of the sector's far talkers.
  - Each far talker adds (gain × farK)² × planEnergy × (1 − cos 2π·rate·t).
    - farK is fitted from traits.
    - planEnergy is estimated from the utterance plan: Σ dur·(lev·va)²·F1^1.5, × 0.59 for
      backchannels, × 1.46 for laughs.
    - rate is the flavour's syllable rate ± 15%.
  - Pan follows the energy-weighted azimuth; the air filter follows the energy-weighted distance.
  - The envelope slews over 15 ms, so talkers stopping and scene changes never click.
  - With few talkers the phantoms carry most of the power (a lone far talker is voiced, not
    hiss); with many, the noise does.
  - Events still have finite envelopes, so the D17 loop folding still applies.
  - *Reason:* rendering a voice per far talker is what LOD avoids. A continuous carrier with
    per-talker energy is cheaper than grains and keeps the level calibrated to 1/r.
- **Open spaces.** Stadium (30 m) and street (15 m) have `revR`: beyond it the reverb send falls
  as 1/r, because an open bowl has no closed diffuse field that every talker feeds equally.
- **D18.** The tier never touches an agent's random stream: the far bed's syllable rate is
  hashed from (seed, agent, utterance count). The sim-only engine (everyone far) therefore makes
  the same conversation as the rendered one.
- **D3, ticks.** Still one tick per 128-sample quantum. With 1,000 agents the whole engine runs
  at 4–6× real time, so spreading the work across quanta is not needed yet.
- **Allocation.**
  - Functions that return a double from a per-sample call (`phantoms`, `noise`, `gainAt`) write
    to a preallocated array instead, because V8 boxes the returned number. That cut allocation
    from about 5.8 MB/s to about 0.5 MB/s.
  - The rest is short-lived numbers from phrase planning when utterances start, plus the
    snapshot copy (up to 16 KB at 31 Hz). The retained heap is flat.
  - `Rng.seed` no longer makes a closure.
- **D22.** Painted zones with type and density are **not built**. The stadium's walk zones are
  rectangles in the scene file (`walkZones`), kept by save/load. See open questions.

### Amendment to the walk criterion (accepted by the user, 2026-12-31)
The far bed estimates each phrase's level from its plan instead of rendering it. Its error is
about 0.7–1 dB rms per phrase, against a 1.2 dB rms spread between one real voice's own phrases.
For a talker repeating one phrase, the far tier can therefore sit up to about ±2.7 dB off the
1/r curve for that phrase. Averaged per tier over 16 walks (half from 40° right, each channel
checked) the error is ≤ 0.4 dB in every 5 m band. **Accepted:** the criterion now reads "the mean
level per tier, and in every 5 m band, over 16 scripted walks stays within ±1.5 dB; no step
within 20 ms of a tier change exceeds the 99.9th percentile of the utterances on either side".
That is what `#selftest` checks now. The alternative is rendering far talkers, which is what
LOD exists to avoid.

### Reviewer findings (reviewer agent, after the build) and what happened
| # | Finding | Outcome |
|---|---|---|
| 1 | Sector boundary straight ahead: mid/far panned 22.5° off the near voice (≈5.6 dB L/R jump) | Fixed: sectors centred on 0°; lanes pan per talker; far bed pans at the energy-weighted azimuth. Walk test now checks L and R separately at 0° and 40° |
| 2 | Far tier drew from the agent's random stream (D18; sim ≠ render) | Fixed: hashed |
| 3 | Dragging a walker teleported it; stale inspector distance | Fixed: walker positions follow the engine into the scene |
| 4 | Walkers jumped back on Stop and on scene edits | Fixed: the same, saved on Stop |
| 5 | More than 1,000 agents froze the map | Fixed: Add table refuses past 1,000 |
| 6 | Far bed hard-cut on scene change; far talkers cut at utterance end | Fixed: 15 ms slew, no reset |
| 7 | Hysteresis used the given tier, not the distance band | Fixed |
| – | Step check nearly vacuous (global percentile) | Fixed: local, within 20 ms of each change, vs the utterances on either side |
| – | Single-walk ±1.5 dB not met | Criterion amended; the user accepted |
| – | Laughs and backchannels uncalibrated in the far bed | Fixed: measured factors 0.59 / 1.46 |
| – | Allocation scan missed reachable functions; `Rng.seed` closure | Fixed: 41 functions scanned; closure removed |
| – | Heap harness not in the repo; fps not tested | Added `tools/heapcheck.js`, `tools/mapfps.js` |
| – | No M3 listening clip | Added to the test pack |
| – | First-come lanes | Fixed: closest talkers hold lanes (handover with fade) |
| – | No near-voice stealing | Kept, recorded above as a risk |
| – | Mid lanes drop F4–F9 | F4 added per lane; F5–F9 left out |
| – | Walk zones ran through the stands | Fixed: moved outside the bowl |
| – | Noise-dominated far bed: a lone talker sounds like bursts | Fixed: phantom share rises when a sector has few talkers. Phantoms got a 0.5 s level follower and gliding pitch (steady pitch showed as hum lines) |
| – | `renderCapacity` / CPU readout | Not built: open |
| – | Alternative: a pre-rendered babble texture (real voices rendered at scene load) as the far carrier | Not adopted now. Strong candidate if the far bed fails the forced-choice test: more crowd-like, at the cost of scene-load time and about 1.5 MB per 8 s |

### Still open after M3
- [L] Listening: the stadium has no audible dropouts in 60 s of live play on the baseline, and
  the far bed reads as "crowd" (pack: `M3_far_bed/`).
- **D22 painted zones.** Painted zones with type and density are not built. Are rectangle walk
  zones in the scene file enough until M4, or should a zone brush come before M4?
- Near-voice stealing for dense user scenes.
- A live CPU / `renderCapacity` readout (§5) is not built.
- Speed on the baseline laptop; Firefox and Safari untested.

---

## 10. M4 build record (2026-12-31)

### What was built
- **Mood field (D14).**
  - Energy, feeling and attention per agent, updated at 20 Hz (every 2,400 samples).
  - Each agent relaxes to the scene baseline with τ 5–120 s (default 20 s). Attention decays
    with τ 8 s.
  - Contagion pulls each agent toward the mean of its neighbours within 6 m at 0.3/s. Neighbours
    are found through a uniform grid of 4 m cells, larger on maps above 6,400 cells.
- **Events.**
  - Goal, Joke, Crash, Danger and Hush, with the D14 defaults for v and d₀. Each event has its
    own front speed (1–60 m/s) and strength (0.2–2×).
  - Each agent is hit at d/v plus a lognormal delay (median 300 ms, σ 0.45). The delay is hashed
    from seed, agent and event, so no agent stream is used.
  - The impulse is strength / (1 + d/d₀). A Joke reaches 12 m.
- **Reactions (D16).** New planners:
  - Cheer: a sustained O / a / E / u with a rising F0 and 5–6 Hz vibrato, often with a w/j onset.
  - Gasp: 300 ms of aspiration through an open vowel.
  - Scream: F0 400–900 Hz, roughness 0.8.
  - Call: a short raised phrase.
- **Reaction scripts:**
  - Goal: a cheer, repeated while energy stays high, with calls mixed in.
  - Joke: a laugh.
  - Crash: a gasp. The raised energy then lifts voices.
  - Danger: a scream near the event, a call further out. Where the impulse is above 0.12,
    agents flee directly away from it, up to 8–20 m (shorter the further away they are), at
    3× their walking pace. They keep calling while feeling is negative and energy is high.
    Walkers walk on afterwards.
  - Hush: attention rises and talk stops (see below). Current talk is cut where attention
    tops 0.6.
  - A reaction cuts in over a phrase or backchannel; the group's conversation waits for it.
- **Mood drives the voice (D12).** The mapping is in the amendment below.
  - Shout above energy 0.75: F1 +15% and a flatter tilt.
  - Positive feeling raises the chance of a laugh (×2.5 at +1). Negative feeling lowers it and
    roughens the voice.
- **Lombard (D12).** +0.4 dB per dB of the level that other talkers within 6 m make at the
  agent, over one talker at 1 m (a table mate), capped at +8 dB. Chat at a table therefore
  does not escalate, but a roar around the agent does.
- **Timeline and live events (D18).**
  - The scene holds the baseline `mood` and `timeline: [{id, type, t, x, y, v, s}]`, up to 64
    events.
  - While playing, clicking the map with an event type sends the event live. The engine stamps
    it on the next 512-sample boundary and sends the time back.
  - With Record on, the stamped event joins the timeline, so the take re-renders exactly.
  - While stopped, a click adds the event to the timeline at the playhead.
  - Markers can be dragged in time and deleted. Rewind restarts scene time at 0.
  - Scene time runs on through edits during play.
- **Map.**
  - Agents are coloured by mood: feeling runs red-orange → neutral → green; energy sets
    brightness and size. They are drawn in 28 batched colour bins.
  - Each event shows a marker and an expanding wavefront ring that fades with its falloff.
  - The inspector shows energy, feeling and attention with bars.
- **Controls.**
  - Events section: 5 types, front speed, strength.
  - Base energy, base feeling and calm-down sliders.
  - Timeline bar with a playhead, Rewind, Record, Delete event and Clear.
- **Self-test.** Three M4 rows: sweep, hush, and live-vs-timeline determinism. The allocation
  scan now covers 51 functions.
- **Listening-test pack.**
  - `M4_reactions/`: 20 shuffled clips at 6 m in the restaurant, with a key.
  - `M4_goal/`: a 40 s stadium Goal from the east stand.

### Amendments to the decisions, with reasons
- **D12 mapping is relative to neutral energy 0.25.**
  - Pitch: +0.5 octave per unit of energy from neutral (+6 st across 0–1).
  - Pitch range: ×(0.7 + 1.1e)/0.975.
  - Rate: ×(0.85 + 0.5e)/0.975.
  - Level: 18·(e − 0.25) dB.
  - The spans match the spec, but the end points move: pitch −1.5 → +4.5 st, range ×0.72 →
    ×1.85, rate ×0.87 → ×1.38, level −4.5 → +13.5 dB.
  - *Reason:* a calm, neutral scene must sound exactly as M1–M3 did, so the M1–M3 tests and
    listening clips stay valid. Only the zero point moved.
  - The total boost (mood + reaction kind + Lombard) is capped at +20 dB, the most D12 allows
    (+12 dB, Lombard +8 dB).
- **Extra level per reaction kind:** cheer +4 dB, call +6 dB (like D15's callers), scream
  +8 dB. A gasp ignores the mood level, because it is an inhale.
  - *Reason:* these are shouted by nature.
  - Cheer and scream segments are scaled by √(base F0 / F0). The source puts out one pulse per
    period, so a 900 Hz scream alone was about 17 dB hotter than its plan.
  - Measured far-bed factors for each kind are in `FAR_KIND`, as for M3.
- **Hush gate.** Each agent stays silent while its attention is above its own threshold,
  0.08–0.45 (hashed).
  - *Reason:* with a per-retry chance, hushed agents still started a phrase every second or
    two, and the 80% drop could not be met.
  - A threshold also gives the staged recovery of a real room: the most attentive listeners
    are the last to resume.
- **Goal: claps and chants are deferred to M5,** because they are props (D21). M4 has cheers
  and calls.
- **Hush criterion reading.** "Drops ≥ 80% within 5 m before it drops at 15 m" is measured as
  follows:
  - The time activity within 5 m first falls 80% must come before the time activity at
    13–17 m first falls 30%.
  - Activity must recover to 70% of its pre-event level in both rings within 30 s.
  - Results are pooled over 8 seeds, because one restaurant has only about 4 talkers in each
    ring.
- **Sweep measurement.**
  - A sector's level is the summed source power of its talkers (loudness × mood gain, squared),
    taken from the engine, because the stereo mix cannot be split into sectors.
  - Sectors are 45° around the bowl centre, the first centred on north. d is the mean distance
    from the event to the sector's agents.
  - The order check ignores pairs whose distances differ by less than 10%.
  - The total rise and return are measured on the rendered mix with reverb.
- **Stadium reverb send (a D13 / M3 calibration): room `rc` 8 → 30.**
  - Direct sound and reverb are now equal at about 30 m (the revR distance), instead of about
    8 m. The textbook critical distance for the bowl's volume and RT60 is about 37 m.
  - *Reason:* with the old value, the reverb was 11 dB above the direct sound across the whole
    far stand, which hid where a cheer came from. In a dry render the Goal clearly moves
    right → centre → left; with the old send it barely moved.
  - The M3 listening tests had not run yet, so no result is lost. The `M3_far_bed` clips change
    with it.
- **Output trim per scene (new).** The stadium presets start at −12 dB (500 agents) and
  −14 dB (1,000 agents). Scenes saved before M4 take their preset's trim.
  - *Reason:* chatter to full roar spans about 20 dB, and the export has no limiter.
  - Measured over 3 seeds, a Goal peaks at −2 dBFS at worst. Calm stadium chatter sits at about
    −45 to −35 dBFS RMS, depending on how close the nearest table is.
- **Live edits keep runtime state.** A structural edit during play, such as adding a table or
  changing the room, keeps by agent id:
  - each agent's mood and pending reaction;
  - where it walked or fled to, unless the edit moved it;
  - the hit table of every wave in flight (matched by event id and time), so nobody is hit
    twice.

  An event added or moved into the past is aimed from its own start, skipping hits already
  due. Unrecorded live events are sent along with every edit. *Reason:* adding a table must
  not calm the stadium or stop a wave.
- **Positions after a flight are runtime state, not scene data.** The map keeps drawing the
  last snapshot after Stop (mood colours included). Rewind, export and a saved file start from
  the authored seats, so a recorded take re-renders exactly. Walkers' positions are still saved
  into the scene, as in M3. Snapshots carry a scene generation, so a stale one is never drawn
  on a new scene.
- **A new scene starts fresh.** Loading a preset or a file, re-rolling, or leaving the Voice
  Lab rewinds scene time. Live events, mood and the selection do not carry over.
- **Event pool: 64, not D3's 2,048.** The page refuses a 65th event, and the engine answers
  "full" if one arrives anyway.
- **Mood work runs in one quantum every 50 ms (D3 asked for 1/5 per tick).** It takes 0.48 ms
  for 1,000 agents in Node; firing an event takes 0.57 ms. Both fit a 2.67 ms quantum
  alongside rendering, so the work is not spread. Revisit if the baseline laptop shows
  dropouts.
- **Record is off by default (D18).** Live events played without Record are heard and drawn,
  and they are listed as "live (not recorded)", but they are not saved or exported.

### Reviewer findings (reviewer agent, after the build) and what happened

| # | Finding | What happened |
|---|---|---|
| 1 | Fled positions were written into the authored scene on Stop, so a take did not re-render | Fixed: positions are runtime state; the map draws the last snapshot |
| 2 | An edit during play put fled agents back; dragging a fled agent jumped; a fleeing walker stopped walking | Fixed: runtime position kept by id unless the edit moved the agent; drag uses the drawn position; walkers walk on |
| 3 | A timeline rebuild could hit an agent twice | Fixed: waves in flight keep their hit tables by event id and time. Node check: 95 fleeing agents kept through two edits, no double hits |
| 4 | Deleting an unrecorded live event left the wave running | Fixed |
| 5 | `"constructor"` as an event type, room or preset crashed the engine | Fixed: own-property lookups (`CE.own`) in the engine and `validScene` |
| 6 | Voice Lab kept the stadium trim; going back reset moods and burst pending hits; Rewind in the lab | Fixed: the lab resets trim; going back starts the scene afresh; Rewind in the lab says so |
| 7 | A preset or file load carried live events, selection and mood over | Fixed: `newScene()` |
| 8 | Events clip in small rooms | Measured. Stadium fixed by trim. Café and restaurant: still open, see below |
| 9 | Array literal in `planScream`, missed by the scan; boxed doubles | Fixed. The scan now catches `[[`. The hush threshold is precomputed. `tools/heapcheck.js` now runs four events: 0.14 MB growth over 60 s |
| 10 | Danger moved everyone at any distance or strength | Fixed: impulse > 0.12, distance scales with it, ×3 the agent's pace |
| 11 | Scene edits dropped live events and pending reactions | Fixed (see 2–3) |
| 12 | The 64-event limit failed silently | Fixed: refused with a message |
| 13 | Live and reload order could differ with several events | Fixed: hits are applied in event-time order |
| 14 | A stale snapshot could overwrite a new scene | Fixed: scene generation in the snapshot |
| – | Scream onset could start under 400 Hz | Fixed: floor at 400 Hz |
| – | Lombard added up to 8 dB to calm dense scenes | Fixed: reference is one talker at 1 m |
| – | Hush test passed if 15 m never dropped | Fixed: the 15 m drop is required |
| – | Determinism test was narrow | Widened: a timeline Crash plus a live Joke and a live Danger (with fleeing) |
| – | Reaction clips could be told apart by level | Fixed: equal loudness (active RMS, peak capped) |
| – | Timeline not keyboard-usable; Record had no `aria-pressed`; stale map hint; mood colours vanished on Stop | Fixed |
| – | Sweep sector level is engine source power, not audio | Kept; needs your acceptance (below) |
| – | Goal claps and chants; D3 pool and spreading | Recorded above (M5; 64 events; measured cost) |

### Still open after M4
- **Your acceptance:** the two criterion readings above (sweep sector level from the engine;
  hush "drops at 15 m" as a 30% fall).
- ~~Headroom in small rooms.~~ **Resolved 2027-01-01:** the user chose a peak limiter, now
  built as D24. A Danger 1 m from the café listener, +25 dBFS raw, comes out at −1.00 dBFS with
  up to 26 dB of gain reduction.
  - The limiter is a brick wall for short peaks. Under long, heavy reduction (20 dB or more,
    lasting seconds) it pumps the whole mix. Lowering the master or stepping back from the
    event sounds better, and the readout shows when this happens.
- [L] Reaction identification and convincing rating (`M4_reactions/`), and the Goal moving
  round (`M4_goal/`).
- Claps and chants after a Goal: M5 props.
- In a small room a Danger sends everyone to the walls (they stop 0.5 m from them). This is
  fine for a "run" sound, but there are no exits or pathfinding (zones, D22).
- Reaction clips are rendered at 6 m only. Close range (< 5 m) is expected to be weaker (R4).
- Earlier items: listening tests M1–M3, baseline-laptop speed (this container's Chromium:
  stadium 3.8×, 1k 2.6×, against 4.0× and 2.8× for the M3 build measured today), Firefox and
  Safari, D22 painted zones, near-voice stealing, a CPU readout.

### Output limiter (D24), built 2027-01-01 after the user's choice
- **Built:**
  - The `Limiter` class (engine source) and a `crowd-limiter` worklet node for preview.
  - Export runs the same class over the rendered take, with the master gain in the offline
    graph.
  - Limiter checkbox and gain-reduction readout under the output meter; a self-test row.
  - `tools/heapcheck.js` drives the limiter 12 dB hot: heap flat.
- **Reviewer findings and what happened:**
  - The export's gain-reduction figure could miss the last 100 ms and raced the render:
    fixed. Export now runs the class directly, with no messages.
  - The readout held the worst value of a whole episode: fixed to the worst of the last 1.5 s.
  - D23 numbered twice, with stale soft-clipper notes: fixed. The limiter is D24, and the
    notes are marked superseded.
  - The self-test could pass with a no-op limiter: fixed. It now requires a raw peak over the
    ceiling, gain reduction, and a +6 dB master case.
  - Space on the checkbox toggled the limiter: fixed, it now plays and stops.
  - Rewind left the preview limiter's state: fixed, it resets.
  - Loading a preset re-enabled the limiter: fixed, the choice is kept.
  - The readout sat inside the checkbox label: moved out.
  - The look-ahead was written twice: one constant, `CE.LIM_LOOK_MS`.
  - Kept:
    - the preview node posts one number every 100 ms, the same kind of message as the
      snapshots;
    - switching on during play lets the 5 ms already in the delay through unlimited;
    - after deep reduction, gain takes about 3 s to snap back to exactly 1.
