'use strict';
const LONGEST = 10 * 60;      // seconds: a forgotten session must not keep costing money
const ASK_AFTER = 6;          // seconds of silence after her opening before she asks her first question
const NO_RUSH_AFTER = 40;     // seconds of silence after that before she says her one last line
const DOLLARS_PER_MINUTE = 0.05;

const $ = (id) => document.getElementById(id);
const say = (text) => { $('status').textContent = text; };
let lines = [];               // what she says into a silence, in order: [seconds, words]
let known = [];               // every voice made so far
let live = null;              // the conversation in progress

async function ask(promise) {
  const answer = await promise;
  if (answer.error) throw new Error(answer.error);
  return answer.ok;
}

const chosen = () => known.find((v) => v.id === $('voice').value);

function showVoices(voices, select) {
  known = voices;
  const options = voices.map((v) => new Option(`${v.favourite ? '\u2605 ' : ''}${v.name}: ${(v.note || v.prompt).slice(0, 50)}`, v.id));
  $('voice').replaceChildren(...options.reverse(), new Option('Marin, ready-made (for comparison)', 'marin'));
  if (select) $('voice').value = select;
  showChosen();
}

function showChosen() {
  const voice = chosen();
  $('about').hidden = !voice;
  if (!voice) return;
  $('prompt').textContent = voice.prompt;
  $('note').value = voice.note || '';
  $('favourite').checked = Boolean(voice.favourite);
}
$('voice').onchange = showChosen;

$('note').onchange = $('favourite').onchange = async () => {
  const { id } = chosen();
  try {
    showVoices(await ask(window.loom.judge(id, { note: $('note').value.trim(), favourite: $('favourite').checked })), id);
  } catch (err) { say(err.message); }
};
$('reuse').onclick = () => { $('description').value = chosen().prompt; $('description').focus(); };
$('copy').onclick = async () => {
  try { say(`Copied ${await ask(window.loom.copy(chosen().id, $('model').value))}. Your API key is not in it.`); } catch (err) { say(err.message); }
};

function key() {
  const value = $('key').value.trim();
  if (!value) { $('key').focus(); throw new Error('Enter your OpenAI API key first.'); }
  return value;
}

$('make').onclick = async () => {
  try {
    const k = key();
    $('make').disabled = true;
    say('Making her voice...');
    showVoices(await ask(window.loom.makeVoice(k, $('description').value.trim())));
    say('Voice made and selected. Press "Meet her" to hear it.');
  } catch (err) { say(err.message); }
  $('make').disabled = false;
};

// ---- The conversation --------------------------------------------------------
function write(who, event) {
  const now = performance.now();
  let line = live.lines[who];
  // Fragments arrive without a clear end, so a pause or the other speaker starts a new line.
  if (!line || live.last !== who || now - line.at > 2500) {
    line = { box: document.createElement('p') };
    line.box.className = who;
    line.box.append(who === 'her' ? 'She: ' : 'You: ');
    $('talk').append(line.box);
    live.lines[who] = line;
  }
  line.at = now;
  line.box.append(event.delta);
  live.last = who;
  live.heardAt = now;
  if (who === 'her') live.spoken.push([event.start_ms, event.end_ms]);
  else if (live.spoken.some(([from, to]) => event.start_ms < to && event.end_ms > from)) {
    line.box.classList.add('overlap');
    line.box.firstChild.data = 'You (while she was speaking): ';   // real text, so it survives copying
  }
  line.box.scrollIntoView({ block: 'end' });
}

function send(event) {
  if (live?.channel.readyState === 'open') live.channel.send(JSON.stringify(event));
}

function receive(event) {
  switch (event.type) {
    case 'session.started':
      live.startedAt = live.heardAt = performance.now();
      break;
    case 'session.output_transcript.delta': write('her', event); break;
    case 'session.input_transcript.delta': live.userSpoke = true; write('you', event); break;
    case 'session.delegation.created':   // there is nothing behind her in this test
      send({ type: 'session.thinking.append', delegation_id: event.delegation.id, content: 'Nothing to look up. Continue the conversation yourself.' });
      break;
    case 'session.closed': finish('The conversation has ended.'); break;
    case 'error': live.problem = event.error.message; break;
  }
}

// How loud a sound is at this moment.
function loudness(stream) {
  const analyser = live.audio.createAnalyser();
  live.audio.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
  };
}

