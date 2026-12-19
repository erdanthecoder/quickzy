// icons.js — every icon in the app, drawn on one 24px grid with round caps,
// so they all read as one family. No icon font and no emoji.

import { svg } from './dom.js';

const P = {
  home: 'M3 11 12 3l9 8M5 9.5V21h5v-6h4v6h5V9.5',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM15.5 8.5l-2 5-5 2 2-5 5-2Z',
  plus: 'M12 5v14M5 12h14',
  play: 'M7 4.5v15l12-7.5-12-7.5Z',
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM3.5 21a8.5 8.5 0 0 1 17 0',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.6a7 7 0 0 1-1.7 1l-.4 2H11l-.4-2a7 7 0 0 1-1.7-1l-1.9.6-1.8-3.1 1.6-1.2a7 7 0 0 1 0-2l-1.6-1.2 1.8-3.1 1.9.6a7 7 0 0 1 1.7-1l.4-2h3.6l.4 2a7 7 0 0 1 1.7 1l1.9-.6 1.8 3.1-1.6 1.2a7 7 0 0 1 0 2Z',
  search: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM21 21l-5-5',
  check: 'M4.5 12.5 9.5 17.5 19.5 6.5',
  close: 'M6 6l12 12M18 6 6 18',
  trash: 'M4 7h16M10 11v6M14 11v6M5.5 7l1 13h11l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3Z',
  lock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  mail: 'M3.5 6h17v12h-17zM4 6.5l8 6.5 8-6.5',
  key: 'M14.5 9.5a4 4 0 1 1-5.6 3.6L3 19v2h3v-2h2v-2h2l1.9-1.9A4 4 0 0 1 14.5 9.5ZM16 8h.01',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM7 7h.01M17 7h.01M7 17h.01',
  camera: 'M3.5 7.5h4l1.5-2.5h6l1.5 2.5h4V19h-17zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  users: 'M9 11.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4a3.6 3.6 0 0 1 0 7.2M18 13.5a6.3 6.3 0 0 1 3.5 6.5',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15ZM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8 7h8M8 11h6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H4.5a3.5 3.5 0 0 0 3.8 4.2M16 6h3.5a3.5 3.5 0 0 1-3.8 4.2M12 13v4M8.5 20h7M10 17h4',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.8L12 3.5Z',
  bolt: 'M13 3 5 13.5h6L10 21l9-11h-6.5L13 3Z',
  volume: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5',
  flag: 'M5 21V4M5 4.5h12l-2.5 4 2.5 4H5',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z',
  eyeOff: 'M3 3l18 18M10.6 5.6A9.5 9.5 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.1 3.9M6.4 6.5A17 17 0 0 0 2.5 12s3.5 6.5 9.5 6.5a9.6 9.6 0 0 0 4.1-.9M9.9 9.9a2.8 2.8 0 0 0 4 4',
  shuffle: 'M16 4h4v4M4 20l16-16M20 16v4h-4M15 15l5 5M4 4l5 5',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  skip: 'M6 5l9 7-9 7V5ZM18 5v14',
  stop: 'M6 6h12v12H6z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  type: 'M5 7V5h14v2M12 5v14M9 19h6',
  toggle: 'M8 7h8a5 5 0 0 1 0 10H8A5 5 0 0 1 8 7ZM8 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  order: 'M8 6h12M8 12h12M8 18h12M3.5 5l1-1v4M3 11.5h2l-2 2.5h2M3 17h2v3H3M3 18.5h2',
  hash: 'M5 9h15M4 15h15M10 4 8 20M16 4l-2 16',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  multi: 'M4 5h5v5H4zM4 14h5v5H4zM12 7h8M12 16h8M5 7.5l1.2 1.2L8.5 6.4',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 8h.01',
  alert: 'M12 3 2 20h20L12 3ZM12 10v4M12 17h.01',
  shield: 'M12 3l7.5 3v6c0 4.5-3.2 8-7.5 9-4.3-1-7.5-4.5-7.5-9V6L12 3Z',
  train: 'M6 4h9a3 3 0 0 1 3 3v8H4V6a2 2 0 0 1 2-2ZM4 11h14M7 15v2M15 15v2M5 20l2-3M17 20l-2-3M18 8h2v4M8 7h5',
  flame: 'M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.5 1.8 1.6 3 2.8 3.6C12.2 7.4 13 5 15 3c.3 3.6 3.5 5.8 3.5 11.2 0 3.9-2.6 6.8-6.5 6.8ZM12 21c-1.6 0-2.8-1.2-2.8-2.9 0-1.8 1.4-2.8 2.8-4.6 1.4 1.8 2.8 2.8 2.8 4.6 0 1.7-1.2 2.9-2.8 2.9Z',
  heart: 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z',
  snow: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6l2.5-1.5M9.5 19.5 12 18l2.5 1.5',
  pick: 'M4 9c3-4 10-6 16-4-4 0-9 1.5-12 5M11 8l-7 12',
  coin: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v10M14.5 9h-3.3a1.7 1.7 0 0 0 0 3.4h1.6a1.7 1.7 0 0 1 0 3.4H9.5',
  crown: 'M4 18h16l1-10-5 4-4-6-4 6-5-4 1 10ZM5 21h14',
  bomb: 'M10.5 21a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15 9l2-2M17 7l1.5-1.5M19.5 3.5v1M21 5h-1',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 12h.01',
  candy: 'M8.5 8.5a5 5 0 1 0 7 7 5 5 0 0 0-7-7ZM8.5 8.5 7 4 3 6l2.5 3.5M15.5 15.5 17 20l4-2-2.5-3.5',
  brain: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3h1V4H9ZM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3h-1V4h1Z',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  palette: 'M12 21a9 9 0 1 1 9-9c0 2.5-2 3.5-4 3.5h-2a2 2 0 0 0-1.5 3.3A1.4 1.4 0 0 1 12 21ZM7.5 11h.01M10 7h.01M15 7.5h.01',
  cards: 'M8 3h10v14H8zM5 6v15h10',
  cloud: 'M7 17a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 8a4.5 4.5 0 0 1 0 9H7ZM8 20l-1 2M12 20l-1 2M16 20l-1 2',
  medal: 'M12 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM8.5 10.5 6 3h4l2 5M15.5 10.5 18 3h-4l-2 5',
  wrench: 'M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-2-2ZM14.5 6.5 17 4',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z',
  sunrise: 'M4 18h16M7 18a5 5 0 0 1 10 0M12 4v4M5 9l2 2M19 9l-2 2M9 21h6',
  fuel: 'M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M7 7h6M15 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9l-3-3',
  car: 'M5 16h14l-1.5-5.5A2 2 0 0 0 15.6 9H8.4a2 2 0 0 0-1.9 1.5L5 16ZM4 16h16v3H4zM7 19v2M17 19v2',
  cap: 'M2.5 9 12 5l9.5 4-9.5 4-9.5-4ZM6.5 11v4.5c1.5 1.6 3.4 2.5 5.5 2.5s4-.9 5.5-2.5V11M21.5 9v5',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  skull: 'M12 3a7.5 7.5 0 0 0-7.5 7.5c0 2.6 1.3 4.4 3 5.5V19h9v-3c1.7-1.1 3-2.9 3-5.5A7.5 7.5 0 0 0 12 3ZM9 12h.01M15 12h.01M10.5 19v2M13.5 19v2',
  dice: 'M4 4h16v16H4zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7c-2.5 0-4-1-5.5-3L3 15a1.5 1.5 0 0 1 2.4-1.8L8 16',
  school: 'M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6M12 10h.01',
  video: 'M3.5 6.5h12v11h-12zM15.5 10.5l5-3v9l-5-3',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  gem: 'M6 3h12l3 6-9 12L3 9l3-6ZM3 9h18M9 3l3 18M15 3l-3 18',
  ship: 'M3 16l2 4h14l2-4H3ZM12 3v13M12 4l7 9h-7M12 6l-5 7h5',
  tree: 'M12 21v-8M12 13c-2.5 0-6-1-7-4 3 0 5 .5 7 2M12 11c0-3 1.5-6 5-7-1 3-2.5 5-5 7M12 13c2.5 0 5.5-.5 7-3-3-.5-5 .5-7 3',
  rocket: 'M12 2.5c3 2.4 4.5 5.7 4.5 9.5l-1.5 4h-6L7.5 12c0-3.8 1.5-7.1 4.5-9.5ZM12 10h.01M9 16l-3 3 1-5M15 16l3 3-1-5M10.5 19.5h3',
  drop: 'M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3Z',
  cube: 'M12 2.5 20.5 7v10L12 21.5 3.5 17V7L12 2.5ZM3.5 7 12 11.5 20.5 7M12 11.5v10',
  boom: 'M12 2l1.8 5.6 5.4-2.6-2.6 5.4L22 12l-5.4 1.6 2.6 5.4-5.4-2.6L12 22l-1.8-5.6L4.8 19l2.6-5.4L2 12l5.4-1.6L4.8 5l5.4 2.6L12 2Z',
  web: 'M12 12 4 4M12 12l8-8M12 12v9M12 12H3M12 12h9M7 7.5c1.5 1 3 1.5 5 1.5s3.5-.5 5-1.5M5 16c2 1.5 4.5 2 7 2s5-.5 7-2',
  mask: 'M3 9c3-2 6-2 9 0 3-2 6-2 9 0-.5 5-3 8-6 8-1.5 0-2.3-1-3-2-.7 1-1.5 2-3 2-3 0-5.5-3-6-8ZM7.5 11.5h2M14.5 11.5h2',
  google: '',
};

