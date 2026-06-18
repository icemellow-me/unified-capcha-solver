// dispatcher.js — top-of-frame glue.
//
// Single content-script glue that:
//   1. Reads settings from chrome.storage ONCE on load.
//   2. Watches the DOM with a throttled MutationObserver for late-injected
//      captchas (iframe injected after document_idle).
//   3. On detection, dispatches to the right solver (reCAPTCHA / Turnstile /
//      hCaptcha) and surfaces the result back into the page.
//   4. Re-reads settings whenever chrome.storage changes (e.g. user updated
//      servers or key via the popup).
//
// This script MUST be listed LAST in the manifest's `js` array so all the
// helpers above are already globally defined.

(function () {
  let cached = null;
  let inflight = null;

  function readSettings() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'get_settings' }, (res) => {
        cached = res || {};
        resolve(cached);
      });
    });
  }

  UnifiedCaptchaStorage.onChange((next) => {
    cached = next;
    cached.enabledSolvers = { ...UnifiedCaptchaStorage.DEFAULTS.enabledSolvers, ...(next.enabledSolvers || {}) };
  });

  async function solveAllOnce() {
    if (!cached) await readSettings();
    if (!cached || cached.autoSolve === false) return;
    if (inflight) return inflight; // single-flight per frame

    inflight = (async () => {
      // Order matters: reCAPTCHA first (most common), then Turnstile, then hCaptcha.
      // Each trySolve returns null on "nothing to solve" and exits cleanly.
      let out = null;
      try {
        if (window.UnifiedCaptchaRecaptcha) {
          out = await window.UnifiedCaptchaRecaptcha.trySolve(cached);
        }
        if (!out && window.UnifiedCaptchaTurnstile) {
          out = await window.UnifiedCaptchaTurnstile.trySolve(cached);
        }
        if (!out && window.UnifiedCaptchaHcaptcha) {
          out = await window.UnifiedCaptchaHcaptcha.trySolve(cached);
        }
      } catch (e) {
        console.warn('[unified-captcha] dispatcher:', e);
      } finally {
        inflight = null;
      }
      return out;
    })();
    return inflight;
  }

  // Run once on load; the observer below re-runs when DOM mutates.
  document.addEventListener('DOMContentLoaded', () => {
    solveAllOnce();
  });
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    solveAllOnce();
  }

  // Throttled mutation observer — re-detect when iframes/widgets arrive.
  let timer = null;
  const obs = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      solveAllOnce();
    }, 1500);
  });
  if (document.documentElement) {
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
