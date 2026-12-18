// home.js — the front door: join a game, or make one.

import { wildOpen, wildDaysLeft } from '../game/wildrails/data.js';
import { h, fill, svg } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { blook } from '../ui/blooks.js';
import { scanForPin } from '../ui/qr.js';
import { navigate } from '../router.js';
import { proOpen } from '../services/plan.js';
import { MODES, modeScene } from '../game/modes/index.js';
import { signedIn } from '../services/session.js';
import { popularQuizzes, quizzesBy, badgeOf } from '../services/quizzes.js';
import { OFFICIAL_UID } from '../config.js';
import { quizCard, cover, authorLine } from './parts.js';
import { ACTIVITIES, dailyFor, liveStreak, dayKey } from '../game/activities.js';
import { LEVELS } from '../game/lang-data.js';
import { library } from '../services/offline.js';

export function joinBox() {
  const pin = h('input', {
    class: 'input input-xl', inputmode: 'numeric', autocomplete: 'off', maxlength: 6,
    placeholder: 'Game PIN', 'aria-label': 'Game PIN',
  });
  const go = h('button', { class: 'btn btn-main btn-lg btn-block' }, 'Enter');
  const submit = () => {
    const v = pin.value.replace(/\D/g, '');
    if (v.length !== 6) { pin.classList.add('is-bad'); pin.focus(); return; }
    navigate(`/join/${v}`);
  };
  pin.addEventListener('input', () => {
    pin.value = pin.value.replace(/\D/g, '').slice(0, 6);
    pin.classList.remove('is-bad');
  });
  pin.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  go.addEventListener('click', submit);
  return h('div', { class: 'join-box' },
    h('h2', {}, 'Join a game'),
    pin,
    go,
    h('button', { class: 'btn btn-block', onclick: async () => { const p = await scanForPin(); if (p) navigate(`/join/${p}`); } },
      icon('camera'), 'Scan a QR code'),
  );
}

/** On the 12-column game grid: how wide (6 or 12) card i is stretched so the last row has no hole. */
function mosaicWide(i) {
  const small = MODES.length - 1;          // the first card is big: it takes the room of 4 small ones
  const left = small % 4;                  // small cards on the last row
  const k = i - (MODES.length - left);     // this card's place on that row, if it is on it
  if (i === 0 || !left || k < 0) return 0;
  if (left === 1) return 12;
  if (left === 2) return 6;
  return k === left - 1 ? 6 : 0;           // three: 3 + 3 + 6
}

