// raid-coins.js — the coins earned in Train Travel zombie raids this game.
// They are added to the game's own coins when the reward is claimed.

export const RAID_CAP = 30;
let coins = 0;
export const raidCoins = () => coins;
export const addRaidCoins = (n) => { coins = Math.min(RAID_CAP, coins + n); return coins; };
export const resetRaidCoins = () => { coins = 0; };
/** Take them (once): the reward screen calls this. */
export const takeRaidCoins = () => { const n = coins; coins = 0; return n; };
