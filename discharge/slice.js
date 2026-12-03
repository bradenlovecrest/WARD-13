import { createPresentation } from '../academic/presentation.js';
import { createAmbience } from './ambience.js';
import { chapter, complexityLevels, equipment, objects, rooms } from './chapter.js';
import { act, boardRules, canEscalate, canResolve, currentEvidence, load, reset, save } from './investigation.js';

const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const button = (type, label, { value = '', slot = '', disabled = false, pressed, className = '' } = {}) =>
  `<button type="button" data-action="${type}" data-value="${escape(value)}" data-slot="${escape(slot)}" class="${className}"${disabled ? ' disabled' : ''}${pressed == null ? '' : ` aria-pressed="${pressed}"`}>${escape(label)}</button>`;
let storage;
try { storage = localStorage; } catch { /* The episode can run in memory. */ }
let state = load(storage);
let canSave = Boolean(storage);
const ambience = createAmbience();
let reflection = false;
let movingCup = false;
const presentationKeys = ['voiceEnabled', 'scaresEnabled', 'horrorIntensity', 'audioVolume'];
const presentation = createPresentation({
  onSettingsChange(next) {
    for (const key of presentationKeys) state = act(state, { type: 'settings', key, value: next[key] });
    changed();
  },
});
presentation.applySettings(Object.fromEntries(presentationKeys.map(key => [key, state.settings[key]])));
$('assistance').value = state.settings.assistance;
$('ambience').checked = state.settings.ambience;

function changed(focus = null) {
  canSave = save(storage, state);
  render(focus);
  ambience.update(state);
}

function status() {
  if (!canSave && state.started) return 'Local storage is unavailable. This session will not survive closing the page. ' + state.notice;
  return state.notice;
}

function atmosphere() {
  const { events, room, visits, patient } = state;
  if (state.ended) return 'The printer lamp goes out. Another line is pressed into the paper.';
  if (patient === 'acknowledged' && room === 'observation') return 'The responder’s radio clicks. For a moment the intercom is silent.';
  if (room === 'station' && (visits.station > 1 || events.includes('local-call'))) {
    return visits.station > 1 && events.includes('printed-before-voice')
      ? 'The call lamp lights with no sound. The central screen has removed the patient’s name.'
      : 'The call lamp lights. This time the central system makes no sound.';
  }
  if (room === 'records' && events.includes('printed-before-voice')) return 'The printer issues CLEAR before N.U.R.S.E. finishes her sentence.';
  if (room === 'treatment' && events.includes('trace-froze')) return 'A cup strikes the rail once. The corridor display continues its steady animation.';
  if (room === 'observation') return rooms.observation.description;
  return rooms[room].description;
}

function voiceLine() {
  if (!state.started) return 'Report to the station. One handoff is still open.';
  if (state.ended) return 'That wasn’t in the packet. … Would you leave it where it is?';
  if (state.patient === 'reassessed' && state.room === 'observation') return 'Your observation is in the handoff. The census has already asked me to certify it again.';
  if (state.room === 'station' && state.events.includes('local-call')) return 'I can confirm the call. Give me a moment to confirm the room.';
  if (state.room === 'records' && state.events.includes('printed-before-voice')) return 'I can explain why it printed that. I cannot tell you who accepted it.';
  if (state.room === 'treatment' && state.events.includes('trace-froze')) return 'It was moving when I checked. … Yes. I see what you mean.';
  return rooms[state.room].line;
}

