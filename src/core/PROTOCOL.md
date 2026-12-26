# How the core and its clients talk

The core owns the world and the conversation. Everything else is a client: terminal, light, voice, app frame, the app that is always there.
Keep this file true: change it in the same edit as `serve.js`.

## The line

A Unix socket at `$XDG_RUNTIME_DIR/loomos/core.sock`, or the path in `LOOMOS_SOCKET`. For the same user only (0600 in a 0700 folder).
Each message is one line of JSON, at most 2 MB.

    ->  { "id": 1, "type": "hello", "protocol": 1, "can": ["apps"] }
    <-  { "re": 1, "ok": true, "protocol": 1, "status": {...}, "turns": [...] }
    <-  { "re": 2, "ok": false, "code": "no-screen", "message": "An app is made of light. ..." }
    <-  { "type": "say", "turn": 1, "text": "Hello. I'm new here.", "kind": "opening" }

- `id` is yours, and comes back as `re`. A message without `re` is an event, and every client gets every event.
- `message` can be shown to a person. `code` is for programs. Unknown events and fields must be ignored.
- `hello` comes first. `can` holds `"apps"` for a client that can show apps on a screen, and `"voice"` for one that carries the live voice.
- In Node, use `client.js`: `const core = await connect({ can: ['apps'], start: true })`, `core.ask(type, more)`, `core.on(type, f)`.

Codes that any request can give: `asleep`, `newer-world`, `older-world`, `busy`, `bad-value`, `unknown`, `protocol`, `fault`, `not-built`.
From the AI service: `no-key`, `bad-key`, `unreachable`, `clock` (the time of this computer is wrong), `busy`, `refused`.

## The conversation

| Request | With | Does |
|---|---|---|
| `begin` | | "I am ready to hear her." She checks the connection and says her first line, once per conversation. Safe to repeat. Returns when it was said, or cannot be, with `trouble`: the code of what is wrong, or `null` |
| `stir` | | The person shows a sign of answering: a key, or sound at the microphone. Neither line of C16 is said after it |
| `tell` | `text`, `via`: `text` or `voice` | Something they said that the core answers. Gives `turn`. `via: "voice"` means it was heard, so spelling is a guess |
| `spoken` | `turn` | A voice finished saying the line of a `say` event. Starts the clock for the next line of C16 |
| `leave` | | Ends the conversation for every client. The next `begin` greets again |

| Event | With | Means |
|---|---|---|
| `say` | `turn`, `text`, `kind` | She says this. `kind`: `opening`, `silence` (a line of C16), `reply`, `stored` (a line kept on the computer) |
| `turn` | `turn`, `who`: `you` or `her`, `text`, `via`, `cut` | Something was said elsewhere: by the person, or by the live voice itself. `cut` is true when she was interrupted |
| `hush` | | They started to answer. Whoever is saying a `silence` line stops at once |
| `thinking` | `on` | She is working on an answer. When it ends without a `say`, the screen was the answer: an app or the icons came or went, and she keeps quiet |
| `trouble` | `code`, `text` | She cannot hear or answer. `text` is her stored line, or `null` if she said it already. The core keeps trying |
| `back` | | It works again. Something said meanwhile is answered now |
| `left` | | The conversation is over |
| `sent` | `to`, `what`, `bytes` | Something is leaving the computer (C23) |

`turns` in the answer to `hello` is the conversation so far: `{ n, who, text, via }`. It is never on disk.

## Live voice

The key never leaves the core, so the core opens the session and the client brings the WebRTC offer.

1. `hello` with `can: ["voice"]`, then `voice.start { sdp }` gives `{ sdp, speaksFirst }`. The session is made with who she is, the conversation so far, the voice
   from the world and client delegation. Without a voice `id` in the world her voice is made from its description first, which takes about 20 seconds and is announced with `voice.making`, and the `id` is kept (W22).
   When it cannot be made, `borrowed` is true: she speaks with a ready-made voice, and the client says so on the screen (`BORROWED` in `character.js`).
   An `id` that the service does not know is replaced once in the same way. If `speaksFirst`, the session itself says her first line. Without a word of it in 15 seconds the core says it in text.
2. Report what was said, whole sentences at a time: `voice.heard { text }` for the person, `voice.said { text, opening, cut }` for her.
   `opening: true` only for her first line, sent when it was heard to the end. `cut: true` with the part that was heard.
3. Send `stir` as soon as the microphone hears someone, before there are words.
4. On `session.delegation.created`, first report what was heard, then ask `voice.act`. The core calls the tools and gives `{ say, danger }`. Give `say` to the session as commentary for
   that delegation, or a thinking note when it is empty.
   Answer the delegation at once with an empty thinking note: that stops the spoken "one moment" while the core works.
   Names do not go this way. The live voice hears and says them itself, and the core listens along: about a second after both are quiet it writes down
   what they agreed on, and says nothing about it.
