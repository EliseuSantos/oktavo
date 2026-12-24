# Architecture: Svelte and Cloudflare

Live at oktavo.eliseu.dev since 24/12/2026. Proven with an iPhone and a Mac; the LG TV is still to be tested.

| Part | Today | Target | Why |
|---|---|---|---|
| Screens | HTML and JS with no build | Svelte 5 + Vite, targeting Chrome 87 | Components, reactive state and little JS; the LG TV we tested runs Chrome 87 |
| Files | Our own server | Workers Static Assets, named by content | No mixing of versions, close to whoever opens the page |
| Room | Memory and JSON on disk | One Durable Object per room, with SQLite and hibernating WebSockets | A single place decides the order of the party; it survives restarts |
| Deadlines (call to the stage, voting) | `setTimeout` | Durable Object alarms | The object can sleep without losing the deadline |
| Voice in the same room | Direct WebRTC | Direct WebRTC, over the local network | It is the lowest delay possible; nothing in the cloud beats it |
| Voice with no direct connection | Packets over our WebSocket | Cloudflare TURN | Keeps Opus and WebRTC's loss correction |
| Voice to many homes | The phone sends one copy per screen | Cloudflare Realtime SFU | The phone sends only once |
| Photos | Disk | The room's storage | They disappear with the room |
| Video | YouTube player | YouTube player | Cloudflare Stream only serves our own videos; it cannot copy the ones on YouTube |

## Voice: what the research decided

- **Same room:** the cost is the number of packets and the Wi-Fi jitter, not their size. Opus or WASM would save less than 0.1 ms of airtime and would add codec delay. We kept ADPCM (4:1, no delay) in 10 ms packets, each carrying a copy of the previous one.
- **Why not raw audio:** with 8% loss and 60 ms of delay, the data channel's congestion control held back 97 KB/s and half of the voice went missing. With ADPCM, the copy, and alternate packets under pressure, the loss went from 53% to 5%.
- **Other homes:** Opus at 96 kbps, 10 ms packets, no in-band FEC (it pulls Opus into speech mode) and no silence suppression.
- **WASM:** not worth it now. The voice treatment already fits easily in JavaScript, and the TV we tested (Chrome 87) has no SIMD in WASM (only from Chrome 91 on).
- **Durable Objects do not carry voice:** in South America they are usually created in the US. They are used for the party state and for introducing the devices to each other.

## Still to do

1. Create the TURN key: without it, the voice only arrives when the direct connection succeeds.
2. Measure on the LG TV.
3. SFU when there are three or more homes, so the phone sends the voice only once. Measure the delay it adds first.
