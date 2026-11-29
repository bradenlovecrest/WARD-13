export const MODES = Object.freeze(['guided', 'story', 'exam', 'nightmare', 'weak', 'custom']);
export const STORAGE_KEY = 'ward13.academic.v1';

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const difficulties = [1, 2, 3];
const formats = ['single', 'multi'];
const copy = value => structuredClone(value);
const own = (record, key) => Object.hasOwn(record, key) ? record[key] : undefined;

function need(condition, field, message) {
  if (!condition) throw new Error(field + ' ' + message);
}

function inputObject(input, field) {
  if (typeof input === 'string') {
    try { input = JSON.parse(input); }
    catch { throw new Error(field + ' is not valid JSON.'); }
  }
  return record(input, field);
}

function record(value, field) {
  need(value && typeof value === 'object' && !Array.isArray(value), field, 'must be an object.');
  return value;
}

function string(value, field) {
  need(typeof value === 'string' && value.trim(), field, 'must be nonempty text.');
  return value.trim();
}

function optionalText(value, field) {
  if (value === undefined || value === '') return '';
  return string(value, field);
}

function id(value, field) {
  need(typeof value === 'string' && idPattern.test(value), field, 'must be a lowercase alphanumeric ID with optional hyphens.');
  return value;
}

function list(value, field, minimum = 0) {
  need(Array.isArray(value) && value.length >= minimum, field, 'must be an array with at least ' + minimum + ' entries.');
  return value;
}

function strings(value, field, minimum = 0) {
  return list(value, field, minimum).map((entry, index) => string(entry, field + '[' + index + ']'));
}

function unique(values, field) {
  need(new Set(values).size === values.length, field, 'must not contain duplicates.');
  return values;
}

function normalizedChallenge(raw, field, topicIds) {
  const item = record(raw, field);
  const topicId = id(item.topicId, field + '.topicId');
  need(topicIds.has(topicId), field + '.topicId', 'does not match any topic.');
  const choices = unique(strings(item.choices, field + '.choices', 2), field + '.choices');
  const answers = unique(list(item.correctChoices, field + '.correctChoices', 1), field + '.correctChoices');
  need(answers.every(index => Number.isInteger(index) && index >= 0 && index < choices.length),
    field + '.correctChoices', 'must contain valid zero-based choice positions.');
  need(answers.length < choices.length, field + '.correctChoices', 'must leave at least one distractor.');
  need(difficulties.includes(item.difficulty), field + '.difficulty', 'must be 1, 2, or 3.');
  need(['verified', 'provisional'].includes(item.verification), field + '.verification', 'must be verified or provisional.');
  need(typeof item.examRelevant === 'boolean', field + '.examRelevant', 'must be true or false.');
  const challengeId = id(item.id, field + '.id');
  const concept = id(item.concept, field + '.concept');
  const normalized = {
    id: challengeId,
    topicId,
    title: string(item.title, field + '.title'),
    objective: string(item.objective, field + '.objective'),
    concept,
    subdomain: string(item.subdomain, field + '.subdomain'),
    difficulty: item.difficulty,
    clinicalStem: string(item.clinicalStem, field + '.clinicalStem'),
    choices,
    correctChoices: answers.slice().sort((a, b) => a - b),
    format: answers.length === 1 ? 'single' : 'multi',
    rationale: string(item.rationale, field + '.rationale'),
    hints: strings(item.hints ?? [], field + '.hints'),
    references: strings(item.references, field + '.references', 1),
    medications: unique(strings(item.medications ?? [], field + '.medications'), field + '.medications'),
    disorders: unique(strings(item.disorders ?? [], field + '.disorders'), field + '.disorders'),
    verification: item.verification,
    examRelevant: item.examRelevant
  };
  if (item.variantGroup !== undefined) normalized.variantGroup = id(item.variantGroup, field + '.variantGroup');
  for (const key of ['evidence', 'module']) {
    if (item[key] !== undefined) normalized[key] = string(item[key], field + '.' + key);
  }
  if (item.labs !== undefined) {
    normalized.labs = list(item.labs, field + '.labs').map((lab, i) => {
      const labField = field + '.labs[' + i + ']';
      record(lab, labField);
      return Object.fromEntries(['name', 'value', 'range'].map(key => [key, string(lab[key], labField + '.' + key)]));
    });
  }
  return normalized;
}

