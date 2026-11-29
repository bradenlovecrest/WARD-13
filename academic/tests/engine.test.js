import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createAcademy, validateBlueprint, validatePack, STORAGE_KEY } from '../engine.js';

function item(id, overrides = {}) {
  return {
    id, topicId: 'renal', title: id, concept: 'renal-monitoring', subdomain: 'fluid-balance',
    objective: 'Recognize a change in fluid balance',
    difficulty: 2, clinicalStem: `A fictional case identifier is ${id}.`,
    choices: ['Check intake and output.', 'File the chart.', 'Ignore the observation.'],
    correctChoices: [0], rationale: 'Observe and verify the change.',
    hints: ['Compare outputs.', 'Check the last shift.'], references: ['Original study example'],
    verification: 'verified', examRelevant: true, medications: ['Example medicine'], disorders: ['Example disorder'],
    ...overrides
  };
}

function testPack(overrides = {}) {
  return {
    schemaVersion: 1, id: 'test-pack', version: 1, title: 'Test pack',
    topics: [{ id: 'renal', label: 'Renal' }, { id: 'endocrine', label: 'Endocrine' }],
    challenges: [
      item('renal-a'), item('renal-b'), item('renal-c', { verification: 'provisional' }),
      item('endocrine-a', { topicId: 'endocrine', concept: 'endocrine-monitoring', examRelevant: false, correctChoices: [0, 1] })
    ],
    cases: [{
      id: 'night-clinic', title: 'Night Clinic', summary: 'Follow one of two routes.',
      start: 'intake', steps: [
        { id: 'intake', challengeId: 'renal-a', success: ['bedside', 'chart'], patientState: 'Awaiting assessment' },
        { id: 'bedside', challengeId: 'renal-b', success: 'complete', retry: 'intake', feedback: 'Patient reassessed.' },
        { id: 'chart', challengeId: 'renal-c', success: 'complete', feedback: 'Chart verified.' }
      ]
    }],
    ...overrides
  };
}

function memoryStorage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value)
  };
}

const setup = (storage = memoryStorage(), random = () => 0) =>
  createAcademy({ storage, packs: [testPack()], random });
const explained = { confidence: 'confident', reasoning: true };

test('renal and endocrine additions become selectable and independent under the shipped pack contract', () => {
  const starter = JSON.parse(readFileSync(new URL('../packs/general-nursing.json', import.meta.url), 'utf8'));
  const academy = createAcademy({ packs: [starter], random: () => 0 });
  const packId = starter.id;
  const relevant = ['endocrine', 'renal-urinary'];
  assert.deepEqual(relevant.map(topicId => new Set(starter.challenges.filter(q => q.topicId === topicId).map(q => q.subdomain)).size), [6, 6]);
  const earlier = starter.challenges.find(item => item.topicId === 'renal-urinary');
  academy.submitAttempt(academy.startChallenge(packId, earlier.id), earlier.correctChoices.map(index => 'c' + index), explained);
  const update = structuredClone(starter);
  update.version++;
  update.challenges.push(...relevant.map(topicId => item('future-' + topicId, {
    topicId,
    subdomain: 'Synthetic compatibility fixture',
    concept: 'future-concept-' + topicId,
    module: 'future-' + topicId,
    verification: 'provisional',
    examRelevant: false,
  })));
  academy.importPack(update);
  const filter = { mode: 'custom', topics: relevant, modules: relevant.map(topicId => 'future-' + topicId) };
  assert.deepEqual(academy.recommend(packId, filter).map(item => item.topicId).sort(), relevant);
  assert.deepEqual(academy.recommend(packId, { ...filter, excludeModules: ['future-endocrine'] }).map(item => item.topicId), ['renal-urinary']);
  assert.deepEqual(academy.recommend(packId, { ...filter, mode: 'exam' }), []);
  assert.equal(academy.getProgress(packId).items[earlier.id].firstAttemptCorrect, 1);
});

test('validates packs, normalizes formats, and rejects invalid cases and provenance', () => {
  const normalized = validatePack(JSON.stringify(testPack()));
  assert.deepEqual(validatePack(normalized), normalized);
  assert.deepEqual(normalized.challenges.map(item => item.format), ['single', 'single', 'single', 'multi']);

  const invalidItem = testPack();
  invalidItem.challenges[0].correctChoices = [0, 0];
  assert.throws(() => validatePack(invalidItem), /correctChoices.*duplicates/);
  invalidItem.challenges[0].correctChoices = [9];
  assert.throws(() => validatePack(invalidItem), /zero-based/);
  invalidItem.challenges[0].correctChoices = [0];
  invalidItem.challenges[0].references = [];
  assert.throws(() => validatePack(invalidItem), /references/);
  assert.throws(() => validatePack(testPack({ schemaVersion: 2 })), /schemaVersion/);

  const invalidRoute = testPack();
  invalidRoute.cases[0].steps[1].success = 'intake';
  assert.throws(() => validatePack(invalidRoute), /cycle/);
  invalidRoute.cases[0].steps[1].success = 'nonexistent';
  assert.throws(() => validatePack(invalidRoute), /unknown success/);
});

