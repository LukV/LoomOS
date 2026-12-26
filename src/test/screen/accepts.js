'use strict';
// Asks OpenAI once whether it accepts our session: a real offer and the session of the core, with a ready-made voice.
// Costs a few cents at most and needs a key in LOOMOS_KEY_FILE. Not part of npm test. Sound does not have to get through.
//   LOOMOS_KEY_FILE=... xvfb-run -a npx electron test/screen/accepts.js --no-sandbox
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Core } = require('../../core/core.js');
const { OpenAI } = require('../../core/ai.js');
app.whenReady().then(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-accepts-'));
  const w = new BrowserWindow({ show: false });
  await w.loadFile(path.join(__dirname, 'peer.html'));
  const offer = () => w.webContents.executeJavaScript(`(async () => { window.p?.close(); const p = window.p = new RTCPeerConnection(); const a = new AudioContext(); p.addTrack(a.createMediaStreamDestination().stream.getAudioTracks()[0]); p.createDataChannel('oai-events'); await p.setLocalDescription(await p.createOffer()); await new Promise((ok) => setTimeout(ok, 1000)); return p.localDescription.sdp; })()`);
  const core = new Core({ dir, ai: new OpenAI(), log: console.log });
  const turn = async (what) => {
    try {
      const { sdp } = await core.ai.openVoice({ session: core.talk.session(), sdp: await offer(), about: 'a test' });
      await w.webContents.executeJavaScript(`p.setRemoteDescription({ type: 'answer', sdp: ${JSON.stringify(sdp)} })`);
      console.log(`${what}: accepted, and the answer fits our offer`);
    } catch (err) { console.log(`${what}: ${err.code} ${err.message}`); }
  };
  await turn('first meeting');
  core.talk.hear('call me Noor', 'voice', { answer: false }); core.talk.heardHerSay('Noor. Where does that come from?'); core.talk.note('(LoomOS) A note.');
  for (let i = 0; i < 150; i++) core.talk.heardHerSay(`A sentence to make this conversation long, number ${i}.`);
  await turn('a long conversation behind it');
  core.world.voice.id = 'voice_000000000000000000000000000000000000';
  await turn('a voice that does not exist');
  core.stop(); fs.rmSync(dir, { recursive: true, force: true });
  app.exit(0);
});
