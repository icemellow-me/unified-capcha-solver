// api_client.js — talks directly to the user's captcha servers (2captcha-style).
//
// Wire format (confirmed via live probes against 23.22.196.74:8855/8867/8878):
//   POST  {server}/in.php   key=APIKEY  method=...  googlekey|sitekey=...  pageurl=...
//   GET   {server}/res.php  ?id=TASK_ID                  (auth via same key=…)
//
// Errors from the three solvers:
//   8855 / 8867 → "ERROR_WRONG_USER_KEY" / "CAPCHA_NOT_READY"
//   8878        → "ERROR_WRONG_KEY"      / "CAPCHA_NOT_READY"

const UnifiedCaptchaClient = (() => {
  /** POST {server}/in.php → returns task_id (plaintext OK|...). */
  async function submit(solver, params, settings) {
    const base =
      solver === 'recaptcha' ? settings.recaptchaServer : settings.turnstileServer;
    if (!base) {
      throw new Error(
        `Missing ${solver} server URL — open the extension popup and set it.`,
      );
    }
    if (!settings.apiKey) {
      throw new Error('Missing API key — open the extension popup and set it.');
    }

    const form = new URLSearchParams();
    // key goes in the FORM BODY (all three of your servers expect that)
    form.set('key', settings.apiKey);
    for (const [k, v] of Object.entries(params || {})) {
      if (v !== undefined && v !== null && v !== '') {
        form.set(k, String(v));
      }
    }

    const url = `${base.replace(/\/+$/, '')}/in.php`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const text = (await res.text()).trim();

    if (text.startsWith('OK|')) return text.slice(3);

    // JSON variant (json=1)
    try {
      const j = JSON.parse(text);
      if (j && j.status === 1 && j.request) return String(j.request);
      if (j && j.status === 0 && j.request) throw new Error(`Server rejected: ${j.request}`);
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error(`Submit failed: ${res.status} ${text}`);
      throw e;
    }
    throw new Error(`Submit failed: ${res.status} ${text}`);
  }

  /** Poll /res.php until token is ready.  Auth via query-param `key=` here. */
  async function poll(solver, taskId, settings) {
    const base =
      solver === 'recaptcha' ? settings.recaptchaServer : settings.turnstileServer;
    const interval = settings.pollIntervalMs || 3000;
    const maxAttempts = settings.maxPollAttempts || 40;
    // 8867 uses ?action=get&id=..., 8878 uses ?id=... and  ?action=get
    // We send both just in case.
    const url =
      `${base.replace(/\/+$/, '')}/res.php?key=${encodeURIComponent(settings.apiKey || '')}` +
      `&action=get&id=${encodeURIComponent(taskId)}`;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const res = await fetch(url, { method: 'GET' });
      const text = (await res.text()).trim();

      // Plaintext 2captcha: "OK|<token>"
      if (text.startsWith('OK|')) return { token: text.slice(3) };

      // JSON variant
      try {
        const j = JSON.parse(text);
        if (j && j.status === 1 && j.request) return { token: j.request };
        if (j && j.status === 0 && j.request) throw new Error(text);
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
      }

      // CAPCHA_NOT_READY → wait & retry
      await new Promise((r) => setTimeout(r, interval));
    }
    throw new Error('Poll timed out');
  }

  /** Convenience: submit + poll. */
  async function solve(solver, params, settings) {
    const taskId = await submit(solver, params, settings);
    return poll(solver, taskId, settings);
  }

  /** Lightweight liveness check (GET /health). */
  async function probe(solver, settings) {
    const base =
      solver === 'recaptcha' ? settings.recaptchaServer : settings.turnstileServer;
    if (!base) return { ok: false, error: 'no URL configured' };
    const url = `${base.replace(/\/+$/, '')}/health`;
    try {
      const res = await fetch(url);
      const text = await res.text();
      return { ok: res.ok, status: res.status, body: text.slice(0, 200) };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }

  return { submit, poll, solve, probe };
})();