export default async function Home() {
  const popular = h('div', { class: 'grid' });
  popularQuizzes(8).then((list) => {
    if (!list.length) {
      popular.replaceWith(h('div', { class: 'card flat empty' },
        h('h3', {}, 'No public quizzes yet'),
        h('p', {}, 'Be the first: make one and publish it.'),
        h('a', { class: 'btn btn-main', href: signedIn() ? '/create' : '/signup' }, 'Make a quiz')));
      return;
    }
    popular.append(...list.map(quizCard));
  }).catch(() => popular.replaceWith(h('p', { class: 'muted' }, 'Quizzes could not be loaded right now.')));

  // one official quiz a day, the same for everyone that day
  const daily = h('div');
  const inviteSlot = h('div');
  const classSlot = h('div');
  if (signedIn()) import('../services/classes.js').then((c) => classesCard(c)).then((el) => { if (el) fill(classSlot, el); }).catch(() => {});
  const installSlot = h('div');
  import('../ui/install.js').then((m) => {
    const draw = () => fill(installSlot, m.canInstall() ? h('div', { class: 'install-card' },
      icon('download', { size: 22 }), h('div', { class: 'grow' }, h('b', {}, 'Quickzy for Windows'), h('small', {}, 'Live games when you are online. Quizzes, games and Languages when you are not. Free.')),
      h('a', { class: 'btn btn-main btn-sm', href: '/app' }, 'Get it')) : null);
    draw(); m.onInstallChange(draw);
  }).catch(() => {});
  import('../services/invite.js').then((m) => fill(inviteSlot, m.inviteLinkCard())).catch(() => {});
  quizzesBy(OFFICIAL_UID).then((list) => {
    if (!list.length) return;
    const day = Math.floor(Date.now() / 86400000);
    const q = [...list].sort((a, b) => a.id.localeCompare(b.id))[day % list.length];
    const c = cover(q);
    c.classList.add('daily-cover');
    fill(daily, h('section', { class: 'hx-daily hx-reveal' },
      h('div', { class: 'hx-daily-art' }, c),
      h('div', { class: 'hx-daily-copy' },
        h('span', { class: 'hx-kicker' }, h('i', { style: { background: 'var(--zing)' } }), 'Quiz of the day'),
        h('h2', {}, q.title),
        q.description ? h('p', {}, q.description) : null,
        authorLine(q, { size: 24 }),
        h('div', { class: 'row' },
          h('a', { class: 'btn btn-main', href: `/practice/${q.id}` }, icon('play', { size: 18 }), 'Play now'),
          h('a', { class: 'btn', href: `/host/${q.id}` }, icon('users', { size: 18 }), 'Host it')))));
  }).catch(() => {});

  // sections slide in as they scroll into view
  setTimeout(() => {
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    }), { threshold: 0.08 }) : null;
    document.querySelectorAll('.hx-reveal').forEach((el) => (io ? io.observe(el) : el.classList.add('is-in')));
  }, 0);

  const me = signedIn();
  const newest = MODES.find((m) => m.isNew && m.id === 'snowball') || MODES.find((m) => m.isNew);

  return h('div', { class: 'page wide hx' },
    me ? dashboard() : h('section', { class: 'hx-hero' },
      floaters(),
      newest ? h('a', { class: 'hx-news', href: '/discover' }, h('b', {}, 'New'), `${newest.name} is here`, icon('arrowRight', { size: 15 })) : null,
      h('h1', { class: 'hx-title' }, 'Turn any quiz into a ', h('span', { class: 'hx-mark' }, 'game'), ' the whole room plays.'),
      h('p', { class: 'hx-lede' }, 'Write your questions. Quickzy turns them into a race, a snowball fight or a Grand Prix on the big screen, and everyone joins from their phone with a PIN.'),
      ticket(),
      h('div', { class: 'hx-or' },
        h('a', { class: 'btn btn-dark btn-lg', href: '/signup' }, 'Create a free quiz', icon('arrowRight', { size: 18 })),
        h('a', { class: 'btn btn-lg', href: '/discover' }, 'Browse quizzes')),
      h('ul', { class: 'hx-proof' },
        h('li', {}, h('b', {}, String(MODES.length)), 'game modes'),
        h('li', {}, h('b', {}, '40'), 'players free'),
        h('li', {}, h('b', {}, '0'), 'ads, ever'))),

    daily,
    classSlot,

    h('section', { class: 'hx-modes hx-reveal' },
      h('header', { class: 'hx-head' },
        h('span', { class: 'hx-kicker' }, h('i'), 'Game modes'),
        h('h2', {}, 'One quiz. ', h('span', { class: 'hx-soft' }, `${MODES.length} ways to play it.`))),
      h('div', { class: 'hx-mosaic' },
        ...MODES.map((m, i) => h(me ? 'a' : 'div', { class: `hx-mode${i === 0 ? ' hx-mode-0' : ''}${mosaicWide(i) ? ` hx-mode-w${mosaicWide(i)}` : ''}`, style: { '--bg': m.bg }, ...(me ? { href: '/library' } : {}) },
          modeScene(m.id),
          h('span', { class: 'hx-mode-tag' }, m.isNew ? 'New' : m.proOnly ? 'Pro' : m.kind === 'paced' ? 'Live' : 'Arcade'),
          h('b', {}, m.name),
          h('small', {}, m.tagline))))),

    h('section', { class: 'hx-how hx-reveal' },
      h('div', { class: 'hx-how-copy' },
        h('span', { class: 'hx-kicker' }, h('i', { style: { background: 'var(--mint)' } }), 'How it works'),
        h('h2', {}, 'From questions to cheering in three minutes.'),
        h('ol', { class: 'hx-steps' },
          ...[['Write it', 'Type questions, add pictures and videos, or import a list.'],
            ['Share the PIN', 'It goes up on the big screen. Phones join in seconds: no app, no account.'],
            ['Play it as a game', 'Every right answer powers you up. The leaderboard does the rest.']]
            .map(([t, d], i) => h('li', {}, h('span', { class: 'hx-step-n' }, String(i + 1)), h('div', {}, h('b', {}, t), h('p', {}, d)))))),
      h('div', { class: 'hx-how-demo' }, liveDemo())),

    h('section', { class: 'hx-features hx-reveal' },
      ...[
        ['/languages', 'globe', '#16c39a', 'Languages of the World', 'Say hello in 14 languages: 16 levels of quick games. New!'],
        [signedIn() || !proOpen() ? '/present' : '/pro', 'chart', '#ff5d5d', 'Slides that ask back', 'Teach with slides and drop a live question in the middle.'],
        ['/activities', 'bolt', '#ff8a2a', 'Activities', 'Math Blitz, Memory Match, Word Rain and more, plus a daily challenge. New!'],
        ['/teachers', 'check', '#3d8bff', 'Safe for schools', 'No ads, no chat. Players only see names and scores.'],
      ].map(([href, ic, col, t, d]) => h('a', { class: 'hx-feature', href, style: { '--c': col } },
        h('span', { class: 'hx-feature-ic' }, icon(ic, { size: 22 })), h('b', {}, t), h('p', {}, d),
        h('span', { class: 'hx-feature-go' }, icon('arrowRight', { size: 16 }))))),

    installSlot,
    inviteSlot,

    h('section', { class: 'hx-popular hx-reveal' },
      h('header', { class: 'hx-head hx-head-row' },
        h('div', {}, h('span', { class: 'hx-kicker' }, h('i', { style: { background: 'var(--coral)' } }), 'Popular'), h('h2', {}, 'What everyone is playing')),
        h('a', { href: '/discover', class: 'btn btn-sm' }, 'See all', icon('arrowRight', { size: 16 }))),
      popular),

    me ? null : h('section', { class: 'hx-cta hx-reveal' },
      h('h2', {}, 'Your next lesson could be a Grand Prix.'),
      h('p', {}, 'Free forever for up to 40 players. No credit card.'),
      h('div', { class: 'row', style: { justifyContent: 'center' } },
        h('a', { class: 'btn btn-main btn-lg', href: '/signup' }, 'Get started free'),
        h('a', { class: 'btn btn-lg hx-cta-ghost', href: '/join' }, 'I have a PIN'))),

    h('footer', { class: 'site-foot hx-foot' },
      h('div', { class: 'hx-foot-top' },
        h('div', { class: 'hx-foot-brand' }, h('span', { class: 'logo-word' }, 'Quick', h('em', {}, 'zy')), h('p', {}, 'Quiz games for classrooms and friends.')),
        h('nav', {},
          h('div', {}, h('small', {}, 'Play'), h('a', { href: '/join' }, 'Join a game'), h('a', { href: '/discover' }, 'Discover'), h('a', { href: '/blooks' }, 'Blooks')),
          h('div', {}, h('small', {}, 'Make'), h('a', { href: me ? '/new' : '/signup' }, 'Create a quiz'), h('a', { href: '/teachers' }, 'For teachers'), proOpen() ? h('a', { href: '/pro' }, 'Pro') : h('a', { href: '/channels' }, 'Channels')),
          h('div', {}, h('small', {}, 'Quickzy'), h('a', { href: '/app' }, 'Windows app'), h('a', { href: '/terms' }, 'Terms'), h('a', { href: '/privacy' }, 'Privacy'),
            h('a', { href: '#feedback', onclick: (e) => { e.preventDefault(); import('../services/feedback.js').then((m) => m.openFeedback()); } }, 'Send feedback')))),
      h('small', {}, `© ${new Date().getFullYear()} Quickzy. All rights reserved.`)),
  );
}

