// CACalm · short papercraft 39 s (1080x1920). A pop-up desk at night, seen through a macro lens.
//
// PAPER SPEC
// BRIEF    A coder's desk at night (Indonesia, a rented room, rain outside). Story in three acts: (1) working to a
//          "rain sounds" video: quota runs out, the laptop lags, an ad cuts in; (2) the CACalm card pops up and the
//          screen flips to CACalm; (3) the desk unfolds into a quiet room: warm lamp, a rain cloud, a tiny café, a
//          plant, a pomodoro timer, a sleeping cat; the coder relaxes in headphones. End card (HTML) with the brand.
// SUBJECT  The tiny coder beside a giant paper laptop whose screen is a stack of flip cards (each beat = one flap).
// STOCK    cream cardstock, quiet fibre; kraft backs.
// PALETTE  desk #c9ab84 / #b8976e (pale oak), wall #3c4a66 / #2f3a54 (night indigo), lead teal #2f9c90 / #1f7f75
//          (CACalm), accents: lamp amber #f2bf5a, coral #e06a4c (ad, alarm), cream #f4ead6, ink #2a2233,
//          shadow (leak) navy #252a60 -> warm plum #5a3040, haze #1a2048 -> #4a3448.
// LIGHT    cold: moon-blue key from the window side (azim ~-55 deg, 40 up), fill 1/3; warm: amber lamp key from the
//          left + point lamp at the lamp shade, from 19 s.
// LENS     fov from the harness (9:16 keeps the short side), pitch 38-50, sharp band ~40 %, blur 16 px.
// FORMAT   1080x1920 @30 fps, 39 s; captions in the safe box (y 288-1248), nothing important in the lower third.
// GROUND   the desk top: oak planks, printed keyboard of the laptop, papers, a cable, a coffee ring, sticky notes.
// LAYOUT   leading line: the cable from the laptop down-left to the bottom edge; landmarks: laptop (centre), lamp
//          (left back), window (wall, left), plant (right back); coder on a book stack right of the laptop.
// MOTION   rises in staggered flaps; screens flip (old folds back, new rises); camera: one eased move per act.
// LIFE     rain outside the window, steam from the mug, wall-clock hands, plant sway, smoke from the laptop (lag).
// SOUND    paper flaps (kit) + CACalm's own loops mixed offline (rain, café, keyboard).
import * as P2 from 'papercraft/lib/paperkit-2d.js';
import { makeCard, layeredCard, boxFold } from 'papercraft/lib/paperkit-3d.js';
import { createLife } from 'papercraft/lib/paper-life.js';
import { polarCameraPos, checkContinuity } from 'papercraft/lib/paper-motion.js';
import { createHarness } from './harness.js';

const C = {
  desk: '#c9ab84', deskB: '#b8976e', deskC: '#d6bc95', wall: '#3c4a66', wallB: '#33405b', wallC: '#4a5878',
  teal: '#2f9c90', tealD: '#1f7f75', tealL: '#7fcfc2', amber: '#f2bf5a', coral: '#e06a4c', coralD: '#b8452f',
  cream: '#f4ead6', ink: '#2a2233', navy: '#17263a', slate: '#6c7486', slateD: '#4b5262', bezel: '#262a36',
  skin: '#e9c49c', hair: '#2b1e1a', shirt: '#e0845a', shirtD: '#c4643e', pants: '#3d4c6e', book1: '#c8513b', book2: '#3f6f8c', book3: '#d9a33a',
  leaf: '#4f8a5a', leafD: '#356b45', pot: '#c97a4a', sky: '#1d2748', city: '#2a3456',
};

const MOODS = {
  cold: { key: '#b4c4ff', ki: 1.7, dir: [-0.8, 0.62, 0.42], fill: '#8090d0', fi: 0.75, sky: '#5a6ab0', skyG: '#2a2a44', si: 0.85, leak: '#262c62', wrap: 0.36, glow: 1.25, lamp: 0,
    post: { exposure: 1.0, tint: [0.98, 0.99, 1.04], saturation: 1.0, haze: '#1a2048', hazeStart: 40, hazeEnd: 120, hazeAmount: 0.45, vignette: 0.16, vignetteColor: '#0a0c24', shadowTint: '#1a1f50' } },
  warm: { key: '#ffcf96', ki: 2.7, dir: [-0.78, 0.6, 0.48], fill: '#a493c0', fi: 0.85, sky: '#f0c49a', skyG: '#5a4048', si: 0.6, leak: '#6a3540', wrap: 0.34, glow: 1.35, lamp: 7,
    post: { exposure: 0.98, tint: [1.04, 0.99, 0.95], saturation: 1.02, haze: '#4a3448', hazeStart: 44, hazeEnd: 130, hazeAmount: 0.35, vignette: 0.13, vignetteColor: '#1c1020', shadowTint: '#341a30' } },
};

const H = createHarness({
  ground: C.desk, stock: '#f6eedf', bounds: { x0: -70, x1: 70, z0: -26, z1: 46 }, autoOpen: false, roam: true, crossTurn: 30,
  view: { pitch: 40, dist: 60, target: [0, 4, -8] }, moods: MOODS, mood: 'cold', subject: [0, -6],
  light: { softness: 0.3 }, lens: { focusBand: 0.3, ramp: 0.32, maxBlur: 16 },
});
const { THREE } = H;
const D = P2.draw2;
let rnd = P2.rng(2027);
const between = (a, b) => a + rnd() * (b - a);