function normalizedCase(raw, field, challengeIds) {
  const entry = record(raw, field);
  const steps = list(entry.steps, field + '.steps', 1).map((rawStep, index) => {
    const stepField = field + '.steps[' + index + ']';
    const step = record(rawStep, stepField);
    const challengeId = id(step.challengeId, stepField + '.challengeId');
    need(challengeIds.has(challengeId), stepField + '.challengeId', 'does not match any challenge.');
    const success = Array.isArray(step.success)
      ? unique(list(step.success, stepField + '.success', 1).map(next => id(next, stepField + '.success')), stepField + '.success')
      : id(step.success, stepField + '.success');
    const normalized = { id: id(step.id, stepField + '.id'), challengeId, success };
    need(normalized.id !== 'complete', stepField + '.id', 'cannot use the reserved completion marker.');
    if (step.retry !== undefined) normalized.retry = id(step.retry, stepField + '.retry');
    for (const key of ['title', 'feedback', 'retryFeedback', 'patientState']) {
      if (step[key] !== undefined) normalized[key] = string(step[key], stepField + '.' + key);
    }
    return normalized;
  });
  const byId = new Map(steps.map(step => [step.id, step]));
  need(byId.size === steps.length, field + '.steps', 'must have unique IDs.');
  const start = id(entry.start, field + '.start');
  need(byId.has(start), field + '.start', 'does not match any step.');
  for (const step of steps) {
    const next = Array.isArray(step.success) ? step.success : [step.success];
    need(next.every(key => byId.has(key) || step.success === 'complete'), field + '.steps', 'contains an unknown success destination.');
    need(!step.retry || byId.has(step.retry), field + '.steps', 'contains an unknown retry destination.');
  }
  const reached = new Set();
  const visiting = new Set();
  function verifyRoute(key) {
    if (key === 'complete') return;
    need(!visiting.has(key), field + '.steps', 'contains a cycle in the success path.');
    if (reached.has(key)) return;
    const step = byId.get(key);
    visiting.add(key);
    for (const target of [step.success].flat()) verifyRoute(target);
    visiting.delete(key);
    reached.add(key);
  }
  verifyRoute(start);
  for (const key of reached) {
    const retry = byId.get(key).retry;
    if (retry) verifyRoute(retry);
  }
  need(reached.size === steps.length, field + '.steps', 'contains a step not reachable from the start.');
  return {
    id: id(entry.id, field + '.id'),
    title: string(entry.title, field + '.title'),
    summary: string(entry.summary, field + '.summary'),
    start,
    steps
  };
}

function normalizedPuzzle(raw, field, topicIds) {
  const puzzle = record(raw, field);
  const topicId = id(puzzle.topicId, field + '.topicId');
  need(topicIds.has(topicId), field + '.topicId', 'does not match any topic.');
  need(['verified', 'provisional'].includes(puzzle.verification), field + '.verification', 'must be verified or provisional.');
  const groups = list(puzzle.groups, field + '.groups', 2).map((entry, i) => {
    const groupField = field + '.groups[' + i + ']';
    record(entry, groupField);
    return { id: id(entry.id, groupField + '.id'), label: string(entry.label, groupField + '.label') };
  });
  const groupIds = new Set(unique(groups.map(group => group.id), field + ' group IDs'));
  const items = list(puzzle.items, field + '.items', 2).map((entry, i) => {
    const itemField = field + '.items[' + i + ']';
    record(entry, itemField);
    const group = id(entry.group, itemField + '.group');
    need(groupIds.has(group), itemField + '.group', 'does not match any group.');
    return { id: id(entry.id, itemField + '.id'), label: string(entry.label, itemField + '.label'), group };
  });
  unique(items.map(item => item.id), field + ' item IDs');
  return {
    id: id(puzzle.id, field + '.id'),
    title: string(puzzle.title, field + '.title'),
    summary: string(puzzle.summary, field + '.summary'),
    topicId, verification: puzzle.verification,
    references: strings(puzzle.references, field + '.references', 1),
    items, groups,
    rationale: string(puzzle.rationale, field + '.rationale')
  };
}