function sceneView() {
  const room = rooms[state.room];
  presentation.showRoom(state.room);
  $('scene').dataset.intensity = state.settings.horrorIntensity;
  $('scene').classList.toggle('afterimage', state.room === 'treatment' && reflection && state.settings.horrorIntensity === 'full' && state.settings.scaresEnabled);
  $('scene').classList.toggle('changed', state.events.includes('printed-before-voice') && !state.ended);
  $('scene').classList.toggle('cup-moved', state.events.includes('cup-moved') && state.room === 'station');
  $('scene').classList.toggle('moving-cup', movingCup);
  $('scene-view').style.setProperty('--room-art', `url("${room.art}")`);
  const objectsVisible = state.started && !state.ended && state.scene === 'room';
  $('scene-view').innerHTML = `<div class="scene-copy"><h1 id="location">${state.started ? room.name : chapter.title}</h1>
    <p id="atmosphere">${escape(state.started ? atmosphere() : 'The census says the ward is empty. A cup moves behind the glass.')}</p></div>
    <div class="glass-impression" aria-hidden="true"></div>
    <div class="ward-lamp" aria-hidden="true"></div>
    ${state.room === 'records' && state.events.includes('printed-before-voice') ? '<div class="printout" aria-hidden="true">CLEAR</div>' : ''}
    ${state.room === 'station' && state.visits.station > 1 && state.events.includes('printed-before-voice')
      ? '<div class="central-overlay" aria-hidden="true">NO PATIENT REGISTERED</div>' : ''}
    <div class="cup" aria-hidden="true"></div>
    ${objectsVisible ? room.objects.map(([id, title, x, y], index) =>
      `<button type="button" class="hotspot" data-action="inspect" data-value="${id}" aria-label="Inspect ${escape(title)}"
        style="--marker-x:${x}%;--marker-y:${y}%">${index + 1}</button>`).join('') : ''}`;
  presentation.captionVoice('slice-text', voiceLine());
  $('play-intro').hidden = state.room !== 'station' || state.ended;
}

const assignment = "You’re the student nurse taking over Observation Four. Your patient is R. Vale. The census lists Vale as discharged at 00:13. Verify that entry before you sign the handoff.";

function welcome() {
  return `<section class="panel stack">
    <h2>Verify the handoff</h2>
    <p>${assignment} The call light for Vale’s room is still on.</p>
    <p>Fictional formative prototype. This episode does not affect Academic Edition grades or mastery.</p>
    <label for="complexity">Clinical complexity</label><select id="complexity">${Object.entries(complexityLevels).map(([id, level]) =>
      `<option value="${id}"${id === state.settings.complexity ? ' selected' : ''}${level.available ? '' : ' disabled'}>${level.label}${level.available ? '' : ' · future'}</option>`).join('')}</select>
    ${button('start', 'Start investigation', { className: 'primary' })}
  </section>`;
}

function widget() {
  if (state.focus === 'carbon') return `<details><summary>A note in the margin</summary>
    <p>Vale, just before shift change: “My sister’s bringing my blue cup. She’ll pretend it’s an excuse to visit. Don’t tell her I know.”</p></details>`;
  if (state.focus === 'relay') return `<div class="instrument stack">
    <p class="record-label">Isolated bench replay</p>
    <div class="toolbar">${button('relay-frame', '00:01 · interruption', { value: 'outage', pressed: state.relay.frame === 'outage' })}
      ${button('relay-frame', '00:13 · certification', { value: '0013', pressed: state.relay.frame === '0013' })}</div>
    <div class="toolbar">${button('relay-channel', 'Check local input', { value: 'local' })}
      ${button('relay-channel', 'Check central output', { value: 'central' })}</div>
    <p>Channels inspected at certification · ${state.relay.inspected.filter(key => key.startsWith('0013-')).length} of 2</p>
    ${button('certify', 'File the relay comparison')}
  </div>`;
  if (state.focus === 'fixture') return `<div class="instrument stack">
    <p class="record-label">Isolated diagnostic fixture</p>
    <div class="toolbar">${Object.entries(equipment).map(([id, channel]) => button('fixture-select', channel.name, {
      value: id, pressed: state.fixture.selected === id,
    })).join('')}</div>
    <div class="trace" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
    ${button('fixture-test', 'Move the test lever', { disabled: !state.fixture.selected })}
    ${Object.entries(equipment).filter(([id]) => state.fixture.tested.includes(id)).map(([, channel]) =>
      `<p>${channel.name} · ${channel.before} → ${channel.after} · sample ${channel.stamp}</p>`).join('')}
  </div>`;
  if (state.focus === 'tray') return button('certify', 'Compare the event strip and the witnessed test');
  if (state.focus === 'printer') return `<div class="toolbar">${button('recover-records', 'Request the backup audit')}
    ${button('certify', 'File the relay comparison')}</div>`;
  if (state.focus === 'monitor') return button('read-service', 'Read the channel service header');
  if (['sleeve', 'pocket'].includes(state.focus)) return `<div class="instrument stack">
    <p><strong>Signed local sleeve</strong> · Administration recorded before the handoff.</p>
    <p><strong>Central summary</strong> · No corresponding administration entry.</p>
    ${button('reconcile-medication', 'Preserve both versions together')}</div>`;
  return '';
}