// ---------------------------------------------------------------------------------------------------------------
// 1. the printed desk
const LAP = { x0: -9.4, x1: 9.4, z0: -12, z1: -1.2 };
const cable = (z) => -14 - (z + 1) * 0.55 + Math.sin(z * 0.21 + 0.4) * 3.2 + Math.sin(z * 0.11) * 2.4;   // laptop -> bottom left
H.printGround(({ g, ppu, X, Z, rnd: r, washes, torn, ribbon }) => {
  // planks along x, each a slightly different oak, grain lines and knots
  for (let z = H.bounds.z0, k = 0; z < H.bounds.z1; z += 7.5, k++) {
    g.fillStyle = [C.desk, C.deskB, C.deskC, '#c2a27a'][k % 4]; g.fillRect(0, Z(z), X(H.bounds.x1), 7.5 * ppu);
    g.fillStyle = P2.rgba('#7a5a3a', 0.35); g.fillRect(0, Z(z), X(H.bounds.x1), 0.12 * ppu);
    for (let i = 0; i < 26; i++) {
      const y = Z(z + 0.4 + r() * 6.7), x0 = r() * X(H.bounds.x1), L = (8 + r() * 30) * ppu;
      g.strokeStyle = P2.rgba(r() < 0.5 ? '#8a6844' : '#e4cda6', 0.35); g.lineWidth = (0.05 + r() * 0.08) * ppu;
      g.beginPath(); g.moveTo(x0, y); g.bezierCurveTo(x0 + L * 0.3, y + (r() - 0.5) * ppu, x0 + L * 0.7, y + (r() - 0.5) * ppu, x0 + L, y); g.stroke();
    }
  }
  washes(['#d8c09a', '#bf9d74', '#cdb08a']);
  // the cable: the leading line from the laptop's left side to the bottom edge
  ribbon(cable, 0.42, '#2a2d38', -6, H.bounds.z1);
  ribbon((z) => cable(z) - 0.08, 0.1, P2.rgba('#8a90a8', 0.7), -6, H.bounds.z1);
  // papers: torn sheets with ruled lines, a coffee ring, sticky notes, a pencil
  const sheet = (cx, cz, w, d, a, col, lines = true) => {
    const ca = Math.cos(a), sa = Math.sin(a), pt = ([u, v]) => [cx + u * ca - v * sa, cz + u * sa + v * ca];
    torn([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(pt), col, 'rgba(255,250,236,0.6)');
    if (lines) { g.save(); g.translate(X(cx), Z(cz)); g.rotate(a); g.strokeStyle = P2.rgba('#7a9ac0', 0.45); g.lineWidth = 0.08 * ppu;
      for (let v = -d / 2 + 1; v < d / 2 - 0.5; v += 0.8) { g.beginPath(); g.moveTo((-w / 2 + 0.6) * ppu, v * ppu); g.lineTo((w / 2 - 0.5) * ppu, v * ppu); g.stroke(); }
      g.fillStyle = P2.rgba(C.ink, 0.35); for (let v = -d / 2 + 1.3; v < d / 2 - 1.5; v += 0.8) g.fillRect((-w / 2 + 0.9) * ppu, (v - 0.12) * ppu, (w * (0.3 + r() * 0.45)) * ppu, 0.14 * ppu);
      g.restore(); }
  };
  sheet(-22, 6, 9, 12, 0.25, '#f2ead8'); sheet(-19, 9, 8, 10, -0.12, '#efe4cc');
  sheet(20, 12, 10, 8, -0.3, '#f3ecdc'); sheet(26, -4, 7, 9, 0.4, '#ece2cc');
  sheet(-6, 13, 6, 5, 0.1, '#f2d36a', false); sheet(3, 15, 5, 5, -0.2, '#8fd0c4', false); sheet(-30, -2, 5, 5, 0.3, '#f4a68c', false);
  g.strokeStyle = P2.rgba('#6a4224', 0.35); g.lineWidth = 0.3 * ppu; g.beginPath(); g.arc(X(19), Z(4.5), 2.1 * ppu, 0.3, 5.9); g.stroke();   // a coffee ring
  g.save(); g.translate(X(-2), Z(18)); g.rotate(-0.4); g.fillStyle = '#e8b13c'; g.fillRect(-6 * ppu, -0.3 * ppu, 11 * ppu, 0.6 * ppu);
  g.fillStyle = '#f1d3a8'; g.beginPath(); g.moveTo(5 * ppu, -0.3 * ppu); g.lineTo(6.4 * ppu, 0); g.lineTo(5 * ppu, 0.3 * ppu); g.fill(); g.fillStyle = '#e06a4c'; g.fillRect(-6.6 * ppu, -0.3 * ppu, 0.7 * ppu, 0.6 * ppu); g.restore();
  // the laptop's base, printed into the page: a slate slab with key rows and a touchpad (its lid is the flip-card stack)
  const lx0 = X(LAP.x0), lz0 = Z(LAP.z0), lw = (LAP.x1 - LAP.x0) * ppu, ld = (LAP.z1 - LAP.z0) * ppu;
  g.fillStyle = P2.rgba('#1a1a2a', 0.35); g.beginPath(); g.roundRect(lx0 + 0.4 * ppu, lz0 + 0.5 * ppu, lw, ld, 0.8 * ppu); g.fill();
  g.fillStyle = C.slate; g.beginPath(); g.roundRect(lx0, lz0, lw, ld, 0.8 * ppu); g.fill();
  g.fillStyle = P2.shade(C.slate, 0.18); g.fillRect(lx0 + 0.3 * ppu, lz0 + 0.2 * ppu, lw - 0.6 * ppu, 0.25 * ppu);
  for (let row = 0; row < 5; row++) for (let col = 0; col < 13; col++) {
    const kw = row === 4 && col > 3 && col < 9 ? 0 : 1.1, kx = LAP.x0 + 0.9 + col * 1.3, kz = LAP.z0 + 1.0 + row * 1.25;
    if (!kw) continue;
    g.fillStyle = '#2b2f3c'; g.beginPath(); g.roundRect(X(kx), Z(kz), kw * ppu, 1.0 * ppu, 0.18 * ppu); g.fill();
    g.fillStyle = P2.rgba('#8f96aa', 0.6); g.fillRect(X(kx) + 0.15 * ppu, Z(kz) + 0.12 * ppu, 0.8 * ppu, 0.12 * ppu);
  }
  g.fillStyle = '#2b2f3c'; g.beginPath(); g.roundRect(X(LAP.x0 + 0.9 + 4 * 1.3), Z(LAP.z0 + 6), 6.3 * ppu, 1.0 * ppu, 0.18 * ppu); g.fill();   // space bar
  g.fillStyle = P2.shade(C.slate, -0.12); g.beginPath(); g.roundRect(X(-3), Z(LAP.z0 + 7.6), 6 * ppu, 2.6 * ppu, 0.4 * ppu); g.fill();   // touchpad
  // a mug ring under the mug and the shadow of the window on the desk at the back (printed, faint)
  g.fillStyle = P2.rgba('#ffffff', 0.05); g.fillRect(X(-22), Z(-25), 16 * ppu, 6 * ppu);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. the wall, the window and what is outside (static flats that close the top of the tall frame)
function staticCard(pts, paint, { x = 0, y = 0, z = 0, holes = null, glow = false, ppu = 18, back = 'kraft' } = {}) {
  const m = makeCard(pts, { paint, paper: H.paper, thickness: 0.12, edgeWidth: 0.1, pxPerUnit: ppu, seed: Math.floor(rnd() * 1e6), holes, back, effects: 1 });
  m.position.set(x, y, z); H.scene.add(m); if (glow) H.glowing(m); return m;
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const WIN = { x0: -26, x1: -6, y0: 12, y1: 30 };
// the night outside: sky, a row of kampung roofs and lit windows far away
staticCard(rect(-60, -2, 40, 70), (P) => {
  const { g, box } = P; P.gradient('#2a3768', '#141c38');
  P.layer((gg) => { gg.beginPath(); gg.moveTo(box.x0, 14); for (let x = box.x0; x < box.x1; x += 4) { const h = 15 + ((x * 7.3) % 5); gg.lineTo(x, h); gg.lineTo(x + 2, h + 2.2); gg.lineTo(x + 4, h); } gg.lineTo(box.x1, box.y0); gg.lineTo(box.x0, box.y0); gg.closePath(); gg.fill(); }, C.city, { depth: 2 });
  P.layer((gg) => { gg.beginPath(); for (let x = box.x0; x < box.x1; x += 6) { gg.rect(x, 0, 5.4, 11 + ((x * 3.1) % 4)); } gg.fill(); }, '#243052', { depth: 2 });
  P.glow((gg) => { for (let x = box.x0 + 1; x < box.x1; x += 3.1) if (((x * 13.7) % 7) < 3.2) gg.fillRect(x, 4 + ((x * 5.3) % 8), 0.8, 1.1); });
  P.draw((gg) => { gg.fillStyle = '#ffd88a'; for (let x = box.x0 + 1; x < box.x1; x += 3.1) if (((x * 13.7) % 7) < 3.2) gg.fillRect(x, 4 + ((x * 5.3) % 8), 0.8, 1.1);
    gg.fillStyle = 'rgba(240,236,255,0.9)'; gg.beginPath(); gg.arc(-12, 27, 1.6, 0, 7); gg.fill(); });
}, { z: -36, glow: true, ppu: 10 });
// the wall: a big flat with the window cut out, wallpaper stripes, a skirting band
const wallPts = rect(-90, 0, 90, 90);
const winHole = rect(WIN.x0, WIN.y0, WIN.x1, WIN.y1);
staticCard(wallPts, (P) => {
  const { g, box } = P; P.gradient(C.wallC, C.wallB);
  P.layer((gg) => { for (let x = box.x0; x < box.x1; x += 6) gg.fillRect(x, box.y0, 2.2, box.h); }, P2.shade(C.wall, 0.06), { depth: 0.6, lip: 0.4 });
  P.marks('dot', { color: P2.shade(C.wall, 0.25), alpha: 0.35, size: 0.004, density: 0.5 });
  P.layer((gg) => gg.fillRect(box.x0, 0, box.w, 2.4), '#2a3247', { depth: 1.5 });
}, { z: -24, holes: [winHole], ppu: 9 });
// the window frame: cream frame with four panes (holes), a sill
staticCard(rect(WIN.x0 - 1.4, WIN.y0 - 1.2, WIN.x1 + 1.4, WIN.y1 + 1.4), (P) => {
  P.gradient('#efe3c8', '#d9c7a2'); P.innerShade('#6a5030', { alpha: 0.35, blurPx: 6 });
}, { z: -23.7, ppu: 16, holes: [rect(WIN.x0, WIN.y0 + 0.2, -16.5, 20.6), rect(-15.5, WIN.y0 + 0.2, WIN.x1, 20.6), rect(WIN.x0, 21.6, -16.5, WIN.y1), rect(-15.5, 21.6, WIN.x1, WIN.y1)] });
staticCard(rect(WIN.x0 - 2.6, WIN.y0 - 2.4, WIN.x1 + 2.6, WIN.y0 - 0.9), (P) => { P.gradient('#f3e8d0', '#cdb88e'); }, { z: -23.4, ppu: 16 });
// curtains, either side of the window: scalloped folds in teal
for (const [cx, s] of [[WIN.x0 - 3.4, 1], [WIN.x1 + 3.4, -1]]) {
  const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push([-2.6 + 5.2 * t, 6 + Math.sin(t * Math.PI * 4) * 0.35]); }
  pts.push([2.6, 33.5], [-2.6, 33.5]);
  staticCard(pts, (P) => { const { box } = P; P.gradient(C.tealD, '#185e57', Math.PI / 2 * s);
    P.layer((gg) => { for (let x = box.x0 + 0.4; x < box.x1; x += 1.3) gg.fillRect(x, box.y0, 0.45, box.h); }, P2.shade(C.teal, -0.1), { depth: 0.6 });
    P.layer((gg) => gg.fillRect(box.x0, box.y1 - 2.8, box.w, 1.2), C.amber, { depth: 0.6 }); }, { x: cx, z: -23.1, ppu: 14 });
}
// cork board with notes, and a wall clock whose hands turn (life)
staticCard(P2.shape.roundedRect(15, 11, 0.6).map(([x, y]) => [x, y]), (P) => {
  const { box } = P; P.gradient('#c99a5e', '#b07f48'); P.marks('dot', { color: '#7a5028', alpha: 0.5, size: 0.02, density: 1.2 });
  P.layer((gg) => { gg.fillRect(-6, 5, 4, 4); gg.fillRect(-1, 6, 4.4, 3.6); gg.fillRect(3.6, 2, 3.2, 4.2); }, '#f2d36a', { depth: 1 });
  P.layer((gg) => { gg.fillRect(-5.6, 0.8, 5, 3.4); gg.fillRect(0.4, 1.0, 2.8, 3.8); }, '#8fd0c4', { depth: 1 });
  P.text('deadline!', -4.0, 7.0, { size: 0.85, color: '#b8452f', italic: true });
  P.layer((gg) => { for (const [x, y] of [[-4, 8.6], [1.2, 9.4], [5.2, 5.9], [-3.1, 4], [1.8, 4.6]]) { gg.beginPath(); gg.arc(x, y, 0.3, 0, 7); gg.fill(); } }, C.coral, { depth: 0.5 });
}, { x: 15, y: 14, z: -23.6, ppu: 18 });
const clockR = 3.2;
staticCard(P2.shape.ngon(40, clockR).map(([x, y]) => [x, y + clockR]), (P) => {
  P.fill('#f4ead6'); P.innerShade('#5a4030', { alpha: 0.4, blurPx: 6 });
  P.layer((gg) => { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; gg.save(); gg.translate(Math.sin(a) * 2.6, clockR + Math.cos(a) * 2.6); gg.rotate(-a); gg.fillRect(-0.09, -0.3, 0.18, 0.6); gg.restore(); } }, C.ink, { depth: 0.3 });
  P.layer((gg) => { gg.lineWidth = 0.35; gg.beginPath(); gg.arc(0, clockR, clockR - 0.2, 0, 7); gg.stroke(); }, C.tealD, { depth: 0.5 });
}, { x: 2, y: 30, z: -23.6, ppu: 24 });
const hand = (len, w, col) => { const m = makeCard([[-w / 2, -0.4], [w / 2, -0.4], [w * 0.3, len], [-w * 0.3, len]], { paint: (P) => P.fill(col), paper: H.paper, thickness: 0.06, edgeWidth: 0.04, pxPerUnit: 30, seed: 9 }); const pv = new THREE.Group(); pv.position.set(2, 30 + clockR, -23.45); pv.add(m); H.scene.add(pv); return pv; };
const hourHand = hand(1.6, 0.36, C.ink), minHand = hand(2.5, 0.24, C.coralD);

// ---------------------------------------------------------------------------------------------------------------
// 3. the pieces
// a text card with a hinge at y = 0: rounded rectangle, printed with paint
const textCard = (w, h, paint, r = 0.5) => [P2.shape.roundedRect(w, h, r), paint];
const pop = (piece, o) => H.popup(piece[0], piece[1], { level: true, ...o });

// the laptop lid: one flip card per beat (bezel printed on each). 18.8 wide, 12.4 tall
const LID_W = 18.8, LID_H = 12.4;
const lidOutline = () => { const p = P2.shape.roundedRect(LID_W, LID_H, 0.9); return p.map(([x, y]) => [x, Math.max(0, y)]); };
const screen = (draw) => (P) => {
  const { g, box } = P;
  P.fill(C.bezel);
  P.layer((gg) => gg.fillRect(box.x0, box.y0, box.w, 0.9), '#1a1d26', { depth: 0.4 });
  const sx0 = -8.6, sx1 = 8.6, sy0 = 1.3, sy1 = 11.5;
  P.draw((gg) => { gg.save(); gg.beginPath(); gg.rect(sx0, sy0, sx1 - sx0, sy1 - sy0); gg.clip(); draw(gg, { sx0, sx1, sy0, sy1, P }); gg.restore(); });
  P.glow((gg) => { gg.save(); gg.beginPath(); gg.rect(sx0, sy0, sx1 - sx0, sy1 - sy0); gg.clip(); gg.globalAlpha = 0.4; draw(gg, { sx0, sx1, sy0, sy1, P: { text() {} } }); gg.restore(); });
  P.draw((gg) => { gg.fillStyle = '#3a3f4e'; gg.beginPath(); gg.arc(0, 11.95, 0.16, 0, 7); gg.fill(); });
};
// beat 1: a video player, rain on a window, progress bar, "rain sounds 10 hours"
const screenA = [lidOutline(), screen((g, { sx0, sx1, sy0, sy1, P }) => {
  g.fillStyle = '#111520'; g.fillRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
  const gr = g.createLinearGradient(0, sy1, 0, 4); gr.addColorStop(0, '#5a7398'); gr.addColorStop(1, '#2c3a58'); g.fillStyle = gr; g.fillRect(sx0 + 0.6, 4.2, 16, 6.8);
  g.strokeStyle = 'rgba(220,232,255,0.7)'; g.lineWidth = 0.09; for (let i = 0; i < 70; i++) { const x = sx0 + 0.8 + ((i * 7.13) % 15.6), y = 4.6 + ((i * 3.71) % 6); g.beginPath(); g.moveTo(x, y + 0.7); g.lineTo(x - 0.15, y); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.moveTo(-0.9, 6.4); g.lineTo(-0.9, 8.6); g.lineTo(1.1, 7.5); g.closePath(); g.fill();
  g.fillStyle = '#3a3f50'; g.fillRect(sx0 + 0.6, 3.55, 16, 0.28); g.fillStyle = C.coral; g.fillRect(sx0 + 0.6, 3.55, 5.2, 0.28);
  P.text('suara hujan · 10 jam', sx0 + 0.6, 2.55, { size: 0.82, color: '#e8e4f0', align: 'left', weight: 700 });
  P.text('▶ 1,2 jt x ditonton', sx0 + 0.6, 1.75, { size: 0.55, color: '#9aa0b8', align: 'left', weight: 500 });
})];
// beat 2: the same player stuck buffering, the quota warning, the fan-hot laptop
const screenB = [lidOutline(), screen((g, { sx0, sx1, sy0, sy1, P }) => {
  g.fillStyle = '#111520'; g.fillRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
  g.fillStyle = '#2c3346'; g.fillRect(sx0 + 0.6, 4.2, 16, 6.8);
  g.lineWidth = 0.45; g.lineCap = 'round';
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.strokeStyle = `rgba(240,240,255,${0.15 + 0.1 * i})`; g.beginPath(); g.moveTo(Math.cos(a) * 1.0, 7.6 + Math.sin(a) * 1.0); g.lineTo(Math.cos(a) * 1.7, 7.6 + Math.sin(a) * 1.7); g.stroke(); }
  g.fillStyle = '#3a3f50'; g.fillRect(sx0 + 0.6, 3.55, 16, 0.28); g.fillStyle = C.coral; g.fillRect(sx0 + 0.6, 3.55, 5.3, 0.28);
  g.fillStyle = '#b8452f'; g.beginPath(); g.roundRect(sx0 + 0.6, 1.5, 16, 1.6, 0.3); g.fill();
  P.text('Memuat… koneksi terputus', 0, 5.4, { size: 0.72, color: '#e8e4f0', weight: 600 });
  P.text('⚠ Kuota internet habis', 0, 2.3, { size: 0.82, color: '#fff3e6', weight: 700 });
})];
// beat 3: CACalm, its mixer: sound rows with sliders (Hujan, Kafe, Ketikan), the timer
const screenC = [lidOutline(), screen((g, { sx0, sx1, sy0, sy1, P }) => {
  g.fillStyle = '#0f1b2a'; g.fillRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
  g.fillStyle = '#152638'; g.fillRect(sx0, sy0, 4.2, sy1 - sy0);
  const logo = (cx, cy, s) => { g.save(); g.translate(cx, cy); g.scale(s, -s); g.translate(-256, -256); g.lineCap = 'round';
    g.strokeStyle = '#3fd0bd'; g.lineWidth = 24; g.stroke(new Path2D('M200 120 A 145 145 0 1 1 312 120')); g.lineWidth = 22; g.stroke(new Path2D('M165 210 Q 210 180 256 210 T 347 210')); g.stroke(new Path2D('M165 302 Q 210 272 256 302 T 347 302'));
    g.strokeStyle = '#ffffff'; g.lineWidth = 24; g.stroke(new Path2D('M140 256 Q 198 220 256 256 T 372 256')); g.restore(); };
  logo(sx0 + 2.1, 10.0, 0.0062);
  P.text('CACalm', sx0 + 2.1, 8.2, { size: 0.62, color: '#e8f4f0', weight: 700 });
  for (const [i, n] of ['Fokus', 'Tidur', 'Alam', 'Rileks'].entries()) { g.fillStyle = i === 0 ? '#1f8f84' : 'rgba(255,255,255,0.06)'; g.beginPath(); g.roundRect(sx0 + 0.4, 6.4 - i * 1.15, 3.4, 0.85, 0.2); g.fill(); P.text(n, sx0 + 2.1, 6.83 - i * 1.15, { size: 0.5, color: '#dce8e8', weight: 600 }); }
  P.text('Deep Focus', sx0 + 5, 10.4, { size: 0.9, color: '#f2f0ea', align: 'left', weight: 700 });
  const rows = [['Hujan', 0.72, '#6fa8e0'], ['Kafe', 0.5, '#e0a65a'], ['Ketikan', 0.35, '#9fd6a8']];
  rows.forEach(([n, v, c], i) => { const y = 8.4 - i * 1.75;
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.beginPath(); g.roundRect(sx0 + 4.8, y - 0.7, 11.8, 1.45, 0.3); g.fill();
    g.fillStyle = c; g.beginPath(); g.arc(sx0 + 5.6, y, 0.4, 0, 7); g.fill();
    P.text(n, sx0 + 6.3, y, { size: 0.58, color: '#e8eef0', align: 'left', weight: 600 });
    g.fillStyle = '#2a3a4c'; g.fillRect(sx0 + 9.5, y - 0.09, 6.4, 0.18); g.fillStyle = '#3fd0bd'; g.fillRect(sx0 + 9.5, y - 0.09, 6.4 * v, 0.18);
    g.fillStyle = '#f2f0ea'; g.beginPath(); g.arc(sx0 + 9.5 + 6.4 * v, y, 0.28, 0, 7); g.fill(); });
  g.fillStyle = '#1f8f84'; g.beginPath(); g.roundRect(sx0 + 4.8, 1.75, 5.4, 1.2, 0.6); g.fill();
  P.text('▶  Putar', sx0 + 7.5, 2.35, { size: 0.58, color: '#ffffff', weight: 700 });
  P.text('Fokus 25:00', sx1 - 0.5, 2.35, { size: 0.62, color: '#9fd6c8', align: 'right', weight: 600 });
})];
// the coder, three poses on one seat (each a drawn piece): typing, hands on the head, calm in headphones
const coder = (pose) => P2.drawnPiece((g, ink) => {
  g.save(); g.scale(-1, 1);
  for (let i = 0; i < 4; i++) { g.fillStyle = ink([C.book2, C.book1, C.book3, C.teal][i]); D.rect(g, -1.6 + (i % 2) * 0.2, i * 0.62, 3.4 - (i % 3) * 0.25, 0.62, 0.08); g.fillStyle = ink('#f3e6c8', 'print'); D.rect(g, -1.2 + (i % 2) * 0.2, i * 0.62 + 0.24, 1.6, 0.12); }
  g.translate(0, 2.48);
  g.fillStyle = ink(C.pants); D.rect(g, -0.9, 0.05, 1.9, 0.9, 0.3); D.rect(g, 0.6, 0, 0.5, 0.95, 0.15);   // lap + shin
  g.fillStyle = ink('#3a2a22'); D.rect(g, 0.55, 0, 0.75, 0.28, 0.12);                                      // shoe
  g.fillStyle = ink(pose === 'calm' ? '#4f8fb0' : C.shirt); D.rect(g, -0.85, 0.75, 1.3, 1.9, 0.45);           // torso
  g.fillStyle = ink(pose === 'calm' ? '#3f7898' : C.shirtD, 'print'); D.rect(g, -0.2, 0.9, 0.12, 1.5);
  g.fillStyle = ink(C.skin); D.rect(g, -0.32, 2.5, 0.5, 0.4, 0.1); D.ell(g, -0.1, 3.3, 0.7, 0.72);            // neck + head
  g.fillStyle = ink(C.hair); D.ell(g, -0.25, 3.62, 0.78, 0.5); D.rect(g, -0.95, 3.0, 0.4, 0.7, 0.2);
  g.fillStyle = ink('#2a1608', 'print');
  if (pose === 'calm') { D.rect(g, 0.12, 3.3, 0.24, 0.05); D.rect(g, -0.32, 3.3, 0.24, 0.05); g.fillStyle = ink('#a8452a', 'print'); D.ell(g, 0.0, 2.98, 0.18, 0.07); }
  else if (pose === 'angry') { D.ell(g, 0.22, 3.3, 0.07, 0.09); D.ell(g, -0.24, 3.3, 0.07, 0.09); D.rect(g, 0.08, 3.5, 0.3, 0.06); D.rect(g, -0.4, 3.5, 0.3, 0.06); g.fillStyle = ink('#7a2a1a', 'print'); D.ell(g, -0.02, 2.95, 0.2, 0.12); }
  else { D.ell(g, 0.22, 3.33, 0.07, 0.09); D.ell(g, -0.24, 3.33, 0.07, 0.09); g.fillStyle = ink('#a8452a', 'print'); D.rect(g, -0.12, 2.98, 0.26, 0.05); }
  g.fillStyle = ink(pose === 'calm' ? '#4f8fb0' : C.shirt);
  if (pose === 'angry') { D.poly(g, [[-0.85, 2.3], [-0.55, 2.4], [-1.2, 3.7], [-1.45, 3.55]]); D.poly(g, [[0.25, 2.3], [0.5, 2.2], [0.95, 3.6], [0.7, 3.75]]); g.fillStyle = ink(C.skin); D.ell(g, -1.25, 3.75, 0.25, 0.22); D.ell(g, 0.85, 3.8, 0.25, 0.22); }
  else if (pose === 'calm') { D.poly(g, [[-0.8, 2.2], [-0.5, 2.3], [0.5, 1.3], [0.4, 1.05]]); g.fillStyle = ink(C.skin); D.ell(g, 0.55, 1.15, 0.22, 0.2); }
  else { D.poly(g, [[-0.6, 2.3], [-0.3, 2.4], [1.6, 1.7], [1.55, 1.42]]); g.fillStyle = ink(C.skin); D.ell(g, 1.7, 1.58, 0.24, 0.2); }
  if (pose === 'calm') { g.fillStyle = ink('#1f2a3a'); D.rect(g, -0.85, 3.45, 0.18, 1.0, 0.08); D.rect(g, -0.85, 4.05, 1.55, 0.2, 0.1); D.rect(g, 0.55, 3.45, 0.18, 0.8, 0.08); g.fillStyle = ink(C.teal); D.ell(g, -0.85, 3.4, 0.32, 0.42); D.ell(g, 0.68, 3.4, 0.28, 0.38); }
  g.restore();
}, { w: 4.4, h: 7.4, name: 'coder ' + pose });
const books = (n, w) => P2.drawnPiece((g, ink) => { for (let i = 0; i < n; i++) { g.fillStyle = ink([C.book1, C.book2, C.book3, C.teal][i % 4]); D.rect(g, -w / 2 + (i % 2) * 0.25 - 0.1, i * 0.62, w - (i % 3) * 0.3, 0.62, 0.08); g.fillStyle = ink('#f3e6c8', 'print'); D.rect(g, -w / 2 + 0.3 + (i % 2) * 0.25, i * 0.62 + 0.24, w * 0.5, 0.12); } }, { w: w + 0.6, h: n * 0.62 + 0.1, name: 'books' });
// annoyances
const phone = textCard(4.4, 8.4, (P) => { const { g } = P; P.fill('#22252f');
  P.draw((gg) => { gg.fillStyle = '#f4ead6'; gg.beginPath(); gg.roundRect(-1.9, 0.6, 3.8, 7.2, 0.3); gg.fill(); gg.fillStyle = '#e8d8c0'; gg.beginPath(); gg.roundRect(-1.5, 3.6, 3.0, 0.5, 0.25); gg.fill(); gg.fillStyle = '#b8452f'; gg.fillRect(-1.5, 3.6, 0.14, 0.5); });
  P.text('Kuota', 0, 6.6, { size: 0.62, color: '#5a4b5e', weight: 600 }); P.text('0 MB', 0, 5.2, { size: 1.25, color: '#b8452f', weight: 800 }); P.text('habis', 0, 2.6, { size: 0.55, color: '#5a4b5e', weight: 600 });
  P.text('Isi ulang?', 0, 1.6, { size: 0.5, color: '#1f7f75', weight: 700 }); }, 0.6);
const adBig = textCard(11.5, 7.6, (P) => { const { g, box } = P; P.gradient('#ffd24a', '#ff8a3a');
  P.layer((gg) => { for (let i = -6; i < 8; i++) { gg.beginPath(); gg.moveTo(i * 1.6, 0); gg.lineTo(i * 1.6 + 0.8, 0); gg.lineTo(i * 1.6 + 4.8, 7.6); gg.lineTo(i * 1.6 + 4.0, 7.6); gg.closePath(); gg.fill(); } }, 'rgba(255,255,255,0.22)', { shadow: 0, lip: 0 });
  P.layer((gg) => { gg.beginPath(); gg.roundRect(-5.2, 0.5, 10.4, 6.6, 0.4); gg.fill(); }, '#e03a5a', { depth: 1.2 });
  P.text('IKLAN', -3.7, 6.3, { size: 0.62, color: '#ffe9a8', weight: 800 });
  P.text('DISKON', 0, 4.9, { size: 1.5, color: '#ffffff', weight: 800 }); P.text('90%!!', 0, 3.1, { size: 1.9, color: '#ffe14a', weight: 800 });
  P.layer((gg) => { gg.beginPath(); gg.roundRect(-2.6, 0.95, 5.2, 1.1, 0.5); gg.fill(); }, '#ffffff', { depth: 0.8 }); P.text('KLIK SEKARANG', 0, 1.5, { size: 0.58, color: '#e03a5a', weight: 800 });
  P.layer((gg) => { gg.beginPath(); gg.arc(4.55, 6.45, 0.45, 0, 7); gg.fill(); }, '#ffffff', { depth: 0.6 }); P.text('×', 4.55, 6.42, { size: 0.7, color: '#e03a5a', weight: 800 });
}, 0.5);
const adSkip = textCard(5.6, 2.0, (P) => { P.fill('#1b1e28'); P.text('Lewati iklan dalam 5', 0, 1.0, { size: 0.5, color: '#f2f0ea', weight: 600 }); }, 0.3);
// the CACalm card: the app icon (exact paths of icon.svg) on its navy tile, the name under it
const logoCard = [P2.shape.roundedRect(6.6, 8.6, 1.1), (P) => {
  const { g } = P; P.fill('#f4ead6'); P.innerShade('#6a5030', { alpha: 0.25, blurPx: 8 });
  P.layer((gg) => { gg.beginPath(); gg.roundRect(-2.9, 2.4, 5.8, 5.8, 1.25); gg.fill(); }, C.navy, { depth: 1.4, rim: 0.5 });
  P.layer((gg) => { gg.save(); gg.translate(0, 5.3); gg.scale(0.0098, -0.0098); gg.translate(-256, -256); gg.lineCap = 'round';
    gg.lineWidth = 24; gg.stroke(new Path2D('M200 120 A 145 145 0 1 1 312 120')); gg.lineWidth = 22; gg.stroke(new Path2D('M165 210 Q 210 180 256 210 T 347 210')); gg.stroke(new Path2D('M165 302 Q 210 272 256 302 T 347 302'));
    gg.beginPath(); gg.arc(312, 120, 14, 0, 7); gg.fill(); gg.beginPath(); gg.arc(256, 256, 10, 0, 7); gg.fill(); gg.restore(); }, '#3fd0bd', { depth: 0.6, shadow: 0.6 });
  P.layer((gg) => { gg.save(); gg.translate(0, 5.3); gg.scale(0.0098, -0.0098); gg.translate(-256, -256); gg.lineCap = 'round';
    gg.lineWidth = 24; gg.stroke(new Path2D('M140 256 Q 198 220 256 256 T 372 256')); gg.beginPath(); gg.arc(200, 120, 14, 0, 7); gg.fill(); gg.restore(); }, '#ffffff', { depth: 0.6, shadow: 0.6 });
  P.text('CACalm', 0, 1.25, { size: 1.05, color: C.navy, weight: 800, layer: true });
}];
// the quiet room: a desk lamp, a rain cloud on a stick, a tiny café, a plant, a pomodoro timer, a sleeping cat, a mug
const lamp = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.ink); D.ell(g, 0, 0.25, 2.1, 0.45); D.rect(g, -2.1, 0, 4.2, 0.35, 0.1);
  g.fillStyle = ink(C.tealD); D.poly(g, [[-0.25, 0.4], [0.25, 0.4], [2.6, 6.6], [2.2, 6.8]]); D.poly(g, [[2.2, 6.4], [2.6, 6.8], [6.0, 8.4], [5.8, 8.0]]);
  g.fillStyle = ink('#f2ead8'); D.ell(g, 2.4, 6.6, 0.45, 0.45);
  g.fillStyle = ink(C.teal); D.poly(g, [[5.0, 9.2], [7.0, 7.6], [8.2, 5.4], [4.2, 6.9]]);
  g.fillStyle = ink(C.amber); D.ell(g, 6.3, 6.0, 0.9, 0.55, -0.5);
}, { w: 17, h: 10.4, name: 'lamp' });
const cloud = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink('#8a6a48'); D.rect(g, -0.15, 0, 0.3, 5.8); D.ell(g, 0, 0.12, 1.1, 0.25);
  g.fillStyle = ink('#9cb8de'); for (let i = 0; i < 6; i++) D.rect(g, -2.0 + i * 0.75, 4.4 - (i % 2) * 0.6, 0.22, 1.6, 0.11);
  g.fillStyle = ink('#e9eef6'); D.ell(g, -1.4, 6.2, 1.5, 1.1); D.ell(g, 0.2, 6.9, 1.9, 1.5); D.ell(g, 1.8, 6.1, 1.4, 1.0); D.rect(g, -2.6, 5.3, 5.6, 1.2, 0.6);
  g.fillStyle = ink('#c4d2e8', 'print'); D.rect(g, -2.4, 5.4, 5.2, 0.35, 0.15);
}, { w: 6.8, h: 9.2, name: 'rain cloud' });
const plant = () => P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.pot); D.poly(g, [[-1.6, 0], [1.6, 0], [2.0, 2.6], [-2.0, 2.6]]); g.fillStyle = ink(P2.shade(C.pot, -0.2), 'print'); D.rect(g, -2.0, 2.2, 4.0, 0.4);
  const leaves = [[-2.6, 6.8, 0.9], [2.4, 7.4, -0.7], [0, 9.4, 0.05], [-3.4, 4.6, 1.3], [3.3, 4.8, -1.2], [-1.0, 8.0, 0.5], [1.4, 9.0, -0.3]];
  for (const [x, y, a] of leaves) { g.fillStyle = ink(rnd() < 0.5 ? C.leaf : C.leafD); g.save(); g.translate(x, y); g.rotate(a); D.ell(g, 0, 0, 1.25, 2.0); g.restore(); g.fillStyle = ink(C.leafD); D.poly(g, [[-0.1, 2.5], [0.1, 2.5], [x * 0.9 + 0.1, y - 1.2], [x * 0.9 - 0.1, y - 1.2]]); }
}, { w: 12, h: 12, name: 'plant' });
const timer = textCard(4.0, 4.6, (P) => { const { g } = P; P.fill('#f4ead6');
  P.layer((gg) => { gg.beginPath(); gg.arc(0, 2.4, 1.85, 0, 7); gg.fill(); }, C.coral, { depth: 1 });
  P.layer((gg) => { gg.beginPath(); gg.moveTo(0, 2.4); gg.arc(0, 2.4, 1.85, Math.PI / 2, Math.PI / 2 - Math.PI * 2 * 0.62, true); gg.closePath(); gg.fill(); }, '#f6e2c4', { depth: 0.6 });
  P.layer((gg) => { gg.fillRect(-0.12, 2.35, 0.24, 1.45); }, C.ink, { depth: 0.4 });
  P.layer((gg) => { for (const a of [0.5, 1.3, -0.4]) { gg.save(); gg.translate(0, 4.15); gg.rotate(a); gg.beginPath(); gg.ellipse(0, 0.3, 0.2, 0.5, 0, 0, 7); gg.fill(); gg.restore(); } }, C.leaf, { depth: 0.5 });
  P.text('25:00', 0, 0.45, { size: 0.62, color: C.ink, weight: 800 }); }, 0.8);