/** The PIN, front and centre: a wide ticket you type into. */
function ticket() {
  const pin = h('input', { class: 'hx-ticket-input', inputmode: 'numeric', autocomplete: 'off', maxlength: 6, placeholder: 'Enter PIN', 'aria-label': 'Game PIN' });
  const submit = () => {
    const v = pin.value.replace(/\D/g, '');
    if (v.length !== 6) { pin.classList.add('is-bad'); pin.focus(); return; }
    navigate(`/join/${v}`);
  };
  pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 6); pin.classList.remove('is-bad'); });
  pin.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  return h('div', { class: 'hx-ticket' },
    h('label', { class: 'hx-ticket-label' }, h('small', {}, 'Got a game PIN?'), pin),
    h('button', { class: 'hx-ticket-scan', title: 'Scan a QR code', 'aria-label': 'Scan a QR code', onclick: async () => { const p = await scanForPin(); if (p) navigate(`/join/${p}`); } }, icon('camera', { size: 20 })),
    h('button', { class: 'btn btn-main btn-lg hx-ticket-go', onclick: submit }, 'Join', icon('arrowRight', { size: 18 })));
}

/** The four answer shapes and a few blooks, drifting around the headline. */
function floaters() {
  const kinds = ['tri', 'dia', 'circ', 'sq'];
  return h('div', { class: 'hx-floaters', 'aria-hidden': 'true' },
    ...kinds.map((k, i) => h('span', { class: `hx-float hx-float-${i} hm-ans-${i}` }, shape(k))),
    ...['dragon', 'unicorn', 'astronaut'].map((b, i) => h('span', { class: `hx-float hx-fb hx-fb-${i}` }, blook(b, 64))));
}

