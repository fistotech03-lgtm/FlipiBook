import test from 'node:test';
import assert from 'node:assert/strict';
import { getSocialPlatform } from '../src/editor/components/PageEditor/Interaction/utils/socialPlatforms.js';

// [element, address, platform it is checked as, accepted]
const cases = [
  [{ name: 'Text 1' }, 'https://flipibook.com', 'generic', true],
  [{ name: 'Box' }, 'flipibook.com/a', 'generic', true],
  [{ name: 't' }, 'https://www.netflix.com/title', 'generic', true],
  [{ name: 't' }, 'fedex.com', 'generic', true],
  [{ name: 'facebook offer' }, 'https://shop.in', 'generic', true],
  [{}, 'https://x.com/me', 'x', true],
  [{}, 'https://twitter.com/me', 'x', true],
  [{}, 'https://youtu.be/abc', 'youtube', true],
  [{}, 'https://www.instagram.com/a', 'instagram', true],
  [{ presetId: 'x' }, 'https://flipibook.com', 'x', false],
  [{ presetId: 'twitter' }, 'x.com/a', 'x', true],
  [{ name: 'YouTube 2' }, 'https://flipibook.com', 'youtube', false],
  [{ name: 'X (Twitter)' }, 'https://x.com', 'x', true],
  [{}, 'https://a.com?x=1', 'generic', true],
  [{}, 'https://a.com:8443/p', 'generic', true],
  [{}, 'https://a.com#top', 'generic', true],
  [{}, 'https://münchen.de', 'generic', true],
  [{}, 'hello', 'generic', false],
  [{}, 'two words.com', 'generic', false],
  [{}, 'https://', 'generic', false],
  [{}, '1.5', 'generic', false],
  [{ presetId: 'location' }, 'https://maps.app.goo.gl/x', 'generic', true],
];

for (const [element, address, platform, isAccepted] of cases) {
  test(`${JSON.stringify(element)} ${address || '(empty)'}`, () => {
    const found = getSocialPlatform(element, address);
    assert.equal(found.platformKey, platform);
    assert.equal(found.regex.test(address), isAccepted);
  });
}

test('very long text is checked quickly', () => {
  const { regex } = getSocialPlatform({}, '');
  const start = Date.now();
  regex.test(`${'a.'.repeat(5000)}!`);
  regex.test(`${'a-'.repeat(5000)}!`);
  assert.ok(Date.now() - start < 500);
});
