// ═══ main.js — 应用入口，连接一切 ═══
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

async function boot() {
  // 1. 初始化各模块
  config.init();       // 应用设置到 DOM
  analysis.init();     // 深度分析事件 + WS 处理器
  shallow.init();      // 即时提醒
  tree.init();         // 学习路线树
  learn.init();        // 学习内容（注册 tree 回调）
  terminal.init();     // 运行按钮

  // 2. 加载持久化路线树
  tree.loadTreeFromStorage();
  tree.renderAllTree();

  // 3. 初始化 Monaco 编辑器
  await editor.initEditor();
  editor.setAnalyzeHandler(function () { analysis.triggerAnalysis(); });
  ask.init();

  // 4. 启动 WebSocket
  ws.connect();

  // 5. 全局快捷键（Ctrl+R 运行，Ctrl+Enter 由 Monaco 内部处理）
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey && (e.key === 'r' || e.key === 'R')) { e.preventDefault(); terminal.runCode(); }
  });

  // 6. 应用持久化的语言设置到编辑器
  var s = { lang: $('lang-select').value };
  try { var r = localStorage.getItem('ai-assistant-settings'); if (r) s = JSON.parse(r); } catch (e) {}
  if (s.lang && s.lang !== 'cpp') editor.setEditorLanguage(s.lang);
  editor.updateStatusBar();

  // 7. 初始触发即时检查
  shallow.onEditorChange();

  // 8. 缓存已清 Toast
  ws.on('cache_cleared', function () { showToast('缓存已清空', 'success'); });

  // 9. 健康检查轮询
  async function checkHealth() {
    try {
      var r = await fetch('/health');
      var d = await r.json();
      $('status-api').textContent = d.api_configured ? 'API: ✅' : 'API: ❌';
    } catch (e) { $('status-api').textContent = 'API: ❓'; }
  }
  checkHealth();
  setInterval(checkHealth, 30000);

  // 10. WebSocket 保活
  setInterval(function () { ws.send({ action: 'ping' }); }, 25000);
}

boot();
