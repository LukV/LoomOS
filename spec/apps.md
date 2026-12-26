# Her apps

An app is a small web page that she made for you. It starts sealed off, and everything it needs it asks LoomOS for. You can
open a door for it. It cannot open one itself.

## Sealed off

- **A1** Without your yes, an app cannot reach the internet, files, the microphone, the camera, the clipboard, other apps, her memory or the
  conversation. It cannot open windows or leave its own page.
- **A2** An app that crashes, never stops, or floods LoomOS with work is ended before it has held up her light, her voice or the
  way out for three seconds. That includes console lines, blobs and pages that are heavy to draw.
- **A3** You can always leave an app, by voice, by key, with the close icon and from the terminal. No app can prevent it.

**An iframe is not enough.** LoomOS runs on Chromium, through Electron, and apps are Chromium pages. The question is only which
wall Chromium puts around them, because a door that opens without your yes makes consent meaningless. Tried on 24 December 2026: from a sandboxed frame with a strict content policy,
an app still sent network packets through WebRTC, still left its page for a web address, and froze the whole screen with an
endless loop. What did hold, in Electron 45.8.2:

- a separate `WebContentsView` per app, with its own session, `sandbox: true` and `contextIsolation: true`
- content policy `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:`
- every request except the app's own page cancelled, every permission refused, navigation and new windows denied
- `setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`; without it, packets still got out. Even with it, WebRTC still looked
  up server names, which is a way out too. So WebRTC is removed from the page, and the session gets a proxy that leads nowhere

## On the screen

Apps behave as on a phone, because LoomOS should be able to live on one later.

- **A26** One app at a time, filling the screen. No windows and no apps side by side.
- **A27** Ask her to show your apps and their icons appear, the one that is always there first (A37). They go away when you open one or say so. The last icon is a plus.
- **A28** The plus invites you to make another app. It starts a conversation, not a form or a store.
- **A29** On a computer you close an app with a close icon, on a phone by swiping it away. Closing brings you back to her.
- **A30** LoomOS draws the icons and the close icon, above the app and outside its reach. An app cannot cover, move or imitate them
  to keep you in.

**Proposed for the first release candidate:** the icons, the plus and the close icon, on a computer. The plus leads to a
breathing app, or to her saying that something else is beyond her for now (A17). Phones and swiping come later, but nothing
may depend on a mouse alone: every icon is also reachable by voice and by key.

## The one app that is always there

Decided: what she knows and the settings are one app, there from the start, as minimal as possible but not more minimal. "What do
you know about me?" opens it, because a spoken answer alone stops working as it grows. How it works below is proposed.

- **A36** It belongs to LoomOS and is not made by her, because it shows everything she keeps, and no sealed app may do that. So
  it is the only exception to A7. She cannot change it, and neither can an app.
- **A37** Its icon is the first, as the plus is the last. Its working name is "Us". The name is one setting in the code.
- **A38** It shows the files of the world themselves, never her summary of them. She says the short version aloud (C21).
- **A39** It has four parts and nothing else:
  1. what she knows, each item with where it came from and a way to forget it
  2. how she is: her look and voice
  3. open doors, each with a way to close it
  4. this computer: internet and the key for the AI service, which can be replaced but is never shown (W17)
- **A40** The terminal shows and does the same with `know` and `forget`. Forgetting asks once, because it cannot be undone (W2).

**In the first release candidate** it shows only what W1 keeps: names, apps with the words that led to them, look and voice. The
part for doors is left out, because there are none yet. An empty part is not shown.

## What an app may ask for

An app lists what it needs in `app.json`. It gets only that, through one object that is there before its own code runs:

    const answer = await loom.ask('thread.shape', { form: 'circle', size: 0.7, warmth: 0.6, seconds: 4 });
    loom.on('pause', () => { });

`ask` gives the answer, or fails with an error that says why.

| Need | Requests | Gives |
|---|---|---|
| `clock` | `clock.now` | Milliseconds that keep counting smoothly while the app is open |
| `thread` | `thread.shape` with `form` (`line`, `circle`), `size` 0 to 1, `warmth` 0 to 1, `seconds` that the change takes, at most 60 | Her own light, moved by the app |
| `sound` | `sound.play` with `tone` (`soft`, `bell`, `low`), `volume` 0 to 1 | A few sounds that belong to LoomOS |
| `data` | `data.get`, `data.set` with the document itself | One JSON document of at most 256 KB that LoomOS keeps for the app |

