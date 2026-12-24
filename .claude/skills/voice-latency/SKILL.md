---
name: voice-latency
description: Measure and reason about Oktavo's voice delay, cuts and feedback. Use when someone reports delay, dropouts, echo or howling, or before and after changing anything under web/src/lib/audio or web/src/lib/stage/voice.ts.
---

# Voice latency and quality

## Find where the delay is

The delay a singer hears is the sum of: capture on the phone, the network, the wait in the jitter queue, the screen's audio output. Only the last one cannot be measured from code.

1. Ask what the phone shows under the microphone. It names the route (`direto pelo Wi-Fi`, `direto, pela internet`, `pelo servidor`) and the delay the screen measured.
2. Route is not `home` in the same room: the phone probably joined as far away (no `?t=tv`), or the two devices are on different networks.
3. Route is `home` and the delay is high: look at the screen's reports. A screen sends `{ what: "delay", buffer, guard, misses, gaps, stalls, network, base }` through the room, which logs it. `guard` and `misses` high means Wi-Fi jitter; `base` high means the device pulls audio in big bursts.
4. Everything measured is low and it still feels late: the TV's own sound processing. Suggest game or low-latency sound mode, and a cable instead of Wi-Fi.

## Measure a change

```bash
bun run build
bun tests/sound.ts direct   # same room: delay and worst case
bun tests/sound.ts loss     # 8% loss: must still deliver every probe
bun tests/sound.ts relay    # through a local TURN
bun tests/perf.ts song      # main-thread work while singing, 6x slower CPU
```

Write down before and after. A change that lowers the median and raises cuts is not an improvement.

## Rules of thumb

- Never trade a steady 20 ms for a cut: people forgive delay sooner than dropouts.
- Unit-test pure audio classes (`audio.test.ts`) with synthetic signals: speech-like syllables, a long steady note, silence, a loop with a known return.
- Check the "nothing changes" case: far from the speaker, with a calm network, output must be identical to before.
- Do not pitch-shift the voice.
- Simulations run on one machine with a fake microphone. Say so in the result, and ask for a real test on the TV.

## Telling a bad network from a bad receiver

Open the screen with `?pulse=1`: it also reads a steady TCP stream from the Worker, and every `live` line carries `tcp` (pauses above 100 ms) next to `holes` (the same for voice packets, as pairs of time since the previous one and length). Pauses in both while pings to the screen stay short mean the screen itself receives in bursts; see "A TV that receives the network in bursts" in `docs/LEARNINGS.md`. `?player=none` swaps YouTube for a silent clock, to rule the video out.
