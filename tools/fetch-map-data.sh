#!/usr/bin/env bash
# Downloads map data for development or self-hosting (TR-13.13, TR-13.14):
# a regional extract of Protomaps' latest world build, and the basemap fonts
# and sprites, into data/maps/ (git-ignored). Then set, in .env:
#   MAP_TILES_FILE=data/maps/region.pmtiles
#
# Environment:
#   MAP_BBOX   west,south,east,north (default: Colorado, where the seed data is)
#   MAP_BUILD  a build such as 20261220.pmtiles (default: the latest)
#   MAP_DIR    where to put it (default: data/maps)
# Needs Docker (the pmtiles command runs in protomaps/go-pmtiles), curl and tar.
set -euo pipefail
cd "$(dirname "$0")/.."

dir="${MAP_DIR:-data/maps}"
bbox="${MAP_BBOX:--109.1,36.9,-102.0,41.1}"
build="${MAP_BUILD:-}"
mkdir -p "$dir"
dir="$(cd "$dir" && pwd)"

if [ -z "$build" ]; then
  build="$(curl -fsSL https://build-metadata.protomaps.dev/builds.json |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const b=JSON.parse(s);console.log(b[b.length-1].key)})')"
fi
echo "Extracting $bbox from https://build.protomaps.com/$build into $dir/region.pmtiles"
docker run --rm --user "$(id -u):$(id -g)" -v "$dir:/data" protomaps/go-pmtiles \
  extract "https://build.protomaps.com/$build" /data/region.pmtiles --bbox="$bbox"

echo "Fetching fonts and sprites (protomaps/basemaps-assets)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
curl -fsSL https://github.com/protomaps/basemaps-assets/archive/refs/heads/main.tar.gz |
  tar -xz -C "$tmp" --strip-components=1 basemaps-assets-main/fonts basemaps-assets-main/sprites
rm -rf "$dir/fonts" "$dir/sprites"
mv "$tmp/fonts" "$tmp/sprites" "$dir/"

echo "Done. In .env: MAP_TILES_FILE=${dir#"$PWD/"}/region.pmtiles"
