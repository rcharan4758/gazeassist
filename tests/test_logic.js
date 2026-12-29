const assert = require('assert');
const { isQuestion, smooth, DwellTracker, makeLimiter } = require('../public/gaze-logic.js');

assert(isQuestion('What is a thread dump?') && isQuestion('explain TLS') && isQuestion('is this right'));
assert(!isQuestion('I went to the store') && !isQuestion('') && !isQuestion('ok'));

assert.deepStrictEqual(smooth([{x:0,y:0},{x:10,y:20}]), {x:5,y:10});
assert.strictEqual(smooth([]), null);
assert.strictEqual(smooth(Array.from({length:20},(_, i)=>({x:i,y:0})), 4).x, 17.5);

let d = new DwellTracker({ dwellMs: 1000, graceMs: 300 });
assert.strictEqual(d.update('a', 0).fire, false);
assert.strictEqual(d.update('a', 500).progress, 0.5);
let r = d.update('a', 1000); assert(r.fire && r.progress === 1);
assert.strictEqual(d.update('a', 1500).fire, false, 'fires once per dwell');
// brief jitter to another block does not reset
d = new DwellTracker({ dwellMs: 1000, graceMs: 300 });
d.update('a', 0); d.update('a', 400); d.update('b', 500);
assert.strictEqual(d.update('a', 600).progress, 0.6);
assert(d.update('a', 1000).fire);
// real move resets the timer
d = new DwellTracker({ dwellMs: 1000, graceMs: 300 });
d.update('a', 0); d.update('b', 500); d.update('b', 900);
r = d.update('b', 1000); assert.strictEqual(r.id, 'b'); assert.strictEqual(r.progress, 0.5);
// looking off all blocks clears focus after grace
d = new DwellTracker({ dwellMs: 1000, graceMs: 300 });
d.update('a', 0); d.update(null, 100); r = d.update(null, 500);
assert.strictEqual(r.id, null);

const allow = makeLimiter(2, 1000);
assert(allow('x', 0) && allow('x', 1) && !allow('x', 2) && allow('x', 1500) && allow('y', 2));
console.log('logic ok');
