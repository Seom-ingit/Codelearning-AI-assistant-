# AST 引擎构建指南

## 当前环境需求

| 工具 | 安装方式 | 位置 |
|------|----------|------|
| MSVC (VS 2022) | Visual Studio Installer | `C:\Program Files\Microsoft Visual Studio\2022\Professional\` |
| LLVM + Clang C API | `winget install LLVM.LLVM` | `C:\Program Files\LLVM\` |
| CMake | `winget install Kitware.CMake` | `C:\Program Files\CMake\bin\` |
| pybind11 | `pip install pybind11` | Python site-packages |

## 构建步骤

```powershell
cd ai-coding-assistant\cpp

# 1. 获取 pybind11 cmake 路径
python -c "import pybind11; print(pybind11.get_cmake_dir())"
# 输出示例: C:\Users\xxx\AppData\Roaming\Python\Python314\site-packages\pybind11\share\cmake\pybind11

# 2. 配置（将下方路径替换为实际 pybind11 cmake 路径）
& "C:\Program Files\CMake\bin\cmake.exe" -B build -G "Visual Studio 17 2022" -A x64 `
  -Dpybind11_DIR="C:\Users\17275\AppData\Roaming\Python\Python314\site-packages\pybind11\share\cmake\pybind11"

# 3. 编译
& "C:\Program Files\CMake\bin\cmake.exe" --build build --config Release

# 4. 部署（复制到 python 目录）
Copy-Item ".\build\Release\_ast_bindings.cp*-win_amd64.pyd" -Destination "..\python\_ast_bindings.pyd"
Copy-Item ".\build\Release\ast_analyzer.dll" -Destination "..\python\ast_analyzer.dll"
Copy-Item "C:\Program Files\LLVM\bin\libclang.dll" -Destination "..\python\libclang.dll"
```

## 验证

```powershell
python -c "from python.ast_bridge import is_available, analyze_code; print(is_available()); r = analyze_code('int main() { int x; return 0; }'); print(r.findings)"
# 输出: True
# 输出: [warning] line 1: unused variable 'x'
```

## 架构说明

```
Python (ast_bridge.py)
    → _ast_bindings.pyd  (pybind11 绑定)
        → ast_analyzer.dll  (C++ AST 分析)
            → libclang.dll   (LLVM C API)

CLI / Server 中使用:
    from python.ast_bridge import analyze_code, analyze_file
    result = analyze_code(code, "cpp")
    for f in result.findings:
        print(f"[{f.severity}] 第{f.line}行: {f.message}")
```

## 与 Python 核心的关系

AST 引擎是**可选加速模块**：
- 未编译时：`ast_bridge.is_available()` 返回 `False`，Python 核心正常工作
- 编译后：语法/类型错误在 AST 层直接检测，无需消耗 LLM token

## 当前检测能力

| 检测类型 | 示例 | 由 AST | 由 LLM |
|---------|------|--------|--------|
| 语法错误 | 缺分号、括号不匹配 | ✅ | ✅ |
| 类型错误 | 参数类型不匹配 | ✅ | ✅ |
| 未使用变量 | `int x;` 无后续使用 | ✅ | ✅ |
| 逻辑错误 | 数组越界、off-by-one | ❌ | ✅ |
| 安全漏洞 | 缓冲区溢出、SQL 注入 | ❌ | ✅ |
| 性能问题 | 不必要的拷贝、O(n²) | ❌ | ✅ |
