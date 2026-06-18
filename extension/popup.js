// popup.js — interact with chrome.storage + background.
(() => {
  const els = {
    gatewayUrl: document.getElementById('gateway-url'),
    gatewayKey: document.getElementById('gateway-key'),
    tRecaptcha: document.getElementById('toggle-recaptcha'),
    tTurnstile: document.getElementById('toggle-turnstile'),
    tAuto: document.getElementById('toggle-auto'),
    probe: document.getElementById('probe-health'),
    health: document.getElementById('health-output'),
    save: document.getElementById('save'),
    reset: document.getElementById('reset'),
    status: document.getElementById('status'),
  };

  function setStatus(msg, mode = 'info') {
    els.status.textContent = msg;
    els.status.style.color = mode === 'error' ? '#ff7d7d' : '#8a8a98';
  }

  function load() {
    chrome.runtime.sendMessage({ type: 'get_settings' }, (settings) => {
      const merged = { ...UnifiedCaptchaStorage.DEFAULTS, ...(settings || {}) };
      els.gatewayUrl.value = merged.gatewayBaseUrl || '';
      els.gatewayKey.value = merged.gatewayApiKey || '';
      els.tRecaptcha.checked = !!merged.enabledSolvers.recaptcha;
      els.tTurnstile.checked = !!merged.enabledSolvers.turnstile;
      els.tAuto.checked = !!merged.autoSolve;
    });
  }

  function save() {
    const value = {
      gatewayBaseUrl: (els.gatewayUrl.value || '').trim() || UnifiedCaptchaStorage.DEFAULTS.gatewayBaseUrl,
      gatewayApiKey: els.gatewayKey.value || '',
      enabledSolvers: {
        recaptcha: els.tRecaptcha.checked,
        turnstile: els.tTurnstile.checked,
      },
      autoSolve: els.tAuto.checked,
    };
    chrome.runtime.sendMessage({ type: 'set_settings', value }, () => {
      setStatus('Saved.');
    });
  }

  function reset() {
    chrome.storage.local.remove(UnifiedCaptchaStorage.STORAGE_KEY, () => {
      setStatus('Reset to defaults.');
      load();
    });
  }

  async function probe() {
    const base = (els.gatewayUrl.value || '').trim() || UnifiedCaptchaStorage.DEFAULTS.gatewayBaseUrl;
    els.health.textContent = `Probing ${base}/health ...`;
    try {
      const r = await fetch(`${base.replace(/\/$/, '')}/health`);
      const t = await r.text();
      els.health.textContent = `${r.status} ${r.statusText}\n${t}`;
    } catch (e) {
      els.health.textContent = `Error: ${e}`;
    }
  }

  els.save.addEventListener('click', save);
  els.reset.addEventListener('click', reset);
  els.probe.addEventListener('click', probe);

  document.addEventListener('DOMContentLoaded', load);
  load();
})();
