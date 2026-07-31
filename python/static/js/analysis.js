// ═══ analysis.js — 深度分析（流式 + 结果渲染 + 历史） ═══
import { state } from './state.js';
import { $, escapeHtml, showToast, extractModules } from './utils.js';
import { send, on } from './ws.js';
import { highlightLine, clearAllHighlights, revealLine, getCode } from './editor.js';
import { askAboutFuncAuto, showModuleFuncs } from './ask.js';

var _modeLabels = { review: '代码审查', learn: '自由学习', plan: '思路对比学习' };
export function getCurrentMode() { return $('mode-select').value; }

// ── 触发分析 ─────────────────────────────────────────
var _pendingPlan = null;

export function triggerAnalysis() {
  if (state.analyzing) {
    send({ action: 'cancel' });
    return;
  }
  if (!state.connected) return;
  var code = getCode();
  if (!code.trim()) { showToast('请先输入代码', 'error'); return; }

  var mode = getCurrentMode();

  // 定思路模式:先收集解题思路,再带 intent 发送
  if (mode === 'plan') {
    _pendingPlan = { code: code, mode: mode };
    $('plan-intent-input').value = '';
    $('plan-intent-overlay').classList.remove('hidden');
    setTimeout(function () { $('plan-intent-input').focus(); }, 50);
    return;
  }

  _sendAnalysis(code, mode, undefined);
}

function _sendAnalysis(code, mode, intent) {
  state.analyzing = true;
  state.lastSentId = ++state.requestId;
  state.streamingBuffer = '';
  updateAnalyzeButton();
  clearDeepResults();
  showStreamingIndicator();

  send({ action: 'analyze', request_id: state.lastSentId, code: code, language: $('lang-select').value, mode: mode, intent: intent, file_path: 'editor' });
}

function updateAnalyzeButton() {
  var b = $('analyze-btn');
  b.disabled = state.analyzing;
  b.textContent = state.analyzing ? '⏳ 点击取消' : '🤖 深度分析';
}

// ── 结果区操作 ───────────────────────────────────────
export function clearDeepResults() {
  var o = $('results-output');
  o.innerHTML = '';
  o.classList.add('hidden');
  $('results-placeholder').classList.remove('hidden');
  $('practice-answer-block').classList.add('hidden');
}

function showStreamingIndicator() {
  var o = $('results-output');
  o.innerHTML = '<div class="streaming-indicator">⏳ AI 深度分析中...</div>';
  o.classList.remove('hidden');
  $('results-placeholder').classList.add('hidden');
}

export function ensureOutputShown() {
  $('results-output').classList.remove('hidden');
  $('results-placeholder').classList.add('hidden');
}

function appendStreamText(text) {
  if (text == null) text = '';
  state.streamingBuffer += text;
}

function finishDeepAnalysis() {
  state.analyzing = false;
  updateAnalyzeButton();
  var ind = document.querySelector('.streaming-indicator');
  if (ind) ind.remove();
  ensureOutputShown();

  if (state._pendingFindings && state._pendingFindings.length) {
    renderFindings(state._pendingFindings);
    clearAllHighlights();
    state._pendingFindings.forEach(function (f) { if (f.line != null && f.line > 0) highlightLine(f.line, f.severity); });
  }
  if (state._pendingPlan) renderPlanAlignment(state._pendingPlan);
  if (state._pendingHints && state._pendingHints.length) renderHints(state._pendingHints);
  if (state._pendingSummary) renderSummary(state._pendingSummary);
  renderRawResponse();

  pushHistory({
    time: new Date().toLocaleTimeString(),
    mode: getCurrentMode(),
    findings: state._pendingFindings || [],
    hints: state._pendingHints || [],
    planAlignment: state._pendingPlan || null,
    summary: state._pendingSummary || '',
    intent: state._pendingIntent || null,
    goodPoints: state._pendingGoodPoints || null,
  });

  state._pendingFindings = null;
  state._pendingHints = null;
  state._pendingPlan = null;
  state._pendingSummary = null;
  state._pendingIntent = null;
  state._pendingGoodPoints = null;
  state.streamingBuffer = '';
  renderFuncAndModuleLib();
}

