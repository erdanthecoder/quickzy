// config.js — where Quickzy's data lives.
//
// These Firebase values are NOT secrets. A web config is meant to be public;
// what protects the data is rules/firestore.rules and rules/database.rules.json.
//
// databaseURL is the Realtime Database that runs live games. When it is
// created in the Firebase console, choose "United States (us-central1)" and
// this address is already right. Any other region shows a different address on
// the Realtime Database page: paste that here instead.

export const firebaseConfig = {
  apiKey: 'AIzaSyDXrMgT80j7-0M-Uwx4MRzKHTfX5LdPRsU',
  // Google sign-in says "continue to quickzy.web.app" on the main site (its
  // /__/auth/handler is a registered redirect); elsewhere the project address
  authDomain: typeof location !== 'undefined' && location.hostname === 'quickzy.web.app' ? 'quickzy.web.app' : 'akylduukodo.firebaseapp.com',
  databaseURL: 'https://akylduukodo-default-rtdb.firebaseio.com',
  projectId: 'akylduukodo',
  storageBucket: 'akylduukodo.firebasestorage.app',
  messagingSenderId: '482873423827',
  appId: '1:482873423827:web:cc5d3772d1777479da6126',
};

export const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.12.2';

/** Quickzy's main address: the one shown and shared everywhere. */
export const MAIN_HOST = 'quickzy.foo.ng';
export const PUBLIC_URL = `https://${MAIN_HOST}`;
// on a computer running Quickzy for testing (localhost, a port) links keep
// pointing at that computer; everywhere else they use the main address
const testing = () => typeof location !== 'undefined' && (/^(localhost|127\.|\[)/.test(location.hostname) || Boolean(location.port));
/** The address to show people ("Join at …"). */
export const mainHost = () => (testing() ? location.host : MAIN_HOST);
/** The start of links to share (join codes, homework, invites, profiles). */
export const mainOrigin = () => (testing() ? location.origin : PUBLIC_URL);

export const LIMITS = {
  nameMax: 16,
  usernameMin: 3,
  usernameMax: 20,
  quizTitleMax: 80,
  quizDescMax: 280,
  questionMax: 240,
  optionMax: 90,
  questionsMax: 100,
  publishMinQuestions: 3,
  verifyMinQuestions: 5,     // a quiz has to be this long to count towards the badge
  verifyMinQuizzes: 3,       // and an author needs this many of them
  playersMax: 60,
};

/**
 * Special badges, fixed here in the code so nobody can give one to
 * themselves: they are not stored anywhere a user can write.
 *   official — the Quickzy account itself (black check)
 *   owner    — the person who runs Quickzy (green check)
 * Everyone else can earn the blue "verified creator" check by publishing.
 */
export const BADGES = {
  XH9Z5D7tLmRHStlxumgaJyTo1BP2: 'official',
  KWIRRSUM2VQVWnr1nUDbPP9bqMk2: 'owner',
};
export const OFFICIAL_UID = 'XH9Z5D7tLmRHStlxumgaJyTo1BP2';
export const OWNER_UID = 'KWIRRSUM2VQVWnr1nUDbPP9bqMk2';

/** Quickzy 1.2 arrives by itself on this moment (12:00 PM noon in Amman, 21 November 2026).
 *  Until then the site counts down to it; the owner can try 1.2 early. */
export const RELEASE_1_2 = Date.UTC(2026, 10, 21, 9, 0, 0);   // 12:00 PM (noon) in Amman (UTC+3), 21 Nov 2026
export const released12 = (now = Date.now()) => now >= RELEASE_1_2;

/** Quickzy 1.4 (teachers and classes): released early, on the owner's word,
 *  at 10:25 AM in Amman (UTC+3) on 26 November 2026. */
export const RELEASE_1_4 = Date.UTC(2026, 10, 26, 7, 25, 0);
export const released14 = (now = Date.now()) => now >= RELEASE_1_4;

/** Every version and what changed lives in the Quickzy Archive. */
export const ARCHIVE_URL = 'https://archivedquickzy.web.app';

/** Quickzy 1.5, the Wild Rails update: 18 December 2026. */
export const RELEASE_1_5 = Date.UTC(2026, 11, 18, 0, 0, 0);
export const released15 = (now = Date.now()) => now >= RELEASE_1_5;

/** Shown in the sidebar and the update popup. */
export const VERSION = released15() ? '1.5' : released14() ? '1.4' : '1.3';
/** How the version is written where people see it: 1.5 comes out glitched. */
export const VERSION_LABEL = VERSION === '1.5' ? '1̨̬̬̙ͮ.͉̠͗5̷ͪͥͦ' : VERSION;

/** Pro for free, given by the owner: ugemnomads. (The rules hold the same list.) */
export const PRO_FREE = ['f4BZrMpjQnV2B7n3iKq68J8poJ63'];

/** Quickzy's test address: Quickzy Pro is only shown there for now. */
export const TEST_HOST = 'quickzy.is-my.app';
/** Supabase (public URL and publishable key). */
export const SUPABASE = {
  url: 'https://shzujparccfpnunfnhhk.supabase.co',
  key: 'sb_publishable_zLodYYp009iw0xnFb-6uyg_Rm-lOXgv',
};
