// api_key.js — minimal config stored in chrome.storage.local.
//
// User enters 3 servers + the same API key once via the popup. The extension
// then tries each server in order when solving a captcha; whichever responds
// OK first wins. Only `capacaptcha` field carries settings; legacy fields
// (recaptchaServer, turnstileServer) are ignored.
//
// Captcha kinds:
//   recaptcha  → reCAPTCHA v2 widget (method=userrecaptcha, googlekey)
//   turnstile  → Cloudflare Turnstile (method=turnstile, sitekey)
//   hcaptcha   → hCaptcha widget      (method=hcaptcha,   sitekey)
//
// Schema:
const UnifiedCaptchaStorage = (() => {
  const STORAGE_KEY = 'unified_captcha_settings_v1';

  const DEFAULTS = Object.freeze({
    servers: [],                       // [{ url: "http://..." }, ...]
    apiKey: '',
    enabledSolvers: {
      recaptcha: true,
      turnstile: true,
      hcaptcha:   true,
    },
    autoSolve: true,
    pollIntervalMs: 3000,
    maxPollAttempts: 40,
  });

  function resolveServerUrl(kind, settings, indexOffset = 0) {
    const list = settings.servers || [];
    if (!list.length) return '';
    // Map kind → preferred port (best-effort; server still discriminates by method)
    // 8855 = universal, 8866 = reCAPTCHA-ish, 8877 = Turnstile/HCaptcha-ish.
    const portPref = kind === 'recaptcha' ? '8866' : '8867';
    // Prefer the URL whose host:port matches preferred, else fall back to index
    const preferred = list.find((s) => {
      try { return new URL(s.url).port === portPref; } catch (_) { return false; }
    });
    if (preferred) return preferred.url;
    return list[(indexOffset % list.length + list.length) % list.length].url;
  }

  function get() {
    return new Promise((resolve) => {
      chrome.storage.local.get(STORAGE_KEY, (out) => {
        const raw = out[STORAGE_KEY] || {};
        const merged = {
          ...DEFAULTS,
          ...raw,
          enabledSolvers: { ...DEFAULTS.enabledSolvers, ...(raw.enabledSolvers || {}) },
        };
        resolve(merged);
      });
    });
  }

  function set(partial) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(STORAGE_KEY, (current) => {
        const prev = current[STORAGE_KEY] || {};
        const merged = { ...prev, ...partial };
        chrome.storage.local.set({ [STORAGE_KEY]: merged }, () => {
          if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
          resolve(merged);
        });
      });
    });
  }

  function clear() {
    return new Promise((resolve) => chrome.storage.local.remove(STORAGE_KEY, resolve));
  }

  function onChange(callback) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[STORAGE_KEY]) return;
      callback(changes[STORAGE_KEY].newValue || {});
    });
  }

  return { STORAGE_KEY, DEFAULTS, get, set, clear, onChange, resolveServerUrl };
})();
