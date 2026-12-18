// world3d.js — the 3D world of Wild Rails, built with three.js.
//
// x runs along the line (metres from Dusty Junction), z is sideways (the track
// is at z = 0) and y is up. This file only builds and draws things: the land
// and its plants, the track and telegraph poles, the steam train, houses,
// churches and the other places to loot, the bases, and blocky characters
// (you, other riders, the dead, the Werewolf Baron, the King). The game rules
// live in engine3d.js and the films in films3d.js.

import { BASES, LANDS, SEG, segOf, makeStretch } from './data.js';

export const DECK = 1.35;            // height of the train floor
export const TRAIN_LEN = 31;
export const FLAT = [0, 11];
export const TENDER = [11.6, 17.2];
export const LOCO = [17.8, 31];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function hash2(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x, z) {
  const xi = Math.floor(x); const zi = Math.floor(z); const xf = x - xi; const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf); const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi); const b = hash2(xi + 1, zi); const c = hash2(xi, zi + 1); const d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, z) => noise(x, z) * 0.55 + noise(x * 2.1, z * 2.1) * 0.28 + noise(x * 4.3, z * 4.3) * 0.17;

/** Height of the land. Flat by the track and the places to loot, hills further out, mountains far away. */
export function groundY(x, z) {
  const d = Math.abs(z);
  const seg = segOf(x);
  const rough = [0.6, 1.4, 0.9, 0.25, 1.8, 1.1, 0.7][seg] ?? 1;
  const hills = smooth(26, 90, d) * (fbm(x * 0.01, z * 0.01) * 26 + fbm(x * 0.045, z * 0.045) * 4) * rough;
  const mountains = smooth(150, 380, d) * (fbm(x * 0.0035 + 9, z * 0.004) * 220 + 30) * (0.5 + rough * 0.5);
  const bumps = smooth(24, 32, d) * (fbm(x * 0.2, z * 0.2) - 0.5) * 0.35;
  return hills + mountains + bumps;
}

/** The land's colours at a distance, blending into the next land before each base. */
export function landAt(x) {
  const seg = segOf(x);
  const a = LANDS[BASES[seg].land];
  const b = LANDS[BASES[Math.min(6, seg + 1)].land];
  const t = clamp((x - seg * SEG - (SEG - 900)) / 900, 0, 1);
  return { a, b, t, plant: t > 0.5 ? b.plant : a.plant };
}

/* ------------------------------------------------------------ small helpers */

