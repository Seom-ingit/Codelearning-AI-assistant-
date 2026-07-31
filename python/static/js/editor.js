import { state } from './state.js';
import { $ } from './utils.js';
import { onEditorChange } from './shallow.js';

var _analyzeHandler = null;

export function getLanguage() { return $('lang-select').value; }
export function getCode() {
  if (state.editor) return state.editor.getValue();
  if (state.editorFallback) return state.editorFallback.value;
  return '';
}
export function setAnalyzeHandler(fn) { _analyzeHandler = fn; }

export function setEditorLanguage(lang) {
  var sel = $('lang-select');
  if (sel) sel.value = lang;
  updateStatusBar();
  if (state.editor) {
    try {
      var m = { cpp:'cpp',c:'c',python:'python',javascript:'javascript',typescript:'typescript',go:'go',rust:'rust',java:'java',csharp:'csharp' };
      monaco.editor.setModelLanguage(state.editor.getModel(), m[lang] || 'plaintext');
    } catch (e) { /* Monaco not ready */ }
  }
}

export function updateStatusBar() {
  $('status-lang').textContent = '语言: ' + getLanguage();
  if (state.editor) {
    $('status-lines').textContent = '行数: ' + state.editor.getModel().getLineCount();
  } else if (state.editorFallback) {
    $('status-lines').textContent = '行数: ' + state.editorFallback.value.split('\n').length;
  }
}

export function highlightLine(line, severity) {
  if (!state.editor || !line) return;
  try {
    var cls = 'highlight-' + (severity || 'info');
    var ids = state.editor.deltaDecorations([], [{
      range: new monaco.Range(line, 1, line, 1),
      options: { isWholeLine: true, className: cls, stickiness: 1 }
    }]);
    state.decorationIds = state.decorationIds.concat(ids);
  } catch (e) {}
}

export function clearAllHighlights() {
  if (state.editor && state.decorationIds.length) {
    try {
      state.editor.deltaDecorations(state.decorationIds, []);
    } catch (e) {}
    state.decorationIds = [];
  }
}

export function revealLine(line) {
  if (state.editor && line) {
    try {
      state.editor.revealLineInCenter(line);
      state.editor.setPosition({ lineNumber: line, column: 1 });
      state.editor.focus();
    } catch (e) {}
  }
}

function _initSplitter() {
  var bar = $('splitter-bar');
  var results = $('results-panel');
  if (!bar || !results) return;
  var dragging = false, startX = 0, startWidth = 0;
  function onDown(e) { dragging = true; startX = e.clientX; startWidth = results.offsetWidth; bar.classList.add('active'); bar.setPointerCapture(e.pointerId); e.preventDefault(); }
  function onMove(e) { if (!dragging) return; var cx = e.clientX; var w = startWidth + (startX - cx); if (w >= 200 && w <= window.innerWidth * 0.65) { results.style.width = w + 'px'; if (state.editor) state.editor.layout(); } e.preventDefault(); }
  function onUp() { if (!dragging) return; dragging = false; bar.classList.remove('active'); try { localStorage.setItem('results-panel-width', results.style.width); } catch (e) {} if (state.editor) state.editor.layout(); }
  bar.addEventListener('pointerdown', onDown);
  bar.addEventListener('pointermove', onMove);
  bar.addEventListener('pointerup', onUp);
  bar.addEventListener('pointerleave', onUp);
  var saved = localStorage.getItem('results-panel-width');
  if (saved) results.style.width = saved;
}

function _createFallbackEditor() {
  var container = $('editor-container');
  if (!container) return;
  container.innerHTML = '<textarea id="editor-fallback" class="editor-fallback" placeholder="在此输入代码...">' +
    '#include <iostream>\n\nint add(int a, int b) {\n    return a + b;\n}\n\nint main() {\n    int x = 10;\n    int y = 20;\n    int sum = add(x, y);\n    std::cout << "x + y = " << sum << std::endl;\n    return 0;\n}\n' +
    '</textarea>';
  state.editorFallback = document.getElementById('editor-fallback');
  if (state.editorFallback) {
    state.editorFallback.addEventListener('input', function () { updateStatusBar(); onEditorChange(); });
  }
  updateStatusBar();
  _initSplitter();
}

var MONACO_LOCAL = '/static/vendor/monaco/vs';
var MONACO_CDN = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.50.0/min/vs';

