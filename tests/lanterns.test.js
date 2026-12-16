import test from 'node:test';
import assert from 'node:assert/strict';
import {swingFrames} from '../js/lanterns.js';

function rotations(angle, impulse) {
  return swingFrames(angle, impulse).map(frame => {
    assert.deepEqual(Object.keys(frame), ['transform']);
    return Number(/^rotate\(([-.\d]+)deg\)$/.exec(frame.transform)[1]);
  });
}

test('A swept ornament follows the impulse, oscillates and comes to rest', () => {
  for (const sign of [-1, 1]) {
    const a = rotations(0, sign * 7);
    assert.equal(Math.abs(a[0]), 0);
    assert.equal(Math.abs(a.at(-1)), 0);
    let last = 7;
    for (let i=0; i<4; i++) {
      const offset = a[(a.length - 1) * (1 + 2*i) / 8];
      assert.equal(Math.sign(offset), i%2 ? -sign : sign);
      assert.ok(Math.abs(offset) < last);
      last = Math.abs(offset);
    }
  }
});

test('A second pass resumes at the current angle', () => {
  for (const angle of [-4.3, 0.3, 2.8]) {
    const a = rotations(angle, -5);
    assert.equal(a[0], angle);
    assert.equal(Math.abs(a.at(-1)), 0);
  }
});
