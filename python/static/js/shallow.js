// ═══ shallow.js — AST 即时检查 + 轻量 LLM 提示 ═══
import { state, AST_IDLE_MS } from './state.js';
import { $, escapeHtml, showToast } from './utils.js';
import { send, on, onConnect } from './ws.js';

// editor.js 中 call，为避免循环导入，直接读 DOM
function _getLanguage() { var el = $('lang-select'); return el ? el.value : 'cpp'; }

var _disconnectedNotified = false;
var _lastCode = '';
var _lastLang = '';

onConnect(function () {
  if (_lastCode && state.autoMode) {
    send({ action: 'shallow', code: _lastCode, language: _lastLang });
  }
});

// ── 编辑器变更触发（防抖） ──
export function onEditorChange() {
  clearTimeout(state.debounceTimer);
  clearTimeout(state.astIdleTimer);
  if (state.astIdle) { state.astIdle = false; updateASTStatus(0); }
  if (!state.autoMode) return;

  state.debounceTimer = setTimeout(function () {
    var code = state.editor ? state.editor.getValue() : (state.editorFallback ? state.editorFallback.value : '');
    if (!code.trim()) return;
    runASTCheck(code);
    if (state.connected) { _disconnectedNotified = false; runShallowLLM(code); }
    state.astIdleTimer = setTimeout(function () { state.astIdle = true; updateASTStatus(-2); }, AST_IDLE_MS);
  }, state.delayMs);
}

async function runASTCheck(code) {
  if (state.astIdle) return;
  try {
    var r = await fetch('/ast', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code, language: _getLanguage() }) });
    var d = await r.json();
    if (d.ok) {
      var items = (d.findings || []).map(function (f) { return { severity: f.severity, message: f.message, line: f.line, category: f.category }; });
      updateShallowPanel('ast', items);
      updateASTStatus(d.findings ? d.findings.length : 0);
    } else {
      updateASTStatus(-1);
    }
  } catch (e) { updateASTStatus(-1); }
}

function runShallowLLM(code) {
  if (!state.connected) {
    if (!_disconnectedNotified) { _disconnectedNotified = true; showToast('WebSocket 未连接，即时提醒不可用', 'error'); }
    _lastCode = code;
    _lastLang = _getLanguage();
    return;
  }
  _disconnectedNotified = false;
  _lastCode = code;
  _lastLang = _getLanguage();
  send({ action: 'shallow', code: code, language: _lastLang });
}

// ── AST 状态 ═━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
export function updateASTStatus(n) {
  var el = $('status-ast');
  if (n === -2) { el.textContent = 'AST: 💤'; return; }
  if (n < 0) { el.textContent = 'AST: ❓'; return; }
  el.textContent = n === 0 ? 'AST: ✅' : 'AST: ' + n + '⚠';
}

export function clearShallow() {
  state.shallowItems = [];
  var list = $('shallow-list');
  var sect = $('shallow-section');
  var count = $('shallow-count');
  list.innerHTML = '';
  count.textContent = '';
  sect.classList.add('collapsed');
  state.shallowCollapsed = true;
  $('shallow-collapse').innerHTML = '▶';
}

// ── 即时提醒面板渲染 ──────────────────────────────────
export function updateShallowPanel(source, items) {
  state.shallowItems = state.shallowItems.filter(function (s) { return s.source !== source; });
  items.forEach(function (it) { state.shallowItems.push({ severity: it.severity || 'info', message: it.message, line: it.line, category: it.category || '', source: source }); });

  var list = $('shallow-list');
  var sect = $('shallow-section');
  var count = $('shallow-count');
  var max = state.shallowCollapsed ? 0 : 8;

  list.innerHTML = '';
  state.shallowItems.slice(0, max).forEach(function (item) {
    var icon = item.source === 'ast' && item.severity === 'error' ? '🔴'
      : item.source === 'ast' && item.severity === 'warning' ? '⚠'
      : item.source === 'llm' ? '💡' : '·';
    var div = document.createElement('div');
    div.className = 'shallow-item';
    div.innerHTML = '<span class="si-icon">' + icon + '</span><span class="si-msg">' + escapeHtml(item.message) + '</span>' + (item.line ? '<span class="si-line">L' + item.line + '</span>' : '');
    div.addEventListener('click', function () {
      if (item.line && state.editor) {
        state.editor.revealLineInCenter(item.line);
        state.editor.setPosition({ lineNumber: item.line, column: 1 });
        state.editor.focus();
      }
    });
    list.appendChild(div);
  });

  count.textContent = state.shallowItems.length > 0 ? state.shallowItems.length + '条' : '';
  if (state.shallowItems.length > 0 && state.shallowCollapsed) {
    sect.classList.remove('collapsed');
    state.shallowCollapsed = false;
    $('shallow-collapse').innerHTML = '▼';
  }
  if (state.shallowItems.length === 0) {
    sect.classList.add('collapsed');
    state.shallowCollapsed = true;
    $('shallow-collapse').innerHTML = '▶';
  }
}

// ── 初始化 ───────────────────────────────────────────
export function init() {
  $('shallow-header').addEventListener('click', function () {
    state.shallowCollapsed = !state.shallowCollapsed;
    $('shallow-section').classList.toggle('collapsed', state.shallowCollapsed);
    $('shallow-collapse').innerHTML = state.shallowCollapsed ? '▶' : '▼';
    if (state.shallowCollapsed) {
      $('shallow-list').innerHTML = '';
    } else {
      updateShallowPanel('_refresh', []);
    }
  });

  on('shallow_hints', function (msg) {
    var hints = (msg.hints || []).map(function (h) {
      var m = h.match(/(?:第|L|l\.?\s*|line\s*)(\d+)/i);
      return { severity: 'info', message: h, line: m ? parseInt(m[1], 10) : null };
    });
    updateShallowPanel('llm', hints);
  });

  on('shallow_done', function () {});
}
