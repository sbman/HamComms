#!/bin/sh
# Rebuilds a TEST server from the current files, wipes its data and prints a
# fresh Administrator invitation. For trying out an update from scratch.
#
#   ./reset-test-server.sh [email] [--yes]
#
# The email can also come from TEST_ADMIN_EMAIL in deploy/.env (kept out of
# the repository). Everything in the database and the uploads volume is
# deleted, including local backups (BACKUP_DRIVER=local). Never run this on a
# server with real data.
set -eu

cd "$(dirname "$0")"

email=""
yes=false
for arg in "$@"; do
  case "$arg" in
    --yes | -y) yes=true ;;
    -*) echo "Unknown option: $arg" >&2; exit 2 ;;
    *) email="$arg" ;;
  esac
done
if [ -z "$email" ] && [ -f .env ]; then
  email=$(sed -n 's/^TEST_ADMIN_EMAIL=//p' .env | tail -n 1 | tr -d '"'"'")
fi
if [ -z "$email" ]; then
  echo "Usage: $0 <email> [--yes]   (or set TEST_ADMIN_EMAIL in deploy/.env)" >&2
  exit 2
fi

# The stack's volumes, found by their Compose labels (project "hamcomms").
volumes=$(docker volume ls -q \
  --filter label=com.docker.compose.project=hamcomms \
  | grep -E '_(pgdata|data)$' || true)

echo "This deletes the HamComms database and uploaded files on this server:"
echo "  ${volumes:-"(no volumes yet)"}" | tr '\n' ' '
echo
if [ "$yes" != true ]; then
  printf 'Type "reset" to continue: '
  read -r answer
  [ "$answer" = reset ] || { echo "Cancelled."; exit 1; }
fi

echo "==> Removing the app and database containers"
docker compose rm -sf app postgres

if [ -n "$volumes" ]; then
  echo "==> Deleting the volumes"
  # shellcheck disable=SC2086 # one name per word
  docker volume rm $volumes
fi

echo "==> Building and starting (the first build takes a few minutes)"
docker compose up -d --build

echo "==> Waiting for the app to apply migrations and start"
# The same check as the image's HEALTHCHECK, asked every 2 s instead of every 30 s.
i=0
until docker compose exec -T app sh -c 'wget -qO /dev/null "http://127.0.0.1:${API_PORT}/api/health"' 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -gt 90 ]; then
    echo "The app didn't become healthy within 3 minutes. Its log:" >&2
    docker compose logs --tail 50 app >&2
    exit 1
  fi
  sleep 2
done

echo "==> Inviting $email as an Administrator"
docker compose exec -T app hamcomms invite-admin "$email"
