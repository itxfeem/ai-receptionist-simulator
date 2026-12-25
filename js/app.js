/* AI Receptionist Simulator — UI layer. All call logic lives in logic.js. */
(function () {
  'use strict';
  var L = window.ReceptionistLogic;
  var $ = function (id) { return document.getElementById(id); };

  var LS = { theme: 'ars-theme', preset: 'ars-preset', business: 'ars-business', calls: 'ars-calls' };

  function lsGet(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      $('save-indicator').textContent = 'Saved locally ✓';
    } catch (e) {
      $('save-indicator').textContent = 'Local save unavailable';
    }
  }

  /* ---------------- State ---------------- */
  var presetId = lsGet(LS.preset, 'dental');
  if (!L.PRESETS[presetId]) presetId = 'dental';
  var business = loadBusiness(presetId);
  var callHistory = lsGet(LS.calls, []);
  if (!Array.isArray(callHistory)) callHistory = [];
  var currentCall = null;
  var currentSaved = false;
  var playTimer = null;
  var stepQueue = [];

  function loadBusiness(id) {
    var saved = lsGet(LS.business, null);
    var base = L.getPreset(id);
    if (saved && saved.id === id) {
      // Merge saved editable fields over the preset (services/faqs stay preset-owned).
      ['businessName', 'phone', 'city', 'hours', 'address'].forEach(function (k) {
        if (typeof saved[k] === 'string') base[k] = saved[k];
      });
    }
    return base;
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  function copyText(text, label) {
    function done() { toast((label || 'Copied') + ' ✓'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* clipboard unavailable */ }
    document.body.removeChild(ta);
  }

  /* ---------------- Theme ---------------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var btn = $('theme-toggle');
    btn.textContent = theme === 'dark' ? '☀️ Light' : '🌙 Dark';
    btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    lsSet(LS.theme, theme);
  }
  var savedTheme = lsGet(LS.theme, null);
  if (savedTheme !== 'dark' && savedTheme !== 'light') {
    savedTheme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  applyTheme(savedTheme);
  $('theme-toggle').addEventListener('click', function () {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });

  /* ---------------- Business / presets ---------------- */
  function renderPresets() {
    var grid = $('preset-grid');
    grid.innerHTML = '';
    L.listPresets().forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'preset-btn';
      b.setAttribute('aria-pressed', p.id === presetId ? 'true' : 'false');
      b.innerHTML = '<span class="preset-icon" aria-hidden="true"></span><strong></strong><small></small>';
      b.querySelector('.preset-icon').textContent = p.icon;
      b.querySelector('strong').textContent = p.label;
      b.querySelector('small').textContent = p.businessName;
      b.addEventListener('click', function () { selectPreset(p.id); });
      grid.appendChild(b);
    });
  }

  function renderBusiness() {
    $('biz-name').value = business.businessName;
    $('biz-phone').value = business.phone;
    $('biz-city').value = business.city;
    $('biz-hours').value = business.hours;
    $('biz-address').value = business.address;
    var list = $('service-list');
    list.innerHTML = '';
    business.services.forEach(function (s) {
      var li = document.createElement('li');
      var name = document.createElement('span');
      name.textContent = s.name + ' · ' + s.duration;
      var price = document.createElement('span');
      price.className = 'price';
      price.textContent = L.formatPrice(s.price);
      li.appendChild(name); li.appendChild(price);
      list.appendChild(li);
    });
    renderValidation();
  }

  function renderValidation() {
    var v = L.validateBusiness(business);
    var box = $('validation-box');
    box.innerHTML = '';
    if (v.valid && v.warnings.length === 0) {
      box.innerHTML = '<p class="ok">✓ Receptionist profile looks complete.</p>';
      return v;
    }
    v.errors.forEach(function (e) {
      var p = document.createElement('p'); p.className = 'err'; p.textContent = '⚠ ' + e; box.appendChild(p);
    });
    v.warnings.forEach(function (w) {
      var p = document.createElement('p'); p.className = 'warn'; p.textContent = '• ' + w; box.appendChild(p);
    });
    return v;
  }

  function selectPreset(id) {
    stopPlayback();
    presetId = id;
    business = L.getPreset(id);
    lsSet(LS.preset, id);
    lsSet(LS.business, business);
    renderPresets();
    renderBusiness();
    startFreeCall();
    toast(business.businessName + ' loaded');
  }

  ['biz-name', 'biz-phone', 'biz-city', 'biz-hours', 'biz-address'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      business.businessName = $('biz-name').value;
      business.phone = $('biz-phone').value;
      business.city = $('biz-city').value;
      business.hours = $('biz-hours').value;
      business.address = $('biz-address').value;
      lsSet(LS.business, business);
      renderValidation();
    });
  });

  /* ---------------- Call simulator ---------------- */
  function renderScenarios() {
    var sel = $('scenario-select');
    sel.innerHTML = '';
    L.SCENARIOS.forEach(function (s) {
      var opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.title + ' — ' + s.caller;
      sel.appendChild(opt);
    });
  }

  function statusLabel(call) {
    if (!call) return 'No call yet';
    return {
      active: '● Call in progress', booked: '✓ Booked', escalated: '🚨 Escalated',
      handoff: '🙋 Human handoff', completed: 'Call ended'
    }[call.status] || call.status;
  }

  function renderCall() {
    var box = $('transcript');
    box.innerHTML = '';
    if (!currentCall) {
      box.innerHTML = '<p class="transcript-empty">Press “Play scenario” or start a free call — the receptionist greets first, just like a real phone call.</p>';
    } else {
      currentCall.transcript.forEach(function (turn) {
        var div = document.createElement('div');
        div.className = 'bubble ' + (turn.speaker === 'ai' ? 'bubble-ai' : 'bubble-caller');
        var who = document.createElement('span');
        who.className = 'who';
        who.textContent = turn.speaker === 'ai' ? '🤖 AI Receptionist' : '📞 Caller';
        div.appendChild(who);
        div.appendChild(document.createTextNode(turn.text));
        if (turn.intent) {
          var tag = document.createElement('span');
          tag.className = 'intent-tag';
          tag.textContent = 'intent: ' + turn.intent;
          div.appendChild(document.createElement('br'));
          div.appendChild(tag);
        }
        box.appendChild(div);
      });
      box.scrollTop = box.scrollHeight;
    }
    var pill = $('call-status');
    pill.textContent = statusLabel(currentCall);
    pill.className = 'status-pill' + (currentCall ? ' status-' + currentCall.status : '');
    $('call-meta').textContent = currentCall
      ? business.businessName + ' · stage: ' + currentCall.stage + ' · language: ' +
        (currentCall.language === 'ur' ? 'Roman Urdu' : 'English')
      : '';
    $('btn-end-call').disabled = !currentCall || currentCall.status !== 'active';
    renderSummary();
  }

  function renderSummary() {
    if (!currentCall) {
      $('score-fill').style.width = '0%';
      $('score-label').textContent = '— / 100';
      $('score-grade').textContent = 'No call';
      $('score-reasons').innerHTML = '';
      return;
    }
    var s = L.summarizeCall(currentCall, business);
    $('score-fill').style.width = s.leadScore + '%';
    $('score-label').textContent = s.leadScore + ' / 100';
    $('score-grade').textContent = s.leadGrade + ' lead';
    var ul = $('score-reasons');
    ul.innerHTML = '';
    s.scoreReasons.forEach(function (r) {
      var li = document.createElement('li');
      li.textContent = '+' + r.points + ' — ' + r.reason;
      ul.appendChild(li);
    });
    $('summary-box').textContent = currentCall.status === 'active'
      ? s.text + '\n(Call still in progress — summary updates live.)'
      : s.text;
  }

  function maybeSaveCall() {
    if (currentCall && currentCall.status !== 'active' && !currentSaved) {
      currentSaved = true;
      currentCall.endedAt = new Date().toISOString();
      callHistory.unshift(JSON.parse(JSON.stringify(currentCall)));
      callHistory = callHistory.slice(0, 100);
      lsSet(LS.calls, callHistory);
      renderAnalytics();
      toast('Call saved to analytics ✓');
    }
  }

  function callerSays(text) {
    $('caller-error').textContent = '';
    if (!currentCall || currentCall.status !== 'active') startFreeCall();
    var v = L.validateBusiness(business);
    if (!v.valid) {
      $('caller-error').textContent = 'Fix the business profile first: ' + v.errors[0];
      return;
    }
    var res = L.processCallerTurn(currentCall, business, text);
    if (res.error) { $('caller-error').textContent = res.error; return; }
    renderCall();
    maybeSaveCall();
  }

  function startFreeCall(language) {
    stopPlayback();
    currentCall = L.startCall(business, { language: language || 'en', now: new Date().toISOString() });
    currentSaved = false;
    stepQueue = [];
    renderCall();
  }

  function loadScenario() {
    var scenario = L.getScenario($('scenario-select').value);
    if (!scenario) return null;
    if (scenario.presetId !== presetId) {
      presetId = scenario.presetId;
      business = loadBusiness(presetId);
      lsSet(LS.preset, presetId);
      renderPresets();
      renderBusiness();
    }
    currentCall = L.startCall(business, { language: scenario.language, now: new Date().toISOString() });
    currentSaved = false;
    stepQueue = scenario.turns.slice();
    renderCall();
    return scenario;
  }

  function stepScenario() {
    // Call already reached an outcome (e.g. emergency) — don't feed it more turns.
    if (currentCall && currentCall.status !== 'active' && stepQueue.length) {
      stepQueue = [];
      return false;
    }
    if (!stepQueue.length) {
      if (!loadScenario()) return false;
    }
    var turn = stepQueue.shift();
    if (turn == null) return false;
    callerSays(turn);
    if (!stepQueue.length && currentCall && currentCall.status === 'active') {
      L.endCall(currentCall, new Date().toISOString());
      renderCall();
      maybeSaveCall();
    }
    return stepQueue.length > 0;
  }

  function stopPlayback() {
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    $('btn-play').textContent = '▶ Play scenario';
  }

  $('btn-play').addEventListener('click', function () {
    if (playTimer) { stopPlayback(); return; }
    loadScenario();
    $('btn-play').textContent = '⏸ Pause';
    playTimer = setInterval(function () {
      if (!stepScenario()) stopPlayback();
    }, 1300);
  });
  $('btn-step').addEventListener('click', function () { stopPlayback(); stepScenario(); });
  $('btn-new-call').addEventListener('click', function () { startFreeCall(); $('caller-input').focus(); });
  $('btn-end-call').addEventListener('click', function () {
    if (!currentCall) return;
    stopPlayback();
    L.endCall(currentCall, new Date().toISOString());
    renderCall();
    maybeSaveCall();
  });

  $('caller-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('caller-input');
    if (!input.value.trim()) {
      $('caller-error').textContent = 'Type something the caller would say first.';
      input.focus();
      return;
    }
    stopPlayback();
    callerSays(input.value);
    input.value = '';
    input.focus();
  });

  document.querySelectorAll('.chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      stopPlayback();
      callerSays(chip.getAttribute('data-say'));
    });
  });

  /* ---------------- Summary actions ---------------- */
  $('btn-copy-summary').addEventListener('click', function () {
    if (!currentCall) { toast('No call to summarise yet'); return; }
    copyText(L.summarizeCall(currentCall, business).text, 'Summary copied');
  });

  $('btn-export').addEventListener('click', function () {
    var calls = callHistory.slice();
    if (currentCall && !currentSaved) calls.unshift(currentCall);
    var payload = L.exportPayload(business, calls, new Date().toISOString());
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'ai-receptionist-export.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
    toast('Export downloaded ✓');
  });

  /* ---------------- Missed-call rescue ---------------- */
  $('rescue-form').addEventListener('submit', function (e) {
    e.preventDefault();
    $('rescue-error').textContent = '';
    var phone = $('rescue-phone').value.trim();
    if (phone && !L.isValidPhone(phone)) {
      $('rescue-error').textContent = 'Caller phone looks invalid — use e.g. 0300 9998887, or leave it empty.';
      return;
    }
    var t = L.rescueTemplates(business, {
      callerName: $('rescue-name').value,
      callerPhone: phone,
      reason: $('rescue-reason').value
    });
    $('rescue-sms').textContent = t.sms;
    $('sms-meta').textContent = '(' + t.charCount + ' chars · ' + t.smsSegments + ' SMS segment' + (t.smsSegments > 1 ? 's' : '') + ')';
    $('rescue-wa-en').textContent = t.whatsappEn;
    $('rescue-wa-ur').textContent = t.whatsappUr;
    var link = $('rescue-wa-link');
    if (t.waLink) { link.href = t.waLink; link.hidden = false; }
    else link.hidden = true;
    $('rescue-output').hidden = false;
  });

  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      copyText($(btn.getAttribute('data-copy')).textContent, 'Template copied');
    });
  });

  /* ---------------- Analytics ---------------- */
  function renderAnalytics() {
    var a = L.analytics(callHistory);
    var stats = [
      [a.totalCalls, 'Calls handled'],
      [a.bookings, 'Bookings (' + a.bookingRate + '%)'],
      [a.escalations, 'Escalations (' + a.escalationRate + '%)'],
      [a.handoffs, 'Human handoffs'],
      [a.avgLeadScore, 'Avg lead score']
    ];
    var grid = $('stat-grid');
    grid.innerHTML = '';
    stats.forEach(function (s) {
      var div = document.createElement('div');
      div.className = 'stat';
      div.innerHTML = '<span class="num"></span><span class="lbl"></span>';
      div.querySelector('.num').textContent = s[0];
      div.querySelector('.lbl').textContent = s[1];
      grid.appendChild(div);
    });

    var bars = $('intent-bars');
    bars.innerHTML = '';
    var intents = Object.keys(a.byIntent).sort(function (x, y) { return a.byIntent[y] - a.byIntent[x]; });
    if (!intents.length) {
      bars.innerHTML = '<p class="muted">No calls yet — play a scenario or load the demo history.</p>';
    } else {
      var max = a.byIntent[intents[0]];
      intents.forEach(function (name) {
        var row = document.createElement('div');
        row.className = 'intent-row';
        var lbl = document.createElement('span'); lbl.textContent = name;
        var track = document.createElement('div'); track.className = 'intent-track';
        var fill = document.createElement('div'); fill.className = 'intent-fill';
        fill.style.width = Math.round((a.byIntent[name] / max) * 100) + '%';
        track.appendChild(fill);
        var num = document.createElement('span'); num.textContent = a.byIntent[name];
        row.appendChild(lbl); row.appendChild(track); row.appendChild(num);
        bars.appendChild(row);
      });
    }

    var list = $('history-list');
    list.innerHTML = '';
    if (!callHistory.length) {
      list.innerHTML = '<li>No saved calls yet.</li>';
    }
    callHistory.slice(0, 8).forEach(function (c) {
      var li = document.createElement('li');
      var left = document.createElement('span');
      left.textContent = (c.businessName || c.presetId) + ' — ' + (c.outcome || c.status) +
        (c.service ? ' · ' + c.service : '') + (c.callerName ? ' · ' + c.callerName : '');
      var right = document.createElement('strong');
      right.textContent = 'Lead ' + L.scoreLead(c).score + '/100';
      li.appendChild(left); li.appendChild(right);
      list.appendChild(li);
    });
  }

  $('btn-seed').addEventListener('click', function () {
    var seeded = L.SCENARIOS.map(function (s) {
      var r = L.runScenario(s.id);
      r.call.endedAt = new Date().toISOString();
      return r.call;
    });
    callHistory = seeded.concat(callHistory).slice(0, 100);
    lsSet(LS.calls, callHistory);
    renderAnalytics();
    toast('Demo history loaded (' + seeded.length + ' calls) ✓');
  });

  $('btn-clear-history').addEventListener('click', function () {
    callHistory = [];
    lsSet(LS.calls, callHistory);
    renderAnalytics();
    toast('History cleared');
  });

  /* ---------------- Init ---------------- */
  renderPresets();
  renderBusiness();
  renderScenarios();
  renderAnalytics();
  startFreeCall();
})();
