#!/usr/bin/env bash
# Build do Anhangá no Render: dependências Python + frontend compilado.
set -euo pipefail
pip install --upgrade pip
pip install -r backend/requirements.txt
cd frontend
npm ci --include=dev
npm run build
