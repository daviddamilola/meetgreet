# Technical Design: Speed Meet for Zoom

*Fill in on the Zoom Marketplace "Technical Design" page. Company: Afribioanalytics.*

## Purpose
A Zoom App that lets a meeting host run speed-networking rounds. It plans rooms (pairs or small groups,
optionally keeping teammates apart), creates Zoom breakout rooms, assigns participants and rotates them
on a timer until everyone has met everyone or the time budget is spent.

## Architecture
```
Zoom desktop client (host)                       Railway (US) – single container
┌──────────────────────────────┐    HTTPS        ┌────────────────────────────────────┐
│ Zoom Apps SDK web view       │ ───────────────▶│ NestJS 10 (Node 22, Alpine)        │
│  /zoom  (React 18, Vite)     │  static assets  │  GET  /zoom, /zoom/*   app shell   │
│  - participant list          │                 │  GET  /zoom/install    OAuth start │
│  - scheduler (in browser)    │                 │  GET  /zoom/oauth/callback         │
│  - breakout-room orchestrator│                 │  POST /zoom/webhook    events      │
└──────────────────────────────┘                 │  GET  /zoom/{privacy,terms,...}    │
            │ Zoom Apps SDK (JS)                 └────────────────────────────────────┘
            ▼                                                  │ once per install
Zoom client APIs: getMeetingParticipants,                     ▼
createBreakoutRooms, assignParticipantToBreakoutRoom,  zoom.us/oauth/token, api.zoom.us/v2/zoomapp/deeplink
openBreakoutRooms, closeBreakoutRooms, getBreakoutRoomList
```
All rotation logic runs in the host's Zoom client. The server serves static files, completes the
OAuth install handshake and receives webhooks. There is no database.

## Data flow and storage
| Data | Source | Where it goes | Retention |
|---|---|---|---|
| Participant screen names and in-meeting UUIDs | Zoom Apps SDK | Browser memory in the host's client | Until the app closes |
| Pasted team list | Host | Browser memory | Until the app closes |
| OAuth authorization code and access token | Zoom OAuth | Server memory during one request | Discarded after the deeplink call; never written |
| X-Zoom-App-Context header | Zoom client | Decrypted server-side (AES-256-GCM, key = SHA-256 of client secret) to log the user id | Not stored |
| Webhook events (app_deauthorized, url_validation) | Zoom | Verified and logged | Log line only |
| HTTP access and error logs | Server | Railway log stream | 30 days |

No personal data is persisted. Nothing is shared with third parties other than the hosting provider.

## Zoom scopes and SDK features
- OAuth: no REST API scopes beyond the Zoom App install (`zoomapp:inmeeting`).
- SDK capabilities: getRunningContext, getUserContext, getMeetingParticipants, getBreakoutRoomList,
  createBreakoutRooms, configureBreakoutRooms, openBreakoutRooms, closeBreakoutRooms,
  assignParticipantToBreakoutRoom, onBreakoutRoomChange, onParticipantChange, onMeetingConfigChanged.
- Host and co-host only: the app refuses to run for attendees.

## Security controls
- TLS 1.2+ terminated by Railway; HSTS set on app pages.
- OWASP headers on every HTML response: Strict-Transport-Security, X-Content-Type-Options,
  Content-Security-Policy (self + appssdk.zoom.us + Google Fonts only; frame-ancestors none),
  Referrer-Policy.
- OAuth CSRF protection: random `state` bound to an HttpOnly, SameSite, Secure cookie; checked on callback.
- Webhook authenticity: HMAC-SHA256 signature over `v0:timestamp:body` with the Secret Token,
  constant-time compare, 5-minute timestamp window.
- Secrets only in environment variables (ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET, ZOOM_WEBHOOK_SECRET);
  the client bundle contains none.
- Dependencies pinned via lockfiles; `npm audit` in CI; Node 22 LTS base image.
- Input handling: all user-visible strings rendered through React (escaped); server HTML uses an
  explicit escape helper; no SQL or shell execution.

## Deauthorization
`POST /zoom/webhook` handles `app_deauthorized`. Because the app stores no user data, the handler
logs the event and returns 200; there is nothing to purge.

## Hosting and operations
Railway (US region), single Docker container built from the repository Dockerfile, deployed on
push. Logs via Railway. Health: `GET /zoom/api/config`.