export function validatePack(input) {
  const pack = inputObject(input, 'Pack');
  need(pack.schemaVersion === 1, 'Pack.schemaVersion', 'must be 1.');
  need(Number.isSafeInteger(pack.version) && pack.version > 0, 'Pack.version', 'must be a positive integer.');
  const topics = list(pack.topics, 'Pack.topics', 1).map((value, i) => {
    const field = 'Pack.topics[' + i + ']';
    record(value, field);
    return { id: id(value.id, field + '.id'), label: string(value.label, field + '.label') };
  });
  const topicIds = new Set(unique(topics.map(topic => topic.id), 'Topic IDs'));
  const challenges = list(pack.challenges, 'Pack.challenges', 1)
    .map((item, i) => normalizedChallenge(item, 'Pack.challenges[' + i + ']', topicIds));
  const challengeIds = new Set(unique(challenges.map(item => item.id), 'Challenge IDs'));
  const cases = list(pack.cases ?? [], 'Pack.cases')
    .map((entry, i) => normalizedCase(entry, 'Pack.cases[' + i + ']', challengeIds));
  unique(cases.map(entry => entry.id), 'Case IDs');
  const puzzles = list(pack.puzzles ?? [], 'Pack.puzzles')
    .map((entry, i) => normalizedPuzzle(entry, 'Pack.puzzles[' + i + ']', topicIds));
  unique(puzzles.map(entry => entry.id), 'Puzzle IDs');
  return {
    schemaVersion: 1,
    id: id(pack.id, 'Pack.id'),
    version: pack.version,
    title: string(pack.title, 'Pack.title'),
    description: optionalText(pack.description, 'Pack.description'),
    topics,
    challenges,
    cases,
    puzzles
  };
}

export function validateBlueprint(pack, input = {}) {
  const spec = inputObject(input, 'Blueprint');
  const mode = spec.mode ?? 'guided';
  need(MODES.includes(mode), 'Blueprint.mode', 'must name a supported study mode.');
  const length = spec.length ?? (mode === 'exam' ? 20 : 10);
  need(Number.isSafeInteger(length) && length >= 1, 'Blueprint.length', 'must be a positive integer.');
  const topics = new Set(pack.topics.map(topic => topic.id));
  const concepts = new Set(pack.challenges.map(item => item.concept));
  const modules = new Set(pack.challenges.map(item => item.module ?? item.subdomain));
  const challenges = new Set(pack.challenges.map(item => item.id));
  const members = (key, allowed) => {
    const field = 'Blueprint.' + key;
    if (spec[key] === undefined) return [];
    const values = unique(list(spec[key], field), field);
    need(values.every(value => allowed.has(value)), field, 'contains an unknown selection.');
    return [...values];
  };
  const weights = Object.entries(record(spec.weights ?? {}, 'Blueprint.weights'));
  for (const [topic, weight] of weights) {
    need(topics.has(topic), 'Blueprint.weights', 'contains an unknown topic.');
    need(Number.isFinite(weight) && weight >= 0, 'Weight for ' + topic, 'must be a nonnegative number.');
  }
  for (const key of ['includeProvisional', 'examRelevantOnly']) {
    need(spec[key] === undefined || typeof spec[key] === 'boolean', 'Blueprint.' + key, 'must be true or false.');
  }
  return {
    ...(spec.id === undefined ? {} : { id: id(spec.id, 'Blueprint.id') }),
    ...(spec.title === undefined ? {} : { title: string(spec.title, 'Blueprint.title') }),
    mode, length,
    weights: Object.fromEntries(weights),
    topics: members('topics', topics),
    excludeTopics: members('excludeTopics', topics),
    excludeConcepts: members('excludeConcepts', concepts),
    modules: members('modules', modules),
    excludeModules: members('excludeModules', modules),
    excludeChallenges: members('excludeChallenges', challenges),
    difficulties: members('difficulties', new Set(difficulties)),
    formats: members('formats', new Set(formats)),
    includeProvisional: spec.includeProvisional ?? mode !== 'exam',
    examRelevantOnly: spec.examRelevantOnly ?? mode === 'exam'
  };
}

