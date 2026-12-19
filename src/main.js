// main.js — boot: connect to the servers, learn who is here, draw the page.

import { h, fill } from './ui/dom.js';
import { icon, logo, wordmark, verifiedBadge } from './ui/icons.js';
import { OWNER_UID } from './config.js';
import { site, EVENTS } from './services/site.js';
import { blook } from './ui/blooks.js';
import { loader, bootStep } from './ui/loader.js';
import { inDesktopApp as inDesktop, onWindows } from './ui/install.js';
// the Quickzy app is for Windows only: no app links on phones or other computers
const windowsLink = () => inDesktop() || onWindows();
import { connect, net } from './net/index.js';
import * as session from './services/session.js';
import { levelOf as levelOfXp } from './services/progress.js';
import { route, onRoute, render, navigate } from './router.js';
import { proOpen } from './services/plan.js';
import { VERSION, RELEASE_1_4, released14 } from './config.js';
import { wildOpen, wildDaysLeft } from './game/wildrails/data.js';

const app = document.getElementById('app');

/* ------------------------------------------------------------- routes */

// chrome: false is a full-screen game view with no top bar
route('/', () => import('./pages/home.js'));
route('/join', () => import('./pages/join.js'), { chrome: false });
route('/join/:pin', () => import('./pages/join.js'), { chrome: false });
route('/play/:pin', () => import('./pages/play.js'), { chrome: false });
route('/discover', () => import('./pages/discover.js'));
route('/scientio', () => import('./pages/scientio.js'), { chrome: false });
route('/tedqiqat', () => import('./pages/scientio.js'), { chrome: false });
route('/quiz/:id', () => import('./pages/quiz.js'));
route('/practice/:id', () => import('./pages/practice.js'), { chrome: false });
route('/app', () => import('./pages/app.js'), { chrome: false });
route('/app/languages', () => import('./pages/languages.js'), { chrome: false });
route('/languages', () => import('./pages/languages.js'), { chrome: false });
route('/app/activities', () => import('./pages/activities.js'), { chrome: false });
route('/app/wildrails', () => import('./pages/wildrails.js'), { chrome: false });
route('/wildrails', () => import('./pages/wildrails.js'), { chrome: false });
route('/activities', () => import('./pages/activities.js'), { chrome: false });
route('/app/play/:id', () => import('./pages/practice.js').then((m) => ({ default: (ctx) => m.default({ ...ctx, params: { ...ctx.params, offline: true } }) })), { chrome: false });
route('/new', () => import('./pages/create.js'), { auth: true });
route('/create', () => import('./pages/editor.js'), { auth: true });
route('/edit/:id', () => import('./pages/editor.js'), { auth: true });
route('/video', () => import('./pages/video.js'), { auth: true });
route('/video/:id', () => import('./pages/video.js'), { auth: true });
route('/library', () => import('./pages/library.js'), { auth: true });
route('/host/:quizId', () => import('./pages/host-setup.js'), { auth: true });
route('/lobby/:pin', () => import('./pages/host-live.js'), { chrome: false, auth: true });
route('/u/:username', () => import('./pages/profile.js'));
route('/channels', () => import('./pages/channels.js'));
route('/pro', () => import('./pages/pro.js'));
route('/teachers', () => import('./pages/teachers.js'));
route('/hw/:id', () => import('./pages/homework.js'));
route('/present', () => import('./pages/present.js'), { auth: true });
route('/present/:id/live', () => import('./pages/present.js').then((m) => ({ default: m.PresentLive })), { chrome: false, auth: true });
route('/present/:id', () => import('./pages/present.js'), { auth: true });
route('/show/:pin', () => import('./pages/present.js').then((m) => ({ default: m.Audience })), { chrome: false });
route('/welcome', () => import('./pages/welcome.js'), { auth: true });
route('/classes', () => import('./pages/classes.js'), { auth: true });
route('/class/:id', () => import('./pages/classes.js').then((m) => ({ default: m.ClassPage })), { auth: true });
route('/homework', () => import('./pages/homework.js').then((m) => ({ default: m.MyHomework })));
route('/blooks', () => import('./pages/blooks.js'));
route('/owner', () => import('./pages/owner.js'), { auth: true });
route('/settings', () => import('./pages/settings.js'));
route('/login', () => import('./pages/auth.js'));
route('/signup', () => import('./pages/auth.js'));
route('/reset', () => import('./pages/auth.js'));
route('/terms', () => import('./pages/legal.js'));
route('/privacy', () => import('./pages/legal.js'));
route('*', () => import('./pages/notfound.js'));

