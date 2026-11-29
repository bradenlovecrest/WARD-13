import { chapter, complexityLevels, convergence, equipment, evidence, objects, rooms } from './chapter.js';

export const SAVE_KEY = 'ward13.investigation.0013.v1';

function blank() {
  return {
    version: chapter.version, started: false, room: 'station', scene: 'room', focus: null,
    settings: { complexity: 'civilian', assistance: 'hints', horrorIntensity: 'low',
      scaresEnabled: false, voiceEnabled: false, audioVolume: 45, ambience: false },
    found: [], visits: {}, events: [], relay: { frame: 'outage', inspected: [] },
    fixture: { selected: null, tested: [] }, patient: 'waiting', disclosure: null,
    board: { clinical: {}, institutional: {} }, attempts: [], solved: { clinical: false, institutional: false },
    notice: '', ended: false,
  };
}

export function load(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(SAVE_KEY));
    if (saved?.version === chapter.version && Object.hasOwn(rooms, saved.room) &&
        ['room', 'clinical', 'institutional', 'handoff', 'ending'].includes(saved.scene) &&
        ['waiting', 'acknowledged', 'reassessed'].includes(saved.patient) &&
        (saved.focus === null || rooms[saved.room].objects.some(([id]) => id === saved.focus)) &&
        Array.isArray(saved.found) && saved.found.every(key => Object.hasOwn(evidence, key)) &&
        Array.isArray(saved.events) && Array.isArray(saved.attempts) && saved.visits &&
        saved.settings && Object.keys(settings).every(key => settings[key](saved.settings[key])) &&
        saved.solved && saved.board?.clinical && saved.board?.institutional &&
        Array.isArray(saved.relay?.inspected) && Array.isArray(saved.fixture?.tested)) return saved;
  } catch {
    // An unreadable or expired save falls back to a new local investigation.
  }
  return blank();
}

