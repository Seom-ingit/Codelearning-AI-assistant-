// ═══ utils.js — 通用工具 ═══

export const $ = (id) => document.getElementById(id);

export function escapeHtml(v) {
  const d = document.createElement('div');
  d.textContent = v == null ? '' : String(v);
  return d.innerHTML;
}

export function sanitizeHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = html;
  var scripts = d.querySelectorAll('script, iframe, object, embed, style, link, [onerror], [onload], [onclick], [onmouseover]');
  scripts.forEach(function (el) { el.remove(); });
  return d.innerHTML;
}

export function escapeAttr(v) {
  const s = v == null ? '' : String(v);
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;');
}

var MODULE_KEYWORDS = {
  python: ['flask','django','fastapi','numpy','pandas','matplotlib','seaborn','scipy',
    'scikit-learn','sklearn','tensorflow','torch','pytorch','keras','requests',
    'beautifulsoup','scrapy','selenium','asyncio','aiohttp','sqlalchemy','sqlite3',
    'pytest','unittest','celery','redis','pymongo','pillow','opencv','click','typer',
    'rich','loguru','pydantic','httpx','starlette','uvicorn','gunicorn','jinja2',
    'werkzeug','click','fastapi','flask','django','bottle','tornado','sanic',
    'asyncpg','aiomysql','motor','arrow','pendulum','dateutil','tqdm','numba',
    'cython','cffi','ctypes','dataclasses','attrs','lxml','pyyaml','toml','json',
    're','os','sys','math','datetime','collections','itertools','functools','pathlib',
    'shutil','glob','subprocess','multiprocessing','threading','typing','enum'],
  javascript: ['express','react','vue','angular','next','nuxt','svelte','jquery',
    'axios','lodash','moment','dayjs','chalk','commander','inquirer','ora','fs-extra',
    'ws','socket.io','passport','bcrypt','jsonwebtoken','mongoose','sequelize','typeorm',
    'prisma','redux','mobx','jest','mocha','chai','cypress','webpack','vite','rollup',
    'babel','eslint','prettier','nodemon','pm2','dotenv','cors','helmet','morgan',
    'body-parser','cookie-parser','multer','sharp','cheerio','puppeteer','playwright'],
  cpp: ['boost','eigen','opencv','poco','fmt','spdlog','nlohmann_json','range-v3',
    'catch2','gtest','tbb','folly','absl','grpc','protobuf','cpr','httplib',
    'sqlite3','mysql-connector','qt5','qt6','wxwidgets','sdl2','glfw','glew',
    'assimp','bullet3','imgui','entt','cereal','yaml-cpp','tomlplusplus'],
  java: ['spring','spring-boot','spring-cloud','mybatis','hibernate','jpa','jdbc',
    'lombok','jackson','gson','slf4j','logback','log4j','junit','mockito','testng',
    'selenium','rest-assured','assertj','hamcrest','maven','gradle','tomcat','jetty',
    'netty','rxjava','reactor','kafka','rabbitmq','elasticsearch','caffeine'],
};

var MODULE_KEYWORDS_FLAT = {};
Object.keys(MODULE_KEYWORDS).forEach(function (lang) {
  MODULE_KEYWORDS[lang].forEach(function (name) { MODULE_KEYWORDS_FLAT[name] = lang; });
});

