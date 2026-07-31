// ═══ config.js — 设置持久化 + API 弹窗 ═══
import { state } from './state.js';
import { $, showToast } from './utils.js';
import { setEditorLanguage, updateStatusBar, updateMonacoTheme } from './editor.js';

var SETTINGS_KEY = 'ai-assistant-settings';
var API_PROVIDERS = { deepseek: { base_url: 'https://api.deepseek.com', model: 'deepseek-chat' }, openai: { base_url: 'https://api.openai.com', model: 'gpt-4o' }, custom: { base_url: '', model: '' } };

function _loadSettings() {
  try {
    var r = localStorage.getItem(SETTINGS_KEY);
    var s = r ? Object.assign({ autoMode: true, delayMs: 2000, lang: 'cpp' }, JSON.parse(r)) : { autoMode: true, delayMs: 2000, lang: 'cpp' };
    s.delayMs = parseInt(s.delayMs, 10) || 2000;
    return s;
  } catch (e) { return { autoMode: true, delayMs: 2000, lang: 'cpp' }; }
}

function _saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ autoMode: state.autoMode, delayMs: state.delayMs, lang: $('lang-select').value })); } catch (e) {}
}

function _applySettings(s) {
  state.autoMode = s.autoMode;
  state.delayMs = s.delayMs;
  var t = $('auto-toggle');
  t.classList.toggle('active', s.autoMode);
  t.textContent = s.autoMode ? '⚡ 自动' : '✋ 手动';
  $('delay-select').value = String(s.delayMs);
  $('lang-select').value = s.lang;
}

function _restoreDefaults() { localStorage.removeItem(SETTINGS_KEY); location.reload(); }

var FIRST_RUN_KEY = 'ai-assistant-firstrun-done';

async function checkApiConfig() {
  try {
    var r = await fetch('/config/api');
    var d = await r.json();
    $('status-api').textContent = d.api_configured ? 'API: ✅' : 'API: ❌';
    $('api-skip-btn').classList.toggle('hidden', !d.api_configured);
    var warn = $('api-warning');
    if (warn) warn.classList.toggle('hidden', d.api_configured);
    $('api-setup-overlay').classList.add('hidden');
    // 首次运行且未配置 Key:自动弹出配置引导(可跳过,仅一次)
    if (!d.api_configured && !localStorage.getItem(FIRST_RUN_KEY)) {
      localStorage.setItem(FIRST_RUN_KEY, '1');
      openApiSetup(false);
    }
    return d;
  } catch (e) { return { api_configured: false }; }
}

async function testApiConnection() {
  var btn = $('api-test-btn');
  if (!btn) return;
  var pk = ($('api-key-input').value || '').trim();
  if (!pk) { _showApiStatus('请先输入 API Key 再测试', 'error'); return; }
  btn.disabled = true;
  btn.textContent = '⏳ 测试中...';
  $('api-setup-status').classList.add('hidden');
  try {
    var r = await fetch('/config/api/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: $('api-provider').value,
        api_key: pk,
        base_url: ($('api-base-input').value || '').trim(),
        model: ($('api-model-input').value || '').trim()
      })
    });
    var d = await r.json();
    if (d.ok) {
      _showApiStatus('✅ 连接成功 (' + (d.model || '') + '),可以保存', 'success');
    } else {
      _showApiStatus('❌ ' + (d.error || '连接失败'), 'error');
    }
  } catch (e) {
    _showApiStatus('请求失败: ' + e.message, 'error');
  }
  btn.disabled = false;
  btn.textContent = '🖥 测试连接';
}

function openApiSetup(force) {
  $('api-setup-overlay').classList.remove('hidden');
  $('api-skip-btn').classList.toggle('hidden', force);
  $('api-setup-status').classList.add('hidden');
  fetch('/config/api').then(function (r) { return r.json(); }).then(function (d) {
    if (d.ok && d.config) {
      $('api-base-input').value = d.config.base_url || '';
      $('api-model-input').value = d.config.model || '';
    }
  }).catch(function () {
    $('api-base-input').value = 'https://api.deepseek.com';
    $('api-model-input').value = 'deepseek-chat';
  });
}