const cafe = () => {   // a tiny box-fold café with a striped awning card and a sign
  const node = boxFold({ w: 5.4, d: 3.6, wallH: 3.6, roofH: 1.8, paper: H.paper, seed: 77, print: { pxPerUnit: 48 },
    paints: {
      front: (P) => { const { g, box } = P; P.gradient('#efe0c2', '#d9c39c'); P.marks('brick', { color: '#a88a62', alpha: 0.35, size: 0.06 });
        P.layer((gg) => { gg.fillRect(-2.2, 0.2, 1.7, 2.4); gg.fillRect(0.3, 0.9, 1.9, 1.6); }, '#5a3a28', { depth: 1 });
        P.layer((gg) => { gg.fillRect(0.45, 1.05, 1.6, 1.3); }, C.amber, { depth: 0.5 }); P.glow((gg) => gg.fillRect(0.45, 1.05, 1.6, 1.3));
        P.layer((gg) => { for (let i = 0; i < 6; i++) { gg.fillStyle = i % 2 ? '#f4ead6' : C.coral; gg.fillRect(-2.7 + i * 0.9, 2.75, 0.9, 0.55); } }, C.coral, { depth: 0.8 });
        P.text('KAFE', 0, 3.42, { size: 0.36, color: C.ink, weight: 800 }); },
      gable: (P) => { P.gradient('#e6d4b0', '#cbb48a'); P.marks('brick', { color: '#a88a62', alpha: 0.3, size: 0.07 }); },
      roof: (P) => { P.gradient(C.tealD, '#1a6a62'); P.marks('scallop', { color: P2.shade(C.teal, 0.25), alpha: 0.55, size: 0.12 }); },
    } });
  return node;
};
const cat = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink('#d98a3e'); D.ell(g, 0, 0.75, 1.9, 0.78); D.ell(g, 1.55, 1.1, 0.72, 0.62);
  D.poly(g, [[1.05, 1.5], [1.25, 2.05], [1.5, 1.6]]); D.poly(g, [[1.75, 1.6], [2.05, 2.05], [2.15, 1.45]]);
  g.fillStyle = ink('#b86a2a', 'print'); for (const x of [-1.0, -0.4, 0.2]) D.rect(g, x, 0.6, 0.22, 0.9, 0.1);
  g.fillStyle = ink('#2a1608', 'print'); D.rect(g, 1.25, 1.15, 0.28, 0.05); D.rect(g, 1.75, 1.15, 0.28, 0.05);
  g.fillStyle = ink('#c87a34'); D.ell(g, -1.4, 0.35, 1.1, 0.3, -0.2);
}, { w: 5.6, h: 2.5, name: 'cat' });
const mug = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.teal); D.rect(g, -1.1, 0, 2.2, 2.6, 0.3); g.fillStyle = ink(C.tealD); D.ell(g, 1.3, 1.4, 0.6, 0.75); g.fillStyle = ink('#f4ead6'); D.ell(g, 1.3, 1.4, 0.28, 0.42);
  g.fillStyle = ink('#f4ead6', 'print'); D.rect(g, -1.1, 1.7, 2.2, 0.3); g.fillStyle = ink('#5a3420', 'print'); D.rect(g, -1.0, 2.35, 2.0, 0.2);
}, { w: 4.2, h: 2.8, name: 'mug' });
const pencils = P2.drawnPiece((g, ink) => {
  for (const [x, a, c] of [[-0.5, 0.2, C.amber], [0.1, -0.1, C.coral], [0.5, -0.25, C.teal], [-0.1, 0.05, '#6fa8e0']]) { g.fillStyle = ink(c); g.save(); g.translate(x, 1.6); g.rotate(a); D.rect(g, -0.18, 0, 0.36, 2.6, 0.06); g.fillStyle = ink('#f1d3a8'); D.poly(g, [[-0.18, 2.6], [0.18, 2.6], [0, 3.1]]); g.restore(); }
  g.fillStyle = ink(C.navy); D.rect(g, -1.1, 0, 2.2, 2.2, 0.2); g.fillStyle = ink(C.tealL, 'print'); D.rect(g, -1.1, 1.0, 2.2, 0.25);
}, { w: 3, h: 4.8, name: 'pencils' });
const succulent = P2.drawnPiece((g, ink) => { g.fillStyle = ink('#e8d8c0'); D.rect(g, -1.0, 0, 2.0, 1.4, 0.25); for (const [x, y, a] of [[-0.7, 2.0, 0.6], [0.7, 2.0, -0.6], [0, 2.5, 0], [-0.35, 2.3, 0.3], [0.4, 2.3, -0.3]]) { g.fillStyle = ink(rnd() < 0.5 ? '#7aa87a' : '#5a8a66'); g.save(); g.translate(x, y); g.rotate(a); D.ell(g, 0, 0, 0.35, 0.9); g.restore(); } }, { w: 2.6, h: 3.6, name: 'succulent' });
const note = (col, txt) => textCard(2.6, 2.6, (P) => { P.fill(col); P.innerShade('#6a5030', { alpha: 0.25, blurPx: 5 }); P.text(txt, 0, 1.3, { size: 0.42, color: C.ink, italic: true, weight: 600 }); }, 0.1);

