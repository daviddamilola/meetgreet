# meetgreet

Speed-networking for online events. Participants are paired 1:1 in rotating rounds
(round-robin "inner ring / outer ring") for a set number of minutes with peer-to-peer
video, until everyone has met everyone. Built for a 25-person online hackathon.

**Stack:** NestJS + Socket.IO (realtime server), Vite + React (client), WebRTC (video, P2P), Railway (hosting).

## How it works

1. Host sets up the rotation: session name, people expected, minutes per chat, "everyone meets
   everyone" or a time box, whether the host takes a seat, and conversation prompts. Shares the link.
2. Participants join with a name, a role (idea-holder / builder / designer) and a one-liner, check
   their camera in the lobby and see the rings fill up.
3. Host starts the rotation. The server builds a round-robin schedule for everyone present:
   N people → N-1 rounds (N rounds if N is odd, with one person taking a breather each round).
4. Each round: a 15-second "ring is turning" screen showing who is next, then a private
   peer-to-peer video chat with a timer, an opener prompt, a private note box and a
   "Would team up" star. The host console shows the rings, chat health, and controls
   (pause, add 30 seconds, rotate now, message all rooms, remove someone).
5. Wrap-up: everyone you met, your notes (downloadable), and mutual "would team up" matches.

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

## Zoom mode

The same rotation can run inside a Zoom meeting using breakout rooms, with no video served by us.
The host opens the Speed Meet Zoom App in the meeting; participants install nothing.
Setup and usage: [docs-zoom-setup.md](docs-zoom-setup.md). Demo without Zoom: `/zoom?fake=1&speed=20`. Rooms can hold 2 to 6 people; the host sets a total time budget and sees how many rounds fit and how many people each person will meet.
