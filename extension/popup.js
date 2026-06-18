// popup.js — dialog used to enter server URLs + API key once, on first load.
(() => {
  const els = {
    recaptchaUrl: document.getElementById('recaptcha-url'),
    turnstileUrl: document.getElementById('turnstile-url'),
    apiKey:       document.getElementById('api-key'),
    toggleKey:    document.getElementById('toggle-key'),
    tRecaptcha:   document.getElementById('toggle-recaptcha'),
    tTurnstile:   document.getElementById('toggle-turnstile'),
    tAuto:        document.getElementById('toggle-auto'),
    probe:        document.getElementById('probe'),
    probeOutput:  document.getElementById('probe-output'),
    pill:         document.getElementById('health-pill'),
    save:         document.getElementById('save'),
    reset:        document.getElementById('reset'),
    status:       document.getElementById('status'),
  };

  function setStatus(msg, mode = 'info') {
    els.status.textContent = msg;
    els.status.style.color = mode === 'error' ? '#ff7d7d' : '#8a8a98';
  }

  function setPill(text, level = 'unknown') {
    els.pill.textContent = '• ' + text;
    els.pill.className = '';
    if (level === 'ok') els.pill.classList.add('ok');
    else if (level === 'warn') els.pill.classList.add('warn');
    else if (level === 'error') els.pill.classList.add('error');
  }

  function load() {
    chrome.runtime.sendMessage({ type: 'get_settings' }, (settings) => {
      const s = settings || {};
      els.recaptchaUrl.value = s.recaptchaServer || '';
      els.turnstileUrl.value = s.turnstileServer || '';
      els.apiKey.value       = s.apiKey || '';
      els.tRecaptcha.checked = !!(s.enabledSolvers && s.enabledSolvers.recaptcha);
      els.tTurnstile.checked = !!(s.enabledSolvers && s.enabledSolvers.turnstile);
      els.tAuto.checked      = !!s.autoSolve;

      const configured = (s.apiKey && (s.recaptchaServer || s.turnstileServer));
      setPill(configured ? 'configured' : 'not configured', configured ? 'warn' : 'unknown');
    });
  }

  function save() {
    const value = {
      recaptchaServer: (els.recaptchaUrl.value || '').trim(),
      turnstileServer: (els.turnstileUrl.value || '').trim(),
      apiKey:          els.apiKey.value || '',
      enabledSolvers: { recaptcha: els.tRecaptcha.checked, turnstile: els.tTurnstile.checked },
      autoSolve:       els.tAuto.checked,
    };
    chrome.runtime.sendMessage({ type: 'set_settings', value }, () => {
      setStatus('Saved.');
      setPill('configured', 'warn');
    });
  }

  function reset() {
    chrome.runtime.sendMessage({ type: 'clear_settings' }, () => {
      setStatus('Reset.');
      load();
    });
  }

  function probe() {
    const settings = {
      recaptchaServer: (els.recaptchaUrl.value || '').trim(),
      turnstileServer: (els.turnstileUrl.value || '').trim(),
      apiKey:          els.apiKey.value || '',
    };
    els.probeOutput.textContent = 'Probing…';
    setPill('probing…', 'warn');

    chrome.runtime.sendMessage({ type: 'probe_servers', settings }, (res) => {
      if (!res || !res.ok) {
        els.probeOutput.textContent = 'Error: ' + (res && res.error || 'unknown');
        setPill('probe error', 'error');
        return;
      }
      const lines = [];
      let allOk = true, anyOk = false;
      for (const [name, r] of Object.entries(res.results)) {
        const status = r.ok ? 'OK' : 'FAIL';
        if (r.ok) anyOk = true; else allOk = false;
        const detail = r.body || r.error || '';
        lines.push(`${name.padEnd(10)} ${status}  ${detail.slice(0, 80)}`);
      }
      els.probeOutput.textContent = lines.join('\n');
      setPill(allOk ? 'all healthy' : (anyOk ? 'partial' : 'unreachable'),
              allOk ? 'ok' : (anyOk ? 'warn' : 'error'));
    });
  }

  function toggleKey() {
    if (els.apiKey.type === 'password') {
      els.apiKey.type = 'text';
    } else {
      els.apiKey.type = 'password';
    }
  }

  els.save.addEventListener('click', save);
  els.reset.addEventListener('click', reset);
  els.probe.addEventListener('click', probe);
  els.toggleKey.addEventListener('click', toggleKey);

  document.addEventListener('DOMContentLoaded', load);
  load();
})();