function canvasTex(T, w, hh, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  draw(c.getContext('2d'), w, hh);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

/** Join simple shapes into one, each with its own colour, for instancing. */
function merge(T, parts) {
  const pos = []; const nor = []; const col = [];
  const c = new T.Color();
  for (const [geo, color] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position.array; const n = g.attributes.normal.array;
    c.set(color);
    for (let i = 0; i < p.length; i += 3) {
      pos.push(p[i], p[i + 1], p[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]);
      const k = 0.92 + hash2(p[i] * 3.1, p[i + 1] * 7.7 + p[i + 2]) * 0.16;
      col.push(c.r * k, c.g * k, c.b * k);
    }
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  return out;
}
const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => { geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, y, z); return geo; };

function planks(base, dark, lines = 8) {
  return (g, w, hh) => {
    g.fillStyle = base; g.fillRect(0, 0, w, hh);
    const step = hh / lines;
    for (let i = 0; i < lines; i++) {
      g.fillStyle = `rgba(0,0,0,${0.05 + hash2(i, 3) * 0.12})`; g.fillRect(0, i * step, w, step);
      g.fillStyle = dark; g.fillRect(0, i * step, w, 2);
      for (let k = 0; k < 3; k++) { const x = hash2(i, k + 9) * w; g.fillRect(x, i * step, 2, step); }
      for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(255,255,255,${hash2(i, k) * 0.05})`; g.fillRect(hash2(k, i) * w, i * step + hash2(i + k, 1) * step, 18, 1); }
    }
  };
}

/* ------------------------------------------------------------ the world */

export function makeWorld(T, canvas, { shadows = true, far = 900 } = {}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio || 1));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = T.PCFShadowMap;   // plain filtering: much cheaper than soft

  const scene = new T.Scene();
  scene.fog = new T.Fog(0xdde6f0, 60, far * 0.85);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 2500);

  /* sky: a dome with a gradient, the sun's glow, stars and the moon */
  const skyU = { top: { value: new T.Color('#4f8fd6') }, bottom: { value: new T.Color('#f3dcb0') }, sunDir: { value: new T.Vector3(0.3, 0.5, -0.4) }, sunCol: { value: new T.Color('#fff2c4') }, night: { value: 0 } };
  const sky = new T.Mesh(new T.SphereGeometry(1800, 32, 16), new T.ShaderMaterial({
    uniforms: skyU, side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform float night; varying vec3 vP;
      void main(){ float h = clamp(vP.y*1.6+0.05,0.0,1.0); vec3 c = mix(bottom, top, pow(h,0.7));
        float s = max(dot(normalize(vP), normalize(sunDir)), 0.0);
        c += sunCol * (pow(s, 900.0)*2.5 + pow(s, 12.0)*0.35) * (1.0-night);
        gl_FragColor = vec4(c,1.0); }`,
  }));
  sky.renderOrder = -10;
  scene.add(sky);
  const starGeo = new T.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 1400; i++) {
    const u = hash2(i, 1) * Math.PI * 2; const v = 0.08 + hash2(i, 2) * 0.9;
    const r = 1700; sp.push(Math.cos(u) * Math.cos(v) * r, Math.sin(v) * r, Math.sin(u) * Math.cos(v) * r);
  }
  starGeo.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
  const starMat = new T.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new T.Points(starGeo, starMat);
  scene.add(stars);
  const moonTex = canvasTex(T, 256, 256, (g, w) => {
    const r = w / 2;
    const halo = g.createRadialGradient(r, r, r * 0.28, r, r, r);
    halo.addColorStop(0, 'rgba(220,230,255,0.55)'); halo.addColorStop(1, 'rgba(220,230,255,0)');
    g.fillStyle = halo; g.fillRect(0, 0, w, w);
    g.fillStyle = '#f2f4ff'; g.beginPath(); g.arc(r, r, r * 0.3, 0, 7); g.fill();
    g.fillStyle = 'rgba(150,160,200,0.45)';
    for (const [x, y, s] of [[-0.3, -0.2, 0.2], [0.35, 0.3, 0.13], [0.1, -0.45, 0.09], [-0.1, 0.4, 0.11]]) { g.beginPath(); g.arc(r + x * r * 0.3, r + y * r * 0.3, s * r * 0.3, 0, 7); g.fill(); }
  });
  const moon = new T.Sprite(new T.SpriteMaterial({ map: moonTex, fog: false, depthWrite: false, transparent: true }));
  moon.scale.set(260, 260, 1);
  scene.add(moon);

  /* lights */
  const hemi = new T.HemisphereLight(0xcfe4ff, 0x6b5640, 1.1);
  scene.add(hemi);
  const sun = new T.DirectionalLight(0xfff0d0, 2.4);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(2048, 2048);
  const roomLamp = new T.PointLight(0xffc477, 0, 14, 1.6);
  scene.add(roomLamp);
  const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  /* materials used everywhere */
  const M = {
    rail: new T.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.85, roughness: 0.35 }),
    sleeper: new T.MeshStandardMaterial({ color: 0x4a3324, roughness: 0.95 }),
    ballast: new T.MeshStandardMaterial({ color: 0x7d7468, roughness: 1 }),
    vc: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    wood: new T.MeshStandardMaterial({ map: canvasTex(T, 256, 256, planks('#8a5a36', '#4a2c18')), roughness: 0.85 }),
    greyWood: new T.MeshStandardMaterial({ map: canvasTex(T, 256, 256, planks('#9b9184', '#57504a')), roughness: 0.9 }),
    whiteWood: new T.MeshStandardMaterial({ map: canvasTex(T, 256, 256, planks('#e8e1d2', '#a59c8c')), roughness: 0.85 }),
    redWood: new T.MeshStandardMaterial({ map: canvasTex(T, 256, 256, planks('#9c2f24', '#5a1610')), roughness: 0.85 }),
    roof: new T.MeshStandardMaterial({ map: canvasTex(T, 128, 128, planks('#4b3a33', '#2a201c', 10)), roughness: 0.9 }),
    tin: new T.MeshStandardMaterial({ color: 0x7c848c, metalness: 0.6, roughness: 0.5 }),
    brick: new T.MeshStandardMaterial({ map: canvasTex(T, 256, 256, (g, w, hh) => {
      g.fillStyle = '#7a3b2a'; g.fillRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < w; x += 32) { g.fillStyle = `hsl(12,${40 + hash2(x, y) * 20}%,${28 + hash2(y, x) * 12}%)`; g.fillRect(x + 1, y + 1, 30, 14); }
    }), roughness: 0.9 }),
    stone: new T.MeshStandardMaterial({ color: 0x8f8a82, roughness: 0.95 }),
    glassLit: new T.MeshStandardMaterial({ color: 0x2a1a08, emissive: 0xffb54d, emissiveIntensity: 0 }),
    glassDark: new T.MeshStandardMaterial({ color: 0x1a1f26, roughness: 0.2, metalness: 0.4 }),
    door: new T.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.8 }),
    coal: new T.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.6, metalness: 0.2 }),
    gold: new T.MeshStandardMaterial({ color: 0xffc83a, emissive: 0x6b4a00, metalness: 0.9, roughness: 0.25 }),
    glow: new T.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.55, depthWrite: false }),
    canvas: new T.MeshStandardMaterial({ color: 0xe9dfc8, roughness: 1, side: T.DoubleSide }),
    iron: new T.MeshStandardMaterial({ color: 0x24262b, metalness: 0.7, roughness: 0.45 }),
    paint: new T.MeshStandardMaterial({ color: 0x7a1d2a, metalness: 0.4, roughness: 0.45 }),
    brass: new T.MeshStandardMaterial({ color: 0xd4a640, metalness: 0.9, roughness: 0.3 }),
    lamp: new T.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffd36b, emissiveIntensity: 2 }),
    floor: new T.MeshStandardMaterial({ map: canvasTex(T, 256, 256, planks('#6b4428', '#3a2414')), roughness: 0.9 }),
    cloth: new T.MeshStandardMaterial({ color: 0x9b2f2f, roughness: 1 }),
    linen: new T.MeshStandardMaterial({ color: 0xe9e2cf, roughness: 1 }),
    hay: new T.MeshStandardMaterial({ color: 0xd8b45a, roughness: 1 }),
    felt: new T.MeshStandardMaterial({ color: 0x2f5a3a, roughness: 1 }),
    bottle: new T.MeshStandardMaterial({ color: 0x3c6b3a, roughness: 0.2, metalness: 0.1 }),
  };

  /* ---------------------------------------------------------- land chunks */
  const CH = 240;
  const zRows = [];
  for (let k = -26; k <= 26; k++) zRows.push(Math.sign(k) * (Math.abs(k) ** 1.75) * 1.05);
  const plantGeo = makePlants(T);
  const chunks = new Map();
  function buildChunk(ci) {
    const g = new T.Group();
    const x0 = ci * CH;
    const cols = 61;
    const pos = []; const col = []; const idx = [];
    const ca = new T.Color(); const cb = new T.Color(); const cc = new T.Color();
    for (let i = 0; i < cols; i++) {
      const lx = (i / (cols - 1)) * CH; const x = x0 + lx;
      const L = landAt(x);
      for (const z of zRows) {
        const y = groundY(x, z);
        pos.push(lx, y, z);
        const d = Math.abs(z);
        const n = fbm(x * 0.08, z * 0.08);
        const pick = (land) => {
          ca.set(land.ground); cb.set(land.mid); cc.set(land.far);
          ca.lerp(cb, smooth(20, 120, d) * 0.6);
          ca.lerp(cc, smooth(140, 380, d));
          if (d < 4.5) ca.lerp(cc.set(land.dirt), 0.75);
          ca.multiplyScalar(0.85 + n * 0.3);
          return ca.clone();
        };
        const c1 = pick(L.a); const c2 = L.t > 0 ? pick(L.b) : c1;
        c1.lerp(c2, L.t);
        if (y > 120) c1.lerp(cc.set(0xf4f6fa), smooth(120, 200, y) * (BASES[segOf(x)].land === 'peaks' ? 1 : 0.5));
        col.push(c1.r, c1.g, c1.b);
      }
    }
    const rows = zRows.length;
    for (let i = 0; i < cols - 1; i++) for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j; const b = a + rows;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const land = new T.Mesh(geo, M.vc);
    land.receiveShadow = true;
    g.add(land);

    // ballast, sleepers and rails
    const ballast = new T.Mesh(new T.BoxGeometry(CH, 0.3, 3.6), M.ballast);
    ballast.position.set(CH / 2, 0.05, 0); ballast.receiveShadow = true; g.add(ballast);
    const nS = Math.floor(CH / 0.75);
    const sleepers = new T.InstancedMesh(new T.BoxGeometry(0.26, 0.16, 2.6), M.sleeper, nS);
    const m4 = new T.Matrix4();
    for (let s = 0; s < nS; s++) { m4.makeTranslation(s * 0.75 + 0.3, 0.26, 0); sleepers.setMatrixAt(s, m4); }
    sleepers.receiveShadow = true; g.add(sleepers);
    for (const z of [-0.72, 0.72]) {
      const r = new T.Mesh(new T.BoxGeometry(CH, 0.16, 0.1), M.rail);
      r.position.set(CH / 2, 0.42, z); r.castShadow = true; g.add(r);
    }
    // telegraph poles
    const poles = new T.InstancedMesh(plantGeo.pole, M.vc, Math.ceil(CH / 45));
    for (let k = 0; k < poles.count; k++) { m4.makeTranslation(k * 45 + 10, 0, -6.5); poles.setMatrixAt(k, m4); }
    poles.castShadow = true; g.add(poles);

    // plants and rocks, more of them further from the line
    const byKind = {};
    const r = (n) => hash2(ci * 13.7 + n, n * 0.37 + ci);
    for (let n = 0; n < 230; n++) {
      const lx = r(n) * CH; const x = x0 + lx;
      const side = r(n + 999) < 0.5 ? -1 : 1;
      const d = 16 + (r(n + 500) ** 1.6) * 210;
      const z = side * d;
      if (Math.abs(d) < 34 && near(x, 30)) continue;
      const L = landAt(x);
      const kind = n % 4 === 0 ? 'rock' : L.plant === 'bones' ? (n % 3 ? 'rock' : 'bones') : L.plant;
      (byKind[kind] ||= []).push([lx, groundY(x, z), z, r(n + 7) * 6.28, 0.7 + r(n + 3) * 0.9]);
    }
    for (const [kind, list] of Object.entries(byKind)) {
      const geo2 = plantGeo[kind] || plantGeo.rock;
      const inst = new T.InstancedMesh(geo2, M.vc, list.length);
      const q = new T.Quaternion(); const s3 = new T.Vector3(); const p3 = new T.Vector3();
      list.forEach(([lx, y, z, ry, s], k) => { q.setFromAxisAngle(new T.Vector3(0, 1, 0), ry); s3.setScalar(s); p3.set(lx, y - 0.1, z); m4.compose(p3, q, s3); inst.setMatrixAt(k, m4); });
      inst.castShadow = list.length < 120; inst.receiveShadow = true;
      g.add(inst);
    }
    g.position.x = x0;
    scene.add(g);
    return g;
  }
  // places to loot near x (so plants keep clear of them)
  const stretchCache = new Map();
  const sitesOf = (seg) => { if (seg < 0 || seg > 5) return []; if (!stretchCache.has(seg)) stretchCache.set(seg, makeStretch(seg, 7)); return stretchCache.get(seg); };
  function near(x, d) { return [...sitesOf(segOf(x)), ...BASES.map((b) => ({ x: b.km * 1000 }))].some((s) => Math.abs(s.x - x) < d); }

  function updateChunks(x, all = false) {
    const c = Math.floor(x / CH);
    const want = new Set();
    for (let k = c - 2; k <= c + 4; k++) if (k >= -2 && k * CH < 61000) want.add(k);
    for (const [k, g] of chunks) if (!want.has(k)) { scene.remove(g); g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); chunks.delete(k); }
    for (const k of want) if (!chunks.has(k)) { chunks.set(k, buildChunk(k)); if (!all) break; }   // one new chunk a frame
  }

  /* ---------------------------------------------------------- the places */
  const places = new Map();   // site id → { group, site, door, glow, lit }
  const stations = new Map();
  function updatePlaces(x, sitesFor) {
    let built = 0;
    const want = sitesFor.filter((s) => Math.abs(s.x - x) < 380 && !places.has(s.id)).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
    for (const s of want) {
      // the nearest first, and only one a frame unless it is close (no hitches)
      if (built >= 1 && Math.abs(s.x - x) > 90) break;
      const p = makePlace(T, M, s); scene.add(p.group); places.set(s.id, p); built++;
    }
    for (const [id, p] of places) if (Math.abs(p.site.x - x) > 470) { scene.remove(p.group); p.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); places.delete(id); }
    for (const b of BASES) {
      const bx = b.km * 1000;
      if (Math.abs(bx - x) < 600 && !stations.has(b.km)) { const st = makeStation(T, M, b); scene.add(st); stations.set(b.km, st); }
      if (Math.abs(bx - x) > 700 && stations.has(b.km)) { scene.remove(stations.get(b.km)); stations.delete(b.km); }
    }
  }

  /* ---------------------------------------------------------- particles */
  const puffTex = canvasTex(T, 64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const parts = [];
  function puff(p, { color = 0xdedede, size = 1.2, grow = 2, life = 2, vel = null, additive = false } = {}) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: puffTex, color, transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending }));
    s.position.copy(p); s.scale.setScalar(size);
    scene.add(s);
    parts.push({ s, t: 0, life, size, grow, vel: vel || new T.Vector3((Math.random() - 0.5) * 0.6, 1.4 + Math.random(), (Math.random() - 0.5) * 0.6) });
    if (parts.length > 220) { const o = parts.shift(); scene.remove(o.s); o.s.material.dispose(); }
  }
  const chunkGeo = new T.BoxGeometry(0.14, 0.14, 0.14);
  const bits = [];
  function splat(p, color, n = 8, speed = 4) {
    const mat = new T.MeshStandardMaterial({ color, roughness: 0.7 });
    for (let i = 0; i < n; i++) {
      const m = new T.Mesh(chunkGeo, mat); m.position.copy(p);
      scene.add(m);
      bits.push({ m, v: new T.Vector3((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed), t: 0 });
    }
    while (bits.length > 160) { const o = bits.shift(); scene.remove(o.m); }
  }
  const textCache = new Map();
  function floatText(p, text, color = '#ffffff') {
    const key = `${text}|${color}`;
    if (!textCache.has(key)) {
      textCache.set(key, canvasTex(T, 256, 64, (g, w, hh) => {
        g.font = '900 40px Rubik, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, w / 2, hh / 2);
        g.fillStyle = color; g.fillText(text, w / 2, hh / 2);
      }));
      if (textCache.size > 120) textCache.delete(textCache.keys().next().value);
    }
    const s = new T.Sprite(new T.SpriteMaterial({ map: textCache.get(key), transparent: true, depthTest: false, depthWrite: false }));
    s.position.copy(p); s.scale.set(2.4, 0.6, 1); s.renderOrder = 20;
    scene.add(s);
    parts.push({ s, t: 0, life: 1.2, size: 0, grow: 0, text: true, vel: new T.Vector3(0, 1.5, 0) });
  }
  const tracers = [];
  function tracer(a, b, color = 0xffe08a) {
    const geo = new T.BufferGeometry().setFromPoints([a, b]);
    const l = new T.Line(geo, new T.LineBasicMaterial({ color, transparent: true, opacity: 1 }));
    scene.add(l); tracers.push({ l, t: 0 });
  }
  const flash = new T.PointLight(0xffc46b, 0, 12, 2);
  scene.add(flash);
  function muzzle(p) { flash.position.copy(p); flash.intensity = 40; puff(p, { color: 0xffd27a, size: 0.7, grow: 1.5, life: 0.12, additive: true, vel: new T.Vector3() }); }
  function boom(p) {
    flash.position.copy(p).y += 1; flash.intensity = 160;
    for (let i = 0; i < 14; i++) puff(p.clone().add(new T.Vector3((Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2)), { color: i % 3 ? 0x4a4038 : 0xff9b3a, size: 2, grow: 4, life: 1.4, additive: i % 3 === 0 });
    splat(p, 0x5a4a3a, 18, 9);
  }

  function stepFx(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const o = parts[i]; o.t += dt;
      o.s.position.addScaledVector(o.vel, dt);
      if (!o.text) { const s = o.size + o.grow * o.t; o.s.scale.setScalar(s); }
      o.s.material.opacity = Math.max(0, 1 - o.t / o.life) * (o.text ? 1 : 0.6);
      if (o.t > o.life) { scene.remove(o.s); if (!o.text) o.s.material.dispose(); else o.s.material.dispose(); parts.splice(i, 1); }
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]; b.t += dt;
      b.v.y -= 14 * dt; b.m.position.addScaledVector(b.v, dt);
      if (b.m.position.y < 0.05) { b.m.position.y = 0.05; b.v.set(0, 0, 0); }
      if (b.t > 2.5) { scene.remove(b.m); bits.splice(i, 1); }
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      const o = tracers[i]; o.t += dt; o.l.material.opacity = 1 - o.t / 0.1;
      if (o.t > 0.1) { scene.remove(o.l); o.l.geometry.dispose(); o.l.material.dispose(); tracers.splice(i, 1); }
    }
    flash.intensity = Math.max(0, flash.intensity - dt * 600);
  }

  /* ---------------------------------------------------------- light and sky */
  const tmpA = new T.Color(); const tmpB = new T.Color();
  let lastLight = -1;
  /**
   * light: 1 day … 0 night. phase: 0…1 through the day (for where the sun is).
   * red: 0…1, a blood moon for the boss.
   */
  function setSky(focus, light, phase, red = 0) {
    const L = landAt(focus.x);
    tmpA.set(L.a.sky[0]).lerp(tmpB.set(L.b.sky[0]), L.t);
    const top = tmpA.clone().lerp(tmpB.set(0x070b22), 1 - light);
    tmpA.set(L.a.sky[1]).lerp(tmpB.set(L.b.sky[1]), L.t);
    const dusk = smooth(0.15, 0.6, light) * (1 - smooth(0.6, 1, light));
    const bottom = tmpA.clone().lerp(tmpB.set(0xff8a4a), dusk * 0.6).lerp(tmpB.set(red ? 0x3a0f14 : 0x161b3a), 1 - light);
    skyU.top.value.copy(top); skyU.bottom.value.copy(bottom);
    skyU.night.value = 1 - light;
    scene.fog.color.copy(bottom);
    scene.fog.near = lerp(40, 70, light); scene.fog.far = lerp(far * 0.45, far * 0.85, light);
    // the sun crosses the sky by day; the moon by night
    const ang = phase * Math.PI;
    const dir = new T.Vector3(Math.cos(ang) * 0.8, Math.max(0.12, Math.sin(ang)) * 0.9, -0.45).normalize();
    skyU.sunDir.value.copy(dir);
    sky.position.copy(camera.position); stars.position.copy(camera.position);
    starMat.opacity = clamp(1 - light * 1.6, 0, 1);
    moon.position.copy(camera.position).add(new T.Vector3(-0.5, 0.42, -0.75).normalize().multiplyScalar(1500));
    moon.material.opacity = clamp(1 - light * 1.8, 0, 1);
    moon.material.color.set(red ? 0xff9a8a : 0xffffff);
    // sunlight by day, cold moonlight by night
    const sunDir = light > 0.3 ? dir : new T.Vector3(-0.5, 0.6, -0.6).normalize();
    sun.position.copy(focus).addScaledVector(sunDir, 120);
    sun.target.position.copy(focus);
    sun.color.set(light > 0.3 ? 0xfff0d0 : red ? 0xff8a7a : 0x9fb4ff);
    sun.color.lerp(tmpB.set(0xff9d5a), dusk * 0.7);
    sun.intensity = lerp(red ? 0.8 : 0.7, 2.6, light);
    hemi.color.set(0xcfe4ff).lerp(tmpB.set(red ? 0x5a2230 : 0x2a3566), 1 - light);
    hemi.groundColor.set(0x6b5640).lerp(tmpB.set(0x1a1c2c), 1 - light);
    hemi.intensity = lerp(0.6, 1.05, light);
    renderer.toneMappingExposure = lerp(1.45, 1.05, light);
    if (Math.abs(light - lastLight) > 0.02) {
      lastLight = light;
      M.glassLit.emissiveIntensity = (1 - light) * 2.2;
    }
  }

  function resize() {
    const w = canvas.clientWidth || 1; const hh = canvas.clientHeight || 1;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh; camera.updateProjectionMatrix();
  }

  return {
    T, renderer, scene, camera, M, sun, hemi,
    groundY, puff, splat, floatText, tracer, muzzle, boom, stepFx, setSky, resize,
    sitesOf,
    update(focusX, sitesFor, all = false) { updateChunks(focusX, all); updatePlaces(focusX, sitesFor || []); },
    place: (id) => places.get(id),
    /** doors near you swing open */
    stepDoors(px, pz, dt) { for (const p of places.values()) if (Math.abs(p.site.x - px) < 30) p.stepDoor(px, pz, dt); },
    /** a warm lamp in the room you are standing in (null: none) */
    room(p, light) { if (p) { roomLamp.position.set(p.x, p.y, p.z); roomLamp.intensity = 5 + (1 - light) * 9; } else roomLamp.intensity = 0; },
    render() { renderer.render(scene, camera); },
    dispose() {
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      renderer.dispose();
    },
  };
}

