// detect.js — auto-detect captcha kind AND extract its sitekey + page URL.
//
// `UnifiedCaptchaDetector.findAny()` walks the page, returns ONE of:
//   { kind: 'recaptcha', sitekey: '6Lc...', pageurl: '...', callback: 'onCaptchaSolved' }
//   { kind: 'turnstile', sitekey: '0x...',  pageurl: '...', callback: 'cfCallback' }
//   { kind: 'hcaptcha',   sitekey: '...',  pageurl: '...', callback: 'hcaptchaCallback' }
//   null
//
// Detection runs at document_idle, but `findAny(reason=observer)` can also be
// called later (e.g. from a MutationObserver).
//
// Extraction strategy:
//   1. Direct DOM:  look for the widget container (`.g-recaptcha[data-sitekey]`,
//                    `.cf-turnstile[data-sitekey]`, `.h-captcha[data-sitekey]`).
//   2. iframe src: pull `k=` / `sitekey=` / `sitekey=` out of the URL.
//   3. URL params: k, sitekey, site-key, recaptcha_sitekey, hcaptcha_sitekey.
//   4. Cross-origin iframe fallback: many providers re-render the sitekey in
//                   the parent container's data-sitekey attr, which (2)+(3)
//                   cover. If still null, return with `sitekey: null` — the
//                   caller can decide to retry / ask the user.

const UnifiedCaptchaDetector = (() => {
  // Whitelist patterns for reCAPTCHA sitekeys: typical 6Le... length.
  const RECAPTCHA_KEY = /^[A-Za-z0-9_-]{30,}$/;
  // Turnstile keys usually start with 0x or contain both x and 4 normal chars.
  const TURNSTILE_KEY = /^[A-Za-z0-9]{16,}$/;
  // hCaptcha is also 6L... but here we accept any 6L-prefixed reCAPTCHA-like key.
  const HCAPTCHA_KEY  = /^.{20,}$/;

  // 1. Direct DOM selectors
  function findWidget(kind) {
    switch (kind) {
      case 'recaptcha':
        return document.querySelector('.g-recaptcha[data-sitekey], #rc-imageselect, [data-sitekey]:not([data-cf-turnstile=""]):not(.cf-turnstile)') ||
               document.querySelector('div[id^="g-recaptcha-"], div.g-recaptcha');
      case 'turnstile':
        return document.querySelector('.cf-turnstile[data-sitekey], .cf-turnstile input[name="cf-turnstile-response"]') ||
               document.querySelector('[data-sitekey]') ||
               null;
      case 'hcaptcha':
        return document.querySelector('.h-captcha[data-sitekey], #hcap-script, [data-hcaptcha-sitekey]');
    }
    return null;
  }

  // 2. Description iframe / icon src inspection
  function findIframeSrc(kind) {
    if (kind === 'recaptcha') {
      const el = document.querySelector('iframe[src*="google.com/recaptcha"], iframe[src*="recaptcha.net"], iframe[title*="reCAPTCHA" i]');
      return el ? el.src : null;
    }
    if (kind === 'turnstile') {
      const el = document.querySelector('iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile.cloudflarestreams.com"]');
      return el ? el.src : null;
    }
    if (kind === 'hcaptcha') {
      const el = document.querySelector('iframe[src*="hcaptcha.com"], iframe[src*="newassets.hcaptcha.com"]');
      return el ? el.src : null;
    }
    return null;
  }

  function extractFromUrl(url, keys /* string[] */) {
    if (!url) return null;
    try {
      const u = new URL(url, location.href);
      for (const k of keys) {
        const v = u.searchParams.get(k);
        if (v) return v;
      }
      // Some servers use hash-based keys like #k=...
      if (u.hash) {
        const h = new URLSearchParams(u.hash.replace(/^#/, ''));
        for (const k of keys) {
          const v = h.get(k);
          if (v) return v;
        }
      }
    } catch (_) {}
    return null;
  }

  function extractSitekey(kind, widget, iframeSrc) {
    if (widget && widget.getAttribute) {
      const ds = widget.getAttribute('data-sitekey') ||
                 widget.getAttribute('data-hcaptcha-sitekey') ||
                 widget.getAttribute('data-recaptcha-sitekey');
      if (ds) return ds;
    }
    // iframe `k=` (recaptcha) or `sitekey=` (turnstile/hcaptcha)
    let keys = [];
    if (kind === 'recaptcha') keys = ['k', 'sitekey'];
    else if (kind === 'turnstile') keys = ['sitekey', 'k'];
    else if (kind === 'hcaptcha') keys = ['sitekey', 'site-key', 'k'];
    const fromIframe = extractFromUrl(iframeSrc, keys);
    if (fromIframe) return fromIframe;
    // URL query itself (some sites use ?k= or ?sitekey= in their URL)
    return extractFromUrl(location.href, keys);
  }

  function callbackName(widget) {
    if (!widget || !widget.getAttribute) return null;
    return (
      widget.getAttribute('data-callback') ||
      widget.getAttribute('data-cf-turnstile-callback') ||
      widget.getAttribute('data-hcaptcha-callback') ||
      null
    );
  }

  function findAnchor(kind) {
    try {
      const widget = findWidget(kind);
      const iframeSrc = findIframeSrc(kind);
      const sitekey = extractSitekey(kind, widget, iframeSrc);
      if (!widget && !iframeSrc && !sitekey) return null;

      // last-ditch: if kind wasn't a match yet but we found a token-shaped
      // string somewhere, accept it
      const cb = callbackName(widget);
      return { kind, sitekey: sitekey || null, pageurl: location.href, callback: cb };
    } catch (e) {
      console.warn('[UnifiedCaptchaDetector]', kind, e);
      return null;
    }
  }

  /** Walks reCAPTCHA → Turnstile → hCaptcha, returns the first anchor found. */
  function findAny() {
    return findAnchor('recaptcha') || findAnchor('turnstile') || findAnchor('hcaptcha');
  }

  /** Probe each kind independently — useful for testing the UI. */
  function findAll() {
    const out = [];
    for (const k of ['recaptcha', 'turnstile', 'hcaptcha']) {
      const a = findAnchor(k);
      if (a) out.push(a);
    }
    return out;
  }

  return { findAnchor, findAny, findAll };
})();
