// feedback.js — players tell the owner what they think.
//
// Anyone can send feedback: a signed-in account, a guest from a game, or a
// visitor (they are signed in as a guest first). Only the owner can read it,
// in the Owner panel. The security rules check the shape and size.
//
//   feedback/{id}  uid, name, kind (game | idea | bug | other), stars (0-5),
//                  text, page, mode, at

import { h, fill } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { modal, toast, busy, segmented } from '../ui/kit.js';
import { net, explain } from '../net/index.js';
import { me } from './session.js';

export const KINDS = [['idea', 'Idea'], ['bug', 'Something broke'], ['game', 'A game'], ['other', 'Other']];
export const TEXT_MAX = 1000;

/** Clean up what was typed, and check it before sending. */
export function shapeFeedback({ kind, stars = 0, text = '', page = '', mode = '', name = '' }) {
  const k = KINDS.some(([v]) => v === kind) ? kind : 'other';
  const s = Math.max(0, Math.min(5, Math.round(Number(stars) || 0)));
  const t = String(text).replace(/\s+\n/g, '\n').trim().slice(0, TEXT_MAX);
  if (!t && !s) throw new Error('Pick some stars or write a few words first.');
  return { kind: k, stars: s, text: t, page: String(page).slice(0, 200), mode: String(mode).slice(0, 20), name: String(name).slice(0, 40) };
}

export async function sendFeedback(input) {
  const data = shapeFeedback(input);
  let u = me();
  if (!u) { await net.auth.anon(); u = me(); }
  const uid = (u && u.uid) || (net.auth.current && net.auth.current() && net.auth.current().uid);
  if (!uid) throw new Error('Could not send it right now. Try again in a moment.');
  return net.store.add('feedback', { ...data, uid, name: data.name || (u && (u.username || u.name)) || '', at: net.store.serverTime() });
}

export const listFeedback = (limit = 200) => net.store.query('feedback', { orderBy: ['at', 'desc'], limit });
export const deleteFeedback = (id) => net.store.del('feedback', id);

/** Five tappable stars. */
export function starPicker(value, onchange, size = 30) {
  const box = h('div', { class: 'fb-stars', role: 'radiogroup', 'aria-label': 'Your rating' });
  const draw = () => fill(box, ...[1, 2, 3, 4, 5].map((n) => h('button', {
    type: 'button', class: `fb-star${n <= value ? ' is-on' : ''}`, role: 'radio', 'aria-checked': String(n === value), 'aria-label': `${n} star${n > 1 ? 's' : ''}`,
    onclick: () => { value = value === n ? 0 : n; draw(); onchange(value); },
  }, icon('star', { size }))));
  draw();
  return box;
}

/** The feedback form, in a pop-up. */
export function openFeedback({ kind = 'idea', mode = '', title = 'Send feedback' } = {}) {
  const st = { kind, stars: 0 };
  return modal((close) => {
    const text = h('textarea', { class: 'input fb-text', rows: 4, maxlength: TEXT_MAX, placeholder: 'What do you like? What should be better? What broke?', 'aria-label': 'Your feedback' });
    const count = h('small', { class: 'muted fb-count' }, `0 / ${TEXT_MAX}`);
    text.addEventListener('input', () => { count.textContent = `${text.value.length} / ${TEXT_MAX}`; });
    const errorBox = h('p', { class: 'error-text', role: 'alert' });
    const send = h('button', { class: 'btn btn-main' }, icon('check', { size: 16 }), 'Send');
    send.addEventListener('click', busy(send, async () => {
      fill(errorBox);
      try {
        await sendFeedback({ kind: st.kind, stars: st.stars, text: text.value, page: location.pathname, mode });
        close(true);
        toast('Thanks! Your feedback was sent.', 'ok');
      } catch (err) { fill(errorBox, err.message && !err.code ? err.message : explain(err)); }
    }));
    return [h('div', { class: 'stack fb-form', style: { gap: '14px' } },
      h('h2', {}, title),
      h('p', { class: 'muted', style: { margin: 0 } }, 'It goes straight to the people who make Quickzy. Please don\'t include passwords or anything private.'),
      h('div', {}, h('b', { class: 'fb-label' }, 'What is it about?'), segmented(KINDS, st.kind, (v) => { st.kind = v; })),
      h('div', {}, h('b', { class: 'fb-label' }, 'How do you like Quickzy?'), starPicker(0, (v) => { st.stars = v; })),
      h('div', { class: 'stack', style: { gap: '4px' } }, text, count),
      errorBox,
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => close(false) }, 'Cancel'), send))];
  });
}

/** After a game: a quick star rating, with room for a comment. */
export function rateGameCard(mode, modeName) {
  const card = h('div', { class: 'fb-rate' });
  const thanks = () => fill(card, h('p', { class: 'fb-thanks' }, icon('check', { size: 18 }), 'Thanks for your rating'));
  fill(card,
    h('b', {}, `How was ${modeName}?`),
    starPicker(0, async (v) => {
      if (!v) return;
      try { await sendFeedback({ kind: 'game', stars: v, mode, page: location.pathname }); thanks(); } catch (err) { toast(err.message && !err.code ? err.message : explain(err), 'bad'); }
    }, 28),
    h('button', { type: 'button', class: 'btn btn-sm btn-ghost fb-more', onclick: () => openFeedback({ kind: 'game', mode, title: `Feedback on ${modeName}` }).then((ok) => { if (ok) thanks(); }) }, 'Tell us more'));
  return card;
}
