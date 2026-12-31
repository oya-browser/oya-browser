#!/bin/bash
# Stamp and push a versioned release. CI deploys the server and Linux browser
# before a separate workflow signs and publishes either desktop application.
# Usage: ./release.sh [version]   (default: increment the latest patch)
# --no-desktop remains accepted for existing callers.

set -e

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

log_info() { echo -e "\033[0;34m[INFO]\033[0m $1"; }
log_ok()   { echo -e "\033[0;32m[OK]\033[0m $1"; }
log_err()  { echo -e "\033[0;31m[ERR]\033[0m $1"; }

# ── Determine version ──

VERSION_ARG=""
for arg in "$@"; do
  case "$arg" in
    --no-desktop) continue ;;
    -*)           log_err "Unknown option: $arg"; exit 1 ;;
    *)            VERSION_ARG="$arg" ;;
  esac
done

# Local tags go stale (a fresh clone, a pruned tag) and the version is derived
# from them, so without this the script picks a version GitHub has already
# released, and only finds out after the commit, the tag and the branch push.
git fetch --tags --force --quiet origin
LATEST=$(git tag -l 'v*' --sort=-v:refname | head -1)

if [ -n "$VERSION_ARG" ]; then
  VERSION="${VERSION_ARG#v}"
  TAG="v${VERSION}"
else
  if [ -z "$LATEST" ]; then
    VERSION="1.0.0"
  else
    OLD="${LATEST#v}"
    IFS='.' read -r MAJOR MINOR PATCH <<< "$OLD"
    PATCH=$((PATCH + 1))
    VERSION="${MAJOR}.${MINOR}.${PATCH}"
  fi
  TAG="v${VERSION}"
fi

if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null || gh release view "$TAG" >/dev/null 2>&1; then
  log_err "$TAG already exists as a tag or a GitHub release. Pick a free version: make release V=x.y.z"
  exit 1
fi

log_info "Latest tag: ${LATEST:-none}"
log_info "New tag:    $TAG"
log_info "Version:    $VERSION"
log_info "Branch:     $(git branch --show-current)"
echo ""

log_info "Releasing $TAG"

# ── Update browser/package.json version ──

log_info "Updating browser/package.json version to $VERSION"
cd "$ROOT/browser"
npm version "$VERSION" --no-git-tag-version --allow-same-version
cd "$ROOT"

# ── Update SDK and CLI versions ──

# The CLI pin moves first so that `npm version` rewrites the lockfile with it;
# in the other order the lock keeps the old pin until the next install.
log_info "Updating @oya-ai/browser and @oya-ai/cli to $VERSION"
npm pkg set "devDependencies.@oya-ai/browser=$VERSION" --workspace=@oya-ai/cli
npm version "$VERSION" --no-git-tag-version --allow-same-version \
  --workspace=@oya-ai/browser --workspace=@oya-ai/cli >/dev/null

# The two public manifests. Missed here, the Claude Code marketplace and the MCP
# registry keep advertising a version that has no tag, and the gap widens every
# release. (The prod workflow overwrites server.json's version from the tag when
# it publishes, but the committed file is what a reader sees.)
log_info "Updating the plugin manifests, server.json and the MCP server card to $VERSION"
# A string replace, not parse-and-reserialize: these are hand-formatted files
# and JSON.stringify would reflow every array in them on each release.
node -e '
  const fs = require("fs");
  for (const f of ["plugins/oya-browser/.claude-plugin/plugin.json", "server.json", "server/src/public/.well-known/mcp/server-card.json", "lhm.plugin.json"]) {
    const before = fs.readFileSync(f, "utf8");
    const after = before.replace(/"version": "[^"]*"/, `"version": "${process.argv[1]}"`);
    if (after === before) { console.error(`${f}: no version field to update`); process.exit(1); }
    fs.writeFileSync(f, after);
  }
' "$VERSION"

# ── Commit, tag, push ──

# Unreleased becomes this version, its heading linked to the GitHub release below.
node scripts/changelog.mjs stamp "$VERSION"
NOTES_FILE="$(mktemp)"
node scripts/changelog.mjs notes "$VERSION" > "$NOTES_FILE"
log_ok "CHANGELOG.md stamped with $VERSION"

log_info "Committing release versions and notes"
git add CHANGELOG.md browser/package.json browser/package-lock.json packages/sdk/package.json packages/cli/package.json package-lock.json \
  plugins/oya-browser/.claude-plugin/plugin.json server.json server/src/public/.well-known/mcp/server-card.json lhm.plugin.json
git commit -m "release: $TAG, update versions and release notes"

# An annotated tag carrying the release's notes, so `git show $TAG` says what changed.
git tag -a "$TAG" -F "$NOTES_FILE"
log_ok "Tagged $TAG"

git push origin "$(git branch --show-current)"
# The annotated tag goes up before the release, which then uses it (--verify-tag).
# Left to gh release create, the remote tag was a plain one made by GitHub, the push
# of this annotated one was refused, and the tag lost its notes. The release below receives
# the signed desktop assets after the server and Linux rollout.
git push origin "$TAG"
log_ok "Pushed branch and tag; publishing the release"

# Only the verified, post-deployment desktop workflow may attach installers.
gh release create "$TAG" --verify-tag --title "Oya Browser $TAG" --notes-file "$NOTES_FILE"
log_ok "GitHub release $TAG created. Desktop builds follow a successful deployment."

# ── SDK and CLI ──
#
# The prod workflow publishes both to npm once the deploy is green (the
# publish-npm job, npm Trusted Publishing): no login, no 2FA prompt here.

# ── Point cloud browsers at this release ──
#
# All in the prod workflow: it registers snapshot oya-browser-<version> and the
# deploy uses it. If registration fails the deploy keeps the snapshot prod is
# already running, read from the cluster, so nothing here waits on CI any more.

log_ok "Published $TAG. CI deploys the server and Linux browser first, then requests the desktop release."
log_info "  gh run watch \$(gh run list --workflow=deploy-prod.yaml --branch $TAG --limit 1 --json databaseId --jq '.[0].databaseId')"

log_info "  gh run list --workflow=release-desktop.yaml --branch $TAG --limit 1"
