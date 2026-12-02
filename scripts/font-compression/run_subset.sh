#!/bin/bash
set -e

cd "$(cd "$(dirname "$0")" && pwd)"

if [ -x ".venv/bin/python" ]; then
    .venv/bin/python main.py "$@"
else
    python3 main.py "$@"
fi
