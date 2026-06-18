// api_key.js — minimal config the extension needs.
//
// Everything is entered by the user once via the popup and stored in
// chrome.storage.local.  No hard-coded URLs, no hidden settings.
//
//   settings = {
//     recaptchaServer:  string  // e.g. "http://your-host:8866"
//     turnstileServer:  string  // e.g. "http://your-host:8877"
//     apiKey:           string  // the secret token the user got from the server
//     enabledSolvers:   { recaptcha: bool, turnstile: bool }
//     autoSolve:        bool    // automatically trigger solve on detection
//     pollIntervalMs:   int     // gap between /res.php polls
//     maxPollAttempts:  int     // give up after this many polls
//   }

const UnifiedCaptchaStorage = (() => {
  const STORAGE_KEY = 'unified_captcha_settings_v1';

  const DEFAULTS = Object.freeze({
    recaptchaServer: '',
    turnstileServer: '',
    apiKey: '',
    enabledSolvers: { recaptcha: true, turnstile: true },
    autoSolve: true,
    pollIntervalMs: 3000,
    maxPollAttempts: 40,
  });

  function get() {
    return new Promise((resolve) => {
      chrome.storage.local.get(STORAGE_KEY, (out) => {
        const raw = out[STORAGE_KEY] || {};
        // shallow-merge so newer fields default safely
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
    return new Promise((resolve) => {
      chrome.storage.local.remove(STORAGE_KEY, resolve);
    });
  }

  function onChange(callback) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[STORAGE_KEY]) return;
      callback(changes[STORAGE_KEY].newValue || {});
    });
  }

  return { STORAGE_KEY, DEFAULTS, get, set, clear, onChange };
})();
