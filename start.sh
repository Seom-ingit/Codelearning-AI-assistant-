#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

source venv/bin/activate
exec uvicorn python.server:app --host 127.0.0.1 --port 8787 --reload
