// turnstile.js + hCaptcha support.
//
// Detection  : UnifiedCaptchaDetector.findAnchor('turnstile' | 'hcaptcha')
// Mode       : method=turnstile  (2captcha wire — same for both Cloudflare
//              Turnstile and hCaptcha, the upstream solver discriminates by
//              the sitekey it receives)

(function () {
  async function trySolve(settings, kind /* 'turnstile' | 'hcaptcha' */) {
    if (!settings || !settings.enabledSolvers || !settings.enabledSolvers.turnstile) {
      return null;
    }
    const anchor = UnifiedCaptchaDetector.findAnchor(kind);
    if (!anchor) return null;

    console.info('[unified-captcha] ' + kind + ': submitting', {
      sitekey: anchor.sitekey,
      pageurl: anchor.pageurl,
    });

    let result;
    try {
      result = await UnifiedCaptchaClient.solve(
        'turnstile',
        {
          method: 'turnstile',
          sitekey: anchor.sitekey,
          pageurl: anchor.pageurl,
        },
        settings,
      );
    } catch (e) {
      console.warn('[unified-captcha] ' + kind + ': solve failed', e);
      return null;
    }

    const token = result.token;
    if (!token) return null;

    // 1) Inject into the standard input/textarea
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

    // 2) Fire the explicit widget callback if provided
    if (anchor.callback) {
      try { window[anchor.callback](token); } catch (e) { console.warn(e); }
    }

    // 3) Bubble a 'change' event
    try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}

    console.info('[unified-captcha] ' + kind + ': solved ✓');
    return { token };
  }

  /** Auto-detect & dispatch — called by background / content-script glue. */
  async function trySolveAny(settings) {
    const r1 = await trySolve(settings, 'turnstile');
    if (r1) return r1;
    return await trySolve(settings, 'hcaptcha');
  }

  if (typeof window !== 'undefined') {
    window.UnifiedCaptchaTurnstile = { trySolve, trySolveAny };
  }
})();
