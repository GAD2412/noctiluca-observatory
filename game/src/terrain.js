import { column, row, regionOf, edgeKey, id } from './topology.js';

const STONE = [
  { tile: ['#584d3c', '#876c50', '#6c5842'], vein: '#d6b885', trim: '#cda26c',
    rim: '#b69a76', cap: '#8e7659', face: '#564637', foot: '#282825' },
  { tile: ['#273d47', '#456470', '#344f5d'], vein: '#9fbeca', trim: '#94c9cd',
    rim: '#98afb2', cap: '#5f858f', face: '#2d4d57', foot: '#171f30' },
  { tile: ['#373149', '#665773', '#51475f'], vein: '#b9a7c7', trim: '#d5b98e',
    rim: '#b4a1b6', cap: '#81718a', face: '#4b3c58', foot: '#261c32' },
];

function polygon(ctx, color, points) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fill();
}

function noise(cell, seed, channel) {
  const value = Math.imul(cell + seed + 1, 0x5bd1e995) ^ Math.imul(channel + 1, 0x27d4eb2d);
  return ((value ^ value >>> 13) >>> 0) / 4294967296;
}

function insetLine(ctx, x, y, tx, ty) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tx, ty);
  ctx.stroke();
}

function floorTile(ctx, cell, x, y, size, stone, seed) {
  const shade = ctx.createLinearGradient(x, y, x + size, y + size);
  shade.addColorStop(0, stone.tile[1]);
  shade.addColorStop(.65, stone.tile[2]);
  shade.addColorStop(1, stone.tile[0]);
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, size + .35, size + .35);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 1, y + 1, size - 2, size - 2);
  ctx.clip();

  const grain = noise(cell, seed, 3);
  ctx.strokeStyle = stone.vein;
  for (let line = 0; line < 6; line++) {
    const u = noise(cell, seed, line + 11);
    const bend = noise(cell, seed, line + 32);
    ctx.lineWidth = .35 + .8 * u;
    ctx.globalAlpha = .028 + bend * .11;
    ctx.beginPath();
    ctx.moveTo(x - 4, y + u * size);
    ctx.bezierCurveTo(x + size * .33, y + (u + .29 * bend) * size,
      x + size * .62, y + (u - .2) * size, x + size + 4, y + (u + .12) * size);
    ctx.stroke();
  }
  ctx.globalAlpha = .11;
  ctx.fillStyle = grain > .45 ? '#0e191d' : stone.rim;
  ctx.fillRect(x, y, size, size);
  ctx.restore();

  ctx.strokeStyle = '#10111e55';
  ctx.lineWidth = 1;
  insetLine(ctx, x, y + size - .5, x + size, y + size - .5);
  insetLine(ctx, x + size - .5, y, x + size - .5, y + size);
  if (cell % 7 === 3) inlay(ctx, x + size / 2, y + size / 2, size * .19, regionOf(cell), stone.trim, .33);
}

