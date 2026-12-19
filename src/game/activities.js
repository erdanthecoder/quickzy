// activities.js — the rules of the offline Activities: eight quick games
// that need no quiz and no internet. The page (src/pages/activities.js)
// draws them; everything here is plain logic so it can be tested.

/** The activities: id, emoji, name, what you do, colour, medal scores [bronze, silver, gold]. */
export const ACTIVITIES = [
  { id: 'math', emoji: 'hash', name: 'Math Blitz', how: 'Solve as many sums as you can in 60 seconds. Combos score more.', col: '#6b4cff', medals: [600, 1400, 2600] },
  { id: 'memory', emoji: 'brain', name: 'Memory Match', how: 'Flip the cards and find all 8 pairs in as few moves as you can.', col: '#ff4772', medals: [300, 600, 850] },
  { id: 'scramble', emoji: 'type', name: 'Word Scramble', how: 'Unscramble the letters to find the word. 60 seconds.', col: '#12c9a6', medals: [400, 900, 1600] },
  { id: 'tap', emoji: 'target', name: 'Tap Rush', how: 'Tap the stars as they pop up. Never tap a bomb! 30 seconds.', col: '#ff8a2a', medals: [500, 1100, 1800] },
  { id: 'echo', emoji: 'music', name: 'Echo', how: 'Watch the colours light up, then play them back. It grows every round.', col: '#2f9bff', medals: [500, 900, 1400] },
  { id: 'clash', emoji: 'palette', name: 'Colour Clash', how: 'Does the ink colour match the word? Your brain will argue. 45 seconds.', col: '#e83e8c', medals: [500, 1100, 1800] },
  { id: 'higher', emoji: 'cards', name: 'Higher or Lower', how: 'Will the next card be higher or lower? Three lives.', col: '#f5b301', medals: [400, 1000, 1800] },
  { id: 'rain', emoji: 'cloud', name: 'Word Rain', how: 'Words fall from the sky. Type them before they land.', col: '#3c8dff', medals: [400, 1000, 1800] },
];

export const MEDALS = ['', 'bronze', 'silver', 'gold'];
/** 0 none, 1 bronze, 2 silver, 3 gold. */
export function medalFor(id, score) {
  const a = ACTIVITIES.find((x) => x.id === id);
  if (!a) return 0;
  return a.medals.filter((m) => score >= m).length;
}

/** A small seeded random, so the daily challenge is the same for everyone. */
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Today's challenge: one activity and a target score (its silver medal). */
export function dailyFor(day = dayKey()) {
  const n = [...day].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const a = ACTIVITIES[n % ACTIVITIES.length];
  return { id: a.id, target: a.medals[1], day };
}
/** The day before, as a key. */
export function prevDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1));
}
/** Update a daily streak when today's challenge is beaten. */
export function bumpStreak(daily = {}, day = dayKey()) {
  if (daily.last === day) return daily;
  const streak = daily.last === prevDay(day) ? (daily.streak || 0) + 1 : 1;
  return { last: day, streak, best: Math.max(daily.best || 0, streak) };
}
/** The streak still counts today if it was kept up yesterday or today. */
export function liveStreak(daily = {}, day = dayKey()) {
  return daily.last === day || daily.last === prevDay(day) ? daily.streak || 0 : 0;
}

export function shuffle(a, rnd = Math.random) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
const pick = (a, rnd) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi, rnd) => lo + Math.floor(rnd() * (hi - lo + 1));

/* ---------------------------------------------------------- Math Blitz */

/** A sum for this level (0 = easy): { text, answer, options[4] }. */
export function mathProblem(level, rnd = Math.random) {
  const lv = Math.min(level, 8);
  const ops = lv < 2 ? ['+', '-'] : lv < 4 ? ['+', '-', '×'] : ['+', '-', '×', '÷'];
  const op = pick(ops, rnd);
  const top = 10 + lv * 8;
  let a; let b; let answer;
  if (op === '+') { a = int(1, top, rnd); b = int(1, top, rnd); answer = a + b; }
  else if (op === '-') { a = int(2, top, rnd); b = int(1, a, rnd); answer = a - b; }
  else if (op === '×') { a = int(2, 4 + lv, rnd); b = int(2, 9 + Math.floor(lv / 2), rnd); answer = a * b; }
  else { b = int(2, 3 + lv, rnd); answer = int(2, 10, rnd); a = b * answer; }
  const set = new Set([answer]);
  const near = [1, -1, 2, -2, 10, -10, 3, 5];
  while (set.size < 4) {
    const v = answer + (op === '×' || op === '÷' ? pick([b, -b, 1, -1, 2], rnd) : pick(near, rnd)) * (set.size > 2 ? int(1, 2, rnd) : 1);
    if (v >= 0) set.add(v);
  }
  return { text: `${a} ${op} ${b}`, answer, options: shuffle([...set], rnd) };
}
/** Points for a right sum: more for a combo. */
export const mathPoints = (combo) => 100 + Math.min(combo, 10) * 20;

/* -------------------------------------------------------- Memory Match */

// card faces: icon names (see ui/icons.js)
export const FACES = ['star', 'bolt', 'heart', 'music', 'rocket', 'crown', 'gem', 'sun', 'drop', 'flame', 'coin', 'tree', 'ship', 'cube', 'snow', 'target'];
/** 16 cards: 8 pairs, shuffled. */
export function memoryDeck(rnd = Math.random) {
  const faces = shuffle(FACES, rnd).slice(0, 8);
  return shuffle([...faces, ...faces], rnd);
}
/** Score: fewer moves and less time is better. 8 moves is perfect. */
export function memoryScore(moves, seconds) {
  return Math.max(50, 1000 - Math.max(0, moves - 8) * 40 - Math.round(seconds) * 4);
}

