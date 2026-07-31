import { state } from './state.js';
import { $, showToast } from './utils.js';
import * as ws from './ws.js';
import * as editor from './editor.js';
import * as shallow from './shallow.js';
import * as analysis from './analysis.js';
import * as tree from './tree.js';
import * as learn from './learn.js';
import * as config from './config.js';
import * as terminal from './terminal.js';
import * as ask from './ask.js';
import * as shortcuts from './shortcuts.js';
import { getSamples } from './examples.js';

function populateExamples() {
  var sel = $('example-select');
  if (!sel) return;
  var lang = ($('lang-select') ? $('lang-select').value : 'cpp');
  sel.innerHTML = '<option value="">📄 示例</option>';
  getSamples(lang).forEach(function (s, i) {
    var o = document.createElement('option');
    o.value = String(i);
    o.textContent = s.name;
    sel.appendChild(o);
  });
}

function initExamples() {
  populateExamples();
  var sel = $('example-select');
  var langSel = $('lang-select');
  if (langSel) langSel.addEventListener('change', populateExamples);
  if (sel) sel.addEventListener('change', function () {
    if (this.value === '') return;
    var lang = ($('lang-select') ? $('lang-select').value : 'cpp');
    var samples = getSamples(lang);
    var s = samples[parseInt(this.value, 10)];
    this.value = '';
    if (s && state.editor) {
      state.editor.setValue(s.code);
      editor.updateStatusBar();
      try { state.editor.focus(); } catch (e) {}
      showToast('已载入示例: ' + s.name, 'success');
    } else if (s && state.editorFallback) {
      state.editorFallback.value = s.code;
      editor.updateStatusBar();
      showToast('已载入示例: ' + s.name, 'success');
    }
  });
}

async function boot() {
  try { config.init(); } catch (e) { console.error('[boot] config', e); }
  try { analysis.init(); } catch (e) { console.error('[boot] analysis', e); }
  try { shallow.init(); } catch (e) { console.error('[boot] shallow', e); }
  try { tree.init(); } catch (e) { console.error('[boot] tree', e); }
  try { learn.init(); } catch (e) { console.error('[boot] learn', e); }
  try { terminal.init(); } catch (e) { console.error('[boot] terminal', e); }

  try { tree.loadTreeFromStorage(); tree.renderAllTree(); } catch (e) { console.error('[boot] tree render', e); }

  try { await editor.initEditor(); } catch (e) { console.error('[boot] editor', e); }
  try { editor.setAnalyzeHandler(function () { analysis.triggerAnalysis(); }); } catch (e) {}
  try { ask.init(); } catch (e) { console.error('[boot] ask', e); }

  try { initExamples(); } catch (e) { console.error('[boot] examples', e); }
  try { shortcuts.init(); } catch (e) { console.error('[boot] shortcuts', e); }

  try { ws.connect(); } catch (e) { console.error('[boot] ws', e); }

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey && (e.key === 'r' || e.key === 'R')) { e.preventDefault(); try { terminal.runCode(); } catch (ex) {} }
  });

  try {
    var s = { lang: $('lang-select').value };
    try { var r = localStorage.getItem('ai-assistant-settings'); if (r) s = JSON.parse(r); } catch (e) {}
    if (s.lang && s.lang !== 'cpp') editor.setEditorLanguage(s.lang);
    editor.updateStatusBar();
    shallow.onEditorChange();
  } catch (e) { console.error('[boot] settings', e); }

  try {
    ws.on('cache_cleared', function () { showToast('缓存已清空', 'success'); });
    async function checkHealth() {
      try { var r = await fetch('/health'); var d = await r.json(); $('status-api').textContent = d.api_configured ? 'API: ✅' : 'API: ❌'; } catch (e) { $('status-api').textContent = 'API: ❓'; }
    }
    checkHealth();
    setInterval(checkHealth, 30000);
    setInterval(function () { ws.send({ action: 'ping' }); }, 25000);
  } catch (e) { console.error('[boot] health', e); }
}

boot();