/* ------------------------------------------------------------ plants */

function makePlants(T) {
  const out = {};
  out.cactus = merge(T, [
    [at(new T.CylinderGeometry(0.32, 0.38, 3.2, 8), 0, 1.6, 0), '#3f7a3a'],
    [at(new T.CylinderGeometry(0.2, 0.22, 1.2, 7), 0.75, 1.9, 0), '#467f3e'],
    [at(new T.CylinderGeometry(0.2, 0.22, 0.6, 7), 0.45, 1.4, 0, 0, 0, Math.PI / 2), '#467f3e'],
    [at(new T.CylinderGeometry(0.18, 0.2, 1, 7), -0.7, 2.3, 0), '#3b7236'],
    [at(new T.CylinderGeometry(0.18, 0.2, 0.5, 7), -0.42, 1.9, 0, 0, 0, Math.PI / 2), '#3b7236'],
  ]);
  out.pine = merge(T, [
    [at(new T.CylinderGeometry(0.22, 0.32, 2.4, 6), 0, 1.2, 0), '#4a3424'],
    [at(new T.ConeGeometry(2.4, 3.6, 8), 0, 3.4, 0), '#2e5236'],
    [at(new T.ConeGeometry(1.9, 3.0, 8), 0, 5.0, 0), '#335c3b'],
    [at(new T.ConeGeometry(1.3, 2.6, 8), 0, 6.5, 0), '#3a6842'],
  ]);
  out.tree = merge(T, [
    [at(new T.CylinderGeometry(0.25, 0.38, 3, 7), 0, 1.5, 0), '#5a3e28'],
    [at(new T.IcosahedronGeometry(2.2, 1), 0, 4.2, 0), '#4f8a3e'],
    [at(new T.IcosahedronGeometry(1.5, 1), 1.2, 3.6, 0.6), '#5a9a45'],
    [at(new T.IcosahedronGeometry(1.4, 1), -1.1, 3.8, -0.5), '#467d37'],
  ]);
  out.deadtree = merge(T, [
    [at(new T.CylinderGeometry(0.16, 0.3, 3.6, 6), 0, 1.8, 0), '#3d2f2a'],
    [at(new T.CylinderGeometry(0.06, 0.12, 1.8, 5), 0.6, 3.1, 0, 0, 0, -0.7), '#3d2f2a'],
    [at(new T.CylinderGeometry(0.05, 0.1, 1.5, 5), -0.5, 2.6, 0.2, 0, 0, 0.8), '#3d2f2a'],
    [at(new T.CylinderGeometry(0.04, 0.08, 1.1, 5), 0.1, 3.9, 0.4, 0.6, 0, 0), '#3d2f2a'],
  ]);
  out.rock = merge(T, [
    [at(new T.DodecahedronGeometry(1, 0), 0, 0.45, 0).scale(1.3, 0.75, 1), '#8a8178'],
    [at(new T.DodecahedronGeometry(0.55, 0), 0.9, 0.25, 0.4), '#7a726a'],
  ]);
  out.bones = merge(T, [
    [at(new T.DodecahedronGeometry(0.5, 0), 0, 0.35, 0).scale(1.3, 0.9, 1.1), '#efe9dc'],
    [at(new T.CylinderGeometry(0.06, 0.08, 1.4, 5), 0.8, 0.1, 0, 0, 0, Math.PI / 2), '#e7dfcf'],
    [at(new T.CylinderGeometry(0.05, 0.07, 1.1, 5), 0.5, 0.1, 0.5, 0, 0.6, Math.PI / 2), '#e7dfcf'],
  ]);
  out.pole = merge(T, [
    [at(new T.CylinderGeometry(0.11, 0.14, 7, 6), 0, 3.5, 0), '#5c4430'],
    [at(new T.BoxGeometry(0.12, 0.14, 1.8), 0, 6.6, 0), '#5c4430'],
    [at(new T.CylinderGeometry(0.06, 0.06, 0.16, 6), 0, 6.75, 0.7), '#cfe3e8'],
    [at(new T.CylinderGeometry(0.06, 0.06, 0.16, 6), 0, 6.75, -0.7), '#cfe3e8'],
  ]);
  return out;
}

/* ------------------------------------------------------------ buildings */

function gable(T, w, d, hgt) {
  // a triangular prism roof, ridge along x
  const s = new T.Shape(); s.moveTo(-d / 2, 0); s.lineTo(0, hgt); s.lineTo(d / 2, 0); s.lineTo(-d / 2, 0);
  const g = new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2);
  return g;
}
const signCache = new Map();
function signTex(T, text, bg = '#3b2416', fg = '#ffe9b0') {
  const key = `${text}|${bg}|${fg}`;
  if (!signCache.has(key)) signCache.set(key, makeSign(T, text, bg, fg));
  return signCache.get(key);
}
function makeSign(T, text, bg, fg) {
  return canvasTex(T, 512, 128, (g, w, hh) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, hh);
    g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, hh - 16);
    g.fillStyle = fg; g.font = '64px Rye, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, hh / 2 + 4, w - 40);
  });
}