/* ------------------------------------------------------------- chrome */


const isOn = (path, href) => (href === '/' ? path === '/' : path.startsWith(href)) ? 'is-on' : '';

/**
 * Everything that is not in the top bar, in sections: the same menu opens
 * from "More" on a computer and from the More tab on a phone.
 */
function moreMenu(path, close, { phone = false } = {}) {
  const user = session.me();
  const profile = session.myProfile();
  const signed = user && !user.isAnonymous;
  const owner = user && user.uid === OWNER_UID;
  const item = (href, label, ic, sub = '', cls = '') => h('a', { href, class: `nav-item ${cls} ${isOn(path, href)}`, role: 'menuitem' },
    h('span', { class: 'nav-item-ic' }, ic), h('span', { class: 'grow nav-item-text' }, h('b', {}, label), sub ? h('small', {}, sub) : null));
  const group = (title, ...items) => {
    const list = items.filter(Boolean);
    return list.length ? h('div', { class: 'nav-group' }, h('p', { class: 'nav-group-title' }, title), ...list) : null;
  };
  const music = h('button', { class: 'nav-chip', type: 'button' });
  const drawMusic = () => fill(music, icon(session.prefs().music ? 'volume' : 'mute', { size: 16 }), `Music: ${session.prefs().music ? 'On' : 'Off'}`);
  drawMusic();
  music.addEventListener('click', () => { session.setPrefs({ music: !session.prefs().music }); drawMusic(); });
  const feedback = h('button', { class: 'nav-chip nav-feedback', type: 'button' }, icon('mail', { size: 16 }), 'Send feedback');
  feedback.addEventListener('click', () => { close(); import('./services/feedback.js').then((m) => m.openFeedback()); });
  return [
    h('div', { class: 'nav-groups' },
      group('Play',
        wildOpen() ? item('/wildrails', 'Wild Rails', h('span', { class: 'nav-wr' }, icon('train', { size: 18 })), `Limited event, ${wildDaysLeft()} days left`) : null,
        item('/activities', 'Activities', icon('bolt', { size: 18 }), '8 quick games and a daily challenge'),
        item('/languages', 'Languages of the World', icon('globe', { size: 18 }), '16 levels to play, even offline'),
        phone && signed ? item('/blooks', 'Blooks', icon('star', { size: 18 }), 'Open boxes, collect blooks') : null,
        item('/channels', 'Channels', icon('users', { size: 18 }), 'Follow quiz makers')),
      group('Make & teach',
        phone && signed ? item('/new', 'Create a quiz', icon('plus', { size: 18 }), 'Start a new quiz') : null,
        signed ? item('/homework', 'Homework', icon('book', { size: 18 }), 'Set and hand in quizzes') : null,
        signed && (released14() || owner) ? item('/classes', 'Classes', icon('users', { size: 18 }), 'Your class and its posts') : null,
        item('/teachers', 'For teachers', icon('star', { size: 18 }), 'Quickzy in the classroom')),
      group('Quickzy',
        proOpen() ? item('/pro', 'Quickzy Pro', verifiedBadge(null, 'pro'), 'All games, bigger classes') : null,
        windowsLink() ? item('/app', inDesktop() ? 'Play offline' : 'Windows app', icon('download', { size: 18 }), inDesktop() ? 'Quizzes and games, no internet' : 'Play offline on your PC') : null,
        owner ? item('/owner', 'Owner panel', verifiedBadge(null, 'owner'), 'Feedback, players, events', 'nav-owner') : null,
        phone && signed && profile ? item(`/u/${profile.username}`, 'Your profile', icon('user', { size: 18 }), `Level ${levelOfXp(profile.xp || 0)}, ${profile.coins || 0} coins`) : null,
        phone && !signed ? item('/login', 'Sign in', icon('user', { size: 18 }), 'Or make a free account') : null)),
    h('div', { class: 'nav-foot' }, music, feedback,
      h('a', { class: `nav-chip ${isOn(path, '/settings')}`, href: '/settings' }, icon('gear', { size: 16 }), 'Settings')),
  ];
}

