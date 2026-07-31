import { state } from './state.js';
import { $, escapeHtml, showToast, getCommonFunctions } from './utils.js';
import { send, on } from './ws.js';
import { simpleMarkdown } from './markdown.js';

var _pendingAnswer = '';
var _floatBtn = null;
var _activeSelection = null;
var _activeLang = 'python';
var _floatBtnSelection = '';
var _floatBtnLang = null;
var _openPopupVisible = false;

var LANG_MAP = {
  cpp:'cpp', c:'cpp', python:'python', javascript:'javascript',
  typescript:'javascript', go:'go', rust:'rust', java:'java', csharp:'csharp',
};

function _getLearnLang(lang) { return LANG_MAP[lang] || lang || 'python'; }

function _showAskPanel() {
  $('learning-tree-section').classList.add('hidden');
  $('ask-panel').classList.remove('hidden');
  var drawer = $('tree-drawer');
  if (drawer) drawer.classList.remove('collapsed');
}

function _ensureAnswerArea() {
  _showAskPanel();
  var content = $('ask-drawer-content');
  if (!content) return null;
  var ph = content.querySelector('.ask-drawer-placeholder');
  if (ph) ph.remove();
  var body = document.getElementById('ask-drawer-body-content');
  if (!body) {
    body = document.createElement('div');
    body.id = 'ask-drawer-body-content';
    content.appendChild(body);
  }
  return body;
}

function _openPopup(selection, source, lang) {
  _openPopupVisible = true;
  _activeSelection = selection;
  _activeLang = lang;
  var preview = $('ask-preview');
  preview.textContent = selection.length > 100 ? selection.substring(0, 100) + '...' : selection;
  $('ask-input').value = '';
  $('ask-popup').classList.remove('hidden');
  setTimeout(function () { $('ask-input').focus(); }, 100);
}

function _closePopup() {
  $('ask-popup').classList.add('hidden');
  _openPopupVisible = false;
  if (_activeSelection && _floatBtn) _floatBtn.style.display = 'block';
}

function _submitAsk() {
  var question = ($('ask-input').value || '').trim();
  if (!question) { showToast('请输入问题', 'error'); return; }
  _closePopup();
  if (_floatBtn) _floatBtn.style.display = 'block';

  var body = _ensureAnswerArea();
  if (!body) return;
  var lang = (($('learn-lang-select') && $('learn-lang-select').value) || ($('lang-select') && $('lang-select').value) || _activeLang || 'python');
  body.innerHTML = '<div class="ask-question-block">💬 <strong>Q:</strong> ' + escapeHtml(question) + '</div><div class="ask-selection-snippet">' + escapeHtml(_activeSelection.length > 80 ? _activeSelection.substring(0, 80) + '...' : _activeSelection) + '</div><div class="streaming-indicator">⏳ 生成回答...</div>';
  _pendingAnswer = '';

  send({ action: 'ask_code', selection: _activeSelection, question: question, language: lang });
}

function _ensureFloatBtn() {
  if (_floatBtn) return _floatBtn;
  _floatBtn = document.createElement('button');
  _floatBtn.id = 'ask-float-btn';
  _floatBtn.textContent = '💬';
  _floatBtn.title = '提问选中内容';
  _floatBtn.style.cssText = 'position:fixed;z-index:1500;font-size:20px;width:36px;height:36px;border-radius:50%;border:none;background:var(--accent);color:var(--bg);cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4);display:none;line-height:36px;text-align:center;';
  document.body.appendChild(_floatBtn);
  _floatBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (_floatBtnSelection) {
      var lang = _floatBtnLang || (($('learn-lang-select') && $('learn-lang-select').value) || ($('lang-select') && $('lang-select').value) || 'python');
      _openPopup(_floatBtnSelection, 'panel', lang);
    }
  });
  return _floatBtn;
}

function _showFloatBtn(x, y) {
  var sel = window.getSelection();
  _floatBtnSelection = sel ? sel.toString().trim() : '';
  if (!_floatBtnSelection || _floatBtnSelection.length < 3) return;
  _floatBtnLang = null;
  _ensureFloatBtn();
  _floatBtn.style.left = Math.min(x + 10, window.innerWidth - 56) + 'px';
  _floatBtn.style.top = Math.max(y - 46, 10) + 'px';
  _floatBtn.style.display = 'block';
}

// 编辑器内选中代码 → 光标附近悬浮 💬 按钮
function _showEditorFloatBtn() {
  if (!state.editor || !state.editor.getModel) return;
  var sel = state.editor.getSelection();
  if (!sel || sel.isEmpty()) { _hideFloatBtn(); return; }
  var code = state.editor.getModel().getValueInRange(sel);
  if (!code || !code.trim()) { _hideFloatBtn(); return; }
  _floatBtnSelection = code.trim();
  _floatBtnLang = state.editor.getModel().getLanguageId();
  _ensureFloatBtn();
  try {
    var pos = state.editor.getScrolledVisiblePosition({ lineNumber: sel.startLineNumber, column: sel.startColumn });
    var rect = state.editor.getDomNode().getBoundingClientRect();
    var left = rect.left + pos.left + 10;
    var top = rect.top + pos.top - 46;
    _floatBtn.style.left = Math.min(Math.max(left, 10), window.innerWidth - 56) + 'px';
    _floatBtn.style.top = Math.max(top, 10) + 'px';
  } catch (e) {
    _floatBtn.style.left = 'auto';
    _floatBtn.style.right = '16px';
    _floatBtn.style.top = '70px';
  }
  _floatBtn.style.display = 'block';
}

