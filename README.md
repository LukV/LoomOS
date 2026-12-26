# LoomOS

An almost empty world with someone in it. You meet her, find her name together, and she makes a breathing app out of
something you said. She knows you after a restart, and after a move to another computer.

**This is a release candidate (0.4.0), not a release.** Nobody has heard her live voice through a real microphone and
loudspeaker yet, and it has not been tried on a real laptop, from a real stick or on a Mac.

What you say goes to OpenAI, because that is how she understands you. You need your own key for it, and she asks for it.
On your computer she keeps only names, her apps with the words that led to them, and her look and voice, in files you can read.

## Install on Ubuntu 24.04

    src/build/tar.sh                              # makes dist/loomos-0.4.0.tar.gz
    tar xzf dist/loomos-0.4.0.tar.gz && cd loomos-0.4.0
    sudo ./install.sh

Log out, choose the user **LoomOS**, log in. It needs the internet and about 1 GB of room. When something stops it, it says
what, and you can run it again. It adds `/opt/loomos`, a user `loom`, an entry on the login screen and a few
Ubuntu packages. It does not touch partitions, the boot loader or any other user.

She needs a [key from OpenAI](https://platform.openai.com/api-keys), once. She asks for it, but it is long, so paste it from your own
desktop before you log in:

    sudo -iu loom loom key                        # paste it and press Enter. It is not shown

Without anything else she gets a voice of her own the first time. If you already made one that you like, give its id, once:

    sudo -iu loom loom voice <id>

- **Update:** run the newer `install.sh`. The LoomOS before it is kept.
- **When it does not start:** after two tries you get her in text by herself. Or log in as `loom` on a text screen
  (Ctrl+Alt+F3). There, `loom step-back` returns to the version before, without internet. `loom step-forward` undoes that.
- **Remove:** `sudo /opt/loomos/current/uninstall.sh`. Her world stays in `/home/loom`, unless you add `--with-her-world`.

## Start from a stick

    sudo src/build/stick.sh out                   # makes out/loomos-0.4.0-stick.img

Write the image to a USB stick of 2 GB or more with any image writer. That erases the stick. Start the computer from it.
Its own disk is not touched. Her world lives encrypted on the stick, but until you choose a passphrase whoever finds the
stick can read it: type `passphrase` in the terminal. Set your keyboard and time zone in `loomos.txt` on the stick.
Leaving her turns the computer off. Hold Esc while starting for a text only or a simple graphics start.

## On a Mac, or while developing

    cd src
    npm install && npm start      # in a window. npm run kiosk for the full screen
    npm run loom key              # paste the key here, and also: npm run loom voice <id>

This needs [Node](https://nodejs.org) 18 or newer. The first start fetches Electron, about 120 MB. The Mac asks once whether the microphone may be used, and may name your terminal or Electron
instead of LoomOS. If you said no: System Settings, Privacy & Security, Microphone.

To bring her along, type `pack` in the terminal on the old computer. That makes one file, `her.loom`, locked with a passphrase.
On the Mac, open the terminal (Ctrl+Alt+T), type `unpack` and the path of that file. The key does not move with her.

## Keys

| Keys | Does |
|---|---|
| Just type | Say something without the microphone, also over an open app |
| Tab | Show the icons. Arrows and Enter choose one |
| Escape | Put the icons away, or close the app |
| Ctrl+Alt+T | The terminal, and back. `help` shows what it can do |
| Ctrl+Alt+Up / Down, or the volume keys | Volume |
| Ctrl+Alt+Q | Leave |

## Where things are

| Path | Role |
|---|---|
| `src/core/` | Her world, the conversation and her apps, without graphics or sound. Its messages are in [PROTOCOL.md](src/core/PROTOCOL.md) |
| `src/terminal/` | The `loom` command: `cd src && npm run loom` |
| `src/app/` | Her light, the live voice, the sealed frame for apps, the icons and Us |
| `src/system/`, `src/build/` | What the login screen starts, and what makes the tar and the stick |
| `src/test/` | `npm test` is quick. The others are in `package.json`. `test/whole/run.sh` goes through everything and films it |
| `spec/` | [The rules](spec/README.md) it is built to, and [what was unclear](spec/open-questions.md) |

Log, when something is wrong: `/home/loom/.local/state/loomos/`. It never holds what was said.

The font is [Jost](src/app/fonts/LICENSE) (SIL Open Font License).