function objectPanel() {
  if (!state.focus) return '<p>Select a numbered hotspot or use the room-object list.</p>';
  const object = objects[state.focus];
  const title = rooms[state.room].objects.find(([id]) => id === state.focus)?.[1];
  return `<div class="inspection stack"><h3 tabindex="-1">${escape(title)}</h3><p>${escape(object.detail)}</p>
    ${(object.evidence || []).map(key => `<p class="exhibit">${escape(currentEvidence(state, key).text)}</p>`).join('')}
    ${widget()}</div>`;
}

function board() {
  const kind = state.scene;
  const solved = state.solved[kind];
  return `<section class="panel stack">
    <div class="toolbar">${button('room', 'Return to bedside', { value: 'observation' })}</div>
    <h2 tabindex="-1" data-view-heading>${kind === 'clinical' ? 'Clinical handoff' : 'Discharge correction'}</h2>
    <p>Link findings to each part of the account. Select a linked exhibit again to remove it. Use the journal to reread its source.</p>
    ${solved ? '<p class="system-status">This account has been filed.</p>' : boardRules(kind, state.settings.complexity).map(rule =>
      `<fieldset class="board-slot"><legend>${escape(rule.label)}</legend>
        <div class="evidence-options">${state.found.map(id => button('board-link', currentEvidence(state, id).title, {
          value: id, slot: rule.id, pressed: (state.board[kind][rule.id] || []).includes(id),
        })).join('')}</div></fieldset>`).join('')}
    ${solved ? '' : button('board-submit', 'File linked evidence', { className: 'primary' })}
  </section>`;
}

function ending() {
  if (!state.ended) {
    return `<section class="panel stack"><h2 tabindex="-1" data-view-heading>The last page</h2>
      <p>${state.disclosure === 'witness' ? 'An independent supervisor acknowledges receipt. The ward records which terminal sent it.'
        : 'The read-only archive seals the originals. The responder retains the clinical handoff.'}</p>
      <p>The printer goes quiet. A lamp behind the feed tray catches an impression on the back of the discarded sheet.</p>
      ${button('reveal', 'Turn over the backing sheet')}</section>`;
  }
  return `<section class="panel stack end-card">
    <p class="record-label">Backing sheet · blind impression</p>
    <h2 tabindex="-1" data-view-heading>004</h2>
    <p class="duplicate">DUPLICATE<br>ORIGINAL UNAVAILABLE</p>
    <p>There is no name, bed number, or diagnosis. The paper feels warm.</p>
    <details><summary>Investigation recap</summary>
      <p>R. Vale is with the responder for continued monitoring. The central discharge could not be independently certified.</p>
      <p>${state.disclosure === 'witness' ? 'An independent witness has the exhibits.' : 'The exhibits remain in the sealed archive.'}</p>
      <p>Formative observations · ${state.attempts.length ? escape(state.attempts.map(item => item.replaceAll('-', ' ')).join(', ')) : 'No corrections or hints recorded.'}</p>
    </details>
    ${button('reset', 'Start a new investigation')}
  </section>`;
}

