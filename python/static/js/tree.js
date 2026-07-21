// ═══ tree.js — 图形化学习路线树（时间线 + 进度环 + 缓存树） ═══
import { state } from './state.js';
import { $, escapeHtml, escapeAttr, showToast } from './utils.js';

var _learnHandler = null;
var _contentRenderFn = null;
export function onLearnRequest(fn) { _learnHandler = fn; }
export function setContentRenderCallback(fn) { _contentRenderFn = fn; }

// ── 持久化 ───────────────────────────────────────────
var TREE_KEY = 'ai-assistant-tree';

function _normalizeNode(node) {
  if (!node.children) node.children = [];
  if (node.expanded === undefined) node.expanded = false;
  if (!node.topic) node.topic = '';
  node.children.forEach(_normalizeNode);
}

function _save() {
  try { localStorage.setItem(TREE_KEY, JSON.stringify({ roots: state.treeRoots, contentCache: state.treeContentCache, activeTopic: state.activeTreeNode })); } catch (e) {}
}

export function saveTreeToStorage() { _save(); }

export function loadTreeFromStorage() {
  try {
    var r = localStorage.getItem(TREE_KEY); if (!r) return;
    var d = JSON.parse(r);
    if (d.roots) { state.treeRoots = d.roots; state.treeRoots.forEach(_normalizeNode); }
    if (d.contentCache) state.treeContentCache = d.contentCache;
    if (d.activeTopic) state.activeTreeNode = d.activeTopic;
  } catch (e) { /* 旧数据损坏，清空 */ state.treeRoots = []; state.treeContentCache = {}; state.activeTreeNode = null; }
}

function _clearStorage() { try { localStorage.removeItem(TREE_KEY); } catch (e) {} }

// ── 树查找工具 ───────────────────────────────────────
export function _treeKey(t) { return (typeof t === 'string' ? t : String(t || '')).toLowerCase().trim(); }

function _findNodePath(topic, roots, path) {
  roots = roots || state.treeRoots; path = path || [];
  for (var i = 0; i < roots.length; i++) {
    var node = roots[i];
    var np = path.concat([node]);
    if (_treeKey(node.topic) === _treeKey(topic)) return np;
    var kids = node.children || []; if (kids.length) { var f = _findNodePath(topic, kids, np); if (f) return f; }
  }
  return null;
}

export function _findNodeInTree(topic, roots) {
  roots = roots || state.treeRoots;
  for (var i = 0; i < roots.length; i++) {
    var node = roots[i];
    if (_treeKey(node.topic) === _treeKey(topic)) return node;
    var kids = node.children || []; if (kids.length) { var f = _findNodeInTree(topic, kids); if (f) return f; }
  }
  return null;
}

function _expandAncestors(topic, roots, ancestors) {
  roots = roots || state.treeRoots; ancestors = ancestors || [];
  for (var i = 0; i < roots.length; i++) {
    var node = roots[i];
    if (_treeKey(node.topic) === _treeKey(topic)) { ancestors.forEach(function (a) { a.expanded = true; }); return true; }
    ancestors.push(node);
    if (_expandAncestors(topic, node.children || [], ancestors)) return true;
    ancestors.pop();
  }
  return false;
}

function _countAllNodes(roots) {
  roots = roots || state.treeRoots; var c = 0;
  for (var i = 0; i < roots.length; i++) { c++; var kids = roots[i].children || []; if (kids.length) c += _countAllNodes(kids); }
  return c;
}

function getAllCachedNodes(roots) {
  roots = roots || state.treeRoots; var r = [];
  for (var i = 0; i < roots.length; i++) { if (roots[i].content) r.push(roots[i]); var kids = roots[i].children || []; if (kids.length) r.push.apply(r, getAllCachedNodes(kids)); }
  return r;
}

