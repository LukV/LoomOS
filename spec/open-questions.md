# Open questions

What was unclear while building, what was chosen, and how to change it.

## Core and terminal

| # | Unclear | Chosen | To change |
|---|---|---|---|
| Q1 | When have you met? `met` is in every example, but the computer can be started without anyone answering | `met` is `null` until the person says something. Before that she still says "Hello. I'm new here." | `meet` in `core/world.js` |
| Q2 | Where a damaged file goes (W7) | A folder `aside/` in the world. `know` lists what is in it, and each file can be forgotten | `setAside` in `core/world.js` |
| Q3 | When a conversation ends ("until you leave", C22) | On `leave`, when LoomOS stops, or a minute after the last client is gone. Quitting the terminal with `leave` ends it for the voice too | `LEFT_ALONE` in `core/core.js` |
| Q4 | "Put back" after an earlier put back and a new change | It goes to the version the current one was made from. For that a version has one extra field, `from` | `change` and `putBack` in `core/apps.js` |
| Q5 | How `app.json` shows a repair nobody asked for (A12) | `asked` is `null` and an extra field `repair` says what was mended | `change` in `core/apps.js` |
| Q6 | What `checked` says when a page was only read, not run | `not run`. Never `passed`. After `app.json` was lost: `unknown` | `core/maker.js` |
| Q7 | Who keeps the promise that a version does not remove a field from its data (A15) | LoomOS: a field left out at the top level is kept. An app that wants to clear something sets it to an empty value | `setData` in `core/apps.js` |
| Q8 | Typed names: a guess or sure? | Sure, because the person wrote it. She does not ask about spelling in the terminal (C28) | `typed` in `core/tools.js` |
| Q9 | Forgetting a name that also stands in the words behind an app | The name is taken out of those words. An app page is never edited (A13), so if it is in there she says where it remains | `forget` in `core/know.js` |
| Q10 | The live model gives no text with a delegation, only the sign that there is something to do | The core reads the end of the conversation and calls the tools (`voice.act`). Read in OpenAI's guide, not tried live | `answer` with `hands` in `core/her.js` |
| Q11 | Typing while the voice is on | It is answered in text. The live voice is told about it and does not say it aloud | `think` in `core/her.js` |
| Q12 | C2 against C20: who decides that someone is in danger? | She does, in every answer. Then the word count is off, no app is made, and one being made is stopped | `REPLY` in `core/her.js` |
| Q13 | Names for her drifted to the same few | Code rolls three first letters and a sound for each meeting, and a short list of worn names is out. The meaning still comes from what was said | `rollName` in `core/character.js` |
| Q14 | Text on the room needs 4.5 to 1 (L12), but at 17:00 Clay runs from light to dark over the screen, and no single colour reads on all of it | Settled per place: V1 for her words, F11 for the icons and apps, M12 for Us | `type` in `core/look.js` |
| Q15 | A world in `world.json` format 0 does not exist | The step from an older format is there with its copy first, but there are no steps yet | `steps` in `core/world.js` |
| Q16 | "Hi, Rosa." as the first words can be a greeting or a name for her | Settled: code checks it, see M10 | `CHARACTER` in `core/character.js` |

## Voice and light

| # | Unclear | Chosen | To change |
|---|---|---|---|
| V1 | Q14: which text colour, when the room runs from light to dark | The colour from the look that reads best on what is behind the text. Where that is under 4.8 to 1, the thinnest soft shade that makes it enough. Checked for every quarter of an hour | `textFor` in `app/room.js`. The frame can use it too |
| V2 | A stored line should be spoken (C26), but OpenAI's guide says a voice made from a description does not work in text to speech, so no recording in her voice can be made | Stored lines appear as words on the room and are not spoken | `say` and `trouble` in `app/scene.js` |
| V3 | A live session costs about $0.05 a minute, silence included, and nothing says when it ends | After 5 minutes in which nobody spoke the microphone stops going out. The first words, a key or a click bring her back, in the same conversation. Those first words may be lost while the line opens, which takes a second or two | `ALONE` in `app/scene.js` |
| V4 | What the screen does after `leave` (Q3) | Her light rests, and only a key or a click starts a new conversation. A voice does not, because a goodbye is a goodbye | `left` and `wakeUp` in `app/scene.js` |
| V5 | The reference has no colours between midnight and six | The colours of midnight stay until 4:30 and then go over into those of six | `DAWN` in `app/room.js` |
| V6 | What `warmth` does to the circle | 0 is her light at rest, 1 the warm light of her voice | `atRest` in `app/light.js` |
| V7 | How fast the thread may curl when an app asks for a very short change | At least 3.3 seconds to curl and 2.5 to uncurl, as in the reference | `CURL`, `UNCURL` in `app/light.js` |
| V8 | Who stops her when someone interrupts: the model or the computer | The model first. When she still sounds 0.4 seconds after words that are more than a sign of listening, LoomOS makes her silent and tells the model. The signs of listening are a list in English and Dutch | `GRACE`, `LISTENING` in `app/live.js` |
| V9 | The account has no permission to make a voice, or has 100 already | She speaks with the ready-made voice Marin until LoomOS restarts. She does not mention it | `haveVoice` in `core/core.js` |
| V10 | Volume keys | They set the volume of the computer with `wpctl`, up to 150%, and only that of the page when there is no `wpctl` | `louder` in `app/main.js` |
| V11 | The font Jost is in the look but not on a computer | It comes with LoomOS, only in its ordinary weight. Heavier type in a look is thickened by Chromium | `app/fonts` |
| V12 | The reference grows darker along the edges after dark, a side effect of how it blurs | Left out: the room is an even gradient | `glow` in `app/room.js` |