async function saveApiConfig() {
  var input = $('api-key-input');
  if (!input) return;
  var pk = (input.value || '').trim();
  if (!pk) { _showApiStatus('请输入 API Key', 'error'); return; }
  var s = $('api-setup-status');
  var btn = $('api-save-btn');
  btn.disabled = true;
  btn.textContent = '⏳ 保存中...';
  s.classList.add('hidden');
  try {
    var r = await fetch('/config/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: $('api-provider').value, api_key: pk, base_url: ($('api-base-input').value || '').trim(), model: ($('api-model-input').value || '').trim() })
    });
    var d = await r.json();
    if (d.ok) {
      _showApiStatus('配置已保存，API 就绪', 'success');
      $('status-api').textContent = d.api_configured ? 'API: ✅' : 'API: ❌';
      $('api-skip-btn').classList.add('hidden');
      setTimeout(function () { $('api-setup-overlay').classList.add('hidden'); $('api-key-input').value = ''; }, 1200);
    } else { _showApiStatus(d.error || '保存失败', 'error'); }
  } catch (e) { _showApiStatus('请求失败: ' + e.message, 'error'); }
  btn.disabled = false;
  btn.textContent = '保存并连接';
}

function _showApiStatus(msg, type) {
  var e = $('api-setup-status');
  e.textContent = msg;
  e.className = 'api-setup-status ' + type;
  e.classList.remove('hidden');
}

function updateThemeToggle(theme) {
  var btn = $('theme-toggle');
  if (btn) btn.textContent = theme === 'dark' ? '☀' : '🌙';
}

// ── 初始化 ───────────────────────────────────────────
export function init() {
  var s = _loadSettings();
  _applySettings(s);

  $('auto-toggle').addEventListener('click', function () {
    state.autoMode = !state.autoMode;
    this.classList.toggle('active');
    this.textContent = state.autoMode ? '⚡ 自动' : '✋ 手动';
    _saveSettings();
    showToast(state.autoMode ? '自动分析已开启' : '已切换为手动模式', 'success');
  });

  $('delay-select').addEventListener('change', function () { state.delayMs = parseInt(this.value, 10); _saveSettings(); });

  $('lang-select').addEventListener('change', function () {
    setEditorLanguage(this.value);
    updateStatusBar();
    _saveSettings();
  });

  $('settings-btn').addEventListener('click', function () { openApiSetup(false); });
  $('reset-settings-btn').addEventListener('click', function () { if (confirm('恢复默认设置将刷新页面，确定？')) _restoreDefaults(); });
  $('api-provider').addEventListener('change', function () {
    if (this.value !== 'custom') {
      var p = API_PROVIDERS[this.value] || {};
      $('api-base-input').value = p.base_url || '';
      $('api-model-input').value = p.model || '';
    }
    $('api-setup-status').classList.add('hidden');
  });
  $('api-key-toggle').addEventListener('click', function () {
    var i = $('api-key-input');
    var pw = i.type === 'password';
    i.type = pw ? 'text' : 'password';
    this.textContent = pw ? '🙈' : '👁';
  });
  $('api-save-btn').addEventListener('click', saveApiConfig);
  $('api-test-btn').addEventListener('click', testApiConnection);
  $('api-skip-btn').addEventListener('click', function () { $('api-setup-overlay').classList.add('hidden'); });
  $('api-key-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') saveApiConfig(); });

  // 主题切换
  var theme = localStorage.getItem('ai-assistant-theme') || 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  updateThemeToggle(theme);
  updateMonacoTheme(theme);
  $('theme-toggle').addEventListener('click', function () {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ai-assistant-theme', theme);
    updateThemeToggle(theme);
    updateMonacoTheme(theme);
  });

  // API 警告条点击打开设置
  var warnLink = $('api-warning-link');
  if (warnLink) warnLink.addEventListener('click', function (e) { e.preventDefault(); openApiSetup(false); });

  // 启动时检查 API 配置 - 只更新状态栏，不弹窗
  checkApiConfig();
}
