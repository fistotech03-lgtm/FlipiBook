import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeFailedUploads,
  describeSaveError,
  getRetryDelay,
  isTemporaryError,
} from '../src/editor/components/PageEditor/PageEditorModule/saveRetry.js';

const httpError = (status, message) => ({ response: { status, data: { message } } });

test('only passing problems are retried', () => {
  for (const status of [408, 425, 429, 500, 502, 503, 504]) assert.ok(isTemporaryError(httpError(status)), `${status}`);
  for (const status of [400, 401, 403, 404, 409, 413]) assert.ok(!isTemporaryError(httpError(status)), `${status}`);
  assert.ok(isTemporaryError(new Error('Network Error')));
});

test('retries slow down and then stop', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 99].map(getRetryDelay), [5000, 10000, 20000, 40000, 60000, null, null]);
});

test('messages say what went wrong', () => {
  assert.match(describeSaveError(new Error('x')), /No connection/);
  assert.match(describeSaveError(httpError(413)), /too large/);
  assert.equal(describeSaveError(httpError(403, 'Plan limit')), 'Plan limit');
  assert.match(describeSaveError({ response: { status: 400 } }), /could not/);
  assert.equal(describeFailedUploads([3, 1, 3]), '3 files could not be uploaded (page 1, 3).');
  assert.equal(describeFailedUploads([2]), '1 file could not be uploaded (page 2).');
});