function _hideFloatBtn() {
  if (_floatBtn) _floatBtn.style.display = 'none';
}

function _injectLearnButtons(body) {
  if (body.querySelector('.ask-learn-btn')) return;
  var concepts = body.textContent.match(/[一-龥]{2,10}(?:法|器|式|类|型|树|表|栈|队|列|图|算法|语句|函数|方法|对象|协议|模式|编程|结构|指针|引用|继承|多态|接口|异常|线程|进程|内存|文件|网络|数据)/g);
  if (!concepts || !concepts.length) return;
  var unique = {};
  concepts.forEach(function (c) { unique[c] = true; });
  var keys = Object.keys(unique).slice(0, 3);
  var container = document.createElement('div');
  container.className = 'ask-learn-buttons';
  container.innerHTML = '📚 深入学习: ';
  keys.forEach(function (concept) {
    var btn = document.createElement('button');
    btn.className = 'ask-learn-btn';
    btn.textContent = concept;
    btn.addEventListener('click', function () {
      var lang = _getLearnLang(_activeLang);
      $('learn-custom-input').value = concept;
      $('learn-lang-select').value = lang;
      var evt = new CustomEvent('ask-start-learn', { detail: { topic: concept, lang: lang } });
      document.dispatchEvent(evt);
    });
    container.appendChild(btn);
  });
  body.appendChild(container);
}

export function init() {
  if (state.editor) {
    state.editor.addAction({
      id: 'ask-selected-code',
      label: '💬 提问选中代码',
      contextMenuGroupId: '1_modification',
      contextMenuOrder: 1.5,
      run: function (ed) {
        var sel = ed.getSelection();
        if (!sel || sel.isEmpty()) { showToast('请先用鼠标选中代码', 'error'); return; }
        var code = ed.getModel().getValueInRange(sel);
        if (!code || !code.trim()) { showToast('选中的代码为空', 'error'); return; }
        _openPopup(code, 'editor', ed.getModel().getLanguageId());
      }
    });

    // 选中代码时在光标附近显示悬浮提问按钮
    state.editor.onDidChangeCursorSelection(function () {
      if (_openPopupVisible) return;
      _showEditorFloatBtn();
    });
  }

  function _onTextSelect(e) {
    if (e.target.closest('input,textarea,button,select')) return;
    setTimeout(function () {
      var sel = window.getSelection();
      if (!sel || !sel.anchorNode) { _hideFloatBtn(); return; }
      var container = $('results-content');
      var drawer = $('tree-drawer');
      var node = sel.anchorNode;
      var inContainer = container && (container === node || container.contains(node));
      var inDrawer = drawer && (drawer === node || drawer.contains(node));
      if (!inContainer && !inDrawer) { _hideFloatBtn(); return; }
      _showFloatBtn(e.clientX, e.clientY);
    }, 10);
  }
  var panel = $('results-content');
  if (panel) {
    panel.addEventListener('mouseup', _onTextSelect);
    panel.addEventListener('scroll', function () { _hideFloatBtn(); });
  }
  var drawerBody = $('ask-drawer-content');
  if (drawerBody) {
    drawerBody.addEventListener('mouseup', _onTextSelect);
    drawerBody.addEventListener('scroll', function () { _hideFloatBtn(); });
  }

  document.addEventListener('mousedown', function (e) {
    if (_floatBtn && e.target !== _floatBtn && !e.target.closest('#ask-popup') && !e.target.closest('#tree-drawer')) _hideFloatBtn();
  });

  $('ask-submit-btn').addEventListener('click', _submitAsk);
  $('ask-cancel-btn').addEventListener('click', _closePopup);
  $('ask-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') _submitAsk();
  });

  $('ask-popup').addEventListener('click', function (e) {
    if (e.target === $('ask-popup') || e.target.classList.contains('ask-popup-backdrop')) {
      _closePopup();
    }
  });

  $('ask-drawer-clear').addEventListener('click', function () {
    var content = $('ask-drawer-content');
    if (content) {
      var body = document.getElementById('ask-drawer-body-content');
      if (body) body.remove();
      var ph = content.querySelector('.ask-drawer-placeholder');
      if (!ph) {
        var p = document.createElement('div');
        p.className = 'ask-drawer-placeholder';
        p.textContent = '选中代码或文字后提问，回答将显示在这里';
        content.appendChild(p);
      }
    }
  });

  on('ask_text', function (msg) {
    _pendingAnswer += msg.content;
    var body = document.getElementById('ask-drawer-body-content');
    if (body) {
      var atBottom = body.scrollTop + body.clientHeight >= body.scrollHeight - 40;
      body.innerHTML = simpleMarkdown(_pendingAnswer);
      if (atBottom) body.scrollTop = body.scrollHeight;
    }
  });
  on('ask_done', function () {
    var body = document.getElementById('ask-drawer-body-content');
    if (body) {
      var ind = body.querySelector('.streaming-indicator');
      if (ind) ind.remove();
      body.innerHTML = simpleMarkdown(_pendingAnswer);
      _injectLearnButtons(body);
    }
    _pendingAnswer = '';
  });
  on('error', function (msg) {
    if (msg.source && msg.source !== 'ask') return;
    var body = document.getElementById('ask-drawer-body-content');
    if (body) {
      var ind = body.querySelector('.streaming-indicator');
      if (ind) ind.remove();
      body.innerHTML = simpleMarkdown(_pendingAnswer);
      var errDiv = document.createElement('div');
      errDiv.style.color = 'var(--red)';
      errDiv.style.padding = '8px 0';
      errDiv.style.fontSize = '13px';
      errDiv.textContent = '❌ ' + (msg.message || '请求失败，请重试');
      body.appendChild(errDiv);
    }
    _pendingAnswer = '';
  });

  document.addEventListener('ask-start-learn', function (e) {
    $('learn-custom-input').value = e.detail.topic;
    $('learn-lang-select').value = e.detail.lang;
    var startBtn = $('learn-start-btn');
    if (startBtn) startBtn.click();
  });
}

