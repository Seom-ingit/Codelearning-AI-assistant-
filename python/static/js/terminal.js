// ═══ terminal.js — 代码模拟运行 ═══
import { state } from './state.js';
import { $, escapeHtml, showToast } from './utils.js';
import { getCode, getLanguage } from './editor.js';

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
      if (d.stdout) html += escapeHtml(d.stdout);
      if (d.stderr) html += '\n<span class="terminal-error">' + escapeHtml(d.stderr) + '</span>';
      if (!html) html = '(无输出)';
      if (d.exit_code !== undefined) html += '\n<span class="terminal-exit">进程退出，代码: ' + d.exit_code + '</span>';
      term.innerHTML = html;
    } else {
      term.innerHTML = '❌ ' + escapeHtml(d.error || '执行失败');
    }
  } catch (e) { term.innerHTML = '❌ 请求失败: ' + escapeHtml(e && e.message ? e.message : String(e)); }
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
