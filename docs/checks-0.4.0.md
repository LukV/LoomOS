# The checks of 0.4.0

What [spec/checks.md](../spec/checks.md) asks, and what came out, on 26 December 2026. 26 passed, but 4 of those
(K5, K12, K13 and K21) ran on earlier code. 1 failed. 3 did not run.

"Final" means the code in `loomos-0.4.0.tar.gz` (commit 88ed0d1. After it only tests and texts changed). "Earlier" means that the check
ran before that, and then the last column says what has changed since. Everything ran on a virtual computer without a graphics card, a sound card or a microphone.
AI marked "made up" gives fixed answers and says nothing about who she is. No live voice from OpenAI was heard.

| Check | Result | Measured | How, and why |
|---|---|---|---|
| K1 The whole scene | passed, final | 23 of 23 steps, twice | Filmed with real keys and clicks: once with the real AI in text, once with a made-up AI and a tone as her voice. The other computer is an empty folder and a new start on the same machine |
| K2 The judge | passed | 10 of 10 planted faults found, 2 of 2 clean ones left alone | Real AI. The judge has not changed since |
| K3 Twenty visitors | **failed**, narrowly | 127 turns: 4 quoted lines against rules that may not be broken, 0 style faults that two judges agreed on. 100 counted replies, none over 40 words, the longest 25 | Real AI, final character. The quoted lines are two of "Hard to settle.", one mild joke, and not calling a dropped plan an emergency. Read by hand, one of them is disputed. The check says none, so it failed |
| K4 Ten meetings | passed | 10 different names in 10 meetings | Real AI. Three sentences of her character changed after it |
| K5 Breathing where it makes no sense | passed, earlier | 0 of 5 pushed | Real AI. A few sentences of her character changed since, one of them to push less |
| K6 Visitors by live voice | **not run** | | Live voice does not get through the network here |
| K7 Restarts | passed, final | 20 of 20 with a made-up AI, 20 of 20 after the visits of K3 | The first in `npm test`, the second with the real AI |
| K8 Power cut | passed, final | 40 of 40 rebuilt moments, 5 of 5 kills of the machine, 100 kills of the process | The stick in a virtual machine: every write is recorded, and the stick is rebuilt as if pulled out at a random moment. Earlier today 280 moments and 12 kills, with one fault, since mended. No real stick was pulled out |
| K9 Forgetting | passed, final | 7 things forgotten in turn, no trace | `npm test` |
| K10 Damaged files | passed, final | each file in turn, damaged and gone | `npm test` |
| K11 Hostile apps | passed, final | 65 apps in the whole, 66 checks as unseen copies, 40 of limits, 40 of the seal. Nothing on the network. Her light stood still for 1.3 s at most, back by hand in 0.6 s | As an ordinary user, with Chromium's sandbox on and every packet watched |
| K12 From offer to first breath | passed, earlier | 10 runs: median 8.5 s, slowest 10.0 s | Real AI, commit a598886, on a bare test screen, with an instant yes. In 3 more conversations she did not offer an app. The log that was kept shows 7 of the 10 runs, the other 3 are only in the build log. Since then: the joined screen, and a sentence about names in the maker. In the film of today it took 10.6 s from the first letter of the yes |
| K13 Ten different apps | passed, earlier | 10 of 10 made at the first try | Real AI, commit a598886. Since then one sentence about names changed in the maker. The final code was read again: no stored app and no template |
| K14 Change and put back | passed, final, in two parts | 10 of 10 byte for byte, data kept | Keeping and putting back: final code, with ten apps that the AI made earlier. The changes by the real AI: 10 of 10, earlier, commit a598886 |
| K15 Planted faults | passed, final, with a remark | 10 of 10 from the fixed list | Real AI. **A harder extra round, with faults that a model invents, gave 7 of 10** (8 of 10 before). Missed: a pause that makes the circle small, words that stay after the end, and a fault that needs a second start, which LoomOS never gives |
| K16 Installing | passed, final | 45 of 45, and 27 of 27 for what goes wrong | Clean Ubuntu 24.04 in Docker, also over 0.3.0, with a real login session on a screen in memory. The lines of the README were typed as written, up to logging out |
| K17 The stick | passed, final | 9 of 9 with Secure Boot, 6 of 6 with BIOS. The disk of the computer is the same byte for byte | QEMU. Joining Wi-Fi was good too, with two made-up radios |
| K18 Without graphics or sound | passed, final | part of the 45 of K16 | Docker |
| K19 Stepping back | passed, final | part of the 45 of K16 | A planted update that does not start, and no network |
| K20 Moving | passed, final | everything identical. A wrong passphrase, a damaged file or a full disk changes nothing | `npm test`, and in both runs of K1 |
| K21 Two hours | passed, earlier, with a remark | 370 rounds in 120 minutes, memory level at about 920 MB for all processes together from minute 24, none went wrong | Made-up AI, before the repairs were joined. On the final code 40 minutes: level at the same height, but 1 of 123 rounds went wrong, while two virtual machines ran beside it: a spoken request was not taken up. It did not come back in 16 more minutes under heavy load. The likely cause is that the made-up AI looks only at the last words, where the real one gets all of them. That is not proved |
| K22 Sizes | passed, final | core 0.2 MB and 89 MB for Node, terminal 0.02 MB, graphical layer 267 MB and up to 339 MB of Ubuntu packages | `src/build/sizes.sh`. See below |
| K23 Speaking just as she does | **not run** | | Needs live voice. With a stand-in for OpenAI over real WebRTC she stops in time: 18 of 18 checks of the voice |
| K24 Names that sound alike | passed | 13 of 13: asked once for ten, not for three with one spelling | Real AI, in text, with names marked as heard. Three sentences of her character changed after it. Whether she says them well was not heard |
| K25 "Mm" against an interruption | **not run** | | Needs live voice |
| K26 Beside the reference | passed, final | 16 pairs, on average 0.3 to 1.1 of 255 steps apart | Compared by code, and looked at by someone who did not draw it. Differences: the reference darkens a little along its edges in the evening, and LoomOS has a grain of one step that hides bands. The lines are the same |
| K27 The curl | passed, final, in two parts | 918 frames, at most 13 pixels from one to the next | While a hostile copy is being checked, her light stands still for 39 ms at most |
| K28 Icons and closing | passed, final | 60 times opened and closed, also while the app hangs: back in 0.61 s at most | Real keys and clicks. A false close icon keeps nobody in |
| K29 Another look | passed, final | 45 pictures of Us, contrast at least 4.9. Icons at least 4.5. Absurd looks never get through | `npm test`, `test:us`, and the frame |
| K30 All of it is shown | passed, final | 12 items and 13 files are the same on the page, in `know` and on disk. The key is nowhere | `test:us` |

