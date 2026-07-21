// ═══ markdown.js — 安全 Markdown → HTML ═══
import { escapeHtml } from './utils.js';

export function simpleMarkdown(md) {
  if (!md) return '';

  // 先转义，杜绝 XSS
  var html = escapeHtml(md);

  // 代码块 ```lang\n...```
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, function (_, lang, code) {
    code = code.replace(/\n$/, '');
    return '<pre><code class="lang-' + lang + '">' + code + '</code></pre>';
  });

  // 行内代码 `...`
  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');

  // 标题
  html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>');
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');

  // 粗体 / 斜体（先粗体后斜体，避免重叠）
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[\W])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  // 引用
  html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');

  // 无序列表
  html = html.replace(/((?:^\s*[-*+] .+\n?)+)/gm, function (m) {
    var items = m.trim().split('\n').map(function (l) {
      return '<li>' + l.replace(/^\s*[-*+]\s+/, '') + '</li>';
    }).join('\n');
    return '<ul>\n' + items + '\n</ul>';
  });
  // 有序列表
  html = html.replace(/((?:^\s*\d+\. .+\n?)+)/gm, function (m) {
    var items = m.trim().split('\n').map(function (l) {
      return '<li>' + l.replace(/^\s*\d+\.\s+/, '') + '</li>';
    }).join('\n');
    return '<ol>\n' + items + '\n</ol>';
  });

  // 段落：按空行分割，非块级元素的行包 <p>
  var blocks = html.split(/\n{2,}/);
  html = blocks.map(function (block) {
    var t = block.trim();
    if (!t) return '';
    if (/^\s*<(h[2-4]|pre|ul|ol|blockquote)/.test(t)) return t;
    return '<p>' + t.replace(/\n/g, '<br>') + '</p>';
  }).join('\n');

  return html;
}
