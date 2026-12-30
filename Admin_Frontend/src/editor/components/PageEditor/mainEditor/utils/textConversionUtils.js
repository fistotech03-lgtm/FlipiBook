import { loadFont } from '../../../../config/fonts';
import { measureText, minTextBoxSide, shiftBoxOnScreen } from '../../utils/textBlockEdits';
import { readElementMatrix } from './elementFrame';

const lengthOf = (tspan, chars) => (chars > 0 ? tspan.getSubStringLength(0, chars) : 0);

/** Start and end of a line of tspans, without the spaces at its end. */
const lineEdges = (line) => {
  const left = parseFloat(line[0].getAttribute('x'));
  for (let i = line.length - 1; i >= 0; i--) {
    const chars = (line[i].textContent || '').trimEnd().length;
    if (chars) return { left, right: parseFloat(line[i].getAttribute('x')) + lengthOf(line[i], chars) };
  }
  return { left, right: left };
};

/**
 * Design tools do not write "justify" into an SVG: they place every word of a justified line on its own, with
 * wider spaces. Returns the paragraphs (lists of lines) and the width of such a text, or null.
 */
const readJustifiedLines = (lines, fontPx) => {
  try {
    if (lines.length < 2 || lines.some((line) => line.some((t) => !t.hasAttribute('x')))) return null;
    const edges = lines.map(lineEdges);
    if (edges.some((e) => Math.abs(e.left - edges[0].left) > fontPx * 0.25)) return null;
    const right = Math.max(...edges.slice(0, -1).map((e) => e.right));
    const endsParagraph = lines.map((line, i) =>
      i === lines.length - 1 || /[\n\r]\s*$/.test(line[line.length - 1].textContent) || right - edges[i].right > fontPx);

    let stretched = 0;
    let isPlain = false;
    lines.forEach((line, i) => {
      if (endsParagraph[i]) return;
      const spaces = [];
      line.forEach((t, k) => {
        const text = t.textContent || '';
        if (/\S\s+\S/.test(text)) isPlain = true; // several words at once: a normal line
        const chars = text.trimEnd().length;
        const next = line[k + 1];
        if (next && chars && chars < text.length) {
          const natural = lengthOf(t, chars + 1) - lengthOf(t, chars);
          spaces.push((parseFloat(next.getAttribute('x')) - parseFloat(t.getAttribute('x')) - lengthOf(t, chars)) / (natural || 1));
        }
      });
      if (spaces.length && spaces.reduce((a, b) => a + b, 0) / spaces.length > 1.05) stretched += 1;
    });
    if (isPlain || !stretched) return null;

    const paragraphs = [[]];
    lines.forEach((line, i) => {
      paragraphs[paragraphs.length - 1].push(line);
      if (endsParagraph[i] && i < lines.length - 1) paragraphs.push([]);
    });
    return { paragraphs, width: right - edges[0].left };
  } catch {
    return null;
  }
};

