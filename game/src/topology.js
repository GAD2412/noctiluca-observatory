export const WIDTH = 21;
export const HEIGHT = 11;
export const REGIONS = [
  { name: 'Solar Court', note: 'Turn the orrery to wake the Moon Bridge.' },
  { name: 'Lunar Chasm', note: 'Read the crescent seals and cross the chasm.' },
  { name: 'Crown Observatory', note: 'Bring the two calibrated lenses to the Crown.' },
];

export const DIRECTIONS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
};

export const id = (x, y) => y * WIDTH + x;
export const column = cell => cell % WIDTH;
export const row = cell => Math.floor(cell / WIDTH);
export const regionOf = cell => Math.floor(column(cell) / 7);
export const oppositePhase = phase => phase === 'solar' ? 'lunar' : 'solar';
export const edgeKey = (a, b) => a < b ? a + ':' + b : b + ':' + a;
export const farEnd = (edge, cell) => edge.a === cell ? edge.b : edge.a;
export const allowsPassage = (edge, phase) => Boolean(edge && (!edge.phase || edge.phase === phase));

function randomFor(seed) {
  let word = (seed >>> 0) ^ 0x89af37d1;
  return limit => {
    word = (Math.imul(word, 1664525) + 1013904223) >>> 0;
    return Math.floor(word / 4294967296 * limit);
  };
}

function shuffle(items, pick) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

const SPINES = [
  [[1, 5], [2, 5], [2, 4], [3, 4], [4, 4], [4, 5], [5, 5], [6, 5]],
  [[7, 5], [8, 5], [8, 4], [9, 4], [10, 4], [10, 5], [10, 6], [11, 6], [12, 6], [13, 6]],
  [[14, 6], [15, 6], [15, 5], [16, 5], [17, 5], [17, 4], [17, 3], [18, 3], [19, 3],
    [19, 4], [19, 5]],
];

const TERRACES = [
  ['..###..', '.#####.', '#######', '#######', '#######', '#######',
    '#######', '#######', '#######', '.#####.', '..###..'],
  ['.#####.', '######.', '#..###.', '#######', '#######', '#######',
    '#######', '.###.##', '.######', '.#####.', '..###..'],
  ['...#...', '..###..', '.#####.', '.#####.', '#######', '#######',
    '#######', '.#####.', '..####.', '..###..', '...#...'],
];

const RELIC_SITES = [
  { room: [12, 1], door: [12, 2], name: 'The Comet Vault' },
  { room: [8, 9], door: [8, 8], name: 'The Tideglass Vault' },
  { room: [12, 9], door: [12, 8], name: 'The Penumbra Vault' },
];

export const START_SEED = 260121;