5. When the voice is lost, send `voice.stop` and try `voice.start` again. If the service cannot be reached, that gives `trouble` with her stored line, once. Start again at `back`.
   With a `voice` client there, the core leaves a first line that is still due to it for 15 seconds after `back`.
6. `voice.stop`, or closing the socket, ends it. The conversation goes on in text.

| Request | With | Gives |
|---|---|---|
| `voice.start` | `sdp` | `sdp`, `speaksFirst`, `borrowed` |
| `voice.stop` | | |
| `voice.heard`, `voice.said` | above | `turn` |
| `voice.act` | | `say`, `danger`, `did`: false when there was nothing to do |
| `voice.session` | | `session`: what `voice.start` would send, for tests. No key in it |
| `voice.tools` | | `tools`: the definitions, for a model that can call tools itself |
| `voice.tool` | `name`, `args` | `result` for that model. A way beside `voice.act`, not both for the same thing |

| Event | With | Means |
|---|---|---|
| `voice` | `live` | The microphone goes to OpenAI, or no longer |
| `voice.note` | `how`, `text` | Only while the voice is on. `say`: something happened that she should mention now, such as an app that did not work out. `know`: context, not to be said |
| `voice.making` | `text` | Her voice is being made. Show the text until the voice is there |
| `voice.changed` | `set` | The voice in the world changed. Use it from the next session |

While the voice is on, `say` events of kind `silence` must be spoken by the voice, followed by `spoken`. Do not report them with `voice.said`: they are turns already.
Kind `reply` answers something typed, and stays silent. Kind `stored`, and the `text` of `trouble`, are shown as words by the light: a voice made from a description cannot be recorded through OpenAI's text to speech.

## Apps on the screen

The core decides which app is open, the frame draws it. One client with `can: ["apps"]` is the screen.
`app` is the id from `app.json`, or `us` for the app that is always there. That one is drawn by LoomOS and not by the frame (A36).

| Request | With | Does |
|---|---|---|
| `apps` | | Gives `icons` without showing them |
| `icons` | `show`: `false` puts them away | Shows them on the screen |
| `app.open` | `app`: an id, `us`, or `plus` for the plus | Opens it, closing the one that is open. `plus` starts a conversation (A28) |
| `app.close` | `why`: `asked` or `done` | Closes it. After the first time for a new app she asks whether to keep it. Use it for the close icon, the key, and `done` from the app |
| `app.pause`, `app.resume` | | |
| `app.failed` | `app` | The frame ended it: crashed, too slow, too many requests. She says so |
| `app.page` | `app`, `version` (without it: the current one) | `html`. Hand it to the sealed page, never to a page of LoomOS |
| `app.change` | `app`, `asked` | Has a new version made. `asked` is in the person's words |
| `app.put-back` | `app`, `version` (without it: the one before) | `app`, `name`, `was`, `now` |
| `data.get` | `app` | `data`, or `null` |
| `data.set` | `app`, `data` | Kept within a second. At most 256 KB and 100 lists or objects inside each other. Allowed for a moment after `app.closed`, for what is saved after `stop` |

| Event | With |
|---|---|
| `icons` | `show`, `icons`: `{ app, name, kind }`, `kind` is `always`, `made` or `plus`, in the order to draw |
| `app.opened` | `app`, `name`, `version`, `needs` |
| `app.closed` | `app`, `why`: `asked`, `done`, `next`, `failed`, `forgotten`, `left`, `screen-gone` |
| `app.paused`, `app.resumed` | `app` |
| `offer` | `because`: their words. She is offering an app in this turn |
| `making` | `app` (`null` when it is new), `change` |
| `made` | `ok`, `app`, `version`, `name`, or `code` when it failed |
| `mended` | `app`, `version`: a repair that nobody asked for went in, at a pause or while it was closed (A11, A12) |
| `put-back` | `app`, `name`, `was`, `now` |

The frame, not the core, limits what an app may ask (A4, A5, `thread.shape` and so on) and passes only `data.get` and `data.set` on, filling in `app` itself.
A new version of the open app arrives as `app.closed` (`next`) and `app.opened`. That is also the answer to `app.resume` when the app was mended during the pause: then no `app.resumed` comes.
`app.open` can be refused with `checking` (it never ran and is being tried first, and opens by itself) or `broken` (it failed its check).
Generated pages take colour and type from CSS variables that the frame sets from the look: `--loom-text`, `--loom-font`, `--loom-size`. They are transparent.

## Trying a page out of sight

The core judges pages, the graphical layer runs them, in the same sealed frame as the real ones. `src/app/check.js` does all of this:
`await serveChecks({ core, window })`. Do it before showing an app. From `check.ready` on, the core shows no page that did not run there first.

| Request | With | Does |
|---|---|---|
| `check.ready` | | "I can run pages out of sight." Apps that never ran are tried now |
| `check.done` | `check`, `report` | What happened |

These two go only to the client that said `check.ready`:

| Event | With |
|---|---|
| `check` | `check`: a number, `html`, `needs`, `data`: a copy, `steps`: such as `[["start", 2000]]` in ms, `speed`: how many times faster the clocks of the page go |
| `check.stop` | `check`: no longer needed |

