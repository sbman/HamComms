#!/bin/sh
# The image's entry point. `hamcomms server` (the default) migrates the database
# (TR-11.5, unless MIGRATE_ON_START=false) and starts the app. The other
# commands run the maintenance scripts, e.g.
#   docker compose exec app hamcomms invite-admin you@example.org
set -e
cd /app
run() {
  script=$1
  shift
  exec node --enable-source-maps "apps/api/dist/$script.js" "$@"
}
command=${1:-server}
[ $# -gt 0 ] && shift
case "$command" in
  server)
    case "${MIGRATE_ON_START:-true}" in
      false | 0 | no | off) ;;
      *) node --enable-source-maps apps/api/dist/migrate.js ;;
    esac
    run server
    ;;
  migrate | invite-admin | backup-now | backup-restore | send-test-email | purge-audit)
    run "$command" "$@"
    ;;
  *)
    exec "$command" "$@"
    ;;
esac
