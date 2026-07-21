// ═══ learn.js — 专题学习内容流 ═══
import { state } from './state.js';
import { $, escapeHtml, showToast } from './utils.js';
import { send, on } from './ws.js';
import { simpleMarkdown } from './markdown.js';
import { saveContentToTree, extractRoutesFromMarkdown, injectRouteButtons, renderAllTree, saveTreeToStorage, setContentRenderCallback, onLearnRequest, _treeKey } from './tree.js';
import { ensureOutputShown, clearDeepResults } from './analysis.js';

var _learnBuffer = '';

// ── 预设学习路线 ────────────────────────────────────
var PRESET_ROUTES = {
  python: [
    { name: 'Python 入门', tier: 'basic', nodes: ['变量与类型', '条件判断', '循环', '列表与元组', '函数定义', '输入输出', '调试基础'] },
    { name: 'Python 入门到进阶', tier: 'basic', nodes: ['变量与数据类型', '条件与循环', '函数定义', '面向对象', '装饰器与闭包', '异步编程 (asyncio)', '类型注解'] },
    { name: 'Python Web 开发', tier: 'advanced', nodes: ['HTTP 基础', 'FastAPI 入门', '路由与中间件', '数据库操作', 'RESTful API'] },
    { name: 'Python 数据分析', tier: 'advanced', nodes: ['NumPy 基础', 'Pandas 入门', '数据清洗', '可视化', '聚合分析'] },
    { name: 'Python 自动化脚本', tier: 'specialized', nodes: ['文件操作', '正则表达式', '网络请求', '数据解析', '定时任务'] },
    { name: 'Python 机器学习入门', tier: 'specialized', nodes: ['NumPy 基础', 'Pandas 数据处理', '数据可视化', '线性回归', '分类算法'] },
  ],
  cpp: [
    { name: 'C++ 入门', tier: 'basic', nodes: ['变量与类型', '输入输出', '条件判断', '循环', '数组', '函数', '调试基础'] },
    { name: 'C++ 基础到现代', tier: 'basic', nodes: ['指针与引用', '类与对象', 'STL 容器', '智能指针', '模板与泛型', '移动语义', '并发编程'] },
    { name: 'C++ 数据结构', tier: 'advanced', nodes: ['动态数组', '链表', '栈与队列', '二叉树', '哈希表', '排序算法'] },
    { name: 'C++ 系统编程', tier: 'specialized', nodes: ['内存管理', '多线程', '网络编程', '设计模式', '性能优化'] },
    { name: 'C++ 游戏开发入门', tier: 'specialized', nodes: ['图形基础', '渲染循环', '输入处理', '物理模拟', '音效播放'] },
  ],
  c: [
    { name: 'C 入门', tier: 'basic', nodes: ['变量与类型', '输入输出', '条件判断', '循环', '数组', '函数', '指针初识'] },
    { name: 'C 语言核心', tier: 'advanced', nodes: ['指针与内存', '结构体', '文件操作', '动态内存', '预处理器'] },
  ],
  javascript: [
    { name: 'JavaScript 入门', tier: 'basic', nodes: ['变量与类型', '条件判断', '循环', '数组与对象', '函数', 'DOM 操作', '调试基础'] },
    { name: 'JavaScript 核心', tier: 'advanced', nodes: ['作用域与闭包', '原型链', 'Promise', 'ES6+', '事件循环'] },
    { name: 'Node.js 后端', tier: 'advanced', nodes: ['模块系统', 'Express', '中间件', '数据库', 'REST API'] },
    { name: 'React 前端开发', tier: 'specialized', nodes: ['JSX 语法', '组件化', '状态管理', 'Hooks', '路由'] },
    { name: '网络 API 与数据请求', tier: 'specialized', nodes: ['Fetch API', 'Axios 库', 'RESTful 接口', 'WebSocket', '鉴权'] },
  ],
  typescript: [
    { name: 'TypeScript 入门', tier: 'basic', nodes: ['变量与类型', '接口', '函数', '类', '泛型初识', '工具类型'] },
    { name: 'TypeScript 进阶', tier: 'advanced', nodes: ['类型系统', '泛型', '工具类型', '装饰器', '声明文件'] },
  ],
  go: [
    { name: 'Go 入门', tier: 'basic', nodes: ['变量与类型', '条件循环', '函数', '结构体', '接口', '包管理'] },
    { name: 'Go Web 开发', tier: 'advanced', nodes: ['net/http 服务器', '路由处理', '中间件', '模板渲染', '数据库操作'] },
    { name: 'Go 并发进阶', tier: 'advanced', nodes: ['goroutine 深入', 'Channel 模式', 'sync 包', '并发设计模式', '性能调优'] },
  ],
  rust: [
    { name: 'Rust 入门', tier: 'basic', nodes: ['变量与类型', '函数', '控制流', '结构体', '枚举', '匹配模式'] },
    { name: 'Rust 核心', tier: 'advanced', nodes: ['所有权', '借用', '生命周期', '错误处理', 'trait', '泛型'] },
  ],
  java: [
    { name: 'Java 入门', tier: 'basic', nodes: ['变量与类型', '条件循环', '数组', '方法', '类与对象', '包管理', '调试基础'] },
    { name: 'Java 核心', tier: 'advanced', nodes: ['类与对象', '继承', '集合框架', '异常处理', 'IO', '多线程'] },
  ],
};

