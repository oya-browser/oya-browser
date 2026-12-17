#!/usr/bin/env bash
# Only for the disposable, network-isolated Linux test container. Use the same
# non-root sandbox setting as Oya's Docker entrypoint for the local fixtures.
set -euo pipefail
unset OYA_DOCKER
export OYA_NATIVE_ENGINE=/opt/oya-engine/electron
export ELECTRON_DISABLE_SANDBOX=1

Xvfb "$DISPLAY" -screen 0 "${SCREEN_WIDTH}x${SCREEN_HEIGHT}x${SCREEN_DEPTH}" -nolisten tcp &
for attempt in {1..40}; do
  if xdpyinfo >/dev/null 2>&1; then break; fi
  sleep 0.1
done
xdpyinfo >/dev/null
node -e 'require("./browser/build/native-distribution.cjs").verify("linux", "x64", "/opt/oya-engine")'
exec npm run test:integration --prefix server
