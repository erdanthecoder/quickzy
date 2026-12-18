// cutscene.js — the Wild Rails films, drawn live with blocky characters.
//
// The opening (about 38 s): Baron Ashford, the richest man on the line, has
// his gold stolen by the dead. Under the full moon he turns into a werewolf
// and takes the end of the line, Haven, with an army of zombies.
// The face-off (8 s): both sides before the boss fight.
// The ending (about 31 s): the Baron falls, you sell him for $1,000, meet the
// King of Haven, ride on and find yourself back at the first base, the dead
// circle round you like guards, and you rise into the sky: 1,000 Quickzy
// coins and the Wild Rails badge.
// Skip works at any moment (the button, Esc, Enter or Space).

import { h } from '../../ui/dom.js';
import { blookImage } from '../../ui/blooks.js';
import { wildSfx } from '../sound.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const lerp = (a, b, k) => a + (b - a) * k;
const hash = (n) => { const x = Math.sin(n * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x); };

/* ------------------------------------------------------------ the runner */

function runFilm(len, label, render) {
  return new Promise((resolve) => {
    const canvas = h('canvas', { class: 'wrc-canvas' });
    const cap = h('div', { class: 'wrc-cap' });
    const skip = h('button', { class: 'wrc-skip', type: 'button' }, 'Skip ⏭');
    const el = h('div', { class: 'wrc', role: 'dialog', 'aria-label': label }, canvas, cap, skip);
    document.body.append(el);
    const g = canvas.getContext('2d');
    const k = { g, W: 0, H: 0, t: 0, dt: 0, bolt: 0, boltSeed: 1, fired: new Set(), bars: 1, smoke: [] };
    let raf = 0; let t0 = 0; let done = false; let lastCap = null;

    function size() {
      const d = Math.min(2, window.devicePixelRatio || 1);
      k.W = el.clientWidth; k.H = el.clientHeight;
      canvas.width = Math.round(k.W * d); canvas.height = Math.round(k.H * d);
      g.setTransform(d, 0, 0, d, 0, 0);
    }
    size();
    window.addEventListener('resize', size);
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      window.removeEventListener('keydown', key);
      el.classList.add('is-out');
      setTimeout(() => { el.remove(); resolve(); }, 450);
    };
    const key = (e) => { if (['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); finish(); } };
    window.addEventListener('keydown', key);
    skip.addEventListener('click', finish);
    window.__quickzyCutscene = { skip: finish, time: () => k.t, label };

    k.at = (time, id, fn) => { if (k.t >= time && !k.fired.has(id)) { k.fired.add(id); fn(); } };
    k.caption = (text, cls = '') => {
      if (text === lastCap) return;
      lastCap = text;
      cap.className = `wrc-cap ${cls}`;
      cap.replaceChildren(...(text ? [h('span', { class: 'wrc-line' }, text)] : []));
    };
    k.flash = (seed) => { k.bolt = 1; k.boltSeed = seed; wildSfx('thunder'); };

    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (!t0) t0 = now;
      const prev = k.t;
      k.t = (now - t0) / 1000;
      k.dt = Math.min(0.05, k.t - prev);
      k.bolt = Math.max(0, k.bolt - k.dt * 3);
      g.save();
      render(k);
      lightning(k); grain(k); letterbox(k);
      g.restore();
      if (k.t > len) finish();
    }
    raf = requestAnimationFrame(frame);
  });
}

/* ------------------------------------------------------------ scenery */

const GY = (k) => k.H * 0.78;
function sky(k, top, bottom) {
  const grd = k.g.createLinearGradient(0, 0, 0, GY(k));
  grd.addColorStop(0, top); grd.addColorStop(1, bottom);
  k.g.fillStyle = grd; k.g.fillRect(0, 0, k.W, k.H);
}
function stars(k, a, drift = 0) {
  const { g } = k; g.fillStyle = '#fff';
  for (let i = 0; i < 140; i++) {
    g.globalAlpha = a * (0.3 + 0.7 * Math.abs(Math.sin(k.t * 1.3 + i)));
    g.fillRect(((hash(i) * k.W * 1.3 - drift) % k.W + k.W) % k.W, hash(i + 7) * GY(k) * 0.75, 1.5, 1.5);
  }
  g.globalAlpha = 1;
}
function moon(k, x, y, r, red = 0) {
  const { g } = k;
  const halo = g.createRadialGradient(x, y, r * 0.8, x, y, r * 4);
  halo.addColorStop(0, red ? 'rgba(255,170,150,0.4)' : 'rgba(210,225,255,0.35)'); halo.addColorStop(1, 'rgba(210,225,255,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(x, y, r * 4, 0, 7); g.fill();
  g.fillStyle = red ? `rgb(255,${Math.round(244 - red * 70)},${Math.round(255 - red * 110)})` : '#f1f4ff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.fillStyle = 'rgba(150,160,200,0.4)';
  for (const [cx, cy, cr] of [[-0.3, -0.2, 0.2], [0.35, 0.3, 0.13], [0.1, -0.45, 0.09], [-0.1, 0.4, 0.11]]) { g.beginPath(); g.arc(x + r * cx, y + r * cy, r * cr, 0, 7); g.fill(); }
}
function hills(k, col, base, amp, off, f = 1) {
  const { g } = k;
  g.fillStyle = col; g.beginPath(); g.moveTo(0, k.H);
  for (let x = 0; x <= k.W + 10; x += 10) g.lineTo(x, base - amp * (0.6 * Math.sin((x + off) * 0.006 * f) + 0.4 * Math.sin((x + off) * 0.017 * f + 2)));
  g.lineTo(k.W, k.H); g.fill();
}
function ground(k, col) { k.g.fillStyle = col; k.g.fillRect(0, GY(k), k.W, k.H - GY(k)); }
function track(k, off, col = '#2a2024') {
  const { g } = k; const y = GY(k);
  g.fillStyle = col;
  for (let x = -((off % 34) + 34); x < k.W + 34; x += 34) g.fillRect(x, y + 4, 18, 6);
  g.fillStyle = '#8a8f99'; g.fillRect(0, y, k.W, 4);
}
function lightning(k) {
  if (k.bolt <= 0) return;
  const { g } = k;
  g.fillStyle = `rgba(220,230,255,${k.bolt * 0.55})`; g.fillRect(0, 0, k.W, k.H);
  g.strokeStyle = `rgba(255,255,255,${k.bolt})`; g.lineWidth = 3; g.beginPath();
  let x = k.W * (0.2 + hash(k.boltSeed) * 0.6); let y = 0; g.moveTo(x, y);
  for (let i = 0; i < 9; i++) { x += (hash(k.boltSeed + i) - 0.5) * 80; y += GY(k) * 0.08; g.lineTo(x, y); }
  g.stroke();
}
function grain(k) {
  const { g } = k;
  g.fillStyle = 'rgba(255,255,255,0.035)';
  for (let i = 0; i < 220; i++) g.fillRect(Math.random() * k.W, Math.random() * k.H, 1.5, 1.5);
  const v = g.createRadialGradient(k.W / 2, k.H / 2, k.H * 0.35, k.W / 2, k.H / 2, k.H);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = v; g.fillRect(0, 0, k.W, k.H);
}
function letterbox(k) {
  const b = k.H * 0.1 * k.bars;
  k.g.fillStyle = '#000'; k.g.fillRect(0, 0, k.W, b); k.g.fillRect(0, k.H - b, k.W, b);
}
function mansion(k, x, s, lit) {
  const { g } = k;
  g.save(); g.translate(x, GY(k)); g.scale(s, s);
  g.fillStyle = '#2a1a22'; g.fillRect(-170, -200, 340, 200);
  g.beginPath(); g.moveTo(-190, -196); g.lineTo(0, -290); g.lineTo(190, -196); g.fill();
  g.fillRect(-150, -270, 30, 60); g.fillRect(110, -260, 30, 60);
  for (let i = 0; i < 6; i++) g.fillRect(-140 + i * 56, -196, 14, 196);
  g.fillStyle = lit ? 'rgba(255,205,110,0.9)' : 'rgba(40,30,50,1)';
  for (const [wx, wy] of [[-120, -170], [-60, -170], [30, -170], [90, -170], [-120, -100], [90, -100]]) g.fillRect(wx, wy, 34, 46);
  g.fillStyle = '#3b2216'; g.fillRect(-26, -90, 52, 90);
  g.restore();
}
function trainSil(k, x, s, wheelA, light) {
  const { g } = k;
  g.save(); g.translate(x, GY(k)); g.scale(s, s);
  g.fillStyle = '#0d0b10';
  g.fillRect(-560, -46, 200, 18); g.fillRect(-340, -100, 110, 74); g.fillRect(-215, -165, 90, 140); g.fillRect(-230, -175, 120, 14);
  g.fillRect(-125, -130, 200, 96); g.fillRect(20, -205, 30, 75); g.fillRect(12, -215, 46, 14);
  g.beginPath(); g.moveTo(75, -40); g.lineTo(110, -6); g.lineTo(75, -6); g.fill();
  for (const [wx, r] of [[-520, 16], [-400, 16], [-310, 16], [-250, 16], [-170, 18], [-90, 32], [-10, 32], [55, 16]]) {
    g.beginPath(); g.arc(wx, -r, r, 0, 7); g.fill();
    g.strokeStyle = '#4a4550'; g.lineWidth = 3; g.beginPath(); g.moveTo(wx, -r); g.lineTo(wx + Math.cos(wheelA) * r * 0.8, -r + Math.sin(wheelA) * r * 0.8); g.stroke();
  }
  g.fillStyle = 'rgba(255,190,90,0.9)'; g.fillRect(-195, -150, 50, 30);
  if (light) {
    const beam = g.createLinearGradient(80, 0, 900, 0);
    beam.addColorStop(0, 'rgba(255,240,190,0.75)'); beam.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = beam; g.beginPath(); g.moveTo(80, -110); g.lineTo(900, -240); g.lineTo(900, 40); g.lineTo(80, -90); g.fill();
    g.fillStyle = '#fff6d0'; g.shadowColor = '#ffe9a0'; g.shadowBlur = 40; g.beginPath(); g.arc(80, -100, 13, 0, 7); g.fill(); g.shadowBlur = 0;
  }
  g.restore();
}
function puff(k, x, y, s) { k.smoke.push({ x, y, r: 10 * s, a: 0.6, vx: -60 * s - Math.random() * 40 * s, vy: -40 * s }); }
function drawSmoke(k, col) {
  const { g } = k;
  for (let i = k.smoke.length - 1; i >= 0; i--) {
    const p = k.smoke[i]; p.x += p.vx * k.dt; p.y += p.vy * k.dt; p.r += 26 * k.dt; p.a -= 0.25 * k.dt;
    if (p.a <= 0) { k.smoke.splice(i, 1); continue; }
    g.fillStyle = `rgba(${col},${p.a})`; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
  }
}

/* ------------------------------------------------------------ blocky people */

// Built from boxes like a toy figure: a square head, a square body, arms
// and legs as long blocks. u is the size of one block.
function body(k, x, y, u, o = {}) {
  const { g } = k;
  const { skin = '#f2c9a0', shirt = '#3b5ba8', pants = '#2a2a40', walk = 0, armL = 0, armR = 0, face = null, dir = 1, hat = null, extra = null, lean = 0 } = o;
  g.save(); g.translate(x, y); g.scale(dir, 1); g.rotate(lean);
  const leg = Math.sin(walk) * 0.5;
  const limb = (px, py, w, hh, ang, col) => { g.save(); g.translate(px, py); g.rotate(ang); g.fillStyle = col; g.fillRect(-w / 2, 0, w, hh); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(w / 6, 0, w / 3, hh); g.restore(); };
  limb(-u * 0.5, -u * 2, u, u * 2, leg, pants);
  limb(u * 0.5, -u * 2, u, u * 2, -leg, pants);
  g.fillStyle = shirt; g.fillRect(-u, -u * 4, u * 2, u * 2);
  g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(u * 0.4, -u * 4, u * 0.6, u * 2);
  limb(-u * 1.5, -u * 4, u, u * 2, armL - leg * 0.6, o.arms || shirt);
  limb(u * 1.5, -u * 4, u, u * 2, armR + leg * 0.6, o.arms || shirt);
  g.fillStyle = o.hands || skin; g.save(); g.translate(u * 1.5, -u * 4); g.rotate(armR + leg * 0.6); g.fillRect(-u / 2, u * 1.6, u, u * 0.4); g.restore();
  if (extra) extra(g, u);
  if (face && face.complete && face.naturalWidth) g.drawImage(face, -u * 1.05, -u * 6.1, u * 2.1, u * 2.1);
  else {
    g.fillStyle = skin; g.fillRect(-u, -u * 6, u * 2, u * 2);
    if (o.eyes !== false) { g.fillStyle = o.eyeCol || '#1d1a3a'; g.fillRect(u * 0.2, -u * 5.3, u * 0.3, u * 0.35); g.fillRect(-u * 0.5, -u * 5.3, u * 0.3, u * 0.35); }
  }
  if (hat) hat(g, u);
  g.restore();
}
const topHat = (g, u) => { g.fillStyle = '#17131a'; g.fillRect(-u * 1.4, -u * 6.15, u * 2.8, u * 0.35); g.fillRect(-u * 0.85, -u * 7.5, u * 1.7, u * 1.4); g.fillStyle = '#7a1d2a'; g.fillRect(-u * 0.85, -u * 6.5, u * 1.7, u * 0.25); };
const cowboyHat = (g, u) => { g.fillStyle = '#7a4f28'; g.fillRect(-u * 1.6, -u * 6.15, u * 3.2, u * 0.35); g.fillRect(-u * 0.9, -u * 7, u * 1.8, u * 0.9); };
const crown = (g, u) => {
  g.fillStyle = '#ffcd1f'; g.beginPath(); g.moveTo(-u, -u * 6); g.lineTo(-u, -u * 7); g.lineTo(-u * 0.5, -u * 6.5); g.lineTo(0, -u * 7.3); g.lineTo(u * 0.5, -u * 6.5); g.lineTo(u, -u * 7); g.lineTo(u, -u * 6); g.fill();
  g.fillStyle = '#e2384d'; g.fillRect(-u * 0.15, -u * 6.6, u * 0.3, u * 0.3);
};
function baron(k, x, y, u, o = {}) {
  body(k, x, y, u, {
    skin: '#f0c8a8', shirt: '#5a2a5a', pants: '#2a1d2a', hat: topHat, ...o,
    extra: (g, uu) => { g.fillStyle = '#ffcd1f'; g.fillRect(-uu * 0.8, -uu * 3.2, uu * 1.4, uu * 0.12); g.fillStyle = '#fff'; g.fillRect(-uu * 0.25, -uu * 4, uu * 0.5, uu * 0.9); },
  });
  // a monocle
  if (!o.face) { const { g } = k; g.save(); g.translate(x, y); g.strokeStyle = '#ffcd1f'; g.lineWidth = Math.max(1, u * 0.12); g.beginPath(); g.arc(u * 0.35 * (o.dir || 1), -u * 5.15, u * 0.33, 0, 7); g.stroke(); g.restore(); }
}
// the Baron, part way (m from 0 to 1) to a werewolf
function wolf(k, x, y, u, o = {}) {
  const { g } = k; const m = o.m ?? 1;
  const fur = '#4a3a34';
  const s = lerp(1, 1.55, m);
  body(k, x, y, u * s, {
    skin: fur, shirt: m > 0.6 ? fur : '#5a2a5a', pants: '#2a1d2a', arms: fur, hands: '#e9e3d6', eyes: false, dir: o.dir || 1, walk: o.walk || 0,
    armL: o.armL ?? -0.4, armR: o.armR ?? -0.9, lean: o.lean || 0.12,
    extra: (gg, uu) => { if (m > 0.4) { gg.fillStyle = '#5a2a3a'; gg.fillRect(-uu, -uu * 4, uu * 0.6, uu * 1.8); } },
    hat: (gg, uu) => {
      // snout, ears, glowing eyes and the wreck of the top hat
      gg.fillStyle = fur; gg.fillRect(uu * 0.6, -uu * 5.3, uu * 1.1 * m + 0.01, uu * 0.9);
      gg.fillStyle = '#1a1414'; gg.fillRect(uu * 0.6 + uu * 1.1 * m - uu * 0.2, -uu * 5.3, uu * 0.25, uu * 0.25);
      gg.fillStyle = '#2e2420';
      gg.beginPath(); gg.moveTo(-uu, -uu * 6); gg.lineTo(-uu * 0.6, -uu * (6 + 1.1 * m)); gg.lineTo(-uu * 0.2, -uu * 6); gg.fill();
      gg.beginPath(); gg.moveTo(uu * 0.2, -uu * 6); gg.lineTo(uu * 0.6, -uu * (6 + 1.1 * m)); gg.lineTo(uu, -uu * 6); gg.fill();
      gg.fillStyle = '#ffe45c'; gg.shadowColor = '#ffe45c'; gg.shadowBlur = 14 * m; gg.fillRect(uu * 0.25, -uu * 5.4, uu * 0.35, uu * 0.25); gg.fillRect(-uu * 0.45, -uu * 5.4, uu * 0.35, uu * 0.25); gg.shadowBlur = 0;
      gg.fillStyle = '#fff'; gg.fillRect(uu * 0.9, -uu * 4.45, uu * 0.15, uu * 0.25); gg.fillRect(uu * 1.25, -uu * 4.45, uu * 0.15, uu * 0.25);
      if (m < 0.9) topHat(gg, uu);
    },
  });
  if (o.claws) {
    g.save(); g.translate(x, y); g.strokeStyle = 'rgba(255,240,220,0.8)'; g.lineWidth = 3;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo((o.dir || 1) * u * s * (2 + i * 0.3), -u * s * (4.5 - i * 0.4)); g.lineTo((o.dir || 1) * u * s * (3.4 + i * 0.3), -u * s * (2.8 - i * 0.4)); g.stroke(); }
    g.restore();
  }
}
function zomb(k, x, y, u, o = {}) {
  body(k, x, y, u, { skin: '#7fa860', shirt: o.shirt || '#4a5a7a', pants: '#2a2a33', armL: -1.45, armR: -1.55, eyeCol: '#ff2d2d', walk: o.walk || 0, dir: o.dir || 1, lean: 0.12 + (o.fall || 0) });
}
function hero(k, x, y, u, o = {}) {
  const { g } = k;
  body(k, x, y, u, { skin: '#f2c9a0', shirt: '#6b3a22', pants: '#3b2a5a', hat: cowboyHat, face: o.face, armR: o.aim ?? -1.45, walk: o.walk || 0, dir: o.dir || 1, lean: o.lean || 0 });
  // the revolver, and its flash
  g.save(); g.translate(x, y); g.scale(o.dir || 1, 1);
  g.translate(u * 1.5, -u * 4); g.rotate(o.aim ?? -1.45);
  g.fillStyle = '#26262e'; g.fillRect(-u * 0.25, u * 1.9, u * 0.5, u * 1.3);
  if (o.flash) { g.fillStyle = '#fff2a0'; g.shadowColor = '#ffcc33'; g.shadowBlur = 30; g.beginPath(); g.moveTo(-u * 0.5, u * 3.2); g.lineTo(0, u * 4.6); g.lineTo(u * 0.5, u * 3.2); g.fill(); g.shadowBlur = 0; }
  g.restore();
}
function goldPile(k, x, y, s, n) {
  const { g } = k;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(Math.sqrt(i)); const col = i - row * row;
    const bx = x + (col - row / 2) * 26 * s; const by = y - row * 0 - (i % 3) * 10 * s - row * 8 * s;
    const grd = g.createLinearGradient(bx, by - 10 * s, bx, by);
    grd.addColorStop(0, '#fff2a0'); grd.addColorStop(1, '#d99a00');
    g.fillStyle = grd; g.fillRect(bx, by - 10 * s, 24 * s, 10 * s);
  }
  g.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(k.t * 8)})`;
  g.fillRect(x + 10 * s, y - 34 * s, 3 * s, 3 * s);
}
function sack(k, x, y, s) {
  const { g } = k;
  g.fillStyle = '#c9a27a'; g.beginPath(); g.ellipse(x, y, 16 * s, 18 * s, 0, 0, 7); g.fill();
  g.fillStyle = '#8a6a3a'; g.fillRect(x - 5 * s, y - 22 * s, 10 * s, 6 * s);
  g.fillStyle = '#5a3a1a'; g.font = `900 ${Math.round(16 * s)}px Rubik, sans-serif`; g.textAlign = 'center'; g.fillText('$', x, y + 6 * s);
}
function sign(k, x, text, sub, s = 1) {
  const { g } = k; const y = GY(k);
  g.fillStyle = '#3b2a1e'; g.fillRect(x - 5 * s, y - 150 * s, 10 * s, 150 * s);
  g.fillStyle = '#f4ead2'; g.fillRect(x - 130 * s, y - 175 * s, 260 * s, 62 * s);
  g.strokeStyle = '#3b2a1e'; g.lineWidth = 5 * s; g.strokeRect(x - 130 * s, y - 175 * s, 260 * s, 62 * s);
  g.fillStyle = '#3b2a1e'; g.textAlign = 'center'; g.font = `900 ${Math.round(26 * s)}px Rubik, sans-serif`; g.fillText(text, x, y - 140 * s);
  g.font = `800 ${Math.round(14 * s)}px Nunito, sans-serif`; g.fillText(sub, x, y - 121 * s);
}
function title(k, big, line1, line2, a) {
  const { g, W, H } = k;
  const size = Math.min(W * 0.13, H * 0.2) * (1.6 - ease(a) * 0.6);
  g.save(); g.globalAlpha = a; g.textAlign = 'center'; g.font = `900 ${size}px Rubik, sans-serif`;
  g.fillStyle = '#2a0a0a'; g.fillText(big, W / 2 + 6, H * 0.47 + 6);
  const grd = g.createLinearGradient(0, H * 0.47 - size, 0, H * 0.47);
  grd.addColorStop(0, '#ffe9a8'); grd.addColorStop(0.55, '#ffb24a'); grd.addColorStop(1, '#c8401f');
  g.fillStyle = grd; g.fillText(big, W / 2, H * 0.47);
  g.globalAlpha = seg(k.t, k.titleAt + 1.5, k.titleAt + 2.6);
  g.font = `700 ${Math.max(14, size * 0.17)}px Nunito, sans-serif`; g.fillStyle = '#ffe9d0'; g.fillText(line1, W / 2, H * 0.47 + size * 0.45);
  g.globalAlpha = seg(k.t, k.titleAt + 2.4, k.titleAt + 3.4);
  g.font = `800 ${Math.max(12, size * 0.13)}px Nunito, sans-serif`; g.fillStyle = '#ffb24a'; g.fillText(line2, W / 2, H * 0.47 + size * 0.72);
  g.restore();
}
/** The Wild Rails badge, as drawn on the canvas (the page has a CSS one too). */
function badgeArt(k, x, y, r, spin) {
  const { g } = k;
  g.save(); g.translate(x, y); g.scale(Math.cos(spin), 1);
  const rays = g.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 2.2);
  rays.addColorStop(0, 'rgba(255,205,80,0.55)'); rays.addColorStop(1, 'rgba(255,205,80,0)');
  g.fillStyle = rays; g.beginPath(); g.arc(0, 0, r * 2.2, 0, 7); g.fill();
  g.fillStyle = '#7a1d1d'; g.beginPath(); g.moveTo(-r * 0.7, r * 0.4); g.lineTo(-r * 0.95, r * 1.5); g.lineTo(-r * 0.4, r * 1.2); g.lineTo(-r * 0.1, r * 1.6); g.lineTo(-r * 0.2, r * 0.5); g.fill();
  g.beginPath(); g.moveTo(r * 0.7, r * 0.4); g.lineTo(r * 0.95, r * 1.5); g.lineTo(r * 0.4, r * 1.2); g.lineTo(r * 0.1, r * 1.6); g.lineTo(r * 0.2, r * 0.5); g.fill();
  const gold = g.createLinearGradient(0, -r, 0, r);
  gold.addColorStop(0, '#fff2a0'); gold.addColorStop(0.5, '#ffb21f'); gold.addColorStop(1, '#b86a00');
  g.fillStyle = gold; g.beginPath();
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; const rr = i % 2 ? r * 0.86 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  g.fill();
  g.fillStyle = '#2a0d12'; g.beginPath(); g.arc(0, 0, r * 0.7, 0, 7); g.fill();
  g.fillStyle = '#ffcd1f'; g.font = `900 ${Math.round(r * 0.62)}px sans-serif`; g.textAlign = 'center'; g.fillText('🚂', 0, r * 0.22);
  g.font = `900 ${Math.round(r * 0.2)}px Rubik, sans-serif`; g.fillText('WILD RAILS', 0, -r * 0.4);
  g.restore();
}

/* ------------------------------------------------------------ 1. the opening */

export const INTRO_LEN = 38;
export function playWildIntro({ face = 'cowboy' } = {}) {
  const img = blookImage(face);
  const knocked = new Set();
  return runFilm(INTRO_LEN, 'Wild Rails: the opening', (k) => {
    const { g, W, H, t } = k;
    const u = Math.min(W, H) / 40;
    k.titleAt = 32.5;
    k.bars = t > 32.5 ? 1 - seg(t, 32.5, 33.5) * 0.5 : 1;
    if (t < 4) {
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      stars(k, seg(t, 0.5, 3) * 0.4);
      k.at(1.4, 'th1', () => k.flash(3));
      k.caption(t > 0.6 ? 'Once, there was a man richer than anyone on the line…' : '', 'is-italic');
    } else if (t < 10) {
      // the Baron and his gold, at sunset
      const a = seg(t, 4, 10);
      sky(k, `rgb(${Math.round(250 - a * 60)},${Math.round(150 - a * 40)},90)`, '#ffd59a');
      const sun = g.createRadialGradient(W * 0.2, GY(k) * 0.7, 10, W * 0.2, GY(k) * 0.7, 220);
      sun.addColorStop(0, '#fff3c4'); sun.addColorStop(0.2, 'rgba(255,190,90,0.9)'); sun.addColorStop(1, 'rgba(255,120,60,0)');
      g.fillStyle = sun; g.fillRect(0, 0, W, H);
      hills(k, '#7a3a2a', GY(k) * 0.9, 40, a * 60, 0.7);
      mansion(k, W * 0.68, Math.min(1.1, H / 600), true);
      ground(k, '#4a2a1e');
      goldPile(k, W * 0.36, GY(k), u / 10, 10);
      goldPile(k, W * 0.47, GY(k), u / 12, 6);
      baron(k, W * 0.28, GY(k), u, { armR: -2.4 + Math.sin(t * 4) * 0.3, dir: 1 });
      k.at(5.2, 'cash1', () => wildSfx('cash'));
      k.at(7.4, 'cash2', () => wildSfx('cash'));
      k.caption('Baron Ashford owned the railway, the mansion, and a mountain of gold.');
    } else if (t < 16) {
      // the dead steal it all
      const a = seg(t, 10, 16);
      sky(k, '#070a22', '#251c40'); stars(k, 1);
      moon(k, W * 0.82, GY(k) * 0.28, u * 2.4);
      mansion(k, W * 0.68, Math.min(1.1, H / 600), false);
      ground(k, '#0e0c14');
      const left = Math.max(0, 10 - Math.floor(a * 14));
      goldPile(k, W * 0.36, GY(k), u / 10, left);
      for (let i = 0; i < 4; i++) {
        const start = 10.3 + i * 1.1;
        const p = seg(t, start, start + 3.5);
        if (p <= 0) continue;
        const x = p < 0.4 ? lerp(W * 1.05, W * 0.4, p / 0.4) : lerp(W * 0.4, -W * 0.1, (p - 0.4) / 0.6);
        const dir = p < 0.4 ? -1 : -1;
        zomb(k, x, GY(k), u * 0.9, { walk: t * 6 + i, dir, shirt: ['#4a5a7a', '#5a3a3a', '#3a5a4a', '#5a4a2a'][i] });
        if (p >= 0.4) sack(k, x - u * 1.6, GY(k) - u * 3.6, u / 9);
        k.at(start + 0.4, `gr${i}`, () => wildSfx('groan'));
      }
      baron(k, W * 0.22, GY(k), u, { armR: -2.6 + Math.sin(t * 12) * 0.4, armL: -2.4 + Math.cos(t * 12) * 0.4, dir: 1 });
      k.caption(t > 10.5 ? 'Then, one night, the dead came for his fortune and took every last coin.' : '');
    } else if (t < 23) {
      // the full moon, and the change
      const a = seg(t, 16, 23);
      const m = ease(seg(t, 18, 21.5));
      sky(k, '#05061a', '#1d1636'); stars(k, 1);
      const mr = lerp(u * 2.4, u * 6, ease(a));
      moon(k, W * 0.5, GY(k) * 0.38, mr, m);
      ground(k, '#0b0a12');
      const shake = m > 0 && m < 1 ? (Math.random() - 0.5) * 6 * m : 0;
      wolf(k, W * 0.5 + shake, GY(k), u * 1.2, { m, dir: 1, armL: lerp(0, -2.8, m), armR: lerp(0, -2.8, m), lean: lerp(0, -0.25, m) });
      if (m > 0.05 && m < 0.95) { g.fillStyle = `rgba(255,230,180,${0.2 * Math.sin(t * 30) ** 2})`; g.fillRect(0, 0, W, H); }
      k.at(18.2, 'th2', () => k.flash(11));
      k.at(20.3, 'howl', () => wildSfx('howl'));
      k.at(21.6, 'th3', () => k.flash(29));
      k.caption(t < 18 ? 'Alone, with an empty vault, he looked up at the full moon…' : 'Rage and the full moon did the rest. The Baron became a werewolf.');
    } else if (t < 28) {
      // the werewolf and his army take Haven
      const a = seg(t, 23, 28);
      sky(k, '#120818', '#4a1d2a'); stars(k, 0.6, a * 60);
      moon(k, W * 0.25, GY(k) * 0.3, u * 3, 0.6);
      hills(k, '#1a0d16', GY(k) * 0.9, 40, a * 80, 0.8);
      ground(k, '#120a10');
      sign(k, W * 0.82, 'HAVEN', 'THE LAST STATION', Math.min(1, H / 600));
      for (let i = 0; i < 9; i++) {
        const x = W * 0.12 + i * W * 0.07 + Math.sin(t + i) * 4;
        zomb(k, x, GY(k), u * (0.7 + hash(i) * 0.2), { walk: t * 5 + i, dir: 1 });
      }
      wolf(k, W * 0.55, GY(k) - u * 1.5, u * 1.25, { dir: -1, armR: -2.6, armL: -0.4, claws: true });
      g.fillStyle = '#1a0d16'; g.fillRect(W * 0.48, GY(k) - u * 1.5, W * 0.14, u * 1.5);
      k.at(24, 'howl2', () => wildSfx('howl'));
      k.caption('Now he rules the end of the line, Haven, with an army of the dead.');
    } else if (t < 32.5) {
      // you
      const a = seg(t, 28, 32.5);
      sky(k, '#05071a', '#241a40'); stars(k, 1, 300 + a * 300);
      moon(k, W * 0.75, GY(k) * 0.3, u * 3);
      hills(k, '#0b0b1c', GY(k) * 0.88, 50, 200 + a * 500, 0.6);
      ground(k, '#08080f'); track(k, a * 4000, '#151520');
      const s = Math.min(0.9, H / 700);
      const tx = lerp(W * 0.5, W * 0.95, a);
      if (Math.random() < 0.6) puff(k, tx + 35 * s, GY(k) - 215 * s, s);
      drawSmoke(k, '200,200,215');
      trainSil(k, tx, s, t * 18, true);
      hero(k, tx - 460 * s, GY(k) - 46 * s, u * 0.85 * s, { face: img, aim: -1.45 + seg(t, 30, 30.6) * 0.0 - (t > 30.5 ? 0.15 : 0) });
      k.at(28.3, 'whistle', () => wildSfx('whistle'));
      k.at(30.4, 'reload', () => wildSfx('reload'));
      k.caption('Sixty kilometres. Six bases. One old train. Someone has to stop him.');
    } else {
      // the title
      const a = seg(t, 32.5, 34);
      sky(k, '#070616', '#3a1d2c'); stars(k, 0.8, 1400);
      const sun = g.createRadialGradient(W / 2, GY(k), 20, W / 2, GY(k), W * 0.6);
      sun.addColorStop(0, `rgba(255,140,70,${0.55 * a})`); sun.addColorStop(1, 'rgba(255,90,60,0)');
      g.fillStyle = sun; g.fillRect(0, 0, W, H);
      hills(k, '#120a12', GY(k) * 0.96, 40, 3000, 1); ground(k, '#0a060a'); track(k, 3000, '#140c14');
      k.at(32.5, 'sting', () => { wildSfx('sting'); k.flash(41); });
      k.at(34.2, 'bell', () => wildSfx('bell'));
      k.caption('');
      title(k, 'WILD RAILS', 'Reach Haven. Defeat the Werewolf Baron. Win 1,000 coins.', 'A QUICKZY 1.5 EVENT, FOR 90 DAYS ONLY', a);
    }
    void knocked;
  });
}

/* ------------------------------------------------------------ 2. the face-off */

export function playBossIntro({ face = 'cowboy', name = 'You' } = {}) {
  const img = blookImage(face);
  return runFilm(8, 'Wild Rails: the face-off', (k) => {
    const { g, W, H, t } = k;
    const u = Math.min(W, H) / 30;
    k.bars = 1;
    // the werewolf's side (left) and yours (right), split by a jagged line
    const slide = ease(seg(t, 0, 0.9));
    const mid = W / 2;
    g.save();
    g.beginPath(); g.moveTo(0, 0); g.lineTo(mid + 60, 0); g.lineTo(mid - 60, H); g.lineTo(0, H); g.clip();
    g.translate(-(1 - slide) * W * 0.5, 0);
    sky(k, '#1a0610', '#5a1a24'); moon(k, W * 0.2, H * 0.28, u * 2.5, 1);
    ground(k, '#14080c');
    for (let i = 0; i < 5; i++) zomb(k, W * (0.05 + i * 0.07), GY(k), u * 0.7, { walk: t * 4 + i, dir: 1 });
    const roar = Math.sin(t * 20) * (t > 0.5 && t < 2 ? 3 : 0);
    wolf(k, W * 0.3 + roar, GY(k), u * 1.1, { dir: 1, armL: -2.4, armR: -2.8, claws: true, lean: -0.15 });
    g.fillStyle = 'rgba(255,40,40,0.12)'; g.fillRect(0, 0, W, H);
    g.restore();
    g.save();
    g.beginPath(); g.moveTo(mid + 60, 0); g.lineTo(W, 0); g.lineTo(W, H); g.lineTo(mid - 60, H); g.clip();
    g.translate((1 - slide) * W * 0.5, 0);
    sky(k, '#060a26', '#1c2a5a'); stars(k, 1);
    ground(k, '#0a0c18');
    hero(k, W * 0.72, GY(k), u * 0.95, { face: img, dir: -1, aim: t > 2 ? -1.55 : -0.3, flash: t > 6.1 && t < 6.2 });
    g.fillStyle = 'rgba(60,120,255,0.12)'; g.fillRect(0, 0, W, H);
    g.restore();
    // the divide
    g.strokeStyle = '#ffcd1f'; g.lineWidth = 6; g.beginPath(); g.moveTo(mid + 60, 0); g.lineTo(mid - 60, H); g.stroke();
    // names and VS
    g.textAlign = 'center';
    const nameA = seg(t, 1, 1.6);
    g.globalAlpha = nameA;
    g.font = `900 ${Math.round(u * 1.2)}px Rubik, sans-serif`; g.fillStyle = '#ff5a5a'; g.fillText('THE WEREWOLF BARON', W * 0.26, H * 0.2);
    g.font = `700 ${Math.round(u * 0.6)}px Nunito, sans-serif`; g.fillStyle = '#ffd0d0'; g.fillText('1,500 HP. Leaps. Calls the dead.', W * 0.26, H * 0.2 + u);
    g.font = `900 ${Math.round(u * 1.2)}px Rubik, sans-serif`; g.fillStyle = '#7cb8ff'; g.fillText(name.toUpperCase(), W * 0.74, H * 0.2);
    g.font = `700 ${Math.round(u * 0.6)}px Nunito, sans-serif`; g.fillStyle = '#d0e4ff'; g.fillText('60 km of zombie country behind you', W * 0.74, H * 0.2 + u);
    g.globalAlpha = 1;
    const vs = seg(t, 1.6, 2);
    if (vs > 0) {
      const s = lerp(3, 1, ease(vs));
      g.save(); g.translate(mid, H * 0.5); g.scale(s, s);
      g.font = `900 ${Math.round(u * 2.4)}px Rubik, sans-serif`; g.fillStyle = '#000'; g.fillText('VS', 4, 4); g.fillStyle = '#ffcd1f'; g.fillText('VS', 0, 0);
      g.restore();
    }
    if (t > 6) {
      const f = seg(t, 6, 6.5);
      g.save(); g.translate(mid, H * 0.82); g.scale(lerp(2, 1, ease(f)), lerp(2, 1, ease(f))); g.globalAlpha = f;
      g.font = `900 ${Math.round(u * 2)}px Rubik, sans-serif`; g.fillStyle = '#000'; g.fillText('FIGHT!', 4, 4); g.fillStyle = '#fff'; g.fillText('FIGHT!', 0, 0);
      g.restore();
    }
    k.at(0.4, 'howl', () => wildSfx('howl'));
    k.at(1.65, 'vs', () => wildSfx('sting'));
    k.at(2.1, 'reload', () => wildSfx('reload'));
    k.at(6.1, 'shot', () => wildSfx('revolver'));
    k.caption('');
  });
}

/* ------------------------------------------------------------ 3. the ending */

export const ENDING_LEN = 31;
export function playWildEnding({ face = 'cowboy' } = {}) {
  const img = blookImage(face);
  return runFilm(ENDING_LEN, 'Wild Rails: the ending', (k) => {
    const { g, W, H, t } = k;
    const u = Math.min(W, H) / 38;
    k.bars = 1;
    if (t < 4.5) {
      // the Baron falls, slowly
      const a = seg(t, 0, 4.5);
      sky(k, '#0c0718', '#3a1a30'); stars(k, 1);
      moon(k, W * 0.5, GY(k) * 0.35, u * 5, 1 - a);
      ground(k, '#120a10');
      sign(k, W * 0.85, 'HAVEN', 'THE LAST STATION', Math.min(1, H / 650));
      const fall = ease(seg(t, 0.6, 3.6));
      g.save(); g.translate(W * 0.5, GY(k)); g.rotate(fall * 1.45); g.translate(-W * 0.5, -GY(k));
      wolf(k, W * 0.5, GY(k), u * 1.3, { dir: -1, armL: -0.6 + fall, armR: -0.8 + fall });
      g.restore();
      hero(k, W * 0.18, GY(k), u, { face: img, aim: -1.5, flash: t > 0.2 && t < 0.3 });
      k.at(0.2, 'shot', () => wildSfx('rifle'));
      k.at(0.5, 'howl', () => wildSfx('howl'));
      k.at(3.6, 'thud', () => wildSfx('thunder'));
      k.caption(t > 1 ? 'The Werewolf Baron is down.' : '');
    } else if (t < 9) {
      // sold
      const a = seg(t, 4.5, 9);
      sky(k, '#2a1a12', '#5a3a22');
      g.fillStyle = '#3b2616'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#4a3020'; for (let y = 0; y < H; y += 26) g.fillRect(0, y, W, 2);
      // the counter, with the Baron laid across it
      g.fillStyle = '#6b4426'; g.fillRect(W * 0.15, GY(k) - u * 3, W * 0.7, u * 3);
      g.save(); g.translate(W * 0.5, GY(k) - u * 3); g.rotate(Math.PI / 2); g.translate(-W * 0.5, -(GY(k) - u * 3));
      wolf(k, W * 0.5, GY(k) - u * 3, u * 0.9, { dir: 1 });
      g.restore();
      body(k, W * 0.78, GY(k) - u * 3, u * 0.9, { shirt: '#e9e3d6', pants: '#2a2a40', hat: (gg, uu) => { gg.fillStyle = '#2a7a3a'; gg.fillRect(-uu * 1.2, -uu * 6.2, uu * 2.4, uu * 0.4); }, dir: -1, armR: -1.8 });
      hero(k, W * 0.22, GY(k), u, { face: img, aim: -0.3 });
      const money = Math.round(1000 * ease(seg(t, 5.5, 7.5)));
      g.textAlign = 'center'; g.font = `900 ${Math.round(u * 3)}px Rubik, sans-serif`; g.fillStyle = '#000'; g.fillText(`$${money.toLocaleString()}`, W / 2 + 4, H * 0.3 + 4);
      g.fillStyle = '#7dff9b'; g.fillText(`$${money.toLocaleString()}`, W / 2, H * 0.3);
      if (t > 7.6) {
        const st = seg(t, 7.6, 7.9);
        g.save(); g.translate(W * 0.5, H * 0.52); g.rotate(-0.2); g.scale(lerp(2.5, 1, st), lerp(2.5, 1, st)); g.globalAlpha = st;
        g.strokeStyle = '#e2384d'; g.lineWidth = 6; g.strokeRect(-u * 4, -u * 1.5, u * 8, u * 2.4);
        g.fillStyle = '#e2384d'; g.font = `900 ${Math.round(u * 1.8)}px Rubik, sans-serif`; g.fillText('SOLD', 0, u * 0.4);
        g.restore();
      }
      k.at(5.6, 'cash', () => wildSfx('cash'));
      k.at(7.6, 'stamp', () => wildSfx('hit'));
      k.caption('You sold the Baron at the Haven trading post for $1,000.');
      void a;
    } else if (t < 14.5) {
      // the King of Haven
      const a = seg(t, 9, 14.5);
      g.fillStyle = '#2a1430'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 5; i++) {
        const bx = W * (0.1 + i * 0.2);
        g.fillStyle = '#3a1d44'; g.fillRect(bx - u, 0, u * 2, GY(k));
        g.fillStyle = '#c8202d'; g.fillRect(bx - u * 1.6, H * 0.12, u * 3.2, u * 6);
        g.fillStyle = '#ffcd1f'; g.fillRect(bx - u * 0.4, H * 0.12 + u * 2, u * 0.8, u * 0.8);
      }
      g.fillStyle = '#8f1d2a'; g.fillRect(W * 0.3, GY(k), W * 0.4, H);
      g.fillStyle = '#4a3020'; g.fillRect(0, GY(k), W * 0.3, H); g.fillRect(W * 0.7, GY(k), W * 0.3, H);
      // the throne
      g.fillStyle = '#b8860b'; g.fillRect(W * 0.62, GY(k) - u * 9, u * 4.4, u * 9);
      g.fillStyle = '#8f1d2a'; g.fillRect(W * 0.62 + u * 0.5, GY(k) - u * 8.4, u * 3.4, u * 6);
      body(k, W * 0.62 + u * 2.2, GY(k) - u * 1.2, u, { shirt: '#8f1d2a', pants: '#3a1d44', skin: '#e8c4a0', hat: crown, dir: -1, armR: t > 11.5 && t < 13 ? -2.2 : -0.4, extra: (gg, uu) => { gg.fillStyle = '#fff'; gg.fillRect(-uu, -uu * 2.6, uu * 2, uu * 0.4); } });
      const walk = seg(t, 9.3, 11.4);
      const kneel = t > 11.4;
      hero(k, lerp(W * 0.12, W * 0.5, ease(walk)), GY(k) + (kneel ? u * 0.8 : 0), u, { face: img, walk: walk < 1 ? t * 8 : 0, aim: -0.2, lean: kneel ? 0.25 : 0 });
      if (t > 12) { for (let i = 0; i < 10; i++) { g.fillStyle = `hsla(${45 + i * 3},100%,70%,${0.7 - seg(t, 12, 14.5) * 0.7})`; g.beginPath(); g.arc(W * 0.5 + Math.cos(i + t) * u * 4, GY(k) - u * 6 + Math.sin(i * 2 + t) * u * 3, u * 0.25, 0, 7); g.fill(); } }
      k.at(9.2, 'bell', () => wildSfx('bell'));
      k.at(12, 'win', () => wildSfx('win'));
      k.caption(t < 11.5 ? 'Word reached the King of Haven himself.' : '"The line is free again," said the King. "Haven owes you everything."');
      void a;
    } else if (t < 20) {
      // riding on… and back at the start
      const a = seg(t, 14.5, 20);
      sky(k, '#ffb88a', '#ffe9c2');
      const sun = g.createRadialGradient(W * 0.8, GY(k) * 0.8, 10, W * 0.8, GY(k) * 0.8, 200);
      sun.addColorStop(0, '#fff8e0'); sun.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = sun; g.fillRect(0, 0, W, H);
      hills(k, '#c9a27a', GY(k) * 0.88, 50, a * 600, 0.6);
      ground(k, '#d8b277'); track(k, a * 3000, '#a97c48');
      const signX = lerp(W * 1.3, W * 0.84, ease(seg(t, 15.5, 18.5)));
      sign(k, signX, 'DUSTY JUNCTION', 'BASE 0: THE START!', Math.min(0.9, H / 650));
      const s = Math.min(0.9, H / 700);
      const tx = W * 0.6;
      if (Math.random() < 0.5) puff(k, tx + 35 * s, GY(k) - 215 * s, s);
      drawSmoke(k, '250,250,255');
      trainSil(k, tx, s, t * (18 - a * 12), false);
      const surprised = t > 18.2;
      hero(k, tx - 460 * s, GY(k) - 46 * s - (surprised ? Math.abs(Math.sin((t - 18.2) * 8)) * u * 1.2 : 0), u * 0.85 * s, { face: img, aim: surprised ? -2.9 : -0.4 });
      if (surprised) { g.fillStyle = '#fff'; g.font = `900 ${Math.round(u * 2.2)}px Rubik, sans-serif`; g.textAlign = 'center'; g.fillText('!?', tx - 460 * s, GY(k) - u * 9); }
      k.at(14.6, 'whistle', () => wildSfx('whistle'));
      k.caption(t < 17.8 ? 'You rode on into the sunrise…' : '…and the line led right back to where it all began.');
    } else if (t < 25.5) {
      // the dead circle round you like guards, and you rise
      const a = seg(t, 20, 25.5);
      sky(k, '#1a1040', '#ff9a6a'); stars(k, 1 - a);
      ground(k, '#5a3a2a');
      sign(k, W * 0.85, 'DUSTY JUNCTION', 'BASE 0', Math.min(0.8, H / 700));
      const rise = ease(seg(t, 22.5, 25.5));
      const cx = W * 0.5; const cy = GY(k) - rise * H * 0.55;
      // a beam of light
      if (rise > 0) {
        const beam = g.createLinearGradient(cx - u * 4, 0, cx + u * 4, 0);
        beam.addColorStop(0, 'rgba(255,230,150,0)'); beam.addColorStop(0.5, `rgba(255,230,150,${0.5 * rise})`); beam.addColorStop(1, 'rgba(255,230,150,0)');
        g.fillStyle = beam; g.fillRect(cx - u * 4, 0, u * 8, GY(k));
      }
      const ring = [];
      for (let i = 0; i < 10; i++) {
        const ang = i / 10 * Math.PI * 2 + t * 0.9;
        ring.push({ x: cx + Math.cos(ang) * W * 0.3, depth: Math.sin(ang), i, ang });
      }
      ring.sort((p, q) => p.depth - q.depth);
      const back = ring.filter((p) => p.depth < 0); const front = ring.filter((p) => p.depth >= 0);
      const drawZ = (p) => zomb(k, p.x, GY(k) - p.depth * -u * 2 + (p.depth < 0 ? -u * 1.5 : 0), u * (0.75 + p.depth * 0.18), { walk: t * 6 + p.i, dir: Math.cos(p.ang) > 0 ? 1 : -1 });
      back.forEach(drawZ);
      hero(k, cx, cy, u * 1.1, { face: img, aim: rise > 0 ? -2.9 : -0.6, lean: 0 });
      front.forEach(drawZ);
      k.at(20.2, 'groan', () => wildSfx('groan'));
      k.at(22.5, 'rise', () => wildSfx('win'));
      k.caption(t < 22.5 ? "But the dead didn't attack. They circled round you, standing guard." : 'And you rose up, high above them all.');
    } else {
      // the prize
      const a = seg(t, 25.5, 31);
      sky(k, '#ffcf7a', '#fff6e0');
      for (let i = 0; i < 60; i++) {
        const x = (hash(i) * W + Math.sin(t + i) * 20); const y = ((t - 25.5) * (200 + hash(i + 4) * 200) + hash(i + 9) * H) % (H + 40) - 20;
        g.fillStyle = '#ffb21f'; g.beginPath(); g.ellipse(x, y, u * 0.5, u * 0.5 * Math.abs(Math.cos(t * 4 + i)), 0, 0, 7); g.fill();
        g.fillStyle = '#fff2a0'; g.fillRect(x - u * 0.1, y - u * 0.25, u * 0.2, u * 0.2);
      }
      const coins = Math.round(1000 * ease(seg(t, 25.8, 27.6)));
      g.textAlign = 'center';
      g.font = `900 ${Math.round(u * 3.4)}px Rubik, sans-serif`; g.fillStyle = '#7a3a00'; g.fillText(`+${coins.toLocaleString()}`, W / 2 + 4, H * 0.3 + 4);
      g.fillStyle = '#fff'; g.fillText(`+${coins.toLocaleString()}`, W / 2, H * 0.3);
      g.font = `800 ${Math.round(u * 1.1)}px Nunito, sans-serif`; g.fillStyle = '#7a3a00'; g.fillText('QUICKZY COINS', W / 2, H * 0.3 + u * 1.6);
      const b = seg(t, 27.8, 29.2);
      if (b > 0) {
        badgeArt(k, W / 2, H * 0.62, u * 4 * ease(b), (1 - ease(b)) * Math.PI * 4);
        g.globalAlpha = seg(t, 29, 29.8);
        g.font = `900 ${Math.round(u * 1.2)}px Rubik, sans-serif`; g.fillStyle = '#5a1a1a'; g.fillText('WILD RAILS BADGE UNLOCKED', W / 2, H * 0.62 + u * 6.2);
        g.globalAlpha = 1;
      }
      k.at(25.8, 'cash', () => wildSfx('cash'));
      k.at(26.6, 'cash2', () => wildSfx('cash'));
      k.at(27.9, 'win', () => wildSfx('win'));
      k.caption('');
      void a;
    }
  });
}

/** Kept for older callers: the opening film. */
export const playWildCutscene = playWildIntro;
