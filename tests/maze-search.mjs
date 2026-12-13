import { DIRECTIONS, farEnd, allowsPassage, interaction, moveTarget } from '../game/src/topology.js';

const phaseKey = (cell, phase, seals, relic, switches) => [cell, phase, seals, Number(relic), switches].join('/');

export function explore(world, { collectRelic = false, limitSwitches = Infinity } = {}) {
  const start = { cell: world.start, phase: 'solar', seals: 0, relic: false, switches: 0 };
  const countSwitches = Number.isFinite(limitSwitches);
  const keyOf = s => phaseKey(s.cell, s.phase, s.seals, s.relic, countSwitches ? s.switches : 0);
  const startKey = keyOf(start);
  const paths = new Map([[startKey, { state: start, previous: null }]]);
  const inbound = new Map();
  const queue = [start];
  const winning = [];

  for (const state of queue) {
    const key = keyOf(state);
    const steps = [];
    for (const direction of Object.keys(DIRECTIONS)) {
      const next = moveTarget(world, state.cell, state.phase, direction);
      if (next !== null) steps.push([direction, { ...state, cell: next }]);
    }
    const effect = interaction(world, state.cell, state.phase, state.seals, state.relic);
    if (effect?.kind === 'escape' && (!collectRelic || state.relic)) winning.push(key);
    if (effect?.kind === 'phase' && state.switches < limitSwitches) {
      steps.push(['e', { ...state, phase: effect.phase, switches: state.switches + 1 }]);
    }
    if (effect?.kind === 'calibration') steps.push(['e', { ...state, seals: effect.seals }]);
    if (collectRelic && effect?.kind === 'relic') steps.push(['e', { ...state, relic: true }]);
    for (const [action, successor] of steps) {
      const nextKey = keyOf(successor);
      const predecessors = inbound.get(nextKey) ?? [];
      predecessors.push(key);
      inbound.set(nextKey, predecessors);
      if (paths.has(nextKey)) continue;
      paths.set(nextKey, { state: successor, previous: key, action });
      queue.push(successor);
    }
  }

  const solvable = new Set(winning);
  const reverse = [...winning];
  for (const key of reverse) {
    for (const previous of inbound.get(key) ?? []) {
      if (solvable.has(previous)) continue;
      solvable.add(previous);
      reverse.push(previous);
    }
  }
  const route = [];
  if (winning.length) {
    const end = paths.get(winning[0]);
    route.push({ key: 'e', state: end.state, kind: 'escape' });
    for (let key = winning[0]; key !== startKey;) {
      const item = paths.get(key);
      const before = paths.get(item.previous).state;
      const kind = item.action === 'e' ? interaction(world, before.cell, before.phase, before.seals, before.relic).kind : 'step';
      route.push({ key: item.action, state: item.state, kind });
      key = item.previous;
    }
    route.reverse();
  }
  return { route, visitedStates: paths.size, solvableStates: solvable.size, winning: winning.length,
    visitedCells: new Set(queue.map(s => s.cell)).size };
}

export function hasReciprocalTopology(world) {
  return world.links.every((links, from) => links.every(edge => {
    const to = farEnd(edge, from);
    return world.links[to].includes(edge) && ['solar', 'lunar'].some(phase => allowsPassage(edge, phase));
  }));
}
