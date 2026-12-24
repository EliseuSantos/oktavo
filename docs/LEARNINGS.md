# What we learned building Oktavo

Notes for whoever changes this code next. Numbers are from one laptop with a simulated microphone unless a line says otherwise; real devices add their own delay.

## Voice latency

- **The browser's own WebRTC audio path is slow on TVs.** On an LG webOS TV (Chrome 87) the built-in jitter buffer held the voice for 216 to 380 ms. Sending raw audio over an unordered, unreliable data channel and playing it from our own queue brought the wait to 50 to 130 ms.
- **In the same room, what hurts is Wi-Fi jitter, not bitrate.** The TV's Wi-Fi showed 200 ms spikes while a video played; the router itself stayed under 6 ms. A cable to the TV helps more than any codec.
- **Packets:** 10 ms of ADPCM (4x smaller than PCM), each carrying a copy of the previous one. On a lossy link that took loss from 53% to 5% with no added delay.
- **The jitter queue** (`jitter-queue.ts`) grows its guard on a miss and wins it back slowly. Shrinking too eagerly causes repeated cuts; a growing "patience" between attempts took cuts from 35 to 10 in four simulated minutes.
- **TVs pull audio in large bursts.** `AudioContext.baseLatency` above 12 ms means the queue must hold one burst more, or it underruns on every callback.
- **Opus for other homes:** 96 kbps, music mode, in-band FEC off (under loss FEC pushes Opus into speech mode and singing sounds worse).
- **WASM was not worth it.** The per-sample work costs under 1 ms per second of audio in plain JavaScript, and old TVs have no WASM SIMD.
- **No relay, no detour.** Without TURN credentials the voice can only travel device to device. The phone shows the route the TV measured (`home`, `direct`, `relay`) and the delay, so a slow TV can be told from a slow network.
- **"Far" versus "in front of the TV" matters.** A phone that joined as far away is treated as another home: Opus, a 60 ms buffer, and the video on the phone. Links shown in the room must carry `?t=tv`.

## Feedback (phone near the speaker)

- The phone hears its own voice from the speaker 60 to 300 ms later. Amplifying a quiet singer up to 12x makes the loop howl.
- `loop-guard.ts` estimates how much returns: at the right lag, the smallest ratio between what the microphone heard and what was sent is an upper bound of the loop. It caps the gain before a howl and closes the gate on echo in the pauses.
- A long steady note looks identical at every lag and proves nothing. Evidence only counts after the sound has dipped; otherwise long notes lose 4 dB for no reason.
- Pitch shifting to break the loop was rejected: even 5 Hz is 43 cents at 200 Hz, an audible detune.
- A notch filter per detected howl stays as the last line of defence.

## Video sync

- The screen in front of the singer leads; the others follow its clock. Room time comes from the fastest of the latest pings.
- Prepare the video during the countdown. Loading it at start took 10 s to align; preloading takes 0.1 s.
- Small drift is fixed by playback rate, large drift by seeking. Never seek during an ad: the player ignores it and the state machine gets stuck.
- A song with nobody watching waits where it stopped.

## Old TVs and iPhones

- webOS Chrome 87: no `:has()`, no `Array.prototype.at`, autoplay with sound is blocked until a key press ("Aperte OK"). Keep a muted fallback and a visible notice.
- Per-frame work is expensive on a TV. Drawing a canvas at 15 fps from a 60 fps loop still wakes the main thread 60 times; use a timer at the rate you need.
- iPhone: the `AudioContext` must be created inside the tap. Turning off echo cancellation and noise suppression avoids the phone-call audio path.
- iPhone sends real host candidates only after the microphone permission is granted; the TV sends mDNS names. Both resolve on a home network.
- Version every asset path. A stale cached script on a phone produced a page that looked frozen.

## Cloudflare

- One Durable Object per party, WebSocket hibernation, state in its own storage. A deploy does not end the parties.
- Durable Objects for South America often run in the US: never put audio through them.
- Right after a deploy, new asset paths may answer 404 for a few seconds. Wait until every file answers 200 before testing or announcing.
- Stage discovery (`nearby.ts`) groups by the hash of the public address (the /64 for IPv6). Two limits: a phone on IPv6 and a TV on IPv4 do not match, and on carrier-grade NAT strangers share an address, so hosts can hide their stage.

## Product

- The hardest moment is the empty stage. Three suggested songs one tap away start the party.
- People freeze when choosing; themed suggestions and "already sung tonight" help more than a search box.
- Reactions are cheap to send and make the singer feel heard; counting them gave us applause totals, an encore rule and prizes for free.
- Show who has voted, never what they voted.

## A TV that receives the network in bursts (LG webOS 22, Chrome 87, Wi-Fi)

Measured from a Mac on the same network, with a headless singer, room after room:

- The page gets nothing for about 215 ms and then everything at once, once or twice a second, often 500 ms apart. Voice packets are not lost, they are late together.
- It is not the path: 1,499 of 1,500 pings at 100 per second came back, one of them above 100 ms, while the page reported those pauses.
- It is not our channel: a plain TCP stream from the Worker (`/api/pulse`, read with `?pulse=1`) shows pauses of 170 to 470 ms on the same TV at the same time. From the Mac the same stream never pauses more than 21 ms.
- It is not the page: the pauses are the same with the video paused, with no YouTube at all (`?player=none`), with nothing drawn, without `getStats`, with the channel ordered or reliable, with 16 kHz packets a third of the size, without the audio track, and with or without bytes sent back to keep the radio awake (removed: it proved nothing).
- The browser's own audio path (RTP and Opus) is worse there: its buffer settles at 700 to 900 ms. The raw path stays the right one for the same room.

So the page cannot remove the pause; it can only stop turning each one into a hole. Three things in `JitterQueue` did that:

1. It gave delay away after any 0.4 s window with slack. A window with no pause in it looked like excess, and the next pause ran the queue dry. It now looks back twelve windows, and none at all right after running dry.
2. After a dry spell everything lands at once, and it restarted with exactly one pause's worth. The guard is now counted in time waited.
3. A quarter of a second piled up was treated as a frozen page and thrown away. A burst after a long pause is that big. The limit is now 0.6 s.

On that TV the voice went from 25 to 35 cuts per half minute to none, and the price is a steady delay of roughly 0.3 s where it used to swing between 0.1 and 0.28 s with pieces missing. A screen that receives steadily is unaffected (61 ms in `tests/sound.ts direct`). Low delay on such a TV needs a network change on the TV's side: a cable is the first thing to try, and it has not been tried yet.

`?queue=tight` on a screen's address brings back the short memory, for comparing by ear.