/** icon('play', { size: 20 }) */
export function icon(name, { size = 20, stroke = 2.4, cls = '' } = {}) {
  if (name === 'google') return googleIcon(size);
  const d = P[name];
  const s = svg('svg', {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': stroke, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    class: `icon ${cls}`, 'aria-hidden': 'true',
  });
  if (d) s.append(svg('path', { d }));
  return s;
}

/** The Google "G", in its own colours, as Google's brand guidance asks. */
function googleIcon(size) {
  const s = svg('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' });
  s.append(svg('path', { fill: '#4285F4', d: 'M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.2-4.7 3.2-8Z' }));
  s.append(svg('path', { fill: '#34A853', d: 'M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z' }));
  s.append(svg('path', { fill: '#FBBC05', d: 'M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8l3.7-2.8Z' }));
  s.append(svg('path', { fill: '#EA4335', d: 'M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4Z' }));
  return s;
}

/* ------------------------------------------------------------ the shapes */

/* The four answer shapes. Kahoot owns triangle, diamond, circle and square, so
   Quickzy's are its own: a bolt, a drop, a star and a hexagon — still four
   silhouettes nobody confuses, which is what a colour-blind player needs. */
const SHAPE = [
  'M28 4 L10 30 h13 l-4 22 L42 22 H29 Z',                             // bolt
  'M28 5 C28 5 11 24 11 35 a17 17 0 0 0 34 0 C45 24 28 5 28 5 Z',      // drop
  'M28 4 l7 15 16 2 -12 11 3 16 -14-8 -14 8 3-16 L5 21 l16-2 Z',       // star
  'M28 4 l21 12 v24 L28 52 7 40 V16 Z',                               // hex
  'M28 6 a22 22 0 1 0 0.01 0 Z',                                      // ring
  'M10 10 h36 v36 h-36 Z',                                            // square (6th)
];