// ---------------------------------------------------------------------------------------------------------------
// 4. placement (x, z on the desk; +z toward the camera). Handles are grouped by when they rise.
const base = [], act1 = {}, act2 = {}, act3 = {};
const lidZ = (i) => LAP.z0 + 0.15 + i * 0.16;
act1.screenA = pop(screenA, { x: 0, z: lidZ(0), yaw: 0 });
act1.screenB = pop(screenB, { x: 0, z: lidZ(1), yaw: 0 });
act2.screenC = pop(screenC, { x: 0, z: lidZ(2), yaw: 0 });
// the coder on a book stack, right of the laptop, turned toward the screen
const CODER = [13.2, -6.4];
act1.coderType = coderPiece('type', 0.25);
act1.coderAngry = coderPiece('angry', 0.42);
act3.coderCalm = coderPiece('calm', 0.59);
function coderPiece(pose, dz) { return pop(coder(pose), { x: CODER[0], z: CODER[1] + dz, yaw: -0.3, scale: 1.55 }); }
// annoyances (act 1)
act1.phone = pop(phone, { x: -15.5, z: -5, yaw: 0.25 });
act1.adBig = pop(adBig, { x: -0.6, z: -6.2, yaw: 0.04 });
act1.adSkip = pop(adSkip, { x: 5.8, z: -3.4, yaw: -0.12 });
// the CACalm card (act 2): front-left of the laptop, clear of the screen
act2.logo = pop(logoCard, { x: -6.8, z: 0.6, yaw: 0.18 });
// the desk from the start: lamp (back left), mug, pencils, notes, books near the camera, the plant
base.push(pop(lamp, { x: -20.5, z: -12.5, yaw: 0.15 }));
base.push(pop(mug, { x: 18.5, z: 2.6, yaw: -0.2 }));
base.push(pop(pencils, { x: -16.5, z: -14.5, yaw: 0.1 }));
base.push(pop(note('#f2d36a', 'fokus!'), { x: 10.4, z: -13.2, yaw: -0.1 }));
base.push(pop(note('#8fd0c4', 'tugas'), { x: 13.4, z: -12.6, yaw: -0.25 }));
base.push(pop(books(5, 6.4), { x: -24, z: 4, yaw: 0.35 }));
base.push(pop(books(3, 5.2), { x: 26, z: -9, yaw: -0.35 }));
base.push(H.popup(...plant(), { x: 23, z: -16, yaw: -0.2, sway: 0.5, cross: true }));
// big blurred cards at the near edge (they sell the miniature scale)
base.push(pop(books(7, 9), { x: -17, z: 26, yaw: 0.25 }));
base.push(H.popup(...plant(), { x: 19, z: 28, yaw: -0.3, sway: 0.6, scale: 1.3, cross: true }));
base.push(pop(mug, { x: 4, z: 30, yaw: 0.1, scale: 1.6 }));
// the near desk: small things between the laptop and the lens (big and blurred nearest)
const glasses = P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.ink); D.ell(g, -0.95, 0.75, 0.8, 0.7); D.ell(g, 0.95, 0.75, 0.8, 0.7); D.rect(g, -0.3, 0.95, 0.6, 0.18); g.fillStyle = ink('#9fc0d8'); D.ell(g, -0.95, 0.75, 0.6, 0.52); D.ell(g, 0.95, 0.75, 0.6, 0.52); g.fillStyle = ink('#eef4f8', 'print'); D.ell(g, -1.15, 0.95, 0.16, 0.12); D.ell(g, 0.75, 0.95, 0.16, 0.12); }, { w: 4, h: 1.7, name: 'glasses' });
const ball = () => P2.drawnPiece((g, ink) => { g.fillStyle = ink('#efe6d2'); D.ell(g, 0, 0.95, 1.05, 0.95); g.fillStyle = ink('#d3c6aa'); D.poly(g, [[-0.6, 0.6], [0.1, 1.2], [0.7, 0.5], [0.2, 0.9]]); g.fillStyle = ink('#b9aa8c', 'print'); D.rect(g, -0.5, 1.3, 0.9, 0.08); D.rect(g, -0.2, 0.4, 0.7, 0.08); }, { w: 2.4, h: 2.0, name: 'paper ball' });
const chips = textCard(3.4, 4.6, (P) => { P.gradient('#e0704f', '#c8452d'); P.layer((gg) => { gg.beginPath(); gg.ellipse(0, 2.1, 1.2, 1.0, 0, 0, 7); gg.fill(); }, C.amber, { depth: 0.8 }); P.text('KERIPIK', 0, 3.75, { size: 0.5, color: '#fff3e0', weight: 800 }); P.text('pedas', 0, 0.7, { size: 0.42, color: '#ffe6b8', italic: true }); }, 0.25);
const cactus = P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.pot); D.rect(g, -0.9, 0, 1.8, 1.3, 0.2); g.fillStyle = ink('#6a9a5a'); D.rect(g, -0.4, 1.1, 0.8, 2.4, 0.4); D.rect(g, -1.1, 1.9, 0.55, 1.1, 0.25); D.rect(g, -1.1, 1.9, 0.9, 0.45, 0.2); D.rect(g, 0.55, 2.3, 0.5, 0.9, 0.25); D.rect(g, 0.2, 2.3, 0.8, 0.4, 0.2); g.fillStyle = ink('#f2a6b8'); D.ell(g, 0, 3.55, 0.3, 0.22); }, { w: 2.8, h: 4.0, name: 'cactus' });
base.push(pop(glasses, { x: -3.5, z: 12.5, yaw: 0.2 }));
base.push(pop(ball(), { x: 5.5, z: 11, yaw: -0.1 }));
base.push(pop(ball(), { x: 7.4, z: 12.6, yaw: 0.3, scale: 0.8 }));
base.push(pop(chips, { x: -6.5, z: 18, yaw: 0.25 }));
base.push(pop(cactus, { x: 8, z: 18.5, yaw: -0.2 }));
base.push(pop(books(6, 11), { x: 1, z: 27, yaw: 0.05 }));
// the quiet room (act 3)
act3.cloud = pop(cloud, { x: -16.5, z: 2.5, yaw: 0.25 });
act3.cafe = H.popup(null, null, { node: cafe(), height: 5.4, x: -9.5, z: 9.5, yaw: 0.2, level: true });
H.glowing(act3.cafe.group);
act3.timer = pop(timer, { x: 6.5, z: 6.5, yaw: -0.15 });
act3.cat = pop(cat, { x: 1.5, z: 2.6, yaw: 0.0 });
act3.succ = pop(succulent, { x: 12.5, z: 8.5, yaw: -0.2 });
act3.plant2 = H.popup(...plant(), { x: -26, z: -8, yaw: 0.3, sway: 0.5, cross: true, scale: 0.9 });
act3.note = pop(note('#f4a68c', 'tenang :)'), { x: -2.5, z: 9.5, yaw: 0.1 });
const flipFwd = (h) => { h.group.rotation.y += Math.PI; h.pivot.children[0].rotation.y += Math.PI; };
[act1.phone, act1.adBig, act1.adSkip, act1.coderAngry, act2.logo, act3.coderCalm, act3.cloud, act3.cafe, act3.timer, act3.cat, act3.succ, act3.note].forEach(flipFwd);
// screens glow in their own colours (the kit's default glow is a warm window light)
for (const h of [act1.screenA, act1.screenB, act2.screenC]) h.group.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.emissiveMap) m.emissive.set('#ffffff'); });
H.glowing(act1.screenA.group); H.glowing(act1.screenB.group); H.glowing(act2.screenC.group); 
H.lamp(-14.5, 6.5, -10.5, 1.3, 30);   // the lamp's pool (lit by the warm mood)
H.lamp(-9.5, 2.5, 12.5, 0.35, 8);     // the café's door

