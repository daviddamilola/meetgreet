# UI redesign plan (supervisor doc for agents)

Design source files (read-only, HTML mockups with inline styles): /private/tmp/claude-502/s/011155826554/scratchpad/design/*.dc.html
Screen map: Main=host setup, Lobby, Host=host console, HostRound=host inside a chat (control bar), Host2=ring groups (NOT implemented),
Round=participant in a chat, Rotate=15s seat change, SitOut=breather round, Wrap=finished.
Contract (fixed, do not edit): shared/types.ts, shared/pairing.ts, shared/prompts.ts.
Primitives (fixed, use them): client/src/ui/index.tsx (Button, Chips, Avatar, initials, AppHeader, LivePill, RingSeats, RoundDots) + ui/tokens.css classes.
Libs (fixed): client/src/lib/identity.ts (getParticipantId, getProfile/setProfile, host token, ROLES), lib/notes.ts, lib/time.ts, lib/beep.ts.
Hooks: useSocket (getSocket), useEventState (returns {state,error,connected,offset,endsAt}), useLocalMedia, useCall. Agent B updates useEventState for the new contract.

Out of scope (by supervisor decision): ring groups, "mix roles first", "spare organiser fills seat", messaging, "bring X to me", late-joiner seating.
Odd counts always use the breather. Notes are private per browser (localStorage). Stars go to the server (me:star); matches shown on Wrap.

## Phases and screens
- lobby: Lobby screen (participants) / HostConsole (host, lobby mode) — host in rotation sees Lobby with a "Open host console" link.
- rotating: Rotate screen (currentRound = upcoming round; endsAt = when the chat starts). Breather people see SitOut's variant? No: Rotate shows "Next: breather".
- running/paused: Round (paired), SitOut (pair.b===null), LateJoiner (no pair), host additionally has HostBar above Round.
- finished: Wrap.
Routes: `/` Home(Setup), `/e/:code` event, `/e/:code/console` host console (full).

## Screen props (each screen is a default export in client/src/screens/<Name>.tsx)
Common: `state: EventState`, `myId: string`, `offset: number` (serverNow - Date.now()), `endsAt: number | null` (from ticks).
- Lobby.tsx (B): {state, myId, media: ReturnType<typeof useLocalMedia>, onProfile(p: Profile)}
- Round.tsx (C): {state, myId, offset, endsAt, media, isHost} renders peer header, video (VideoCall), timer ring, opener prompt, private note, next-up, star button, "Something is wrong" (re-requests media / ICE restart via remount key).
- Rotate.tsx (C): {state, myId, offset, endsAt}
- SitOut.tsx (C): {state, myId, offset, endsAt, code}
- HostConsole.tsx (D): {state, myId, offset, endsAt} full console (works in lobby, rotating, running, paused). Includes start button in lobby.
- HostBar.tsx (D): {state, offset} compact bar for host-in-a-chat (Pause/Add 30 s/Rotate now/Open full console link).
- Wrap.tsx (D): {state, myId, code}
- Setup.tsx (B, replaces pages/Home.tsx): create form + join-by-code form; schedule preview using fullRounds/cappedRounds from shared/types.
- pages/Event.tsx (B): switchboard that renders the above by phase/role; passes a `key={round.room}` to Round so calls remount per round.
