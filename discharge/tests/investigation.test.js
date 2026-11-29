import assert from 'node:assert/strict';
import test from 'node:test';
import { act, boardRules, canEscalate, canResolve, load, save, SAVE_KEY } from '../investigation.js';

const step = (state, type, value, slot) => act(state, { type, value, slot });
const flow = (state, actions) => actions.reduce((result, args) => step(result, ...args), state);
const start = (complexity = 'civilian') => step(act(load(), { type: 'settings', key: 'complexity', value: complexity }), 'start');
const direct = () => flow(start(), [['room', 'observation'], ['inspect', 'patient']]);

function link(state, kind) {
  state = step(state, 'board-open', kind);
  for (const { id, need } of boardRules(kind, state.settings.complexity)) {
    for (const key of need) state = step(state, 'board-link', key, id);
  }
  return state;
}

function collectAtBedside(state) {
  return flow(state, [
    ['room', 'observation'], ['inspect', 'patient'], ['inspect', 'pocket'], ['reconcile-medication'],
    ['inspect', 'monitor'], ['read-service'], ['inspect', 'printer'], ['recover-records'], ['certify'],
  ]);
}

test('escalation remains available with no record clues and on a premature board visit', () => {
  const arrived = direct();
  assert.deepEqual(arrived.found, ['statement', 'bedside']);
  assert.equal(canEscalate(arrived), true);
  const called = flow(arrived, [['board-open', 'clinical'], ['escalate']]);
  assert.equal(called.patient, 'acknowledged');
  assert.ok(called.events.includes('help-acknowledged'));
  assert.equal(canResolve(called), false);
  const beforeBedside = flow(start(), [['room', 'treatment'], ['inspect', 'intercom'], ['escalate']]);
  assert.equal(beforeBedside.patient, 'acknowledged');
});

test('physical relay and witnessed paper routes produce one certification exhibit', () => {
  const replay = flow(start(), [
    ['room', 'records'], ['inspect', 'relay'], ['relay-frame', '0013'], ['relay-channel', 'central'],
  ]);
  assert.equal(step(replay, 'certify').found.includes('certification'), false);
  const complete = flow(replay, [['relay-channel', 'local'], ['certify'], ['inspect', 'tray'], ['certify']]);
  const paper = flow(start(), [['room', 'records'], ['inspect', 'tray'], ['certify']]);
  assert.equal(complete.found.filter(key => key === 'certification').length, 1);
  assert.ok(paper.found.includes('certification'));
  assert.ok(complete.events.includes('printed-before-voice'));
});

test('treatment bench and bedside service header have equivalent persistent evidence', () => {
  const partial = flow(start(), [['room', 'treatment'], ['inspect', 'fixture'],
    ['fixture-select', 'effect'], ['fixture-test']]);
  assert.equal(partial.found.includes('stale'), false);
  const bench = flow(partial, [['fixture-select', 'live'], ['fixture-test']]);
  const service = flow(start(), [['room', 'observation'], ['inspect', 'monitor'], ['read-service']]);
  assert.ok(bench.found.includes('stale'));
  assert.ok(service.found.includes('stale'));
});

test('an unsupported theory and omitted reassessment recover without losing evidence', () => {
  let state = collectAtBedside(start());
  state = flow(state, [['board-open', 'clinical'], ['board-link', 'bedside', 'change'], ['board-submit']]);
  assert.match(state.notice, /unexplained/);
  state = flow(state, [['board-link', 'stale', 'breathing'], ['board-link', 'medication', 'context'], ['escalate'], ['board-submit']]);
  assert.match(state.notice, /fresh observation/);
  assert.equal(state.solved.clinical, false);
  const evidence = state.found.slice();
  state = flow(state, [['room', 'observation'], ['reassess'], ['board-open', 'clinical'], ['board-submit']]);
  assert.ok(evidence.every(item => state.found.includes(item)));
  assert.equal(state.solved.clinical, true);
  assert.equal(state.solved.institutional, false);
});

test('undergraduate synthesis needs independent comparisons and the institutional finding', () => {
  let state = collectAtBedside(start('nursing'));
  state = flow(state, [['escalate'], ['reassess'], ['board-open', 'clinical'],
    ['board-link', 'bedside', 'change'], ['board-link', 'stale', 'breathing'], ['board-link', 'medication', 'context'], ['board-submit']]);
  assert.equal(state.solved.clinical, false);
  state = flow(state, [['board-link', 'baseline', 'change'], ['board-link', 'oxygen', 'breathing'],
    ['board-link', 'medication', 'context'], ['board-link', 'comparison', 'context'], ['board-submit']]);
  assert.equal(state.solved.clinical, true);
  assert.equal(step(state, 'disclose', 'archive').disclosure, null);
  state = step(link(state, 'institutional'), 'board-submit');
  assert.equal(canResolve(state), true);
  for (const ending of ['witness', 'archive']) {
    const disclosed = step(state, 'disclose', ending);
    assert.equal(disclosed.disclosure, ending);
    assert.equal(disclosed.ended, false);
    const finished = step(disclosed, 'reveal');
    assert.equal(finished.ended, true);
    assert.equal(finished.solved.clinical, true);
  }
});

test('partial board, settings and events round-trip without touching academic storage', () => {
  const entries = new Map([['ward13.academic.v1', 'academic sentinel']]);
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  let state = flow(collectAtBedside(start()), [['escalate'], ['board-open', 'clinical'], ['board-link', 'bedside', 'change']]);
  for (const [key, value] of Object.entries({ horrorIntensity: 'off', assistance: 'quiet', scaresEnabled: true })) {
    state = act(state, { type: 'settings', key, value });
  }
  assert.equal(save(storage, state), true);
  assert.deepEqual(load(storage), state);
  assert.equal(entries.get('ward13.academic.v1'), 'academic sentinel');
  assert.equal(load({ getItem: () => '{' }).started, false);
  entries.set(SAVE_KEY, JSON.stringify({ ...state, version: 0 }));
  assert.equal(load(storage).started, false);
});