const SIZE = { house: [7, 6, 3.6], church: [8, 12, 5], store: [9, 7, 4], sheriff: [8, 6, 3.8], bank: [9, 7, 4.6], barn: [10, 8, 5], saloon: [10, 8, 5], mine: [6, 4, 3], wagon: [5, 2.2, 2], coalcar: [6, 2.6, 2], coalpile: [3, 3, 1], graveyard: [10, 8, 1] };
/** How high the floor is at a spot: the ground, or a station platform. */
export function floorAt(x, z) {
  for (const b of BASES) {
    const bx = b.km * 1000;
    if (x > bx - 41 && x < bx + 5 && z > 2.1 && z < 7.1) return 1.12;
  }
  return groundY(x, z);
}
/** The station buildings, as boxes you can't walk through: [x, z, w, d]. */
export function stationSolids(x) {
  const out = [];
  for (const b of BASES) {
    const bx = b.km * 1000;
    if (Math.abs(bx - x) > 120) continue;
    out.push([bx - 18, 11, 12, 7], [bx + 9.5, 10.5, 3.6, 3.6]);
    if (b.km === 60) out.push([bx - 50, 18, 6, 6]);
  }
  return out;
}
/** Where a place stands and where its door is, the same for the game rules and the drawing. */
/** Buildings you can walk into. */
export const ENTER = ['house', 'sheriff', 'store', 'bank', 'saloon', 'church', 'barn'];
const WALL = 0.25;
const GAP = { barn: 3.2, church: 1.6 };
/**
 * The inside of a building, built facing +z (the door): the furniture you
 * bump into, as [x, z, w, d], and where the loot is kept (the last solid).
 */
export function interiorOf(kind, w, d) {
  const b = -d / 2;
  switch (kind) {
    case 'house': return { loot: [2.5, b + 0.55], solids: [[-2.25, -1.7, 1.6, 2.2], [1.6, 0.5, 1.5, 0.9], [2.5, b + 0.55, 1.2, 0.6]] };
    case 'store': return { loot: [2.4, -0.9], solids: [[0, b + 0.3, w - 1, 0.5], [-3.4, 2, 1, 1], [1.2, -0.9, 5, 0.8]] };
    case 'saloon': return { loot: [-3.9, -2.2], solids: [[1.3, 0.9, 1.2, 1.2], [2.7, -1.5, 1.2, 1.2], [3.6, b + 0.55, 1.8, 0.8], [-3.9, -0.8, 0.9, 5]] };
    case 'bank': return { loot: [2.8, b + 0.75], solids: [[-1.4, -0.7, 5.6, 0.7], [2.8, b + 0.75, 1.3, 1]] };
    case 'sheriff': return { loot: [-2.9, b + 0.5], solids: [[-1.2, 0.3, 1.6, 0.8], [2.65, 0.4, 2.2, 0.15], [1.6, -1.2, 0.15, 3.2], [-2.9, b + 0.5, 1.1, 0.6]] };
    case 'church': return { loot: [0, b + 1.3], solids: [...[3.5, 2, 0.5, -1].flatMap((z) => [[-2.1, z, 2.4, 0.5], [2.1, z, 2.4, 0.5]]), [0, b + 1.3, 2.2, 1]] };
    case 'barn': return { loot: [-3.4, b + 0.9], solids: [[3.2, b + 1.1, 2.6, 1.6], [-1.6, -2.2, 0.2, 2.8], [-3.4, b + 0.9, 1.4, 1.2]] };
    default: return null;
  }
}
export function placeSpot(s) {
  const [w, d, hgt] = SIZE[s.kind] || SIZE.house;
  const dist = s.kind === 'coalpile' ? 4.6 : s.kind === 'coalcar' ? 4.8 : s.kind === 'wagon' ? 7 : 11 + d / 2;
  const z = s.side * dist;
  const doorZ = s.kind === 'coalpile' || s.kind === 'graveyard' || s.kind === 'wagon' || s.kind === 'coalcar' ? z - s.side * (d / 2 + 0.6) : z - s.side * (d / 2 + 0.9);
  const enter = ENTER.includes(s.kind);
  const out = { x: s.x, z, w, d, hgt, doorX: s.x, doorZ, solid: !enter && !['coalpile', 'graveyard'].includes(s.kind), enter, walls: [], lootX: s.x, lootZ: doorZ, inner: null };
  if (enter) {
    // built facing +z, then turned so the door looks at the track
    const sg = -s.side;
    const W = (lx, lz, lw, ld) => [s.x + sg * lx, z + sg * lz, lw, ld];
    const g = GAP[s.kind] || 1.4; const t = WALL; const side = w / 2 - g / 2;
    out.walls = [W(0, -d / 2 + t / 2, w, t), W(-w / 2 + t / 2, 0, t, d), W(w / 2 - t / 2, 0, t, d), W(-(w / 2 + g / 2) / 2, d / 2 - t / 2, side, t), W((w / 2 + g / 2) / 2, d / 2 - t / 2, side, t)];
    const io = interiorOf(s.kind, w, d);
    for (const so of io.solids) out.walls.push(W(...so));
    out.lootX = s.x + sg * io.loot[0]; out.lootZ = z + sg * io.loot[1];
    out.inner = { hw: w / 2 - t, hd: d / 2 - t };
  }
  return out;
}
/** Is a point inside a building's room? */
export const insideOf = (sp, x, z) => !!sp.inner && Math.abs(x - sp.x) < sp.inner.hw && Math.abs(z - sp.z) < sp.inner.hd;

/** Merge a group's plain meshes into one mesh per material: far fewer draw calls. */
function bake(T, holder) {
  const byMat = new Map();
  for (const m of [...holder.children]) {
    if (!m.isMesh || m.userData.keep || Array.isArray(m.material)) continue;
    m.updateMatrix();
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrix);
    if (!byMat.has(m.material)) byMat.set(m.material, { list: [], shadow: false });
    const e = byMat.get(m.material); e.list.push(g); e.shadow = e.shadow || m.castShadow;
    holder.remove(m); m.geometry.dispose();
  }
  for (const [mat, { list, shadow }] of byMat) {
    let n = 0; for (const g of list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); const uv = new Float32Array(n * 2);
    let o = 0;
    for (const g of list) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      o += c; g.dispose();
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    const mesh = new T.Mesh(geo, mat); mesh.castShadow = shadow; mesh.receiveShadow = true;
    holder.add(mesh);
  }
}

