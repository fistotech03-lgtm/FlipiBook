import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countCategories,
  fromUrlOption,
  getTemplateListPath,
  getTemplateType,
  isSameCategory,
  toUrlOption,
} from '../src/utils/templateTypes.js';

test('popup templates are recognised and everything else is a book', () => {
  for (const value of ['popup', 'Pop-up Template', 'popupTemplates']) assert.equal(getTemplateType(value), 'popup');
  for (const value of ['book', '', null, undefined, 'other']) assert.equal(getTemplateType(value), 'book');
});

test('each type has its own list address', () => {
  assert.equal(getTemplateListPath('popup'), '/templates/1?type=popup');
  assert.equal(getTemplateListPath(undefined), '/templates/1?type=book');
  assert.equal(getTemplateListPath('book', 'Food & Drink'), '/templates/1?type=book&category=Food%20%26%20Drink');
});

test('templates are counted per category, whatever the capitals', () => {
  const templates = ['Wedding', 'Business', 'wedding ', '', undefined].map((category) => ({ category }));
  assert.deepEqual(countCategories(templates), [
    { name: 'Business', count: 1 },
    { name: 'Uncategorized', count: 2 },
    { name: 'Wedding', count: 2 },
  ]);
  assert.ok(isSameCategory('Wedding', ' wedding'));
  assert.ok(isSameCategory(undefined, 'Uncategorized'));
  assert.ok(!isSameCategory('Wedding', 'Business'));
});

test('menu options survive the address and unknown ones fall back to the first', () => {
  const options = ['All Templates', 'Under Review by Admin', 'Name (A-Z)'];
  assert.equal(toUrlOption('Name (A-Z)'), 'name-a-z');
  for (const option of options) assert.equal(fromUrlOption(options, toUrlOption(option)), option);
  assert.equal(fromUrlOption(options, 'nonsense'), 'All Templates');
  assert.equal(fromUrlOption(options, null), 'All Templates');
});