## Moving her world, names, and the app that is always there

| # | Unclear | Chosen | To change |
|---|---|---|---|
| M1 | Call the `age` program, or read and write its format ourselves (W11) | Ourselves, with the ciphers of Node: `age` takes a passphrase only from a real terminal, which a background process does not have, and a Mac does not come with it. Files open with the ordinary tool, both ways tested with 1.1.1 and 1.3.2 | `core/age.js` |
| M2 | How strong a passphrase must be | At least 8 characters for packing. Any length opens a file | `SHORTEST` in `core/pack.js` |
| M3 | Packing to a file that exists | Refused, because it may be an earlier backup | `exists` in `core/pack.js` |
| M4 | What is in the file when a stranger's program put something in the folder | Every ordinary file, except names that start with a dot (a Mac leaves those). A link in the folder is a reason not to pack | `snapshot` in `core/pack.js` |
| M5 | How large a world may be | 256 MB, both for packing and unpacking, because it is held in memory | `MOST` in `core/pack.js` |
| M6 | What happens to a sleeping world when another is unpacked over it (W14) | It is replaced for good. The terminal asks first | `unpack` in `terminal/loom.js` |
| M7 | A world that was packed while it slept | It arrives asleep, identical to what was packed. The terminal says to type `wake` | `unpack` in `core/pack.js` |
| M8 | Something changes between packing and her leaving (W13) | She does not go to sleep, and asks to be packed again. Otherwise it would stay behind unnoticed | `sleep` in `core/core.js` |
| M9 | "One step" for a whole world (W14), when the world folder may be a disk of its own | The new world is complete on disk inside the folder first. One rename is the moment it counts. If the power goes after that, the next start finishes it | `place` in `core/world.js` |
| M10 | When a name for her counts (C14, answers Q16) | Code checks it. Either she said the name aloud and they answered with words that she has to quote, or they gave it to her in a sentence with "you" in it (English, Dutch, French, German). In other languages she says it once first. Their own name can never become hers this way | `agreedOn` in `core/tools.js` |
| M11 | Whether both may have the same name | Not through her. In the terminal, `her name` still allows it | `settle_name` in `core/tools.js` |
| M12 | Text on Clay between noon and evening (L12, Q14) in the app that is always there | It draws the room itself, a little lighter or darker, until everything reads at 4.5 to 1 or better. The bottom fades to her light | `readable` in `app/us/us.js` |
| M13 | What "the files themselves" means on a page for people (A38) | Each thing that is kept as a line with where it came from, and under them every file, word for word, folded away | `app/us/us.js` |
| M14 | The language of that page | English. Her words elsewhere follow the conversation (C19), but this page has no conversation | `app/us/us.html` |
| M15 | Reading "what you did in the app" | Shown as the document the app kept, not explained, because an explanation would be her summary | `items` in `core/know.js` |

## App frame and icons

| # | Unclear | Chosen | To change |
|---|---|---|---|
| F1 | Which keys belong to the icons and the way out | Tab shows the icons when nothing is open. Arrows, Home and End move, Enter opens. Escape puts the icons away, or else closes the app | `onKey` in `app/apps.js` |
| F2 | A11 says nothing changes under your hands, but "slow it down" should be seen | A change or put back they asked for takes over as soon as it has loaded, and her light goes straight from one to the other. A repair nobody asked for waits for a pause or a close | `isRepair` in `app/apps.js` |
| F3 | Whether an app that hangs but holds nothing up must be ended (A2) | Yes, after 2 seconds without an answer from its page, because it is dead to the person. Working hard for a second is fine | `hangs` in `app/frame.js` |
| F4 | An app that held her light can do it again when it is opened again, and the graphics process can only be restarted a few times | That page is not opened again until LoomOS restarts. She says it was closed | `tooHeavy` in `app/apps.js` |
| F5 | Pages inside an app's page: Chromium spends 10 ms or more on each, and a thousand of them blocked everything for 13 seconds | At most eight | `frames` in `app/frame.js` |
| F6 | How much an app may save per second. A5 counts requests, not size | 1 MB a second, with room for a burst of 2 MB. More is refused with an error, and the app goes on | `DOCUMENTS` in `app/frame-preload.js` |
| F7 | Where the icons go: her light runs through the middle of the screen, and in the sketch it moved up | As in the sketch: her light moves up to a quarter of the screen, and the icons stand below it | `lift` in `app/light.js`, `#icons` in `app/shelf/shelf.css` |
| F8 | How to tell two breathing apps apart by their icon | Each gets its own hand-drawn circle, made from its id, and its name below. Another kind of app needs a drawing of its own later | `circle` and `DRAW` in `app/shelf/shelf.js` |
| F9 | The close icon in thin light would vanish on an app that paints that corner in the same colour | It has its own ground of dark glass | `#close` in `app/shelf/shelf.css` |
| F10 | Icons asked for by voice while an app is open | The app steps out of sight and goes on, and the icons appear on a darkened room. Escape brings it back | `draw` in `app/apps.js`, `body.over` in `app/shelf/shelf.css` |
| F11 | Which text colour on the room (Q14) | One colour for the whole screen: light when that is nearly as good, otherwise dark, with a soft shade as strong as the hour needs | `choose` in `app/frame-style.js` |