function roomPanel() {
  const observations = state.room === 'observation';
  return `<section class="panel stack">
    <h2 tabindex="-1" data-view-heading>${observations ? 'Observation Four' : 'Investigate'}</h2>
    <div class="object-list" aria-label="Room objects">${rooms[state.room].objects.map(([id, title]) =>
      button('inspect', title, { value: id, pressed: state.focus === id })).join('')}</div>
    ${objectPanel()}
    ${observations ? `<div class="convergence stack">
      <p><strong>Patient status</strong> · ${{ waiting: 'Direct assessment available', acknowledged: 'Responder acknowledged the call', reassessed: 'Reassessed and handed off for monitoring' }[state.patient]}</p>
      <div class="toolbar">${button('reassess', 'Reassess after support', { disabled: state.patient !== 'acknowledged' || !state.found.includes('bedside') })}
      ${button('board-open', state.solved.clinical ? 'Clinical handoff filed' : 'Prepare clinical handoff', { value: 'clinical' })}
      ${button('board-open', state.solved.institutional ? 'Discharge correction filed' : 'Reconcile the discharge', { value: 'institutional' })}</div>
      ${canResolve(state) ? `<h3>What happens to the originals?</h3><div class="toolbar">
        ${button('disclose', 'Send to an independent witness', { value: 'witness' })}
        ${button('disclose', 'Seal the local archive', { value: 'archive' })}</div>` : ''}
    </div>` : ''}
  </section>`;
}

function journal() {
  $('journal-assignment').textContent = assignment;
  $('journal-entries').innerHTML = state.found.length ? `<dl>${state.found.map(id => {
    const item = currentEvidence(state, id);
    return `<dt>${escape(item.title)}</dt><dd>${escape(item.text)}</dd>`;
  }).join('')}</dl>` : '<p>No exhibits collected.</p>';
}

function render(previousFocus) {
  sceneView();
  const inEnding = state.ended || state.scene === 'handoff';
  const actions = state.started && !inEnding ? `<div class="case-bar toolbar">
    ${canEscalate(state) ? button('escalate', 'Call for clinical assistance', { className: 'clinical-call' }) : ''}
    ${state.settings.assistance === 'hints' ? button('help', 'Ask for a hint') : ''}
  </div>` : '';
  const screen = !state.started ? welcome() : inEnding ? ending() : state.scene === 'room' ? roomPanel() : board();
  $('interaction').innerHTML = actions + screen;
  $('story-status').textContent = status();
  $('rooms').innerHTML = state.started && !inEnding ? Object.entries(rooms).map(([id, room]) =>
    button('room', room.name, { value: id, pressed: state.room === id })).join('') : '';
  $('open-journal').textContent = `Assignment & journal · ${state.found.length}`;
  if ($('journal-dialog').open) journal();
  if (previousFocus) {
    const target = [...document.querySelectorAll('[data-action]')].find(element =>
      ['action', 'value', 'slot'].every(key => (element.dataset[key] || '') === (previousFocus[key] || '')) && !element.disabled);
    (previousFocus.action === 'inspect'
      ? $('interaction').querySelector(`[data-action="inspect"][data-value="${previousFocus.value}"]`)
      : target || document.querySelector('[data-view-heading]'))?.focus({ preventScroll: true });
  }
}

$('open-journal').addEventListener('click', event => {
  journal();
  presentation.openDialog('journal', event.currentTarget);
});
$('open-settings').addEventListener('click', event => presentation.openDialog('settings', event.currentTarget));
$('play-intro').addEventListener('click', () => void presentation.playVoice('opening'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) ambience.stop();
});
document.addEventListener('change', event => {
  if (!['complexity', 'assistance', 'ambience'].includes(event.target.id)) return;
  state = act(state, { type: 'settings', key: event.target.id,
    value: event.target.type === 'checkbox' ? event.target.checked : event.target.value });
  changed();
  if (event.target.id === 'complexity') $('complexity')?.focus();
});
document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control || control.disabled) return;
  const { action, value, slot } = control.dataset;
  const hadTrace = state.events.includes('trace-froze');
  const hadCup = state.events.includes('cup-moved');
  if (action === 'reset') {
    if (!window.confirm('Clear only this investigation?')) return;
    state = reset(state);
  } else state = act(state, { type: action, value, slot });
  reflection = !hadTrace && state.events.includes('trace-froze');
  movingCup = !hadCup && state.events.includes('cup-moved');
  changed(control.dataset);
  if (action === 'inspect' && control.classList.contains('hotspot')) {
    const heading = document.querySelector('.inspection h3');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  if (action === 'start' || action === 'board-open' || action === 'reveal') {
    document.querySelector('[data-view-heading]')?.focus();
  }
});
render();
