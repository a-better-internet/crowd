# Crowd Engine — rules for agents

Crowd Engine is a browser sound-design tool: hundreds of synthesised agents talk in a
nonsense language, hold conversations and react to events in waves. Source briefs live in
`docs/` (`Crowd_Engine_Brief.pdf`, `Agent_Workflow_Brief.pdf`).

## Before and after every piece of work

- **Read `SPEC.md` before starting.** It holds goals, decisions, reasons and acceptance
  criteria. Do not build anything the spec does not cover; propose a spec change instead.
- **Update `SPEC.md` after finishing**: record new decisions with their reasons, tick off
  acceptance criteria that now pass, and add open questions you found.
- Nothing is built until the user has approved the spec (or the spec section for the
  current milestone).

## Workflow

1. Draft/critique: one subagent questions the idea and drafts `SPEC.md`; a second critiques
   it without editing. Their open questions go to the user.
2. Build with a **single builder** while the app is one file.
3. After building, run the `reviewer` subagent (`.claude/agents/reviewer.md`). Fix what it
   finds, then report what changed and what is still open.
4. Parallel builders only after the code is split into separate files, and only with the
   user's approval. Editing subagents use `isolation: worktree`; merge their results.
   Agent teams are never turned on without approval.
5. UI changes: take before-and-after screenshots with the pre-installed Playwright/Chromium
   and show them. Fix every issue the user marks on an annotated screenshot.

## Code rules

- **One file**: `crowd-engine.html` at the repo root. All JS and CSS inline. No build step,
  no external network requests, no CDN libraries, no bundled audio — every sound is
  synthesised (sample mode uses only files the user loads).
- Plain modern JavaScript (ES2020+), no frameworks. Web Audio API; heavy DSP in an
  `AudioWorklet` loaded from the inline engine source (a Blob URL over http(s), a `data:` URL
  from `file://`, because Chrome will not load a worklet from a `blob:null` URL).
- Organise the file into clearly commented sections in this order: config/presets,
  language generator, voice synthesis, agents and mood, levels of detail, spatial/reverb,
  non-speech sounds, renderer (map), UI, export. Keep these boundaries clean so the file
  can be split later.
- Deterministic where it matters: a seeded PRNG drives scene generation so a scene and its
  render can be reproduced from its seed.
- Never allocate in the audio render loop; preallocate buffers.
- Performance budget: real time on a laptop with 500+ agents (see SPEC.md).
- No `console.log` left in committed code except behind a `DEBUG` flag.
- Small, named functions; comments explain *why*, not *what*.

## Visual rules

- Dark studio UI, easy on the eyes in a dim edit suite.
  - Background `#121a16`, panels `#1a241f`, borders `#2a3830`, text `#e6ece8`,
    muted text `#8a9a90`, accent green `#4fa36b`.
  - Mood colours for agents: negative feeling → red-orange `#e0603c`, neutral → `#c8c8b4`,
    positive → green `#5cc07a`; energy maps to brightness/size. Speaking agents glow.
- Layout (from the brief): map in the centre; zone/event tools and presets on the left;
  crowd settings and inspector on the right; timeline, stem meters, loop and export along
  the bottom.
- System font stack (`system-ui, -apple-system, "Segoe UI", sans-serif`); numbers in
  `ui-monospace`. Base size 13px; compact controls suited to a pro audio tool.
- Every control has a visible label and a tooltip; sliders show their value.
- Usable at 1280×800 without page scroll; map scales with the window.
- Keyboard: Space toggles play/stop. Visible focus rings.
