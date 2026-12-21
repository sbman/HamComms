#!/usr/bin/env bash
# Puts the world map data into the private R2 bucket that the app passes
# through (TR-13.13, Deployment.md §3.2a): Protomaps' world build as
# planet.pmtiles, and the basemap fonts and sprites beside it.
#
# Usage:
#   pnpm maps:upload --download-only  download the world file (~140 GB) to disk and check it; no keys needed
#   pnpm maps:upload                  then upload it (downloading first if that isn't finished)
#   pnpm maps:upload --file PATH      upload a .pmtiles file you already have
#   pnpm maps:upload --assets-only    only the fonts and sprites
#   pnpm maps:upload --stream         copy straight from Protomaps to R2, no local disk (can't resume)
#
# Both steps resume: run the same command again after an interruption. The
# download carries on from the bytes on disk; the upload asks the bucket which
# parts it already has (kept in <file>.upload.json; R2 drops an unfinished
# upload after about 7 days).
#
# Settings (asked for when uploading, unless set in the environment):
#   MAP_TILES_S3_ENDPOINT   https://<account-id>.r2.cloudflarestorage.com
#   MAP_TILES_S3_BUCKET     default hamcomms-tiles
#   UPLOAD_ACCESS_KEY_ID, UPLOAD_SECRET_ACCESS_KEY
#                           an R2 token with Object Read & Write on that bucket
#                           (not the app's read-only one); typed keys aren't echoed
#   MAP_BUILD               a build such as 20261220.pmtiles (default: the one
#                           already in MAP_DOWNLOAD_DIR, else the latest)
#   MAP_DOWNLOAD_DIR        where the download goes (default data/maps)
#
# Needs curl, openssl and Node; rclone (or Docker, which runs rclone/rclone) for
# the fonts, sprites and --stream.
set -euo pipefail
cd "$(dirname "$0")/.."

mode=full
file=""
while [ $# -gt 0 ]; do
  case "$1" in
    --download-only) mode=download ;;
    --stream) mode=stream ;;
    --assets-only) mode=assets ;;
    --file)
      mode=file
      file="${2:?--file needs a path}"
      shift
      ;;
    -h | --help)
      sed -n '2,29p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $1 (try --help)" >&2
      exit 2
      ;;
  esac
  shift
done

human() { numfmt --to=iec --suffix=B "$1" 2> /dev/null || echo "$1 bytes"; }

ask() { # ask VAR "prompt" [secret]
  local var="$1" prompt="$2" secret="${3:-}" value
  if [ -n "${!var:-}" ]; then return; fi
  if [ -n "$secret" ]; then
    read -rsp "$prompt: " value
    echo
  else
    read -rp "$prompt: " value
  fi
  [ -n "$value" ] || { echo "$var is needed." >&2; exit 2; }
  printf -v "$var" '%s' "$value"
  export "${var?}"
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

credentials() {
  ask MAP_TILES_S3_ENDPOINT "R2 endpoint (https://<account-id>.r2.cloudflarestorage.com)"
  export MAP_TILES_S3_BUCKET="${MAP_TILES_S3_BUCKET:-hamcomms-tiles}"
  ask UPLOAD_ACCESS_KEY_ID "Access Key ID of a read-and-write token for $MAP_TILES_S3_BUCKET"
  ask UPLOAD_SECRET_ACCESS_KEY "Secret Access Key" secret
  # rclone takes the bucket's settings from the environment: nothing is written
  # to a config file, and the keys never appear on a command line.
  export RCLONE_CONFIG_R2_TYPE=s3
  export RCLONE_CONFIG_R2_PROVIDER=Cloudflare
  export RCLONE_CONFIG_R2_ENDPOINT="$MAP_TILES_S3_ENDPOINT"
  export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$UPLOAD_ACCESS_KEY_ID"
  export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$UPLOAD_SECRET_ACCESS_KEY"
  # A token limited to one bucket may not list or create buckets.
  export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
  dest="r2:$MAP_TILES_S3_BUCKET"
}

# rclone itself, or in Docker.
rclone_run() {
  if command -v rclone > /dev/null; then
    rclone "$@"
  else
    docker run --rm --network host --user "$(id -u):$(id -g)" -v "$work:$work" \
      -e RCLONE_CONFIG_R2_TYPE -e RCLONE_CONFIG_R2_PROVIDER -e RCLONE_CONFIG_R2_ENDPOINT \
      -e RCLONE_CONFIG_R2_ACCESS_KEY_ID -e RCLONE_CONFIG_R2_SECRET_ACCESS_KEY \
      -e RCLONE_CONFIG_R2_NO_CHECK_BUCKET \
      rclone/rclone:latest "$@"
  fi
}

# "key size md5" of a build from Protomaps' list (MAP_BUILD, or the latest).
build_info() {
  curl -fsSL https://build-metadata.protomaps.dev/builds.json |
    node -e '
      let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
        const builds = JSON.parse(s);
        const want = process.argv[1];
        const b = want ? builds.find((x) => x.key === want) : builds[builds.length - 1];
        if (!b) process.exit(3);
        console.log(b.key, b.size, b.md5sum ?? "");
      });' "${1:-}"
}

