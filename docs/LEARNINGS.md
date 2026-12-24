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