// ── 渲染函数 ─────────────────────────────────────────
function renderFindings(findings) {
  if (!findings.length) return;
  ensureOutputShown();
  var output = $('results-output');
  var container = output.querySelector('.findings-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'findings-container';
    container.innerHTML = '<div class="section-title">🔍 发现问题</div>';
    output.appendChild(container);
  }
  findings.forEach(function (f) {
    var card = document.createElement('div');
    card.className = 'finding-card severity-' + (f.severity || 'info');
    card.innerHTML = '<div class="finding-header"><span class="finding-severity">' + (f.severity || 'info') + '</span><span class="finding-location">' + (f.line ? '第' + f.line + '行' : '') + ' ' + (f.category || '') + '</span></div><div class="finding-message">' + escapeHtml(f.message) + '</div>' + (f.suggestion ? '<div class="finding-suggestion">💡 ' + escapeHtml(f.suggestion) + '</div>' : '');
    card.addEventListener('click', function () { revealLine(f.line); });
    container.appendChild(card);
  });
}

function renderPlanAlignment(data) {
  ensureOutputShown();
  var output = $('results-output');
  var div = document.createElement('div');
  div.className = 'section-block plan-alignment';
  var html = '<div class="section-title">📊 思路 vs 代码对比</div><div class="alignment-scores">';
  html += '<div class="score-badge"><div class="score-number">' + (data.plan ? data.plan.score : '?') + '/10</div><div class="score-label">思路评分</div></div>';
  html += '<div class="score-badge"><div class="score-number">' + (data.implementation ? data.implementation.score : '?') + '/10</div><div class="score-label">实现评分</div></div></div>';
  if (data.plan && data.plan.correct) html += '<div style="color:var(--green);font-size:13px;">✅ 思路正确</div>';
  else if (data.plan && data.plan.issues && data.plan.issues.length) {
    html += '<div class="section-title warning">⚠ 思路问题</div>';
    data.plan.issues.forEach(function (i) { html += '<div class="issue-item">' + escapeHtml(i) + '</div>'; });
  }
  if (data.implementation && data.implementation.gaps && data.implementation.gaps.length) {
    html += '<div class="section-title warning" style="margin-top:8px;">⚡ 实现差异</div>';
    data.implementation.gaps.forEach(function (g) { html += '<div class="gap-item">' + escapeHtml(g) + '</div>'; });
  }
  if (data.implementation && data.implementation.matches_plan) html += '<div style="color:var(--green);font-size:13px;">✅ 代码忠实实现了思路</div>';
  div.innerHTML = html;
  output.appendChild(div);
}

function renderIntent(text) {
  if (!text) return;
  ensureOutputShown();
  var d = document.createElement('div');
  d.className = 'section-block';
  d.innerHTML = '<div class="section-title">🔮 代码意图推测</div><div class="stream-text">' + escapeHtml(text) + '</div>';
  $('results-output').appendChild(d);
}

function renderGoodPoints(items) {
  if (!items || !items.length) return;
  ensureOutputShown();
  var d = document.createElement('div');
  d.className = 'section-block';
  d.innerHTML = '<div class="section-title success">✅ 亮点</div><ul class="good-list">' + items.map(function (i) { return '<li>' + escapeHtml(i) + '</li>'; }).join('') + '</ul>';
  $('results-output').appendChild(d);
}

function renderHints(items) {
  if (!items || !items.length) return;
  ensureOutputShown();
  var d = document.createElement('div');
  d.className = 'section-block hints-block';
  d.innerHTML = '<div class="section-title">📚 学习方向</div><ul class="hint-list">' + items.map(function (h, i) { return '<li><strong>' + (i + 1) + '.</strong> ' + escapeHtml(h) + '</li>'; }).join('') + '</ul>';
  $('results-output').appendChild(d);
}

function renderSummary(text) {
  if (!text) return;
  ensureOutputShown();
  var d = document.createElement('div');
  d.className = 'section-block';
  d.innerHTML = '<div class="section-title">📝 总结</div><div class="stream-text">' + escapeHtml(text) + '</div>';
  $('results-output').appendChild(d);
}

// ── 原始响应折叠（默认隐藏，避免刷出生肉 JSON） ──
export function renderRawResponse() {
  if (!state.streamingBuffer || !state.streamingBuffer.trim()) return;
  if (document.querySelector('.raw-response')) return;
  ensureOutputShown();
  var d = document.createElement('div');
  d.className = 'section-block raw-response';
  d.innerHTML = '<div class="raw-response-toggle">📄 查看原始响应 <span class="raw-caret">▶</span></div>' +
    '<div class="raw-response-body hidden"><pre>' + escapeHtml(state.streamingBuffer) + '</pre></div>';
  d.querySelector('.raw-response-toggle').addEventListener('click', function () {
    var body = d.querySelector('.raw-response-body');
    var collapsed = body.classList.toggle('hidden');
    d.querySelector('.raw-caret').textContent = collapsed ? '▶' : '▼';
  });
  $('results-output').appendChild(d);
}

