// run.mjs — the whole thing, end to end, in real browsers against dev/server.mjs.
//
//   node dev/server.mjs &      then      node tests/e2e/run.mjs [classic|arcade|all]
//
// A host signs up, builds a quiz in the editor, publishes it and hosts it;
// two players join with the PIN and play. Fails loudly on any page error.

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173';
const SHOTS = process.env.SHOTS || '/tmp/quickzy-shots';
mkdirSync(SHOTS, { recursive: true });
const which = process.argv[2] || 'all';

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const errors = [];
let step = '';
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`[${who}] ${step}: ${e.message}`));
  page.on('console', (m) => {
    // a refused read or write is a failure even where the app carries on
    // the deliberate wrong password answers 400; that one is expected
    if (step.startsWith('change password') && /status of 400/.test(m.text())) return;
    if (m.type() === 'error' || /permission|refused|denied/i.test(m.text())) errors.push(`[${who}] ${step}: ${m.text().slice(0, 300)}`);
  });
};
const watchApp = (page) => {
  page.on('pageerror', (e) => errors.push(`[app] ${step}: ${e.message}`));
};
// what an authenticator app shows right now for a key (RFC 6238)
const { createHmac } = await import('node:crypto');
function totpNow(key) {
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = ''; for (const c of key.toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const bytes = []; for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', Buffer.from(bytes)).update(ctr).digest();
  const o = mac[mac.length - 1] & 15;
  return String(((mac.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}
const say = (s) => { step = s; console.log(`- ${s}`); };
const fail = (why) => { throw new Error(`${step}: ${why}`); };

await fetch(`${BASE}/__dev/reset-all`, { method: 'POST' });
if (process.env.EMULATOR === '1') {
  // a clean slate in every emulator
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/akylduukodo/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/akylduukodo/databases/(default)/documents', { method: 'DELETE' });
  await fetch('http://127.0.0.1:9000/.json?ns=akylduukodo-default-rtdb', { method: 'PUT', body: 'null', headers: { Authorization: 'Bearer owner' } });
}

// EMULATOR=1 plays against the Firebase emulators instead: the real SDK and
// the real security rules (firebase emulators:start --only auth,firestore,database)
const EMULATOR = process.env.EMULATOR === '1';

async function newPage(who, viewport = { width: 1280, height: 800 }) {
  // the test driver runs its own scripts in the page, which the site's
  // Content-Security-Policy would block; the policy itself is checked first, below
  const ctx = await browser.newContext({ viewport, hasTouch: who !== 'host' && viewport.width < 600, bypassCSP: true });
  if (EMULATOR) await ctx.addInitScript(() => sessionStorage.setItem('quickzy.emulator', '1'));
  // the free Pro test is switched off here, so the free plan gets tested too
  await ctx.addInitScript(() => localStorage.setItem('quickzy.test.noTrial', '1'));
  const page = await ctx.newPage();
  watch(page, who);
  return page;
}

/* ------------------------------------------- the security policy itself */

// every main page loads under the real Content-Security-Policy with nothing blocked
{
  say('security policy: nothing on the main pages is blocked');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pg = await ctx.newPage();
  const blocked = [];
  pg.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text().slice(0, 200)); });
  for (const path of ['/', '/discover', '/blooks', '/join', '/login', '/signup', '/teachers', '/app', '/pro', '/settings']) {
    await pg.goto(`${BASE}${path}`);
    await pg.waitForTimeout(900);
  }
  if (!(await pg.evaluate(() => document.querySelector('meta') !== null))) fail('the page did not load');
  await ctx.close();
  if (blocked.length) fail(`blocked by the policy: ${blocked.join(' | ')}`);
}

/* ---------------------------------------------------------- the host */

const host = await newPage('host');
say('sign up');
await host.goto(`${BASE}/signup`);
await host.fill('input[type=email]', 'host@example.com');
const pw = host.locator('input[type=password]');
await pw.nth(0).fill('Correct-Horse-9');
await pw.nth(1).fill('Correct-Horse-9');
await host.check('input[type=checkbox]');
await host.click('button:has-text("Create account")');
await host.waitForURL(/\/settings\?welcome=1/);
await host.waitForSelector('text=Welcome to Quickzy');

say('pick a username');
const user = host.locator('label.field:has-text("Username") input');
await user.fill('quizmaster');
await host.click('button:has-text("Save profile")');
await host.waitForSelector('text=Profile saved');

say('build a quiz in the editor');
await host.goto(`${BASE}/new`);
await host.waitForSelector('.create-kind:has-text("Video quiz")');
await host.screenshot({ path: `${SHOTS}/create-chooser.png` });
await host.click('.create-kind:has-text("Quiz") >> nth=0');
await host.waitForURL(/\/create$/);

await host.fill('input[aria-label="Quiz title"]', 'Space and Science');
await host.fill('textarea.q-text', 'Which planet is the largest?');
const opts = host.locator('.opt input[type=text]');
for (const [i, t] of ['Mars', 'Jupiter', 'Venus', 'Mercury'].entries()) await opts.nth(i).fill(t);
await host.locator('.opt .mark').nth(1).click();

async function addQuestion(label) {
  await host.click('button:has-text("Add question")');
  await host.click(`.modal button:has-text("${label}")`);
}
await addQuestion('True or false');
await host.fill('textarea.q-text', 'The Sun is a star.');
await host.locator('.opt-grid button:has-text("True")').click();

await addQuestion('Type the answer');
await host.fill('textarea.q-text', 'What gas do plants breathe in?');
await host.locator('.q-edit input.input').first().fill('Carbon dioxide');
await host.click('button:has-text("Accept another answer")');
await host.locator('.q-edit input.input').nth(1).fill('CO2');

await addQuestion('Number');
await host.fill('textarea.q-text', 'How many planets are in the Solar System?');
await host.locator('.q-edit input[type=number]').first().fill('8');

await addQuestion('Pick all that apply');
await host.fill('textarea.q-text', 'Which of these are mammals?');
for (const [i, t] of ['Whale', 'Shark', 'Bat', 'Frog'].entries()) await host.locator('.opt input[type=text]').nth(i).fill(t);
await host.locator('.opt .mark').nth(2).click();     // Whale is marked already, add Bat

await addQuestion('Put in order');
await host.fill('textarea.q-text', 'Order from smallest to largest');
for (const [i, t] of ['Atom', 'Cell', 'Mouse'].entries()) await host.locator('.opt input[type=text]').nth(i).fill(t);

await addQuestion('Poll');
await host.fill('textarea.q-text', 'Favourite planet?');
for (const [i, t] of ['Saturn', 'Earth'].entries()) await host.locator('.opt input[type=text]').nth(i).fill(t);
await host.locator('.opt .x').nth(3).click();
await host.locator('.opt .x').nth(2).click();
await host.screenshot({ path: `${SHOTS}/editor.png` });

say('publish (free account): sent for checking, not live yet');
await host.click('button:has-text("Publish")');
await host.waitForSelector('text=Sent for checking', { timeout: 8000 }).catch(async () => {
  const issues = await host.locator('.modal').innerText().catch(() => '');
  fail(`free publish did not go to review ${issues}`);
});
await host.click('button:has-text("Unpublish")');
await host.waitForSelector('text=Unpublished');

say('publish (Pro): checked within a day, then the owner approves it');
// the owner would give Pro from the Owner panel; the test sets it directly
await host.evaluate(async () => {
  const { net, session } = window.__quickzy;
  const uid = session.me().uid;
  await net.store.set('members', uid, { plan: 'pro', since: Date.now(), until: Date.now() + 864e8 });
  (await import('/src/services/plan.js')).forget(uid);
});
await host.click('button:has-text("Publish")');
await host.waitForSelector('text=Sent for checking', { timeout: 8000 }).catch(async () => {
  const issues = await host.locator('.modal').innerText().catch(() => '');
  fail(`Pro publish did not go to review ${issues}`);
});
const quizId = host.url().split('/edit/')[1];
if (!quizId) fail('no quiz id in the address');
{
  // wait for this save (the toast from the free publish may still be showing)
  for (let i = 0; i < 40; i++) {
    const q = await host.evaluate(async (id) => window.__quickzy.net.store.get('quizzes', id), quizId);
    if (process.env.DEBUG) console.log('   ', q && q.public, q && q.liveAt);
    if (q && q.public && q.liveAt > Date.now()) break;
    await host.waitForTimeout(200);
  }
  const waitDays = await host.evaluate(async (id) => ((await window.__quickzy.net.store.get('quizzes', id)).liveAt - Date.now()) / 864e5, quizId);
  if (!(waitDays > 0.8 && waitDays < 1.2)) fail(`a Pro quiz should wait about a day, not ${waitDays.toFixed(2)} days`);
  // the owner approves it in the Owner panel (here: straight in the dev store)
  await host.evaluate(async (id) => window.__quickzy.net.store.update('quizzes', id, { liveAt: Date.now() - 1000 }), quizId);
}

say('make it together: invite by username');
await host.click('button:has-text("Together")');
await host.waitForSelector('.modal:has-text("Make it together")');
await host.fill('.modal input[placeholder="Their username"]', 'nobody_here_42');
await host.click('.modal button:has-text("Invite")');
await host.waitForSelector('.modal .error-text:has-text("Nobody has that username")');
await host.click('.modal button:has-text("Done")');

say('discover finds it');
await host.goto(`${BASE}/discover?q=planet`);
await host.waitForSelector('.quiz-card:has-text("Space and Science") >> visible=true');
say('search people by username');
await host.goto(`${BASE}/discover?q=@quizm`);
await host.waitForSelector('.person:has-text("@quizmaster")');
await host.screenshot({ path: `${SHOTS}/people-search.png` });

/* ------------------------------------------------------------- games */

async function openLobby(modeName, extra) {
  await host.goto(`${BASE}/host/${quizId}`);
  await host.click(`.mode-opt:has-text("${modeName}")`);
  if (extra) await extra();
  await host.click('button:has-text("Open the lobby")');
  await host.waitForURL(/\/lobby\/\d{6}/);
  await host.waitForSelector('.pin-box');
  return host.url().match(/lobby\/(\d{6})/)[1];
}

async function join(pin, name, viewport) {
  const p = await newPage(name, viewport);
  await p.goto(`${BASE}/join`);
  await p.fill('input[aria-label="Game PIN"]', pin);
  await p.waitForURL(new RegExp(`/join/${pin}`));
  await p.fill('input[aria-label="Nickname"]', name);
  await p.click('button:has-text("Join")');
  await p.waitForURL(new RegExp(`/play/${pin}`));
  await p.waitForSelector('text=You’re in');
  return p;
}

async function answer(p, right) {
  // whatever the question type, give an answer (right or wrong on purpose)
  const pad = p.locator('.pad').first();
  await pad.waitFor({ timeout: 15000 });
  const cls = await pad.getAttribute('class');
  if (/pad-(mc|poll|tf)/.test(cls)) {
    const text = await p.locator('.q-text-play').innerText();
    const pick = { 'Which planet is the largest?': 'Jupiter', 'The Sun is a star.': 'True' }[text];
    const btn = right && pick ? p.locator(`.pad-btn:has-text("${pick}")`) : p.locator('.pad-btn').last();
    await btn.click();
  } else if (/pad-multi/.test(cls)) {
    if (right) { await p.click('.pad-btn:has-text("Whale")'); await p.click('.pad-btn:has-text("Bat")'); } else await p.click('.pad-btn:has-text("Shark")');
    await p.click('.pad-submit');
  } else if (/pad-order/.test(cls)) {
    for (const t of right ? ['Atom', 'Cell', 'Mouse'] : ['Mouse', 'Cell', 'Atom']) await p.click(`.order-item:has-text("${t}")`);
    await p.click('.pad-submit');
  } else if (/pad-type/.test(cls)) {
    await p.fill('.pad input', right ? 'carbon-dioxide!' : 'oxygen');
    await p.click('.pad-submit');
  } else if (/pad-number/.test(cls)) {
    await p.fill('.pad input', right ? '8' : '9');
    await p.click('.pad-submit');
  }
}

if (which === 'classic' || which === 'all') {
  say('classic: open the lobby');
  const pin = await openLobby('Classic', () => host.click('.set-row:has-text("Speed scoring") button:has-text("Faster = more")'));
  const ana = await join(pin, 'Ana', { width: 390, height: 780 });
  const ben = await join(pin, 'Ben', { width: 390, height: 780 });
  await host.waitForSelector('.player-chip:has-text("Ana")');
  await host.waitForSelector('.player-chip:has-text("Ben")');
  await host.screenshot({ path: `${SHOTS}/lobby.png` });

  say('classic: a rude nickname is refused');
  const rude = await newPage('rude', { width: 390, height: 780 });
  await rude.goto(`${BASE}/join/${pin}`);
  await rude.fill('input[aria-label="Nickname"]', 'Sh1t');
  await rude.click('button:has-text("Join")');
  await rude.waitForSelector('text=Pick a different nickname.');
  await rude.close();

  say('classic: start');
  await host.click('button:has-text("Start")');
  for (let q = 0; q < 7; q++) {
    say(`classic: question ${q + 1}`);
    await ana.waitForSelector('.pad', { timeout: 15000 }).catch(async (e) => {
      await host.screenshot({ path: `${SHOTS}/fail-host.png` });
      await ana.screenshot({ path: `${SHOTS}/fail-ana.png` });
      console.log('host:', (await host.locator('body').innerText()).slice(0, 300));
      console.log('ana:', (await ana.locator('body').innerText()).slice(0, 300));
      console.log(errors.join('\n'));
      throw e;
    });
    if (q === 0) await host.screenshot({ path: `${SHOTS}/question.png` });
    if (q === 0) await ana.screenshot({ path: `${SHOTS}/player-question.png` });
    if (q === 0) {
      say('classic: power-ups: 50/50 hides two wrong answers, Double scores twice');
      await ana.click('.pow-btn.is-half');
      await ana.waitForFunction(() => document.querySelectorAll('.pad-btn.is-gone').length === 2, null, { timeout: 8000 });
      if (await ana.locator('.pad-btn.is-gone:has-text("Jupiter")').count()) fail('50/50 hid the right answer');
      await ana.click('.pow-btn.is-x2');
      await ana.screenshot({ path: `${SHOTS}/player-powers.png` });
    }
    if (q === 1 && (await ana.locator('.pow-btn.is-half:not([disabled])').count())) fail('50/50 can be used only once');
    await answer(ana, true);
    await answer(ben, false);
    await host.waitForSelector('.reveal-sum', { timeout: 15000 });
    await ana.waitForSelector('.verdict');
    const v = await ana.locator('.verdict h2').innerText();
    const isPoll = q === 6;
    if (!isPoll && v !== 'Correct') fail(`Ana should be right, saw "${v}"`);
    if (!isPoll && (await ben.locator('.verdict h2').innerText()) !== 'Not quite') fail('Ben should be wrong');
    if (q === 0 && !(await ana.locator('.pow-pill.is-x2').count())) fail('Double points should show on Ana\'s verdict');
    if (q === 0) { await host.screenshot({ path: `${SHOTS}/reveal.png` }); await ana.screenshot({ path: `${SHOTS}/player-right.png` }); await ben.screenshot({ path: `${SHOTS}/player-wrong.png` }); }
    await host.click('.host-foot button.btn-main');
    await host.waitForSelector('.board');
    if (q === 0) await host.screenshot({ path: `${SHOTS}/board.png` });
    await host.click('.host-foot button.btn-main');
  }
  say('classic: podium');
  await host.waitForSelector('.podium');
  await host.waitForTimeout(1600);
  await host.screenshot({ path: `${SHOTS}/podium.png` });
  const first = await host.locator('.step.s1 .name').innerText();
  if (first !== 'Ana') fail(`Ana should win, ${first} did`);
  await ana.waitForSelector('.play-screen.is-end');
  await ana.screenshot({ path: `${SHOTS}/player-end.png` });

  say('feedback: rate the game at the end, and send a note');
  await ana.click('.fb-rate .fb-star >> nth=4');
  await ana.waitForSelector('.fb-rate:has-text("Thanks for your rating")');
  await ben.waitForSelector('.play-screen.is-end');
  await ben.click('.fb-rate .fb-more');
  await ben.click('.modal .seg button:has-text("Something broke")');
  await ben.fill('.modal .fb-text', 'The timer froze once on my phone.');
  await ben.click('.modal button:has-text("Send")');
  await ben.waitForSelector('.fb-rate:has-text("Thanks for your rating")');
  const anaScore = await host.locator('.results tbody tr:first-child td:nth-child(3)').innerText();
  console.log(`  Ana scored ${anaScore}`);
  await ana.context().close();
  await ben.context().close();
}

if (which === 'teams' || which === 'classic' || which === 'all') {
  say('teams: two teams in the lobby');
  const pin = await openLobby('Robot Run', async () => {
    await host.click('.set-row:has-text("Team mode") button:has-text("2 teams")');
    await host.click('.set-row:has-text("Game length") button:has-text("3 min")');
  });
  const cara = await join(pin, 'Cara', { width: 390, height: 780 });
  const dan = await join(pin, 'Dan', { width: 390, height: 780 });
  await host.waitForFunction(() => document.querySelectorAll('.team-col').length === 2
    && [...document.querySelectorAll('.team-col')].every((c) => c.querySelectorAll('.team-chip').length === 1));
  await cara.waitForSelector('.lobby-team .team-badge');
  await host.screenshot({ path: `${SHOTS}/teams-lobby.png` });
  await cara.screenshot({ path: `${SHOTS}/teams-player.png` });

  say('teams: the race shows team scores, and a team wins');
  await host.click('button:has-text("Start")');
  await host.waitForFunction(() => document.querySelectorAll('.side-teams .team-bar').length === 2, null, { timeout: 15000 });
  await host.click('button:has-text("End now")');
  await host.click('.modal button:has-text("End game")');
  await host.waitForSelector('.team-win');
  await cara.waitForSelector('.play-screen.is-end .team-badge');
  await host.waitForTimeout(1500);
  await host.screenshot({ path: `${SHOTS}/teams-end.png` });
  await cara.context().close();
  await dan.context().close();
}

if (which === 'arcade' || which === 'all') {
  for (const [mode, name] of (process.env.ONLY ? process.env.ONLY.split(',').map((m, i) => [m, process.env.ONLY_NAME.split(',')[i]]) : null) || [['lasertag', 'Laser Tag'], ['robotrun', 'Robot Run'], ['obby', 'Sky Climb'], ['train', 'Train Travel'], ['skyrace', 'Sky Race'], ['treasure', 'Treasure Hunt'], ['candy', 'Candy Factory'], ['pizza', 'Pizza Party'], ['grandprix', 'Grand Prix'], ['snowball', 'Snowball Fight']]) {
    say(`${mode}: open the lobby`);
    if (mode === 'skyrace') await host.evaluate(() => localStorage.setItem('quickzy.test.early', '1'));
    const pin = await openLobby(name, () => (mode === 'skyrace' ? host.waitForSelector('.set-row:has-text("Game length") .pill:has-text("3 min")') : host.click('.set-row:has-text("Game length") button:has-text("3 min")')));
    const cara = await join(pin, 'Cara', { width: 390, height: 780 });
    const dev = await join(pin, 'Dev', { width: 900, height: 600 });
    if (process.env.TEST3D) for (const pg of process.env.TEST3D === 'host' ? [host] : [dev]) await pg.evaluate(() => localStorage.setItem('quickzy.test.3d', '1'));
    await host.click('button:has-text("Start")');
    say(`${mode}: countdown and play`);
    await cara.waitForSelector('.hud', { timeout: 15000 });
    await dev.waitForSelector('.hud', { timeout: 15000 });
    await cara.waitForTimeout(800);
    // play a little: move, act, and answer a question through the overlay
    await dev.keyboard.down('ArrowRight');
    for (let i = 0; i < 6; i++) { await dev.keyboard.press('Space'); await dev.waitForTimeout(250); }
    await dev.keyboard.up('ArrowRight');
    await dev.mouse.click(700, 300);
    await dev.waitForTimeout(600);
    // open questions directly rather than playing until a meter runs out.
    // Each player gets their own random order, and a poll scores nothing by
    // design, so keep going until one scoring question has been answered.
    const ask = async (p) => {
      // a question may already be open (out of energy): answer that one
      if (!(await p.locator('.q-overlay:not([hidden]) .pad').count())) {
        await p.waitForSelector('.q-overlay[hidden]', { state: 'attached', timeout: 10000 });
        await p.evaluate(() => { if (window.__quickzyAsk) window.__quickzyAsk(); });
      }
      await p.waitForSelector('.q-overlay:not([hidden]) .pad', { timeout: 5000 });
      await answer(p, true);
      const v = await p.waitForFunction(() => document.querySelector('.verdict h2')?.innerText, null, { timeout: 10000 });
      return v.jsonValue();
    };
    await ask(dev);
    let verdictText = '';
    for (let tries = 0; tries < 4 && verdictText !== 'Correct'; tries++) {
      verdictText = await ask(cara);
      if (tries === 0) await cara.screenshot({ path: `${SHOTS}/${mode}-player-answer.png` });
    }
    if (verdictText !== 'Correct') fail(`Cara answered right but saw "${verdictText}"`);
    await cara.waitForSelector('.q-overlay[hidden]', { state: 'attached', timeout: 10000 });
    // the score arrives with the host's next update, once a second
    await cara.waitForFunction(() => Number(document.querySelectorAll('.hud-cell')[2].innerText.replace(/\D/g, '')) > 0, null, { timeout: 8000 })
      .catch(() => fail('Cara should have points after a right answer'));
    await cara.screenshot({ path: `${SHOTS}/${mode}-player.png` });
    await dev.screenshot({ path: `${SHOTS}/${mode}-player-wide.png` });
    if (mode === 'obby') {
      say('obby: every world draws, up to the summit');
      for (const n of [20, 37, 52, 67, 82, 90]) {
        await dev.evaluate((k) => window.__quickzyClimb(k), n);
        await dev.waitForTimeout(400);
        await dev.screenshot({ path: `${SHOTS}/obby-level-${n}.png` });
      }
    }
    if (mode === 'skyrace') {
      say('skyrace: charge and press BOOST');
      await dev.evaluate(() => window.__quickzySky.give());
      await dev.click('.sr-boost.is-ready', { force: true });
      await dev.waitForTimeout(1500);
      const st = await dev.evaluate(() => window.__quickzySky.state());
      if (st.used !== 1) fail(`boost not used: ${JSON.stringify(st)}`);
      await dev.screenshot({ path: `${SHOTS}/skyrace-boost.png` });
      await cara.waitForTimeout(6000);
      await cara.screenshot({ path: `${SHOTS}/skyrace-jets.png` });
    }
    if (mode === 'train') {
      say('train: the coal burns and the train travels');
      await cara.waitForFunction(() => Number(document.querySelectorAll('.hud-cell')[2].innerText.replace(/\D/g, '')) >= 1000, null, { timeout: 15000 })
        .catch(() => fail('train: should have travelled 1 km'));
      say('train: FULL steam on the regulator');
      await cara.click('.tr-reg-btn.is-full');
      await cara.waitForSelector('.tr-reg-btn.is-full.is-on');
      await dev.waitForTimeout(1500);
      await cara.screenshot({ path: `${SHOTS}/train.png` });
      await dev.screenshot({ path: `${SHOTS}/train-wide.png` });
    }
    if (mode === 'treasure') {
      say('treasure: dig a hole on the island');
      await cara.evaluate(() => window.__quickzyTreasure.give());
      await cara.click('.th-tile:not(.is-dug) >> nth=7');
      await cara.waitForFunction(() => document.querySelector('.th-tile.is-dug, .th-jackpot, .th-pick:not([hidden])'), null, { timeout: 10000 })
        .catch(() => fail('treasure: digging showed nothing'));
      await cara.screenshot({ path: `${SHOTS}/treasure-chest.png` });
    }
    if (mode === 'candy') {
      say('candy: buy a machine and make candy');
      await cara.waitForSelector('.cf-machine:not([disabled])', { timeout: 10000 });
      await cara.click('.cf-machine:not([disabled]) >> nth=0');
      await cara.waitForFunction(() => /[1-9]/.test(document.querySelector('.cf-rate').innerText), null, { timeout: 8000 })
        .catch(() => fail('candy: buying a machine did not raise the rate'));
      await cara.screenshot({ path: `${SHOTS}/candy.png` });
    }
    if (mode === 'snowball') {
      say('snowball: build a wall and splat a rival');
      await cara.waitForFunction(() => window.__quickzySnow && window.__quickzySnow.state().b >= 3, null, { timeout: 8000 })
        .catch(() => fail('snowball: a right answer should give snowballs'));
      await cara.click('.sb-build');
      await cara.waitForSelector('.sb-target:not([disabled])', { timeout: 10000 }).catch(() => fail('snowball: Dev should be a target'));
      // tap to aim, then let go when the marker is in the middle
      await cara.click('.sb-target >> nth=0');
      await cara.waitForFunction(() => {
        const m = document.querySelector('.sb-aim-mark');
        if (!m || Math.abs(parseFloat(m.style.left) - 50) > 4) return false;
        document.querySelector('.sb-target').click();
        return true;
      }, null, { timeout: 5000, polling: 'raf' });
      await cara.waitForFunction(() => /splat/i.test(document.querySelector('.flash-msg')?.innerText || ''), null, { timeout: 8000 })
        .catch(() => fail('snowball: hitting a rival with no walls should SPLAT'));
      await cara.waitForTimeout(500);
      await cara.screenshot({ path: `${SHOTS}/snowball.png` });
      await dev.screenshot({ path: `${SHOTS}/snowball-wide.png` });
    }
    if (mode === 'pizza') {
      say('pizza: get ingredients and serve a pizza');
      // right answers bring what the easiest order still needs
      for (let i = 0; i < 6 && !(await cara.locator('.pz-serve.is-ready').count()); i++) { await ask(cara); await cara.waitForTimeout(1300); }
      await cara.waitForSelector('.pz-serve.is-ready', { timeout: 8000 }).catch(() => fail('pizza: no order became ready to serve'));
      await cara.click('.pz-serve.is-ready >> nth=0');
      // into the oven: take it out when it is perfect
      await cara.waitForFunction(() => document.querySelector('.pz-bake')?.dataset.bake === 'perfect', null, { timeout: 12000 })
        .catch(() => fail('pizza: the oven never got to perfect'));
      await cara.screenshot({ path: `${SHOTS}/pizza-oven.png` });
      await cara.click('.pz-take');
      await cara.waitForFunction(() => Number(document.querySelector('.pz-stat b').innerText) >= 1, null, { timeout: 8000 })
        .catch(() => fail('pizza: serving did not count'));
      await cara.waitForTimeout(400);
      await cara.screenshot({ path: `${SHOTS}/pizza.png` });
      await dev.screenshot({ path: `${SHOTS}/pizza-wide.png` });
    }
    if (mode === 'grandprix') {
      say('grandprix: race, boost and pit');
      await cara.waitForFunction(() => window.__quickzyGP && window.__quickzyGP.state().v > 20, null, { timeout: 15000 })
        .catch(() => fail('grandprix: the car should be racing'));
      await cara.waitForSelector('.gp-boost:not([disabled])', { timeout: 8000 }).catch(() => fail('grandprix: a right answer should charge a boost'));
      await cara.click('.gp-boost');
      await cara.waitForFunction(() => window.__quickzyGP.state().boost > 0, null, { timeout: 8000 }).catch(() => fail('grandprix: boost did not start'));
      await cara.screenshot({ path: `${SHOTS}/grandprix.png` });
      await dev.screenshot({ path: `${SHOTS}/grandprix-wide.png` });
      await cara.waitForSelector('.gp-pit:not([disabled])', { timeout: 15000 }).catch(() => fail('grandprix: worn tyres should allow a pit stop'));
      await cara.click('.gp-pit');
      await cara.click('.gp-tyre[data-c="s"]');
      await cara.waitForFunction(() => window.__quickzyGP.state().pit > 0, null, { timeout: 8000 }).catch(() => fail('grandprix: the pit stop did not start'));
    }
    await host.screenshot({ path: `${SHOTS}/${mode}-host.png` });
    say(`${mode}: end`);
    await host.click('button:has-text("End now")');
    await host.click('.modal button:has-text("End game")');
    await host.waitForSelector('.podium');
    await cara.waitForSelector('.play-screen.is-end', { timeout: 10000 });
    await host.screenshot({ path: `${SHOTS}/${mode}-podium.png` });
    await cara.context().close();
    await dev.context().close();
  }
}

if (['all', 'classic', 'arcade'].includes(which)) {
  say('the quiz counts its plays');
  await host.goto(`${BASE}/quiz/${quizId}`);
  await host.waitForSelector('text=/[1-9]\\d* plays?/');

  say('library has the reports');
  await host.goto(`${BASE}/library?tab=reports`);
  await host.waitForSelector('.lib-row');
}

if ((which === 'owner' || which === 'all') && !EMULATOR) {
  say('owner: sign up with the owner account');
  const own = await newPage('owner');
  await own.goto(`${BASE}/`);
  const made = await own.evaluate(async () => {
    const r = await fetch('/__dev/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com', password: 'Owner-pass-42', uid: 'KWIRRSUM2VQVWnr1nUDbPP9bqMk2' }) });
    const d = await r.json();
    localStorage.setItem('quickzy.dev.token', d.token);
    return d.user && d.user.uid;
  });
  if (made !== 'KWIRRSUM2VQVWnr1nUDbPP9bqMk2') fail(`owner account not created: ${made}`);
  await own.goto(`${BASE}/settings`);
  await own.waitForSelector('text=Your badges');

  say('owner: choose which badges to wear');
  for (const name of ['Kyrgyzstan', 'Trusted quiz maker']) {
    await own.locator('.set-row', { hasText: name }).locator('.switch').click();
  }
  await own.waitForSelector('text=Badges saved');
  await own.goto(`${BASE}/settings`);
  await own.waitForFunction(() => document.querySelectorAll('.set-head .badge-set .verified').length === 3);
  await own.screenshot({ path: `${SHOTS}/owner-badges.png` });

  say('owner: the Owner link and panel');
  await own.click('.nav-more');
  await own.click('.nav-owner');
  await own.waitForSelector('.owner-stat b:not(:text("…"))');
  await own.waitForSelector('.owner-row:has-text("Space and Science")').catch(() => {});
  if (which === 'all') {
    say('owner: feedback from players shows in the panel');
    await own.click('.seg button:has-text("Feedback")');
    await own.waitForSelector('.fb-row:has-text("The timer froze once on my phone.")');
    await own.waitForSelector('.fb-tile:has-text("Classic")');
    await own.screenshot({ path: `${SHOTS}/owner-feedback.png` });
    await own.click('.seg button:text-is("Quizzes")');
    await own.waitForSelector('.owner-row:has-text("Space and Science")').catch(() => {});
  }

  say('owner: feature a quiz, it shows on Discover');
  const quizRow = own.locator('.owner-row').first();
  const title = await quizRow.locator('b').first().innerText();
  await quizRow.locator('button:has-text("Feature")').click();
  await own.waitForSelector('.owner-row button:has-text("Featured")');
  await own.goto(`${BASE}/discover`);
  await own.waitForSelector(`text=Picked by the owner`);
  await own.waitForSelector(`.shelf .quiz-title:has-text("${title}")`);

  say('owner: announcement shows for everyone');
  await own.goto(`${BASE}/owner`);
  await own.click('.seg button:has-text("Announcement")');
  await own.fill('textarea', 'Quiz night on Friday!');
  await own.click('button:has-text("Show to everyone")');
  await own.waitForSelector('text=Announcement saved');
  const visitor = await newPage('visitor');
  await visitor.goto(`${BASE}/`);
  await visitor.waitForSelector('.announce:has-text("Quiz night on Friday!")');
  await visitor.click('.announce-x');
  await visitor.reload();
  await visitor.waitForTimeout(800);
  if (await visitor.locator('.announce:not([hidden])').count()) fail('dismissed announcement came back');

  say('owner: a countdown ticks on every page, then celebrates');
  await own.fill('input[placeholder^="e.g. Quickzy 1.2"]', 'Quickzy 1.2 lands in');
  await own.evaluate(() => {
    const d = new Date(Date.now() + 3 * 60000);
    const p = (n) => String(n).padStart(2, '0');
    const el = document.querySelector('input[type="datetime-local"]');
    el.value = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  });
  await own.click('button:has-text("Start countdown")');
  await own.waitForSelector('text=Countdown started for everyone');
  await visitor.reload();
  await visitor.waitForSelector('.count-bar:has-text("Quickzy 1.2 lands in")');
  await visitor.screenshot({ path: `${SHOTS}/countdown.png` });
  await own.click('button:has-text("Remove countdown")');
  await own.waitForSelector('text=Countdown removed');
  await visitor.context().close();

  say('owner: players tab, give coins and a blue check');
  await own.click('.seg button:has-text("Players")');
  await own.waitForSelector('.owner-row');
  await own.screenshot({ path: `${SHOTS}/owner-players.png` });
  // the owner's own row has no blue-check or ban buttons
  await own.waitForSelector('.owner-row:has-text("@owner")');
  if (await own.locator('.owner-row:has-text("@owner") button:has-text("blue check"):visible').count()) fail('owner row offers a blue check');
  const other = own.locator('.owner-row').filter({ hasText: '@quizmaster' }).first();
  {
    await other.locator('button:has-text("Give coins")').click();
    await own.fill('.modal input[type=number]', '250');
    await own.click('.modal button:has-text("Give")');
    await own.waitForSelector('text=Gave host 250 coins');
    await other.locator('button:has-text("Give blue check")').click();
    await other.locator('button:has-text("Remove blue check")').waitFor();
    // and take it back, so the earned-badge test later starts clean
    await other.locator('button:has-text("Remove blue check")').click();
    await other.locator('button:has-text("Give blue check")').waitFor();
  }
  await own.click('.seg button:text-is("Quizzes")');
  await own.waitForSelector('.owner-row');
  await own.screenshot({ path: `${SHOTS}/owner-panel.png`, fullPage: true });

  say('owner: nobody else can open the panel');
  const stranger = await newPage('stranger');
  await stranger.goto(`${BASE}/owner`);
  await stranger.waitForURL(/\/login/);
  await stranger.context().close();

  say('channels: follow a creator, see the count and the feed');
  await host.goto(`${BASE}/`);
  const hostChannel = await host.locator('a.nav-me').getAttribute('href');
  await own.goto(`${BASE}${hostChannel}`);
  await own.waitForSelector('.pf .follow-btn:has-text("Follow")');
  const before = Number(await own.locator('.pf-counts b[data-n]').first().getAttribute('data-n'));
  await own.click('.follow-btn');
  await own.waitForSelector('.follow-btn:has-text("Following")');
  await own.reload();
  await own.waitForSelector('.follow-btn:has-text("Following")');
  const after = Number(await own.locator('.pf-counts b[data-n]').first().getAttribute('data-n'));
  if (after !== before + 1) fail(`followers ${before} -> ${after}`);
  await own.goto(`${BASE}/channels`);
  await own.waitForSelector('text=New from channels you follow');
  await own.waitForSelector(`.channel-card[href="${hostChannel}"]`);
  await own.screenshot({ path: `${SHOTS}/channels.png`, fullPage: true });
  await own.goto(`${BASE}${hostChannel}`);
  await own.click('.follow-btn');
  await own.waitForSelector('.follow-btn:has-text("Follow"):not(:has-text("Following"))');

  say('owner: a special event shows for everyone');
  await own.goto(`${BASE}/owner`);
  await own.click('.seg button:has-text("Events")');
  await own.click('.event-pick:has-text("Double Coins")');
  await own.click('button:has-text("Start event")');
  await own.waitForSelector('.event-bar:has-text("Double Coins")');
  await host.goto(`${BASE}/`);
  await host.waitForSelector('.event-bar:has-text("left")');
  await host.screenshot({ path: `${SHOTS}/event-bar.png` });

  say('owner: admin abuse lands on another screen');
  await own.goto(`${BASE}/owner`);
  await own.click('.seg button:has-text("Admin abuse")');
  await own.fill('input[placeholder^="Message"]', 'Hello from the owner');
  await own.click('.abuse-btn.is-message');
  await host.waitForSelector('.abuse-msg:has-text("Hello from the owner")');
  await host.screenshot({ path: `${SHOTS}/abuse-message.png` });
  const coinsBefore = await host.evaluate(async () => (await import('/src/services/progress.js')).me().coins);
  await own.click('.abuse-btn.is-coins');
  await host.waitForFunction(async (b) => (await import('/src/services/progress.js')).me().coins === b + 50, coinsBefore, { timeout: 8000 });

  await own.click('.seg button:has-text("Events")');
  await own.click('button:has-text("Stop event")');
  await own.waitForSelector('.event-bar', { state: 'hidden' });
  await own.click('.seg button:has-text("Events")');
  await own.waitForSelector('text=No event running');

  say('channels: a creator can turn their channel off');
  await host.goto(`${BASE}/settings`);
  await host.locator('.set-row', { hasText: 'Have a channel' }).locator('.switch').click();
  await host.waitForSelector('text=Your channel is off');
  await own.goto(`${BASE}${hostChannel}`);
  await own.waitForSelector('.pf h1');
  if (await own.locator('.follow-btn').count()) fail('follow button shown for a profile with no channel');
  await host.goto(`${BASE}/settings`);
  await host.locator('.set-row', { hasText: 'Have a channel' }).locator('.switch').click();
  await host.waitForSelector('text=Your channel is on');
  await own.context().close();
}

