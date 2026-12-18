// three.js — loads three.js (the 3D library), once, for the games that have a
// 3D look. It ships with Quickzy (vendor/three.module.min.js, MIT licence), so
// the 3D games work offline too; the web copy is only a fallback. In the
// browser tests the 2D look is used unless a test asks for 3D.

export const THREE_LOCAL = '/vendor/three.module.min.js';
export const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
let loading = null;
export const loadThree = () => (loading ||= import(/* @vite-ignore */ THREE_LOCAL)
  .catch(() => import(/* @vite-ignore */ THREE_URL))
  .catch((e) => { loading = null; throw e; }));
export function want3D() {
  // Settings → Sound & games → Lite games: the simple 2D look, for slow devices
  try { if (JSON.parse(localStorage.getItem('quickzy.prefs') || '{}').lite) return false; } catch { /* ignore */ }
  if (!navigator.webdriver) return true;
  try { return localStorage.getItem('quickzy.test.3d') === '1'; } catch { return false; }
}
