// whatsnew.js — the "What's new" popup, shown once after each update.

import { h } from './dom.js';
import { icon, logo } from './icons.js';
import { modal } from './kit.js';
import { VERSION, VERSION_LABEL, ARCHIVE_URL } from '../config.js';
import { sfx } from '../game/sound.js';
import { myProfile } from '../services/session.js';
import { isOwner } from '../services/site.js';

export const pilotBlook = () => (myProfile() && myProfile().blook) || 'fox';

const KEY = 'quickzy.seenVersion';

export const NEWS_11 = [
  ['star', '#6b4cff', 'Everything on the left', 'One tidy sidebar on bigger screens: play, make, collect.'],
  ['gear', '#ff8a2a', 'Special events and surprises', 'Double coins, lucky boxes and live surprises from the owner.'],
  ['volume', '#ff4772', 'Real music', 'New songs with drums and melodies for the lobby, games, the last 30 seconds and the podium.'],
  ['bolt', '#ffcd1f', 'A brand new logo', 'Quickzy got a fresh look.'],
  ['trophy', '#12c9a6', 'Sky Climb', 'Six worlds to climb. Fall and you drop. Get questions right to keep going.'],
  ['check', '#ffb21f', 'Quickzy Pro, free to test', 'Everyone gets Pro for 3 months: gold badge, instant publishing, 100 players, every game mode, custom blooks and flags.'],
  ['play', '#ff4772', 'Video quizzes', 'A YouTube clip plays, stops, and then the question is asked.'],
  ['edit', '#12c9a6', 'Make quizzes together', 'Invite friends by username, even free accounts, to build a quiz with you.'],
  ['users', '#2f9bff', 'Team mode', 'Split into 2, 3 or 4 teams and win together. Small teams can still win.'],
  ['user', '#12c9a6', 'Channels', 'Follow your favourite quiz makers.'],
  ['play', '#a560ff', 'Better games', 'Rank-up shouts, streaks, comeback alerts and a final countdown in every game.'],
];

export const NEWS_12 = [
  ['play', '#ff8a2a', 'Sky Race', 'Fly your plane, answer 3 to charge a BOOST, and outrun the fighter jets. 10 boosts, 3 minutes.'],
  ['user', '#6b4cff', 'New profiles', 'A big banner (pick a scene or use your own picture), a bio, stats, emblems and an animated founder profile.'],
  ['trophy', '#ffb21f', 'Achievements', '16 goals to reach, and a special badge for playing a game hosted by the founder.'],
  ['compass', '#2f9bff', 'A new Discover', 'Featured quizzes with real photos, Trending, and a shelf for every subject.'],
  ['book', '#12c9a6', 'Homework', 'Set any quiz with a due date. Students play it on their own and you see every score.'],
  ['chart', '#ff4772', 'Presentation+ (Pro)', 'Slides with live polls, quiz questions and guess-the-number graphs, answered on phones.'],
  ['star', '#a560ff', 'Sky Climb, rebuilt', 'Floating islands, scenery in every world, checkpoint arches, dust, trails and flying critters.'],
  ['bolt', '#ffcd1f', 'Better box openings', 'Cards spin in, holographic foil on rare ones, light beams, and the card tilts in your hand.'],
  ['star', '#17133f', 'A brand new logo', 'A Q made of the four answer colours, with a lightning tail.'],
];

export const NEWS_13 = [
  ['download', '#12c9a6', 'The Quickzy app plays offline', 'Install it on your phone or computer. 53 quizzes are built in, and every quiz you play solo is saved for no-internet play.'],
  ['gear', '#2f9bff', 'Quickzy for Windows', 'A real desktop app. Download it from the Quickzy app page.'],
  ['chart', '#b7472a', 'Presentation+, rebuilt like PowerPoint', 'A ribbon, 10 layouts, 8 design themes, transitions, speaker notes, pictures, and typing right on the slide.'],
  ['volume', '#ff4772', 'Real sounds', 'Every click, right answer, laser and win is now a real recording.'],
  ['home', '#6b4cff', 'A new home page', 'Questions in. Games out. Watch an example game play itself, and join with a PIN in one line.'],
  ['list', '#a560ff', 'Blooks, organised', 'Shop, Collection, Custom and Levels tabs, with filters by rarity and pack.'],
  ['user', '#17133f', 'Real-looking profiles', 'A cover photo, your bio, where you are from, and your followers.'],
  ['play', '#ff8a2a', 'Train Travel, Laser Tag and Robot Run in 3D', 'Big-screen camera shots, neon arenas and a sunset city run.'],
];

export const NEWS_14 = [
  ['book', '#6b4cff', 'Quickzy for teachers', 'Pick "For teaching" and choose your school. Make classes for every group you teach.'],
  ['users', '#12c9a6', 'Classes with a class code', 'Students type the code to join. Set your own code or get a random one, and add students or other teachers by username.'],
  ['info', '#2f9bff', 'Announcements', 'Post news to the whole class. Everyone sees it on their class page.'],
  ['play', '#ff4772', 'Send game PINs to your class', 'Host a game and press "Send to a class". Students tap Join game.'],
  ['clock', '#ff8a2a', 'Homework in classes', 'Set one of your quizzes as homework right from the class, with a due date and every score.'],
  ['hash', '#ffb21f', 'Quick questions', 'Ask the class one question in an announcement. See who got it right, live.'],
  ['user', '#a560ff', 'A Quickzy that fits you', 'A few quick questions when you sign up: under 18 gets blooks, boxes and games; grown-ups pick personal or teaching.'],
];

