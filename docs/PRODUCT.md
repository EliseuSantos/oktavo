# Oktavo: definition of done

The improvement cycle ends when everything below is checked and tested locally.

Fixed premises: be web, be easy, be very elegant and good-looking. Framework, language or architecture only change where a measurement shows a real gain.
Condition for publishing: every item of the rounds checked and tested locally.

## Round 1: the party does not break and the host is in control
- [x] Restarting the server does not bring the party down
- [x] Clear notice when the connection drops, and it comes back on its own
- [ ] The TV and phone screens do not turn off during the party (done; still to be confirmed on a real device)
- [x] Each person reorders their own songs; no repeated request
- [x] The host hands over control and removes people; anyone can change their name or leave
- [x] "Já cantaram hoje" (already sung today) helps to choose without searching
- [x] End of party with a summary
- [x] TV with a 5% safe margin

## Round 2: sound and latency
Measured on this Mac, from the pulse in the simulated microphone to the sound output (`bun tests/sound.ts`, `bun tests/perf.ts load`).
- [x] Same room: 83 ms (was 95), 24 of them from the computer's sound output
- [x] Through the server, when there is no direct connection: 92 ms (was 177)
- [x] Different homes: voice and music 4 to 18 ms apart (was 41 to 57)
- [x] 8% loss: 138 ms, whole voice. Network of 40 to 90 ms: 162 ms. A 1.5 s stall: the delay does not build up
- [x] Quality: a quiet voice is raised, a loud one does not clip, music leakage is not amplified, howling is cut
- [x] The phone says how the connection is doing
- [x] 10 rooms, 200 screens: 11% CPU, 69 MB, 100% of the packets delivered
- [x] Phone page: 28 KB compressed (was 80), not counting fonts and the YouTube player
- [ ] Repeat with real phones and real homes (the real microphone adds delay that the simulation does not have)

## Round 3: singing together
- [x] Duet: invitation, two microphones, a score for the duo
- [x] Automated duet test, in the same room and in different homes

## Video sync (`bun tests/sync.ts`, `bun tests/youtube.ts`)
Everyone at the same point, whatever time they joined.
- [x] Starting together: the video is prepared during the countdown (it took 10.3 s to align, now 0.1 s)
- [x] Joining in the middle: 3 to 4 s, counting the loading (was 8 to 10 s), even with the device's clock wrong
- [x] Joining during a pause: it stays still on the same frame (before, it played on its own)
- [x] Video stalled or stopped by the phone: it returns to the right point on its own (before, it did not)
- [x] Switching screens does not make the party skip; with nobody watching, the song waits
- [x] Real YouTube player, three screens: up to 16 ms apart
- [x] Ad or stall (simulated): on the singer's screen, the others wait; on another screen, only that one realigns
- [ ] Check with a real ad and on real phones

## Round 4: final review (`bun tests/screens.ts`)
- [x] Texts reviewed
- [x] axe (WCAG 2.2 AA) with no findings in 77 combinations of screen and size; keyboard with visible focus
- [x] TV at 720p, 1080p, 4K and upright; from a 320 px phone to a laptop
- [x] Server review: limits per address, guessed codes, message throttling, content security policy (CSP)
- [x] Everything repeated after the changes: rules, party, duet, sound, sync, load and real YouTube
- [ ] Screen reader and real phones

## Final stage: published on lab-vps
- [x] Same path as the other apps: container in Terraform, `work` tunnel, DNS on Cloudflare
- [x] https://oktavo.eliseu.dev, with https, data on a volume and abuse limits
- [x] Flow repeated at the public address: three screens on real YouTube, duet, voice direct and through the server, restart in the middle of the song

## Round 6: velvet stage
- [x] Design system rebuilt from scratch: tokens, components, icons and motion in a single sheet
- [x] Curtain that frames the wait, closes on the call and opens over the video, at 60 frames per second with a processor 4× slower
- [x] Score that climbs from zero, bulbs that light up with each vote, queue that slides when the order changes
- [x] 77 combinations of screen and size with no accessibility findings

## Round 7: identity, audience and return to the stage
- [x] Badge per person, with its own colour: room, queue, call, voice, reactions, score and poster
- [x] Entrance: the badge flies to the centre, two spotlights meet on it, the name rises letter by letter
- [x] Voice ribbon: one band per microphone, in the singer's colour; in a duet the two cross
- [x] Audience light: the phone becomes a candle and lights a point on the TV, also for whoever is far away
- [x] Petals for a score of 3.5 or more; thin bar with the song's progress on the TV
- [x] Poster to share, of the singer and of the party, drawn on the device
- [x] Song ideas by theme, with a random draw
- [x] Reloading does not remove anyone: TV and phone come back on their own, with microphone, light, vote and turn (`bun run e2e reload`)
- [x] Sound blocked after reloading: the TV stays muted and any key turns the sound on (`BLOCK_SOUND=1 bun tests/e2e.ts blockedSound`)
- [x] 87 combinations of screen and size with no accessibility findings; 60 frames per second with a processor 4× slower
- [ ] Reloading while singing on a real iPhone (Safari may ask for the microphone permission again)

## Round 8: iPhone Safari (simulator, `bun testes/iphone.ts`)
- [x] The touch unlocks the sound: in Safari only the end of the touch counts, and the screen was using the start
- [x] The ribbon and the message follow the voice even with the measurement stopped on the device; one tap turns it back on after reloading
- [x] Voice heard even with the iPhone on silent (`audioSession`), to be confirmed on a device
- [x] Singer's video stuck: the party waits 25 s and moves on; when it comes back, it catches up with the other screens
- [x] Everything fits with the Safari bar: smaller stage, "Pausar" (pause) and "Pular" (skip) before the volumes, "Onde você está?" (where are you?) right below the name
- [x] Page returns to the top after the keyboard; a microphone refusal says how to fix it
- [ ] YouTube video and real microphone on a real iPhone

## Round 9: second pass on the iPhone and video
- [x] Duet, invitation, queue, poster and sharing walked through in the simulator's Safari
- [x] The two duet badges fit on the phone's curtain; dialogs with no false primary button
- [x] The previous score no longer covers the start of the song, and the next singer comes on only after it (`bun tests/e2e.ts score`)
- [x] Reactions rise along the sides of the TV, away from the middle of the lyrics
- [x] Presentation video with real screens (`video/oktavo.mp4`)

Depends on Eliseu: YouTube key, real phones, domain and brand.
