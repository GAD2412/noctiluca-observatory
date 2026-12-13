import { START_SEED, DIRECTIONS, regionOf, interaction } from './topology.js';
import { begin, createJourney, currentGoal, landmarkHint, sceneFrame, selectDestination,
  tick, togglePause, tryStep, useLandmark } from './journey.js';
import { createChart } from './chart.js';
import { createScene } from './scene.js';
import { createChimes } from './audio.js';

const keyAliases = { w: 'ArrowUp', a: 'ArrowLeft', s: 'ArrowDown', d: 'ArrowRight' };
const modes = { ready: 'Enter the observatory', paused: 'Resume journey' };
const roman = ['I', 'II', 'III'];
const fields = Object.fromEntries([...document.querySelectorAll('[id]')].map(el => [el.id, el]));
const app = document.querySelector('.observatory');
const chimes = createChimes();
const held = new Set();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const querySeed = new URL(location.href).searchParams.get('seed');
const initialSeed = querySeed && /^\d{1,10}$/.test(querySeed) ? Number(querySeed) >>> 0 : START_SEED;
let journey;
let scene;
let chart;
let shownMode;
let lastTime = performance.now();

function text(element, value) {
  if (element.textContent !== String(value)) element.textContent = value;
}
function formatTime(ms) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function setJourney(seed, startNow) {
  journey = createJourney(seed);
  scene = createScene(fields.maze, journey.world);
  chart = createChart(fields.map, journey.world);
  held.clear();
  shownMode = undefined;
  if (startNow) begin(journey);
}

function recordJourney() {
  const key = 'noctiluca:v1:' + journey.world.seed;
  const result = { time: Math.round(journey.elapsed), steps: journey.steps };
  const valid = old => old && Number.isFinite(old.time) && old.time >= 0 && Number.isInteger(old.steps) && old.steps >= 0;
  try {
    const old = JSON.parse(localStorage.getItem(key));
    const best = valid(old) && old.time <= result.time ? old : result;
    localStorage.setItem(key, JSON.stringify(best));
    return best;
  } catch {
    return result;
  }
}

function showResult() {
  const best = recordJourney();
  const values = [
    ['Time', formatTime(journey.elapsed)],
    ['Steps', journey.steps],
    ['Charted', Math.floor(journey.seen.size / journey.world.walkable.size * 100) + '%'],
    ['Lenses', '2 / 2'],
    ['Vault relic', journey.relic ? 'Found' : 'Missed'],
    ['Best time', formatTime(best.time)],
  ];
  fields.result.replaceChildren(...values.map(([title, value]) => {
    const item = document.createElement('div');
    const label = document.createElement('dt');
    const number = document.createElement('dd');
    label.textContent = title;
    number.textContent = value;
    item.append(label, number);
    return item;
  }));
}

function updateMode() {
  const mode = journey.mode;
  if (shownMode === mode) return;
  const previous = shownMode;
  shownMode = mode;
  app.dataset.mode = mode;
  fields.overlay.hidden = mode === 'playing';
  fields.result.hidden = mode !== 'escaped';
  fields.start.hidden = mode === 'escaped';
  fields.replay.hidden = mode !== 'escaped' && mode !== 'paused';
  fields['new-seed'].hidden = mode !== 'escaped';
  fields.pause.disabled = mode === 'ready' || mode === 'escaped';
  fields.pause.firstChild.nodeValue = mode === 'paused' ? 'Resume ' : 'Pause ';
  if (mode === 'ready') {
    text(fields['overlay-title'], 'Noctiluca');
    text(fields['overlay-copy'], 'Wake the observatory. Align its Sun and Moon instruments to reshape the maze and restore both lenses.');
  } else if (mode === 'paused') {
    text(fields['overlay-title'], 'Journey paused');
    text(fields['overlay-copy'], 'The observatory will wait.');
  } else if (mode === 'escaped') {
    text(fields['overlay-title'], 'Zenith restored');
    text(fields['overlay-copy'], 'Both lenses are alight. You have opened the gate and escaped the observatory.');
    showResult();
  }
  if (modes[mode]) text(fields.start, modes[mode]);
  if (previous === 'playing' && mode === 'paused') fields.start.focus({ preventScroll: true });
  if (mode === 'escaped') fields.replay.focus({ preventScroll: true });
  if (mode === 'playing' && fields.overlay.contains(document.activeElement)) document.activeElement.blur();
}

