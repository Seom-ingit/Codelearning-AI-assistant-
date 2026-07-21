# -*- mode: python ; coding: utf-8 -*-

import pathlib

_root = pathlib.Path(SPECPATH) if 'SPECPATH' in dir() else pathlib.Path(__file__).parent

# Collect optional C++ DLLs from python/ directory
bins = []
for f in ['python/_ast_bindings.pyd', 'python/ast_analyzer.dll', 'python/libclang.dll']:
    p = _root / f
    if p.exists():
        bins.append((str(p), '.'))

# Use PyInstaller's hook utilities to collect tree-sitter language packs
from PyInstaller.utils.hooks import collect_submodules, collect_dynamic_libs, collect_data_files

# Collect ALL submodules and dynamic libraries from each tree-sitter language package
_ts_hidden = []
_ts_binaries = []
_ts_datas = []

_ts_packages = [
    'tree_sitter_python', 'tree_sitter_javascript', 'tree_sitter_typescript',
    'tree_sitter_c', 'tree_sitter_cpp', 'tree_sitter_go', 'tree_sitter_rust',
    'tree_sitter_java', 'tree_sitter_c_sharp', 'tree_sitter_json',
]

for _pkg in _ts_packages:
    try:
        _ts_hidden += collect_submodules(_pkg)
        _ts_binaries += collect_dynamic_libs(_pkg)
        _ts_datas += collect_data_files(_pkg)
    except Exception:
        pass

a = Analysis(
    ['python/launcher.py'],
    pathex=[],
    binaries=bins + _ts_binaries,
    datas=[('config.dist.toml', '.'), ('python/static', 'static')] + _ts_datas,
    hiddenimports=[
        'python', 'python.models', 'python.cache', 'python.router',
        'python.aggregator', 'python.config', 'python.ast_bridge', 'python.ast_engine',
        'python.llm', 'python.llm.client', 'python.llm.prompts',
        'python.server', 'python.terminal', 'python.cli',
        'httpx', 'rich', 'tomli', 'fastapi', 'uvicorn', 'websockets',
        'tree_sitter', 'anyio', 'starlette',
        'pystray', 'PIL',
    ] + _ts_hidden,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='AI-Assistant',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
