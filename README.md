# Unified Captcha Plugin

A **standalone Chrome extension** that auto-detects captcha widgets on any
web page, extracts the site-key, sends it to **your server** (the solvers
already running on `23.22.196.74:8855/8867/8878`), polls for the solved
token, and injects it back into the page — automatically.

> **Zero backend.** No gateway, no docker-compose, no proxy. The extension
> talks **directly** to your existing solver servers over a single HTTP
> request per captcha. You enter the server URLs and API key in the
> extension popup once, then it works on every site.

---

## What It Solves

| Captcha                             | Wire method   | Solver port |
|-------------------------------------|---------------|-------------|
| **Google reCAPTCHA v2** (anchor / image / 3×3 + 4×4) | `userrecaptcha` | `8878` |
| **Cloudflare Turnstile** (interactive + managed)   | `turnstile` | `8867` |
| **Cloudflare JS Challenge** ("Just a moment…")     | `turnstile` | `8867` |
| **hCaptcha** (image-based)                          | `hcaptcha`  | `8855` |

The solver URLs and ports are **not** hard-coded anywhere in the code.
You configure them in the extension popup. The default placeholders match
the public deployment at `http://23.22.196.74:`.

---

## Quick Start (User)

1. Open `chrome://extensions`
2. Toggle **Developer mode** ON (top right)
3. Click **Load unpacked** → select this repo's `extension/` folder
4. Click the extension toolbar icon → popup opens
5. Fill in:

   | Field                        | Example                              |
   |------------------------------|--------------------------------------|
   | reCAPTCHA v2 server          | `http://23.22.196.74:8878`           |
   | Turnstile / hCaptcha server  | `http://23.22.196.74:8855`           |
   | API key                      | *(paste your key here)*              |

6. Click **Probe servers** → confirm both respond `OK`
7. Click **Save**
8. Both toggle switches for the captcha types you want solved must be ON
9. Auto-solve is on by default; disable it if you prefer manual triggering

Now visit any page with a supported captcha — the extension detects,
submits, polls, and injects in the background.

---

## How Detection Works

The extension detects + extracts sitekeys CLIENT-SIDE in `captcha/detect.js`:

- **reCAPTCHA v2** — scans for `iframe[src*="recaptcha"]`,
  `iframe[src*="google.com/recaptcha"]`, and the `.g-recaptcha[data-sitekey]`
  attribute. The sitekey also surfaces in many iframe URLs as
  `?k=6Le...` — both paths are searched.
- **Turnstile** — scans `iframe[src*="challenges.cloudflare.com"]` and the
  `.cf-turnstile[data-sitekey]` widget container. Managed challenges
  ("Just a moment…" titles) are also reported as Turnstile.
- **hCaptcha** — looks for `iframe[src*="hcaptcha.com"]` and
  `.h-captcha[data-sitekey]`.

If a site puts a callback name on the widget (`data-callback="…"`),
that callback is fired on the page after the token arrives.

---

## How Solving Works

```
            ┌──────────────────────────┐
            │ Chrome page (any site)   │
            └─────────────┬────────────┘
                          │ auto-detect + extract sitekey
                          ▼
            ┌──────────────────────────┐
            │  Content script          │
            │  (recaptcha.js /         │
            │   turnstile.js)          │
            └─────────────┬────────────┘
                          │ POST /in.php   (key, method, sitekey, pageurl)
                          ▼
            ┌──────────────────────────┐
            │  Your solver (any port)  │
            │  e.g. :8878 / :8855      │
            └─────────────┬────────────┘
                          │   background CDP / Playwright / ONNX
                          ▼
            ┌──────────────────────────┐
            │  Token arrives           │
            └─────────────┬────────────┘
                          │ injected into <textarea name="g-recaptcha-response">
                          ▼
            ┌──────────────────────────┐
            │  Form submits with token │
            └──────────────────────────┘
```

The polling cadence is `3s × 40 attempts = 120s total` by default; both are
editable in the popup's storage schema (advanced).

---

## Project Layout

```
unified-captcha-plugin/
├── README.md                  ← this file
├── LICENSE                    (MIT)
├── .env.example               (only kept for gitignored reference)
├── .gitignore
├── extension/                 ← the ONLY working artifact
│   ├── manifest.json          (MV3, all_urls)
│   ├── background.js          (popup ↔ storage bridge)
│   ├── popup.html / .css / .js
│   ├── lib/
│   │   ├── api_key.js         (chrome.storage namespace)
│   │   └── api_client.js      (POST /in.php + GET /res.php)
│   ├── captcha/
│   │   ├── detect.js          (single source-of-truth sitekey extractor)
│   │   ├── recaptcha.js       (method=userrecaptcha)
│   │   └── turnstile.js       (method=turnstile  — also for hCaptcha)
│   └── icons/                 (4 PNG sizes)
├── gateway/                   ⚠ DEPRECATED — kept only for git history
├── docker-compose.yml         ⚠ DEPRECATED
├── install.sh                 ⚠ DEPRECATED
└── scripts/
    └── gen_icons.py           (regenerate icon stubs)
```

> ℹ The `gateway/`, `docker-compose.yml`, and `install.sh` files at the
> repo root are **deprecated leftovers from v1.0.0**. The current build
> talks directly to your servers with no proxy. They're slated for
> removal in v2.0.0. They do not load at runtime and have no effect.

---

## Security

- The user's API key is stored **only** in `chrome.storage.local` (per-extension,
  scoped to one browser profile) — never broadcast or written to localStorage.
- The extension has no `<all_urls>` *content-host* permissions beyond reading
  sites that actually contain captchas (it just needs `<all_urls>` to run the
  detector script everywhere; it doesn't exfiltrate data, only Fetches to the
  configured server URLs).
- The popup hides the API key behind a `<input type="password">` field with
  a show/hide toggle.

---

## Development / Validation

```bash
# Extension JS lint (one-off — repo has no node deps)
for f in extension/*.js extension/lib/*.js extension/captcha/*.js; do
  node --check "$f" && echo "$f OK"
done

# Manifest JSON validity
python3 -c "import json; json.load(open('extension/manifest.json'))" && echo "manifest OK"
```

Regenerate icon stubs:
```bash
python3 scripts/gen_icons.py
```

---

## Versioning

- **v1.1.0** — *current* — standalone extension, direct solver comms,
  reCAPTCHA v2 + Turnstile + hCaptcha, popup-driven config.
- **v1.0.0** — *deprecated* — pre-standalone version that routed through a
  FastAPI gateway. The gateway files still exist in the repo for history;
  they are not loaded at runtime and are scheduled for removal.

---

## License

MIT — see `LICENSE`.
