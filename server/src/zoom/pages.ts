/**
 * Legal, support and documentation pages Zoom requires before an app can be shared outside the
 * developer's account. Company and contact details come from environment variables so the same
 * build serves any deployment:
 *   APP_COMPANY, SUPPORT_EMAIL, SUPPORT_HOURS, SUPPORT_SLA, SUPPORT_PHONE (optional), APP_NAME
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function vars(publicUrl: string) {
  return {
    app: process.env.APP_NAME || 'Speed Meet for Zoom',
    company: process.env.APP_COMPANY || '[Company name]',
    email: process.env.SUPPORT_EMAIL || '[support email]',
    hours: process.env.SUPPORT_HOURS || 'Monday to Friday, 09:00 to 18:00 (WAT, UTC+1)',
    sla: process.env.SUPPORT_SLA || 'one business day',
    phone: process.env.SUPPORT_PHONE || '',
    url: publicUrl || '',
    updated: process.env.LEGAL_UPDATED || '11 December 2026',
  };
}
type V = ReturnType<typeof vars>;

const shell = (v: V, title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(v.app)}</title>
<meta name="description" content="${esc(title)} for ${esc(v.app)}, automatic speed networking in Zoom breakout rooms.">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#3d3fdb">
<meta property="og:type" content="website"><meta property="og:site_name" content="Speed Meet"><meta property="og:title" content="${esc(title)} · ${esc(v.app)}">
<meta property="og:description" content="Automatic speed networking inside Zoom. Set a time budget and group size; the app plans the rounds, builds the breakout rooms and rotates everyone until all have met.">
<meta property="og:image" content="${esc(v.url)}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(v.url)}/og.png">
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:720px;margin:3em auto;padding:0 1.25em;line-height:1.55;color:#171a2e;background:#f3f4fa}
h1{font-size:1.9em;margin-bottom:.2em}h2{margin-top:1.8em;font-size:1.2em}nav a{margin-right:1em;color:#3d3fdb}footer{margin-top:3em;font-size:.9em;color:#555}code{background:#e8e9f3;padding:0 .3em;border-radius:4px}</style></head>
<body><nav><a href="/zoom/docs">Documentation</a><a href="/zoom/support">Support</a><a href="/zoom/terms">Terms of Use</a><a href="/zoom/privacy">Privacy Policy</a></nav>
<h1>${esc(title)}</h1><p><em>${esc(v.app)}, provided by ${esc(v.company)}. Last updated ${esc(v.updated)}.</em></p>
${body}
<footer>${esc(v.company)} · <a href="mailto:${esc(v.email)}">${esc(v.email)}</a>${v.phone ? ' · ' + esc(v.phone) : ''}</footer></body></html>`;

export const PAGES = {
  privacy: (v: V) => shell(v, 'Privacy Policy', `
<p>This policy explains what ${esc(v.app)} (the "App") does with information when a Zoom meeting host uses it to rotate participants through breakout rooms.</p>
<h2>What the App processes</h2>
<ul>
<li><strong>Meeting participant details</strong>: the screen names and in-meeting participant identifiers of people in the host's meeting, provided by the Zoom client through the Zoom Apps SDK. These are used only to plan rooms and move participants.</li>
<li><strong>Optional team list</strong>: names the host pastes to keep teammates apart. This text stays in the host's Zoom client.</li>
<li><strong>Installation details</strong>: when the App is added, Zoom sends an OAuth authorization code. We exchange it once for a short-lived access token to open the App in the Zoom client, then discard both.</li>
<li><strong>Server logs</strong>: request paths, timestamps and error messages, kept for up to 30 days for operations and security.</li>
</ul>
<h2>What we do not do</h2>
<ul>
<li>We do not store participant names, identifiers, team lists, meeting content, audio or video on our servers. Rotation planning runs inside the host's Zoom client and is discarded when the App closes.</li>
<li>We do not store access or refresh tokens, and the App requests no Zoom API scopes beyond those needed to open it.</li>
<li>We do not sell or share personal data, use it for advertising, or use it to train models.</li>
</ul>
<h2>Legal basis and retention</h2>
<p>Processing is necessary to provide the service the host requests (contract) and for our legitimate interest in keeping the service secure. Participant data is held only in memory while the App is open. Server logs are deleted after 30 days.</p>
<h2>Sub-processors</h2>
<p>The App is hosted on Railway (United States). Zoom Video Communications provides the Zoom client and SDK under its own privacy policy.</p>
<h2>Your rights</h2>
<p>Depending on where you live you may have the right to access, correct, delete, restrict or object to the processing of your personal data, to data portability, and to lodge a complaint with a supervisory authority. Because we keep no participant data after the App closes, most requests are satisfied automatically; to exercise any right or ask a question, email <a href="mailto:${esc(v.email)}">${esc(v.email)}</a>. We respond within 30 days.</p>
<h2>Removing the App</h2>
<p>Remove the App from the Zoom App Marketplace under <em>Manage &gt; Added Apps</em>. Zoom notifies us and we delete any remaining operational logs tied to your account within 10 days.</p>
<h2>Changes</h2>
<p>We will post changes to this page and update the date above.</p>`),

  terms: (v: V) => shell(v, 'Terms of Use', `
<p>These terms govern use of ${esc(v.app)} (the "App") provided by ${esc(v.company)} ("we"). By adding or using the App you agree to them.</p>
<h2>The service</h2>
<p>The App helps a Zoom meeting host run speed-networking rounds by creating breakout rooms and moving participants between them. It relies on Zoom's breakout-room features, which the host must have enabled, and on the Zoom client, which we do not control.</p>
<h2>Your responsibilities</h2>
<ul>
<li>Use the App only in meetings you host or co-host and with participants' knowledge.</li>
<li>Do not use the App to harass, exclude unlawfully, or otherwise harm participants, or in violation of Zoom's terms.</li>
<li>Do not attempt to reverse engineer, probe or disrupt the App or its servers, other than security research disclosed responsibly to ${esc(v.email)}.</li>
</ul>
<h2>Availability and changes</h2>
<p>The App is provided free of charge. We may change, suspend or withdraw it at any time, and we may update these terms by posting a new version here.</p>
<h2>Disclaimer and liability</h2>
<p>The App is provided "as is" without warranties of any kind. To the fullest extent permitted by law, ${esc(v.company)} is not liable for indirect, incidental or consequential loss, or for loss arising from Zoom service behaviour, and our total liability is limited to the amount you paid for the App, which is nil.</p>
<h2>Privacy</h2>
<p>Our <a href="/zoom/privacy">Privacy Policy</a> describes what information the App processes.</p>
<h2>Contact</h2>
<p>${esc(v.company)}, <a href="mailto:${esc(v.email)}">${esc(v.email)}</a>.</p>`),

  support: (v: V) => shell(v, 'Support', `
<h2>Contact us</h2>
<ul>
<li><strong>Email:</strong> <a href="mailto:${esc(v.email)}">${esc(v.email)}</a></li>
${v.phone ? `<li><strong>Phone:</strong> ${esc(v.phone)}</li>` : ''}
<li><strong>Open a case:</strong> email <a href="mailto:${esc(v.email)}?subject=${encodeURIComponent(v.app + ' support case')}">${esc(v.email)}</a> with the subject "${esc(v.app)} support case". Include your Zoom account email, what happened, and the text of the App's Activity panel if you have it.</li>
</ul>
<h2>Support hours</h2>
<p>${esc(v.hours)}.</p>
<h2>First response</h2>
<p>We reply to new cases within ${esc(v.sla)} during support hours.</p>
<h2>Before you write</h2>
<p>Most issues are covered in the <a href="/zoom/docs">documentation</a>, in particular the checklist for the error "Breakout room JS APIs are disabled" (code 10066).</p>
<h2>Status</h2>
<p>If the App does not load in Zoom, check that <a href="${esc(v.url)}/zoom">${esc(v.url)}/zoom</a> opens in a browser. If it does not, our servers are down and we are already on it.</p>`),

  docs: (v: V) => shell(v, 'Documentation', `
<p>${esc(v.app)} runs inside a Zoom meeting and rotates participants through breakout rooms so everyone meets everyone, in pairs or small groups, within a time budget you set.</p>
<h2>Requirements</h2>
<ul>
<li>Zoom desktop client 5.13 or later, signed in as the meeting host or a co-host.</li>
<li>Breakout rooms enabled for your account or user at <em>zoom.us &gt; Settings &gt; In Meeting (Advanced) &gt; Breakout room</em>.</li>
</ul>
<h2>Adding the App (required)</h2>
<ol>
<li>Open the install link you were given (or the App's Marketplace page) and click <strong>Add</strong>.</li>
<li>Review the permissions and click <strong>Allow</strong>. Zoom opens the App in your client.</li>
<li>In a meeting, click <strong>Apps</strong> in the toolbar and choose ${esc(v.app)}.</li>
</ol>
<h2>Usage (required)</h2>
<ol>
<li><strong>Start a meeting</strong> and wait for participants to join. The App lists them live; untick anyone who should stay in the main room. You, the host, always stay in the main room.</li>
<li><strong>Teams (optional):</strong> paste a team list ("Team 1" followed by one name per line). Teammates will never share a room, and the App shows which names matched.</li>
<li><strong>Rooms:</strong> choose people per room (2 for one-to-one). Leftover people are spread across rooms so nobody sits out.</li>
<li><strong>Time:</strong> set the total time and the minutes per round, or press <em>Use the longest chats that fit</em>. The App shows how many rounds fit and how many people each person will meet.</li>
<li><strong>Strategy:</strong> <em>Return to main room</em> (recommended) brings everyone back between rounds using Zoom's countdown. <em>Move directly</em> keeps rooms open and reassigns people in place.</li>
<li>Press <strong>Start rotation</strong>. The live view shows the current round, who is in which room, a timer and an Activity log. Use <strong>Pause</strong>, <strong>Rotate now</strong> or <strong>End rotation</strong> as needed.</li>
<li>People who join after the start are added from the next round automatically; use <em>leave out</em> next to their name to keep them in the main room.</li>
</ol>
<h2>Troubleshooting</h2>
<ul>
<li><strong>"Breakout room JS APIs are disabled" (10066):</strong> enable Breakout room in your Zoom web settings, make sure the App was added after that, and restart the Zoom client.</li>
<li><strong>"No permission" (10047) when moving someone:</strong> that person is a host or co-host. Hosts cannot be assigned by the App.</li>
<li><strong>Someone shows as "not in the meeting":</strong> they dropped; they rejoin the rotation automatically when they are back, matched by screen name.</li>
<li>The Activity panel records every action and error. Copy it into a support case if you need help.</li>
</ul>
<h2>Removing the App (required)</h2>
<ol>
<li>Sign in at <a href="https://marketplace.zoom.us">marketplace.zoom.us</a> and open <strong>Manage &gt; Added Apps</strong>.</li>
<li>Find ${esc(v.app)} and click <strong>Remove</strong>.</li>
</ol>
<p>Removing the App revokes its access immediately. The App keeps no data about you or your meetings, so nothing further needs deleting.</p>`),
};

export function renderPage(key: string, publicUrl: string): string | null {
  const fn = (PAGES as Record<string, (v: V) => string>)[key];
  return fn ? fn(vars(publicUrl)) : null;
}