test('filters verified exam items by relevance, topic, format, length, exclusions, and weights', () => {
  const academy = setup();
  const recommend = blueprint => academy.recommend('test-pack', blueprint).map(item => item.id);
  assert.deepEqual(recommend({ mode: 'exam' }), ['renal-a', 'renal-b']);
  assert.deepEqual(recommend({ mode: 'exam', includeProvisional: true }), ['renal-a', 'renal-b', 'renal-c']);
  assert.deepEqual(recommend({ mode: 'exam', formats: ['multi'], examRelevantOnly: false }), ['endocrine-a']);
  assert.deepEqual(recommend({ excludeTopics: ['renal'], length: 1 }), ['endocrine-a']);
  assert.deepEqual(recommend({ excludeConcepts: ['endocrine-monitoring'], length: 1 }), ['renal-a']);
  assert.deepEqual(recommend({ modules: ['fluid-balance'], excludeChallenges: ['renal-a', 'renal-b'] }),
    ['renal-c', 'endocrine-a']);
  assert.deepEqual(recommend({ excludeModules: ['fluid-balance'] }), []);
  assert.deepEqual(recommend({ weights: { renal: 0 } }), ['endocrine-a']);
  assert.throws(() => validateBlueprint(academy.getPack('test-pack'), '{"topics":["unknown"]}'), /unknown selection/);
  assert.throws(() => validateBlueprint(academy.getPack('test-pack'), { weights: { renal: -1 } }), /nonnegative/);

  const weighted = setup(memoryStorage(), () => 0.6);
  assert.equal(weighted.recommend('test-pack', { mode: 'custom', length: 1, weights: { endocrine: 1e308 } })[0].id, 'endocrine-a');
});

test('randomizes position while preserving identities and exact multi-answer scoring after serialization', () => {
  const academy = setup();
  const active = academy.startChallenge('test-pack', 'endocrine-a');
  assert.deepEqual(active.choices.map(choice => choice.id), ['c1', 'c2', 'c0']);
  assert.equal(active.correctChoices, undefined);
  assert.equal(active.hints, undefined);
  assert.equal(active.hintCount, 2);
  const session = JSON.parse(JSON.stringify(active));
  const missed = academy.submitAttempt(session, ['c0'], explained);
  assert.deepEqual([missed.correct, missed.firstAttempt, missed.mastery], [false, true, 'red']);
  const success = academy.submitAttempt(session, ['c1', 'c0'], explained);
  assert.deepEqual([success.correct, success.firstAttempt, success.mastery], [true, false, 'yellow']);
  assert.throws(() => academy.submitAttempt(session, ['c0', 'c1'], explained), /already complete/);
  const report = academy.getReport('test-pack');
  assert.equal(report.items['endocrine-a'].completed, true);
  assert.equal(report.items['endocrine-a'].firstAttemptCorrect, 0);
  assert.equal(report.summary.attempts, 2);
  assert.equal(report.summary.correct, 1);
  const examItem = academy.startChallenge('test-pack', 'endocrine-a');
  const examResult = academy.submitAttempt(examItem, ['c2'], { revealAnswer: true });
  assert.deepEqual(examResult.correctChoiceIds, ['c0', 'c1']);
  assert.match(examResult.rationale, /verify/);
});

test('correct guesses stay red, review selects a fresh alternative, and two fresh justified cases demonstrate understanding', () => {
  const academy = setup();
  const attempt = (id, options) => academy.submitAttempt(academy.startChallenge('test-pack', id), ['c0'], options);
  assert.equal(attempt('renal-a', { confidence: 'guess', reasoning: true }).mastery, 'red');
  assert.equal(academy.recommend('test-pack', { mode: 'weak', length: 1 })[0].id, 'renal-b');
  assert.equal(attempt('renal-a', explained).mastery, 'yellow');
  assert.equal(attempt('renal-b', explained).mastery, 'yellow');
  assert.equal(attempt('renal-c', explained).mastery, 'green');
  const progress = academy.getProgress('test-pack');
  assert.deepEqual(progress.concepts['renal-monitoring'].demonstrations, ['renal-b', 'renal-c']);
  assert.equal(progress.rewards.xp, 40);
  assert.equal(progress.rewards.tickets, 5);
  assert.ok(progress.rewards.collectibles.includes('clinical-evidence-renal'));
  assert.ok(progress.rewards.achievements.includes('demonstrated-understanding'));
});

