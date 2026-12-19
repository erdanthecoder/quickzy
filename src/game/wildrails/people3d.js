// people3d.js — the people of Wild Rails: riders, the dead, the Baron, the
// King and the Werewolf, built as real human shapes (about 1.8 m tall) with
// hips, a spine, a neck, jointed arms and legs, hands, boots and painted faces.
//
// Speed: every rigid part of a body (hips, chest, head, each arm and leg
// segment) is one mesh that carries its colours per vertex, so a person is
// about a dozen draw calls. The shapes are built once per kind and shared by
// everyone of that kind; each person only owns its two materials, which is
// what lets one of them flash red when hit.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
// seconds; a frame-by-frame recording (window.__quickzyCapture) drives its own clock
const clock = () => (globalThis.__quickzyCapture ? globalThis.__quickzyCapture.t : performance.now() / 1000);

const SKIN = { human: '#c98f68', pale: '#dcae8c', zombie: '#8c9a74', brute: '#7a8a62' };
const HAIR = { you: '#3b2618', rider: '#5a3a22', walker: '#2a2a22', runner: '#3a2a20', miner: '#2a2420', brute: '#1e1e18', outlaw: '#1a1410', baron: '#141012', king: '#e6e1d8' };

// shirt, coat (null: none), trousers, hat colour, hat shape, boots, extra
const LOOK = {
  you:    { shirt: '#4f6f8f', coat: '#4a3322', coatLen: 0, pants: '#3a3a46', hat: '#7a5230', hatKind: 'cowboy', boots: '#3a2416', scarf: '#9a2a22' },
  rider:  { shirt: '#b5653f', coat: '#2f2a24', coatLen: 0, pants: '#4a4636', hat: '#5a4030', hatKind: 'cowboy', boots: '#2e2016', scarf: '#2a4a6a' },
  walker: { shirt: '#76705c', coat: null, pants: '#3e3b33', hat: null, boots: '#2a2620' },
  runner: { shirt: '#7f3a2e', coat: null, pants: '#3a3130', hat: null, boots: '#2a2220' },
  miner:  { shirt: '#7d6a4b', coat: null, pants: '#463c30', hat: '#b8932a', hatKind: 'helmet', boots: '#2a2018' },
  brute:  { shirt: '#4c5a3c', coat: null, pants: '#2c3026', hat: null, boots: '#1e1c18' },
  outlaw: { shirt: '#6a6558', coat: '#2e2a26', coatLen: 0.62, pants: '#2a2622', hat: '#241a12', hatKind: 'cowboy', boots: '#1a1410', mask: '#7a1f1f' },
  baron:  { shirt: '#e4ddcc', coat: '#1f1b26', coatLen: 0.6, pants: '#17131a', hat: '#141016', hatKind: 'top', boots: '#100c0c', band: '#7a1d2a' },
  king:   { shirt: '#d8c9a0', coat: '#8c1f2d', coatLen: 0.95, pants: '#3a2a50', hat: '#ffcd1f', hatKind: 'crown', boots: '#2a1a12' },
};
const DEAD = ['walker', 'runner', 'miner', 'brute', 'outlaw'];

/* ------------------------------------------------------------ shape kit */

let SHARED = null;   // kind -> built shapes, shared by everyone of that kind
let FACES = null;    // face type -> texture

// One part: a geometry placed, turned, scaled and painted one colour.
function part(T, geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(...s)));
  const c = new T.Color(color);
  const n = g.attributes.position.count; const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  return g;
}

// Many parts into one geometry (positions, normals and colours).
function merge(T, parts) {
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); const col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count; g.dispose();
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

const cap = (T, r, len, seg = 10) => new T.CapsuleGeometry(r, len, 4, seg);
const cyl = (T, a, b, hh, seg = 12, open = false) => new T.CylinderGeometry(a, b, hh, seg, 1, open);
const ball = (T, r, w = 12, hh = 8) => new T.SphereGeometry(r, w, hh);
const cube = (T, x, y, z) => new T.BoxGeometry(x, y, z);

/* ------------------------------------------------------------ faces */

