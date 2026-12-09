import { chromium } from 'playwright';
import fs from 'fs';
const SAMPLE = `Team 1
* Paul Nti
* Daniel Mustapha
* Onyedikachi Ugwu
* Chigozirim Njoku
* Onyekachi Irechukwu

Team 2
* Prince Okunade
* Daniel Adesanya
* Oluwatosin Adeyemi
* Iyanuoluwa Oladimeji
* John Ohiomokhare

Team 3
* Benjamin Areola
* Michael Pirisola
* Domenic Annobil
* Eniola Olaleye

Team 4
* Tunde Shaba
* Dannah Chrisidisi
* Bolu Olamousi
* Adagbon Obosameye
* Oreoluwa Igbekele

Team 5
* David Adesanya
* Godswill Chrisidisi
* Adefolake Olanrewaju
* Emmanuel Olujobi
* Alice Asongafeh
`;
const D = '/private/tmp/claude-502/s/011155826554/scratchpad/pw/shots-zoom';
fs.mkdirSync(D, { recursive: true });
const br = await chromium.launch({ headless: true });
const p = await (await br.newContext({ viewport: { width: 1280, height: 1600 } })).newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
await p.goto('http://localhost:3999/zoom?fake=1&speed=30&teams=1');
await p.waitForSelector('text=Who is in the rotation');
await p.click('button:has-text("Select all")');
for (const n of ['You (Host)', 'Dana Cohost']) await p.locator('label.check', { hasText: n }).locator('input').uncheck();
await p.fill('#teamlist', SAMPLE);
const sum = await p.locator('[data-testid=team-summary]').innerText();
console.log(sum);
ok(/5 teams/.test(sum) && /24 names matched/.test(sum), 'summary 5 teams, 24 matched');
ok(await p.locator('[data-testid=team-tag]').count() === 24, '24 team tags in list');
const pressed = async (label) => (await p.locator('.field', { hasText: label }).locator('button[aria-pressed=true]').first().innerText()).trim();
ok(await pressed('People per room') === '5', 'people per room 5');
await p.locator('.field', { hasText: 'Minutes per chat' }).locator('button', { hasText: /^3\.5$/ }).click();
ok(await pressed('Minutes per chat') === '3.5', 'minutes 3.5');
ok(await pressed('Total time') === '20', 'total time 20 (default)');
const aside = await p.locator('aside').innerText();
console.log(aside.replace(/\n+/g, ' | '));
ok((await p.locator('.stat-number').innerText()).trim() === '5', 'rounds 5');
const cov = await p.locator('[data-testid=coverage]').innerText();
ok(/\(100%\)/.test(cov) && /people on other teams/.test(cov) && !/clash/.test(cov), 'coverage 100%: ' + cov);
await p.click('button:has-text("Use the longest chats that fit")');
ok(await p.locator('#minutes').inputValue() === '3.75', 'minutes input 3.75 got ' + await p.locator('#minutes').inputValue());
ok(await p.locator('.field', { hasText: 'Minutes per chat' }).locator('button[aria-pressed=true]').count() === 0, 'no chip selected');
const a2 = await p.locator('aside').innerText();
ok(/5 rounds of 3:45/.test(a2), 'aside: 5 rounds of 3:45');
ok((await p.locator('.stat-number').innerText()).trim() === '5', 'still 5 rounds');
ok(/\(100%\)/.test(await p.locator('[data-testid=coverage]').innerText()), 'coverage still 100%');
const tot = await p.locator('[data-testid=total-exact]').innerText();
ok(/19\.6/.test(tot), 'total ' + tot);
await p.screenshot({ path: D + '/teams-setup.png', fullPage: true });
await p.click('button:has-text("Start rotation")');
let seenRounds = 0;
const checked = new Set();
const t0 = Date.now();
while (Date.now() - t0 < 120000) {
  if (await p.locator('text="That\'s a wrap"').count()) break;
  const rows = p.locator('[data-testid=room-row]');
  const cnt = await rows.count();
  const h1 = await p.locator('h1').first().innerText().catch(() => '');
  if (cnt && !checked.has(h1)) {
    let good = true;
    for (let i = 0; i < cnt; i++) {
      const teams = await rows.nth(i).locator('[data-testid=member]').evaluateAll((els) => els.map((e) => e.dataset.team));
      if (!(teams.length === 5 || teams.length === 4) || new Set(teams).size !== teams.length || teams.includes('')) good = false;
    }
    ok(good, `${h1}: ${cnt} rooms each 4-5 names with distinct team tags`);
    if (!checked.size) await p.screenshot({ path: D + '/teams-live.png', fullPage: true });
    checked.add(h1); seenRounds++;
  }
  await p.waitForTimeout(100);
}
ok(await p.locator('text="That\'s a wrap"').count() === 1, 'finished');
ok(checked.size === 5, 'checked rounds: ' + checked.size);
await p.screenshot({ path: D + '/teams-finished.png', fullPage: true });
console.log((await p.locator('section', { hasText: 'rounds played' }).first().innerText().catch(() => '')).slice(0, 200));
ok(errs.length === 0, 'no console errors ' + JSON.stringify(errs));
await br.close();
