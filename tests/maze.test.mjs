import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWorld, START_SEED, id, interaction, moveTarget, visibleFrom, routeTo } from '../game/src/topology.js';
import { begin, createJourney, EVENT_MS, STEP_MS, tick, togglePause, tryStep, useLandmark } from '../game/src/journey.js';
import { explore, hasReciprocalTopology } from './maze-search.mjs';

test('256 seeded mazes are deterministic, distinct and escapable from every reachable state', t => {
  const signatures = new Set();
  let states = 0;
  let shortest = Infinity;
  let longest = 0;
  for (let n = 0; n < 256; n++) {
    const seed = n + START_SEED;
    const world = buildWorld(seed);
    const signature = JSON.stringify(world.edges);
    signatures.add(signature);
    assert.equal(signature, JSON.stringify(buildWorld(seed).edges), 'seed ' + seed);
    assert.ok(hasReciprocalTopology(world), 'reciprocal topology ' + seed);
    const complete = explore(world, { collectRelic: true });
    assert.ok(complete.winning, 'reachable escape ' + seed);
    assert.equal(complete.visitedCells, world.walkable.size, 'reachable terraces ' + seed);
    assert.ok(world.walkable.size < world.width * world.height, 'visible chasms ' + seed);
    assert.equal(complete.solvableStates, complete.visitedStates, 'no trapped state ' + seed);
    assert.equal(explore(world, { limitSwitches: 1 }).winning, 0, 'at least two phase changes ' + seed);
    states += complete.visitedStates;
    shortest = Math.min(shortest, complete.route.length);
    longest = Math.max(longest, complete.route.length);
  }
  assert.equal(signatures.size, 256);
  t.diagnostic(JSON.stringify({ seeds: signatures.size, reachableStatesChecked: states, journeyActions: [shortest, longest] }));
});

test('walls, bridges and progressive charting use the same topology', () => {
  const world = buildWorld();
  const bank = id(6, 5);
  const across = id(7, 5);
  assert.equal(moveTarget(world, bank, 'solar', 'ArrowRight'), null);
  assert.equal(moveTarget(world, bank, 'lunar', 'ArrowRight'), across);
  assert.equal(moveTarget(world, id(0, 0), 'solar', 'ArrowLeft'), null);
  assert.equal(moveTarget(world, id(0, 2), 'solar', 'ArrowUp'), null, 'a cliff cannot be crossed');
  assert.equal(visibleFrom(world, bank, 'solar').has(across), false);
  assert.equal(visibleFrom(world, bank, 'lunar').has(across), true);
  assert.equal(routeTo(world, bank, across, 'solar', new Set([bank, across])), null);
  assert.deepEqual(routeTo(world, bank, across, 'lunar', new Set([bank, across])), [across]);
  assert.equal(interaction(world, world.exit, 'solar', 1, true), null);
});

test('public controls realize a full journey, commit topology after each animation, and honor pause', () => {
  const journey = createJourney();
  begin(journey);
  assert.ok(journey.seen.size > 1 && journey.seen.size < journey.world.links.length);
  togglePause(journey);
  tick(journey, 314);
  assert.equal(journey.elapsed, 0);
  assert.equal(tryStep(journey, 'ArrowRight'), false);
  togglePause(journey);
  const { route } = explore(journey.world, { collectRelic: true });
  let successfulMoves = 0;
  for (const action of route) {
    if (action.kind === 'step') {
      assert.equal(tryStep(journey, action.key), true);
      assert.equal(tryStep(journey, action.key), false, 'no move inside an unfinished step');
      tick(journey, STEP_MS);
      successfulMoves++;
    } else {
      const before = journey.phase;
      assert.equal(useLandmark(journey)?.kind, action.kind);
      tick(journey, EVENT_MS[action.kind] - 1);
      assert.equal(journey.phase, before);
      assert.equal(tryStep(journey, 'ArrowRight'), false, 'no movement mid-mechanism');
      tick(journey, 1);
    }
    assert.equal(journey.cell, action.state.cell);
    assert.equal(journey.phase, action.state.phase);
  }
  assert.equal(journey.mode, 'escaped');
  assert.equal(journey.seals, 3);
  assert.equal(journey.relic, true);
  assert.equal(journey.steps, successfulMoves);
});