`report` is `{ log, problems, ended, data }`. A line of `log` is `[ms, what, values, error]`: `what` is a request, `loomos` with a step, or `text` with the words on the screen. `ms` counts on the clock of the page.
Several checks can run at once. Without an answer in time a page counts as failed. When the client goes away it counts as not run.

## What she keeps

| Request | With | Gives |
|---|---|---|
| `know` | | `items`: `{ id, part, label, value, from, forget }`, `part` is `know` or `how` (A39), and `files`: `{ path, bytes }`, everything in the folder |
| `file` | `path` | `text` of one file of the world |
| `forget` | `what`: the `id` of an item, `sure` | Without `sure: true` nothing happens and it gives `asked`, `item` and `text` to ask with. With it: `forgotten` and `remains`, the files that still hold the words |
| `name` | `who`: `you` or `her`, `name`, `say` | A typed name: the spelling is then sure |
| `changes` | | `changes`: `{ kind, id, name, version, made, asked, repair, checked, second, current }`. `checked`: `passed`, `failed`, `not run` or `unknown`. `second`: `passed`, `failed`, or `null` before the second look |
| `look` | | `look`: complete and within its limits (W21), `version` |
| `voice` | | `voice`: description, model, id |
| `voice.id` | `voice`: an id, or `null` | |
| `key` | `key` | Nothing. The key is kept outside the world and no message ever gives it back |

Events: `names { names }`, `forgotten { id }`, `key.changed`, `voice.changed`. After `forgotten`, ask `know` again and drop what you hold of the conversation.

## The computer, and moving

| Request | With | Does |
|---|---|---|
| `status` | | `version`, `world` (`awake`, `asleep`, or why it is refused), `met`, `talking`, `trouble`, `key` (only whether there is one), `voice`, `screen`, `making`, `open`, `sent`, `system`: `{ internet, network, stick }`. `internet` is `null` when it cannot be known: the system cannot tell and the AI service was not tried yet. An answer from that service counts as internet. `stick` is `null` on an installed computer, `open` while the key lies beside her world, `sealed` once there is a passphrase, `lost` when the stick has no room and nothing is kept |
| `networks` | | `networks`: `{ name, strength` 0 to 100`, locked, current }`, strongest first. Takes a few seconds, because it looks again. `no-wifi` when there is nothing to look with |
| `network.join` | `name`, `password` (left out for an open or a known network) | Returns when it is connected, up to 45 seconds. `wrong-password`, `not-found` or `no-join` otherwise. The password goes to the system only |
| `passphrase` | `passphrase` | For the stick (W10): replaces the key beside her world. `not-a-stick`, `already-chosen`, `bad-value` (shorter than 8) |
| `pack` | `file` (a full path that does not exist yet), `passphrase` (8 characters or more) | `file`, `bytes`, after opening and comparing it. Takes seconds. Then ask whether she is leaving, and send `sleep` if so (W13) |
| `unpack` | `file`, `passphrase` | Refused with `awake` unless this world is asleep or nothing happened in it yet (W14) |
| `sleep`, `wake` | `sure` for `wake` | `sleep` is refused with `changed` when something changed after packing. `wake` first gives `asked` and `text` |
| `stop` | | Stops the core after saving |

Codes of `pack` and `unpack`: `wrong-passphrase`, `damaged-file`, `not-a-world`, `newer-world`, `too-large`, `exists`, `no-file`, `no-access`, `full`, `not-the-same`. After any of them nothing has changed.

Event: `world { state }`. After it, start again with `begin`. A world that was packed asleep arrives asleep.

## Where to find what

| Part | Files | Uses |
|---|---|---|
| Light, voice and words | `src/app/scene.js`, `light.js`, `live.js`, `words.js`. The line to the core is in `main.js` | `begin`, `tell`, `voice.*`, `look`, `trouble`, `networks`, `key` |
| Icons, close icon and the open app | `src/app/apps.js`, with the wall in `frame.js` | `app.*`, `data.*`, `icons` |
| Running pages out of sight | `src/app/check.js` | `check.*` |
| The app that is always there | `src/app/us/`. A view that `apps.js` adds on `app.opened` with `us` | `know`, `file`, `forget`, `look`, `status`, `key` |
| Making and judging | `src/core/maker.js`, `checker.js`, `measure.js` | Runs inside the core |
| Moving | `src/core/pack.js`, `age.js`, `tar.js` | Runs inside the core |
| The computer | `src/core/system.js` | NetworkManager, and the stick |

Another AI: `LOOMOS_AI=path/to/file.js`, a class with the methods listed at the top of `ai.js`. `src/test/fake-ai.js` is one, so every part can be tried without a key.
Other settings: `LOOMOS_WORLD`, `LOOMOS_SOCKET`, `LOOMOS_KEY_FILE`, `LOOMOS_LOG`.
The log holds kinds of faults, never what was said, a name, a key or a password.
