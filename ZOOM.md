# Zoom mode (supervisor spec for agents)

Goal: run the same round-robin rotation inside a Zoom meeting, using Zoom breakout rooms as the
"chat rooms" instead of our WebRTC video. The host opens the **meetgreet Zoom App** inside the
meeting (Apps panel). Participants need nothing installed: Zoom moves them.

## Verified Zoom facts (Zoom Apps SDK @zoom/appssdk 0.16.x, typedoc at appssdk.zoom.us)
- `zoomSdk.config({ version: '0.16', capabilities: [...] })` must be the first call. Capabilities are the
  method and event names below and must ALSO be enabled in Marketplace (Features > Zoom App SDK).
- `getRunningContext()` -> { context: 'inMeeting' | 'inMainClient' | ... }. `getUserContext()` -> { screenName, role, participantUUID, status }
  (role 'host' | 'coHost' | 'participant' ...). `getMeetingUUID()` -> { meetingUUID, parentUUID? }.
- `getMeetingParticipants()` (Host/Co-Host only) -> { participants: [{ participantUUID, screenName, role }] }.
  In a breakout room it returns only that room. The host should stay in the MAIN room while orchestrating.
- `createBreakoutRooms({ numberOfRooms, assign: 'manually', names?: string[] })` deletes all existing rooms and
  creates new ones (rooms must be closed). 1..50 rooms. Returns the room list.
- `getBreakoutRoomList()` -> { rooms: [{ uuid, name, participants?: [{participantUUID, screenName}] }], state?: 'open'|'closed'... } (shape: treat defensively; log it).
- `assignParticipantToBreakoutRoom({ participantUUID, uuid: roomUuid })` one participant per call; omit `uuid` to send them to the main room.
  Works while rooms are open (triggers the join flow) or closed. Rate-limited but allowed many times; handle errors per call.
- `configureBreakoutRooms({ automaticallyMoveParticipantsIntoRooms, closeAfter (minutes, 0=none), countDown (seconds, 0=none),
  allowParticipantsReturnToMainSession, allowParticipantsChooseRoom, automaticallyMoveParticipantsIntoMainRoom })`.
- `openBreakoutRooms()` (error 10121 if already open), `closeBreakoutRooms()` (10092 if not open).
- Events: `onBreakoutRoomChange` (someone joined/left a room), `onParticipantChange` (join/leave/role change in the meeting),
  `onMeetingConfigChanged` (breakout config changed; no detail, re-query). Participant UUIDs CAN change when a person leaves and
  rejoins; re-fetch participants before each round and re-match by screenName when a UUID is gone.
- Home URL responses MUST send OWASP headers or Zoom's embedded browser blocks the page:
  Strict-Transport-Security: max-age=31536000; X-Content-Type-Options: nosniff; Referrer-Policy: strict-origin-when-cross-origin;
  Content-Security-Policy: default-src 'self'; script-src 'self' appssdk.zoom.us; connect-src 'self'; style-src 'self' 'unsafe-inline' fonts.googleapis.com;
  font-src fonts.gstatic.com; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'.
- Install flow: GET /zoom/install -> redirect to https://zoom.us/oauth/authorize?response_type=code&client_id=..&redirect_uri=..&state=..
  -> GET /zoom/oauth/callback?code&state -> POST https://zoom.us/oauth/token (grant_type=authorization_code, basic auth client_id:secret)
  -> POST https://api.zoom.us/v2/zoomapp/deeplink { action: 'go' } with Bearer token -> redirect user to the returned `deeplink`.
- When Zoom opens the Home URL it sends header `X-Zoom-App-Context`: base64 of [ivLen(1B)][iv][aadLen(2B LE)][aad][cipherLen(4B LE)][cipher][tag(16B)],
  AES-256-GCM, key = sha256(client secret). Payload JSON: { typ, aud, iss, ts, exp, uid, mid?, entitlements, ... } (mid = meeting uuid when in meeting).
- The Zoom client UA contains "ZoomApps/1.0".

## Product behaviour (Zoom mode)
- Host-only orchestration from the main room. Host is NOT in the rotation (they stay in the main room; nobody else does: odd counts give one room an extra person).
- Setup inside the app: list meeting participants (from getMeetingParticipants, excluding the host and co-hosts by default, with checkboxes),
  minutes per chat (2/3/4/5), seat-change seconds (default 15), strategy:
  - "Return to main room between rounds" (DEFAULT, uses Zoom's native countdowns): per round -> createBreakoutRooms(names Chat 1..k),
    assign each room (remainder spread so no one is left out), configure { automaticallyMoveParticipantsIntoRooms: true, closeAfter: minutes, countDown: seatChangeSeconds,
    automaticallyMoveParticipantsIntoMainRoom: true }, openBreakoutRooms(). Round timer in the app mirrors closeAfter. When rooms report closed
    (poll getBreakoutRoomList every 2s + onMeetingConfigChanged/onBreakoutRoomChange), wait until all scheduled participants are back
    (getMeetingParticipants), then start the next round. "Rotate now" = closeBreakoutRooms() early. Pause = cancel the app timer and
    configureBreakoutRooms({ closeAfter: 0 }); Resume = configureBreakoutRooms({ closeAfter: remainingMinutes rounded up }) (document this approximation).
  - "Move directly between rooms" (experimental): create k rooms once, open, then each round reassign everyone with assignParticipantToBreakoutRoom
    while open; app timer drives rounds; close at the end.
- Live view: round X of Y, rooms table, countdown, progress, log of SDK actions/errors, Pause/Resume, Rotate now, End rotation
  (closeBreakoutRooms + stop). Finished: list of rounds played.
- Everything runs in the host's Zoom client; our server only serves the page, handles OAuth install, decrypts context, and sends headers. No socket needed.
- A FAKE adapter (`?fake=1` or when `window.zoomSdk` is absent and VITE_ZOOM_FAKE) simulates 12 participants and room state transitions with timers so the UI
  and orchestrator can be tested in a normal browser and in Playwright.

## Files
- server/src/zoom/zoom.module.ts, zoom.controller.ts (routes /zoom/install, /zoom/oauth/callback, /zoom (home, serves public/zoom.html with headers),
  /zoom/* SPA fallback with headers), zoom.service.ts (oauth exchange, deeplink, context decrypt), zoom.context.spec.ts (encrypt a sample with
  the same scheme then decrypt it). Env: ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET, PUBLIC_URL (e.g. https://meetgreet-production.up.railway.app).
- client/zoom.html + client/src/zoom/{main.tsx, ZoomApp.tsx, orchestrator.ts, adapter.ts (ZoomAdapter interface + real + fake), orchestrator.test.ts}.
  Vite multi-page build (rollupOptions.input: index.html + zoom.html).
