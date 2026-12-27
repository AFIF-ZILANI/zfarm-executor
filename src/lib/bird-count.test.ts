/** Count birds rules. Run: `bun src/lib/bird-count.test.ts`. */

import assert from 'node:assert/strict';

import { applyLaptop, birdTotal, loseCount, parseHistory, parseLaptop, saveCount, type LaptopState } from './bird-count';

const at = (s: number) => new Date(Date.UTC(2026, 11, 27, 8, 0, s)).toISOString();
const say = (over: Partial<LaptopState>): LaptopState => ({ counting: true, line: true, total: 0, reliable: true, ...over });

// --- the laptop's code ----------------------------------------------------------
assert.deepEqual(parseLaptop(' 192.168.0.5:8765/AB12cd34 '), { host: '192.168.0.5:8765', code: 'ab12cd34' });
for (const bad of ['', '192.168.0.5:8765', 'http://192.168.0.5:8765/ab12cd34', 'evil.com:80/ab12cd34', '192.168.0.5:8765/ab12']) {
  assert.equal(parseLaptop(bad), null, bad);
}

// --- a count from start to stop ---------------------------------------------------
assert.equal(applyLaptop(null, say({ counting: false, total: 9 }), at(0)), null, 'only connected: nothing to save');
let c = applyLaptop(null, say({}), at(1))!;
c = applyLaptop(c, say({ total: 42 }), at(2))!;
assert.equal(c.startedAt, at(1), 'later messages keep the start time');
c = { ...c, adjustment: -2 };
c = applyLaptop(c, say({ counting: false, total: 43 }), at(3))!;
assert.deepEqual(c, { startedAt: at(1), endedAt: at(3), counted: 43, adjustment: -2, reliable: true });
assert.equal(birdTotal(c), 41);
assert.equal(birdTotal({ counted: 0, adjustment: -1 }), 0, 'never fewer than no birds');

// --- not reliable never clears itself -----------------------------------------------
let shaky = applyLaptop(null, say({ reliable: false }), at(1))!;
shaky = applyLaptop(shaky, say({ total: 5 }), at(2))!;
assert.equal(shaky.reliable, false);
assert.deepEqual(loseCount(applyLaptop(null, say({ total: 7 }), at(1))!, at(4)), {
  startedAt: at(1), endedAt: at(4), counted: 7, adjustment: 0, reliable: false,
});

// --- history --------------------------------------------------------------------------
const older = { ...c, startedAt: at(0) };
assert.deepEqual(saveCount(saveCount([older], c), { ...c, counted: 50 }).map((x) => x.counted), [50, 43]);
assert.equal(saveCount(Array.from({ length: 200 }, (_, i) => ({ ...c, startedAt: `x${i}` })), c).length, 200);
assert.deepEqual(parseHistory(JSON.stringify([c])), [c]);
assert.equal(parseHistory(JSON.stringify([{ ...c, endedAt: null }]))[0].reliable, false, 'the app closed mid-count');
for (const bad of [null, '', 'junk', '{}', '[null, 3, {"startedAt": 1}]']) assert.deepEqual(parseHistory(bad), []);

console.log('bird count checks passed');