/** The bar along the top of every page: the logo, where you can go, and you. */
function sidebar(path) {
  const { user, profile } = { user: session.me(), profile: session.myProfile() };
  const signed = user && !user.isAnonymous;
  const link = (href, label) => h('a', { href, class: `nav-link ${isOn(path, href)}` }, label);
  const owner = user && user.uid === OWNER_UID;
  // everything else lives in one organised menu, so the bar stays calm
  const more = h('div', { class: 'nav-menu', hidden: true, role: 'menu' });
  const moreBtn = h('button', { class: 'nav-link nav-more', type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, 'More', icon('chevronDown', { size: 16 }));
  fill(more, ...moreMenu(path, () => close()));
  const close = () => { more.hidden = true; moreBtn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  const away = (e) => { if (!more.contains(e.target) && e.target !== moreBtn && !moreBtn.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === 'Escape') { close(); moreBtn.focus(); } };
  moreBtn.addEventListener('click', () => {
    if (!more.hidden) { close(); return; }
    more.hidden = false; moreBtn.setAttribute('aria-expanded', 'true');
    setTimeout(() => { document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc); }, 0);
  });
  more.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  return h('header', { class: 'qnav' },
    h('div', { class: 'nav-in' },
      h('a', { class: 'logo nav-logo', href: '/', 'aria-label': 'Quickzy home' }, logo(), wordmark()),
      h('nav', { class: 'nav-links', 'aria-label': 'Main' },
        link('/', 'Home'),
        link('/discover', 'Discover'),
        signed ? link('/library', 'My quizzes') : null,
        link('/blooks', 'Blooks'),
        h('div', { class: 'nav-more-wrap' }, moreBtn, more)),
      h('div', { class: 'nav-end' },
        signed ? h('a', { class: 'btn btn-sm nav-create', href: '/new' }, icon('plus', { size: 16 }), 'Create') : null,
        h('a', { class: 'btn btn-main btn-sm nav-join', href: '/join' }, icon('play', { size: 15 }), 'Join a game'),
        signed && profile
          ? h('a', { class: 'nav-me', href: `/u/${profile.username}`, 'aria-label': 'Your profile', title: `${profile.displayName}, Level ${levelOfXp(profile.xp || 0)}` },
            blook(profile.blook), h('span', { class: 'nav-coins' }, '\u{1FA99}', ` ${profile.coins || 0}`), streakChip(profile))
          : signed ? null
            : h('a', { class: 'btn btn-sm nav-signin', href: '/login' }, 'Sign in'))));
}

/** The daily streak flame, next to your name. */
function streakChip(profile) {
  const n = Number(profile.streak) || 0;
  return n > 0 ? h('span', { class: 'streak-chip', title: `${n}-day streak` }, icon('flame', { size: 16 }), String(n)) : null;
}

/** (phones use the same top bar now) */
function topbar() { return null; }

function tabbar(path) {
  const signed = session.signedIn();
  const items = [
    ['/', 'Home', 'home'],
    ['/discover', 'Discover', 'compass'],
    ['/join', 'Join', 'play', 'is-join'],
    signed ? ['/library', 'My quizzes', 'list'] : ['/blooks', 'Blooks', 'star'],
  ];
  const moreTab = h('button', { type: 'button', class: 'tab-more', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, icon('list', { size: 22 }), 'More');
  const openSheet = () => {
    const shade = h('div', { class: 'nav-sheet-shade' });
    const sheet = h('div', { class: 'nav-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'More' });
    const close = () => { shade.remove(); sheet.remove(); moreTab.setAttribute('aria-expanded', 'false'); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    fill(sheet, h('div', { class: 'nav-sheet-head' }, h('span', { class: 'nav-sheet-grip' }), h('b', {}, 'More'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-icon', 'aria-label': 'Close', onclick: close }, icon('close', { size: 20 }))),
    h('div', { class: 'nav-menu is-sheet' }, ...moreMenu(path, close, { phone: true })));
    sheet.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
    shade.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    document.body.append(shade, sheet);
    moreTab.setAttribute('aria-expanded', 'true');
    sheet.querySelector('a, button')?.focus();
  };
  moreTab.addEventListener('click', openSheet);
  return h('nav', { class: 'tabbar', 'aria-label': 'Main' },
    ...items.map(([href, label, ic, cls = '']) => h('a', {
      href, class: `${cls} ${(href === '/' ? path === '/' : path.startsWith(href)) ? 'is-on' : ''}`,
    }, icon(ic, { size: 22 }), label)),
    moreTab);
}

/* -------------------------------------------------------------- render */

let pageRoot = null;

// the owner's announcement, under the top bar on every page until dismissed
const banner = h('div', { class: 'announce', hidden: true });
// a special event, while it runs: a bright strip with a countdown
const eventBar = h('a', { class: 'event-bar', hidden: true, href: '/blooks' });
let eventTimer = 0;
function drawEvent(ev) {
  clearInterval(eventTimer);
  if (!ev || !EVENTS[ev.kind]) { eventBar.hidden = true; return; }
  const info = EVENTS[ev.kind];
  eventBar.hidden = false;
  eventBar.style.background = info.colour;
  const left = h('b', { class: 'event-left' });
  const tick = () => {
    const ms = ev.ends - Date.now();
    if (ms <= 0) { eventBar.hidden = true; clearInterval(eventTimer); return; }
    const hrs = Math.floor(ms / 3600000);
    const min = Math.floor((ms % 3600000) / 60000);
    const sec = Math.floor((ms % 60000) / 1000);
    left.textContent = hrs >= 24 ? `${Math.floor(hrs / 24)}d ${hrs % 24}h left` : `${hrs}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')} left`;
  };
  tick();
  eventTimer = setInterval(tick, 1000);
  fill(eventBar, h('span', { class: 'event-spark' }, icon('star', { size: 16 })), h('b', {}, ev.title || info.name), h('span', { class: 'grow event-blurb' }, info.blurb), left);
}

// the owner's countdown: ticks every second, then celebrates
const countBar = h('div', { class: 'count-bar', hidden: true });
let countTimer = 0;
function drawCountdown(c) {
  clearInterval(countTimer);
  if (!c || !c.to) { countBar.hidden = true; return; }
  countBar.hidden = false;
  const cells = ['d', 'h', 'm', 's'].map((u) => h('span', { class: 'count-cell' }, h('b', {}, '00'), h('small', {}, u)));
  fill(countBar, icon('clock', { size: 18 }), h('b', { class: 'count-title' }, c.title), h('span', { class: 'count-cells' }, ...cells));
  let fired = false;
  const tick = () => {
    const ms = c.to - Date.now();
    if (ms <= 0) {
      clearInterval(countTimer);
      if (fired) return;
      fired = true;
      fill(countBar, icon('star', { size: 18 }), h('b', { class: 'count-title' }, 'Now available'), h('button', { class: 'btn btn-sm btn-main', onclick: () => location.reload() }, 'Refresh to see it'));
      countBar.classList.add('is-done');
      import('./ui/confetti.js').then((m) => m.celebrate()).catch(() => {});
      return;
    }
    const parts = [Math.floor(ms / 86400000), Math.floor(ms / 3600000) % 24, Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60];
    parts.forEach((v, i) => { cells[i].firstChild.textContent = String(v).padStart(2, '0'); });
    cells[0].hidden = parts[0] === 0;
  };
  tick();
  countTimer = setInterval(tick, 1000);
}

async function loadBanner() {
  const { announce, announceAt, event, countdown } = await site(true).catch(() => ({ announce: '' }));
  drawEvent(event);
  // the owner's own countdown wins; otherwise count down to Quickzy 1.4
  drawCountdown(countdown || (Date.now() < RELEASE_1_4 + 3600000 ? { title: 'Quickzy 1.4 for teachers lands in', to: RELEASE_1_4 } : null));
  let dismissed = '';
  try { dismissed = localStorage.getItem('quickzy.announce.closed') || ''; } catch { /* ignore */ }
  const id = `${announceAt}`;
  banner.hidden = !announce || dismissed === id;
  fill(banner, icon('info', { size: 18 }), h('span', { class: 'grow' }, announce),
    h('button', { class: 'announce-x', 'aria-label': 'Dismiss', onclick: () => {
      banner.hidden = true;
      try { localStorage.setItem('quickzy.announce.closed', id); } catch { /* ignore */ }
    } }, icon('close', { size: 16 })));
}

const NO_QUESTIONS = ['/welcome', '/terms', '/privacy', '/login', '/signup', '/reset'];
function needsQuestions() {
  if (!released14() || !session.signedIn() || navigator.webdriver && !localStorage.getItem('quickzy.test.questions')) return false;
  const p = session.myProfile();
  if (!p || p.use || session.me().uid === OWNER_UID) return false;
  return !NO_QUESTIONS.includes(location.pathname);
}

let inLiveGame = false;
addEventListener('beforeunload', (e) => {
  if (inLiveGame && !navigator.webdriver && session.prefs().confirmLeave !== false) { e.preventDefault(); e.returnValue = ''; }
});

onRoute(async (match, mod, query, keep) => {
  if (match.opts.auth && !session.signedIn()) {
    navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    return;
  }
  const chrome = match.opts.chrome !== false;
  // Quickzy 1.4: every account answers the sign-up questions once (not the creator)
  if (chrome && needsQuestions()) {
    navigate(`/welcome?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    return;
  }
  document.body.classList.toggle('in-game', !chrome);
  // Settings → Sound & games → "Ask before leaving a game"
  inLiveGame = /^\/(play|lobby)\//.test(location.pathname);
  pageRoot = h('main', { id: 'page' }, loader());
  app.classList.toggle('with-nav', chrome);
  fill(app, chrome ? sidebar(location.pathname) : null, chrome ? topbar(location.pathname) : null, chrome ? countBar : null, chrome ? eventBar : null, chrome ? banner : null, pageRoot, chrome ? tabbar(location.pathname) : null);
  window.scrollTo(0, 0);

  let page;
  try {
    page = await mod.default({ params: match.params, query, path: location.pathname });
  } catch (err) {
    console.error(err);
    page = h('div', { class: 'page narrow' }, h('div', { class: 'card center stack' },
      h('h2', {}, 'This page did not load'),
      h('p', { class: 'muted' }, 'Something went wrong on our side. Try again in a moment.'),
      h('a', { class: 'btn btn-main', href: '/' }, 'Go home')));
  }
  if (!keep(page)) return;
  fill(pageRoot, page.el || page);
});

/* --------------------------------------------------------------- start */

async function boot() {
  // while Wild Rails runs, the whole site wears its colours (logo, background)
  if (wildOpen()) document.documentElement.dataset.event = 'wild';
  session.setPrefs({});
  // remember who invited this visitor right away: someone who taps "Sign up"
  // before the rest of the page has loaded must still get their gift
  try {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref && /^[A-Za-z0-9]{10,40}$/.test(ref) && !localStorage.getItem('quickzy.ref')) localStorage.setItem('quickzy.ref', ref);
  } catch { /* private mode */ }
  import('./ui/install.js').then((m) => m.setupInstall()).catch(() => {});
  // the Quickzy app is not for phones: send them to the website instead
  if ((location.pathname === '/app' || location.pathname === '/app/') && !windowsLink() && !navigator.webdriver) history.replaceState(null, '', '/');
  fill(app, loader({ full: true }));
  // the Quickzy app (/app) plays with no internet: it never waits long for the servers
  const appOnly = location.pathname === '/app' || location.pathname.startsWith('/app/');
  const servers = (async () => { bootStep(0.3, 'Connecting to Quickzy…'); await connect(); bootStep(0.62, 'Signing you in…'); await session.start(); bootStep(0.86, 'Opening your page…'); })();
  try {
    await (appOnly ? Promise.race([servers, new Promise((_, no) => setTimeout(() => no(new Error('offline')), navigator.onLine ? 5000 : 300))]) : servers);
  } catch (err) {
    if (!appOnly) {
      console.error(err);
      fill(app, h('div', { class: 'page narrow' }, h('div', { class: 'card center stack', style: { marginTop: '12vh' } },
        h('h2', {}, navigator.onLine ? 'Quickzy could not connect' : 'You are offline'),
        h('p', { class: 'muted' }, navigator.onLine ? 'The game servers did not answer. Check your connection — if you are on a school network, it may be blocking them.' : windowsLink() ? 'You can still play quizzes, games, Activities and Languages of the World offline.' : 'Connect to the internet and try again.'),
        h('div', { class: 'row', style: { justifyContent: 'center' } },
          windowsLink() ? h('a', { class: 'btn btn-main', href: '/app', onclick: (e) => { e.preventDefault(); location.href = '/app'; } }, 'Play offline') : null,
          h('button', { class: 'btn', onclick: () => location.reload() }, 'Try again')))));
      return;
    }
  }
  // know early whether this account is Pro (badges, flags, custom blooks)
  if (session.signedIn()) import('./services/plan.js').then((p) => p.myPlan()).catch(() => {});
  guardSession();
  // the daily streak and its chest (not during the browser tests)
  if (session.signedIn() && !navigator.webdriver) {
    session.whenProfile().then(() => import('./services/streak.js')).then(async (m) => { const r = await m.checkIn(); if (r) setTimeout(() => m.showDaily(r), 1200); }).catch(() => {});
  }
  // invites: reward a friend who joined with a link, and whoever invited them
  const settle = () => { if (session.signedIn()) import('./services/invite.js').then((m) => m.whenReady(session)).catch(() => {}); };
  settle();
  let wasIn = session.signedIn();
  session.onSession(() => { const now = session.signedIn(); if (now && !wasIn) settle(); wasIn = now; });

  // the owner's admin abuse reaches every open screen; coin rain is real coins
  import('./ui/abuse.js').then(({ listen }) => listen(net.live, 'abuse', async (e) => {
    if (!session.signedIn()) return;
    const p = await session.reloadProfile();
    if (!p || p.lastGift === e.id) return;
    await session.patchProfile({ coins: (p.coins || 0) + e.coins, lastGift: e.id }).catch(() => {});
  })).catch(() => {});

  // a first visit to the home page opens with the intro
  if (location.pathname === '/' && !navigator.webdriver) {
    import('./ui/cutscene.js').then((m) => {
      if (!m.introSeen()) m.playIntro();
      else import('./ui/whatsnew.js').then((w) => w.maybeShowWhatsNew());
      import('./pages/pro.js').then((p) => p.maybeShowLetter()).catch(() => {});
    }).catch(() => {});
  }
  // when someone signs in or out, or renames themselves, redraw the bars only:
  // redrawing the page would throw away whatever they were typing
  let firstSession = true;
  let wasSignedIn = session.signedIn();
  session.onSession(() => {
    if (firstSession) { firstSession = false; return; }
    if (document.body.classList.contains('in-game')) return;
    const tabs = app.querySelector(':scope > .tabbar');
    const side = app.querySelector(':scope > .qnav');
    if (side) side.replaceWith(sidebar(location.pathname));
    if (tabs) tabs.replaceWith(tabbar(location.pathname));
    // a freshly signed-in account answers the sign-up questions first
    if (needsQuestions() && !document.body.classList.contains('in-game')) { navigate(`/welcome?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true }); return; }
    // signing out of a page that needs an account leaves it
    const now = session.signedIn();
    if (wasSignedIn && !now) render();
    wasSignedIn = now;
  });
  loadBanner();
  render();
}

/**
 * Account safety on this device:
 *  - "Sign out everywhere": if the account was signed out on all devices after
 *    this device last proved who it is, sign out here too;
 *  - auto sign-out: after 30 minutes without use, when it is turned on.
 */
function guardSession() {
  const u = session.me();
  if (!u || u.isAnonymous || !net.auth.authTime) return;
  // 2-step on, but this session never passed the code (a page closed half-way): sign out
  if (net.kind !== 'dev' && net.auth.claims) {
    Promise.all([net.store.get('mfa', u.uid).catch(() => null), net.auth.claims().catch(() => ({}))]).then(async ([m, claims]) => {
      if (m && m.on && claims.mfa !== true) { await net.auth.signOut().catch(() => {}); navigate('/login', { replace: true }); }
    }).catch(() => {});
  }
  Promise.all([net.store.get('signouts', u.uid).catch(() => null), net.auth.authTime().catch(() => null)]).then(async ([doc, at]) => {
    if (doc && at && doc.before > at + 999) {
      await net.auth.signOut().catch(() => {});
      import('./ui/kit.js').then((k) => k.toast('Your account was signed out on all devices. Sign in again.', 'bad'));
      navigate('/login', { replace: true });
    }
  }).catch(() => {});
  const KEY = 'quickzy.lastActive';
  const LIMIT = 30 * 60 * 1000;
  const mark = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* private mode */ } };
  const check = async () => {
    if (!session.prefs().autoLock || !session.signedIn() || (session.me() && session.me().isAnonymous)) return;
    let last = 0;
    try { last = Number(localStorage.getItem(KEY)) || 0; } catch { return; }
    if (last && Date.now() - last > LIMIT) {
      mark();
      await net.auth.signOut().catch(() => {});
      import('./ui/kit.js').then((k) => k.toast('Signed out after 30 minutes without use (you turned this on in Settings).'));
      navigate('/login', { replace: true });
    }
  };
  check().then(mark);
  ['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, mark, { passive: true }));
  setInterval(check, 60 * 1000);
}

boot();

// for the browser tests
window.__quickzy = { net, session, navigate };
