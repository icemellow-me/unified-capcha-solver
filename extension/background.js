// background.js — service worker.
//
// Responsibilities:
//   - Storage CRUD proxy for content scripts (chrome.storage is available in
//     content script context directly, but we keep this layer for parity
//     with MV3 background-driven messaging if needed later).
//   - Re-broadcast settings changes to all tabs so dynamic pages re-trigger
//     solve attempts when the user flips a toggle in the popup.
//
// This file is intentionally small — heavy lifting lives in the content
// scripts which read storage directly via `UnifiedCaptchaStorage.get()`.

chrome.runtime.onMessage?.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  switch (message.type) {
    case 'get_settings': {
      chrome.storage.local.get(UnifiedCaptchaStorage.STORAGE_KEY, (out) => {
        sendResponse(out[UnifiedCaptchaStorage.STORAGE_KEY] || {});
      });
      return true; // keep message channel open
    }

    case 'set_settings': {
      chrome.storage.local.get(UnifiedCaptchaStorage.STORAGE_KEY, (current) => {
        const merged = { ...(current[UnifiedCaptchaStorage.STORAGE_KEY] || {}), ...message.value };
        chrome.storage.local.set({ [UnifiedCaptchaStorage.STORAGE_KEY]: merged }, () => {
          sendResponse(merged);
        });
      });
      return true;
    }

    case 'probe_health': {
      fetch((message.gatewayBaseUrl || 'http://172.17.0.2:8888') + '/health')
        .then((r) => r.json())
        .then((data) => sendResponse({ ok: true, data }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    default:
      return false;
  }
});

console.debug('[UnifiedCaptcha] background service worker loaded');