// A face painted around the head. The head is a sphere whose front (+z) is a
// quarter of the way across the texture, so the face is centred on x = 64.
function faceTex(T, type) {
  FACES ||= new Map();
  if (FACES.has(type)) return FACES.get(type);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const dead = type === 'dead';
  const skin = dead ? SKIN.zombie : type === 'king' ? SKIN.pale : SKIN.human;
  const hair = { dead: '#2a2a22', baron: '#141012', king: '#e6e1d8' }[type] || '#3b2618';
  // skin with soft light on the face and shade round the back
  const sh = new T.Color(skin).offsetHSL(0, -0.02, -0.08).getStyle(); const li = new T.Color(skin).offsetHSL(0, 0, 0.05).getStyle();
  const gr = g.createLinearGradient(0, 0, 256, 0);
  gr.addColorStop(0, sh); gr.addColorStop(0.25, li); gr.addColorStop(0.5, sh); gr.addColorStop(0.75, sh); gr.addColorStop(1, sh);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  // hair: over the top and round the back
  g.fillStyle = hair;
  g.fillRect(0, 0, 256, 30);
  g.beginPath(); g.moveTo(96, 24); g.quadraticCurveTo(120, 80, 128, 78); g.lineTo(256, 78); g.lineTo(256, 24); g.fill();
  g.beginPath(); g.moveTo(32, 24); g.quadraticCurveTo(8, 80, 0, 78); g.lineTo(0, 24); g.fill();
  g.beginPath(); g.ellipse(64, 30, 40, 9, 0, 0, Math.PI); g.fill();
  if (dead) {   // patchy, falling out
    g.fillStyle = skin; for (let i = 0; i < 14; i++) g.fillRect((i * 37) % 256, 6 + (i * 13) % 20, 10, 6);
    g.fillStyle = 'rgba(70,40,40,0.35)'; g.beginPath(); g.ellipse(84, 44, 8, 4, 0.6, 0, 7); g.fill();
  }
  // cheeks and nose shade
  g.fillStyle = dead ? 'rgba(60,70,40,0.25)' : 'rgba(190,80,60,0.16)';
  for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(64 + sx * 17, 72, 7, 5, 0, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(80,40,30,0.12)'; g.fillRect(62, 60, 4, 16);
  // eyes and brows
  for (const sx of [-1, 1]) {
    const x = 64 + sx * 12, y = 58;
    if (dead) {
      g.fillStyle = 'rgba(40,24,20,0.85)'; g.beginPath(); g.ellipse(x, y, 7, 4.6, 0, 0, 7); g.fill();
      g.fillStyle = '#cfc596'; g.beginPath(); g.ellipse(x, y, 4, 2, 0, 0, 7); g.fill();
      g.fillStyle = '#c0281c'; g.beginPath(); g.arc(x + sx * 0.5, y, 1.5, 0, 7); g.fill();
    } else {
      g.fillStyle = '#efe7dc'; g.beginPath(); g.ellipse(x, y, 5, 2.3, 0, 0, 7); g.fill();
      g.fillStyle = type === 'king' ? '#3d5a7a' : '#4a301e'; g.beginPath(); g.arc(x, y, 2.1, 0, 7); g.fill();
      g.fillStyle = '#0c0a08'; g.beginPath(); g.arc(x, y, 1, 0, 7); g.fill();
      g.strokeStyle = 'rgba(50,25,15,0.8)'; g.lineWidth = 1.1; g.beginPath(); g.ellipse(x, y + 0.6, 5.2, 2.6, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    }
    g.fillStyle = hair; g.save(); g.translate(x, y - 7); g.rotate(sx * (dead ? 0.25 : -0.08)); g.fillRect(-6, -1.2, 12, 2.4); g.restore();
  }
  // mouth
  if (dead) {
    g.fillStyle = '#240c0a'; g.beginPath(); g.ellipse(64, 85, 7, 4.5, 0, 0, 7); g.fill();
    g.fillStyle = '#d4c9a8'; for (let i = -2; i <= 2; i++) g.fillRect(63 + i * 2.6, 81, 1.8, 2.2);
    g.fillStyle = 'rgba(110,18,14,0.8)'; g.fillRect(60, 89, 2, 9); g.fillRect(67, 88, 1.5, 6);
  } else {
    g.fillStyle = '#9a5546'; g.beginPath(); g.ellipse(64, 84, 6.5, 1.6, 0, 0, 7); g.fill();
    g.strokeStyle = '#4a2018'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(58, 84); g.quadraticCurveTo(64, 85.5, 70, 84); g.stroke();
  }
  // stubble, mustache, beard
  if (type === 'human') { g.fillStyle = 'rgba(40,25,15,0.18)'; g.beginPath(); g.ellipse(64, 88, 18, 10, 0, 0, Math.PI); g.fill(); }
  if (type === 'baron') { g.fillStyle = hair; g.beginPath(); g.moveTo(52, 80); g.quadraticCurveTo(64, 74, 76, 80); g.quadraticCurveTo(80, 84, 82, 79); g.quadraticCurveTo(64, 84, 46, 79); g.quadraticCurveTo(48, 84, 52, 80); g.fill(); }
  if (type === 'king') { g.fillStyle = hair; g.beginPath(); g.moveTo(42, 74); g.quadraticCurveTo(64, 140, 86, 74); g.lineTo(78, 80); g.quadraticCurveTo(64, 92, 50, 80); g.fill(); g.fillRect(54, 79, 20, 3); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  FACES.set(type, t);
  return t;
}

/* ------------------------------------------------------------ bodies */

// Sizes, in metres. Feet stand on y = 0, the body faces +z.
const HIP_Y = 0.95;

function buildPerson(T, kind) {
  const L = LOOK[kind] || LOOK.rider;
  const dead = DEAD.includes(kind);
  const skin = dead ? (kind === 'brute' ? SKIN.brute : SKIN.zombie) : kind === 'king' ? SKIN.pale : SKIN.human;
  const hair = HAIR[kind] || HAIR.rider;
  const top = L.coat || L.shirt;
  const sleeve = L.coat && kind !== 'king' ? L.coat : L.shirt;
  const P = {};

  // hips: pelvis, belt, the coat skirt
  const hips = [
    part(T, cyl(T, 0.162, 0.168, 0.18, 12), L.pants, [0, 0.01, 0], [0, 0, 0], [1, 1, 0.66]),
    part(T, cyl(T, 0.166, 0.163, 0.045, 12), '#2a1c12', [0, 0.085, 0], [0, 0, 0], [1, 1, 0.67]),
    part(T, cube(T, 0.05, 0.035, 0.012), '#b89a52', [0, 0.085, 0.112]),
  ];
  if (L.coat && L.coatLen) hips.push(part(T, cyl(T, 0.178, 0.21 + L.coatLen * 0.18, L.coatLen, 14, true), L.coat, [0, 0.06 - L.coatLen / 2, 0], [0, 0, 0], [1, 1, 0.78]));
  if (kind === 'king') hips.push(part(T, cyl(T, 0.2, 0.36, 0.9, 16, true), L.coat, [0, -0.42, 0], [0, 0, 0], [1, 1, 0.85]));
  P.hips = merge(T, hips);

  // chest: torso, shirt front, shoulders, neck, scarf, rips and stains
  const chest = [
    part(T, cyl(T, 0.2, 0.158, 0.44, 14), top, [0, 0.24, 0], [0, 0, 0], [1, 1, 0.62]),
    part(T, ball(T, 0.078), sleeve, [-0.19, 0.405, 0]), part(T, ball(T, 0.078), sleeve, [0.19, 0.405, 0]),
    part(T, cyl(T, 0.05, 0.056, 0.1, 10), skin, [0, 0.49, 0.008]),
  ];
  if (L.coat && kind !== 'king') chest.push(part(T, cube(T, 0.095, 0.42, 0.02), L.shirt, [0, 0.24, 0.104], [0.05, 0, 0]));
  if (L.coat && kind === 'you') chest.push(part(T, cube(T, 0.012, 0.36, 0.022), '#d6c7a0', [0, 0.25, 0.114], [0.05, 0, 0]));
  if (L.scarf) chest.push(part(T, cyl(T, 0.062, 0.07, 0.06, 12), L.scarf, [0, 0.455, 0.005]), part(T, cube(T, 0.07, 0.08, 0.02), L.scarf, [0, 0.4, 0.112], [0.3, 0, 0.785]));
  if (kind === 'baron') chest.push(part(T, cube(T, 0.05, 0.03, 0.02), '#7a1d2a', [0, 0.45, 0.112]));
  if (kind === 'king') chest.push(part(T, cyl(T, 0.215, 0.2, 0.08, 16), '#efe9dc', [0, 0.44, 0], [0, 0, 0], [1, 1, 0.75]));
  if (dead) {
    chest.push(part(T, cube(T, 0.09, 0.11, 0.02), skin, [0.06, 0.16, 0.098], [0.05, 0, 0.3]));
    chest.push(part(T, cube(T, 0.06, 0.09, 0.015), '#4a1410', [-0.07, 0.28, 0.11], [0.05, 0, -0.2]));
  }
  if (kind === 'miner') chest.push(part(T, cube(T, 0.05, 0.44, 0.02), '#3a2a1a', [-0.08, 0.25, 0.104], [0.05, 0, 0.12]), part(T, cube(T, 0.05, 0.44, 0.02), '#3a2a1a', [0.08, 0.25, 0.104], [0.05, 0, -0.12]));
  P.chest = merge(T, chest);

  // head extras: nose, ears, hat or hair, mask
  const head = [
    part(T, cube(T, 0.026, 0.042, 0.034), skin, [0, 0.093, 0.099], [-0.25, 0, 0]),
    part(T, ball(T, 0.022, 8, 6), skin, [-0.095, 0.1, 0], [0, 0, 0], [0.45, 1, 0.75]),
    part(T, ball(T, 0.022, 8, 6), skin, [0.095, 0.1, 0], [0, 0, 0], [0.45, 1, 0.75]),
  ];
  const hk = L.hatKind;
  if (hk === 'cowboy') {
    head.push(part(T, cyl(T, 0.205, 0.205, 0.014, 22), L.hat, [0, 0.2, 0], [-0.08, 0, 0], [1, 1, 1.12]));
    head.push(part(T, cyl(T, 0.086, 0.106, 0.115, 16), L.hat, [0, 0.26, -0.005], [-0.08, 0, 0], [1, 1, 1.15]));
    head.push(part(T, cyl(T, 0.108, 0.108, 0.022, 16), '#2a1a12', [0, 0.214, -0.002], [-0.08, 0, 0], [1, 1, 1.15]));
  } else if (hk === 'top') {
    head.push(part(T, cyl(T, 0.165, 0.165, 0.012, 22), L.hat, [0, 0.2, 0], [0, 0, 0], [1, 1, 1.1]));
    head.push(part(T, cyl(T, 0.098, 0.094, 0.21, 18), L.hat, [0, 0.31, 0], [0, 0, 0], [1, 1, 1.1]));
    head.push(part(T, cyl(T, 0.1, 0.1, 0.03, 18), L.band, [0, 0.22, 0], [0, 0, 0], [1, 1, 1.1]));
  } else if (hk === 'helmet') {
    head.push(part(T, new T.SphereGeometry(0.128, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), L.hat, [0, 0.135, -0.004], [0, 0, 0], [0.98, 1.02, 1.08]));
    head.push(part(T, cyl(T, 0.15, 0.15, 0.012, 18), L.hat, [0, 0.135, 0.005], [0, 0, 0], [1, 1, 1.12]));
  } else if (!hk) {
    head.push(part(T, new T.SphereGeometry(0.112, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), hair, [0, 0.112, -0.006], [-0.3, 0, 0], [0.94, 1.12, 1.02]));
  }
  if (L.mask) head.push(part(T, new T.SphereGeometry(0.11, 14, 6, 0, Math.PI, Math.PI * 0.52, Math.PI * 0.3), L.mask, [0, 0.1, 0], [0, 0, 0], [0.94, 1.15, 1.04]));
  if (kind === 'king') head.push(part(T, new T.ConeGeometry(0.05, 0.12, 8), HAIR.king, [0, -0.02, 0.07], [Math.PI + 0.35, 0, 0]));
  P.head = merge(T, head);

  // arms: upper arm, then forearm with the hand
  const bare = dead && kind !== 'outlaw';
  P.upper = merge(T, [part(T, cap(T, 0.056, 0.19), sleeve, [0, -0.14, 0])]);
  P.fore = merge(T, [
    part(T, cap(T, 0.049, 0.16), bare ? skin : sleeve, [0, -0.12, 0]),
    ...(bare ? [] : [part(T, cyl(T, 0.053, 0.053, 0.03, 10), L.coat && kind !== 'king' ? L.shirt : sleeve, [0, -0.22, 0])]),
    part(T, ball(T, 0.042, 10, 8), skin, [0, -0.275, 0.004], [0, 0, 0], [0.75, 1.2, 0.55]),
    part(T, cap(T, 0.013, 0.035, 6), skin, [0, -0.26, 0.03], [0.6, 0, 0]),
  ]);
  // legs: thigh, then shin with the boot
  P.thigh = merge(T, [part(T, cap(T, 0.082, 0.28), L.pants, [0, -0.21, 0])]);
  P.shin = merge(T, [
    part(T, cap(T, 0.064, 0.26), L.pants, [0, -0.19, 0]),
    part(T, cyl(T, 0.068, 0.064, 0.17, 10), L.boots, [0, -0.36, 0]),
    part(T, cube(T, 0.095, 0.075, 0.24), L.boots, [0, -0.46, 0.045]),
    part(T, cube(T, 0.1, 0.02, 0.25), '#1a120c', [0, -0.49, 0.045]),
  ]);
  P.face = faceTex(T, dead ? 'dead' : kind === 'baron' ? 'baron' : kind === 'king' ? 'king' : 'human');
  P.headBall = new T.SphereGeometry(0.105, 20, 14);
  return P;
}

function tools(T) {
  const metal = new T.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.8, roughness: 0.35 });
  const wood = new T.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.8 });
  const steel = new T.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.9, roughness: 0.3 });
  const box = (w, hh, d, m, p, r = [0, 0, 0]) => { const x = new T.Mesh(new T.BoxGeometry(w, hh, d), m); x.position.set(...p); x.rotation.set(...r); x.castShadow = true; return x; };
  const grp = (...k) => { const g = new T.Group(); g.add(...k); return g; };
  return {
    axe: grp(box(0.03, 0.03, 0.72, wood, [0, 0, 0.3]), box(0.02, 0.17, 0.13, steel, [0, 0.05, 0.62])),
    revolver: grp(box(0.03, 0.03, 0.2, metal, [0, 0.02, 0.1]), box(0.03, 0.05, 0.05, metal, [0, 0.02, 0.02]), box(0.028, 0.09, 0.04, wood, [0, -0.03, -0.01], [-0.3, 0, 0])),
    shotgun: grp(box(0.04, 0.045, 0.7, metal, [0, 0.02, 0.3]), box(0.045, 0.08, 0.34, wood, [0, -0.01, -0.12])),
    rifle: grp(box(0.03, 0.035, 0.92, metal, [0, 0.02, 0.4]), box(0.04, 0.05, 0.3, wood, [0, 0.005, 0.12]), box(0.04, 0.09, 0.3, wood, [0, -0.01, -0.16])),
    lantern: grp(box(0.1, 0.14, 0.1, new T.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffc04d, emissiveIntensity: 2.2 }), [0, -0.1, 0])),
    gold: grp(box(0.17, 0.06, 0.08, new T.MeshStandardMaterial({ color: 0xffc83a, emissive: 0x6b4a00, metalness: 0.9, roughness: 0.25 }), [0, -0.02, 0.03])),
  };
}

