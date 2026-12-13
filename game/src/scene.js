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

const TAU = Math.PI * 2;

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

export function createScene(canvas, world) {
  const W = world.width;
  const H = world.height;

  const terrain = createTerrainLayer(world);
  const ctx = canvas.getContext('2d');
  let cw, ch, dpr, cs, gap, ox, oy;
  let stars = null;
  let cameraX = null;
  let viewScale = 1;
  let viewX = 0;
  let viewY = 0;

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
    for (const cell of world.walkable) {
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
      drawCelestialLens(x, y, cs * .35, lm, Boolean(seals & lm.bit),
        anim?.cell === c && anim.kind === 'calibration' ? anim.p : 0);
    } else if (lm.kind === 'relic') {
      drawVaultPrism(x, y, cs * .35, time, relicFound,
        anim?.cell === c && anim.kind === 'relic' ? anim.p : 0);
    } else if (lm.kind === 'exit') {
      drawExit(x, y, cs * .47, time, seals, anim);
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

  function drawCelestialLens(x, y, r, item, aligned, p) {
    const lunar = item.phase === 'lunar';
    const tone = lunar ? '#bceaf2' : '#ffe0a2';
    const flare = Math.sin(p * Math.PI);
    const height = r * (.75 + flare * .24);
    localLight(x, y, r * (3.1 + 2.2 * flare), lunar ? '#62c4e97a' : '#ee985e81', '#dac79412');
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#111723d9';
    ctx.beginPath();
    ctx.ellipse(0, r * .06, r * .83, r * .33, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#ac906c';
    ctx.lineWidth = r * .075;
    ctx.stroke();

    if (p || aligned) {
      ctx.save();
      ctx.globalAlpha = aligned ? .40 : .43 + .42 * flare;
      ctx.fillStyle = tone;
      ctx.beginPath();
      ctx.moveTo(-r * .15, -height);
      ctx.lineTo(-r * (.28 + p * .77), -r * (1.9 + .7 * flare));
      ctx.lineTo(r * (.29 + p * 1.0), -r * (1.9 + .7 * flare));
      ctx.lineTo(r * .15, -height);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.translate(0, -height);
    const glass = ctx.createRadialGradient(-r * .19, -r * .17, 0, 0, 0, r * .67);
    glass.addColorStop(0, aligned || p ? '#fff7de' : '#75858e');
    glass.addColorStop(.48, tone);
    glass.addColorStop(1, lunar ? '#305469' : '#9b6042');
    ctx.fillStyle = glass;
    ctx.strokeStyle = tone;
    ctx.beginPath();
    ctx.arc(0, 0, r * .53, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#252b38b8';
    ctx.beginPath();
    if (lunar) {
      ctx.arc(-r * .07, 0, r * .34, Math.PI * .28, Math.PI * 1.72, false);
      ctx.arc(r * .14, 0, r * .32, Math.PI * 1.61, Math.PI * .39, true);
    } else {
      for (let i = 0; i <= 16; i++) {
        const angle = i * Math.PI / 8;
        const radius = r * (i % 2 ? .17 : .4);
        ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawVaultPrism(x, y, r, time, found, p) {
    const bloom = Math.sin(Math.PI * p);
    localLight(x, y, r * (2.8 + bloom * 2.2), '#f5b47c80', '#e7894024');
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#cf9659';
    ctx.lineWidth = r * .08;
    for (const scale of [.88, 1.15]) {
      ctx.beginPath();
      ctx.ellipse(0, 1, r * scale, r * scale * .62, 0, 0, TAU);
      ctx.stroke();
    }

    if (!found || p) {
      const lift = r * (.60 + bloom * 1.12);
      const width = r * (.30 + .14 * Math.cos(time * 1.35));
      const prism = ctx.createLinearGradient(-width, -lift, width, 0);
      prism.addColorStop(0, '#793852');
      prism.addColorStop(.37, '#ffdbc0');
      prism.addColorStop(.65, '#f8a071');
      prism.addColorStop(1, '#a35f8a');
      ctx.beginPath();
      ctx.moveTo(0, -lift - r * .61);
      ctx.lineTo(width, -lift);
      ctx.lineTo(0, -lift + r * .42);
      ctx.lineTo(-width, -lift);
      ctx.closePath();
      ctx.fillStyle = prism;
      ctx.fill();
      ctx.strokeStyle = '#ffe5bf';
      ctx.stroke();
      if (p) {
        ctx.strokeStyle = '#f5bd72';
        ctx.globalAlpha = bloom * .8;
        ctx.beginPath();
        ctx.moveTo(-r, r * .23);
        ctx.lineTo(0, -lift - r * .43);
        ctx.lineTo(r, r * .23);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawExit(x, y, r, time, seals, animation) {
    const open = seals === 3;
    const p = animation?.kind === 'escape' ? ease(animation.p) : 0;
    const flare = p ? Math.sin(p * Math.PI) : 0;

    if (open) localLight(x, y - r * .67, r * (3.4 + 2.4 * flare), '#ffd587a6', '#b971a43a');
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#090d1acc';
    ctx.beginPath();
    ctx.ellipse(0, r * .35, r * .92, r * .39, 0, 0, TAU);
    ctx.fill();

    for (const [scale, color, thickness] of [[1.14, '#282533', .18], [1.06, '#b9a27c', .075],
      [.92, '#694d54', .13], [.82, open ? '#ffc982' : '#7f7791', .045]]) {
      const w = r * .62 * scale;
      const base = r * .22;
      const height = r * 1.48 * scale;
      ctx.lineWidth = r * thickness;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(-w, base);
      ctx.lineTo(-w, -height * .49);
      ctx.bezierCurveTo(-w, -height * .85, -w * .24, -height, 0, -height);
      ctx.bezierCurveTo(w * .24, -height, w, -height * .85, w, -height * .49);
      ctx.lineTo(w, base);
      ctx.stroke();
    }

    const slit = r * (open ? .18 + .42 * p : .027);
    const veil = ctx.createLinearGradient(-slit, 0, slit, 0);
    veil.addColorStop(0, '#af737230');
    veil.addColorStop(.50, open ? '#fff0bb' : '#746584');
    veil.addColorStop(1, '#af737230');
    ctx.fillStyle = veil;
    ctx.beginPath();
    ctx.ellipse(0, -r * .48, slit, r * (.64 + .14 * flare), 0, 0, TAU);
    ctx.fill();

    if (open) {
      const gold = '#f4cf83';
      ctx.strokeStyle = gold;
      ctx.lineWidth = r * .036;
      ctx.globalAlpha = .55 + .42 * flare;
      ctx.beginPath();
      ctx.ellipse(0, r * .38, r * (.70 + p * .79), r * (.21 + p * .32), 0, 0, TAU);
      ctx.stroke();
      const altitude = r * (1.65 + 2.3 * p);
      const starY = -altitude + Math.sin(time * 2) * r * .05;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.34);
      ctx.lineTo(0, starY);
      ctx.lineTo(-r * .24 * flare, starY - r * .25);
      ctx.moveTo(0, starY);
      ctx.lineTo(r * .31 * flare, starY - r * .34);
      ctx.stroke();
    }
    ctx.restore();
  }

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

  function focusMechanism(frame, x, y) {
    const event = frame.animation;
    const amount = event && !frame.reducedMotion ? Math.sin(Math.PI * event.p) : 0;
    viewScale = 1 + amount * (event?.kind === 'phase' ? .19 : .12);
    viewX = clamp(x, cw * .27, cw * .73);
    viewY = clamp(y - cs * .4, ch * .25, ch * .72);
    ctx.translate(viewX, viewY);
    ctx.scale(viewScale, viewScale);
    ctx.translate(-viewX, -viewY);
  }

  function draw(frame) {
    if (canvas.clientWidth !== cw || canvas.clientHeight !== ch) resize();
    updateCamera(frame);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { phase, animation, seen } = frame;
    const time = frame.reducedMotion ? 0 : frame.time;
    drawSky(frame);
    const playerX = wx2px(frame.x);
    const playerY = wy2py(frame.y);
    ctx.save();
    focusMechanism(frame, playerX, playerY);
    terrain.draw(ctx, cs, gap, ox, oy);
    shadeTerrain(frame);

    for (const edge of world.edges) {
      if (edge.kind === 'bridge') drawBridge(edge, phase, animation);
      else if (edge.kind === 'gate' && (seen.has(edge.a) || seen.has(edge.b))) drawGate(edge, phase, animation);
    }
    drawPhaseRelay(animation);

    const lunar = (animation?.to ?? phase) === 'lunar';
    localLight(playerX, playerY, cs * 3.45, lunar ? '#90c4ff61' : '#ffc07c66', lunar ? '#78b6dc19' : '#db934223');
    if (animation?.kind === 'phase') {
      const swell = Math.sin(Math.PI * animation.p);
      localLight(playerX, playerY - cs * .28, cs * (2.2 + swell * 3.9),
        lunar ? '#b9e8ff7a' : '#ffc16b86', lunar ? '#78b6dc23' : '#db934239');
    }

    for (const [cell, item] of world.landmarks) {
      if (!seen.has(cell) && cell !== frame.cell) continue;
      const x = px(cell);
      if (x + cs < -30 || x > cw + 30) continue;
      drawLandmark(ctx, cell, item, time, phase, frame.seals, frame.relic, animation);
    }
    drawAstronomer(ctx, playerX, playerY, frame.direction, frame.walking, time, phase);
    ctx.restore();
  }

  // ── hitTest ────────────────────────────────────────────────────────────────────

  function hitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) * (cw / rect.width) - viewX) / viewScale + viewX;
    const sy = ((clientY - rect.top) * (ch / rect.height) - viewY) / viewScale + viewY;
    const land = sx - ox;
    const region = Math.floor(land / (7 * cs + gap));
    const inner = land - region * (7 * cs + gap);
    const col = Math.floor(inner / cs) + 7 * region;
    const line = Math.floor((sy - oy) / cs);
    if (region < 0 || region > 2 || inner >= 7 * cs || line < 0 || line >= H) return null;
    const cell = line * W + col;
    return world.walkable.has(cell) ? cell : null;
  }

  return { draw, hitTest };
}