/** Signed in: your desk. Who you are, then the things you came to do. */
function dashboard() {
  const slot = h('section', { class: 'hx-desk' },
    h('div', { class: 'hx-desk-hello' }, h('small', {}, greet()), h('h1', {}, 'Ready to play?')),
    deskTiles(null));
  Promise.all([import('../services/session.js'), import('../services/progress.js'), import('../ui/badges.js'), import('../config.js')])
    .then(async ([s, pr, bd, cfg]) => {
      const p = await s.whenProfile();
      if (!p) return;
      const uid = s.me().uid;
      const li = pr.levelInfo(p.xp || 0);
      const kind = await badgeOf(uid).catch(() => cfg.BADGES[uid] || '');
      const streak = Number(p.streak) || 0;
      fill(slot,
        h('div', { class: 'hx-desk-hello' },
          h('a', { class: 'hx-desk-blook', href: `/u/${p.username}`, 'aria-label': 'Your profile' }, blook(p.blook, 88)),
          h('div', { class: 'grow' },
            h('small', {}, greet()),
            h('h1', {}, p.displayName, kind ? bd.nameBadges(kind) : null),
            h('div', { class: 'hx-level', title: `${li.into} / ${li.need} XP to level ${li.level + 1}` },
              h('b', {}, `Level ${li.level}`), h('span', { class: 'hx-level-bar' }, h('i', { style: { width: `${Math.round(li.frac * 100)}%` } })),
              h('small', {}, li.need ? `${li.need - li.into} XP to level ${li.level + 1}` : 'Max level'))),
          h('div', { class: 'hx-stats' },
            h('a', { class: 'hx-stat', href: '/blooks' }, h('span', {}, '\u{1FA99}'), h('b', {}, String(p.coins || 0)), h('small', {}, 'coins')),
            h('div', { class: 'hx-stat' }, h('span', {}, '\u{1F525}'), h('b', {}, String(streak)), h('small', {}, 'day streak')),
            h('a', { class: 'hx-stat', href: '/blooks' }, h('span', {}, '⭐'), h('b', {}, String(Object.keys(p.owned || {}).length)), h('small', {}, 'blooks')))),
        deskTiles(p),
        playToday());
    }).catch(() => {});
  return slot;
}

