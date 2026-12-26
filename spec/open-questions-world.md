# Open questions: moving her world, names, and the app that is always there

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
