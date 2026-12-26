# Open questions: app frame and icons

What was unclear while building, what was chosen, and how to change it.

| # | Unclear | Chosen | To change |
|---|---|---|---|
| F1 | Which keys belong to the icons and the way out | Tab shows the icons when nothing is open. Arrows, Home and End move, Enter opens. Escape puts the icons away, or else closes the app | `onKey` in `app/apps.js` |
| F2 | A11 says nothing changes under your hands, but "slow it down" should be seen | A change or put back they asked for takes over as soon as it has loaded, and her light goes straight from one to the other. A repair nobody asked for waits for a pause or a close | `isRepair` in `app/apps.js` |
| F3 | Whether an app that hangs but holds nothing up must be ended (A2) | Yes, after 2 seconds without an answer from its page, because it is dead to the person. Working hard for a second is fine | `hangs` in `app/frame.js` |
| F4 | An app that held her light can do it again when it is opened again, and the graphics process can only be restarted a few times | That page is not opened again until LoomOS restarts. She says it was closed | `tooHeavy` in `app/apps.js` |
| F5 | Pages inside an app's page: Chromium spends 10 ms or more on each, and a thousand of them blocked everything for 13 seconds | At most eight | `frames` in `app/frame.js` |
| F6 | How much an app may save per second. A5 counts requests, not size | 1 MB a second, with room for a burst of 2 MB. More is refused with an error, and the app goes on | `DOCUMENTS` in `app/frame-preload.js` |
| F7 | Where the icons go: her light runs through the middle of the screen, and in the sketch it moved up | Below the middle. Her light stays where it is | `#icons` in `app/shelf/shelf.css` |
| F8 | How to tell two breathing apps apart by their icon | Each gets its own hand-drawn circle, made from its id, and its name below. Another kind of app needs a drawing of its own later | `circle` and `DRAW` in `app/shelf/shelf.js` |
| F9 | The close icon in thin light would vanish on an app that paints that corner in the same colour | It has its own ground of dark glass | `#close` in `app/shelf/shelf.css` |
| F10 | Icons asked for by voice while an app is open | The app steps out of sight and goes on, and the icons appear on a darkened room. Escape brings it back | `draw` in `app/apps.js`, `body.over` in `app/shelf/shelf.css` |
| F11 | Which text colour on the room (Q14) | One colour for the whole screen: light when that is nearly as good, otherwise dark, with a soft shade as strong as the hour needs | `choose` in `app/frame-style.js` |