function deskTiles(p) {
  return h('div', { class: 'hx-tiles' },
    h('div', { class: 'hx-tile hx-tile-join' },
      h('span', { class: 'hx-tile-ic' }, icon('play', { size: 22 })),
      h('b', {}, 'Join a game'), h('p', {}, 'Type the PIN from the big screen.'),
      ticket()),
    h('a', { class: 'hx-tile hx-tile-make', href: '/new' },
      h('span', { class: 'hx-tile-ic' }, icon('plus', { size: 22 })),
      h('b', {}, 'Create a quiz'), h('p', {}, 'Questions, pictures, video. Then host it as any game.'),
      h('span', { class: 'hx-tile-go' }, icon('arrowRight', { size: 18 }))),
    h('a', { class: 'hx-tile hx-tile-lib', href: '/library' },
      h('span', { class: 'hx-tile-ic' }, icon('list', { size: 22 })),
      h('b', {}, 'My quizzes'), h('p', {}, 'Host, edit and see your game reports.'),
      h('span', { class: 'hx-tile-go' }, icon('arrowRight', { size: 18 }))),
    h('a', { class: 'hx-tile hx-tile-box', href: '/blooks' },
      h('span', { class: 'hx-tile-ic' }, icon('star', { size: 22 })),
      h('b', {}, 'Open a box'), h('p', {}, p ? `You have ${p.coins || 0} coins to spend.` : 'Spend your coins on new blooks.'),
      h('span', { class: 'hx-tile-go' }, icon('arrowRight', { size: 18 }))));
}
/** Something fun to do right now: the daily challenge, Languages, a surprise quiz. */
function playToday() {
  let acts = {}; let langs = [];
  try { acts = JSON.parse(localStorage.getItem('quickzy.acts') || '{}'); } catch { /* none yet */ }
  try { langs = JSON.parse(localStorage.getItem('quickzy.lang') || '{}').stars || []; } catch { /* none yet */ }
  const d = dailyFor(); const a = ACTIVITIES.find((x) => x.id === d.id);
  const done = (acts.daily || {}).last === dayKey();
  const streak = liveStreak(acts.daily || {});
  const stars = langs.reduce((n, x) => n + (x || 0), 0);
  const surprise = async (e) => {
    e.preventDefault();
    const lib = await library().catch(() => []);
    if (!lib.length) { navigate('/discover'); return; }
    navigate(`/app/play/${encodeURIComponent(lib[Math.floor(Math.random() * lib.length)].quiz.id)}`);
  };
  return h('section', { class: 'hx-today' },
    wildOpen() ? h('a', { class: 'wr-banner', href: '/wildrails' },
      h('span', { class: 'wr-banner-moon' }), h('span', { class: 'wr-banner-train' }, '🚂'),
      h('span', { class: 'grow' }, h('small', {}, `Quickzy 1.5 event, ${wildDaysLeft()} days left`), h('b', {}, 'WILD RAILS'),
        h('span', {}, 'Ride 60 km through zombie country and defeat the Werewolf Baron. Win 1,000 coins and a badge.')),
      h('span', { class: 'wr-banner-go' }, 'Ride', icon('arrowRight', { size: 16 }))) : null,
    h('h2', { class: 'hm-h2' }, 'Play today'),
    h('div', { class: 'hx-today-row' },
      h('a', { class: `hx-today-card is-daily${done ? ' is-done' : ''}`, href: '/activities', style: { '--c': a.col } },
        h('span', { class: 'hx-today-ic' }, a.emoji),
        h('span', { class: 'grow' }, h('small', {}, done ? 'Daily challenge done ✓' : 'Daily challenge'), h('b', {}, `${a.name}: score ${d.target.toLocaleString()}`),
          h('span', {}, streak ? `🔥 ${streak}-day streak` : 'Start a streak today'))),
      h('a', { class: 'hx-today-card is-lang', href: '/languages' },
        h('span', { class: 'hx-today-ic' }, '🌍'),
        h('span', { class: 'grow' }, h('small', {}, 'Languages of the World'), h('b', {}, stars ? `⭐ ${stars} of ${LEVELS.length * 3} stars` : 'Say hello in 14 languages'),
          h('span', {}, stars ? 'Keep going around the world' : '16 short levels'))),
      h('a', { class: 'hx-today-card is-surprise', href: '/discover', onclick: surprise },
        h('span', { class: 'hx-today-ic' }, '🎲'),
        h('span', { class: 'grow' }, h('small', {}, 'Surprise me'), h('b', {}, 'A random quiz'), h('span', {}, 'Play it as any game, Boss Battle or Tournament')))));
}
const greet = () => { const hr = new Date().getHours(); return hr < 5 ? 'Up late?' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'; };

/** Classes on the home page: your classroom (teachers), or join with a code. */
async function classesCard(c) {
  if (!c.classesOpen()) return null;
  const [{ joinClassBox }, list] = await Promise.all([import('./classes.js'), c.myClasses()]);
  const teach = c.canTeach();
  const items = list.slice(0, 4).map((k) => h('a', { class: 'hm-class', href: `/class/${k.id}` }, h('b', {}, k.name), h('small', {}, c.teaches(k) ? `${(k.members || []).length} students, code ${k.code}` : k.ownerName)));
  return h('section', { class: 'hm-classes hx-reveal' },
    h('div', { class: 'hm-classes-head' },
      h('div', {}, h('span', { class: 'cl-ver' }, 'New in 1.4'), h('h2', { class: 'hm-h2' }, teach ? 'Your classroom' : 'Your classes')),
      h('a', { class: 'btn btn-sm', href: teach && !list.length ? '/classes?new=1' : '/classes' }, teach && !list.length ? 'Make a class' : 'All classes', icon('arrowRight', { size: 16 }))),
    items.length ? h('div', { class: 'hm-class-row' }, ...items) : h('p', { class: 'muted', style: { margin: 0 } }, teach ? 'Make a class and give your students its code.' : 'Got a class code from your teacher? Type it here.'),
    teach ? null : joinClassBox({ compact: true }));
}

/* ------------------------------------------------- the live game in the hero */

const SHAPES = {
  tri: 'M12 3 22 20H2Z', dia: 'M12 2 22 12 12 22 2 12Z', circ: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z', sq: 'M3 3h18v18H3Z',
};
const shape = (k) => svg('svg', { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true' }, svg('path', { d: SHAPES[k], fill: 'currentColor' }));

const DEMO = [
  { q: 'Which planet is the largest?', a: ['Mars', 'Jupiter', 'Venus', 'Earth'], right: 1 },
  { q: 'What is the capital of Kyrgyzstan?', a: ['Osh', 'Karakol', 'Bishkek', 'Naryn'], right: 2 },
  { q: 'How many legs does a spider have?', a: ['6', '10', '12', '8'], right: 3 },
];
const PLAYERS = [['Aigerim', 'fox'], ['Timur', 'robot'], ['Sofia', 'unicorn'], ['Bek', 'dragon'], ['Mira', 'penguin']];

/** A pretend game on a pretend big screen: answers arrive, the right one lights up, the scores shuffle. */
function liveDemo() {
  const qEl = h('div', { class: 'hm-q' });
  const timer = h('b', { class: 'hm-timer' });
  const count = h('small', {});
  const answers = h('div', { class: 'hm-answers' });
  const board = h('ol', { class: 'hm-board' });
  const scores = PLAYERS.map(([name, b], i) => ({ name, b, score: 2400 - i * 310 }));
  const screen = h('div', { class: 'hm-screen', 'aria-label': 'An example game', role: 'img' },
    h('div', { class: 'hm-screen-top' }, h('span', { class: 'hm-live' }, h('i'), 'LIVE'), count, h('span', { class: 'hm-pinbadge' }, 'PIN 482 913'), timer),
    qEl, answers, board);
  let round = 0;
  const kinds = ['tri', 'dia', 'circ', 'sq'];
  const run = () => {
    if (!screen.isConnected && round > 0) return;
    const d = DEMO[round % DEMO.length];
    count.textContent = `Question ${(round % DEMO.length) + 1} of 10`;
    qEl.textContent = d.q;
    screen.classList.remove('is-reveal', 'is-board');
    const votes = [0, 0, 0, 0];
    const tiles = [];
    const bars = d.a.map((text, i) => {
      const fillEl = h('i');
      const n = h('em', {}, '0');
      tiles.push(h('div', { class: `hm-ans hm-ans-${i}${i === d.right ? ' is-right' : ''}` }, h('span', { class: 'hm-shape' }, shape(kinds[i])), h('span', { class: 'hm-ans-t' }, text), n, fillEl));
      return { fillEl, n };
    });
    fill(answers, ...tiles);
    let t = 8;
    timer.textContent = String(t);
    const tick = setInterval(() => {
      if (!screen.isConnected) { clearInterval(tick); return; }
      // answers trickle in, mostly right
      for (let k = 0; k < 2; k++) { const pick = Math.random() < 0.55 ? d.right : Math.floor(Math.random() * 4); votes[pick] += 1; }
      const total = votes.reduce((x, y) => x + y, 0);
      votes.forEach((v, i) => { bars[i].n.textContent = String(v); bars[i].fillEl.style.width = `${(v / total) * 100}%`; });
      t -= 1; timer.textContent = String(Math.max(0, t));
      if (t <= 0) {
        clearInterval(tick);
        screen.classList.add('is-reveal');
        setTimeout(() => {
          scores.forEach((p) => { p.score += Math.random() < 0.7 ? 600 + Math.floor(Math.random() * 400) : 0; });
          scores.sort((x, y) => y.score - x.score);
          fill(board, ...scores.slice(0, 4).map((p, i) => h('li', { style: { '--d': `${i * 0.08}s` } }, h('span', { class: 'hm-rank' }, String(i + 1)), blook(p.b, 28), h('span', { class: 'grow' }, p.name), h('b', {}, p.score.toLocaleString()))));
          screen.classList.add('is-board');
          setTimeout(() => { round += 1; run(); }, 2600);
        }, 1500);
      }
    }, 600);
  };
  setTimeout(run, 300);
  return h('div', { class: 'hm-stage' },
    screen,
    h('div', { class: 'hm-phone', 'aria-hidden': 'true' },
      h('div', { class: 'hm-phone-in' }, ...kinds.map((k, i) => h('span', { class: `hm-ans-${i}` }, shape(k))))));
}
