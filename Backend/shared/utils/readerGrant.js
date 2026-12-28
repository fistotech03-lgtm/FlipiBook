const crypto = require('node:crypto');
const { getGatewayInternalSecret, useSecureCookies } = require('./securityConfig');

const lifetime = 30 * 60 * 1000;
function bookPath(relative) {
  const path = relative.replace(/^\/?(?:storage|uploads)\//i, '')
    .replace(/^(?:testing|production)\//i, '').replace(/^clientAssets\//i, '')
    .replace(/\/My_Flipbooks\//i, '/books/').replace(/\/My flipibooks\//i, '/default/');
  if (path.split('/').some(p => !p || p.startsWith('.') || /[\\\0]/.test(p))) return null;
  return path;
}

function signature(secret, folder, until) {
  return crypto.createHmac('sha256', secret).update(JSON.stringify(['reader-v1', folder, until])).digest('base64url');
}

function grantReader(req, res, baseUrl, owners) {
  const folder = bookPath(baseUrl.replace(/\/$/, ''));
  if (!folder) return;
  const [owner, books, ...segments] = folder.split('/');
  if (!owners.includes(owner) || books !== 'books' || ![1, 2].includes(segments.length)) return;
  const secret = getGatewayInternalSecret();
  if (!secret) return;
  const until = Date.now() + lifetime;
  const key = crypto.createHash('sha256').update(folder).digest('hex').slice(0, 16);
  res.cookie('fb_reader_' + key, until + '.' + signature(secret, folder, until), {
    path: '/storage', httpOnly: true, sameSite: 'lax', secure: useSecureCookies(req), maxAge: lifetime
  });
}

// Sign only the specific gallery media included in the authorized reader's settings.
// Keep originals and the rest of the owner's gallery private.
function signViewerMedia(settings, owners) {
  const secret = getGatewayInternalSecret();
  if (!secret) return settings;
  const until = Date.now() + lifetime;
  function sign(input) {
    if (Array.isArray(input)) return input.map(sign);
    if (input && typeof input === 'object' && !(input instanceof Date)) {
      return Object.fromEntries(Object.entries(input).map(([k, value]) => [k, sign(value)]));
    }
    if (typeof input !== 'string' || !/^\/(?:storage|uploads)\//.test(input)) return input;
    const [url, hash] = input.split('#', 2);
    let path;
    try { path = bookPath(decodeURIComponent(url.split('?')[0])); } catch { return input; }
    const [owner, area] = path?.split('/') || [];
    if (!owners.includes(owner) || !/^gallery$/i.test(area)) return input;
    const token = until + '.' + signature(secret, 'media:' + path, until);
    return url + (url.includes('?') ? '&' : '?') + 'fb_media=' + token + (hash ? '#' + hash : '');
  }
  return sign(settings);
}

function canRead(req, relative) {
  if (typeof req.query?.fb_media === 'string' && /^[^/]+\/gallery\//i.test(relative)) {
    const [expires, value] = req.query.fb_media.split('.');
    const until = Number(expires);
    const secret = getGatewayInternalSecret();
    if (!secret || !Number.isSafeInteger(until) || until <= Date.now() || !value) return false;
    const expected = Buffer.from(signature(secret, 'media:' + relative, until));
    const actual = Buffer.from(value);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }
  const parts = bookPath(relative)?.split('/');
  if (!parts || parts[1] !== 'books' || !req.headers.cookie) return false;
  const secret = getGatewayInternalSecret();
  if (!secret) return false;
  for (const depth of [3, 4]) {
    if (!['assets', 'pages', 'transparentsheet'].includes(parts[depth]?.toLowerCase())) continue;
    const folder = parts.slice(0, depth).join('/');
    const key = crypto.createHash('sha256').update(folder).digest('hex').slice(0, 16);
    const prefix = 'fb_reader_' + key + '=';
    const cookie = req.headers.cookie.split(/;\s*/).find(c => c.startsWith(prefix));
    if (!cookie) continue;
    const [expires, value] = cookie.slice(prefix.length).split('.');
    const until = Number(expires);
    if (!Number.isSafeInteger(until) || until <= Date.now() || !value) continue;
    const expected = Buffer.from(signature(secret, folder, until));
    const actual = Buffer.from(value);
    if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) return true;
  }
  return false;
}

module.exports = { signViewerMedia, grantReader, canRead, bookPath };
