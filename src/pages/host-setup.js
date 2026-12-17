// host-setup.js — choose how to play a quiz, then open a lobby.

import { myPlan, proOpen, PRO_COMING } from '../services/plan.js';
import { h, fill, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toggle, segmented, busy, toast } from '../ui/kit.js';
import { navigate } from '../router.js';
import { explain } from '../net/index.js';
import { getQuiz, getKey, hostProblems } from '../services/quizzes.js';
import { join } from '../game/questions.js';
import { createGame } from '../services/games.js';
import { MODES, modeOf, modeScene, comingSoon } from '../game/modes/index.js';
import { isOwner } from '../services/site.js';
import { pageTitle, cover } from './parts.js';

const PREF_KEY = 'quickzy.hostPrefs';
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch { return {}; } };
const savePrefs = (p) => { try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch { /* ignore */ } };

export default async function HostSetup({ params }) {
  const quiz = await getQuiz(params.quizId).catch(() => null);
  const key = quiz ? await getKey(quiz.id) : null;
  if (!quiz || !key) {
    return h('div', { class: 'page narrow' }, h('div', { class: 'card center stack' },
      h('h2', {}, 'This quiz cannot be hosted'),
      h('p', { class: 'muted' }, quiz ? 'Its answers could not be loaded. Only published quizzes, or your own, can be hosted.' : 'It may have been deleted or made private.'),
      h('a', { class: 'btn btn-main', href: '/discover' }, 'Find a quiz')));
  }
  pageTitle(`Host ${quiz.title}`);
  const issues = hostProblems({ questions: join(quiz.questions || [], key) });

  const plan = await myPlan();
  const saved = loadPrefs();
  const s = {
    mode: plan.modes.includes(saved.mode) ? saved.mode : 'classic',
    speed: saved.speed !== false,
    minutes: plan.minutes.includes(saved.minutes) ? saved.minutes : 5,
    shuffle: Boolean(saved.shuffle),
    lateJoin: saved.lateJoin !== false,
    randomNames: Boolean(saved.randomNames),
    showText: saved.showText !== false,
    powers: saved.powers !== false,
    teams: [0, 2, 3, 4].includes(saved.teams) ? saved.teams : 0,
  };

  const modeBox = h('div', { class: 'mode-pick' });
  const options = h('div', { class: 'card stack' });
  const drawModes = () => fill(modeBox, ...MODES.map((m) => {
    const soon = comingSoon(m) && !isOwner();
    const locked = !plan.modes.includes(m.id);
    return h('button', {
      type: 'button', class: `mode-opt${m.id === s.mode ? ' is-on' : ''}${locked ? ' is-pro-only' : ''}`, style: { background: m.bg },
      'aria-pressed': String(m.id === s.mode),
      onclick: () => {
        if (soon) { toast(`${m.name} arrives with Quickzy 1.2 on ${new Date(m.releaseAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}!`); return; }
        if (locked) { toast(proOpen() ? `${m.name} is for Pro members. Go Pro to host every game.` : `${m.name} is for Pro members. ${PRO_COMING}`, 'bad'); if (proOpen()) navigate('/pro'); return; }
        s.mode = m.id; drawModes(); drawOptions();
      },
    }, h('span', { class: 'mode-stage' }, modeScene(m.id)), h('span', { class: 'mode-text' }, h('b', {}, m.name), h('small', {}, m.tagline)),
    m.id === s.mode ? h('span', { class: 'mode-check' }, icon('check', { size: 16, stroke: 3.4 })) : null, soon ? h('span', { class: 'pro-tag is-soon' }, icon('clock', { size: 12 }), 'SOON') : locked ? h('span', { class: 'pro-tag' }, icon('lock', { size: 12 }), 'PRO') : m.proOnly ? h('span', { class: 'pro-tag' }, icon('star', { size: 12 }), 'PRO') : m.isNew ? h('span', { class: 'pro-tag is-new' }, 'NEW') : null);
  }));

  const opt = (title, text, control) => h('div', { class: 'set-row' },
    h('div', { class: 'grow' }, h('b', {}, title), h('p', { class: 'muted small' }, text)), control);

  const drawOptions = () => {
    const m = modeOf(s.mode);
    fill(options,
      h('h2', {}, `${m.name} settings`),
      opt('Team mode', s.teams ? `Players are split into ${s.teams} teams. A team's score is the average of its players, so small teams can still win.` : 'Everyone plays for themselves. Turn on teams to play together.',
        segmented([[0, 'Off'], [2, '2 teams'], [3, '3 teams'], [4, '4 teams']], s.teams, (v) => { s.teams = v; drawOptions(); })),
      opt('Speed scoring', s.speed ? 'Faster right answers earn more points: up to 1000, never less than 500.' : 'Every right answer earns the same points, however long it took.',
        segmented([[true, 'Faster = more'], [false, 'Same for all']], s.speed, (v) => { s.speed = v; drawOptions(); })),
      m.fixedMinutes
        ? opt('Game length', `Up to ${m.fixedMinutes} minutes. The race ends early when everyone has used all 10 boosts.`, h('span', { class: 'pill' }, `${m.fixedMinutes} min`))
        : m.kind === 'arcade'
        ? opt('Game length', 'The game ends for everyone when the time runs out.',
          segmented(plan.minutes.map((d) => [d, `${d} min`]), s.minutes, (v) => { s.minutes = v; }))
        : null,
      m.kind === 'paced'
        ? opt('Power-ups', s.powers ? 'Every player gets three, once each: Double points, 50/50 (two wrong answers vanish) and Streak shield.' : 'No power-ups: every question is played straight.',
          toggle(s.powers, (v) => { s.powers = v; drawOptions(); }))
        : null,
      opt('Shuffle questions', m.kind === 'arcade' ? 'Arcade games always give each player their own order.' : 'Ask the questions in a random order.',
        m.kind === 'arcade' ? h('span', { class: 'pill' }, 'Always') : toggle(s.shuffle, (v) => { s.shuffle = v; })),
      opt('Show answers on devices', 'Players see the answer text on their own screen, not only the colours and shapes. Best when the big screen is hard to read.',
        toggle(s.showText, (v) => { s.showText = v; })),
      opt('Players', plan.pro ? 'Pro: up to 100 players in one game.' : 'Free games hold up to 40 players. Pro games hold 100.',
        h('span', { class: `pill ${plan.pro ? 'pill-zing' : ''}` }, `${plan.players} max`)),
      opt('Let people join late', 'Players can still join after the game has started.', toggle(s.lateJoin, (v) => { s.lateJoin = v; })),
      opt('Random names', 'Players get a friendly made-up name instead of typing one. The safest choice for young classes.',
        toggle(s.randomNames, (v) => { s.randomNames = v; })));
  };
  drawModes(); drawOptions();

  const start = h('button', { class: 'btn btn-main btn-xl', disabled: issues.length > 0 }, icon('play'), 'Open the lobby');
  start.addEventListener('click', busy(start, async () => {
    savePrefs(s);
    const m = modeOf(s.mode);
    try {
      const pin = await createGame({
        quizId: quiz.id, title: quiz.title, mode: s.mode, count: (quiz.questions || []).length,
        settings: {
          speed: s.speed, minutes: m.fixedMinutes || (m.kind === 'arcade' ? s.minutes : 0), shuffle: m.kind === 'arcade' ? true : s.shuffle,
          lateJoin: s.lateJoin, randomNames: s.randomNames, showText: s.showText, locked: false,
          ...(s.teams ? { teams: s.teams } : {}),
          ...(m.kind === 'paced' && !s.powers ? { powers: false } : {}),
        },
      });
      navigate(`/lobby/${pin}`);
    } catch (err) {
      toast(err.message && !err.code ? err.message : explain(err), 'bad');
    }
  }));

  const c = cover(quiz);
  c.style.borderRadius = '16px';
  return h('div', { class: 'page stack', style: { gap: '18px' } },
    h('div', { class: 'row spread' },
      h('div', {}, h('p', { class: 'muted', style: { margin: 0 } }, 'Host a live game'), h('h1', {}, quiz.title),
        h('p', { class: 'muted', style: { margin: '4px 0 0' } }, plural((quiz.questions || []).length, 'question'))),
      start),
    issues.length ? h('div', { class: 'card', style: { borderColor: 'var(--bad)' } }, h('b', {}, 'Fix this quiz before hosting it:'),
      h('ul', {}, ...issues.slice(0, 5).map((t) => h('li', {}, t)))) : null,
    h('h2', {}, 'Pick a game'),
    modeBox,
    options);
}
