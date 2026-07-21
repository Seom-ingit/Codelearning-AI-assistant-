import { state } from './state.js';
import { $, escapeHtml, showToast } from './utils.js';
import { send, on } from './ws.js';
import { simpleMarkdown } from './markdown.js';

var _pendingAnswer = '';
var _floatBtn = null;
var _activeSelection = null;
var _activeLang = 'python';
var _floatBtnSelection = '';

var LANG_MAP = {
  cpp:'cpp', c:'cpp', python:'python', javascript:'javascript',
  typescript:'javascript', go:'go', rust:'rust', java:'java', csharp:'java',
};

function _getLearnLang(lang) { return LANG_MAP[lang] || lang || 'python'; }

function _ensureAnswerArea() {
  var drawer = $('ask-drawer');
  if (drawer) drawer.classList.remove('collapsed');

  var content = $('ask-drawer-content');
  if (!content) return null;

  // 移除占位文字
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
  if (_activeSelection && _floatBtn) _floatBtn.style.display = 'block';
}

function _submitAsk() {
  var question = ($('ask-input').value || '').trim();
  if (!question) { showToast('请输入问题', 'error'); return; }
  _closePopup();
  if (_floatBtn) _floatBtn.style.display = 'block';

  var body = _ensureAnswerArea();
  if (!body) return;
  body.innerHTML = '<div class="ask-question-block">💬 <strong>Q:</strong> ' + escapeHtml(question) + '</div><div class="ask-selection-snippet">' + escapeHtml(_activeSelection.length > 80 ? _activeSelection.substring(0, 80) + '...' : _activeSelection) + '</div><div class="streaming-indicator">⏳ 生成回答...</div>';
  _pendingAnswer = '';

  send({ action: 'ask_code', selection: _activeSelection, question: question, language: _activeLang });
}

function _showFloatBtn(x, y) {
  var sel = window.getSelection();
  _floatBtnSelection = sel ? sel.toString().trim() : '';
  if (!_floatBtnSelection || _floatBtnSelection.length < 3) return;
  if (!_floatBtn) {
    _floatBtn = document.createElement('button');
    _floatBtn.id = 'ask-float-btn';
    _floatBtn.textContent = '💬';
    _floatBtn.title = '提问选中内容';
    _floatBtn.style.cssText = 'position:fixed;z-index:1500;font-size:20px;width:36px;height:36px;border-radius:50%;border:none;background:var(--accent);color:var(--bg);cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4);display:none;line-height:36px;text-align:center;';
    document.body.appendChild(_floatBtn);
    _floatBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (_floatBtnSelection) {
        var ll = $('learn-lang-select'); var ls = $('lang-select');
        var lang = (ll && ll.value) || (ls && ls.value) || 'python';
        _openPopup(_floatBtnSelection, 'panel', lang);
      }
    });
  }
  _floatBtn.style.left = Math.min(x + 10, window.innerWidth - 56) + 'px';
  _floatBtn.style.top = Math.max(y - 46, 10) + 'px';
  _floatBtn.style.display = 'block';
}

function _hideFloatBtn() {
  if (_floatBtn) _floatBtn.style.display = 'none';
}

function _injectLearnButtons(body) {
  if (body.querySelector('.ask-learn-btn')) return;
  var concepts = body.textContent.match(/[一-龥\u3000-\u303F]{2,10}(?:法|器|式|类|型|树|表|栈|队|列|图|算法|语句|函数|方法|对象|协议|模式|编程|结构|指针|引用|继承|多态|接口|异常|线程|进程|内存|文件|网络|数据)/g);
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
      // emit event so learn.js can pick it up
      var evt = new CustomEvent('ask-start-learn', { detail: { topic: concept, lang: lang } });
      document.dispatchEvent(evt);
    });
    container.appendChild(btn);
  });
  body.appendChild(container);
}

export function init() {
  // Monaco editor right-click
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
  }

  // Results panel text selection
  var panel = $('results-content');
  if (panel) {
    panel.addEventListener('mouseup', function (e) {
      if (e.target.closest('input,textarea,button,select')) return;
      setTimeout(function () {
        var sel = window.getSelection();
        if (!sel || !sel.anchorNode) { _hideFloatBtn(); return; }
        if (!(panel === sel.anchorNode || panel.contains(sel.anchorNode))) {
          _hideFloatBtn(); return;
        }
        _showFloatBtn(e.clientX, e.clientY);
      }, 10);
    });
    panel.addEventListener('scroll', function () { _hideFloatBtn(); });
  }

  // Hide float button on click outside (except popup / drawer / button itself)
  document.addEventListener('mousedown', function (e) {
    if (_floatBtn && e.target !== _floatBtn && !e.target.closest('#ask-popup') && !e.target.closest('#ask-drawer')) _hideFloatBtn();
  });

  // Popup buttons
  $('ask-submit-btn').addEventListener('click', _submitAsk);
  $('ask-cancel-btn').addEventListener('click', _closePopup);
  $('ask-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') _submitAsk();
  });

  // 抽屉标签切换
  $('ask-drawer-tab').addEventListener('click', function () {
    $('ask-drawer').classList.toggle('collapsed');
  });
  // 点击抽屉外部自动收起（排除弹窗内的点击）
  document.addEventListener('click', function (e) {
    var drawer = $('ask-drawer');
    if (!drawer || drawer.classList.contains('collapsed')) return;
    if (drawer.contains(e.target) || e.target.closest('#ask-popup')) return;
    drawer.classList.add('collapsed');
  });
  // 清空问答内容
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

  // WS handlers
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

  // Learn from answer
  document.addEventListener('ask-start-learn', function (e) {
    $('learn-custom-input').value = e.detail.topic;
    $('learn-lang-select').value = e.detail.lang;
    var startBtn = $('learn-start-btn');
    if (startBtn) startBtn.click();
  });
}