export function shape(i, size = 34) {
  const s = svg('svg', { viewBox: '0 0 56 56', width: size, height: size, class: 'shape', 'aria-hidden': 'true' });
  s.append(svg('path', { d: SHAPE[i % SHAPE.length], fill: 'currentColor', 'stroke-linejoin': 'round' }));
  return s;
}

export const SHAPE_NAMES = ['bolt', 'drop', 'star', 'hex', 'ring', 'square'];

/**
 * The logo mark: a chunky Q whose tail is a lightning bolt (quiz + quick),
 * the bolt breaking out past the tile's edge.
 */
let logoSeq = 0;
const round2 = (n) => Math.round(n * 100) / 100;
/** One quarter of the Q's ring (an annulus slice), as a path. */
function ringPart(cx, cy, r1, r2, a0, a1) {
  const p = (rad, a) => `${round2(cx + rad * Math.cos(a * Math.PI / 180))} ${round2(cy + rad * Math.sin(a * Math.PI / 180))}`;
  return `M${p(r2, a0)} A${r2} ${r2} 0 0 1 ${p(r2, a1)} L${p(r1, a1)} A${r1} ${r1} 0 0 0 ${p(r1, a0)} Z`;
}

/** The Quickzy mark (1.2): a Q whose ring is the four answer colours and
 *  whose tail is a lightning bolt, on a night-violet tile. */
export function logoSVG(id = 'q', theme = '') {
  const cx = 29; const cy = 28;
  if (theme === 'wild') return wildLogoSVG(id, cx, cy);
  const cols = ['#ff4772', '#2f9bff', '#ffcd1f', '#12c9a6'];
  const ring = [180, 270, 0, 90].map((a, i) => `<path d="${ringPart(cx, cy, 9, 19.5, a + 4, a + 86)}" fill="${cols[i]}"/>`).join('');
  return `<defs><linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a24a8"/><stop offset="1" stop-color="#17133f"/></linearGradient>`
    + `<radialGradient id="${id}b" cx=".3" cy=".25" r=".8"><stop offset="0" stop-color="#7c5cff" stop-opacity=".9"/><stop offset="1" stop-color="#7c5cff" stop-opacity="0"/></radialGradient></defs>`
    + `<rect x="2" y="5" width="60" height="57" rx="17" fill="#0e0b2b"/>`
    + `<rect x="2" y="2" width="60" height="57" rx="17" fill="url(#${id}a)"/>`
    + `<rect x="2" y="2" width="60" height="57" rx="17" fill="url(#${id}b)"/>`
    + ring
    + `<path d="M36 35 L52 33 L44.5 42.5 L57 42 L35 62 L41.5 47.5 L32.5 48 Z" fill="#fff" stroke="#17133f" stroke-width="2.6" stroke-linejoin="round"/>`
    + `<path d="M52 7.5 l1.7 4.3 4.3 1.7 -4.3 1.7 -1.7 4.3 -1.7 -4.3 -4.3 -1.7 4.3 -1.7 Z" fill="#ffe45c"/>`;
}

