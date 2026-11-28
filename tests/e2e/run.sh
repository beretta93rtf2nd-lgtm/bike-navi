#!/usr/bin/env bash
# ブラウザでの動作テスト一式(模擬GPS・模擬サーバー・Android環境の模擬)
# 必要:python3 + playwright(pip install playwright && python3 -m playwright install chromium)
# Chrome を指定する場合:CHROME=/usr/bin/google-chrome ./tests/e2e/run.sh
set -e
cd "$(dirname "$0")"
PORT=${E2E_PORT:-8766}
(cd ../../www && python3 -m http.server "$PORT" >/dev/null 2>&1 & echo $! > /tmp/bikenavi-e2e.pid)
trap 'kill $(cat /tmp/bikenavi-e2e.pid) 2>/dev/null || true' EXIT
sleep 1
for t in e2e.py e2e2.py e2e_native.py e2e_native_search.py e2e_ovp.py e2e_share.py; do
  echo "== $t"; python3 "$t" | tail -n 40
done