// Who is making a sound now. The words arrive later, too late to know that someone has started talking.
function hearBoth(stream) {
  live.audio = new AudioContext();
  const her = loudness(stream);
  const you = loudness(live.mic);
  live.listening = setInterval(() => {
    if (you() > 0.02) live.heardAt = performance.now();
    if (her() > 0.01) live.loudAt = performance.now();
    const speaking = performance.now() - live.loudAt < 400;
    if (speaking) live.heardAt = performance.now();
    live.mic.getAudioTracks()[0].enabled = !($('half').checked && speaking);
  }, 30);
}

function tick() {
  if (!live?.startedAt) return;
  const now = performance.now();
  const seconds = (now - live.startedAt) / 1000;
  const cost = (seconds / 60 * DOLLARS_PER_MINUTE).toFixed(2);
  const clock = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const problem = live.problem ? `  Problem: ${live.problem}` : '';
  say(`${clock}, about $${cost}.  Echo cancellation: ${live.echo}.${problem}`);
  const next = lines[live.said];
  if (!live.userSpoke && next && now - live.heardAt > next[0] * 1000) {
    live.said += 1;
    live.heardAt = now;
    send({ type: 'session.instructions.append', delegation_id: null, content: `Say exactly, once, and then stay silent: "${next[1]}"` });
  }
  if (seconds > LONGEST) end();
}

function finish(message) {
  if (!live) return;
  const { mic, peer, audio, ticking, listening, closing } = live;
  clearInterval(ticking); clearInterval(listening); clearTimeout(closing);
  mic?.getTracks().forEach((track) => track.stop());
  peer?.close();
  audio?.close();
  $('her').srcObject = null;
  live = null;
  $('meet').disabled = false; $('end').disabled = true;
  say(message);
}

function end() {
  if (!live || live.closing) return;
  if (live.channel?.readyState !== 'open') return finish('Stopped.');
  send({ type: 'session.close' });
  live.closing = setTimeout(() => finish('Stopped without a goodbye from OpenAI.'), 5000);
}
$('end').onclick = end;

$('meet').onclick = async () => {
  let mine;
  try {
    const k = key();
    $('meet').disabled = true; $('end').disabled = false;
    $('talk').replaceChildren();
    say('Connecting...');
    mine = live = { lines: {}, spoken: [], loudAt: -1e9, said: 0 };
    const stopped = () => live !== mine;

    // The same microphone settings as LoomOS itself, so echo behaves the same here.
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    });
    if (stopped()) return mic.getTracks().forEach((track) => track.stop());
    live.mic = mic;
    live.echo = mic.getAudioTracks()[0].getSettings().echoCancellation ? 'on' : 'off';

    const peer = live.peer = new RTCPeerConnection();
    peer.ontrack = ({ track }) => {
      const stream = new MediaStream([track]);
      $('her').srcObject = stream;
      hearBoth(stream);
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'failed') finish('The connection was lost.');
    };
    peer.addTrack(mic.getAudioTracks()[0], mic);
    const channel = live.channel = peer.createDataChannel('oai-events');
    channel.onmessage = ({ data }) => { if (!stopped()) receive(JSON.parse(data)); };
    channel.onclose = () => { if (!stopped()) finish('The conversation has ended.'); };

    await peer.setLocalDescription(await peer.createOffer());
    await new Promise((done) => {        // send the offer once, complete
      if (peer.iceGatheringState === 'complete') return done();
      peer.onicegatheringstatechange = () => { if (peer.iceGatheringState === 'complete') done(); };
      setTimeout(done, 5000);
    });
    if (stopped()) return;
    const choice = { voice: $('voice').value, model: $('model').value };
    const sdp = await ask(window.loom.meet(k, choice, peer.localDescription.sdp));
    if (stopped()) return;
    await peer.setRemoteDescription({ type: 'answer', sdp });
    live.ticking = setInterval(tick, 500);
  } catch (err) {
    if (mine && live === mine) finish(err.message); else if (!mine) say(err.message);
  }
};

(async () => {
  const start = await ask(window.loom.start());
  lines = [[ASK_AFTER, start.firstQuestion], [NO_RUSH_AFTER, start.noRush]];
  $('description').value = start.description;
  $('model').replaceChildren(...start.models.map((m) => new Option(m, m)));
  showVoices(start.voices, start.voices.findLast((v) => v.favourite)?.id);
})().catch((err) => say(err.message));
