// background.js — service worker.
//
// Acts as the message bridge so the popup never has to import api_key.js.
// Content scripts read chrome.storage directly; storage change events
// propagate to them automatically via `UnifiedCaptchaStorage.onChange`.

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

    case 'clear_settings': {
      chrome.storage.local.remove(UnifiedCaptchaStorage.STORAGE_KEY, () => sendResponse({ ok: true }));
      return true;
    }

    case 'probe_servers': {
      const settings = msg.settings || {};
      UnifiedCaptchaClient.probeAll(settings)
        .then((results) => sendResponse({ ok: true, results }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    default:
      return false;
  }
});

console.debug('[unified-captcha] background service worker loaded');
