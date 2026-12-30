import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCategory, suggestCategories, uniqueCategories } from '../src/utils/categorySuggestions.js';

const categories = uniqueCategories(['Business', 'Wedding Album', 'wedding  album', ' Food Menu ', '', null, 'Others', 'Album']);

test('each category is listed once, without empty names or Others', () => {
  assert.deepEqual(categories, ['Business', 'Wedding Album', 'Food Menu', 'Album']);
});

test('matches starting with the typed text come first', () => {
  assert.deepEqual(suggestCategories(categories, 'AL'), ['Album', 'Wedding Album']);
  assert.deepEqual(suggestCategories(categories, 'xyz'), []);
  assert.deepEqual(suggestCategories(categories, '  '), []);
});

test('an existing category keeps its spelling and a new one is kept as typed', () => {
  assert.equal(matchCategory(categories, 'food menu'), 'Food Menu');
  assert.equal(matchCategory(categories, ' Travel '), 'Travel');
});
