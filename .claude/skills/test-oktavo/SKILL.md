---
name: test-oktavo
description: Run the right Oktavo tests for a change and read their results. Use after editing the Worker, the phone or TV screens, the audio pipeline or the sync code, and before publishing.
---

# Testing Oktavo

Always start with the cheap layer, then only the browser scenarios the change can affect.

1. `bun run check` — types, party rules, rooms on a real local Worker, audio units. Must be green before anything else.
2. `bun run build` — the browser tests serve `dist/`.
3. Pick scenarios by what changed:

| Changed | Run |
|---|---|
| Party rules, queue, host actions | `bun tests/e2e.ts party`, `host`, `score`, `prizes` |
| Duets | `bun tests/e2e.ts duet` |
| Reconnection, reload, restart | `bun tests/e2e.ts reload`, `restart`, `stuck` |
| Other homes | `bun tests/e2e.ts homes`, `bun tests/sound.ts relay` |
| Stage discovery, voice route | `bun tests/e2e.ts nearby` |
| Any screen or CSS | `bun tests/screens.ts tv` and `bun tests/screens.ts phone` |
| Audio pipeline | `bun tests/sound.ts direct`, `loss`, `relay` |
| Video sync | `bun tests/sync.ts`, and `bun tests/youtube.ts` with the real player |
| Performance claims | `bun tests/perf.ts load`, `song`, `queue` before and after |

Rules:

- Set `SHOTS=<folder>` to keep screenshots, and look at them when a screen changed.
- At most four browser scenarios in parallel; more makes them time out.
- Each scenario uses its own port and storage folder, so parallel runs do not share rooms.
- `worker/room.test.ts` floods room creation in its last test on purpose; add new room tests before it.
- A test that passes alone and fails in a crowd is load, but check which wait failed before dismissing it.
- After publishing, `ADDRESS=https://<host> bun tests/live.ts` runs a whole party against the live address.

Report results plainly: what ran, what failed with the message, and what was not covered (real TVs and phones are never covered here).