function displayFrame(now) {
  const dt = Math.min(Math.max(now - lastTime, 0), 100);
  lastTime = now;
  tick(journey, dt);
  if (held.size && !journey.motion && !journey.event) tryStep(journey, [...held].at(-1));
  const frame = sceneFrame(journey, now / 1000, reducedMotion.matches);
  scene.draw(frame);
  chart.draw(frame);
  updateMode();
  const region = regionOf(journey.cell);
  app.dataset.cell = journey.cell;
  app.dataset.phase = journey.phase;
  app.dataset.event = journey.event?.kind ?? '';
  text(fields['region-name'], journey.world.regions[region].name);
  text(fields['sector-ordinal'], roman[region] + ' / III');
  text(fields['phase-name'], journey.phase === 'solar' ? 'Solar' : 'Lunar');
  text(fields['phase-symbol'], journey.phase === 'solar' ? '☉' : '☽');
  text(fields.goal, currentGoal(journey));
  text(fields.time, formatTime(journey.elapsed));
  text(fields.steps, journey.steps);
  text(fields.exploration, Math.floor(journey.seen.size / journey.world.walkable.size * 100) + '%');
  text(fields.seed, 'Seed ' + journey.world.seed.toString(36).toUpperCase());
  for (const [name, bit] of [['lunar', 1], ['solar', 2]]) {
    const output = fields[name + '-status'];
    const active = (journey.seals & bit) !== 0;
    output.dataset.lit = active;
    text(output, active ? 'Aligned' : 'Dormant');
  }
  const action = interaction(journey.world, journey.cell, journey.phase, journey.seals, journey.relic);
  const label = landmarkHint(journey);
  fields.interact.hidden = !action || !label || Boolean(journey.motion || journey.event);
  text(fields.interact.lastElementChild, label);
  const event = journey.event;
  const phaseNotice = event?.kind === 'phase' ? (event.to === 'lunar' ? 'Lunar alignment · Moon Bridge' : 'Solar alignment · Sun Bridge') : '';
  const notice = phaseNotice || (!journey.motion && !event && !action ? journey.notice || label : '');
  fields.notice.hidden = !notice;
  text(fields.notice, notice);
  requestAnimationFrame(displayFrame);
}

function interact() {
  const event = useLandmark(journey);
  if (event) chimes.play(event.kind, event.phase ?? journey.phase);
}

fields.start.addEventListener('click', () => begin(journey));
fields.pause.addEventListener('click', () => { held.clear(); togglePause(journey); });
fields.restart.addEventListener('click', () => setJourney(journey.world.seed, true));
fields.replay.addEventListener('click', () => setJourney(journey.world.seed, true));
fields['new-seed'].addEventListener('click', () => setJourney(newSeed(), true));
fields.interact.addEventListener('click', interact);
fields.sound.addEventListener('click', () => {
  const enabled = chimes.toggle();
  text(fields.sound, enabled ? 'Sound on' : 'Sound off');
  fields.sound.setAttribute('aria-pressed', String(enabled));
  fields.sound.setAttribute('aria-label', enabled ? 'Mute sound' : 'Enable sound');
});
fields.maze.addEventListener('click', event => {
  const cell = scene.hitTest(event.clientX, event.clientY);
  if (cell === journey.cell) interact();
  else selectDestination(journey, cell);
});
fields.map.addEventListener('click', event => {
  selectDestination(journey, chart.hitTest(event.clientX, event.clientY));
});
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const key = keyAliases[event.key.toLowerCase()] ?? event.key;
  if (DIRECTIONS[key] && journey.mode === 'playing') {
    event.preventDefault();
    journey.route = [];
    journey.selected = null;
    held.add(key);
    tryStep(journey, key);
  } else if (!event.repeat && key.toLowerCase() === 'e') {
    event.preventDefault();
    interact();
  } else if (!event.repeat && ['Escape', 'p', 'P'].includes(key)) {
    held.clear();
    togglePause(journey);
  } else if (!event.repeat && key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
    begin(journey);
  }
});
document.addEventListener('keyup', event => held.delete(keyAliases[event.key.toLowerCase()] ?? event.key));
window.addEventListener('blur', () => held.clear());

setJourney(initialSeed, false);
requestAnimationFrame(displayFrame);