/** Style of a run that differs from the text around it, as CSS ('' when it is the same). */
const runStyle = (tspan, el, firstTspan) => {
  const cs = window.getComputedStyle(tspan);
  const reference = (attr, prop) => window.getComputedStyle(el.getAttribute(attr) || el.style[prop] ? el : firstTspan);
  const css = [];
  const add = (attr, prop, cssName, value = cs[prop]) => {
    if (value && value !== reference(attr, prop)[prop]) css.push(`${cssName}:${value}`);
  };
  if (cs.fill.startsWith('rgb')) add('fill', 'fill', 'color');
  add('font-weight', 'fontWeight', 'font-weight');
  add('font-style', 'fontStyle', 'font-style');
  add('font-family', 'fontFamily', 'font-family');
  add('font-size', 'fontSize', 'font-size');
  const deco = cs.textDecorationLine;
  if (deco && deco !== 'none' && deco !== window.getComputedStyle(el).textDecorationLine) css.push(`text-decoration:${deco}`);
  return css.join(';').replace(/"/g, "'");
};

/** Words of one line joined with the spaces they show, as [{ text, style }]. */
const lineRuns = (line, el, firstTspan, fontPx) => {
  const runs = [];
  line.forEach((t, i) => {
    let text = (t.textContent || '').replace(/[\n\r]+/g, ' ');
    const last = runs[runs.length - 1];
    if (last && !/\s$/.test(last.text) && !/^\s/.test(text)) {
      let hasGap = true;
      try {
        const prev = line[i - 1];
        hasGap = t.getStartPositionOfChar(0).x - prev.getEndPositionOfChar(prev.getNumberOfChars() - 1).x > fontPx * 0.12;
      } catch { /* not measurable: words are apart */ }
      if (hasGap) text = ` ${text}`;
    }
    const style = runStyle(t, el, firstTspan);
    if (last && last.style === style) last.text += text;
    else runs.push({ text, style });
  });
  while (runs.length && !runs[runs.length - 1].text.trim()) runs.pop();
  if (runs.length) runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
  return runs;
};

/** True for a text whose words are placed one by one (a justified text, or one with several styles). */
export const isWordPlacedText = (el) => {
  const tspans = Array.from(el.querySelectorAll('tspan'));
  return tspans.some((t, i) => i > 0 && t.hasAttribute('x') && t.getAttribute('y') === tspans[i - 1].getAttribute('y'));
};

/**
 * Utility to convert raw SVG <text> elements to responsive, multi-line <foreignObject> elements
 * with computed CSS styles, font-families, line-heights, letter-spacing, and text alignments.
 */
export const convertTextToForeignObject = (el) => {
    if (!el || el.tagName.toLowerCase() !== 'text') return null;

    const tspans = Array.from(el.querySelectorAll('tspan'));

    // Strip whitespace-only direct text nodes inside <text xml:space="preserve"> so stray "\n" tokens
    // sitting at the <text> default (0,0) origin don't inflate getBBox() up to (0,0).
    if (tspans.length > 0) {
      Array.from(el.childNodes).forEach((node) => {
        if (node.nodeType === 3 && !node.nodeValue.trim()) {
          node.remove();
        }
      });
    }

    let bbox = el.getBBox();
    if (tspans.length > 0) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      tspans.forEach((t) => {
        if (!(t.textContent || '').trim()) return;
        try {
          const tb = t.getBBox();
          if (tb && (tb.width > 0 || tb.height > 0)) {
            minX = Math.min(minX, tb.x);
            minY = Math.min(minY, tb.y);
            maxX = Math.max(maxX, tb.x + tb.width);
            maxY = Math.max(maxY, tb.y + tb.height);
          }
        } catch (e) {}
      });
      if (Number.isFinite(minX) && Number.isFinite(minY) && maxX > minX && maxY > minY) {
        bbox = {
          x: minX,
          y: minY,
          width: maxX - minX,
          height: maxY - minY
        };
      }
    }

    const fo = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    fo.id = el.id;

    // Copy attributes except positional/size/clip/white-space ones (preserve style properties explicitly on inner div)
    Array.from(el.attributes).forEach(attr => {
      if (!['x', 'y', 'width', 'height', 'clip-path', 'style', 'xml:space'].includes(attr.name)) {
        fo.setAttribute(attr.name, attr.value);
      }
    });
    if (el.style?.opacity) fo.style.opacity = el.style.opacity;
    if (el.style?.mixBlendMode) fo.style.mixBlendMode = el.style.mixBlendMode;

    // ── Computed Style & Child Inspection (Figma / Vector-Studio Style) ─────────
    const comp = window.getComputedStyle(el);
    const firstTspan = tspans.length > 0 ? tspans[0] : null;
    const tspanComp = firstTspan ? window.getComputedStyle(firstTspan) : null;

    // 1. Font Family Detection (preserve full fallback stack, e.g. 'Inria Serif', 'Noto Sans Tamil', sans-serif)
    let rawFf = el.getAttribute('font-family') || el.style.fontFamily || el.getAttribute('data-font-family');
    if (!rawFf) {
      rawFf = firstTspan?.getAttribute('font-family') || firstTspan?.style.fontFamily;
    }
    if (!rawFf) {
      const compFf = comp.fontFamily;
      const tspanFf = tspanComp?.fontFamily;
      if (compFf && !compFf.includes('sans-serif')) rawFf = compFf;
      else if (tspanFf && !tspanFf.includes('sans-serif')) rawFf = tspanFf;
      else rawFf = compFf || tspanFf || 'Inter, sans-serif';
    }
    const genericCssFonts = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif']);
    const ffParts = rawFf
      .split(',')
      .map((p) => p.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
    const formattedFfParts = ffParts.map((p) => (genericCssFonts.has(p.toLowerCase()) ? p.toLowerCase() : `'${p}'`));
    if (formattedFfParts.length === 0) formattedFfParts.push("'Inter'");
    if (!formattedFfParts.some((p) => genericCssFonts.has(p))) formattedFfParts.push('sans-serif');
    const finalFontFamily = formattedFfParts.join(', ');
    const cleanFontFamily = rawFf.replace(/['"]/g, '').split(',')[0].trim();
    loadFont(cleanFontFamily); // make sure the edit box renders in the real font, not a fallback

    // 2. Font Size Detection
    let rawFs = el.getAttribute('font-size') || el.style.fontSize || el.getAttribute('data-font-size');
    if (!rawFs) {
      rawFs = firstTspan?.getAttribute('font-size') || firstTspan?.style.fontSize;
    }
    if (!rawFs) {
      rawFs = comp.fontSize || tspanComp?.fontSize || '16px';
    }
    if (typeof rawFs === 'number' || /^[0-9.]+$/.test(rawFs)) {
      rawFs = `${rawFs}px`;
    }

    const fontPx = parseFloat((firstTspan ? tspanComp : comp).fontSize) || parseFloat(rawFs) || 12;
    // Follow the font size: on scaled pages a whole line can be 1 unit tall
    const lineGap = Math.min(2, fontPx * 0.4);
    const alignGap = Math.min(3, fontPx * 0.25);

    // 3. Font Weight Detection
    let rawFw = el.getAttribute('font-weight') || el.style.fontWeight;
    if (!rawFw) {
      rawFw = firstTspan?.getAttribute('font-weight') || firstTspan?.style.fontWeight;
    }
    if (!rawFw || rawFw === 'normal') {
      rawFw = comp.fontWeight || tspanComp?.fontWeight || '400';
    }
    if (rawFw === 'bold') rawFw = '700';
    else if (rawFw === 'normal') rawFw = '400';

    // 4. Font Style Detection
    const rawStyle = el.getAttribute('font-style') || el.style.fontStyle || firstTspan?.getAttribute('font-style') || comp.fontStyle || 'normal';

    // 5. Fill / Color Detection
    let rawFill = el.getAttribute('fill') || el.style.fill || firstTspan?.getAttribute('fill') || firstTspan?.style.fill;
    if (!rawFill || rawFill === 'none') {
      rawFill = (comp.fill && comp.fill !== 'none') ? comp.fill : ((tspanComp?.fill && tspanComp.fill !== 'none') ? tspanComp.fill : comp.color);
    }
    if (!rawFill || rawFill === 'none') rawFill = '#000000';

    // 6. Text Decoration Detection
    const rawDeco = el.getAttribute('text-decoration') || el.style.textDecoration || comp.textDecoration || 'none';

    // 7. Text Alignment: Preserve exact alignment from data-text-align, style.textAlign, SVG text-anchor, or template geometry
    const dataAlign = el.getAttribute('data-text-align') || el.getAttribute('data-align') || firstTspan?.getAttribute('data-text-align');
    
    // Check direct anchor on element, on first tspan, or on any tspan (DO NOT use computed style which defaults to 'start')
    let rawAnchor = el.getAttribute('text-anchor') || el.style?.textAnchor;
    if (!rawAnchor && firstTspan) {
      rawAnchor = firstTspan.getAttribute('text-anchor') || firstTspan.style?.textAnchor;
    }
    if (!rawAnchor) {
      const tspanWithAnchor = tspans.find(t => t.getAttribute('text-anchor') || (t.style && t.style.textAnchor));
      if (tspanWithAnchor) rawAnchor = tspanWithAnchor.getAttribute('text-anchor') || tspanWithAnchor.style?.textAnchor;
    }
    if (!rawAnchor) {
      const ancestorWithAnchor = el.closest('[text-anchor]');
      if (ancestorWithAnchor) rawAnchor = ancestorWithAnchor.getAttribute('text-anchor');
    }

    let rawAlign = el.style?.textAlign || el.getAttribute('text-align') || firstTspan?.style?.textAlign;

    let finalAlign = 'left';
    const normAnchor = String(rawAnchor || '').toLowerCase().trim();
    const normAlign = String(rawAlign || dataAlign || '').toLowerCase().trim();
    if (normAnchor === 'middle' || normAnchor === 'center' || normAlign === 'center' || normAlign === 'middle') {
      finalAlign = 'center';
    } else if (normAnchor === 'end' || normAnchor === 'right' || normAlign === 'right' || normAlign === 'end') {
      finalAlign = 'right';
    } else if (normAlign === 'justify') {
      finalAlign = 'justify';
    } else if (dataAlign && ['left', 'center', 'right', 'justify'].includes(dataAlign)) {
      finalAlign = dataAlign;
    } else if (rawAlign && ['left', 'center', 'right', 'justify'].includes(rawAlign)) {
      finalAlign = rawAlign;
    } else {
      // Accurate Line-by-Line Geometric Analysis:
      // Group tspans by baseline Y coordinate so multi-word tspans on the same line are accurately combined
      if (tspans.length > 1) {
        const lines = [];
        let curLine = [];
        let lastY = null;

        tspans.forEach((t, i) => {
          const y = t.getAttribute('y');
          const dy = t.getAttribute('dy');
          const isNewLine = i > 0 && (dy || (y !== null && lastY !== null && Math.abs(parseFloat(y) - parseFloat(lastY)) > lineGap));
          if (isNewLine) {
            if (curLine.length > 0) lines.push(curLine);
            curLine = [];
          }
          curLine.push(t);
          if (y !== null) lastY = parseFloat(y);
        });
        if (curLine.length > 0) lines.push(curLine);

        if (lines.length > 1) {
          const lineBounds = [];
          lines.forEach(lineTspans => {
            const first = lineTspans[0];
            const last = lineTspans[lineTspans.length - 1];
            const startX = parseFloat(first.getAttribute('x'));
            let lastW = 0;
            try {
              lastW = last.getComputedTextLength ? last.getComputedTextLength() : (last.getBBox ? last.getBBox().width : 0);
            } catch (e) {}
            const endX = parseFloat(last.getAttribute('x')) + lastW;
            if (!isNaN(startX) && !isNaN(endX) && endX >= startX) {
              lineBounds.push({ startX, endX, midX: (startX + endX) / 2 });
            }
          });

          if (lineBounds.length > 1) {
            const first = lineBounds[0];
            const isSameLeft = lineBounds.every(l => Math.abs(l.startX - first.startX) < alignGap);
            const isCentered = lineBounds.every(l => Math.abs(l.midX - first.midX) < alignGap);
            const isRight = lineBounds.every(l => Math.abs(l.endX - first.endX) < alignGap);

            if (isSameLeft) {
              finalAlign = 'left';
            } else if (isCentered && !isSameLeft) {
              finalAlign = 'center';
            } else if (isRight && !isSameLeft) {
              finalAlign = 'right';
            }
          }
        }
      }
    }

    // Group tspans into visual baseline lines first so trailing "\n" inside single-line tspans
    // doesn't misclassify a single-line heading as a multi-line wrapped paragraph.
    let linesData = [];
    let lineHeights = [];
    if (tspans.length > 0) {
      let currentLineTspans = [];
      let lastY = null;
      const fontSize = fontPx; // y / dy are in px, the size attribute can be in pt

      tspans.forEach((t, i) => {
        const y = t.getAttribute('y');
        const dy = t.getAttribute('dy');
        const isNewLine = i > 0 && (dy || (y !== null && lastY !== null && Math.abs(parseFloat(y) - parseFloat(lastY)) > lineGap));

        if (isNewLine) {
          let deltaY = null;
          if (dy) {
            if (dy.endsWith('em')) deltaY = parseFloat(dy) * fontSize;
            else deltaY = parseFloat(dy);
          } else if (y !== null && lastY !== null) {
            deltaY = Math.abs(parseFloat(y) - parseFloat(lastY));
          }
          if (deltaY !== null && !isNaN(deltaY) && deltaY > 0 && deltaY < fontSize * 6) {
            lineHeights.push(deltaY);
          }
          linesData.push(currentLineTspans);
          currentLineTspans = [];
        }
        currentLineTspans.push(t);
        if (y !== null) lastY = y;
      });
      if (currentLineTspans.length > 0) {
        linesData.push(currentLineTspans);
      }
    }

    const justified = finalAlign === 'left' || finalAlign === 'justify' ? readJustifiedLines(linesData, fontPx) : null;
    if (justified) finalAlign = 'justify';

    const isParagraph = tspans.length > 0
      ? linesData.length > 1
      : Boolean(el.textContent && el.textContent.trim().includes('\n'));
    const defaultSizing = isParagraph ? 'auto-height' : 'auto-width';
    const sizingMode = justified ? 'auto-height' : (el.getAttribute('data-sizing-mode') || defaultSizing);

    // First guess; replaceTextWithBox sets the exact size once the box is on the page
    const foWidth = Math.max(Math.ceil(bbox.width), 10);
    const foHeight = Math.max(Math.ceil(bbox.height), 10);

    fo.setAttribute('data-auto-wrap', 'true');
    fo.setAttribute('data-type', 'text');
    fo.setAttribute('data-sizing-mode', sizingMode);
    fo.setAttribute('data-text-align', finalAlign);
    fo.setAttribute('data-font-weight', rawFw);
    fo.setAttribute('x', bbox.x);
    fo.setAttribute('y', bbox.y);
    fo.setAttribute('width', foWidth);
    fo.setAttribute('height', foHeight);
    fo.setAttribute('overflow', 'visible');

    // Preserve transform if any
    const transform = el.getAttribute('transform');
    if (transform) fo.setAttribute('transform', transform);

    const div = document.createElement('div');
    const isScrollable = el.getAttribute('data-scrollable') === 'true';
    div.style.width = sizingMode === 'auto-width' ? 'max-content' : '100%';
    div.style.height = '100%';
    div.style.minHeight = '100%';
    if (isScrollable) {
      div.style.overflowY = 'auto';
      div.style.overflowX = 'hidden';
    }
    div.style.color = rawFill;
    div.style.fontFamily = finalFontFamily;
    div.style.fontSize = rawFs;
    div.style.fontWeight = rawFw;
    div.setAttribute('data-font-weight', rawFw);
    div.style.fontStyle = rawStyle;
    div.style.textDecoration = rawDeco;
    div.style.textAlign = finalAlign;
    if (finalAlign === 'justify') {
      div.style.textAlignLast = 'left';
      div.style.textJustify = 'inter-word';
    }
    div.style.letterSpacing = el.style.letterSpacing || el.getAttribute('letter-spacing')
      || (comp.letterSpacing !== 'normal' ? comp.letterSpacing : tspanComp?.letterSpacing) || 'normal';
    if (comp.textTransform && comp.textTransform !== 'none') div.style.textTransform = comp.textTransform;
    div.style.wordSpacing = 'normal';
    div.style.wordBreak = 'normal';
    div.style.overflowWrap = sizingMode === 'auto-width' ? 'normal' : 'break-word';
    div.style.whiteSpace = sizingMode === 'auto-width' ? 'pre' : 'pre-wrap';
    div.style.padding = '0px';
    div.style.margin = '0';
    div.style.boxSizing = 'border-box';
    div.style.outline = 'none';
    div.style.background = 'transparent';
    div.style.userSelect = 'none';
    div.style.pointerEvents = 'none';

    if (!isScrollable) {
      div.style.display = 'block'; // block flow keeps styled <span> runs inline (flex would split lines)
    }

    const escapeHtml = (str) => {
      return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    };

    // Fast, natural tspan-to-lines reconstruction: preserve exact SVG line structure without layout thrashing
    if (tspans.length > 0) {
      // Preserve proportional line-height ratio
      if (lineHeights.length > 0) {
        // Justified: the usual line distance; larger ones are empty lines between paragraphs
        const avgPx = justified
          ? [...lineHeights].sort((a, b) => a - b)[Math.floor((lineHeights.length - 1) / 2)]
          : lineHeights.reduce((a, b) => a + b, 0) / lineHeights.length;
        const ratio = parseFloat((avgPx / fontPx).toFixed(3));
        div.style.lineHeight = String(ratio);
        fo.setAttribute('data-line-height', String(ratio));
      } else {
        const lh = el.getAttribute('data-line-height') || '1.2';
        div.style.lineHeight = lh;
      }

      const toHtml = (runs) => runs
        .map(({ text, style }) => (style ? `<span style="${style}">${escapeHtml(text)}</span>` : escapeHtml(text)))
        .join('');
      const getRuns = (line) => lineRuns(line, el, firstTspan, fontPx);
      let htmlContent = '';
      if (justified) {
        // The lines of a paragraph are one running text again: only then the browser can justify it
        const pitch = parseFloat(div.style.lineHeight) * fontPx;
        const lineY = (line) => parseFloat(line[0].getAttribute('y'));
        const lineTexts = [];
        htmlContent = justified.paragraphs.map((lines, p) => {
          const before = justified.paragraphs[p - 1];
          const emptyLines = before ? Math.max(0, Math.round((lineY(lines[0]) - lineY(before[before.length - 1])) / pitch) - 1) : 0;
          const html = lines.map((line) => {
            const runs = getRuns(line);
            lineTexts.push(runs.map((r) => r.text).join(''));
            return toHtml(runs);
          }).filter(Boolean).join(' ');
          return `${'<br/>'.repeat(before ? 1 + emptyLines : 0)}${html}`;
        }).join('');
        fo.__flow = { width: justified.width, lines: lineTexts };
      } else {
        htmlContent = linesData.map((line) => toHtml(getRuns(line))).join('<br/>');
      }
      div.innerHTML = htmlContent;
    } else {
      div.style.lineHeight = el.getAttribute('data-line-height') || '1.2';
      div.textContent = el.textContent || '';
    }

    fo.appendChild(div);
    return fo;
  };

/** Where the first visible character stands on its baseline, on the screen. */
const svgTextStart = (el) => {
  try {
    const content = el.textContent || '';
    const keepsSpaces = window.getComputedStyle(el).whiteSpace.startsWith('pre');
    const index = keepsSpaces ? Math.max(0, content.search(/\S/)) : 0;
    return el.getStartPositionOfChar(index).matrixTransform(el.getScreenCTM());
  } catch {
    return null; // no visible text
  }
};

const boxTextStart = (div) => {
  const walker = div.ownerDocument.createTreeWalker(div, 4 /* SHOW_TEXT */);
  let node = walker.nextNode();
  while (node && !node.data.trim()) node = walker.nextNode();
  if (!node) return null;
  // A zero-size inline block stands exactly on the baseline
  const mark = div.ownerDocument.createElement('span');
  mark.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;border:0;vertical-align:baseline';
  const range = div.ownerDocument.createRange();
  range.setStart(node, node.data.search(/\S/));
  range.insertNode(mark);
  const rect = mark.getBoundingClientRect();
  mark.remove();
  div.normalize();
  return { x: rect.left, y: rect.bottom };
};

/**
 * Browsers draw the text of a box on whole units of the box, which can be several pixels on a zoomed page.
 * Put the first baseline on a whole unit and keep the rest of the distance in the transform.
 */
const putBaselineOnWholeUnit = (fo, baseline) => {
  const screen = fo.getScreenCTM();
  if (!screen || !(screen.a * screen.d - screen.b * screen.c)) return;
  const y = new DOMPoint(baseline.x, baseline.y).matrixTransform(screen.inverse()).y;
  const rest = y - Math.round(y);
  if (Math.abs(rest) < 0.01) return;
  fo.setAttribute('y', Number(((parseFloat(fo.getAttribute('y')) || 0) - rest).toFixed(3)));
  const { a, b, c, d, e, f } = readElementMatrix(fo).translate(0, rest);
  fo.setAttribute('transform', `matrix(${[a, b, c, d, e, f].map((n) => Number(n.toFixed(6))).join(' ')})`);
};

/** True when the browser breaks the text into exactly these lines. */
const hasLines = (div, lines) => {
  const spots = []; // the letters, without spaces
  const walker = document.createTreeWalker(div, 4 /* SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let i = 0; i < node.length; i++) if (/\S/.test(node.data[i])) spots.push([node, i]);
  }
  const middle = ([node, i]) => {
    const range = document.createRange();
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const r = range.getBoundingClientRect();
    return new DOMPoint(r.left + r.width / 2, r.top + r.height / 2).matrixTransform(toBox).y;
  };
  const toBox = div.parentElement.getScreenCTM().inverse();
  const half = parseFloat(window.getComputedStyle(div).fontSize) / 2;
  let at = 0;
  let lastY = -Infinity;
  return lines.every((line) => {
    const count = line.replace(/\s/g, '').length;
    if (!count) return true;
    if (!spots[at + count - 1]) return false;
    const start = middle(spots[at]);
    const end = middle(spots[at + count - 1]);
    const fits = Math.abs(end - start) < half && start - lastY > half;
    at += count;
    lastY = end;
    return fits;
  });
};

/** Width that gives a justified text the same line breaks as in the design. */
const fitJustifiedBox = (fo, div, { width, lines }) => {
  const steps = [0.0005, 0.003, 0.006, 0.01, -0.004, 0.015, 0.02, -0.01, 0.03];
  const best = steps.find((step) => {
    fo.setAttribute('width', width * (1 + step));
    return hasLines(div, lines);
  });
  fo.setAttribute('width', Number((width * (1 + (best ?? steps[0]))).toFixed(3)));
  const size = measureText(div, false);
  if (size) fo.setAttribute('height', size.height);
};

/**
 * Swap an SVG <text> on the page for an editable text box. The letters stay exactly where they were
 * and the box hugs them. Returns the box.
 */
export const replaceTextWithBox = (el) => {
  const before = el.isConnected ? svgTextStart(el) : null;
  const fo = convertTextToForeignObject(el);
  if (!fo) return null;
  el.replaceWith(fo);
  const div = fo.firstElementChild;
  if (fo.__flow && fo.isConnected) fitJustifiedBox(fo, div, fo.__flow);
  const size = fo.isConnected && !fo.__flow ? measureText(div, true) : null;
  if (size) {
    const minSide = minTextBoxSide(div);
    // Wrapping boxes get a little room: their lines must not break on a device that draws the font wider
    const room = fo.getAttribute('data-sizing-mode') === 'auto-width' ? 0 : minSide / 10;
    fo.setAttribute('width', Math.max(size.width + room, minSide));
    fo.setAttribute('height', Math.max(size.height, minSide));
  }
  const after = before && boxTextStart(div);
  if (after) {
    shiftBoxOnScreen(fo, before.x - after.x, before.y - after.y);
    putBaselineOnWholeUnit(fo, before);
  }
  return fo;
};
