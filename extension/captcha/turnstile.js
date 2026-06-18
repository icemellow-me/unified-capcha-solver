// turnstile.js — solve Cloudflare Turnstile.
//
// method=turnstile, sitekey=<key>, pageurl=<url>
//
// Token surfaces:
//   <input name="cf-turnstile-response">
//   <textarea name="cf-turnstile-response">
//   data-callback="cfCallback" — we call window[cb](token)

(function () {
  async function trySolve(settings) {
    if (!settings || !settings.enabledSolvers || !settings.enabledSolvers.turnstile) {
      return null;
    }

    const anchor = UnifiedCaptchaDetector.findAnchor('turnstile');
    if (!anchor) return null;
    if (!anchor.sitekey) {
      console.info('[unified-captcha] turnstile: widget found but sitekey not yet readable — waiting for next tick');
      return null;
    }

    console.info('[unified-captcha] turnstile: submitting', {
      sitekey: anchor.sitekey.slice(0, 8) + '…',
      pageurl: anchor.pageurl,
    });

    let result;
    try {
      result = await UnifiedCaptchaClient.solve(
        'turnstile',
        { sitekey: anchor.sitekey, pageurl: anchor.pageurl },
        settings,
      );
    } catch (e) {
      console.warn('[unified-captcha] turnstile: solve failed', e.message || e);
      return null;
    }

    const token = result.token;
    if (!token) return null;

    let input =
      document.querySelector('input[name="cf-turnstile-response"]') ||
      document.querySelector('textarea[name="cf-turnstile-response"]');
    if (!input) {
      input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'cf-turnstile-response';
      document.body.appendChild(input);
    }
    input.value = token;

    if (anchor.callback) {
      try { window[anchor.callback](token); } catch (e) { console.warn(e); }
    }
    try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}

    console.info('[unified-captcha] turnstile: solved ✓');
    return { token, serverBase: result.serverBase };
  }

  if (typeof window !== 'undefined') {
    window.UnifiedCaptchaTurnstile = { trySolve };
  }
})();
