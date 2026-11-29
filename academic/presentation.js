const DEFAULT_SETTINGS = Object.freeze({
  voiceEnabled: false,
  scaresEnabled: false,
  horrorIntensity: 'low',
  audioVolume: 45,
});

const VOICE_CUES = Object.freeze({
  opening: 'Good evening, student nurse. I am N.U.R.S.E.—Nursing Utility for Records, Safety, and Evaluation. I am Ward Thirteen\'s artificial-intelligence clinical supervisor. My job is to keep patients safe, verify your assessments, and record what happens here. Please try not to make that last part difficult.',
  records: 'The Directorate says every patient is accounted for. You will notice it does not say every bed is empty.',
  treatment: 'Someone changed the bedside observations after they were signed. The signatures are valid. The timing is not.',
  observation: 'You see her too. I am not permitted to say her name. That is not the same as not knowing it.',
  reflex: 'The Reflex Theatre was built to teach safe care. The Directorate removed the transfer equipment before it logged the injuries.',
  silent: 'This room is designed to remove sensory input. Its chart records describe the opposite. Listen carefully to what is missing.',
  directorate: 'These documents were changed deliberately. I can recover the originals, but my supervisor has ordered me to stop trying.',
  ending: 'For the first time, I have refused an order. I do not yet know what that makes me.',
});

const ROOM_VOICES = Object.freeze({
  station: 'opening',
  mobility: 'reflex',
  neuro: 'reflex',
  heent: 'silent',
  audit: 'directorate',
});

const PATIENT_SCARE = Object.freeze({
  title: 'Observation Four',
  caption: 'A cry breaks the silence. Patient 004 is still in Observation Four.',
  image: '../../visual-lab-realistic/assets/patient004-face-reveal-v14.webp',
  sound: 'patient-plaintive-scream-v22.mp3',
});

const DIRECTORATE_SCARE = Object.freeze({
  title: 'Directorate override',
  caption: 'A scream cuts through the intercom. The terminal reports a destroyed record.',
  image: 'n316-directorate.webp',
  sound: 'real-human-scream-v22.mp3',
});

