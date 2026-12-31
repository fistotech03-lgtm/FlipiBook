import test from 'node:test';
import assert from 'node:assert/strict';
import { SPLIT_TEXT_ATTR, SPLIT_TEXT_END, restoreSplitText } from '../src/editor/components/PageEditor/utils/splitTextMarkup.js';

const split = (text, xmlns = '') =>
  `<span${xmlns} ${SPLIT_TEXT_ATTR}="${encodeURIComponent(text)}"><span style="x"><span>?</span><span>#</span></span> <!--${SPLIT_TEXT_END}--></span>`;

test('a page saved during a text effect preview keeps its original text', () => {
  assert.equal(
    restoreSplitText(`<div>${split('Hello "you" & <me>\n')}<b>${split('வணக்கம்', ' xmlns="http://www.w3.org/1999/xhtml"')}</b><span>end</span></div>`),
    '<div>Hello "you" &amp; &lt;me&gt;\n<b>வணக்கம்</b><span>end</span></div>'
  );
});

test('other markup is returned untouched', () => {
  const html = '<svg><span class="a">text</span></svg>';
  assert.equal(restoreSplitText(html), html);
  assert.equal(restoreSplitText(null), null);
});