const emptyRewards = () => ({ xp: 0, tickets: 0, collectibles: [], achievements: [] });
const emptyProgress = () => ({ concepts: {}, items: {}, history: [], cases: {}, puzzles: {}, rewards: emptyRewards() });
const emptyItem = () => ({ attempts: 0, correct: 0, firstAttemptCorrect: 0, completed: false, hintsUsed: 0 });
const emptyConcept = () => ({ ...emptyItem(), mastery: 'unseen', demonstrations: [], demonstrationContexts: {}, distinctCases: [] });
const compatibility = item => JSON.stringify([item.topicId, item.concept, item.variantGroup ?? null]);
const questionSignature = item => JSON.stringify([compatibility(item), item.clinicalStem, item.choices, item.correctChoices]);

function reconcileProgress(progress, pack, previous) {
  const identities = new Map(pack.challenges.map(item => [item.id, compatibility(item)]));
  const oldIdentities = new Map(previous?.challenges.map(item => [item.id, compatibility(item)]));
  progress.items = Object.fromEntries(Object.entries(progress.items).filter(([key, stats]) =>
    identities.has(key) && (stats.identity ?? oldIdentities.get(key)) === identities.get(key)));
  const keptItems = new Set(Object.keys(progress.items));
  const concepts = new Set(pack.challenges.map(item => item.concept));
  progress.concepts = Object.fromEntries(Object.entries(progress.concepts).filter(([key]) => concepts.has(key))
    .map(([key, stats]) => {
      const demonstrations = stats.demonstrations.filter(challenge => keptItems.has(challenge));
      const demonstrationContexts = Object.fromEntries(Object.entries(stats.demonstrationContexts ?? {})
        .filter(([, challenge]) => keptItems.has(challenge)));
      const mastery = stats.mastery === 'green' && demonstrations.length < 2 ? 'yellow' : stats.mastery;
      return [key, { ...stats, demonstrations, demonstrationContexts, mastery }];
    }));
  progress.packVersion = pack.version;
}

function newState() {
  return { schemaVersion: 1, imports: {}, disabled: [], progress: {} };
}

function readState(storage) {
  try {
    const state = JSON.parse(storage?.getItem(STORAGE_KEY));
    if (state?.schemaVersion === 1 && Array.isArray(state.disabled)) {
      record(state.imports, 'Saved imports');
      record(state.progress, 'Saved progress');
      const validProgress = Object.entries(state.progress).filter(([, progress]) => progress &&
        Array.isArray(progress.history) && progress.items && progress.concepts && progress.cases &&
        progress.rewards && Array.isArray(progress.rewards.collectibles) && Array.isArray(progress.rewards.achievements));
      return { ...state, progress: Object.fromEntries(validProgress.map(([packId, progress]) =>
        [packId, { puzzles: {}, ...progress }])) };
    }
  } catch { /* A blocked storage API still permits practice in memory. */ }
  return newState();
}

function shuffle(input, random) {
  const output = [...input];
  for (let i = output.length - 1; i > 0; i--) {
    const index = Math.min(i, Math.floor(random() * (i + 1)));
    [output[i], output[index]] = [output[index], output[i]];
  }
  return output;
}

function addBadge(list, badge) {
  if (!list.includes(badge)) list.push(badge);
}

function awardCase(progress, caseId) {
  if (own(progress.cases, caseId)?.completed) return;
  progress.cases = { ...progress.cases, [caseId]: { completed: true } };
  progress.rewards.xp += 30;
  progress.rewards.tickets += 3;
  addBadge(progress.rewards.collectibles, 'casefile-' + caseId);
  addBadge(progress.rewards.achievements, 'case-investigator');
}