# Downloads (or finishes downloading) the world file and checks it; sets $target.
download() {
  download_dir="$(mkdir -p "${MAP_DOWNLOAD_DIR:-data/maps}" && cd "${MAP_DOWNLOAD_DIR:-data/maps}" && pwd)"
  # Protomaps publishes a build every day: keep to the one already started.
  local build="${MAP_BUILD:-}" size="" md5="" line
  if [ -z "$build" ]; then
    build="$(find "$download_dir" -maxdepth 1 -regex '.*/[0-9]\{8\}\.pmtiles' -printf '%f\n' | sort | tail -1)"
  fi
  if line="$(build_info "$build")"; then
    read -r build size md5 <<< "$line"
  elif [ -z "$build" ]; then
    echo "Couldn't read Protomaps' list of builds." >&2
    exit 1
  fi
  target="$download_dir/$build"
  local marker="$target.checked"
  local have
  have=$([ -f "$target" ] && stat -c %s "$target" || echo 0)

  if [ -z "$size" ]; then
    # No longer on Protomaps' list: fine only if it was finished and checked.
    if [ -f "$marker" ] && [ "$(cat "$marker")" = "$have" ]; then
      echo "World file: $target ($(human "$have")), downloaded and checked earlier."
      return
    fi
    echo "$build is no longer offered by Protomaps and wasn't finished. Delete $target and run again for the latest build." >&2
    exit 1
  fi

  local url="https://build.protomaps.com/$build"
  echo "World build: $build ($(human "$size")) from $url"
  if [ "$have" -gt "$size" ]; then
    echo "$target is bigger than the build. Delete it and run again." >&2
    exit 1
  fi
  if [ "$have" -lt "$size" ]; then
    local free=$(($(df --output=avail -B1 "$download_dir" | tail -1) + have))
    if [ "$free" -lt "$size" ]; then
      echo "Not enough room in $download_dir: needs $(human "$size"), has $(human "$free")." >&2
      echo "Set MAP_DOWNLOAD_DIR to a bigger disk, or use --stream." >&2
      exit 1
    fi
    [ "$have" -gt 0 ] && echo "Carrying on from $(human "$have")."
    echo "Downloading to $target (if it stops, run the same command again)…"
    curl -fL --retry 10 --retry-delay 15 --retry-all-errors -C - -o "$target" "$url"
    have=$(stat -c %s "$target")
    [ "$have" -eq "$size" ] || { echo "The download stopped at $(human "$have"). Run the same command again." >&2; exit 1; }
  else
    echo "Already downloaded: $target"
  fi

  if [ -f "$marker" ] && [ "$(cat "$marker")" = "$size" ]; then
    echo "Checksum checked earlier."
  elif [ -n "$md5" ]; then
    echo "Checking the download against the build's checksum (several minutes for 140 GB)…"
    if [ "$(openssl dgst -md5 -binary "$target" | base64)" != "$md5" ]; then
      echo "The download doesn't match the build's checksum. Delete $target and run again." >&2
      exit 1
    fi
    echo "$size" > "$marker"
    echo "Checksum matches."
  fi
}

upload_file() { # upload_file PATH
  echo "Uploading $1 ($(human "$(stat -c %s "$1")")) to $MAP_TILES_S3_BUCKET/planet.pmtiles…"
  echo "If it stops, run the same command again: it carries on from the parts already sent."
  node tools/upload-pmtiles.mjs "$1"
}

# 1. The world file.
case "$mode" in
  download)
    download
    echo
    echo "Downloaded. Upload it with: pnpm maps:upload"
    exit 0
    ;;
  full)
    download
    credentials
    upload_file "$target"
    ;;
  file)
    [ -f "$file" ] || { echo "No such file: $file" >&2; exit 1; }
    credentials
    upload_file "$file"
    ;;
  stream)
    read -r build size _ < <(build_info "${MAP_BUILD:-}")
    credentials
    echo "Copying $build ($(human "$size")) straight from Protomaps to $dest/planet.pmtiles (starts over if interrupted)…"
    rclone_run copyurl "https://build.protomaps.com/$build" "$dest/planet.pmtiles" \
      --s3-chunk-size 256M --s3-upload-concurrency 4 --progress --stats-one-line
    ;;
  assets)
    credentials
    ;;
esac

# 2. Fonts and sprites (small: about 15 MB).
echo "Fetching fonts and sprites (protomaps/basemaps-assets)…"
curl -fsSL https://github.com/protomaps/basemaps-assets/archive/refs/heads/main.tar.gz |
  tar -xz -C "$work" --strip-components=1 basemaps-assets-main/fonts basemaps-assets-main/sprites
rclone_run copy "$work/fonts" "$dest/fonts" --copy-links --transfers 16 --progress --stats-one-line
rclone_run copy "$work/sprites" "$dest/sprites" --transfers 16 --progress --stats-one-line

# 3. What's there now.
echo
echo "In $MAP_TILES_S3_BUCKET:"
rclone_run lsl "$dest" --max-depth 1
echo
echo "Done. On Render, set MAP_TILES_S3_ENDPOINT=$MAP_TILES_S3_ENDPOINT,"
echo "MAP_TILES_S3_BUCKET=$MAP_TILES_S3_BUCKET and the app's read-only token's"
echo "MAP_TILES_S3_ACCESS_KEY_ID and MAP_TILES_S3_SECRET_ACCESS_KEY, then redeploy."
