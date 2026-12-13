/**
 * scene.js — Noctiluca Observatory canvas renderer
 * createScene(canvas, world) → { draw(frame), hitTest(clientX, clientY) }
 *
 * World shape: { width, height, seed, edges, landmarks, links, regions }
 * Frame shape: { x, y, cell, phase, time, animation, seen, visited, seals, relic,
 *                direction, walking, reducedMotion }
 */

import { column, row, regionOf, farEnd, allowsPassage } from './topology.js';
import { createTerrainLayer } from './terrain.js';

// ─── Palette ─────────────────────────────────────────────────────────────────

const P = {
  // Solar Court  (warm brass, ochre, terracotta)
  solar: {
    sky:    '#1a1008',
    floor:  '#5c3a1e',
    slab:   '#7a4f28',
    slabHi: '#c4883c',
    slabSh: '#3a2010',
    wall:   '#8b5e2c',
    wallHi: '#d4a060',
    wallSh: '#2a1808',
    engrave:'#c49830',
    glow:   '#ffb84a',
    chasim: '#0d0808',
  },
  // Lunar Chasm  (steel-blue, teal, silver)
  lunar: {
    sky:    '#060c14',
    floor:  '#1a2a3a',
    slab:   '#243448',
    slabHi: '#4a7090',
    slabSh: '#0e1820',
    wall:   '#2c4460',
    wallHi: '#6090b8',
    wallSh: '#080e18',
    engrave:'#50a0c8',
    glow:   '#80d0ff',
    chasm:  '#040810',
  },
  // Crown Observatory  (deep indigo, gold accent)
  crown: {
    sky:    '#08060e',
    floor:  '#1c1830',
    slab:   '#28243e',
    slabHi: '#5040a0',
    slabSh: '#100c20',
    wall:   '#382c60',
    wallHi: '#8060d8',
    wallSh: '#0e0a1a',
    engrave:'#b890ff',
    glow:   '#d0b0ff',
    chasm:  '#02020a',
  },
  // Shared
  gate:    '#c0a040',
  gateDim: '#40300a',
  bridge:  '#8b7040',
  bridgeHi:'#d0a060',
  relicGlow:'#ff8040',
  exitGlow: '#ffe060',
  phaseStation:'#ffffff',
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function pal(regionIdx, key) {
  if (regionIdx === 0) return P.solar[key]  ?? P.solar.glow;
  if (regionIdx === 1) return P.lunar[key]  ?? P.lunar.glow;
  return P.crown[key] ?? P.crown.glow;
}

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpColor(a, b, t) {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(lerp(ar, br, t));
  const g = Math.round(lerp(ag, bg, t));
  const bl = Math.round(lerp(ab, bb, t));
  return `rgb(${r},${g},${bl})`;
}

// ─── Main factory ─────────────────────────────────────────────────────────────

export function createScene(canvas, world) {
  const W = world.width;
  const H = world.height;

  const terrain = createTerrainLayer(world);
  const ctx = canvas.getContext('2d');
  let cw, ch, dpr, cs, gap, ox, oy;
  let stars = null;
  let cameraX = null;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = canvas.clientWidth;
    ch = canvas.clientHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    cs = Math.max(23, Math.floor(Math.min(cw / 15.8, (ch - 132) / H)));
    gap = Math.round(cs * .8);
    ox = 0;
    oy = Math.round(Math.max(59, (ch - cs * H) * .51));
    cameraX = null;
    stars = null;
  }
  resize();

  const trackX = cell => cell * cs + Math.floor(cell / 7) * gap;
  const px = cell => ox + trackX(column(cell));
  const py = cell => oy + row(cell) * cs;
  const wx2px = x => ox + lerp(trackX(Math.floor(x)), trackX(Math.ceil(x)), x % 1) + cs / 2;
  const wy2py = y => oy + y * cs + cs / 2;

  function updateCamera(frame) {
    const full = W * cs + gap * 2;
    const focus = cw * .47 - (wx2px(frame.x) - ox);
    const ideal = full + 64 <= cw ? (cw - full) / 2 : clamp(focus, cw - full - 33, 32);
    cameraX = cameraX === null || frame.reducedMotion ? ideal : lerp(cameraX, ideal, .12);
    ox = Math.round(cameraX);
  }

  // ── Draw helpers ─────────────────────────────────────────────────────────────

  function bevel(ctx, x, y, w, h, color, hiColor, shColor, depth = 3) {
    // Fill
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    // Top/left highlight
    ctx.fillStyle = hiColor;
    ctx.fillRect(x, y, w, depth);
    ctx.fillRect(x, y, depth, h);
    // Bottom/right shadow
    ctx.fillStyle = shColor;
    ctx.fillRect(x, y + h - depth, w, depth);
    ctx.fillRect(x + w - depth, y, depth, h);
  }

  function drawSky(frame) {
    const light = frame.animation?.kind === 'phase' ? frame.animation.to : frame.phase;
    const lunar = light === 'lunar';
    const sky = ctx.createLinearGradient(0, 0, cw * .3, ch);
    sky.addColorStop(0, lunar ? '#101d35' : '#242136');
    sky.addColorStop(.72, lunar ? '#0a1728' : '#111c2a');
    sky.addColorStop(1, '#080f1b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cw, ch);

    if (!stars) {
      let seed = world.seed ^ 0x74756c65;
      const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
      stars = Array.from({ length: 128 }, () => [random() * cw, random() * ch, random(), random()]);
    }
    for (const [x, y, magnitude, angle] of stars) {
      ctx.globalAlpha = .2 + magnitude * .45;
      ctx.fillStyle = angle < .2 ? '#f5d3a0' : '#d8e5ff';
      ctx.fillRect(x, y, .6 + magnitude, .6 + magnitude);
    }
    ctx.globalAlpha = 1;

    const halo = ctx.createRadialGradient(cw * .56, ch * .83, ch * .01, cw * .56, ch * .83, cw * .63);
    halo.addColorStop(0, lunar ? '#649ce64a' : '#c0874638');
    halo.addColorStop(.55, lunar ? '#3f64c323' : '#96588320');
    halo.addColorStop(1, '#10243900');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, cw, ch);

    ctx.save();
    ctx.strokeStyle = lunar ? '#7fb9d633' : '#ddb17322';
    ctx.lineWidth = 1;
    ctx.translate(cw * .70, ch * .51);
    for (const radius of [ch * .42, ch * .47, ch * .56]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.5, radius, -.29, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function shadeTerrain(frame) {
    const activeRegion = regionOf(frame.cell);
    for (let cell = 0; cell < world.links.length; cell++) {
      const x = px(cell);
      if (x + cs < -20 || x > cw + 20) continue;
      const y = py(cell);
      const sameRegion = regionOf(cell) === activeRegion;
      const darkness = frame.visited.has(cell) ? .04 : frame.seen.has(cell) ? .13 : sameRegion ? .48 : .62;
      ctx.fillStyle = `rgba(7,13,26,${darkness})`;
      ctx.fillRect(x, y, cs + .1, cs + .1);
    }
  }

  function localLight(x, y, radius, inner, outer) {
    const glimmer = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glimmer.addColorStop(0, inner);
    glimmer.addColorStop(.55, outer);
    glimmer.addColorStop(1, '#13253b00');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = glimmer;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  function ease(amount) {
    const p = clamp(amount, 0, 1);
    return p * p * (3 - 2 * p);
  }

  function mechanismTravel(edge, phase, animation) {
    if (animation?.kind !== 'phase') return Number(allowsPassage(edge, phase));
    const fraction = ease((animation.p - .27) / .71);
    return allowsPassage(edge, animation.from) ? 1 - fraction : fraction;
  }

  function drawGate(edge, phase, animation) {
    const open = mechanismTravel(edge, phase, animation);
    const axis = row(edge.a) === row(edge.b);
    const x = (px(edge.a) + px(edge.b) + cs) / 2;
    const y = (py(edge.a) + py(edge.b) + cs) / 2;
    const light = edge.phase === 'lunar' ? '#9cd5e2' : '#f7ca85';
    const deck = cs * .40;
    const thickness = cs * .18;
    ctx.save();
    ctx.translate(x, y);
    if (!axis) ctx.rotate(Math.PI / 2);
    for (const sign of [-1, 1]) {
      const anchor = sign * deck;
      ctx.fillStyle = '#20212a';
      ctx.fillRect(-thickness * .85, anchor - cs * .09, thickness * 1.7, cs * .18);
      ctx.strokeStyle = '#c2a171';
      ctx.strokeRect(-thickness * .85, anchor - cs * .09, thickness * 1.7, cs * .18);
      const blade = deck * (1 - .92 * open);
      const top = sign < 0 ? anchor : anchor - blade;
      const metal = ctx.createLinearGradient(-thickness, top, thickness, top);
      metal.addColorStop(0, '#3c3134');
      metal.addColorStop(.53, light);
      metal.addColorStop(1, '#5a4c48');
      ctx.fillStyle = metal;
      ctx.fillRect(-thickness / 2, top, thickness, blade + 1);
      ctx.strokeStyle = '#171c2a';
      for (let line = 1; line <= 3; line++) {
        ctx.beginPath();
        ctx.moveTo(-thickness / 2, top + line * blade / 4);
        ctx.lineTo(thickness / 2, top + line * blade / 4);
        ctx.stroke();
      }
    }
    if (open < .55) {
      ctx.fillStyle = '#101d2a';
      ctx.beginPath();
      ctx.arc(0, 0, cs * .12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = light;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold ' + Math.round(cs * .20) + 'px Georgia';
      ctx.fillText(edge.phase === 'lunar' ? '☽' : '☉', 0, .7);
    }
    ctx.restore();
  }

  function drawBridge(edge, phase, animation) {
    const extension = mechanismTravel(edge, phase, animation);
    const left = Math.min(px(edge.a), px(edge.b)) + cs - cs * .09;
    const right = Math.max(px(edge.a), px(edge.b)) + cs * .09;
    const y = py(edge.a) + cs / 2;
    const deckWidth = cs * .46;
    const length = right - left;
    const extent = length * extension;
    const light = edge.phase === 'solar' ? '#f7cd8c' : '#a6ebff';

    ctx.fillStyle = '#030714a6';
    ctx.fillRect(left + 4, y - deckWidth * .28, Math.max(4, extent), deckWidth + cs * .15);
    if (extent > 1) {
      const bronze = ctx.createLinearGradient(0, y - deckWidth / 2, 0, y + deckWidth / 2);
      bronze.addColorStop(0, '#7d654c');
      bronze.addColorStop(.27, edge.phase === 'solar' ? '#bea067' : '#8ca6ac');
      bronze.addColorStop(.72, '#64594e');
      bronze.addColorStop(1, '#403642');
      ctx.fillStyle = bronze;
      ctx.fillRect(left, y - deckWidth / 2, extent, deckWidth);
      ctx.strokeStyle = '#17212ddd';
      for (let plank = left + 6; plank < left + extent - 1; plank += Math.max(5, cs * .13)) {
        ctx.beginPath();
        ctx.moveTo(plank, y - deckWidth / 2);
        ctx.lineTo(plank, y + deckWidth / 2);
        ctx.stroke();
      }
      ctx.strokeStyle = light;
      ctx.lineWidth = Math.max(1, cs * .032);
      ctx.beginPath();
      ctx.moveTo(left, y - deckWidth / 2);
      ctx.lineTo(left + extent, y - deckWidth / 2);
      ctx.moveTo(left, y + deckWidth / 2);
      ctx.lineTo(left + extent, y + deckWidth / 2);
      ctx.stroke();
      ctx.fillStyle = light;
      ctx.fillRect(left + extent - 2, y - deckWidth / 2, 2, deckWidth);
    }

    for (const x of [left, right]) {
      ctx.fillStyle = '#262b30';
      ctx.fillRect(x - 3, y - deckWidth * .62, 6, deckWidth * 1.24);
      ctx.fillStyle = light;
      for (const dy of [-deckWidth * .60, deckWidth * .47]) ctx.fillRect(x - 3, y + dy, 6, 3);
    }
  }

  // ── Landmark decorations ─────────────────────────────────────────────────────

  function drawLandmark(ctx, c, lm, time, phase, seals, relicFound, anim) {
    const x = px(c) + cs / 2;
    const y = py(c) + cs / 2;
    const r = cs * 0.32;

    ctx.save();
    if (lm.kind === 'start') {
      // Compass rose
      ctx.strokeStyle = '#c8a040';
      ctx.lineWidth = Math.max(1, cs * 0.04);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3);
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, r * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = '#c8a040';
      ctx.fill();

    } else if (lm.kind === 'phase') {
      drawArmillarySphere(ctx, x, y, cs * .47, phase, time, anim?.cell === c ? anim : null);

    } else if (lm.kind === 'calibration') {
      // Glowing beacon
      const bit = lm.bit ?? 0;
      const active = (seals & bit) !== 0;
      const glow = active ? 1 : 0.3 + 0.2 * Math.sin(time * 2 + bit);
      ctx.globalAlpha = glow;
      // Outer ring
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = active ? P.exitGlow : '#888888';
      ctx.lineWidth = Math.max(2, cs * 0.06);
      ctx.stroke();
      // Inner dot
      ctx.beginPath();
      ctx.arc(x, y, r * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = active ? P.exitGlow : '#555555';
      ctx.fill();
      // Conduit rays when active
      if (active) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + time * 0.5;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5);
          ctx.lineTo(x + Math.cos(a) * r * 1.1, y + Math.sin(a) * r * 1.1);
          ctx.strokeStyle = P.exitGlow;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

    } else if (lm.kind === 'relic') {
      // Relic chamber doorway
      const found = relicFound;
      ctx.globalAlpha = found ? 0.4 : 0.8 + 0.2 * Math.sin(time * 1.5);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = P.relicGlow;
      ctx.lineWidth = Math.max(2, cs * 0.08);
      ctx.stroke();
      if (!found) {
        // Question mark
        ctx.font = `bold ${Math.max(10, cs * 0.4)}px serif`;
        ctx.fillStyle = P.relicGlow;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', x, y);
      } else {
        ctx.font = `${Math.max(10, cs * 0.35)}px serif`;
        ctx.fillStyle = P.relicGlow;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', x, y);
      }

    } else if (lm.kind === 'exit') {
      drawExit(ctx, x, y, r, time, seals, anim);
    }
    ctx.restore();
  }

  function drawArmillarySphere(ctx, x, y, r, phase, time, animation) {
    const progress = animation?.kind === 'phase' ? ease(animation.p) : 0;
    const target = animation?.to ?? phase;
    const glow = target === 'solar' ? '#ffd484' : '#b5efff';
    const axisY = y - r * .48;
    localLight(x, y, r * 2.7, target === 'solar' ? '#ffba695c' : '#79b6ea62', '#d3bd6f0a');
    ctx.save();
    ctx.fillStyle = '#07101b9a';
    ctx.beginPath();
    ctx.ellipse(x + r * .24, y + r * .26, r * .93, r * .44, .12, 0, Math.PI * 2);
    ctx.fill();

    const brass = ctx.createLinearGradient(x - r, axisY, x + r, y + r);
    brass.addColorStop(0, '#73513a');
    brass.addColorStop(.38, '#ffdf9b');
    brass.addColorStop(.56, '#94734f');
    brass.addColorStop(.82, '#ca9e65');
    brass.addColorStop(1, '#514132');
    ctx.fillStyle = '#352a30';
    ctx.beginPath();
    ctx.ellipse(x, y + r * .1, r * .71, r * .31, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = brass;
    ctx.lineWidth = r * .12;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, axisY);
    ctx.stroke();

    ctx.translate(x, axisY);
    for (let i = 0; i < 3; i++) {
      const angle = [0.22, .72, 1.89][i] + Math.sin(time * .63 + i) * .15 + progress * Math.PI * (1 + i * .53);
      ctx.save();
      ctx.rotate(angle);
      const major = r * (1.0 - i * .10);
      const minor = r * (.63 + (i % 2) * .24);
      ctx.lineWidth = Math.max(2, r * (.11 - i * .012));
      ctx.strokeStyle = brass;
      ctx.beginPath();
      ctx.ellipse(0, 0, major, minor, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = i === 1 ? glow : '#eed5a2';
      ctx.lineWidth = 1;
      for (let mark = 0; mark < 16; mark++) {
        const theta = mark * Math.PI / 8;
        const alpha = Math.cos(theta);
        const beta = Math.sin(theta);
        ctx.beginPath();
        ctx.moveTo(alpha * major * .88, beta * minor * .88);
        ctx.lineTo(alpha * major, beta * minor);
        ctx.stroke();
      }
      ctx.restore();
    }

    const star = ctx.createRadialGradient(-r * .12, -r * .1, 0, 0, 0, r * .29);
    star.addColorStop(0, '#fffcdb');
    star.addColorStop(.54, glow);
    star.addColorStop(1, phase === 'solar' ? '#ac602e' : '#356284');
    ctx.fillStyle = star;
    ctx.beginPath();
    ctx.arc(0, 0, r * (.20 + .12 * Math.sin(progress * Math.PI)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawExit(ctx, x, y, r, time, seals, anim) {
    const isUnlocked = seals === 3; // both calibrations done
    const escaping = anim && anim.kind === 'escape';
    const p = escaping ? anim.p : 0;

    if (!isUnlocked && !escaping) {
      // Locked portal
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#888888';
      ctx.lineWidth = Math.max(2, r * 0.1);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = `${Math.max(10, r * 0.7)}px serif`;
      ctx.fillStyle = '#888888';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔒', x, y);
      return;
    }

    // Unlocked — glowing stargate
    const gp = escaping ? p : (0.5 + 0.5 * Math.sin(time * 2));
    const outerR = r * (1 + gp * 0.5);
    const grad = ctx.createRadialGradient(x, y, r * 0.1, x, y, outerR);
    grad.addColorStop(0, `rgba(255,230,80,${0.9 + p * 0.1})`);
    grad.addColorStop(0.5, `rgba(180,100,255,${0.6 + p * 0.4})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.arc(x, y, outerR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Spinning rings
    for (let i = 0; i < 4; i++) {
      const a = time * (1 + i * 0.4) * (i % 2 ? 1 : -1);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.strokeStyle = `rgba(255,230,80,${0.7 + p * 0.3})`;
      ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * (0.9 - i * 0.15), r * (0.4 - i * 0.05), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Star burst escape
    if (escaping) {
      ctx.save();
      ctx.globalAlpha = p * 0.8;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const len = r * (1 + p * 2);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.strokeStyle = P.exitGlow;
        ctx.lineWidth = Math.max(1, r * 0.04);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ── Astronomer (player) ───────────────────────────────────────────────────────

  function drawAstronomer(ctx, px2, py2, direction, walking, time, phase) {
    const r = cs * .34;
    ctx.save();
    ctx.translate(px2, py2);

    ctx.fillStyle = '#080d19a8';
    ctx.beginPath();
    ctx.ellipse(1, r * .42, r * .76, r * .35, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cape
    const capeColor = phase === 'solar' ? '#a73e36' : '#485d9a';
    const walkOff = walking ? Math.sin(time * 8) * r * 0.15 : 0;
    ctx.save();
    ctx.rotate(walkOff * 0.3);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.3);
    ctx.lineTo(-r * 0.6, r * 0.6 + walkOff);
    ctx.lineTo(r * 0.6, r * 0.6 - walkOff);
    ctx.closePath();
    ctx.fillStyle = capeColor;
    ctx.globalAlpha = 0.95;
    ctx.fill();
    ctx.strokeStyle = phase === 'solar' ? '#f1a579' : '#acc9f1';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Body
    ctx.beginPath();
    ctx.ellipse(0, r * 0.1, r * 0.3, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = phase === 'solar' ? '#5c3010' : '#202848';
    ctx.fill();

    // Head
    ctx.beginPath();
    ctx.arc(0, -r * 0.35, r * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#e8c090';
    ctx.fill();

    // Hat
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, -r * 0.4);
    ctx.lineTo(r * 0.35, -r * 0.4);
    ctx.lineTo(r * 0.15, -r * 1.0);
    ctx.lineTo(-r * 0.15, -r * 1.0);
    ctx.closePath();
    ctx.fillStyle = '#1a1a1a';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.42, r * 0.4, r * 0.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2a2a2a';
    ctx.fill();

    // Lantern
    const lanternX = r * 0.55;
    const lanternY = r * 0.1 + (walking ? Math.sin(time * 8) * r * 0.1 : 0);
    const lanternGlow = 0.7 + 0.3 * Math.sin(time * 3.7);
    // Glow aura
    const lgrad = ctx.createRadialGradient(lanternX, lanternY, 0, lanternX, lanternY, r * 0.8);
    lgrad.addColorStop(0, `rgba(255,180,60,${lanternGlow * 0.5})`);
    lgrad.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.beginPath();
    ctx.arc(lanternX, lanternY, r * 0.8, 0, Math.PI * 2);
    ctx.fillStyle = lgrad;
    ctx.fill();
    // Lantern body
    ctx.fillStyle = '#c0a030';
    ctx.fillRect(lanternX - r * 0.1, lanternY - r * 0.15, r * 0.2, r * 0.3);
    ctx.beginPath();
    ctx.arc(lanternX, lanternY, r * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,220,80,${lanternGlow})`;
    ctx.fill();

    // Eye direction dot
    const eyeDir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const [ex, ey] = eyeDir[direction] ?? [0, 1];
    ctx.beginPath();
    ctx.arc(ex * r * 0.1, -r * 0.35 + ey * r * 0.08, r * 0.07, 0, Math.PI * 2);
    ctx.fillStyle = '#1a1a1a';
    ctx.fill();

    ctx.restore();
  }

  let relayKey;
  let relayCells = [];

  function relayRoute(origin, target) {
    const key = origin + ':' + target;
    if (relayKey === key) return relayCells;
    relayKey = key;
    const queue = [origin];
    const previous = new Map([[origin, null]]);
    for (const cell of queue) {
      if (cell === target) break;
      for (const edge of world.links[cell]) {
        const next = farEnd(edge, cell);
        if (!previous.has(next)) {
          previous.set(next, cell);
          queue.push(next);
        }
      }
    }
    relayCells = [];
    for (let cell = target; cell !== null && cell !== undefined; cell = previous.get(cell)) relayCells.push(cell);
    relayCells.reverse();
    return relayCells;
  }

  function drawPhaseRelay(animation) {
    if (animation?.kind !== 'phase') return;
    const destination = world.edges.find(edge => edge.kind === 'bridge' && edge.phase === animation.to);
    const distance = cell => Math.abs(column(cell) - column(animation.cell)) + Math.abs(row(cell) - row(animation.cell));
    const stop = distance(destination.a) <= distance(destination.b) ? destination.a : destination.b;
    const path = relayRoute(animation.cell, stop);
    const color = animation.to === 'solar' ? '#ffd184' : '#a5e8ff';
    const progress = ease((animation.p - .09) / .73) * (path.length - 1);
    if (!progress) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const [width, opacity] of [[cs * .17, .10], [cs * .085, .40], [cs * .032, .97]]) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = opacity;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(px(path[0]) + cs / 2, py(path[0]) + cs / 2);
      for (let i = 1; i < path.length; i++) {
        const fraction = clamp(progress - i + 1, 0, 1);
        const previous = path[i - 1];
        const current = path[i];
        ctx.lineTo(lerp(px(previous), px(current), fraction) + cs / 2, lerp(py(previous), py(current), fraction) + cs / 2);
        if (fraction < 1) break;
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ── Calibration animation ─────────────────────────────────────────────────────

  function drawCalibrationAnim(ctx, anim, time) {
    if (!anim || anim.kind !== 'calibration') return;
    const p = anim.p;
    const cx2 = px(anim.cell) + cs / 2;
    const cy2 = py(anim.cell) + cs / 2;
    ctx.save();
    ctx.globalAlpha = p * 0.9;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + time;
      const r2 = cs * (0.5 + p);
      ctx.beginPath();
      ctx.moveTo(cx2, cy2);
      ctx.lineTo(cx2 + Math.cos(a) * r2, cy2 + Math.sin(a) * r2);
      ctx.strokeStyle = P.exitGlow;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // ── Region boundary marker ────────────────────────────────────────────────────

  function draw(frame) {
    if (canvas.clientWidth !== cw || canvas.clientHeight !== ch) resize();
    updateCamera(frame);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { phase, animation, seen } = frame;
    const time = frame.reducedMotion ? 0 : frame.time;
    drawSky(frame);
    terrain.draw(ctx, cs, gap, ox, oy);
    shadeTerrain(frame);

    for (const edge of world.edges) {
      if (edge.kind === 'bridge') drawBridge(edge, phase, animation);
      else if (edge.kind === 'gate' && (seen.has(edge.a) || seen.has(edge.b))) drawGate(edge, phase, animation);
    }
    drawPhaseRelay(animation);

    const playerX = wx2px(frame.x);
    const playerY = wy2py(frame.y);
    const lunar = (animation?.to ?? phase) === 'lunar';
    localLight(playerX, playerY, cs * 3.45, lunar ? '#90c4ff61' : '#ffc07c66', lunar ? '#78b6dc19' : '#db934223');

    for (const [cell, item] of world.landmarks) {
      if (!seen.has(cell) && cell !== frame.cell) continue;
      const x = px(cell);
      if (x + cs < -30 || x > cw + 30) continue;
      drawLandmark(ctx, cell, item, time, phase, frame.seals, frame.relic, animation);
    }
    drawCalibrationAnim(ctx, animation, time);
    drawAstronomer(ctx, playerX, playerY, frame.direction, frame.walking, time, phase);
  }

  // ── hitTest ────────────────────────────────────────────────────────────────────

  function hitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * (cw / rect.width);
    const sy = (clientY - rect.top)  * (ch / rect.height);
    const land = sx - ox;
    const region = Math.floor(land / (7 * cs + gap));
    const inner = land - region * (7 * cs + gap);
    const col = Math.floor(inner / cs) + 7 * region;
    const line = Math.floor((sy - oy) / cs);
    if (region < 0 || region > 2 || inner >= 7 * cs || line < 0 || line >= H) return null;
    return line * W + col;
  }

  return { draw, hitTest };
}
