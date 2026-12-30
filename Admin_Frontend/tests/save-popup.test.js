import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSavedPages } from '../src/editor/components/PageEditor/PageEditorModule/mergeSavedPages.js';
import { getCanvasPageIndex, updatePagesBehindPopup } from '../src/editor/components/PageEditor/PageEditorModule/popupPages.js';

const bookPages = [{ id: 'p1', html: 'page 1' }, { id: 'p2', html: 'page 2' }];
const popupPages = [{ id: 'popup-1', html: 'popup' }];
const context = { elementId: 'button', pageIndex: 1, backup: { pages: bookPages, activePageIndex: 1 } };

test('the canvas is copied into the open page', () => {
  assert.equal(getCanvasPageIndex(bookPages, 0, false), 0);
  assert.equal(getCanvasPageIndex(bookPages, 1, false), 1);
});

test('the canvas is never copied into a book page while a popup is open', () => {
  assert.equal(getCanvasPageIndex(bookPages, 0, true), -1);
});

test('a missing page is not a canvas page', () => {
  assert.equal(getCanvasPageIndex(bookPages, 5, false), -1);
  assert.equal(getCanvasPageIndex(bookPages, undefined, false), -1);
  assert.equal(getCanvasPageIndex(undefined, 0, false), -1);
});

test('a save during popup editing updates the pages behind it and not the popup', () => {
  const savedPages = [{ id: 'p1', html: 'saved 1' }, { id: 'p2', html: 'saved 2' }];
  const merge = (pages) => mergeSavedPages(pages, { snapshot: bookPages, savedPages }).pages;

  assert.equal(merge(popupPages), popupPages);
  const updated = updatePagesBehindPopup(context, merge);
  assert.deepEqual(updated.backup.pages.map((p) => p.html), ['saved 1', 'saved 2']);
  assert.equal(updated.backup.activePageIndex, 1);
  assert.equal(updated.elementId, 'button');
  assert.equal(context.backup.pages, bookPages);
});

test('nothing changes without a popup or without new pages', () => {
  assert.equal(updatePagesBehindPopup(null, () => []), null);
  assert.equal(updatePagesBehindPopup(context, (pages) => pages), context);
});
