# meetgreet

Speed-networking for online events: participants are paired 1:1 in rotating rounds
(round-robin, like inner/outer rings at a conference) for a set number of minutes,
with peer-to-peer video. Built for a 25-person online hackathon.

Stack: NestJS + Socket.IO (server), Vite + React (client), WebRTC (video), Railway (hosting).

Modules land as separate commits:
1. `shared/` — contract (socket events, state) + round-robin pairing algorithm with tests
2. `server/` — NestJS realtime server, round timer, signaling relay
3. `client/` — React UI, host controls, video calls
4. Deploy — Dockerfile + Railway config
