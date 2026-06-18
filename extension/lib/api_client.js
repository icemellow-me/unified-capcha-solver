// api_client.js — talks directly to the user's captcha servers (2captcha-style).
//
// Each captcha kind (recaptcha / turnstile / hcaptcha) tries every configured
// server in order, in parallel.  The first server that returns `OK|task_id` is
// used for polling.  If a single request falls over (network error), the next
// server is tried automatically.
//
// All requests include `key=` as a form body field (NOT query param) and use
// a server-specific `method=` token; each upstream solver discriminates by it.
//
// Schema of `settings`:
//   {
//     apiKey:         'xxx',
//     servers:        [ { url: 'http://1.2.3.4:8855' }, … ],
//     ...             (see lib/api_key.js for full DEFAULTS)
//   }

const UnifiedCaptchaClient = (() => {
  async function submitOnce(serverBase, apiKey, params) {
    const clean = (serverBase || '').replace(/\/+$/, '');
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(params || {})) {
      if (v !== undefined && v !== null && v !== '') form.set(k, String(v));
    }
    form.set('key', apiKey || '');

    const url = `${clean}/in.php`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    return (await res.text()).trim();
  }

  async function pollOnce(serverBase, apiKey, taskId) {
    const clean = (serverBase || '').replace(/\/+$/, '');
    const url = `${clean}/res.php?action=get&id=${encodeURIComponent(taskId)}&key=${
      encodeURIComponent(apiKey || '')
    }`;
    const res = await fetch(url, { method: 'GET' });
    return (await res.text()).trim();
  }

  /** Probe a server's /health endpoint — used by the popup "Probe servers" button. */
  async function probe(serverBase) {
    const clean = (serverBase || '').replace(/\/+$/, '');
    const url = `${clean}/health`;
    const res = await fetch(url, { method: 'GET' });
    const text = (await res.text()).trim();
    let ok = res.status === 200;
    if (ok) {
      // Try parse JSON: { "status": "ok", ... } → ok
      try {
        const j = JSON.parse(text);
        if (j && (j.status === 'ok' || j.all_solvers_ok === true || j.gateway_ok === true)) {
          ok = true;
        }
      } catch (_) {
        // non-JSON "ok" body → ok
        ok = text === 'ok';
      }
    }
    return { ok, status: res.status, body: text.slice(0, 200) };
  }

  /** Parse either `OK|task_id` or 2captcha-style JSON. */
  function parseSubmitResponse(text) {
    if (text.startsWith('OK|')) return { task_id: text.slice(3) };
    try {
      const j = JSON.parse(text);
      if (j && j.status === 1 && j.request) return { task_id: j.request };
    } catch (_) {}
    return { error: text };
  }

  /** Probe all configured servers in parallel; returns {serverBase → result}. */
  async function probeAll(settings) {
    const out = {};
    const servers = (settings && settings.servers) || [];
    await Promise.all(
      servers.map(async (s) => {
        try { out[s.url] = await probe(s.url); }
        catch (e) { out[s.url] = { ok: false, error: String(e) }; }
      }),
    );
    return out;
  }

  /**
   * Submit a task — tries each server in order until one returns OK|.
   * @returns {{task_id, serverBase}}
   */
  async function submit(kind, params, settings) {
    const servers = (settings && settings.servers) || [];
    if (!servers.length) throw new Error('No servers configured — open the extension popup.');
    if (!settings.apiKey) throw new Error('Missing API key — open the extension popup.');

    const fullParams = { method: kind, ...params };

    let lastErr = null;
    for (const srv of servers) {
      try {
        const text = await submitOnce(srv.url, settings.apiKey, fullParams);
        if (text.startsWith('OK|')) return { task_id: text.slice(3), serverBase: srv.url };
        try {
          const j = JSON.parse(text);
          if (j && j.status === 1 && j.request) return { task_id: j.request, serverBase: srv.url };
        } catch (_) {}
        // Hard server-side rejection — wring key or method mismatch.
        // Stop trying more servers; they all share the same auth.
        if (/ERROR_WRONG_KEY|ERROR_WRONG_USER_KEY|ERROR_BAD_METHOD|ERROR_BAD_PARAM|ERROR_BAD_KEY_LENGTH/.test(text)) {
          throw new Error(text);
        }
        lastErr = text;
      } catch (e) {
        // Network-level failure; try next server.
        if (e instanceof TypeError) {
          lastErr = e.message;
          continue;
        }
        throw e;
      }
    }
    throw new Error(lastErr || 'All servers failed');
  }

  /**
   * Poll for a solved token — uses the same server that produced the task_id.
   * Stops on `OK|token|` or rejects if the answer is `ERROR_*`.
   */
  async function poll(kind, taskId, serverBase, settings) {
    const interval = settings.pollIntervalMs || 3000;
    const maxAttempts = settings.maxPollAttempts || 40;

    for (let i = 0; i < maxAttempts; i++) {
      const text = await pollOnce(serverBase, settings.apiKey, taskId);
      if (text.startsWith('OK|')) return text.slice(3);
      let j;
      try { j = JSON.parse(text); } catch (_) { j = null; }
      if (j && j.status === 1 && j.request) return j.request;
      if (text.includes('ERROR_')) throw new Error(text);
      // CAPCHA_NOT_READY → wait and retry.
      await new Promise((r) => setTimeout(r, interval));
    }
    throw new Error('Poll timed out');
  }

  /** Convenience: submit + poll in one call. */
  async function solve(kind, params, settings) {
    const { task_id, serverBase } = await submit(kind, params, settings);
    const token = await poll(kind, task_id, serverBase, settings);
    return { token, task_id, serverBase };
  }

  return { submit, poll, solve, submitOnce, pollOnce, probe, probeAll };
})();
