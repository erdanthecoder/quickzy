// lang-data.js — Languages of the World: the words, the flags and the 16
// levels of mini activities. Pure data and question makers (no screen), so
// the levels can be checked by the unit tests and played with no internet.

/**
 * Each language: how to say hello and thank you (in its own writing, and in
 * Latin letters for reading aloud and for the spelling games), 1-2-3, where
 * it is spoken (a flag drawn by flagSVG), its alphabet, and a speech code so
 * the device can say the word out loud when it has a voice for it.
 */
export const LANGS = [
  { id: 'es', name: 'Spanish', flag: 'es', country: 'Spain', script: 'Latin', hello: 'Hola', helloL: 'HOLA', thanks: 'Gracias', thanksL: 'GRACIAS', nums: ['uno', 'dos', 'tres'], speech: 'es-ES' },
  { id: 'fr', name: 'French', flag: 'fr', country: 'France', script: 'Latin', hello: 'Bonjour', helloL: 'BONJOUR', thanks: 'Merci', thanksL: 'MERCI', nums: ['un', 'deux', 'trois'], speech: 'fr-FR' },
  { id: 'de', name: 'German', flag: 'de', country: 'Germany', script: 'Latin', hello: 'Hallo', helloL: 'HALLO', thanks: 'Danke', thanksL: 'DANKE', nums: ['eins', 'zwei', 'drei'], speech: 'de-DE' },
  { id: 'it', name: 'Italian', flag: 'it', country: 'Italy', script: 'Latin', hello: 'Ciao', helloL: 'CIAO', thanks: 'Grazie', thanksL: 'GRAZIE', nums: ['uno', 'due', 'tre'], speech: 'it-IT' },
  { id: 'pt', name: 'Portuguese', flag: 'br', country: 'Brazil', script: 'Latin', hello: 'Olá', helloL: 'OLA', thanks: 'Obrigado', thanksL: 'OBRIGADO', nums: ['um', 'dois', 'três'], speech: 'pt-BR' },
  { id: 'tr', name: 'Turkish', flag: 'tr', country: 'Turkey', script: 'Latin', hello: 'Merhaba', helloL: 'MERHABA', thanks: 'Teşekkürler', thanksL: 'TESEKKURLER', nums: ['bir', 'iki', 'üç'], speech: 'tr-TR' },
  { id: 'ru', name: 'Russian', flag: 'ru', country: 'Russia', script: 'Cyrillic', hello: 'Привет', helloL: 'PRIVET', thanks: 'Спасибо', thanksL: 'SPASIBO', nums: ['один', 'два', 'три'], speech: 'ru-RU' },
  { id: 'ky', name: 'Kyrgyz', flag: 'kg', country: 'Kyrgyzstan', script: 'Cyrillic', hello: 'Салам', helloL: 'SALAM', thanks: 'Рахмат', thanksL: 'RAKHMAT', nums: ['бир', 'эки', 'үч'], speech: 'ky-KG' },
  { id: 'el', name: 'Greek', flag: 'gr', country: 'Greece', script: 'Greek', hello: 'Γεια σου', helloL: 'YIASOU', thanks: 'Ευχαριστώ', thanksL: 'EFHARISTO', nums: ['ένα', 'δύο', 'τρία'], speech: 'el-GR' },
  { id: 'ar', name: 'Arabic', flag: 'sa', country: 'Saudi Arabia', script: 'Arabic', hello: 'مرحبا', helloL: 'MARHABA', thanks: 'شكرا', thanksL: 'SHUKRAN', nums: ['واحد', 'اثنان', 'ثلاثة'], speech: 'ar-SA' },
  { id: 'hi', name: 'Hindi', flag: 'in', country: 'India', script: 'Devanagari', hello: 'नमस्ते', helloL: 'NAMASTE', thanks: 'धन्यवाद', thanksL: 'DHANYAVAD', nums: ['एक', 'दो', 'तीन'], speech: 'hi-IN' },
  { id: 'zh', name: 'Chinese', flag: 'cn', country: 'China', script: 'Chinese characters', hello: '你好', helloL: 'NIHAO', thanks: '谢谢', thanksL: 'XIEXIE', nums: ['一', '二', '三'], speech: 'zh-CN' },
  { id: 'ja', name: 'Japanese', flag: 'jp', country: 'Japan', script: 'Japanese kana', hello: 'こんにちは', helloL: 'KONNICHIWA', thanks: 'ありがとう', thanksL: 'ARIGATO', nums: ['いち', 'に', 'さん'], speech: 'ja-JP' },
  { id: 'ko', name: 'Korean', flag: 'kr', country: 'South Korea', script: 'Hangul', hello: '안녕하세요', helloL: 'ANNYEONG', thanks: '감사합니다', thanksL: 'GAMSAHAMNIDA', nums: ['하나', '둘', '셋'], speech: 'ko-KR' },
];
export const LANG = new Map(LANGS.map((l) => [l.id, l]));