export function renderErrorPanel(message) {
  ensureOutputShown();
  var d = document.createElement('div');
  d.className = 'section-block error-panel';
  d.innerHTML = '<div class="section-title warning">❌ 分析失败</div><div class="stream-text">' + escapeHtml(message) + '</div>' +
    '<div class="error-actions"><button class="btn-small retry-btn">🔄 重试</button></div>';
  d.querySelector('.retry-btn').addEventListener('click', function () {
    triggerAnalysis();
  });
  $('results-output').appendChild(d);
  renderRawResponse();
}

// ── 函数解析 + 模块库 ─────────────────────────────────
export function renderFuncAndModuleLib() {
  var output = $('results-output');
  if (!output) return;

  // 1. Fetch editor code functions via AST
  var code = state.editor ? state.editor.getValue() : (state.editorFallback ? state.editorFallback.value : '');
  var lang = $('lang-select') ? $('lang-select').value : 'python';
  var fullCode = code || '';
  if (fullCode.trim()) {
    fetch('/ast', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: fullCode, language: lang })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d.ok && d.functions_detail && d.functions_detail.length) {
        renderFuncSection(output, d.functions_detail, fullCode);
      }
      renderModuleSection(output);
    }).catch(function () { renderModuleSection(output); });
  } else {
    renderModuleSection(output);
  }
}

function renderFuncSection(output, funcs, fullCode) {
  var html = '<div class="section-block func-lib"><div class="section-title">🔧 函数解析 <span class="module-count">' + funcs.length + '</span></div><div class="module-lib-body">';
  funcs.forEach(function (f) {
    html += '<div class="module-lib-func" data-name="' + escapeHtml(f.name) + '" data-sig="' + escapeHtml(f.signature || '') + '">';
    html += '<span class="ml-tag">fn</span>';
    html += '<span class="ml-name">' + escapeHtml(f.name) + '</span>';
    html += '</div>';
  });
  html += '</div></div>';
  var wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  output.appendChild(wrapper);
  wrapper.querySelectorAll('.module-lib-func').forEach(function (el) {
    el.addEventListener('click', function () {
      var name = this.dataset.name;
      var q = '分析这段代码中 `' + name + '` 函数的实现逻辑和用途\n\n```\n' + fullCode.substring(0, 1500) + '\n```';
      askAboutFuncAuto({ name: name, signature: this.dataset.sig }, q);
    });
  });
}

function renderModuleSection(output) {
  var text = output.innerText || output.textContent || '';
  var modules = extractModules(text);
  if (!modules.length) return;
  var html = '<div class="section-block module-lib"><div class="section-title">📦 模块库 <span class="module-count">' + modules.length + '</span></div><div class="module-lib-body">';
  modules.forEach(function (m) {
    html += '<div class="module-lib-func" data-name="' + escapeHtml(m.name) + '">';
    html += '<span class="ml-tag">' + escapeHtml(m.lang) + '</span>';
    html += '<span class="ml-name">' + escapeHtml(m.name) + '</span>';
    html += '</div>';
  });
  html += '</div></div>';
  var wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  output.appendChild(wrapper);
  wrapper.querySelectorAll('.module-lib-func').forEach(function (el) {
    el.addEventListener('click', function () {
      var name = this.dataset.name;
      showModuleFuncs(name);
    });
  });
}


// ── 历史记录 ─────────────────────────────────────────
function pushHistory(entry) {
  state.history.unshift(entry);
  if (state.history.length > 3) state.history.length = 3;
  state.historyIdx = -1;
  renderHistoryDots();
}

function renderHistoryDots() {
  $('history-dots').querySelectorAll('.history-dot').forEach(function (dot, i) {
    if (i < state.history.length) {
      dot.style.display = '';
      dot.title = state.history[i].time + ' ' + (state.history[i].mode || '');
      dot.classList.toggle('active', state.historyIdx === -1 ? i === 0 : i === state.historyIdx);
    } else {
      dot.style.display = 'none';
    }
  });
}

