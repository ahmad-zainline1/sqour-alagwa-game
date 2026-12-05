# A small Cloudflare Worker + D1 backend for statistics, Feedback and admin actions

ADR 0001 kept the game free of any backend so that it needed no account, no client key and no free-tier limits. Statistics across all Players, a Feedback inbox, and Admin actions such as giving a Player Coins all need shared storage, so that rule no longer holds. We add one small API: a Cloudflare Worker with a D1 (SQLite) database. The game still plays fully without it. Statistics are queued in the browser and sent when the API can be reached, and no gameplay waits on the API.

Admins are recognised by GitHub identity, not by a shared secret. On the hidden `#/admin` screen, the Admin pastes a fine-grained GitHub token with no permissions. The Worker asks GitHub which login owns it and lets the Admin in only if that login is on an allowlist kept in the Worker's settings. The token is never put in a URL, never saved by the server, and is forgotten when the tab closes. Hiding the screen is not the protection: its code ships in the public bundle, and every piece of data is checked on the Worker.

## Considered options

- **Supabase:** it has login and row-level security built in, but free projects pause after a week with no traffic, which is likely for a small game.
- **A visit-counter service only (GoatCounter, Umami):** no backend to run, but no Feedback inbox, no Coin gifts and no admin actions.
- **A secret in the URL or a GitHub repo secret:** repo secrets only exist inside Actions at build time, and anything in a URL leaks through history and links.

## Consequences

- The game now depends on a Cloudflare account. If the Worker is down, statistics are delayed and gifts arrive late, but play is unaffected.
- Statistics are anonymous: a random per-device Player id, with no IP addresses and no emails. Players register with a Pilot Name, never a real name, because the players are mostly children.
- Registration and Pilot Code restores are limited to 3 per minute per network, using Cloudflare's rate limiter. A daily cap was turned down because the limiter only counts over 10 or 60 seconds, and a longer window would mean storing a hash of the IP. Farming the Registration Reward only adds Coins in that Player's own browser, where they could already be edited.
