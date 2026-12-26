# Open questions: voice and light

What was unclear while building, what was chosen, and how to change it.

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
| V11 | The font Jost is in the look but not on a computer | The next one in the list. Putting it on the computer is up to the installer | `type.family` in the look |
| V12 | The reference grows darker along the edges after dark, a side effect of how it blurs | Left out: the room is an even gradient | `glow` in `app/room.js` |
