// ═══ terminal.js — 代码模拟运行 ═══
import { state } from './state.js';
import { $, escapeHtml, showToast } from './utils.js';
import { getCode, getLanguage } from './editor.js';

function _renderTermError(msg) {
  var term = $('terminal-output');
  if (!term) return;
  term.innerHTML = '<div class="terminal-error">❌ ' + escapeHtml(msg || '执行失败') + '</div>' +
    '<div class="terminal-actions"><button id="term-retry-btn" class="btn-small retry-btn">🔄 重试</button></div>';
  var rb = $('term-retry-btn');
  if (rb) rb.addEventListener('click', function () { runCode(); });
}

export async function runCode() {
  if (!state.editor) return;
  var code = getCode();
  if (!code.trim()) { showToast('请先输入代码', 'error'); return; }
  var btn = $('run-btn');
  var term = $('terminal-output');
  var lang = getLanguage();
  btn.disabled = true;
  btn.innerHTML = '⏳ 运行中...';
  term.innerHTML = '<div class="streaming-indicator">模拟执行中...</div>';
  $('terminal-lang').textContent = lang + ' (AI 模拟)';

  try {
    var r = await fetch('/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code, language: lang }) });
    var d = await r.json();
    if (d.ok) {
      var html = '';
      if (d.stdout) html += '<pre class="terminal-stdout">' + escapeHtml(d.stdout) + '</pre>';
      if (d.stderr) html += '<pre class="terminal-stderr">' + escapeHtml(d.stderr) + '</pre>';
      if (!html) html = '<div class="terminal-empty">(无输出)</div>';
      if (d.exit_code !== undefined) html += '<div class="terminal-exit">进程退出，代码: ' + d.exit_code + '</div>';
      term.innerHTML = html;
    } else {
      _renderTermError(d.error || '执行失败');
    }
  } catch (e) { _renderTermError(e && e.message ? e.message : String(e)); }
  btn.disabled = false;
  btn.innerHTML = '▶ 运行 <kbd>Ctrl+R</kbd>';
}

export function init() {
  $('run-btn').addEventListener('click', runCode);
  $('term-copy-btn').addEventListener('click', function () {
    var text = $('terminal-output').textContent;
    if (!text || text === '(无输出)' || text.includes('模拟执行')) return;
    navigator.clipboard.writeText(text).then(function () {
      var self = $('term-copy-btn');
      self.textContent = '✓';
      setTimeout(function () { self.textContent = '📋'; }, 1200);
    });
  });
  $('term-clear-btn').addEventListener('click', function () {
    $('terminal-output').innerHTML = '<div class="terminal-placeholder">终端已清空</div>';
    $('terminal-lang').textContent = '';
  });
}
