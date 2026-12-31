#!/usr/bin/env bash
# Compare each installed channel with the deployed tag. A missing feed or
# unresolvable tag must not silently skip a necessary build.
set -euo pipefail
tag=${1:?release tag required}
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
paths=(browser .github/workflows/release-desktop.yaml)
manifests=(browser/package.json browser/package-lock.json)

# Ignore version-only bumps and unshipped tests, but include signing workflow changes.
changed_since() {
  local previous="$1" files lines
  files=$(git diff --name-only "$previous" "$tag" -- "${paths[@]}" ":!${manifests[0]}" ":!${manifests[1]}" ":!browser/tests") || return 0
  [ -z "$files" ] || return 0
  lines=$(git diff -U0 "$previous" "$tag" -- "${manifests[@]}") || return 0
  grep -E '^[+-][^+-]' <<< "$lines" | grep -vE '^[+-][[:space:]]*"version": "[0-9.]+",?$' >/dev/null
}

# A delayed dispatch cannot rebuild an already shipped or superseded tag.
needs_build() {
  local live
  live=$(curl -fsS --max-time 20 -H 'Cache-Control: no-cache' "$1" | tr -d '\r' | sed -n 's/^version: *//p') || return 0
  [[ "$live" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || return 0
  if [ "$(printf '%s\n' "v$live" "$tag" | sort -V | tail -1)" = "v$live" ]; then return 1; fi
  git rev-parse -q --verify "refs/tags/v$live^{commit}" >/dev/null || return 0
  changed_since "refs/tags/v$live"
}

mac=false
windows=false
needs_build "${DESKTOP_FEED:-https://oyabrowser.com/downloads/latest-mac.yml}" && mac=true
needs_build "${WINDOWS_FEED:-https://oyabrowser.com/downloads/latest.yml}" && windows=true
printf 'mac=%s\nwindows=%s\n' "$mac" "$windows"
if $mac || $windows; then echo changed=true; else echo changed=false; fi
