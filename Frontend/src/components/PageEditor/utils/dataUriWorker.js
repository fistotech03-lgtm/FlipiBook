/* eslint-disable no-restricted-globals */
/**
 * Web Worker: decodes data: URIs into raw bytes off the main thread (Phase 7).
 * Input:  { id, dataUri }
 * Output: { id, buffer, mime } (buffer transferred, zero-copy) or { id, error }
 */
const decode = (dataUri) => {
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx === -1) throw new Error('Invalid data URI');
  const header = dataUri.substring(0, commaIdx);
  const mime = header.split(';')[0].replace(/^data:/i, '').trim() || 'image/png';
  let bytes;
  if (/;base64/i.test(header)) {
    const bin = atob(dataUri.substring(commaIdx + 1).replace(/\s+/g, ''));
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } else {
    let text;
    const raw = dataUri.substring(commaIdx + 1);
    try { text = decodeURIComponent(raw); } catch { text = decodeURI(raw); }
    bytes = new TextEncoder().encode(text);
  }
  return { buffer: bytes.buffer, mime };
};

self.onmessage = (e) => {
  const { id, dataUri } = e.data || {};
  try {
    const { buffer, mime } = decode(dataUri);
    self.postMessage({ id, buffer, mime }, [buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