function restoreHistory(idx) {
  if (idx >= state.history.length) return;
  state.historyIdx = idx;
  var entry = state.history[idx];
  if (!entry) return;
  renderHistoryDots();
  clearDeepResults();
  ensureOutputShown();
  clearAllHighlights();
  if (entry.findings && entry.findings.length) {
    renderFindings(entry.findings);
    entry.findings.forEach(function (f) { if (f.line) highlightLine(f.line, f.severity); });
  }
  if (entry.hints && entry.hints.length) renderHints(entry.hints);
  if (entry.planAlignment) {
    try { renderPlanAlignment(typeof entry.planAlignment === 'string' ? JSON.parse(entry.planAlignment) : entry.planAlignment); } catch (e) {}
  }
  if (entry.goodPoints && entry.goodPoints.length) renderGoodPoints(entry.goodPoints);
  if (entry.summary) renderSummary(entry.summary);
  if (entry.intent) renderIntent(entry.intent);
}

// ── WS 消息分发 ─────────────────────────────────────
export function init() {
  $('analyze-btn').addEventListener('click', triggerAnalysis);
  $('clear-results-btn').addEventListener('click', function () {
    clearDeepResults();
    clearAllHighlights();
  });

  $('plan-intent-ok').addEventListener('click', function () {
    var intent = ($('plan-intent-input').value || '').trim();
    if (!intent) { showToast('请先描述你的解题思路', 'error'); return; }
    $('plan-intent-overlay').classList.add('hidden');
    if (_pendingPlan) {
      _sendAnalysis(_pendingPlan.code, _pendingPlan.mode, intent);
      _pendingPlan = null;
    }
  });
  $('plan-intent-cancel').addEventListener('click', function () {
    $('plan-intent-overlay').classList.add('hidden');
    _pendingPlan = null;
  });
  $('plan-intent-overlay').addEventListener('click', function (e) {
    if (e.target === $('plan-intent-overlay') || e.target.classList.contains('ask-popup-backdrop')) {
      $('plan-intent-overlay').classList.add('hidden');
      _pendingPlan = null;
    }
  });
  $('plan-intent-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { $('plan-intent-ok').click(); }
  });

  $('results-output').addEventListener('click', function (e) {
    if (e.target.closest('#copy-results-btn')) {
      var text = $('results-output').innerText || '';
      navigator.clipboard.writeText(text).then(function () {
        showToast('结果已复制到剪贴板', 'success');
      });
    }
  });

  $('history-dots').addEventListener('click', function (e) {
    var d = e.target.closest('.history-dot');
    if (d) restoreHistory(parseInt(d.dataset.idx, 10));
  });

  function _isCurrent(msg) {
    return msg.request_id == null || msg.request_id === state.lastSentId;
  }

  on('text', function (msg) { if (_isCurrent(msg)) appendStreamText(msg.content); });
  on('findings', function (msg) { if (_isCurrent(msg)) state._pendingFindings = msg.data; });
  on('plan_alignment', function (msg) { if (_isCurrent(msg)) state._pendingPlan = msg.data; });
  on('intent', function (msg) { if (_isCurrent(msg)) { state._pendingIntent = msg.data; renderIntent(msg.data); } });
  on('good_points', function (msg) { if (_isCurrent(msg)) { state._pendingGoodPoints = msg.data; renderGoodPoints(msg.data); } });
  on('hints', function (msg) { if (_isCurrent(msg)) state._pendingHints = msg.data; });
  on('summary', function (msg) { if (_isCurrent(msg)) state._pendingSummary = msg.data; });
  on('done', function (msg) { if (_isCurrent(msg)) finishDeepAnalysis(); });
  function _clearPending() {
    state._pendingFindings = null;
    state._pendingHints = null;
    state._pendingPlan = null;
    state._pendingSummary = null;
    state._pendingIntent = null;
    state._pendingGoodPoints = null;
  }
  on('cancelled', function (msg) {
    if (!_isCurrent(msg)) return;
    state.analyzing = false;
    updateAnalyzeButton();
    var ind = document.querySelector('.streaming-indicator');
    if (ind) ind.remove();
    state.streamingBuffer = '';
    _clearPending();
  });
  on('error', function (msg) {
    if (msg.source && msg.source !== 'analysis' && msg.source !== 'ws') return;
    if (!_isCurrent(msg)) return;
    state.analyzing = false;
    updateAnalyzeButton();
    var ind = document.querySelector('.streaming-indicator');
    if (ind) ind.remove();
    renderErrorPanel(msg && msg.message ? msg.message : '发生错误');
    _clearPending();
  });
}
