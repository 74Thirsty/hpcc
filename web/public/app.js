(() => {
  'use strict';

  const TOKEN_KEY = 'hpcc.web.ownerToken';
  const terminalStatuses = new Set(['COMPLETED', 'FAILED', 'CANCELLED']);

  const els = {
    authForm: document.getElementById('auth-form'),
    token: document.getElementById('token'),
    disconnect: document.getElementById('disconnect'),
    refresh: document.getElementById('refresh'),
    message: document.getElementById('message'),
    connection: document.getElementById('connection-state'),
    dashboard: document.getElementById('dashboard'),
    summaryCards: document.getElementById('summary-cards'),
    healthChecks: document.getElementById('health-checks'),
    strategyCounts: document.getElementById('strategy-counts'),
    executionCounts: document.getElementById('execution-counts'),
    resourceCounts: document.getElementById('resource-counts'),
    workflowRows: document.getElementById('workflow-rows'),
    sopRows: document.getElementById('sop-rows'),
    commandForm: document.getElementById('command-form'),
    commandResult: document.getElementById('command-result'),
    interventionForm: document.getElementById('intervention-form'),
    interventionResult: document.getElementById('intervention-result'),
  };

  let token = sessionStorage.getItem(TOKEN_KEY) || '';
  let refreshTimer = null;

  function setMessage(text, kind = '') {
    els.message.textContent = text;
    els.message.className = `message${kind ? ` ${kind}` : ''}`;
  }

  function setConnection(label, kind) {
    els.connection.textContent = label;
    els.connection.className = `badge badge-${kind}`;
  }

  function showResult(node, value) {
    node.hidden = false;
    node.textContent = JSON.stringify(value, null, 2);
  }

  function textCell(value) {
    const cell = document.createElement('td');
    cell.textContent = value === null || value === undefined ? 'n/a' : String(value);
    return cell;
  }

  function formatValue(value) {
    if (value === null || value === undefined) return 'n/a';
    if (typeof value === 'boolean') return value ? 'yes' : 'no';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  function renderFacts(target, entries) {
    target.replaceChildren();
    for (const [key, value] of entries) {
      const dt = document.createElement('dt');
      dt.textContent = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
      const dd = document.createElement('dd');
      dd.textContent = formatValue(value);
      target.append(dt, dd);
    }
  }

  function renderCards(snapshot) {
    const catalog = snapshot.health.strategyCatalog;
    const cards = [
      ['Runtime status', snapshot.health.status],
      ['Trading ready', snapshot.health.tradingReady ? 'yes' : 'no'],
      ['Positions', snapshot.health.positions],
      ['Context sources', snapshot.health.contextSources],
      ['Strategies integrated', `${catalog.runtimeIntegratedDetectors}/${catalog.total}`],
      ['SOPs', snapshot.sops.length],
      ['Workflow runs', snapshot.workflows.length],
      ['Workflow persistence', snapshot.execution.workflowPersistence],
    ];
    els.summaryCards.replaceChildren();
    for (const [label, value] of cards) {
      const card = document.createElement('div');
      card.className = 'card';
      const labelNode = document.createElement('div');
      labelNode.className = 'label';
      labelNode.textContent = label;
      const valueNode = document.createElement('div');
      valueNode.className = 'value';
      valueNode.textContent = formatValue(value);
      card.append(labelNode, valueNode);
      els.summaryCards.append(card);
    }
  }

  function renderWorkflows(workflows) {
    els.workflowRows.replaceChildren();
    if (workflows.length === 0) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 7;
      cell.textContent = 'No workflow runs recorded.';
      row.append(cell);
      els.workflowRows.append(row);
      return;
    }
    for (const run of workflows) {
      const row = document.createElement('tr');
      row.append(
        textCell(run.runId),
        textCell(`${run.workflowId} / ${run.sopId}`),
        textCell(run.status),
        textCell(run.priority),
        textCell(`${run.positionId} / ${run.jurisdiction}`),
        textCell(new Date(run.updatedAt).toISOString()),
      );
      const actions = document.createElement('td');
      actions.className = 'actions';
      if (!terminalStatuses.has(run.status)) {
        for (const [label, action, css] of [
          ['Pause', 'PAUSE', 'secondary'],
          ['Resume', 'RESUME', 'secondary'],
          ['Cancel', 'CANCEL', 'danger'],
        ]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = `small ${css}`;
          button.textContent = label;
          button.dataset.intervention = action;
          button.dataset.runId = run.runId;
          button.dataset.jurisdiction = run.jurisdiction;
          actions.append(button, document.createTextNode(' '));
        }
      } else {
        actions.textContent = '—';
      }
      row.append(actions);
      els.workflowRows.append(row);
    }
  }

  function renderSops(sops) {
    els.sopRows.replaceChildren();
    for (const sop of sops) {
      const row = document.createElement('tr');
      row.append(
        textCell(sop.id),
        textCell(sop.action),
        textCell(sop.title),
        textCell(sop.version),
        textCell(sop.workflowId),
        textCell((sop.requiredCapabilities || []).join(', ')),
      );
      els.sopRows.append(row);
    }
  }

  function renderSnapshot(snapshot) {
    const { health, execution, resources, context, sops, workflows } = snapshot;
    renderCards(snapshot);
    renderFacts(els.healthChecks, Object.entries(health.checks));
    renderFacts(els.strategyCounts, Object.entries(health.strategyCatalog));
    renderFacts(els.executionCounts, [
      ['workflowPersistence', execution.workflowPersistence],
      ['sopCount', execution.sopCount],
      ['workflowCount', execution.workflowCount],
      ['ownerCommandsConfigured', execution.ownerCommandsConfigured],
      ['auditEvents', execution.auditEvents],
      ['dispatchAuditEvents', execution.dispatchAuditEvents],
      ['resourceRegistries', execution.resourceRegistries],
    ]);
    renderFacts(els.resourceCounts, [
      ...Object.entries(resources),
      ...Object.entries(context),
    ]);
    renderWorkflows(workflows);
    renderSops(sops);
    els.dashboard.hidden = false;
    setConnection(`Connected · ${health.status}`, health.tradingReady ? 'good' : health.status === 'BLOCKED' ? 'bad' : 'warn');
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(path, { ...options, headers });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const error = new Error((data && data.error) || `request_failed_${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  async function loadState() {
    if (!token) return;
    try {
      const snapshot = await api('/api/state');
      renderSnapshot(snapshot);
      setMessage(`State refreshed at ${new Date(snapshot.generatedAt).toISOString()}.`, 'success');
    } catch (error) {
      if (error.status === 401) {
        setConnection('Authentication denied', 'bad');
        els.dashboard.hidden = true;
        setMessage('Owner authentication was rejected. Verify the bearer token.', 'error');
      } else {
        setConnection('Connection failed', 'bad');
        setMessage(`Unable to load runtime state: ${error.message}`, 'error');
      }
    }
  }

  function startRefresh() {
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      if (token) void loadState();
    }, 15000);
  }

  async function applyIntervention(payload, resultNode) {
    try {
      const result = await api('/api/intervene', { method: 'POST', body: JSON.stringify(payload) });
      showResult(resultNode, result);
      setMessage(`Intervention ${result.intervention} completed.`, 'success');
    } catch (error) {
      showResult(resultNode, error.data || { error: error.message });
      setMessage(`Intervention failed: ${error.message}`, 'error');
    }
    await loadState();
  }

  els.authForm.addEventListener('submit', (event) => {
    event.preventDefault();
    token = els.token.value.trim();
    if (!token) {
      setMessage('Enter an owner bearer token.', 'error');
      return;
    }
    sessionStorage.setItem(TOKEN_KEY, token);
    els.token.value = '';
    setMessage('Authenticating...');
    void loadState().then(startRefresh);
  });

  els.disconnect.addEventListener('click', () => {
    token = '';
    sessionStorage.removeItem(TOKEN_KEY);
    els.dashboard.hidden = true;
    els.token.value = '';
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = null;
    setConnection('Not connected', 'neutral');
    setMessage('Disconnected.');
  });

  els.refresh.addEventListener('click', () => {
    if (!token) {
      setMessage('Connect with an owner token first.', 'error');
      return;
    }
    setMessage('Refreshing...');
    void loadState();
  });

  els.commandForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!token) {
      setMessage('Connect with an owner token first.', 'error');
      return;
    }
    const data = new FormData(els.commandForm);
    const submit = els.commandForm.querySelector('button[type="submit"]');
    const payload = {
      commandId: String(data.get('commandId') || ''),
      action: String(data.get('action') || ''),
      accountId: String(data.get('accountId') || ''),
      instrument: String(data.get('instrument') || ''),
      quantity: Number(data.get('quantity')),
      orderType: String(data.get('orderType') || ''),
      jurisdiction: String(data.get('jurisdiction') || ''),
      submittedAt: Date.now(),
    };
    const limit = String(data.get('limitPrice') || '').trim();
    if (limit) payload.limitPrice = Number(limit);
    submit.disabled = true;
    try {
      const response = await api('/api/owner-command', { method: 'POST', body: JSON.stringify(payload) });
      showResult(els.commandResult, response);
      setMessage(`Owner command ${response.report.status}.`, response.report.status === 'EXECUTED' ? 'success' : 'error');
    } catch (error) {
      showResult(els.commandResult, error.data || { error: error.message });
      setMessage(`Owner command failed: ${error.message}`, 'error');
    } finally {
      submit.disabled = false;
    }
    await loadState();
  });

  els.interventionForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!token) {
      setMessage('Connect with an owner token first.', 'error');
      return;
    }
    const data = new FormData(els.interventionForm);
    const payload = {
      intervention: String(data.get('intervention') || ''),
      jurisdiction: String(data.get('jurisdiction') || ''),
    };
    const runId = String(data.get('runId') || '').trim();
    const reason = String(data.get('reason') || '').trim();
    if (runId) payload.runId = runId;
    if (reason) payload.reason = reason;
    await applyIntervention(payload, els.interventionResult);
  });

  els.workflowRows.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-intervention]');
    if (!button || !token) return;
    button.disabled = true;
    await applyIntervention({
      intervention: button.dataset.intervention,
      runId: button.dataset.runId,
      jurisdiction: button.dataset.jurisdiction,
      reason: `web_owner_intervention:${String(button.dataset.intervention).toLowerCase()}`,
    }, els.interventionResult);
    button.disabled = false;
  });

  if (token) {
    void loadState().then(startRefresh);
  }
})();
