// ═══ shortcuts.js — 快捷键提示 + Esc 统一关闭 ═══
import { state } from './state.js';
import { $ } from './utils.js';

var HINT_KEY = 'ai-assistant-shortcuts-hint';
var _overlay = null;

function buildOverlay() {
  _overlay = document.createElement('div');
  _overlay.id = 'shortcuts-overlay';
  _overlay.className = 'shortcuts-overlay hidden';
  _overlay.innerHTML =
    '<div class="shortcuts-card">' +
    '<div class="shortcuts-header">⌨️ 快捷键</div>' +
    '<div class="shortcuts-grid">' +
    '<div class="shortcut-row"><span class="kbd">Ctrl+Enter</span><span>深度分析</span></div>' +
    '<div class="shortcut-row"><span class="kbd">Ctrl+R</span><span>运行代码（AI 模拟）</span></div>' +
    '<div class="shortcut-row"><span class="kbd">选中代码</span><span>出现 💬 提问按钮</span></div>' +
    '<div class="shortcut-row"><span class="kbd">Esc</span><span>关闭弹窗 / 抽屉</span></div>' +
    '<div class="shortcut-row"><span class="kbd">? / Ctrl+/</span><span>打开本面板</span></div>' +
    '</div>' +
    '<div class="shortcuts-footer"><button id="shortcuts-close-btn" class="btn-primary">知道了</button></div>' +
    '</div>';
  document.body.appendChild(_overlay);
  _overlay.addEventListener('click', function (e) {
    if (e.target === _overlay) hide();
  });
  _overlay.querySelector('#shortcuts-close-btn').addEventListener('click', hide);
}

function show() {
  if (!_overlay) buildOverlay();
  _overlay.classList.remove('hidden');
}

function hide() {
  if (_overlay) _overlay.classList.add('hidden');
}

function toggle() {
  if (_overlay && !_overlay.classList.contains('hidden')) hide();
  else show();
}

// Esc:按优先级依次关闭打开的浮层
function handleEsc() {
  if (_overlay && !_overlay.classList.contains('hidden')) { hide(); return; }

  var layers = ['plan-intent-overlay', 'api-setup-overlay', 'ask-popup'];
  for (var i = 0; i < layers.length; i++) {
    var el = $(layers[i]);
    if (el && !el.classList.contains('hidden')) {
      el.classList.add('hidden');
      return;
    }
  }
  var drawer = $('tree-drawer');
  if (drawer && !drawer.classList.contains('collapsed')) {
    drawer.classList.add('collapsed');
    if (state && state.editor) setTimeout(function () { state.editor.layout(); }, 50);
    return;
  }
}

export function init() {
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      handleEsc();
      return;
    }
    if (e.key === '?' || (e.ctrlKey && e.key === '/')) {
      e.preventDefault();
      toggle();
      return;
    }
  });

  // 首次运行自动提示一次
  try {
    if (!localStorage.getItem(HINT_KEY)) {
      localStorage.setItem(HINT_KEY, '1');
      setTimeout(show, 1200);
    }
  } catch (e) {}
}
