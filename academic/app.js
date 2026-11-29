import { createAcademy, validatePack } from './engine.js';
import { campaignEnding, campaignRoom } from './campaign.js';
import { createPresentation } from './presentation.js';

const SAVE_KEY = 'ward13.academic.ui.v1';
const PACK_FILES = ['./packs/general-nursing.json'];
const $ = id => document.getElementById(id);
const main = $('main-view');
const modes = {
  guided: 'Guided review', story: 'Story campaign', exam: 'Exam simulation',
  nightmare: 'Nightmare difficulty', weak: 'Targeted weak-topic practice', custom: 'Custom study',
};
const presentationDefaults = {
  voiceEnabled: false, scaresEnabled: false, horrorIntensity: 'low', audioVolume: 45,
};
const escape = value => String(value ?? '').replace(/[&<>"']/g, symbol => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[symbol]);
const checked = value => value ? ' checked' : '';
const selected = value => value ? ' selected' : '';

let storage;
try { storage = window.localStorage; } catch { /* This browser blocks local storage. */ }
let saved = {};
try { saved = JSON.parse(storage?.getItem(SAVE_KEY) || '{}') || {}; } catch { /* Recover from invalid state. */ }
const ui = {
  settings: { ...presentationDefaults, ...saved.settings },
  setup: { mode: 'guided', length: 12, includeProvisional: true, examProvisional: false, limitMinutes: 0, ...saved.setup },
  blueprints: saved.blueprints || {},
  run: saved.run || null,
  last: saved.last || null,
  storyJournal: saved.storyJournal || {},
  storyInventory: saved.storyInventory || {},
};
let academy;
let activeCue = 'opening';
let clock;
let storageWarning = false;

function notice(message) {
  const element = $('notice');
  element.textContent = message;
  element.hidden = !message;
}

function persist() {
  try {
    if (!storage) throw new Error('Storage unavailable');
    storage.setItem(SAVE_KEY, JSON.stringify(ui));
  } catch {
    if (!storageWarning) {
      storageWarning = true;
      notice('Local storage is unavailable or full. This tab works, but changes may be lost after closing it. Export your results before leaving.');
    }
  }
}

const presentation = createPresentation({
  onSettingsChange(settings) {
    ui.settings = settings;
    persist();
  },
});
presentation.applySettings(ui.settings);

function showScene(title, description, room = 'station', cue = 'opening') {
  const cueChanged = activeCue !== cue;
  activeCue = cue;
  presentation.showRoom(room);
  $('room-name').textContent = title;
  $('room-description').textContent = description;
  if (cueChanged || !$('nurse-line').dataset.captioned) {
    presentation.captionVoice(cue);
    $('nurse-line').dataset.captioned = 'true';
  }
}

function render(name, html, focus = true) {
  main.dataset.screen = name;
  clearInterval(clock);
  main.innerHTML = html;
  if (focus) (main.querySelector('[data-screen-heading]') || main).focus();
}

function heading(title, level = 2) {
  return `<h${level} tabindex="-1" data-screen-heading>${escape(title)}</h${level}>`;
}

function activePack() {
  const enabled = academy.listPacks().filter(pack => academy.isPackEnabled(pack.id));
  return enabled.find(pack => pack.id === ui.setup.packId) || enabled[0];
}

function packConfig(packId) {
  return (ui.setup.byPack || {})[packId] || {};
}

function topicChoices(pack) {
  const config = packConfig(pack.id);
  const enabled = config.topics || pack.topics.map(topic => topic.id);
  return pack.topics.map(topic => `<div class="domain-row">
    <label><input type="checkbox" name="topic" value="${escape(topic.id)}"${checked(enabled.includes(topic.id))}> ${escape(topic.label)}</label>
    <label class="domain-weight">Weight <input type="number" min="0" max="100" step="0.5" value="${escape(config.weights?.[topic.id] ?? 1)}"
      data-weight="${escape(topic.id)}" aria-label="${escape(topic.label)} weight"></label>
  </div>`).join('');
}

function moduleChoices(pack) {
  const excluded = new Set(packConfig(pack.id).excludeModules || []);
  const submodules = new Map();
  for (const item of pack.challenges) submodules.set(item.module || item.subdomain, item.subdomain);
  return [...submodules].sort((a, b) => a[1].localeCompare(b[1])).map(([id, label]) =>
    `<label><input type="checkbox" name="module" value="${escape(id)}"${checked(!excluded.has(id))}> ${escape(label)}</label>`).join('');
}

function openHome(focus = true) {
  const pack = activePack();
  const savedRun = ui.run;
  const reportId = pack?.id || academy.getPack(ui.last?.packId)?.id;
  const isExam = ui.setup.mode === 'exam';
  const blueprint = pack && ui.blueprints[pack.id];
  const provisionalLocked = isExam && blueprint?.includeProvisional === false;
  showScene('The Missing Admission', 'NURS 311 · Pathophysiology and Pharmacology');
  render('home', `<section class="panel stack">
    ${heading('Study desk')}
    <p>Follow the missing admission or assemble a focused session. The starter bank is provisional general nursing education. Faculty alignment is pending.</p>
    <div class="toolbar">
      ${savedRun ? '<button id="resume-session" type="button">Resume saved session</button>' : ''}
      ${reportId ? '<button id="review-report" type="button">Study report</button>' : ''}
    </div>
    ${pack ? `<form id="setup-form" class="stack">
      <div class="mode-grid">
        <label for="pack">Content pack<select id="pack">${academy.listPacks().filter(item => academy.isPackEnabled(item.id)).map(item =>
          `<option value="${escape(item.id)}"${selected(pack.id === item.id)}>${escape(item.title)} · v${escape(item.version)}</option>`).join('')}</select></label>
        <label for="mode">Study mode<select id="mode">${Object.entries(modes).map(([id, label]) =>
          `<option value="${id}"${selected(ui.setup.mode === id)}>${label}</option>`).join('')}</select></label>
        <label for="session-length">Question count<input id="session-length" type="number" min="1" max="200" value="${escape(isExam && blueprint?.length ? blueprint.length : ui.setup.length)}"${isExam && blueprint?.length ? ' readonly' : ''}></label>
      </div>
      <label><input id="include-provisional" type="checkbox"${checked(isExam ? !provisionalLocked && ui.setup.examProvisional : ui.setup.includeProvisional)}${provisionalLocked ? ' disabled' : ''}>
        ${provisionalLocked ? 'This blueprint excludes provisional material' : isExam
          ? 'Explicitly allow provisional material in this practice simulation' : 'Include provisional general nursing material'}</label>
      ${isExam ? `<label for="time-limit">Optional exam time limit in minutes <input id="time-limit" type="number" min="0" max="360" value="${escape(ui.setup.limitMinutes)}"></label>
      <p class="muted">Set the limit to 0 for untimed practice. Feedback appears after the submission is finished.${blueprint ? ` Blueprint applied · ${escape(blueprint.title || blueprint.id || 'Imported blueprint')}.` : ' Without a faculty blueprint, this is a practice selection.'}</p>` : ''}
      <details id="domain-options"${ui.setup.mode === 'custom' ? ' open' : ''}><summary>Topics and study weights</summary>
        <div class="domain-grid">${topicChoices(pack)}</div>
        <p class="muted">Weights adjust sampling among available questions. A weight of zero excludes the topic.</p>
        <details><summary>Enable or disable submodules</summary><div class="domain-grid">${moduleChoices(pack)}</div></details>
      </details>
      <button id="start-session" type="submit">Start ${escape(modes[ui.setup.mode]?.toLowerCase() || 'session')}</button>
    </form>
    ${pack.cases?.length ? `<details><summary>Sequential patient cases</summary><div class="case-actions">
      ${pack.cases.map(item => `<div class="stack"><button type="button" data-case="${escape(item.id)}">${escape(item.title)}</button><p>${escape(item.summary)}</p></div>`).join('')}
    </div></details>` : ''}
    ${pack.puzzles?.length ? `<details><summary>Interactive clinical puzzles</summary><div class="case-actions">
      ${pack.puzzles.map(item => `<button type="button" data-clinical-puzzle="${escape(item.id)}">${escape(item.title)}</button>`).join('')}
    </div></details>` : ''}` : '<p>Enable or import a content pack to start a session.</p>'}
  </section>
  <section class="panel stack" aria-labelledby="library-title">
    <h2 id="library-title">Content library</h2>
    ${academy.listPacks().map(item => `<label><input type="checkbox" data-enable-pack="${escape(item.id)}"${checked(academy.isPackEnabled(item.id))}> ${escape(item.title)} · v${escape(item.version)} · ${item.challenges.length} questions</label>`).join('')}
    <label for="content-import">Import or update a JSON content pack<input id="content-import" type="file" accept=".json,application/json"></label>
    <label for="blueprint-import">Import a JSON blueprint for this pack<input id="blueprint-import" type="file" accept=".json,application/json"${pack ? '' : ' disabled'}></label>
    ${blueprint ? '<button id="remove-blueprint" type="button">Remove imported blueprint</button>' : ''}
    <p class="muted">Imports stay in this browser. Use original or authorized study content. <a href="../docs/ACADEMIC_EDITION.md">Content and import instructions</a></p>
  </section>`, focus);
}

function saveSetup(form) {
  const packId = form.querySelector('#pack').value;
  const mode = form.querySelector('#mode').value;
  const data = new FormData(form);
  const length = Number(form.querySelector('#session-length').value);
  ui.setup = {
    ...ui.setup, packId, mode,
    ...(Number.isInteger(length) && length > 0 ? { length } : {}),
    ...(mode === 'exam'
      ? { examProvisional: form.querySelector('#include-provisional').checked, limitMinutes: Number(form.querySelector('#time-limit')?.value || 0) }
      : { includeProvisional: form.querySelector('#include-provisional').checked }),
    byPack: {
      ...ui.setup.byPack,
      [packId]: {
        topics: data.getAll('topic'),
        weights: Object.fromEntries(Array.from(form.querySelectorAll('[data-weight]'), item => [item.dataset.weight, Number(item.value || 0)])),
        excludeModules: [...form.querySelectorAll('[name="module"]:not(:checked)')].map(item => item.value),
      },
    },
  };
  persist();
}

function replaceRun() {
  return !ui.run || window.confirm('Replace the saved session? Recorded study results and rewards are kept.');
}

function startSession(form) {
  saveSetup(form);
  const pack = activePack();
  const setup = ui.setup;
  const config = packConfig(pack.id);
  const isExam = setup.mode === 'exam';
  const blueprint = isExam ? ui.blueprints[pack.id] || {} : {};
  if (!config.topics.length && (!isExam || !ui.blueprints[pack.id])) {
    notice('Select at least one topic to start a session.');
    return;
  }
  const includeProvisional = isExam
    ? setup.examProvisional && blueprint.includeProvisional !== false
    : setup.includeProvisional;
  const ids = academy.recommend(pack.id, {
    length: setup.length,
    ...config,
    ...blueprint,
    mode: setup.mode,
    includeProvisional,
    examRelevantOnly: blueprint.examRelevantOnly ?? (isExam && !includeProvisional),
  }).map(item => item.id);
  if (!ids.length) {
    notice(isExam && !includeProvisional
      ? 'No eligible verified questions. Import a verified pack and blueprint, or explicitly allow provisional questions for practice.'
      : 'This configuration has no eligible questions. Check your topics, weights and provisional setting.');
    return;
  }
  if (!replaceRun()) return;
  const story = setup.mode === 'story';
  ui.run = {
    kind: 'questions', mode: setup.mode, packId: pack.id, packVersion: pack.version,
    startedAt: Date.now(), ids, index: 0, answers: [], challenge: null,
    roomIndex: 0, roomCount: story ? Math.min(ids.length, 7) : 0,
    chapterOpen: false, puzzle: {}, found: {}, inventory: [],
    deadline: isExam && setup.limitMinutes ? Date.now() + setup.limitMinutes * 60000 : null,
  };
  persist();
  const desired = blueprint.length || setup.length;
  notice(ids.length < desired ? `The selected bank has ${ids.length} eligible questions for this session.` : '');
  resume();
}

function startPatientCase(id) {
  const pack = activePack();
  const item = pack?.cases?.find(entry => entry.id === id);
  if (!item) return;
  const challenges = new Map(pack.challenges.map(challenge => [challenge.id, challenge]));
  const provisional = item.steps.some(step => challenges.get(step.challengeId)?.verification === 'provisional');
  if (!ui.setup.includeProvisional && provisional) {
    notice('Enable provisional material to open this starter case.');
    return;
  }
  if (!replaceRun()) return;
  ui.run = {
    kind: 'case', mode: 'guided', packId: pack.id, packVersion: pack.version,
    startedAt: Date.now(), caseRun: academy.startCase(pack.id, id), answers: [],
  };
  persist();
  notice('');
  resume();
}

function startClinicalPuzzle(id) {
  const pack = activePack();
  const puzzle = pack?.puzzles?.find(entry => entry.id === id);
  if (!puzzle) return;
  if (puzzle.verification === 'provisional' && !ui.setup.includeProvisional) {
    notice('Enable provisional material to open this starter puzzle.');
    return;
  }
  if (!replaceRun()) return;
  ui.run = {
    kind: 'clinical-puzzle', mode: 'guided', packId: pack.id, packVersion: pack.version,
    startedAt: Date.now(), puzzleId: id, puzzleSignature: puzzleSignature(puzzle), assignments: {}, selected: null,
    solved: false, attempted: false, answers: [],
  };
  persist();
  notice('');
  resume();
}

function puzzleSignature(puzzle) {
  return JSON.stringify([puzzle.items, puzzle.groups]);
}

function getClinicalPuzzle() {
  const run = ui.run;
  const pack = academy.getPack(run.packId);
  const puzzle = pack?.puzzles?.find(item => item.id === run.puzzleId);
  if (!puzzle || (run.puzzleSignature
    ? run.puzzleSignature !== puzzleSignature(puzzle)
    : run.packVersion !== pack.version)) {
    throw new Error('This clinical puzzle changed with the pack. Reopen it from the study desk.');
  }
  return puzzle;
}

function renderClinicalPuzzle(focus = true) {
  const run = ui.run;
  const puzzle = getClinicalPuzzle();
  showScene('Clinical investigation', 'Sort the evidence into the appropriate categories.', 'treatment', 'treatment');
  render('clinical-puzzle', `<section class="panel stack">
    ${heading(puzzle.title)}
    <p>${escape(puzzle.summary)}</p>
    <p class="muted">${escape(itemLabel(puzzle))} · Untimed</p>
    <div class="stack" aria-label="Evidence to classify">
      ${puzzle.items.map(item => {
        const assigned = puzzle.groups.find(group => group.id === run.assignments[item.id]);
        return `<button type="button" data-evidence="${escape(item.id)}" aria-pressed="${run.selected === item.id}"${run.solved ? ' disabled' : ''}>${escape(item.label)} · ${escape(assigned?.label || 'Unassigned')}</button>`;
      }).join('')}
    </div>
    ${run.solved ? `<p class="status" id="puzzle-feedback" role="status" tabindex="-1">Evidence verified. ${escape(puzzle.rationale)}</p>
      <details><summary>Source provenance</summary><ul>${puzzle.references.map(reference => `<li>${escape(reference)}</li>`).join('')}</ul></details>
      <button id="finish-clinical-puzzle" type="button">Finish investigation</button>`
      : `<p>Select an evidence card, then choose a category. Select it again to change its category.</p>
        <div class="case-actions" aria-label="Evidence categories">${puzzle.groups.map(group =>
          `<button type="button" data-group="${escape(group.id)}"${run.selected ? '' : ' disabled'}>${escape(group.label)}</button>`).join('')}</div>
        ${run.attempted ? '<p class="status" id="puzzle-feedback" role="status" tabindex="-1">Some evidence is out of place. Recheck the labels and revise the categories.</p>' : ''}
        <button id="check-clinical-puzzle" type="button"${puzzle.items.every(item => Object.hasOwn(run.assignments, item.id)) ? '' : ' disabled'}>Check evidence</button>`}
  </section>`, focus);
}

function updateClinicalPuzzle(button) {
  const run = ui.run;
  getClinicalPuzzle();
  if (button.dataset.evidence) run.selected = button.dataset.evidence;
  if (button.dataset.group && run.selected) {
    run.assignments[run.selected] = button.dataset.group;
    run.selected = null;
  }
  if (button.id === 'check-clinical-puzzle') {
    const outcome = academy.completePuzzle(run.packId, run.puzzleId, run.assignments);
    run.solved = outcome.correct;
    run.attempted = !run.solved;
  }
  persist();
  renderClinicalPuzzle(false);
  if (button.dataset.evidence) main.querySelector('[data-group]')?.focus();
  else if (button.dataset.group) {
    const unassigned = [...main.querySelectorAll('[data-evidence]')].find(item => !Object.hasOwn(run.assignments, item.dataset.evidence));
    (unassigned || $('check-clinical-puzzle'))?.focus();
  } else $('puzzle-feedback')?.focus();
}

function currentRoom(run = ui.run) {
  return campaignRoom(run.roomIndex, run.roomCount);
}

function chapterBoundary(run) {
  return Math.ceil((run.roomIndex + 1) * run.ids.length / run.roomCount);
}

function openChapter(focus = true) {
  const run = ui.run;
  const room = currentRoom();
  const state = run.puzzle[room.id] || { picks: [], done: false };
  const puzzle = room.puzzle;
  showScene(room.title, room.description, room.id, room.cue);
  render('chapter', `<section class="panel stack">
    ${heading(`Investigate ${room.title}`)}
    <p>Room ${run.roomIndex + 1} of ${run.roomCount}</p>
    ${puzzle ? `<div id="puzzle-form" class="stack">
      <h3>${escape(puzzle.title)}</h3>
      <p>${escape(puzzle.instructions)}</p>
      <div class="case-actions" role="group" aria-label="Evidence sequence">
        ${puzzle.steps.map((label, index) => `<button type="button" data-puzzle-step="${index}"${state.picks.includes(index) || state.done ? ' disabled' : ''}>${escape(label)}</button>`).join('')}
      </div>
      <ol id="puzzle-order" aria-label="Selected sequence">${state.picks.map(index => `<li>${escape(puzzle.steps[index])}</li>`).join('')}</ol>
      <p id="puzzle-status" role="status">${escape(state.done ? (state.alternative ? puzzle.alternative : 'The originals match. Evidence located.') : state.feedback || 'There is no time limit.')}</p>
      ${state.done ? '' : '<div class="toolbar"><button id="puzzle-reset" type="button">Reset sequence</button><button id="puzzle-alternative" type="button">Read the untimed evidence transcript</button></div>'}
    </div>` : '<p>Open the local evidence file to begin the next part of the investigation.</p>'}
    <button id="begin-chapter" type="button"${puzzle && !state.done ? ' disabled' : ''}>Inspect the evidence and continue</button>
  </section>`, focus);
}

function updatePuzzle(action, index) {
  const room = currentRoom();
  const { puzzle } = room;
  let state = ui.run.puzzle[room.id] || { picks: [], done: false };
  if (state.done) return;
  if (action === 'reset') state = { picks: [], done: false };
  if (action === 'alternative') state = { picks: [...puzzle.answer], done: true, alternative: true };
  if (action === 'pick' && !state.picks.includes(index) && state.picks.length < puzzle.steps.length) {
    state.picks.push(index);
    if (state.picks.length === puzzle.answer.length) {
      state.done = puzzle.answer.every((step, offset) => step === state.picks[offset]);
      if (!state.done) state.feedback = 'The order does not match the log. Reset the sequence to try again.';
    }
  }
  ui.run.puzzle[room.id] = state;
  persist();
  openChapter(false);
  const next = state.done ? $('begin-chapter') : main.querySelector('[data-puzzle-step]:not(:disabled)') || $('puzzle-reset');
  next?.focus({ preventScroll: true });
}

function beginChapter() {
  const run = ui.run;
  const room = currentRoom();
  if (room.puzzle && !run.puzzle[room.id]?.done) return;
  run.chapterOpen = true;
  run.found[room.id] = room.evidence;
  if (!run.inventory.includes(room.item)) run.inventory.push(room.item);
  const journal = ui.storyJournal[run.packId] ||= {};
  journal[room.id] = room.evidence;
  const inventory = ui.storyInventory[run.packId] ||= [];
  if (!inventory.includes(room.item)) inventory.push(room.item);
  persist();
  resume();
  if (room.scare) presentation.showScare(room.scare, main.querySelector('[data-screen-heading]'));
}

function currentChallenge() {
  const run = ui.run;
  if (run.kind === 'case') return run.caseRun.challenge;
  return run.challenge ||= academy.startChallenge(run.packId, run.ids[run.index]);
}

function itemLabel(item) {
  return item.verification === 'verified' ? 'Verified content' : 'Provisional general nursing education';
}

function renderQuestion(focus = true) {
  const run = ui.run;
  const item = currentChallenge();
  const isCase = run.kind === 'case';
  const exam = run.mode === 'exam';
  const result = run.feedback;
  const patient = isCase ? run.caseRun : null;
  const inputType = item.format === 'multi' ? 'checkbox' : 'radio';
  const sources = item.references?.length
    ? `<ul>${item.references.map(reference => `<li>${escape(typeof reference === 'string' ? reference : reference.title || reference.url || JSON.stringify(reference))}</li>`).join('')}</ul>` : '';
  const assessmentTitle = isCase ? patient.data.title : `Decision ${run.index + 1} of ${run.ids.length}`;
  render('question', `<section class="panel stack">
    ${heading(assessmentTitle)}
    ${exam ? `<p class="status" id="exam-clock">${run.deadline ? 'Checking time…' : 'Untimed simulation'}</p>` : ''}
    <p class="muted">${escape(itemLabel(item))}${item.objective && !exam && run.mode !== 'nightmare' ? ` · ${escape(item.objective)}` : ''}</p>
    <h3>${escape(item.title || 'Clinical assessment')}</h3>
    ${isCase && (result?.patientState || patient.patientState || patient.step?.patientState)
      ? `<div class="status"><strong>Simulated patient status</strong><p>${escape(formatPatient(result?.patientState || patient.patientState || patient.step?.patientState))}</p></div>` : ''}
    <p>${escape(item.clinicalStem)}</p>
    ${item.labs?.length ? `<table><caption>Laboratory results</caption>
      <thead><tr><th scope="col">Test</th><th scope="col">Result</th><th scope="col">Reference interval</th></tr></thead>
      <tbody>${item.labs.map(lab => `<tr><th scope="row">${escape(lab.name)}</th><td>${escape(lab.value)}</td><td>${escape(lab.range)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${isCase && patient.step?.prompt ? `<p>${escape(patient.step.prompt)}</p>` : ''}
    <p class="status" id="hint-message" role="status"${run.hint ? '' : ' hidden'}>${run.hint ? 'Hint · ' + escape(run.hint) : ''}</p>
    <form id="quiz-form" class="stack">
      <fieldset${result?.locked ? ' disabled' : ''}>
        <legend>${inputType === 'checkbox' ? 'Select all that apply' : 'Select one answer'}</legend>
        <div class="choices">${item.choices.map((choice, index) =>
          `<label class="choice"><input type="${inputType}" name="answers" value="${escape(choice.id)}"${checked(result?.choiceIds?.includes(choice.id))}>
          <span>${String.fromCharCode(65 + index)}. ${escape(choice.text)}</span></label>`).join('')}</div>
        <label for="confidence">Confidence before submitting</label>
        <select id="confidence" required>
          <option value="">Choose confidence</option>
          <option value="guess"${selected(result?.confidence === 'guess')}>Guessing</option>
          <option value="unsure"${selected(result?.confidence === 'unsure')}>Somewhat sure</option>
          <option value="confident"${selected(result?.confidence === 'confident')}>Confident</option>
        </select>
        <label for="reasoning">Reasoning (optional) <textarea id="reasoning" rows="2" maxlength="600" placeholder="Name the finding and explain how it supports your choice.">${escape(result?.reasoning)}</textarea></label>
      </fieldset>
      ${result?.locked ? '' : `<div class="toolbar"><button id="submit-answer" type="submit">${exam ? 'Record answer' : 'Submit assessment'}</button>
        ${!exam && run.mode !== 'nightmare' && item.hintCount ? '<button id="get-hint" type="button">Show hint</button>' : ''}</div>`}
    </form>
    ${result && !exam ? `<section class="status" id="answer-feedback" role="status" tabindex="-1">
      <strong>${result.correct ? 'Assessment supported' : result.locked ? 'Assessment recorded' : 'Review and try again'}</strong>
      ${result.locked ? `${!result.correct && result.correctChoices?.length ? `<p>Supported response · ${escape(result.correctChoices.join(' / '))}</p>` : ''}<p>${escape(result.rationale)}</p>${sources ? `<details><summary>Source provenance</summary>${sources}</details>` : ''}`
        : `<p>${escape(result.feedback || 'Recheck the evidence before choosing another action.')}</p>`}
      ${result.locked && result.feedback ? `<p>${escape(result.feedback)}</p>` : ''}
    </section>` : ''}
    ${result && !result.locked && !isCase ? '<button id="review-unresolved" type="button">Review this answer and continue</button>' : ''}
    ${result?.locked ? result.nextSteps?.length > 1
      ? `<div class="case-actions" aria-label="Next case decisions">${result.nextSteps.map(id => `<button type="button" data-next-step="${escape(id)}">${escape(patient.data.steps.find(step => step.id === id)?.title || id)}</button>`).join('')}</div>`
      : `<button id="next-question" type="button">${isCase ? (result.completed ? 'Finish case' : 'Advance and reassess') :
        run.index === run.ids.length - 1 ? (run.mode === 'story' ? 'Continue the investigation' : 'Finish session') : 'Continue'}</button>` : ''}
  </section>`, focus);
  if (exam && run.deadline) displayClock();
}

function formatPatient(state) {
  return typeof state === 'string' ? state : Object.entries(state || {}).map(([key, value]) => `${key} · ${value}`).join(' | ');
}

function displayClock() {
  const run = ui.run;
  const update = () => {
    const element = $('exam-clock');
    if (!element || ui.run !== run) return;
    const left = Math.max(0, Math.ceil((run.deadline - Date.now()) / 1000));
    element.textContent = `Time left · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (left === 0) finish('Time expired. Unanswered decisions are included in the session denominator.');
  };
  clock = setInterval(update, 1000);
  update();
}

function submitAnswer() {
  const run = ui.run;
  const item = currentChallenge();
  const form = $('quiz-form');
  const choiceIds = new FormData(form).getAll('answers');
  const confidence = $('confidence').value;
  const reasoning = $('reasoning').value.trim();
  if (!choiceIds.length) {
    notice('Select an answer before submitting.');
    form.querySelector('[name="answers"]').focus();
    return;
  }
  if (run.deadline && Date.now() >= run.deadline) {
    finish('Time expired. Unanswered decisions are included in the session denominator.');
    return;
  }
  const isCase = run.kind === 'case';
  const exam = run.mode === 'exam';
  const options = { confidence, reasoning: reasoning.length >= 12 ? 'explained' : undefined, revealAnswer: true };
  const result = isCase
    ? academy.submitCaseStep(run.caseRun, choiceIds, options)
    : academy.submitAttempt(item, choiceIds, options);
  const locked = Boolean((isCase ? result.completed || result.nextSteps?.length || result.correct : exam || result.correct));
  const answer = {
    id: item.challengeId || item.id, title: item.title, stem: item.clinicalStem, firstAttempt: Boolean(result.firstAttempt),
    correct: result.correct, rationale: result.rationale || item.rationale,
    correctChoices: item.choices.filter(choice => result.correctChoiceIds?.includes(choice.id)).map(choice => choice.text),
    chosen: item.choices.filter(choice => choiceIds.includes(choice.id)).map(choice => choice.text),
    confidence, reasoning,
  };
  run.answers.push(answer);
  run.feedback = {
    correct: result.correct, completed: Boolean(isCase && run.caseRun.completed), locked, rationale: answer.rationale,
    choiceIds, correctChoices: answer.correctChoices, confidence, reasoning, nextSteps: result.nextSteps,
    feedback: result.feedback, patientState: result.patientState,
  };
  run.hint = null;
  persist();
  notice('');
  if (exam) advance();
  else {
    renderQuestion(false);
    ($('answer-feedback') || $('next-question'))?.focus();
  }
}

function advance(nextStep) {
  const run = ui.run;
  const feedback = run.feedback;
  if (!feedback?.locked) return;
  if (run.kind === 'case') {
    if (run.caseRun.completed || !feedback.nextSteps?.length) {
      finish();
      return;
    }
    academy.advanceCase(run.caseRun, nextStep || feedback.nextSteps[0]);
  } else {
    run.index += 1;
    run.challenge = null;
    if (run.mode === 'story' && run.index === chapterBoundary(run) && run.index < run.ids.length) {
      run.roomIndex += 1;
      run.chapterOpen = false;
    }
  }
  run.feedback = null;
  run.hint = null;
  persist();
  resume();
}

function openFinale() {
  showScene('Directorate Sublevel', 'The archive is ready. Choose how to protect the unaltered record.', 'audit', 'ending');
  render('finale', `<section class="panel stack">
    ${heading('Before the elevator closes')}
    <p>The Directorate issued an order to certify the edited record. N.U.R.S.E. asks where the original evidence should go.</p>
    <p>This decision changes the story. Recorded clinical results stay separate.</p>
    <div class="case-actions"><button id="disclose-records" type="button">Send the originals to an independent safety team</button>
    <button id="archive-records" type="button">Seal the archive for the next shift</button></div>
  </section>`);
}

function resume() {
  const run = ui.run;
  if (!run) { openHome(); return; }
  if (!academy.isPackEnabled(run.packId)) {
    openHome();
    notice('This saved session needs its content pack enabled.');
    return;
  }
  try {
    if (run.kind === 'clinical-puzzle') {
      renderClinicalPuzzle();
      return;
    }
    if (run.kind === 'case') {
      showScene('Observation Four', 'Sequential patient case · Simulated patient state', 'observation', 'observation');
      renderQuestion();
      return;
    }
    if (run.index >= run.ids.length) {
      if (run.mode === 'story') openFinale();
      else finish();
      return;
    }
    if (run.mode === 'story') {
      if (!run.chapterOpen) { openChapter(); return; }
      const room = currentRoom();
      showScene(room.title, room.description, room.id, room.cue);
    } else showScene(modes[run.mode], 'NURS 311 · Study session');
    persist();
    renderQuestion();
    persist();
  } catch (error) {
    openHome();
    notice(`Cannot resume this session · ${error.message}. Start a new session to use the current content version.`);
  }
}

function finish(message = '', ending = '') {
  const run = ui.run;
  if (!run) return;
  const first = run.answers.filter(item => item.firstAttempt);
  ui.last = {
    packId: run.packId, mode: run.mode, kind: run.kind, startedAt: run.startedAt,
    finishedAt: Date.now(), answers: run.answers, planned: run.ids?.length || first.length,
    firstCorrect: first.filter(item => item.correct).length, firstAttempts: first.length,
    ending, message,
  };
  ui.run = null;
  persist();
  openReport(run.packId);
}

function breakdown(title, data) {
  if (!data || !Object.keys(data).length) return '';
  const rows = Object.entries(data).map(([name, value]) => {
    const stat = value?.mastery || value?.status
      || (typeof value === 'object' ? `${value.firstAttemptCorrect ?? value.correct ?? 0} correct first attempts · ${value.attempts ?? 0} attempts` : value);
    const detail = typeof stat === 'object' ? Object.entries(stat).map(([key, count]) => `${key} ${count}`).join(' · ') : stat;
    return `<li><strong>${escape(value?.label || name)}</strong> · ${escape(detail)}</li>`;
  }).join('');
  return `<details><summary>${escape(title)}</summary><ul>${rows}</ul></details>`;
}

function historySection(history) {
  if (!history?.length) return '';
  const confidence = {};
  for (const item of history) confidence[item.confidence] = (confidence[item.confidence] || 0) + 1;
  const entries = history.slice(-30).reverse().map(item => `<li>${escape(item.concept)} · ${item.correct ? 'Correct' : 'Incorrect'}
    · ${item.firstAttempt ? 'First attempt' : 'Retry'} · ${escape(item.confidence)} · ${escape(new Date(item.at).toLocaleString())}</li>`).join('');
  return `${breakdown('Confidence across all responses', confidence)}
    <details><summary>Recent performance · ${history.length} total responses</summary><ol>${entries}</ol></details>`;
}

function openReport(packId) {
  const report = academy.getReport(packId);
  const rewards = academy.getRewards(packId);
  const last = ui.last?.packId === packId ? ui.last : null;
  showScene('Study report', 'Progress and rewards are stored on this device.', 'records', 'records');
  const answers = last?.answers.length ? `<details><summary>Session answers and rationales</summary><ol>${last.answers.map(item =>
    `<li><strong>${escape(item.title || item.id)}</strong> · ${item.correct ? 'Correct' : 'Incorrect'}<p>${escape(item.stem)}</p>
    <p>Your response · ${escape(item.chosen.join(' / '))}</p><p>Correct response · ${escape(item.correctChoices.join(' / '))}</p><p>${escape(item.rationale)}</p></li>`).join('')}</ol></details>` : '';
  render('report', `<section class="panel stack" data-report-pack="${escape(packId)}">
    ${heading('Study report')}
    ${last ? `${last.kind === 'clinical-puzzle' ? '' : `<p id="session-score">${last.firstCorrect} correct on the first try out of ${last.planned} planned decisions · ${last.firstAttempts} attempted.</p>`}
      ${last.message ? `<p>${escape(last.message)}</p>` : ''}${last.ending ? `<p id="story-ending">${escape(last.ending)}</p>` : ''}` : '<p>Complete a session for a personal recap.</p>'}
    <p id="reward-balance">${rewards.xp} XP · ${rewards.tickets} tickets · Level ${1 + Math.floor(rewards.xp / 100)}</p>
    <p>Collectibles · ${escape(rewards.collectibles.join(', ') || 'None yet')}</p>
    <p>Achievements · ${escape(rewards.achievements.join(', ') || 'None yet')}</p>
    <p class="muted">Red · incorrect or guessed. Yellow · recognition. Green · supported understanding on two distinct scenarios. Reasoning text is self-reported and contributes alongside correct, unassisted answers.</p>
    ${breakdown('Concept mastery', report.concepts || report.progress?.concepts)}
    ${breakdown('Topic proficiency', report.topics)}
    ${breakdown('Medication proficiency', report.medications)}
    ${breakdown('Disorder proficiency', report.disorders)}
    ${breakdown('Lifetime performance', report.summary)}
    ${historySection(report.history)}
    ${answers}
    <div class="toolbar"><button id="export-results" type="button">Export JSON results</button><button id="return-home" type="button">Return to study desk</button></div>
  </section>`);
}

function exportReport() {
  const packId = main.querySelector('[data-report-pack]').dataset.reportPack;
  const report = academy.getReport(packId);
  const blob = new Blob([JSON.stringify({ ...report, lastSession: ui.last?.packId === packId ? ui.last : null }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ward13-${packId}-study-results.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function openJournal() {
  const packId = ui.run?.packId || activePack()?.id;
  const state = ui.storyJournal[packId] || {};
  const notes = Object.values(state);
  const items = ui.storyInventory[packId] || [];
  const list = entries => entries.length ? `<ul class="journal-list">${entries.map(entry => `<li>${escape(entry)}</li>`).join('')}</ul>` : '<p>Nothing collected yet.</p>';
  $('journal-content').innerHTML = `<h3>Recovered evidence</h3>${list(notes)}<h3>Inventory</h3>${list(items)}`;
  presentation.openDialog('journal', $('open-journal'));
}

async function importFile(input) {
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('Choose a JSON file smaller than 20 MB.');
    const json = await file.text();
    if (input.id === 'content-import') {
      const pack = academy.importPack(json);
      academy.setPackEnabled(pack.id, true);
      ui.setup.packId = pack.id;
      const config = packConfig(pack.id);
      const topicIds = new Set(pack.topics.map(topic => topic.id));
      const moduleIds = new Set(pack.challenges.map(item => item.module || item.subdomain));
      const previousTopics = config.topics?.filter(id => topicIds.has(id));
      if (previousTopics) {
        ui.setup.byPack[pack.id] = {
          topics: previousTopics.length ? previousTopics : [...topicIds],
          weights: Object.fromEntries(Object.entries(config.weights || {}).filter(([id]) => topicIds.has(id))),
          excludeModules: config.excludeModules?.filter(id => moduleIds.has(id)) || [],
        };
      }
      let blueprintWarning = '';
      if (ui.blueprints[pack.id]) {
        try { academy.validateBlueprint(pack.id, ui.blueprints[pack.id]); }
        catch {
          delete ui.blueprints[pack.id];
          blueprintWarning = ' The old blueprint references removed content. Import an updated blueprint before simulating the exam.';
        }
      }
      persist();
      openHome();
      const storageMessage = academy.storageStatus === 'unavailable' ? ' The browser could not save this pack. It is available until you close the page.' : '';
      notice(`Imported ${pack.title} v${pack.version}.${blueprintWarning}${storageMessage}`);
    } else {
      const pack = activePack();
      if (!pack) throw new Error('Select an enabled content pack first.');
      const blueprint = JSON.parse(json);
      if (!blueprint || Array.isArray(blueprint) || typeof blueprint !== 'object') throw new Error('The blueprint must be a JSON object.');
      ui.blueprints[pack.id] = academy.validateBlueprint(pack.id, { ...blueprint, mode: 'exam' });
      persist();
      openHome();
      notice('Blueprint imported for this pack.');
    }
  } catch (error) {
    input.value = '';
    notice(`Import rejected · ${error.message}`);
  }
}

function reportError(error) {
  notice(error.message || 'Could not complete that action.');
}

main.addEventListener('submit', event => {
  event.preventDefault();
  try {
    if (event.target.id === 'setup-form') startSession(event.target);
    if (event.target.id === 'quiz-form') submitAnswer();
  } catch (error) { reportError(error); }
});

main.addEventListener('change', event => {
  const input = event.target;
  try {
    if (input.id === 'content-import' || input.id === 'blueprint-import') { void importFile(input); return; }
    if (input.dataset.enablePack) {
      academy.setPackEnabled(input.dataset.enablePack, input.checked);
      openHome();
    } else if (input.id === 'pack' || input.id === 'mode') {
      if (input.id === 'pack') ui.setup.packId = input.value;
      else ui.setup.mode = input.value;
      persist();
      openHome(false);
      $(input.id)?.focus();
    } else if (input.closest('#setup-form')) {
      saveSetup(input.closest('#setup-form'));
    }
  } catch (error) { reportError(error); }
});

main.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || button.type === 'submit') return;
  try {
    if (button.dataset.case) startPatientCase(button.dataset.case);
    else if (button.dataset.clinicalPuzzle) startClinicalPuzzle(button.dataset.clinicalPuzzle);
    else if (button.dataset.evidence || button.dataset.group || button.id === 'check-clinical-puzzle') updateClinicalPuzzle(button);
    else if (button.dataset.puzzleStep != null) updatePuzzle('pick', Number(button.dataset.puzzleStep));
    else if (button.dataset.nextStep) advance(button.dataset.nextStep);
    else switch (button.id) {
      case 'resume-session': notice(''); resume(); break;
      case 'review-report': openReport(activePack()?.id || ui.last?.packId); break;
      case 'begin-chapter': beginChapter(); break;
      case 'puzzle-alternative': updatePuzzle('alternative'); break;
      case 'puzzle-reset': updatePuzzle('reset'); break;
      case 'disclose-records': finish('', campaignEnding(true)); break;
      case 'archive-records': finish('', campaignEnding(false)); break;
      case 'finish-clinical-puzzle': finish('Clinical evidence puzzle completed.'); break;
      case 'next-question': advance(); break;
      case 'get-hint': {
        const hint = academy.revealHint(currentChallenge());
        if (hint) {
          ui.run.hint = hint;
          persist();
          $('hint-message').textContent = 'Hint · ' + hint;
          $('hint-message').hidden = false;
        }
        else notice('No additional hints are available.');
        break;
      }
      case 'review-unresolved':
        ui.run.feedback.locked = true;
        persist();
        renderQuestion(false);
        $('answer-feedback')?.focus();
        break;
      case 'export-results': exportReport(); break;
      case 'return-home': notice(''); openHome(); break;
      case 'remove-blueprint':
        delete ui.blueprints[activePack().id];
        persist();
        notice('Blueprint removed.');
        openHome();
        break;
    }
  } catch (error) { reportError(error); }
});

$('home-button').addEventListener('click', () => { if (academy) { notice(''); openHome(); } });
$('open-journal').addEventListener('click', () => { if (academy) openJournal(); });
$('open-settings').addEventListener('click', () => presentation.openDialog('settings', $('open-settings')));
$('replay-voice').addEventListener('click', () => presentation.playVoice(activeCue));
$('preview-scare').addEventListener('click', event => presentation.showScare('patient', event.currentTarget));

async function boot() {
  const loaded = await Promise.allSettled(PACK_FILES.map(async path => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not load ${path}`);
    return validatePack(await response.json());
  }));
  academy = createAcademy({ storage, packs: loaded.filter(result => result.status === 'fulfilled').map(result => result.value) });
  const warnings = loaded.filter(result => result.status === 'rejected').map(result => result.reason.message);
  if (warnings.length) notice(`Starter materials unavailable · ${warnings.join(' · ')}. You can still import a valid pack.`);
  openHome(false);
}

void boot().catch(error => {
  render('error', `<section class="panel">${heading('Study desk could not start')}<p>${escape(error.message)}</p>
    <p>Serve the repository over HTTP and open the academic directory. The <a href="../index.html">original game</a> is available separately.</p></section>`);
});
