# Oya 1.0.385 supplies the patched Linux engine, Node 24 and Xvfb. Build the
# preload and run the tests from this checkout, never from the published app.
FROM ghcr.io/oya-browser/oya-browser@sha256:83d6c99c327925db1f297d0267ebb4f0a43303bdb5dcc11e920125ffaad2acaa
USER oya
WORKDIR /home/oya

COPY --chown=oya:oya server/package*.json server/
COPY --chown=oya:oya server/install/ server/install/
RUN npm ci --prefix server --no-audit --no-fund

COPY --chown=oya:oya browser/package*.json browser/
COPY --chown=oya:oya browser/build/minimatch-compat.cjs browser/build/
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --prefix browser --no-audit --no-fund

# Only the sources listed in the companion .dockerignore enter the test image.
COPY --chown=oya:oya . .
RUN --network=none npm run build --prefix browser
ENTRYPOINT ["bash", "scripts/server-integration.sh"]