export function buildWorld(seed = START_SEED) {
  const pick = randomFor(seed);
  const length = WIDTH * HEIGHT;
  const edges = [];
  const links = Array.from({ length }, () => []);
  const edgeByKey = new Map();
  const parents = Array.from({ length }, (_, i) => i);
  const landmarks = new Map();
  const stations = new Set();
  const walkable = new Set();
  for (let region = 0; region < TERRACES.length; region++) {
    for (let y = 0; y < HEIGHT; y++) {
      for (let localX = 0; localX < 7; localX++) {
        if (TERRACES[region][y][localX] === '#') walkable.add(id(region * 7 + localX, y));
      }
    }
  }
  const start = id(1, 5);
  const exit = id(19, 5);
  const relicSite = RELIC_SITES[pick(RELIC_SITES.length)];
  const relicCell = id(...relicSite.room);

  function addEdge(a, b, kind = 'corridor', phase) {
    const key = edgeKey(a, b);
    if (edgeByKey.has(key)) return;
    const edge = { a, b, kind, phase };
    edges.push(edge);
    links[a].push(edge);
    links[b].push(edge);
    edgeByKey.set(key, edge);
  }

  function find(a) {
    while (a !== parents[a]) {
      parents[a] = parents[parents[a]];
      a = parents[a];
    }
    return a;
  }

  function join(a, b) {
    const first = find(a);
    const second = find(b);
    if (first === second) return false;
    parents[second] = first;
    return true;
  }

  function pave(points) {
    for (let i = 1; i < points.length; i++) {
      const a = id(...points[i - 1]);
      const b = id(...points[i]);
      join(a, b);
      addEdge(a, b);
    }
  }

  for (const path of SPINES) pave(path);
  pave([[10, 4], [10, 3], [11, 3]]);
  pave([[10, 5], [11, 5], [12, 5], [12, 6]]);
  pave([[16, 5], [16, 6], [16, 7], [17, 7], [18, 7]]);

  const shortcutA = id(11, 4);
  const shortcutB = id(11, 5);
  const shortcut = edgeKey(shortcutA, shortcutB);
  for (let region = 0; region < REGIONS.length; region++) {
    const left = region * 7;
    const right = left + 6;
    const candidates = [];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = left; x <= right; x++) {
        if (x < right) candidates.push([id(x, y), id(x + 1, y)]);
        if (y < HEIGHT - 1) candidates.push([id(x, y), id(x, y + 1)]);
      }
    }
    const extra = [];
    for (const [a, b] of shuffle(candidates, pick)) {
      const key = edgeKey(a, b);
      if (!walkable.has(a) || !walkable.has(b) || a === relicCell || b === relicCell || key === shortcut || edgeByKey.has(key)) continue;
      if (join(a, b)) addEdge(a, b);
      else extra.push([a, b]);
    }
    for (const [a, b] of extra.slice(0, [8, 10, 7][region])) addEdge(a, b);
  }

  addEdge(id(6, 5), id(7, 5), 'bridge', 'lunar');
  addEdge(id(13, 6), id(14, 6), 'bridge', 'solar');
  addEdge(shortcutA, shortcutB, 'gate', 'solar');
  addEdge(relicCell, id(...relicSite.door), 'gate', 'lunar');

  function landmark(position, kind, name, extra = {}) {
    const cell = id(...position);
    landmarks.set(cell, { kind, name, region: regionOf(cell), ...extra });
    if (kind === 'phase') stations.add(cell);
  }

  landmark([1, 5], 'start', 'The Meridian');
  landmark([4, 5], 'phase', 'Sun Orrery');
  landmark([10, 5], 'phase', 'Tide Orrery');
  landmark([16, 6], 'phase', 'Crown Orrery');
  landmark([11, 3], 'calibration', 'Lunar Lens', { phase: 'lunar', bit: 1 });
  landmark([17, 3], 'calibration', 'Solar Lens', { phase: 'solar', bit: 2 });
  landmark(relicSite.room, 'relic', relicSite.name);
  landmark([19, 5], 'exit', 'Zenith Gate');

  return { width: WIDTH, height: HEIGHT, seed: seed >>> 0, regions: REGIONS, start, exit,
    edges, links, edgeByKey, landmarks, stations, relicCell, walkable };
}

export function moveTarget(world, cell, phase, key) {
  const vector = DIRECTIONS[key];
  if (!vector) return null;
  const x = column(cell) + vector[0];
  const y = row(cell) + vector[1];
  if (x < 0 || x >= world.width || y < 0 || y >= world.height) return null;
  const next = id(x, y);
  return allowsPassage(world.edgeByKey.get(edgeKey(cell, next)), phase) ? next : null;
}

export function interaction(world, cell, phase, seals, relic) {
  const object = world.landmarks.get(cell);
  if (!object) return null;
  if (object.kind === 'phase') return { kind: 'phase', phase: oppositePhase(phase), label: object.name };
  if (object.kind === 'calibration' && !(seals & object.bit) && object.phase === phase) {
    return { kind: 'calibration', seals: seals | object.bit, label: object.name };
  }
  if (object.kind === 'relic' && !relic) return { kind: 'relic', label: object.name };
  if (object.kind === 'exit' && seals === 3) return { kind: 'escape', label: object.name };
  return null;
}

export function visibleFrom(world, cell, phase, depth = 2) {
  const visible = new Set([cell]);
  const queue = [[cell, 0]];
  for (const [at, distance] of queue) {
    if (distance >= depth) continue;
    for (const edge of world.links[at]) {
      const next = farEnd(edge, at);
      if (visible.has(next) || !allowsPassage(edge, phase)) continue;
      visible.add(next);
      queue.push([next, distance + 1]);
    }
  }
  return visible;
}

export function routeTo(world, start, target, phase, known) {
  if (start === target) return [];
  if (!known.has(target)) return null;
  const cameFrom = new Map([[start, null]]);
  const queue = [start];
  for (const cell of queue) {
    for (const edge of world.links[cell]) {
      const next = farEnd(edge, cell);
      if (!known.has(next) || cameFrom.has(next) || !allowsPassage(edge, phase)) continue;
      cameFrom.set(next, cell);
      if (next === target) {
        const path = [];
        for (let at = next; at !== start; at = cameFrom.get(at)) path.push(at);
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}
