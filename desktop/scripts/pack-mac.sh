#!/usr/bin/env bash
# Build one drag-to-Applications image on a Mac, without Apple credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $(uname -s) != Darwin ]]; then
  echo "Run pack:mac on macOS or use the macOS DMG workflow." >&2
  exit 1
fi

# Use the same runtime versions for both slices, even across upstream releases.
export NODE_VERSION=v26.15.1 UV_VERSION=0.14.0
npm run build:ts
for arch in arm64 x64; do
  node scripts/build-sidecar.mjs darwin "$arch"
  node scripts/fetch-runtimes.mjs darwin "$arch"
  node scripts/trim-runtimes.mjs darwin "$arch"
  dir=".runtimes/darwin-$arch"
  for license in node-LICENSE uv-LICENSE-APACHE uv-LICENSE-MIT; do
    [[ -s "$dir/LICENSES/$license" ]] || { echo "Missing $license" >&2; exit 1; }
  done
  # electron-builder merges Mach-O files and requires identical metadata.
  # Preserve the source archives and checksums of both slices.
  mv "$dir/VERSIONS.json" "$dir/VERSIONS-$arch.json"
done
cp .runtimes/darwin-arm64/VERSIONS-arm64.json .runtimes/darwin-x64/
cp .runtimes/darwin-x64/VERSIONS-x64.json .runtimes/darwin-arm64/

node scripts/pack-desktop.mjs --mac --universal --publish never
cd "$(node -p "require('node:os').tmpdir()")/gleam-pack"
image=Gleam-mac-universal.dmg
shasum -a 256 "$image" | tee "$image.sha256"
