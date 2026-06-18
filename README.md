# Unified Captcha Plugin

A **Chrome extension** that talks directly to your captcha solver servers —
no gateway, no proxies, nothing in between. It auto-detects reCAPTCHA v2,
Cloudflare Turnstile, and hCaptcha widgets, extracts the sitekey, and posts
it to whichever of your servers responds first. Solved tokens are injected
back into the page so forms auto-submit.

> **Pure user-config plugin.** No backend shipped here. You enter your server
> URLs and API key once in the popup. The extension remembers them in
> `chrome.storage.local`.

---

## What it solves

| Captcha                     | Detected via                   | Server method |
|-----------------------------|--------------------------------|---------------|
| **reCAPTCHA v2**            | `.g-recaptcha[data-sitekey]`, `iframe[src*="recaptcha"]` | `userrecaptcha` + `googlekey` |
| **Cloudflare Turnstile**    | `.cf-turnstile[data-sitekey]`, `iframe[src*="challenges.cloudflare.com"]` | `turnstile` + `sitekey` |
| **hCaptcha**                | `.h-captcha[data-sitekey]`, `iframe[src*="hcaptcha.com"]` | `hcaptcha` + `sitekey` |

---

## Quick start

1. **Install the extension**
   - Open `chrome://extensions`
   - Toggle **Developer mode** ON (top-right)
   - Click **Load unpacked**
   - Select the `extension/` folder
2. **Click the toolbar icon** to open the popup.
3. **Add servers**: type a URL like `http://your-host:8855` and press **Add**.
   Repeat for each port on which one of your solvers is listening.
4. **Paste your API key**.
5. **Toggle** which captcha kinds to auto-solve (default: all on).
6. (optional) **Probe servers** to confirm `/health` is `200 OK` on each.
7. Visit any site with one of these captchas. The extension auto-detects,
   posts the sitekey to your server, polls the result, and fills the response
   field.

---

## Wire format

Extension → Server, submit:

```
POST /in.php
content-type: application/x-www-form-urlencoded

key=<API_KEY>
method=userrecaptcha | turnstile | hcaptcha
googlekey | sitekey=<SITEKEY>
pageurl=<CURRENT URL>
```

Server → Extension (success): plain text `OK|<task_id>` *(JSON variant accepted too)*.

Extension → Server, poll:

```
GET /res.php?action=get&id=<task_id>&key=<API_KEY>
```

Response: `OK|<token>` to finish, `CAPCHA_NOT_READY` to retry, `ERROR_*` to fail.

---

## Server chain

Servers are tried in **insertion order**. Hard auth errors (wrong key) stop
the chain — there's no point retrying one wrong key against ten boxes.
Network errors fall through to the next server.

The popup shows red / green health dots per server (set by the **Probe** button).

---

## Auto-detection & extraction

`extension/captcha/detect.js` walks the DOM for the captcha kind, then
extracts the sitekey from:

1. The widget container's `data-sitekey` attribute.
2. The captcha iframe's `?k=…` or `?sitekey=…` query string.
3. The page URL's query string (`?k=…`, `?sitekey=…`).
4. The captcha iframe's `k=` / `sitekey=` URL param (reCAPTCHA + Turnstile).

If a captcha is injected after `document_idle` (most frameworks), the global
dispatcher watches the DOM with a throttled `MutationObserver` and re-runs
detection on every change.

---

## Files

```
extension/
├── manifest.json          # MV3, version 1.2.0
├── background.js          # storage bridge for the popup
├── popup.html / popup.css / popup.js
├── lib/
│   ├── api_key.js         # chrome.storage schema
│   └── api_client.js      # submit / poll / probe / solve
├── captcha/
│   ├── detect.js          # kind + sitekey auto-detect
│   ├── recaptcha.js       # handles reCAPTCHA v2
│   ├── turnstile.js       # handles Cloudflare Turnstile
│   ├── hcaptcha.js        # handles hCaptcha
│   └── dispatcher.js      # glue: settings + MutationObserver + dispatch
└── icons/                 # 16/32/48/128 PNGs
```

---

## Storage schema (set by popup)

`chrome.storage.local[ "unified_captcha_settings_v1" ]`:

```json
{
  "apiKey": "your-secret-key",
  "servers": [
    { "url": "http://localhost:8855" },
    { "url": "http://localhost:8866" },
    { "url": "http://localhost:8877" }
  ],
  "enabledSolvers": { "recaptcha": true, "turnstile": true, "hcaptcha": true },
  "autoSolve": true,
  "pollIntervalMs": 3000,
  "maxPollAttempts": 40
}
```

You can inspect/edit it from `chrome://extensions` → service-worker console,
or via:

```js
chrome.storage.local.get('unified_captcha_settings_v1', console.log)
```

---

## Privacy

- No telemetry, no analytics, no remote calls other than the servers you
  configured.
- API key is kept in `chrome.storage.local` (sandboxed, not world-readable).
- No data is sent to any party other than the servers you entered in the popup.

---

## License

MIT — see `LICENSE`.

## Credits

Uses no third-party libraries at runtime. Everything is vanilla JS / DOM.
