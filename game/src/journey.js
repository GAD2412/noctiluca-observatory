import { START_SEED, buildWorld, column, row, moveTarget, interaction,
  visibleFrom, routeTo, regionOf } from './topology.js';

export const STEP_MS = 130;
export const EVENT_MS = { phase: 1160, calibration: 1020, relic: 890, escape: 1640 };

export function createJourney(seed = START_SEED) {
  const world = buildWorld(seed);
  const state = {
    world, cell: world.start, phase: 'solar', seals: 0, relic: false, steps: 0, elapsed: 0,
    mode: 'ready', selected: null, motion: null, event: null, route: [],
    direction: 'ArrowRight', seen: new Set(), visited: new Set([world.start]), notice: '',
  };
  reveal(state);
  return state;
}

function reveal(state) {
  for (const seen of visibleFrom(state.world, state.cell, state.phase)) state.seen.add(seen);
}

export function begin(state) {
  if (state.mode === 'ready' || state.mode === 'paused') state.mode = 'playing';
}

export function togglePause(state) {
  if (state.mode === 'playing') state.mode = 'paused';
  else if (state.mode === 'paused') state.mode = 'playing';
}

export function tryStep(state, key) {
  if (state.mode !== 'playing' || state.motion || state.event) return false;
  const next = moveTarget(state.world, state.cell, state.phase, key);
  if (next === null) return false;
  state.direction = key;
  state.motion = { from: state.cell, to: next, elapsed: 0 };
  state.notice = '';
  return true;
}

export function selectDestination(state, next) {
  if (state.mode !== 'playing' || next === null || state.event) return false;
  const path = routeTo(state.world, state.motion?.to ?? state.cell, next, state.phase, state.seen);
  state.route = path ?? [];
  state.selected = path?.length ? next : null;
  return Boolean(path);
}

export function useLandmark(state) {
  if (state.mode !== 'playing' || state.motion || state.event) return null;
  const effect = interaction(state.world, state.cell, state.phase, state.seals, state.relic);
  if (!effect) {
    state.notice = landmarkHint(state);
    return null;
  }
  state.route = [];
  state.selected = null;
  state.notice = '';
  state.event = { ...effect, cell: state.cell, from: state.phase, to: effect.phase, elapsed: 0 };
  return effect;
}

function finishEvent(state) {
  const event = state.event;
  if (event.kind === 'phase') {
    state.phase = event.phase;
    state.notice = state.phase === 'lunar' ? 'Moon routes aligned' : 'Sun routes aligned';
  }
  if (event.kind === 'calibration') {
    state.seals = event.seals;
    state.notice = event.label + ' calibrated';
  }
  if (event.kind === 'relic') {
    state.relic = true;
    state.notice = event.label + ' discovered';
  }
  if (event.kind === 'escape') state.mode = 'escaped';
  state.event = null;
  reveal(state);
}

function nextRoutedStep(state) {
  const to = state.route.shift();
  if (to === undefined) return;
  const delta = to - state.cell;
  const key = delta === 1 ? 'ArrowRight' : delta === -1 ? 'ArrowLeft'
    : delta === state.world.width ? 'ArrowDown' : 'ArrowUp';
  if (!tryStep(state, key) || state.route.length === 0) {
    state.route = [];
    state.selected = null;
  }
}

export function tick(state, elapsed) {
  if (state.mode !== 'playing') return;
  state.elapsed += elapsed;
  if (state.event) {
    state.event.elapsed += elapsed;
    if (state.event.elapsed >= EVENT_MS[state.event.kind]) finishEvent(state);
    return;
  }
  if (state.motion) {
    state.motion.elapsed += elapsed;
    if (state.motion.elapsed < STEP_MS) return;
    state.cell = state.motion.to;
    state.steps++;
    state.motion = null;
    state.visited.add(state.cell);
    reveal(state);
  }
  if (state.route.length) nextRoutedStep(state);
}

export function sceneFrame(state, time, reduceMotion) {
  const motion = state.motion;
  const ratio = motion ? Math.min(motion.elapsed / STEP_MS, 1) : 0;
  const p = ratio * ratio * (3 - 2 * ratio);
  const x = motion ? column(motion.from) + (column(motion.to) - column(motion.from)) * p : column(state.cell);
  const y = motion ? row(motion.from) + (row(motion.to) - row(motion.from)) * p : row(state.cell);
  const event = state.event;
  const animation = event ? { ...event, p: Math.min(event.elapsed / EVENT_MS[event.kind], 1) } : null;
  return {
    x, y, cell: state.cell, phase: state.phase, time, animation, seen: state.seen, visited: state.visited,
    seals: state.seals, relic: state.relic, direction: state.direction, walking: Boolean(motion),
    reducedMotion: reduceMotion, selected: state.selected,
  };
}

export function landmarkHint(state) {
  const item = state.world.landmarks.get(state.cell);
  if (!item) return '';
  if (item.kind === 'phase') return 'Align ' + item.name;
  if (item.kind === 'calibration' && !(state.seals & item.bit)) {
    return item.phase === state.phase ? 'Calibrate ' + item.name : item.name + ' needs ' + item.phase + ' light';
  }
  if (item.kind === 'relic' && !state.relic) return 'Recover the vault relic';
  if (item.kind === 'exit') return state.seals === 3 ? 'Open the Zenith Gate' : 'Calibrate both lenses';
  return '';
}

export function currentGoal(state) {
  if (state.mode === 'escaped') return 'The observatory is awake';
  const region = regionOf(state.cell);
  if (region === 0) {
    return state.phase === 'solar' ? 'Turn the Sun Orrery' : 'Cross the Moon Bridge';
  }
  if (!(state.seals & 1)) {
    if (region === 2) {
      return state.phase === 'lunar' ? 'Turn the Crown Orrery' : 'Return to the Lunar Chasm';
    }
    return state.phase === 'lunar' ? 'Calibrate the Lunar Lens' : 'Turn the Tide Orrery to Lunar';
  }
  if (region === 1) {
    return state.phase === 'solar' ? 'Cross the Sun Bridge' : 'Turn the Tide Orrery to Solar';
  }
  if (state.seals === 3) return 'Reach the Zenith Gate';
  return state.phase === 'solar' ? 'Calibrate the Solar Lens' : 'Turn the Crown Orrery to Solar';
}
