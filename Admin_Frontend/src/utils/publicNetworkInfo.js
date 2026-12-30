// In-memory cache only (never stored in cookies, localStorage, or sessionStorage)
let cachedNetworkInfo = null;
let inFlightNetworkInfoPromise = null;

export const isIPv4 = (ip) => {
  if (!ip || typeof ip !== 'string') return false;
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
};

export const isLocalOrPrivateIp = (ip) => {
  if (!ip) return true;
  const clean = String(ip).replace(/^::ffff:/i, '').trim();
  return (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === 'localhost' ||
    clean === 'unknown' ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80:') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)
  );
};

/**
 * Fetch client's real public routable IPv4 address and approximate location,
 * matching Frontend's deviceUtils behavior.
 */
export const getPublicClientIpAndLocation = async () => {
  if (cachedNetworkInfo?.ip && isIPv4(cachedNetworkInfo.ip)) {
    return cachedNetworkInfo;
  }
  if (inFlightNetworkInfoPromise) {
    return inFlightNetworkInfoPromise;
  }

  inFlightNetworkInfoPromise = (async () => {
    let detectedIpv4 = null;
    let detectedLocation = '';

    // 1. Primary Provider: api4.ipify.org (strictly IPv4-only)
    try {
      const res = await fetch('https://api4.ipify.org?format=json', { signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        const data = await res.json();
        if (data.ip && isIPv4(data.ip)) {
          detectedIpv4 = String(data.ip).trim();
        }
      }
    } catch {}

    // 2. Secondary Provider: ipv4.icanhazip.com
    if (!detectedIpv4) {
      try {
        const res = await fetch('https://ipv4.icanhazip.com', { signal: AbortSignal.timeout(2000) });
        if (res.ok) {
          const text = (await res.text()).trim();
          if (isIPv4(text)) detectedIpv4 = text;
        }
      } catch {}
    }

    // 3. Fallback Provider: v4.ident.me
    if (!detectedIpv4) {
      try {
        const res = await fetch('https://v4.ident.me', { signal: AbortSignal.timeout(2000) });
        if (res.ok) {
          const text = (await res.text()).trim();
          if (isIPv4(text)) detectedIpv4 = text;
        }
      } catch {}
    }

    // 4. Fallback Provider: ipapi.co
    if (!detectedIpv4) {
      try {
        const res = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(2000) });
        if (res.ok) {
          const data = await res.json();
          if (data.ip && isIPv4(data.ip) && !data.error) {
            detectedIpv4 = String(data.ip).trim();
            if (data.city && (data.country_name || data.country)) {
              detectedLocation = `${data.city}, ${data.country_name || data.country}`;
            }
          }
        }
      } catch {}
    }

    if (detectedIpv4) {
      if (!detectedLocation) {
        try {
          const res = await fetch(`https://ipapi.co/${detectedIpv4}/json/`, { signal: AbortSignal.timeout(1500) });
          if (res.ok) {
            const geo = await res.json();
            if (geo.city && (geo.country_name || geo.country)) {
              detectedLocation = `${geo.city}, ${geo.country_name || geo.country}`;
            } else if (geo.city) {
              detectedLocation = geo.city;
            } else if (geo.country_name || geo.country) {
              detectedLocation = geo.country_name || geo.country;
            }
          }
        } catch {}
      }

      const info = {
        ip: detectedIpv4,
        location: detectedLocation || 'Unknown Location',
      };
      cachedNetworkInfo = info;
      return info;
    }

    return null;
  })().finally(() => {
    inFlightNetworkInfoPromise = null;
  });

  return inFlightNetworkInfoPromise;
};
