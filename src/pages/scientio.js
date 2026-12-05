// scientio.js — play an Tədqiqat (formerly Scientio) note or resource as a Quickzy game.
//
// Tədqiqat (scientio.web.app) puts the questions in the address after "#",
// so nothing is uploaded and no account is needed. Every value is checked
// here before the game sees it.

import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageTitle } from './parts.js';
import Practice from './practice.js';

const BACK_OK = /^(https:\/\/(scientio\.web\.app|scientio\.firebaseapp\.com|erdanthecoder\.github\.io)|http:\/\/localhost:\d{2,5})(\/[^\s"'<>]*)?$/;
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function decode(hash) {
  const m = /(?:^#|&)d=([A-Za-z0-9_-]+)/.exec(hash || '');
  if (!m || m[1].length > 60000) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Turns Tədqiqat's questions and flashcards into a Quickzy quiz and its answer key. */
export function build(data) {
  if (!data || typeof data !== 'object') return null;
  const title = str(data.t, 90) || 'Tədqiqat revision';
  const questions = [];
  const key = [];
  const mcqs = Array.isArray(data.q) ? data.q.slice(0, 40) : [];
  for (const q of mcqs) {
    const text = str(q && q.p, 300);
    const opts = Array.isArray(q && q.o) ? q.o.map((o) => str(o, 120)).filter(Boolean).slice(0, 6) : [];
    const a = Number(q && q.a);
    if (!text || opts.length < 2 || !Number.isInteger(a) || a < 0 || a >= opts.length) continue;
    questions.push({ id: `s${questions.length}`, type: 'mc', text, options: opts, time: 20, points: 'standard' });
    key.push(a);
  }
  const cards = (Array.isArray(data.c) ? data.c.slice(0, 40) : [])
    .map((c) => ({ f: str(c && c.f, 200), b: str(c && c.b, 120) }))
    .filter((c) => c.f && c.b);
  const backs = [...new Set(cards.map((c) => c.b))];
  for (const c of cards) {
    if (backs.length >= 4) {
      // the right meaning plus three from the other cards
      const wrong = shuffle(backs.filter((b) => b !== c.b)).slice(0, 3);
      const opts = shuffle([c.b, ...wrong]);
      questions.push({ id: `s${questions.length}`, type: 'mc', text: `What does "${c.f}" mean?`, options: opts, time: 20, points: 'standard' });
      key.push(opts.indexOf(c.b));
    } else if (backs.length >= 2) {
      const right = Math.random() < 0.5;
      const shown = right ? c.b : backs.find((b) => b !== c.b);
      questions.push({ id: `s${questions.length}`, type: 'tf', text: `${c.f}: ${shown}`, time: 15, points: 'standard' });
      key.push(right);
    }
  }
  if (questions.length < 2) return null;
  return {
    quiz: { id: `scientio-${str(data.i, 40).replace(/[^A-Za-z0-9-]/g, '') || 'notes'}`, title, description: str(data.s, 60) ? `From Tədqiqat, ${str(data.s, 60)}` : 'From Tədqiqat', questions, cover: 3, questionCount: questions.length },
    key,
    back: typeof data.r === 'string' && BACK_OK.test(data.r) ? data.r : 'https://scientio.web.app/',
  };
}

export default function ScientioGame(ctx) {
  const game = build(decode(location.hash));
  if (!game) {
    pageTitle('Play from Tədqiqat');
    return h('div', { class: 'page narrow' }, h('div', { class: 'card center stack', style: { justifyItems: 'center' } },
      h('h2', {}, 'Nothing to play yet'),
      h('p', { class: 'muted' }, 'This link has no questions in it. In Tədqiqat, open a note or a resource with at least two flashcards or questions and press Play in Quickzy.'),
      h('a', { class: 'btn btn-main', href: 'https://scientio.web.app/' }, icon('play', { size: 18 }), 'Open Tədqiqat')));
  }
  return Practice({ ...ctx, params: { ...(ctx && ctx.params), scientio: game } });
}
