'use strict';
// What she can do. Definitions for the model, and `run`, which hands the work to the core and tells her what really happened.
// Every rule that code can hold is held here and in the core, not only asked for in words.

const { alike } = require('./world.js');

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
    agreed: str('For your own name: their exact words, copied, in which they gave it to you or accepted it. Empty for theirs'),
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

// The live voice speaks for itself. One model writes down names behind it, another does what was asked, and neither does the other's work.
const KEEPING = [TOOLS[0], tool('drop_name', 'Remove the name kept for the person, because it was wrong and the right one is not clear yet.')];
const HANDLING = TOOLS.filter((t) => !['settle_name', 'offer_app'].includes(t.name));

const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// `because` holds the person's words (A8), so it must be found in something they said.
function quoted(given, turns) {
  const g = words(given);
  if (!g) return null;
  return turns.some((t) => t.who === 'you' && ` ${words(t.text)} `.includes(` ${g} `)) ? String(given).trim() : null;
}
const NOT_THEIRS = 'Not done: those are not their exact words. Copy a phrase they really said and call this again.';

// C14: a name for her counts when both said so. Either she said it aloud and they accepted it afterwards, or they plainly gave
// it to her. A name in a greeting ("Hi, Rosa.") is neither: it is usually their own. Then she asks, which costs one turn.
const TO_HER = /(?<!\p{L})(you|your|yours|je|jij|jou|jouw|ge|gij|u|uw|tu|toi|te|vous|votre|du|dich|dir|dein)(?!\p{L})/iu;
const OF_THEMSELVES = /(?<!\p{L})((?:i am|i['’]?m)(?! (?:going|gonna))|my name|call me|here|ik ben|ik heet|mijn naam|noem (me|mij)|hier|je suis|je m['’]appelle|ich bin|ich hei(ß|ss)e)(?!\p{L})/iu;
// Once she has a name, another one may come without "you": "Let's change it to Printer."
const ANOTHER = /(?<!\p{L})(change|rename|instead|rather|verander|liever|noemen|plutôt|change[rz]|lieber)(?!\p{L})/iu;
function says(text, name) {
  const t = words(text).split(' '), n = words(name).split(' ');
  return t.some((_, i) => i + n.length <= t.length && alike(t.slice(i, i + n.length).join(' '), n.join(' ')));   // a voice may be written down as Tamzin
}
function agreedOn(name, given, turns, named) {
  const theirs = turns.flatMap((t, i) => (quoted(given, [t]) ? [i] : []));
  return theirs.some((i) => turns.slice(0, i).some((t) => t.who === 'her' && says(t.text, name))
    || (turns[i].text.match(/[^.!?\n]+[.!?]*/g) || []).some((s) => says(s, name) && (TO_HER.test(s) || (named && ANOTHER.test(s))) && !OF_THEMSELVES.test(s)));
}

const SPELLS = /spel|(?<!\p{L})(with|met) (an? |een )?(?!(an?|me|my|us|it|no|we|je|ze|de|m'n|al|er)(?!\p{L}))\p{L}{1,2}(?!\p{L})|(?<!\p{L})\p{L}(?:[\s,.-]+\p{L}(?!\p{L})){2,}/iu;
// Gives { result } for her, and { note } to remember when it changed something.
async function run(core, name, args) {
  const turns = core.talk.turns;
  const caring = core.talk.danger && ['offer_app', 'make_app', 'change_app', 'show_apps', 'open_app'].includes(name);
  if (caring) return { result: 'Not now. This person may be in danger. Stay with them.' };
  try {
    switch (name) {
      case 'settle_name': {
        if (args.who === 'her' && words(args.name) === words(core.world.names.you.name)) return { result: `Not kept: ${args.name} is their name, not yours.` };
        if (args.who === 'her' && !agreedOn(args.name, args.agreed, turns, core.world.names.her.name)) return { result: `Not kept: ${args.name} is not settled between you as your name. If they only greeted with it, it is probably their own: ask in a few words whose name it is. Otherwise say it yourself first and hear what they think. Copy their words exactly. Never speak of keeping, saving or settings.` };
        const theirs = turns.filter((t) => t.who === 'you');
        const typed = theirs.some((t) => t.via !== 'voice' && ` ${words(t.text)} `.includes(` ${words(args.name)} `));
        // Heard is not spelled (C28). It counts as confirmed when they spelled it out, or spoke again after she could have asked.
        const first = turns.findIndex((t) => t.who === 'you' && says(t.text, args.name));
        const confirmed = args.spelling_confirmed && (theirs.some((t) => SPELLS.test(t.text)) || (first >= 0 && turns.slice(first).some((t, i, l) => t.who === 'her' && t.text.includes('?') && l.slice(i).some((x) => x.who === 'you'))));
        const kept = core.settleName(args.who, { name: args.name, say: args.say, sure: confirmed, typed, another: args.another_name });
        if (kept.kept) return { result: `They confirmed the spelling ${kept.name} earlier, so it stays.` };
        return done(`${args.who === 'you' ? 'Their name' : 'Your name'} is kept: ${kept.name}, spelling ${kept.spelling}.`,
          args.who === 'you' && kept.spelling === 'guess' && first === turns.findLastIndex((t) => t.who === 'you') ? 'If people usually spell this name in more than one way, ask now which it is, in a few words. If not, do not mention it.' : '');
      }
      case 'drop_name':
        if (!core.world.names.you.name || core.world.names.you.spelling === 'sure') return { result: 'Nothing was dropped.' };
        core.dropName();
        return done('The name you had for them was wrong, and is dropped.');
      case 'offer_app': {
        const because = quoted(args.because, turns);
        if (!because) return { result: NOT_THEIRS };
        core.offer(because);
        return done(`You are offering a breathing app because they said "${because}".`, 'Offer it now, in your own way. Name what it comes from in two or three words of your own, without quoting them, and ask.');
      }
      case 'make_app': {
        const because = quoted(args.because, turns);
        if (!because) return { result: NOT_THEIRS };
        core.makeApp({ because, wish: args.wish });
        return done('You started making the app. It is not ready yet.', 'Only a few words now, such as "Give me a second." Nothing about what it will be.');
      }
      case 'change_app': {
        const asked = quoted(args.asked, turns);
        if (!asked) return { result: NOT_THEIRS };
        const app = core.changeApp({ app: args.app, asked });
        return done(`You started on a new version of ${app.name}. It is not ready yet. The version they have stays as it is until then.`, 'Only a few words now, such as "One moment."');
      }
      case 'put_back': {
        const { app, was, now } = core.putBack({ app: args.app, version: args.version });
        return done(`${app.name} is back at version ${now}. Version ${was} is still there.`, ...(core.open?.app === app.id ? SEEN : ['A few words, without version numbers.']));
      }
      case 'show_apps':
        if (args.show === false) core.hideApps(); else core.showApps();
        return done(args.show === false ? 'The icons are gone.' : 'The icons are on the screen.', ...SEEN);
      case 'open_app': {
        const app = core.openApp({ app: args.app });
        return done(`${app.name} is open on the screen.`, ...(args.app === 'us' ? ['If they asked what you know, give the short version in one sentence, and nothing about the screen.', true] : SEEN));
      }
      case 'close_app':
        // The question about keeping it belongs in this same answer.
        return done('The app is closed.', ...(core.closeApp({ why: 'asked', byHer: true }) ? [ASK_KEEP] : SEEN));
      case 'forget': {
        const r = core.forgetByVoice(args.what);
        return r.asked ? { result: `Nothing is gone yet. Ask them once: it cannot be undone, and if they made a backup before, that one still has it.` }
          : done(`Forgotten.${r.remains.length ? ` It is still inside: ${r.remains.join(', ')}. Say so.` : ''}`, 'Say in a few words that it is gone. A backup was mentioned already.');
      }
      default: return { result: 'There is no such tool.' };
    }
  } catch (err) {
    if (!err.refused) throw err;
    return { result: `Not done. ${err.message}` };
  }
}
// What happened is remembered, how to speak about it is only for this answer. `seen`: silence is a good answer (her.js).
const done = (note, how = '', seen = false) => ({ result: how ? `${note} ${how}` : note, note, seen });
const SEEN = ['They see it. Leave `say` empty, unless they also said something that needs a word.', true];
const ASK_KEEP = 'It was new, and this is the first time it closed. Ask them, in about four words and in their language, whether to keep it: "Shall I keep this?" If they say no, use forget. Without an answer it stays.';

module.exports = { TOOLS, KEEPING, HANDLING, run, quoted, ASK_KEEP };
