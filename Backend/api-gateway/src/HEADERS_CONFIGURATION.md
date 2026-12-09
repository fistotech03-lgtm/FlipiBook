# API Gateway Security Headers & Settings Guide

This document explains every Express security setting and HTTP response header configured at the top of [`server.js`](./server.js#L16-L32), written in plain language with real-time examples from **FlipiBook**.

---

## Quick Summary Table

| # | Setting / Header | Value Used | Main Purpose |
|---|---|---|---|
| 1 | `app.disable('x-powered-by')` | Disabled | Hides that the server runs on Express |
| 2 | `app.set('trust proxy', ...)` | `loopback, linklocal, uniquelocal` | Reads real user IP behind Nginx/Docker/Cloudflare |
| 3 | `X-Content-Type-Options` | `nosniff` | Stops browser from guessing file types (prevents XSS) |
| 4 | `X-Frame-Options` | `SAMEORIGIN` | Stops other websites from embedding your app in an `<iframe>` |
| 5 | `Referrer-Policy` | `strict-origin-when-cross-origin` | Protects private URLs/tokens when user clicks external links |
| 6 | `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Forces browser to always use HTTPS for 1 year |
| 7 | `Cross-Origin-Opener-Policy` | `same-origin-allow-popups` | Isolates browser tab while keeping Google OAuth popups working |
| 8 | `Cross-Origin-Resource-Policy` | `same-site` | Controls which sites can load your images, videos, and 3D assets |
| 9 | `Origin-Agent-Cluster` | `?1` | Gives each origin its own isolated browser process/memory |
| 10 | `X-DNS-Prefetch-Control` | `off` | Stops browser from pre-resolving external domains |
| 11 | `X-Download-Options` | `noopen` | Stops older IE browsers from opening downloads inside site context |
| 12 | `X-Permitted-Cross-Domain-Policies` | `none` | Blocks Flash/PDF cross-domain data-loading policy files |
| 13 | `Permissions-Policy` | `geolocation=(), microphone=(), camera=(self)` | Blocks location & mic; allows camera only on FlipiBook (for AR) |

---

## Detailed Explanation & Real-Time Examples

### 1. `app.disable('x-powered-by')`
- **Meaning:** By default, Express adds an `X-Powered-By: Express` header to every HTTP response. Disabling it removes that header.
- **Why it matters:** Attackers run automated scanners to check what framework a website uses (`Express`, `PHP`, `ASP.NET`) so they can target known vulnerabilities for that framework.
- **Real-Time Example:** When someone opens Chrome DevTools → Network tab on `flipibook.com` and inspects an API response, they won't see `X-Powered-By: Express`, giving attackers less information to fingerprint the backend.

---

### 2. `app.set('trust proxy', 'loopback, linklocal, uniquelocal')`
- **Meaning:** Tells Express to trust `X-Forwarded-*` headers only when the request comes from local/private network proxies (such as Nginx, Traefik/Dokploy, Docker bridge networks, or `127.0.0.1`), and **not** from random external clients.
- **Why it matters:** In production, users don't connect directly to port `8000`—they hit a reverse proxy first. Without `trust proxy`, Express sees every user's IP (`req.ip`) as `127.0.0.1` (the proxy's IP) instead of the real user's IP, and cannot tell if the original request was `https://`.
- **Real-Time Example:** When a user logs into FlipiBook through Nginx/Dokploy, the gateway forwards the user's real IP in `x-client-ip` / `x-real-ip` for rate-limiting, audit logs, and analytics. Because only `loopback, linklocal, uniquelocal` are trusted, an attacker on the internet cannot fake `X-Forwarded-For: 1.2.3.4` directly against the gateway.

---

### 3. `X-Content-Type-Options: nosniff`
- **Meaning:** Forces the browser to strictly trust the `Content-Type` header sent by the server instead of guessing ("MIME sniffing") the file type from its contents.
- **Why it matters:** Prevents **MIME-confusion XSS attacks** where a malicious file looks like an image or text file, but contains JavaScript.
- **Real-Time Example:** Suppose a user uploads a malicious file disguised as `avatar.jpg` or `notes.txt` that actually contains `<script>stealCookies()</script>`. With `nosniff`, if the server serves it as `image/jpeg` or `text/plain`, the browser refuses to execute it as JavaScript.

---

### 4. `X-Frame-Options: SAMEORIGIN`
- **Meaning:** Allows your pages to be loaded inside an `<iframe>` **only** on your own origin (`flipibook.com`), and blocks any external website from embedding your pages.
- **Why it matters:** Protects against **Clickjacking**, where an evil site puts your site inside an invisible `<iframe>` on top of a fake button ("Claim Free Prize!") so the user unknowingly clicks "Delete Flipbook" or "Confirm Payment" on your site.
- **Real-Time Example:**
  - `evil-site.com` tries `<iframe src="https://flipibook.com/settings"></iframe>` → **Blocked** by the browser.
  - `flipibook.com` embeds its own flipbook preview in an `<iframe>` on `flipibook.com` → **Allowed** (`SAMEORIGIN`).

---

### 5. `Referrer-Policy: strict-origin-when-cross-origin`
- **Meaning:** Controls how much of the current page's URL is sent in the `Referer` header when the user clicks a link or loads a resource:
  - **Same origin** (`flipibook.com` → `flipibook.com`): sends the **full URL** (path + query).
  - **Cross origin over HTTPS** (`flipibook.com/editor/book-123?token=abc` → `google.com`): sends **only the origin** (`https://flipibook.com/`), stripping the path and query string.
  - **HTTPS → HTTP downgrade** (`https://flipibook.com` → `http://insecure.com`): sends **nothing**.
- **Real-Time Example:** A user opens a private flipbook link `https://flipibook.com/share/secret-id-999` and clicks an external website link inside that flipbook. The external website only sees `Referer: https://flipibook.com/` and **never** sees `secret-id-999`.

---

### 6. `Strict-Transport-Security: max-age=31536000; includeSubDomains` (HSTS)
- **Meaning:** Tells the browser: *"For the next 1 year (`31536000` seconds), never connect to this domain or any of its subdomains over plain `http://`—automatically upgrade to `https://`."*
- **Why it matters:** Protects against **SSL-stripping** and man-in-the-middle attacks on public Wi-Fi, where an attacker intercepts the initial `http://` request before a server redirect can happen.
- **Real-Time Example:** A user on coffee-shop Wi-Fi types `flipibook.com` (without `https://`). If they visited before, their browser immediately sends `https://flipibook.com` without ever making an unencrypted `http://` request.

---

### 7. `Cross-Origin-Opener-Policy: same-origin-allow-popups` (COOP)
- **Meaning:** Isolates your browser tab's `window` object from other unrelated tabs (so malicious tabs can't access `window.opener`), **while still allowing popups** opened by your site (like OAuth login windows) to communicate back.
- **Why it matters:** Stricter `same-origin` breaks third-party login popups because the popup loses its link (`window.opener`) back to your app.
- **Real-Time Example:** On FlipiBook's login page, clicking **"Continue with Google"** opens a Google OAuth popup window. Because of `same-origin-allow-popups`, Google's popup can safely send the login token back to the FlipiBook tab, while random external tabs opened from links remain isolated.

