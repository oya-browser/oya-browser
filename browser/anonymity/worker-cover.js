/**
 * Blob-worker cover for stock Electron (the desktop app), a JS string appended to the injection.
 *
 * Stock Electron has no hook that runs script in a dedicated or shared worker before the worker's
 * own code, so a worker answered with the real machine while its page answered with the persona.
 * Detectors start their worker from a blob: URL, and that one case can be covered from the page:
 * remember each Blob a page turns into a URL, and when a worker is built from that URL build it
 * from the worker source followed by the page's Blob instead. Nothing is fetched, read or evaluated.
 *
 * Not covered, on purpose: workers loaded from an http(s) or data: URL (a blob bootstrap would
 * change self.location and relative imports, which breaks real sites), a URL passed as anything
 * but a string, a module worker's static imports, and worklets.
 *
 * What a page can see: a classic worker opening with 'use strict' runs sloppy, its stack line
 * numbers shift, and its self.location is a different blob: URL from the one the page made.
 */

/**
 * @param {string} sourceExpr - a JS expression, evaluated inside the injection, that yields the worker source text
 * @returns {string} body for the injection IIFE; it needs the mask preamble's helpers (stealth.js)
 */
function buildWorkerCoverBody(sourceExpr) {
  return `
  // ── Blob workers ──
  (() => {
    const _URL = _global.URL;
    const _Blob = _global.Blob;
    if (typeof _URL !== 'function' || typeof _Blob !== 'function') return;
    if (typeof _URL.createObjectURL !== 'function') return;
    const _construct = Reflect.construct;
    const _slice = Array.prototype.slice;
    const _mapGet = Map.prototype.get;
    const _mapSet = Map.prototype.set;
    const _mapDelete = Map.prototype.delete;
    const _blobType = _getDesc(_Blob.prototype, 'type').get;
    const _create = _URL.createObjectURL;

    // One url → Blob map for every same-origin realm, kept in the mask registry under the
    // registry itself: a URL made in one frame may be handed to another frame's Worker.
    let _blobs = _apply(_wmGet, _native, [_native]);
    if (!_blobs) { _blobs = new Map(); _apply(_wmSet, _native, [_native, _blobs]); }

    // The covered URL is made by the realm that made the original, so both live equally long.
    const _entry = (blob) => {
      const type = _apply(_blobType, blob, []);   // throws for anything that is not a Blob
      const cover = () => _apply(_create, _URL, [new _Blob([${sourceExpr}, '\\n', blob], { type })]);
      return { covered: null, cover };
    };

    // The URLs this realm made. A frame's blob URLs die with it, so its entries must too:
    // the shared map would otherwise keep a removed frame and its blobs alive.
    const _mine = new Set();
    const _forget = () => { for (const url of _mine) _apply(_mapDelete, _blobs, [url]); _mine.clear(); };
    try {
      if (_global.parent && _global.parent !== _global) _global.addEventListener('pagehide', _forget);
    } catch {}

    _patch(_URL, 'createObjectURL', (orig) => function (obj) {
      const url = _apply(orig, this, arguments);
      try { _apply(_mapSet, _blobs, [url, _entry(obj)]); _mine.add(url); } catch {}
      return url;
    });

    _patch(_URL, 'revokeObjectURL', (orig) => function (url) {
      try {
        const entry = typeof url === 'string' ? _apply(_mapGet, _blobs, [url]) : undefined;
        if (entry) {
          _apply(_mapDelete, _blobs, [url]);
          if (entry.covered) _apply(orig, _URL, [entry.covered]);
        }
      } catch {}
      return _apply(orig, this, arguments);
    });

    // Strings only: reading anything else would call the page's own toString a second time.
    const _coveredUrl = (url) => {
      const entry = typeof url === 'string' ? _apply(_mapGet, _blobs, [url]) : undefined;
      if (!entry) return null;
      return entry.covered || (entry.covered = entry.cover());
    };

    // Every path ends in the native constructor with the page's own arguments: a site's worker
    // must start whatever happens here.
    const _build = (Orig, args, target) => {
      let covered = null;
      try { covered = args.length ? _coveredUrl(args[0]) : null; } catch {}
      if (covered) {
        try {
          const swapped = _apply(_slice, args, []);
          swapped[0] = covered;
          return _construct(Orig, swapped, target);
        } catch {}
      }
      return _construct(Orig, args, target);
    };

    for (const name of ['Worker', 'SharedWorker']) {
      try {
        const Orig = _global[name];
        if (typeof Orig !== 'function') continue;
        // A named function, not a Proxy (see the mask preamble) and not a class: it must be
        // callable so that calling it without new throws the native error.
        const ctor = { [name]: function (url) {
          try {
            if (!new.target) return _apply(Orig, this, arguments);
            return _build(Orig, arguments, new.target === ctor ? Orig : new.target);
          } catch (e) {
            if (_capture && e && typeof e === 'object') { try { _capture(e, ctor); } catch {} }
            throw e;
          }
        } }[name];
        _defProp(ctor, 'prototype', { value: Orig.prototype, writable: false, enumerable: false, configurable: false });
        Object.setPrototypeOf(ctor, Object.getPrototypeOf(Orig));
        _defProp(ctor, 'length', { value: Orig.length, configurable: true });
        _defProp(Orig.prototype, 'constructor', { ..._getDesc(Orig.prototype, 'constructor'), value: ctor });
        _mark(ctor, name);
        _defProp(_global, name, { ..._getDesc(_global, name), value: ctor });
      } catch {}
    }
  })();
`;
}

module.exports = { buildWorkerCoverBody };
