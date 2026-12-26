# LoomOS, prototype 3: the first ten seconds

A full-screen session with nothing in it but a thread of light and a voice.
It answers one question: **do the first ten seconds feel like meeting someone?**

In this scene there is no AI yet, and nothing is recorded, stored or sent. The conversation itself is being built
beside it, in `src/core/`, and is not connected to the scene yet.

## Install on Ubuntu

    sudo ./src/install.sh

Log out, choose the user **LoomOS**, log in. It adds `/opt/loomos`, a `loom` user and
one entry on the login screen. It does not touch partitions, the boot loader or your own user.
Run it again to update. `sudo ./src/uninstall.sh --with-user` removes everything except the apt packages.

## Run on a Mac while developing

    cd src
    npm install && npm start      # in a window
    npm run kiosk                 # full screen

## Keys

| Keys | Does |
|---|---|
| Ctrl+Alt+Q | Leave LoomOS |
| Ctrl+Alt+R | Start again from black |
| Ctrl+Alt+V | Next voice (four to compare) |
| Ctrl+Alt+Up / Down, or the volume keys | Her volume |
| Ctrl+Alt+D | Show microphone level, voice and frame rate |

## Where things are

| Path | Role |
|---|---|
| `src/app/scene.js` | The scene. Timing and movement are in `FEEL`, colours in `LIGHT`, both at the top |
| `src/app/main.js` | Window, microphone permission, way out |
| `src/app/voices/` | Her opening line, stored locally so it needs no internet |
| `src/system/` | What the login screen starts |
| `src/core/` | Her world, the conversation and her apps, without graphics or sound. Its messages are in [PROTOCOL.md](src/core/PROTOCOL.md) |
| `src/terminal/loom.js` | Talk to her in a terminal: `cd src && npm run loom`, then `help`. It needs an OpenAI key, and what you type goes to OpenAI |
| `src/test/` | `cd src && npm test`. Meetings with invented visitors cost money and run apart: `npm run visitors` |

Log, when something is wrong: `/home/loom/.local/state/loomos/session.log`

## What it is being built to

The rules for the first release candidate are in [spec/](spec/README.md). Most of what they describe is not built yet.

## Decisions

- **Only the opening line is fixed.** Everything after it should follow from the user.
- **Your voice enters from the edges, hers starts in the middle.** It shows who is speaking without any interface.
- **One thread at rest, many strands with sound.** Your light is cool, hers is warm, so you can see who speaks.
- **The light gathers before she speaks**, so her voice does not come out of nowhere. There is no audible breath.
- **Calm by default.** `calm`, `fine`, `yourSpread` and `herSpread` in `FEEL` set how soothing or lively it is.
- **She waits for you to stop talking** before she speaks (up to 16 seconds).
- **Cage plus Electron, not a VM.** Nothing sits between the microphone and the app, and the same code runs on the Mac.
- **Chromium's sandbox stays on.** Generated apps will depend on it later.

Voices: original, designed from a written description with Qwen3-TTS VoiceDesign (Apache 2.0).
They are recordings. Once live conversation is in, record this line again in the live voice.