---

### 8. `Cross-Origin-Resource-Policy: same-site` (CORP)
- **Meaning:** Controls which websites are allowed to load resources (images, videos, 3D models, fonts, API responses) from your server using tags like `<img>`, `<video>`, or `fetch`.
  - `same-origin`: only exact same scheme + host + port.
  - `same-site`: allows the same site and its subdomains (e.g., `app.flipibook.com` loading assets from `api.flipibook.com`, or `localhost:5173` loading from `localhost:8000`).
  - `cross-origin`: allows any external website to embed/load your assets.
- **Real-Time Example:**
  - Your frontend at `testing.flipibook.com` loads `/storage/.../page1.webp` or `/textures/...` from `api.flipibook.com` → **Allowed** (both are `flipibook.com`, i.e., `same-site`).
  - An unrelated site `random-scraper.com` puts `<img src="https://api.flipibook.com/storage/.../page1.webp">` on their page → **Blocked** by the browser.
  > **Note:** If you ever need third-party external websites (outside `*.flipibook.com`) to directly embed FlipiBook `/storage` images or `/uploads` assets, this header would need to be `cross-origin` (either globally or on those static routes).

---

### 9. `Origin-Agent-Cluster: ?1`
- **Meaning:** Asks the browser to place this origin (`https://flipibook.com`) in its own dedicated agent cluster (thread/process isolation), rather than sharing a process with other subdomains or sites.
- **Why it matters:** Reduces side-channel risks (like Spectre-style memory leaks) and improves performance isolation between different subdomains.
- **Real-Time Example:** If a user has `flipibook.com` and another subdomain open at the same time, the browser keeps their JavaScript heaps and event loops separated.

---

### 10. `X-DNS-Prefetch-Control: off`
- **Meaning:** Prevents the browser from silently resolving DNS (domain-to-IP lookups) in the background for every external link on the page before the user actually clicks it.
- **Why it matters:** Improves user privacy (external DNS servers/ISPs don't see which links appear on a private page unless the user actually clicks them) and avoids unnecessary DNS traffic.
- **Real-Time Example:** A FlipiBook page contains 20 external links. With `off`, the browser does not look up all 20 domains until the user clicks one.

---

### 11. `X-Download-Options: noopen`
- **Meaning:** A legacy security header for older Internet Explorer browsers. It hides the **"Open"** button on file download dialogs so users can only **"Save"** the file first.
- **Why it matters:** In older IE versions, clicking "Open" on a downloaded HTML/script file could execute it inside your website's security context.
- **Real-Time Example:** If a legacy browser downloads a user-uploaded document from FlipiBook, it cannot run HTML/scripts directly inside `flipibook.com`'s origin.

---

### 12. `X-Permitted-Cross-Domain-Policies: none`
- **Meaning:** Blocks legacy plugins like Adobe Flash and Adobe Acrobat (PDF) from reading `crossdomain.xml` policy files to make cross-domain requests to your server.
- **Real-Time Example:** Even if an old PDF viewer or Flash client tries to fetch data from your API on behalf of another site, the browser/client is told no cross-domain policy is permitted.

---

### 13. `Permissions-Policy: geolocation=(), microphone=(), camera=(self)`
- **Meaning:** Controls which browser hardware/device APIs the page (and any embedded iframes) can use:
  - `geolocation=()` → **Disabled everywhere** (neither FlipiBook nor iframes can ask for GPS location).
  - `microphone=()` → **Disabled everywhere** (no microphone access).
  - `camera=(self)` → **Allowed only for FlipiBook itself** (`self`), blocked for third-party iframes.
- **Real-Time Example:**
  - FlipiBook's **AR / 3D viewer** needs the device camera on `flipibook.com` → **Works** because `camera=(self)` allows it.
  - A third-party embed or script trying to silently request GPS location or microphone access → **Automatically blocked** by the browser.

---

## How to Verify These Headers Yourself

Run this command while the API Gateway is running locally on port `8000`:

```bash
curl -I http://localhost:8000/health
```

You should see all of these headers in the HTTP response (and **no** `X-Powered-By: Express` header).
