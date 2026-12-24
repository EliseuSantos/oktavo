# Contributing to Oktavo

Thanks for wanting to help. This is a small project with strong opinions; reading this page first saves a review round.

## Getting started

```bash
bun install
bun run dev
```

Open `http://localhost:8787/tv` in one window and the join link in another. The microphone only opens on `https` or `localhost`.

Nothing is required to run locally. Optional secrets (`YOUTUBE_API_KEY` for search by name, `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` for a voice relay) are described in the README.

## Before opening a pull request

1. `bun run check`
2. `bun run build`, then the browser scenarios your change touches (`bun tests/e2e.ts <name>`; see `tests/e2e.ts` for the list).
3. If you touched a screen: `bun tests/screens.ts tv` and `bun tests/screens.ts phone`, and look at the screenshots.
4. If you touched audio or sync: `bun tests/sound.ts direct` and `bun tests/sync.ts`, and put the before and after numbers in the pull request.

## What a good change looks like

- One idea per pull request, with a test that fails without it.
- Code and comments in English; text people read in the app in Brazilian Portuguese, short and warm.
- Measured, when it claims to be faster. `tests/perf.ts` and `tests/sound.ts` print the numbers to compare.
- Honest about limits: simulated audio on one laptop is not a real TV. Say what was not tested on real devices.

## Where to learn the project

- `CLAUDE.md`: layout, conventions and commands. It is written for AI coding agents and reads fine for people.
- `docs/LEARNINGS.md`: what we found out about latency, feedback, sync, old TVs and iPhones.
- `docs/ROADMAP.md`: what comes next.
- `docs/ARCHITECTURE.md` and `docs/PRODUCT.md`: how it is built and why.
- `.claude/skills/`: step-by-step recipes for agents (testing, measuring voice latency).
