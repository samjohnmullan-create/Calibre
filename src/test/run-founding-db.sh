#!/usr/bin/env bash
# Disposable PostgreSQL only. No application connection variables are used.
set -euo pipefail
if ! command -v initdb >/dev/null; then
  exec nix shell nixpkgs#postgresql -c bash "$0"
fi
export PGSSLMODE=disable
PG_BIN=$(dirname "$(command -v initdb)")
PG_ROOT=$(mktemp -d /tmp/founding50.XXXXXX)
RUN=()
DB_USER=$(id -un)
if [ "$(id -u)" = 0 ]; then
  DB_USER=lovable
  chown "$DB_USER" "$PG_ROOT"
  RUN=(setpriv --reuid="$(id -u "$DB_USER")" --regid="$(id -g "$DB_USER")" --clear-groups)
fi
"${RUN[@]}" "$PG_BIN/initdb" -D "$PG_ROOT/data" -A trust --no-locale > "$PG_ROOT/init.log"
"${RUN[@]}" "$PG_BIN/pg_ctl" -D "$PG_ROOT/data" -l "$PG_ROOT/server.log" -o "-p 55450 -h 127.0.0.1 -k $PG_ROOT" -w start
trap '"${RUN[@]}" "$PG_BIN/pg_ctl" -D "$PG_ROOT/data" -m immediate stop >/dev/null' EXIT
"$PG_BIN/createdb" -h 127.0.0.1 -p 55450 -U "$DB_USER" founding50_test
export FOUNDER_TEST_DB_URL="postgres://$DB_USER@127.0.0.1:55450/founding50_test"
bunx vitest run src/test/founding-db.test.ts