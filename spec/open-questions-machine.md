# Open questions: machine

| # | Unclear | Chosen | To change |
|---|---|---|---|
| X1 | How the key gets in, when it is 160 characters and cannot be pasted on the screen of LoomOS | Pasted once from the person's own desktop: `sudo -iu loom loom key`. The same way for a voice they already have. On the stick there is no other desktop, so there it has to be typed | README. For the stick: let `loomos.txt` hold a key that is taken over and wiped at the first start |
| X2 | What goes along of a conversation that lasts for hours | The last 100,000 characters, some hours of talking. Before, everything went along, until the service would refuse it for good | `LONGEST` in `core/her.js` |
| X3 | When a core ends that no system looks after, as on a Mac | A minute after the last client is gone. Otherwise it would stay, and be the old one after an update | `LOOMOS_ON_DEMAND` in `core/client.js` |
| X4 | A full disk while she is in use | She says that it could not be kept, and why, and goes on. What an app kept waits in memory and is tried again every five seconds | `unkept` in `core/world.js`, `flush` in `core/apps.js` |
| X5 | The file system of the stick needs more than its journal to be mended | It is mended with every question answered yes. She then says which files are missing (W7). Before, she started without her world | `loomos-world` |
| X6 | A key beside the encrypted partition that does not fit | When a passphrase exists, the power went while it was being set: the passphrase is asked and the key removed. Otherwise the partition is called damaged and left alone | `loomos-world` |
| X7 | Two lights of the same user at once | Both show her and both work, only one carries the voice. The other says nothing about it | `startVoice` in `core/core.js` |
| X8 | How far back the text view shows | The last 600 pieces, about a few hundred lines. With 3000 the page took over 250 MB in a long day | `MOST` in `app/view.js` |
