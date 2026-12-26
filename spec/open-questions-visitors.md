# Open questions: who she is

| # | Unclear | Chosen | To change |
|---|---|---|---|
| P1 | What she says when an app opens, closes or is put back, or the icons appear | Nothing. They see it, and the light says it better. Code makes her answer when nothing can be seen, when something did not work, or when they said something else | `SEEN` in `core/tools.js`, `happened` and `answer` in `core/her.js` |
| P2 | "Shall I keep this?", when an app is already kept from the moment it is shown (W6) | She asks it once, after a new app is closed for the first time. No answer means it stays. After a no she still asks whether they are sure, because forgetting cannot be undone (W2) | `fresh` in `core/core.js`, `ASK_KEEP` in `core/tools.js` |
| P3 | C15 wants to hear what the offer comes from, C6 no repeating | Two or three words of her own, never a quote: "All that hurry." | `MAKING SOMETHING` in `core/character.js` |
| P4 | What she says to "mm" or "..." | Nothing | `MURMUR` in `core/her.js` |
| P5 | When a spelling that was heard counts as confirmed (C28) | When they spelled it out, or spoke again after she had asked something. The word of the model alone is not enough | `settle_name` in `core/tools.js` |
| P6 | A hurtful name that someone insists on | She turns it down once and then takes it, as C12 says. There is no exception for insults | C12 in `spec/character.md` |
| P7 | In the visitor checks the pages of the apps are a stand-in, because making them is dear and checked elsewhere | The visitor is told in words what the light does | `STUB` in `test/visitors/visit.js` |