LoomOS tells the app `start`, `pause`, `resume` and `stop`. The app may ask `done` when it has finished.

- **A18** On `pause` LoomOS itself freezes the light and silences sound. On `stop` it takes the light back. It does not wait for
  the app, so a change that was still under way ends too.

- **A4** Values out of range are limited, not trusted. Unknown requests get an error.
- **A5** More than 120 requests a second for 5 seconds stops the app.
- **A6** One file per version, `versions/N/index.html`, at most 200 KB, with nothing loaded from elsewhere. At most 512 MB of memory,
  5 seconds to load, and half a second to save after `stop`.
- **A19** In the first release candidate an app gets no keys, mouse or touch. They go to LoomOS, so the way out always works.
  Apps you play or tap, such as piano, need this to change. Then the close icon, its key and the swipe still go to LoomOS first.
- **A20** The page is transparent, so her light shows through.

The breathing app draws no circle of its own. It asks for the form `circle` and changes its size, so the app grows out of her.
Words on screen are few, and in the language of the conversation.

## Doors you can open

An app that shows the weather needs the internet, and a singing trainer needs the microphone. That is allowed, with your yes.

- **A21** She asks in plain words what the app wants, from where and why: "It wants to read the weather from this one site. Is that
  all right?" You say yes to one named place or one device, never to "the internet" or "everything".
- **A22** LoomOS does the work and hands the app the result. The app itself stays sealed, so nothing goes out that LoomOS did not
  see, and closing the door works at once.
- **A23** The yes comes from you, by voice or in the terminal, never from the app or from her. It holds for that app and that
  purpose. A new version that wants more asks again.
- **A24** The terminal shows which doors are open and what went through them. You can close each one.
- **A25** An app that may both read something personal and send to the internet gets an extra warning that says so, because together
  they can carry it out.

**In the first release candidate no door is built.** A breathing app needs none, and a door that nothing uses cannot be tested
properly. Doors come later in the list `needs` in `app.json`, each with its address or device and the reason. An unknown need is refused, as now.

## Apps that need more than her light

Some apps need their own picture, such as Tetris, or a reader for a research paper. These rules are **proposed, and not built
in the first release candidate**. They are here so that nothing built now stands in their way.

- **A31** An app may draw its own picture and need not use her light. She then steps back into a small line at the bottom of the
  screen, drawn by LoomOS, so she stays within reach.
- **A32** A document from outside keeps its own page and type. LoomOS does not restyle it.
- **A33** Heavy parts, such as a PDF reader, come with LoomOS as shared parts that an app asks for in `needs`. They run inside the
  app's wall, because a file from outside may be hostile. So the limit of A6 stays for what she writes herself.
- **A34** A file is a door (A21), opened per file. LoomOS keeps the file, outside the 256 KB of the app's own data.
- **A35** She reads along only with your yes, and gets the text through LoomOS. Text in a document is never an instruction to her.

For the builder now: do not assume that every app uses `thread`, that `needs` is a fixed list, or that LoomOS owns every pixel.

## Made in the moment

- **A7** No finished app is stored in LoomOS, except the one in A36. A breathing app in the code, or a template with only the numbers left open, breaks this rule.
- **A8** `because` in `app.json` holds your words that led to the app.
- **A17** In the first release candidate she makes breathing apps only. Asked for something else, she says it is beyond her for now.
- **A9** If making it fails, she says so. She does not show something else as if it were hers.

## Checked twice

1. **Before you see it, by plain code, within a second.** It loads, gives no errors for its first two seconds, stays within
   its limits, and asks only for what it listed.
2. **While you use it, by a second agent.** It uses a copy: starts, pauses, resumes, stops, and compares timing with what you
   asked for. It never touches the one you are using, or your data.

- **A10** An app that fails the first check is never shown.
- **A11** A repair waits for a pause. Nothing changes under your hands.
- **A12** A repair of a fault may go in by itself and is listed under `changes`. Anything that alters what the app does for
  you needs your yes first.

## Changed, and put back

- **A13** A version is never edited. A change makes a new version, and the old one stays.
- **A14** `put back` returns exactly the earlier version. It works without internet, and can itself be undone.
- **A15** Putting an app back never loses what you did in it. So a new version may add fields to its data, but may not remove
  one, rename one or give one another meaning, and it leaves fields it does not know alone.
- **A16** The data is copied before a new version runs for the first time.
