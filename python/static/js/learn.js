// ═══ learn.js — 专题学习内容流 ═══
import { state } from './state.js';
import { $, escapeHtml, showToast } from './utils.js';
import { send, on } from './ws.js';
import { simpleMarkdown } from './markdown.js';
import { saveContentToTree, extractRoutesFromMarkdown, injectRouteButtons, renderAllTree, saveTreeToStorage, setContentRenderCallback, onLearnRequest, _treeKey } from './tree.js';
import { ensureOutputShown, clearDeepResults, renderFuncAndModuleLib } from './analysis.js';

var _learnBuffer = '';

// ── 预设学习路线 ────────────────────────────────────
var PRESET_ROUTES = {
  python: [
    { name: 'Python 入门', tier: 'basic', nodes: ['变量与类型', '条件判断', '循环', '列表与元组', '函数定义', '输入输出', '调试基础'] },
    { name: 'Python 入门到进阶', tier: 'basic', nodes: ['变量与数据类型', '条件与循环', '函数定义', '面向对象', '装饰器与闭包', '异步编程 (asyncio)', '类型注解'] },
    { name: 'Python Web 开发', tier: 'advanced', nodes: ['HTTP 基础', 'FastAPI 入门', '路由与中间件', '数据库操作', 'RESTful API'] },
    { name: 'Python 数据分析', tier: 'advanced', nodes: ['NumPy 基础', 'Pandas 入门', '数据清洗', '可视化', '聚合分析'] },
    { name: '网络爬虫开发', tier: 'advanced', nodes: ['requests 库', 'BeautifulSoup 解析', 'Scrapy 框架', '反爬策略应对', '数据存储'] },
    { name: 'GUI 桌面应用', tier: 'advanced', nodes: ['Tkinter 入门', 'PyQt 基础', '事件驱动模型', '布局管理', '打包分发 (PyInstaller)'] },
    { name: '自动化测试', tier: 'advanced', nodes: ['unittest 框架', 'pytest 进阶', 'Selenium UI 测试', 'Mock 与 Fixture', 'CI 集成'] },
    { name: 'Python 自动化脚本', tier: 'specialized', nodes: ['文件操作', '正则表达式', '网络请求', '数据解析', '定时任务'] },
    { name: 'Python 机器学习入门', tier: 'specialized', nodes: ['NumPy 基础', 'Pandas 数据处理', '数据可视化', '线性回归', '分类算法'] },
    { name: '后端架构进阶', tier: 'specialized', nodes: ['异步框架 (Sanito/Starlette)', '消息队列 (RabbitMQ/Redis)', '缓存策略', '微服务拆分', 'Docker 部署'] },
  ],
  cpp: [
    { name: 'C++ 入门', tier: 'basic', nodes: ['变量与类型', '输入输出', '条件判断', '循环', '数组', '函数', '调试基础'] },
    { name: 'C++ 基础到现代', tier: 'basic', nodes: ['指针与引用', '类与对象', 'STL 容器', '智能指针', '模板与泛型', '移动语义', '并发编程'] },
    { name: 'C++ 数据结构', tier: 'advanced', nodes: ['动态数组', '链表', '栈与队列', '二叉树', '哈希表', '排序算法'] },
    { name: 'Qt GUI 开发', tier: 'advanced', nodes: ['信号与槽机制', 'QWidget 基础', 'QML 声明式 UI', '事件循环', '自定义控件'] },
    { name: 'Linux 网络编程', tier: 'advanced', nodes: ['socket API', 'epoll 多路复用', 'Reactor 模式', 'Protobuf 序列化', '自研简易 RPC'] },
    { name: 'C++ 系统编程', tier: 'specialized', nodes: ['内存管理', '多线程', '网络编程', '设计模式', '性能优化'] },
    { name: 'C++ 游戏开发入门', tier: 'specialized', nodes: ['图形基础', '渲染循环', '输入处理', '物理模拟', '音效播放'] },
    { name: '性能优化与调优', tier: 'specialized', nodes: ['性能分析工具 (perf/VTune)', '缓存友好编程', 'SIMD 向量化', '内存池与对象池', 'Profile-Guided Optimization'] },
  ],
  c: [
    { name: 'C 入门', tier: 'basic', nodes: ['变量与类型', '输入输出', '条件判断', '循环', '数组', '函数', '指针初识'] },
    { name: 'C 语言核心', tier: 'advanced', nodes: ['指针与内存', '结构体', '文件操作', '动态内存', '预处理器'] },
    { name: '数据结构与算法', tier: 'advanced', nodes: ['链表与数组', '栈与队列', '树与图', '排序与搜索', '动态规划'] },
    { name: '嵌入式开发', tier: 'specialized', nodes: ['交叉编译环境', '寄存器编程', '中断处理', 'RTOS 入门', '驱动开发基础'] },
  ],
  javascript: [
    { name: 'JavaScript 入门', tier: 'basic', nodes: ['变量与类型', '条件判断', '循环', '数组与对象', '函数', 'DOM 操作', '调试基础'] },
    { name: 'JavaScript 核心', tier: 'advanced', nodes: ['作用域与闭包', '原型链', 'Promise', 'ES6+', '事件循环'] },
    { name: 'Node.js 后端', tier: 'advanced', nodes: ['模块系统', 'Express', '中间件', '数据库', 'REST API'] },
    { name: 'Vue.js 前端开发', tier: 'advanced', nodes: ['响应式原理', '组件化开发', 'Vue Router', 'Pinia 状态管理', '组合式 API'] },
    { name: 'React 前端开发', tier: 'specialized', nodes: ['JSX 语法', '组件化', '状态管理', 'Hooks', '路由'] },
    { name: '网络 API 与数据请求', tier: 'specialized', nodes: ['Fetch API', 'Axios 库', 'RESTful 接口', 'WebSocket', '鉴权'] },
    { name: '前端工程化', tier: 'specialized', nodes: ['Webpack 配置', 'Vite 构建', 'Babel 转译', 'CI/CD 流水线', 'Monorepo 管理'] },
    { name: '全栈实战项目', tier: 'specialized', nodes: ['Next.js 框架', 'Prisma ORM', '认证与授权', '部署与运维', 'Serverless 架构'] },
  ],
  typescript: [
    { name: 'TypeScript 入门', tier: 'basic', nodes: ['变量与类型', '接口', '函数', '类', '泛型初识', '工具类型'] },
    { name: 'TypeScript 进阶', tier: 'advanced', nodes: ['类型系统', '泛型', '工具类型', '装饰器', '声明文件'] },
    { name: 'TypeScript 项目实战', tier: 'advanced', nodes: ['类型体操进阶', '声明文件编写', '项目配置 (tsconfig)', '工程化规范'] },
    { name: 'TypeScript 全栈', tier: 'specialized', nodes: ['tRPC 类型安全通信', 'Next.js + TypeScript', 'Prisma 类型生成', '端到端类型安全'] },
  ],
  go: [
    { name: 'Go 入门', tier: 'basic', nodes: ['变量与类型', '条件循环', '函数', '结构体', '接口', '包管理'] },
    { name: 'Go Web 开发', tier: 'advanced', nodes: ['net/http 服务器', '路由处理', '中间件', '模板渲染', '数据库操作'] },
    { name: 'Go 并发进阶', tier: 'advanced', nodes: ['goroutine 深入', 'Channel 模式', 'sync 包', '并发设计模式', '性能调优'] },
    { name: '微服务开发', tier: 'advanced', nodes: ['gRPC 通信', '服务注册与发现', '链路追踪 (OpenTelemetry)', '配置中心', 'K8s 部署'] },
    { name: '云原生开发', tier: 'specialized', nodes: ['Operator 模式', 'CNCF 生态项目', 'K8s API 开发', '自定义控制器', '云原生存储'] },
  ],
  rust: [
    { name: 'Rust 入门', tier: 'basic', nodes: ['变量与类型', '函数', '控制流', '结构体', '枚举', '匹配模式'] },
    { name: 'Rust 核心', tier: 'advanced', nodes: ['所有权', '借用', '生命周期', '错误处理', 'trait', '泛型'] },
    { name: 'Web 开发', tier: 'advanced', nodes: ['Actix-web 入门', 'axum 框架', '数据库 (sqlx/diesel)', '序列化 (serde)', 'JWT 鉴权'] },
    { name: 'CLI 与工具开发', tier: 'specialized', nodes: ['clap 参数解析', 'anyhow 错误处理', '集成测试', '发布与分发', '性能优化'] },
  ],
  java: [
    { name: 'Java 入门', tier: 'basic', nodes: ['变量与类型', '条件循环', '数组', '方法', '类与对象', '包管理', '调试基础'] },
    { name: 'Java 核心', tier: 'advanced', nodes: ['类与对象', '继承', '集合框架', '异常处理', 'IO', '多线程'] },
    { name: 'Spring Boot 开发', tier: 'advanced', nodes: ['IoC 与 DI', 'AOP 面向切面', 'MyBatis 数据访问', 'Spring Security', 'RESTful API'] },
    { name: '微服务与云原生', tier: 'specialized', nodes: ['Spring Cloud 组件', 'Docker 容器化', 'K8s 编排', '配置中心 (Nacos)', '服务网格'] },
    { name: 'Android 开发', tier: 'specialized', nodes: ['Activity 生命周期', 'Jetpack Compose', '网络请求 (Retrofit)', '本地存储 (Room)', '应用发布'] },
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
  s.value = '';
  state.treeRoots = [];
  state.treeContentCache = {};
  state.activeTreeNode = null;
  preset.nodes.forEach(function (topic) {
    state.treeRoots.push({ topic: topic, lang: lang, content: null, children: [], expanded: true });
  });
  $('learn-custom-input').value = '';
  $('learn-custom-clear').classList.add('hidden');
  renderAllTree();
  $('tree-drawer').classList.remove('collapsed');
  $('route-cache-section').classList.remove('collapsed');
  saveTreeToStorage();
  showToast('已加载「' + preset.name + '」（' + preset.nodes.length + '个节点）', 'success');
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

function renderLearnError(message) {
  ensureOutputShown();
  var d = document.createElement('div');
  d.className = 'section-block error-panel';
  d.innerHTML = '<div class="section-title warning">❌ 生成失败</div><div class="stream-text">' + escapeHtml(message) + '</div>' +
    '<div class="error-actions"><button class="btn-small retry-btn">🔄 重试</button></div>';
  d.querySelector('.retry-btn').addEventListener('click', function () {
    startLearning();
  });
  var area = document.getElementById('learn-content-area');
  var out = $('results-output');
  if (area) area.appendChild(d);
  else if (out) out.appendChild(d);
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
  renderFuncAndModuleLib();
}

// ── 参考答案 ────────────────────────────────────────
export function injectPracticeButton(area) {
  if (area.querySelector('.practice-answer-btn')) return;
  var h2s = area.querySelectorAll('h2, h3');
  for (var i = 0; i < h2s.length; i++) {
    var txt = h2s[i].textContent || '';
    if (!txt.includes('练习') && !txt.includes('练') && !txt.includes('实践') && !txt.includes('作业') && !txt.includes('题目') && !txt.includes('Exercise') && !txt.includes('Practice')) continue;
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
  on('error', function (msg) {
    if (msg.source && msg.source !== 'learn' && msg.source !== 'plan') return;
    document.querySelectorAll('.practice-answer-btn').forEach(function (b) { b.textContent = '💡 查看参考答案'; b.disabled = false; });
    var btn = $('plan-generate-btn');
    if (btn) { btn.disabled = false; btn.textContent = '✨ 生成学习路线'; }
    if (msg.source === 'learn') renderLearnError(msg.message || '请求失败，请重试');
  });
}
