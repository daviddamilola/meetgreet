# Setting up Speed Meet for Zoom

Zoom mode runs the rotation inside a Zoom meeting using breakout rooms. The host opens the
Speed Meet app from the Apps panel in the meeting; participants install nothing, Zoom moves them.

Live breakout room control is only possible from a **Zoom App** running in the host's Zoom client
(Zoom's REST API cannot assign rooms during a meeting), so a one-time Marketplace registration is needed.

## 1. Register the app (about 10 minutes)

1. Sign in at https://marketplace.zoom.us with an account that is owner, admin, or has the
   "Zoom for developers" role. Open **Develop > Build App > General app**.
2. **Basic information**: choose *User-managed*. Copy the development **Client ID** and **Client secret**.
3. **OAuth information**:
   - OAuth redirect URL: `https://<your-domain>/zoom/oauth/callback`
   - OAuth allow list: `https://<your-domain>`
4. **Features > Surface**:
   - Home URL: `https://<your-domain>/zoom`
   - Domain allow list: `<your-domain>`, `appssdk.zoom.us`, `fonts.googleapis.com`, `fonts.gstatic.com`
   - Where to use: **Meetings**. Client support: Desktop.
5. **Features > Zoom App SDK**: add these APIs and events:
   `getRunningContext, getUserContext, getMeetingUUID, getMeetingParticipants, getBreakoutRoomList,
   createBreakoutRooms, configureBreakoutRooms, openBreakoutRooms, closeBreakoutRooms,
   assignParticipantToBreakoutRoom, onBreakoutRoomChange, onParticipantChange, onMeetingConfigChanged`
6. **Scopes**: `zoomapp:inmeeting`.
7. Save. On the **Local test** page click **Add app now** to install it on your own account
   (no Zoom review is needed for your own account).

## 2. Configure the server

Set these environment variables on Railway (Variables tab) and redeploy:

```
ZOOM_CLIENT_ID=...
ZOOM_CLIENT_SECRET=...
PUBLIC_URL=https://<your-domain>
```

`GET /zoom/api/config` reports `configured: true` when they are set.

## 3. Run a session

1. Start your Zoom meeting as host. Make sure breakout rooms are enabled for your account
   (Zoom web settings > In Meeting (Advanced) > Breakout room).
2. Open **Apps** in the meeting toolbar and open **Speed Meet**. If it is not listed, visit
   `https://<your-domain>/zoom/install` once in a browser to install it.
3. Tick the people who take part, pick minutes per chat, and press **Start rotation**.
4. Each round the app creates one breakout room per pair, assigns everyone, and opens the rooms.
   Zoom shows participants the countdown. When the time is up everyone returns to the main room
   for the seat change and the next round opens automatically. Pause, Rotate now, and End are in the app.

## Teams and time budget

- Paste your team list into **Teams (optional)** (a team name line, then one `* name` per line). Names are
  matched to Zoom display names, so ask people to join with their real names. With "Only meet people from
  other teams" on, nobody shares a room with a teammate and rooms hold one person per team.
- Set **Total time**; the app shows how many rounds fit and how many people each person meets.
  "Use the longest chats that fit" stretches the chat length to fill the budget.
- Example: 24 people in 5 teams, 20 minutes, 10 s seat changes -> 5 rounds of 3:45, everyone meets
  all 19 people outside their team exactly once.

## Notes and limits

- The host stays in the main room. The person taking the breather (odd counts) stays with the host.
- "Return to main room between rounds" uses Zoom's own countdowns and is the recommended mode.
  "Move directly between rooms" keeps rooms open and reassigns people; it is experimental.
- Keep Zoom desktop client up to date (5.13+). If a participant leaves and rejoins, Zoom gives them a
  new id; the app re-matches by display name, so ask people to keep their names unchanged.
- Demo without Zoom: open `https://<your-domain>/zoom?fake=1&speed=20` in a browser.

## People who join late

The roster is read again before every round. Anyone new in the meeting who is not the host, a co-host, or
someone you left unticked at the start is added automatically and seated from the next round. The remaining
rounds are replanned with the "already met" history kept, so earlier pairings still count. Their team is
looked up by screen name against the pasted team list. The live view lists late joiners with a "leave out"
link for anyone who should stay in the main room.

## Sharing the app outside your account (beta URL)

Zoom lets anyone with a link add a user-level app during beta: up to 100 users, link valid 4 weeks,
extendable twice. Steps:

1. **Secret Token.** In the Marketplace app, open *Features > Access*, copy the Secret Token and set it on
   Railway: `railway variables --set ZOOM_WEBHOOK_SECRET=<token>`. Turn on *Event Subscriptions*, set the
   endpoint to `https://<your domain>/zoom/webhook`, click *Validate*, and add the event
   *App Deauthorization* (`app_deauthorized`).
2. **Company details.** Set `APP_COMPANY`, `SUPPORT_EMAIL`, `SUPPORT_HOURS`, `SUPPORT_SLA` and optionally
   `SUPPORT_PHONE` on Railway. They fill the pages below; redeploy after changing them.
3. **App listing links** (*Basic Information* / *App Listing*):
   - Privacy Policy: `https://<domain>/zoom/privacy`
   - Terms of Use: `https://<domain>/zoom/terms`
   - Support: `https://<domain>/zoom/support`
   - Documentation: `https://<domain>/zoom/docs`
4. **Technical Design** page: paste `docs/security/technical-design.md`.
5. **Beta Test tab**: request to share outside your account. Attach:
   - `docs/security/ssdlc.md` (SSDLC), `security-policy.md`, `incident-response.md`,
     `vulnerability-management.md` (Zoom asks for any three; attach all four)
   - SAST result: `docs/security/scans/semgrep.txt` (0 findings)
   - DAST result: `docs/security/scans/zap-report.html`
   - the Privacy Policy URL
6. Zoom replies in 3 to 4 business days. Share the *Publishable URL* from the Beta Test tab; participants
   who are not hosts never need to install anything.

Replace every `[Company name]` / `[support email]` placeholder in `docs/security/*.md` before uploading.
