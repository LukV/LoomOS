'use strict';
// Starts the core on a world that lost its power, as her user, and tells what is left and what she says about it.
const { serve } = require('/opt/loomos/current/core/serve.js');
const { connect } = require('/opt/loomos/current/core/client.js');
const FakeAI = require('./test/fake-ai.js');
const state = require('./state.js');
(async () => {
  const socket = `/tmp/check-${process.pid}/core.sock`;
  const running = await serve({ socket, dir: '/home/loom/world', ai: new FakeAI(), system: { status: async () => ({ stick: null, internet: true, network: null }) } });
  const me = await connect({ socket }), said = [];
  me.on('say', (m) => said.push(m.text));
  await me.ask('begin'); await me.ask('tell', { text: 'Are you there?' });
  for (let i = 0; i < 100 && !said.some((s) => s.startsWith('You said')); i++) await new Promise((ok) => setTimeout(ok, 50));
  console.log(`CUT RESULT ${process.argv[2]} ${JSON.stringify({ ...state('/home/loom/world'), aside: (await me.ask('know')).files.filter((f) => f.path.startsWith('aside')).length, said })}`);
  await running.stop(); process.exit(0);
})().catch((e) => { console.log(`CUT RESULT ${process.argv[2]} ${JSON.stringify({ wrong: e.message })}`); process.exit(1); });