// ---------------------------------------------------------------------------------------------------------------
// 5. life: rain outside the window, steam from the mug, smoke from the laptop while it lags, the clock
const life = createLife({ scene: H.scene, camera: H.camera, heroHeight: 3.6, seed: 41, wind: [0.2, 0.05], box: { w: 9, d: 2.6, h: 10 } });
life.fallers({ count: 220, cut: 'streak', streak: true, colors: ['#9fb4e0', '#c8d6f2', '#7f98c8'], size: [0.35, 0.6], fall: [4.5, 6], land: 0.2, sway: 0, tumble: 0 });
const RAIN_AT = new THREE.Vector3(-16, 0, -30);
const life2 = createLife({ scene: H.scene, camera: H.camera, heroHeight: 3.6, seed: 43, wind: [0.15, -0.1] });
const steam = [18.5, 3.6, 2.6], smoke = [3, -100, -13.5];
life2.puffs({ at: [steam], perEmitter: 4, life: 4.0, rise: 0.5, size: [0.12, 0.3], colors: ['#f3e8d2', '#ece0c8'], night: 1 });
life2.puffs({ at: [smoke], perEmitter: 5, life: 2.6, rise: 0.8, size: [0.16, 0.42], colors: ['#c8c4cc', '#dedad8'], night: 1 });
const lifeReset = () => { life.reset(RAIN_AT); life2.reset(H.target); };
lifeReset();
H.onRestart(lifeReset);
H.onStep((t, dt) => {
  life.update(dt, RAIN_AT); life2.update(dt, H.target);
  smoke[1] = t > 8.6 && t < 12.6 ? 11.5 : -100;
  minHand.rotation.z = -t * 1.6; hourHand.rotation.z = -0.9 - t * 0.135;
});

