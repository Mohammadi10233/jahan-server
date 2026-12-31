#!/usr/bin/env bash
# سرو فایل استاتیک برنامه برای تست: scripts/static_server.sh <dir> [port]
DIR=$1; PORT=${2:-8766}
pkill -f "http.server $PORT" 2>/dev/null
cd "$DIR" && setsid nohup python3 -m http.server $PORT --bind 127.0.0.1 > /tmp/jc_e2e/static.log 2>&1 < /dev/null &
sleep 0.8; curl -s -o /dev/null -w "static %{http_code} on $PORT\n" http://127.0.0.1:$PORT/index.html
