/** The question sheet's state. Run: `bun src/lib/ask.test.ts`. */

import assert from 'node:assert/strict';

import { answer, ask, askState } from './ask';

let done = 0;
const yes = { text: 'Yes', onPress: () => (done += 1) };
ask('Sure?', undefined, [yes]);
assert.equal(askState().open, true);
answer(yes);
answer(yes);
assert.equal(done, 1, 'a double tap answers once');
assert.equal(askState().open, false);
assert.equal(askState().question?.title, 'Sure?', 'still drawn while it slides away');

// A button may ask the next question.
const next = { text: 'Next', onPress: () => ask('Second') };
ask('First', undefined, [next]);
answer(next);
assert.deepEqual([askState().open, askState().question?.title], [true, 'Second']);
assert.equal(askState().question?.buttons[0]?.text, 'OK');

console.log('ask: ok');
