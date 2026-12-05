# صقور الأجواء (sqour-alagwa-game)

Browser flight game in Arabic: takeoff/landing challenges and missions with saved progress. React 19 + Vite 8 + Tailwind 4 + TypeScript. It is a fully static site with no backend and no API key.

- Repo: https://github.com/ahmad-zainline1/sqour-alagwa-game
- Live: https://ahmad-zainline1.github.io/sqour-alagwa-game/

## Layout

- `src/App.tsx`: switches between the menu, the two-player lobby and a mission, and holds save state and the multiplayer session
- `src/components/`: `MainMenu`, `WorldMap`, `Lobby`, `GameCanvas`, `FlightHUD`, `FlightControls`, `FlightModals`, `MultiplayerOverlays`
- `src/game/`: `physics.ts` (flight simulation), `renderer.ts` (canvas drawing), `terrain.ts` (terrain and landing strips), `runtime.ts` (rescue and weather rules shared by physics, renderer and HUD), `useMultiplayerMatch.ts` (Team and Race rules)
- `src/net/`: `types.ts` (the two-player message protocol), `session.ts` (PeerJS rooms), `interpolation.ts` (smoothing the other player's plane)
- `src/data/missions.ts`: stages 1–6 and the full `MISSIONS` list. `src/data/stages.ts`: stages 7–30. `src/data/regions.ts`: the six Regions, their World Map placement and the unlock rule (ADR 0002)
- `CONTEXT.md`: the game's glossary (Stage, Objective, Survivor, Storm Cell, Team, Race…). `docs/adr/`: decisions
- `src/utils/storage.ts`: localStorage saves and checkpoints. `src/utils/audio.ts`: sound
- `src/types/game.ts`: shared types

## Commands

- `npm install`: use npm, not bun. `package-lock.json` is the lock file CI installs from
- `npm run dev`: dev server on http://localhost:3000
- `npm run lint`: type check (`tsc --noEmit`)
- `npm run build`: production build into `dist/`
- `npm run preview`: serve the built `dist/`

## Workflow for every change

1. **Test locally first.** Each of these must pass:
   - `npm run lint` with no errors
   - `npm run build` succeeds
   - Run the game (`npm run dev` or `npm run preview`) and check the new feature in a browser: the menu loads, a mission starts, the feature works, and the console shows no errors.
2. **Then commit and push straight to `main`.** Don't create a branch unless the user asks for one in that request. If they do, push that branch and leave `main` alone.
3. **If any check fails, don't push.** Fix it, or report the failure to the user.
4. After pushing to `main`, check that the "Deploy to GitHub Pages" run passed (`gh run list -R ahmad-zainline1/sqour-alagwa-game -L 1`) and that the live URL loads.

## Deployment

Every push to `main` runs `.github/workflows/deploy-pages.yml` and deploys to GitHub Pages. `vite.config.ts` uses `base: './'` so the site works under `/sqour-alagwa-game/`. Keep asset paths relative.

## GitHub account

Push as **ahmad-zainline1**, not the other account (ahmedtoson) signed in on this machine. Before pushing, check `gh auth status` and make sure ahmad-zainline1 is the active account. If it isn't, ask the user to switch with `gh auth switch -h github.com -u ahmad-zainline1`.

## Don't commit

- `yousef-game.zip` (an archive copy of the source)
- `.env*` files other than `.env.example`
- `node_modules/` and `dist/`