test('hint use persists and prevents assisted attempts from adding mastery evidence', () => {
  const storage = memoryStorage();
  const academy = setup(storage);
  const session = academy.startChallenge('test-pack', 'renal-a');
  assert.equal(academy.revealHint(session), 'Compare outputs.');
  assert.equal(academy.revealHint(session), 'Check the last shift.');
  assert.equal(academy.revealHint(session), null);
  assert.equal(academy.submitAttempt(session, ['c0'], explained).mastery, 'red');
  const report = setup(storage).getReport('test-pack');
  assert.equal(report.concepts['renal-monitoring'].hintsUsed, 2);
  assert.equal(report.history[0].hintsUsed, 2);
  assert.equal(report.medications['Example medicine'].hintsUsed, 2);
  assert.equal(report.disorders['Example disorder'].completed, 1);
});

test('case graphs support distinct routes, observable feedback, and a return path without double-paying rewards', () => {
  const academy = setup();
  let run = academy.startCase('test-pack', 'night-clinic');
  assert.equal(run.step.patientState, 'Awaiting assessment');
  const first = academy.submitCaseStep(run, ['c0'], explained);
  assert.deepEqual(first.nextSteps, ['bedside', 'chart']);
  assert.throws(() => academy.advanceCase(run, 'intake'), /not a valid next step/);
  run = JSON.parse(JSON.stringify(run));
  academy.advanceCase(run, 'bedside');
  const retry = academy.submitCaseStep(run, ['c1'], explained);
  assert.deepEqual(retry.nextSteps, ['intake']);
  academy.advanceCase(run, 'intake');
  academy.submitCaseStep(run, ['c0'], explained);
  academy.advanceCase(run, 'chart');
  const last = academy.submitCaseStep(run, ['c0'], explained);
  assert.deepEqual([last.completed, last.feedback], [true, 'Chart verified.']);
  const firstRewards = academy.getRewards('test-pack');
  assert.deepEqual(firstRewards.collectibles, ['casefile-night-clinic']);
  assert.equal(academy.getProgress('test-pack').cases['night-clinic'].completed, true);

  run = academy.startCase('test-pack', 'night-clinic');
  academy.submitCaseStep(run, ['c0'], explained);
  academy.advanceCase(run, 'bedside');
  const secondRoute = academy.submitCaseStep(run, ['c0'], explained);
  assert.deepEqual([secondRoute.completed, secondRoute.feedback], [true, 'Patient reassessed.']);
  assert.deepEqual(academy.getRewards('test-pack').collectibles, ['casefile-night-clinic']);
  assert.equal(academy.getRewards('test-pack').tickets - firstRewards.tickets, 2);
});

test('two decisions within the same case count as one demonstration', () => {
  const academy = setup();
  const run = academy.startCase('test-pack', 'night-clinic');
  assert.equal(academy.submitCaseStep(run, ['c0'], explained).mastery, 'yellow');
  academy.advanceCase(run, 'bedside');
  assert.equal(academy.submitCaseStep(run, ['c0'], explained).mastery, 'yellow');
  assert.equal(academy.submitAttempt(academy.startChallenge('test-pack', 'renal-c'), ['c0'], explained).mastery, 'green');
});

test('imports versioned packs and preserves compatible progress, history, and pack enable settings', () => {
  const storage = memoryStorage();
  const academy = setup(storage);
  const compatible = academy.startChallenge('test-pack', 'renal-a');
  const incompatible = academy.startChallenge('test-pack', 'renal-b');
  academy.submitAttempt(academy.startChallenge('test-pack', 'renal-c'), ['c0'], explained);
  const update = testPack({ version: 2 });
  update.challenges[1].clinicalStem = 'Changed patient scenario.';
  update.challenges[2].concept = 'different-concept';
  assert.equal(academy.importPack(update).version, 2);
  assert.equal(academy.importPack(update).version, 2);
  assert.throws(() => academy.importPack(testPack()), /newer/);
  assert.throws(() => academy.submitAttempt(incompatible, ['c0'], explained), /changed/);
  assert.equal(academy.submitAttempt(compatible, ['c0'], explained).correct, true);
  assert.equal(academy.getProgress('test-pack').items['renal-c'], undefined);
  assert.equal(academy.getProgress('test-pack').history[0].challengeId, 'renal-c');
  academy.setPackEnabled('test-pack', false);

  const reopened = setup(storage);
  assert.equal(reopened.getPack('test-pack').version, 2);
  assert.equal(reopened.isPackEnabled('test-pack'), false);
  assert.throws(() => reopened.startChallenge('test-pack', 'renal-b'), /disabled/);
  reopened.setPackEnabled('test-pack', true);
  assert.equal(reopened.getProgress('test-pack').items['renal-a'].completed, true);
  reopened.resetProgress('test-pack');
  assert.equal(reopened.getProgress('test-pack').history.length, 0);
  assert.equal(reopened.getPack('test-pack').version, 2);
});

