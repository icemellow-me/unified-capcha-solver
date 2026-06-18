// recaptcha.js — solve Google reCAPTCHA v2.
//
// Detection  : UnifiedCaptchaDetector.findAnchor('recaptcha')
// Mode       : method=userrecaptcha  (2captcha wire format)
// Submit     : user's `recaptchaServer` (e.g. http://server:8878)
// Token in   : <textarea name="g-recaptcha-response">

(function () {
  /**
   * Try to solve any reCAPTCHA widget on this page.
   * Returns the solved token on success, or null if nothing to solve / disabled.
   */
  async function trySolve(settings) {
    if (!settings || !settings.enabledSolvers || !settings.enabledSolvers.recaptcha) {
      return null;
    }
    const anchor = UnifiedCaptchaDetector.findAnchor('recaptcha');
    if (!anchor) return null;

    console.info('[unified-captcha] recaptcha: submitting', { sitekey: anchor.sitekey, pageurl: anchor.pageurl });

    let result;
    try {
      result = await UnifiedCaptchaClient.solve(
        'recaptcha',
        {
          method: 'userrecaptcha',
          googlekey: anchor.sitekey,
          pageurl: anchor.pageurl,
        },
        settings,
      );
    } catch (e) {
      console.warn('[unified-captcha] recaptcha: solve failed', e);
      return null;
    }

    const token = result.token;
    if (!token) return null;

    // 1) Inject into the standard textarea (most forms rely on this)
    let textarea =
      document.querySelector('#g-recaptcha-response') ||
      document.querySelector('textarea[name="g-recaptcha-response"]');
    if (!textarea) {
      textarea = document.createElement('textarea');
      textarea.name = 'g-recaptcha-response';
      textarea.id = 'g-recaptcha-response';
      textarea.style.display = 'none';
      (anchor.callback ? document.body : document.body).appendChild(textarea);
    }
    textarea.value = token;

    // 2) Fire the explicit callback if the site provided one
    if (anchor.callback) {
      try { window[anchor.callback](token); } catch (e) { console.warn(e); }
    }

    // 3) Bubble a 'change' event so React / Vue forms re-read
    try { textarea.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}

    console.info('[unified-captcha] recaptcha: solved ✓');
    return { token };
  }

  if (typeof window !== 'undefined') {
    window.UnifiedCaptchaRecaptcha = { trySolve };
  }
})();