export function save(storage, state) {
  try {
    if (!storage) return false;
    storage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function reset(state) {
  return { ...blank(), settings: { ...state.settings } };
}

function add(list, key) {
  if (!list.includes(key)) list.push(key);
}

function discover(state, keys) {
  for (const key of keys) add(state.found, key);
}

export function canEscalate(state) {
  return state.started && !state.ended && state.patient === 'waiting' &&
    (state.room === 'observation' || state.found.includes('intercom') || state.found.includes('cup'));
}

export function canResolve(state) {
  return state.patient === 'reassessed' && state.solved.clinical && state.solved.institutional;
}

export function currentEvidence(state, id) {
  const [title, civilian, nursing] = evidence[id];
  return { id, title, text: state.settings.complexity === 'nursing' ? nursing || civilian : civilian };
}

export function boardRules(kind, level) {
  return convergence.boards[kind === 'institutional' ? kind : level] || [];
}

export function evaluateBoard(rules, links) {
  return rules.filter(({ id, need, corroboration = [] }) => {
    const selected = links[id] || [];
    return need.some(key => !selected.includes(key)) || selected.some(key => !need.includes(key) && !corroboration.includes(key));
  }).map(rule => rule.id);
}

function compare(state, kind) {
  if (!Object.hasOwn(state.board, kind)) return;
  const rules = boardRules(kind, state.settings.complexity);
  if (!rules.length) {
    state.notice = 'This clinical level has no authored encounter yet.';
    return;
  }
  const failed = evaluateBoard(rules, state.board[kind]);
  if (kind === 'clinical' && failed.length === 0 && state.patient !== 'reassessed') {
    state.notice = state.patient === 'waiting'
      ? 'The findings justify help now. Call for assistance before finalizing the interpretation.'
      : 'The responder asks what changed after support. Return to the bedside for a fresh observation.';
    add(state.attempts, state.patient === 'waiting' ? 'unresolved-escalation' : 'omitted-reassessment');
    return;
  }
  if (failed.length) {
    state.notice = kind === 'clinical'
      ? 'This theory leaves part of the bedside picture unexplained. Compare the patient, the monitor’s sources, and what the medication record can establish.'
      : 'The record still lacks a defensible correction. Separate what the system says, how it certified the exit, and who is here now.';
    add(state.attempts, kind === 'clinical' ? 'unsupported-clinical' : 'unsupported-record');
    return;
  }
  state.solved[kind] = true;
  state.notice = kind === 'clinical'
    ? 'Handoff supported. A real change required escalation. Medication exposure is relevant, but the cause remains unresolved.'
    : 'Correction supported. Present identity is verified, and the 00:13 certification had no live observation. Continuous presence and authorship remain unknown.';
}

function inspect(state, id) {
  const object = rooms[state.room].objects.find(item => item[0] === id);
  if (!object) return;
  state.scene = 'room';
  state.focus = id;
  discover(state, objects[id].evidence || []);
  if (id === 'blind') add(state.events, 'cup-moved');
  if (id === 'call') add(state.events, 'local-call');
  if (id === 'patient') add(state.events, 'patient-spoke');
  if (id === 'intercom') add(state.events, 'line-open');
}

function roomChange(state, destination) {
  if (!Object.hasOwn(rooms, destination)) return;
  state.room = destination;
  state.scene = 'room';
  state.focus = null;
  state.visits[destination] = (state.visits[destination] || 0) + 1;
  if (destination === 'observation') {
    discover(state, ['statement']);
    add(state.events, 'seen-bed');
  }
}

function noteCertification(state) {
  const usedReplay = state.relay.inspected.includes('0013-local') && state.relay.inspected.includes('0013-central');
  const usedPaper = ['strip', 'manual'].every(key => state.found.includes(key));
  if (!usedReplay && !usedPaper) {
    state.notice = 'Compare both channels at certification, or recover the witnessed manual test.';
    return;
  }
  discover(state, ['certification']);
  add(state.events, 'printed-before-voice');
  state.notice = 'The paper says CLEAR. The local relay supplied NO REPORT. Keep both.';
}

const settings = {
  complexity: value => Object.hasOwn(complexityLevels, value) && complexityLevels[value].available,
  assistance: value => ['quiet', 'hints'].includes(value),
  horrorIntensity: value => ['off', 'low', 'full'].includes(value),
  scaresEnabled: value => typeof value === 'boolean',
  voiceEnabled: value => typeof value === 'boolean',
  ambience: value => typeof value === 'boolean',
  audioVolume: value => Number.isFinite(value) && value >= 0 && value <= 100,
};

export function act(previous, action) {
  const state = structuredClone(previous);
  const { type, value, key, slot } = action;
  if (type === 'settings') {
    if (Object.hasOwn(settings, key) && settings[key](value)) {
      if (key === 'complexity' && state.started) return state;
      state.settings[key] = value;
    }
    return state;
  }
  if (type === 'start' && !state.started) {
    state.started = true;
    roomChange(state, 'station');
    return state;
  }
  if (!state.started || state.ended) return state;
  state.notice = '';
  switch (type) {
    case 'room': roomChange(state, value); break;
    case 'inspect': inspect(state, value); break;
    case 'relay-frame':
      if (state.focus === 'relay' && ['outage', '0013'].includes(value)) state.relay.frame = value;
      break;
    case 'relay-channel':
      if (state.focus === 'relay' && ['local', 'central'].includes(value)) {
        add(state.relay.inspected, state.relay.frame + '-' + value);
        state.notice = value === 'local' ? 'Local relay: NO REPORT. The input lamp remains dark.'
          : state.relay.frame === '0013' ? '00:13 · Central printer: CLEAR. No observer listed.'
            : '00:01 · Central output: certification pending.';
      }
      break;
    case 'certify':
      if (['relay', 'tray', 'printer'].includes(state.focus)) noteCertification(state);
      break;
    case 'fixture-select':
      if (state.focus === 'fixture' && Object.hasOwn(equipment, value)) state.fixture.selected = value;
      break;
    case 'fixture-test':
      if (state.focus === 'fixture' && state.fixture.selected) {
        add(state.fixture.tested, state.fixture.selected);
        const channel = equipment[state.fixture.selected];
        state.notice = channel.name + ' · ' + channel.before + ' → ' + channel.after + ' · sample ' + channel.stamp;
        if (Object.keys(equipment).every(id => state.fixture.tested.includes(id))) {
          discover(state, ['stale']);
          add(state.events, 'trace-froze');
        }
      }
      break;
    case 'read-service':
      if (state.focus === 'monitor') {
        discover(state, ['stale', 'oxygen']);
        add(state.events, 'trace-froze');
        state.notice = 'Service header: respiratory sample 00:01 and held. Separate oxygen channel: current.';
      }
      break;
    case 'recover-records':
      if (state.focus === 'printer') {
        discover(state, ['manual', 'strip']);
        state.notice = 'Audit copy received. Compare the event strip and manual test before recording a correction.';
      }
      break;
    case 'reconcile-medication':
      if (state.found.includes('medication') && ['pocket', 'sleeve'].includes(state.focus)) {
        discover(state, ['comparison']);
        state.notice = 'The two sources disagree about the exposure. Neither establishes the cause of the current change.';
      }
      break;
    case 'escalate':
      if (canEscalate(state)) {
        state.patient = 'acknowledged';
        add(state.events, 'help-acknowledged');
        state.notice = 'The bedside responder acknowledges the call. Continue direct observation. Support is on its way.';
      }
      break;
    case 'reassess':
      if (state.room === 'observation' && state.patient === 'acknowledged' && state.found.includes('bedside')) {
        state.patient = 'reassessed';
        discover(state, ['reassessment', 'identity']);
        state.notice = 'After support, Vale is easier to rouse. The responder verifies two identifiers and takes the handoff for continued monitoring.';
      } else state.notice = 'First obtain a bedside observation and request help so you have a change to compare.';
      break;
    case 'board-open':
      if (state.room === 'observation' && Object.hasOwn(state.board, value)) { state.scene = value; state.focus = null; }
      break;
    case 'board-link':
      if (!Object.hasOwn(state.board, state.scene) || state.solved[state.scene] || !state.found.includes(value) ||
          !boardRules(state.scene, state.settings.complexity).some(rule => rule.id === slot)) break;
      state.board[state.scene][slot] ||= [];
      if (state.board[state.scene][slot].includes(value)) {
        state.board[state.scene][slot] = state.board[state.scene][slot].filter(item => item !== value);
      } else add(state.board[state.scene][slot], value);
      break;
    case 'board-submit':
      if (Object.hasOwn(state.board, state.scene) && !state.solved[state.scene]) compare(state, state.scene);
      break;
    case 'help':
      if (state.settings.assistance === 'hints') {
        add(state.attempts, 'hint-used');
        state.notice = state.room === 'records' ? 'Move to 00:13 and compare the two different accounts of the same event.'
          : state.room === 'treatment' ? 'Test each trace once. The important difference is which one responds to the fixture.'
            : state.room === 'observation' ? 'The evidence board separates what happened to the patient from what the hospital certified. Check the bedside pocket, monitor service header and printer for missed evidence.'
              : 'The handoff, discharge display and local call panel come from different systems.';
      }
      break;
    case 'disclose':
      if (canResolve(state) && state.room === 'observation' && ['witness', 'archive'].includes(value)) {
        state.disclosure = value;
        state.scene = 'handoff';
        state.focus = null;
      }
      break;
    case 'reveal':
      if (state.scene === 'handoff' && state.disclosure) {
        state.ended = true;
        state.scene = 'ending';
        add(state.events, 'duplicate-impression');
      }
      break;
  }
  return state;
}

export const encounterId = convergence.id;