if (which === 'invite' || which === 'all') {
  say('teachers: the classroom page');
  await host.goto(`${BASE}/teachers`);
  await host.waitForSelector('text=Your first game in two minutes');
  await host.screenshot({ path: `${SHOTS}/teachers.png`, fullPage: true });

  say('invite: a friend joins with my link, we both get rewards');
  const inviter = await host.evaluate(() => window.__quickzy.session.me().uid);
  const coins0 = await host.evaluate(async () => (await window.__quickzy.session.reloadProfile()).coins || 0);
  const pal = await newPage('pal', { width: 390, height: 800 });
  await pal.goto(`${BASE}/?ref=${inviter}`);
  await pal.goto(`${BASE}/signup`);
  await pal.fill('input[type=email]', `pal${Date.now()}@example.com`);
  const ppw = pal.locator('input[type=password]');
  await ppw.nth(0).fill('Friendly-Pass-7');
  await ppw.nth(1).fill('Friendly-Pass-7');
  await pal.check('input[type=checkbox]');
  await pal.click('button:has-text("Create account")');
  await pal.waitForSelector('text=A gift from your friend', { timeout: 15000 });
  await pal.screenshot({ path: `${SHOTS}/invite-friend.png` });
  await host.goto(`${BASE}/`);
  await host.waitForSelector('.modal >> text=joined', { timeout: 15000 });
  await host.screenshot({ path: `${SHOTS}/invite-inviter.png` });
  const after = await host.evaluate(async () => { const p = await window.__quickzy.session.reloadProfile(); return { coins: p.coins || 0, buddy: Boolean(p.owned && p.owned.buddy) }; });
  if (after.coins < coins0 + 150 || !after.buddy) fail(`inviter reward missing: ${JSON.stringify(after)} from ${coins0}`);
  await pal.context().close();

  say('homework: set a quiz as homework and see the results page');
  await host.goto(`${BASE}/quiz/${quizId}`);
  await host.click('button:has-text("Set as homework")');
  await host.click('.modal button:has-text("1 week")');
  await host.click('.modal button:has-text("Set homework")');
  await host.waitForURL(/\/hw\//);
  await host.waitForSelector('text=Copy link for students');
  await host.waitForSelector('text=Nobody has handed it in yet');
  await host.screenshot({ path: `${SHOTS}/homework.png` });
  await host.goto(`${BASE}/homework`);
  await host.waitForSelector('.hw-row');
}

if (which === 'account' || which === 'all') {
  say('kick a player from the lobby');
  const pin = await openLobby('Classic');
  const eve = await join(pin, 'Eve', { width: 390, height: 780 });
  await host.click('.player-chip:has-text("Eve")');
  await host.click('.modal button:has-text("Remove")');
  await eve.waitForSelector('text=The host removed you from this game.');
  await eve.goto(`${BASE}/join/${pin}`);
  await eve.waitForSelector('text=The host removed you from this game.');
  await eve.context().close();
  await host.click('button:has-text("Cancel game")');
  await host.click('.modal button:has-text("Cancel game")');
  await host.waitForURL(/\/library/);

  say('rename: quizzes follow the new name');
  await host.goto(`${BASE}/settings`);
  const name = host.locator('label.field:has-text("Display name") input');
  await name.fill('Professor Q');
  await host.click('.blook-pick[aria-label="Kit"]');
  await host.click('button:has-text("Save profile")');
  await host.waitForSelector('text=Profile saved');
  await host.waitForTimeout(1500);
  await host.goto(`${BASE}/quiz/${quizId}`);
  await host.waitForSelector('.author:has-text("Professor Q")');

  say('Pro members wear the gold PRO badge');
  await host.goto(`${BASE}/u/quizmaster`);
  await host.waitForSelector('.pf-name .verified.is-pro');
  await host.evaluate(async () => {
    const { net, session } = window.__quickzy;
    await net.store.del('members', session.me().uid);
    (await import('/src/services/plan.js')).forget(session.me().uid);
  });

  say('verified badge after three full published quizzes');
  await host.goto(`${BASE}/u/quizmaster`);
  await host.waitForSelector('h1:has-text("Professor Q")');
  if (await host.locator('.pf-name .verified').count()) fail('verified too early');
  await host.evaluate(async (id) => {
    const q = await import('/src/services/quizzes.js');
    const full = await q.loadForEditing(id);
    for (const t of ['Copy one', 'Copy two']) await q.saveQuiz({ ...full, id: null, title: t }, { publish: true });
  }, quizId);
  await host.goto(`${BASE}/u/quizmaster`);
  await host.waitForSelector('.pf-name .verified');
  await host.waitForSelector('.quiz-card .verified');

  say('solo practice: play a whole quiz alone');
  await host.goto(`${BASE}/practice/${quizId}`);
  await host.waitForSelector('.solo-modes');
  await host.waitForSelector('.solo-games .solo-game');
  await host.screenshot({ path: `${SHOTS}/solo-modes.png`, fullPage: true });
  await host.click('.solo-mode:has-text("Flashcards")');
  await host.click('.fc-card');
  await host.waitForTimeout(600);
  await host.screenshot({ path: `${SHOTS}/solo-flashcard.png` });
  await host.click('.fc button:has-text("Quit")');
  await host.click('.solo-mode:has-text("Bubble Pop")');
  await host.waitForSelector('.bp-canvas');
  await host.waitForTimeout(2500);
  await host.screenshot({ path: `${SHOTS}/solo-bubbles.png` });
  await host.click('.bp button:has-text("Quit")');
  // Grand Prix alone: race the computer drivers (a Pro game)
  await host.click('.solo-game[data-mode="grandprix"]');
  await host.waitForSelector('text=Grand Prix is a Quickzy Pro game', { timeout: 15000 }).catch(() => fail('solo grand prix should need Pro'));
  await host.click('button:has-text("Back")');
  const setPro = (on) => host.evaluate(async (yes) => {
    const { net, session } = window.__quickzy;
    if (yes) await net.store.set('members', session.me().uid, { plan: 'pro', since: Date.now(), until: Date.now() + 864e8 });
    else await net.store.del('members', session.me().uid);
    (await import('/src/services/plan.js')).forget(session.me().uid);
  }, on);
  await setPro(true);
  await host.click('.solo-game[data-mode="grandprix"]');
  await host.waitForSelector('.gp-solo .gp-hud', { timeout: 15000 }).catch(() => fail('solo grand prix: the race did not open'));
  await host.waitForFunction(() => window.__quickzyGP && window.__quickzyGP.state().v > 20, null, { timeout: 15000 })
    .catch(() => fail('solo grand prix: the car should be racing'));
  await host.click('.gp-fuel');
  await host.waitForSelector('.gp-solo .q-overlay:not([hidden]) .pad', { timeout: 5000 });
  await answer(host, true);
  await host.waitForSelector('.gp-solo .q-overlay[hidden]', { state: 'attached', timeout: 8000 });
  await host.waitForTimeout(1500);
  await host.screenshot({ path: `${SHOTS}/solo-grandprix.png` });
  await host.evaluate(() => window.__quickzyGPSolo.finish());
  await host.waitForSelector('.gp-results li', { timeout: 8000 }).catch(() => fail('solo grand prix: no podium at the end'));
  await host.screenshot({ path: `${SHOTS}/solo-grandprix-end.png` });
  await host.click('button:has-text("See my results")');
  await host.waitForSelector('.big-score');
  await host.click('button:has-text("Other games")');
  // every other game alone, against four computer players
  for (const mode of ['robotrun', 'obby', 'train', 'skyrace', 'pizza', 'snowball', 'lasertag', 'treasure', 'candy']) {
    say(`solo ${mode}: play against computer players`);
    await host.click(`.solo-game[data-mode="${mode}"]`);
    await host.waitForSelector('.solo-arcade .solo-rivals span >> nth=3', { timeout: 15000 });
    await host.waitForSelector('.solo-arcade .hud', { timeout: 15000 }).catch(() => fail(`solo ${mode}: the game did not start`));
    await host.waitForTimeout(1200);
    await host.evaluate(() => { if (window.__quickzyAsk) window.__quickzyAsk(); });
    await host.waitForSelector('.solo-arcade .q-overlay:not([hidden]) .pad', { timeout: 8000 });
    await answer(host, true);
    await host.waitForSelector('.solo-arcade .q-overlay[hidden]', { state: 'attached', timeout: 10000 }).catch(() => fail(`solo ${mode}: the answer was not marked`));
    await host.waitForFunction(() => /\/5$/.test(document.querySelector('.hud-rank b')?.textContent || ''), null, { timeout: 5000 })
      .catch(() => fail(`solo ${mode}: the rank should count 5 players`));
    await host.waitForTimeout(2500);
    await host.screenshot({ path: `${SHOTS}/solo-${mode}.png` });
    await host.evaluate(() => window.__quickzySoloEnd());
    await host.waitForFunction(() => document.querySelectorAll('.solo-podium .gp-results li').length === 5, null, { timeout: 8000 })
      .catch(() => fail(`solo ${mode}: the results should list you and 4 rivals`));
    await host.click('button:has-text("See my results")');
    await host.waitForSelector('.big-score');
    await host.click('button:has-text("Other games")');
  }
  say('solo Boss Battle: the boss and your hearts show; three misses end it');
  await host.click('.solo-mode:has-text("Boss Battle")');
  await host.waitForSelector('.boss-badge .boss-hp', { timeout: 8000 }).catch(() => fail('Boss Battle: the boss bar should show'));
  for (let i = 0; i < 40 && !(await host.$('.big-score')); i++) {
    if (await host.$('.solo-q .pad')) { await answer(host, false).catch(() => {}); }
    await host.waitForTimeout(500);
  }
  await host.waitForSelector('.big-score', { timeout: 20000 }).catch(() => fail('Boss Battle: running out of hearts should end the game'));
  await host.click('button:has-text("Other games")');
  say('solo Tournament: three games, cup points, a final place');
  await host.click('.solo-mode:has-text("Tournament")');
  for (let g = 0; g < 3; g++) {
    await host.waitForSelector('.cup-go', { timeout: 10000 }).catch(() => fail(`Tournament: game ${g + 1} should be offered`));
    if (g) await host.waitForFunction(() => document.querySelectorAll('.cup-table li').length === 5).catch(() => fail('Tournament: the cup table should list 5 players'));
    await host.click('.cup-go');
    await host.waitForSelector('.solo-arcade .hud', { timeout: 15000 });
    await host.waitForTimeout(1200);
    await host.evaluate(() => window.__quickzySoloEnd());
    await host.click('button:has-text("See my results")');
  }
  await host.waitForSelector('.pill:has-text("in the Tournament")', { timeout: 8000 }).catch(() => fail('Tournament: the result should give your cup place'));
  say('Activities: eight games, each plays and scores');
  await host.goto(`${BASE}/activities`);
  await host.waitForFunction(() => document.querySelectorAll('.act-card').length === 8).catch(() => fail('Activities: there should be 8'));
  await host.click('.act-card[data-act="math"]');
  await host.waitForSelector('.act-opt[data-right="true"]', { timeout: 6000 });
  for (let i = 0; i < 3; i++) await host.click('.act-opt[data-right="true"]');
  await host.waitForFunction(() => document.querySelector('.act-score b')?.textContent !== '0').catch(() => fail('Math Blitz: right answers should score'));
  await host.evaluate(() => window.__quickzyActEnd());
  await host.waitForSelector('.act-result .big-score');
  await host.click('button:has-text("All activities")');
  for (const id of ['memory', 'scramble', 'tap', 'echo', 'clash', 'higher', 'rain']) {
    await host.click(`.act-card[data-act="${id}"]`);
    await host.waitForSelector('.act-stage', { timeout: 6000 }).catch(() => fail(`Activities: ${id} did not start`));
    await host.waitForTimeout(400);
    await host.evaluate(() => window.__quickzyActEnd());
    await host.waitForSelector('.act-result .big-score', { timeout: 5000 }).catch(() => fail(`Activities: ${id} did not end`));
    await host.click('button:has-text("All activities")');
  }
  await host.waitForSelector('.act-best', { timeout: 5000 });
  await host.screenshot({ path: `${SHOTS}/activities.png`, fullPage: true });
  await setPro(false);
  // the test site's pretend checkout: a declined card, then a good one, then stop
  await host.goto(`${BASE}/pro`);
  await host.click('button:has-text("Start my free week")');
  await host.fill('.fc input[aria-label="Card number"]', '4000 0000 0000 0002');
  await host.click('.fc button:has-text("Pay")');
  await host.waitForSelector('.fc-msg.is-bad:has-text("declined")', { timeout: 8000 }).catch(() => fail('fake checkout: the declined card should be declined'));
  await host.fill('.fc input[aria-label="Card number"]', '4242 4242 4242 4242');
  await host.click('.fc button:has-text("Try again")');
  await host.waitForSelector('.letter', { timeout: 10000 }).catch(() => fail('fake checkout: paying should show the Pro letter'));
  await host.screenshot({ path: `${SHOTS}/fake-checkout-letter.png` });
  await host.click('.letter button:has-text("Thank you")');
  await host.waitForSelector('button:has-text("Stop test Pro")', { timeout: 10000 }).catch(() => fail('fake checkout: test Pro should be on'));
  await host.click('button:has-text("Stop test Pro")');
  await host.waitForSelector('button:has-text("Start my free week")', { timeout: 10000 });
  await host.goto(`${BASE}/practice/${quizId}`);
  await host.waitForSelector('.solo-modes');
  await host.waitForSelector('.solo-modes');
  await host.click('.solo-mode:has-text("Classic")');
  for (let i = 0; i < 12; i++) {
    const next = await Promise.race([
      host.waitForSelector('.solo-q .pad', { timeout: 15000 }).then(() => 'q'),
      host.waitForSelector('.big-score', { timeout: 15000 }).then(() => 'end'),
    ]);
    if (next === 'end') break;
    if (i === 0) await host.screenshot({ path: `${SHOTS}/solo-question.png` });
    await answer(host, true);
    await host.waitForSelector('.play-screen.is-verdict');
    await host.click('.play-screen button:has-text("Next")');
  }
  await host.waitForSelector('.big-score');
  await host.waitForSelector('.review li');
  await host.screenshot({ path: `${SHOTS}/solo-end.png`, fullPage: true });

  say('test site: one-tap test login, and the same test player the next time');
  {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 800 }, bypassCSP: true });
    const tp = await ctx.newPage();
    await ctx.addInitScript(() => localStorage.setItem('quickzy.test.testLogin', '1'));
    await tp.goto(`${BASE}/login`);
    await tp.click('button:has-text("Sign in as a test player")');
    await tp.waitForURL(/\/library/, { timeout: 20000 }).catch(() => fail('test login: should land on My quizzes'));
    const first = await tp.evaluate(() => window.__quickzy.session.me().uid);
    const name = await tp.evaluate(() => (window.__quickzy.session.myProfile() || {}).displayName);
    if (!/^Test Player /.test(name || '')) fail(`test login: the name should be Test Player, not ${name}`);
    await tp.evaluate(() => window.__quickzy.net.auth.signOut());
    await tp.goto(`${BASE}/login`);
    await tp.click('button:has-text("Sign in as a test player")');
    await tp.waitForURL(/\/library/, { timeout: 20000 });
    const again = await tp.evaluate(() => window.__quickzy.session.me().uid);
    if (again !== first) fail('test login: the second tap should sign back into the same test player');
    await ctx.close();
  }

  say('quickzy app: the quiz just played is saved, and plays with no servers');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, bypassCSP: true });
    const app = await ctx.newPage();
    watchApp(app);
    // copy this device's saved quizzes into the new phone, then cut it off from every server
    const saved = await host.evaluate(() => localStorage.getItem('quickzy.offline'));
    await ctx.addInitScript((v) => localStorage.setItem('quickzy.offline', v), saved);
    await app.route('**/__dev/**', (r) => r.abort());
    await app.route('https://www.gstatic.com/**', (r) => r.abort());
    await app.goto(`${BASE}/app`);
    await app.waitForSelector('.app-tabs button.is-on:has-text("Your quizzes")');
    await app.waitForSelector('.app-tile');
    await app.screenshot({ path: `${SHOTS}/app-home.png` });
    // the official library ships inside the app
    await app.click('.app-tabs button:has-text("Quickzy library")');
    await app.fill('.app-search', 'capitals');
    await app.click('.app-tile:has-text("World Capitals")');
    await app.click('.solo-mode:has-text("Flashcards")');
    await app.waitForSelector('.fc-card');
    await app.goto(`${BASE}/app`);
    // the quiz played above: a whole game, marked on the phone
    await app.click('.app-tile >> nth=0');
    await app.waitForSelector('.solo-mode:has-text("Speed Run")');
    await app.screenshot({ path: `${SHOTS}/app-modes.png` });
    await app.click('.solo-mode:has-text("Classic")');
    for (let i = 0; i < 14; i++) {
      const next = await Promise.race([
        app.waitForSelector('.solo-q .pad', { timeout: 15000 }).then(() => 'q'),
        app.waitForSelector('.big-score', { timeout: 15000 }).then(() => 'end'),
      ]);
      if (next === 'end') break;
      await answer(app, true);
      await app.waitForSelector('.play-screen.is-verdict');
      await app.click('.play-screen button:has-text("Next")');
    }
    await app.waitForSelector('.big-score');
    await app.waitForSelector('text=Played in the Quickzy app');
    await app.screenshot({ path: `${SHOTS}/app-end.png` });
    await ctx.close();
  }

  say('blooks: open boxes with starting coins');
  // a game's coins first, so there are enough for five packs in one go
  await host.evaluate(async () => {
    const p = await import('/src/services/progress.js');
    await p.claimGame('test:0', { s: 20000, c: 10, r: 1 }, 5);
  });
  await host.goto(`${BASE}/blooks`);
  await host.waitForSelector('.level-badge');
  // starting coins plus the solo reward: open boxes until the coins run out
  const boxCard = host.locator('.box-card:has-text("Quickzy Box")');
  const boxBtn = boxCard.locator('button.box-open');
  let opened = 0;
  // several packs in one go when there are enough coins: every card, then all of them together
  await host.screenshot({ path: `${SHOTS}/box-shop.png`, fullPage: true });
  if (!(await boxCard.locator('.pk-n:text-is("×5")').isDisabled())) {
    await boxCard.locator('.pk-n:text-is("×5")').click();
    await boxBtn.click();
    await host.click('.pk-pack');
    await host.waitForSelector('.pk-card', { timeout: 15000 });
    await host.screenshot({ path: `${SHOTS}/box-reveal.png` });
    await host.click('.pk-foot button:has-text("Next")');
    await host.click('.pk-skip');
    await host.waitForSelector('.pk-grid .bcard >> nth=4', { timeout: 20000 });
    await host.waitForTimeout(900);
    await host.screenshot({ path: `${SHOTS}/box-summary.png` });
    await host.click('.pk-again button:has-text("Done")');
    await host.waitForSelector('.pk-root', { state: 'detached' });
    opened += 5;
  }
  while (!(await boxBtn.isDisabled()) && opened < 40) {
    const one = boxCard.locator('.pk-n:text-is("×1")');
    if ((await one.getAttribute('aria-pressed')) !== 'true') await one.click();
    await boxBtn.click();
    await host.click('.pk-pack');
    await host.waitForSelector('.pk-grid .bcard', { timeout: 20000 });
    await host.click('.pk-again button:has-text("Done")');
    await host.waitForSelector('.pk-root', { state: 'detached' });
    opened++;
  }
  if (opened < 2) fail(`only ${opened} boxes opened`);
  if (!(await boxBtn.isDisabled())) fail('should be out of coins');

  say('blooks: a game reward levels you up and opens a custom slot');
  await host.evaluate(async () => {
    const p = await import('/src/services/progress.js');
    await p.claimGame('test:1', { s: 20000, c: 10, r: 1 }, 5);
  });
  await host.goto(`${BASE}/blooks`);
  // solo play above earned XP too, so the level is at least 3
  await host.waitForFunction(() => Number(document.querySelector('.level-badge b')?.textContent) >= 3);
  await host.click('.bk-tabs button:has-text("Collection")');
  await host.waitForSelector('.set-panel');
  await host.click('.bk-filters .chip:has-text("Legendary")');
  await host.waitForSelector('.set-panel');
  await host.click('.bk-tabs button:has-text("Custom")');
  await host.click('button.bcard.is-slot');
  await host.click('.modal .part-btn:has-text("happy")');
  await host.locator('.modal .part-btn').first().click();
  await host.click('.modal button:has-text("Save blook")');
  await host.waitForSelector('text=Custom blook saved');
  await host.screenshot({ path: `${SHOTS}/blooks-page.png`, fullPage: true });
  await host.click('.card-grid .stack button:has-text("Use")');
  await host.waitForSelector('text=is now your blook');

  say('change password, sign out, sign back in');
  await host.goto(`${BASE}/settings#account`);
  await host.click('#set-account-password button:has-text("Change")');
  const pws = host.locator('.modal input[type=password]');
  await pws.nth(0).fill('Correct-Horse-9');
  await pws.nth(1).fill('Battery-Staple-42');
  await host.click('.modal button:has-text("Change password")');
  await host.waitForSelector('text=Password changed');
  await host.click('#set-account-password button:has-text("Sign out")');
  await host.waitForURL(`${BASE}/`);
  await host.goto(`${BASE}/login`);
  await host.fill('input[type=email]', 'host@example.com');
  await host.fill('input[type=password]', 'Correct-Horse-9');
  await host.click('form button[type=submit]');
  await host.waitForSelector('text=That email or password is not right.');
  await host.fill('input[type=password]', 'Battery-Staple-42');
  await host.click('form button[type=submit]');
  await host.waitForURL(/\/library/);

  say('security: turn on 2-step verification, then sign in with a code');
  await host.goto(`${BASE}/settings#security`);
  await host.click('#set-security button:has-text("Turn on")');
  await host.locator('.modal input[type=password]').fill('Battery-Staple-42');
  await host.click('.modal button:has-text("Continue")');
  await host.waitForSelector('.tfa-key');
  const key = (await host.locator('.tfa-key').innerText()).replace(/\s/g, '');
  await host.screenshot({ path: `${SHOTS}/two-step-setup.png` });
  await host.fill('.modal .code-input', '000000');
  await host.click('.modal button:has-text("Turn on")');
  await host.waitForSelector('.modal .error-text:has-text("code")');
  await host.fill('.modal .code-input', totpNow(key));
  await host.click('.modal button:has-text("Turn on")');
  await host.waitForSelector('text=2-step verification is on');
  await host.waitForSelector('#set-security .pill:has-text("On")');
  await host.click('.set-tab[data-for="account"]');
  await host.click('#set-account-password button:has-text("Sign out")');
  await host.waitForURL(`${BASE}/`);
  await host.goto(`${BASE}/login`);
  await host.fill('input[type=email]', 'host@example.com');
  await host.fill('input[type=password]', 'Battery-Staple-42');
  await host.click('form button[type=submit]');
  await host.waitForSelector('.modal .code-input');
  await host.screenshot({ path: `${SHOTS}/two-step-code.png` });
  await host.fill('.modal .code-input', totpNow(key));
  await host.waitForURL(/\/library/);

  say('password reset email');
  const other = await newPage('reset');
  await other.goto(`${BASE}/reset`);
  await other.fill('input[type=email]', 'host@example.com');
  await other.click('button:has-text("Send reset link")');
  await other.waitForSelector('text=Check your inbox');
  await other.context().close();

  say('delete the account and everything in it');
  const key2 = key;
  await host.goto(`${BASE}/settings#account`);
  await host.click('#set-delete-account button:has-text("Delete")');
  await host.locator('.modal input[type=password]').fill('Battery-Staple-42');
  await host.locator('.modal input[placeholder="DELETE"]').fill('DELETE');
  await host.click('.modal button:has-text("Delete everything")');
  // 2-step is on: the code is asked for first
  await host.waitForSelector('.modal .code-input');
  await host.locator('.modal .code-input').last().fill(totpNow(key2));
  await host.waitForSelector('text=Your account was deleted');
  await host.goto(`${BASE}/u/quizmaster`);
  await host.waitForSelector('text=Nothing here');
  await host.goto(`${BASE}/discover`);
  await host.waitForSelector('text=No quizzes yet');
}

await browser.close();
if (errors.length) {
  console.log(`\n${errors.length} page error(s):\n${[...new Set(errors)].join('\n')}`);
  process.exit(1);
}
console.log('\nall good');
