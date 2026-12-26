'use strict';
// What this page hears, and the few sounds that belong to LoomOS (needs: `sound`). All of them are made here, no files.
(() => {
  const { clamp } = window.Room;
  const audio = new AudioContext();
  const samples = new Float32Array(1024);
  // How loud a stream is at this moment.
  function meter(stream) {
    const analyser = audio.createAnalyser(), source = audio.createMediaStreamSource(stream);   // both kept: they must not be collected
    analyser.fftSize = 1024;
    source.connect(analyser);
    return { source, stop: () => source.disconnect(), read: () => { analyser.getFloatTimeDomainData(samples); let n = 0; for (const s of samples) n += s * s; return Math.sqrt(n / samples.length); } };
  }

  // Each: partials as [hertz, share, seconds until it is gone], and how long it takes to arrive.
  const TONES = {
    soft: { rise: 0.35, partials: [[330, 1, 2.6], [495, 0.35, 2.2], [660, 0.12, 1.6]] },
    bell: { rise: 0.004, partials: [[660, 1, 3.4], [1321, 0.45, 2.2], [1822, 0.28, 1.4], [2714, 0.12, 0.8]] },
    low: { rise: 0.12, partials: [[110, 1, 3], [165, 0.4, 2.4], [220, 0.25, 1.8]] },
  };
  const out = audio.createGain();
  out.connect(audio.destination);
  let playing = [];
  function play({ tone = 'soft', volume = 0.5 } = {}) {
    const { rise, partials } = TONES[Object.hasOwn(TONES, tone) ? tone : 'soft'], now = audio.currentTime;
    if (playing.length > 24) return;                       // an app may ask often
    const one = audio.createGain();
    one.gain.value = 0.22 * clamp(Number(volume) || 0);
    one.connect(out);
    let left = partials.length;
    const oscillators = partials.map(([hz, share, long]) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = hz;
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(share, now + rise);
      g.gain.setTargetAtTime(0, now + rise, long / 5);
      o.connect(g).connect(one);
      o.start(now); o.stop(now + rise + long);
      o.onended = () => { if (!--left) { one.disconnect(); playing = playing.filter((p) => p !== sounding); } };
      return o;
    });
    const sounding = { one, oscillators };
    playing.push(sounding);
  }
  function silence() {
    const now = audio.currentTime;
    for (const { one, oscillators } of playing) { one.gain.setTargetAtTime(0, now, 0.02); for (const o of oscillators) o.stop(now + 0.12); }
  }
  window.Sound = { audio, meter, play, silence, volume: (v) => { out.gain.value = v; } };
})();
