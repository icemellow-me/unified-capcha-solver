// detect.js — inspect the live DOM and decide what captcha (if any) is here.
//
// Returns one of:
//   'recaptcha'  — anchor element + googlekey found
//   'turnstile'  — anchor element + sitekey found
//   'hcaptcha'   — anchor element + sitekey found  (hCaptcha uses same DOM shape as Turnstile
//                   but is served via hcaptcha.com; we disambiguate by hostname)
//   null         — nothing to solve
//
// Exposes:
//   UnifiedCaptchaDetector.identify()        → string | null
//   UnifiedCaptchaDetector.findAnchor(type)  → {sitekey, pageurl, callback} | null

const UnifiedCaptchaDetector = (() => {
  /** True if the URL hostname is hCaptcha (not Cloudflare). */
  function isHcaptchaScope() {
    try {
      const host = (location.hostname || '').toLowerCase();
      return host === 'hcaptcha.com' || host.endsWith('.hcaptcha.com');
    } catch (_) { return false; }
  }

  /**
   * Walk the live DOM for captcha widgets and return the FIRST meaningful
   * {sitekey, pageurl, callback, type} we find.  Heuristics ordered by
   * reliability — iframe src wins when reCAPTCHA is present, otherwise
   * data-sitekey attributes are the canonical source.
   */
  function findAnchor(type) {
    const wantedType = type || null;          // 'recaptcha' | 'turnstile' | 'hcaptcha' | null
    const pageurl = location.href;

    // --- reCAPTCHA ---
    if (!wantedType || wantedType === 'recaptcha') {
      const rcAnchor = document.querySelector(
        '.g-recaptcha[data-sitekey], .rc-anchor[data-sitekey], [data-hcaptcha-widget-id][data-sitekey], #rc-imageselect'
      );
      if (rcAnchor && rcAnchor.getAttribute('data-sitekey')) {
        return {
          type: 'recaptcha',
          sitekey: rcAnchor.getAttribute('data-sitekey'),
          pageurl,
          callback: rcAnchor.getAttribute('data-callback') || null,
        };
      }
      // Most reCAPTCHA iframes carry the googlekey in their src
      const rcFrame = document.querySelector(
        'iframe[src*="google.com/recaptcha"], iframe[src*="recaptcha/api"], iframe[src*="recaptcha.net"]'
      );
      if (rcFrame) {
        try {
          const m = (rcFrame.getAttribute('src') || '').match(/[?&]k=([^&]+)/);
          if (m && m[1]) {
            return { type: 'recaptcha', sitekey: decodeURIComponent(m[1]), pageurl, callback: null };
          }
        } catch (_) { /* ignore */ }
      }
    }

    // --- Turnstile / hCaptcha ---
    if (!wantedType || wantedType === 'turnstile' || wantedType === 'hcaptcha') {
      // 1) Standard widget containers
      const candidates = Array.from(document.querySelectorAll(
        '.cf-turnstile[data-sitekey], [data-sitekey]:not(.g-recaptcha):not(.rc-anchor)'
      ));
      for (const el of candidates) {
        const sitekey = el.getAttribute('data-sitekey');
        if (!sitekey) continue;
        const kind = isHcaptchaScope() ? 'hcaptcha' : 'turnstile';
        return { type: kind, sitekey, pageurl, callback: el.getAttribute('data-callback') || null };
      }
      // 2) iframe fallback for hCaptcha / Turnstile
      const captchaFrame = document.querySelector(
        'iframe[src*="challenges.cloudflare.com"], iframe[src*="hcaptcha.com"]'
      );
      if (captchaFrame) {
        try {
          const src = captchaFrame.getAttribute('src') || '';
          const m = src.match(/[?&]sitekey=([^&]+)/);
          if (m && m[1]) {
            const kind = (src.includes('hcaptcha.com') || isHcaptchaScope()) ? 'hcaptcha' : 'turnstile';
            return { type: kind, sitekey: decodeURIComponent(m[1]), pageurl, callback: null };
          }
        } catch (_) { /* ignore */ }
      }
    }

    return null;
  }

  /** Convenience: just tell me the type of captcha on this page. */
  function identify() {
    const a = findAnchor();
    return a ? a.type : null;
  }

  /** Returns best-guess sitekey for any captcha found, regardless of type. */
  function guessSitekey() {
    return findAnchor();
  }

  return { identify, findAnchor, guessSitekey };
})();