function makePlace(T, M, s) {
  const group = new T.Group();
  const spot = placeSpot(s);
  const [w, d, hgt] = SIZE[s.kind] || SIZE.house;
  const face = -s.side;   // the side that looks at the track
  group.position.set(s.x, 0, spot.z);
  if (face < 0) group.rotation.y = Math.PI;   // build everything facing +z, then turn it
  const base = new T.Group(); const top = new T.Group();   // top: the roof and the front wall, hidden while you are inside
  group.add(base, top);
  let cur = base;
  const add = (mesh, x, y, z, shadow = true) => { mesh.position.set(x, y, z); mesh.castShadow = shadow; mesh.receiveShadow = true; cur.add(mesh); return mesh; };
  const box = (bw, bh, bd, mat) => new T.Mesh(new T.BoxGeometry(bw, bh, bd), mat);
  const windows = [];
  const win = (x, y, z, ww = 1, wh = 1.1) => { const m = add(box(ww, wh, 0.08, M.glassLit), x, y, z, false); m.userData.keep = true; windows.push(m); add(box(ww + 0.2, 0.12, 0.16, M.door), x, y - wh / 2 - 0.05, z, false); return m; };
  let door = null;
  const addDoor = (x, z, dh = 2.1, dw = 1.1) => { const pivot = new T.Group(); pivot.position.set(x - dw / 2, 0, z); const dm = box(dw, dh, 0.1, M.door); dm.position.set(dw / 2, dh / 2, 0); dm.castShadow = true; pivot.add(dm); group.add(pivot); door = pivot; };
  const frontZ = d / 2;
  const k = s.kind;
  let lootMark = null;
  if (ENTER.includes(k)) {
    const mat = k === 'bank' ? M.brick : k === 'sheriff' ? M.greyWood : k === 'saloon' || k === 'store' ? M.wood : k === 'church' ? M.whiteWood : k === 'barn' ? M.redWood : (hash2(s.x, 1) < 0.5 ? M.wood : M.greyWood);
    const t = WALL; const g = GAP[k] || 1.4; const side = w / 2 - g / 2;
    const dh = k === 'barn' ? 3.2 : k === 'church' ? 2.6 : 2.2;
    // the walls: back and sides stay, the front comes away when you step in
    add(box(w, hgt, t, mat), 0, hgt / 2, -d / 2 + t / 2);
    add(box(t, hgt, d, mat), -w / 2 + t / 2, hgt / 2, 0);
    add(box(t, hgt, d, mat), w / 2 - t / 2, hgt / 2, 0);
    add(box(w - 2 * t, 0.06, d - 2 * t, M.floor), 0, 0.03, 0, false);
    cur = top;
    add(box(side, hgt, t, mat), -(w / 2 + g / 2) / 2, hgt / 2, d / 2 - t / 2);
    add(box(side, hgt, t, mat), (w / 2 + g / 2) / 2, hgt / 2, d / 2 - t / 2);
    add(box(g, hgt - dh, t, mat), 0, dh + (hgt - dh) / 2, d / 2 - t / 2);
    if (k === 'house' || k === 'barn') add(new T.Mesh(gable(T, w + 0.6, d + 0.8, k === 'barn' ? 3.4 : 2.2), M.roof), 0, hgt, 0);
    else if (k === 'church') {
      add(new T.Mesh(gable(T, d + 0.6, w + 0.8, 3), M.roof), 0, hgt, 0).rotation.y = Math.PI / 2;
      add(box(2.6, 5, 2.6, M.whiteWood), 0, hgt + 2.5, frontZ - 1.6);
      add(new T.Mesh(new T.ConeGeometry(2.1, 4.5, 4), M.roof), 0, hgt + 7.25, frontZ - 1.6).rotation.y = Math.PI / 4;
      add(box(0.18, 1.6, 0.18, M.brass), 0, hgt + 10.2, frontZ - 1.6);
      add(box(0.9, 0.18, 0.18, M.brass), 0, hgt + 10.4, frontZ - 1.6);
    } else {
      // a tall false front with a sign, like an old town street
      add(box(w, 1.8, 0.3, mat), 0, hgt + 0.9, frontZ - 0.1);
      add(box(w, 0.2, d, M.tin), 0, hgt + 0.1, 0);
      const label = { sheriff: 'SHERIFF', store: 'GENERAL STORE', bank: 'BANK', saloon: 'SALOON' }[k];
      const sign = new T.Mesh(new T.PlaneGeometry(w * 0.8, 1.1), new T.MeshStandardMaterial({ map: signTex(T, label, k === 'bank' ? '#1f3b2c' : '#3b2416'), roughness: 0.8 }));
      sign.userData.keep = true;
      add(sign, 0, hgt + 0.95, frontZ + 0.07, false);
    }
    if (k === 'house') add(box(0.7, 2.2, 0.7, M.brick), w / 3, hgt + 1.4, -d / 5);
    if (k === 'church') { for (const wx of [-2.5, 2.5]) win(wx, 2.6, frontZ + 0.05, 0.9, 2); }
    else if (k !== 'barn') { win(-w / 4 - 0.4, 1.6, frontZ + 0.05); win(w / 4 + 0.4, 1.6, frontZ + 0.05); }
    if (k === 'barn') add(box(g + 0.3, 0.25, 0.3, M.whiteWood), 0, dh + 0.1, frontZ + 0.05);
    if (k !== 'church' && k !== 'barn') {
      // the porch roof (the porch boards stay)
      add(box(w, 0.15, 2.4, M.roof), 0, 2.9, frontZ + 1.2).rotation.x = 0.12;
      for (const px of [-w / 2 + 0.2, w / 2 - 0.2]) add(box(0.18, 2.8, 0.18, M.wood), px, 1.4, frontZ + 2.1);
    }
    cur = base;
    if (k !== 'church' && k !== 'barn') add(box(w, 0.25, 2.2, M.wood), 0, 0.12, frontZ + 1.1);
    if (k === 'church') { add(box(w + 1, 0.3, 2, M.stone), 0, 0.15, frontZ + 1); for (const wz of [-3, 0, 3]) { const m = win(w / 2 + 0.05, 2.6, wz, 0.9, 2); m.rotation.y = Math.PI / 2; } }
    if (k === 'barn') for (let i = 0; i < 4; i++) add(new T.Mesh(new T.CylinderGeometry(0.6, 0.6, 1.1, 10), M.hay), -w / 2 - 1 + (i % 2) * 0.2, 0.6 + Math.floor(i / 2) * 1.1, 1 - i).rotation.z = Math.PI / 2;
    addDoor(0, frontZ + 0.02, dh - 0.05, g - 0.1);
    // the room: furniture, a lamp, and the loot
    const io = interiorOf(k, w, d);
    const F = (bw, bh, bd, m, x, y, z) => add(box(bw, bh, bd, m), x, y, z, false);
    const table = (x, z, tw, td) => { F(tw, 0.08, td, M.wood, x, 0.8, z); for (const sx of [-1, 1]) for (const sz of [-1, 1]) F(0.08, 0.78, 0.08, M.door, x + sx * (tw / 2 - 0.1), 0.39, z + sz * (td / 2 - 0.1)); };
    const chair = (x, z, r = 0) => { const c = F(0.5, 0.06, 0.5, M.wood, x, 0.48, z); const bk = F(0.5, 0.6, 0.06, M.wood, x - Math.sin(r) * 0.22, 0.8, z - Math.cos(r) * 0.22); bk.rotation.y = r; c.rotation.y = r; };
    const counter = (x, z, cw, cd) => { F(cw, 1.0, cd, M.wood, x, 0.5, z); F(cw + 0.1, 0.08, cd + 0.12, M.door, x, 1.04, z); };
    const [lx, lz] = io.loot;
    if (k === 'house') {
      F(1.6, 0.45, 2.2, M.wood, -2.25, 0.25, -1.7); F(1.45, 0.15, 2.0, M.linen, -2.25, 0.55, -1.7); F(1.5, 0.08, 1.2, M.cloth, -2.25, 0.62, -1.2); F(1.6, 0.9, 0.12, M.door, -2.25, 0.7, -2.75);
      table(1.6, 0.5, 1.5, 0.9); chair(0.7, 0.5, Math.PI / 2); chair(2.5, 0.5, -Math.PI / 2);
      F(2.2, 0.02, 1.6, M.cloth, 0.2, 0.07, -0.6);
      F(1.2, 1.6, 0.6, M.door, lx, 0.8, lz);
    } else if (k === 'store') {
      F(w - 1, 2.6, 0.5, M.wood, 0, 1.3, -d / 2 + 0.3);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 9; j++) F(0.35, 0.4, 0.3, [M.cloth, M.tin, M.linen, M.bottle][(i + j) % 4], -3.6 + j * 0.9, 0.7 + i * 0.75, -d / 2 + 0.55);
      F(1, 1, 1, M.wood, -3.4, 0.5, 2); F(0.8, 0.8, 0.8, M.wood, -3.3, 1.4, 2.1);
      counter(1.2, -0.9, 5, 0.8);
      F(0.6, 0.45, 0.45, M.brass, lx, 1.3, lz);
    } else if (k === 'saloon') {
      counter(-3.9, -0.8, 0.9, 5);
      for (let i = 0; i < 6; i++) F(0.14, 0.34, 0.14, M.bottle, -3.85, 1.25, 0.9 - i * 0.45);
      F(0.3, 2.2, 4.8, M.wood, -4.5, 1.1, -0.8);
      for (const [tx, tz] of [[1.3, 0.9], [2.7, -1.5]]) { F(1.2, 0.08, 1.2, M.felt, tx, 0.8, tz); F(0.15, 0.78, 0.15, M.door, tx, 0.39, tz); chair(tx - 0.9, tz, Math.PI / 2); chair(tx + 0.9, tz, -Math.PI / 2); }
      F(1.8, 1.3, 0.8, M.door, 3.6, 0.65, -d / 2 + 0.55); F(1.7, 0.1, 0.3, M.linen, 3.6, 1.1, -d / 2 + 1.0);
      F(0.5, 0.35, 0.4, M.iron, lx, 1.25, lz);
    } else if (k === 'bank') {
      counter(-1.4, -0.7, 5.6, 0.7);
      for (let i = 0; i < 12; i++) F(0.05, 1.0, 0.05, M.brass, -4.1 + i * 0.5, 1.6, -0.7);
      F(5.6, 0.06, 0.06, M.brass, -1.4, 2.1, -0.7);
      F(1.3, 1.6, 1, M.iron, lx, 0.8, lz); F(0.5, 0.5, 0.05, M.brass, lx, 0.95, lz + 0.52);
    } else if (k === 'sheriff') {
      table(-1.2, 0.3, 1.6, 0.8); chair(-1.2, -0.5, 0);
      for (let i = 0; i < 10; i++) F(0.06, hgt - 0.2, 0.06, M.iron, 1.6 + i * 0.22, (hgt - 0.2) / 2, 0.4);
      for (let i = 0; i < 14; i++) F(0.06, hgt - 0.2, 0.06, M.iron, 1.6, (hgt - 0.2) / 2, 0.4 - i * 0.23);
      F(1.8, 0.4, 0.8, M.linen, 2.9, 0.3, -2.2);
      F(1.1, 1.8, 0.6, M.greyWood, lx, 0.9, lz); for (let i = 0; i < 3; i++) F(0.08, 1.1, 0.08, M.iron, lx - 0.3 + i * 0.3, 1.2, lz + 0.32);
    } else if (k === 'church') {
      for (const z of [3.5, 2, 0.5, -1]) for (const x of [-2.1, 2.1]) { F(2.4, 0.08, 0.45, M.wood, x, 0.45, z); F(2.4, 0.6, 0.06, M.wood, x, 0.75, z - 0.22); F(0.06, 0.45, 0.45, M.door, x - 1.2, 0.22, z); F(0.06, 0.45, 0.45, M.door, x + 1.2, 0.22, z); }
      F(2.2, 1.0, 1, M.whiteWood, lx, 0.5, lz); F(2.3, 0.05, 1.1, M.linen, lx, 1.03, lz);
      for (const cx of [-0.8, 0.8]) F(0.1, 0.5, 0.1, M.brass, lx + cx, 1.3, lz);
      F(0.15, 1.6, 0.15, M.brass, lx, 2.6, -d / 2 + 0.3); F(0.9, 0.15, 0.15, M.brass, lx, 2.9, -d / 2 + 0.3);
    } else if (k === 'barn') {
      for (let i = 0; i < 6; i++) add(new T.Mesh(new T.BoxGeometry(1.3, 0.8, 0.8), M.hay), 2.6 + (i % 2) * 1.3, 0.4 + Math.floor(i / 4) * 0.8, -d / 2 + 0.7 + (Math.floor(i / 2) % 2) * 0.8, false);
      F(0.2, 1.4, 2.8, M.wood, -1.6, 0.7, -2.2);
      F(1.4, 0.9, 1.2, M.wood, lx, 0.45, lz); F(0.9, 0.6, 0.8, M.wood, lx + 0.1, 1.2, lz);
    }
    // a lamp hanging in the middle
    F(0.3, 0.4, 0.3, M.lamp, 0, hgt - 0.7, 0); F(0.04, 0.5, 0.04, M.iron, 0, hgt - 0.25, 0);
    // gold showing on the loot until it is taken
    lootMark = new T.Mesh(new T.CylinderGeometry(0.16, 0.16, 0.1, 10), M.gold);
    lootMark.userData.keep = true;
    lootMark.position.set(lx, k === 'store' || k === 'saloon' ? 1.6 : k === 'bank' ? 1.75 : k === 'house' ? 1.7 : k === 'sheriff' ? 1.9 : k === 'church' ? 1.15 : 1.6, lz);
    base.add(lootMark);
  } else if (k === 'mine') {
    const hill = new T.Mesh(new T.DodecahedronGeometry(4.5, 1), M.stone);
    hill.scale.set(1.4, 0.8, 1); add(hill, 0, 1.2, -1.5);
    add(box(0.4, 3, 0.4, M.wood), -1.3, 1.5, frontZ); add(box(0.4, 3, 0.4, M.wood), 1.3, 1.5, frontZ); add(box(3.2, 0.4, 0.5, M.wood), 0, 3, frontZ);
    add(box(2.2, 2.6, 0.1, new T.MeshBasicMaterial({ color: 0x050505 })), 0, 1.3, frontZ - 0.05, false);
    for (let i = 0; i < 3; i++) add(box(0.9, 0.7, 1.2, M.coal), 2.2 + i * 0.2, 0.35 + i * 0.7, frontZ + 0.6 - i * 0.3);
    door = null;
    const sign = new T.Mesh(new T.PlaneGeometry(3, 0.7), new T.MeshStandardMaterial({ map: signTex(T, 'OLD MINE'), roughness: 0.8 }));
    add(sign, 0, 3.6, frontZ + 0.1, false);
  } else if (k === 'wagon') {
    add(box(4, 0.4, 1.8, M.wood), 0, 1, 0);
    const cover = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 3.6, 12, 1, true, 0, Math.PI), M.canvas);
    cover.rotation.z = Math.PI / 2; cover.rotation.y = Math.PI / 2; add(cover, 0, 1.2, 0);
    cover.rotation.set(0, 0, Math.PI / 2);
    cover.rotation.x = -Math.PI / 2;
    for (const [wx, wz] of [[-1.4, 1], [1.4, 1], [-1.4, -1], [1.4, -1]]) { const wheel = new T.Mesh(new T.TorusGeometry(0.55, 0.08, 6, 14), M.wood); add(wheel, wx, 0.6, wz); }
    group.rotation.z = 0.05;
  } else if (k === 'coalcar') {
    add(box(5, 0.3, 2.2, M.iron), 0, 0.8, 0);
    const hop = box(4.6, 1.4, 2, new T.MeshStandardMaterial({ color: 0x4a3328, metalness: 0.5, roughness: 0.6 })); add(hop, 0, 1.6, 0);
    add(box(4.2, 0.5, 1.7, M.coal), 0, 2.4, 0);
    for (const wx of [-1.6, 1.6]) for (const wz of [-0.8, 0.8]) { const wheel = new T.Mesh(new T.CylinderGeometry(0.45, 0.45, 0.2, 12), M.iron); wheel.rotation.x = Math.PI / 2; add(wheel, wx, 0.45, wz); }
    group.rotation.z = 0.12;   // tipped off the line
  } else if (k === 'coalpile') {
    const geo = new T.DodecahedronGeometry(1, 0);
    for (let i = 0; i < 9; i++) { const m = new T.Mesh(geo, M.coal); m.scale.setScalar(0.4 + hash2(i, s.x) * 0.5); add(m, (hash2(i, 2) - 0.5) * 2, 0.3 + (i % 3) * 0.25, (hash2(i, 5) - 0.5) * 1.6); }
    const plank = box(2.6, 0.08, 0.3, M.wood); add(plank, 0, 0.05, 1.3);
  } else if (k === 'graveyard') {
    const stone = new T.MeshStandardMaterial({ color: 0x9a978f, roughness: 1 });
    for (let i = 0; i < 10; i++) {
      const gx = -3.5 + (i % 5) * 1.75; const gz = -1.5 + Math.floor(i / 5) * 2.6;
      if (i % 3 === 0) { add(box(0.15, 1.3, 0.15, M.wood), gx, 0.65, gz); add(box(0.7, 0.15, 0.15, M.wood), gx, 1, gz); }
      else add(box(0.8, 1 + hash2(i, 3) * 0.4, 0.2, stone), gx, 0.55, gz).rotation.z = (hash2(i, 9) - 0.5) * 0.25;
      add(box(0.9, 0.12, 1.8, new T.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 })), gx, 0.06, gz + 1, false);
    }
    for (let i = 0; i < 12; i++) add(box(0.1, 1, 0.1, M.door), -5 + i * 0.9, 0.5, frontZ);
    add(box(10.5, 0.08, 0.06, M.door), 0, 0.85, frontZ);
    add(new T.Mesh(gable(T, 2, 2, 1), M.roof), 4, 1.6, -2.5);
  }
  // a glowing ring at the door while there is still something inside
  const inside = ENTER.includes(k);
  const glow = new T.Mesh(inside ? new T.RingGeometry(1.05, 1.3, 32) : new T.RingGeometry(0.7, 0.95, 32), M.glow.clone());
  glow.rotation.x = -Math.PI / 2;
  if (inside) { const io = interiorOf(k, w, d); glow.position.set(io.loot[0], 0.09, io.loot[1]); }
  else glow.position.set(0, 0.08, (spot.d / 2 + (k === 'coalpile' || k === 'graveyard' || k === 'wagon' || k === 'coalcar' ? 0.6 : 0.9)));
  group.add(glow);
  bake(T, base); bake(T, top);
  let looted = false; let isIn = false;
  return {
    group, site: s, spot, glow, door, windows,
    setLooted(v) {
      looted = v;
      glow.visible = !v;
      if (lootMark) lootMark.visible = !v;
      for (const m of windows) m.material = v ? M.glassDark : M.glassLit;
    },
    setInside(v) { if (v === isIn) return; isIn = v; top.visible = !v; },
    /** doors swing open as you walk up, and stay open once it's been searched */
    stepDoor(px, pz, dt) {
      if (!door) return;
      const want = looted || isIn || Math.hypot(spot.doorX - px, spot.doorZ - pz) < 3.6 ? -1.35 : 0;
      door.rotation.y += (want - door.rotation.y) * Math.min(1, dt * 6);
    },
  };
}