function nameTag(T, name, face) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d'); x.font = '800 28px Rubik, system-ui, sans-serif'; x.textAlign = 'left'; x.textBaseline = 'middle';
  const text = name.slice(0, 16); const tw = x.measureText(text).width;
  const pic = face ? 40 : 0; const w = Math.min(250, tw + 28 + pic); const x0 = 128 - w / 2;
  x.fillStyle = 'rgba(0,0,0,0.5)'; x.beginPath(); x.roundRect(x0, 10, w, 44, 12); x.fill();
  x.fillStyle = '#fff'; x.fillText(text, x0 + 14 + pic, 33);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  if (face) {
    const drawPic = () => { try { x.drawImage(face, x0 + 8, 14, 36, 36); tex.needsUpdate = true; } catch { /* not loaded */ } };
    if (face.complete) drawPic(); else face.addEventListener('load', drawPic, { once: true });
  }
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(2, 0.5, 1); s.position.y = 2.25;
  return s;
}

/**
 * A person. kind: you | rider | walker | runner | miner | brute | outlaw |
 * baron | king | werewolf. face: the player's blook (shown on their name tag).
 * Returns { group, kind, head, body, label, hold(tool), pose({...}), dispose() }.
 */
export function makeChar(T, kind = 'walker', { face = null, name = null } = {}) {
  if (kind === 'werewolf') return makeWolf(T);
  SHARED ||= new Map();
  if (!SHARED.has(kind)) SHARED.set(kind, buildPerson(T, kind));
  const P = SHARED.get(kind);
  const dead = DEAD.includes(kind);
  const seed = Math.random();
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: T.DoubleSide });
  if (dead) mat.color.setHSL(0, 0, 0.86 + seed * 0.2);
  const faceMat = new T.MeshStandardMaterial({ map: P.face, roughness: 0.72 });
  const mesh = (geo, m = mat) => { const x = new T.Mesh(geo, m); x.castShadow = true; x.userData.shared = true; return x; };
  const pivot = (parent, x, y, z, geo) => { const p = new T.Group(); p.position.set(x, y, z); if (geo) p.add(mesh(geo)); parent.add(p); return p; };

  const g = new T.Group();
  const body = pivot(g, 0, HIP_Y, 0, P.hips);
  const spine = pivot(body, 0, 0.06, 0, P.chest);
  const head = pivot(spine, 0, 0.525, 0.012, P.head);
  head.add(mesh(P.headBall, faceMat)); head.children[1].position.y = 0.105; head.children[1].scale.set(0.9, 1.12, 1);
  const ua = [pivot(spine, -0.225, 0.405, 0, P.upper), pivot(spine, 0.225, 0.405, 0, P.upper)];
  const fa = ua.map((a) => pivot(a, 0, -0.28, 0, P.fore));
  const th = [pivot(body, -0.098, -0.02, 0, P.thigh), pivot(body, 0.098, -0.02, 0, P.thigh)];
  const sh = th.map((t) => pivot(t, 0, -0.43, 0, P.shin));
  let extra = null;
  if (kind === 'miner') { extra = new T.Mesh(new T.CylinderGeometry(0.03, 0.035, 0.03, 12), new T.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffd36b, emissiveIntensity: 2.5 })); extra.rotation.x = Math.PI / 2; extra.position.set(0, 0.2, 0.135); head.add(extra); }
  if (kind === 'king') {
    const gold = new T.MeshStandardMaterial({ color: 0xffcd1f, metalness: 0.9, roughness: 0.25, side: T.DoubleSide });
    extra = new T.Group();
    const ring = new T.Mesh(new T.CylinderGeometry(0.1, 0.095, 0.07, 16, 1, true), gold); extra.add(ring);
    for (let i = 0; i < 8; i++) { const p = new T.Mesh(new T.ConeGeometry(0.018, 0.06, 4), gold); p.position.set(Math.cos(i * 0.785) * 0.1, 0.06, Math.sin(i * 0.785) * 0.1); extra.add(p); }
    extra.position.y = 0.225; head.add(extra);
  }
  if (kind === 'brute') g.scale.set(1.42, 1.28, 1.35);
  else if (kind === 'runner') g.scale.set(0.92, 0.98, 0.92);
  else if (dead) g.scale.setScalar(0.95 + seed * 0.1);

  // the thing in your right hand
  const held = new T.Group(); held.position.set(0, -0.27, 0.02); fa[1].add(held);
  const T0 = tools(T);
  for (const t of Object.values(T0)) { t.visible = false; held.add(t); }
  const label = name ? nameTag(T, name, face) : null;
  if (label) g.add(label);

  let tool = null;
  const limp = seed < 0.5 ? 0 : 1;   // which leg the dead drag
  const lean = { walker: 0.24, runner: 0.36, miner: 0.2, brute: 0.18, outlaw: 0.14 }[kind] || 0.04;
  const sm = { spine: 0, armL: 0, armR: 0 };   // smoothed values, so poses blend
  let lastT = 0;
  return {
    group: g, kind, head, body, label,
    hold(id) { if (tool) T0[tool].visible = false; tool = T0[id] ? id : null; if (tool) T0[tool].visible = true; },
    /**
     * Pose the body. walk: stride phase (radians), moving: 0…1, aim: 0…1,
     * swing: 0…1 (an attack), reach: arms out like the dead, hurt: 0…1,
     * fall: 0…1, wave: time, sit: 0…1.
     */
    pose({ walk = 0, moving = 0, aim = 0, swing = 0, reach = dead ? 1 : 0, hurt = 0, fall = 0, wave = 0, sit = 0 } = {}) {
      const now = clock(); const dt = clamp(now - lastT, 0, 0.1); lastT = now;
      const t = now + seed * 20;
      const m = clamp(moving, 0, 1), p = walk, s = Math.sin(p), c = Math.cos(p);
      const k = 1 - Math.exp(-dt * 12);
      // legs: the knee bends as the leg swings through
      const stride = dead ? 0.42 : 0.52;
      th[0].rotation.x = -s * stride * m; th[1].rotation.x = s * stride * m;
      let kn0 = 0.05 + Math.max(0, c) * 0.95 * m, kn1 = 0.05 + Math.max(0, -c) * 0.95 * m;
      if (dead) { if (limp) kn1 *= 0.3; else kn0 *= 0.3; }
      sh[0].rotation.x = kn0; sh[1].rotation.x = kn1;
      th[0].rotation.z = -0.03; th[1].rotation.z = 0.03;
      // arms swing against the legs, elbows soft
      const swingA = (dead ? 0.15 : 0.45) * m;
      let a0x = s * swingA, a1x = -s * swingA, a0z = -0.09, a1z = 0.09;
      let f0x = -(0.16 + 0.22 * m + 0.25 * Math.max(0, -a0x)), f1x = -(0.16 + 0.22 * m + 0.25 * Math.max(0, -a1x));
      const breath = Math.sin(t * 1.6) * 0.02;
      a0z -= breath * 0.5; a1z += breath * 0.5;
      if (reach) {
        a0x = lerp(a0x, -1.3 + Math.sin(t * 1.3) * 0.12, reach); a1x = lerp(a1x, -1.18 + Math.sin(t * 1.1 + 1) * 0.12, reach);
        f0x = lerp(f0x, -0.3, reach); f1x = lerp(f1x, -0.15, reach); a0z = lerp(a0z, -0.02, reach); a1z = lerp(a1z, 0.12, reach);
      }
      const long = tool === 'rifle' || tool === 'shotgun';
      if (aim) {
        a1x = lerp(a1x, -Math.PI / 2 + 0.06, aim); f1x = lerp(f1x, -0.04, aim); a1z = lerp(a1z, long ? -0.15 : 0.05, aim);
        if (long) { a0x = lerp(a0x, -1.15, aim); a0z = lerp(a0z, 0.55, aim); f0x = lerp(f0x, -0.75, aim); }
      }
      let twist = 0;
      if (swing) { a1x = -Math.PI * 0.95 + swing * Math.PI * 1.1; f1x = -0.5 * (1 - swing); twist = (swing - 0.4) * 0.6; }
      if (wave) { a1z = 2.55 + Math.sin(wave * 10) * 0.22; a1x = -0.1; f1x = -0.35; }
      if (sit) { th[0].rotation.x = th[1].rotation.x = -Math.PI / 2 * sit; sh[0].rotation.x = sh[1].rotation.x = Math.PI / 2 * sit; }
      if (fall) { a0z = lerp(a0z, -1.1, fall); a1z = lerp(a1z, 1.1, fall); a0x = lerp(a0x, -0.4, fall); }
      sm.armL += (a0x - sm.armL) * k; sm.armR += (a1x - sm.armR) * (swing || aim ? 1 : k);
      ua[0].rotation.set(sm.armL, 0, a0z); ua[1].rotation.set(sm.armR, 0, a1z);
      fa[0].rotation.x = f0x; fa[1].rotation.x = f1x;
      // hips and chest turn against each other, the body rises and falls
      body.position.y = HIP_Y + (Math.abs(c) - 0.65) * 0.04 * m - 0.012 * m + breath * 0.15;
      body.rotation.y = s * 0.09 * m;
      const leanT = lean * (dead ? 1 : 0.4 + m * 0.8) + (aim ? 0.03 : 0);
      sm.spine += (leanT - sm.spine) * k;
      spine.rotation.set(sm.spine + breath * 0.3, -s * 0.15 * m + twist, dead ? Math.sin(p * 0.5 + seed * 6) * 0.06 : 0);
      head.rotation.set(-sm.spine * 0.7 + (dead ? 0.15 : 0), dead ? 0 : Math.sin(t * 0.37) * 0.06, dead ? 0.22 * (limp ? -1 : 1) + Math.sin(t * 0.9) * 0.08 : 0);
      if (dead) body.rotation.z = Math.sin(p * 0.5 + seed * 6) * 0.06 * m + (limp ? -0.03 : 0.03);
      // guns stay level in the hand, whatever the arm does
      held.rotation.x = tool === 'axe' ? 0.2 : -(sm.spine + sm.armR + f1x);
      g.rotation.x = -fall * Math.PI / 2;
      mat.emissive.setRGB(hurt * 0.8, 0, 0); faceMat.emissive.setRGB(hurt * 0.8, 0, 0);
    },
    dispose() {
      mat.dispose(); faceMat.dispose();
      g.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
    },
  };
}