export const NEWS_15 = [
  ['train', '#b5532e', 'Wild Rails, a 90-day event', 'Drive a steam train 60 km through zombie country, past 6 bases, to the Werewolf Baron at Haven. Reach Haven for 1,000 coins, the Rail Legend blook and the Wild Rails badge.'],
  ['user', '#7a5230', 'Real people, in 3D', 'Riders, the dead, the Baron and the King are now human figures with faces, clothes and natural movement.'],
  ['home', '#8a6a48', 'Walk into buildings', 'Houses, saloons, banks, churches and barns have doors and rooms. Search cupboards, desks and altars for loot.'],
  ['coin', '#c9a227', 'Sell what you find', 'Gold, watches, paintings and deeds go in your haul. Sell them at any base, and collect a bounty for every zombie.'],
  ['users', '#2f6f8f', 'Ride with friends', 'Host a ride and share the code. Up to 6 riders on one train. Solo rides work offline.'],
  ['camera', '#4a5a6a', 'Train camera', 'Press T to watch the train from the side, the wheels, above or across the land.'],
  ['star', '#9a2a22', 'The Wild Rails Pack', '9 blooks for 90 days only.'],
  ['check', '#3a7a4a', 'A cleaner Quickzy', 'No more emoji: icons are drawn to match. The home page is simpler, and the site wears the event colours while Wild Rails is on.'],
];

export const NEWS = VERSION === '1.5' ? NEWS_15 : VERSION === '1.4' ? NEWS_14 : VERSION === '1.3' ? NEWS_13 : VERSION === '1.2' ? NEWS_12 : NEWS_11;

export function showWhatsNew() {
  try { localStorage.setItem(KEY, VERSION); } catch { /* private mode */ }
  sfx('reveal');
  const wild = VERSION === '1.5';
  const sub = wild ? 'The Wild Rails update' : VERSION === '1.4' ? 'Quickzy for teachers and classes' : VERSION === '1.3' ? 'Questions in. Games out.' : 'The biggest update yet';
  return modal((close) => [h('div', { class: `wn${wild ? ' is-wild' : ''}` },
    h('div', { class: 'wn-hero' }, logo(),
      h('div', {}, h('small', { class: 'wn-kicker' }, "What's new"),
        h('h2', {}, 'Quickzy ', h('span', { class: wild ? 'glitch' : '', 'data-text': VERSION_LABEL }, VERSION_LABEL)),
        h('p', { class: 'wn-sub' }, sub))),
    h('ul', { class: 'wn-list' }, ...NEWS.map(([ic, col, title, text]) => h('li', {},
      h('span', { class: 'wn-ic', style: { background: col } }, icon(ic, { size: 18 })),
      h('span', {}, h('b', {}, title), h('small', {}, text))))),
    h('div', { class: 'row' },
      h('a', { class: 'btn grow', href: `${ARCHIVE_URL}/#v${VERSION}`, target: '_blank', rel: 'noopener', onclick: () => close() }, icon('list', { size: 16 }), 'Full change log'),
      wild ? h('a', { class: 'btn grow', href: '/wildrails', onclick: () => close() }, icon('train', { size: 16 }), 'Ride Wild Rails')
        : VERSION === '1.4' ? h('a', { class: 'btn grow', href: '/classes', onclick: () => close() }, icon('users', { size: 16 }), 'Open Classes')
        : h('button', { class: 'btn grow', onclick: () => { close(); playFilm(); } }, icon('play', { size: 16 }), `Watch the ${VERSION} film`),
      h('button', { class: 'btn btn-main grow', onclick: () => close() }, 'Continue')))]);
}

/** After an update, once per device (first-time visitors see the intro instead). */
export const markSeen = () => { try { localStorage.setItem(KEY, VERSION); } catch { /* ignore */ } };

export function maybeShowWhatsNew() {
  let seen = '';
  try { seen = localStorage.getItem(KEY) || ''; } catch { return; }
  if (seen === VERSION) return;
  markSeen();
  // the update arrives by plane
  playFilm();
}

/** The film for this version: 1.2 is the 3D Sky Race film; 1.1 the plane film. */
export function playFilm(version = VERSION) {
  // 1.5: the Wild Rails opening film, then the highlights
  if (version === '1.5') return import('../game/wildrails/cutscene.js').then((f) => f.playWildIntro({ face: pilotBlook() })).then(() => showWhatsNew());
  // 1.4 has no film: the highlights instead
  if (version === '1.4') return Promise.resolve(showWhatsNew());
  // 1.3: Questions in. Games out.
  if (version === '1.3') return import('./film13.js').then((f) => f.playFilm13());
  // 1.2: the Sky Race film, then the teacher's story (once)
  if (version === '1.2') return import('./film12.js').then((f) => f.playFilm12({ pilot: pilotBlook() }))
    .then(() => import('./film12b.js')).then((s) => (s.storySeen() ? null : s.playStory()));
  return import('./flight.js').then((f) => f.playFlight({ pilot: pilotBlook() }));
}