/** The alphabets, with a few letters of each to recognise them by. */
export const SCRIPTS = [
  ['Latin', 'A b C d E f'], ['Cyrillic', 'Ж Д Я ф ш Ю'], ['Greek', 'Α β Γ δ Ω λ'], ['Arabic', 'ا ب ت ج د ر'],
  ['Devanagari', 'क ख ग घ न म'], ['Chinese characters', '山 水 人 火 日 月'], ['Japanese kana', 'あ か さ た な ひ'], ['Hangul', '가 나 다 라 마 바'],
];

/** Small, simple flags (60 × 40), so they look the same on every computer. */
export function flagSVG(code) {
  const stripes = (dir, cols) => cols.map((c, i) => (dir === 'h'
    ? `<rect y="${(40 / cols.length) * i}" width="60" height="${40 / cols.length + 0.5}" fill="${c}"/>`
    : `<rect x="${(60 / cols.length) * i}" width="${60 / cols.length + 0.5}" height="40" fill="${c}"/>`)).join('');
  const star = (cx, cy, r, fill) => {
    const p = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.42 : r; p.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`); }
    return `<polygon points="${p.join(' ')}" fill="${fill}"/>`;
  };
  const body = {
    es: `${stripes('h', ['#c60b1e', '#ffc400', '#ffc400', '#c60b1e'])}`,
    fr: stripes('v', ['#0055a4', '#ffffff', '#ef4135']),
    de: stripes('h', ['#000000', '#dd0000', '#ffce00']),
    it: stripes('v', ['#009246', '#ffffff', '#ce2b37']),
    ru: stripes('h', ['#ffffff', '#0039a6', '#d52b1e']),
    br: '<rect width="60" height="40" fill="#009c3b"/><polygon points="30,5 55,20 30,35 5,20" fill="#ffdf00"/><circle cx="30" cy="20" r="8" fill="#002776"/>',
    tr: `<rect width="60" height="40" fill="#e30a17"/><circle cx="22" cy="20" r="10" fill="#fff"/><circle cx="25" cy="20" r="8" fill="#e30a17"/>${star(36, 20, 5, '#fff')}`,
    kg: '<rect width="60" height="40" fill="#e8112d"/><circle cx="30" cy="20" r="11" fill="#ffef00"/><circle cx="30" cy="20" r="6" fill="#e8112d"/><path d="M24 20h12M30 14v12" stroke="#ffef00" stroke-width="1.6"/>',
    gr: `${stripes('h', ['#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf'])}<rect width="22" height="22" fill="#0d5eaf"/><path d="M11 0v22M0 11h22" stroke="#fff" stroke-width="4.4"/>`,
    sa: '<rect width="60" height="40" fill="#006c35"/><path d="M14 16h32M16 19h28" stroke="#fff" stroke-width="1.6"/><path d="M16 27h26l3 -2" stroke="#fff" stroke-width="2" fill="none"/>',
    in: `${stripes('h', ['#ff9933', '#ffffff', '#138808'])}<circle cx="30" cy="20" r="5" fill="none" stroke="#000080" stroke-width="1.4"/>`,
    cn: `<rect width="60" height="40" fill="#de2910"/>${star(11, 10, 6, '#ffde00')}${star(21, 4, 2, '#ffde00')}${star(24, 9, 2, '#ffde00')}${star(24, 15, 2, '#ffde00')}${star(21, 19, 2, '#ffde00')}`,
    jp: '<rect width="60" height="40" fill="#fff"/><circle cx="30" cy="20" r="11" fill="#bc002d"/>',
    kr: '<rect width="60" height="40" fill="#fff"/><path d="M20 20a10 10 0 0 1 20 0z" fill="#cd2e3a"/><path d="M20 20a10 10 0 0 0 20 0z" fill="#0047a0"/><g stroke="#000" stroke-width="2"><path d="M6 8l6 -4M8 11l6 -4M46 4l6 4M48 7l6 4M6 32l6 4M8 29l6 4M46 36l6 -4M48 33l6 -4"/></g>',
    gb: '<rect width="60" height="40" fill="#012169"/><path d="M0 0l60 40M60 0L0 40" stroke="#fff" stroke-width="7"/><path d="M0 0l60 40M60 0L0 40" stroke="#c8102e" stroke-width="2.5"/><path d="M30 0v40M0 20h60" stroke="#fff" stroke-width="11"/><path d="M30 0v40M0 20h60" stroke="#c8102e" stroke-width="6"/>',
  }[code] || '<rect width="60" height="40" fill="#ccc"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40" class="flag" role="img"><clipPath id="fc-${code}"><rect width="60" height="40" rx="4"/></clipPath><g clip-path="url(#fc-${code})">${body}</g><rect width="60" height="40" rx="4" fill="none" stroke="rgba(0,0,0,.15)"/></svg>`;
}

/* ------------------------------------------------------------ question makers */

/** Shuffle a copy (rnd is Math.random unless a test passes its own). */
export function shuffle(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const pickN = (arr, n, rnd) => shuffle(arr, rnd).slice(0, n);
const pool = (ids) => (ids ? ids.map((i) => LANG.get(i)) : LANGS);

/** A four-choice question: { kind:'pick', prompt, show (big word/flag/letters), say, choices, answer }. */
function choiceQ(prompt, show, right, wrongs, rnd, extra = {}) {
  const choices = shuffle([right, ...pickN(wrongs.filter((w) => w !== right), 3, rnd)], rnd);
  return { kind: 'pick', prompt, show, choices, answer: choices.indexOf(right), ...extra };
}

const MAKERS = {
  // "Hola" — which language says hello like this?
  hello: (L, rnd) => choiceQ('Which language says hello like this?', { word: L.hello, latin: L.script === 'Latin' ? '' : L.helloL }, L.name, LANGS.map((x) => x.name), rnd, { say: [L.hello, L.speech] }),
  thanks: (L, rnd) => choiceQ('Which language says thank you like this?', { word: L.thanks, latin: L.script === 'Latin' ? '' : L.thanksL }, L.name, LANGS.map((x) => x.name), rnd, { say: [L.thanks, L.speech] }),
  // a flag: which language do they speak there?
  flag: (L, rnd) => choiceQ(`People in ${L.country} mostly speak…`, { flag: L.flag }, L.name, LANGS.map((x) => x.name), rnd),
  // which alphabet is this?
  script: (_, rnd, k = Math.floor(rnd() * SCRIPTS.length)) => choiceQ('Which alphabet is this?', { word: SCRIPTS[k][1] }, SCRIPTS[k][0], SCRIPTS.map((s) => s[0]), rnd),
  // "dos" is which number?
  number: (L, rnd) => { const n = Math.floor(rnd() * 3); return choiceQ(`In ${L.name}, "${L.nums[n]}" means…`, { word: L.nums[n] }, ['One', 'Two', 'Three'][n], ['One', 'Two', 'Three', 'Four', 'Ten'], rnd, { say: [L.nums[n], L.speech] }); },
  // how do you say hello in …?
  sayHello: (L, rnd) => choiceQ(`How do you say hello in ${L.name}?`, { flag: L.flag }, L.hello, LANGS.map((x) => x.hello), rnd),
  // which is NOT hello?
  odd: (L, rnd) => {
    const hellos = pickN(LANGS.filter((x) => x !== L), 3, rnd).map((x) => x.hello);
    const choices = shuffle([...hellos, L.thanks], rnd);
    return { kind: 'pick', prompt: 'Odd one out: which one is NOT a way to say hello?', show: null, choices, answer: choices.indexOf(L.thanks) };
  },
};

/** Pairs for match and memory games: [left, right] text (or {flag}). */
const PAIRS = {
  hello: (L) => [L.hello, L.name],
  thanks: (L) => [L.thanks, L.name],
  flag: (L) => [{ flag: L.flag }, L.name],
  meaning: (L) => [L.hello, 'Hello'],
};

/**
 * The 16 levels. Each has a title, a line on what to do, an activity kind and
 * what to build it from. `make(rnd)` returns the rounds to play.
 */
export const LEVELS = [
  { title: 'Say hello', how: 'Tap the language that says hello like this.', kind: 'pick', from: 'hello', langs: ['es', 'fr', 'de', 'it', 'ky', 'ja'], n: 6 },
  { title: 'Hello pairs', how: 'Match each hello to its language.', kind: 'match', from: 'hello', langs: ['es', 'fr', 'de', 'it', 'ky'] },
  { title: 'Thank you!', how: 'Which language says thank you like this?', kind: 'pick', from: 'thanks', langs: ['es', 'fr', 'de', 'ja', 'ky', 'ru'], n: 6 },
  { title: 'Flags', how: 'Look at the flag. What do people speak there?', kind: 'pick', from: 'flag', langs: ['es', 'fr', 'de', 'it', 'ja', 'pt', 'ru', 'ky'], n: 7 },
  { title: 'Memory: hello', how: 'Flip two cards. Find each hello and its language.', kind: 'memory', from: 'hello', langs: ['es', 'fr', 'it', 'ja', 'tr', 'ky'] },
  { title: 'Spell hello', how: 'Tap the letters in order to spell the word.', kind: 'build', from: 'hello', langs: ['es', 'it', 'de', 'ky', 'tr'] },
  { title: 'Alphabets', how: 'Which alphabet are these letters from?', kind: 'pick', from: 'script', n: 7 },
  { title: 'Hello or thank you?', how: 'Put each word in the right box.', kind: 'sort', from: 'hellothanks', langs: ['es', 'fr', 'de', 'it', 'ja', 'ru', 'tr', 'pt'] },
  { title: 'Count to three', how: 'What number is this word?', kind: 'pick', from: 'number', langs: ['es', 'fr', 'de', 'it', 'tr', 'ja', 'zh'], n: 7 },
  { title: 'Thank-you pairs', how: 'Match each thank you to its language.', kind: 'match', from: 'thanks', langs: ['it', 'pt', 'ru', 'ar', 'hi', 'zh'] },
  { title: 'Memory: flags', how: 'Find each flag and the language spoken there.', kind: 'memory', from: 'flag', langs: ['ko', 'zh', 'hi', 'el', 'ar', 'tr'] },
  { title: 'Spell thank you', how: 'Spell how to say thank you.', kind: 'build', from: 'thanks', langs: ['fr', 'de', 'ky', 'ja', 'ar', 'it'] },
  { title: 'Sort the alphabets', how: 'Is the word written in Latin letters, Cyrillic, or something else?', kind: 'sort', from: 'scripts', langs: ['es', 'de', 'ru', 'ky', 'el', 'ja', 'ar', 'tr', 'ko'] },
  { title: 'Odd one out', how: 'Find the word that is NOT hello.', kind: 'pick', from: 'odd', n: 6 },
  { title: 'Hello, world', how: 'Pick how to say hello in each language.', kind: 'pick', from: 'sayHello', langs: ['ko', 'hi', 'ar', 'zh', 'el', 'pt', 'tr'], n: 7 },
  { title: 'World tour: speed round', how: 'Everything you learned, against the clock! 60 seconds: get as many right as you can.', kind: 'speed', seconds: 60, target: [8, 13, 18] },
];

/** The rounds for level i (0-based). */
export function makeLevel(i, rnd = Math.random) {
  const lv = LEVELS[i];
  const langs = pool(lv.langs);
  if (lv.kind === 'pick') {
    if (lv.from === 'script') {
      // a different alphabet each time
      return shuffle(SCRIPTS.map((_, k) => k), rnd).slice(0, lv.n).map((k) => MAKERS.script(null, rnd, k));
    }
    const list = lv.from === 'odd' ? pickN(LANGS, lv.n, rnd) : shuffle(langs, rnd).slice(0, lv.n);
    return list.map((L) => MAKERS[lv.from](L, rnd));
  }
  if (lv.kind === 'match' || lv.kind === 'memory') {
    return [{ kind: lv.kind, pairs: shuffle(langs, rnd).map((L) => PAIRS[lv.from](L)) }];
  }
  if (lv.kind === 'build') {
    return shuffle(langs, rnd).map((L) => {
      const word = lv.from === 'hello' ? L.helloL : L.thanksL;
      const extra = pickN('AEIOURSTNLKMH'.split('').filter((c) => !word.includes(c)), Math.min(3, Math.max(1, 9 - word.length)), rnd);
      return { kind: 'build', prompt: `${lv.from === 'hello' ? 'Hello' : 'Thank you'} in ${L.name}`, flag: L.flag, word, native: lv.from === 'hello' ? L.hello : L.thanks, tiles: shuffle([...word.split(''), ...extra], rnd), say: [lv.from === 'hello' ? L.hello : L.thanks, L.speech] };
    });
  }
  if (lv.kind === 'sort') {
    if (lv.from === 'hellothanks') {
      const items = shuffle(langs.flatMap((L) => [{ text: L.hello, box: 0, lang: L.name }, { text: L.thanks, box: 1, lang: L.name }]), rnd).slice(0, 10);
      return [{ kind: 'sort', boxes: ['Hello', 'Thank you'], items }];
    }
    const box = (L) => (L.script === 'Latin' ? 0 : L.script === 'Cyrillic' ? 1 : 2);
    const items = shuffle(langs.flatMap((L) => [{ text: L.hello, box: box(L), lang: L.name }, { text: L.thanks, box: box(L), lang: L.name }]), rnd).slice(0, 10);
    return [{ kind: 'sort', boxes: ['Latin letters', 'Cyrillic', 'Another alphabet'], items }];
  }
  if (lv.kind === 'speed') {
    // an endless mix, made as it is played
    const kinds = ['hello', 'thanks', 'flag', 'number', 'sayHello', 'script', 'odd'];
    return [{ kind: 'speed', seconds: lv.seconds, target: lv.target, next: (r = rnd) => MAKERS[kinds[Math.floor(r() * kinds.length)]](LANGS[Math.floor(r() * LANGS.length)], r) }];
  }
  return [];
}

/** Stars for a finished level: from mistakes, or for the speed round, from the score. */
export function starsFor(i, { mistakes = 0, score = 0 } = {}) {
  const lv = LEVELS[i];
  if (lv.kind === 'speed') return score >= lv.target[2] ? 3 : score >= lv.target[1] ? 2 : score >= lv.target[0] ? 1 : 0;
  return mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1;
}
