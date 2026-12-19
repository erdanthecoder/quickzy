// zombie-raid.js — during the Wild Rails event, the dead sometimes block the
// line in Train Travel. Jump out, tap them to stop them (12 seconds), and
// each one stopped is a Quickzy coin, added when the game's reward is given.
// It's always optional: ignore it and it goes away.

import { h } from '../ui/dom.js';
import { wildOpen } from './wildrails/data.js';
import { wildSfx } from './sound.js';
import { addRaidCoins, raidCoins, resetRaidCoins, RAID_CAP } from './raid-coins.js';
import { icon } from '../ui/icons.js';

const RAID_LEN = 12;
const PER_RAID = 15;

export function mountRaids(stage, { first = 40, gap = [60, 100], max = 3, now = Date.now } = {}) {
  if (!wildOpen(now())) return () => {};
  resetRaidCoins();
  let timer = 0; let raids = 0; let gone = false; let cleanup = null;
  const schedule = (secs) => { timer = setTimeout(offer, secs * 1000); };

  function offer() {
    if (gone || raids >= max || raidCoins() >= RAID_CAP) return;
    raids++;
    wildSfx('groan');
    const card = h('div', { class: 'zr-offer' },
      h('span', { class: 'zr-offer-ic' }, icon('skull', { size: 28 })),
      h('span', { class: 'grow' }, h('b', {}, 'Zombies on the line!'), h('small', {}, 'Jump out and stop them for coins')),
      h('button', { class: 'zr-go', type: 'button', onclick: () => { card.remove(); fight(); } }, 'Jump out'));
    stage.append(card);
    const t = setTimeout(() => { card.remove(); if (!gone) schedule(gap[0] + Math.random() * (gap[1] - gap[0])); }, 8000);
    card.addEventListener('click', () => clearTimeout(t), { once: true });
  }

  function fight() {
    const canvas = h('canvas', { class: 'zr-canvas' });
    const info = h('div', { class: 'zr-info' });
    const box = h('div', { class: 'zr', role: 'dialog', 'aria-label': 'Zombie raid' }, canvas, info);
    stage.append(box);
    const g = canvas.getContext('2d');
    let W = 0; let H = 0; let raf = 0; let t0 = 0; let t = 0; let got = 0; let spawnT = 0;
    const zs = [];
    const pops = [];
    const size = () => { const d = Math.min(2, window.devicePixelRatio || 1); W = box.clientWidth; H = box.clientHeight; canvas.width = W * d; canvas.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); };
    size();
    const hitTest = (e) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left; const y = e.clientY - r.top;
      const z = zs.filter((q) => !q.dead && Math.abs(q.x - x) < q.s * 18 && y > H * 0.78 - q.s * 64 && y < H * 0.78 + 6).sort((a, b) => b.s - a.s)[0];
      wildSfx('revolver');
      pops.push({ x, y, t: 0, text: '' });
      if (!z) return;
      z.hp--;
      if (z.hp <= 0) {
        z.dead = true; z.dt = 0;
        if (got < PER_RAID) { got++; addRaidCoins(1); pops.push({ x: z.x, y: H * 0.78 - z.s * 70, t: 0, text: '+1 coin' }); }
        wildSfx('die');
      } else wildSfx('hit');
    };
    canvas.addEventListener('pointerdown', hitTest);
    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (!t0) t0 = now;
      const dt = Math.min(0.05, (now - t0) / 1000 - t);
      t = (now - t0) / 1000;
      spawnT -= dt;
      if (spawnT <= 0 && t < RAID_LEN - 1) {
        spawnT = 0.45 + Math.random() * 0.5;
        const side = Math.random() < 0.5 ? -1 : 1;
        const big = Math.random() < 0.15;
        zs.push({ x: side < 0 ? -30 : W + 30, dir: -side, s: big ? 1.5 : 0.9 + Math.random() * 0.3, hp: big ? 3 : 1, sp: big ? 40 : 60 + Math.random() * 50, dead: false, ph: Math.random() * 6 });
      }
      // a dusk sky behind the stopped train
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#1a1036'); sky.addColorStop(0.7, '#a8503a'); sky.addColorStop(1, '#3a1d14');
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      g.fillStyle = '#2a1410'; g.fillRect(0, H * 0.78, W, H);
      g.fillStyle = '#120a10'; g.fillRect(W * 0.3, H * 0.78 - 70, W * 0.4, 62);
      g.fillRect(W * 0.62, H * 0.78 - 110, 22, 50);
      for (const wx of [0.34, 0.42, 0.58, 0.66]) { g.beginPath(); g.arc(W * wx, H * 0.78 - 10, 12, 0, 7); g.fill(); }
      for (const z of zs) {
        if (z.dead) { z.dt += dt; if (z.dt > 0.6) continue; }
        else {
          z.x += z.dir * z.sp * dt;
          if ((z.dir > 0 && z.x > W * 0.3) || (z.dir < 0 && z.x < W * 0.7)) { z.dead = true; z.dt = 0.6; continue; }
        }
        const k = z.s; const step = Math.sin(t * 8 + z.ph) * 4;
        g.save(); g.translate(z.x, H * 0.78); g.globalAlpha = z.dead ? 1 - z.dt / 0.6 : 1; if (z.dead) g.rotate(z.dir * -z.dt * 2);
        g.scale(z.dir * k, k);
        g.fillStyle = '#2b2b33'; g.fillRect(-7 + step, -22, 6, 22); g.fillRect(1 - step, -22, 6, 22);
        g.fillStyle = '#4a5a7a'; g.fillRect(-9, -46, 18, 25);
        g.fillStyle = '#7fa860'; g.fillRect(4, -44, 20, 5); g.fillRect(2, -36, 20, 5); g.fillRect(-9, -66, 18, 19);
        g.fillStyle = '#ff2d2d'; g.fillRect(2, -60, 4, 3); g.fillRect(-4, -60, 4, 3);
        g.restore();
      }
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i]; p.t += dt;
        if (p.t > 0.8) { pops.splice(i, 1); continue; }
        if (p.text) { g.globalAlpha = 1 - p.t / 0.8; g.fillStyle = '#ffcd1f'; g.font = '900 22px Rubik, sans-serif'; g.textAlign = 'center'; g.fillText(p.text, p.x, p.y - p.t * 40); g.globalAlpha = 1; }
        else if (p.t < 0.1) { g.fillStyle = 'rgba(255,240,170,.9)'; g.beginPath(); g.arc(p.x, p.y, 14, 0, 7); g.fill(); }
      }
      info.replaceChildren(h('b', {}, `${got} stopped`), h('span', {}, `${Math.max(0, Math.ceil(RAID_LEN - t))}s`), h('small', {}, 'Tap the zombies!'));
      if (t > RAID_LEN) end();
    }
    raf = requestAnimationFrame(frame);
    function end() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', hitTest);
      box.replaceChildren(h('div', { class: 'zr-done' }, h('b', {}, got ? `+${got} coins` : 'They got away'), h('small', {}, got ? 'Added when the game ends' : 'Back on the train!')));
      wildSfx(got ? 'cash' : 'whistle');
      setTimeout(() => box.remove(), 1600);
      cleanup = null;
      if (!gone) schedule(gap[0] + Math.random() * (gap[1] - gap[0]));
    }
    cleanup = () => { cancelAnimationFrame(raf); box.remove(); };
  }

  schedule(first ? first + Math.random() * 20 : 1);
  return () => { gone = true; clearTimeout(timer); if (cleanup) cleanup(); stage.querySelectorAll('.zr-offer').forEach((e) => e.remove()); };
}