// ── 预设路线加载 ──────────────────────────────────────
// loadPresetRoutes preserved below

function loadPresetRoutes(lang) {
  var s = $('learn-route-preset');
  s.innerHTML = '<option value="">-- 路线模板 --</option>';
  var presets = PRESET_ROUTES[lang] || [];
  if (!presets.length) return;

  var groups = { basic: [], advanced: [], specialized: [] };
  var labels = { basic: '基础', advanced: '进阶', specialized: '细分领域' };

  presets.forEach(function (p, i) {
    var tier = p.tier || 'basic';
    (groups[tier] = groups[tier] || []).push({ idx: i, name: p.name });
  });

  Object.keys(groups).forEach(function (key) {
    var items = groups[key];
    if (!items || !items.length) return;
    var group = document.createElement('optgroup');
    group.label = labels[key];
    items.forEach(function (item) {
      var o = document.createElement('option');
      o.value = String(item.idx);
      o.textContent = item.name;
      group.appendChild(o);
    });
    s.appendChild(group);
  });
}

function applyPresetRoute() {
  var s = $('learn-route-preset');
  var idx = parseInt(s.value, 10);
  var lang = $('learn-lang-select').value;
  var presets = PRESET_ROUTES[lang] || [];
  if (isNaN(idx) || !presets[idx]) return;
  var preset = presets[idx];
  if (!confirm('加载「' + preset.name + '」（' + preset.nodes.length + '个节点）？当前树将被覆盖。')) { s.value = ''; return; }
  state.treeRoots = [];
  state.treeContentCache = {};
  state.activeTreeNode = null;
  preset.nodes.forEach(function (topic) {
    state.treeRoots.push({ topic: topic, lang: lang, content: null, children: [], expanded: true });
  });
  s.value = '';
  $('learn-custom-input').value = '';
  $('learn-custom-clear').classList.add('hidden');
  renderAllTree();
  // 强制展开抽屉和完整路线树
  $('tree-drawer').classList.remove('collapsed');
  $('route-cache-section').classList.remove('collapsed');
  saveTreeToStorage();
  showToast('已加载「' + preset.name + '」', 'success');
}

// ── 开始学习 ────────────────────────────────────────
function startLearning() {
  var custom = ($('learn-custom-input').value || '').trim();
  var language = $('learn-lang-select').value;
  if (!custom) { showToast('请输入自定义学习方向', 'error'); return; }
  if (!state.connected) { showToast('WebSocket 未连接', 'error'); return; }

  state.currentLearnTopic = custom;
  state.currentLearnLang = language;

  clearDeepResults();
  ensureOutputShown();
  $('results-output').innerHTML = '<div class="learn-content" id="learn-content-area"><div class="streaming-indicator">⏳ 生成学习内容...</div></div>';

  send({ action: 'learn_topic', topic: '', custom: custom, language: language });
}

function appendLearnContent(text) {
  _learnBuffer += text;
  var area = document.getElementById('learn-content-area');
  if (!area) return;
  var panel = $('results-content');
  var atBottom = panel && (panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 80);
  area.innerHTML = simpleMarkdown(_learnBuffer);
  if (atBottom && panel) panel.scrollTop = panel.scrollHeight;
}

