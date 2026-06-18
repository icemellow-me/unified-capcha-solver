// popup.js — multi-server config dialog.
//
// Lets the user:
//   - Add / remove any number of solver server base URLs
//   - Enter one API key (shared across all servers)
//   - Toggle which captcha kinds to auto-solve
//   - "Probe servers" — health-check every URL concurrently
//   - Save / Reset

(() => {
  const els = {
    serversBox:   document.getElementById('server-list'),
    newServer:    document.getElementById('new-server'),
    addServer:    document.getElementById('add-server'),
    apiKey:       document.getElementById('api-key'),
    toggleKey:    document.getElementById('toggle-key'),
    tRecaptcha:   document.getElementById('toggle-recaptcha'),
    tTurnstile:   document.getElementById('toggle-turnstile'),
    tHcaptcha:    document.getElementById('toggle-hcaptcha'),
    tAuto:        document.getElementById('toggle-auto'),
    probe:        document.getElementById('probe'),
    probeOutput:  document.getElementById('probe-output'),
    pill:         document.getElementById('health-pill'),
    save:         document.getElementById('save'),
    reset:        document.getElementById('reset'),
    status:       document.getElementById('status'),
  };

  let model = {
    servers: [],
    apiKey: '',
    enabledSolvers: { recaptcha: true, turnstile: true, hcaptcha: true },
    autoSolve: true,
  };

  function setStatus(msg, mode = 'info') {
    els.status.textContent = msg;
    els.status.style.color = mode === 'error' ? '#ff7d7d' : '#8a8a98';
  }

  function setPill(text, lvl) {
    els.pill.textContent = '• ' + text;
    els.pill.className = '';
    if (lvl) els.pill.classList.add(lvl);
  }

  function renderServers() {
    els.serversBox.innerHTML = '';
    model.servers.forEach((srv, i) => {
      const li = document.createElement('li');
      const url = document.createElement('span');
      url.className = 'url';
      url.textContent = srv.url;
      const healthSpan = document.createElement('span');
      if (srv.lastCheck === undefined)        { healthSpan.textContent = ''; }
      else if (srv.lastCheck === true)        { healthSpan.textContent = ' ● online'; healthSpan.className = 'up'; }
      else                                    { healthSpan.textContent = ' ● failed'; healthSpan.className = 'down'; }
      const rm = document.createElement('button');
      rm.textContent = '✕';
      rm.title = 'Remove';
      rm.addEventListener('click', () => { model.servers.splice(i, 1); renderServers(); });

      li.appendChild(url);
      if (srv.lastCheck || srv.lastCheck === false) li.appendChild(healthSpan);
      li.appendChild(rm);
      els.serversBox.appendChild(li);
    });
  }

  function load() {
    chrome.runtime.sendMessage({ type: 'get_settings' }, (settings) => {
      if (settings) model = settings;
      els.apiKey.value       = model.apiKey || '';
      els.tRecaptcha.checked = !!(model.enabledSolvers && model.enabledSolvers.recaptcha);
      els.tTurnstile.checked = !!(model.enabledSolvers && model.enabledSolvers.turnstile);
      els.tHcaptcha.checked  = !!(model.enabledSolvers && model.enabledSolvers.hcaptcha);
      els.tAuto.checked      = !!model.autoSolve;
      renderServers();
      const configured = (model.apiKey && model.servers && model.servers.length);
      setPill(configured ? 'configured' : 'not configured', configured ? 'warn' : '');
    });
  }

  function save() {
    const value = {
      servers: model.servers.slice(),
      apiKey: els.apiKey.value || '',
      enabledSolvers: {
        recaptcha: els.tRecaptcha.checked,
        turnstile: els.tTurnstile.checked,
        hcaptcha:  els.tHcaptcha.checked,
      },
      autoSolve: els.tAuto.checked,
    };
    chrome.runtime.sendMessage({ type: 'set_settings', value }, () => {
      model = value;
      setStatus('Saved.');
      setPill('configured', 'warn');
      renderServers();
    });
  }

  function reset() {
    chrome.runtime.sendMessage({ type: 'clear_settings' }, () => {
      model = {
        servers: [],
        apiKey: '',
        enabledSolvers: { recaptcha: true, turnstile: true, hcaptcha: true },
        autoSolve: true,
      };
      els.apiKey.value = '';
      els.tRecaptcha.checked = true;
      els.tTurnstile.checked = true;
      els.tHcaptcha.checked  = true;
      els.tAuto.checked      = true;
      renderServers();
      setStatus('Reset.');
      setPill('not configured');
    });
  }

  function addServer() {
    const u = (els.newServer.value || '').trim();
    if (!u) return;
    if (model.servers.some((s) => s.url === u)) {
      setStatus('Server already in list.', 'error');
      return;
    }
    if (!/^https?:\/\//i.test(u)) {
      setStatus('URL must start with http:// or https://', 'error');
      return;
    }
    model.servers.push({ url: u });
    els.newServer.value = '';
    renderServers();
  }

  async function probe() {
    if (!model.servers.length) {
      setStatus('Add a server first.', 'error');
      return;
    }
    setPill('probing…', 'warn');
    els.probeOutput.textContent = 'Probing ' + model.servers.length + ' server(s)…';

    const settings = {
      servers: model.servers,
      apiKey: els.apiKey.value || '',
    };
    const res = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'probe_servers', settings }, (r) => resolve(r));
    });
    if (!res || !res.ok) {
      els.probeOutput.textContent = 'Probe error: ' + (res && res.error || 'unknown');
      setPill('probe error', 'error');
      return;
    }
    const lines = [];
    let allOk = true, anyOk = false;
    model.servers = model.servers.map((s) => {
      const r = res.results[s.url] || { ok: false, body: 'no response' };
      if (r.ok) anyOk = true; else allOk = false;
      lines.push(`${s.url}\n      ${r.ok ? 'OK' : 'FAIL'}  ${(r.body || r.error || '').slice(0, 90)}`);
      return { ...s, lastCheck: r.ok };
    });
    els.probeOutput.textContent = lines.join('\n');
    renderServers();
    setPill(allOk ? 'all healthy' : (anyOk ? 'partial' : 'unreachable'),
            allOk ? 'ok' : (anyOk ? 'warn' : 'error'));
  }

  els.save.addEventListener('click', save);
  els.reset.addEventListener('click', reset);
  els.probe.addEventListener('click', probe);
  els.addServer.addEventListener('click', addServer);
  els.newServer.addEventListener('keydown', (e) => { if (e.key === 'Enter') addServer(); });
  els.toggleKey.addEventListener('click', () => {
    els.apiKey.type = els.apiKey.type === 'password' ? 'text' : 'password';
  });

  document.addEventListener('DOMContentLoaded', load);
  load();
})();