/* ------------------------------------------------------------ the werewolf */

let WOLF = null;
function buildWolf(T) {
  const fur = '#4a3d34', dark = '#2a221e', belly = '#6a5a4a', vest = '#2a2433', claw = '#e8e0cc', gum = '#5a1a1a';
  const W = {};
  W.hips = merge(T, [
    part(T, ball(T, 0.2, 14, 10), fur, [0, 0, 0], [0, 0, 0], [1, 0.85, 0.85]),
    part(T, cyl(T, 0.2, 0.22, 0.16, 12, true), '#3a3226', [0, -0.02, 0], [0, 0, 0], [1, 1, 0.85]),
  ]);
  W.chest = merge(T, [
    part(T, ball(T, 0.3, 16, 12), fur, [0, 0.42, 0.02], [0, 0, 0], [1.05, 1, 0.8]),
    part(T, ball(T, 0.22, 14, 10), belly, [0, 0.36, 0.1], [0, 0, 0], [0.85, 1, 0.7]),
    part(T, cyl(T, 0.3, 0.27, 0.42, 14, true), vest, [0, 0.33, 0.01], [0, 0, 0], [1.06, 1, 0.84]),
    part(T, ball(T, 0.26, 12, 8), dark, [0, 0.62, -0.04], [0, 0, 0], [1.25, 0.7, 0.95]),
    part(T, cube(T, 0.04, 0.04, 0.03), '#c9a227', [0.08, 0.4, 0.24]), part(T, cube(T, 0.04, 0.04, 0.03), '#c9a227', [0.08, 0.28, 0.23]),
  ]);
  W.head = merge(T, [
    part(T, ball(T, 0.15, 14, 10), fur, [0, 0.08, 0], [0, 0, 0], [0.95, 0.9, 1.05]),
    part(T, cyl(T, 0.06, 0.09, 0.2, 10), dark, [0, 0.05, 0.17], [Math.PI / 2, 0, 0], [1, 1, 0.75]),
    part(T, ball(T, 0.035, 8, 6), '#0c0a0a', [0, 0.08, 0.27]),
    part(T, new T.ConeGeometry(0.05, 0.14, 6), dark, [-0.08, 0.22, -0.03], [-0.2, 0, 0.25]),
    part(T, new T.ConeGeometry(0.05, 0.14, 6), dark, [0.08, 0.22, -0.03], [-0.2, 0, -0.25]),
    part(T, cube(T, 0.12, 0.025, 0.08), claw, [0, 0.005, 0.2]),
    part(T, ball(T, 0.17, 12, 8), dark, [0, 0.0, -0.06], [0, 0, 0], [1.1, 0.9, 0.9]),
  ]);
  W.jaw = merge(T, [part(T, cube(T, 0.1, 0.04, 0.17), gum, [0, 0, 0.08]), part(T, cube(T, 0.1, 0.02, 0.14), claw, [0, 0.025, 0.09])]);
  W.eyes = merge(T, [part(T, ball(T, 0.017, 8, 6), '#ff2a1a', [-0.055, 0.12, 0.125]), part(T, ball(T, 0.017, 8, 6), '#ff2a1a', [0.055, 0.12, 0.125])]);
  W.upper = merge(T, [part(T, cap(T, 0.08, 0.26), fur, [0, -0.17, 0])]);
  W.fore = merge(T, [
    part(T, cap(T, 0.068, 0.26), fur, [0, -0.17, 0]),
    part(T, ball(T, 0.075, 10, 8), dark, [0, -0.36, 0.02], [0, 0, 0], [1, 1.1, 0.7]),
    ...[-1, 0, 1].map((i) => part(T, new T.ConeGeometry(0.014, 0.1, 5), claw, [i * 0.035, -0.45, 0.05], [Math.PI - 0.3, 0, 0])),
  ]);
  W.thigh = merge(T, [part(T, cap(T, 0.1, 0.24), fur, [0, -0.17, 0])]);
  W.shin = merge(T, [
    part(T, cap(T, 0.07, 0.26), dark, [0, -0.17, 0]),
    part(T, cube(T, 0.11, 0.06, 0.26), dark, [0, -0.36, 0.08]),
    ...[-1, 0, 1].map((i) => part(T, new T.ConeGeometry(0.012, 0.07, 5), claw, [i * 0.03, -0.37, 0.22], [Math.PI / 2, 0, 0])),
  ]);
  W.tail = merge(T, [part(T, cap(T, 0.06, 0.4), fur, [0, -0.22, 0]), part(T, ball(T, 0.07, 8, 6), dark, [0, -0.45, 0])]);
  return W;
}

