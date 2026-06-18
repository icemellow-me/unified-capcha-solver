// recaptcha.js — solve Google reCAPTCHA v2.
//
// method=userrecaptcha, googlekey=<sitekey>, pageurl=<url>
//
// Token surfaces:
//   <textarea id="g-recaptcha-response">  (most forms rely on this)
//   data-callback="onCaptchaSolved"      (we also call window[cb](token))

(function () {
  async function trySolve(settings) {
    if (!settings || !settings.enabledSolvers || !settings.enabledSolvers.recaptcha) {
      return null;
    }

    const anchor = UnifiedCaptchaDetector.findAnchor('recaptcha');
    if (!anchor) return null;
    // no sitekey found; ask user to wait for the iframe to load
    if (!anchor.sitekey) {
      console.info('[unified-captcha] recaptcha: widget found but sitekey not yet visible — will retry on next tick');
      return null;
    }

    console.info('[unified-captcha] recaptcha: submitting', {
      sitekey: anchor.sitekey.slice(0, 8) + '…',
      pageurl: anchor.pageurl,
    });

    let result;
    try {
      result = await UnifiedCaptchaClient.solve(
        'userrecaptcha',
        { googlekey: anchor.sitekey, pageurl: anchor.pageurl },
        settings,
      );
    } catch (e) {
      console.warn('[unified-captcha] recaptcha: solve failed', e.message || e);
      return null;
    }

    const token = result.token;
    if (!token) return null;

    // 1) Inject into the standard textarea most forms rely on.
    let textarea =
      document.querySelector('#g-recaptcha-response') ||
      document.querySelector('textarea[name="g-recaptcha-response"]');
    if (!textarea) {
      textarea = document.createElement('textarea');
      textarea.name = 'g-recaptcha-response';
      textarea.id = 'g-recaptcha-response';
      textarea.style.display = 'none';
      document.body.appendChild(textarea);
    }
    textarea.value = token;

    // 2) Fire explicit callback if provided.
    if (anchor.callback) {
      try { window[anchor.callback](token); } catch (e) { console.warn(e); }
    }
    // 3) Bubble a 'change' so React / Vue / Angular forms re-read.
    try { textarea.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}

    console.info('[unified-captcha] recaptcha: solved ✓');
    return { token, serverBase: result.serverBase };
  }

  if (typeof window !== 'undefined') {
    window.UnifiedCaptchaRecaptcha = { trySolve };
  }
})();
