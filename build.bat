@echo off
chcp 65001 >nul
title AI 编程助理 - 打包 EXE
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo.
echo   ╔══════════════════════════════════════════════╗
echo   ║        AI 编程助理 - 打包为 EXE               ║
echo   ╚══════════════════════════════════════════════╝
echo.

echo   ═══ 检查依赖 ═══

python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo   ❌ Python 未安装或未添加到 PATH
    pause && exit /b 1
)

pip show pyinstaller >nul 2>&1
if %errorlevel% neq 0 (
    echo   安装 PyInstaller...
    pip install pyinstaller --quiet
)

echo   ✅ Python 环境就绪

REM Check optional C++ DLLs
set "HAS_CPP=0"
if exist "python\_ast_bindings.pyd" if exist "python\ast_analyzer.dll" if exist "python\libclang.dll" (
    set "HAS_CPP=1"
    echo   ✅ C++ AST DLL: 已检测到, 将打包
) else (
    echo   ⚠ C++ AST DLL: 未检测到, 打包纯 Python 版本
    echo     (功能不受影响, AST 引擎仅用于加速 C/C++)
)

echo.
echo   ═══ 开始打包 (约 2-3 分钟) ═══
echo.

pyinstaller --clean --noconfirm AI-Assistant.spec

if %errorlevel% neq 0 (
    echo.
    echo   ❌ 打包失败
    pause && exit /b 1
)

echo.
echo   ════════════════════════════════════════════════════
echo     ✅ 打包完成!
echo.
echo     输出: dist\AI-Assistant.exe
echo.
echo     使用方式:
echo       1. 将 dist\AI-Assistant.exe 发给客户
echo       2. 双击运行 → 自动启动服务器 → 自动打开浏览器
echo       3. 首次运行会提示配置 API Key (config.dist.toml 不含key)
echo       4. config.toml 和 cache.db 自动生成在 exe 同目录
echo   ════════════════════════════════════════════════════
echo.

REM Clean up build artifacts
echo   清理临时文件...
rmdir /s /q build 2>nul

echo.
echo   按任意键退出...
pause >nul
endlocal
