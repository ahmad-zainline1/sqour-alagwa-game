# Online two-player mode is peer-to-peer over WebRTC (PeerJS)

The game is a static GitHub Pages site with no backend and no API key, so two players connect directly over WebRTC. PeerJS's free public broker is used only for the first handshake, through an invite link or room code. A hosted realtime service such as Supabase or Firebase was rejected because it would add an account, a client key, and free-tier limits. Same-device split screen was rejected because it doesn't work on phones.

## Consequences

- About 10–15% of strict networks (some mobile carriers or corporate NATs) can't connect without a TURN relay. Those players see a clear "couldn't connect" message.
- The game depends on a free third-party broker. If it goes down, invites stop working, but single-player still works.