/* ------------------------------------------------------- Word Scramble */

export const WORDS = {
  Animals: ['tiger', 'zebra', 'panda', 'eagle', 'shark', 'camel', 'koala', 'otter', 'whale', 'rabbit', 'parrot', 'turtle', 'monkey', 'giraffe', 'penguin', 'dolphin'],
  Food: ['pizza', 'apple', 'bread', 'pasta', 'mango', 'lemon', 'cheese', 'banana', 'cookie', 'carrot', 'noodle', 'tomato', 'pancake', 'avocado'],
  Space: ['moon', 'star', 'comet', 'orbit', 'earth', 'venus', 'rocket', 'planet', 'galaxy', 'meteor', 'saturn', 'jupiter', 'eclipse', 'asteroid'],
  School: ['book', 'chalk', 'ruler', 'paper', 'class', 'pencil', 'eraser', 'lesson', 'teacher', 'science', 'library', 'history', 'student'],
  Sports: ['golf', 'chess', 'rugby', 'tennis', 'soccer', 'hockey', 'boxing', 'skiing', 'karate', 'cricket', 'cycling', 'archery', 'swimming'],
};
/** A word to unscramble; never shown in its right order. */
export function scrambleWord(level, rnd = Math.random) {
  const topic = pick(Object.keys(WORDS), rnd);
  const max = 5 + Math.floor(level / 2);
  const list = WORDS[topic].filter((w) => w.length <= max);
  const word = pick(list.length ? list : WORDS[topic], rnd);
  let letters = shuffle([...word], rnd);
  for (let k = 0; k < 6 && letters.join('') === word; k++) letters = shuffle([...word], rnd);
  if (letters.join('') === word) letters = [...word].reverse();
  return { topic, word, letters };
}
export const scramblePoints = (word, hinted) => word.length * 40 - (hinted ? 60 : 0);

/* --------------------------------------------------------------- Echo */

export const ECHO_PADS = [
  { col: '#e21b3c', shape: 'triangle', note: 329.6 },
  { col: '#1368ce', shape: 'diamond', note: 392.0 },
  { col: '#d89e00', shape: 'circle', note: 523.3 },
  { col: '#26890c', shape: 'square', note: 659.3 },
];
export const echoPoints = (round) => round * 100;

/* --------------------------------------------------------- Colour Clash */

export const INKS = [['RED', '#e21b3c'], ['BLUE', '#1368ce'], ['GREEN', '#26890c'], ['YELLOW', '#d89e00'], ['PURPLE', '#7b2ff7']];
/** A word painted in an ink: about half the time they match. */
export function clashCard(rnd = Math.random) {
  const w = int(0, INKS.length - 1, rnd);
  const match = rnd() < 0.45;
  let ink = w;
  if (!match) while (ink === w) ink = int(0, INKS.length - 1, rnd);
  return { word: INKS[w][0], ink: INKS[ink][1], inkName: INKS[ink][0], match };
}

/* ------------------------------------------------------ Higher or Lower */

export function nextCard(prev, rnd = Math.random) {
  let v = int(1, 13, rnd);
  while (v === prev) v = int(1, 13, rnd);
  return v;
}
export const CARD_NAMES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
/** A riskier guess (the unlikely side) scores more. */
export function higherPoints(prev, guessHigher) {
  const above = 13 - prev; const below = prev - 1;
  const odds = (guessHigher ? above : below) / 12;
  return Math.round(50 + (1 - odds) * 200);
}

/* ------------------------------------------------------------ Word Rain */

export const RAIN_WORDS = ['cat', 'sun', 'sky', 'map', 'run', 'joy', 'fox', 'ice', 'tree', 'rain', 'blue', 'jump', 'star', 'fish', 'cake', 'game', 'quiz', 'moon', 'frog', 'kite', 'cloud', 'storm', 'happy', 'magic', 'river', 'quick', 'zebra', 'piano', 'smile', 'light', 'planet', 'rocket', 'puzzle', 'winter', 'garden', 'thunder', 'rainbow', 'balloon'];
/** A word for the rain: longer as you go. */
export function rainWord(level, rnd = Math.random) {
  const max = 4 + Math.floor(level / 3);
  return pick(RAIN_WORDS.filter((w) => w.length <= max), rnd);
}
export const rainPoints = (word, level) => word.length * 20 + level * 5;

/* ------------------------------- solo quiz modes: Boss Battle, Tournament */

// Boss Battle: three bosses, each tougher. Right answers hit the boss
// (harder when fast or on a streak); wrong answers let it hit you.
export const BOSSES = [
  { name: 'Slime King', face: 'drop', hp: 600, col: '#3ecf5a' },
  { name: 'Stone Golem', face: 'cube', hp: 900, col: '#8d8d9a' },
  { name: 'Shadow Dragon', face: 'flame', hp: 1300, col: '#8a2be2' },
];
/** How much one answer hurts the boss: 0 when wrong. */
export function bossHit(pts, streak) { return pts > 0 ? Math.round(pts / 4) + Math.min(streak, 6) * 15 : 0; }

// Tournament: points for where you finish in each game
export const CUP_POINTS = [10, 7, 5, 3, 1];
