// data.js — Wild Rails: the numbers and the world, with no drawing in it,
// so the unit tests can check them.
//
// Wild Rails is a 90-day event: drive an old steam train 60 km through
// zombie country, past 6 bases (one every 10 km), looting houses and
// churches for coal, ammo and valuables on the way. There are no questions.
// Reaching the last base, Haven, wins the Wild Rails badge and 1000 coins.

export const DAY = 86400000;
/** The event runs for 90 days from its launch (dates in UTC). */
export const WILD_START = Date.UTC(2026, 11, 18);
export const WILD_ENDS = WILD_START + 90 * DAY - 1000;
export const wildOpen = (now = Date.now()) => now >= WILD_START && now <= WILD_ENDS;
export const wildDaysLeft = (now = Date.now()) => Math.max(0, Math.ceil((WILD_ENDS - now) / DAY));

export const FINISH_COINS = 1000;
export const SEG = 10000;               // metres between bases
export const BASES = [
  { km: 0, name: 'Dusty Junction', land: 'prairie' },
  { km: 10, name: 'Red Mesa', land: 'canyon' },
  { km: 20, name: 'Hollow Pines', land: 'pines' },
  { km: 30, name: 'Saltwater Flats', land: 'salt' },
  { km: 40, name: 'Ironpeak Pass', land: 'peaks' },
  { km: 50, name: 'Blackwater', land: 'badlands' },
  { km: 60, name: 'Haven', land: 'haven' },
];
// the six bases you reach on the way (Dusty Junction is where you start)
export const GOAL = 60000;
export const baseAt = (m) => BASES.findIndex((b) => Math.abs(b.km * 1000 - m) < 1);
/** Which stretch of line a distance is on: 0 to 5. */
export const segOf = (m) => Math.max(0, Math.min(5, Math.floor(m / SEG)));

export const LANDS = {
  prairie: { sky: ['#7cc4ff', '#ffe3a8'], far: '#c9a27a', mid: '#b8874f', ground: '#d8b277', dirt: '#a97c48', plant: 'cactus' },
  canyon: { sky: ['#ff9d6b', '#ffd7a0'], far: '#b8573a', mid: '#9c4129', ground: '#c9774a', dirt: '#8f4b2c', plant: 'rock' },
  pines: { sky: ['#8fb6d9', '#dfe9e8'], far: '#5b7d6a', mid: '#3c5e4c', ground: '#6f8a4f', dirt: '#4e5f35', plant: 'pine' },
  salt: { sky: ['#a9d6ff', '#f2f7ff'], far: '#b9c3cf', mid: '#d6dde4', ground: '#eef1f3', dirt: '#c4ccd3', plant: 'bones' },
  peaks: { sky: ['#6f8fc0', '#d4dcf0'], far: '#7d8596', mid: '#5c6475', ground: '#8d8a83', dirt: '#5f5a52', plant: 'pine' },
  badlands: { sky: ['#5b3a6e', '#e08a5a'], far: '#5d3a3a', mid: '#432828', ground: '#6e4a3a', dirt: '#4a2f25', plant: 'deadtree' },
  haven: { sky: ['#6fb7ff', '#fff0c2'], far: '#8bc27f', mid: '#5fa35a', ground: '#86c06a', dirt: '#5d8a45', plant: 'tree' },
};

/* ------------------------------------------------------------ the gear */

export const WEAPONS = {
  fists: { name: 'Fists', kind: 'melee', dmg: 12, range: 1.3, rate: 0.45, price: 0 },
  axe: { name: 'Axe', kind: 'melee', dmg: 34, range: 1.8, rate: 0.55, price: 45 },
  revolver: { name: 'Revolver', kind: 'gun', dmg: 26, range: 18, rate: 0.32, mag: 6, reload: 1.2, price: 70 },
  shotgun: { name: 'Shotgun', kind: 'gun', dmg: 15, pellets: 5, range: 9, rate: 0.75, mag: 2, reload: 1.5, price: 140 },
  rifle: { name: 'Rifle', kind: 'gun', dmg: 70, pierce: 3, range: 34, rate: 0.9, mag: 5, reload: 1.8, price: 220 },
};
export const WEAPON_ORDER = ['fists', 'axe', 'revolver', 'shotgun', 'rifle'];

