// ═══ editor.js — Monaco 编辑器 + PointerEvents 分隔条 ═══
import { state } from './state.js';
import { $ } from './utils.js';
import { onEditorChange } from './shallow.js';

var _analyzeHandler = null;

export function getLanguage() { return $('lang-select').value; }
export function getCode() { return state.editor ? state.editor.getValue() : ''; }
export function setAnalyzeHandler(fn) { _analyzeHandler = fn; }

export function setEditorLanguage(lang) {
  if (!state.editor) return;
  var m = { cpp: 'cpp', c: 'c', python: 'python', javascript: 'javascript', typescript: 'typescript', go: 'go', rust: 'rust', java: 'java', csharp: 'csharp', swift: 'swift', kotlin: 'kotlin', php: 'php', ruby: 'ruby', sql: 'sql', html: 'html', css: 'css', json: 'json' };
  monaco.editor.setModelLanguage(state.editor.getModel(), m[lang] || 'plaintext');
  updateStatusBar();
}

export function updateStatusBar() {
  if (!state.editor) return;
  $('status-lang').textContent = '语言: ' + getLanguage();
  $('status-lines').textContent = '行数: ' + state.editor.getModel().getLineCount();
}

export function highlightLine(line, severity) {
  if (!state.editor || !line) return;
  var cls = 'highlight-' + (severity || 'info');
  var ids = state.editor.deltaDecorations([], [{
    range: new monaco.Range(line, 1, line, 1),
    options: { isWholeLine: true, className: cls, stickiness: 1 }
  }]);
  state.decorationIds = state.decorationIds.concat(ids);
}

export function clearAllHighlights() {
  if (state.editor && state.decorationIds.length) {
    state.editor.deltaDecorations(state.decorationIds, []);
    state.decorationIds = [];
  }
}

export function revealLine(line) {
  if (state.editor && line) {
    state.editor.revealLineInCenter(line);
    state.editor.setPosition({ lineNumber: line, column: 1 });
    state.editor.focus();
  }
}

// ── Splitter（Pointer Events 统一鼠标/触摸） ──
function _initSplitter() {
  var bar = $('splitter-bar');
  var results = $('results-panel');
  if (!bar || !results) return;

  var dragging = false, startX = 0, startWidth = 0;

  function onDown(e) {
    dragging = true;
    startX = e.clientX !== undefined ? e.clientX : e.touches[0].clientX;
    startWidth = results.offsetWidth;
    bar.classList.add('active');
    bar.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onMove(e) {
    if (!dragging) return;
    var cx = e.clientX !== undefined ? e.clientX : e.touches[0].clientX;
    var w = startWidth + (startX - cx);
    if (w >= 200 && w <= window.innerWidth * 0.65) {
      results.style.width = w + 'px';
      if (state.editor) state.editor.layout();
    }
    e.preventDefault();
  }

  function onUp(e) {
    if (!dragging) return;
    dragging = false;
    bar.classList.remove('active');
    try { localStorage.setItem('results-panel-width', results.style.width); } catch (err) {}
    if (state.editor) state.editor.layout();
  }

  bar.addEventListener('pointerdown', onDown);
  bar.addEventListener('pointermove', onMove);
  bar.addEventListener('pointerup', onUp);
  bar.addEventListener('pointerleave', onUp);

  var saved = localStorage.getItem('results-panel-width');
  if (saved) results.style.width = saved;
}

// ── Monaco 初始化 ──
export function initEditor() {
  return new Promise(function (resolve, reject) {
    require.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.50.0/min/vs' } });
    var monacoLoaded = false;
    var timeoutId = setTimeout(function () {
      if (!monacoLoaded) {
        var container = $('editor-container');
        if (container) container.innerHTML = '<div style="padding:40px;text-align:center;color:var(--red);">❌ Monaco 编辑器加载失败，请检查网络连接后刷新页面</div>';
        resolve();
      }
    }, 15000);
    require(['vs/editor/editor.main'], function () {
      monacoLoaded = true;
      clearTimeout(timeoutId);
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
          'editor.background': '#1e1e2e',
          'editor.foreground': '#cdd6f4',
          'editor.lineHighlightBackground': '#31324440',
          'editor.selectionBackground': '#45475a80',
          'editorCursor.foreground': '#f5e0dc',
          'editorLineNumber.foreground': '#6c7086',
          'editorLineNumber.activeForeground': '#cdd6f4',
        }
      });

      var container = $('editor-container');
      if (!container) { resolve(); return; }
      state.editor = monaco.editor.create(container, {
        value: '#include <vector>\n\nint findMax(const std::vector<int>& arr) {\n    int max = arr[0];\n    for (int i = 1; i <= (int)arr.size(); i++) {\n        if (arr[i] > max) {\n            max = arr[i];\n        }\n    }\n    return max;\n}\n\nint main() {\n    std::vector<int> data = {3, 1, 7, 2, 9, 4};\n    int result = findMax(data);\n    return 0;\n}\n',
        language: 'cpp',
        theme: 'catppuccin-mocha',
        fontSize: 14,
        fontFamily: "'Cascadia Code','Fira Code','JetBrains Mono','Consolas',monospace",
        fontLigatures: true,
        minimap: { enabled: false },
        lineNumbers: 'on',
        renderLineHighlight: 'line',
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 4,
        insertSpaces: true,
        wordWrap: 'on',
      });

      state.editor.addAction({
        id: 'analyze-code',
        label: 'Deep Analyze',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
        run: function () { if (_analyzeHandler) _analyzeHandler(); }
      });

      state.editor.onDidChangeModelContent(function () {
        updateStatusBar();
        onEditorChange();
        // 输入代码时自动关闭学习路线抽屉
        var drawer = $('tree-drawer');
        if (drawer && !drawer.classList.contains('collapsed')) {
          drawer.classList.add('collapsed');
        }
      });

      updateStatusBar();
      _initSplitter();
      resolve();
    });
  });
}