// ---------------------------------------------------------------------------------------------------------------
// 6. the film: cues
const at = (t, fn) => H.cue(t, fn);
at(0.25, () => { base.forEach((h, i) => H.fold(h, true, 0.05 * i)); });
at(0.55, () => H.fold(act1.screenA));
at(0.9, () => H.fold(act1.coderType));
// act 1: the frustrations
at(6.5, () => H.fold(act1.phone));
at(7.2, () => H.fold(act1.screenA, false));
at(7.75, () => H.fold(act1.screenB));
at(8.3, () => H.fold(act1.coderType, false));
at(8.75, () => H.fold(act1.coderAngry));
at(9.6, () => H.fold(act1.adBig));
at(10.5, () => H.fold(act1.adSkip));
// act 2: everything folds away, the CACalm card rises, the screen flips to CACalm
at(12.9, () => { H.fold(act1.adSkip, false); H.fold(act1.adBig, false, 0.12); H.fold(act1.phone, false, 0.25); H.fold(act1.screenB, false, 0.35); });
at(14.0, () => H.fold(act2.logo));
at(15.3, () => H.fold(act2.screenC));
// act 3: the quiet room unfolds
at(18.3, () => H.fold(act1.coderAngry, false));
at(18.8, () => H.fold(act3.coderCalm));
at(19.4, () => H.fold(act3.cloud));
at(20.2, () => H.fold(act3.cafe));
at(21.0, () => H.fold(act3.timer));
at(21.6, () => H.fold(act3.plant2));
at(22.3, () => H.fold(act3.cat));
at(23.0, () => H.fold(act3.succ));
at(23.6, () => H.fold(act3.note));

