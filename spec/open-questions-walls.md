# Open questions: the walls and the screen

What the texts leave open, what was chosen, and where to change it.

1. **Her words behind an app that paints everything.** Her words and the field to type in lie on her own page, under the app. The maker is told to leave the page transparent (A20), but nothing enforces it, so over a solid page her words cannot be read while there is no voice. *Chosen:* nothing yet. Best is to let the shelf, which is always on top, show them: `src/app/shelf/`, `src/app/words.js`. Needed before a reader or a game.
2. **Which page is to blame when her light is slow.** All pages share one graphics process. *Chosen:* an unseen copy that is being checked is blamed first, the app in use only after it is gone. The limit follows how fast her light was before the app came. `lightWatch` in `src/app/frame.js`.
3. **Keys that arrive after the page changed.** Half of a password could end up in the field that goes to her. *Chosen:* what is typed on without a pause of 1.5 seconds after LoomOS itself changed the page is dropped. `PAUSE` in `src/app/main.js` and `src/app/words.js`.
4. **A look in which she cannot be seen.** L12 to L14 say nothing about it. *Chosen:* when the light barely differs from the room, or the lines are a few hairs, those values come from Clay, and the room too if that is not enough. The end of `clean` in `src/core/look.js`.
5. **One text colour does not read on Clay at every hour.** *Chosen:* behind the column of text in Us lies a soft shade, only as strong as 4.5 to 1 needs. `ENOUGH` and `EDGE` in `src/app/us/us.js`.
6. **Words while the icons are there.** Both wanted the lower half. *Chosen:* the words stand at the top, as they do over an app, and the icons come after her light has moved up (0.4 seconds). `src/app/scene.html`, `src/app/shelf/shelf.css`.
7. **`checked: passed` in a packed world is believed.** Someone can write it in by hand. *Chosen:* the seal is the wall, not the check: the page gets the same frame as any other. Checking again after unpacking would take a key and money. `src/core/apps.js`.
8. **How deep data may go.** Written with indents, 6 KB of lists inside lists became 18 MB. *Chosen:* at most 100 inside each other. `DEEPEST` in `src/core/apps.js`.