export const ZOMBIES = {
  walker: { name: 'Walker', hp: 40, speed: 1.5, dmg: 8, cash: [2, 6], from: 0 },
  runner: { name: 'Runner', hp: 28, speed: 4.4, dmg: 6, cash: [3, 7], from: 1 },
  miner: { name: 'Lamp Miner', hp: 70, speed: 1.9, dmg: 12, cash: [5, 10], from: 2 },
  brute: { name: 'Brute', hp: 180, speed: 1.15, dmg: 24, cash: [12, 22], from: 3 },
  outlaw: { name: 'Dead Outlaw', hp: 90, speed: 2.4, dmg: 14, cash: [10, 18], from: 4 },
  // the boss at Haven: never turns up anywhere else
  werewolf: { name: 'The Werewolf Baron', hp: 1500, speed: 3.1, dmg: 16, cash: [0, 0], from: 99 },
};

/** Things you can carry. Valuables are sold when you reach a base. */
export const ITEMS = {
  coal: { name: 'Coal', fuel: 26, emoji: 'coal' },
  wood: { name: 'Firewood', fuel: 12, emoji: 'wood' },
  chair: { name: 'Old chair', fuel: 8, emoji: 'chair' },
  oil: { name: 'Lamp oil', fuel: 34, emoji: 'oil' },
  ammo: { name: 'Box of bullets', ammo: 10 },
  bandage: { name: 'Bandage', heal: 35 },
  cash: { name: 'Cash' },
  watch: { name: 'Pocket watch', value: 25 },
  silver: { name: 'Silver cup', value: 40 },
  gold: { name: 'Gold bar', value: 90 },
  candle: { name: 'Brass candlestick', value: 30 },
  dynamite: { name: 'Dynamite', boom: 1 },
  scrap: { name: 'Scrap wood', fuel: 7, emoji: 'wood' },
  corpse: { name: 'Body', fuel: 10, emoji: 'wood' },   // the dead burn too
  ring: { name: 'Gold ring', value: 55 },
  whiskey: { name: 'Old bottle', value: 15 },
  painting: { name: 'Old painting', value: 60 },
  teapot: { name: 'Silver teapot', value: 45 },
  deed: { name: 'Land deed', value: 75 },
};

/** Bounties: every zombie you stop is worth money at a base's bounty office. */
export const BOUNTY = { walker: 4, runner: 5, miner: 8, brute: 18, outlaw: 15 };
/** What each base's buyer pays extra for (half as much again). */
export const WANTED = { 1: ['watch', 'ring', 'whiskey'], 2: ['bounty'], 3: ['gold', 'silver', 'teapot'], 4: ['painting', 'candle', 'deed'], 5: ['bounty', 'gold'] };
/** The price of one thing at a base: an item id, or 'bounty:walker'. */
export function priceAt(id, base) {
  const bounty = id.startsWith('bounty:');
  const v = bounty ? BOUNTY[id.slice(7)] || 0 : ITEMS[id]?.value || 0;
  const want = (WANTED[base] || []).includes(bounty ? 'bounty' : id);
  return Math.round(v * (want ? 1.5 : 1));
}
/** Everything you could sell right now, as rows: [{ id, name, n, each, wanted }]. */
export function haulRows(run, base) {
  const rows = [];
  for (const [id, n] of Object.entries(run.haul || {})) if (n > 0 && ITEMS[id]) rows.push({ id, name: ITEMS[id].name, n, each: priceAt(id, base), wanted: (WANTED[base] || []).includes(id) });
  for (const [k, n] of Object.entries(run.bounty || {})) if (n > 0) rows.push({ id: `bounty:${k}`, name: `${ZOMBIES[k]?.name || k} bounty`, n, each: priceAt(`bounty:${k}`, base), wanted: (WANTED[base] || []).includes('bounty') });
  if (run.loot > 0) rows.push({ id: 'old', name: 'Valuables', n: 1, each: Math.round(run.loot), wanted: false });
  return rows;
}
/** What your haul is worth at plain prices (for the money counter). */
export const haulValue = (run) => haulRows(run, 0).reduce((t, r) => t + r.n * r.each, 0);
/** Sell one row (or all of it): takes it out of the run and returns the money. */
export function sellRow(run, row) {
  const got = row.n * row.each;
  if (row.id === 'old') run.loot = 0;
  else if (row.id.startsWith('bounty:')) delete run.bounty[row.id.slice(7)];
  else delete run.haul[row.id];
  run.cash += got;
  return got;
}