function makeStation(T, M, b) {
  const g = new T.Group();
  g.position.set(b.km * 1000, 0, 0);
  const box = (w, hh, d, mat, x, y, z) => { const m = new T.Mesh(new T.BoxGeometry(w, hh, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  const haven = b.km === 60;
  // the platform and its roof (high and narrow, so the camera stays under it)
  box(46, 1, 5, M.stone, -18, 0.5, 4.6);
  box(46, 0.12, 4.6, M.wood, -18, 1.06, 4.6);
  for (let i = 0; i < 6; i++) box(0.25, 5.8, 0.25, M.iron, -38 + i * 8, 3.9, 6.8);
  box(44, 0.2, 2.4, M.tin, -18, 6.8, 6.4).rotation.x = -0.1;
  // the station house
  box(12, 5, 7, haven ? M.brick : M.wood, -18, 3.5, 11);
  const roof = new T.Mesh(gable(T, 13, 8, 3), M.roof); roof.position.set(-18, 6, 11); roof.castShadow = true; g.add(roof);
  const sign = new T.Mesh(new T.PlaneGeometry(10, 1.6), new T.MeshStandardMaterial({ map: signTex(T, b.name.toUpperCase(), haven ? '#24406b' : '#3b2416'), roughness: 0.7 }));
  sign.position.set(-18, 4.9, 7.45); sign.rotation.y = Math.PI; g.add(sign);
  // lamps that light up at night
  for (let i = 0; i < 4; i++) {
    box(0.15, 3.4, 0.15, M.iron, -34 + i * 11, 2.8, 6.2);
    box(0.9, 0.1, 0.1, M.iron, -34 + i * 11 - 0.4, 4.45, 6.2);
    box(0.3, 0.42, 0.3, M.lamp, -34 + i * 11 - 0.8, 4.2, 6.2);
  }
  const pl = new T.PointLight(0xffc46b, 30, 40, 1.6); pl.position.set(-18, 5, 4); g.add(pl);
  // a fence and a water tower
  box(0.6, 6, 0.6, M.wood, 8, 3, 9); box(0.6, 6, 0.6, M.wood, 11, 3, 9); box(0.6, 6, 0.6, M.wood, 8, 3, 12); box(0.6, 6, 0.6, M.wood, 11, 3, 12);
  const tank = new T.Mesh(new T.CylinderGeometry(2.4, 2.4, 3.2, 16), M.wood); tank.position.set(9.5, 7.6, 10.5); tank.castShadow = true; g.add(tank);
  const tankRoof = new T.Mesh(new T.ConeGeometry(2.7, 1.4, 16), M.roof); tankRoof.position.set(9.5, 9.9, 10.5); g.add(tankRoof);
  // the walls that keep the dead away
  const wallMat = haven ? M.stone : M.wood;
  for (const side of [-1, 1]) {
    box(120, haven ? 5 : 3, 0.8, wallMat, -20, haven ? 2.5 : 1.5, side * 30);
    for (let i = 0; i < 6; i++) box(1.4, haven ? 7 : 4.5, 1.4, wallMat, -78 + i * 23, haven ? 3.5 : 2.25, side * 30);
  }
  if (haven) {
    // a little town for the King: banners, a tower and a bell
    for (let i = 0; i < 5; i++) {
      const pole = box(0.2, 8, 0.2, M.iron, -40 + i * 10, 4, -8);
      const flag = new T.Mesh(new T.PlaneGeometry(1.6, 1.1), new T.MeshStandardMaterial({ color: i % 2 ? 0xffcd1f : 0x2f6fd6, side: T.DoubleSide }));
      flag.position.set(-39.2 + i * 10, 7.4, -8); g.add(flag);
      pole.castShadow = true;
    }
    box(6, 16, 6, M.stone, -50, 8, 18);
    const crown = new T.Mesh(new T.ConeGeometry(4.5, 5, 4), M.paint); crown.position.set(-50, 18.5, 18); crown.rotation.y = Math.PI / 4; g.add(crown);
    box(1.4, 1.4, 1.4, M.brass, -50, 13, 14.9);
  }
  return g;
}

/* ------------------------------------------------------------ characters */

const SKIN = { human: '#e9b48a', zombie: '#7fa35a', brute: '#6b8c4a', wolf: '#4b4038', king: '#f0c19a' };
const OUTFIT = {
  you: ['#3a6fb0', '#2b3550', '#7a4f28'],
  walker: ['#6d6a58', '#3c3a33', null],
  runner: ['#8a3b2e', '#3a3130', null],
  miner: ['#7d6a4b', '#463c30', '#c9a227'],
  brute: ['#4c5a3c', '#2c3026', null],
  outlaw: ['#3c3c44', '#2a2420', '#2a1d14'],
  baron: ['#1f1b26', '#17131a', '#17131a'],
  king: ['#8c1f2d', '#3a2a50', '#ffcd1f'],
  rider: ['#c0603a', '#3a3a52', '#6b4a2a'],
};

function faceTex(T, kind) {
  return canvasTex(T, 128, 128, (g, w) => {
    const skin = kind === 'zombie' ? SKIN.zombie : kind === 'wolf' ? SKIN.wolf : SKIN.human;
    g.fillStyle = skin; g.fillRect(0, 0, w, w);
    if (kind === 'zombie') {
      g.fillStyle = '#2a0f0f'; g.fillRect(28, 40, 22, 18); g.fillRect(78, 44, 22, 14);
      g.fillStyle = '#ff3b2a'; g.fillRect(34, 46, 9, 8); g.fillRect(84, 48, 9, 7);
      g.fillStyle = '#3b1414'; g.fillRect(36, 84, 58, 14);
      g.fillStyle = '#e9e2c9'; for (let i = 0; i < 6; i++) g.fillRect(39 + i * 9, 84, 5, 6);
      g.fillStyle = 'rgba(60,20,20,0.5)'; g.fillRect(90, 70, 16, 4); g.fillRect(14, 20, 6, 30);
    } else {
      g.fillStyle = '#1c1a22'; g.fillRect(32, 46, 16, 16); g.fillRect(80, 46, 16, 16);
      g.fillStyle = '#fff'; g.fillRect(35, 49, 5, 5); g.fillRect(83, 49, 5, 5);
      g.fillStyle = '#7a3b2e'; g.fillRect(44, 86, 40, 8);
      if (kind === 'baron') { g.fillStyle = '#2a2024'; g.fillRect(34, 74, 60, 8); }
    }
  });
}

/**
 * A blocky person: head, body, two arms and two legs that swing.
 * kind: you | rider | walker | runner | miner | brute | outlaw | baron | king | werewolf
 * face: an <img> (a blook) for the front of the head, for players.
 */
export function makeChar(T, kind = 'walker', { face = null, name = null } = {}) {
  if (kind === 'werewolf') return makeWolf(T);
  const g = new T.Group();
  const zombie = ['walker', 'runner', 'miner', 'brute', 'outlaw'].includes(kind);
  const [shirt, pants, hat] = OUTFIT[kind] || OUTFIT.rider;
  const skin = new T.MeshStandardMaterial({ color: zombie ? (kind === 'brute' ? SKIN.brute : SKIN.zombie) : kind === 'king' ? SKIN.king : SKIN.human, roughness: 0.8 });
  const shirtM = new T.MeshStandardMaterial({ color: shirt, roughness: 0.9 });
  const pantsM = new T.MeshStandardMaterial({ color: pants, roughness: 0.9 });
  const u = 0.36;   // one block: a person is 5 blocks tall (1.8 m)
  const box = (w, hh, d, m) => { const mesh = new T.Mesh(new T.BoxGeometry(w * u, hh * u, d * u), m); mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };
  const body = new T.Group(); g.add(body);
  const torso = box(2, 2, 1, shirtM); torso.position.y = 3 * u; body.add(torso);
  if (zombie) { const rip = box(0.8, 0.7, 1.02, skin); rip.position.set(0.4 * u, 2.6 * u, 0); body.add(rip); }
  // head, with a face on the front
  const headMats = [skin, skin, skin, skin, skin, skin];
  if (face) {
    const tex = new T.Texture(face); tex.colorSpace = T.SRGBColorSpace;
    const ready = () => { tex.needsUpdate = true; };
    if (face.complete) ready(); else face.addEventListener('load', ready, { once: true });
    headMats[4] = new T.MeshStandardMaterial({ map: tex, roughness: 0.8 });
  } else headMats[4] = new T.MeshStandardMaterial({ map: faceTex(T, zombie ? 'zombie' : kind), roughness: 0.8 });
  const head = new T.Mesh(new T.BoxGeometry(1.25 * u, 1.25 * u, 1.25 * u), headMats);
  head.position.y = 4.62 * u; head.castShadow = true; body.add(head);
  // hats
  if (hat && kind === 'miner') {
    const helm = box(1.4, 0.5, 1.4, new T.MeshStandardMaterial({ color: hat, metalness: 0.5, roughness: 0.4 })); helm.position.y = 5.4 * u; body.add(helm);
    const lamp = box(0.4, 0.4, 0.2, new T.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffd36b, emissiveIntensity: 2 })); lamp.position.set(0, 5.4 * u, 0.75 * u); body.add(lamp);
  } else if (hat && kind === 'king') {
    const crown = new T.Mesh(new T.CylinderGeometry(0.62 * u, 0.62 * u, 0.6 * u, 8, 1, true), new T.MeshStandardMaterial({ color: 0xffcd1f, metalness: 0.9, roughness: 0.25, side: T.DoubleSide }));
    crown.position.y = 5.5 * u; body.add(crown);
    for (let i = 0; i < 8; i++) { const p = new T.Mesh(new T.ConeGeometry(0.12 * u, 0.4 * u, 4), crown.material); p.position.set(Math.cos(i * 0.785) * 0.6 * u, 5.95 * u, Math.sin(i * 0.785) * 0.6 * u); body.add(p); }
    const robe = new T.Mesh(new T.CylinderGeometry(1.1 * u, 1.6 * u, 3.4 * u, 10, 1, true), new T.MeshStandardMaterial({ color: 0x8c1f2d, roughness: 0.9, side: T.DoubleSide }));
    robe.position.y = 2.2 * u; body.add(robe);
  } else if (hat && kind === 'baron') {
    const brim = new T.Mesh(new T.CylinderGeometry(1 * u, 1 * u, 0.12 * u, 16), new T.MeshStandardMaterial({ color: hat, roughness: 0.6 }));
    brim.position.y = 5.28 * u; body.add(brim);
    const top = new T.Mesh(new T.CylinderGeometry(0.62 * u, 0.62 * u, 1.3 * u, 16), brim.material); top.position.y = 5.95 * u; body.add(top);
    const band = new T.Mesh(new T.CylinderGeometry(0.64 * u, 0.64 * u, 0.22 * u, 16), new T.MeshStandardMaterial({ color: 0x7a1d2a })); band.position.y = 5.45 * u; body.add(band);
  } else if (hat) {
    const brim = new T.Mesh(new T.CylinderGeometry(1.25 * u, 1.3 * u, 0.12 * u, 18), new T.MeshStandardMaterial({ color: hat, roughness: 0.8 }));
    brim.position.y = 5.3 * u; body.add(brim);
    const crownM = new T.Mesh(new T.CylinderGeometry(0.55 * u, 0.7 * u, 0.8 * u, 14), brim.material); crownM.position.y = 5.7 * u; body.add(crownM);
  }
  // limbs hang from pivots so they can swing
  const limb = (x, y, m, len = 2) => { const p = new T.Group(); p.position.set(x * u, y * u, 0); const l = box(1, len, 1, m); l.position.y = -len / 2 * u; p.add(l); body.add(p); return p; };
  const la = limb(-1.5, 4, zombie ? skin : shirtM); const ra = limb(1.5, 4, zombie ? skin : shirtM);
  const hands = [la, ra].map((a) => { const hnd = box(0.9, 0.5, 0.9, skin); hnd.position.y = -2.2 * u; a.add(hnd); return hnd; });
  const ll = limb(-0.5, 2, pantsM); const rl = limb(0.5, 2, pantsM);
  if (kind === 'outlaw') { const scarf = box(1.3, 0.5, 0.2, new T.MeshStandardMaterial({ color: 0x8a1f1f })); scarf.position.set(0, 4.25 * u, 0.62 * u); body.add(scarf); }
  if (kind === 'brute') g.scale.setScalar(1.35);
  if (kind === 'runner') g.scale.set(0.9, 1, 0.9);
  if (kind === 'baron' || kind === 'you' || kind === 'rider') {
    const coat = box(2.1, 1.4, 1.1, new T.MeshStandardMaterial({ color: kind === 'baron' ? 0x2a2433 : 0x6b4a2a, roughness: 0.95 })); coat.position.y = 1.55 * u; body.add(coat); coat.visible = kind === 'baron';
  }
  // the thing in your right hand
  const held = new T.Group(); held.position.y = -2.2 * u; ra.add(held);
  const tools = {
    axe: (() => { const t = new T.Group(); const hnd = box(0.2, 2.6, 0.2, new T.MeshStandardMaterial({ color: 0x6b4a2a })); hnd.position.y = 0.4 * u; hnd.rotation.x = Math.PI / 2; hnd.position.z = 0.9 * u; t.add(hnd); const blade = box(0.15, 0.9, 0.9, new T.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.9, roughness: 0.3 })); blade.position.set(0, 0.55 * u, 2 * u); t.add(blade); return t; })(),
    revolver: (() => { const t = new T.Group(); const b = box(0.3, 0.4, 1.4, new T.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.8, roughness: 0.3 })); b.position.set(0, 0, 0.8 * u); t.add(b); return t; })(),
    shotgun: (() => { const t = new T.Group(); const b = box(0.3, 0.35, 3, new T.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.8, roughness: 0.35 })); b.position.set(0, 0, 1.4 * u); t.add(b); const st = box(0.35, 0.5, 1.2, new T.MeshStandardMaterial({ color: 0x6b4a2a })); st.position.set(0, -0.1 * u, -0.3 * u); t.add(st); return t; })(),
    rifle: (() => { const t = new T.Group(); const b = box(0.25, 0.3, 3.8, new T.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.8, roughness: 0.35 })); b.position.set(0, 0, 1.8 * u); t.add(b); const st = box(0.35, 0.5, 1.6, new T.MeshStandardMaterial({ color: 0x7a5232 })); st.position.set(0, -0.1 * u, -0.3 * u); t.add(st); return t; })(),
    lantern: (() => { const t = new T.Group(); const b = box(0.5, 0.7, 0.5, new T.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffc04d, emissiveIntensity: 2.2 })); b.position.y = -0.4 * u; t.add(b); return t; })(),
    gold: (() => { const t = new T.Group(); const b = box(0.9, 0.5, 0.5, new T.MeshStandardMaterial({ color: 0xffc83a, emissive: 0x6b4a00, metalness: 0.9, roughness: 0.25 })); t.add(b); return t; })(),
  };
  for (const t of Object.values(tools)) { t.visible = false; held.add(t); }

  let label = null;
  if (name) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const x = c.getContext('2d'); x.font = '800 30px Rubik, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(0,0,0,0.5)'; const w = Math.min(250, x.measureText(name).width + 28); x.fillRect(128 - w / 2, 10, w, 44);
    x.fillStyle = '#fff'; x.fillText(name.slice(0, 16), 128, 33);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    label = new T.Sprite(new T.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
    label.scale.set(2, 0.5, 1); label.position.y = 2.5; g.add(label);
  }

  let tool = null;
  return {
    group: g, kind, head, body, label,
    hold(id) { if (tool) tools[tool].visible = false; tool = tools[id] ? id : null; if (tool) tools[tool].visible = true; },
    /**
     * Pose the body. walk: phase (radians), moving: 0…1, aim: 0…1 (arm forward),
     * swing: 0…1 (an attack), reach: arms out like the dead, hurt: 0…1, fall: 0…1.
     */
    pose({ walk = 0, moving = 0, aim = 0, swing = 0, reach = zombie ? 1 : 0, hurt = 0, fall = 0, wave = 0, sit = 0 } = {}) {
      const s = Math.sin(walk) * 0.75 * moving;
      ll.rotation.x = s; rl.rotation.x = -s;
      la.rotation.x = -s * 0.8 - reach * 1.45; ra.rotation.x = s * 0.8 - reach * 1.45;
      la.rotation.z = 0; ra.rotation.z = 0;
      if (aim) ra.rotation.x = lerp(ra.rotation.x, -Math.PI / 2, aim);
      if (swing) ra.rotation.x = -Math.PI * 0.9 + swing * Math.PI * 1.1;
      if (wave) { ra.rotation.z = 2.6 + Math.sin(wave * 10) * 0.3; ra.rotation.x = 0; }
      if (sit) { ll.rotation.x = rl.rotation.x = -Math.PI / 2 * sit; }
      body.position.y = Math.abs(Math.cos(walk)) * 0.06 * moving;
      body.rotation.x = zombie ? 0.12 + Math.sin(walk * 0.5) * 0.05 * moving : 0;
      body.rotation.z = zombie ? Math.sin(walk * 0.5) * 0.08 : 0;
      head.rotation.z = zombie ? Math.sin(walk * 0.7) * 0.2 : 0;
      g.rotation.x = -fall * Math.PI / 2;
      shirtM.emissive.setRGB(hurt * 0.8, 0, 0); skin.emissive.setRGB(hurt * 0.8, 0, 0);
    },
    dispose() { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); },
  };
}

