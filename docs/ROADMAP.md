# Oktavo improvement plan

Updated on 24/12/2026. The order is the order of priority: first what stops a party from working, then what makes it better.

## Done in this round (phone)

- **First song with one tap:** the empty stage suggests three songs everyone knows.
- **Cleaner queue:** the actions for each song are now discreet, aligned under the title.
- **Your turn:** "Pular" (skip) no longer competes with "Começar" (start).
- **Audience:** "Acender a luz" (turn on the light) comes before "Testar microfone" (test microphone).
- **Notices:** they appear below the header, without covering the name and the room code.
- **Home:** the code field shows an example.

## Done in the following round (ideas from other karaoke apps)

- **Counted applause:** the audience's reactions become a total, shown with the score and on the singer's phone.
- **Awards of the night:** highest score, most applauded, duo of the night and owner of the stage, on the TV and on the phone.
- **Jury on the TV:** each person's badge lights up when their vote arrives.
- **Challenges:** whoever is about to sing can draw a challenge, which appears on the TV and on the phones.

## Done later (ideas from karaoke nights and party games)

- **"Bis" (encore):** if half of the audience asks for an encore, the TV announces it and whoever sang puts the song back in the queue with one tap.
- **Draw the duo:** when calling for a duet, the room can choose the partner.
- **Party list:** the summary sends the list of what was sung, with the links.

## Local network and nearby stages

- **Voice path in view:** the singer's phone shows which way the voice goes (direct over Wi-Fi, direct over the internet or through the server) and the delay measured by the TV.
- **"Palcos abertos neste Wi-Fi" (stages open on this Wi-Fi):** the home page lists the stages open on the same network. The host can hide theirs.

## 1. Prove it on real devices

Everything that measures delay and sound was done with simulated sound, on this Mac.

| What | Done when |
|---|---|
| LG TV with the new version: voice, video, "Aperte OK" (press OK) button | A whole song with no dropout, with the delay recorded |
| Feedback with the phone near the TV and the computer | No howling at 1 metre; voice still loud at 2 metres |
| iPhone: screen on, return from another app, phone call in the middle | The microphone resumes on its own in all three cases |

## 2. Party across homes

| What | Why | Depends on |
|---|---|---|
| Cloudflare TURN key | Without it, on 4G and on some networks the voice does not arrive | Creating the key in the dashboard |
| Duet: recognise the partner's voice coming back | Today each microphone only protects itself from its own voice | - |
| Send the voice only once to three homes or more | Today the phone sends one copy per screen | Measuring the delay this adds |

## 3. Find the song faster

| What | Why | Depends on |
|---|---|---|
| Search by name inside Oktavo | Today the search sends the person to YouTube to copy the link; it is the longest step of the party | YouTube API key (free, with a daily quota) |
| Suggestions that go straight into the queue | Today the suggestion opens the search | A checked list of karaoke videos |
| "Cantar de novo" (sing again) in the party summary | Repeat what worked | - |

## 4. A livelier stage

- **Awards on the party poster:** today the shared poster only shows the scores.
- **Theme of the night:** the host picks a theme (the 80s, sofrência) that appears on the TV and guides the suggestions.
- **Audience without singing:** whoever only wants to watch joins as audience, votes and reacts, without taking a place in the queue.
- **Battle:** two people sing the same song and the audience chooses.
- **Surprise mode:** the drawn song only appears when it is time to sing.
- **Record the audio of the performance** to listen to or share later (asks for the singer's consent).

## 5. Host and queue

- Reorder the queue by dragging.
- Limit of songs per person, for big parties.
- "só o anfitrião pula" (only the host skips) option.

## 6. Reach and accessibility

- Check with a screen reader on a real phone (VoiceOver and TalkBack).
- Install as an app on the home screen, with its own icon.
- English and Spanish.

## 7. Know where people get stuck

Count, without identifying anyone, how many people reach the door, join, request a song and turn on the microphone. It needs a decision from you about privacy before it exists.
