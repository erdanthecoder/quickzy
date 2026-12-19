// badges.js — the badges next to someone's name. Most people have one at
// most; the owner chooses which of theirs to wear.

import { h } from './dom.js';
import { verifiedBadge } from './icons.js';
import { ownerWear } from '../services/site.js';
import { icon } from './icons.js';

/** One badge, or for the owner the set they chose (filled in once loaded). */
export function nameBadges(kind) {
  if (kind !== 'owner') return kind ? verifiedBadge(null, kind) : null;
  const box = document.createElement('span');
  box.className = 'badge-set';
  box.append(verifiedBadge(null, 'owner'));
  ownerWear().then((list) => box.replaceChildren(...list.map((k) => verifiedBadge(null, k)))).catch(() => {});
  return box;
}

/**
 * The Wild Rails badge: for everyone who beat the Werewolf Baron at Haven.
 * Small: a gold medal next to a name. Full: a shining plate for profiles.
 */
export function wildBadge(small = false) {
  const medal = h('span', { class: 'wr-medal', 'aria-hidden': 'true' }, h('i', { class: 'wr-medal-ray' }), h('b', {}, icon('train', { size: 20 })));
  if (small) return h('span', { class: 'wr-badge is-small', title: 'Wild Rails: defeated the Werewolf Baron at Haven' }, medal);
  return h('span', { class: 'wr-badge', title: 'Wild Rails: defeated the Werewolf Baron at Haven' }, medal,
    h('span', { class: 'wr-badge-text' }, h('small', {}, 'Quickzy 1.5 event'), h('b', {}, 'Wild Rails'), h('em', {}, 'Beat the Werewolf Baron')));
}
