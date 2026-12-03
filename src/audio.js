import { useEffect, useRef } from 'react';

const notes = [196, 293.66, 329.63, 392, 261.63, 329.63, 293.66, 0, 174.61, 261.63, 293.66, 349.23, 220, 261.63, 293.66, 0];

function playTone(audio, frequency, delay = 0, strength = .025, length = .8) {
  const start = audio.currentTime + delay;
  const source = audio.createOscillator();
  const gain = audio.createGain();
  source.type = 'sine'; source.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(strength, start + .03);
  gain.gain.exponentialRampToValueAtTime(.0001, start + length);
  source.connect(gain); gain.connect(audio.destination);
  source.start(start); source.stop(start + length + .02);
}

export function useVaultAudio(settings = {}) {
  const context = useRef(null);
  useEffect(() => {
    function unlock() {
      if (!window.AudioContext) return;
      try { context.current ??= new AudioContext(); if (context.current.state === 'suspended') context.current.resume().catch(() => {}); } catch { return; }
    }
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); if (context.current) context.current.close().catch(() => {}); };
  }, []);
  useEffect(() => {
    if (!settings.music) return;
    let step = 0;
    const timer = setInterval(() => {
      if (context.current?.state !== 'running' || document.hidden) return;
      const note = notes[step++ % notes.length];
      if (note) playTone(context.current, note, 0, .019, 1.1);
    }, 620);
    return () => clearInterval(timer);
  }, [settings.music]);
  return () => {
    if (settings.sound === false || context.current?.state !== 'running') return;
    [392, 493.88, 587.33, 783.99].forEach((note, index) => playTone(context.current, note, index * .095, .035, .48));
  };
}