function makeWolf(T) {
  const g = new T.Group();
  const fur = new T.MeshStandardMaterial({ color: 0x3d3430, roughness: 1 });
  const dark = new T.MeshStandardMaterial({ color: 0x241e1c, roughness: 1 });
  const vest = new T.MeshStandardMaterial({ color: 0x2a2433, roughness: 0.9 });
  const eye = new T.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2a1a, emissiveIntensity: 3 });
  const claw = new T.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.4 });
  const u = 0.36;
  const box = (w, hh, d, m) => { const mesh = new T.Mesh(new T.BoxGeometry(w * u, hh * u, d * u), m); mesh.castShadow = true; return mesh; };
  const body = new T.Group(); g.add(body);
  const torso = box(2.6, 2.6, 1.6, fur); torso.position.y = 3.3 * u; body.add(torso);
  const chest = box(2.7, 1.4, 1.7, vest); chest.position.y = 2.6 * u; body.add(chest);
  const ruff = box(2.9, 1, 1.9, dark); ruff.position.y = 4.4 * u; body.add(ruff);
  const headG = new T.Group(); headG.position.set(0, 5.1 * u, 0.3 * u); body.add(headG);
  const head = box(1.6, 1.4, 1.5, fur); headG.add(head);
  const snout = box(0.9, 0.7, 1.1, dark); snout.position.set(0, -0.25 * u, 1.2 * u); headG.add(snout);
  const jaw = box(0.8, 0.25, 1, claw); jaw.position.set(0, -0.62 * u, 1.15 * u); headG.add(jaw);
  for (const x of [-0.45, 0.45]) {
    const ear = new T.Mesh(new T.ConeGeometry(0.28 * u, 0.9 * u, 4), dark); ear.position.set(x * u, 1.05 * u, -0.1 * u); ear.castShadow = true; headG.add(ear);
    const e = box(0.25, 0.18, 0.05, eye); e.position.set(x * u, 0.2 * u, 0.77 * u); headG.add(e);
  }
  const limb = (x, y, len, m) => { const p = new T.Group(); p.position.set(x * u, y * u, 0); const l = box(1.1, len, 1.1, m); l.position.y = -len / 2 * u; p.add(l); body.add(p); return p; };
  const la = limb(-1.85, 4.3, 3, fur); const ra = limb(1.85, 4.3, 3, fur);
  for (const a of [la, ra]) for (let i = 0; i < 3; i++) { const c = new T.Mesh(new T.ConeGeometry(0.1 * u, 0.6 * u, 4), claw); c.position.set((i - 1) * 0.3 * u, -3.2 * u, 0.3 * u); c.rotation.x = Math.PI; a.add(c); }
  const ll = limb(-0.7, 2, 2, dark); const rl = limb(0.7, 2, 2, dark);
  const tail = box(0.6, 0.6, 2, fur); tail.position.set(0, 2.4 * u, -1.6 * u); tail.rotation.x = 0.6; body.add(tail);
  g.scale.setScalar(1.75);
  return {
    group: g, kind: 'werewolf', head: headG, body,
    hold() {},
    pose({ walk = 0, moving = 0, swing = 0, howl = 0, hurt = 0, fall = 0, leap = 0 } = {}) {
      const s = Math.sin(walk) * 0.8 * moving;
      ll.rotation.x = s; rl.rotation.x = -s;
      la.rotation.x = -0.6 - s * 0.6 - swing * 1.8; ra.rotation.x = -0.6 + s * 0.6 - swing * 1.4;
      la.rotation.z = -0.25 - leap * 0.8; ra.rotation.z = 0.25 + leap * 0.8;
      body.rotation.x = 0.35 - howl * 0.6 + leap * 0.3;
      headG.rotation.x = -howl * 0.9;
      jaw.position.y = (-0.62 - howl * 0.35 - swing * 0.2) * u;
      tail.rotation.y = Math.sin(walk * 0.5) * 0.4;
      fur.emissive.setRGB(hurt * 0.7, 0, 0);
      g.rotation.x = -fall * Math.PI / 2;
    },
    dispose() { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); },
  };
}

