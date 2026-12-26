# Open questions: installer and stick

| # | Unclear | Chosen | To change |
|---|---|---|---|
| I1 | Who decides about stepping back (W16)? The files belong to root, the terminal to her user | Her user, without a password. The choice is a small file in that home that names the version to step over, so a later update starts by itself. Two versions are kept | `step-back` in `src/system/loomos` |
| I2 | Her world after a step back over a new world format | The older LoomOS refuses the newer world and leaves it alone (W8). Stepping back then gives a LoomOS that says so, not her | Convert back, or keep the copy made before converting ready for use |
| I3 | How long the core lives | Under the user's own systemd, started on demand and ended at logout. Without systemd the client starts it | `ready_core` in `src/system/loomos` |
| I4 | When has the light "failed"? | It ends with an error, or cage does. Twice in a row within five minutes each, the second time without the graphics card, and then she is there in text. A light that hangs without ending is not noticed: use a text screen (Ctrl+Alt+F3) | `src/system/session` |
| I5 | Uninstall and her world | It stays, also with the old `--with-user`, which is now refused. Only `--with-her-world` removes it, after typing a word. Until LoomOS is back, the login screen does not offer that user | `src/uninstall.sh` |
| I6 | What leaving does on the stick, where there is no login screen | It turns the computer off | `SuccessAction` in `loomos-stick.service` |
| I7 | The stick cannot know your keyboard or time zone, and her room follows the time | `loomos.txt` on the stick, which any computer can edit: `KEYBOARD=be`, `TIMEZONE=Europe/Brussels`. Both can be set when building. Without that: US keyboard and UTC | `loomos-world` in `src/build/stick/files`. Better: she asks |
| I8 | Changing the passphrase of a stick a second time | Refused with `already-chosen`. It needs the old passphrase, and the message has no place for it | `loomos-seal`, `setPassphrase` in `src/core/system.js` |
| I9 | Is the old key gone after choosing a passphrase? | Its place in the encrypted partition is wiped and the file is overwritten and removed. Flash memory can keep an old copy that special equipment may read. Choosing the passphrase early limits what that is worth | Rewriting the partition with a new key, which takes long |
| I10 | A stick without room for her world, or with a damaged partition | She starts anyway, and nothing is kept. `status` gives `system.stick: "lost"`. Nobody tells the person yet | A line of hers in the core, next to the one of W10 |
| I11 | Updating a stick (W16) | Not built. Pack, write the new image, unpack | A second `system.squashfs` beside the first and a line in the start menu |
| I12 | The clock of the computer | Set from Ubuntu's time server, because a wrong clock breaks every secure connection. That one question leaves the computer without her saying so | `systemd-timesyncd` in `src/build/stick.sh` |
