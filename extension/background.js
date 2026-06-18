// background.js — service worker.
//
// Two responsibilities:
//   1. Bridge for the popup to read/write chrome.storage without race conditions.
//   2. When `autoSolve` is on and a content script requests it, kick the
//      solver off in response to tab load events.
//
// Note: in MV3, content scripts can read chrome.storage.local directly —
// we keep this layer for the popup so the popup never has to import api_key.js.

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;

  switch (msg.type) {
    case 'get_settings': {
      chrome.storage.local.get(UnifiedCaptchaStorage.STORAGE_KEY, (out) => {
        const raw = out[UnifiedCaptchaStorage.STORAGE_KEY] || {};
        const merged = {
          ...UnifiedCaptchaStorage.DEFAULTS,
          ...raw,
          enabledSolvers: { ...UnifiedCaptchaStorage.DEFAULTS.enabledSolvers, ...(raw.enabledSolvers || {}) },
        };
        sendResponse(merged);
      });
      return true;
    }

    case 'set_settings': {
      chrome.storage.local.get(UnifiedCaptchaStorage.STORAGE_KEY, (current) => {
        const prev = current[UnifiedCaptchaStorage.STORAGE_KEY] || {};
        const merged = { ...prev, ...(msg.value || {}) };
        chrome.storage.local.set({ [UnifiedCaptchaStorage.STORAGE_KEY]: merged }, () => {
          sendResponse(merged);
        });
      });
      return true;
    }

    case 'probe_servers': {
      const settings = msg.settings || {};
      Promise.all([
        UnifiedCaptchaClient.probe('recaptcha', settings).then((r) => ['recaptcha', r]),
        UnifiedCaptchaClient.probe('turnstile', settings).then((r) => ['turnstile', r]),
      ])
        .then((pairs) => sendResponse({ ok: true, results: Object.fromEntries(pairs) }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    case 'clear_settings': {
      chrome.storage.local.remove(UnifiedCaptchaStorage.STORAGE_KEY, () => {
        sendResponse({ ok: true });
      });
      return true;
    }

    default:
      return false;
  }
});

console.debug('[unified-captcha] background service worker loaded');