function finishLearnContent() {
  var rawMd = _learnBuffer;
  _learnBuffer = '';
  var ind = document.querySelector('#learn-content-area .streaming-indicator');
  if (ind) ind.remove();
  var area = document.getElementById('learn-content-area');
  if (area) {
    saveContentToTree(area.innerHTML);
    extractRoutesFromMarkdown(rawMd);
    renderAllTree();
    injectPracticeButton(area);
    injectRouteButtons(area);
    saveTreeToStorage();

    // 自动滚动到概念解释
    var concept = area.querySelector('h2');
    if (concept) setTimeout(function () { concept.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 100);
  }
  $('results-output').classList.remove('hidden');
  $('results-placeholder').classList.add('hidden');
}

// ── 参考答案 ────────────────────────────────────────
export function injectPracticeButton(area) {
  if (area.querySelector('.practice-answer-btn')) return;
  var h2s = area.querySelectorAll('h2');
  for (var i = 0; i < h2s.length; i++) {
    if (!h2s[i].textContent.includes('练习') && !h2s[i].textContent.includes('练')) continue;
    var btn = document.createElement('button');
    btn.className = 'practice-answer-btn';
    btn.textContent = '💡 查看参考答案';
    btn.addEventListener('click', function () {
      var self = this;
      self.textContent = '⏳ 生成中...';
      self.disabled = true;
      hidePracticeAnswer();
      if (state.connected && state.ws && state.ws.readyState === WebSocket.OPEN) {
        var lang = $('learn-lang-select').value;
        var t = ($('learn-custom-input').value || '').trim() || state.currentLearnTopic || '';
        send({ action: 'practice_answer', language: lang, topic: t });
      }
    });
    h2s[i].parentNode.insertBefore(btn, h2s[i].nextSibling);
    break;
  }
}

function showPracticeAnswer(code) {
  var b = $('practice-answer-block');
  var c = $('practice-answer-code');
  c.textContent = code;
  b.classList.remove('hidden');
  b.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hidePracticeAnswer() {
  $('practice-answer-block').classList.add('hidden');
}

// ── 显示已学内容（tree 回调） ─────────────────────────
function showCachedContent(html) {
  ensureOutputShown();
  $('results-output').innerHTML = '<div class="learn-content" id="learn-content-area">' + html + '</div>';
  var area = document.getElementById('learn-content-area');
  if (area) {
    injectPracticeButton(area);
    injectRouteButtons(area);
  }
}

// ── 初始化 ───────────────────────────────────────────
export function init() {
  // 注册 tree 回调
  setContentRenderCallback(showCachedContent);
  onLearnRequest(function (topic, lang) {
    $('learn-custom-input').value = topic;
    $('learn-lang-select').value = lang;
    startLearning();
  });

  // 按钮事件
  $('learn-start-btn').addEventListener('click', startLearning);
  $('learn-route-preset').addEventListener('change', function () { if (this.value !== '') applyPresetRoute(); });
  $('learn-lang-select').addEventListener('change', function () { loadPresetRoutes(this.value); });
  $('learn-custom-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('learn-start-btn').click(); });
  $('learn-custom-input').addEventListener('input', function () { $('learn-custom-clear').classList.toggle('hidden', !this.value); });
  $('learn-custom-clear').addEventListener('click', function () { $('learn-custom-input').value = ''; $('learn-custom-input').focus(); this.classList.add('hidden'); });
  $('practice-copy-btn').addEventListener('click', function () {
    navigator.clipboard.writeText($('practice-answer-code').textContent).then(function () {
      var self = $('practice-copy-btn');
      self.textContent = '已复制 ✓';
      setTimeout(function () { self.textContent = '复制代码'; }, 1500);
    });
  });

  // 模式切换 → 显示/隐藏 plan 面板
  $('mode-select').addEventListener('change', function () {
    var p = this.value === 'plan';
    $('plan-panel').classList.toggle('hidden', !p);
    if (p) loadPresetRoutes($('learn-lang-select').value);
  });
  // 页面加载时应用初始模式（定思路）
  $('mode-select').dispatchEvent(new Event('change'));

  // 想法→学习路线 生成
  $('plan-generate-btn').addEventListener('click', function () {
    var idea = ($('plan-input').value || '').trim();
    if (!idea) { showToast('请先输入你想实现的功能或想法', 'error'); return; }
    if (!state.connected) { showToast('WebSocket 未连接', 'error'); return; }
    var self = this;
    self.disabled = true;
    self.textContent = '⏳ 生成中...';
    send({ action: 'generate_route', idea: idea });
  });

  // WS 事件
  on('learn_content', function (msg) { appendLearnContent(msg.content); });
  on('learn_done', function () { finishLearnContent(); });
  on('practice_answer', function (msg) {
    showPracticeAnswer(msg.code);
    document.querySelectorAll('.practice-answer-btn').forEach(function (b) { b.textContent = '💡 查看参考答案'; b.disabled = false; });
  });
  on('route_generated', function (msg) {
    var btn = $('plan-generate-btn');
    btn.disabled = false;
    btn.textContent = '✨ 生成学习路线';
    var topics = msg.topics || [];
    if (!topics.length) { showToast('未生成学习路线，请重试', 'error'); return; }
    var lang = msg.language || $('learn-lang-select').value;
    topics.forEach(function (t) {
      if (!state.treeRoots.some(function (r) { return _treeKey(r.topic) === _treeKey(t); })) {
        state.treeRoots.push({ topic: t, lang: lang, content: null, children: [], expanded: true });
      }
    });
    renderAllTree();
    saveTreeToStorage();
    // 自动展开抽屉
    $('tree-drawer').classList.remove('collapsed');
    $('route-cache-section').classList.remove('collapsed');
    showToast('已生成 ' + topics.length + ' 个学习节点（' + lang + '）', 'success');
  });
  on('error', function () {
    document.querySelectorAll('.practice-answer-btn').forEach(function (b) { b.textContent = '💡 查看参考答案'; b.disabled = false; });
    var btn = $('plan-generate-btn');
    if (btn) { btn.disabled = false; btn.textContent = '✨ 生成学习路线'; }
  });
}
