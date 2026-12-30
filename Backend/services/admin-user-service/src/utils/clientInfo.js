const net = require('net');
const { resolveClientIp } = require('../../../../shared/utils/attemptLimiter');

const LOCAL_IP = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;
const isLocalIp = (ip) => !ip || LOCAL_IP.test(String(ip).replace(/^::ffff:/i, '').trim());

const resolveEffectiveIp = (req) => {
  const direct = resolveClientIp(req).replace(/^::ffff:/i, '').trim();
  if (!isLocalIp(direct)) return direct;
  const clientIp = String(req.headers?.['x-client-ip'] || '').replace(/^::ffff:/i, '').trim();
  if (clientIp && net.isIP(clientIp) && !isLocalIp(clientIp)) {
    return clientIp;
  }
  return direct;
};
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });

const countryName = (code) => {
  try {
    return /^(XX|T1)$/i.test(code) ? '' : countryNames.of(code.toUpperCase());
  } catch {
    return '';
  }
};

// The location list takes a lot of memory, so it is loaded only when Cloudflare gives no country
let geoip;
const lookupCountry = (ip) => {
  try {
    if (geoip === undefined) geoip = require('geoip-lite');
  } catch {
    geoip = null;
  }
  return geoip?.lookup(ip)?.country || '';
};

/** Where an address is. The city is shown only when Cloudflare knows it: local lists are often wrong. */
const describeLocation = (req, ip) => {
  if (LOCAL_IP.test(ip)) return 'Local Network';
  const country = countryName(String(req.headers['cf-ipcountry'] || lookupCountry(ip)));
  const city = String(req.headers['cf-ipcity'] || '').trim().slice(0, 60);
  return [city, country].filter(Boolean).join(', ') || 'Unknown Location';
};

// The first match counts: an iPhone also says "Mac OS X", and Edge and Opera also say "Chrome"
const SYSTEMS = [
  [/iphone|ipod/, 'iOS'], [/ipad/, 'iPadOS'], [/windows/, 'Windows'], [/macintosh|mac os x/, 'macOS'],
  [/android/, 'Android'], [/cros/, 'ChromeOS'], [/linux/, 'Linux']
];
const BROWSERS = [
  [/edg(e|a|ios)?\//, 'Edge'], [/opr\/|opera/, 'Opera'], [/samsungbrowser/, 'Samsung Internet'],
  [/firefox|fxios/, 'Firefox'], [/chrome|crios/, 'Chrome'], [/safari/, 'Safari']
];
const firstMatch = (list, text, fallback) => list.find(([pattern]) => pattern.test(text))?.[1] || fallback;

/** Browser, system and location details saved with each sign-in record */
const describeClient = (req) => {
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 512);
  const ua = userAgent.toLowerCase();
  const ipAddress = resolveEffectiveIp(req);
  const isTablet = /ipad|tablet|android(?!.*mobile)/.test(ua);
  return {
    ipAddress,
    userAgent,
    browser: firstMatch(BROWSERS, ua, 'Unknown Browser'),
    operatingSystem: firstMatch(SYSTEMS, ua, 'Unknown OS'),
    deviceType: isTablet ? 'tablet' : /mobile|iphone|ipod/.test(ua) ? 'mobile' : 'desktop',
    location: describeLocation(req, ipAddress)
  };
};

module.exports = { describeClient, describeLocation, countryName, isLocalIp, resolveEffectiveIp };