// ── 导航 ─────────────────────────────────────────────
export function navigateToTreeNode(node) {
  state.activeTreeNode = node.topic;
  _expandAncestors(node.topic);
  renderAllTree();
  _save();
  // 选中节点后自动收起抽屉
  $('tree-drawer').classList.add('collapsed');

  var key = _treeKey(node.topic);
  var html = state.treeContentCache[key] || node.content;
  if (html) {
    state.treeContentCache[key] = html;
    node.content = html;
    if (_contentRenderFn) _contentRenderFn(html);
    return;
  }
  if (_learnHandler) _learnHandler(node.topic, node.lang || 'python');
}

// ── 内容保存/导出给 learn.js ─────────────────────────
export function saveContentToTree(html) {
  var topic = state.currentLearnTopic || '学习';
  var lang = state.currentLearnLang || 'python';
  var key = _treeKey(topic);
  var node = _findNodeInTree(topic);
  if (!node) { node = { topic: topic, lang: lang, content: html, children: [], expanded: true }; state.treeRoots.push(node); }
  else { node.content = html; node.expanded = true; }
  node.lang = node.lang || lang;
  state.activeTreeNode = topic;
  state.treeContentCache[key] = html;
  _save();
}

export function extractRoutesFromMarkdown(md) {
  var parentTopic = state.currentLearnTopic || '学习';
  var parentNode = _findNodeInTree(parentTopic);
  if (!parentNode) return;
  var lang = parentNode.lang || state.currentLearnLang || 'python';

  var lines = md.split('\n');
  var items = [];
  var seen = {};
  var metaKw = ['可以学', '接下来', '学完', '下一步', '继续学习'];
  var inSection = false;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (/^#{1,4}\s/.test(line) && (line.includes('学习路线') || line.includes('路线'))) { inSection = true; continue; }
    if (/^#{1,4}\s/.test(line) && inSection) break;
    if (!inSection || !line) continue;
    var text = line.replace(/^[-*+]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
    if (!text || text.length < 3 || metaKw.some(function (k) { return text.startsWith(k); })) continue;
    var key = _treeKey(text);
    if (seen[key]) continue;
    seen[key] = true;
    items.push(text);
  }
  if (!items.length) return;

  // 移除陈旧子节点（无内容且不在新建议中）
  var newKeys = {};
  items.forEach(function (text) { newKeys[_treeKey(text)] = true; });
  parentNode.children = (parentNode.children || []).filter(function (c) {
    return c.content || newKeys[_treeKey(c.topic)];
  });

  // 添加新子节点
  var existingKeys = {};
  parentNode.children.forEach(function (c) { existingKeys[_treeKey(c.topic)] = true; });
  items.forEach(function (text) {
    if (!existingKeys[_treeKey(text)]) {
      parentNode.children.push({ topic: text, lang: lang, content: null, children: [], expanded: false });
    }
  });

  if (parentNode.children.length > 0) parentNode.expanded = true;
}

// ── 路线渲染（时间线 + 进度环） ─────────────────────
function _renderBreadcrumb() {
  if (!state.activeTreeNode) return '';
  var path = _findNodePath(state.activeTreeNode);
  if (!path || path.length <= 1) return '';
  var an = path[path.length - 1];
  if (!an || !an.content) return '';
  var h = '<div class="route-breadcrumb">';
  path.forEach(function (n, i) {
    if (i > 0) h += '<span class="breadcrumb-sep">→</span>';
    h += i === path.length - 1
      ? '<span class="breadcrumb-current">' + escapeHtml(n.topic) + '</span>'
      : '<span class="breadcrumb-link" data-topic="' + escapeAttr(n.topic) + '">' + escapeHtml(n.topic) + '</span>';
  });
  return h + '</div>';
}

function _wireBreadcrumb(container) {
  container.querySelectorAll('.breadcrumb-link').forEach(function (el) {
    el.addEventListener('click', function () {
      var n = _findNodeInTree(this.dataset.topic);
      if (n) navigateToTreeNode(n);
    });
  });
}

// SVG 进度环
function _progressRing(pct) {
  var r = 18, c = 2 * Math.PI * r;
  var offset = c * (1 - pct / 100);
  return '<svg class="ring" width="44" height="44" viewBox="0 0 44 44"><circle class="ring-bg" cx="22" cy="22" r="' + r + '"/><circle class="ring-fill" cx="22" cy="22" r="' + r + '" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/></svg>';
}

function renderRoutes() {
  var container = $('learning-routes');
  if (!container) return;

  var roots = state.treeRoots;
  if (!roots.length) {
    container.innerHTML = '<div class="routes-empty">选择学习方向后，路线自动展开</div>';
    return;
  }

  // 始终展示全部根节点，保留全览
  // 若活跃节点是某个根，则在其下方缩进展示子节点
  var activeNode = state.activeTreeNode ? _findNodeInTree(state.activeTreeNode) : null;
  var isActiveRoot = activeNode && roots.some(function (r) { return _treeKey(r.topic) === _treeKey(activeNode.topic); });

  var allNodes = _countAllNodes(roots);
  var doneCount = getAllCachedNodes().length;
  var pct = allNodes > 0 ? Math.round((doneCount / allNodes) * 100) : 0;

  var bc = '';
  if (state.activeTreeNode && isActiveRoot) bc = _renderBreadcrumb();

  var html = bc;
  html += '<div class="routes-progress">';
  html += _progressRing(pct);
  html += '<div class="routes-progress-info"><div class="routes-progress-title">' + doneCount + '/' + allNodes + ' 完成</div><div class="routes-progress-sub">进度 ' + pct + '%</div></div>';
  html += '</div><div class="route-timeline">';

  var foundPending = false;
  roots.forEach(function (root) {
    var done = !!root.content;
    var isActive = activeNode && _treeKey(root.topic) === _treeKey(activeNode.topic);
    var cls = 'route-item';
    if (done) cls += ' done';
    if (isActive) cls += ' active-root';
    if (!done && !foundPending) { cls += ' next'; foundPending = true; }
    var tag = done ? '已学' : '待学';
    html += '<div class="' + cls + '" data-topic="' + escapeAttr(root.topic) + '"><span class="route-dot"></span><span class="route-label">' + escapeHtml(root.topic) + '</span><span class="route-tag">' + tag + '</span></div>';

    // 活跃根节点下方缩进展示子节点
    if (isActive && (root.children || []).length > 0) {
      (root.children || []).forEach(function (child) {
        var cDone = !!child.content;
        var cCls = 'route-item route-child';
        if (cDone) cCls += ' done';
        if (!cDone && !foundPending) { cCls += ' next'; foundPending = true; }
        var cTag = cDone ? '已学' : '待学';
        html += '<div class="' + cCls + '" data-topic="' + escapeAttr(child.topic) + '" style="padding-left:26px;"><span class="route-dot route-child-dot"></span><span class="route-label">' + escapeHtml(child.topic) + '</span><span class="route-tag">' + cTag + '</span></div>';
      });
    }
  });

  html += '</div>';
  container.innerHTML = html;
  _wireBreadcrumb(container);
}

// 下一章导航：找到第一个待学节点并跳转
function _goToNextChapter() {
  var roots = state.treeRoots;
  if (!roots.length) { showToast('暂无学习路线', 'error'); return; }

  // 广度优先搜索第一个未学节点
  function findFirstPending(nodes) {
    for (var i = 0; i < nodes.length; i++) {
      if (!nodes[i].content) return nodes[i];
    }
    for (var i = 0; i < nodes.length; i++) {
      var found = findFirstPending(nodes[i].children || []);
      if (found) return found;
    }
    return null;
  }

  var next = findFirstPending(roots);
  if (next) {
    navigateToTreeNode(next);
  } else {
    showToast('全部章节已完成 🎉', 'success');
  }
}

// ── 缓存树渲染（展示全部节点：已学 + 待学） ──────────
function _renderCacheNode(node, depth) {
  var kids = node.children || [];
  var hasAnyChildren = kids.length > 0;
  var hasContent = !!node.content;
  var hasCachedChildren = kids.some(function (c) { return c.content; });

  var isCurrent = state.activeTreeNode && _treeKey(state.activeTreeNode) === _treeKey(node.topic);
  var isExpanded = node.expanded !== false;
  var caret = hasAnyChildren ? (isExpanded ? '▼' : '▶') : '';
  var statusClass = isCurrent ? ' current' : '';
  var icon = '';
  var suffix = '';

  if (hasContent) {
    icon = isCurrent ? '🎯' : '📖';
    suffix = '<span class="cache-item-lang">' + escapeHtml(node.lang || '') + '</span>';
    var subDone = kids.filter(function (c) { return c.content; }).length;
    var subTotal = kids.length;
    if (subTotal > 0) {
      suffix += '<span class="node-sub-progress' + (subDone === subTotal ? ' all-done' : '') + '">' + subDone + '/' + subTotal + '</span>';
    }
  } else if (hasAnyChildren) {
    icon = isCurrent ? '🎯' : '📁';
    suffix = '<span class="cache-item-pending">待学</span>';
  } else {
    icon = '○';
    suffix = '<span class="cache-item-pending">待学</span>';
  }

  var h = '';
  h += '<div class="cache-node-row' + statusClass + '" data-topic="' + escapeAttr(node.topic) + '" style="padding-left:' + (12 + depth * 14) + 'px">';
  h += '<span class="cache-caret-icon" data-action="toggle">' + caret + '</span>';
  h += '<span class="cache-item-icon">' + icon + '</span>';
  h += '<span class="cache-item-topic" data-action="navigate">' + escapeHtml(node.topic) + '</span>';
  h += suffix;
  h += '</div>';

  if (hasAnyChildren) {
    h += '<div class="cache-children' + (isExpanded ? '' : ' collapsed') + '">';
    kids.forEach(function (c) { h += _renderCacheNode(c, depth + 1); });
    h += '</div>';
  }
  return h;
}

function renderCache() {
  var container = $('route-cache-list');
  var countEl = $('cache-count');
  var section = $('route-cache-section');
  if (!container) return;

  if (!state.treeRoots.length) {
    countEl.textContent = '';
    container.innerHTML = '<div class="routes-empty" style="padding:6px 14px;">暂无学习路线</div>';
    return;
  }

  // 有路线即自动展开
  section.classList.remove('collapsed');

  var cached = getAllCachedNodes();
  countEl.textContent = (cached.length || 0) + '个';

  var allNodes = _countAllNodes(state.treeRoots);
  var pct = allNodes > 0 ? Math.round((cached.length / allNodes) * 100) : 0;
  var done = cached.length === allNodes;

  var html = '<div class="cache-progress-row"><span class="cache-progress-text">总体进度 ' + cached.length + '/' + allNodes + '</span><span class="cache-progress-badge' + (done ? ' done' : '') + '">' + pct + '%</span></div>';
  state.treeRoots.forEach(function (root) { html += _renderCacheNode(root, 0); });
  container.innerHTML = html;
}

export function renderAllTree() {
  renderRoutes();
  renderCache();
}

// ── 路线按钮注入（learn.js 调用） ────────────────────
export function injectRouteButtons(area) {
  var activeNode = state.activeTreeNode ? _findNodeInTree(state.activeTreeNode) : null;
  var routeTexts = activeNode ? (activeNode.children || []).filter(function (c) { return !c.content; }).map(function (c) { return c.topic; }) : [];
  if (!routeTexts.length) return;
  var routeHeading = null;
  for (var i = 0; i < area.querySelectorAll('h2, h3, h4').length; i++) {
    var el = area.querySelectorAll('h2, h3, h4')[i];
    if (el.textContent.includes('学习路线') || el.textContent.includes('路线')) { routeHeading = el; break; }
  }
  if (!routeHeading) return;
  var exist = area.querySelector('.learn-route-buttons');
  if (exist) exist.remove();
  var container = document.createElement('div');
  container.className = 'learn-route-buttons';
  routeTexts.forEach(function (text) {
    var btn = document.createElement('button');
    btn.className = 'learn-route-btn';
    btn.textContent = '→ ' + text;
    btn.title = '点击选择此学习方向';
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var n = _findNodeInTree(text);
      if (n) { navigateToTreeNode(n); }
      else { $('learn-custom-input').value = text; $('learn-start-btn').click(); }
    });
    container.appendChild(btn);
  });
  routeHeading.parentNode.insertBefore(container, routeHeading.nextSibling);
}