export function askAboutFunc(funcInfo) {
  var text = funcInfo.signature || funcInfo.name + '(...)';
  var lang = $('lang-select') ? $('lang-select').value : 'python';
  _activeSelection = text;
  _activeLang = lang;
  var preview = $('ask-preview');
  if (preview) preview.textContent = text;
  var input = $('ask-input');
  if (input) input.value = '';
  var popup = $('ask-popup');
  if (popup) popup.classList.remove('hidden');
  setTimeout(function () { if (input) input.focus(); }, 100);
  // Notify the drawer is in Q&A mode
  var dt = $('tree-drawer');
  if (dt) dt.classList.remove('collapsed');
  var ap = $('ask-panel');
  var lt = $('learning-tree-section');
  if (ap) ap.classList.remove('hidden');
  if (lt) lt.classList.add('hidden');
}

export function showModuleFuncs(moduleName) {
  var funcs = getCommonFunctions(moduleName);
  if (!funcs || !funcs.length) {
    askAboutFuncAuto({ name: moduleName }, '深度解析 ' + moduleName + ' 库的设计原理和核心功能');
    return;
  }
  _showAskPanel();
  var content = $('ask-drawer-content');
  if (!content) return;
  var ph = content.querySelector('.ask-drawer-placeholder');
  if (ph) ph.remove();
  var body = document.getElementById('ask-drawer-body-content');
  if (!body) {
    body = document.createElement('div');
    body.id = 'ask-drawer-body-content';
    content.appendChild(body);
  }
  var html = '<div class="section-block"><div class="section-title">📦 ' + escapeHtml(moduleName) + ' <span class="module-count">' + funcs.length + ' 个核心函数</span></div><div class="ml-func-grid">';
  funcs.forEach(function (item) {
    var fn = typeof item === 'string' ? item : item.fn;
    var desc = typeof item === 'string' ? '' : (item.desc || '');
    html += '<div class="ml-func-card" data-fn="' + escapeHtml(fn) + '" data-module="' + escapeHtml(moduleName) + '">';
    html += '<span class="ml-fc-name">' + escapeHtml(fn) + '</span>';
    if (desc) html += '<span class="ml-fc-desc">' + escapeHtml(desc) + '</span>';
    html += '</div>';
  });
  html += '</div></div>';
  body.innerHTML = html;
  body.querySelectorAll('.ml-func-card').forEach(function (el) {
    el.addEventListener('click', function () {
      var fn = this.dataset.fn;
      var mod = this.dataset.module;
      askAboutFuncAuto({ name: fn }, '深度解析 ' + mod + ' 中 `' + fn + '` 的功能、参数、返回值和使用示例');
    });
  });
}

export function askAboutFuncAuto(funcInfo, question) {
  var text = funcInfo.signature || funcInfo.name + '(...)';
  var lang = ($('learn-lang-select') && $('learn-lang-select').value) || ($('lang-select') && $('lang-select').value) || 'python';
  _activeSelection = text;
  _activeLang = lang;
  _pendingAnswer = '';
  var body = _ensureAnswerArea();
  if (!body) return;
  var q = question || '解释 `' + funcInfo.name + '` 函数的功能和用法';
  body.innerHTML = '<div class="ask-question-block">💬 <strong>Q:</strong> ' + escapeHtml(q) + '</div><div class="ask-selection-snippet">' + escapeHtml(text.length > 80 ? text.substring(0, 80) + '...' : text) + '</div><div class="streaming-indicator">⏳ 生成回答...</div>';
  send({ action: 'ask_code', selection: text, question: q, language: lang });
}