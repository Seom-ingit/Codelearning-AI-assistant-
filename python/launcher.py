#!/usr/bin/env python
"""
AI Programming Assistant - Desktop Launcher
Starts server in a subprocess, opens browser, shows system tray icon.
Web mode unchanged: python -m python.server
"""

import sys
import pathlib
import subprocess
import os
import threading
import time
import webbrowser
import urllib.request


def _setup_packaged_paths():
    """In PyInstaller bundle, ensure config is writable next to EXE."""
    if getattr(sys, 'frozen', False):
        bundle_dir = pathlib.Path(sys._MEIPASS)
        exe_dir = pathlib.Path(sys.executable).parent
        local_config = exe_dir / "config.toml"
        if not local_config.exists():
            import shutil
            for name in ["config.toml", "config.dist.toml"]:
                bundled_config = bundle_dir / name
                if bundled_config.exists():
                    shutil.copy(bundled_config, local_config)
                    break
        return exe_dir
    return None


def _server_script():
    """Return the command to run the server."""
    if getattr(sys, 'frozen', False):
        return [sys.executable, "--server"]
    else:
        return [sys.executable, "-m", "python.server"]


def main():
    exe_dir = _setup_packaged_paths()
    is_frozen = getattr(sys, 'frozen', False)

    # If called with --server flag, just run the server (subprocess entry)
    if "--server" in sys.argv:
        import uvicorn
        from python.server import app
        uvicorn.run(app, host="127.0.0.1", port=8787, log_level="warning")
        return

    host = "127.0.0.1"
    port = 8787
    url = f"http://{host}:{port}"

    # Start server as subprocess
    cmd = _server_script()
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0)

    # Wait for server
    for _ in range(20):
        time.sleep(0.5)
        try:
            urllib.request.urlopen(f"http://{host}:{port}/health", timeout=1)
            break
        except Exception:
            pass

    # Open browser
    webbrowser.open(url)

    # Try system tray
    try:
        _run_tray(proc, url)
    except Exception:
        # Fallback: CLI mode
        print(f"  AI 编程助理 v1.0")
        print(f"  服务: {url}")
        print(f"  按 Ctrl+C 退出")
        try:
            proc.wait()
        except KeyboardInterrupt:
            proc.terminate()


def _run_tray(proc, url):
    import pystray
    from PIL import Image, ImageDraw

    img = Image.new('RGB', (64, 64), color=(137, 180, 250))
    draw = ImageDraw.Draw(img)
    draw.rectangle([8, 8, 56, 56], fill=(30, 30, 46))
    draw.text((16, 20), "AI", fill=(137, 180, 250))

    def on_open(icon, item):
        webbrowser.open(url)

    def on_quit(icon, item):
        icon.stop()
        proc.terminate()
        os._exit(0)

    menu = pystray.Menu(
        pystray.MenuItem("打开网页", on_open, default=True),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("退出", on_quit),
    )

    icon = pystray.Icon("AI-Assistant", img, "AI 编程助理", menu)
    icon.run()


if __name__ == "__main__":
    main()