## Making and checking apps

| # | Unclear | Chosen | To change |
|---|---|---|---|
| B1 | The first check should take less than a second, but also see two seconds without errors (spec/apps.md) | The page runs as it is for two real seconds, so the check takes a little over two. Running it faster would test a page with other clocks than the one that is shown | `FIRST` in `core/checker.js` |
| B2 | What counts as a fault that may be mended without asking (A12) | It does not do what it was made for: errors, pause, stop, timing other than the rhythm it was made with, words that contradict the light or are in the wrong language, a change they asked for that did not happen. Anything else is offered and needs a yes | `JUDGE` in `core/checker.js` |
| B3 | When a repair goes in (A11) | When the app is closed, or during a pause: then the new version starts from the beginning on `resume`. She does not bring it up, and it stands under `changes` | `settleDown` in `core/checker.js` |
| B4 | "Put it back" after a repair that nobody asked for | It goes back to before the last change they asked for, not to the version with the fault. That one can still be asked for by number | `putBack` in `core/apps.js` |
| B5 | What the app was meant to do, for comparing it later | The rhythm and length that the maker gave are kept per version in `app.json` as `rhythm` and `minutes`, and the second look as `second` | `kept` in `core/apps.js` |
| B6 | What is a safe rhythm | In 2.5 to 7 seconds, out 2.5 to 12 and never shorter than in, holding at most 4. So 4-7-8 breathing is not made, also when asked for | `STAGE` in `core/maker.js` |
| B7 | An app that never ran is asked for while something can run it | She says it is being tried first. It opens by itself some seconds later if it works, and otherwise she says that it does not | `openApp` in `core/core.js` |
| B8 | An app that fails its second look and cannot be mended | It stays as it is, because it did pass the first check. She knows it and says so when asked | `second` in `core/checker.js` |

## Installer and stick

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
| I10 | A stick without room for her world, or with a damaged partition | She starts anyway, nothing is kept, and she says so right after her first line | `tellStick` in `core/her.js` |
| I11 | Updating a stick (W16) | Not built. Pack, write the new image, unpack | A second `system.squashfs` beside the first and a line in the start menu |
| I12 | The clock of the computer | Set from Ubuntu's time server, because a wrong clock breaks every secure connection. That one question leaves the computer without her saying so | `systemd-timesyncd` in `src/build/stick.sh` |

## Joining the parts

| # | Unclear | Chosen | To change |
|---|---|---|---|
| J1 | When is it "after the meeting" (W10), so that she may say that a lost stick can be read? | After a minute without a word, with no app open and nobody in danger. When the computer goes off before that: right after her next greeting. That she said it is noted beside the log, not in the world, because it is about this stick | `CALM` and `tellStick` in `core/her.js` |
| J2 | How she says it | In stored words on the screen. The live voice is asked to say the same aloud | `tell` in `core/her.js`, `STORED` in `core/character.js` |
| J3 | No internet and no key: which first (C27, W17)? | The internet. When the computer knows that it is not connected, that comes before the key | `reason` in `core/core.js` |
| J4 | An app gets no keys (A19), but without a microphone you want to tell her that it is too fast | What you type over an app or the icons goes to her. While you type, Escape puts the line away and does not close the app | `keys` in `app/main.js`, `pressed` in `app/scene.js` |
| J5 | Where her words stand while an app is open | At the top, because apps put theirs below the circle. With Us open in the strip at the bottom that it leaves free | `.app` and `.us` in `app/scene.html` |
| J6 | Does the way out key end the conversation, as `leave` does (Q3)? | Yes, for the terminal too. Otherwise starting again within a minute would go on without a greeting | `before-quit` in `app/main.js` |
| J7 | Us may show four things (A39), but the state of the stick is one more | One row under "This computer", only on a stick. `status` in the terminal shows the same (A40) | `STICK` in `app/us/us.js` and `terminal/loom.js` |