test('unreadable or unavailable storage still permits a new local practice run', () => {
  const invalid = memoryStorage();
  invalid.setItem(STORAGE_KEY, '{unfinished');
  assert.equal(setup(invalid).getProgress('test-pack').history.length, 0);
  const blocked = setup({
    getItem() { throw Error('Blocked'); },
    setItem() { throw Error('Blocked'); }
  });
  const trial = blocked.startChallenge('test-pack', 'renal-a');
  assert.equal(blocked.submitAttempt(trial, ['c0']).correct, true);
  assert.equal(blocked.storageStatus, 'unavailable');
  assert.equal(blocked.getProgress('test-pack').history.length, 1);
});

test('newer bundled versions take precedence over stored imports and reconcile compatible progress on startup', () => {
  const storage = memoryStorage();
  const academy = createAcademy({ storage, packs: [], random: () => 0 });
  assert.equal(academy.getPack('test-pack'), undefined);
  academy.importPack(testPack());
  const selection = id => academy.startChallenge('test-pack', id);
  academy.submitAttempt(selection('renal-a'), ['c0'], explained);
  academy.submitAttempt(selection('renal-b'), ['c0'], explained);

  const update = testPack({ version: 2 });
  update.challenges[0].title = 'Updated wording';
  update.challenges[1].concept = 'updated-objective';
  const reopened = createAcademy({ storage, packs: [update], random: () => 0 });
  assert.equal(reopened.getPack('test-pack').version, 2);
  assert.equal(reopened.getProgress('test-pack').items['renal-a'].completed, true);
  assert.equal(reopened.getProgress('test-pack').items['renal-b'], undefined);
  assert.equal(reopened.getProgress('test-pack').concepts['renal-monitoring'].mastery, 'yellow');
  assert.equal(reopened.getProgress('test-pack').history.length, 2);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)).imports, {});
});

test('validates puzzle packs independently and grants each puzzle reward once', () => {
  const puzzle = {
    id: 'matching', title: 'Matching challenge', summary: 'Restore the correct associations.',
    topicId: 'renal', verification: 'provisional', references: ['Original practice material'],
    items: [{ id: 'left', label: 'Left', group: 'first' }, { id: 'right', label: 'Right', group: 'second' }],
    groups: [{ id: 'first', label: 'First' }, { id: 'second', label: 'Second' }],
    rationale: 'Check the original positions.'
  };
  const academy = setup();
  const wrongGroup = { ...puzzle, groups: puzzle.groups.map(group => ({ ...group, id: 'elsewhere' + group.id })) };
  assert.throws(() => academy.importPack(testPack({ id: 'puzzle-pack', puzzles: [wrongGroup] })), /does not match any group/);
  assert.equal(academy.getPack('puzzle-pack'), undefined);
  academy.importPack(testPack({ id: 'puzzle-pack', puzzles: [puzzle] }));
  assert.throws(() => academy.completePuzzle('puzzle-pack', 'matching', { mistake: 'first' }), /unknown item or group/);
  const missed = academy.completePuzzle('puzzle-pack', 'matching', { left: 'first', right: 'first' });
  assert.deepEqual([missed.correct, missed.count, missed.total], [false, 1, 2]);
  const correct = academy.completePuzzle('puzzle-pack', 'matching', { left: 'first', right: 'second' });
  assert.deepEqual([correct.correct, correct.completed], [true, true]);
  assert.equal(correct.rationale, puzzle.rationale);
  assert.equal(academy.completePuzzle('puzzle-pack', 'matching', { left: 'first', right: 'second' }).rewards.xp, 12);
  assert.equal(academy.getReport('puzzle-pack').puzzles.matching.attempts, 3);
  assert.deepEqual(academy.getRewards('puzzle-pack').collectibles, ['clinical-puzzle-matching']);
  assert.deepEqual(academy.getRewards('test-pack').collectibles, []);
});

test('samples and reports against a 2,700-item bank without persisting bundled content', () => {
  const storage = memoryStorage();
  const pack = testPack({
    cases: [],
    challenges: Array.from({ length: 2700 }, (_, i) => item('generated-' + i))
  });
  const academy = createAcademy({ storage, packs: [pack], random: () => 0.8 });
  const sampled = academy.recommend('test-pack', { mode: 'exam', length: 50 });
  assert.equal(new Set(sampled.map(item => item.id)).size, 50);
  const session = academy.startChallenge('test-pack', sampled[49].id);
  academy.submitAttempt(session, ['c0'], explained);
  assert.equal(academy.getReport('test-pack').summary.total, 2700);
  assert.equal(academy.getReport('test-pack').summary.completed, 1);
  const persisted = storage.getItem(STORAGE_KEY);
  assert.deepEqual(JSON.parse(persisted).imports, {});
  assert.ok(persisted.length < 2000);
});