/** The same Q, ring and lightning tail, dressed for Wild Rails: rust, brass and bone
 *  on a night sky with a blood moon, and a sheriff's star for the sparkle. */
function wildLogoSVG(id, cx, cy) {
  const cols = ['#c2452d', '#d9923f', '#e9c46a', '#8fb3a6'];
  const ring = [180, 270, 0, 90].map((a, i) => `<path d="${ringPart(cx, cy, 9, 19.5, a + 4, a + 86)}" fill="${cols[i]}"/>`).join('');
  const star = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 2.2 : 5.2; const a = -Math.PI / 2 + i * Math.PI / 5; return `${(52 + Math.cos(a) * r).toFixed(2)},${(12.5 + Math.sin(a) * r).toFixed(2)}`; }).join(' ');
  return `<defs><linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b1c2a"/><stop offset=".65" stop-color="#7a2f1d"/><stop offset="1" stop-color="#2a140c"/></linearGradient>`
    + `<radialGradient id="${id}b" cx=".22" cy=".2" r=".5"><stop offset="0" stop-color="#ff6a3d" stop-opacity=".85"/><stop offset="1" stop-color="#ff6a3d" stop-opacity="0"/></radialGradient></defs>`
    + `<rect x="2" y="5" width="60" height="57" rx="17" fill="#160a06"/>`
    + `<rect x="2" y="2" width="60" height="57" rx="17" fill="url(#${id}a)"/>`
    + `<rect x="2" y="2" width="60" height="57" rx="17" fill="url(#${id}b)"/>`
    + `<path d="M2 50 Q14 44 22 49 T44 47 T62 49 V42 Q62 59 45 59 H19 Q2 59 2 42 Z" fill="#1c0e08" opacity=".7"/>`
    + ring
    + `<path d="M36 35 L52 33 L44.5 42.5 L57 42 L35 62 L41.5 47.5 L32.5 48 Z" fill="#f1e2c2" stroke="#1c0e08" stroke-width="2.6" stroke-linejoin="round"/>`
    + `<polygon points="${star}" fill="#e9c46a" stroke="#1c0e08" stroke-width="1"/>`;
}

export function logo() {
  const n = ++logoSeq;
  const mark = svg('svg', { viewBox: '0 0 64 64', class: 'logo-mark', 'aria-hidden': 'true' });
  mark.innerHTML = logoSVG(`lg${n}`, globalThis.document?.documentElement?.dataset.event || '');
  return mark;
}

/** Mark and wordmark together: "Quick" plus a "zy" in the accent colour. */
export function wordmark() {
  const word = document.createElement('span');
  word.className = 'logo-word';
  word.innerHTML = 'Quick<em>zy</em>';
  return word;
}

export const BADGE_TITLE = { verified: 'Trusted quiz maker', official: 'Official Quickzy', owner: 'Quickzy owner', kg: 'Kyrgyzstan', pro: 'Quickzy Pro member' };

/** kind: 'verified' (blue), 'official' (black), 'owner' (green) or 'kg' (the Kyrgyz flag). */
export function verifiedBadge(title, kind = 'verified') {
  title = title || BADGE_TITLE[kind];
  const b = document.createElement('span');
  b.className = `verified is-${kind}`;
  b.title = title;
  b.setAttribute('aria-label', title);
  if (kind === 'kg') {
    // a little red disc with the yellow sun and the tunduk
    const rays = Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * Math.PI * 2;
      return `M${(12 + Math.cos(a) * 4).toFixed(2)} ${(12 + Math.sin(a) * 4).toFixed(2)}L${(12 + Math.cos(a) * 8).toFixed(2)} ${(12 + Math.sin(a) * 8).toFixed(2)}`;
    }).join('');
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${rays}" stroke="#ffef00" stroke-width="1.3"/><circle cx="12" cy="12" r="4.4" fill="#ffef00"/>`
      + '<circle cx="12" cy="12" r="2.8" fill="none" stroke="#e8112d" stroke-width=".8"/><path d="M9.6 11.2h4.8M9.6 12.8h4.8M11.2 9.6v4.8M12.8 9.6v4.8" stroke="#e8112d" stroke-width=".6"/></svg>';
    return b;
  }
  if (kind === 'official') {
    // the official account wears the Quickzy logo itself
    const mark = svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' });
    mark.innerHTML = logoSVG(`ob${++logoSeq}`);
    b.append(mark);
    return b;
  }
  b.append(icon('check', { size: 12, stroke: 3.6 }));
  return b;
}
