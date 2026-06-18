// recaptcha.js — solveGoogle reCAPTCHA v2 via the unified gateway.
//
// Strategy:
//   1. Find a reCAPTCHA anchor element on the page.
//   2. Extract googlekey + pageurl.
//   3. Submit via `UnifiedCaptchaClient.solve('recaptcha', ...)`.
//   4. Inject the resulting token into the page's `g-recaptcha-response` field,
//      then dispatch the standard callback reload (which forms rely on).

(function () {
  async function trySolve(settings) {
    if (!settings || !settings.enabledSolvers || !settings.enabledSolvers.recaptcha) {
      return null;
    }

    const anchor = document.querySelector(
      '.g-recaptcha[data-sitekey], #rc-imageselect, .g-recaptcha'
    );
    if (!anchor) return null;
    const sitekey = anchor.getAttribute('data-sitekey');
    if (!sitekey) return null;
    const pageurl = window.location.href;

    console.info('[unified-captcha] recaptcha: submitting', { sitekey, pageurl });

    const result = await UnifiedCaptchaClient.solve(
      'recaptcha',
      {
        method: 'userrecaptcha',
        googlekey: sitekey,
        pageurl,
        json: 0,
      },
      settings
    );

    // Inject token: fill the textarea most forms rely on.
    const targetTextarea =
      document.querySelector('#g-recaptcha-response') ||
      document.querySelector('[name="g-recaptcha-response"]') ||
      (function () {
        const ta = document.createElement('textarea');
        ta.name = 'g-recaptcha-response';
        ta.id = 'g-recaptcha-response';
        ta.style.display = 'none';
        (anchor.parentNode || document.body).appendChild(ta);
        return ta;
      })();
    targetTextarea.value = result.token;

    // Fire callback if the site provided one
    const cbName = anchor.getAttribute('data-callback');
    if (cbName && typeof window[cbName] === 'function') {
      try { window[cbName](result.token); } catch (e) { console.warn(e); }
    }
    // Common form-resubmit pattern
    try {
      targetTextarea.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) {}
    console.info('[unified-captcha] recaptcha: solved');
    return result;
  }

  // Public hook used by the auto-solver loop
  if (typeof window !== 'undefined') {
    window.UnifiedCaptchaRecaptcha = { trySolve };
  }
})();
