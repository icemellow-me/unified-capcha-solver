// api_key.js — namespace for the unified captcha plugin
// Owns persistent settings (gateway URL + key, per-solver toggles).

const UnifiedCaptchaStorage = (() => {
  const STORAGE_KEY = 'unified_captcha_settings_v1';

  const DEFAULTS = Object.freeze({
    gatewayBaseUrl: 'http://172.17.0.2:8888',
    gatewayApiKey: '',
    enabledSolvers: {
      recaptcha: true,
      turnstile: true,
    },
    autoSolve: true,
    pollIntervalMs: 3000,
    maxPollAttempts: 40,
  });

  function get(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.get(keys || STORAGE_KEY, (out) => {
        if (keys !== undefined && !Array.isArray(keys)) {
          resolve(out[STORAGE_KEY]);
          return;
        }
        resolve(out);
      });
    });
  }

  function set(partial) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(STORAGE_KEY, (current) => {
        const merged = { ...(current[STORAGE_KEY] || {}), ...partial };
        chrome.storage.local.set({ [STORAGE_KEY]: merged }, () => {
          if (chrome.runtime.lastError) {
            reject(chrome.runtime.lastError);
          } else {
            resolve(merged);
          }
        });
      });
    });
  }

  function clear() {
    return new Promise((resolve) => {
      chrome.storage.local.remove(STORAGE_KEY, resolve);
    });
  }

  return {
    STORAGE_KEY,
    DEFAULTS,
    get,
    set,
    clear,
  };
})();

// Self test / sanity log (visible in service worker console only)
if (typeof self !== 'undefined' && self.console) {
  console.debug('[UnifiedCaptchaStorage] loaded');
}
