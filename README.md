# AI 编程助理

C++ + Python 实现的 AI 编程纠错与学习工具。

## 功能

- **代码审查**: 提交代码, AI 检测错误并给出建议
- **自由学习**: AI 推测代码意图, 分层次提示
- **定思路学习**: 先描述解题思路, AI 对比思路与代码差异
- **可视化客户端**: 浏览器端 Monaco 编辑器 + 右侧建议面板
- **C++ AST 引擎**: 零 token 成本做语法/类型检查 (可选)

## 快速开始
开始前安装requirements内环境依赖
pip install httpx rich tomli fastapi uvicorn websockets tree-sitter tree-sitter-python tree-sitter-javascript tree-sitter-c tree-sitter-cpp tree-sitter-go tree-sitter-rust tree-sitter-java tree-sitter-typescript tree-sitter-c-sharp tree-sitter-json 
```bash
# 1. 配置 API Key
# 编辑 config.toml, 填入 DeepSeek API Key

# 2. 启动
python -m python.server

# 3. 浏览器打开 http://127.0.0.1:8787
```

## 打包

```bash
# 双击 build.bat → 选择 [5] 一键全部
# 输出: dist/AI-Assistant.exe (无需 Python/LLVM 环境)
```
