/**
 * Persistent GLB/3D Model Cache using the browser Cache API.
 * Uses lightweight HTTP revalidation (ETag / Last-Modified / Content-Length)
 * so cached models open fast on refresh without ever serving stale data
 * after updates from another browser or device.
 */

const CACHE_NAME = "flipibook-3d-models-v1";

const isCacheableUrl = (url) => {
  if (!url || typeof url !== "string") return false;
  if (url.startsWith("blob:") || url.startsWith("data:")) return false;
  return /^https?:\/\//i.test(url) || url.startsWith("/");
};

const getValidator = (headers) => {
  if (!headers) return null;
  const etag = headers.get("etag");
  const lastModified = headers.get("last-modified");
  const contentLength = headers.get("content-length");
  if (etag) return `etag:${etag}`;
  if (lastModified) return `lm:${lastModified}|cl:${contentLength || ""}`;
  return null;
};

/**
 * Returns a Blob URL backed by the persistent cache if the server file
 * has not changed, or fetches & caches the fresh file otherwise.
 * Falls back to the original URL on any error.
 */
export async function getCachedModelUrl(rawUrl) {
  if (typeof window === "undefined" || !("caches" in window) || !isCacheableUrl(rawUrl)) {
    return rawUrl;
  }

  try {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(rawUrl);

    if (cached) {
      const cachedValidator = getValidator(cached.headers);
      if (cachedValidator) {
        try {
          const headRes = await fetch(rawUrl, {
            method: "HEAD",
            cache: "no-cache",
            credentials: "include"
          });
          if (headRes.ok) {
            const serverValidator = getValidator(headRes.headers);
            if (serverValidator && serverValidator === cachedValidator) {
              const blob = await cached.blob();
              return URL.createObjectURL(blob);
            }
          }
        } catch {
          // HEAD failed (network/CORS) -> fall through to fresh fetch
        }
      }
    }

    // Cache miss or server file changed (e.g. edited in another browser)
    const freshRes = await fetch(rawUrl, {
      cache: "no-cache",
      credentials: "include"
    });
    if (!freshRes.ok) {
      return rawUrl;
    }

    // Store a clone in the persistent cache
    try {
      await cache.put(rawUrl, freshRes.clone());
    } catch {
      // Storage quota exceeded or opaque response — ignore gracefully
    }

    const blob = await freshRes.blob();
    return URL.createObjectURL(blob);
  } catch {
    return rawUrl;
  }
}

/**
 * Removes a cached model entry so the next load fetches fresh bytes.
 */
export async function invalidateModelCache(rawUrl) {
  if (typeof window === "undefined" || !("caches" in window) || !rawUrl) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.delete(rawUrl);
  } catch {
    // Ignore cache delete errors
  }
}