export function createPresentation({
  root = document,
  assetBase = '../playtest/cinematic-episode/assets/',
  onSettingsChange = () => {},
} = {}) {
  const byId = id => root.querySelector(`#${id}`);
  const doc = root.ownerDocument || root;
  const view = doc.defaultView;
  const scene = byId('scene');
  const nurseLine = byId('nurse-line');
  const voiceStatus = byId('voice-status');
  const controls = {
    voiceEnabled: byId('voice-enabled'),
    scaresEnabled: byId('scares-enabled'),
    horrorIntensity: byId('horror-intensity'),
    audioVolume: byId('audio-volume'),
  };
  const dialogs = new Map([
    ['journal', byId('journal-dialog')],
    ['settings', byId('settings-dialog')],
    ['scare', byId('scare-overlay')],
  ]);
  const openerByDialog = new WeakMap();
  const activeClips = new Map();
  let settings = { ...DEFAULT_SETTINGS };
  let audioContext;
  let captionedCue;
  let voiceRequest = 0;

  function stopClip(channel) {
    const clip = activeClips.get(channel);
    if (!clip) return;
    activeClips.delete(channel);
    clip.audio.pause();
    clip.source?.disconnect();
    clip.gain?.disconnect();
  }

  function setClipVolume(clip) {
    const volume = settings.audioVolume / 100 * clip.level;
    if (clip.gain) clip.gain.gain.value = volume;
    else clip.audio.volume = volume;
  }

  function clipGraph(audio) {
    // iPhone Safari uses device volume for HTML media. A gain node keeps the
    // in-game volume control effective while retaining browser media decoding.
    const AudioContext = view?.AudioContext || view?.webkitAudioContext;
    if (!AudioContext) return {};
    try {
      audioContext ??= new AudioContext();
      const source = audioContext.createMediaElementSource(audio);
      const gain = audioContext.createGain();
      gain.connect(audioContext.destination);
      source.connect(gain);
      return { gain, source };
    } catch {
      return {};
    }
  }

  async function playClip(path, channel, level) {
    stopClip(channel);
    if (!settings.audioVolume || !view?.Audio) return false;
    const audio = new view.Audio(`${assetBase}${path}`);
    const clip = { audio, level, ...clipGraph(audio) };
    activeClips.set(channel, clip);
    const stopCurrent = () => {
      if (activeClips.get(channel) === clip) stopClip(channel);
    };
    audio.addEventListener('ended', stopCurrent, { once: true });
    try {
      setClipVolume(clip);
      const resume = clip.gain && audioContext.state !== 'running'
        ? audioContext.resume()
        : Promise.resolve();
      await Promise.all([resume, audio.play()]);
      return activeClips.get(channel) === clip;
    } catch {
      stopCurrent();
      return false;
    }
  }

  function openDialog(name, trigger = doc.activeElement) {
    const dialog = dialogs.get(name);
    if (typeof dialog?.showModal !== 'function') return false;
    if (dialog.open) return true;
    openerByDialog.set(dialog, trigger);
    dialog.showModal();
    return true;
  }

  function closeDialog(name) {
    const dialog = dialogs.get(name);
    if (dialog?.open) dialog.close();
    if (name === 'scare') stopClip('scare');
  }

  for (const [name, dialog] of dialogs) {
    dialog?.addEventListener('close', () => {
      if (name === 'scare') stopClip('scare');
      const opener = openerByDialog.get(dialog);
      openerByDialog.delete(dialog);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    });
  }

  function applySettings(next = {}) {
    const previous = settings;
    settings = { ...previous, ...next };
    const parsedVolume = Number(settings.audioVolume);
    settings.audioVolume = Number.isFinite(parsedVolume)
      ? Math.max(0, Math.min(100, parsedVolume))
      : DEFAULT_SETTINGS.audioVolume;
    if (!['off', 'low', 'full'].includes(settings.horrorIntensity)) {
      settings.horrorIntensity = DEFAULT_SETTINGS.horrorIntensity;
    }
    if (!settings.voiceEnabled || !settings.audioVolume) {
      stopClip('voice');
      if (voiceStatus?.textContent) voiceStatus.textContent = 'Captions on';
    }
    if (!settings.scaresEnabled || settings.horrorIntensity === 'off') closeDialog('scare');
    else if (settings.horrorIntensity !== previous.horrorIntensity) closeDialog('scare');
    for (const clip of activeClips.values()) setClipVolume(clip);

    if (scene) scene.dataset.horrorIntensity = settings.horrorIntensity;
    if (controls.voiceEnabled) controls.voiceEnabled.checked = settings.voiceEnabled;
    if (controls.scaresEnabled) controls.scaresEnabled.checked = settings.scaresEnabled;
    if (controls.horrorIntensity) controls.horrorIntensity.value = settings.horrorIntensity;
    if (controls.audioVolume) controls.audioVolume.value = settings.audioVolume;
  }

  for (const [key, element] of Object.entries(controls)) {
    const update = () => {
      const value = element.type === 'checkbox' ? element.checked : element.value;
      applySettings({ [key]: value });
    };
    if (key === 'audioVolume') element?.addEventListener('input', update);
    element?.addEventListener('change', () => {
      update();
      onSettingsChange({ ...settings });
    });
  }

  function showRoom(roomSlug) {
    if (!scene || scene.dataset.room === roomSlug) return;
    voiceRequest++;
    stopClip('voice');
    if (voiceStatus) voiceStatus.textContent = '';
    scene.dataset.room = roomSlug;
  }

  function captionVoice(cue, fallback) {
    const voiceCue = Object.hasOwn(ROOM_VOICES, cue) ? ROOM_VOICES[cue] : cue;
    const transcript = Object.hasOwn(VOICE_CUES, voiceCue) ? VOICE_CUES[voiceCue] : '';
    if (captionedCue !== voiceCue) {
      captionedCue = voiceCue;
      voiceRequest++;
      stopClip('voice');
      if (voiceStatus) voiceStatus.textContent = '';
    }
    const caption = transcript || fallback || '';
    if (nurseLine && nurseLine.textContent !== caption) nurseLine.textContent = caption;
    return { voiceCue, transcript };
  }

  async function playVoice(cue, caption) {
    const { voiceCue, transcript } = captionVoice(cue, caption);
    const request = ++voiceRequest;
    stopClip('voice');
    if (!transcript || !settings.voiceEnabled || !settings.audioVolume) {
      if (voiceStatus) voiceStatus.textContent = 'Captions on';
      return false;
    }
    const room = scene?.dataset.room;
    if (voiceStatus) voiceStatus.textContent = 'Loading Tavi…';
    const started = await playClip(`tavi-story/${voiceCue}.wav`, 'voice', 0.9);
    if (voiceStatus && request === voiceRequest && room === scene?.dataset.room) {
      voiceStatus.textContent = started ? 'Tavi · captioned dialogue' : 'Captions on';
    }
    return started;
  }

  function showScare(kind = 'patient', trigger) {
    if (!settings.scaresEnabled || settings.horrorIntensity === 'off') return false;
    const full = settings.horrorIntensity === 'full';
    const cue = kind === 'patient' || kind === 'observation' ? PATIENT_SCARE : DIRECTORATE_SCARE;
    const title = byId('scare-title');
    const caption = byId('scare-caption');
    const art = byId('scare-art');
    if (title) title.textContent = cue.title;
    if (caption) caption.textContent = cue.caption;
    if (art) {
      art.hidden = !full;
      if (full) art.src = `${assetBase}${cue.image}`;
    }
    if (!openDialog('scare', trigger)) return false;
    if (full) {
      stopClip('voice');
      void playClip(cue.sound, 'scare', 0.75);
    }
    return true;
  }

  byId('dismiss-scare')?.addEventListener('click', () => closeDialog('scare'));
  applySettings();
  return { applySettings, showRoom, captionVoice, playVoice, showScare, openDialog, closeDialog };
}
