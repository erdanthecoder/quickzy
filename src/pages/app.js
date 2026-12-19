// app.js — Quickzy for Windows: its home screen.
//
// Online: live games, hosting, making quizzes, Discover (the whole website).
// Offline: those need the internet, so they are locked; quizzes (the Quickzy
// library ships inside the app, and every quiz you have played is kept),
// every solo game mode and Languages of the World still play.

import { h, fill } from '../ui/dom.js';
import { icon, logo, wordmark } from '../ui/icons.js';
import { cover, pageTitle } from './parts.js';
import { navigate } from '../router.js';
import { library, savedQuizzes, removeOffline } from '../services/offline.js';
import { SOLO_GAMES } from './practice.js';
import { sfx } from '../game/sound.js';
import { mainHost } from '../config.js';

const BEST_KEY = 'quickzy.best';
const bests = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch { return {}; } };

export default async function QuickzyApp() {
  pageTitle('Quickzy app');
  const lib = await library();
  let shelf = savedQuizzes().length ? 'mine' : 'library';
  let text = '';

  const status = h('span', { class: 'app-status' });
  // the copy inside the Windows app sends online things to the live site
  const site = location.protocol === 'quickzy:' ? 'https://quickzy.web.app' : '';
  const online = h('section', { class: 'app-online' });
  const ONLINE = [
    ['/join', 'play', 'Join a live game', 'Type the PIN from the big screen.', '#6b4cff'],
    ['/discover', 'compass', 'Host a game', 'Pick a quiz and play it with your class.', '#ff4772'],
    ['/create', 'plus', 'Make a quiz', 'Write questions, add pictures, share it.', '#12c9a6'],
    ['/blooks', 'star', 'Your blooks', 'Open boxes and collect characters.', '#ff8a2a'],
  ];
  const drawStatus = () => {
    const on = navigator.onLine;
    status.classList.toggle('is-off', !on);
    fill(status, h('i'), on ? 'Online' : 'Offline');
    online.classList.toggle('is-off', !on);
    fill(online,
      h('div', { class: 'app-sec-head' },
        h('h2', {}, 'Online'),
        h('span', { class: 'app-sec-note' }, on ? 'Live games and everything on Quickzy.' : 'You are offline. These come back when you connect.')),
      h('div', { class: 'app-online-grid' }, ...ONLINE.map(([href, ic, name, text, col]) => on
        ? h('a', { class: 'app-on-card', href: site + href, style: { '--c': col }, onclick: site ? null : (e) => { e.preventDefault(); sfx('pick'); navigate(href); } },
          h('span', { class: 'app-on-ic' }, icon(ic, { size: 22 })), h('b', {}, name), h('small', {}, text))
        : h('div', { class: 'app-on-card is-locked', style: { '--c': col }, 'aria-disabled': 'true' },
          h('span', { class: 'app-on-ic' }, icon(ic, { size: 22 })), h('b', {}, name), h('small', {}, 'Needs the internet')))));
  };
  addEventListener('online', drawStatus); addEventListener('offline', drawStatus);
  drawStatus();

  // Windows computers can download the real desktop app (it isn't shown inside that app)
  const onWindows = /Windows/i.test(navigator.userAgent) && !/Electron/i.test(navigator.userAgent);
  const winBtn = onWindows ? h('a', { class: 'app-win', href: '/download/Quickzy-Windows.zip', download: 'Quickzy-Windows.zip', title: 'Open the zip, run Quickzy-Setup. If Windows says it protected your PC, choose More info, then Run anyway.' },
    h('span', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M3 5.5 10.5 4.5v7H3zM11.5 4.3 21 3v8.5h-9.5zM3 12.5h7.5v7L3 18.5zM11.5 12.5H21V21l-9.5-1.3z"/></svg>' }), 'Download for Windows') : null;

  const tabs = h('div', { class: 'app-tabs', role: 'tablist' });
  const grid = h('div', { class: 'app-grid' });
  const search = h('input', { class: 'app-search', type: 'search', placeholder: 'Search quizzes', 'aria-label': 'Search quizzes', oninput: (e) => { text = e.target.value.trim().toLowerCase(); draw(); } });

  const tile = (item, mine) => {
    const q = item.quiz;
    const best = bests()[q.id];
    const el = h('button', { class: 'app-tile', type: 'button', onclick: () => { sfx('pick'); navigate(`/app/play/${encodeURIComponent(q.id)}`); } },
      cover(q),
      h('div', { class: 'app-tile-text' },
        h('b', {}, q.title),
        h('small', {}, `${q.questionCount || q.questions.length} questions`, best ? `, best ${Number(best).toLocaleString()}` : '')));
    if (!mine) return el;
    const rm = h('button', { class: 'app-tile-rm', type: 'button', title: 'Remove from this device', 'aria-label': `Remove ${q.title}`, onclick: (e) => { e.stopPropagation(); removeOffline(q.id); draw(); } }, icon('close', { size: 14 }));
    return h('div', { class: 'app-tile-wrap' }, el, rm);
  };

  function draw() {
    const mine = savedQuizzes();
    fill(tabs,
      ...[['mine', `Your quizzes`, mine.length], ['library', 'Quickzy library', lib.length]].map(([id, label, n]) =>
        h('button', { type: 'button', role: 'tab', class: shelf === id ? 'is-on' : '', 'aria-selected': String(shelf === id), onclick: () => { shelf = id; draw(); } }, label, h('span', {}, String(n)))));
    const list = (shelf === 'mine' ? mine : lib).filter((x) => !text || `${x.quiz.title} ${x.quiz.description || ''}`.toLowerCase().includes(text));
    if (!list.length) {
      fill(grid, h('div', { class: 'app-empty' },
        shelf === 'mine' && !text
          ? [h('b', {}, 'No quizzes saved yet'), h('p', {}, 'Every quiz you play solo on Quickzy is saved here, so you can play it with no internet. Start with the Quickzy library.'),
            h('button', { class: 'btn btn-main', onclick: () => { shelf = 'library'; draw(); } }, 'Open the library')]
          : [h('b', {}, 'Nothing found'), h('p', {}, 'Try another word.')]));
      return;
    }
    fill(grid, ...list.map((x) => tile(x, shelf === 'mine')));
  }
  draw();

  const modes = h('div', { class: 'app-modes' }, ...SOLO_GAMES.map((m) => h('span', { style: { '--c': '#6b4cff' } }, h('img', { src: `/assets/modes/${m.id}.svg`, alt: '', width: 22, height: 22 }), m.name)));

  return {
    el: h('div', { class: 'app-shell' },
      h('header', { class: 'app-bar' },
        h('a', { class: 'app-brand', href: '/app', 'aria-label': 'Quickzy app' }, logo(), wordmark()),
        status,
        h('div', { class: 'grow' }),
        winBtn,
        h('a', { class: 'app-site', href: site + '/' }, mainHost(), icon('up', { size: 14 }))),
      h('section', { class: 'app-hero' },
        h('div', { class: 'app-hero-text' },
          h('h1', {}, 'Play online or offline.'),
          h('p', {}, 'With internet, join live games and make quizzes. With no internet, every quiz still plays: all the games against computer players, Boss Battles and Tournaments, plus 8 Activities and Languages of the World.'),
          modes),
        h('div', { class: 'app-hero-art', 'aria-hidden': 'true' },
          h('div', { class: 'app-phone' }, h('div', { class: 'app-phone-screen' }, h('span', { class: 'app-phone-logo' }, logo()), h('i'), h('i'), h('i'), h('i'))))),
      online,
      h('div', { class: 'app-sec-head' }, h('h2', {}, 'Play offline'), h('span', { class: 'app-sec-note' }, 'Works with or without internet. Pick a quiz, then choose a game.')),
      h('a', { class: 'app-lang', href: '/app/languages', onclick: (e) => { e.preventDefault(); sfx('pick'); navigate('/app/languages'); } },
        h('span', { class: 'app-lang-globe', 'aria-hidden': 'true' }, icon('globe', { size: 30 })),
        h('span', { class: 'grow' }, h('small', {}, 'New: 16 levels'), h('b', {}, 'Languages of the World'), h('span', {}, 'Match, flip, spell and sort your way around the world. Works with no internet.')),
        h('span', { class: 'app-lang-go' }, 'Play', icon('arrowRight', { size: 16 }))),
      h('a', { class: 'app-lang app-wr', href: '/app/wildrails', onclick: (e) => { e.preventDefault(); sfx('pick'); navigate('/app/wildrails'); } },
        h('span', { class: 'app-lang-globe', 'aria-hidden': 'true' }, icon('train', { size: 22 })),
        h('span', { class: 'grow' }, h('small', {}, 'Limited event: 90 days'), h('b', {}, 'Wild Rails'), h('span', {}, 'Drive a steam train 60 km through zombie country, loot, fight and beat the Werewolf Baron. Works with no internet.')),
        h('span', { class: 'app-lang-go' }, 'Ride', icon('arrowRight', { size: 16 }))),
      h('a', { class: 'app-lang app-acts', href: '/app/activities', onclick: (e) => { e.preventDefault(); sfx('pick'); navigate('/app/activities'); } },
        h('span', { class: 'app-lang-globe', 'aria-hidden': 'true' }, icon('target', { size: 22 })),
        h('span', { class: 'grow' }, h('small', {}, 'New: 8 games and a daily challenge'), h('b', {}, 'Activities'), h('span', {}, 'Math Blitz, Memory Match, Word Scramble, Tap Rush, Echo, Colour Clash, Higher or Lower and Word Rain.')),
        h('span', { class: 'app-lang-go' }, 'Play', icon('arrowRight', { size: 16 }))),
      h('div', { class: 'app-sec-head' }, h('h2', {}, 'Quizzes'), h('span', { class: 'app-sec-note' }, 'Pick one, then choose a game, Boss Battle or a Tournament.')),
      h('div', { class: 'app-tools' }, tabs, search),
      grid,
      h('footer', { class: 'app-foot' },
        h('span', {}, 'Live games, making quizzes and your blooks need the internet.'))),
    destroy() { removeEventListener('online', drawStatus); removeEventListener('offline', drawStatus); },
  };
}
