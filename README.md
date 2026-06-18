# Unified Captcha Plugin

A **plugin** (Chrome extension + Python gateway) that sits in front of two standalone
captcha solver servers — [**recaptcha-v2-solver**](https://github.com/icemellow-me/recaptcha-v2-solver)
and [**turnstile-solver**](https://github.com/icemellow-me/turnstile-solver) —
and lets you solve both from a single, unified interface.

> **Not a fork.** This is a third repo that **talks to** the other two. They remain
> independent. No code is shared; all coupling happens over HTTP, at a single
> gateway port (`8888`).

---

## Architecture

```
┌──────────────────────┐
│  Chrome Extension    │
│  (MV3 content script +│◄── auth key in chrome.storage
│   popup UI)          │
└──────┬─── HTTP ──────┘
       │
       ▼
┌──────────────────────┐
│  Unified Gateway     │  ◄── THIS REPO (gateway/ folder)
│  FastAPI port 8888   │
│  /recaptcha/*        │  forwards to upstream recaptcha solver
│  /turnstile/*        │  forwards to upstream turnstile solver
│  /health             │  probes both upstreams
└──────┬───────────────┘
       │
       ├── http://172.17.0.2:8866  (recaptcha-v2-solver)
       └── http://172.17.0.2:8877  (turnstile-solver)
```

Both upstream servers run their own browser/Playwright/ONNX pipeline and are
maintained in their own repos. The gateway's only job is authentication,
routing, and aggregated health.

---

## What It Solves

| Captcha | Solver | Method |
|---|---|---|
| **reCAPTCHA v2** (3×3 + 4×4)  | `recaptcha-v2-solver` | AI-based (ONNX models) |
| **Cloudflare Turnstile** (interactive + managed)  | `turnstile-solver` | Stealth Playwright |
| **Cloudflare JS Challenge** ("Just a moment…")  | `turnstile-solver` | Stealth Playwright |

---

## Repo Layout

```
unified-captcha-plugin/
├── README.md                  # this file
├── .env.example               # copy → .env and edit
├── .gitignore                 # never commits .env or secrets
├── docker-compose.yml         # gateway service only
├── install.sh                 # full setup script
├── gateway/                   # Python FastAPI gateway
│   ├── server.py              # routes + auth
│   ├── solver_registry.py     # route table
│   ├── health.py              # aggregated /health
│   ├── config.py              # env-var loader
│   ├── Dockerfile
│   └── requirements.txt
├── extension/                 # Chrome extension (MV3)
│   ├── manifest.json
│   ├── background.js          # service worker
│   ├── popup.html / popup.js / popup.css
│   ├── lib/
│   │   ├── api_client.js      # gateway HTTP client
│   │   └── api_key.js         # chrome.storage namespace
│   ├── captcha/
│   │   ├── detect.js          # auto-detect challenge
│   │   ├── recaptcha.js       # solve reCAPTCHA v2
│   │   └── turnstile.js       # solve Turnstile
│   └── icons/                 # 16/32/48/128 PNGs
└── scripts/
    ├── gen_icons.py           # regenerate icon stubs
    ├── verify_install.sh      # post-install health check
    └── publish_to_github.sh   # push helper
```

---

## Quick Start

### 1. Start the upstream solvers first
This repo does NOT start them. Make sure both are running:

```bash
# On your Hermes / EC2 host
cd /opt/recaptcha-v2-solver
python3 solver-server.py --api-key "$YOUR_KEY" --port 8866 &

cd /opt/turnstile-solver
python3 solver-server.py --api-key "$YOUR_KEY" --port 8877 &

# Verify
curl http://127.0.0.1:8866/health   # → "ok"
curl http://127.0.0.1:8877/health   # → "ok"
```

### 2. Install the unified gateway
```bash
git clone https://github.com/icemellow-me/unified-captcha-plugin /opt/unified-captcha-plugin
cd /opt/unified-captcha-plugin
cp .env.example .env
# edit .env and set:
#   GATEWAY_API_KEY=...        # any string the extension will send
#   RECAPTCHA_UPSTREAM_KEY=... # the real solver's --api-key value
#   TURNSTILE_UPSTREAM_KEY=... # the real solver's --api-key value
docker compose up -d --build
```

### 3. Verify
```bash
bash scripts/verify_install.sh
```

### 4. Install the Chrome extension
1. Open `chrome://extensions`
2. Toggle **Developer mode** ON (top right)
3. Click **Load unpacked**
4. Select `/opt/unified-captcha-plugin/extension`
5. Click the extension's toolbar icon → popup opens
6. In the popup set:
   - **Gateway URL:** `http://<host>:8888`
   - **Gateway API Key:** the `GATEWAY_API_KEY` you put in `.env`
7. Toggle **Auto-solve on detection** ON (optional)

The extension now injects tokens automatically on any site using
reCAPTCHA v2 or Cloudflare Turnstile, **when auto-solve is enabled**.

---

## API Reference

The gateway exposes two policies:
- **Gateway API key** (extension → gateway) — set in `.env` as `GATEWAY_API_KEY`,
  configured in the extension popup.
- **Upstream API keys** (gateway → solver servers) — set in `.env` as
  `RECAPTCHA_UPSTREAM_KEY` / `TURNSTILE_UPSTREAM_KEY`. The extension never
  sees these. They're injected server-side when forwarding.

### Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/` | list of registered solvers + their routes |
| `GET` | `/health` | aggregated readiness (probes each `/health` upstream) |
| `POST` | `/<solver>/in.php` | submit captcha (requires `key=` query param = gateway key) |
| `GET`  | `/<solver>/res.php?action=get&id=<task_id>` | poll for solved token |
| `GET` | `/docs` | Swagger UI |

Where `<solver>` is one of: `recaptcha`, `turnstile`.

### Submit a captcha (example)

```bash
curl -X POST "http://127.0.0.1:8888/recaptcha/in.php?key=$GATEWAY_API_KEY" \
  --data-urlencode "method=userrecaptcha" \
  --data-urlencode "googlekey=6Lc...QUES_KEY_HERE" \
  --data-urlencode "pageurl=https://example.com/page" \
  --data-urlencode "json=1"
# → "OK|<task_id>"  (or "OK|<json>" if json=1)

curl "http://127.0.0.1:8888/recaptcha/res.php?key=$GATEWAY_API_KEY&action=get&id=<task_id>"
# → "CAPTCHA_NOT_READY" (poll) → "OK|<recaptcha_token>"
```

### Errors

| HTTP | Body | Meaning |
|---|---|---|
| 503 | `ERROR_GATEWAY_KEY_NOT_CONFIGURED: ...` | `GATEWAY_API_KEY` is still the placeholder default |
| 401 | `ERROR_WRONG_GATEWAY_KEY` | provided `key=` does not match |
| 404 | `ERROR_UNKNOWN_SOLVER: <name>` | name not in registry |
| 502 | `ERROR_GATEWAY_UPSTREAM_UNREACHABLE: ...` | upstream solver not reachable |
| 400 | `ERROR_NO_TASK_ID` | missing `id=` on `/res.php` |

---

## Configuration Reference

`.env` keys (see `.env.example`):

| Name | Default | Purpose |
|---|---|---|
| `GATEWAY_API_KEY` | `set-this-to-strong-secret` | shared secret between the extension and gateway |
| `RECAPTCHA_SOLVER_URL` | `http://172.17.0.2:8866` | upstream reCAPTCHA solver |
| `RECAPTCHA_UPSTREAM_KEY` | (placeholder) | the `--api-key` value of the recaptcha solver |
| `TURNSTILE_SOLVER_URL` | `http://172.17.0.2:8877` | upstream Turnstile solver |
| `TURNSTILE_UPSTREAM_KEY` | (placeholder) | the `--api-key` value of the turnstile solver |
| `GATEWAY_PORT` | `8888` | port the gateway listens on |
| `UPSTREAM_HTTP_TIMEOUT` | `30` | seconds before an upstream call fails |
| `HEALTH_CHECK_TIMEOUT` | `5` | seconds before an upstream `/health` probe fails |

---

## Development

```bash
# Install gateway deps
pip install -r gateway/requirements.txt

# Run the gateway directly (no Docker)
python3 -m gateway.server

# Verify extension syntax (no goodies required, just node)
node -c extension/background.js
node -c extension/popup.js
node -c extension/lib/api_client.js
node -c extension/lib/api_key.js
```

Regenerate icons:
```bash
python3 scripts/gen_icons.py
```

---

## Security Model

- **The extension never sees upstream solver keys.** All upstream auth happens
  inside the gateway, where the `.env` is private.
- **One gateway key (`GATEWAY_API_KEY`) is shared with the extension.** This
  key is stored only in the extension's `chrome.storage.local`, never sent in
  form fields, and can be rotated by editing `.env` and clicking "Save" in
  the popup.
- **Server-side key isolation.** The gateway refuses to start with the
  default placeholder `GATEWAY_API_KEY` (`change-me-...`), returning 503
  on every protected route.
- **CORS is not required** because the extension uses `fetch` (not XHR) and
  Chrome treats extension context as a privileged origin.

---

## License

Same as the repo's existing repos — see `LICENSE`.
