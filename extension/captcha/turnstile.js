// turnstile.js — solve Cloudflare Turnstile via the unified gateway.
//
// Strategy:
//   1. Find the `.cf-turnstile` (or any [data-sitekey]) widget.
//   2. Extract sitekey + pageurl.
//   3. Submit via UnifiedCaptchaClient.solve('turnstile', ...).
//   4. Inject the token into the page via the standard input/textarea.

(function () {
  async function trySolve(settings) {
    if (!settings || !settings.enabledSolvers || !settings.enabledSolvers.turnstile) {
      return null;
    }

    const widget = document.querySelector('.cf-turnstile, [data-sitekey]');
    if (!widget) return null;
    const sitekey = widget.getAttribute('data-sitekey');
    if (!sitekey) return null;
    const pageurl = window.location.href;

    console.info('[unified-captcha] turnstile: submitting', { sitekey, pageurl });

    const result = await UnifiedCaptchaClient.solve(
      'turnstile',
      {
        method: 'turnstile',
        sitekey,
        pageurl,
        json: 0,
      },
      settings
    );

    const tokenValue = result.token;

    // Turnstile token surfaces are typically:
    //   <input name="cf-turnstile-response">
    //   inputs under the widget with that name
    //   window.turnstile.getResponse() reads from these
    let input =
      document.querySelector('input[name="cf-turnstile-response"]') ||
      widget.querySelector('input[name="cf-turnstile-response"]') ||
      document.querySelector('textarea[name="cf-turnstile-response"]');

    if (!input) {
      input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'cf-turnstile-response';
      (widget.parentNode || document.body).appendChild(input);
    }
    input.value = tokenValue;

    // Fire widget callback if present
    const cbName = widget.getAttribute('data-callback');
    if (cbName && typeof window[cbName] === 'function') {
      try { window[cbName](tokenValue); } catch (e) { console.warn(e); }
    } else if (typeof window['turnstile'] !== 'undefined' && window.turnstile) {
      // Try imperative API as last resort (no-op for older widgets)
      try { window.turnstile.execute(widget, { token: tokenValue }); } catch (e) {}
    }
    try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
    console.info('[unified-captcha] turnstile: solved');
    return result;
  }

  if (typeof window !== 'undefined') {
    window.UnifiedCaptchaTurnstile = { trySolve };
  }
})();