function _tryLoadMonaco(resolve) {
  if (typeof require === 'undefined') {
    _createFallbackEditor();
    resolve();
    return;
  }
  try {
    require.config({ paths: { vs: MONACO_LOCAL } });
    var monacoTimer = setTimeout(function () {
      // 本地加载失败 → 回退 CDN → 再失败 → 文本域
      try {
        require.config({ paths: { vs: MONACO_CDN } });
        require(['vs/editor/editor.main'], function () {
          clearTimeout(monacoTimer);
          _bootMonaco(resolve);
        }, function () {
          _createFallbackEditor();
          resolve();
        });
      } catch (e2) {
        _createFallbackEditor();
        resolve();
      }
    }, 4000);
    require(['vs/editor/editor.main'], function () {
      clearTimeout(monacoTimer);
      _bootMonaco(resolve);
    }, function () {
      _createFallbackEditor();
      resolve();
    });
  } catch (e) { _createFallbackEditor(); resolve(); }
}

function _bootMonaco(resolve) {
  try {
    if (typeof monaco === 'undefined') { _createFallbackEditor(); resolve(); return; }
    monaco.editor.defineTheme('catppuccin-mocha', {
      base: 'vs-dark', inherit: true,
      rules: [
        { token: 'comment', foreground: '6c7086', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'cba6f7' },
        { token: 'string', foreground: 'a6e3a1' },
        { token: 'number', foreground: 'fab387' },
        { token: 'type', foreground: '89b4fa' },
        { token: 'function', foreground: '89b4fa' },
        { token: 'variable', foreground: 'cdd6f4' },
      ],
      colors: {
        'editor.background': '#1e1e2e', 'editor.foreground': '#cdd6f4',
        'editor.lineHighlightBackground': '#31324440', 'editor.selectionBackground': '#45475a80',
        'editorCursor.foreground': '#f5e0dc', 'editorLineNumber.foreground': '#6c7086',
        'editorLineNumber.activeForeground': '#cdd6f4',
      }
    });
    monaco.editor.defineTheme('catppuccin-latte', {
      base: 'vs', inherit: true,
      rules: [
        { token: 'comment', foreground: '8c8fa1', fontStyle: 'italic' },
        { token: 'keyword', foreground: '8839ef' },
        { token: 'string', foreground: '40a02b' },
        { token: 'number', foreground: 'fe640b' },
        { token: 'type', foreground: '1e66f5' },
        { token: 'function', foreground: '1e66f5' },
        { token: 'variable', foreground: '4c4f69' },
      ],
      colors: {
        'editor.background': '#eff1f5', 'editor.foreground': '#4c4f69',
        'editor.lineHighlightBackground': '#ccd0da40', 'editor.selectionBackground': '#acb0be80',
        'editorCursor.foreground': '#dc8a78', 'editorLineNumber.foreground': '#8c8fa1',
        'editorLineNumber.activeForeground': '#4c4f69',
      }
    });
    var container = $('editor-container');
    if (!container) { resolve(); return; }
    container.innerHTML = '';
    state.editor = monaco.editor.create(container, {
      value: '#include <iostream>\n\nint add(int a, int b) {\n    return a + b;\n}\n\nint main() {\n    int x = 10;\n    int y = 20;\n    int sum = add(x, y);\n    std::cout << "x + y = " << sum << std::endl;\n    return 0;\n}\n',
      language: 'cpp', theme: 'catppuccin-mocha', fontSize: 14,
      fontFamily: "'Cascadia Code','Fira Code','Consolas',monospace",
      fontLigatures: true, minimap: { enabled: false },
      lineNumbers: 'on', renderLineHighlight: 'line',
      scrollBeyondLastLine: false, automaticLayout: true,
      tabSize: 4, insertSpaces: true, wordWrap: 'on',
    });
    state.editor.addAction({
      id: 'analyze-code', label: 'Deep Analyze',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: function () { if (_analyzeHandler) _analyzeHandler(); }
    });
    state.editor.onDidChangeModelContent(function () { updateStatusBar(); onEditorChange(); });
    updateStatusBar();
    _initSplitter();
    resolve();
  } catch (e) { _createFallbackEditor(); resolve(); }
}

export function initEditor() {
  return new Promise(function (resolve) {
    var container = $('editor-container');
    if (!container) { resolve(); return; }
    container.innerHTML = '<div class="editor-loading"><div class="loading-spinner"></div><p>加载编辑器中...</p></div>';
    setTimeout(function () { _tryLoadMonaco(resolve); }, 50);
    // Safety timeout: ensure loading indicator is ALWAYS replaced
    setTimeout(function () {
      if (container.querySelector('.editor-loading')) {
        _createFallbackEditor();
        resolve();
      }
      }, 6000);
  });
}

export function updateMonacoTheme(theme) {
  if (!state.editor) return;
  try {
    var t = theme === 'light' ? 'catppuccin-latte' : 'catppuccin-mocha';
    monaco.editor.setTheme(t);
  } catch (e) {}
}