function makeWolf(T) {
  WOLF ||= buildWolf(T);
  const W = WOLF;
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: T.DoubleSide });
  const eyeMat = new T.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2a1a, emissiveIntensity: 3 });
  const mesh = (geo, m = mat) => { const x = new T.Mesh(geo, m); x.castShadow = true; x.userData.shared = true; return x; };
  const pivot = (parent, x, y, z, geo, m) => { const p = new T.Group(); p.position.set(x, y, z); if (geo) p.add(mesh(geo, m)); parent.add(p); return p; };
  const g = new T.Group();
  const body = pivot(g, 0, 0.98, 0, W.hips);
  const spine = pivot(body, 0, 0.08, 0, W.chest);
  const headG = pivot(spine, 0, 0.78, 0.14, W.head);
  pivot(headG, 0, 0, 0, W.eyes, eyeMat);
  const jaw = pivot(headG, 0, -0.03, 0.06, W.jaw);
  const ua = [pivot(spine, -0.34, 0.6, 0.02, W.upper), pivot(spine, 0.34, 0.6, 0.02, W.upper)];
  const fa = ua.map((a) => pivot(a, 0, -0.36, 0, W.fore));
  const th = [pivot(body, -0.13, -0.05, 0, W.thigh), pivot(body, 0.13, -0.05, 0, W.thigh)];
  const sh = th.map((t) => pivot(t, 0, -0.38, 0, W.shin));
  const tail = pivot(body, 0, 0.02, -0.16, W.tail);
  g.scale.setScalar(1.6);
  return {
    group: g, kind: 'werewolf', head: headG, body,
    hold() {},
    pose({ walk = 0, moving = 0, swing = 0, howl = 0, hurt = 0, fall = 0, leap = 0 } = {}) {
      const now = clock();
      const s = Math.sin(walk), c = Math.cos(walk), m = clamp(moving, 0, 1);
      // digitigrade legs: knees always a little bent, more in the stride
      th[0].rotation.x = -0.35 - s * 0.6 * m - leap * 0.6; th[1].rotation.x = -0.35 + s * 0.6 * m - leap * 0.6;
      sh[0].rotation.x = 0.75 + Math.max(0, c) * 0.6 * m + leap * 0.5; sh[1].rotation.x = 0.75 + Math.max(0, -c) * 0.6 * m + leap * 0.5;
      const breath = Math.sin(now * 2.2) * 0.03;
      ua[0].rotation.set(-0.5 + s * 0.55 * m - swing * 1.9, 0, -0.35 - leap * 0.8 - breath);
      ua[1].rotation.set(-0.5 - s * 0.55 * m - swing * 1.5, 0, 0.35 + leap * 0.8 + breath);
      fa[0].rotation.x = -0.7 + swing * 0.5; fa[1].rotation.x = -0.7 + swing * 0.4;
      body.position.y = 0.98 - 0.08 + Math.abs(c) * 0.05 * m + breath * 0.3;
      body.rotation.y = s * 0.1 * m;
      spine.rotation.set(0.42 - howl * 0.7 + leap * 0.25 + breath, -s * 0.12 * m, 0);
      headG.rotation.x = -0.3 - howl * 0.8 + swing * 0.2;
      jaw.rotation.x = 0.1 + howl * 0.6 + swing * 0.35 + Math.max(0, Math.sin(now * 3)) * 0.05;
      tail.rotation.set(-0.9 + Math.sin(now * 2) * 0.08, Math.sin(walk * 0.5) * 0.4, 0);
      mat.emissive.setRGB(hurt * 0.7, 0, 0);
      g.rotation.x = -fall * Math.PI / 2;
    },
    dispose() { mat.dispose(); eyeMat.dispose(); },
  };
}

