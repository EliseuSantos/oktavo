# Oktavo

Group karaoke on the web. A TV (or any big screen) is the stage; each guest joins from a phone, queues YouTube karaoke videos, sings into the phone and votes. No app, no account, no external microphone.

Read `docs/LEARNINGS.md` before touching audio, sync or old-TV compatibility: most of what is there was learned the hard way.

## Premises

- Web only, easy, and very elegant. A guest must be singing within a minute of scanning the QR code.
- Performance, quality and latency come first, for people in the same room and for people far apart.
- Code, identifiers, comments, commit messages and these docs are in **English**. Everything a guest reads (UI text, error messages shown to people) is in **Brazilian Portuguese**.
- Framework or architecture changes need a measurement that shows the gain.

## Layout

| Path | What lives there |
|---|---|
| `shared/` | Message protocol and data shared by browser and server. Types and constants only. |
| `worker/` | Cloudflare Worker. `index.ts` routes; `room.ts` is the Durable Object of one party (sockets, clock, signalling); `party.ts` holds the rules with no network and no timers; `nearby.ts` lists stages per home network. |
| `web/src/tv` | The stage screen. |
| `web/src/phone` | The guest's screen. `party.svelte.ts` is its state. |
| `web/src/home` | Landing page. |
| `web/src/lib/audio` | Microphone capture, packets, jitter queue, voice treatment, feedback control. Pure classes with unit tests. |
| `web/src/lib/stage` | The YouTube player kept in sync, and the voice playback on a screen. |
| `web/src/styles/app.css` | The whole design system in one sheet: tokens, base, components, phone, TV. |
| `tests/` | Browser tests that run a real Worker locally and drive Chrome with a fake microphone and a fake player. |

## Commands

```bash
bun install
bun run dev        # build and serve on http://localhost:8787
bun run check      # types, rules, rooms on a real Worker, audio units
bun run build      # needed before the browser tests below
bun run e2e        # every party scenario; pass one name to run it alone
bun tests/screens.ts tv|phone   # accessibility (axe) and layout at every size
bun tests/sound.ts direct|loss|relay
bun tests/sync.ts
bun tests/perf.ts load|song|queue
```

Run browser tests in groups of at most four at a time; more than that makes them time out on a laptop.

## Conventions

- Rules of the party go in `worker/party.ts` and get a unit test there. `room.ts` only deals with connections.
- Never route voice through the Durable Object. It only introduces the phone to the screens.
- A new message type goes in `shared/protocol.ts` first; the server validates every field it receives.
- State the server keeps must survive a restart: add it to the snapshot and to the restart test.
- CSS: use the tokens in `:root`; no new colours or fonts without a reason. Every animation respects `prefers-reduced-motion`.
- The TV may be an old browser (Chrome 87 on webOS): no `:has()`, no `structuredClone`, no top-level features newer than 2020 in code the TV runs, unless guarded.
- Every tap target is at least 44 px; every screen passes axe (WCAG 2.2 AA) at 320 px wide.
- Do not add a feature without a test that would fail without it.

## Definition of done

`bun run check` passes, the affected browser scenarios pass, the changed screens were looked at (the tests save screenshots to `SHOTS`), and the README says what a guest or host can now do.