// ── 导入/导出 ────────────────────────────────────────
function exportCache() {
  function strip(nodes) {
    return nodes.map(function (n) { return { topic: n.topic, lang: n.lang || '', children: strip(n.children || []), expanded: n.expanded !== false }; });
  }
  var data = { version: 2, roots: strip(state.treeRoots), contentCache: state.treeContentCache, exportedAt: new Date().toISOString() };
  var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'learning-cache-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('学习缓存已导出 (' + getAllCachedNodes().length + '个节点)', 'success');
}

function importCache() {
  var input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.addEventListener('change', function () {
    var file = this.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      try {
        var data = JSON.parse(ev.target.result);
        var roots, cc;
        if (data.roots && data.contentCache) { roots = data.roots; cc = data.contentCache; }
        else { showToast('无效的缓存文件格式', 'error'); return; }
        function link(nodes) {
          nodes.forEach(function (n) {
            var k = _treeKey(n.topic);
            n.content = n.content || cc[k] || null;
            if (n.content && !cc[k]) cc[k] = n.content;
            n.expanded = n.expanded !== false;
            if (!n.children) n.children = [];
            if (n.children.length > 0) link(n.children);
          });
        }
        link(roots);
        state.treeRoots = roots;
        state.treeContentCache = cc;
        state.activeTreeNode = null;
        renderAllTree();
        _save();
        $('route-cache-section').classList.remove('collapsed');
        showToast('学习缓存已导入 (' + getAllCachedNodes().length + '个节点)', 'success');
      } catch (err) { showToast('文件解析失败: ' + err.message, 'error'); }
    };
    reader.readAsText(file);
  });
  input.click();
}

