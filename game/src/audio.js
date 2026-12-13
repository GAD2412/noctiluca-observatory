export function createChimes() {
  let context;
  let enabled = true;

  function play(event, target = 'solar') {
    if (!enabled || !window.AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') context.resume().catch(() => {});
      const chords = {
        phase: target === 'solar' ? [261.63, 392, 523.25, 659.25] : [196, 293.66, 392, 466.16],
        calibration: [329.63, 440, 554.37, 659.25],
        relic: [392, 493.88, 587.33],
        escape: [261.63, 392, 523.25, 659.25, 783.99],
      };
      for (const [index, pitch] of (chords[event] ?? []).entries()) {
        const tone = context.createOscillator();
        const gain = context.createGain();
        const at = context.currentTime + index * .095;
        tone.type = 'sine';
        tone.frequency.value = pitch;
        gain.gain.setValueAtTime(.0001, at);
        gain.gain.exponentialRampToValueAtTime(.095 / Math.sqrt(index + 1), at + .031);
        gain.gain.exponentialRampToValueAtTime(.0001, at + .8);
        tone.connect(gain).connect(context.destination);
        tone.start(at);
        tone.stop(at + .81);
      }
    } catch {}
  }

  return {
    play,
    toggle() {
      enabled = !enabled;
      return enabled;
    },
  };
}
