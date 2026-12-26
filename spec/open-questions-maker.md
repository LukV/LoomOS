# Open questions: maker and checker

| | Question | Chosen | To undo |
|---|---|---|---|
| M1 | The first check should take less than a second, but also see two seconds without errors (spec/apps.md) | The page runs as it is for two real seconds, so the check takes a little over two. Running it faster would test a page with other clocks than the one that is shown | `FIRST` in `core/checker.js` |
| M2 | What counts as a fault that may be mended without asking (A12) | It does not do what it was made for: errors, pause, stop, timing other than the rhythm it was made with, words that contradict the light or are in the wrong language, a change they asked for that did not happen. Anything else is offered and needs a yes | `JUDGE` in `core/checker.js` |
| M3 | When a repair goes in (A11) | When the app is closed, or during a pause: then the new version starts from the beginning on `resume`. She does not bring it up, and it stands under `changes` | `settleDown` in `core/checker.js` |
| M4 | "Put it back" after a repair that nobody asked for | It goes back to before the last change they asked for, not to the version with the fault. That one can still be asked for by number | `putBack` in `core/apps.js` |
| M5 | What the app was meant to do, for comparing it later | The rhythm and length that the maker gave are kept per version in `app.json` as `rhythm` and `minutes`, and the second look as `second` | `kept` in `core/apps.js` |
| M6 | What is a safe rhythm | In 2.5 to 7 seconds, out 2.5 to 12 and never shorter than in, holding at most 4. So 4-7-8 breathing is not made, also when asked for | `STAGE` in `core/maker.js` |
| M7 | An app that never ran is asked for while something can run it | She says it is being tried first. It opens by itself some seconds later if it works, and otherwise she says that it does not | `openApp` in `core/core.js` |
| M8 | An app that fails its second look and cannot be mended | It stays as it is, because it did pass the first check. She knows it and says so when asked | `second` in `core/checker.js` |