/* ------------------------------------------------------------ the train */

export function makeTrain(T, M) {
  const g = new T.Group();
  const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };
  const box = (w, hh, d, mat) => new T.Mesh(new T.BoxGeometry(w, hh, d), mat);
  const black = new T.MeshStandardMaterial({ color: 0x1d1e22, metalness: 0.6, roughness: 0.45 });
  const red = M.paint;
  const wheels = [];
  const wheel = (x, r = 0.5) => {
    for (const z of [-0.78, 0.78]) {
      const w = new T.Mesh(new T.CylinderGeometry(r, r, 0.14, 18), black);
      w.rotation.x = Math.PI / 2; add(w, x, r + 0.32, z);
      const spoke = box(r * 1.7, 0.08, 0.16, M.brass); spoke.position.set(0, 0, 0); w.add(spoke); spoke.rotation.y = Math.PI / 2;
      wheels.push({ w, r });
    }
  };
  // the flat car you stand on
  add(box(11, 0.35, 2.8, M.wood), 5.5, DECK - 0.18, 0);
  add(box(11, 0.25, 2.6, black), 5.5, DECK - 0.5, 0);
  for (const x of [1.2, 3.2, 7.8, 9.8]) wheel(x, 0.42);
  for (const z of [-1.35, 1.35]) for (let i = 0; i < 6; i++) add(box(0.1, 0.8, 0.1, M.iron), 0.4 + i * 2.04, DECK + 0.4, z);
  for (const z of [-1.35, 1.35]) add(box(11, 0.08, 0.08, M.iron), 5.5, DECK + 0.8, z);
  // crates on the flat car
  add(box(1, 0.9, 1, M.wood), 1.2, DECK + 0.45, 0.8); add(box(0.8, 0.7, 0.8, M.wood), 1.2, DECK + 1.25, 0.8);
  // the tender with its coal
  add(box(5.6, 1.7, 2.7, black), 14.4, DECK + 0.6, 0);
  add(box(5.2, 0.5, 2.3, M.coal), 14.4, DECK + 1.6, 0);
  for (let i = 0; i < 8; i++) add(new T.Mesh(new T.DodecahedronGeometry(0.35, 0), M.coal), 12.4 + i * 0.55, DECK + 1.9 + (i % 2) * 0.15, (i % 3 - 1) * 0.6);
  for (const x of [12.8, 16]) wheel(x, 0.45);
  // the locomotive: cab, boiler, smokestack, dome, bell and cow catcher
  add(box(13.2, 0.4, 2.6, black), 24.4, DECK - 0.3, 0);
  add(box(3.6, 2.8, 2.9, red), 19.8, DECK + 1.4, 0);
  add(box(4, 0.25, 3.3, black), 19.8, DECK + 2.95, 0);
  for (const z of [-1.46, 1.46]) { const wm = box(1.2, 0.9, 0.05, M.glassLit); add(wm, 19.8, DECK + 1.9, z); }
  const boiler = new T.Mesh(new T.CylinderGeometry(1.05, 1.05, 9, 24), black);
  boiler.rotation.z = Math.PI / 2; add(boiler, 26, DECK + 1.15, 0);
  for (let i = 0; i < 4; i++) { const band = new T.Mesh(new T.CylinderGeometry(1.08, 1.08, 0.12, 24), M.brass); band.rotation.z = Math.PI / 2; add(band, 22.5 + i * 2.6, DECK + 1.15, 0); }
  const front = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 0.3, 24), M.iron); front.rotation.z = Math.PI / 2; add(front, 30.55, DECK + 1.15, 0);
  const stack = new T.Mesh(new T.CylinderGeometry(0.55, 0.32, 1.9, 14), black); add(stack, 28.6, DECK + 2.9, 0);
  const lip = new T.Mesh(new T.CylinderGeometry(0.7, 0.6, 0.3, 14), black); add(lip, 28.6, DECK + 3.9, 0);
  const dome = new T.Mesh(new T.SphereGeometry(0.55, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.brass); add(dome, 25.2, DECK + 2.15, 0);
  const bell = new T.Mesh(new T.ConeGeometry(0.3, 0.45, 12), M.brass); add(bell, 23.5, DECK + 2.45, 0);
  const lampBox = box(0.6, 0.6, 0.6, black); add(lampBox, 30.4, DECK + 2.6, 0);
  const lens = new T.Mesh(new T.CircleGeometry(0.25, 16), M.lamp); lens.rotation.y = Math.PI / 2; add(lens, 30.71, DECK + 2.6, 0);
  const catcher = new T.Mesh(new T.ConeGeometry(1.4, 1.6, 4, 1), red); catcher.rotation.z = -Math.PI / 2; catcher.rotation.x = Math.PI / 4; catcher.scale.set(1, 0.5, 1); add(catcher, 31.2, 0.85, 0);
  for (const x of [21.8, 24.3, 26.8]) wheel(x, 0.85);
  for (const x of [29.2, 30.2]) wheel(x, 0.45);
  // rods joining the big wheels
  const rods = [-0.92, 0.92].map((z) => add(box(5.4, 0.12, 0.08, M.iron), 24.3, 1.2, z));
  // the headlamp
  const head = new T.SpotLight(0xfff1c4, 0, 120, 0.45, 0.5, 1.2);
  head.position.set(30.8, DECK + 2.6, 0); head.target.position.set(60, 0, 0);
  g.add(head, head.target);
  // a warm light in the cab
  const cab = new T.PointLight(0xff9b4a, 0, 10, 2); cab.position.set(19.8, DECK + 1.8, 0); g.add(cab);
  let turn = 0;
  return {
    group: g,
    stackTop: new T.Vector3(28.6, DECK + 4.1, 0),
    update(v, dt, night) {
      turn += v * dt;
      for (const w of wheels) w.w.rotation.y = -turn / w.r;
      rods.forEach((r, i) => { r.position.y = 1.2 + Math.sin(turn / 0.85 + i * Math.PI / 2) * 0.32; r.position.x = 24.3 + Math.cos(turn / 0.85 + i * Math.PI / 2) * 0.32; });
      head.intensity = night * 260; cab.intensity = 4 + night * 14 + Math.random() * 2;
    },
  };
}