/* ------------------------------------------------------------ first person */

/**
 * Your own arms and whatever you hold, seen from your eyes. Add `group` to the
 * camera (which looks down -z). update() sways it as you walk, raises the gun
 * to your eye when you aim, kicks it back when you fire, dips it to reload,
 * swings a blow, and shows both hands round a heavy thing you carry.
 */
export function makeViewModel(T, kind = 'you') {
  SHARED ||= new Map();
  if (!SHARED.has(kind)) SHARED.set(kind, buildPerson(T, kind));
  const P = SHARED.get(kind);
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const g = new T.Group();
  const rig = new T.Group(); g.add(rig);
  const arm = (x, y, z) => { const p = new T.Group(); p.position.set(x, y, z); const m = new T.Mesh(P.fore, mat); m.scale.set(0.8, 1, 0.8); p.add(m); p.rotation.x = Math.PI / 2; rig.add(p); return p; };
  const R = arm(0.17, -0.16, -0.08); const L = arm(-0.2, -0.2, -0.06);
  const held = new T.Group(); held.position.set(0.17, -0.16, -0.36); held.rotation.y = Math.PI; rig.add(held);
  const T0 = tools(T);
  for (const t of Object.values(T0)) { t.visible = false; held.add(t); t.scale.setScalar(1.15); }
  const carryAt = new T.Group(); carryAt.position.set(0, -0.5, -0.95); carryAt.scale.setScalar(0.62); g.add(carryAt);
  let tool = null; let carried = null;
  const st = { ads: 0, kick: 0, sw: 0, rl: 0, bob: 0, carry: 0 };
  // where the sights sit when aimed: the gun's line runs through the middle of the screen
  const tmpV = new T.Vector3(); const DOWN = new T.Vector3(0, -1, 0);
  const AIM = { revolver: [-0.17, 0.115, -0.04], rifle: [-0.17, 0.1, -0.2], shotgun: [-0.17, 0.1, -0.18] };
  return {
    group: g,
    hold(id) { if (tool) T0[tool].visible = false; tool = T0[id] ? id : null; if (tool) T0[tool].visible = true; },
    carry(mesh) { if (carried) carryAt.remove(carried); carried = mesh || null; if (carried) { carried.position.set(0, 0, 0); carried.rotation.set(0, 0.3, 0); carryAt.add(carried); } },
    get muzzle() { const p = new T.Vector3(0, 0.02, -(tool === 'rifle' ? 0.95 : tool === 'shotgun' ? 0.8 : 0.24)); held.localToWorld(p); return p; },
    kick(n = 1) { st.kick = Math.min(1.4, st.kick + n); },
    update(dt, { walk = 0, moving = 0, aim = 0, swing = 0, reload = 0, run = 0 } = {}) {
      const k = 1 - Math.exp(-dt * 14);
      st.ads += ((tool && AIM[tool] ? aim : 0) - st.ads) * k;
      st.carry += ((carried ? 1 : 0) - st.carry) * k;
      st.kick *= Math.exp(-dt * 12);
      st.rl += (reload - st.rl) * k;
      const m = moving * (1 - st.ads * 0.8);
      const bx = Math.sin(walk) * 0.014 * m * (1 + run * 0.8); const by = -Math.abs(Math.cos(walk)) * 0.016 * m * (1 + run * 0.8);
      const a = AIM[tool] || [0, 0, 0];
      rig.position.set(bx + a[0] * st.ads, by + a[1] * st.ads - st.carry * 0.5 - st.rl * 0.08, a[2] * st.ads + st.kick * 0.05);
      rig.rotation.set(st.kick * 0.12 - st.rl * 0.5 + run * 0.15 * (1 - st.ads), run * 0.25 * (1 - st.ads), st.rl * 0.3);
      // the left hand: on the barrel for long guns, up for a punch, out of sight otherwise
      const long = tool === 'rifle' || tool === 'shotgun';
      L.visible = !carried && (long || !tool);   // a revolver is a one-handed gun
      L.position.set(long ? 0.04 : tool === 'revolver' ? 0.12 : -0.2, long ? -0.24 : -0.26, long ? -0.1 : 0.0);
      L.rotation.set(Math.PI / 2 - (long ? 0.15 : 0.1), long ? -0.5 : tool === 'revolver' ? -0.6 : 0.1, 0);
      // the right forearm runs from the hand back and down to an elbow off the bottom right,
      // so even with the sights at your eye the arm never fills the screen
      const dir = tmpV.set(lerp(-0.18, -0.42, st.ads), lerp(0.28, 0.95, st.ads), -1).normalize();
      R.quaternion.setFromUnitVectors(DOWN, dir);
      R.position.copy(held.position).addScaledVector(dir, -0.27);
      if (swing) R.rotateX(-1.2 + swing * 2.2);
      held.rotation.set(swing && tool === 'axe' ? -1.2 + swing * 2.2 : 0, Math.PI, 0);
      R.visible = !carried; held.visible = !carried;
      // a heavy thing in both hands
      carryAt.position.set(Math.sin(walk) * 0.02 * moving, -0.5 + Math.abs(Math.cos(walk)) * -0.02 * moving, -0.95);
    },
    dispose() { mat.dispose(); },
  };
}
