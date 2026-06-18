// api_client.js — talks to the unified gateway's 2captcha-compatible endpoints.
// Supports both `recaptcha` and `turnstile` solver paths.

const UnifiedCaptchaClient = (() => {
  // Default gateway URL; production code reads from UnifiedCaptchaStorage.
  const DEFAULT_BASE = 'http://172.17.0.2:8888';

  /**
   * Submit a captcha to a specific solver.
   * @param {string} solver - "recaptcha" or "turnstile"
   * @param {object} params - 2captcha-style form params (key, method, googlekey|sitekey, pageurl, ...)
   * @param {object} settings - { gatewayBaseUrl, gatewayApiKey }
   */
  async function submit(solver, params, settings) {
    const base = (settings && settings.gatewayBaseUrl) || DEFAULT_BASE;
    const gwKey = (settings && settings.gatewayApiKey) || '';
    if (!gwKey) throw new Error('Missing gateway API key — open extension popup.');

    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(params || {})) {
      if (v !== undefined && v !== null) form.set(k, String(v));
    }

    const url = `${base.replace(/\/$/, '')}/${solver}/in.php?key=${encodeURIComponent(gwKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const text = await res.text();
    if (!text.startsWith('OK|')) {
      throw new Error(`Submit failed: ${res.status} ${text}`);
    }
    return text.slice(3); // strip "OK|"
  }

  /**
   * Poll the result endpoint until the solver returns a token, fails, or we time out.
   * Returns a { token } object on success.
   */
  async function poll(solver, taskId, settings) {
    const base = (settings && settings.gatewayBaseUrl) || DEFAULT_BASE;
    const gwKey = (settings && settings.gatewayApiKey) || '';
    const interval = (settings && settings.pollIntervalMs) || 3000;
    const maxAttempts = (settings && settings.maxPollAttempts) || 40;

    const url = (taskIdArg) =>
      `${base.replace(/\/$/, '')}/${solver}/res.php?key=${encodeURIComponent(gwKey)}&action=get&id=${encodeURIComponent(taskIdArg)}`;

    for (let i = 0; i < maxAttempts; i++) {
      const res = await fetch(url(taskId));
      const text = (await res.text()).trim();
      if (text.startsWith('OK|')) {
        return { token: text.slice(3) };
      }
      if (text.includes('ERROR_')) {
        throw new Error(text);
      }
      // CAPCHA_NOT_READY → wait and retry
      await new Promise((r) => setTimeout(r, interval));
    }
    throw new Error('Poll timed out');
  }

  /** Convenience wrapper: submit + poll. */
  async function solve(solver, params, settings) {
    const taskId = await submit(solver, params, settings);
    return await poll(solver, taskId, settings);
  }

  return { submit, poll, solve };
})();
