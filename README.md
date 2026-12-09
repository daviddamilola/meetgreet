# meetgreet

Speed-networking for online events. Participants are paired 1:1 in rotating rounds
(round-robin "inner ring / outer ring") for a set number of minutes with peer-to-peer
video, until everyone has met everyone. Built for a 25-person online hackathon.

**Stack:** NestJS + Socket.IO (realtime server), Vite + React (client), WebRTC (video, P2P), Railway (hosting).

## How it works

1. Host opens the site, creates an event (title, minutes per round) and shares the join code / link.
2. Participants join with their name and get a camera/mic preview in the lobby.
3. Host clicks **Start**. The server builds a round-robin schedule for everyone present:
   N participants → N-1 rounds (N rounds if N is odd, with one person sitting out each round).
4. Every round each pair gets a private WebRTC room; the timer counts down; the server
   auto-advances to the next round. Host can pause, resume, skip, change minutes, or kick.
5. After the last round: "That's a wrap".

25 participants × 4 minutes = 25 rounds ≈ 100 minutes.

## Deploy on Railway

1. New project → Deploy from GitHub repo → pick this repo. The `Dockerfile` and `railway.json` are picked up automatically.
2. Railway sets `PORT`. Nothing else is required.
3. Optional: set `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` (see `.env.example`) so participants behind strict corporate NATs can connect. Free TURN: https://www.metered.ca/tools/openrelay/
4. Generate a domain in Railway → Settings → Networking. HTTPS is required for camera access; Railway provides it.

## Run locally

```bash
npm run install:all
npm run build && npm start        # http://localhost:3000
# or for development with hot reload:
npm i && npm run dev              # client on :5173 proxies to server on :3000
```

Tests: `npm test` (pairing algorithm + event service). Browser test: see `e2e/`.

## Layout

- `shared/` — socket event contract, state types, round-robin schedule
- `server/` — NestJS gateway + in-memory event service, signaling relay, serves the built client
- `client/` — React UI

## Notes

- State is in memory; one Railway instance is all you need (and all it supports).
- Video is peer-to-peer (each pair connects directly), so the server carries no media.
- Identity is per-browser (localStorage), so a refresh reconnects you to the same seat.
