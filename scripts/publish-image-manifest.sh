#!/usr/bin/env bash
# Puts the per-architecture digests one image's build legs pushed under one
# tag, as a linux/amd64 + linux/arm64 manifest list, and proves both platforms
# are listed:
#
#   scripts/publish-image-manifest.sh <digests-dir> ghcr.io/<owner>/chatofy-<name> <tag>
#
# <digests-dir> holds one empty file per pushed digest, named by its hex (the
# layout .github/workflows/images.yml's "Record digest" step writes). Needs
# docker buildx, logged in to the registry.
set -euo pipefail

DIR=${1:?usage: publish-image-manifest.sh <digests-dir> <image> <tag>}
IMAGE=${2:?usage: publish-image-manifest.sh <digests-dir> <image> <tag>}
TAG=${3:?usage: publish-image-manifest.sh <digests-dir> <image> <tag>}

mapfile -t digests < <(find "$DIR" -mindepth 1 -maxdepth 1 -type f -printf '%f\n' | sort)
if [[ ${#digests[@]} -ne 2 ]]; then
  echo "::error::$IMAGE:$TAG expected 2 digests, found ${#digests[@]}"
  exit 1
fi

refs=()
for d in "${digests[@]}"; do refs+=("$IMAGE@sha256:$d"); done
docker buildx imagetools create -t "$IMAGE:$TAG" "${refs[@]}"

inspect=$(docker buildx imagetools inspect "$IMAGE:$TAG")
echo "$inspect"
for platform in linux/amd64 linux/arm64; do
  grep -q "Platform: *$platform" <<<"$inspect" ||
    { echo "::error::$IMAGE:$TAG has no $platform"; exit 1; }
done
