#!/usr/bin/env bash
# سرور تست محلی:  scripts/dev_server.sh start|stop|restart [dbfile] [port]
# پایگاه دادهٔ پیش‌فرض: یک کپی تازه از دادهٔ واقعی (برای هر تست از نو کپی می‌شود)
CMD=${1:-start}; DB=${2:-/tmp/jc_local/real.db}; PORT=${3:-8765}
PIDFILE=/tmp/jc_e2e/server.pid; LOG=/tmp/jc_e2e/server.log
mkdir -p /tmp/jc_e2e
stop() { [ -f $PIDFILE ] && kill $(cat $PIDFILE) 2>/dev/null; pkill -f "python3 run.py" 2>/dev/null; sleep 0.5; }
start() {
  stop
  cp "$DB" /tmp/jc_e2e/test.db 2>/dev/null || true
  cd "$(dirname "$0")/../server"
  JC_DB=sqlite JC_SQLITE_PATH=/tmp/jc_e2e/test.db JC_TEST_FAST=1 PORT=$PORT CORS_ORIGINS='null,http://127.0.0.1:8766' setsid nohup python3 run.py > $LOG 2>&1 < /dev/null &
  echo $! > $PIDFILE
  for i in $(seq 1 30); do curl -s http://127.0.0.1:$PORT/api/health >/dev/null 2>&1 && break; sleep 0.3; done
  curl -s http://127.0.0.1:$PORT/api/health && echo " (pid $(cat $PIDFILE), db /tmp/jc_e2e/test.db)"
}
case "$CMD" in start) start;; stop) stop; echo stopped;; restart) start;; esac
