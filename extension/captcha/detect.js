// detect.js — auto-detect which captcha is on the current page.
// Exposes a single helper `UnifiedCaptchaDetector.identify()` which
// returns one of: 'recaptcha', 'turnstile', or null.
//
// Detection runs at document_idle because reCAPTCHA / Turnstile iframes
// may be injected late and selectors might not exist at document_start.

const UnifiedCaptchaDetector = (() => {
  function identify() {
    // Check in priority order. reCAPTCHA iframes appear on any page even
    // without a Google sitekey visible to us, so we look for the iframe src.
    try {
      // recaptcha v2 — anchor iframe naming pattern
      const rcFrame = document.querySelector(
        'iframe[src*="google.com/recaptcha"], iframe[src*="recaptcha/api"], iframe[src*="recaptcha.net"]'
      );
      if (rcFrame) return 'recaptcha';

      // recaptcha also has the g-recaptcha class
      const rcDiv = document.querySelector(
        '.g-recaptcha, [data-sitekey][data-sitekey]:not([data-sitekey^="0x"]), #rc-imageselect'
      );
      if (rcDiv) return 'recaptcha';

      // Turnstile — widget container
      const tsWidget = document.querySelector(
        '.cf-turnstile, [data-sitekey][data-sitekey]'
      );
      // Some Turnstile widgets only carry the iframe
      const tsFrame = document.querySelector(
        'iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile.cloudflarestreams.com"]'
      );
      if (tsFrame) return 'turnstile';
      if (tsWidget) {
        // disambiguate: recaptcha ALSO uses [data-sitekey] — check widget class
        if (tsWidget.classList.contains('cf-turnstile') ||
            tsWidget.getAttribute('data-sitekey') && tsWidget.closest('.cf-turnstile')) {
          return 'turnstile';
        }
      }

      // Cloudflare "Just a moment…" / managed challenge (turnstile variant)
      if (document.title && /just a moment|checking your browser/i.test(document.title)) {
        return 'turnstile';
      }
    } catch (e) {
      console.warn('[UnifiedCaptchaDetector] error', e);
    }
    return null;
  }

  return { identify };
})();