export const SHOP = [
  { id: 'coal', name: 'Sack of coal', note: '+3 coal', price: 30 },
  { id: 'ammo', name: 'Ammo crate', note: '+24 bullets', price: 30 },
  { id: 'bandage', name: 'Bandages', note: '+2 bandages', price: 25 },
  { id: 'dynamite', name: 'Dynamite', note: '+2 sticks', price: 40 },
  { id: 'axe', name: 'Axe', note: 'Strong hits up close', price: WEAPONS.axe.price, weapon: true },
  { id: 'revolver', name: 'Revolver', note: '6 shots', price: WEAPONS.revolver.price, weapon: true },
  { id: 'shotgun', name: 'Shotgun', note: 'Wide blast, short range', price: WEAPONS.shotgun.price, weapon: true },
  { id: 'rifle', name: 'Rifle', note: 'Long range, goes through 3', price: WEAPONS.rifle.price, weapon: true },
  { id: 'engine', name: 'Engine upgrade', note: '+14 km/h top speed', price: 160, upgrade: true, max: 3 },
  { id: 'firebox', name: 'Bigger firebox', note: 'Burns 15% less fuel', price: 140, upgrade: true, max: 3 },
  { id: 'plating', name: 'Armour plating', note: 'Zombies can\'t climb aboard while moving slowly', price: 180, upgrade: true, max: 1 },
];

/** A new run, as it is saved at the start and at each base. */
export function newRun() {
  return {
    m: 0, base: 0, cash: 40, hp: 100, fuel: 70,
    weapons: ['fists', 'revolver'], weapon: 'revolver', ammo: 18, mag: { revolver: 6 },
    bag: { coal: 1, bandage: 1, dynamite: 0 }, loot: 0, haul: {}, bounty: {},
    up: { engine: 0, firebox: 0, plating: 0 },
    kills: 0, looted: 0, time: 60, started: Date.now(),
  };
}

// a full run takes 30 to 45 minutes: about 40 at the base speed, less with engine upgrades
export const topSpeed = (up) => 24 + 4 * (up.engine || 0);
/** Fuel burnt per second at full throttle (the firebox makes it last). */
export const burnRate = (up, throttle) => (throttle <= 0 ? 0.04 : (0.25 + 0.55 * throttle) * (1 - 0.15 * (up.firebox || 0)));

/* ------------------------------------------------------------ the world */

/** A small seeded random number maker, so a stretch of line is the same every time. */
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));

function lootFor(kind, r, seg) {
  const out = [];
  const add = (id, n = 1) => out.push({ id, n });
  const rolls = { house: 3, barn: 3, church: 5, store: 4, bank: 4, sheriff: 3, mine: 3, wagon: 2, coalpile: 1, coalcar: 3, saloon: 4, graveyard: 3 }[kind] || 2;
  for (let i = 0; i < rolls; i++) {
    const x = r();
    if (kind === 'barn') add(x < 0.5 ? 'wood' : x < 0.8 ? 'coal' : 'chair', int(r, 1, 2));
    else if (kind === 'mine') add(x < 0.75 ? 'coal' : 'oil', int(r, 1, 3));
    else if (kind === 'coalpile') add('coal', int(r, 1, 2));
    else if (kind === 'coalcar') add(x < 0.8 ? 'coal' : 'oil', int(r, 1, 2));
    else if (kind === 'saloon') add(x < 0.25 ? 'whiskey' : x < 0.45 ? 'cash' : x < 0.6 ? 'chair' : x < 0.75 ? 'bandage' : x < 0.88 ? 'watch' : 'ammo', x >= 0.45 && x < 0.6 ? 2 : 1);
    else if (kind === 'graveyard') add(x < 0.4 ? 'ring' : x < 0.7 ? 'watch' : x < 0.85 ? 'silver' : 'gold');
    else if (kind === 'church') add(x < 0.35 ? 'candle' : x < 0.55 ? 'silver' : x < 0.7 ? 'bandage' : x < 0.85 ? 'gold' : 'oil');
    else if (kind === 'bank') add(x < 0.4 ? 'gold' : x < 0.7 ? 'cash' : x < 0.85 ? 'deed' : 'watch', 1);
    else if (kind === 'sheriff') add(x < 0.5 ? 'ammo' : x < 0.75 ? 'dynamite' : 'bandage', x < 0.5 ? 2 : 1);
    else if (kind === 'store') add(x < 0.28 ? 'ammo' : x < 0.45 ? 'bandage' : x < 0.62 ? 'oil' : x < 0.76 ? 'cash' : x < 0.88 ? 'teapot' : 'dynamite');
    else add(x < 0.2 ? 'chair' : x < 0.34 ? 'coal' : x < 0.46 ? 'cash' : x < 0.56 ? 'watch' : x < 0.66 ? 'ammo' : x < 0.75 ? 'bandage' : x < 0.83 ? 'silver' : x < 0.89 ? 'painting' : x < 0.95 ? 'teapot' : 'wood');
  }
  for (const it of out) if (it.id === 'cash') it.n = int(r, 8, 20) + seg * 4;
  return out;
}

