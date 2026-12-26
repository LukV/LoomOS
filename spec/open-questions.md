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
| Q14 | Text on the room needs 4.5 to 1 (L12), but at 17:00 Clay runs from light to dark over the screen, and no single colour reads on all of it | The look has a colour for text on dark and one for text on light. The light has to choose by what is behind the text, or put a soft shade there | `type` in `core/look.js` |
| Q15 | A world in `world.json` format 0 does not exist | The step from an older format is there with its copy first, but there are no steps yet | `steps` in `core/world.js` |
| Q16 | "Hi, Rosa." as the first words can be a greeting or a name for her | She asks when she is not sure. Sometimes she still takes it as hers | `CHARACTER` in `core/character.js` |
