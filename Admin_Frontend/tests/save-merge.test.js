import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSavedPages } from '../src/editor/components/PageEditor/PageEditorModule/mergeSavedPages.js';

const page = (id, html) => ({ id, html });
const snapshot = [page('1', 'a'), page('2', 'b')];
const options = { snapshot, savedPages: [page('1', 'A'), page('2', 'B')] };
const htmls = (result) => result.pages.map((p) => p.html);

test('pages that did not change take the saved markup', () => {
  const result = mergeSavedPages(snapshot, options);
  assert.equal(result.isClean, true);
  assert.deepEqual(htmls(result), ['A', 'B']);
});

test('a page edited while saving keeps the edit', () => {
  const result = mergeSavedPages([snapshot[0], page('2', 'new')], options);
  assert.equal(result.isClean, false);
  assert.deepEqual(htmls(result), ['A', 'new']);
});

test('pages moved while saving stay moved', () => {
  const result = mergeSavedPages([snapshot[1], snapshot[0]], options);
  assert.equal(result.isClean, false);
  assert.deepEqual(htmls(result), ['B', 'A']);
});

test('pages deleted and added while saving stay that way', () => {
  const result = mergeSavedPages([snapshot[1], page('9', 'z')], options);
  assert.equal(result.isClean, false);
  assert.deepEqual(htmls(result), ['B', 'z']);
});

test('an edited page still receives its new server id', () => {
  const result = mergeSavedPages([snapshot[0], page('2', 'new')], {
    ...options,
    backendPages: [{ v_id: 'x' }, { v_id: 'y' }],
  });
  assert.equal(result.pages[1].v_id, 'y');
  assert.equal(result.pages[1].html, 'new');
});

test('an empty editor takes all saved pages', () => {
  assert.equal(mergeSavedPages([], options).pages.length, 2);
});