// ── 事件绑定 ─────────────────────────────────────────
export function init() {
  $('tree-drawer-tab').addEventListener('click', function () {
    $('tree-drawer').classList.toggle('collapsed');
    if (state.editor) setTimeout(function () { state.editor.layout(); }, 220);
  });

  $('next-chapter-tab').addEventListener('click', function () {
    _goToNextChapter();
  });

  $('learning-routes').addEventListener('click', function (e) {
    var el = e.target.closest('.route-item');
    if (el) { var n = _findNodeInTree(el.dataset.topic); if (n) navigateToTreeNode(n); }
  });

  $('route-cache-toggle').addEventListener('click', function () {
    $('route-cache-section').classList.toggle('collapsed');
  });

  $('route-cache-list').addEventListener('click', function (e) {
    var row = e.target.closest('.cache-node-row');
    if (!row) return;
    var topic = row.dataset.topic;
    if (!topic) return;
    if (e.target.closest('[data-action="toggle"]')) {
      var n = _findNodeInTree(topic);
      if (n) { n.expanded = !n.expanded; renderCache(); }
      return;
    }
    var n = _findNodeInTree(topic);
    if (n && n.content) navigateToTreeNode(n);
  });

  $('tree-export-btn').addEventListener('click', exportCache);
  $('tree-import-btn').addEventListener('click', importCache);
  $('tree-clear-btn').addEventListener('click', function () {
    state.treeRoots = [];
    state.treeContentCache = {};
    state.activeTreeNode = null;
    renderAllTree();
    _clearStorage();
    showToast('学习路线已清除', 'success');
  });

  // 点击抽屉外部自动收起
  document.addEventListener('click', function (e) {
    var drawer = $('tree-drawer');
    if (!drawer || drawer.classList.contains('collapsed')) return;
    if (drawer.contains(e.target)) return;
    drawer.classList.add('collapsed');
    if (state.editor) setTimeout(function () { state.editor.layout(); }, 50);
  });
}