function itemStats(items, progress) {
  const concepts = [...new Set(items.map(item => item.concept))];
  const mastery = { unseen: 0, red: 0, yellow: 0, green: 0 };
  for (const concept of concepts) mastery[own(progress.concepts, concept)?.mastery ?? 'unseen']++;
  const totals = { total: items.length, completed: 0, attempts: 0, correct: 0, firstAttemptCorrect: 0, hintsUsed: 0, mastery };
  for (const item of items) {
    const done = own(progress.items, item.id);
    if (!done) continue;
    for (const key of ['attempts', 'correct', 'firstAttemptCorrect', 'hintsUsed']) totals[key] += done[key];
    totals.completed += Number(done.completed);
  }
  return totals;
}

export function createAcademy(options = {}) {
  let storage = options.storage;
  if (storage === undefined) {
    try { storage = globalThis.localStorage; } catch { storage = null; }
  }
  const random = options.random ?? Math.random;
  const state = readState(storage);
  const packs = new Map();
  const challengesByPack = new Map();
  function registerPack(pack) {
    packs.set(pack.id, pack);
    challengesByPack.set(pack.id, new Map(pack.challenges.map(item => [item.id, item])));
  }
  for (const source of options.packs ?? []) {
    registerPack(validatePack(source));
  }
  const olderImports = new Map();
  let reconciled = false;
  for (const [key, source] of Object.entries(state.imports)) {
    try {
      const pack = validatePack(source);
      if (!packs.has(pack.id) || packs.get(pack.id).version <= pack.version) registerPack(pack);
      else {
        olderImports.set(pack.id, pack);
        delete state.imports[key];
        reconciled = true;
      }
    } catch { /* Keep the current bundled pack when a stored import is unreadable. */ }
  }

  let storageStatus = storage ? 'available' : 'unavailable';
  function persist() {
    try {
      if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(state));
      storageStatus = storage ? 'saved' : 'unavailable';
    } catch { storageStatus = 'unavailable'; }
  }
  for (const [packId, pack] of packs) {
    const progress = own(state.progress, packId);
    if (progress && (progress.packVersion ?? olderImports.get(packId)?.version ?? 0) < pack.version) {
      reconcileProgress(progress, pack, olderImports.get(packId));
      reconciled = true;
    }
  }
  if (reconciled) persist();

  function get(packId) {
    const pack = packs.get(packId);
    need(pack, 'Pack ' + packId, 'is not installed.');
    return pack;
  }

  function isPackEnabled(packId) {
    return packs.has(packId) && !state.disabled.includes(packId);
  }

  function activePack(packId) {
    const pack = get(packId);
    need(isPackEnabled(packId), 'Pack ' + packId, 'is disabled.');
    return pack;
  }

  function progressFor(packId) {
    get(packId);
    return own(state.progress, packId) ?? emptyProgress();
  }

  function editProgress(packId) {
    const progress = progressFor(packId);
    progress.packVersion = get(packId).version;
    state.progress = { ...state.progress, [packId]: progress };
    return progress;
  }

  function setPackEnabled(packId, enabled) {
    get(packId);
    need(typeof enabled === 'boolean', 'Pack enablement', 'must be true or false.');
    state.disabled = state.disabled.filter(key => key !== packId);
    if (!enabled) state.disabled.push(packId);
    persist();
  }

  function importPack(input) {
    const pack = validatePack(input);
    const previous = packs.get(pack.id);
    if (previous && pack.version === previous.version && JSON.stringify(previous) === JSON.stringify(pack)) return copy(previous);
    need(!previous || previous.version < pack.version, 'Pack.version', 'must be newer than the installed version.');
    if (previous && own(state.progress, pack.id)) {
      reconcileProgress(progressFor(pack.id), pack, previous);
    }
    registerPack(pack);
    state.imports = { ...state.imports, [pack.id]: pack };
    persist();
    return copy(pack);
  }

  function recommend(packId, input) {
    const pack = activePack(packId);
    const blueprint = validateBlueprint(pack, input);
    const current = progressFor(packId);
    let pool = pack.challenges.filter(item =>
      (blueprint.includeProvisional || item.verification !== 'provisional') &&
      (!blueprint.examRelevantOnly || item.examRelevant) &&
      (!blueprint.topics.length || blueprint.topics.includes(item.topicId)) &&
      !blueprint.excludeTopics.includes(item.topicId) &&
      !blueprint.excludeConcepts.includes(item.concept) &&
      (!blueprint.modules.length || blueprint.modules.includes(item.module ?? item.subdomain)) &&
      !blueprint.excludeModules.includes(item.module ?? item.subdomain) &&
      !blueprint.excludeChallenges.includes(item.id) &&
      (!blueprint.difficulties.length || blueprint.difficulties.includes(item.difficulty)) &&
      (!blueprint.formats.length || blueprint.formats.includes(item.format)) &&
      own(blueprint.weights, item.topicId) !== 0);
    const selected = [];
    const maxWeight = Math.max(1, ...Object.values(blueprint.weights));
    const hasTopicWeights = Object.keys(blueprint.weights).length > 0;
    const adaptive = ['guided', 'weak'].includes(blueprint.mode);
    const ranks = new Map(pool.map(item => {
      const mastery = own(current.concepts, item.concept)?.mastery ?? 'unseen';
      const seen = Boolean(own(current.items, item.id)?.attempts);
      const rank = (mastery === 'red' || mastery === 'yellow') && !seen ? 3
        : mastery === 'red' ? 2 : mastery === 'yellow' || !seen ? 1 : 0;
      return [item.id, rank];
    }));
    while (selected.length < blueprint.length && pool.length) {
      const rank = adaptive ? pool.reduce((maximum, item) => Math.max(maximum, ranks.get(item.id)), 0) : 0;
      const eligible = rank ? pool.filter(item => ranks.get(item.id) === rank) : pool;
      const counts = new Map();
      for (const item of eligible) counts.set(item.topicId, (counts.get(item.topicId) ?? 0) + 1);
      const weighted = eligible.map(item => {
        const relativeWeight = (own(blueprint.weights, item.topicId) ?? 1) / maxWeight;
        const challenge = blueprint.mode === 'nightmare' ? item.difficulty * item.difficulty : 1;
        return relativeWeight * challenge / (hasTopicWeights ? counts.get(item.topicId) : 1);
      });
      let draw = random() * weighted.reduce((sum, weight) => sum + weight, 0);
      const index = weighted.findIndex(weight => (draw -= weight) < 0);
      const item = eligible[index < 0 ? eligible.length - 1 : index];
      selected.push(item);
      pool = pool.filter(candidate => candidate !== item);
    }
    return copy(selected);
  }

  function challengeFor(pack, challengeId) {
    const item = challengesByPack.get(pack.id).get(challengeId);
    need(item, 'Challenge ' + challengeId, 'does not exist in this pack.');
    return item;
  }

  function startChallenge(packId, challengeId) {
    const pack = activePack(packId);
    const item = challengeFor(pack, challengeId);
    const { correctChoices, rationale, hints, ...visible } = item;
    return {
      ...copy(visible), packId, challengeId,
      challengeVersion: pack.version,
      signature: questionSignature(item),
      choices: shuffle(item.choices.map((text, index) => ({ id: 'c' + index, text })), random),
      attempts: 0, hintsUsed: 0, hintCount: hints.length, completed: false
    };
  }

  function sessionItem(session) {
    const item = challengeFor(activePack(session.packId), session.challengeId);
    need(session.signature === questionSignature(item), 'This challenge', 'changed after the session started. Start a fresh challenge.');
    return item;
  }

  function revealHint(session) {
    const item = sessionItem(session);
    if (session.completed || session.hintsUsed >= item.hints.length) return null;
    const hint = item.hints[session.hintsUsed++];
    const progress = editProgress(session.packId);
    const stats = own(progress.items, item.id) ?? emptyItem();
    stats.identity = compatibility(item);
    const concept = own(progress.concepts, item.concept) ?? emptyConcept();
    stats.hintsUsed++;
    concept.hintsUsed++;
    if (session.hintsUsed >= 2) {
      concept.mastery = 'red';
      concept.demonstrations = [];
      concept.demonstrationContexts = {};
    }
    progress.items = { ...progress.items, [item.id]: stats };
    progress.concepts = { ...progress.concepts, [item.concept]: concept };
    persist();
    return hint;
  }

  function submitAttempt(session, choiceIds, { confidence = 'unsure', reasoning = false, revealAnswer = false } = {}) {
    const item = sessionItem(session);
    need(!session.completed, 'This challenge', 'is already complete.');
    const selected = unique(list(choiceIds, 'Selected choices', 1), 'Selected choices');
    need((item.format === 'multi' || selected.length === 1) && selected.every(key => session.choices.some(choice => choice.id === key)),
      'Selected choices', 'do not match this challenge.');
    const correctChoiceIds = item.correctChoices.map(index => 'c' + index);
    const correct = selected.length === correctChoiceIds.length && correctChoiceIds.every(key => selected.includes(key));
    const firstAttempt = session.attempts === 0;
    session.attempts++;
    session.completed = correct;
    const progress = editProgress(session.packId);
    const stats = own(progress.items, item.id) ?? emptyItem();
    stats.identity = compatibility(item);
    const concept = own(progress.concepts, item.concept) ?? emptyConcept();
    const fresh = stats.attempts === 0;
    const guessed = ['guess', 'guessed', 'guessing'].includes(confidence);
    const explained = reasoning === true || reasoning === 'explained';
    const contextId = session.caseId ? 'case:' + session.caseId : 'scenario:' + item.id;
    for (const entry of [stats, concept]) {
      entry.attempts++;
      entry.correct += Number(correct);
      entry.firstAttemptCorrect += Number(correct && firstAttempt);
      entry.completed ||= correct;
    }
    addBadge(concept.distinctCases, contextId);
    if (!correct || guessed || session.hintsUsed >= 2) {
      concept.mastery = 'red';
      concept.demonstrations = [];
      concept.demonstrationContexts = {};
    } else {
      if (fresh && firstAttempt && session.hintsUsed === 0 && explained && !own(concept.demonstrationContexts ?? {}, contextId)) {
        addBadge(concept.demonstrations, item.id);
        concept.demonstrationContexts = { ...concept.demonstrationContexts, [contextId]: item.id };
      }
      concept.mastery = concept.demonstrations.length >= 2 ? 'green' : 'yellow';
    }
    if (correct && stats.correct === 1) {
      const unassisted = firstAttempt && !guessed && session.hintsUsed === 0;
      progress.rewards.xp += unassisted ? 15 : 10;
      progress.rewards.tickets += unassisted ? 2 : 1;
      addBadge(progress.rewards.achievements, 'first-assessment');
    }
    if (concept.mastery === 'green') {
      addBadge(progress.rewards.achievements, 'demonstrated-understanding');
      addBadge(progress.rewards.collectibles, 'clinical-evidence-' + item.topicId);
    }
    progress.items = { ...progress.items, [item.id]: stats };
    progress.concepts = { ...progress.concepts, [item.concept]: concept };
    progress.history.push({
      at: new Date().toISOString(), challengeId: item.id, concept: item.concept, topicId: item.topicId,
      packVersion: get(session.packId).version, caseId: session.caseId ?? null, format: item.format,
      correct, confidence, reasoning: explained, firstAttempt, hintsUsed: session.hintsUsed, mastery: concept.mastery
    });
    persist();
    return {
      correct, completed: session.completed, firstAttempt,
      correctChoiceIds: correct || revealAnswer ? correctChoiceIds : [],
      rationale: correct || revealAnswer ? item.rationale : null,
      mastery: concept.mastery, rewards: copy(progress.rewards)
    };
  }

  function caseStep(run, stepId) {
    const step = run.data.steps.find(step => step.id === stepId);
    need(step, 'Case step ' + stepId, 'is unavailable.');
    run.step = copy(step);
    run.challenge = startChallenge(run.packId, step.challengeId);
    run.challenge.caseId = run.caseId;
  }

  function startCase(packId, caseId) {
    const pack = activePack(packId);
    const entry = pack.cases.find(entry => entry.id === caseId);
    need(entry, 'Case ' + caseId, 'does not exist in this pack.');
    const data = copy(entry);
    for (const step of data.steps) step.title ??= challengeFor(pack, step.challengeId).title;
    const run = { packId, caseId, data, history: [], nextSteps: [], completed: false };
    caseStep(run, entry.start);
    return run;
  }

  function submitCaseStep(run, choiceIds, options) {
    need(!run.completed && !run.nextSteps.length, 'This case step', 'has already resolved. Select the next step.');
    const result = submitAttempt(run.challenge, choiceIds, options);
    const step = run.step;
    const feedback = result.correct ? step.feedback : step.retryFeedback;
    if (result.correct && step.success === 'complete') {
      run.completed = true;
      const progress = editProgress(run.packId);
      awardCase(progress, run.caseId);
      result.rewards = copy(progress.rewards);
      persist();
    } else if (result.correct) {
      run.nextSteps = [step.success].flat();
    } else if (step.retry && step.retry !== step.id) {
      run.nextSteps = [step.retry];
    }
    run.history.push({ stepId: step.id, correct: result.correct, feedback: feedback ?? null });
    return {
      ...result, completed: run.completed, stepCompleted: result.correct,
      nextSteps: [...run.nextSteps], feedback: feedback ?? null, patientState: step.patientState ?? null
    };
  }

  function advanceCase(run, stepId) {
    need(run.nextSteps.includes(stepId), 'Case step ' + stepId, 'is not a valid next step.');
    caseStep(run, stepId);
    run.nextSteps = [];
    return run;
  }

  function completePuzzle(packId, puzzleId, assignments) {
    const puzzle = activePack(packId).puzzles.find(entry => entry.id === puzzleId);
    need(puzzle, 'Puzzle ' + puzzleId, 'does not exist in this pack.');
    const selected = Object.entries(record(assignments, 'Puzzle assignments'));
    const itemGroups = new Map(puzzle.items.map(item => [item.id, item.group]));
    const groupIds = new Set(puzzle.groups.map(group => group.id));
    need(selected.every(([item, group]) => itemGroups.has(item) && groupIds.has(group)),
      'Puzzle assignments', 'contains an unknown item or group.');
    const count = selected.filter(([item, group]) => itemGroups.get(item) === group).length;
    const correct = count === puzzle.items.length;
    const progress = editProgress(packId);
    const status = own(progress.puzzles, puzzleId) ?? { attempts: 0, completed: false };
    status.attempts++;
    if (correct && !status.completed) {
      status.completed = true;
      progress.rewards.xp += 12;
      progress.rewards.tickets++;
      addBadge(progress.rewards.collectibles, 'clinical-puzzle-' + puzzleId);
    }
    progress.puzzles = { ...progress.puzzles, [puzzleId]: status };
    persist();
    return {
      correct, completed: correct, count, total: puzzle.items.length,
      rationale: correct ? puzzle.rationale : null, rewards: copy(progress.rewards)
    };
  }

  function getReport(packId) {
    const pack = get(packId);
    const progress = progressFor(packId);
    const breakdown = function(field) {
      const groups = new Map();
      for (const item of pack.challenges) {
        for (const label of item[field]) {
          if (!groups.has(label)) groups.set(label, []);
          groups.get(label).push(item);
        }
      }
      return Object.fromEntries([...groups].map(([label, items]) => [label, itemStats(items, progress)]));
    };
    return {
      schemaVersion: 1, packId, packTitle: pack.title, packVersion: pack.version,
      summary: itemStats(pack.challenges, progress),
      topics: Object.fromEntries(pack.topics.map(topic => [topic.id, {
        label: topic.label, ...itemStats(pack.challenges.filter(item => item.topicId === topic.id), progress)
      }])),
      medications: breakdown('medications'),
      disorders: breakdown('disorders'),
      ...copy(progress)
    };
  }

  function resetProgress(packId) {
    get(packId);
    delete state.progress[packId];
    persist();
  }

  return {
    listPacks: () => copy([...packs.values()]),
    getPack: packId => copy(packs.get(packId)),
    get storageStatus() { return storageStatus; },
    isPackEnabled, setPackEnabled, importPack, recommend,
    validateBlueprint: (packId, input) => validateBlueprint(get(packId), input),
    startChallenge, revealHint, submitAttempt, startCase, submitCaseStep, advanceCase, completePuzzle,
    getProgress: packId => copy(progressFor(packId)),
    getReport,
    getRewards: packId => copy(progressFor(packId).rewards),
    resetProgress
  };
}