// what is not in the story yet is not on the desk: a card appears lying flat on its cue and is put away once folded
const VIS = [[act1.screenB, 7.0, 99], [act2.screenC, 13.0, 99], [act1.phone, 6.45, 14.5], [act1.adBig, 9.55, 14.6], [act1.adSkip, 10.45, 14.4], [act1.coderType, 0, 9.9], [act1.coderAngry, 8.7, 19.9],
  [act3.coderCalm, 18.75, 99], [act2.logo, 13.95, 99], [act3.cloud, 19.35, 99], [act3.cafe, 20.15, 99], [act3.timer, 20.95, 99], [act3.cat, 22.25, 99], [act3.succ, 22.95, 99], [act3.note, 23.55, 99]];
const visAt = (t) => { for (const [h, a, b] of VIS) h.group.visible = t >= a && t < b; };
H.onStep((t) => visAt(t)); H.onRestart(() => visAt(0)); visAt(0);
// light over time: cold night -> the lamp comes on (19 - 22.5 s)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
H.onStep((t) => H.mixMood('cold', 'warm', smooth(19.2, 22.6, t)));

// the camera: one eased move per act (keys: time, target, azim (rad), pitch (deg), dist)
const KEYS = [
  [0, [6, 4.5, -5], -0.14, 35, 98],
  [6.2, [5.5, 4.5, -5], -0.05, 35, 88],
  [13.2, [-1, 4.5, -5], 0.08, 36, 82],
  [18.2, [-4, 3.5, -2.5], 0.12, 37, 64],
  [30, [-2, 4, 0], -0.18, 44, 100],
  [39, [-2, 4, 0], -0.26, 48, 110],
];
const ease = (u) => u * u * (3 - 2 * u);
const camAt = (t) => {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const [t0, a0, z0, p0, d0] = KEYS[i], [t1, a1, z1, p1, d1] = KEYS[i + 1], u = ease(Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
  const L = (a, b) => a + (b - a) * u, tgt = [L(a0[0], a1[0]), L(a0[1], a1[1]), L(a0[2], a1[2])], azim = L(z0, z1), pitchDeg = L(p0, p1), dist = L(d0, d1);
  return { tgt, yaw: azim, dist, pitchDeg, pos: polarCameraPos({ target: tgt, azim, pitchDeg, dist, time: t, drift: 0.1 }) };
};
const check = checkContinuity(camAt, { duration: 39, fps: 30 });
if (!check.ok) console.warn('camera path jumps', JSON.stringify(check.issues).slice(0, 400));
H.setCameraController((t, dt, ctx) => {
  const c = camAt(t);
  ctx.target.set(...c.tgt); ctx.camera.position.set(...c.pos); ctx.camera.lookAt(ctx.target);
  ctx.fitShadow(ctx.lights, ctx.target);
  // the focus: the screen and the coder in acts 1-2, the CACalm card in act 2, the whole quiet room in act 3
  const f = t < 13.4 ? [3, 4, -8] : t < 18.4 ? [-5, 3, -3] : [-3, 3, -1];
  ctx.setFocus(...f);
  ctx.post.o.focusBand = t < 18 ? 0.3 : 0.36; ctx.post.o.maxBlur = t > 30 ? 20 : 16; ctx.post.apply();
});

// ---------------------------------------------------------------------------------------------------------------
// 7. the overlay: captions fold down like paper strips, the end card folds up (driven by the film clock)
const CAPS = [['c1', 0.9, 5.9], ['c2', 6.5, 12.6], ['c3', 13.4, 17.9], ['c4', 18.6, 23.9], ['c5', 24.3, 29.6]];
const capEl = Object.fromEntries(CAPS.map(([id]) => [id, document.getElementById(id)]));
const endEl = document.getElementById('end'), dimEl = document.getElementById('dim');
const flapIn = (s) => {   // a paper flap: fast rise, ~10 % overshoot, a short quiver (s = seconds since the trigger)
  if (s <= 0) return 0; const w = 2 * Math.PI * 2.2; return 1 - Math.exp(-5.2 * s) * Math.cos(w * s) * (1 + 0.0 * s);
};
function overlay(t) {
  for (const [id, t0, t1] of CAPS) {
    const el = capEl[id], a = flapIn(t - t0), b = t > t1 ? flapIn(t - t1) : 0, k = Math.max(0, Math.min(1.12, a)) * (1 - Math.min(1, b));
    el.style.visibility = k > 0.01 ? 'visible' : 'hidden';
    el.style.transform = `translateX(-50%) rotateX(${(-90 * (1 - k)).toFixed(2)}deg) rotateZ(${(id.charCodeAt(1) % 2 ? -0.8 : 0.7)}deg)`;
  }
  const e = flapIn(t - 30.3), d = smooth(30.0, 31.2, t);
  dimEl.style.opacity = (d * 0.9).toFixed(3);
  endEl.style.visibility = e > 0.01 ? 'visible' : 'hidden';
  endEl.style.transform = `translateX(-50%) rotateX(${(90 * (1 - Math.min(1.1, e))).toFixed(2)}deg)`;
}
H.onStep((t) => overlay(t));
H.onRestart(() => overlay(0));
overlay(0);
window.__film = { camAt, KEYS };

H.start();