function inlay(ctx, x, y, radius, region, trim, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = trim;
  ctx.lineWidth = .85;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  if (region === 1) {
    ctx.arc(x, y, radius * .65, Math.PI * .3, Math.PI * 1.7, false);
    ctx.arc(x + radius * .26, y, radius * .58, Math.PI * 1.65, Math.PI * .35, true);
  } else {
    const points = region === 0 ? 8 : 4;
    for (let i = 0; i <= points * 2; i++) {
      const angle = i * Math.PI / points - Math.PI / 2;
      const scale = i % 2 ? .37 : .8;
      ctx.lineTo(x + Math.cos(angle) * radius * scale, y + Math.sin(angle) * radius * scale);
    }
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function wall(ctx, x, y, size, vertical, stone, index) {
  const width = size * .175;
  const rise = size * .14;
  const long = size + width * .35;
  const left = vertical ? x - width / 2 : x - width * .2;
  const top = vertical ? y - width * .2 : y - width / 2;
  const w = vertical ? width : long;
  const h = vertical ? long : width;

  ctx.fillStyle = '#050b13a6';
  ctx.fillRect(left + 1.5, top + rise * .33, w + rise * .92, h + rise * .83);
  polygon(ctx, stone.face, [[left, top + h - rise], [left + w, top + h - rise],
    [left + w + rise * .3, top + h], [left + rise * .3, top + h]]);
  polygon(ctx, stone.foot, [[left + w, top - rise], [left + w + rise * .3, top],
    [left + w + rise * .3, top + h], [left + w, top + h - rise]]);
  ctx.fillStyle = stone.cap;
  ctx.fillRect(left, top - rise, w, h);
  ctx.strokeStyle = stone.rim;
  ctx.lineWidth = 1.35;
  insetLine(ctx, left, top - rise + .75, left + w, top - rise + .75);
  insetLine(ctx, left + .5, top - rise, left + .5, top + h - rise);

  ctx.strokeStyle = stone.face;
  ctx.lineWidth = .9;
  const seam = (.28 + index % 4 * .12) * size;
  if (vertical) insetLine(ctx, left + .5, top - rise + seam, left + w, top - rise + seam);
  else insetLine(ctx, left + seam, top - rise + 1, left + seam, top + h - rise);
  if (index % 7 === 0) {
    ctx.fillStyle = stone.trim;
    if (vertical) ctx.fillRect(left + w * .32, top - rise + seam - 1, w * .38, 2);
    else ctx.fillRect(left + seam - 1, top - rise + h * .32, 2, h * .38);
  }
}

function cliffFace(ctx, x, y, size, stone, region, east, south) {
  const depth = Math.round(size * [.34, .59, .44][region]);
  if (east) {
    const e = x + size - 1;
    polygon(ctx, stone.foot, [[e, y], [e + depth * .42, y + depth * .58],
      [e + depth * .48, y + size + depth * .59], [e, y + size]]);
    ctx.strokeStyle = '#b1aca642';
    insetLine(ctx, e + depth * .18, y + depth * .24, e + depth * .20, y + size + depth * .27);
  }
  if (!south) return;
  const base = y + size;
  const face = ctx.createLinearGradient(x, base - 1, x, base + depth);
  face.addColorStop(0, stone.face);
  face.addColorStop(1, stone.foot);
  polygon(ctx, '#0710188c', [[x - 2, base], [x + size - 1, base],
    [x + size + depth * .54, base + depth * 1.42], [x - 3, base + depth * 1.27]]);
  polygon(ctx, face, [[x, base - 1], [x + size, base - 1],
    [x + size + depth * .22, base + depth], [x + 3, base + depth]]);
  ctx.strokeStyle = stone.trim;
  ctx.globalAlpha = .54;
  ctx.lineWidth = .9;
  insetLine(ctx, x + 1, base + depth * .22, x + size + depth * .05, base + depth * .22);
  insetLine(ctx, x + 3, base + depth * .65, x + size + depth * .10, base + depth * .65);
  ctx.strokeStyle = stone.rim;
  for (let tick = 0; tick < 3; tick++) {
    const xt = x + (tick + .5) * size / 3;
    insetLine(ctx, xt, base + depth * .23, xt + (region === 1 ? -3 : 3), base + depth * .66);
  }
  ctx.globalAlpha = 1;
}

function pier(ctx, x, y, size, stone) {
  const r = size * .09;
  const height = size * .17;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#08111bb3';
  ctx.beginPath();
  ctx.ellipse(r * .7, r * .55, r * 1.5, r * .75, .4, 0, Math.PI * 2);
  ctx.fill();
  const side = ctx.createLinearGradient(-r, 0, r, 0);
  side.addColorStop(0, stone.face);
  side.addColorStop(.54, stone.cap);
  side.addColorStop(1, stone.foot);
  ctx.fillStyle = side;
  ctx.fillRect(-r, -height, 2 * r, height);
  ctx.fillStyle = stone.rim;
  ctx.beginPath();
  ctx.ellipse(0, -height, r, r * .48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function createTerrainLayer(world) {
  const canvas = document.createElement('canvas');
  let signature = '';
  const pad = 54;

  function draw(ctx, size, gap, originX, originY) {
    const key = [size, gap].join(':');
    if (signature !== key) {
      signature = key;
      canvas.width = Math.ceil(world.width * size + gap * 2 + pad * 2);
      canvas.height = Math.ceil(world.height * size + pad * 2);
      const ink = canvas.getContext('2d');
      ink.translate(pad, pad);
      const xOf = cell => (column(cell) * size + regionOf(cell) * gap);
      const yOf = cell => row(cell) * size;

      for (const cell of world.walkable) {
        const col = column(cell);
        const line = row(cell);
        const region = regionOf(cell);
        const east = col % 7 === 6 || !world.walkable.has(id(col + 1, line));
        const south = line === world.height - 1 || !world.walkable.has(id(col, line + 1));
        cliffFace(ink, xOf(cell), yOf(cell), size, STONE[region], region, east, south);
      }
      for (const cell of world.walkable) {
        const stone = STONE[regionOf(cell)];
        floorTile(ink, cell, xOf(cell), yOf(cell), size, stone, world.seed);
      }
      for (const [cell, landmark] of world.landmarks) {
        const region = regionOf(cell);
        const stone = STONE[region];
        const x = xOf(cell) + size / 2;
        const y = yOf(cell) + size / 2;
        const accent = landmark.kind === 'relic' ? '#eec58a' : stone.trim;
        inlay(ink, x, y, size * .43, region, accent, .86);
        if (landmark.kind === 'relic' || landmark.kind === 'exit') {
          for (const [col, row] of [[-.32, -.32], [.32, -.32], [-.32, .32], [.32, .32]]) {
            pier(ink, x + col * size, y + row * size, size, stone);
          }
        }
      }
      for (const cell of world.walkable) {
        const x = xOf(cell);
        const y = yOf(cell);
        const col = column(cell);
        const line = row(cell);
        const stone = STONE[regionOf(cell)];
        const right = id(col + 1, line);
        const down = id(col, line + 1);
        const openWest = col > 0 && world.edgeByKey.get(edgeKey(cell - 1, cell))?.kind === 'bridge';
        if ((col % 7 === 0 || !world.walkable.has(id(col - 1, line))) && !openWest) {
          wall(ink, x, y, size, true, stone, cell);
        }
        if (col === world.width - 1 || !world.edgeByKey.has(edgeKey(cell, right))) {
          wall(ink, x + size, y, size, true, stone, cell + 1);
        }
        if (line === 0 || !world.walkable.has(id(col, line - 1))) wall(ink, x, y, size, false, stone, cell + 2);
        if (line === world.height - 1 || !world.edgeByKey.has(edgeKey(cell, down))) {
          wall(ink, x, y + size, size, false, stone, cell + 3);
        }
      }
    }
    ctx.drawImage(canvas, originX - pad, originY - pad);
  }

  return { draw };
}
