// ═══ analysis.js — 深度分析（流式 + 结果渲染 + 历史） ═══
import { state } from './state.js';
import { $, escapeHtml, showToast } from './utils.js';
import { send, on } from './ws.js';
import { highlightLine, clearAllHighlights, revealLine } from './editor.js';

var _modeLabels = { review: '代码审查', learn: '自由学习', plan: '思路对比学习' };
export function getCurrentMode() { return $('mode-select').value; }

// ── 触发分析 ─────────────────────────────────────────
export function triggerAnalysis() {
  if (state.analyzing) {
    send({ action: 'cancel' });
    return;
  }
  if (!state.connected) return;
  if (!state.editor) { showToast('编辑器尚未就绪', 'error'); return; }
  var code = state.editor.getValue();
  if (!code.trim()) { showToast('请先输入代码', 'error'); return; }

  var mode = getCurrentMode();

  state.analyzing = true;
  state.lastSentId = ++state.requestId;
  updateAnalyzeButton();
  clearDeepResults();
  showStreamingIndicator();

  send({ action: 'analyze', request_id: state.lastSentId, code: code, language: $('lang-select').value, mode: mode, file_path: 'editor' });
}

function updateAnalyzeButton() {
  var b = $('analyze-btn');
  b.disabled = false;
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
  o.innerHTML = '<div class="streaming-indicator">⏳ AI 深度分析中...</div><pre id="streaming-output" class="stream-text"></pre>';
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
  var el = document.getElementById('streaming-output');
  if (el) {
    var atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
    el.textContent = state.streamingBuffer;
    if (atBottom) el.scrollTop = el.scrollHeight;
  }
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

  pushHistory({
    time: new Date().toLocaleTimeString(),
    mode: getCurrentMode(),
    findings: state._pendingFindings || [],
    hints: state._pendingHints || [],
    planAlignment: state._pendingPlan || null,
    summary: state._pendingSummary || ''
  });

  state._pendingFindings = null;
  state._pendingHints = null;
  state._pendingPlan = null;
  state._pendingSummary = null;
  state.streamingBuffer = '';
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

  $('history-dots').addEventListener('click', function (e) {
    var d = e.target.closest('.history-dot');
    if (d) restoreHistory(parseInt(d.dataset.idx, 10));
  });

  on('text', function (msg) { appendStreamText(msg.content); });
  on('findings', function (msg) { state._pendingFindings = msg.data; });
  on('plan_alignment', function (msg) { state._pendingPlan = msg.data; });
  on('intent', function (msg) { renderIntent(msg.data); });
  on('good_points', function (msg) { renderGoodPoints(msg.data); });
  on('hints', function (msg) { state._pendingHints = msg.data; });
  on('summary', function (msg) { state._pendingSummary = msg.data; });
  on('done', function () { finishDeepAnalysis(); });
  function _clearPending() {
    state._pendingFindings = null;
    state._pendingHints = null;
    state._pendingPlan = null;
    state._pendingSummary = null;
  }
  on('cancelled', function () {
    state.analyzing = false;
    updateAnalyzeButton();
    var ind = document.querySelector('.streaming-indicator');
    if (ind) ind.textContent = '⚠ 已取消';
    state.streamingBuffer = '';
    _clearPending();
  });
  on('error', function (msg) {
    showToast(msg && msg.message ? msg.message : '发生错误', 'error');
    state.analyzing = false;
    updateAnalyzeButton();
    _clearPending();
  });
}
