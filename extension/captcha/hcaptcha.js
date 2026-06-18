// hcaptcha.js — solve hCaptcha.
//
// method=hcaptcha, sitekey=<key>, pageurl=<url>
//
// Token surfaces:
//   <textarea name="h-captcha-response">
//   <iframe name="hcaptcha-widget-id">  (we read iframe if needed)
//   data-callback="hcaptchaCallback" — we call window[cb](token)

(function () {
  async function trySolve(settings) {
    if (!settings || !settings.enabledSolvers || !settings.enabledSolvers.hcaptcha) {
      return null;
    }

    const anchor = UnifiedCaptchaDetector.findAnchor('hcaptcha');
    if (!anchor) return null;
    if (!anchor.sitekey) {
      console.info('[unified-captcha] hcaptcha: widget found but sitekey not yet readable — waiting for next tick');
      return null;
    }

    console.info('[unified-captcha] hcaptcha: submitting', {
      sitekey: anchor.sitekey.slice(0, 8) + '…',
      pageurl: anchor.pageurl,
    });

    let result;
    try {
      result = await UnifiedCaptchaClient.solve(
        'hcaptcha',
        { sitekey: anchor.sitekey, pageurl: anchor.pageurl },
        settings,
      );
    } catch (e) {
      console.warn('[unified-captcha] hcaptcha: solve failed', e.message || e);
      return null;
    }

    const token = result.token;
    if (!token) return null;

    let ta = document.querySelector('textarea[name="h-captcha-response"]') ||
             document.querySelector('textarea[name="g-recaptcha-response"]'); // fallback for shared implementations
    if (!ta) {
      ta = document.createElement('textarea');
      ta.name = 'h-captcha-response';
      ta.style.display = 'none';
      document.body.appendChild(ta);
    }
    ta.value = token;

    if (anchor.callback) {
      try { window[anchor.callback](token); } catch (e) { console.warn(e); }
    }
    try { ta.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}

    console.info('[unified-captcha] hcaptcha: solved ✓');
    return { token, serverBase: result.serverBase };
  }

  if (typeof window !== 'undefined') {
    window.UnifiedCaptchaHcaptcha = { trySolve };
  }
})();
