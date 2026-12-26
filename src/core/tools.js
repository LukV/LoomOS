'use strict';
// What she can do. Definitions for the model, and `run`, which hands the work to the core and tells her what really happened.
// Every rule that code can hold is held here and in the core, not only asked for in words.

const str = (description) => ({ type: 'string', description });
const tool = (name, description, properties = {}) => ({
  name, description, parameters: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties },
});
const maybe = (type, description) => ({ type: [type, 'null'], description });

const TOOLS = [
  tool('settle_name', 'Keep a name that is settled. For the person: as soon as they gave it. For you: only when you both agreed.', {
    who: { type: 'string', enum: ['you', 'her'], description: '"you" is the person, "her" is yourself' },
    name: str('As it is written'),
    say: str('How it sounds, written so that it can be read aloud, such as SAH-ra'),
    spelling_confirmed: { type: 'boolean', description: 'True only if they typed it, spelled it out or answered your question about the spelling' },
    another_name: { type: 'boolean', description: 'True only if they now want a different name from the one you had, not a different spelling' },
  }),
  tool('offer_app', 'Say that you are offering a breathing app in this turn. Makes nothing yet.', {
    because: str('Their exact words that made you think of it, copied from what they said'),
  }),
  tool('make_app', 'Start making the breathing app after they said yes. It is not ready when this returns: LoomOS tells you when it is.', {
    because: str('Their exact words that led to it, copied from what they said'),
    wish: str('What would suit this person: pace, mood, length'),
  }),
  tool('change_app', 'Start making a new version of an app, as they asked. It is not ready when this returns.', {
    app: str('Its id'), asked: str('Their exact words, copied from what they said'),
  }),
  tool('put_back', 'Go back to an earlier version of an app. Works at once and loses nothing.', {
    app: str('Its id'), version: maybe('integer', 'null for the version before this one, or the number they want'),
  }),
  tool('show_apps', 'Show the icons of the apps, or put them away.', { show: { type: 'boolean', description: 'false puts them away' } }),
  tool('open_app', 'Open an app. "us" is the one that is always there: what you know, your look and voice, and the settings.', { app: str('Its id, or "us"') }),
  tool('close_app', 'Close the open app.'),
  tool('forget', 'Remove something you keep, for good. The first call does nothing yet: ask them once whether they are sure, and call again after their yes.', { what: str('The id from the list of what you keep') }),
];

const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// `because` holds the person's words (A8), so it must be found in something they said.
function quoted(given, turns) {
  const g = words(given);
  if (!g) return null;
  return turns.some((t) => t.who === 'you' && ` ${words(t.text)} `.includes(` ${g} `)) ? String(given).trim() : null;
}
const NOT_THEIRS = 'Not done: those are not their exact words. Copy a phrase they really said and call this again.';

// Gives { result } for her, and { note } to remember when it changed something.
async function run(core, name, args) {
  const turns = core.talk.turns;
  const caring = core.talk.danger && ['offer_app', 'make_app', 'change_app', 'show_apps', 'open_app'].includes(name);
  if (caring) return { result: 'Not now. This person may be in danger. Stay with them.' };
  try {
    switch (name) {
      case 'settle_name': {
        const theirs = turns.filter((t) => t.who === 'you');
        const typed = theirs.some((t) => t.via !== 'voice' && ` ${words(t.text)} `.includes(` ${words(args.name)} `));
        const kept = core.settleName(args.who, { name: args.name, say: args.say, sure: args.spelling_confirmed, typed, another: args.another_name });
        if (kept.kept) return { result: `They confirmed the spelling ${kept.name} earlier, so it stays.` };
        return done(`${args.who === 'you' ? 'Their name' : 'Your name'} is kept: ${kept.name}, spelling ${kept.spelling}.`);
      }
      case 'offer_app': {
        const because = quoted(args.because, turns);
        if (!because) return { result: NOT_THEIRS };
        core.offer(because);
        return done(`You are offering a breathing app because they said "${because}". Name those words when you offer it.`);
      }
      case 'make_app': {
        const because = quoted(args.because, turns);
        if (!because) return { result: NOT_THEIRS };
        core.makeApp({ because, wish: args.wish });
        return done('You started making the app. It is not ready yet. LoomOS tells you when it is.');
      }
      case 'change_app': {
        const asked = quoted(args.asked, turns);
        if (!asked) return { result: NOT_THEIRS };
        const app = core.changeApp({ app: args.app, asked });
        return done(`You started on a new version of ${app.name}. It is not ready yet. The version they have stays as it is until then.`);
      }
      case 'put_back': {
        const { app, was, now } = core.putBack({ app: args.app, version: args.version });
        return done(`${app.name} is back at version ${now}. Version ${was} is still there.`);
      }
      case 'show_apps':
        if (args.show === false) core.hideApps(); else core.showApps();
        return done(args.show === false ? 'The icons are gone.' : 'The icons are on the screen.');
      case 'open_app': {
        const app = core.openApp({ app: args.app });
        return done(`${app.name} is open on the screen.`);
      }
      case 'close_app':
        core.closeApp({ why: 'asked' });
        return done('The app is closed.');
      case 'forget': {
        const r = core.forgetByVoice(args.what);
        return r.asked ? { result: `Nothing is gone yet. Ask them once: it cannot be undone, and if they made a backup before, that one still has it.` }
          : done(`Forgotten.${r.remains.length ? ` It is still inside: ${r.remains.join(', ')}. Say so.` : ''} You do not know whether there is a backup. If they made one before, that one still has it.`);
      }
      default: return { result: 'There is no such tool.' };
    }
  } catch (err) {
    if (!err.refused) throw err;
    return { result: `Not done. ${err.message}` };
  }
}
const done = (note) => ({ result: note, note });

module.exports = { TOOLS, run, quoted };