export function extractModules(text) {
  if (!text) return [];
  var modules = [];
  var seen = {};
  var lower = text.toLowerCase();

  // 1. Known library names mentioned in text
  Object.keys(MODULE_KEYWORDS_FLAT).forEach(function (name) {
    if (lower.indexOf(name) !== -1) {
      if (!seen[name]) { seen[name] = true; modules.push({ name: name, lang: MODULE_KEYWORDS_FLAT[name] }); }
    }
  });

  // 2. Python: import X / from X import Y
  var re = /(?:^|\n)\s*(?:import\s+(\w+)|from\s+(\w+(?:\.\w+)*)\s+import)/g;
  var m;
  while ((m = re.exec(text)) !== null) {
    var name = m[1] || m[2].split('.')[0];
    if (name && !seen[name] && name !== 'typing') {
      seen[name] = true;
      modules.push({ name: name, lang: 'python' });
    }
  }

  // 3. JS: const x = require('x') / import x from 'x'
  re = /(?:require\(['"](\w[\w-_\/]*)['"]\)|from\s+['"](\w[\w-_\/]*)['"])/g;
  while ((m = re.exec(text)) !== null) {
    var name = m[1] || m[2];
    if (name && !seen[name]) { seen[name] = true; modules.push({ name: name, lang: 'javascript' }); }
  }

  // 4. C/C++: #include <X>
  re = /#include\s*<([^>]+)>/g;
  while ((m = re.exec(text)) !== null) {
    if (m[1] && !seen[m[1]]) { seen[m[1]] = true; modules.push({ name: m[1], lang: 'cpp' }); }
  }

  // 5. Rust: use X / extern crate X
  re = /(?:^|\n)\s*(?:use\s+(\w+)|extern\s+crate\s+(\w+))/g;
  while ((m = re.exec(text)) !== null) {
    var name = m[1] || m[2];
    if (name && !seen[name]) { seen[name] = true; modules.push({ name: name, lang: 'rust' }); }
  }

  // 6. Go: import "X" / import ("X")
  re = /import\s+(?:\("?)?(\w[\w-\/]+\w)/g;
  while ((m = re.exec(text)) !== null) {
    if (m[1] && !seen[m[1]] && !/^[a-z]$/.test(m[1])) {
      seen[m[1]] = true; modules.push({ name: m[1], lang: 'go' });
    }
  }

  // 7. Capitalized proper nouns commonly used as library names (Flask style)
  // Only pick names that appear 2+ times to avoid false positives
  var capCount = {};
  re = /\b([A-Z][a-z]+)\b/g;
  while ((m = re.exec(text)) !== null) {
    if (m[1].length >= 3) { capCount[m[1]] = (capCount[m[1]] || 0) + 1; }
  }
  Object.keys(capCount).forEach(function (name) {
    if (capCount[name] >= 2 && !seen[name.toLowerCase()] && !seen[name]) {
      seen[name] = true;
      modules.push({ name: name, lang: 'library' });
    }
  });

  modules.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return modules;
}

var COMMON_FUNCTIONS = {
  flask: [
    {fn:'Flask()', desc:'创建 Flask 应用实例'},
    {fn:'route()', desc:'注册 URL 路由的处理函数'},
    {fn:'run()', desc:'启动开发服务器'},
    {fn:'render_template()', desc:'渲染 Jinja2 模板文件'},
    {fn:'redirect()', desc:'重定向到指定 URL'},
    {fn:'url_for()', desc:'根据函数名生成 URL'},
    {fn:'jsonify()', desc:'返回 JSON 响应'},
    {fn:'abort()', desc:'中断请求并返回错误码'},
    {fn:'make_response()', desc:'构造自定义响应对象'},
    {fn:'send_file()', desc:'发送文件给客户端'},
    {fn:'flash()', desc:'向下次请求发送消息'},
    {fn:'session', desc:'会话对象，存储用户数据'},
    {fn:'g', desc:'应用上下文全局变量'},
    {fn:'request', desc:'当前请求对象'},
  ],
  django: [
    {fn:'HttpResponse()', desc:'返回 HTTP 响应'},
    {fn:'render()', desc:'渲染模板并返回 HTML'},
    {fn:'redirect()', desc:'重定向'},
    {fn:'get_object_or_404()', desc:'查询对象或返回 404'},
    {fn:'reverse()', desc:'根据名称解析 URL'},
    {fn:'QuerySet', desc:'数据库查询结果集'},
    {fn:'Model.save()', desc:'保存模型实例到数据库'},
    {fn:'Model.objects.filter()', desc:'过滤查询'},
    {fn:'login()', desc:'用户登录认证'},
    {fn:'authenticate()', desc:'验证用户凭据'},
    {fn:'path()', desc:'定义 URL 路由'},
  ],
  fastapi: [
    {fn:'FastAPI()', desc:'创建 FastAPI 应用'},
    {fn:'@app.get()', desc:'注册 GET 路由'},
    {fn:'@app.post()', desc:'注册 POST 路由'},
    {fn:'@app.put()', desc:'注册 PUT 路由'},
    {fn:'@app.delete()', desc:'注册 DELETE 路由'},
    {fn:'Depends()', desc:'声明依赖注入'},
    {fn:'Query()', desc:'声明查询参数'},
    {fn:'Path()', desc:'声明路径参数'},
    {fn:'Body()', desc:'声明请求体参数'},
    {fn:'HTTPException()', desc:'抛出 HTTP 错误'},
    {fn:'JSONResponse()', desc:'返回 JSON 响应'},
    {fn:'UploadFile()', desc:'接收上传文件'},
  ],
  requests: [
    {fn:'get()', desc:'发送 GET 请求'},
    {fn:'post()', desc:'发送 POST 请求'},
    {fn:'put()', desc:'发送 PUT 请求'},
    {fn:'delete()', desc:'发送 DELETE 请求'},
    {fn:'Session()', desc:'持久化会话对象'},
    {fn:'Response.json()', desc:'解析 JSON 响应体'},
    {fn:'Response.text', desc:'获取文本响应体'},
    {fn:'Response.status_code', desc:'获取状态码'},
    {fn:'Response.headers', desc:'获取响应头'},
  ],
  numpy: [
    {fn:'array()', desc:'创建数组'},
    {fn:'zeros()', desc:'创建全零数组'},
    {fn:'ones()', desc:'创建全一数组'},
    {fn:'linspace()', desc:'创建等间隔序列'},
    {fn:'arange()', desc:'创建范围序列'},
    {fn:'reshape()', desc:'改变数组形状'},
    {fn:'dot()', desc:'矩阵点积'},
    {fn:'sum()', desc:'求和'},
    {fn:'mean()', desc:'求均值'},
    {fn:'std()', desc:'求标准差'},
    {fn:'where()', desc:'条件索引'},
    {fn:'argmax()', desc:'最大值索引'},
  ],
  pandas: [
    {fn:'DataFrame()', desc:'创建数据框'},
    {fn:'read_csv()', desc:'读取 CSV 文件'},
    {fn:'head()', desc:'查看前 N 行'},
    {fn:'info()', desc:'数据概览信息'},
    {fn:'describe()', desc:'统计摘要'},
    {fn:'groupby()', desc:'分组聚合'},
    {fn:'merge()', desc:'合并数据框'},
    {fn:'dropna()', desc:'删除缺失值'},
    {fn:'fillna()', desc:'填充缺失值'},
    {fn:'apply()', desc:'逐行/逐列应用函数'},
    {fn:'value_counts()', desc:'统计唯一值频次'},
    {fn:'plot()', desc:'快速绘图'},
  ],
  matplotlib: [
    {fn:'plot()', desc:'绘制折线图'},
    {fn:'scatter()', desc:'绘制散点图'},
    {fn:'bar()', desc:'绘制柱状图'},
    {fn:'hist()', desc:'绘制直方图'},
    {fn:'subplots()', desc:'创建子图布局'},
    {fn:'figure()', desc:'创建图形对象'},
    {fn:'xlabel()', desc:'设置 X 轴标签'},
    {fn:'ylabel()', desc:'设置 Y 轴标签'},
    {fn:'title()', desc:'设置图表标题'},
    {fn:'legend()', desc:'显示图例'},
    {fn:'savefig()', desc:'保存图表'},
    {fn:'show()', desc:'显示图表'},
  ],
  tensorflow: [
    {fn:'tf.keras.Sequential()', desc:'顺序模型容器'},
    {fn:'tf.keras.layers.Dense()', desc:'全连接层'},
    {fn:'tf.keras.layers.Conv2D()', desc:'二维卷积层'},
    {fn:'Model.compile()', desc:'配置训练参数'},
    {fn:'Model.fit()', desc:'训练模型'},
    {fn:'Model.evaluate()', desc:'评估模型'},
    {fn:'Model.predict()', desc:'预测'},
    {fn:'tf.data.Dataset', desc:'数据管道'},
  ],
  pytorch: [
    {fn:'torch.Tensor()', desc:'创建张量'},
    {fn:'torch.nn.Linear()', desc:'全连接层'},
    {fn:'torch.nn.Conv2d()', desc:'二维卷积层'},
    {fn:'nn.Module', desc:'神经网络基类'},
    {fn:'torch.optim.Adam()', desc:'Adam 优化器'},
    {fn:'DataLoader()', desc:'数据加载器'},
    {fn:'torch.save()', desc:'保存模型'},
    {fn:'torch.load()', desc:'加载模型'},
    {fn:'torch.cat()', desc:'拼接张量'},
  ],
  scikitlearn: [
    {fn:'train_test_split()', desc:'分割训练/测试集'},
    {fn:'StandardScaler()', desc:'标准化特征'},
    {fn:'LinearRegression()', desc:'线性回归'},
    {fn:'LogisticRegression()', desc:'逻辑回归'},
    {fn:'SVC()', desc:'支持向量机'},
    {fn:'RandomForestClassifier()', desc:'随机森林分类'},
    {fn:'KMeans()', desc:'K 均值聚类'},
    {fn:'PCA()', desc:'主成分分析降维'},
  ],
  sqlalchemy: [
    {fn:'create_engine()', desc:'创建数据库引擎'},
    {fn:'Column()', desc:'定义表列'},
    {fn:'ForeignKey()', desc:'定义外键'},
    {fn:'relationship()', desc:'定义关系'},
    {fn:'session.add()', desc:'添加记录'},
    {fn:'session.commit()', desc:'提交事务'},
    {fn:'session.query()', desc:'查询记录'},
    {fn:'declarative_base()', desc:'声明式基类'},
  ],
  redis: [
    {fn:'Redis()', desc:'创建 Redis 连接'},
    {fn:'set()', desc:'设置键值'},
    {fn:'get()', desc:'获取键值'},
    {fn:'delete()', desc:'删除键'},
    {fn:'exists()', desc:'检查键是否存在'},
    {fn:'expire()', desc:'设置过期时间'},
    {fn:'hset()', desc:'设置哈希字段'},
    {fn:'hget()', desc:'获取哈希字段'},
    {fn:'lpush()', desc:'列表左侧插入'},
    {fn:'rpush()', desc:'列表右侧插入'},
    {fn:'lrange()', desc:'列表范围获取'},
    {fn:'publish()', desc:'发布消息'},
  ],
  express: [
    {fn:'express()', desc:'创建 Express 应用'},
    {fn:'app.get()', desc:'注册 GET 路由'},
    {fn:'app.post()', desc:'注册 POST 路由'},
    {fn:'app.use()', desc:'注册中间件'},
    {fn:'app.listen()', desc:'启动服务器'},
    {fn:'Router()', desc:'创建路由模块'},
    {fn:'res.json()', desc:'返回 JSON'},
    {fn:'res.send()', desc:'发送响应'},
    {fn:'next()', desc:'传递控制权'},
  ],
  react: [
    {fn:'useState()', desc:'声明状态变量'},
    {fn:'useEffect()', desc:'处理副作用'},
    {fn:'useContext()', desc:'访问上下文'},
    {fn:'useReducer()', desc:'复杂状态管理'},
    {fn:'useRef()', desc:'引用 DOM 或值'},
    {fn:'useMemo()', desc:'缓存计算结果'},
    {fn:'useCallback()', desc:'缓存函数引用'},
    {fn:'React.memo()', desc:'组件性能优化'},
    {fn:'Suspense', desc:'延迟加载占位'},
  ],
  vue: [
    {fn:'createApp()', desc:'创建 Vue 应用'},
    {fn:'ref()', desc:'创建响应式引用'},
    {fn:'reactive()', desc:'创建响应式对象'},
    {fn:'computed()', desc:'计算属性'},
    {fn:'watch()', desc:'监听数据变化'},
    {fn:'onMounted()', desc:'组件挂载钩子'},
    {fn:'provide()', desc:'提供依赖'},
    {fn:'inject()', desc:'注入依赖'},
    {fn:'nextTick()', desc:'下次 DOM 更新'},
  ],
  axios: [
    {fn:'axios.get()', desc:'发送 GET 请求'},
    {fn:'axios.post()', desc:'发送 POST 请求'},
    {fn:'axios.put()', desc:'发送 PUT 请求'},
    {fn:'axios.delete()', desc:'发送 DELETE 请求'},
    {fn:'axios.create()', desc:'创建自定义实例'},
    {fn:'axios.interceptors', desc:'拦截请求/响应'},
    {fn:'axios.CancelToken()', desc:'取消请求'},
  ],
  mongoose: [
    {fn:'mongoose.connect()', desc:'连接 MongoDB'},
    {fn:'mongoose.model()', desc:'定义模型'},
    {fn:'Schema()', desc:'定义数据模式'},
    {fn:'Model.find()', desc:'查询文档'},
    {fn:'Model.findById()', desc:'按 ID 查询'},
    {fn:'Model.create()', desc:'创建文档'},
    {fn:'Model.updateOne()', desc:'更新文档'},
    {fn:'Model.deleteOne()', desc:'删除文档'},
  ],
  springboot: [
    {fn:'@SpringBootApplication', desc:'Spring Boot 主入口'},
    {fn:'@RestController', desc:'REST 控制器'},
    {fn:'@RequestMapping', desc:'请求映射'},
    {fn:'@GetMapping', desc:'GET 请求映射'},
    {fn:'@PostMapping', desc:'POST 请求映射'},
    {fn:'@Autowired', desc:'自动注入依赖'},
    {fn:'@Service', desc:'服务层注解'},
    {fn:'@Entity', desc:'实体类注解'},
    {fn:'JpaRepository', desc:'JPA 数据库操作'},
  ],
};

export function getCommonFunctions(moduleName) {
  var key = moduleName.toLowerCase().replace(/[-_.\s]/g, '');
  for (var name in COMMON_FUNCTIONS) {
    if (name === key) return COMMON_FUNCTIONS[name];
    // Also match if module name contains the key
    if (key.indexOf(name) !== -1) return COMMON_FUNCTIONS[name];
  }
  return null;
}

export function confirmDialog(message) {
  return new Promise(function (resolve) {
    var overlay = document.createElement('div');
    overlay.className = 'api-setup-overlay';
    overlay.style.zIndex = '2200';
    overlay.innerHTML =
      '<div class="confirm-card">' +
      '<div class="confirm-title">⚠️ 确认操作</div>' +
      '<div class="confirm-msg">' + escapeHtml(message) + '</div>' +
      '<div class="confirm-actions">' +
      '<button class="btn-small confirm-cancel" style="cursor:pointer;">取消</button>' +
      '<button class="btn-primary confirm-ok" style="cursor:pointer;">确定</button>' +
      '</div></div>';
    document.body.appendChild(overlay);
    function cleanup(result) {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      resolve(result);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); cleanup(false); }
      if (e.key === 'Enter') { e.preventDefault(); cleanup(true); }
    }
    overlay.querySelector('.confirm-ok').addEventListener('click', function () { cleanup(true); });
    overlay.querySelector('.confirm-cancel').addEventListener('click', function () { cleanup(false); });
    overlay.addEventListener('click', function (e) { if (e.target === overlay) cleanup(false); });
    document.addEventListener('keydown', onKey);
  });
}

export function cleanTitle(t) {
  if (t == null) return '';
  return String(t)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#+\s+/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .trim();
}

let _toastTimer = null;
export function showToast(msg, type) {
  type = type || 'info';
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast ' + type;
  t.classList.remove('hidden');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 3000);
}
