# Her world

LoomOS can be replaced. Her world cannot. It is one folder with everything that makes her yours, in files you can read.

    world/
      world.json            what this folder is
      names.json            your name and hers
      apps/
        breathing/
          app.json          what it is, why it exists, its versions
          data.json         what you did in it
          before-2.json     that data, copied before version 2 first ran
          versions/
            1/index.html
            2/index.html

`world.json`

    { "format": 1, "id": "7c0e…", "met": "2026-12-25T09:12:00Z", "state": "awake" }

`names.json`. A name that is not settled is `null`. `say` is how it sounded, because spelling does not tell her that.

    { "you": { "name": "Sara", "say": "SAH-ra", "spelling": "guess" }, "her": { "name": null, "say": null, "spelling": null } }

`spelling` is `guess` until you typed or confirmed it, then `sure`. A `sure` spelling is never changed by what she hears.

`apps/breathing/app.json`

    {
      "id": "breathing",
      "name": "Breathing",
      "because": "I've been rushing all day.",
      "needs": ["clock", "thread", "data"],
      "current": 2,
      "versions": [
        { "n": 1, "made": "2026-12-25T09:20:00Z", "asked": null, "checked": "passed" },
        { "n": 2, "made": "2026-12-25T09:26:00Z", "asked": "It's too fast.", "checked": "passed" }
      ]
    }

## What is kept

- **W1** Only what is above. No recordings, no transcript, no hidden notes. If she keeps it, `know` shows it.
- **W2** `forget` removes it from the files at once. A backup made earlier still has it, and she says so.
- **W3** The key for the AI service, Wi-Fi passwords and logs are not in the world. Logs never contain what was said, or names.
- **W4** Removing the world folder means meeting her again.

## Never half saved

- **W5** A file is written next to the old one, forced to disk, and then put in its place in one step.
- **W6** A name is saved when it is settled, an app when it is first shown. Losing power loses at most the last few seconds.
- **W7** A file that cannot be read is set aside, never overwritten. She says what is missing and carries on with the rest.
- **W8** A newer LoomOS reads an older world, and copies it before converting. An older LoomOS refuses a newer world and leaves it untouched.

## Where it lives

- **W9** On an installed computer: in the home folder of her own user, readable by that user only.
- **W10** On the stick: in an encrypted partition from the first start. The key is stored beside it until you choose a
  passphrase, so the first meeting is not interrupted. Until then a lost stick can be read, and she tells you that once,
  after the meeting. Choosing a passphrase replaces that key without rewriting the world.

## Moving

- **W11** `pack` makes one file, `her.loom`: the world folder as a tar archive, encrypted with a passphrase in the
  [age](https://age-encryption.org) format. No encryption of our own.
- **W12** `pack` opens the new file and compares it with the world before it says it is done.
- **W13** After packing, she asks whether she is leaving. If yes, this world becomes `"state": "asleep"`: LoomOS keeps it
  but does not start her from it, and says that she has moved. If no, the file is a backup. A sleeping world can be woken
  from the terminal, after a warning that there may then be two of her.
- **W14** `unpack` refuses to replace a world that is awake. It checks everything before it puts anything in place.
- **W15** A wrong passphrase or a damaged file changes nothing.

There should be one of her. LoomOS cannot stop someone from opening the same file on two computers, and does not pretend to.

## The key for the AI service

- **W17** Each computer needs it once. You type it when she asks for internet, or later in the terminal. It is stored outside
  the world, readable only by her own user, and never shown again, logged or packed. After a move you type it again.

## The system under it

- **W16** An update keeps the previous LoomOS. If the new one does not start, the computer can go back to it from the
  terminal, without internet. Her world is not part of that step back.
