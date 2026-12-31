import test from 'node:test';
import assert from 'node:assert/strict';
import { isBadgeSelected } from '../src/editor/components/PageEditor/mainEditor/utils/badgeSelection.js';

test('the selected element shows its badge', () => {
  assert.equal(isBadgeSelected('frame', 'frame', new Set(['frame'])), true);
  assert.equal(isBadgeSelected('frame', 'frame', new Set()), true);
});

test('an element left over in the multi-selection does not', () => {
  assert.equal(isBadgeSelected('frame', 'page', new Set(['frame'])), false);
  assert.equal(isBadgeSelected('frame', null, new Set(['frame'])), false);
});

test('several selected elements each show one', () => {
  assert.equal(isBadgeSelected('a', 'b', new Set(['a', 'b'])), true);
  assert.equal(isBadgeSelected('c', 'b', new Set(['a', 'b'])), false);
});
