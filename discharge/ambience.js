export function createAmbience() {
  let context;
  let bus;
  let scene;
  let signal;
  let event;

  function stop() {
    signal?.stop();
    signal = null;
    scene = null;
  }

  function update(state) {
    if (document.hidden || !state.started || state.ended || !state.settings.ambience ||
        state.settings.horrorIntensity === 'off' || !state.settings.audioVolume) {
      stop();
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      if (!context) {
        context = new Context();
        bus = context.createGain();
        bus.connect(context.destination);
      }
      void context.resume().catch(() => {});
      const now = context.currentTime;
      bus.gain.setTargetAtTime(state.settings.audioVolume / 100, now, 0.08);
      const quiet = state.patient === 'acknowledged' || state.scene === 'handoff';
      const key = [state.room, quiet, state.events.includes('printed-before-voice')].join();
      if (scene !== key) {
        stop();
        scene = key;
        signal = context.createOscillator();
        const level = context.createGain();
        signal.type = 'sine';
        signal.frequency.value = { station: 58, records: 47, treatment: 54, observation: 42 }[state.room];
        level.gain.value = quiet ? 0.005 : 0.035;
        signal.connect(level).connect(bus);
        signal.onended = () => level.disconnect();
        signal.start();
      }
      const cue = ['duplicate-impression', 'trace-froze', 'printed-before-voice', 'cup-moved']
        .find(item => state.events.includes(item));
      if (cue && cue !== event) {
        event = cue;
        const click = context.createOscillator();
        const tail = context.createGain();
        click.type = 'triangle';
        click.frequency.setValueAtTime(cue === 'printed-before-voice' ? 140 : 270, now);
        click.frequency.exponentialRampToValueAtTime(70, now + 0.14);
        tail.gain.setValueAtTime(0.1, now);
        tail.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        click.connect(tail).connect(bus);
        click.onended = () => tail.disconnect();
        click.start(now);
        click.stop(now + 0.18);
      }
    } catch {
      // Captioned room cues remain available without an audio context.
      stop();
    }
  }

  return { update, stop };
}