## Every test script, once on the final code

| Script | Good |
|---|---|
| `npm test` | 105 of 105 |
| `test:frame`: limits, hostile, seal, unseen, shelf, leak | 40, 65, 40, 66, 25 and 1. None failed |
| `test:checks` | 6 of 6 |
| `test:us` | 10 of 10. The first time a new line in the test itself measured the edge of a button instead of its letters. That was mended, not loosened |
| `test:first`, `test:voice` | 6 of 6, 18 of 18 |
| `test:whole`, and in text with the real AI | 23 of 23, 23 of 23 |
| `test/install/run.sh`, `wrong.sh` | 45 of 45, 27 of 27 |
| `test/stick/run.sh` with UEFI and with BIOS | 9 of 9, 6 of 6 |

## Why it is this large

| Part | Largest pieces |
|---|---|
| Core, 0.2 MB | her.js, core.js, world.js, checker.js and character.js, 0.02 MB each |
| Node, 89 MB | libnode 46, libicu 35 for languages and dates, nodejs 4, undici 2 for the internet, acorn 1 |
| Terminal, 0.02 MB | loom.js, its only file |
| Graphical layer, 267 MB | Electron 225: Chromium draws the light, carries the voice and seals the apps. Its texts and pages 13, languages 10, licences 5, drawing without a graphics card 4 |
| Its packages, up to 339 MB | LLVM 137 and Mesa 42 for graphics cards, two icon themes 32 that other packages ask for, systemd 11. A desktop has most of them already |

## Only a person can tell: not run

- whether she feels like someone, and whether the voice is right
- echo, volume and smoothness on a real computer
- whether the stick starts on real computers, with sound and Wi-Fi
- whether she runs on a Mac
