# Listening test

Hear her live voice before building it into LoomOS. It answers three questions:

1. Does she sound like someone you want to meet?
2. Does she hear herself through the laptop's speakers?
3. Is her Dutch good enough, in the same voice?

It is separate from LoomOS and changes nothing in it. She remembers nothing between conversations.

**This test uses the cloud.** Your microphone goes to OpenAI during a conversation, and OpenAI keeps
abuse-monitoring logs for up to 30 days by default. The conversation costs about $0.05 a minute, silence included,
and stops by itself after ten minutes.

## Run

On the laptop, with LoomOS 0.3.0 installed, from the root of this repository:

    /opt/loomos/electron/electron experiments/listening-test

On a Mac:

    cd experiments/listening-test
    npm install && npm start

Enter your OpenAI API key in the window. It stays in memory while the window is open and is never saved.
Voices you make are remembered by their id, with your notes, so you only make each one once. The id is
what brings a voice back: making one again from the same description may give a different voice.

## Compare

Pick a voice to see the description it was made from. Write what you think of it, and tick **Favourite** to start with
it next time. **Start from its description** puts the text back in the box, to change one quality and make another.
**Copy its details** copies the name, id, description, note and model.

The list is one file, `voices.json`, in `~/.config/loomos-listening-test` on Linux and
`~/Library/Application Support/loomos-listening-test` on a Mac. It never holds your key.

## Try

| Do this | Listen for |
|---|---|
| Press **Make this voice**, then **Meet her** | Is it her? Change one quality in the description and compare |
| Let her talk while you stay silent | Lines marked "while she was speaking" that you never said: she hears herself |
| Interrupt her | Does she stop, and take in what you said? |
| Say nothing after her first line | After about 6 seconds she asks what to call you, about 40 seconds later one "No rush.", then quiet |
| Start talking about 6 seconds after her first line | She lets you finish, and does not talk over you |
| Tell her something about your name | Does she suggest a name of her own, drawn from that? |
| Give a name with two spellings | Does she ask which one, once? |
| Name her at once, or refuse to give your name | Does she follow, without starting over or asking again? |
| Switch to Dutch halfway | Is it the same person? Is it Dutch as you speak it? |

Use the laptop's own speakers. If she hears herself, tick **Mute my microphone while she speaks** and try again.
You can then no longer interrupt her.

Who she is and how she sounds are in `character.js`.
