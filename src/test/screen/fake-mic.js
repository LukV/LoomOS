'use strict';
// A microphone that can be told to speak, refuse or be unplugged. Loaded before the page, only in tests.
const { contextBridge } = require('electron');
if (location.pathname === '/scene.html') contextBridge.executeInMainWorld({ func: () => {
  const audio = new AudioContext(), gain = audio.createGain();
  gain.gain.value = 0;
  const o = audio.createOscillator(); o.frequency.value = 180; o.connect(gain); o.start();
  window.fake = { talk: (on) => { gain.gain.value = on ? 0.25 : 0; }, refuse: sessionStorage.refuse === '1', asked: 0 };
  navigator.mediaDevices.getUserMedia = async () => {
    window.fake.asked++;
    if (window.fake.refuse) throw new DOMException('no', 'NotAllowedError');
    const out = audio.createMediaStreamDestination(); gain.connect(out); await audio.resume();
    window.fake.track = out.stream.getAudioTracks()[0];
    return out.stream;
  };
} });
