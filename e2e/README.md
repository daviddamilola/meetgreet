# Browser end-to-end test

Launches headless Chromium with fake camera/mic, creates an event as host, joins two
participants, starts, and asserts each round either sits someone out or reaches a
connected WebRTC call with real remote video frames. Also checks Next, Pause, Resume.

```bash
npm run build && PORT=3999 npm start &
cd e2e && npm i playwright && npx playwright install chromium && node video-call.test.mjs   # original call test
node full-flow.test.mjs    # setup → lobby → rotate → round → stars → pause/extend/broadcast → wrap
```