/**
 * The places along one stretch of line (between two bases): houses all the
 * way, one church, a store, a sheriff's office or a bank, a barn or a mine.
 * Every place has its loot and the zombies waiting in it.
 */
export function makeStretch(seg, seed = 7) {
  const r = seeded(seed * 1000 + seg * 97 + 13);
  const start = seg * SEG + 500;
  const stop = (seg + 1) * SEG - 700;
  const sites = [];
  const special = ['church', pick(r, ['store', 'sheriff']), pick(r, ['bank', 'store', 'sheriff']), pick(r, ['barn', 'mine'])];
  let x = start;
  let i = 0;
  while (x < stop) {
    const kind = i % 3 === 1 && special.length ? special.shift() : i % 3 === 0 ? 'house' : pick(r, ['house', 'house', 'house', 'house', 'house', 'barn', 'wagon', 'saloon', 'coalcar', 'graveyard']);
    const side = r() < 0.5 ? -1 : 1;
    const zombies = kind === 'wagon' || kind === 'coalcar' ? int(r, 0, 1) : kind === 'graveyard' ? int(r, 3, 5) + seg : kind === 'church' ? int(r, 3, 5) + seg : int(r, 1, 2) + Math.floor(seg / 2);
    sites.push({ id: `${seg}-${i}`, kind, x: Math.round(x), side, loot: lootFor(kind, r, seg), zombies, weapon: kind === 'sheriff' && r() < 0.6 ? pick(r, ['shotgun', 'rifle', 'axe']) : kind === 'church' && r() < 0.4 ? 'shotgun' : null });
    x += 420 + r() * 620;
    i++;
  }
  // coal piles beside the line, quick to grab, about one every kilometre
  for (let cx = start + 300 + r() * 400; cx < stop; cx += 850 + r() * 600) {
    if (sites.some((p) => Math.abs(p.x - cx) < 60)) continue;
    sites.push({ id: `${seg}-c${Math.round(cx)}`, kind: 'coalpile', x: Math.round(cx), side: 1, loot: lootFor('coalpile', r, seg), zombies: r() < 0.35 ? 1 : 0, weapon: null });
  }
  return sites.sort((a, b) => a.x - b.x);
}

/** Which zombies can turn up on a stretch, weighted toward the easy ones. */
export function zombieKind(seg, r = Math.random) {
  const pool = Object.entries(ZOMBIES).filter(([, z]) => z.from <= seg).map(([id]) => id);
  const weights = pool.map((id, k) => (id === 'walker' ? 5 : 3 - Math.min(2, k * 0.4)));
  let roll = r() * weights.reduce((a, b) => a + b, 0);
  for (let k = 0; k < pool.length; k++) { if (roll < weights[k]) return pool[k]; roll -= weights[k]; }
  return 'walker';
}

/** Selling what you carry at a base. */
export const sellValue = (loot) => Math.round(loot || 0);

/** One full day is 12 minutes: 8 of day, a long dusk, 2.5 of night, then dawn. */
export const DAY_LEN = 720;
export const DUSK = 480;
export function lightAt(time) {
  const t = ((time % DAY_LEN) + DAY_LEN) % DAY_LEN;
  if (t < DUSK) return 1;
  if (t < DUSK + 60) return 1 - (t - DUSK) / 60;
  if (t < 690) return 0;
  return (t - 690) / 30;
}
/** Seconds until the sun starts going down (0 once it has). */
export const untilDusk = (time) => { const t = ((time % DAY_LEN) + DAY_LEN) % DAY_LEN; return t < DUSK ? DUSK - t : 0; };
export const isNight = (time) => lightAt(time) < 0.35;
