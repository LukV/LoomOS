# The rules LoomOS is built to

Five texts say what LoomOS must do. They say what must be true, and leave how to the builder.

| Text | Settles |
|---|---|
| [character.md](character.md) | Who she is and what she never does |
| [apps.md](apps.md) | What an app may do, and how it is made, checked, changed and put back |
| [world.md](world.md) | What she keeps, where, and how it moves to another computer |
| [look.md](look.md) | Her light, her room and the terminal, with a moving reference |
| [checks.md](checks.md) | When it counts as done |

**The first release candidate:** you meet her and find her name together. She makes a breathing app out of what you
said, changes it when you ask, and can put it back. She knows you after a restart and after a move to another computer.
You reach her by voice and light, or through a terminal. One app is there from the start, with what she knows and the settings.

**Not in it:** longer memory, coaching over time, piano, games, agenda, orders, Dutch as a promise, installing over a whole disk.

## For agents building this

- Do not edit these texts, and do not weaken a check to pass it.
- When two texts conflict, the order is: your safety and data, character, apps, world, look, everything else.
- When something is not settled here, take the smallest choice that is easy to undo and write it down in
  `spec/open-questions.md`: what was unclear, what you chose, and how to change it.
- Never report a check as passed if it did not run. "Not run" and why is a good answer.
- Keep the layers apart. The core works without the terminal, and both work without graphics or sound.
- Nothing is merged, published or released by an agent.
